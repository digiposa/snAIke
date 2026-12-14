'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Game, C } = require('./src/game');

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
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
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
        rooms.set(code, room);
      }
      if (room.game.players.size >= C.MAX_PLAYERS) {
        ws.send(JSON.stringify({ t: 'error', msg: `La salle ${code} est pleine (${C.MAX_PLAYERS} joueurs max).` }));
        if (room.clients.size === 0) rooms.delete(code);
        return;
      }
      const pl = room.game.addPlayer(cleanName(msg.name), msg.skin);
      ws.room = room;
      ws.pid = pl.id;
      room.clients.add(ws);
      room.paused = false; // quelqu'un arrive : on reprend
      ws.send(JSON.stringify({ t: 'welcome', id: pl.id, room: code, worldR: C.WORLD_R, hue: pl.hue }));
      console.log(`[${code}] ${pl.name} a rejoint (${room.clients.size} joueur(s))`);
    } else if (msg.t === 'in' && ws.room) {
      ws.room.game.setInput(ws.pid, msg.a, msg.b);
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
