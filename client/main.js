// Client du jeu : menu, réseau, entrées, HUD. Le rendu 3D est dans render3d.js.
import { World3D } from './render3d.js';
import { SKIN_LIST, loadModels } from './skins.js';
import { POWERUP_INFO } from './powerups.js';

(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $('game'); // calque 2D par-dessus la 3D : noms, particules, flèches
  const ctx = canvas.getContext('2d');
  const mini = $('minimap');
  const mctx = mini.getContext('2d');

  const INTERP_DELAY = 110; // ms de retard volontaire pour lisser
  const GAME_ZOOM = 1.9; // caméra 3D plus proche qu'en 2D pour bien voir les skins
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const world = new World3D($('gl'), { lowPower: isTouch });
  loadModels();

  let ws = null;
  let myPid = 0;
  let worldR = 2400;
  let roomCode = '';
  let solo = false;
  let snaps = []; // instantanés reçus
  let offset = null; // estimation (horloge locale - horloge serveur)
  let latest = null;
  let W = 0, H = 0, dpr = 1;
  const cam = { x: 0, y: 0, zoom: 1 };
  let lastPhase = null;
  let particles = [];

  // ---------- Menu ----------

  const params = new URLSearchParams(location.search);
  $('name').value = localStorage.getItem('snakecoop.name') || '';
  // ?invite=CODE : lien d'invitation (ouvre l'onglet Multijoueur) ; ?room=CODE : simple rappel du code
  const invite = (params.get('invite') || '').toUpperCase();
  $('room').value = invite || (params.get('room') || '').toUpperCase();
  $('newRoom').onclick = () => { $('room').value = randomCode(); };
  $('play').onclick = start;

  let skin = 'dragon';
  try { skin = localStorage.getItem('snakecoop.skin') || skin; } catch { /* stockage indisponible */ }
  if (!SKIN_LIST.some((k) => k.id === skin)) skin = 'classic';
  const SWATCH = {
    classic: ['#4cc9f0', '#a5e8ff', '#1b6f8f'],
    dragon: ['#c81e14', '#ffc23d', '#7a0c0c'],
    robot: ['#c3cbd9', '#38d6f5', '#4a5368'],
  };
  $('skins').innerHTML = SKIN_LIST.map((k) =>
    `<button type="button" class="skin" data-skin="${k.id}" aria-pressed="false">
      <span class="swatch">${(SWATCH[k.id] || []).map((c) => `<i style="background:${c}"></i>`).join('')}</span>${k.label}
    </button>`).join('');
  function showSkin() {
    for (const b of $('skins').children) {
      b.classList.toggle('active', b.dataset.skin === skin);
      b.setAttribute('aria-pressed', b.dataset.skin === skin);
    }
  }
  $('skins').onclick = (e) => {
    const b = e.target.closest('[data-skin]');
    if (!b) return;
    skin = b.dataset.skin;
    try { localStorage.setItem('snakecoop.skin', skin); } catch { /* stockage indisponible */ }
    showSkin();
  };
  showSkin();

  // ---------- Options (mémorisées dans le navigateur) ----------

  const QUALITY_HINT = {
    high: 'Ombres fines, contours, pleine résolution.',
    medium: 'Bon compromis, conseillé sur téléphone.',
    low: 'Sans ombres ni contours : le plus fluide.',
  };
  const settings = { quality: isTouch ? 'medium' : 'high', fps: true, minimap: true, names: true };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('snakecoop.settings') || '{}')); } catch { /* ignoré */ }
  if (!QUALITY_HINT[settings.quality]) settings.quality = 'high';
  function saveSettings() {
    try { localStorage.setItem('snakecoop.settings', JSON.stringify(settings)); } catch { /* ignoré */ }
  }
  function applySettings() {
    world.setQuality(settings.quality);
    for (const b of $('quality').children) {
      b.classList.toggle('active', b.dataset.q === settings.quality);
      b.setAttribute('aria-checked', b.dataset.q === settings.quality);
    }
    $('qualityHint').textContent = QUALITY_HINT[settings.quality];
    $('optFps').checked = settings.fps;
    $('optMinimap').checked = settings.minimap;
    $('optNames').checked = settings.names;
    $('fps').classList.toggle('hidden', !settings.fps);
    $('minimap').classList.toggle('hidden', !settings.minimap);
  }
  $('quality').onclick = (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    settings.quality = b.dataset.q;
    saveSettings(); applySettings();
  };
  for (const [id, key] of [['optFps', 'fps'], ['optMinimap', 'minimap'], ['optNames', 'names']]) {
    $(id).onchange = () => { settings[key] = $(id).checked; saveSettings(); applySettings(); };
  }
  const canFullscreen = !!document.documentElement.requestFullscreen;
  $('fullscreen').classList.toggle('hidden', !canFullscreen);
  function fsLabel() { $('fullscreen').textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran'; }
  $('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* refusé par le navigateur */ }
  };
  document.addEventListener('fullscreenchange', fsLabel);
  function openOptions() { applySettings(); fsLabel(); $('options').classList.remove('hidden'); $('closeOptions').focus(); }
  function closeOptions() { $('options').classList.add('hidden'); }
  $('openOptions').onclick = openOptions;
  $('pauseOptions').onclick = openOptions;
  $('closeOptions').onclick = closeOptions;
  $('options').onclick = (e) => { if (e.target === $('options')) closeOptions(); };
  applySettings();

  // ---------- Menu en jeu (pause) ----------

  let pauseOpen = false;
  function sendPause(on) {
    if (solo && ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'pause', on: on ? 1 : 0 }));
  }
  function openPause() {
    if (!myPid || pauseOpen) return;
    pauseOpen = true;
    $('pauseTitle').textContent = solo ? 'Pause' : 'Menu';
    $('pauseHint').textContent = solo
      ? 'La partie est en pause.'
      : 'La partie continue pendant que ce menu est ouvert.';
    $('pause').classList.remove('hidden');
    $('resume').focus();
    sendPause(true);
  }
  function closePause() {
    if (!pauseOpen) return;
    pauseOpen = false;
    $('pause').classList.add('hidden');
    sendPause(false);
  }
  function quitGame() {
    const old = ws;
    ws = null;
    myPid = 0; // pas de « Connexion perdue » : on part volontairement
    if (old) { old.onclose = null; old.close(); }
    if (!solo) history.replaceState(null, '', location.pathname);
    setBusy(false);
    showMenu();
  }
  $('menuBtn').onclick = openPause;
  $('resume').onclick = closePause;
  $('quit').onclick = quitGame;
  // En solo, changer d'onglet ou d'application met le jeu en pause
  document.addEventListener('visibilitychange', () => { if (document.hidden && solo && myPid) openPause(); });
  $('playSolo').onclick = startSolo;
  $('tabSolo').onclick = () => setMode('solo');
  $('tabMulti').onclick = () => setMode('multi');
  setMode(invite ? 'multi' : 'solo'); // Solo par défaut

  function setMode(m) {
    $('modes').classList.toggle('hidden', m !== 'solo');
    $('multiPane').classList.toggle('hidden', m !== 'multi');
    $('menuError').textContent = '';
    if (m === 'multi' && !isTouch) setTimeout(() => $(($('name').value ? 'room' : 'name')).focus(), 0);
  }
  for (const id of ['name', 'room']) {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') start(); });
  }
  $('copyLink').onclick = async () => {
    const url = `${location.origin}${location.pathname}?invite=${roomCode}`;
    const label = $('copyLink').querySelector('span');
    try { await navigator.clipboard.writeText(url); label.textContent = 'Lien copié'; } catch {
      prompt('Lien à partager :', url);
    }
    setTimeout(() => { label.textContent = 'Inviter'; }, 1500);
  };

  function randomCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
    return s;
  }

  function start() {
    const name = $('name').value.trim();
    localStorage.setItem('snakecoop.name', name);
    const room = $('room').value.trim().toUpperCase() || randomCode();
    $('menuError').textContent = '';
    setBusy(true);
    solo = false;
    connect(name, room);
  }

  // Solo : salle privée au code long et aléatoire, jamais affiché ni partagé.
  function startSolo() {
    $('menuError').textContent = '';
    setBusy(true);
    solo = true;
    connect('Toi', randomCode() + randomCode().slice(0, 3));
  }

  function setBusy(b) {
    $('play').disabled = b;
    $('playSolo').disabled = b;
  }

  function connect(name, room) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws?room=${encodeURIComponent(room)}`);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name, room, skin }));
    ws.onmessage = (e) => onMessage(JSON.parse(e.data));
    ws.onclose = () => {
      setBusy(false);
      if (myPid) $('menuError').textContent = 'Connexion perdue.';
      showMenu();
    };
    ws.onerror = () => { $('menuError').textContent = 'Impossible de joindre le serveur.'; };
  }

  function showMenu() {
    myPid = 0; snaps = []; latest = null; offset = null; lastPhase = null;
    pauseOpen = false;
    $('pause').classList.add('hidden');
    $('menu').classList.remove('hidden');
    $('hud').classList.add('hidden');
  }

  function onMessage(msg) {
    if (msg.t === 'welcome') {
      myPid = msg.id; worldR = msg.worldR; roomCode = msg.room;
      $('roomCode').textContent = roomCode;
      $('roomLine').classList.toggle('hidden', solo);
      if (!solo) history.replaceState(null, '', `?room=${roomCode}`);
      $('menu').classList.add('hidden');
      $('hud').classList.remove('hidden');
      setBusy(false);
    } else if (msg.t === 'error') {
      $('menuError').textContent = msg.msg;
      setBusy(false);
      myPid = 0;
      ws.close();
    } else if (msg.t === 's') {
      const now = performance.now();
      const est = now - msg.tm;
      if (offset === null || est < offset || est - offset > 1000) offset = est;
      else offset += (est - offset) * 0.02;
      msg.byId = new Map(msg.snakes.map((s) => [s.i, s]));
      snaps.push(msg);
      if (snaps.length > 30) snaps.shift();
      latest = msg;
      handleEvents(msg.ev || []);
      updateHud(msg);
      updateFx(msg.me.fx);
    }
  }

  // ---------- Entrées ----------

  // Plus d'accélération manuelle : on ne fait que diriger (les bonus Turbo accélèrent)
  const input = { angle: 0, px: 0, py: 0, hasPtr: false, keys: new Set(), useKeys: false };
  let lastSent = { a: 99, b: null, t: 0 };

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    input.useKeys = false;
    input.px = e.clientX; input.py = e.clientY; input.hasPtr = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    input.useKeys = false;
    input.px = e.clientX; input.py = e.clientY; input.hasPtr = true;
  });
  addEventListener('blur', () => { input.keys.clear(); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('options').classList.contains('hidden')) closeOptions();
      else if (pauseOpen) closePause();
      else if (myPid) openPause();
      return;
    }
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD' || e.code === 'KeyQ') {
      input.keys.add(e.code); input.useKeys = true;
    }
  });
  addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
  });

  function updateInput(dt) {
    if (input.useKeys) {
      let d = 0;
      if (input.keys.has('ArrowLeft') || input.keys.has('KeyA') || input.keys.has('KeyQ')) d -= 1;
      if (input.keys.has('ArrowRight') || input.keys.has('KeyD')) d += 1;
      input.angle += d * 3.6 * dt;
    }
    const now = performance.now();
    if (!ws || ws.readyState !== 1 || !myPid || pauseOpen) return;
    const da = Math.abs(Math.atan2(Math.sin(input.angle - lastSent.a), Math.cos(input.angle - lastSent.a)));
    if (da > 0.015 && now - lastSent.t > 33) {
      ws.send(JSON.stringify({ t: 'in', a: Math.round(input.angle * 1000) / 1000 }));
      lastSent = { a: input.angle, t: now };
    }
  }

  // ---------- Événements et HUD ----------

  function feed(text, cls) {
    const el = document.createElement('div');
    el.textContent = text;
    if (cls) el.className = cls;
    const f = $('feed');
    f.appendChild(el);
    while (f.children.length > 5) f.firstChild.remove();
    setTimeout(() => { el.style.opacity = '0'; }, 4000);
    setTimeout(() => el.remove(), 5000);
  }

  let bannerTimer = 0;
  function banner(html, ms = 2200) {
    const b = $('banner');
    b.innerHTML = html;
    b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('show'), ms);
  }

  // Petit bandeau quand on ramasse un bonus
  let toastTimer = 0;
  function toast(info) {
    const t = $('toast');
    t.innerHTML = `<svg style="color:${info.css}"><use href="#${info.icon}"/></svg>${info.name} !`;
    t.classList.remove('show');
    void t.offsetWidth; // relance l'animation
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1400);
  }

  // Bonus actifs et temps restant, en bas de l'écran
  function updateFx(fx) {
    const bar = $('fxBar');
    const html = (fx || []).map((left, k) => {
      if (!(left > 0)) return '';
      const info = POWERUP_INFO[k];
      return `<div class="fx" style="--c:${info.css}"><svg><use href="#${info.icon}"/></svg><b>${Math.ceil(left)}</b></div>`;
    }).join('');
    if (bar.dataset.h !== html) { bar.dataset.h = html; bar.innerHTML = html; }
  }

  function handleEvents(evs) {
    for (const e of evs) {
      if (e.k === 'd') {
        burst(e.x, e.y, e.h, e.vb ? 26 : 40);
        if (!e.vb) feed(e.by ? `${e.v} a été éliminé par ${e.by}` : `${e.v} s'est écrasé contre la bordure`, 'bad');
        else if (e.by && !e.bb) feed(`${e.by} a éliminé ${e.v} !`, 'good');
      } else if (e.k === 'wave') {
        banner(`VAGUE ${e.w}<small>${e.w % 5 === 0 ? 'Un Léviathan approche…' : solo ? 'Bonne chance !' : 'Restez groupés !'}</small>`);
      } else if (e.k === 'pu') {
        const info = POWERUP_INFO[e.t];
        if (!info) continue;
        burst(e.x, e.y, [45, 355, 190][e.t], 24);
        if (e.p === myPid) toast(info);
        else if (!solo) feed(`${e.n} a pris ${info.name}`, 'good');
      } else if (e.k === 'clear') {
        banner(`VAGUE ${e.w} TERMINÉE<small>+1 vie${solo ? '' : " d'équipe"} · bonus ${250 * e.w} pts</small>`);
      }
    }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function updateHud(s) {
    const t = s.team;
    $('waveLine').textContent = t.w === 0 ? 'Préparation' : `Vague ${t.w}`;
    $('phaseLine').textContent = t.ph === 'break'
      ? `Prochaine vague dans ${t.pe}s`
      : t.ph === 'wave' ? `${t.bl} ennemi${t.bl > 1 ? 's' : ''} restant${t.bl > 1 ? 's' : ''}` : 'Partie terminée';
    const team = solo ? '' : " d'équipe";
    const lives = $('livesLine');
    const key = `${t.l}|${team}`;
    if (lives.dataset.k !== key) {
      lives.dataset.k = key;
      lives.classList.toggle('out', t.l <= 0);
      lives.title = `${t.l} vie${t.l > 1 ? 's' : ''}${team}`;
      lives.innerHTML = t.l > 0
        ? '<svg><use href="#i-heart"/></svg>'.repeat(Math.min(t.l, 5)) + (t.l > 5 ? `<b>×${t.l}</b>` : '')
        : `Plus de vies${team}`;
    }
    $('scoreLine').textContent = `${t.sc.toLocaleString('fr-FR')} pts` + (solo ? '' : ` · ${t.np} joueur${t.np > 1 ? 's' : ''}`);

    const lb = $('lb');
    lb.innerHTML = s.lb.map(([n, m, bot, pid]) =>
      `<li class="${bot ? 'bot' : pid === myPid ? 'me' : 'ally'}"><span>${esc(n)}</span><span>${m}</span></li>`).join('');

    const kills = `<b>${s.me.k}</b>élimination${s.me.k > 1 ? 's' : ''}`;
    $('mePanel').innerHTML = s.me.s ? `<b>${s.me.m}</b>de long · ${kills}` : kills;

    const c = $('center');
    if (t.ph === 'over') {
      c.innerHTML = `<div class="big red">${solo ? "PARTIE TERMINÉE" : "ÉQUIPE VAINCUE"}</div>Vague ${t.w} atteinte · score ${t.sc.toLocaleString('fr-FR')}<br>Nouvelle partie dans ${t.pe}s`;
    } else if (!s.me.s) {
      const who = s.me.kb ? `Éliminé par ${esc(s.me.kb)}` : 'Éliminé';
      c.innerHTML = `<div class="big">${who}</div>` + (t.l > 0
        ? `Réapparition${t.np > 1 ? " près d'un coéquipier" : ''} dans ${s.me.rs}s`
        : "Plus de vies d'équipe… tes coéquipiers doivent finir la vague pour te ramener !");
    } else {
      c.innerHTML = '';
    }
    if (lastPhase === 'over' && t.ph !== 'over') banner('NOUVELLE PARTIE<small>Bonne chance !</small>');
    lastPhase = t.ph;
  }

  // ---------- Interpolation ----------

  function lerpAngle(a, b, t) {
    const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    return a + d * t;
  }

  function interpolated(now) {
    if (!snaps.length) return null;
    const rt = now - offset - INTERP_DELAY;
    let a = null, b = null;
    for (let i = snaps.length - 1; i >= 0; i--) {
      if (snaps[i].tm <= rt) { a = snaps[i]; b = snaps[i + 1] || snaps[i]; break; }
    }
    if (!a) { a = b = snaps[0]; }
    const span = b.tm - a.tm;
    const t = span > 0 ? Math.min(1, Math.max(0, (rt - a.tm) / span)) : 0;
    const out = [];
    for (const sb of b.snakes) {
      const sa = a.byId.get(sb.i);
      if (!sa || t >= 1) { out.push(sb); continue; }
      const n = sb.p.length;
      const p = new Array(n);
      for (let k = 0; k < n; k++) {
        p[k] = k < sa.p.length ? sa.p[k] + (sb.p[k] - sa.p[k]) * t : sb.p[k];
      }
      out.push({ ...sb, p, r: sa.r + (sb.r - sa.r) * t, a: lerpAngle(sa.a, sb.a, t) });
    }
    const cam = [a.me.cam[0] + (b.me.cam[0] - a.me.cam[0]) * t, a.me.cam[1] + (b.me.cam[1] - a.me.cam[1]) * t];
    return { snakes: out, food: b.food, pu: b.pu || [], me: b.me, team: b.team, cam };
  }

  // ---------- Particules ----------

  function burst(x, y, hue, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 60 + Math.random() * 220;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, hue, r: 2 + Math.random() * 4 });
    }
  }

  // ---------- Rendu ----------

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    world.resize(W, H);
  }
  addEventListener('resize', resize);
  resize();

  // Serpent de démonstration derrière le menu : aperçu du skin choisi
  const demoFood = [];
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, d = 150 + Math.random() * 650;
    demoFood.push(Math.cos(a) * d, Math.sin(a) * d, 4 + Math.floor(Math.random() * 4), Math.floor(Math.random() * 360));
  }
  function demoSnake(now) {
    const RX = 420, RY = 230, r = 24, n = 44, du = 0.058, u0 = now / 2400;
    const p = [];
    for (let k = 0; k < n; k++) {
      const u = u0 - k * du;
      p.push(Math.cos(u) * RX, Math.sin(u) * RY);
    }
    const a = Math.atan2(Math.cos(u0) * RY, -Math.sin(u0) * RX);
    return { i: -1, n: '', h: 195, k: skin, r, a, b: 0, t: 0, g: 0, p };
  }

  // Compteur de FPS discret, mis à jour deux fois par seconde
  const fpsEl = $('fps');
  let fpsFrames = 0, fpsSince = performance.now();
  function countFps(now) {
    fpsFrames++;
    if (now - fpsSince < 500) return;
    const fps = Math.round((fpsFrames * 1000) / (now - fpsSince));
    fpsEl.textContent = `${fps} FPS`;
    fpsEl.className = fps < 30 ? 'low' : fps < 50 ? 'mid' : '';
    fpsFrames = 0; fpsSince = now;
  }

  let lastFrame = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    countFps(now);

    const st = latest ? interpolated(now) : null;
    let mine = null, snakes, food;
    if (st) {
      mine = st.snakes.find((s) => s.i === st.me.s) || null;
      if (mine) { cam.x = mine.p[0]; cam.y = mine.p[1]; } else {
        cam.x += (st.cam[0] - cam.x) * Math.min(1, dt * 4);
        cam.y += (st.cam[1] - cam.y) * Math.min(1, dt * 4);
      }
      const r = mine ? mine.r : 12;
      const targetZoom = Math.max(0.7, Math.min(1, 1 - (r - 12) * 0.012));
      cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2);
      snakes = st.snakes; food = st.food;
      if (worldR !== world.worldR) world.setWorldR(worldR);
    } else {
      // Le panneau du menu occupe la gauche (ou le bas sur téléphone) : le serpent se montre à côté
      const narrow = W <= 760 || (H <= 520 && W > H);
      cam.x = narrow ? 0 : -Math.min(420, W * 0.28); cam.y = narrow ? 260 : 0; cam.zoom = narrow ? 0.95 : 1.1;
      snakes = [demoSnake(now)]; food = demoFood;
    }

    world.setView(cam.x, cam.y, st ? cam.zoom * GAME_ZOOM : cam.zoom);
    // Viser : direction entre la tête et le point du sol sous le pointeur
    if (mine && input.hasPtr && !input.useKeys) {
      const g = world.screenToGround(input.px, input.py);
      if (g) input.angle = Math.atan2(g.y - mine.p[1], g.x - mine.p[0]);
    }
    updateInput(dt);

    world.update(snakes, food, now, st ? st.pu : []);
    // Turbo : étincelles dorées qui s'échappent derrière la tête
    if (st) {
      for (const s of st.snakes) {
        if (!(s.f & 1) || Math.random() > 0.6) continue;
        const k = Math.min(s.p.length / 2 - 1, 2 + Math.floor(Math.random() * 4));
        particles.push({
          x: s.p[k * 2] + (Math.random() - 0.5) * s.r, y: s.p[k * 2 + 1] + (Math.random() - 0.5) * s.r,
          vx: -Math.cos(s.a) * 80, vy: -Math.sin(s.a) * 80, life: 0.7, hue: 45, r: 2 + Math.random() * 2.5,
        });
      }
    }
    world.render();

    // Calque 2D
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    if (st && settings.names) {
      ctx.font = '800 13px Nunito, system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(5,7,15,0.85)';
      for (const s of st.snakes) {
        const isMe = s.i === st.me.s;
        const pr = world.project(s.p[0], s.p[1], s.r * 2.6);
        if (!pr.front) continue;
        const label = s.t || isMe ? s.n : `★ ${s.n}`;
        ctx.fillStyle = s.t ? '#ff9aa4' : isMe ? '#ffc23d' : '#5ff0b5';
        ctx.strokeText(label, pr.x, pr.y);
        ctx.fillText(label, pr.x, pr.y);
      }
    }

    // Particules
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy *= 0.94;
      p.life -= dt * 1.4;
      if (p.life <= 0) continue;
      const pr = world.project(p.x, p.y, 12 + (1 - p.life) * 30);
      if (!pr.front) continue;
      ctx.fillStyle = `hsla(${p.hue},100%,65%,${p.life})`;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, p.r * world.pxPerUnit, 0, Math.PI * 2); ctx.fill();
    }
    particles = particles.filter((p) => p.life > 0);

    if (st) {
      // Flèches vers les coéquipiers hors écran
      for (const [pid, name, x, y, hue] of st.team.al) {
        if (pid === myPid) continue;
        const pr = world.project(x, y, 0);
        if (pr.front && pr.x > 0 && pr.x < W && pr.y > 0 && pr.y < H) continue;
        let a = Math.atan2(pr.y - H / 2, pr.x - W / 2);
        if (!pr.front) a += Math.PI;
        const m = 40;
        const k = Math.min((W / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
        const ax = W / 2 + Math.cos(a) * k, ay = H / 2 + Math.sin(a) * k;
        ctx.save();
        ctx.translate(ax, ay); ctx.rotate(a);
        ctx.fillStyle = `hsl(${hue},80%,60%)`;
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(200,255,230,0.9)';
        const dist = Math.round(Math.hypot(x - cam.x, y - cam.y) / 10);
        ctx.fillText(`${name} · ${dist}m`, ax - Math.cos(a) * 26, ay - Math.sin(a) * 26 + 4);
      }
      if (settings.minimap) drawMinimap(st, mine);
    }
  }

  function drawMinimap(st, mine) {
    const S = mini.width, c = S / 2, k = (S / 2 - 6) / worldR;
    mctx.clearRect(0, 0, S, S);
    mctx.strokeStyle = 'rgba(255,70,90,0.6)';
    mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(c, c, worldR * k, 0, Math.PI * 2); mctx.stroke();
    const bh = st.team.bh;
    mctx.fillStyle = 'rgba(255,90,90,0.9)';
    for (let i = 0; i < bh.length; i += 2) mctx.fillRect(c + bh[i] * k - 1.5, c + bh[i + 1] * k - 1.5, 3, 3);
    const pw = st.team.pw || [];
    for (let i = 0; i < pw.length; i += 3) {
      mctx.fillStyle = POWERUP_INFO[pw[i + 2]].css;
      mctx.fillRect(c + pw[i] * k - 2.5, c + pw[i + 1] * k - 2.5, 5, 5);
    }
    for (const [pid, , x, y, hue] of st.team.al) {
      mctx.fillStyle = pid === myPid ? '#fff' : `hsl(${hue},80%,60%)`;
      mctx.beginPath(); mctx.arc(c + x * k, c + y * k, pid === myPid ? 4 : 3.5, 0, Math.PI * 2); mctx.fill();
    }
    if (!mine) {
      mctx.strokeStyle = '#fff';
      mctx.beginPath(); mctx.arc(c + cam.x * k, c + cam.y * k, 5, 0, Math.PI * 2); mctx.stroke();
    }
  }

  requestAnimationFrame(frame);
})();
