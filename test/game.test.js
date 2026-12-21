'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { Game, Snake, C, POWERUPS, FX } = require('../src/game');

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

// Boss étourdi (comme après une charge) : ses points faibles s'ouvrent
function daze(g) { g.time += 0.1; g.raid.openUntil = g.time + 5; for (const w of g.raid.weak) w.down = 0; }

test('une partie avec des bots tourne longtemps sans erreur', () => {
  const g = new Game(seeded(1));
  const a = g.addPlayer('Alice');
  g.addPlayer('Bob');
  let maxWave = 0;
  for (let i = 0; i < C.TICK_HZ * 120; i++) {
    g.setInput(a.id, Math.sin(i / 50) * 3, i % 90 < 20);
    g.step(DT);
    maxWave = Math.max(maxWave, g.wave);
    if (i % 2 === 0) {
      const ev = g.takeEvents();
      const snap = g.snapshotFor(a.id, ev);
      assert.ok(snap);
      JSON.stringify(snap);
    }
  }
  assert.ok(maxWave >= 1, 'au moins une vague a commencé');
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

test('au contact, le plus long mange le plus petit (plus petit que le bot : on se fait manger)', () => {
  const g = new Game(seeded(3));
  g.phaseEnd = Infinity;
  g.boonsOn = false;
  g.ambientTarget = 0; // pas de vague automatique pendant le test
  g.think = () => {}; // bots inertes
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  sa.ghostUntil = 0;
  // A au centre, orienté vers la droite
  sa.parts.forEach((p, i) => { p.x = -i * 5; p.y = 0; });
  sa.angle = sa.targetAngle = 0;
  // Un bot plus long qui barre la route verticalement, qui descend
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 40, x: 120, y: -60, angle: Math.PI / 2 });
  g.snakes.set(bot.id, bot);
  const botMass = bot.mass;
  let died = false;
  for (let i = 0; i < 60 && !died; i++) { g.step(DT); died = !sa.alive; }
  assert.ok(died, 'A, plus petit, se fait manger en touchant le bot');
  assert.strictEqual(a.killedBy, 'Bot');
  assert.ok(bot.alive, 'le bot survit');
  // (la croissance d'un bot ralentit près de sa taille visée : on demande au moins la moitié du gain plein)
  assert.ok(bot.mass > botMass + C.START_MASS * C.EAT_GAIN * 0.5, 'le bot a récupéré une partie de la longueur de A');
});

test("au contact, le plus long mange le plus petit (plus grand que le bot : on le mange, même s'il fonce sur nous)", () => {
  const g = new Game(seeded(16));
  g.phaseEnd = Infinity;
  g.boonsOn = false;
  g.ambientTarget = 0;
  g.think = () => {};
  const before = g.score;
  const b = g.addPlayer('B');
  const sb = g.snakes.get(b.snakeId);
  sb.ghostUntil = 0;
  sb.mass = 80;
  sb.parts.forEach((p, i) => { p.x = 400; p.y = 300 + i * 5; });
  sb.angle = sb.targetAngle = -Math.PI / 2;
  // Le bot, plus petit, fonce dans le flanc de B
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 30, x: 320, y: 330, angle: 0 });
  bot.parts.forEach((p, i) => { p.x = 320 - i * 5; p.y = 330; });
  g.snakes.set(bot.id, bot);
  for (let i = 0; i < 40 && bot.alive; i++) g.step(DT);
  assert.ok(!bot.alive, 'le bot est mangé');
  assert.ok(sb.alive, 'B survit');
  assert.ok(sb.mass >= 80 + 30 * C.EAT_GAIN - 0.01, 'B récupère une partie de la longueur du bot');
  assert.strictEqual(b.kills, 1);
  assert.ok(g.score > before);
  assert.ok(g.takeEvents().some((e) => e.k === 'd' && e.e === 1 && e.v === 'Bot'), 'événement « mangé »');
});

test('les bots évitent les plus gros mais pas les plus petits', () => {
  const g = new Game(seeded(17));
  g.phaseEnd = Infinity;
  g.ambientTarget = 0;
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 40, x: 0, y: 0, angle: 0 });
  g.snakes.set(bot.id, bot);
  const small = new Snake(g.nextId++, { name: 'Petit', hue: 0, isBot: true, mass: 15, x: 80, y: 0, angle: 0 });
  const big = new Snake(g.nextId++, { name: 'Gros', hue: 0, isBot: true, mass: 120, x: -400, y: 0, angle: 0 });
  g.snakes.set(small.id, small); g.snakes.set(big.id, big);
  g.rebuildGrid();
  assert.strictEqual(g.isDanger(bot, small.head.x, small.head.y), false, 'un plus petit est une proie');
  assert.strictEqual(g.isDanger(bot, big.head.x, big.head.y), true, 'un plus gros est un danger');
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

// Joueur seul, sans vague ni bots, posé au centre et orienté vers la droite
function soloGame(seed) {
  const g = new Game(seeded(seed));
  g.phaseEnd = Infinity;
  g.ambientTarget = 0;
  g.think = () => {};
  const pl = g.addPlayer('A');
  const s = g.snakes.get(pl.snakeId);
  s.ghostUntil = 0;
  s.parts.forEach((p, i) => { p.x = -i * 5; p.y = 0; });
  s.angle = s.targetAngle = 0;
  return { g, pl, s };
}

test("l'accélération manuelle n'existe plus : elle ne coûte ni n'accélère", () => {
  const { g, pl, s } = soloGame(10);
  g.powerups = []; g.nextPowerup = Infinity;
  const mass = s.mass;
  for (let i = 0; i < 30; i++) { g.setInput(pl.id, 0, true); g.step(DT); }
  assert.strictEqual(s.boosting, false);
  assert.ok(s.mass >= mass, 'aucune longueur perdue');
});

test('les bonus apparaissent sur la carte puis disparaissent', () => {
  const { g } = soloGame(11);
  for (let i = 0; i < C.TICK_HZ * 30; i++) g.step(DT);
  assert.ok(g.powerups.length > 0 && g.powerups.length <= C.POWERUP_BASE + 1);
  for (const p of g.powerups) assert.ok(Math.hypot(p.x, p.y) < C.WORLD_R);
  const first = g.powerups[0].id;
  g.nextPowerup = Infinity;
  for (let i = 0; i < C.TICK_HZ * (C.POWERUP_LIFE + 1); i++) g.step(DT);
  assert.ok(!g.powerups.some((p) => p.id === first), 'un bonus non ramassé finit par disparaître');
});

test('Turbo : ramassé en passant dessus, accélère sans coûter de longueur', () => {
  const { g, pl, s } = soloGame(12);
  g.nextPowerup = Infinity;
  g.powerups = [{ id: 999, k: 0, x: 30, y: 0, until: Infinity }];
  const mass = s.mass;
  g.step(DT);
  assert.strictEqual(g.powerups.length, 0);
  assert.ok(g.takeEvents().some((e) => e.k === 'pu' && e.t === 0 && e.p === pl.id));
  const x0 = s.head.x;
  for (let i = 0; i < C.TICK_HZ; i++) g.step(DT);
  assert.strictEqual(s.boosting, true);
  assert.ok(s.head.x - x0 > C.BASE_SPEED * 1.5, 'plus rapide que la vitesse normale');
  assert.ok(s.mass >= mass, 'aucune longueur perdue');
  const snap = g.snapshotFor(pl.id, []);
  assert.ok(snap.me.fx[0] > 0 && snap.me.fx[0] <= POWERUPS[0].dur);
  for (let i = 0; i < C.TICK_HZ * POWERUPS[0].dur; i++) g.step(DT);
  assert.strictEqual(s.boosting, false, "l'effet s'arrête");
});

test('Aimant : la nourriture proche est attirée et mangée', () => {
  const { g, s } = soloGame(13);
  g.nextPowerup = Infinity;
  g.food.length = 0;
  s.angle = s.targetAngle = Math.PI; // s'éloigne de la nourriture
  g.spawnFood(250, 0, 5);
  s.fx[1] = g.time + 5;
  const mass = s.mass;
  for (let i = 0; i < C.TICK_HZ * 2; i++) g.step(DT);
  assert.ok(s.mass >= mass + 5, 'la nourriture a été attirée puis mangée');
});

test('Bouclier : toucher un ennemi ne tue pas', () => {
  const { g, s } = soloGame(14);
  g.nextPowerup = Infinity;
  s.fx[2] = g.time + 5;
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 30, x: 120, y: -60, angle: Math.PI / 2 });
  g.snakes.set(bot.id, bot);
  for (let i = 0; i < 60; i++) g.step(DT);
  assert.ok(s.alive, 'protégé par le bouclier');
});

