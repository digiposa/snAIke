// Client du jeu : menu, réseau, entrées, HUD. Le rendu 3D est dans render3d.js.
import { World3D } from './render3d.js';
import { SKIN_LIST, loadModels } from './skins.js';
import { POWERUP_INFO } from './powerups.js';
import { Sound } from './audio.js';
import { SkinPreview } from './preview.js';
import { profile } from './profile.js';
import { CATALOG, UPGRADES, xpForLevel } from '../src/progress.js';
import { C as SIM, turnRateFor } from '../src/game.js';
import { BY_ID as BOON, RARITY } from '../src/boons.js';
import { MODES, SOLO_MODES } from '../src/modes.js';
import { CHAPTERS, LEVEL as ADV_LEVEL, LEVELS as ADV_LEVELS, STAR_COINS, starTexts, levelUnlocked } from '../src/adventure.js';
import * as RPG from '../src/rpg.js';

(() => {
  const $ = (id) => document.getElementById(id);
  // Grands nombres en format court : 98 765, 123 k, 4,56 M, 7,8 Md, puis notation scientifique
  function fmt(n) {
    n = Math.floor(n || 0);
    const a = Math.abs(n);
    const d = (v, k) => (v / k).toLocaleString('fr-FR', { maximumFractionDigits: v / k < 10 ? 2 : v / k < 100 ? 1 : 0 });
    if (a < 100000) return n.toLocaleString('fr-FR');
    if (a < 1e6) return `${d(n, 1e3)} k`;
    if (a < 1e9) return `${d(n, 1e6)} M`;
    if (a < 1e12) return `${d(n, 1e9)} Md`;
    return n.toExponential(2).replace('.', ',').replace('e+', 'e');
  }
  const canvas = $('game'); // calque 2D par-dessus la 3D : noms, particules, flèches
  const ctx = canvas.getContext('2d');
  const mini = $('minimap');
  const mctx = mini.getContext('2d');

  const INTERP_DELAY = 100; // ms de retard volontaire pour lisser les autres serpents
  const GAME_ZOOM = 1.9; // caméra 3D plus proche qu'en 2D pour bien voir les skins
  let zoomNow = 1; // niveau de zoom choisi (options), atteint en douceur
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const world = new World3D($('gl'), { lowPower: isTouch });
  const sound = new Sound();
  let myName = '', lastMass = 0, lastMeId = 0;
  loadModels();

  let ws = null;
  let myPid = 0;
  let worldR = 2400;
  let roomCode = '';
  let solo = false;
  let lastMode = 'solo';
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

  // ---------- Skin et progression ----------
  // Le skin joué est celui « équipé » dans le profil (le serveur vérifie qu'il est possédé).

  let skin = 'classic', variant = '';
  const SWATCH = {
    classic: ['#4cc9f0', '#a5e8ff', '#1b6f8f'],
    dragon: ['#c81e14', '#ffc23d', '#7a0c0c'],
    robot: ['#c3cbd9', '#38d6f5', '#4a5368'],
    bee: ['#ffc21a', '#1c1c22', '#ffe27a'],
    candy: ['#ff5fa2', '#fff1f7', '#7ad7ff'],
    jungle: ['#2f9e44', '#69db7c', '#2b8a3e'],
    lava: ['#3a2219', '#ff6a1a', '#ffc23d'],
    frost: ['#bfefff', '#8fd6ff', '#e9fbff'],
    tiger: ['#ff8c1a', '#1c1c22', '#fff4e6'],
    shark: ['#5b7f9e', '#f1f3f5', '#4a6b88'],
    skeleton: ['#f1ede2', '#111015', '#ff3b30'],
    unicorn: ['#ff8fd1', '#ffe066', '#b197fc'],
    galaxy: ['#1b1446', '#9b8cff', '#ffffff'],
  };
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  const coinIcon = '<svg><use href="#i-coin"/></svg>';
  const owns = (item) => !!(profile.data && profile.data.owned[item]) || item === 'classic';
  function swatch(id, tint) {
    const cols = tint ? [hex(tint), ...SWATCH[id].slice(1)] : SWATCH[id] || [];
    return `<span class="swatch">${cols.map((c) => `<i style="background:${c}"></i>`).join('')}</span>`;
  }
  // Choix du serpent. Écran titre : skin actuel + flèches pour passer d'un skin possédé à l'autre.
  // « Mes skins » : grille de tous les skins, un clic pour équiper, pastilles pour les couleurs.
  const skinName = (id, v) => {
    const def = CATALOG.skins[id];
    const x = v && def.variants.find((y) => y.id === v);
    return { name: x ? x.name : def.name, tint: x ? x.tint : 0 };
  };
  // Tous les looks possédés (skin, ou skin + variante), dans l'ordre de la liste
  function ownedLooks() {
    const out = [];
    for (const k of SKIN_LIST) {
      if (!owns(k.id)) continue;
      out.push({ skin: k.id, variant: '' });
      for (const v of CATALOG.skins[k.id].variants) if (owns(`${k.id}:${v.id}`)) out.push({ skin: k.id, variant: v.id });
    }
    return out;
  }
  function renderSkins() {
    const cur = skinName(skin, variant);
    const total = SKIN_LIST.length;
    const mine = SKIN_LIST.filter((k) => owns(k.id)).length;
    $('skinCurrent').innerHTML = `${swatch(skin, cur.tint)}<span class="nm">${cur.name}</span><span class="ct">${mine}/${total}</span>`;
    if (!$('skinsModal').classList.contains('hidden')) renderSkinsGrid();
  }
  async function equipLook(look) {
    if (look.skin === skin && look.variant === variant) return;
    skin = look.skin; variant = look.variant;
    renderSkins();
    sound.play('select');
    if (profile.data) await profile.action('equip', look);
  }
  function stepSkin(dir) {
    const looks = ownedLooks();
    if (looks.length < 2) { openSkins(); return; }
    let i = looks.findIndex((l) => l.skin === skin && l.variant === variant);
    i = (i + dir + looks.length) % looks.length;
    equipLook(looks[i]);
  }
  $('skinPrev').onclick = () => stepSkin(-1);
  $('skinNext').onclick = () => stepSkin(1);
  $('skinCurrent').onclick = () => openSkins();
  $('openSkins').onclick = () => openSkins();
  $('closeSkins').onclick = () => $('skinsModal').classList.add('hidden');
  // Flèches gauche / droite du clavier sur l'écran titre
  addEventListener('keydown', (e) => {
    if (myPid || document.activeElement?.tagName === 'INPUT') return;
    if (!document.querySelector('.modal:not(.hidden)') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      stepSkin(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });

  // ---------- Aperçu 3D partagé par la boutique et « Mes skins » ----------
  const pv = new SkinPreview();
  let pvItem = 'classic';
  const itemOf = (sk, v) => (v ? `${sk}:${v}` : sk);
  const vIndex = (sk, v) => (v ? CATALOG.skins[sk].variants.findIndex((x) => x.id === v) + 1 : 0);
  function previewItem(item) {
    pvItem = item;
    const [sk, v = ''] = item.split(':');
    pv.show(sk, vIndex(sk, v));
    const def = CATALOG.skins[sk];
    const vdef = v && def.variants.find((x) => x.id === v);
    const coins = profile.data ? profile.data.coins : 0;
    const price = vdef ? vdef.price : def.price;
    $('pvName').textContent = vdef ? vdef.name : def.name;
    const act = $('pvAct');
    act.disabled = false;
    act.className = 'btn primary';
    if (skin === sk && variant === v) {
      $('pvSub').textContent = 'Ton serpent actuel'; act.textContent = 'Équipé'; act.disabled = true; act.className = 'btn secondary';
    } else if (owns(item)) {
      $('pvSub').textContent = 'Débloqué'; act.textContent = 'Équiper'; act.className = 'btn secondary';
    } else if (vdef && !owns(sk)) {
      $('pvSub').textContent = `Débloque d'abord ${def.name}`; act.textContent = `${def.name} : ${def.price}`; act.disabled = true;
    } else {
      $('pvSub').textContent = coins < price ? `Il te manque ${price - coins} pièces` : 'À débloquer';
      act.innerHTML = `${coinIcon}${price}`; act.disabled = coins < price;
    }
    for (const el of document.querySelectorAll('[data-item]')) el.classList.toggle('previewing', el.dataset.item === item);
  }
  function mountPreview(modal) {
    modal.querySelector('.pvSlot').appendChild($('pvBox'));
    pv.mount($('pvBox'));
    previewItem(itemOf(skin, variant));
  }
  $('pvAct').onclick = async () => {
    const [sk, v = ''] = pvItem.split(':');
    let err = '';
    if (owns(pvItem)) await equipLook({ skin: sk, variant: v });
    else {
      err = await profile.action('buy', { item: pvItem });
      if (!err) sound.play('clear');
    }
    $('shopError').textContent = err; $('skinsError').textContent = err;
    previewItem(pvItem);
  };
  // L'aperçu s'arrête quand les deux fenêtres sont fermées
  const pvWatch = new MutationObserver(() => {
    if ($('shop').classList.contains('hidden') && $('skinsModal').classList.contains('hidden')) pv.stop();
  });
  pvWatch.observe($('shop'), { attributes: true, attributeFilter: ['class'] });
  pvWatch.observe($('skinsModal'), { attributes: true, attributeFilter: ['class'] });
  profile.onChange(() => { if (pv.running) previewItem(pvItem); });

  function openSkins() {
    $('skinsError').textContent = '';
    renderSkinsGrid();
    $('skinsModal').classList.remove('hidden');
    mountPreview($('skinsModal'));
  }
  function renderSkinsGrid() {
    const coins = profile.data ? profile.data.coins : 0;
    $('skinsCoins').textContent = coins;
    // Possédés d'abord, puis les autres du moins cher au plus cher
    const list = SKIN_LIST.slice().sort((a, b) => (owns(b.id) - owns(a.id)) || (CATALOG.skins[a.id].price - CATALOG.skins[b.id].price));
    $('skinsGrid').innerHTML = list.map((k) => {
      const def = CATALOG.skins[k.id];
      const owned = owns(k.id);
      const on = skin === k.id;
      const shown = on ? skinName(k.id, variant) : { name: def.name, tint: 0 };
      let dots = '';
      if (owned && def.variants.length) {
        const all = [{ id: '', tint: 0, price: 0 }, ...def.variants];
        dots = `<div class="vdots">${all.map((v) => {
          const item = v.id ? `${k.id}:${v.id}` : k.id;
          const have = owns(item);
          const col = v.tint ? hex(v.tint) : SWATCH[k.id][0];
          const title = v.id ? `${v.name}${have ? '' : ` : ${v.price} pièces`}` : def.name;
          return `<button type="button" class="vdot${on && variant === v.id ? ' on' : ''}${have ? '' : ' locked'}"
            style="background:${col}" data-look="${item}" title="${title}" aria-label="${title}"></button>`;
        }).join('')}</div>`;
      }
      const tag = on ? 'Équipé' : owned ? '' : '';
      const buy = owned ? '' : `<button type="button" class="btn primary" data-buyskin="${k.id}"${coins < def.price ? ' disabled' : ''}>${coinIcon}${def.price}</button>`;
      return `<div class="pick${on ? ' equipped' : ''}${owned ? '' : ' locked'}" data-pick="${k.id}" data-item="${on ? itemOf(k.id, variant) : k.id}">
        ${owned ? '' : '<svg class="lockIcon"><use href="#i-lock"/></svg>'}
        ${swatch(k.id, shown.tint)}<div class="name">${shown.name}</div><div class="tag">${tag}</div>${dots}${buy}
      </div>`;
    }).join('');
  }
  $('skinsGrid').onclick = async (e) => {
    let err = '';
    const dot = e.target.closest('[data-look]');
    const buy = e.target.closest('[data-buyskin]');
    if (dot) {
      const [sk, v] = dot.dataset.look.split(':');
      if (owns(dot.dataset.look)) await equipLook({ skin: sk, variant: v || '' });
      previewItem(dot.dataset.look); // variante verrouillée : on la montre, l'achat se fait sous l'aperçu
      return;
    } else if (buy) {
      if (buy.disabled) return;
      err = await profile.action('buy', { item: buy.dataset.buyskin });
      if (!err) sound.play('clear');
    } else {
      const card = e.target.closest('[data-pick]');
      if (!card) return;
      if (owns(card.dataset.pick) && skin !== card.dataset.pick) await equipLook({ skin: card.dataset.pick, variant: '' });
      previewItem(card.dataset.item);
      return;
    }
    $('skinsError').textContent = err;
    renderSkinsGrid();
    previewItem(pvItem);
  };
  $('skinsModal').onclick = (e) => { if (e.target === $('skinsModal')) $('skinsModal').classList.add('hidden'); };
  renderSkins();

  // Carte profil de l'écran titre : niveau, XP, pièces, missions du jour
  function renderProfile(d) {
    if (d.equip) { skin = d.equip.skin; variant = d.equip.variant || ''; }
    $('pLevel').textContent = d.level;
    $('pName').textContent = d.displayName || 'Joueur';
    $('meName').textContent = d.displayName || 'Joueur';
    $('meLevel').textContent = d.level;
    $('meStatus').textContent = d.google ? 'Connecté avec Google · progression sauvegardée'
      : 'Joueur invité · progression liée à cet appareil';
    $('missionsDot').classList.toggle('hidden', !(d.daily && d.daily.available));
    const dl = d.daily;
    if (dl) {
      $('dailyRow').classList.toggle('ready', dl.available);
      $('dailyRow').innerHTML = `<svg><use href="#i-gift"/></svg><div><b>Cadeau du jour</b><span>${dl.available
        ? `Jour ${dl.day} : ${dl.reward} pièces`
        : `Récupéré. Reviens demain (jour ${(dl.day % 7) + 1})`}</span></div>${dl.available ? '<span class="go">Ouvrir</span>' : ''}`;
    }
    $('pXpFill').style.width = `${Math.min(100, (d.xp / d.next) * 100)}%`;
    $('pXpText').textContent = `${d.xp} / ${d.next} XP`;
    $('pCoins').textContent = d.coins;
    $('shopCoins').textContent = d.coins;
    $('pMissions').innerHTML = d.missions.map((m) => `
      <li class="${m.done ? 'done' : ''}">
        <div class="mrow"><span>${m.done ? '<svg><use href="#i-check"/></svg>' : ''}${m.text}</span><b>${coinIcon}${m.reward}</b></div>
        <div class="mbar"><i style="width:${Math.min(100, (m.progress / m.goal) * 100)}%"></i></div>
      </li>`).join('');
    $('myCode').textContent = d.code;
    $('pNote').textContent = d.banned ? 'Ce compte est suspendu pour non-respect des règles du jeu (voir les CGU).' : '';
    renderSkins();
    if (!$('shop').classList.contains('hidden')) renderShop();
  }
  profile.onChange(renderProfile);
  function loadGuest() {
    return profile.load().catch(() => {
      $('pNote').textContent = 'Progression indisponible pour le moment : tu peux jouer avec le skin classique.';
    });
  }
  if (profile.code) loadGuest(); // profil déjà sur cet appareil (compte Google ou invité)

  // ---------- Boutique ----------

  let shopTab = 'skins';
  function openShop(tab = shopTab) {
    shopTab = tab;
    $('shopError').textContent = '';
    renderShop();
    $('shop').classList.remove('hidden');
    mountPreview($('shop'));
  }
  function renderShop() {
    const d = profile.data;
    const coins = d ? d.coins : 0;
    $('shopCoins').textContent = coins;
    $('shopTabSkins').classList.toggle('active', shopTab === 'skins');
    $('shopTabUps').classList.toggle('active', shopTab === 'ups');
    $('shopPvSlot').classList.toggle('hidden', shopTab !== 'skins');
    $('shopSkins').classList.toggle('hidden', shopTab !== 'skins');
    $('shopUps').classList.toggle('hidden', shopTab !== 'ups');
    const items = [];
    for (const [id, def] of Object.entries(CATALOG.skins)) {
      items.push({ item: id, skin: id, variant: '', name: def.name, price: def.price, tint: 0, needs: '' });
      for (const v of def.variants) {
        items.push({ item: `${id}:${v.id}`, skin: id, variant: v.id, name: v.name, price: v.price, tint: v.tint, needs: def.name });
      }
    }
    $('shopSkins').innerHTML = items.map((it) => {
      const owned = owns(it.item);
      const equipped = skin === it.skin && variant === it.variant;
      let btn;
      if (equipped) btn = '<button type="button" class="btn secondary" disabled>Équipé</button>';
      else if (owned) btn = `<button type="button" class="btn secondary" data-equip="${it.item}">Équiper</button>`;
      else if (it.needs && !owns(it.skin)) btn = `<button type="button" class="btn secondary" disabled title="Débloque d'abord ${it.needs}"><svg><use href="#i-lock"/></svg>${it.needs}</button>`;
      else btn = `<button type="button" class="btn primary" data-buy="${it.item}"${coins < it.price ? ' disabled' : ''}>${coinIcon}${it.price}</button>`;
      return `<div class="item${equipped ? ' equipped' : ''}${it.item === pvItem ? ' previewing' : ''}" data-item="${it.item}">${swatch(it.skin, it.tint)}
        <div class="name">${it.name}</div><div class="sub">${it.needs ? 'Couleur' : 'Skin'}</div>${btn}</div>`;
    }).join('');
    // Améliorations, rangées par catégorie : effet actuel → effet au niveau suivant
    let cat = '';
    $('shopUps').innerHTML = UPGRADES.map((u) => {
      const lvl = d ? d.up[u.id] || 0 : 0;
      const cost = u.cost[lvl];
      const total = (n) => Math.round(n * u.per * 1000) / 1000;
      const btn = lvl >= u.max
        ? '<button type="button" class="btn secondary" disabled>Max</button>'
        : `<button type="button" class="btn primary" data-up="${u.id}"${coins < cost ? ' disabled' : ''}>${coinIcon}${cost}</button>`;
      const now = lvl ? u.fmt(total(lvl)) : 'Pas encore';
      const next = lvl < u.max ? ` <span class="next"><svg aria-hidden="true"><use href="#i-next"/></svg>${u.fmt(total(lvl + 1))}</span>` : '';
      const head = u.cat !== cat ? `<h3 class="upCat">${(cat = u.cat)}</h3>` : '';
      return `${head}<div class="up${lvl >= u.max ? ' maxed' : ''}">
        <svg class="upIcon"><use href="#${u.icon}"/></svg>
        <div class="upText"><div class="name">${u.name} <span class="upLvl">${lvl}/${u.max}</span></div>
          <div class="desc">${u.desc}</div>
          <div class="eff">${now}${next}</div>
          <div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div></div>
        ${btn}</div>`;
    }).join('');
  }
  $('shop').onclick = async (e) => {
    if (e.target === $('shop')) { $('shop').classList.add('hidden'); return; }
    const b = e.target.closest('[data-buy],[data-equip],[data-up]');
    const card = e.target.closest('#shopSkins [data-item]');
    if (card && (!b || b.disabled)) { previewItem(card.dataset.item); return; }
    if (!b || b.disabled) return;
    if (card) previewItem(card.dataset.item);
    let err = '';
    if (b.dataset.buy) {
      err = await profile.action('buy', { item: b.dataset.buy });
      if (!err) sound.play('clear');
    } else if (b.dataset.equip) {
      const [sk, v] = b.dataset.equip.split(':');
      await equipLook({ skin: sk, variant: v || '' });
    } else {
      err = await profile.action('upgrade', { id: b.dataset.up });
      if (!err) sound.play('select');
    }
    $('shopError').textContent = err;
    renderShop();
    previewItem(pvItem);
  };
  $('shopTabSkins').onclick = () => { shopTab = 'skins'; renderShop(); };
  $('shopTabUps').onclick = () => { shopTab = 'ups'; renderShop(); };
  $('openShop').onclick = () => openShop();
  $('closeShop').onclick = () => $('shop').classList.add('hidden');

  // Code joueur (options) : le copier, ou reprendre une progression depuis un autre appareil
  $('copyCode').onclick = async () => {
    try { await navigator.clipboard.writeText(profile.code); $('codeMsg').textContent = 'Code copié.'; } catch {
      $('codeMsg').textContent = `Ton code : ${profile.code}`;
    }
  };
  $('useCode').onclick = async () => {
    const err = await profile.useCode($('otherCode').value);
    $('codeMsg').textContent = err || 'Progression chargée.';
    if (!err) $('otherCode').value = '';
  };

  // Code cadeau (pièces offertes, utilisable une fois par profil)
  $('useGift').onclick = async () => {
    const before = profile.data ? profile.data.coins : 0;
    const err = await profile.action('redeem', { gift: $('giftCode').value });
    const gained = profile.data ? profile.data.coins - before : 0;
    $('giftMsg').textContent = err || `+${gained} pièces !`;
    if (!err) { $('giftCode').value = ''; sound.play('clear'); }
  };

  // ---------- Pseudo ----------
  $('saveName').onclick = async () => {
    const err = await profile.action('rename', { name: $('myName').value });
    $('nameMsg').textContent = err || 'Pseudo enregistré.';
  };
  $('myName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('saveName').click(); });

  // ---------- Cadeau du jour ----------
  let dailyShown = false;
  function maybeShowDaily(d) {
    if (dailyShown || !d.daily || !d.daily.available || myPid || !$('welcome').classList.contains('hidden')) return;
    dailyShown = true;
    const { day, rewards, reward } = d.daily;
    $('dailyHint').textContent = day > 1 ? `Jour ${day} d'affilée : continue demain pour gagner encore plus !` : 'Reviens chaque jour : le cadeau grossit !';
    $('dailyDays').innerHTML = rewards.map((r, i) => `<div class="dayBox${i + 1 < day ? ' done' : ''}${i + 1 === day ? ' today' : ''}">
      J${i + 1}<b>${coinIcon}${r}</b></div>`).join('');
    $('claimDaily').innerHTML = `<svg><use href="#i-gift"/></svg>Récupérer ${reward}`;
    $('dailyError').textContent = '';
    $('dailyModal').classList.remove('hidden');
  }
  $('claimDaily').onclick = async () => {
    const err = await profile.action('daily', {});
    if (err) { $('dailyError').textContent = err; return; }
    sound.play('clear');
    $('dailyModal').classList.add('hidden');
  };
  profile.onChange(maybeShowDaily);

  // ---------- Missions ----------
  $('openMissions').onclick = () => $('missionsModal').classList.remove('hidden');
  $('closeMissions').onclick = () => $('missionsModal').classList.add('hidden');
  $('dailyRow').onclick = () => {
    const d = profile.data;
    if (!d || !d.daily.available) return;
    dailyShown = false;
    $('missionsModal').classList.add('hidden');
    maybeShowDaily(d);
  };
  $('coinsChip').onclick = () => openShop('skins');
  $('openProfile').onclick = () => openOptions('account');

  // ---------- Classement ----------
  let boardTab = 'day', boardMode = 'solo', boardData = null;
  const boardCache = {};
  function renderBoard() {
    $('boardDay').classList.toggle('active', boardTab === 'day');
    $('boardAll').classList.toggle('active', boardTab === 'all');
    $('boardSolo').classList.toggle('active', boardMode === 'solo');
    $('boardMulti').classList.toggle('active', boardMode === 'multi');
    $('boardHint').textContent = boardMode === 'multi'
      ? "Score de toute l'équipe, pour chaque joueur de la partie."
      : 'Parties jouées seul.';
    if (!boardData) { $('boardList').innerHTML = '<li class="empty">Chargement…</li>'; return; }
    const b = boardData[boardTab];
    const team = (x) => (boardMode === 'multi' && x.p > 1 ? ` · à ${x.p}` : '');
    $('boardList').innerHTML = b.top.length ? b.top.map((x) => `<li class="${x.me ? 'me' : ''}">
        <span class="r">${x.r}</span><span class="n">${esc(x.n)}</span><span class="w">vague ${x.w}${team(x)}</span><span class="s">${fmt(x.s)}</span>
      </li>`).join('') : `<li class="empty">${boardMode === 'multi' ? 'Aucune partie à plusieurs encore : invite tes amis !' : 'Personne encore : sois le premier !'}</li>`;
    $('boardMe').textContent = b.me
      ? (b.me.r > b.top.length ? `Toi : ${b.me.r}e avec ${fmt(b.me.s)} points` : '')
      : 'Termine une partie pour entrer dans le classement.';
  }
  async function loadBoard() {
    const mode = boardMode;
    boardData = boardCache[mode] || null;
    renderBoard();
    if (boardData) return;
    let data;
    try {
      const r = await fetch(`/api/leaderboard?mode=${mode}&code=${encodeURIComponent(profile.code)}`);
      data = await r.json();
    } catch { data = { day: { top: [], me: null }, all: { top: [], me: null } }; }
    boardCache[mode] = data;
    if (boardMode === mode) { boardData = data; renderBoard(); }
  }
  function openBoard() {
    for (const k in boardCache) delete boardCache[k]; // toujours frais à l'ouverture
    boardMode = lastMode === 'multi' ? 'multi' : 'solo';
    $('boardModal').classList.remove('hidden');
    loadBoard();
  }
  $('openBoard').onclick = openBoard;
  $('boardDay').onclick = () => { boardTab = 'day'; renderBoard(); };
  $('boardAll').onclick = () => { boardTab = 'all'; renderBoard(); };
  $('boardSolo').onclick = () => { boardMode = 'solo'; loadBoard(); };
  $('boardMulti').onclick = () => { boardMode = 'multi'; loadBoard(); };
  $('closeBoard').onclick = () => $('boardModal').classList.add('hidden');

  // ---------- Connexion Google ----------
  // Le compte Google est l'identité du joueur, et il est obligatoire quand le serveur le demande
  // (identifiant client configuré). Un profil invité déjà sur l'appareil est relié au compte à la
  // connexion, sans rien perdre. Sans identifiant (développement local), on joue en invité.
  let googleReady = false, loginRequired = false;
  const signedIn = () => !!(profile.data && profile.data.google);
  // Écran de connexion bloquant (pas de « Jouer sans compte »)
  function askLogin(msg = '') {
    if (!loginRequired) return;
    const d = profile.data;
    $('welcomeTitle').textContent = d && !d.google ? 'Relie ton compte Google' : 'Bienvenue !';
    $('welcomeHint').textContent = d && !d.google
      ? `Pour continuer à jouer, connecte-toi avec Google : ta progression (niveau ${d.level}, ${d.coins} pièces) est conservée.`
      : 'Connecte-toi avec ton compte Google pour jouer. Ta progression est sauvegardée sur ton compte.';
    $('welcomeMsg').textContent = msg;
    $('welcome').classList.remove('hidden');
  }
  // Compte Google utilisé sur cet appareil (prénom et e-mail masqué, lus dans le jeton et gardés
  // seulement ici, pour l'affichage : le serveur ne retient jamais l'e-mail)
  function googleAccount(credential) {
    try {
      const b = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const j = JSON.parse(decodeURIComponent(escape(atob(b + '='.repeat((4 - (b.length % 4)) % 4)))));
      const [u, dom] = String(j.email || '').split('@');
      return { name: j.given_name || j.name || '', email: u && dom ? `${u[0]}•••@${dom}` : '' };
    } catch { return null; }
  }
  const GACC = 'snakecoop.gacc', GCHECK = 'snakecoop.gcheck';
  function signedInUi(d) {
    const g = !!(d && d.google);
    $('googleBtn').classList.toggle('hidden', g);
    $('logout').classList.toggle('hidden', !g);
    $('codeGroup').classList.toggle('hidden', g);
    let acc = null;
    try { acc = JSON.parse(localStorage.getItem(GACC) || 'null'); } catch { /* ignoré */ }
    const who = acc && (acc.email || acc.name) ? ` (${[acc.name, acc.email].filter(Boolean).join(' · ')})` : '';
    const id = d && d.code ? ` · profil n° …${d.code.slice(-3)}` : '';
    $('googleHint').textContent = g
      ? `Connecté avec Google${who}${id}. Le même compte Google retrouve ce profil sur tous tes appareils.`
      : 'Connecte-toi pour sauvegarder ta progression et la retrouver sur tous tes appareils.';
  }
  async function onGoogle({ credential }) {
    const before = profile.code;
    const r = await profile.request('/api/google', { credential, code: profile.code });
    if (!r.ok) {
      const msg = r.data.error || 'Connexion impossible';
      $('welcomeMsg').textContent = msg; $('googleMsg').textContent = msg;
      return;
    }
    try { localStorage.setItem(GACC, JSON.stringify(googleAccount(credential))); localStorage.setItem(GCHECK, String(Date.now())); } catch { /* ignoré */ }
    profile.set(r.data);
    if (before && before !== r.data.code) menuMsg('Progression de ton compte Google chargée.', 5000); // cet appareil suivait un autre profil
    signedInUi(r.data);
    $('welcome').classList.add('hidden');
    $('googleMsg').textContent = r.data.linked === 'existing' ? 'Progression de ton compte chargée.' : 'Compte Google relié.';
    sound.play('select');
  }
  async function setupGoogle() {
    let clientId = '';
    try { clientId = (await (await fetch('/api/config')).json()).googleClientId; } catch { /* hors ligne */ }
    if (clientId) {
      await new Promise((ok, ko) => {
        const sc = document.createElement('script');
        sc.src = 'https://accounts.google.com/gsi/client';
        sc.async = true; sc.onload = ok; sc.onerror = ko;
        document.head.appendChild(sc);
      }).catch(() => {});
    }
    if (!clientId) { // pas de connexion Google configurée (développement local) : invité
      if (!profile.code) loadGuest();
      return;
    }
    loginRequired = true;
    $('codeGroup').classList.add('hidden'); // le compte Google remplace le transfert par code joueur
    if (!window.google || !google.accounts) { // script Google bloqué ou hors ligne
      askLogin('La connexion Google ne répond pas. Vérifie ta connexion Internet.');
      $('welcomeRetry').classList.remove('hidden');
      return;
    }
    googleReady = true;
    $('googleGroup').classList.remove('hidden');
    google.accounts.id.initialize({ client_id: clientId, callback: onGoogle, auto_select: true });
    const opts = { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'fr', width: 280 };
    google.accounts.id.renderButton($('googleBtn'), opts);
    google.accounts.id.renderButton($('googleBtnWelcome'), opts);
    signedInUi(profile.data);
    if (!profile.code) askLogin(); // premier lancement sur cet appareil
    else if (profile.data && !profile.data.google) askLogin(); // ancien profil invité : à relier
    else { // déjà connecté : de temps en temps, on revérifie en silence que l'appareil suit bien le profil du compte Google
      const last = Number(localStorage.getItem(GCHECK) || 0);
      if (Date.now() - last > 6 * 3600e3) {
        try { localStorage.setItem(GCHECK, String(Date.now())); } catch { /* ignoré */ }
        google.accounts.id.prompt();
      }
    }
  }
  setupGoogle();
  $('welcomeRetry').onclick = () => location.reload();
  $('logout').onclick = () => {
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    profile.forget();
    try { localStorage.removeItem(GACC); localStorage.removeItem(GCHECK); } catch { /* ignoré */ }
    $('options').classList.add('hidden');
    if (loginRequired) askLogin();
    else { $('welcomeMsg').textContent = ''; $('welcome').classList.remove('hidden'); }
  };
  profile.onChange((d) => {
    if (document.activeElement !== $('myName')) $('myName').value = d.name || '';
    if (!$('name').value && d.name) $('name').value = d.name;
    if (googleReady) signedInUi(d);
    if (loginRequired && d && !d.google && !myPid) askLogin(); // profil invité chargé : à relier
  });

  // ---------- Mise à jour ----------
  // Une application installée revient d'arrière-plan sans se recharger : on compare de temps en temps
  // la version du jeu à celle du serveur, et on recharge dès qu'on n'est pas en partie.
  /* global __BUILD__ */
  const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ : '';
  let newBuild = '';
  async function checkUpdate() {
    if (!BUILD || newBuild) return;
    try {
      const b = (await (await fetch('/api/config', { cache: 'no-store' })).json()).build || '';
      if (b && b !== BUILD) { newBuild = b; applyUpdate(); }
    } catch { /* hors ligne */ }
  }
  function applyUpdate() {
    if (!newBuild || myPid) return; // jamais en pleine partie ni dans un salon
    const KEY = 'snakecoop.reloadedFor';
    try { if (sessionStorage.getItem(KEY) === newBuild) return; sessionStorage.setItem(KEY, newBuild); } catch { /* ignoré */ }
    const sw = navigator.serviceWorker ? navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}) : Promise.resolve();
    sw.finally(() => location.reload());
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  setTimeout(checkUpdate, 3000);
  setInterval(checkUpdate, 10 * 60e3);
  setInterval(applyUpdate, 4000); // (la partie finie, on applique la mise à jour en attente)

  // ---------- Application installable ----------
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installEvt = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('installApp').classList.remove('hidden'); });
  addEventListener('appinstalled', () => $('installApp').classList.add('hidden'));
  if (ios && !standalone) $('installApp').classList.remove('hidden');
  $('installApp').onclick = async () => {
    if (installEvt) {
      installEvt.prompt();
      const { outcome } = await installEvt.userChoice;
      if (outcome === 'accepted') $('installApp').classList.add('hidden');
      installEvt = null;
    } else if (ios) $('iosModal').classList.remove('hidden');
  };
  $('closeIos').onclick = () => $('iosModal').classList.add('hidden');

  // Récapitulatif des gains en fin de partie (calculés par le serveur)
  let rewardTimer = 0;
  // ---------- Fin de partie : récapitulatif animé ----------
  let recapAnim = 0, recapInGame = false;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function showRecap(r) {
    const g = r.game || {};
    const rec = new Set(r.records || []);
    recapInGame = !!myPid; // fin de partie pendant le jeu (sinon : on vient de quitter)
    $('recapTitle').textContent = rec.size ? 'Nouveau record !' : 'Partie terminée';
    $('rcScore').textContent = fmt(g.score);
    $('rcScoreRec').classList.toggle('hidden', !rec.has('score'));
    const tiles = [
      ['wave', g.bestWave || 0, ['classic', 'endless'].includes(g.mode) ? 'Manche' : 'Vague'], ['length', fmt(g.maxLen), 'Longueur'],
      ['', g.eats || 0, 'Mangés'], ['', g.cuts || 0, 'Coupés'], ['combo', `×${g.maxCombo || 1}`, 'Meilleur combo'],
    ];
    if (g.coins) tiles.push(['', g.coins, 'Pièces trouvées']);
    if (g.mode === 'rpg') { // RPG : ce qui compte pour le héros
      const gr = g.rpg || { xp: 0, gold: 0, kills: {}, items: [] };
      tiles.length = 0;
      tiles.push(['', Object.values(gr.kills).reduce((a, b) => a + b, 0), 'Monstres battus'], ['', fmt(gr.xp), 'XP du héros'],
        ['', fmt(gr.gold), 'Or'], ['', gr.items.length, 'Objets trouvés']);
    }
    const boons = Object.entries(g.boons || {}).filter(([id]) => BOON[id]);
    $('rcBoons').innerHTML = boons.length
      ? `<span>Pouvoirs</span>${boons.map(([id, n]) => `<span class="boonChip ${BOON[id].rarity}" title="${esc(BOON[id].name)}">${boonIcon(BOON[id])}${n > 1 ? `<b>${n}</b>` : ''}</span>`).join('')}`
      : '';
    $('rcStats').innerHTML = tiles.map(([k, v, l]) => `<div class="rcStat${k && rec.has(k) ? ' isRec' : ''}"><b>${v}</b><span>${l}</span></div>`).join('');
    const rp = r.rpg, rpLines = rp ? [
      `<li><svg><use href="#i-shield"/></svg>Héros : +${fmt(rp.xp)} XP, +${fmt(rp.gold)} or${rp.levels ? ` · ${rp.levels} niveau${rp.levels > 1 ? 'x' : ''} gagné${rp.levels > 1 ? 's' : ''} !` : ''}</li>`,
      ...rp.quests.map((q) => `<li><svg><use href="#i-check"/></svg>Quête réussie : ${esc(q)}</li>`),
      ...rp.zones.map((z) => `<li><svg><use href="#i-map"/></svg>Nouvelle zone : ${esc(z)}</li>`),
      ...rp.items.map((it) => `<li style="color:${rarity(it.rar).color}"><svg><use href="#${SLOT_ICON[it.slot]}"/></svg>${esc(it.name)}</li>`),
    ] : [];
    $('rcMissions').innerHTML = rpLines.join('') + (r.missions || []).map((m) => `<li><svg><use href="#i-check"/></svg>Mission : ${esc(m.text)} (+${m.reward})</li>`).join('');
    $('rcLevelUp').classList.add('hidden');
    $('rcAgain').textContent = recapInGame ? 'Continuer' : 'Rejouer';
    // Aventure (en solo) : étoiles, et retour à la carte, rejouer ou niveau suivant
    advRecap = g.mode === 'adventure' && lastMode === 'solo' ? (r.adv ? r.adv.id : lastAdv) : null;
    rpgRecap = g.mode === 'rpg' && lastMode === 'solo' ? lastRpg : null; // RPG : rejouer la même zone, ou revenir au village
    const advShown = g.mode === 'adventure' ? (r.adv || { stars: 0 }) : null;
    $('rcStars').classList.toggle('hidden', !advShown);
    $('rcNext').classList.add('hidden');
    $('rcMenu').textContent = 'Menu';
    if (advShown) {
      $('rcStars').innerHTML = starRow(advShown.stars) + (advShown.coins ? `<em>+${advShown.coins} pièces d'aventure</em>` : '');
      $('recapTitle').textContent = r.adv ? (r.adv.stars > (r.adv.prev || 0) && r.adv.prev ? 'Nouvelles étoiles !' : 'Niveau réussi !') : 'Niveau raté';
    }
    if (advRecap) {
      $('rcMenu').textContent = 'Carte';
      $('rcAgain').textContent = 'Rejouer';
      const nx = r.adv && nextLevel(advRecap);
      if (nx) $('rcNext').classList.remove('hidden');
    }
    $('recap').classList.remove('hidden');
    sound.play(rec.size ? 'record' : 'select');

    // Pièces qui défilent, puis barre d'XP qui se remplit (passages de niveau compris)
    cancelAnimationFrame(recapAnim);
    const coins = r.coins || 0, xp = r.xp || 0;
    let lvl = r.startLevel || (r.profile ? r.profile.level : 1), cur = r.startXp || 0, left = xp, shown = 0, lastTick = 0;
    const t0 = performance.now();
    const drawXp = () => {
      $('rcLevel').textContent = lvl;
      $('rcXpFill').style.width = `${Math.min(100, (cur / xpForLevel(lvl)) * 100)}%`;
      $('rcXpText').textContent = `+${Math.round(xp - left)} XP`;
    };
    drawXp();
    const step = (now) => {
      const t = now - t0;
      if (t < 900 && !reduceMotion) {
        const n = Math.round(coins * (1 - (1 - t / 900) ** 3));
        if (n !== shown) { shown = n; $('rcCoins').textContent = `+${n}`; if (now - lastTick > 70) { sound.play('coin'); lastTick = now; } }
      } else $('rcCoins').textContent = `+${coins}`;
      if (t > 500 || reduceMotion) {
        const add = reduceMotion ? left : Math.min(left, Math.max(1, xp / 50));
        cur += add; left -= add;
        while (cur >= xpForLevel(lvl)) {
          cur -= xpForLevel(lvl); lvl++;
          $('rcLevelUp').textContent = `Niveau ${lvl} !`;
          $('rcLevelUp').classList.remove('hidden');
          sound.play('clear');
        }
        drawXp();
      }
      if (left > 0 || t < 900) recapAnim = requestAnimationFrame(step);
    };
    recapAnim = requestAnimationFrame(step);
  }
  function closeRecap() { cancelAnimationFrame(recapAnim); $('recap').classList.add('hidden'); }
  let advRecap = null; // niveau d'aventure de l'écran de fin (solo)
  let rpgRecap = null, lastRpg = null; // zone du RPG de l'écran de fin (solo) ; dernière zone jouée
  $('rcAgain').onclick = async () => {
    closeRecap();
    if (advRecap) { const id = advRecap; advRecap = null; if (myPid) await quitGame(); startAdventure(id); return; }
    if (rpgRecap) { const z = rpgRecap; rpgRecap = null; if (myPid) await quitGame(); playAdv = null; playRpg = lastRpg = z; startSolo(true); return; }
    if (recapInGame) return; // la partie reprend toute seule
    if (lastMode === 'multi') start(); else startSolo();
  };
  $('rcNext').onclick = async () => {
    closeRecap();
    const id = advRecap && nextLevel(advRecap);
    advRecap = null;
    if (myPid) await quitGame();
    if (id) startAdventure(id);
  };
  $('rcMenu').onclick = async () => {
    closeRecap();
    const adv = advRecap, rpgZ = rpgRecap; advRecap = null; rpgRecap = null;
    if (myPid) await quitGame();
    if (adv) { advSel = null; openAdventure(); }
    if (rpgZ) { rpgSel = null; renderRpg(); $('rpgModal').classList.remove('hidden'); } // retour au village
  };

  // ---------- Options (mémorisées dans le navigateur) ----------

  const QUALITY_HINT = {
    high: 'Tout : lueurs (lave, flammes, yeux, pièces), effets cartoon, ombres fines, pleine résolution.',
    medium: 'Effets cartoon, sans les lueurs : conseillé sur téléphone.',
    low: 'Sans ombres, contours ni effets : le plus fluide.',
  };
  const ZOOMS = { near: 1.35, normal: 1, far: 0.78, xfar: 0.62 }; // plus grand = plus près
  const ZOOM_ORDER = ['near', 'normal', 'far', 'xfar'];
  const settings = {
    quality: isTouch ? 'medium' : 'high', zoom: 'normal', fps: true, minimap: true, names: true,
    music: 50, sfx: 70, muted: false,
  };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('snakecoop.settings') || '{}')); } catch { /* ignoré */ }
  if (!QUALITY_HINT[settings.quality]) settings.quality = 'high';
  if (!ZOOMS[settings.zoom]) settings.zoom = 'normal';
  function saveSettings() {
    try { localStorage.setItem('snakecoop.settings', JSON.stringify(settings)); } catch { /* ignoré */ }
  }
  function applySettings() {
    world.setQuality(settings.quality);
    for (const q of ['high', 'medium', 'low']) document.body.classList.toggle(`q-${q}`, settings.quality === q); // (vignettage, couleurs)
    for (const b of $('quality').children) {
      b.classList.toggle('active', b.dataset.q === settings.quality);
      b.setAttribute('aria-checked', b.dataset.q === settings.quality);
    }
    $('qualityHint').textContent = QUALITY_HINT[settings.quality];
    for (const b of $('zoom').children) {
      b.classList.toggle('active', b.dataset.z === settings.zoom);
      b.setAttribute('aria-checked', b.dataset.z === settings.zoom);
    }
    $('optFps').checked = settings.fps;
    $('optMinimap').checked = settings.minimap;
    $('optNames').checked = settings.names;
    $('fps').classList.toggle('hidden', !settings.fps);
    $('optMusic').value = settings.music;
    $('optSfx').value = settings.sfx;
    $('optMusicVal').textContent = `${settings.music} %`;
    $('optSfxVal').textContent = `${settings.sfx} %`;
    $('optMute').checked = !settings.muted;
    sound.setVolumes(settings.music / 100, settings.sfx / 100);
    sound.setMuted(settings.muted);
    $('minimap').classList.toggle('hidden', !settings.minimap);
  }
  $('quality').onclick = (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    settings.quality = b.dataset.q;
    saveSettings(); applySettings();
  };
  $('zoom').onclick = (e) => {
    const b = e.target.closest('[data-z]');
    if (!b) return;
    settings.zoom = b.dataset.z;
    saveSettings(); applySettings();
  };
  // En jeu : molette, + / - ou les boutons loupe changent aussi le zoom (et le mémorisent)
  function stepZoom(dir) {
    const i = ZOOM_ORDER.indexOf(settings.zoom);
    const j = Math.max(0, Math.min(ZOOM_ORDER.length - 1, i + dir));
    if (j === i) return;
    settings.zoom = ZOOM_ORDER[j];
    saveSettings(); applySettings();
  }
  canvas.addEventListener('wheel', (e) => {
    if (!myPid) return;
    e.preventDefault();
    stepZoom(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  $('zoomIn').onclick = () => stepZoom(-1);
  $('zoomOut').onclick = () => stepZoom(1);
  for (const [id, key] of [['optMusic', 'music'], ['optSfx', 'sfx']]) {
    $(id).oninput = () => { settings[key] = +$(id).value; saveSettings(); applySettings(); };
  }
  $('optSfx').onchange = () => sound.play('pop');
  $('optMute').onchange = () => { settings.muted = !$('optMute').checked; saveSettings(); applySettings(); };
  // Le navigateur n'autorise le son qu'après un geste : on l'active au premier clic ou à la première touche
  const unlockAudio = () => { sound.unlock(); sound.music(myPid ? 'game' : 'menu'); };
  addEventListener('pointerdown', unlockAudio, true);
  addEventListener('keydown', unlockAudio, true);
  // Petits sons d'interface
  document.addEventListener('click', (e) => {
    if (e.target.closest('.skin')) sound.play('select');
    else if (e.target.closest('.btn, .seg button, .chip, .iconBtn, .link')) sound.play('click');
  });
  for (const [id, key] of [['optFps', 'fps'], ['optMinimap', 'minimap'], ['optNames', 'names']]) {
    $(id).onchange = () => { settings[key] = $(id).checked; saveSettings(); applySettings(); };
  }
  const canFullscreen = !!document.documentElement.requestFullscreen;
  $('fsRow').classList.toggle('hidden', !canFullscreen);
  function fsLabel() { $('fullscreen').checked = !!document.fullscreenElement; }
  $('fullscreen').onchange = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* refusé par le navigateur */ }
    fsLabel();
  };
  document.addEventListener('fullscreenchange', fsLabel);
  const OPT_PANES = { game: 'optGame', sound: 'optSound', account: 'optAccount', help: 'optHelp' };
  function optTab(t) {
    for (const b of document.querySelectorAll('.optTabs [data-tab]')) {
      b.classList.toggle('active', b.dataset.tab === t);
      b.setAttribute('aria-selected', b.dataset.tab === t);
    }
    for (const [k, id] of Object.entries(OPT_PANES)) $(id).classList.toggle('hidden', k !== t);
    $('options').querySelector('.optBody').scrollTop = 0;
  }
  for (const b of document.querySelectorAll('.optTabs [data-tab]')) b.onclick = () => optTab(b.dataset.tab);
  function openOptions(tab = 'game') {
    applySettings(); fsLabel(); optTab(typeof tab === 'string' ? tab : 'game');
    $('options').classList.remove('hidden'); $('xOptions').focus();
  }
  function closeOptions() { $('options').classList.add('hidden'); }
  $('openOptions').onclick = openOptions;
  $('pauseOptions').onclick = openOptions;
  $('closeOptions').onclick = closeOptions;
  $('xOptions').onclick = closeOptions;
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
    sound.setDuck(0.35);
    sendPause(true);
  }
  function closePause() {
    if (!pauseOpen) return;
    pauseOpen = false;
    $('pause').classList.add('hidden');
    sendPause(false);
    sound.setDuck(1);
  }
  // Message d'erreur sur l'accueil : s'efface tout seul, ou d'un tap
  let menuErrTimer = 0;
  function menuMsg(text, ms = 5000) {
    const el = $('menuError');
    el.textContent = text;
    clearTimeout(menuErrTimer);
    if (text) menuErrTimer = setTimeout(() => { el.textContent = ''; }, ms);
  }
  $('menuError').onclick = () => menuMsg('');
  let byeResolve = null;
  async function quitGame() {
    const old = ws;
    myPid = 0; // pas de « Connexion perdue » : on part volontairement
    if (old && old.readyState === 1) {
      old.onclose = null;
      // Le serveur crédite la partie et renvoie le récapitulatif, puis « bye »
      await new Promise((ok) => { byeResolve = ok; old.send(JSON.stringify({ t: 'leave' })); setTimeout(ok, 2000); });
      byeResolve = null;
    }
    ws = null;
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
    $('multiModal').classList.toggle('hidden', m !== 'multi');
    menuMsg('');
    if (m === 'multi' && !isTouch) setTimeout(() => $(($('name').value ? 'room' : 'name')).focus(), 0);
  }
  for (const id of ['name', 'room']) {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') start(); });
  }
  // Inviter : partage natif sur téléphone, sinon lien copié (bouton du HUD ou du salon)
  async function inviteLink(btn) {
    const url = `${location.origin}${location.pathname}?invite=${roomCode}`;
    const label = btn.querySelector('span');
    if (isTouch && navigator.share) {
      try { await navigator.share({ title: 'snAIke', text: 'Viens jouer avec moi à snAIke !', url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); label.textContent = 'Lien copié'; btn.classList.add('copied'); } catch {
      prompt('Lien à partager :', url);
    }
    setTimeout(() => { label.textContent = 'Inviter'; btn.classList.remove('copied'); }, 1500);
  }
  $('copyLink').onclick = () => inviteLink($('copyLink'));

  function randomCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
    return s;
  }

  function start() {
    if (loginRequired && !signedIn()) { askLogin(); return; }
    const name = $('name').value.trim();
    if (profile.data && name && name !== profile.data.name) profile.action('rename', { name });
    localStorage.setItem('snakecoop.name', name);
    const room = $('room').value.trim().toUpperCase() || randomCode();
    menuMsg('');
    setBusy(true);
    solo = false; lastMode = 'multi';
    connect(name, room);
  }

  // Solo : salle privée au code long et aléatoire, jamais affiché ni partagé.
  function startSolo(keepAdv) {
    if (keepAdv !== true) { playAdv = null; playRpg = null; } // (appelé par un bouton : partie normale)
    if (loginRequired && !signedIn()) { askLogin(); return; }
    menuMsg('');
    setBusy(true);
    solo = true; lastMode = 'solo';
    connect('Toi', randomCode() + randomCode().slice(0, 3));
  }

  function setBusy(b) {
    $('play').disabled = b;
    $('playSolo').disabled = b;
  }

  function connect(name, room) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws?room=${encodeURIComponent(room)}`);
    ws.onopen = () => ws.send(JSON.stringify({
      t: 'join', name, room, skin, variant, code: profile.code, lobby: !solo,
      mode: solo ? (playAdv ? 'adventure' : playRpg ? 'rpg' : soloMode) : undefined, level: solo ? (playAdv || playRpg || undefined) : undefined,
    }));
    ws.onmessage = (e) => onMessage(JSON.parse(e.data));
    ws.onclose = () => {
      setBusy(false);
      if (myPid) menuMsg('Connexion au serveur perdue. Relance une partie.');
      showMenu();
    };
    ws.onerror = () => { menuMsg('Impossible de joindre le serveur.'); };
  }

  function showMenu() {
    comboEnd = 0; $('comboBadge').classList.add('hidden'); pops = [];
    updateEventHud(null); rainCoins = 0;
    $('lobby').classList.add('hidden'); document.body.classList.remove('inLobby'); lobbyKey = '';
    $('boonPick').classList.add('hidden'); $('boonBar').innerHTML = ''; $('boonBar').dataset.h = ''; boonKey = '';
    // Le serveur crédite la partie quand on la quitte : on recharge le profil juste après
    setTimeout(() => profile.load().catch(() => {}), 900);
    sound.music('menu');
    sound.setDuck(1);
    stick.id = null;
    $('stick').classList.add('hidden');
    pred.err = [0, 0]; pred.aErr = 0; pred.last = null;
    myPid = 0; snaps = []; latest = null; offset = null; lastPhase = null;
    pauseOpen = false;
    $('pause').classList.add('hidden');
    $('menu').classList.remove('hidden');
    $('hud').classList.add('hidden');
  }

  function onMessage(msg) {
    if (msg.t === 'welcome') {
      myPid = msg.id; worldR = msg.worldR; roomCode = msg.room;
      if (solo && playAdv) { const l = ADV_LEVEL[playAdv]; banner(`${esc(l.name)}<small>${esc(l.text)}</small>`, 4200); }
      if (solo && playRpg) { const z = RPG.ZONE[playRpg]; banner(`${esc(z.name.toUpperCase())}<small>${esc(z.text)}</small>`, 4200); }
      $('roomCode').textContent = roomCode;
      $('roomLine').classList.toggle('hidden', solo);
      if (!solo) history.replaceState(null, '', `?room=${roomCode}`);
      $('menu').classList.add('hidden');
      $('multiModal').classList.add('hidden');
      $('hud').classList.remove('hidden');
      showTouchHint();
      sound.music('game');
      lastMass = 0; lastMeId = 0;
      setBusy(false);
    } else if (msg.t === 'error') {
      if (msg.login) askLogin(msg.msg); else menuMsg(msg.msg, 7000);
      setBusy(false);
      myPid = 0;
      ws.close();
    } else if (msg.t === 'reward') {
      profile.set(msg.profile);
      showRecap(msg);
    } else if (msg.t === 'bye') {
      if (byeResolve) byeResolve();
    } else if (msg.t === 'pong') {
      const rtt = performance.now() - msg.c;
      if (rtt >= 0 && rtt < 2000) net.rtt = net.rtt ? net.rtt * 0.7 + rtt * 0.3 : rtt;
    } else if (msg.t === 's') {
      const now = performance.now();
      const est = now - msg.tm;
      if (offset === null || est < offset || est - offset > 1000) offset = est;
      else offset += (est - offset) * 0.02;
      msg.byId = new Map(msg.snakes.map((s) => [s.i, s]));
      msg.foodIdx = new Map(); // id de nourriture -> position dans le tableau (6 valeurs par nourriture)
      for (let i = 0; i < msg.food.length; i += 6) msg.foodIdx.set(msg.food[i], i);
      snaps.push(msg);
      if (snaps.length > 30) snaps.shift();
      latest = msg;
      const meS = msg.byId.get(msg.me.s);
      if (meS) {
        myName = meS.n;
        if (meS.i === lastMeId && msg.me.m > lastMass) {
          const gain = msg.me.m - lastMass;
          sound.play(gain >= 4 ? 'gulp' : 'pop');
          if (gain >= 4) addPop(meS.p[0], meS.p[1], `+${fmt(gain)}`, '#5ff0b5', 24);
        }
        lastMeId = meS.i; lastMass = msg.me.m;
      } else { lastMeId = 0; lastMass = 0; }
      handleEvents(msg.ev || []);
      updateHud(msg);
      updateFx(msg.me.fx);
    }
  }

  // ---------- Entrées ----------

  // On ne fait que diriger (les bonus Turbo accélèrent). Trois façons :
  //  - souris : le serpent va vers le pointeur ;
  //  - tactile : joystick flottant, qui apparaît là où on pose le doigt ;
  //  - clavier : 8 directions (flèches, ZQSD ou WASD).
  const input = { angle: 0, mode: 'mouse', px: 0, py: 0, hasPtr: false, keys: new Set() };
  let lastSent = { a: 99, t: 0 };

  const stick = { id: null, x0: 0, y0: 0 };
  const STICK_R = 52; // course du bouton du joystick, en pixels
  function stickShow(x, y) {
    const el = $('stick');
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    el.classList.remove('hidden');
    $('knob').style.transform = 'translate(-50%, -50%)';
  }
  function stickMove(x, y) {
    const dx = x - stick.x0, dy = y - stick.y0, len = Math.hypot(dx, dy);
    if (len > 8) input.angle = Math.atan2(dy, dx); // petite zone morte
    const k = len > STICK_R ? STICK_R / len : 1;
    $('knob').style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
  }
  function stickEnd(e) {
    if (e.pointerId !== stick.id) return;
    stick.id = null;
    $('stick').classList.add('hidden');
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      input.mode = 'mouse'; input.px = e.clientX; input.py = e.clientY; input.hasPtr = true;
      return;
    }
    if (stick.id !== null) return;
    input.mode = 'touch'; input.hasPtr = false;
    stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    stickShow(e.clientX, e.clientY);
    hideTouchHint();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      input.mode = 'mouse'; input.px = e.clientX; input.py = e.clientY; input.hasPtr = true;
    } else if (e.pointerId === stick.id) {
      stickMove(e.clientX, e.clientY);
    }
  });
  canvas.addEventListener('pointerup', stickEnd);
  canvas.addEventListener('pointercancel', stickEnd);
  addEventListener('blur', () => { input.keys.clear(); });

  const KEY_DIRS = {
    ArrowUp: [0, -1], KeyW: [0, -1], KeyZ: [0, -1],
    ArrowDown: [0, 1], KeyS: [0, 1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0], KeyQ: [-1, 0],
    ArrowRight: [1, 0], KeyD: [1, 0],
  };
  function keyAngle() {
    let x = 0, y = 0;
    for (const k of input.keys) { x += KEY_DIRS[k][0]; y += KEY_DIRS[k][1]; }
    if (x || y) { input.angle = Math.atan2(y, x); input.mode = 'keys'; }
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const open = ['dailyModal', 'boardModal', 'iosModal', 'missionsModal', 'multiModal', 'soloModes', 'advModal'].find((id) => !$(id).classList.contains('hidden'));
      if (open) $(open).classList.add('hidden');
      else if (!$('skinsModal').classList.contains('hidden')) $('skinsModal').classList.add('hidden');
      else if (!$('shop').classList.contains('hidden')) $('shop').classList.add('hidden');
      else if (!$('options').classList.contains('hidden')) closeOptions();
      else if (pauseOpen) closePause();
      else if (myPid) openPause();
      return;
    }
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    // Touche M (e.key : la bonne touche en AZERTY comme en QWERTY) : couper / remettre le son
    if (e.key === 'm' || e.key === 'M') { settings.muted = !settings.muted; saveSettings(); applySettings(); return; }
    if (myPid && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) { stepZoom(-1); return; }
    if (myPid && (e.key === '-' || e.code === 'NumpadSubtract')) { stepZoom(1); return; }
    if (e.code === 'Space' && myPid) { e.preventDefault(); doSprint(); return; } // sprint
    if ((e.key === '1' || e.key === '2') && myPid && latest && latest.me.rp) { useSkill(+e.key - 1); return; } // RPG : compétences
    if (KEY_DIRS[e.code]) {
      if (e.code.startsWith('Arrow')) e.preventDefault();
      input.keys.add(e.code);
      keyAngle();
    }
  });
  addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
    keyAngle();
  });

  // Aide au premier lancement sur écran tactile
  let hintTimer = 0;
  function showTouchHint() {
    let seen = false;
    try { seen = localStorage.getItem('snakecoop.touchHint') === '1'; } catch { /* ignoré */ }
    if (!isTouch || seen) return;
    $('touchHint').classList.remove('hidden');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(hideTouchHint, 6000);
  }
  function hideTouchHint() {
    if ($('touchHint').classList.contains('hidden')) return;
    $('touchHint').classList.add('hidden');
    try { localStorage.setItem('snakecoop.touchHint', '1'); } catch { /* ignoré */ }
  }

  const net = { rtt: 0, lastPing: 0 };
  function updateInput() {
    const now = performance.now();
    if (!ws || ws.readyState !== 1 || !myPid) return;
    if (now - net.lastPing > 2000) { // temps d'aller-retour, pour la prédiction
      net.lastPing = now;
      ws.send(JSON.stringify({ t: 'ping', c: now }));
    }
    if (pauseOpen) return;
    const da = Math.abs(Math.atan2(Math.sin(input.angle - lastSent.a), Math.cos(input.angle - lastSent.a)));
    if (da > 0.015 && now - lastSent.t > 33) {
      ws.send(JSON.stringify({ t: 'in', a: Math.round(input.angle * 1000) / 1000 }));
      lastSent = { a: input.angle, t: now };
    }
  }

  // ---------- Événements et HUD ----------

  // Fil d'actus : un message identique au précédent s'empile (« ×3 ») au lieu de prendre une ligne
  function feed(text, cls) {
    const f = $('feed');
    const last = f.lastElementChild;
    if (last && last.dataset.t === text && last.style.opacity !== '0') {
      last.dataset.n = String(Number(last.dataset.n || 1) + 1);
      last.textContent = `${text} ×${last.dataset.n}`;
      clearTimeout(last._fade); clearTimeout(last._rm);
      last._fade = setTimeout(() => { last.style.opacity = '0'; }, 4000);
      last._rm = setTimeout(() => last.remove(), 5000);
      return;
    }
    const el = document.createElement('div');
    el.textContent = text;
    el.dataset.t = text;
    if (cls) el.className = cls;
    f.appendChild(el);
    while (f.children.length > (innerWidth < 600 ? 3 : 5)) f.firstChild.remove();
    el._fade = setTimeout(() => { el.style.opacity = '0'; }, 4000);
    el._rm = setTimeout(() => el.remove(), 5000);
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
  function toast(info, ms = info.hint ? 2400 : 1400) {
    const t = $('toast');
    t.innerHTML = `<svg style="color:${info.css}"><use href="#${info.icon}"/></svg>${info.name} !${info.hint ? `<small>${info.hint}</small>` : ''}`;
    t.classList.remove('show');
    void t.offsetWidth; // relance l'animation
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
    t.style.animationDuration = `${ms}ms`;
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

  // Textes qui jaillissent à l'endroit de l'action (coordonnées du jeu)
  let pops = [];
  let rainCoins = 0; // pièces ramassées pendant la pluie en cours
  function addPop(x, y, text, color, size, delay = 0) {
    pops.push({ x, y, text, color, size, t0: performance.now() + delay });
    if (pops.length > 30) pops.shift();
  }
  // Secousse de la caméra et petit « zoom choc »
  const fx = { shake: 0, punch: 0 };
  // Micro-arrêt sur image (« hit-stop ») et flash blanc quand on mange ou coupe un serpent
  let hitStopUntil = 0;
  function hitStop(ms, flash = 0.35) {
    if (reduceMotion) return;
    hitStopUntil = Math.max(hitStopUntil, performance.now() + ms);
    const el = $('hitFlash');
    el.style.transition = 'none'; el.style.opacity = String(flash);
    requestAnimationFrame(() => { el.style.transition = 'opacity .28s ease-out'; el.style.opacity = '0'; });
  }
  const STREAK_NAMES = ['', '', 'DOUBLE !', 'TRIPLE !', 'QUADRUPLE !', 'CARNAGE !'];
  function impact(shake, punch) {
    if (reduceMotion) return;
    fx.shake = Math.max(fx.shake, shake);
    fx.punch = Math.max(fx.punch, punch);
  }
  // Compteur de combo
  let comboEnd = 0;
  function showCombo(c) {
    const el = $('comboBadge');
    $('comboNum').textContent = `×${c}`;
    el.classList.toggle('hot', c >= 4 && c < 7);
    el.classList.toggle('fire', c >= 7);
    el.classList.remove('hidden', 'bump');
    void el.offsetWidth;
    el.classList.add('bump');
    comboEnd = performance.now() + 4000;
  }

  function handleEvents(evs) {
    for (const e of evs) {
      if (e.k === 'd' && !e.vb && e.v === myName) sound.play('death');
      if (e.k === 'cut') sound.play(e.by === myName ? 'cut' : e.v === myName ? 'hurt' : 'none');
      if (e.k === 'cut' && e.v === myName) { addPop(e.x, e.y, 'AÏE !', '#ff4d5e', 30); impact(10, 0); }
      if (e.k === 'd' && !e.vb && e.v === myName) impact(22, 0.08);
      if (e.k === 'hit' && e.p === myPid) {
        const eat = e.t === 'eat';
        addPop(e.x, e.y, eat ? 'MIAM !' : 'COUPÉ !', eat ? '#ffc23d' : '#5ff0b5', eat ? 40 : 34);
        addPop(e.x, e.y, `+${fmt(e.g)}`, '#ffffff', 24, 140);
        impact(eat ? 18 : 10, eat ? 0.08 : 0.04);
        hitStop(eat ? 65 : 40, eat ? 0.3 : 0.18);
        if (e.c >= 2) { showCombo(e.c); sound.play('combo', { level: e.c }); }
      }
      if (e.k === 'pu' && e.p === myPid && POWERUP_INFO[e.t]) {
        sound.play(POWERUP_INFO[e.t].sound);
        if (e.t === 4) impact(12, 0.06); // Dash : ça décoiffe
      }
      // ---- RPG ----
      if (e.k === 'dmg') { // morsure sur un monstre : chiffre de dégâts
        addPop(e.x, e.y, `${e.v}`, e.po ? '#8ce99a' : e.c ? '#ffc23d' : '#ffffff', e.c ? 30 : e.po ? 20 : 24);
        if (e.i) world.flash(e.i, performance.now());
        if (!e.po) { sound.play('pop'); impact(5, 0.02); }
      }
      if (e.k === 'hurt' && e.p === myPid) { addPop(e.x, e.y, `-${e.v}`, '#ff4d5e', 26); impact(9, 0.03); sound.play('hurt'); if (e.i) world.flash(e.i, performance.now()); }
      if (e.k === 'xp' && e.p === myPid) { addPop(e.x, e.y, `+${e.v} XP`, '#74c0fc', 22, 180); if (e.g) addPop(e.x, e.y, `+${e.g} or`, '#ffc23d', 18, 360); }
      if (e.k === 'lvl' && e.p === myPid) {
        banner(`NIVEAU ${e.lvl} !<small>Plus fort et soigné · des points à répartir au village</small>`, 3200);
        cartoonBurst(e.x, e.y, 1.6, 200); sound.play('record'); impact(14, 0.07);
      }
      if (e.k === 'quest' && e.p === myPid) { banner(`QUÊTE RÉUSSIE !<small>${esc(e.n)} · récompense au retour au village</small>`, 3400); sound.play('clear'); }
      if (e.k === 'loot' && e.p === myPid) {
        const R = RPG.RARITIES.find((r) => r.id === e.r) || RPG.RARITIES[0];
        addPop(e.x, e.y, R.name.toUpperCase(), R.color, 26, 520);
        feed(`Objet trouvé : ${e.n} (${R.name})`, 'good');
        if (e.r !== 'common') sound.play('coin');
      }
      if (e.k === 'rpgBoss') { banner(`${esc(e.n.toUpperCase())}<small>Le boss de la zone est apparu !</small>`, 3200); sound.play('wave'); }
      if (e.k === 'rpgBossDown') feed(`${e.n} est vaincu ! Il reviendra plus tard.`, 'good');
      if (e.k === 'venom') burst(e.x, e.y, 130, 18);
      if (e.k === 'skill' && e.p === myPid) { burst(e.x, e.y, e.s === 'venom' ? 130 : 160, 24); sound.play(e.s === 'charge' ? 'frenzy' : 'select'); if (e.s === 'charge') impact(10, 0.05); }
      if (e.k === 'streak' && e.p === myPid) { // série de serpents mangés
        const name = STREAK_NAMES[e.n] || `INARRÊTABLE ×${e.n}`;
        addPop(e.x, e.y, name, e.n >= 5 ? '#ff4d5e' : e.n >= 3 ? '#ff8c1a' : '#ffc23d', 44 + Math.min(4, e.n) * 6, 80);
        if (e.c) addPop(e.x, e.y, `+${e.c} pièce${e.c > 1 ? 's' : ''}`, '#ffc23d', 24, 260);
        impact(14 + e.n * 4, 0.06 + e.n * 0.015);
        hitStop(90, 0.4);
        burst(e.x, e.y, 45, 30 + e.n * 10);
        sound.play('combo', { level: e.n + 3 });
      }
      if (e.k === 'coin' && e.p === myPid) {
        sound.play('coin');
        addPop(e.x, e.y, '+1', '#ffc23d', 22);
        rainCoins++;
      }
      if (e.k === 'wave') sound.play('wave');
      if (e.k === 'clear') sound.play('clear');
      if (e.k === 'd') {
        burst(e.x, e.y, e.h, e.vb ? 26 : 40);
        if (e.e) cartoonBurst(e.x, e.y, 1.1, e.h); // mangé : bouffées, étoiles, onde de choc
        if (!e.vb) feed(e.by ? `${e.by} a mangé ${e.v}` : `${e.v} s'est écrasé contre la bordure`, 'bad');
        else if (e.by && !e.bb) feed(`${e.by} a ${latest && latest.team.mo === 'rpg' ? 'battu' : 'mangé'} ${e.v} !`, 'good');
      } else if (e.k === 'wave' && latest && latest.team && latest.team.mo === 'adventure' && e.w === 1) {
        const l = ADV_LEVEL[latest.team.lv];
        banner(`C'EST PARTI !<small>${l ? esc(l.text) : ''}</small>`, 3500);
      } else if (e.k === 'wave' && e.fin) {
        banner(`BOSS FINAL<small>Le Roi des serpents ! Fonce sur ses points faibles lumineux</small>`, 3500);
      } else if (e.k === 'wave' && e.ch) {
        banner(`MANCHE ${e.w}${latest && latest.team.mo === 'classic' ? ' / 10' : ''}<small>${e.w % 5 === 0 ? "Une Hydre parmi les champions… coupe-la, elle se divise !"
          : `${e.ch} champion${e.ch > 1 ? 's' : ''} à dévorer · grossis d'abord, puis suis les flèches`}</small>`, 3000);
      } else if (e.k === 'wave') {
        banner(`VAGUE ${e.w}<small>${e.w % 10 === 0 ? "Une Hydre approche… coupe-la, elle se divise !" : e.w % 5 === 0 ? 'Un Léviathan approche…' : solo ? 'Bonne chance !' : 'Restez groupés !'}</small>`);
      } else if (e.k === 'cut') {
        burst(e.x, e.y, e.h, 30);
        cartoonBurst(e.x, e.y, 0.7, e.h);
        if (e.i) world.flash(e.i, performance.now()); // il clignote en blanc
        feed(`${e.by} a coupé ${e.v} !`, e.vb ? 'good' : 'bad');
      } else if (e.k === 'pu') {
        const info = POWERUP_INFO[e.t];
        if (!info) continue;
        burst(e.x, e.y, info.hue, 24);
        if (e.p === myPid) toast(info);
        else if (!solo) feed(`${e.n} a pris ${info.name}`, 'good');
      } else if (e.k === 'over') {
        lastOver = e;
        if (e.win) { burst(cam.x, cam.y, 45, 80); banner(`VICTOIRE !<small>${esc(e.txt || '')}</small>`, 3500); }
      } else if (e.k === 'storm') {
        banner(e.t === 'wind' ? 'TEMPÊTE DE SABLE !<small>Le vent pousse tout le monde</small>' : 'BLIZZARD !<small>Tout le monde ralentit</small>', 2600);
        sound.play('frenzy');
      } else if (e.k === 'burrow') {
        burst(e.x, e.y, 38, 40);
        feed("Le Ver des sables s'enfouit… attention, il va resurgir !", 'bad');
      } else if (e.k === 'emerge') {
        burst(e.x, e.y, 38, 70);
        sound.play('boom');
        impact(14, 0.06);
      } else if (e.k === 'frozen') {
        if (e.p === myPid) { addPop(e.x, e.y, 'GELÉ !', '#bff6ff', 30); sound.play('shield'); }
      } else if (e.k === 'zap') {
        burst(e.x, e.y, 190, 22);
        sound.play('cut');
      } else if (e.k === 'eggHit') {
        burst(e.x, e.y, 30, 30);
        sound.play('hurt');
        impact(8, 0);
        $('objBar').classList.remove('hurt'); void $('objBar').offsetWidth; $('objBar').classList.add('hurt');
      } else if (e.k === 'daze') {
        burst(e.x, e.y, 45, 36);
        addPop(e.x, e.y, 'ÉTOURDI !', '#ffc23d', 36);
        sound.play('clear');
      } else if (e.k === 'bonk') {
        if (e.i) world.flash(e.i, performance.now());
        if (e.p === myPid) { addPop(e.x, e.y, 'BLINDÉ !', '#aab3c5', 28); impact(6, 0.04); feed("Son corps est blindé : attends qu'il soit étourdi après sa charge", 'bad'); }
      } else if (e.k === 'weak') {
        burst(e.x, e.y, 45, 50);
        cartoonBurst(e.x, e.y, 1.4, 45);
        if (e.i) world.flash(e.i, performance.now());
        sound.play('gulp');
        impact(e.p === myPid ? 14 : 6, 0.05);
        if (e.p === myPid) addPop(e.x, e.y, e.d > 1 ? 'COUP DOUBLE !' : 'POINT FAIBLE !', '#ffc23d', e.d > 1 ? 40 : 34);
      } else if (e.k === 'bite') {
        burst(e.x, e.y, e.h, 40);
        cartoonBurst(e.x, e.y, 1, 0);
        if (e.i) world.flash(e.i, performance.now());
        if (e.p === myPid) {
          addPop(e.x, e.y, 'MORDU ! −50 %', '#ff4d5e', 32); impact(16, 0.06); sound.play('hurt');
          feed('Ta longueur t’a sauvé : rattrape tes boules pour regrossir', 'bad');
        }
      } else if (e.k === 'minions') {
        feed('Des sbires arrivent : mange-les pour regrossir !', 'good');
      } else if (e.k === 'raid') {
        const who = (e.n || 'Le Titan').toUpperCase(); // nom du boss (Titan, Reine des ronces, Ver des sables…)
        const of = who.replace(/^LE /, 'DU ').replace(/^LA /, 'DE LA ');
        banner(['', `${esc(who)} APPROCHE<small>Esquive sa charge, puis frappe ses points faibles quand il est étourdi</small>`,
          `${esc(who)} S'ÉNERVE<small>Charges et renforts !</small>`, `RAGE ${esc(of)} !<small>Plus que quelques coups !</small>`][e.ph], 3000);
        sound.play('wave');
      } else if (e.k === 'bank') {
        if (e.p === myPid) { addPop(e.x, e.y, `+${e.n} pièces rapportées !`, '#ffc23d', 28); sound.play('record'); }
        else feed(`${e.n} pièces rapportées au Gardien`, 'good');
      } else if (e.k === 'cage') {
        burst(e.x, e.y, 300, 14);
        sound.play('click');
      } else if (e.k === 'freed') {
        burst(e.x, e.y, 300, 40);
        sound.play('select');
        feed('Deux bébés libérés : ramène-les à la base !', 'good');
      } else if (e.k === 'saved') {
        burst(e.x, e.y, 130, 30);
        sound.play('clear');
        feed(`Bébé sauvé ! (${e.n})`, 'good');
      } else if (e.k === 'start') {
        lastOver = null;
        const mo = MODES.find((m) => m.id === (latest && latest.team && latest.team.mo));
        banner(`C'EST PARTI !<small>${mo && mo.id !== 'classic' ? esc(mo.name) : 'Restez groupés !'}</small>`);
        sound.play('wave');
      } else if (e.k === 'boon') {
        const b = BOON[e.id];
        if (!b) continue;
        if (e.p === myPid) {
          toast({ name: `${b.name}${e.n > 1 ? ` niv. ${e.n}` : ''}`, icon: b.icon, css: RARITY[b.rarity].color, hint: b.desc(e.n) });
          sound.play(b.rarity === 'legendary' ? 'record' : 'combo', { level: 3 });
        } else if (!solo) feed(`${e.who} a pris ${b.name}`, 'good');
      } else if (e.k === 'reflex') {
        if (e.p === myPid) { addPop(e.x, e.y, 'RÉFLEXE !', '#5ff0b5', 34); sound.play('dash'); }
      } else if (e.k === 'life') {
        feed(`Vampire : ${e.who} rend une vie à l'équipe !`, 'good');
        if (e.p === myPid) sound.play('shield');
      } else if (e.k === 'boom') {
        burst(e.x, e.y, 30, 90);
        burst(e.x, e.y, 0, 60);
        sound.play('boom');
        impact(e.p === myPid ? 26 : 12, 0.1);
        feed('BOUM ! Explosion', 'good');
      } else if (e.k === 'split') {
        burst(e.x, e.y, 120, 40);
        feed("L'Hydre se divise !", 'bad');
      } else if (e.k === 'event') {
        if (e.t === 'rain') {
          rainCoins = 0;
          banner('PLUIE DE PIÈCES !<small>Suis la flèche dorée et ramasse-les toutes</small>', 2600);
        } else {
          banner('FRÉNÉSIE !<small>Tout va plus vite · nourriture ×2</small>', 2600);
        }
        sound.play(e.t === 'rain' ? 'rain' : 'frenzy');
      } else if (e.k === 'evEnd') {
        if (e.t === 'rain' && rainCoins) feed(`Pluie de pièces : ${rainCoins} pièce${rainCoins > 1 ? 's' : ''} pour toi !`, 'good');
      } else if (e.k === 'clear' && latest && ['classic', 'endless'].includes(latest.team.mo)) {
        banner(`MANCHE ${e.w} RÉUSSIE !<small>+1 vie · bonus ${250 * e.w} pts · tu repars d'une taille neuve</small>`);
      } else if (e.k === 'clear') {
        banner(`VAGUE ${e.w} TERMINÉE<small>+1 vie${solo ? '' : " d'équipe"} · bonus ${250 * e.w} pts</small>`);
      }
    }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Événement en cours (Frénésie, Pluie de pièces) : pastille en haut et ambiance de l'écran
  function updateEventHud(ev) {
    const el = $('eventChip');
    document.body.classList.toggle('frenzy', !!ev && ev[0] === 'frenzy');
    if (!ev) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
    const rain = ev[0] === 'rain';
    const html = `<svg><use href="#${rain ? 'i-coin' : 'i-flame'}"/></svg><span>${rain ? 'Pluie de pièces' : 'Frénésie'}</span><b>${ev[1]}</b>`
      + (rain && rainCoins ? `<em>+${rainCoins}</em>` : '');
    if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
    el.className = rain ? 'rain' : 'frenzy';
  }

  // ---------- Rogue-like : choix d'un pouvoir et pouvoirs actifs ----------
  let boonKey = '', boonSent = false;
  function boonIcon(b, cls = '') {
    return `<svg class="${cls}" style="color:${RARITY[b.rarity].color}"><use href="#${b.icon}"/></svg>`;
  }
  function updateBoons(me) {
    // Barre des pouvoirs actifs (icône + niveau)
    const bo = me.bo || {};
    const bar = Object.entries(bo).map(([id, n]) => {
      const b = BOON[id];
      return b ? `<span class="boonChip ${b.rarity}" title="${esc(b.name)} : ${esc(b.desc(n))}">${boonIcon(b)}${n > 1 ? `<b>${n}</b>` : ''}</span>` : '';
    }).join('');
    const el = $('boonBar');
    if (el.dataset.h !== bar) { el.dataset.h = bar; el.innerHTML = bar; }

    // Écran de choix
    const of = me.of;
    const pick = $('boonPick');
    document.body.classList.toggle('picking', !!of && !boonSent);
    if (!of) {
      boonKey = ''; boonSent = false;
      if (!pick.classList.contains('hidden')) pick.classList.add('hidden');
      return;
    }
    const [ids, left] = of;
    const key = ids.join(',');
    if (key !== boonKey) {
      boonKey = key; boonSent = false;
      const anyLeg = ids.some((id) => BOON[id] && BOON[id].rarity === 'legendary');
      $('boonTitle').textContent = anyLeg ? 'Pouvoir légendaire !' : 'Choisis un pouvoir';
      $('boonCards').innerHTML = ids.map((id, i) => {
        const b = BOON[id];
        if (!b) return '';
        const n = (bo[id] || 0) + 1;
        return `<button type="button" class="boonCard ${b.rarity}" data-i="${i}" style="--rc:${RARITY[b.rarity].color}">
          <span class="bkey">${i + 1}</span>
          ${boonIcon(b, 'bicon')}
          <span class="bname">${esc(b.name)}</span>
          <span class="brar">${RARITY[b.rarity].name}${b.max > 1 ? ` · niv. ${n}/${b.max}` : ''}</span>
          <span class="bdesc">${esc(b.desc(n))}</span>
        </button>`;
      }).join('');
      pick.classList.remove('hidden');
      sound.play(anyLeg ? 'record' : 'select');
    }
    $('boonSub').textContent = boonSent ? 'Choix envoyé…' : `Choix au hasard dans ${left} s`;
    const rr = of[2] || 0;
    const rb = $('boonReroll');
    rb.classList.toggle('hidden', !rr);
    const rl = `<svg><use href="#i-dice"/></svg>Relancer (${rr})`;
    if (rb.dataset.h !== rl) { rb.dataset.h = rl; rb.innerHTML = rl; }
    $('boonTimer').style.transform = `scaleX(${Math.max(0, Math.min(1, left / SIM.OFFER_TIME))})`;
  }
  function chooseBoon(i) {
    if (boonSent || !ws || ws.readyState !== 1) return;
    boonSent = true;
    ws.send(JSON.stringify({ t: 'pick', i }));
    $('boonPick').classList.add('hidden');
    document.body.classList.remove('picking');
  }
  function rerollBoons() {
    if (boonSent || !ws || ws.readyState !== 1 || $('boonReroll').classList.contains('hidden')) return;
    ws.send(JSON.stringify({ t: 'reroll' }));
    sound.play('click');
  }
  $('boonReroll').onclick = rerollBoons;
  $('boonCards').addEventListener('click', (e) => {
    const c = e.target.closest('.boonCard');
    if (c) chooseBoon(Number(c.dataset.i));
  });
  addEventListener('keydown', (e) => {
    if ($('boonPick').classList.contains('hidden')) return;
    if (['1', '2', '3', '4'].includes(e.key) && $('boonCards').children[Number(e.key) - 1]) chooseBoon(Number(e.key) - 1);
    else if (e.key === 'r' || e.key === 'R') rerollBoons();
  });

  // ---------- Aventure : carte des chapitres et des niveaux ----------
  let advChapter = 'forest', advSel = null, playAdv = null, lastAdv = null;
  const advStars = () => (profile.data && profile.data.adv) || {};
  const starRow = (n) => [0, 1, 2].map((i) => `<svg class="${i < n ? 'on' : ''}"><use href="#i-star"/></svg>`).join('');
  function renderAdv() {
    const adv = advStars();
    $('advChapters').innerHTML = CHAPTERS.map((c) => {
      const total = c.levels.reduce((sum, l) => sum + (adv[l.id] || 0), 0);
      return `<button type="button" role="tab" data-ch="${c.id}" class="${c.id === advChapter ? 'on' : ''}" style="--cc:${c.color}"${c.soon ? ' disabled' : ''}>
        <svg><use href="#${c.icon}"/></svg><span>${esc(c.name)}</span><small>${c.soon ? 'Bientôt'
          : !levelUnlocked(adv, c.levels[0].id) ? 'Verrouillé' : `${total} / ${c.levels.length * 3} étoiles`}</small></button>`;
    }).join('');
    const ch = CHAPTERS.find((c) => c.id === advChapter);
    const ci = CHAPTERS.indexOf(ch);
    const prevBoss = ci > 0 && CHAPTERS[ci - 1].levels[CHAPTERS[ci - 1].levels.length - 1];
    $('advIntro').textContent = !levelUnlocked(adv, ch.levels[0].id) && prevBoss
      ? `Verrouillé : bats ${prevBoss.bossName ? `le boss « ${prevBoss.bossName} »` : 'le chapitre précédent'} pour ouvrir ce chapitre.`
      : ch.intro || '';
    if (!advSel || !ADV_LEVEL[advSel] || ADV_LEVEL[advSel].chapter !== ch.id) {
      const open = ch.levels.filter((l) => levelUnlocked(adv, l.id));
      advSel = (open.find((l) => !adv[l.id]) || open[open.length - 1] || ch.levels[0]).id; // le prochain à faire
    }
    $('advPath').innerHTML = ch.levels.map((l, i) => {
      const open = levelUnlocked(adv, l.id), st = adv[l.id] || 0;
      return `<button type="button" class="advNode${l.boss ? ' boss' : ''}${open ? '' : ' locked'}${l.id === advSel ? ' sel' : ''}${st ? ' done' : ''}" data-lv="${l.id}" aria-label="${esc(l.name)}">
        <span class="num">${!open ? '<svg><use href="#i-lock"/></svg>' : l.boss ? '<svg><use href="#i-trophy"/></svg>' : i + 1}</span>
        <span class="stars">${starRow(st)}</span></button>`;
    }).join('');
    const l = ADV_LEVEL[advSel], st = adv[l.id] || 0, open = levelUnlocked(adv, l.id);
    $('advDetail').innerHTML = `<h3>${l.boss ? 'Boss' : `Niveau ${l.index + 1}`} : ${esc(l.name)}</h3>
      <p>${esc(l.text)}</p>
      <ul class="advStarList">${starTexts(l).map((tx, i) => `<li class="${i < st ? 'on' : ''}"><svg><use href="#i-star"/></svg>${esc(tx)}</li>`).join('')}</ul>
      <p class="advReward">${st ? `+${STAR_COINS} pièces par nouvelle étoile` : `Première réussite : +${l.reward} pièces, et +${STAR_COINS} par étoile`}</p>
      <button type="button" id="advPlay" class="btn primary xl"${open ? '' : ' disabled'}><svg><use href="#${open ? 'i-play' : 'i-lock'}"/></svg>${open ? 'Jouer' : 'Réussis le niveau précédent'}</button>`;
    $('advPlay').onclick = () => { if (open) startAdventure(l.id); };
  }
  function openAdventure() { renderAdv(); $('advModal').classList.remove('hidden'); }
  $('advBtn').onclick = () => { openAdventure(); sound.play('click'); };
  $('closeAdv').onclick = () => $('advModal').classList.add('hidden');
  $('advModal').onclick = (e) => { if (e.target === $('advModal')) $('advModal').classList.add('hidden'); };
  $('advChapters').onclick = (e) => {
    const b = e.target.closest('[data-ch]');
    if (b && !b.disabled) { advChapter = b.dataset.ch; advSel = null; renderAdv(); }
  };
  $('advPath').onclick = (e) => {
    const b = e.target.closest('[data-lv]');
    if (b) { advSel = b.dataset.lv; renderAdv(); sound.play('click'); }
  };
  function startAdventure(id) {
    $('advModal').classList.add('hidden');
    playAdv = id; lastAdv = id;
    startSolo(true);
  }
  // Niveau suivant du même chapitre (ou null)
  function nextLevel(id) {
    const l = ADV_LEVEL[id];
    const ch = l && CHAPTERS.find((c) => c.id === l.chapter);
    return ch && ch.levels[l.index + 1] ? ch.levels[l.index + 1].id : null;
  }

  // ---------- RPG : le village ----------
  let playRpg = null, rpgSel = null; // zone choisie ; objet sélectionné ('bag:<id>' ou 'gear:<emplacement>')
  const SLOT_ICON = { head: 'i-trophy', neck: 'i-link', tail: 'i-star' };
  const rarity = (id) => RPG.RARITIES.find((r) => r.id === id) || RPG.RARITIES[0];
  const statLine = (st) => [st.dmg && `Dégâts +${st.dmg}`, st.hp && `PV +${st.hp}`, st.spd && `Vitesse +${st.spd} %`].filter(Boolean).join(' · ');
  function hero() { return (profile.data && profile.data.rpg) || RPG.newHero(); }
  function renderRpg(msg = '') {
    const h = hero(), hs = RPG.heroStats(h), xn = RPG.xpFor(h.lvl);
    $('rpgLvl').textContent = h.lvl;
    $('rpgXpTxt').textContent = h.lvl >= RPG.MAX_LEVEL ? 'Niveau maximum' : `${fmt(h.xp)} / ${fmt(xn)} XP`;
    $('rpgXpFill').style.width = `${h.lvl >= RPG.MAX_LEVEL ? 100 : Math.min(100, (100 * h.xp) / xn)}%`;
    $('rpgGold').textContent = fmt(h.gold);
    $('rpgDerived').innerHTML = `<span>PV <b>${hs.maxHp}</b></span><span>Dégâts <b>${hs.dmg}</b></span><span>Vitesse <b>+${Math.round(hs.spd * 100)} %</b></span>`;
    $('rpgPts').textContent = h.pts ? `${h.pts} point${h.pts > 1 ? 's' : ''} à répartir :` : 'Chaque niveau gagné donne 3 points à répartir.';
    $('rpgStats').innerHTML = Object.entries(RPG.STATS).map(([id, d]) => `<div class="rpgStat"><div><b>${d.name} ${h.st[id]}</b><small>${d.desc}</small></div>
      <button type="button" data-stat="${id}"${h.pts ? '' : ' disabled'} aria-label="Un point en ${d.name}">+</button></div>`).join('');
    // Équipement et sac
    $('rpgGear').innerHTML = RPG.SLOTS.map((slot) => {
      const it = h.gear[slot];
      return `<button type="button" class="rpgSlot${rpgSel === `gear:${slot}` ? ' sel' : ''}" data-slot="${slot}"${it ? ` style="border-color:${rarity(it.rar).color}"` : ''}>
        <small>${RPG.SLOT_NAMES[slot]}</small><b>${it ? esc(it.name) : 'Vide'}</b></button>`;
    }).join('');
    $('rpgBag').innerHTML = Array.from({ length: RPG.BAG_MAX }, (_, i) => {
      const it = h.bag[i];
      if (!it) return '<button type="button" class="empty" tabindex="-1" aria-hidden="true"></button>';
      const c = rarity(it.rar).color;
      return `<button type="button" data-item="${it.id}" class="${rpgSel === `bag:${it.id}` ? 'sel' : ''}" style="border-color:${c};color:${c}" aria-label="${esc(it.name)}"><svg><use href="#${SLOT_ICON[it.slot]}"/></svg></button>`;
    }).join('');
    const [where, key] = (rpgSel || '').split(':');
    const it = where === 'bag' ? h.bag.find((x) => x.id === key) : where === 'gear' ? h.gear[key] : null;
    const box = $('rpgItem');
    box.classList.toggle('hidden', !it && !msg);
    if (it) {
      const R = rarity(it.rar);
      box.innerHTML = `<b style="color:${R.color}">${esc(it.name)}</b><p>${R.name} · niveau ${it.lvl} · ${RPG.SLOT_NAMES[it.slot]}</p><p>${statLine(it.st)}</p>
        <div class="row2">${where === 'bag'
          ? `<button type="button" class="btn primary" data-act="equip">Équiper</button><button type="button" class="btn secondary" data-act="sell">Vendre (+${RPG.itemPrice(it)})</button>`
          : '<button type="button" class="btn secondary" data-act="unequip">Enlever</button>'}</div>${msg ? `<p class="hint">${esc(msg)}</p>` : ''}`;
    } else if (msg) box.innerHTML = `<p class="hint">${esc(msg)}</p>`;
    // Quêtes
    $('rpgQuests').innerHTML = RPG.QUESTS.map((q) => {
      const st = h.q[q.id], open = h.zones.includes(q.zone), done = st === 'done', n = done ? q.n : st || 0;
      return `<li class="${done ? 'done' : ''}${open ? '' : ' locked'}"><b>${esc(q.name)}${done ? '<svg><use href="#i-check"/></svg>' : ''}</b>
        <span>${open ? esc(q.text) : `${esc(RPG.ZONE[q.zone].name)} : zone pas encore ouverte`}</span>
        ${open && !done ? `<div class="qbar"><i style="width:${(100 * n) / q.n}%"></i></div><small>${n} / ${q.n} · récompense : ${q.xp} XP, ${q.gold} or, un objet ${rarity(q.item).name.toLowerCase()}</small>` : ''}</li>`;
    }).join('');
    $('rpgSkills').innerHTML = RPG.SKILLS.map((k) => `<li class="${h.lvl >= k.lvl ? '' : 'locked'}"><b>${esc(k.name)}</b>
      <span>${esc(k.desc)}</span><small>${h.lvl >= k.lvl ? `Prête · recharge ${k.cd} s · touche ${RPG.SKILLS.indexOf(k) + 1}` : `Au niveau ${k.lvl}`}</small></li>`).join('');
    $('rpgZones').innerHTML = RPG.ZONES.map((z) => {
      const open = h.zones.includes(z.id), need = z.need && RPG.QUEST[z.need];
      return `<div class="rpgZone${open ? '' : ' locked'}"><b>${esc(z.name)}</b><small>Niveaux ${z.lvl[0]} à ${z.lvl[1]}</small><span class="hint">${esc(z.text)}</span>
        <button type="button" class="btn primary" data-zone="${z.id}"${open ? '' : ' disabled'}>${open ? 'Partir' : `Réussis « ${esc(need ? need.name : '')} »`}</button></div>`;
    }).join('');
  }
  async function rpgAction(op, args) {
    const err = await profile.action(op, args);
    if (!err && op !== 'rpgStat') rpgSel = null;
    renderRpg(err);
    if (!err) sound.play('select');
  }
  $('rpgBtn').onclick = () => { rpgSel = null; renderRpg(); $('rpgModal').classList.remove('hidden'); sound.play('click'); };
  $('closeRpg').onclick = () => $('rpgModal').classList.add('hidden');
  $('rpgStats').onclick = (e) => { const b = e.target.closest('[data-stat]'); if (b && !b.disabled) rpgAction('rpgStat', { stat: b.dataset.stat }); };
  $('rpgGear').onclick = (e) => { const b = e.target.closest('[data-slot]'); if (b && hero().gear[b.dataset.slot]) { rpgSel = `gear:${b.dataset.slot}`; renderRpg(); } };
  $('rpgBag').onclick = (e) => { const b = e.target.closest('[data-item]'); if (b) { rpgSel = `bag:${b.dataset.item}`; renderRpg(); } };
  $('rpgItem').onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const [, key] = (rpgSel || '').split(':');
    if (b.dataset.act === 'equip') rpgAction('rpgEquip', { id: key });
    else if (b.dataset.act === 'sell') rpgAction('rpgSell', { id: key });
    else rpgAction('rpgUnequip', { slot: key });
  };
  $('rpgZones').onclick = (e) => {
    const b = e.target.closest('[data-zone]');
    if (!b || b.disabled) return;
    $('rpgModal').classList.add('hidden');
    playAdv = null; playRpg = lastRpg = b.dataset.zone;
    startSolo(true);
  };

  // ---------- Mode de jeu en solo (écran d'accueil) ----------
  let soloMode = localStorage.getItem('snakecoop.soloMode') || 'classic';
  if (!SOLO_MODES.includes(soloMode)) soloMode = 'classic';
  function renderSoloMode() {
    const m = MODES.find((x) => x.id === soloMode);
    $('soloModeBtn').innerHTML = `<svg><use href="#${m.icon}"/></svg><span>Mode : ${esc(m.name)}</span>`;
    $('soloModeList').innerHTML = MODES.filter((x) => SOLO_MODES.includes(x.id)).map((x) => `
      <button type="button" role="radio" aria-checked="${x.id === soloMode}" class="soloModeItem${x.id === soloMode ? ' on' : ''}" data-mode="${x.id}">
        <svg><use href="#${x.icon}"/></svg><span><b>${esc(x.name)}</b><small>${esc(x.desc)}</small></span>
      </button>`).join('');
  }
  renderSoloMode();
  $('soloModeBtn').onclick = () => { $('soloModes').classList.remove('hidden'); sound.play('click'); };
  $('closeSoloModes').onclick = () => $('soloModes').classList.add('hidden');
  $('soloModes').onclick = (e) => { if (e.target === $('soloModes')) $('soloModes').classList.add('hidden'); };
  $('soloModeList').onclick = (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    soloMode = b.dataset.mode;
    localStorage.setItem('snakecoop.soloMode', soloMode);
    renderSoloMode();
    sound.play('select');
    $('soloModes').classList.add('hidden');
  };

  // ---------- Salon multijoueur ----------
  let lobbyKey = '';
  function updateLobby(t) {
    const inLobby = t.ph === 'lobby';
    document.body.classList.toggle('inLobby', inLobby);
    $('lobby').classList.toggle('hidden', !inLobby);
    if (!inLobby) { lobbyKey = ''; return; }
    const host = t.ho === myPid;
    const players = t.pl || [];
    const mode = MODES.find((m) => m.id === t.mo) || MODES[0];
    const key = `${roomCode}|${t.ho}|${t.mo}|${t.lv}|${players.map((p) => p.join(':')).join(',')}`;
    if (key === lobbyKey) return;
    lobbyKey = key;
    $('lobbyCode').textContent = roomCode;
    // Mode de jeu : l'hôte choisit, les autres voient le choix
    $('lobbyModeName').textContent = mode.name;
    $('lobbyModes').classList.toggle('readonly', !host);
    $('lobbyModes').innerHTML = MODES.map((m) => `<button type="button" role="radio" data-mode="${m.id}" aria-checked="${m.id === mode.id}"
      class="${m.id === mode.id ? 'on' : ''}"${host ? '' : ' disabled'}><svg><use href="#${m.icon}"/></svg><span>${m.name}</span></button>`).join('');
    $('lobbyModeDesc').textContent = mode.desc;
    const advMode = mode.id === 'adventure', rpgMode = mode.id === 'rpg';
    $('lobbyLevels').classList.toggle('hidden', !advMode && !rpgMode);
    if (rpgMode) { // RPG : les zones ouvertes pour le héros de l'hôte
      const h = hero();
      $('lobbyLevels').innerHTML = `<div class="lobbyChap">Zones</div>` + RPG.ZONES.map((z) => {
        const on = z.id === t.lv, ok = host && h.zones.includes(z.id);
        return `<button type="button" data-lv="${z.id}" class="${on ? 'on' : ''}"${ok ? '' : ' disabled'}><svg><use href="#i-map"/></svg><span>${esc(z.name)}</span></button>`;
      }).join('');
      $('lobbyModeDesc').textContent = RPG.ZONE[t.lv] ? `${RPG.ZONE[t.lv].name} (niveaux ${RPG.ZONE[t.lv].lvl.join(' à ')}) : ${RPG.ZONE[t.lv].text}` : `${mode.desc} Choisis une zone.`;
    }
    if (advMode) {
      const myAdv = advStars();
      $('lobbyLevels').innerHTML = CHAPTERS.filter((c) => !c.soon).map((c) => `<div class="lobbyChap">${esc(c.name)}</div>`
        + ADV_LEVELS.filter((l) => l.chapter === c.id).map((l) => { // (niveaux rangés par chapitre)
          const on = l.id === t.lv, ok = host && levelUnlocked(myAdv, l.id);
          return `<button type="button" data-lv="${l.id}" class="${on ? 'on' : ''}"${ok ? '' : ' disabled'} title="${esc(l.name)}">${l.boss ? '<svg><use href="#i-trophy"/></svg>' : l.index + 1}<span>${esc(l.name)}</span></button>`;
        }).join('')).join('');
      $('lobbyModeDesc').textContent = ADV_LEVEL[t.lv] ? `${ADV_LEVEL[t.lv].name} : ${ADV_LEVEL[t.lv].text}` : mode.desc;
    }
    const roles = mode.id === 'roles';
    $('lobbyRoles').classList.toggle('hidden', !roles);
    const myRole = (players.find((p) => p[0] === myPid) || [])[4] || '';
    for (const b of $('lobbyRoles').children) b.classList.toggle('active', b.dataset.role === myRole);
    const roleName = { guard: 'Gardien', scout: 'Éclaireur' };
    $('lobbyPlayers').innerHTML = players.map(([id, name, sk, hue, role]) => {
      const sl = SKIN_LIST.find((x) => x.id === sk);
      return `<li class="${id === myPid ? 'me' : ''}"><i style="background:hsl(${hue},75%,58%)"></i>
        <span class="pn">${esc(name)}</span><span class="ps">${roles && role ? roleName[role] : sl ? esc(sl.label) : ''}</span>
        ${id === t.ho ? '<span class="tag host">Hôte</span>' : ''}${id === myPid ? '<span class="tag">Toi</span>' : ''}</li>`;
    }).join('');
    const hostName = (players.find((p) => p[0] === t.ho) || [])[1] || "l'hôte";
    $('lobbyStart').classList.toggle('hidden', !host);
    $('lobbyWait').textContent = host
      ? (players.length > 1 ? `${players.length} joueurs prêts. Lance quand tout le monde est là !` : 'Attends tes amis, ou lance la partie seul.')
      : `En attente que ${hostName} lance la partie…`;
  }
  $('lobbyModes').onclick = (e) => {
    const b = e.target.closest('[data-mode]');
    if (b && !b.disabled && ws && ws.readyState === 1) { ws.send(JSON.stringify({ t: 'mode', m: b.dataset.mode })); sound.play('click'); }
  };
  $('lobbyLevels').onclick = (e) => {
    const b = e.target.closest('[data-lv]');
    if (b && !b.disabled && ws && ws.readyState === 1) { ws.send(JSON.stringify({ t: 'level', l: b.dataset.lv })); sound.play('click'); }
  };
  $('lobbyRoles').onclick = (e) => {
    const b = e.target.closest('[data-role]');
    if (b && ws && ws.readyState === 1) { ws.send(JSON.stringify({ t: 'role', r: b.dataset.role })); sound.play('click'); }
  };
  $('lobbyStart').onclick = () => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'start' }));
  };
  $('lobbyQuit').onclick = () => quitGame();
  $('lobbyInvite').onclick = () => inviteLink($('lobbyInvite'));

  // ---------- Modes coopératifs : objectif en haut de l'écran ----------
  let lastOver = null; // dernier événement de fin de partie (victoire ? raison ?)
  // Barre du boss : sa vie, et ce qu'il faut faire maintenant
  // (ma taille compte : au-delà de « armor » je résiste à une morsure, au-delà de « big » mes coups comptent double)
  function bossText([hp, max, , name, open, charging, armor, big], myMass) {
    const who = `${name || 'Titan'} ${hp}/${max}`;
    const strong = big && myMass >= big;
    if (open) return `${who} · ÉTOURDI ${open} s : frappe ses points dorés${strong ? ' (coups ×2)' : ''} !`;
    if (charging) return `${who} · il va charger : écarte-toi !`;
    if (!myMass || !big) return `${who} · esquive sa charge, puis frappe quand il est étourdi`; // (boss pas encore là)
    return `${who} · ${strong ? 'tu es grand : coups ×2, tu résistes à une morsure' : myMass >= armor
      ? `tu résistes à une morsure · coups ×2 dès ${fmt(big)}` : 'trop petit, sa morsure tue : mange ses sbires'}`;
  }

  function updateObjective(t, me, myMass = 0) {
    const md = t.md || {};
    let text = '', k = -1, warn = false, go = false;
    if (md.adv) {
      const [, kind, prog, n] = md.adv;
      if (kind === 'length') { text = `Longueur : ${fmt(Math.min(prog, n))} / ${n}`; k = prog / n; }
      else if (kind === 'eat') { text = `Serpents mangés : ${prog} / ${n}`; k = prog / n; }
      else if (kind === 'coins') { text = `Pièces : ${prog} / ${n}`; k = prog / n; }
      else if (kind === 'survive') { text = `Tiens bon : ${prog} / ${n} s`; k = prog / n; }
      else if (kind === 'egg' && md.egg) { text = `Œuf : ${md.egg[3]}/${md.egg[4]} · vague ${prog}/${n}`; k = md.egg[3] / md.egg[4]; warn = k < 0.35; }
      else if (kind === 'boss' && md.raid) { text = bossText(md.raid, myMass); k = md.raid[0] / md.raid[1]; go = !!md.raid[4]; warn = !!md.raid[5]; }
    } else if (t.mo === 'rpg' && me.rp) {
      const q = me.rp.q;
      text = q ? `${q[0]} : ${q[2]} / ${q[3]}` : 'Quêtes de la zone finies : retourne au village !';
      k = q ? q[2] / q[3] : 1;
    } else if (t.mo === 'tether') {
      const l = (md.tl || []).find((x) => true);
      text = !l ? 'Attelage : il faut être au moins deux' : l[2] ? 'Lien actif : faites passer le rayon à travers les ennemis !' : 'Lien cassé : rapprochez-vous !';
      warn = !!l && !l[2];
    } else if (md.egg) {
      const [, , , hp, max] = md.egg;
      text = `Œuf de dragon : ${hp}/${max}`; k = hp / max; warn = k < 0.35;
    } else if (md.raid) {
      const [hp, max] = md.raid;
      text = bossText(md.raid, myMass); k = hp / max; go = !!md.raid[4]; warn = !!md.raid[5];
    } else if (md.rs) {
      const [saved, goal] = md.rs;
      text = `Bébés sauvés : ${saved}/${goal}`; k = saved / goal;
    } else if (t.mo === 'roles') {
      text = me.ro === 'guard' ? "Gardien : les Éclaireurs t'apportent leurs pièces"
        : me.cg ? `Tu portes ${me.cg} pièce${me.cg > 1 ? 's' : ''} : rapporte-les au Gardien !` : 'Éclaireur : ramasse les pièces et rapporte-les au Gardien';
      warn = me.ro !== 'guard' && me.cg >= 10;
    }
    const el = $('objBar');
    document.body.classList.toggle('hasObj', !!text && t.ph !== 'lobby');
    if (!text || t.ph === 'lobby') { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.classList.toggle('warn', warn);
    el.classList.toggle('go', go); // boss étourdi : c'est le moment
    el.classList.toggle('nobar', k < 0);
    if ($('objText').textContent !== text) $('objText').textContent = text;
    if (k >= 0) $('objFill').style.transform = `scaleX(${Math.max(0, Math.min(1, k))})`;
  }

  // ---------- Sprint du joueur (rechargeable) ----------
  let sprintLocal = 0, sprintLeft = 0;
  function doSprint() {
    if (!ws || ws.readyState !== 1 || !myPid || sprintLeft > 0 || !(latest && latest.me && latest.me.s)) return;
    ws.send(JSON.stringify({ t: 'sprint' }));
    sprintLocal = performance.now() + SIM.SPRINT_DUR * 1000;
    sprintLeft = SIM.SPRINT_CD; // en attendant la confirmation du serveur
    sound.play('turbo');
    const b = $('sprintBtn');
    b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  }
  $('sprintBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); doSprint(); });
  function updateSprint(s) {
    const show = !!s.me.s && s.team.ph !== 'lobby';
    const b = $('sprintBtn');
    b.classList.toggle('hidden', !show);
    if (!show) return;
    sprintLeft = s.me.sr || 0;
    b.style.setProperty('--p', String(1 - Math.min(1, sprintLeft / SIM.SPRINT_CD)));
    b.classList.toggle('ready', sprintLeft <= 0);
  }

  // RPG : boutons des compétences (recharge, verrouillées tant que le niveau n'est pas atteint)
  function updateSkills(s) {
    const rp = s.me.rp, show = !!rp && !!s.me.s && s.team.ph !== 'lobby';
    $('skillBtns').classList.toggle('hidden', !show);
    if (!show) return;
    for (const b of $('skillBtns').children) {
      const i = +b.dataset.i, left = rp.sk[i], sk = RPG.SKILLS[i];
      b.classList.toggle('locked', left < 0);
      b.classList.toggle('ready', left === 0);
      b.style.setProperty('--p', String(left < 0 ? 0 : 1 - Math.min(1, left / sk.cd)));
      b.title = left < 0 ? `${sk.name} : au niveau ${sk.lvl}` : sk.name;
    }
  }
  function useSkill(i) {
    if (!ws || ws.readyState !== 1 || !latest || !latest.me.rp || latest.me.rp.sk[i] !== 0) return;
    ws.send(JSON.stringify({ t: 'skill', i }));
  }
  $('skillBtns').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    useSkill(+b.dataset.i);
  });

  function updateHud(s) {
    const t = s.team;
    document.body.classList.toggle('rpgMode', t.mo === 'rpg'); // (RPG : pas de classement des longueurs)
    updateSprint(s);
    updateSkills(s);
    updateLobby(t);
    updateEventHud(t.ev);
    updateBoons(s.me);
    const advL = t.mo === 'adventure' && ADV_LEVEL[t.lv];
    const rz = t.mo === 'rpg' && RPG.ZONE[t.lv], rp = s.me.rp;
    $('waveLine').textContent = rz ? rz.name : advL ? `${CHAPTERS.find((c) => c.id === advL.chapter).name.replace(/^(La|Le|Les) /, '')} ${advL.index + 1}`
      : t.w === 0 ? 'Préparation' : t.mo === 'raid' ? 'Raid du Titan'
      : t.mo === 'egg' ? `Vague ${t.w}/5` : t.mo === 'classic' ? (t.w > 10 ? 'Boss final' : `Manche ${t.w}/10`)
      : t.mo === 'endless' ? `Manche ${t.w}` : `Vague ${t.w}`;
    const mineNow = s.snakes.find((x) => x.i === s.me.s);
    updateObjective(t, s.me, mineNow ? mineNow.m : 0);
    const choosing = (t.ch || []).filter((n) => n !== myName);
    const run = t.mo === 'classic' || t.mo === 'endless';
    $('phaseLine').textContent = rz && rp ? `Niveau ${rp.lv} · ${rp.lv >= RPG.MAX_LEVEL ? 'max' : `${fmt(rp.xp)} / ${fmt(rp.xn)} XP`} · Dégâts ${rp.dm}`
      : t.ph === 'break' && choosing.length && !s.me.of
      ? `${choosing.join(', ')} choisi${choosing.length > 1 ? 'ssent' : 't'} un pouvoir…`
      : t.ph === 'break'
      ? `Prochaine ${run ? 'manche' : 'vague'} dans ${t.pe}s`
      : t.ph === 'wave' && run ? (t.mo === 'classic' && t.w > 10 ? 'Abats le Roi des serpents !' : `${t.bl} champion${t.bl > 1 ? 's' : ''} à battre`)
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
    $('scoreLine').textContent = `${fmt(t.sc)} pts` + (solo ? '' : ` · ${t.np} joueur${t.np > 1 ? 's' : ''}`);

    const lb = $('lb');
    lb.innerHTML = s.lb.map(([n, m, bot, pid]) =>
      `<li class="${bot ? 'bot' : pid === myPid ? 'me' : 'ally'}"><span>${esc(n)}</span><span>${fmt(m)}</span></li>`).join('');

    const kills = `<b>${s.me.k}</b>élimination${s.me.k > 1 ? 's' : ''}`;
    $('mePanel').innerHTML = s.me.s ? `<b>${fmt(s.me.m)}</b>de long · ${kills}` : kills;

    const c = $('center');
    if (t.ph === 'over' && lastOver && lastOver.win) {
      c.innerHTML = `<div class="big gold">VICTOIRE !</div>${esc(lastOver.txt || '')} · score ${fmt(t.sc)}<br>${solo ? 'Nouvelle partie' : 'Retour au salon'} dans ${t.pe}s`;
    } else if (t.ph === 'over') {
      const why = lastOver && lastOver.txt ? `${esc(lastOver.txt)} · ` : `Vague ${t.w} atteinte · `;
      c.innerHTML = `<div class="big red">${solo ? "PARTIE TERMINÉE" : "ÉQUIPE VAINCUE"}</div>${why}score ${fmt(t.sc)}<br>${solo ? 'Nouvelle partie' : 'Retour au salon'} dans ${t.pe}s`;
    } else if (!s.me.s) {
      const who = !s.me.kb || s.me.kb === 'la bordure' ? 'Éliminé par la bordure' : `Mangé par ${esc(s.me.kb)}`;
      c.innerHTML = `<div class="big">${who}</div>` + (t.l > 0
        ? `Réapparition${t.np > 1 ? " près d'un coéquipier" : ''} dans ${s.me.rs}s`
        : "Plus de vies d'équipe… tes coéquipiers doivent finir la vague pour te ramener !");
    } else {
      c.innerHTML = '';
    }
    if (lastPhase === 'over' && t.ph !== 'over') banner('NOUVELLE PARTIE<small>Bonne chance !</small>');
    if (lastPhase && lastPhase !== 'over' && t.ph === 'over') sound.play(lastOver && lastOver.win ? 'record' : 'over');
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
    // Nourriture : position interpolée entre les deux instantanés (elle bouge avec l'aimant).
    // Pour le rendu : food = x, y, rayon, teinte ; chunks (boules de serpent coupé) = x, y, rayon,
    // teinte, skin, id.
    const fb = b.food, fa = a.food, food = [], chunks = [], coins = [];
    for (let i = 0; i < fb.length; i += 6) {
      const j = a === b ? undefined : a.foodIdx.get(fb[i]);
      let x = fb[i + 1], y = fb[i + 2];
      if (j !== undefined) { x = fa[j + 1] + (x - fa[j + 1]) * t; y = fa[j + 2] + (y - fa[j + 2]) * t; }
      if (fb[i + 5] >= 0) chunks.push(x, y, fb[i + 3], fb[i + 4], fb[i + 5], fb[i]);
      else if (fb[i + 5] === -2) coins.push(x, y, fb[i + 3], fb[i]); // pièce (pluie de pièces)
      else food.push(x, y, fb[i + 3], fb[i + 4]);
    }
    return { snakes: out, food, chunks, coins, pu: b.pu || [], me: b.me, team: b.team, cam };
  }

  // ---------- Prédiction de mon serpent ----------
  // Mon serpent n'attend pas le serveur : on part de sa dernière position connue et on le fait
  // avancer ici, en tournant tout de suite vers la direction demandée. Le serveur reste l'arbitre :
  // à chaque nouvel instantané on repart de sa version, et un petit écart résiduel est lissé.
  const pred = { err: [0, 0], aErr: 0, last: null };

  function predictMine(now, dt) {
    const L = latest;
    const sl = L && L.byId.get(L.me.s);
    if (!sl || sl.p.length < 4) { pred.last = null; return null; }
    // L'instantané ne tient pas encore compte de mes derniers gestes (envoyés il y a environ
    // un aller-retour) : on prédit donc sur son âge plus ce temps d'aller-retour.
    const age = Math.min(0.35, Math.max(0, (now - offset - L.tm + net.rtt) / 1000));
    const r = sl.r, sp = Math.min(r, SIM.R_SOFT) * 0.84; // les points envoyés sont espacés de 2 segments
    let speed = sl.sp || (sl.b ? SIM.BOOST_SPEED : SIM.BASE_SPEED); // vitesse réelle (Dash, Frénésie…)
    if (performance.now() < sprintLocal) speed = Math.max(speed, SIM.SPRINT_SPEED); // sprint demandé : on n'attend pas le serveur
    const turn = turnRateFor(r) * (sl.tm || 1); // (glace : on tourne moins vite)
    const p = sl.p.slice();
    let a = sl.a;
    const steps = Math.ceil(age * 120);
    const h = steps ? age / steps : 0;
    for (let i = 0; i < steps; i++) {
      const diff = Math.atan2(Math.sin(input.angle - a), Math.cos(input.angle - a));
      a += Math.max(-turn * h, Math.min(turn * h, diff));
      p[0] += Math.cos(a) * speed * h;
      p[1] += Math.sin(a) * speed * h;
      for (let k = 2; k < p.length; k += 2) { // chaque point suit le précédent à distance fixe
        const dx = p[k] - p[k - 2], dy = p[k + 1] - p[k - 1];
        const d = Math.hypot(dx, dy) || 1;
        if (d > sp) { p[k] = p[k - 2] + (dx / d) * sp; p[k + 1] = p[k - 1] + (dy / d) * sp; }
      }
    }
    // Lissage de la correction quand un nouvel instantané contredit un peu la prédiction
    if (pred.last && pred.last.snap !== L) {
      pred.err[0] += pred.last.x - p[0];
      pred.err[1] += pred.last.y - p[1];
      pred.aErr += Math.atan2(Math.sin(pred.last.a - a), Math.cos(pred.last.a - a));
      if (Math.hypot(pred.err[0], pred.err[1]) > sl.r * 6) { pred.err = [0, 0]; pred.aErr = 0; } // réapparition
    }
    const decay = Math.exp(-dt * 10);
    pred.err[0] *= decay; pred.err[1] *= decay; pred.aErr *= decay;
    for (let k = 0; k < p.length; k += 2) { p[k] += pred.err[0]; p[k + 1] += pred.err[1]; }
    pred.last = { snap: L, x: p[0] - pred.err[0], y: p[1] - pred.err[1], a };
    return { ...sl, p, a: a + pred.aErr };
  }

  // ---------- Particules ----------

  // ---------- Effets cartoon (qualité moyenne et haute) ----------
  // Bouffées blanches cernées de noir, petites étoiles et onde de choc au sol, quand un serpent est mangé ou coupé
  let toonFx = [];
  const fancy = () => settings.quality !== 'low' && !reduceMotion;
  function cartoonBurst(x, y, size = 1, hue = 45) {
    if (!fancy()) return;
    const t = performance.now();
    toonFx.push({ k: 'wave', x, y, t, d: 480, r: 200 * size, hue });
    toonFx.push({ k: 'wave', x, y, t: t + 90, d: 420, r: 130 * size, hue: (hue + 30) % 360 }); // (deuxième onde, plus petite)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.5;
      toonFx.push({ k: 'puff', x, y, a, v: (90 + Math.random() * 70) * size, t, d: 520 + Math.random() * 180, r: (18 + Math.random() * 12) * size });
    }
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      toonFx.push({ k: 'star', x, y, a, v: (150 + Math.random() * 110) * size, t, d: 620, r: (11 + Math.random() * 7) * size, rot: Math.random() * 3 });
    }
    if (toonFx.length > 160) toonFx = toonFx.slice(-160);
  }
  if (location.hostname === 'localhost') { window.__fx = (slow = 1) => { const n = toonFx.length; cartoonBurst(cam.x, cam.y, 1.2, 45); for (const f of toonFx.slice(n)) f.d *= slow; }; window.__fxn = () => [toonFx.length, fancy(), settings.quality]; window.__world = world; window.__latest = () => latest; } // (essais en local)
  // Pièces et bonus scintillent de temps en temps (seulement ceux à l'écran)
  function sparkle(st, dt) {
    if (!fancy() || !st) return;
    const t = performance.now();
    const add = (x, y, chance, size) => {
      if (Math.random() > chance * dt) return;
      const pr = world.project(x, y, 0);
      if (!pr.front || pr.x < 0 || pr.x > W || pr.y < 0 || pr.y > H) return;
      toonFx.push({ k: 'spark', x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 30, a: 0, v: 0, t, d: 380, r: size * (0.8 + Math.random() * 0.5), rot: Math.random() });
    };
    const c = st.coins || [];
    for (let i = 0; i < c.length; i += 4) add(c[i], c[i + 1], 0.9, 9);
    const pu = st.pu || [];
    for (let i = 0; i < pu.length; i += 3) add(pu[i], pu[i + 1], 2.2, 12);
  }

  function drawStar(cx, cy, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 ? r * 0.42 : r, a = rot + (i / 8) * Math.PI * 2;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  function drawToonFx(now) {
    if (!toonFx.length) return;
    ctx.save();
    ctx.lineJoin = 'round';
    for (const f of toonFx) {
      const u = (now - f.t) / f.d;
      if (u < 0 || u >= 1) continue;
      if (f.k === 'wave') { // onde de choc au sol
        const ring = groundRing(f.x, f.y, f.r * (0.25 + 0.75 * Math.sqrt(u)), 2, 28);
        if (!ring) continue;
        ctx.globalAlpha = 1 - u;
        ctx.strokeStyle = '#05070f'; ctx.lineWidth = 10 * (1 - u) + 2; strokePts(ring); ctx.stroke();
        ctx.strokeStyle = `hsl(${f.hue},100%,72%)`; ctx.lineWidth = 6 * (1 - u) + 1.5; strokePts(ring); ctx.stroke();
        continue;
      }
      const e = 1 - (1 - u) * (1 - u); // départ vif, arrivée douce
      const pr = world.project(f.x + Math.cos(f.a) * f.v * e, f.y + Math.sin(f.a) * f.v * e, 20 + 30 * e);
      if (!pr.front) continue;
      const k = world.pxPerUnit;
      ctx.globalAlpha = u < 0.7 ? 1 : (1 - u) / 0.3;
      if (f.k === 'puff') { // bouffée : grossit puis s'évapore
        const r = f.r * k * (0.6 + 0.8 * e) * (u > 0.7 ? 1 - (u - 0.7) : 1);
        ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 3;
        ctx.stroke(); ctx.fill();
      } else if (f.k === 'spark') { // scintillement (pièces, bonus) : petite étoile qui apparaît puis s'éteint
        const g = Math.sin(u * Math.PI);
        drawStar(pr.x, pr.y, f.r * k * g, f.rot);
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#ffc23d'; ctx.lineWidth = 2;
        ctx.stroke(); ctx.fill();
      } else { // étoile qui tourne
        drawStar(pr.x, pr.y, f.r * k * (1 - 0.5 * u), f.rot + u * 4);
        ctx.fillStyle = u < 0.5 ? '#fff6c8' : '#ffc23d'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 2.5;
        ctx.stroke(); ctx.fill();
      }
    }
    ctx.restore();
    toonFx = toonFx.filter((f) => now - f.t < f.d);
  }

  // Traînée de vitesse : deux traits blancs qui suivent le corps derrière la tête (sprint, Turbo, Dash)
  function drawTrails(snakes) {
    if (!fancy()) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of snakes) {
      const fast = (s.b && !s.t) || (s.f & 16) || (s.f & 1);
      if (!fast || s.hid) continue;
      const n = Math.min(s.p.length / 2, 16);
      if (n < 4) continue;
      for (const side of [-1, 1]) {
        let prev = null;
        for (let k = 1; k < n; k++) {
          const x = s.p[k * 2], y = s.p[k * 2 + 1], px = s.p[k * 2 - 2], py = s.p[k * 2 - 1];
          const a = Math.atan2(y - py, x - px) + Math.PI / 2;
          const off = s.r * 1.05;
          const pr = world.project(x + Math.cos(a) * off * side, y + Math.sin(a) * off * side, s.r * 0.9);
          if (prev && pr.front) {
            ctx.globalAlpha = 0.8 * (1 - k / n);
            ctx.strokeStyle = s.f & 16 ? '#a8ffe0' : '#ffffff';
            ctx.lineWidth = Math.max(1.5, 6 * (1 - k / n));
            ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(pr.x, pr.y); ctx.stroke();
          }
          prev = pr.front ? pr : null;
        }
      }
    }
    ctx.restore();
  }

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
    const vIdx = variant ? CATALOG.skins[skin].variants.findIndex((x) => x.id === variant) + 1 : 0; // aperçu de la variante
    return { i: -1, n: '', h: 195, k: skin, v: vIdx, r, a, b: 0, t: 0, g: 0, p };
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
  // Cercle au sol (coordonnées du jeu) projeté à l'écran : liste de points, ou null s'il passe derrière la caméra
  function groundRing(x, y, r, h = 2, n = 40) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const pr = world.project(x + Math.cos(a) * r, y + Math.sin(a) * r, h);
      if (!pr.front) return null;
      pts.push(pr);
    }
    return pts;
  }
  function strokePts(pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }

  // Météo des chapitres : traînées de sable qui filent avec le vent, flocons du blizzard (en écran)
  let weather = [];
  function drawWeather(md, dt) {
    const wind = md.wind, snow = md.bz;
    if (!wind && !snow) { weather = []; return; }
    const n = wind ? 9 : 10;
    for (let i = 0; i < n && weather.length < 320; i++) {
      weather.push({ x: Math.random() * W, y: Math.random() * H, life: 1, sz: (wind ? 1.5 : 2.5) + Math.random() * 3 });
    }
    const wx = wind ? wind[0] : 30, wy = wind ? wind[1] : 140;
    const k = Math.hypot(wx, wy) || 1;
    ctx.save();
    ctx.lineCap = 'round';
    for (const p of weather) {
      p.x += (wx / k) * (wind ? 900 : 140) * dt; p.y += (wy / k) * (wind ? 900 : 140) * dt;
      p.life -= dt * (wind ? 1.4 : 0.5);
      if (wind) {
        ctx.strokeStyle = `rgba(240,205,140,${0.75 * p.life})`; ctx.lineWidth = p.sz;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - (wx / k) * 70, p.y - (wy / k) * 70); ctx.stroke();
      } else { // flocons : blancs, avec un contour sombre pour ne pas les confondre avec la nourriture
        ctx.fillStyle = `rgba(255,255,255,${0.95 * p.life})`;
        ctx.strokeStyle = `rgba(120,160,200,${0.6 * p.life})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.sz, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    weather = weather.filter((p) => p.life > 0 && p.x > -60 && p.x < W + 60 && p.y > -60 && p.y < H + 60);
    // Voile coloré sur les bords
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, wind ? 'rgba(210,160,80,.5)' : 'rgba(230,245,255,.65)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawModeOverlay(md, now, list) {
    ctx.save();
    // Sables mouvants
    if (md.qs) {
      for (let i = 0; i < md.qs.length; i += 3) {
        const ring = groundRing(md.qs[i], md.qs[i + 1], md.qs[i + 2], 1, 36);
        if (!ring) continue;
        ctx.fillStyle = 'rgba(176,130,60,.32)'; strokePts(ring); ctx.fill();
        ctx.setLineDash([12, 10]); ctx.lineDashOffset = now / 60;
        ctx.strokeStyle = 'rgba(232,190,110,.7)'; ctx.lineWidth = 3; strokePts(ring); ctx.stroke();
        ctx.setLineDash([]);
        const inner = groundRing(md.qs[i], md.qs[i + 1], md.qs[i + 2] * 0.5, 1, 24);
        if (inner) { ctx.setLineDash([8, 12]); ctx.lineDashOffset = -now / 40; strokePts(inner); ctx.stroke(); ctx.setLineDash([]); }
      }
    }
    // Traînée gelée du Serpent de givre
    if (md.ft) {
      ctx.fillStyle = 'rgba(190,235,255,.35)'; ctx.strokeStyle = 'rgba(220,248,255,.8)'; ctx.lineWidth = 2;
      for (let i = 0; i < md.ft.length; i += 2) {
        const ring = groundRing(md.ft[i], md.ft[i + 1], 60, 1, 14);
        if (!ring) continue;
        strokePts(ring); ctx.fill(); strokePts(ring); ctx.stroke();
      }
    }
    // Le Ver des sables, enfoui : le sable remue là où il est
    if (md.dig) {
      const k = 1 + 0.2 * Math.sin(now / 90);
      const ring = groundRing(md.dig[0], md.dig[1], 120 * k, 2, 28);
      if (ring) {
        ctx.fillStyle = 'rgba(176,130,60,.4)'; strokePts(ring); ctx.fill();
        ctx.strokeStyle = '#e8be6e'; ctx.lineWidth = 4; strokePts(ring); ctx.stroke();
        const c = world.project(md.dig[0], md.dig[1], 10);
        ctx.font = '400 30px "Lilita One", system-ui, sans-serif';
        ctx.fillStyle = '#ffc23d'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 5;
        ctx.strokeText('?', c.x, c.y + 10); ctx.fillText('?', c.x, c.y + 10);
      }
    }
    // Attelage : rayon entre les têtes
    if (md.tl) {
      const byId = new Map(list.map((x) => [x.i, x])); // (contient déjà ma position prédite)
      for (const [ia, ib, on] of md.tl) {
        const A = byId.get(ia), B = byId.get(ib);
        if (!A || !B) continue;
        const pa = world.project(A.p[0], A.p[1], A.r * 1.2), pb = world.project(B.p[0], B.p[1], B.r * 1.2);
        if (!pa.front || !pb.front) continue;
        const d = Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1]);
        const strain = Math.min(1, d / md.max);
        ctx.lineCap = 'round';
        if (on) {
          const pulse = 0.6 + 0.4 * Math.sin(now / 90);
          ctx.strokeStyle = strain > 0.8 ? `rgba(255,170,60,${0.35 * pulse})` : `rgba(56,214,245,${0.35 * pulse})`;
          ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
          ctx.strokeStyle = strain > 0.8 ? '#ffc23d' : '#bff6ff';
          ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
        } else {
          ctx.setLineDash([10, 12]);
          ctx.strokeStyle = 'rgba(255,77,94,.7)'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = '400 16px "Lilita One", system-ui, sans-serif';
          ctx.fillStyle = '#ff4d5e'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 4;
          const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
          ctx.strokeText('Trop loin !', mx, my); ctx.fillText('Trop loin !', mx, my);
        }
      }
    }
    // Boss : points faibles. Blindés (gris, cadenas) tant qu'il n'est pas étourdi ; ouverts (dorés, qui pulsent) ensuite
    if (md.wp) {
      const k = 1 + 0.18 * Math.sin(now / 140);
      for (let i = 0; i < md.wp.length; i += 3) {
        const open = md.wp[i + 2];
        const ring = groundRing(md.wp[i], md.wp[i + 1], open ? 64 * k : 46, 30, 24);
        if (!ring) continue;
        ctx.fillStyle = open ? 'rgba(255,194,61,.3)' : 'rgba(150,160,180,.18)'; strokePts(ring); ctx.fill();
        ctx.strokeStyle = open ? '#ffc23d' : '#8a93a6'; ctx.lineWidth = open ? 5 : 3; strokePts(ring); ctx.stroke();
        const c = world.project(md.wp[i], md.wp[i + 1], 30);
        if (open) {
          ctx.font = '400 26px "Lilita One", system-ui, sans-serif';
          ctx.fillStyle = '#ffc23d'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 5;
          ctx.strokeText('!', c.x, c.y + 9); ctx.fillText('!', c.x, c.y + 9);
        } else drawLock(c.x, c.y);
      }
    }
    // Sauvetage : base au centre et cages
    if (md.rs) {
      const ring = groundRing(0, 0, md.rs[2], 2, 56);
      if (ring) {
        ctx.fillStyle = 'rgba(95,240,181,.10)'; strokePts(ring); ctx.fill();
        ctx.setLineDash([18, 14]); ctx.lineDashOffset = -now / 40;
        ctx.strokeStyle = 'rgba(95,240,181,.8)'; ctx.lineWidth = 4; strokePts(ring); ctx.stroke();
        ctx.setLineDash([]);
        const c = world.project(0, 0, 4);
        ctx.font = '400 22px "Lilita One", system-ui, sans-serif';
        ctx.fillStyle = '#5ff0b5'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 5;
        ctx.strokeText('BASE', c.x, c.y); ctx.fillText('BASE', c.x, c.y);
      }
      const cg = md.cg || [];
      for (let i = 0; i < cg.length; i += 3) {
        const base = groundRing(cg[i], cg[i + 1], 46, 2, 20);
        const top = groundRing(cg[i], cg[i + 1], 46, 90, 20);
        if (!base || !top) continue;
        ctx.strokeStyle = '#ff9de2'; ctx.lineWidth = 3;
        for (let j = 0; j < 20; j += 2) { ctx.beginPath(); ctx.moveTo(base[j].x, base[j].y); ctx.lineTo(top[j].x, top[j].y); ctx.stroke(); }
        strokePts(top); ctx.stroke(); strokePts(base); ctx.stroke();
        const c = world.project(cg[i], cg[i + 1], 120);
        for (let j = 0; j < 3; j++) { // bébés encore enfermés : pastilles pleines ; libérés : vides
          const x = c.x + (j - 1) * 20, y = c.y - 6;
          ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2);
          ctx.lineWidth = 5; ctx.strokeStyle = '#05070f'; ctx.stroke();
          ctx.lineWidth = 2.5; ctx.strokeStyle = '#ff9de2'; ctx.stroke();
          if (j < cg[i + 2]) { ctx.fillStyle = '#ff9de2'; ctx.fill(); }
        }
      }
    }
    ctx.restore();
  }

  let rush = 0; // 0 → 1 : à quel point je fonce (sprint, Turbo, Dash)
  const speedLines = Array.from({ length: 22 }, () => ({ a: Math.random() * Math.PI * 2, d: Math.random(), w: 1 + Math.random() * 2 }));
  // Lignes de vitesse au bord de l'écran quand je fonce
  function drawSpeedLines(dt, ang) {
    if (rush < 0.05 || reduceMotion) return;
    const cx = W / 2, cy = H / 2, R = Math.hypot(W, H) / 2;
    ctx.save();
    ctx.lineCap = 'round';
    for (const l of speedLines) {
      l.d += dt * 2.4;
      if (l.d > 1) { l.d -= 1; l.a = ang + Math.PI + (Math.random() - 0.5) * 2.6; l.w = 1 + Math.random() * 2; } // surtout derrière
      const r0 = R * (0.55 + 0.45 * l.d), r1 = r0 + R * 0.12;
      ctx.strokeStyle = `rgba(255,255,255,${0.22 * rush * (1 - l.d)})`;
      ctx.lineWidth = l.w;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(l.a) * r0, cy + Math.sin(l.a) * r0);
      ctx.lineTo(cx + Math.cos(l.a) * r1, cy + Math.sin(l.a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (now < hitStopUntil) return; // micro-arrêt : l'image reste figée un instant (le jeu, lui, continue)
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    countFps(now);

    const st = latest ? interpolated(now) : null;
    let mine = null, snakes, food;
    if (st) {
      // Viser à la souris : direction entre ma tête et le point du sol sous le pointeur
      const prev = pred.last;
      if (input.mode === 'mouse' && input.hasPtr && prev) {
        const g = world.screenToGround(input.px, input.py);
        // Pointeur presque sur la tête : on garde la direction (sinon le serpent tremblerait)
        if (g && Math.hypot(g.x - prev.x, g.y - prev.y) > 25) input.angle = Math.atan2(g.y - prev.y, g.x - prev.x);
      }
      const me = predictMine(now, dt);
      if (me) {
        const i = st.snakes.findIndex((s) => s.i === me.i);
        if (i >= 0) st.snakes[i] = me; else st.snakes.push(me);
        mine = me;
      }
      if (mine) {
        // La caméra regarde devant le serpent (encore plus loin quand il fonce), et suit vite
        rush += ((mine.b || mine.f & 16 ? 1 : 0) - rush) * Math.min(1, dt * (mine.b ? 8 : 3));
        const lead = 90 + 80 * rush;
        const tx = mine.p[0] + Math.cos(mine.a) * lead, ty = mine.p[1] + Math.sin(mine.a) * lead;
        const k = Math.min(1, dt * 9);
        cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
      } else {
        cam.x += (st.cam[0] - cam.x) * Math.min(1, dt * 4);
        cam.y += (st.cam[1] - cam.y) * Math.min(1, dt * 4);
      }
      const r = mine ? mine.r : 12;
      // La caméra recule quand on grossit ; au-delà du rayon 37, plus doucement (jusqu'à 0,5)
      const targetZoom = r <= 37 ? Math.max(0.7, Math.min(1, 1 - (r - 12) * 0.012)) : Math.max(0.5, 0.7 - (r - 37) * 0.005);
      cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2);
      snakes = st.snakes; food = st.food;
      if (worldR !== world.worldR) world.setWorldR(worldR);
    } else {
      // Le panneau du menu occupe la gauche (ou le bas sur téléphone) : le serpent se montre à côté
      const narrow = W <= 760 || (H <= 520 && W > H);
      cam.x = 0; cam.y = narrow ? 40 : 30; cam.zoom = narrow ? 0.9 : 1.1;
      snakes = [demoSnake(now)]; food = demoFood;
    }

    if (st) zoomNow += (ZOOMS[settings.zoom] - zoomNow) * Math.min(1, dt * 6); // transition douce
    fx.shake *= Math.exp(-dt * 9); fx.punch *= Math.exp(-dt * 8);
    const sx = (Math.random() * 2 - 1) * fx.shake, sy = (Math.random() * 2 - 1) * fx.shake;
    if (!mine) rush *= Math.exp(-dt * 4);
    // (en sprint, la caméra recule un peu : sensation de vitesse)
    world.setView(cam.x + sx, cam.y + sy, (st ? cam.zoom * GAME_ZOOM * zoomNow * (1 - 0.09 * rush) : cam.zoom) * (1 + fx.punch));
    updateInput();

    // Géant : le serpent est dessiné 30 % plus gros
    let drawn = snakes.some((s) => s.f & 8) ? snakes.map((s) => (s.f & 8 ? { ...s, r: s.r * 1.3 } : s)) : snakes;
    if (drawn.some((s) => s.hid)) drawn = drawn.filter((s) => !s.hid); // le Ver des sables, enfoui
    const advT = st && st.team.mo === 'adventure' && ADV_LEVEL[st.team.lv];
    const rpgZ = st && st.team.mo === 'rpg' && RPG.ZONE[st.team.lv];
    world.setTheme(advT ? CHAPTERS.find((c) => c.id === advT.chapter).theme : rpgZ ? rpgZ.theme : null); // sol du monde
    world.update(drawn, food, now, st ? st.pu : [], st ? st.chunks : [], st ? st.coins : []);
    // Turbo : étincelles dorées qui s'échappent derrière la tête
    if (st) {
      for (const s of st.snakes) {
        const dash = s.f & 16;
        const rush = s.b && s.t; // bot qui sprinte : étincelles rouges
        const run = (s.f & 1) || (s.b && !s.t); // Turbo ou sprint du joueur : étincelles dorées
        if (!run && !dash && !rush && !(s.f & 8)) continue;
        if (Math.random() > (dash || rush ? 1 : run ? 0.6 : 0.25)) continue;
        for (let n = dash ? 3 : 1; n > 0; n--) {
          const k = Math.min(s.p.length / 2 - 1, 2 + Math.floor(Math.random() * 4));
          particles.push({
            x: s.p[k * 2] + (Math.random() - 0.5) * s.r, y: s.p[k * 2 + 1] + (Math.random() - 0.5) * s.r,
            vx: -Math.cos(s.a) * (dash ? 220 : 80), vy: -Math.sin(s.a) * (dash ? 220 : 80), life: 0.7,
            hue: rush ? 0 : dash ? 155 : run ? 45 : 268, r: (dash || rush ? 3 : 2) + Math.random() * 2.5,
          });
        }
      }
    }
    world.setEgg(st && st.team.md ? st.team.md.egg : null, now); // Défends l'œuf
    if (!(pv.running && !st)) world.render(); // l'aperçu de la boutique a son propre rendu

    // Calque 2D
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (st) drawTrails(drawn);
    if (mine && rush > 0.05) { // direction de la marche, à l'écran
      const h0 = world.project(mine.p[0], mine.p[1], 0), h1 = world.project(mine.p[0] + Math.cos(mine.a) * 60, mine.p[1] + Math.sin(mine.a) * 60, 0);
      drawSpeedLines(dt, Math.atan2(h1.y - h0.y, h1.x - h0.x));
    }
    ctx.textAlign = 'center';
    let myLen = 0;
    if (st) {
      // Au-dessus de chaque serpent : sa longueur (le plus long mange le plus petit), puis son nom.
      // Ennemis : vert = plus petit que moi (mangeable), rouge = aussi long ou plus (danger).
      const titan = ((st.me && st.me.bo) || {}).titan || 0; // Titan : ma taille compte 1,3 ou 1,6 fois
      myLen = mine ? mine.m * (mine.f & 8 ? 2 : 1) * (titan > 1 ? 1.3 : titan ? 1.15 : 1) * (mine.ro === 'g' ? 1.3 : 1) : 0; // Géant : double ; Gardien
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(5,7,15,0.9)';
      for (const s of st.snakes) {
        if (s.hid) continue; // enfoui : invisible
        const isMe = s.i === st.me.s;
        const pr = world.project(s.p[0], s.p[1], s.r * (s.f & 8 ? 3.4 : 2.6));
        if (!pr.front) continue;
        let col = isMe ? '#ffc23d' : '#5ff0b5';
        if (s.t) col = myLen && s.m < myLen ? '#5ff0b5' : '#ff4d5e';
        if (s.al) col = '#ff9de2'; // bébé allié (Sauvetage)
        if (s.ti) col = '#ff4d5e'; // le Titan
        if (s.ch) col = myLen && s.m < myLen ? '#5ff0b5' : '#ff4d5e'; // champion : mangeable ou pas
        if (s.rp) { // RPG : barre de vie (et niveau des monstres)
          const [lvl, pct, tier] = s.rp, w = tier === 2 ? 110 : tier === 1 ? 80 : 60, y = pr.y + 6;
          ctx.fillStyle = 'rgba(5,7,15,.9)'; ctx.fillRect(pr.x - w / 2 - 2, y - 2, w + 4, 10);
          ctx.fillStyle = s.t ? (tier ? '#ff8c1a' : '#ff4d5e') : '#5ff0b5'; ctx.fillRect(pr.x - w / 2, y, (w * Math.max(0, Math.min(100, pct))) / 100, 6);
          const myLv = latest && latest.me.rp ? latest.me.rp.lv : 1;
          col = !s.t ? (isMe ? '#ffc23d' : '#5ff0b5') : tier === 2 ? '#ffc23d' : lvl > myLv + 2 ? '#ff4d5e' : lvl < myLv - 2 ? '#8a93a6' : '#ffb3ba';
        }
        ctx.font = '400 19px "Lilita One", system-ui, sans-serif';
        ctx.fillStyle = s.t || isMe ? col : '#f2f4fa';
        const num = s.rp && s.t ? `Niv ${s.rp[0]}` : s.f & 8 ? `${fmt(s.m)} ×2` : fmt(s.m);
        ctx.strokeText(num, pr.x, pr.y);
        ctx.fillText(num, pr.x, pr.y);
        if (s.ch) drawCrown(pr.x, pr.y - (settings.names ? 40 : 24));
        if (!settings.names) continue;
        const label = s.rp && s.t && s.rp[2] ? `${s.rp[2] === 2 ? 'BOSS' : 'ÉLITE'} · ${s.n}` : s.ti ? (st.team.mo === 'classic' ? 'ROI DES SERPENTS' : 'TITAN') : s.ch ? `CHAMPION · ${s.n}` : s.ro ? `${s.n} · ${s.ro === 'g' ? 'Gardien' : 'Éclaireur'}` : s.n;
        ctx.font = '800 12px Nunito, system-ui, sans-serif';
        ctx.fillStyle = s.rp && s.t ? col : s.ch ? '#ffc23d' : s.al ? '#ff9de2' : s.t ? '#ffb3ba' : isMe ? '#ffc23d' : '#5ff0b5';
        ctx.strokeText(label, pr.x, pr.y - 18);
        ctx.fillText(label, pr.x, pr.y - 18);
      }
    }

    // Bot qui prend son élan : éclair rouge autour de la tête (il va foncer)
    if (st) {
      for (const s of st.snakes) {
        if (!(s.f & 32)) continue;
        const k = 1 + 0.25 * Math.sin(now / 40);
        const ring = groundRing(s.p[0], s.p[1], s.r * 2.2 * k, s.r, 20);
        if (!ring) continue;
        ctx.save();
        ctx.fillStyle = 'rgba(255,77,94,.22)'; strokePts(ring); ctx.fill();
        ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 4; strokePts(ring); ctx.stroke();
        const c = world.project(s.p[0], s.p[1], s.r * 3.6);
        ctx.font = '400 28px "Lilita One", system-ui, sans-serif';
        ctx.fillStyle = '#ff4d5e'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 5; ctx.textAlign = 'center';
        ctx.strokeText('!', c.x, c.y); ctx.fillText('!', c.x, c.y);
        ctx.restore();
      }
    }

    // Modes coopératifs : rayon de l'Attelage, points faibles du Titan, base et cages du Sauvetage
    if (st && st.team.md) { drawModeOverlay(st.team.md, now, st.snakes); drawWeather(st.team.md, dt); }

    // Textes qui jaillissent (MIAM !, COUPÉ !, +25…)
    if (pops.length) {
      ctx.lineJoin = 'round';
      pops = pops.filter((p) => now - p.t0 < 950);
      for (const p of pops) {
        const age = now - p.t0;
        if (age < 0) continue;
        const pr = world.project(p.x, p.y, 40);
        if (!pr.front) continue;
        const k = age < 140 ? 0.5 + (age / 140) * 0.75 : age < 260 ? 1.25 - ((age - 140) / 120) * 0.25 : 1;
        const alpha = age > 650 ? 1 - (age - 650) / 300 : 1;
        const rise = (age / 950) * 46;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = `400 ${Math.round(p.size * k)}px "Lilita One", system-ui, sans-serif`;
        ctx.lineWidth = Math.max(3, p.size * 0.18);
        ctx.strokeStyle = '#05070f';
        ctx.fillStyle = p.color;
        ctx.strokeText(p.text, pr.x, pr.y - 30 - rise);
        ctx.fillText(p.text, pr.x, pr.y - 30 - rise);
      }
      ctx.globalAlpha = 1;
    }
    // Pluie de pièces : flèche dorée au bord de l'écran quand la zone est hors champ
    const ev = st && st.team.ev;
    if (ev && ev[0] === 'rain' && mine) edgeArrow(ev[2], ev[3], mine, '#ffc23d');
    // Manches : flèches vers les champions hors champ (verte si on peut le manger, rouge sinon)
    if (st && mine && st.team.cp) {
      const cp = st.team.cp;
      const dazed = st.team.md && st.team.md.raid && st.team.md.raid[4]; // boss étourdi : flèche dorée, c'est le moment
      for (let i = 0; i < cp.length; i += 4) edgeArrow(cp[i], cp[i + 1], mine, cp[i + 3] ? (dazed ? '#ffc23d' : '#ff4d5e') : cp[i + 2] < myLen ? '#5ff0b5' : '#ff4d5e', true);
    }

    // Barre du combo qui se vide
    if (comboEnd) {
      const left = (comboEnd - now) / 4000;
      if (left <= 0) { comboEnd = 0; $('comboBadge').classList.add('hidden'); } else $('comboBar').style.transform = `scaleX(${left})`;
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
    sparkle(st, dt);
    drawToonFx(now);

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

  // Flèche au bord de l'écran vers un point hors champ, avec la distance
  function edgeArrow(x, y, mine, color, crown) {
    const now = performance.now();
    const pr = world.project(x, y, 0);
    const m = 56, mt = Math.min(140, H * 0.22), mb = 70; // en haut : on évite le panneau de la manche
    if (pr.front && pr.x > m && pr.x < W - m && pr.y > mt && pr.y < H - mb) return;
    const hp = world.project(mine.p[0], mine.p[1], 0);
    let dx = pr.x - hp.x, dy = pr.y - hp.y;
    if (!pr.front) { dx = x - mine.p[0]; dy = y - mine.p[1]; } // derrière la caméra : direction au sol
    const ang = Math.atan2(dy, dx);
    const cx = W / 2, cy = (mt + H - mb) / 2;
    const kx = Math.abs(Math.cos(ang)) > 1e-6 ? (W / 2 - m) / Math.abs(Math.cos(ang)) : Infinity;
    const ky = Math.abs(Math.sin(ang)) > 1e-6 ? ((H - mb - mt) / 2) / Math.abs(Math.sin(ang)) : Infinity;
    const d = Math.min(kx, ky);
    const ax = cx + Math.cos(ang) * d, ay = cy + Math.sin(ang) * d;
    const pulse = 1 + 0.12 * Math.sin(now / 160);
    ctx.save();
    ctx.translate(ax, ay); ctx.rotate(ang); ctx.scale(pulse, pulse);
    ctx.beginPath();
    ctx.moveTo(22, 0); ctx.lineTo(-12, -17); ctx.lineTo(-5, 0); ctx.lineTo(-12, 17); ctx.closePath();
    ctx.fillStyle = color; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 4;
    ctx.stroke(); ctx.fill();
    ctx.restore();
    const dist = Math.hypot(x - mine.p[0], y - mine.p[1]);
    const lx = ax - Math.cos(ang) * 34, ly = ay - Math.sin(ang) * 34 + 5;
    ctx.font = '400 15px "Lilita One", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = color; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 4;
    ctx.strokeText(`${Math.round(dist / 10)} m`, lx, ly);
    ctx.fillText(`${Math.round(dist / 10)} m`, lx, ly);
    if (crown) drawCrown(lx, ly - 22, 0.8);
  }

  // Petit cadenas gris (point faible blindé)
  function drawLock(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.arc(0, -4, 5.5, Math.PI, 0); ctx.lineWidth = 6; ctx.strokeStyle = '#05070f'; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = '#aab3c5'; ctx.stroke();
    ctx.beginPath(); ctx.rect(-8, -4, 16, 12); ctx.fillStyle = '#aab3c5'; ctx.lineWidth = 3; ctx.strokeStyle = '#05070f';
    ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  // Petite couronne dorée (champions)
  function drawCrown(x, y, k = 1) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(k, k);
    ctx.beginPath();
    ctx.moveTo(-12, 6); ctx.lineTo(-13, -7); ctx.lineTo(-6, -1); ctx.lineTo(0, -10); ctx.lineTo(6, -1); ctx.lineTo(13, -7); ctx.lineTo(12, 6);
    ctx.closePath();
    ctx.fillStyle = '#ffc23d'; ctx.strokeStyle = '#05070f'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.stroke(); ctx.fill();
    ctx.restore();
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
    const cp = st.team.cp || [];
    mctx.fillStyle = '#ffc23d';
    for (let i = 0; i < cp.length; i += 4) { mctx.beginPath(); mctx.arc(c + cp[i] * k, c + cp[i + 1] * k, cp[i + 3] ? 6 : 4.5, 0, Math.PI * 2); mctx.fill(); }
    const md = st.team.md || {};
    if (md.egg) { mctx.fillStyle = '#ffe7a8'; mctx.beginPath(); mctx.arc(c + md.egg[0] * k, c + md.egg[1] * k, 6, 0, Math.PI * 2); mctx.fill(); }
    if (md.rs) {
      mctx.strokeStyle = 'rgba(95,240,181,.9)'; mctx.lineWidth = 2;
      mctx.beginPath(); mctx.arc(c, c, md.rs[2] * k, 0, Math.PI * 2); mctx.stroke();
      mctx.fillStyle = '#ff9de2';
      for (let i = 0; i < (md.cg || []).length; i += 3) mctx.fillRect(c + md.cg[i] * k - 3.5, c + md.cg[i + 1] * k - 3.5, 7, 7);
    }
    if (md.qs) {
      mctx.fillStyle = 'rgba(200,150,70,.55)';
      for (let i = 0; i < md.qs.length; i += 3) { mctx.beginPath(); mctx.arc(c + md.qs[i] * k, c + md.qs[i + 1] * k, Math.max(3, md.qs[i + 2] * k), 0, Math.PI * 2); mctx.fill(); }
    }
    if (md.dig) { mctx.strokeStyle = '#ffc23d'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(c + md.dig[0] * k, c + md.dig[1] * k, 6, 0, Math.PI * 2); mctx.stroke(); }
    if (md.wp) for (let i = 0; i < md.wp.length; i += 3) { mctx.fillStyle = md.wp[i + 2] ? '#ffc23d' : '#8a93a6'; mctx.fillRect(c + md.wp[i] * k - 2.5, c + md.wp[i + 1] * k - 2.5, 5, 5); }
    const mev = st.team.ev;
    if (mev && mev[0] === 'rain') { // zone de la pluie de pièces, qui pulse
      mctx.fillStyle = `rgba(255,194,61,${0.35 + 0.25 * Math.sin(performance.now() / 180)})`;
      mctx.beginPath(); mctx.arc(c + mev[2] * k, c + mev[3] * k, Math.max(6, 280 * k), 0, Math.PI * 2); mctx.fill();
    }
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
