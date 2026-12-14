// Point d'entrée Cloudflare Workers.
// - Les fichiers de public/ sont intégrés au Worker au build (scripts/build-assets.js).
// - /ws?room=CODE ouvre une WebSocket vers le Durable Object de la salle CODE :
//   une instance de Room = une salle = une simulation Game.

import { DurableObject } from 'cloudflare:workers';
import { Game, C } from './game.js';
import ASSETS from './assets.gen.js';

const SEND_EVERY = 2; // 30 Hz de simulation, 15 Hz d'envoi

function cleanRoomCode(code) {
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c || randomCode();
}
function randomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}
function cleanName(name) {
  // eslint-disable-next-line no-control-regex
  const n = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
  return n || 'Serpent' + Math.floor(Math.random() * 1000);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('WebSocket attendu', { status: 426 });
      }
      const code = cleanRoomCode(url.searchParams.get('room'));
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const fwd = new Request(request);
      fwd.headers.set('X-Room-Code', code);
      return stub.fetch(fwd);
    }
    if (url.pathname === '/health') {
      return Response.json({ ok: true });
    }
    const asset = ASSETS[url.pathname === '/' ? '/index.html' : url.pathname];
    if (!asset) return new Response('Not found', { status: 404 });
    const body = asset.b64 ? Uint8Array.from(atob(asset.body), (ch) => ch.charCodeAt(0)) : asset.body;
    const cache = asset.b64 ? 'public, max-age=3600' : 'no-cache'; // les modèles 3D changent rarement
    return new Response(body, { headers: { 'Content-Type': asset.type, 'Cache-Control': cache } });
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.code = '';
    this.game = null;
    this.clients = new Set(); // { ws, pid }
    this.loop = null;
    this.paused = false; // pause possible seulement quand un seul joueur est dans la salle (solo)
  }

  async fetch(request) {
    this.code = request.headers.get('X-Room-Code') || this.code || randomCode();
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    const conn = { ws: server, pid: 0 };

    server.addEventListener('message', (e) => {
      if (typeof e.data !== 'string' || e.data.length > 1024) return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === 'join' && !conn.pid) {
        if (!this.game) this.game = new Game();
        if (this.game.players.size >= C.MAX_PLAYERS) {
          server.send(JSON.stringify({ t: 'error', msg: `La salle ${this.code} est pleine (${C.MAX_PLAYERS} joueurs max).` }));
          server.close(1000, 'full');
          return;
        }
        const pl = this.game.addPlayer(cleanName(msg.name), msg.skin);
        conn.pid = pl.id;
        this.clients.add(conn);
        this.paused = false; // quelqu'un arrive : on reprend
        server.send(JSON.stringify({ t: 'welcome', id: pl.id, room: this.code, worldR: C.WORLD_R, hue: pl.hue }));
        this.startLoop();
      } else if (msg.t === 'in' && conn.pid) {
        this.game.setInput(conn.pid, msg.a, msg.b);
      } else if (msg.t === 'ping') {
        server.send(JSON.stringify({ t: 'pong', c: msg.c })); // mesure du temps d'aller-retour
      } else if (msg.t === 'pause' && conn.pid) {
        this.paused = !!msg.on && this.clients.size === 1;
      }
    });

    const leave = () => {
      if (!this.clients.has(conn)) return;
      this.clients.delete(conn);
      this.game.removePlayer(conn.pid);
      if (this.clients.size === 0) this.stopLoop();
    };
    server.addEventListener('close', leave);
    server.addEventListener('error', leave);

    return new Response(null, { status: 101, webSocket: client });
  }

  startLoop() {
    if (this.loop) return;
    const DT = 1 / C.TICK_HZ;
    let last = Date.now();
    let acc = 0;
    this.loop = setInterval(() => {
      const now = Date.now();
      if (this.paused) { last = now; return; }
      acc += (now - last) / 1000;
      last = now;
      if (acc > 0.25) acc = 0.25; // évite la spirale de rattrapage
      while (acc >= DT) {
        acc -= DT;
        const g = this.game;
        g.step(DT);
        if (g.tick % SEND_EVERY !== 0) continue;
        const events = g.takeEvents();
        for (const c of this.clients) {
          const snap = g.snapshotFor(c.pid, events);
          if (!snap) continue;
          try { c.ws.send(JSON.stringify(snap)); } catch { /* fermée */ }
        }
      }
    }, 1000 / C.TICK_HZ / 2);
  }

  stopLoop() {
    clearInterval(this.loop);
    this.loop = null;
    this.game = null; // salle vide : la partie repart de zéro au prochain joueur
  }
}
