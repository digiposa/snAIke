'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Game, C } = require('./src/game');
const P = require('./src/progress');
const RPG = require('./src/rpg');
const LB = require('./src/leaderboard');
const { verifyIdToken } = require('./src/google');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const SEND_EVERY = 2; // 30 Hz de simulation, 15 Hz d'envoi

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

// ---------- Profils (méta-progression), enregistrés dans data/profiles.json ----------

const DATA_FILE = path.join(__dirname, 'data', 'profiles.json');
const BOARD_FILE = path.join(__dirname, 'data', 'leaderboard.json');
const ACCOUNTS_FILE = path.join(__dirname, 'data', 'accounts.json');
const load = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const profiles = load(DATA_FILE, {});
const board = load(BOARD_FILE, { all: [], days: {} }); // classement solo (historique)
board.multi = board.multi || { all: [], days: {} }; // classement multi : score de l'équipe
const boardOf = (mode) => (mode === 'multi' ? board.multi : board);
const accounts = load(ACCOUNTS_FILE, {}); // identifiant Google -> code joueur
let saveTimer = null;
function saveProfiles() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(profiles));
    fs.writeFileSync(BOARD_FILE, JSON.stringify(board));
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts));
  }, 500);
}
function submitScore({ m, ...e }) {
  const day = P.dayKey();
  const b = boardOf(m);
  b.all = LB.submit(b.all, e);
  b.days = { [day]: LB.submit(b.days[day] || [], e) }; // ne garde que le jour en cours
  saveProfiles();
}
function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 4096) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b)); } catch { resolve(null); } });
  });
}
// Administration : clé ADMIN_KEY (variable d'environnement)
async function adminApi(req, res, url) {
  const key = req.headers['x-admin-key'] || '';
  if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) return sendJson(res, 401, { error: 'Clé d’administration invalide' });
  const day = P.dayKey();
  if (url.pathname === '/api/admin/board') {
    const m = board.multi;
    return sendJson(res, 200, {
      day: LB.adminView(board.days[day] || []), all: LB.adminView(board.all),
      multi: { day: LB.adminView(m.days[day] || []), all: LB.adminView(m.all) },
    });
  }
  if (url.pathname === '/api/admin/profile') {
    const p = profiles[P.cleanCode(url.searchParams.get('code'))];
    if (!p) return sendJson(res, 404, { error: 'Code joueur inconnu' });
    return sendJson(res, 200, { ...P.publicView(p), code: p.code, banInfo: p.banned || null });
  }
  if (url.pathname === '/api/admin/action' && req.method === 'POST') {
    const body = (await readBody(req)) || {};
    const p = profiles[P.cleanCode(body.code)];
    if (!p) return sendJson(res, 404, { error: 'Code joueur inconnu' });
    const r = body.op === 'ban' ? P.ban(p, body.reason) : body.op === 'unban' ? P.unban(p)
      : body.op === 'resetName' ? P.resetName(p) : { ok: false, error: 'Action inconnue' };
    if (r.ok && body.op === 'ban') {
      for (const b of [board, board.multi]) {
        b.all = LB.remove(b.all, p.code);
        if (b.days[day]) b.days[day] = LB.remove(b.days[day], p.code);
      }
    }
    saveProfiles();
    return sendJson(res, r.ok ? 200 : 400, { ...r, profile: { ...P.publicView(p), code: p.code, banInfo: p.banned || null } });
  }
  return sendJson(res, 404, { error: 'Introuvable' });
}