test('les bots ne ramassent pas les bonus', () => {
  const g = new Game(seeded(15));
  g.phaseEnd = Infinity;
  g.ambientTarget = 0;
  g.think = () => {};
  g.nextPowerup = Infinity;
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 30, x: 0, y: 0, angle: 0 });
  g.snakes.set(bot.id, bot);
  g.powerups = [{ id: 998, k: 2, x: 20, y: 0, until: Infinity }];
  for (let i = 0; i < 10; i++) g.step(DT);
  assert.strictEqual(g.powerups.length, 1);
  assert.ok(!bot.has(2, g.time));
});

test('foncer dans le corps (pas la tête) d’un plus petit le coupe : il survit, le reste devient des boules', () => {
  const g = new Game(seeded(18));
  g.phaseEnd = Infinity;
  g.ambientTarget = 0;
  g.think = () => {};
  g.nextPowerup = Infinity;
  const pl = g.addPlayer('A');
  const sa = g.snakes.get(pl.snakeId);
  sa.ghostUntil = 0;
  sa.mass = 120;
  sa.parts.forEach((p, i) => { p.x = -i * 5; p.y = 0; });
  sa.angle = sa.targetAngle = 0;
  // Bot plus petit, à la verticale devant A : A le percute au milieu du corps
  g.wave = 3; // plafond de taille des bots assez haut pour ce bot de 100
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 10, isBot: true, mass: 100, x: 100, y: -150, angle: -Math.PI / 2 });
  bot.parts.forEach((p, i) => { p.x = 100; p.y = -150 + i * 5; });
  g.snakes.set(bot.id, bot);
  const before = bot.parts.length, botMass = bot.mass;
  g.food.length = 0;
  let cut = null;
  for (let i = 0; i < 40 && !cut; i++) {
    g.step(DT);
    cut = g.takeEvents().find((e) => e.k === 'cut');
  }
  assert.ok(cut, 'le bot est coupé');
  assert.ok(bot.alive, 'le bot survit (sa tête n’a pas été mangée)');
  assert.ok(sa.alive, 'A survit');
  assert.ok(bot.parts.length < before && bot.mass < botMass, 'le bot est plus court');
  const chunks = g.food.filter((f) => f.k !== undefined);
  assert.ok(chunks.length >= 2, 'des boules sont apparues');
  assert.ok(chunks.every((f) => f.k === 0 && f.h === 10 && f.r >= 14), 'aux couleurs du bot (skin classique = index 0, sans variante)');
});

test('se faire couper ne tue jamais, même très près de la tête', () => {
  const g = new Game(seeded(19));
  g.phaseEnd = Infinity;
  g.ambientTarget = 0;
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 40, x: 0, y: 0, angle: 0 });
  g.snakes.set(bot.id, bot);
  const killer = new Snake(g.nextId++, { name: 'K', hue: 0, isBot: true, mass: 200, x: 500, y: 500, angle: 0 });
  g.cutSnake(bot, 5, killer);
  assert.ok(bot.alive);
  assert.strictEqual(bot.parts.length, 5);
  assert.ok(bot.mass >= 4);
});

test('des bots rôdeurs peuplent la carte sans empêcher de finir une vague', () => {
  const g = new Game(seeded(20));
  g.addPlayer('Solo');
  g.phaseEnd = Infinity;
  for (let i = 0; i < C.TICK_HZ * C.AMBIENT_EVERY * (C.AMBIENT_BOTS + 2); i++) g.step(DT);
  const ambient = [...g.snakes.values()].filter((s) => s.ambient);
  // (un rôdeur peut s'être fait manger par un autre juste avant : il réapparaît ensuite)
  assert.ok(ambient.length >= C.AMBIENT_BOTS - 2, 'la carte est peuplée de rôdeurs');
  // Une vague sans ses bots se termine même si des rôdeurs sont en vie
  g.phase = 'wave'; g.wave = 1;
  for (const s of [...g.snakes.values()]) if (s.isBot && !s.ambient) g.killSnake(s, null, true);
  g.step(DT);
  assert.strictEqual(g.phase, 'break', 'vague terminée malgré les rôdeurs');
});

test('les bots grossissent de moins en moins vite près de leur taille visée (sauf le Léviathan)', () => {
  const g = new Game(seeded(21));
  g.ambientTarget = 0;
  g.phaseEnd = Infinity;
  g.think = () => {};
  const cap = C.BOT_CAP + g.wave * C.BOT_CAP_WAVE;
  const small = new Snake(g.nextId++, { name: 'Petit', hue: 0, isBot: true, mass: cap * 0.3, x: 0, y: -1000, angle: 0 });
  const big = new Snake(g.nextId++, { name: 'Gros', hue: 0, isBot: true, mass: cap * 1.2, x: 0, y: 0, angle: 0 });
  const boss = new Snake(g.nextId++, { name: 'Léviathan', hue: 0, isBot: true, mass: cap * 3, x: 0, y: 1000, angle: 0 });
  boss.boss = true;
  assert.strictEqual(g.growth(small), 1, 'un petit bot grandit normalement');
  assert.ok(g.growth(big) > 0.05 && g.growth(big) < 0.5, 'un gros bot grandit lentement, mais grandit');
  assert.strictEqual(g.growth(boss), 1, 'le Léviathan grandit normalement');
  g.snakes.set(big.id, big);
  g.food.length = 0;
  const m = big.mass;
  g.spawnFood(big.head.x + 5, big.head.y, 10);
  g.step(DT);
  assert.ok(big.mass > m && big.mass < m + 10, 'il mange et grandit un peu, sans être bloqué');
});

test('un joueur fait demi-tour quasi instantanément, même gros ; les bots tournent moins vite', () => {
  const { g, pl, s } = soloGame(22);
  g.nextPowerup = Infinity;
  s.mass = 300; // gros serpent
  s.angle = s.targetAngle = 0;
  g.setInput(pl.id, Math.PI - 0.01, false);
  for (let i = 0; i < Math.ceil(C.TICK_HZ * 0.2); i++) g.step(DT);
  assert.ok(Math.abs(Math.abs(s.angle) - Math.PI) < 0.05, `demi-tour en 0,2 s (angle ${s.angle.toFixed(2)})`);
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 20, x: 0, y: 600, angle: 0 });
  g.snakes.set(bot.id, bot);
  bot.targetAngle = Math.PI - 0.01;
  g.think = () => {};
  for (let i = 0; i < Math.ceil(C.TICK_HZ * 0.2); i++) g.step(DT);
  assert.ok(Math.abs(bot.angle) < Math.PI * 0.6, 'le bot met plus longtemps');
});

test('améliorations du profil appliquées au serpent, statistiques de partie collectées', () => {
  const g = new Game(seeded(23));
  g.ambientTarget = 0;
  g.phaseEnd = Infinity;
  g.think = () => {};
  const pl = g.addPlayer('A', 'dragon', { variant: 'ice', perks: { startMass: 9, bonusDur: 1.5, magnetR: 1.2 } });
  const s = g.snakes.get(pl.snakeId);
  assert.strictEqual(s.mass, C.START_MASS + 9);
  assert.strictEqual(s.magnetR, C.MAGNET_R * 1.2);
  s.ghostUntil = 0;
  s.parts.forEach((p, i) => { p.x = -i * 5; p.y = 0; });
  s.angle = s.targetAngle = 0;
  g.nextPowerup = Infinity;
  g.powerups = [{ id: 997, k: 0, x: 30, y: 0, until: Infinity }];
  g.step(DT);
  assert.ok(Math.abs(s.fx[0] - g.time - POWERUPS[0].dur * 1.5) < 0.1, 'bonus prolongé de 50 %');
  const st = g.takeStats(pl.id);
  assert.strictEqual(st.pickups, 1);
  assert.ok(st.maxLen >= C.START_MASS + 9);
  assert.strictEqual(g.takeStats(pl.id).pickups, 0, 'remis à zéro après lecture');
  const snap = g.snapshotFor(pl.id, []);
  assert.strictEqual(snap.snakes.find((x) => x.i === s.id).v, 1, 'variante transmise (glace = 1)');
});

