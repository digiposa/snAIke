'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const mini = $('minimap');
  const mctx = mini.getContext('2d');

  const INTERP_DELAY = 110; // ms de retard volontaire pour lisser
  const isTouch = matchMedia('(pointer: coarse)').matches;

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
  let gridPattern = null;

  // ---------- Menu ----------

  const params = new URLSearchParams(location.search);
  $('name').value = localStorage.getItem('snakecoop.name') || '';
  $('room').value = (params.get('room') || '').toUpperCase();
  $('newRoom').onclick = () => { $('room').value = randomCode(); };
  $('play').onclick = start;
  $('playSolo').onclick = startSolo;
  $('tabSolo').onclick = () => setMode('solo');
  $('tabMulti').onclick = () => setMode('multi');
  setMode(params.get('room') ? 'multi' : 'solo');

  function setMode(m) {
    $('tabSolo').classList.toggle('active', m === 'solo');
    $('tabMulti').classList.toggle('active', m === 'multi');
    $('soloPane').classList.toggle('hidden', m !== 'solo');
    $('multiPane').classList.toggle('hidden', m !== 'multi');
    $('menuError').textContent = '';
  }
  for (const id of ['name', 'room']) {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') start(); });
  }
  $('copyLink').onclick = async () => {
    const url = `${location.origin}${location.pathname}?room=${roomCode}`;
    try { await navigator.clipboard.writeText(url); $('copyLink').textContent = 'Copié !'; } catch {
      prompt('Lien à partager :', url);
    }
    setTimeout(() => { $('copyLink').textContent = 'Copier le lien'; }, 1500);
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
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name, room }));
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
      $('boostBtn').classList.toggle('hidden', !isTouch);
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
    }
  }

  // ---------- Entrées ----------

  const input = { angle: 0, boost: false, kbBoost: false, ptrBoost: false, touchBoost: false, keys: new Set(), useKeys: false };
  let lastSent = { a: 99, b: null, t: 0 };

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    input.useKeys = false;
    input.angle = Math.atan2(e.clientY - H / 2, e.clientX - W / 2);
  });
  canvas.addEventListener('pointerdown', (e) => {
    input.useKeys = false;
    input.angle = Math.atan2(e.clientY - H / 2, e.clientX - W / 2);
    if (e.pointerType === 'mouse' && e.button === 0) input.ptrBoost = true;
  });
  addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') input.ptrBoost = false; });
  addEventListener('blur', () => { input.ptrBoost = input.kbBoost = input.touchBoost = false; input.keys.clear(); });
  addEventListener('keydown', (e) => {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    if (e.code === 'Space') { input.kbBoost = true; e.preventDefault(); }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD' || e.code === 'KeyQ') {
      input.keys.add(e.code); input.useKeys = true;
    }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'Space') input.kbBoost = false;
    input.keys.delete(e.code);
  });
  const bb = $('boostBtn');
  bb.addEventListener('pointerdown', (e) => { e.stopPropagation(); input.touchBoost = true; bb.classList.add('on'); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    bb.addEventListener(ev, () => { input.touchBoost = false; bb.classList.remove('on'); });
  }

  function updateInput(dt) {
    if (input.useKeys) {
      let d = 0;
      if (input.keys.has('ArrowLeft') || input.keys.has('KeyA') || input.keys.has('KeyQ')) d -= 1;
      if (input.keys.has('ArrowRight') || input.keys.has('KeyD')) d += 1;
      input.angle += d * 3.6 * dt;
    }
    input.boost = input.ptrBoost || input.kbBoost || input.touchBoost;
    const now = performance.now();
    if (!ws || ws.readyState !== 1 || !myPid) return;
    const da = Math.abs(Math.atan2(Math.sin(input.angle - lastSent.a), Math.cos(input.angle - lastSent.a)));
    if ((da > 0.015 || input.boost !== lastSent.b) && now - lastSent.t > 33) {
      ws.send(JSON.stringify({ t: 'in', a: Math.round(input.angle * 1000) / 1000, b: input.boost ? 1 : 0 }));
      lastSent = { a: input.angle, b: input.boost, t: now };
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

  function handleEvents(evs) {
    for (const e of evs) {
      if (e.k === 'd') {
        burst(e.x, e.y, e.h, e.vb ? 26 : 40);
        if (!e.vb) feed(e.by ? `${e.v} a été éliminé par ${e.by}` : `${e.v} s'est écrasé contre la bordure`, 'bad');
        else if (e.by && !e.bb) feed(`${e.by} a éliminé ${e.v} !`, 'good');
      } else if (e.k === 'wave') {
        banner(`VAGUE ${e.w}<small>${e.w % 5 === 0 ? 'Un Léviathan approche…' : solo ? 'Bonne chance !' : 'Restez groupés !'}</small>`);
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
    $('livesLine').textContent = t.l > 0 ? '❤'.repeat(t.l) + `  ${t.l} vie${t.l > 1 ? 's' : ''}${team}` : `Plus de vies${team} !`;
    $('scoreLine').textContent = `Score${team} : ${t.sc.toLocaleString('fr-FR')}` + (solo ? '' : ` · ${t.np} joueur${t.np > 1 ? 's' : ''}`);

    const lb = $('lb');
    lb.innerHTML = s.lb.map(([n, m, bot, pid]) =>
      `<li class="${bot ? 'bot' : pid === myPid ? 'me' : 'ally'}"><span>${esc(n)}</span><span>${m}</span></li>`).join('');

    $('mePanel').textContent = s.me.s ? `Longueur ${s.me.m} · ${s.me.k} élimination${s.me.k > 1 ? 's' : ''}` : `${s.me.k} élimination${s.me.k > 1 ? 's' : ''}`;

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
    return { snakes: out, food: b.food, me: b.me, team: b.team, cam };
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
  }
  addEventListener('resize', resize);
  resize();

  function makeGridPattern() {
    const s = 60, h = Math.sqrt(3) * s;
    const c = document.createElement('canvas');
    c.width = s * 3; c.height = Math.round(h);
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(120,150,210,0.07)';
    g.lineWidth = 2;
    const hex = (cx, cy) => {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 3 * i;
        g.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
      }
      g.closePath(); g.stroke();
    };
    for (const [x, y] of [[0, 0], [s * 3, 0], [0, h], [s * 3, h], [s * 1.5, h / 2]]) hex(x, y);
    return ctx.createPattern(c, 'repeat');
  }

  function snakePath(p) {
    const n = p.length / 2;
    ctx.beginPath();
    ctx.moveTo(p[(n - 1) * 2], p[(n - 1) * 2 + 1]);
    for (let i = n - 2; i > 0; i--) {
      const x = p[i * 2], y = p[i * 2 + 1];
      const mx = (x + p[(i - 1) * 2]) / 2, my = (y + p[(i - 1) * 2 + 1]) / 2;
      ctx.quadraticCurveTo(x, y, mx, my);
    }
    ctx.lineTo(p[0], p[1]);
  }

  function drawSnake(s, isMe, now) {
    const p = s.p;
    if (p.length < 2) return;
    const r = s.r, h = s.h;
    const ally = !s.t;
    ctx.save();
    if (s.g) ctx.globalAlpha = 0.45 + 0.25 * Math.sin(now / 90);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    snakePath(p);
    if (s.b) {
      ctx.strokeStyle = `hsla(${h},100%,65%,0.28)`;
      ctx.lineWidth = r * 2 + 18;
      ctx.stroke();
    }
    ctx.strokeStyle = ally ? `hsl(${h},55%,22%)` : `hsl(${h},70%,18%)`;
    ctx.lineWidth = r * 2 + 4;
    ctx.stroke();
    ctx.strokeStyle = `hsl(${h},78%,${ally ? 52 : 46}%)`;
    ctx.lineWidth = r * 2;
    ctx.stroke();
    ctx.setLineDash([r * 0.9, r * 1.5]);
    ctx.strokeStyle = `hsl(${h},90%,${ally ? 68 : 60}%)`;
    ctx.lineWidth = r * 1.2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Tête et yeux
    const hx = p[0], hy = p[1], a = s.a;
    ctx.fillStyle = `hsl(${h},78%,${ally ? 56 : 48}%)`;
    ctx.beginPath(); ctx.arc(hx, hy, r * 1.05, 0, Math.PI * 2); ctx.fill();
    const look = isMe ? input.angle : a;
    for (const side of [-1, 1]) {
      const ex = hx + Math.cos(a) * r * 0.45 + Math.cos(a + side * Math.PI / 2) * r * 0.48;
      const ey = hy + Math.sin(a) * r * 0.45 + Math.sin(a + side * Math.PI / 2) * r * 0.48;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, r * 0.36, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = s.t ? '#a00' : '#111';
      ctx.beginPath(); ctx.arc(ex + Math.cos(look) * r * 0.15, ey + Math.sin(look) * r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawName(s, isMe) {
    const fs = 13 / cam.zoom;
    ctx.font = `600 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = s.t ? 'rgba(255,140,140,0.85)' : isMe ? '#fff' : 'rgba(150,255,205,0.95)';
    const label = s.t ? s.n : (isMe ? s.n : `★ ${s.n}`);
    ctx.fillText(label, s.p[0], s.p[1] - s.r - 10 / cam.zoom);
  }

  let lastFrame = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    updateInput(dt);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0e17';
    ctx.fillRect(0, 0, W, H);
    if (!gridPattern) gridPattern = makeGridPattern();

    const st = latest ? interpolated(now) : null;
    let mine = null;
    if (st) {
      mine = st.snakes.find((s) => s.i === st.me.s) || null;
      if (mine) { cam.x = mine.p[0]; cam.y = mine.p[1]; } else {
        cam.x += (st.cam[0] - cam.x) * Math.min(1, dt * 4);
        cam.y += (st.cam[1] - cam.y) * Math.min(1, dt * 4);
      }
      const r = mine ? mine.r : 12;
      const targetZoom = Math.max(0.7, Math.min(1, 1 - (r - 12) * 0.012));
      cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2);
    } else {
      cam.x = Math.cos(now / 8000) * 600; cam.y = Math.sin(now / 8000) * 600;
    }
    const scale = cam.zoom * Math.hypot(W, H) / 2 / 800;

    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (W / 2 - cam.x * scale), dpr * (H / 2 - cam.y * scale));
    const vw = W / scale / 2, vh = H / scale / 2;

    // Fond
    ctx.fillStyle = gridPattern;
    ctx.fillRect(cam.x - vw, cam.y - vh, vw * 2, vh * 2);
    // Hors-zone
    ctx.beginPath();
    ctx.rect(cam.x - vw, cam.y - vh, vw * 2, vh * 2);
    ctx.arc(0, 0, worldR, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(255,40,70,0.12)';
    ctx.fill('evenodd');
    ctx.beginPath();
    ctx.arc(0, 0, worldR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,70,90,0.7)';
    ctx.lineWidth = 8;
    ctx.stroke();

    if (st) {
      // Nourriture
      const f = st.food;
      const pulse = now / 300;
      for (let i = 0; i < f.length; i += 4) {
        const x = f[i], y = f[i + 1], r = f[i + 2], h = f[i + 3];
        const k = 1 + 0.15 * Math.sin(pulse + i);
        ctx.fillStyle = `hsla(${h},100%,60%,0.18)`;
        ctx.beginPath(); ctx.arc(x, y, r * 2.2 * k, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `hsl(${h},100%,66%)`;
        ctx.beginPath(); ctx.arc(x, y, r * k, 0, Math.PI * 2); ctx.fill();
      }

      // Serpents : le mien en dernier pour qu'il soit au-dessus
      const sorted = st.snakes.slice().sort((a, b) => (a.i === st.me.s) - (b.i === st.me.s));
      for (const s of sorted) drawSnake(s, s.i === st.me.s, now);
      for (const s of sorted) drawName(s, s.i === st.me.s);
    }

    // Particules
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy *= 0.94;
      p.life -= dt * 1.4;
      if (p.life <= 0) continue;
      ctx.fillStyle = `hsla(${p.hue},100%,65%,${p.life})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    particles = particles.filter((p) => p.life > 0);

    // Flèches vers les coéquipiers hors écran
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (st) {
      for (const [pid, name, x, y, hue] of st.team.al) {
        if (pid === myPid) continue;
        const sx = W / 2 + (x - cam.x) * scale, sy = H / 2 + (y - cam.y) * scale;
        if (sx > 0 && sx < W && sy > 0 && sy < H) continue;
        const a = Math.atan2(sy - H / 2, sx - W / 2);
        const m = 40;
        const k = Math.min((W / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
        const ax = W / 2 + Math.cos(a) * k, ay = H / 2 + Math.sin(a) * k;
        ctx.save();
        ctx.translate(ax, ay); ctx.rotate(a);
        ctx.fillStyle = `hsl(${hue},80%,60%)`;
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(200,255,230,0.9)';
        const dist = Math.round(Math.hypot(x - cam.x, y - cam.y) / 10);
        ctx.fillText(`${name} · ${dist}m`, ax - Math.cos(a) * 26, ay - Math.sin(a) * 26 + 4);
      }
      drawMinimap(st, mine);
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