async function api(req, res, url) {
  if (url.pathname.startsWith('/api/admin/')) return adminApi(req, res, url);
  if (url.pathname === '/api/config') return sendJson(res, 200, { googleClientId: process.env.GOOGLE_CLIENT_ID || '' });
  if (url.pathname === '/api/leaderboard' && req.method === 'GET') {
    const code = P.cleanCode(url.searchParams.get('code')) || '';
    const b = boardOf(url.searchParams.get('mode'));
    return sendJson(res, 200, { day: LB.view(b.days[P.dayKey()] || [], code), all: LB.view(b.all, code) });
  }
  if (url.pathname === '/api/google' && req.method === 'POST') {
    const body = await readBody(req);
    let sub;
    try { ({ sub } = await verifyIdToken(body && body.credential, process.env.GOOGLE_CLIENT_ID)); } catch (e) {
      return sendJson(res, 401, { error: e.message });
    }
    const linked = profiles[accounts[sub]];
    if (linked) return sendJson(res, 200, { ...P.publicView(linked), linked: 'existing' });
    let p = profiles[P.cleanCode(body.code)];
    if (p && (p.gsub ? p.gsub !== sub : p.google)) p = null; // déjà relié à un autre compte : on ne le prend pas
    if (!p) { // pas encore de profil sur cet appareil : on en crée un pour ce compte Google
      let code;
      do code = P.newCode(); while (profiles[code]);
      p = profiles[code] = P.newProfile(code);
    }
    p.google = true; p.gsub = sub;
    accounts[sub] = p.code;
    saveProfiles();
    return sendJson(res, 200, { ...P.publicView(p), linked: 'new' });
  }
  if (url.pathname === '/api/profile/new' && req.method === 'POST') {
    // Connexion Google obligatoire : pas de profil invité (le profil se crée à la connexion)
    if (process.env.GOOGLE_CLIENT_ID) return sendJson(res, 403, { error: 'Connecte-toi avec ton compte Google pour jouer.' });
    let code;
    do code = P.newCode(); while (profiles[code]);
    profiles[code] = P.newProfile(code);
    saveProfiles();
    return sendJson(res, 200, P.publicView(profiles[code]));
  }
  if (url.pathname === '/api/profile' && req.method === 'GET') {
    const p = profiles[P.cleanCode(url.searchParams.get('code'))];
    if (!p) return sendJson(res, 404, { error: 'Code joueur inconnu' });
    const view = P.publicView(p);
    saveProfiles();
    return sendJson(res, 200, view);
  }
  if (url.pathname === '/api/profile/action' && req.method === 'POST') {
    const body = await readBody(req);
    const p = body && profiles[P.cleanCode(body.code)];
    if (!p) return sendJson(res, 404, { error: 'Code joueur inconnu' });
    if (p.banned) return sendJson(res, 403, { error: 'Ce compte est suspendu.', banned: true, profile: P.publicView(p) });
    const r = body.op === 'buy' ? P.buy(p, String(body.item || ''))
      : body.op === 'upgrade' ? P.upgrade(p, String(body.id || ''))
        : body.op === 'equip' ? P.equip(p, String(body.skin || ''), String(body.variant || ''))
          : body.op === 'redeem' ? P.redeem(p, String(body.gift || '').trim().toUpperCase(), P.giftAmount(process.env.GIFT_CODES, body.gift))
            : body.op === 'rename' ? P.rename(p, body.name)
              : body.op === 'daily' ? P.claimDaily(p)
                : body.op === 'rpgStat' ? P.rpgStat(p, String(body.stat || ''))
                  : body.op === 'rpgEquip' ? P.rpgEquip(p, String(body.id || ''))
                    : body.op === 'rpgUnequip' ? P.rpgUnequip(p, String(body.slot || ''))
                      : body.op === 'rpgSell' ? P.rpgSell(p, String(body.id || ''))
          : { ok: false, error: 'Action inconnue' };
    if (r.ok) saveProfiles();
    return sendJson(res, r.ok ? 200 : 400, { ...r, profile: P.publicView(p) });
  }
  return sendJson(res, 404, { error: 'Introuvable' });
}
// Crédite au profil ce que le joueur a fait depuis le dernier crédit
function creditPlayer(ws) {
  const room = ws.room;
  const p = ws.profile && profiles[ws.profile];
  if (!room || !p || p.banned) return;
  const stats = room.game.takeStats(ws.pid);
  if (!stats || !stats.maxLen) return;
  const out = P.credit(p, stats);
  if (stats.score > 0 && (!stats.mode || stats.mode === 'classic')) submitScore({ c: p.code, n: P.displayName(p), s: stats.score, w: stats.bestWave, k: p.equip.skin, m: LB.modeOf(stats.team), p: stats.team });
  saveProfiles();
  if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'reward', ...out, profile: P.publicView(p) }));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) { api(req, res, url); return; }
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); res.end(); return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// ---------- Salles ----------

const rooms = new Map(); // code -> { game, clients:Set<ws> }

function cleanRoomCode(code) {
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c || randomCode();
}
function randomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return rooms.has(s) ? randomCode() : s;
}
function cleanName(name) {
  // eslint-disable-next-line no-control-regex
  const n = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
  return n || 'Serpent' + Math.floor(Math.random() * 1000);
}