test('combo : couper ou manger plusieurs fois d’affilée multiplie les points, puis retombe', () => {
  const { g, pl, s } = soloGame(24);
  g.nextPowerup = Infinity;
  const victim = () => {
    const b = new Snake(g.nextId++, { name: 'V', hue: 0, isBot: true, mass: 10, x: 2000, y: 0, angle: 0 });
    g.snakes.set(b.id, b);
    return b;
  };
  g.takeEvents();
  g.hit(s, 'eat', 20, 0, 0);
  g.hit(s, 'cut', 10, 0, 0);
  g.hit(s, 'eat', 20, 0, 0);
  const hits = g.takeEvents().filter((e) => e.k === 'hit');
  assert.deepStrictEqual(hits.map((e) => e.c), [1, 2, 3]);
  assert.deepStrictEqual(hits.map((e) => e.g), [20, 20, 60]);
  g.time += C.COMBO_WINDOW + 0.1;
  g.hit(s, 'eat', 20, 0, 0);
  assert.strictEqual(g.takeEvents().find((e) => e.k === 'hit').c, 1, 'le combo retombe après la fenêtre');
  assert.strictEqual(g.takeStats(pl.id).maxCombo, 3);
  void victim;
});

test('classement : une partie à plusieurs compte en multi, même si un joueur part', () => {
  const LB = require('../src/leaderboard');
  const g = new Game(seeded(3));
  const a = g.addPlayer('A', 'classic');
  assert.strictEqual(LB.modeOf(g.takeStats(a.id).team), 'solo', 'seul : solo');
  const b = g.addPlayer('B', 'classic');
  g.removePlayer(b.id);
  assert.strictEqual(LB.modeOf(g.takeStats(a.id).team), 'multi', 'on a joué à deux pendant cette partie');
  g.reset(); // nouvelle partie, de nouveau seul
  assert.strictEqual(LB.modeOf(g.takeStats(a.id).team), 'solo');
});

// Prépare une salle calme : pas de vague, pas de rôdeurs, bots inertes
function calm(seed) {
  const g = new Game(seeded(seed));
  g.phaseEnd = Infinity;
  g.ambientTarget = 0;
  g.nextEvent = Infinity;
  g.boonsOn = false; // pas de choix de pouvoir (le joueur serait intouchable pendant qu'il choisit)
  g.think = () => {};
  return g;
}
// Place un serpent en ligne droite (tête en x, y ; corps vers dir opposée)
function line(s, x, y, angle) {
  s.parts.forEach((p, i) => { p.x = x - Math.cos(angle) * i * 5; p.y = y - Math.sin(angle) * i * 5; });
  s.angle = s.targetAngle = angle;
}

test('Géant : la taille compte double, on mange un bot plus long que soi', () => {
  const g = calm(30);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  sa.ghostUntil = 0; sa.mass = 60;
  line(sa, 0, 0, 0);
  sa.fx[FX.GIANT] = g.time + 8;
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 90, x: 40, y: 0, angle: Math.PI });
  line(bot, 40, 0, Math.PI); // tête contre tête
  g.snakes.set(bot.id, bot);
  for (let i = 0; i < 30 && bot.alive && sa.alive; i++) g.step(DT);
  assert.ok(sa.alive && !bot.alive, 'le Géant (60 × 2) mange le bot de 90');
  assert.ok(g.serialized().snakes.get(sa.id).f & 8, 'drapeau Géant envoyé au client');
});

test('Dash : on fonce, on coupe même un plus gros, et on ne se fait pas manger', () => {
  const g = calm(31);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  sa.ghostUntil = 0; sa.mass = 30;
  line(sa, 0, 0, 0);
  sa.fx[FX.DASH] = g.time + 1.6;
  const big = new Snake(g.nextId++, { name: 'Gros', hue: 0, isBot: true, mass: 200, x: 80, y: -300, angle: Math.PI / 2 });
  line(big, 80, 300, Math.PI / 2); // un long corps vertical qui barre la route en x = 80
  g.snakes.set(big.id, big);
  const before = big.mass;
  assert.strictEqual(g.speedOf(sa), C.DASH_SPEED);
  for (let i = 0; i < 20; i++) g.step(DT);
  assert.ok(sa.alive, 'pendant le Dash, on ne meurt pas');
  assert.ok(big.mass < before, 'le gros serpent a été coupé');
  assert.ok(g.takeStats(a.id).cuts >= 1);
});

test('Frénésie : tout le monde va plus vite et la nourriture compte double', () => {
  const g = calm(32);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  g.startEvent('frenzy');
  assert.strictEqual(g.event.k, 'frenzy');
  assert.strictEqual(g.speedOf(sa), C.BASE_SPEED * C.FRENZY_SPEED);
  g.food.length = 0;
  const h = sa.parts[0];
  g.food.push({ id: 1, x: h.x, y: h.y, v: 2, r: 5, h: 0, eaten: false });
  const m = sa.mass;
  g.eatFood();
  assert.strictEqual(sa.mass, m + 4, 'une boule de 2 rapporte 4');
  assert.ok(g.takeEvents().some((e) => e.k === 'event' && e.t === 'frenzy'));
  g.time = g.event.until + 0.01;
  g.updateEvent(DT);
  assert.strictEqual(g.event, null, 'la Frénésie se termine');
  assert.strictEqual(g.speedOf(sa), C.BASE_SPEED);
});

test('Pluie de pièces : des pièces tombent dans la zone, les ramasser compte', () => {
  const g = calm(33);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  g.startEvent('rain');
  for (let i = 0; i < C.TICK_HZ * 2; i++) g.updateEvent(DT);
  const coins = g.food.filter((f) => f.coin);
  assert.ok(coins.length >= C.RAIN_RATE * 2 - 1, 'des pièces tombent');
  assert.ok(coins.every((c) => Math.hypot(c.x - g.event.x, c.y - g.event.y) <= C.RAIN_R + 1), 'dans la zone annoncée');
  g.spawnCoin(sa.parts[0].x + 300, sa.parts[0].y);
  const snap = g.snapshotFor(a.id, []);
  assert.ok(snap.food.some((v, i) => i % 6 === 5 && v === -2), 'les pièces sont envoyées au client (genre -2)');
  assert.strictEqual(g.serialized().team.ev[0], 'rain');
  // On en ramasse deux
  const h = sa.parts[0];
  coins.slice(0, 2).forEach((c) => { c.x = h.x; c.y = h.y; });
  const score = g.score;
  g.eatFood();
  assert.strictEqual(g.takeStats(a.id).coins, 2);
  assert.ok(g.score >= score + 2 * C.COIN_SCORE);
  // Les pièces oubliées disparaissent 20 s après la fin de la pluie
  g.time = g.event.until + 21;
  g.updateEvent(DT);
  assert.strictEqual(g.food.filter((f) => f.coin).length, 0);
});

test("les bots d'une vague apparaissent loin, enroulés, et intouchables le temps de se dérouler", () => {
  const g = calm(40);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  sa.mass = 1500; // les chasseurs seront très longs
  g.wave = 3;
  g.spawnWave();
  const bots = [...g.snakes.values()].filter((s) => s.isBot && !s.ambient);
  assert.ok(bots.length > 0);
  for (const b of bots) {
    assert.ok(b.isGhost(g.time), 'intouchable à l’apparition');
    let d = Infinity;
    for (const p of b.parts) for (const q of sa.parts) d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y));
    assert.ok(d > 500, `aucun morceau de ${b.name} (${Math.round(b.mass)}) près du joueur (${Math.round(d)})`);
  }
});

// ---------- Rogue-like ----------
const { BOONS, drawOffer } = require('../src/boons');

test('rogue-like : un choix de 3 pouvoirs au début et à chaque fin de vague ; la pause attend le choix', () => {
  const g = new Game(seeded(50));
  g.ambientTarget = 0;
  const a = g.addPlayer('A');
  g.step(DT);
  assert.ok(a.offer && a.offer.ids.length === 3, 'premier choix en début de partie');
  assert.strictEqual(new Set(a.offer.ids).size, 3, 'trois pouvoirs différents');
  const sa = g.snakes.get(a.snakeId);
  assert.ok(sa.isGhost(g.time), 'protégé pendant qu’il choisit');
  for (let i = 0; i < C.TICK_HZ * (C.FIRST_WAVE_DELAY + 2); i++) g.step(DT);
  assert.strictEqual(g.wave, 0, 'la vague 1 attend le choix');
  const id = a.offer.ids[1];
  assert.ok(g.pickBoon(a.id, 1));
  assert.strictEqual(a.boons[id], 1);
  assert.strictEqual(a.offer, null);
  assert.ok(!g.pickBoon(a.id, 0), 'pas de deuxième choix');
  assert.ok(g.takeEvents().some((e) => e.k === 'boon' && e.id === id));
  for (let i = 0; i < C.TICK_HZ * 4; i++) g.step(DT);
  assert.strictEqual(g.wave, 1, 'la vague démarre peu après le choix');
  // Fin de vague : nouveau choix
  for (const s of [...g.snakes.values()]) if (s.isBot) g.killSnake(s, null, true);
  g.step(DT);
  assert.ok(a.offer, 'nouveau choix après la vague');
  // Sans réponse, un pouvoir est choisi au hasard au bout du temps imparti
  g.time = a.offer.until + 0.01;
  g.step(DT);
  assert.strictEqual(a.offer, null);
  assert.strictEqual(Object.values(a.boons).reduce((x, y) => x + y, 0), 2);
  assert.deepStrictEqual(g.takeStats(a.id).boons, a.boons, 'pouvoirs envoyés au récapitulatif');
});

