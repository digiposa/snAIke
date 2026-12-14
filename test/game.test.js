'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { Game, Snake, C } = require('../src/game');

// Générateur pseudo-aléatoire déterministe
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DT = 1 / C.TICK_HZ;

test('une partie avec des bots tourne longtemps sans erreur', () => {
  const g = new Game(seeded(1));
  const a = g.addPlayer('Alice');
  g.addPlayer('Bob');
  for (let i = 0; i < C.TICK_HZ * 120; i++) {
    g.setInput(a.id, Math.sin(i / 50) * 3, i % 90 < 20);
    g.step(DT);
    if (i % 2 === 0) {
      const ev = g.takeEvents();
      const snap = g.snapshotFor(a.id, ev);
      assert.ok(snap);
      JSON.stringify(snap);
    }
  }
  assert.ok(g.wave >= 1, 'au moins une vague a commencé');
  for (const s of g.snakes.values()) {
    for (const p of s.parts) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
  }
});

test('les coéquipiers se traversent sans mourir', () => {
  const g = new Game(seeded(2));
  const a = g.addPlayer('A');
  const b = g.addPlayer('B');
  g.time = 100; // fin de l'invulnérabilité
  const sa = g.snakes.get(a.snakeId);
  const sb = g.snakes.get(b.snakeId);
  sa.ghostUntil = sb.ghostUntil = 0;
  // A fonce droit dans le corps de B
  const target = sb.parts[Math.floor(sb.parts.length / 2)];
  const hx = target.x - 60, hy = target.y;
  sa.parts.forEach((p, i) => { p.x = hx - i * 5; p.y = hy; });
  sa.angle = sa.targetAngle = 0;
  for (let i = 0; i < 20; i++) g.step(DT);
  assert.ok(sa.alive && sb.alive);
});

test("toucher un ennemi tue et rapporte des points à l'équipe", () => {
  const g = new Game(seeded(3));
  g.phaseEnd = Infinity; // pas de vague automatique pendant le test
  g.think = () => {}; // bots inertes
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  sa.ghostUntil = 0;
  // A au centre, orienté vers la droite
  sa.parts.forEach((p, i) => { p.x = -i * 5; p.y = 0; });
  sa.angle = sa.targetAngle = 0;
  // Un bot qui barre la route verticalement, qui descend
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 30, x: 120, y: -60, angle: Math.PI / 2 });
  g.snakes.set(bot.id, bot);
  let died = false;
  for (let i = 0; i < 60 && !died; i++) { g.step(DT); died = !sa.alive; }
  assert.ok(died, 'A doit mourir en touchant le bot');
  assert.strictEqual(a.killedBy, 'Bot');

  // Le bot fonce à son tour dans le corps d'un joueur : l'élimination est créditée
  const before = g.score;
  const b = g.addPlayer('B');
  const sb = g.snakes.get(b.snakeId);
  sb.ghostUntil = 0;
  sb.parts.forEach((p, i) => { p.x = 400; p.y = 300 + i * 5; });
  sb.angle = sb.targetAngle = -Math.PI / 2;
  bot.parts.forEach((p, i) => { p.x = 320 - i * 5; p.y = 250; });
  bot.angle = bot.targetAngle = 0;
  for (let i = 0; i < 30 && bot.alive; i++) g.step(DT);
  assert.ok(!bot.alive, 'le bot doit mourir');
  assert.strictEqual(b.kills, 1);
  assert.ok(g.score > before);
});

test("réapparition : coûte une vie, puis fin de partie quand il n'y en a plus", () => {
  const g = new Game(seeded(4));
  const a = g.addPlayer('Solo');
  g.lives = 1;
  g.killSnake(g.snakes.get(a.snakeId), null, false);
  for (let i = 0; i < C.TICK_HZ * (C.RESPAWN_DELAY + 0.5); i++) g.step(DT);
  assert.ok(a.snakeId, 'réapparu');
  assert.strictEqual(g.lives, 0);
  g.killSnake(g.snakes.get(a.snakeId), null, false);
  g.step(DT);
  assert.strictEqual(g.phase, 'over');
  for (let i = 0; i < C.TICK_HZ * (C.GAMEOVER_DELAY + 1); i++) g.step(DT);
  assert.notStrictEqual(g.phase, 'over');
  assert.strictEqual(g.lives, C.START_LIVES);
  assert.ok(a.snakeId, 'nouvelle partie : le joueur est de retour');
});

test('finir une vague rend une vie', () => {
  const g = new Game(seeded(5));
  g.addPlayer('A');
  while (g.phase !== 'wave') g.step(DT);
  const lives = g.lives;
  for (const s of [...g.snakes.values()]) if (s.isBot) g.killSnake(s, null, true);
  g.step(DT);
  assert.strictEqual(g.phase, 'break');
  assert.strictEqual(g.lives, Math.min(C.MAX_LIVES, lives + 1));
});

test('les angles invalides sont ignorés', () => {
  const g = new Game(seeded(6));
  const a = g.addPlayer('A');
  g.setInput(a.id, 1e308, true);
  g.setInput(a.id, NaN, false);
  g.setInput(a.id, 'x', false);
  g.step(DT);
  assert.ok(Number.isFinite(g.snakes.get(a.snakeId).angle));
});

test('les skins des joueurs sont validés et transmis dans les instantanés', () => {
  const g = new Game(seeded(7));
  const a = g.addPlayer('A', 'dragon');
  const b = g.addPlayer('B', 'robot');
  const c = g.addPlayer('C', '<script>');
  const d = g.addPlayer('D');
  assert.strictEqual(a.skin, 'dragon');
  assert.strictEqual(b.skin, 'robot');
  assert.strictEqual(c.skin, 'classic');
  assert.strictEqual(d.skin, 'classic');
  g.step(1 / C.TICK_HZ);
  const snap = g.snapshotFor(a.id, []);
  const mine = snap.snakes.find((s) => s.i === snap.me.s);
  assert.strictEqual(mine.k, 'dragon');
});