const wss = new WebSocketServer({ server, maxPayload: 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'join' && !ws.room) {
      const code = cleanRoomCode(msg.room);
      let room = rooms.get(code);
      if (!room) {
        room = { code, game: new Game(), clients: new Set() };
        if (msg.lobby) room.game.toLobby(); // multijoueur : on se retrouve d'abord dans le salon
        else if ((msg.mode === 'adventure' && !P.levelUnlocked(profiles[P.cleanCode(msg.code)], msg.level))
          || (msg.mode === 'rpg' && !RPG.zoneOpen((profiles[P.cleanCode(msg.code)] || {}).rpg || RPG.newHero(), msg.level))) {
          rooms.delete(code);
          ws.send(JSON.stringify({ t: 'error', msg: "Ce niveau n'est pas encore débloqué." }));
          ws.close();
          return;
        } else if (msg.mode) room.game.setSoloMode(msg.mode, msg.level); // solo : mode choisi sur l'accueil
        rooms.set(code, room);
      }
      if (room.game.players.size >= C.MAX_PLAYERS) {
        ws.send(JSON.stringify({ t: 'error', msg: `La salle ${code} est pleine (${C.MAX_PLAYERS} joueurs max).` }));
        if (room.clients.size === 0) rooms.delete(code);
        return;
      }
      const prof = profiles[P.cleanCode(msg.code)] || null;
      if (prof && prof.banned) {
        ws.send(JSON.stringify({ t: 'error', msg: 'Ce compte est suspendu pour non-respect des règles du jeu.' }));
        ws.close();
        return;
      }
      if (process.env.GOOGLE_CLIENT_ID && !(prof && prof.google)) { // connexion Google obligatoire
        ws.send(JSON.stringify({ t: 'error', msg: 'Connecte-toi avec ton compte Google pour jouer.', login: true }));
        ws.close();
        return;
      }
      ws.profile = prof ? prof.code : null;
      const look = P.allowedSkin(prof, msg.skin, msg.variant);
      const pl = room.game.addPlayer(cleanName(msg.name), look.skin, {
        variant: look.variant, perks: prof ? P.perksOf(prof) : undefined, hero: (prof && prof.rpg) || RPG.newHero(),
      });
      ws.room = room;
      ws.pid = pl.id;
      room.clients.add(ws);
      room.paused = false; // quelqu'un arrive : on reprend
      ws.send(JSON.stringify({ t: 'welcome', id: pl.id, room: code, worldR: C.WORLD_R, hue: pl.hue }));
      console.log(`[${code}] ${pl.name} a rejoint (${room.clients.size} joueur(s))`);
    } else if (msg.t === 'in' && ws.room) {
      ws.room.game.setInput(ws.pid, msg.a, msg.b);
    } else if (msg.t === 'skill' && ws.room && ws.pid) {
      ws.room.game.useSkill(ws.pid, Number(msg.i) | 0);
    } else if (msg.t === 'sprint' && ws.room) {
      ws.room.game.sprint(ws.pid);
    } else if (msg.t === 'pick' && ws.room) {
      ws.room.game.pickBoon(ws.pid, msg.i); // rogue-like : choix d'un pouvoir
    } else if (msg.t === 'mode' && ws.room) {
      ws.room.game.setMode(ws.pid, msg.m);
    } else if (msg.t === 'level' && ws.room) {
      if (P.levelUnlocked(profiles[ws.profile], msg.l)) ws.room.game.setLevel(ws.pid, msg.l);
    } else if (msg.t === 'role' && ws.room) {
      ws.room.game.setRole(ws.pid, msg.r);
    } else if (msg.t === 'start' && ws.room) {
      ws.room.game.startGame(ws.pid); // l'hôte lance la partie depuis le salon
    } else if (msg.t === 'reroll' && ws.room) {
      ws.room.game.rerollBoon(ws.pid);
    } else if (msg.t === 'leave' && ws.room) {
      creditPlayer(ws);
      ws.send(JSON.stringify({ t: 'bye' }));
    } else if (msg.t === 'ping') {
      ws.send(JSON.stringify({ t: 'pong', c: msg.c })); // mesure du temps d'aller-retour
    } else if (msg.t === 'pause' && ws.room) {
      // Pause seulement en solo (un seul joueur dans la salle)
      ws.room.paused = !!msg.on && ws.room.clients.size === 1;
    }
  });

  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;
    creditPlayer(ws);
    room.game.removePlayer(ws.pid);
    room.clients.delete(ws);
    if (room.clients.size === 0) {
      rooms.delete(room.code);
      console.log(`[${room.code}] salle fermée`);
    }
  });
});

// Détection des connexions mortes
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

// ---------- Boucle de jeu ----------

const DT = 1 / C.TICK_HZ;
let last = performance.now();
let acc = 0;
setInterval(() => {
  const now = performance.now();
  acc += (now - last) / 1000;
  last = now;
  if (acc > 0.25) acc = 0.25; // évite la spirale de rattrapage
  while (acc >= DT) {
    acc -= DT;
    for (const room of rooms.values()) {
      if (room.paused) continue;
      const g = room.game;
      g.step(DT);
      if (g.tick % SEND_EVERY !== 0) continue;
      const events = g.takeEvents();
      if (events.some((e) => e.k === 'over')) for (const ws of room.clients) creditPlayer(ws); // fin de partie
      for (const ws of room.clients) {
        if (ws.readyState !== 1 || ws.bufferedAmount > 256 * 1024) continue;
        const snap = g.snapshotFor(ws.pid, events);
        if (snap) ws.send(JSON.stringify(snap));
      }
    }
  }
}, 1000 / C.TICK_HZ / 2);

server.listen(PORT, () => {
  console.log(`Snake Coop sur http://localhost:${PORT}`);
});