test('rogue-like : les tirages respectent les maximums, le solo et le légendaire garanti', () => {
  const rng = seeded(51);
  const owned = Object.fromEntries(BOONS.map((b) => [b.id, b.max]));
  owned.jaw = 0;
  assert.deepStrictEqual(drawOffer(owned, rng), ['jaw'], 'seul le pouvoir pas encore au maximum');
  for (let i = 0; i < 50; i++) {
    assert.ok(!drawOffer({}, rng).includes('guard'), 'Garde du corps : seulement à plusieurs');
    const leg = drawOffer({}, rng, { legendary: true });
    assert.ok(leg.some((id) => BOONS.find((b) => b.id === id).rarity === 'legendary'));
  }
});

test("rogue-like : Mâchoire d'acier coupe plus gros que soi, Titan compte plus gros", () => {
  const g = calm(52);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  sa.ghostUntil = 0; sa.mass = 100;
  line(sa, 0, 0, 0);
  a.boons.jaw = 2; // +30 %
  const big = new Snake(g.nextId++, { name: 'Gros', hue: 0, isBot: true, mass: 125, x: 80, y: -300, angle: Math.PI / 2 });
  line(big, 80, 300, Math.PI / 2);
  g.snakes.set(big.id, big);
  for (let i = 0; i < 20; i++) g.step(DT);
  assert.ok(sa.alive && big.mass < 125, 'le serpent de 125 est coupé par celui de 100');
  a.boons.titan = 1;
  assert.strictEqual(Math.round(sa.eff(g.time)), Math.round(sa.mass * 1.15));
});

test('rogue-like : Réflexe esquive une fois, puis il faut attendre la recharge', () => {
  const g = calm(53);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  sa.ghostUntil = 0; sa.mass = 30;
  line(sa, 0, 0, 0);
  a.boons.reflex = 1;
  const big = new Snake(g.nextId++, { name: 'Gros', hue: 0, isBot: true, mass: 300, x: 60, y: 0, angle: Math.PI });
  line(big, 60, 0, Math.PI); // tête contre tête
  g.snakes.set(big.id, big);
  let ev = [];
  for (let i = 0; i < 15 && !ev.some((e) => e.k === 'reflex'); i++) { g.step(DT); ev = g.takeEvents(); }
  assert.ok(ev.some((e) => e.k === 'reflex'), 'le Réflexe se déclenche');
  assert.ok(sa.alive && sa.has(FX.DASH, g.time), 'esquive par un Dash');
  assert.ok(sa.reflexReady > g.time + 19);
});

test('rogue-like : Explosion coupe les bots autour quand on meurt', () => {
  const g = calm(54);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  a.boons.explode = 1;
  const near = new Snake(g.nextId++, { name: 'Près', hue: 0, isBot: true, mass: 200, x: 0, y: -100, angle: Math.PI / 2 });
  line(near, sa.head.x + 100, sa.head.y + 200, -Math.PI / 2); // corps qui passe près de la tête
  g.snakes.set(near.id, near);
  const before = near.mass;
  g.killSnake(sa, null, false);
  assert.ok(!near.alive || near.mass < before, 'le bot proche est touché');
  assert.ok(g.takeEvents().some((e) => e.k === 'boom'));
});

test("rogue-like : l'Hydre se divise quand on la coupe", () => {
  const g = calm(55);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  const hy = new Snake(g.nextId++, { name: 'Hydre', hue: 0, isBot: true, mass: 400, x: 0, y: 0, angle: 0 });
  hy.hydra = true; hy.boss = true;
  g.snakes.set(hy.id, hy);
  const n = g.snakes.size;
  g.cutSnake(hy, 40, sa);
  assert.strictEqual(g.snakes.size, n + 1, 'une nouvelle tête est née');
  const child = [...g.snakes.values()].find((s) => s !== hy && s.hydra);
  assert.ok(child.mass > 80 && child.hydra);
});

test('améliorations en jeu : vitesse, Turbo, vie en plus, retour rapide, relance, 4 choix', () => {
  const g = new Game(seeded(60));
  g.ambientTarget = 0;
  const a = g.addPlayer('A', 'classic', { perks: { speed: 0.1, turbo: 0.2, lives: 2, respawn: 1, rerolls: 1, choices: 1 } });
  const sa = g.snakes.get(a.snakeId);
  assert.ok(Math.abs(g.speedOf(sa) - C.BASE_SPEED * 1.1) < 1e-9, '+10 % de vitesse');
  sa.fx[FX.SPEED] = g.time + 5; sa.boosting = true;
  assert.ok(Math.abs(g.speedOf(sa) - C.BOOST_SPEED * 1.2 * 1.1) < 1e-9, 'Turbo surpuissant');
  assert.strictEqual(g.lives, C.START_LIVES + 2, 'deux vies en plus');
  g.step(DT);
  assert.strictEqual(a.offer.ids.length, 4, '4 pouvoirs proposés');
  const first = a.offer.ids.join();
  assert.ok(g.rerollBoon(a.id));
  assert.ok(a.offer && a.offer.ids.length === 4);
  assert.ok(!g.rerollBoon(a.id), 'une seule relance');
  void first;
  g.pickBoon(a.id, 0);
  sa.ghostUntil = 0;
  g.killSnake(sa, null, false);
  assert.ok(Math.abs(a.respawnAt - (g.time + C.RESPAWN_DELAY - 1)) < 1e-9, 'retour rapide');
});

test("la taille ne s'emballe plus : croissance freinée au-delà de la taille attendue, vagues plafonnées", () => {
  const g = calm(70);
  const a = g.addPlayer('A');
  const sa = g.snakes.get(a.snakeId);
  g.wave = 10;
  const E = g.expected();
  sa.mass = E;
  assert.strictEqual(g.growth(sa), 1, 'pleine croissance à la taille attendue');
  sa.mass = E * 2.5;
  assert.ok(g.growth(sa) < 1 && g.growth(sa) > 0.25, 'croissance freinée au-delà de 1,5 fois la taille attendue');
  sa.mass = E * 3.2;
  assert.ok(g.growth(sa) >= 0.25, 'jamais bloqué : on grandit toujours un peu (25 % au moins)');
  sa.mass = E * 1000;
  assert.ok(g.teamRef() <= E * 4 + 1e-6, 'les bots de la vague suivante ne suivent pas une taille absurde');
  // Partie simulée : le joueur mange 30 chasseurs (1,5 fois la taille de référence, plafonnée à 4 fois
  // la taille attendue) : il grossit toujours, mais en ligne droite, pas en exponentielle
  sa.mass = E;
  const sizes = [];
  for (let i = 0; i < 30; i++) {
    const before = sa.mass;
    sa.mass += Math.min(sa.mass, E * 4) * 1.5 * C.EAT_GAIN * g.growth(sa);
    assert.ok(sa.mass > before, 'chaque repas fait grandir');
    sizes.push(sa.mass);
  }
  const lastStep = sizes[29] - sizes[28];
  assert.ok(lastStep <= E * 4 * 1.5 * C.EAT_GAIN * 0.25 + 1e-6, 'gain par repas borné : croissance linéaire');
  assert.ok(sa.mass < E * 30, `taille raisonnable après 30 chasseurs (${Math.round(sa.mass / E)} × la taille attendue)`);
});

test("salon multijoueur : on attend l'hôte, il lance la partie, on y revient à la fin", () => {
  const g = new Game(seeded(80));
  g.toLobby();
  const a = g.addPlayer('Papa');
  const b = g.addPlayer('Fiston');
  for (let i = 0; i < C.TICK_HZ * 10; i++) g.step(DT);
  assert.strictEqual(g.phase, 'lobby', 'on reste dans le salon');
  assert.strictEqual(g.snakes.size, 0, 'ni serpents ni bots dans le salon');
  assert.ok(!a.offer, 'pas encore de pouvoir à choisir');
  assert.deepStrictEqual(g.serialized().team.pl.map((p) => p[1]), ['Papa', 'Fiston']);
  assert.strictEqual(g.hostId(), a.id);
  assert.ok(!g.startGame(b.id), "seul l'hôte lance la partie");
  assert.ok(g.startGame(a.id));
  assert.strictEqual(g.phase, 'break');
  assert.ok(a.snakeId && b.snakeId, 'les deux joueurs apparaissent');
  g.step(DT);
  assert.ok(a.offer && b.offer, 'premier pouvoir proposé');
  // Fin de partie : retour au salon
  g.phase = 'over'; g.phaseEnd = g.time;
  g.step(DT);
  assert.strictEqual(g.phase, 'lobby');
  assert.strictEqual(g.snakes.size, 0);
  // L'hôte part : le suivant devient l'hôte
  g.removePlayer(a.id);
  assert.strictEqual(g.hostId(), b.id);
});

// ---------- Modes coopératifs ----------
function coop(seed, mode, names = ['Papa', 'Fiston']) {
  const g = new Game(seeded(seed));
  g.boonsOn = false;
  g.toLobby();
  const pls = names.map((n) => g.addPlayer(n));
  assert.ok(g.setMode(pls[0].id, mode));
  g.startGame(pls[0].id);
  for (const pl of pls) { const s = g.snakes.get(pl.snakeId); s.ghostUntil = 0; }
  return { g, pls, snake: (pl) => g.snakes.get(pl.snakeId) };
}

test("modes : seul l'hôte choisit, et seulement dans le salon", () => {
  const g = new Game(seeded(90));
  g.toLobby();
  const a = g.addPlayer('A'), b = g.addPlayer('B');
  assert.ok(!g.setMode(b.id, 'egg'));
  assert.ok(!g.setMode(a.id, 'nimporte'));
  assert.ok(g.setMode(a.id, 'egg'));
  g.startGame(a.id);
  assert.ok(!g.setMode(a.id, 'raid'), 'pas en pleine partie');
  assert.strictEqual(g.serialized().team.mo, 'egg');
});

test('Attelage : un ennemi qui traverse le rayon entre les deux têtes est coupé', () => {
  const { g, pls, snake } = coop(91, 'tether');
  const A = snake(pls[0]), B = snake(pls[1]);
  line(A, -200, 0, Math.PI / 2); line(B, 200, 0, Math.PI / 2);
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 300, x: 0, y: 0, angle: 0 });
  line(bot, 0, -600, -Math.PI / 2); // tête loin, le corps croise le rayon (y = 0)
  g.snakes.set(bot.id, bot);
  g.rebuildGrid();
  const before = bot.mass;
  g.updateTether();
  assert.ok(bot.mass < before, 'le bot est coupé');
  assert.deepStrictEqual(g.links[0], [A.id, B.id, 1]);
  line(B, 2000, 0, 0); // trop loin : le lien casse
  g.updateTether();
  assert.strictEqual(g.links[0][2], 0);
});

test("Défends l'œuf : un ennemi qui l'atteint l'abîme, l'œuf détruit fait perdre", () => {
  const { g } = coop(92, 'egg');
  assert.strictEqual(g.egg.hp, C.EGG_HP);
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 100, x: 0, y: 0, angle: 0 });
  g.snakes.set(bot.id, bot);
  g.updateEgg();
  assert.ok(g.egg.hp < C.EGG_HP && !bot.alive);
  g.egg.hp = 1;
  const b2 = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 100, x: 10, y: 0, angle: 0 });
  g.snakes.set(b2.id, b2);
  g.updateEgg();
  assert.strictEqual(g.phase, 'over');
  assert.ok(g.takeEvents().some((e) => e.k === 'over' && !e.win));
});

test('Raid : le Titan ne se coupe pas, ses points faibles le blessent, il tombe', () => {
  const { g, pls, snake } = coop(93, 'raid');
  g.spawnTitan();
  const ti = g.titan();
  assert.ok(ti && ti.titan);
  const m = ti.mass;
  g.cutSnake(ti, 50, snake(pls[0]));
  assert.strictEqual(ti.mass, m, 'impossible à couper');
  const A = snake(pls[0]);
  for (let i = 0; i < g.raid.max; i++) {
    const w = g.raid.weak.find((x) => g.time >= x.down);
    if (!w || !(g.raid.openUntil > g.time)) { daze(g); i--; continue; }
    A.ghostUntil = 0;
    assert.ok(g.hitWeakPoint(A, ti, Math.floor(w.f * ti.parts.length)));
  }
  assert.ok(!ti.alive && g.phase === 'over');
  assert.ok(g.takeEvents().some((e) => e.k === 'over' && e.win));
  assert.strictEqual(g.takeStats(pls[0].id).win, 1);
});

test("Gardien et Éclaireur : l'Éclaireur porte les pièces, elles comptent près du Gardien", () => {
  const { g, pls, snake } = coop(94, 'roles');
  const G = snake(pls[0]), S = snake(pls[1]);
  assert.strictEqual(G.role, 'guard'); assert.strictEqual(S.role, 'scout');
  assert.ok(g.speedOf(S) > g.speedOf(G), "l'Éclaireur est plus rapide");
  const m = G.mass;
  g.cutSnake(G, 10, S);
  assert.strictEqual(G.mass, m, 'le Gardien ne se coupe pas');
  line(S, 1500, 1500, 0); line(G, -1500, -1500, 0);
  g.food.length = 0;
  g.spawnCoin(S.head.x, S.head.y);
  g.eatFood();
  assert.strictEqual(S.cargo, 1);
  assert.strictEqual(pls[1].stats.coins, 0, 'pas encore comptée');
  g.updateRoles(0);
  assert.strictEqual(S.cargo, 1, 'trop loin du Gardien');
  line(S, G.head.x + 60, G.head.y + 60, 0);
  g.updateRoles(0);
  assert.strictEqual(S.cargo, 0);
  assert.strictEqual(pls[1].stats.coins, 1, 'rapportée au Gardien : elle compte');
});

test('Sauvetage : 3 coups de tête libèrent deux bébés, ramenés à la base ils comptent', () => {
  const { g, pls, snake } = coop(95, 'rescue');
  const A = snake(pls[0]);
  g.rescue.cages.push({ id: 1, x: 1500, y: 0, hits: 0, cd: 0 });
  line(A, 1500, 0, 0);
  for (let i = 0; i < 3; i++) { g.time += 0.6; g.updateRescue(); }
  const babies = [...g.snakes.values()].filter((s) => s.ally);
  assert.strictEqual(babies.length, 2, 'deux bébés libérés');
  assert.ok(!g.rescue.cages.some((c) => c.id === 1));
  // Ils ne comptent pas pour finir une vague, et on les traverse
  g.updatePhase();
  assert.strictEqual(g.botsAlive, 0);
  for (const b of babies) line(b, 10, 10, 0);
  g.updateRescue();
  assert.strictEqual(g.rescue.saved, 2);
  g.rescue.saved = C.RESCUE_GOAL - 1;
  const b3 = new Snake(g.nextId++, { name: 'Bébé', hue: 0, isBot: true, mass: 14, x: 0, y: 0, angle: 0 });
  b3.ally = pls[0].id; g.snakes.set(b3.id, b3);
  g.updateRescue();
  assert.strictEqual(g.phase, 'over', 'objectif atteint : victoire');
});

test('modes en solo : œuf, Titan et Sauvetage jouables seul ; pas l’Attelage', () => {
  for (const mode of ['egg', 'raid', 'rescue']) {
    const g = new Game(seeded(100));
    assert.ok(g.setSoloMode(mode));
    const a = g.addPlayer('Toi');
    assert.strictEqual(g.mode, mode);
    assert.ok(g.modeState(), `état du mode ${mode}`);
    for (let i = 0; i < C.TICK_HZ * 30; i++) { if (a.offer) g.pickBoon(a.id, 0); g.step(DT); }
  }
  const g = new Game(seeded(101));
  assert.ok(!g.setSoloMode('tether'), "l'Attelage demande deux joueurs");
  const r = new Game(seeded(102)); r.setSoloMode('raid');
  assert.strictEqual(r.raid.max, 10, 'Titan un peu moins solide en solo');
});

// ---------- Aventure ----------
const ADV = require('../src/adventure');
const P = require('../src/progress');

function advGame(seed, level) {
  const g = new Game(seeded(seed));
  g.boonsOn = false;
  assert.ok(g.setSoloMode('adventure', level));
  const a = g.addPlayer('Toi');
  for (let i = 0; i < C.TICK_HZ * (C.FIRST_WAVE_DELAY + 1); i++) g.step(DT); // fin de la préparation
  assert.strictEqual(g.phase, 'wave');
  return { g, a, s: () => g.snakes.get(a.snakeId) };
}

test('Aventure : réussir un niveau donne 1 à 3 étoiles (sans mourir, défi bonus)', () => {
  const { g, a, s } = advGame(110, 'f1');
  s().mass = 160; // objectif : 150 de long
  g.step(DT);
  assert.strictEqual(g.phase, 'over');
  const ev = g.takeEvents().find((e) => e.k === 'over');
  assert.ok(ev.win && ev.st === 3, 'vite et sans mourir : 3 étoiles');
  assert.deepStrictEqual(g.takeStats(a.id).adv, { id: 'f1', stars: 3 });

  const b = advGame(111, 'f1');
  b.g.adv.deaths = 1;
  b.g.time += 100; // trop lent pour la 3e étoile
  b.s().mass = 160;
  b.g.step(DT);
  assert.strictEqual(b.g.takeStats(b.a.id).adv.stars, 1);
});

test('Aventure : chaque type de niveau a son objectif', () => {
  // Manger des serpents
  let { g } = advGame(112, 'f2');
  assert.ok([...g.snakes.values()].filter((x) => x.isBot && !x.ambient).length >= 6, 'des serpents à manger');
  g.adv.eats = 8; g.step(DT);
  assert.strictEqual(g.phase, 'over');
  // Ramasser des pièces
  ({ g } = advGame(113, 'f3'));
  for (let i = 0; i < C.TICK_HZ * 2; i++) g.step(DT);
  assert.ok(g.food.some((f) => f.coin), 'des pièces apparaissent');
  g.adv.coins = 40; g.step(DT);
  assert.strictEqual(g.phase, 'over');
  // Protéger l'œuf 3 vagues
  ({ g } = advGame(114, 'f4'));
  assert.ok(g.egg && g.eggWaves === 3);
  // Survivre 2 minutes
  ({ g } = advGame(115, 'f5'));
  g.time = g.adv.start + 120; g.step(DT);
  assert.ok(g.phase === 'over' || g.takeEvents().some((e) => e.k === 'over'));
  // Boss : la Reine des ronces
  ({ g } = advGame(116, 'f6'));
  const q = g.titan();
  assert.ok(q && q.name === 'Reine des ronces' && g.raid.max === 8);
});

test('Aventure : récompenses et déblocage des niveaux', () => {
  const p = P.newProfile('BOA-ADV234');
  assert.ok(P.levelUnlocked(p, 'f1') && !P.levelUnlocked(p, 'f2'));
  const st = { eats: 0, cuts: 0, pickups: 0, bestWave: 1, maxLen: 160, maxCombo: 0, score: 100, adv: { id: 'f1', stars: 2 } };
  let r = P.credit(p, st);
  assert.strictEqual(r.adv.coins, ADV.LEVEL.f1.reward + 2 * ADV.STAR_COINS);
  assert.strictEqual(p.adv.f1, 2);
  assert.ok(P.levelUnlocked(p, 'f2'), 'niveau suivant débloqué');
  r = P.credit(p, { ...st, adv: { id: 'f1', stars: 2 } });
  assert.strictEqual(r.adv.coins, 0, 'pas de deuxième récompense pour les mêmes étoiles');
  r = P.credit(p, { ...st, adv: { id: 'f1', stars: 3 } });
  assert.strictEqual(r.adv.coins, ADV.STAR_COINS, 'la nouvelle étoile rapporte');
  r = P.credit(p, { ...st, adv: { id: 'zz', stars: 3 } });
  assert.ok(!r.adv, 'niveau inconnu ignoré');
});

test('fin de partie créditée une seule fois (rien en plus en quittant juste après)', () => {
  const { g, a, s } = advGame(120, 'f1');
  s().mass = 160; g.step(DT);
  assert.strictEqual(g.phase, 'over');
  assert.ok(g.takeStats(a.id).adv, 'crédit de fin de partie');
  for (let i = 0; i < 10; i++) g.step(DT);
  assert.strictEqual(g.takeStats(a.id), null, 'rien de plus en quittant');
  assert.strictEqual(g.peekStats(a.id), null);
});

test('chapitres : sables mouvants, tempête, glace et blizzard', () => {
  // Sables mouvants
  let { g, s } = advGame(130, 'd1');
  assert.ok(g.zones.length === 5);
  const z = g.zones[0];
  line(s(), z.x, z.y, 0);
  const base = C.BASE_SPEED * (1 + s().speedUp);
  assert.ok(Math.abs(g.speedOf(s()) - base * 0.55) < 1e-6, 'ralenti dans le sable');
  // Tempête : le vent pousse
  ({ g, s } = advGame(131, 'd2'));
  g.wind.next = g.time; g.updateChapter(DT);
  assert.ok(g.wind.on);
  const before = { x: s().head.x, y: s().head.y };
  s().angle = s().targetAngle; // (sans changer de direction)
  const ang = s().angle;
  g.moveSnake(s(), 1);
  const moved = { x: s().head.x - before.x - Math.cos(ang) * g.speedOf(s()), y: s().head.y - before.y - Math.sin(ang) * g.speedOf(s()) };
  assert.ok(Math.hypot(moved.x - g.wind.dx, moved.y - g.wind.dy) < 1, 'poussé par le vent');
  // Glace : on tourne moins vite
  ({ g, s } = advGame(132, 'i1'));
  assert.strictEqual(s().turnMul, 0.3);
  // Blizzard : tout le monde ralentit
  ({ g, s } = advGame(133, 'i2'));
  const v0 = g.speedOf(s());
  g.blizzard.next = g.time; g.updateChapter(DT);
  assert.ok(Math.abs(g.speedOf(s()) - v0 * 0.65) < 1e-6);
});

test("boss des chapitres : le Ver des sables s'enfouit et resurgit, le Serpent de givre gèle", () => {
  let { g, s } = advGame(140, 'd6');
  const ver = g.titan();
  assert.ok(ver.name === 'Ver des sables' && g.raid.burrow);
  g.raid.nextBurrow = g.time; g.updateChapter(DT);
  assert.ok(ver.hidden && ver.isGhost(g.time), 'enfoui : intouchable');
  assert.ok(!g.modeState().wp.length, 'pas de point faible visible sous le sable');
  g.time = g.raid.up; g.updateChapter(DT);
  assert.ok(!ver.hidden, 'il resurgit');
  assert.ok(Math.hypot(ver.head.x - s().head.x, ver.head.y - s().head.y) < 1300, 'près du joueur');
  ({ g, s } = advGame(141, 'i6'));
  const givre = g.titan();
  assert.ok(givre.name === 'Serpent de givre' && g.trail);
  givre.ghostUntil = 0;
  const tail = givre.parts[12];
  g.updateChapter(DT);
  line(s(), tail.x, tail.y, 0);
  g.updateChapter(DT);
  assert.ok(s().slowUntil > g.time, 'gelé par la traînée');
});

test('chapitres : le premier niveau du Désert se débloque en battant la Reine des ronces', () => {
  assert.ok(!ADV.levelUnlocked({ f5: 3 }, 'd1'));
  assert.ok(ADV.levelUnlocked({ f6: 1 }, 'd1'));
  assert.ok(!ADV.levelUnlocked({ f6: 1 }, 'i1'));
  assert.ok(ADV.levelUnlocked({ d6: 2 }, 'i1'));
});

test('sprint du joueur : coup d’accélérateur puis grande vitesse, gratuit, puis recharge', () => {
  const g = calm(150);
  const a = g.addPlayer('A');
  const s = g.snakes.get(a.snakeId);
  const m = s.mass;
  assert.ok(g.sprint(a.id));
  g.moveSnake(s, DT);
  assert.ok(s.boosting && Math.abs(g.speedOf(s) - C.SPRINT_SPEED * C.SPRINT_KICK) < 1e-9, 'coup d’accélérateur au départ');
  g.time += C.SPRINT_KICK_T + 0.01;
  assert.ok(Math.abs(g.speedOf(s) - C.SPRINT_SPEED) < 1e-9 && C.SPRINT_SPEED > C.BOOST_SPEED, 'puis plus vite que le Turbo');
  assert.strictEqual(s.mass, m, 'ne coûte pas de longueur');
  assert.ok(!g.sprint(a.id), 'pas de deuxième sprint tout de suite');
  g.time += C.SPRINT_DUR; g.moveSnake(s, DT);
  assert.ok(!s.boosting, 'le sprint se termine');
  g.time += C.SPRINT_CD - C.SPRINT_DUR; assert.ok(g.sprint(a.id), 'rechargé');
  assert.ok(g.snapshotFor(a.id, []).me.sr > 0, 'la recharge est envoyée au client');
});

test("sprint des bots : un élan visible d'abord, plus lent qu'avant, puis une récupération", () => {
  const g = calm(151);
  const bot = new Snake(g.nextId++, { name: 'Bot', hue: 0, isBot: true, mass: 80, x: 0, y: 0, angle: 0 });
  g.snakes.set(bot.id, bot);
  g.botSprint(bot, 0.8, C.BOT_WINDUP);
  assert.ok(g.serialized().snakes.get(bot.id).f & 32, "l'élan est signalé au client");
  assert.ok(g.speedOf(bot) < C.BASE_SPEED, 'il ralentit pendant son élan');
  g.time += C.BOT_WINDUP + 0.01; g.moveSnake(bot, DT);
  assert.ok(bot.boosting || bot.boostUntil > g.time, 'puis il fonce');
  bot.boosting = true;
  assert.strictEqual(g.speedOf(bot), C.BOT_SPRINT_SPEED);
  assert.ok(bot.nextSprint - g.time >= C.BOT_SPRINT_CD, 'récupération avant le prochain sprint');
});

test("Défends l'œuf : vagues plus douces (pas de chasseurs au début, arrivée au compte-gouttes)", () => {
  const { g, pls, snake } = coop(160, 'egg');
  snake(pls[0]).mass = 200; snake(pls[1]).mass = 150;
  assert.strictEqual(g.egg.max, C.EGG_HP);
  g.wave = 2;
  g.phase = 'wave';
  g.spawnWave();
  const bots = () => [...g.snakes.values()].filter((s) => s.isBot && !s.ambient);
  assert.strictEqual(bots().length, 3, '3 ennemis tout de suite');
  assert.ok(g.spawnQueue.length > 0, 'les autres arrivent ensuite');
  assert.ok(bots().every((b) => b.mass <= 200 * 0.91), 'pas de chasseur plus gros que l’équipe');
  g.updatePhase();
  assert.strictEqual(g.botsAlive, 3 + g.spawnQueue.length, 'la vague compte aussi ceux qui arrivent');
  const left = g.spawnQueue.length;
  g.time = g.nextQueued; g.updateEgg();
  assert.strictEqual(g.spawnQueue.length, left - 1, 'un de plus arrive');
  const b = bots()[0]; b.boosting = false;
  assert.ok(g.speedOf(b) < C.BASE_SPEED, "ceux qui visent l'œuf sont un peu plus lents");
});

test("Défends l'œuf : on gagne en 5 vagues, et mourir ne fait pas perdre", () => {
  const { g, pls, snake } = coop(161, 'egg');
  assert.strictEqual(g.eggWaves, 5);
  const lives = g.lives;
  for (const pl of pls) g.killSnake(snake(pl), null, false);
  g.lives = 0;
  g.time += 5; g.updatePhase();
  assert.notStrictEqual(g.phase, 'over', 'tout le monde mort : la partie continue');
  assert.ok(pls.every((pl) => pl.snakeId), 'tout le monde réapparaît, même sans vies');
  void lives;
  // Vague 5 finie : l'œuf éclot
  g.wave = 5; g.phase = 'wave'; g.spawnQueue = [];
  for (const s of [...g.snakes.values()]) if (s.isBot && !s.ambient) g.killSnake(s, null, true);
  g.updatePhase();
  assert.strictEqual(g.phase, 'over');
  assert.ok(g.takeEvents().some((e) => e.k === 'over' && e.win), 'victoire');
});

// ---------- Manches (Classique, Infini) ----------
test("manches : taille de départ fixe, champions à battre, la manche s'arrête quand ils sont mangés", () => {
  const g = calm(170);
  const a = g.addPlayer('A');
  const s = g.snakes.get(a.snakeId);
  s.mass = 5000; // gros à la fin de la manche précédente…
  g.wave = 3; g.phase = 'wave';
  g.spawnWave();
  assert.ok(Math.abs(s.mass - g.roundSize(3) * C.ROUND_START) < 1e-6, '… on repart de la taille de départ de la manche');
  const champs = [...g.snakes.values()].filter((x) => x.champion);
  assert.strictEqual(champs.length, 1);
  assert.ok(champs.every((c) => c.mass > s.mass * 1.4), 'les champions sont bien plus gros au départ');
  const preys = [...g.snakes.values()].filter((x) => x.roundBot && x.mass < s.mass);
  assert.ok(preys.length >= 6, 'beaucoup de petits à manger pour grossir');
  // La taille des ennemis ne dépend pas du joueur : même manche, joueur minuscule → mêmes tailles
  assert.ok(Math.abs(g.roundSize(3) - C.ROUND_BASE * C.ROUND_GROWTH ** 2) < 1e-9);
  g.updatePhase();
  assert.strictEqual(g.botsAlive, 1, 'il reste 1 champion');
  for (const c of champs) g.killSnake(c, s, false, true);
  g.updatePhase();
  assert.strictEqual(g.phase, 'break', 'champions mangés : manche réussie');
  assert.ok(preys.filter((p) => p.alive).every((p) => p.ambient), 'les petits restent, en rôdeurs');
});

test('Classique : 10 manches puis le boss final ; Infini : pas de fin', () => {
  const g = calm(171);
  g.boonsOn = false;
  const a = g.addPlayer('A');
  g.wave = C.ROUNDS + 1; g.phase = 'wave';
  g.spawnWave();
  const roi = g.titan();
  assert.ok(roi && roi.name === 'Roi des serpents', 'boss final');
  for (let i = 0; i < g.raid.max; i++) {
    const w = g.raid.weak.find((x) => g.time >= x.down);
    if (!w || !(g.raid.openUntil > g.time)) { daze(g); i--; continue; }
    const s = g.snakes.get(a.snakeId); s.ghostUntil = 0;
    g.hitWeakPoint(s, roi, Math.floor(w.f * roi.parts.length));
  }
  assert.strictEqual(g.phase, 'over');
  assert.ok(g.takeEvents().some((e) => e.k === 'over' && e.win), 'victoire');
  const e = calm(172);
  e.setSoloMode('endless');
  e.addPlayer('B');
  e.wave = C.ROUNDS + 1; e.phase = 'wave';
  e.spawnWave();
  assert.ok(!e.titan() && [...e.snakes.values()].some((x) => x.champion), 'Infini : encore des champions');
});

test('le boss final ne se mange pas : il ne tombe que par ses points faibles', () => {
  const g = calm(174);
  g.boonsOn = false;
  const a = g.addPlayer('A');
  g.wave = C.ROUNDS + 1; g.phase = 'wave';
  g.spawnWave();
  const roi = g.titan(), s = g.snakes.get(a.snakeId);
  s.mass = roi.mass * 3; s.ghostUntil = 0; s.shieldUntil = 0;
  roi.ghostUntil = 0;
  // la tête du Roi touche la tête du joueur, bien plus gros
  roi.parts.forEach((p, i) => { p.x = s.head.x + 5 + i * 8; p.y = s.head.y; });
  g.rebuildGrid(); g.collide();
  assert.ok(roi.alive, 'le Roi est toujours là');
});

test("le Roi des serpents tombé : victoire, jamais de manche 12 (même par une Explosion)", () => {
  const g = calm(176);
  g.boonsOn = false;
  const a = g.addPlayer('A');
  g.wave = C.ROUNDS + 1; g.phase = 'wave';
  g.spawnWave();
  const roi = g.titan(), s = g.snakes.get(a.snakeId);
  s.head.x = roi.head.x + 30; s.head.y = roi.head.y;
  g.explode(s);
  assert.ok(roi.alive, "l'Explosion ne détruit pas le Roi");
  g.killSnake(roi, s, false, false); // et s'il tombe quand même d'une autre façon…
  g.updatePhase();
  assert.strictEqual(g.phase, 'over');
  assert.strictEqual(g.wave, C.ROUNDS + 1);
  assert.ok(g.takeEvents().some((e) => e.k === 'over' && e.win), '… c\'est la victoire');
});

test('un champion vient défier le joueur qui a presque sa taille', () => {
  const g = calm(175);
  const a = g.addPlayer('A');
  const s = g.snakes.get(a.snakeId);
  const c = new Snake(g.nextId++, { name: 'Champion', hue: 0, isBot: true, mass: 200, x: s.head.x + 1500, y: s.head.y, angle: 0 });
  c.champion = true;
  g.snakes.set(c.id, c);
  s.mass = 50;
  assert.strictEqual(g.champRoam(c, c.head), null, 'trop petit : il ne vient pas');
  s.mass = 180;
  const ang = g.champRoam(c, c.head);
  assert.ok(ang !== null && Math.cos(ang) < 0, 'prêt : il vient vers lui');
});

test('boss : il charge puis reste étourdi ; points faibles ouverts seulement là ; corps blindé ; la taille ne compte pas', () => {
  const g = calm(177);
  g.boonsOn = false;
  const a = g.addPlayer('A');
  g.wave = C.ROUNDS + 1; g.phase = 'wave';
  g.spawnWave();
  const roi = g.titan(), s = g.snakes.get(a.snakeId);
  const w = g.raid.weak[0], idx = Math.floor(w.f * roi.parts.length);
  s.ghostUntil = 0;
  assert.ok(!g.hitWeakPoint(s, roi, idx), 'pas étourdi : point faible fermé');
  // Un joueur bien plus gros fonce dans son corps : il rebondit et perd un peu, le Roi ne bouge pas
  s.mass = roi.mass * 3;
  const m = s.mass;
  g.bonk(s, roi, idx);
  assert.ok(roi.alive && s.alive && s.mass < m && s.isGhost(g.time), 'rebond, sans tuer personne');
  // Sa tête : un serpent assez long perd la moitié de sa longueur, un petit meurt (même plus gros que le boss, rien ne le mange)
  const bite = (mass) => {
    s.mass = mass; s.ghostUntil = 0; s.shieldUntil = 0; roi.ghostUntil = 0;
    roi.parts.forEach((p, i) => { p.x = s.head.x + 5 + i * 8; p.y = s.head.y; });
    g.rebuildGrid(); g.collide();
  };
  bite(roi.mass * 3);
  assert.ok(s.alive && roi.alive && Math.abs(s.mass - roi.mass * 1.5) < 1e-6, 'assez long : mordu, coupé en deux');
  assert.ok(g.takeEvents().some((e) => e.k === 'bite'));
  bite(g.raid.armor * 0.9);
  assert.ok(!s.alive && roi.alive, 'trop petit : la morsure tue');
  // La charge (seulement si quelqu'un est à portée), puis l'étourdissement : les points faibles s'ouvrent
  const b = g.addPlayer('B'); const sb = g.snakes.get(b.snakeId); sb.ghostUntil = 0;
  sb.parts.forEach((p) => { p.x = roi.head.x + 3000; p.y = roi.head.y; });
  g.raid.nextCharge = g.time; g.updateRaid();
  assert.ok(!g.raid.chargeEnd, 'trop loin : pas de charge');
  sb.parts.forEach((p, i) => { p.x = roi.head.x + 600 + i * 8; p.y = roi.head.y; });
  g.raid.nextCharge = g.time; g.updateRaid();
  assert.ok(g.raid.chargeEnd > g.time, 'il charge');
  g.time = g.raid.chargeEnd; g.updateRaid();
  assert.ok(g.raid.openUntil > g.time && g.takeEvents().some((e) => e.k === 'daze'), 'étourdi');
  assert.ok(g.speedOf(roi) < C.BASE_SPEED * 0.5, 'presque immobile');
  const hp = g.raid.hp;
  sb.mass = g.raid.big * 0.9;
  assert.ok(g.hitWeakPoint(sb, roi, Math.floor(g.raid.weak[1].f * roi.parts.length)));
  assert.strictEqual(g.raid.hp, hp - 1, 'coup normal');
  sb.ghostUntil = 0; sb.mass = g.raid.big;
  assert.ok(g.hitWeakPoint(sb, roi, Math.floor(g.raid.weak[0].f * roi.parts.length)));
  assert.strictEqual(g.raid.hp, hp - 3, 'grand serpent : coup double');
  sb.ghostUntil = 0;
  g.time = g.raid.openUntil + 0.1;
  assert.ok(!g.hitWeakPoint(sb, roi, Math.floor(g.raid.weak[2].f * roi.parts.length)), 'fin de l’étourdissement : refermé');
});

test('boss final : on garde sa taille de la manche 10 ; ses sbires sont mangeables', () => {
  const g = calm(178);
  g.boonsOn = false;
  const a = g.addPlayer('A');
  const s = g.snakes.get(a.snakeId);
  s.mass = 2000;
  g.wave = C.ROUNDS + 1; g.phase = 'wave';
  g.spawnWave();
  assert.strictEqual(s.mass, 2000, 'taille gardée pour le Roi');
  g.raid.phase = 2; g.raid.nextMinion = 0; g.updateRaid();
  const minions = [...g.snakes.values()].filter((x) => x.isBot && !x.titan && x.ghostUntil > g.time);
  assert.ok(minions.length >= 2 && minions.every((m) => m.mass < s.mass * 0.6), 'des sbires plus petits que le joueur');
  assert.ok(g.takeEvents().some((e) => e.k === 'minions'));
});

test('les champions et les boss rebondissent sur la bordure au lieu de mourir', () => {
  const g = calm(173);
  g.addPlayer('A');
  const c = new Snake(g.nextId++, { name: 'Champion', hue: 0, isBot: true, mass: 300, x: C.WORLD_R + 50, y: 0, angle: 0 });
  c.champion = true;
  g.snakes.set(c.id, c);
  g.rebuildGrid(); g.collide();
  assert.ok(c.alive, 'toujours en vie');
  assert.ok(Math.abs(Math.cos(c.angle) + 1) < 1e-6, 'repart vers le centre');
});

test('Aventure à plusieurs : les objectifs d’équipe grandissent avec le nombre de joueurs', () => {
  const solo = advGame(112, 'f2');
  assert.strictEqual(solo.g.adv.goal, 8, 'seul : 8 serpents');
  const g = new Game(seeded(113));
  g.boonsOn = false;
  g.toLobby();
  const [p1] = ['Papa', 'Fiston'].map((n) => g.addPlayer(n));
  assert.ok(g.setMode(p1.id, 'adventure') && g.setLevel(p1.id, 'f2'));
  g.startGame(p1.id);
  for (let i = 0; i < C.TICK_HZ * (C.FIRST_WAVE_DELAY + 1); i++) g.step(DT);
  assert.strictEqual(g.adv.goal, 13, 'à deux : 13 serpents');
  g.adv.eats = 12; g.step(DT);
  assert.strictEqual(g.phase, 'wave', 'pas encore');
  g.adv.eats = 13; g.step(DT);
  assert.strictEqual(g.phase, 'over');
  assert.strictEqual(g.modeState().adv[3], 13, 'la barre affiche le bon objectif');
});

test('séries : DOUBLE, TRIPLE… donnent un bonus de longueur qui grimpe et des pièces', () => {
  const g = calm(179);
  const a = g.addPlayer('A');
  const s = g.snakes.get(a.snakeId);
  const prey = { mass: 100 };
  s.mass = 500;
  g.streak(s, prey);
  assert.ok(!g.takeEvents().some((e) => e.k === 'streak'), 'un seul serpent : pas de série');
  const m1 = s.mass; g.streak(s, prey);
  const ev2 = g.takeEvents().find((e) => e.k === 'streak');
  assert.ok(ev2 && ev2.n === 2 && ev2.c === 0 && s.mass > m1, 'DOUBLE : un peu de longueur en plus');
  const m2 = s.mass; g.streak(s, prey);
  const ev3 = g.takeEvents().find((e) => e.k === 'streak');
  assert.ok(ev3.n === 3 && ev3.c === 1 && s.mass - m2 > m2 - m1 - 1e-9, 'TRIPLE : plus de longueur, et une pièce');
  assert.strictEqual(a.stats.coins, 1);
  g.time += C.STREAK_WINDOW + 0.1; g.streak(s, prey);
  assert.ok(!g.takeEvents().some((e) => e.k === 'streak'), 'trop tard : la série repart de zéro');
});
