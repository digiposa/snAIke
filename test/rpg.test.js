'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { Game, Snake, C } = require('../src/game');
const RPG = require('../src/rpg');
const P = require('../src/progress');

const DT = 1 / C.TICK_HZ;
function seeded(seed) { let x = seed; return () => ((x = (x * 16807) % 2147483647) / 2147483647); }
// Une partie RPG dans une zone, préparation terminée
function rpgGame(seed, zone = 'prairie', hero) {
  const g = new Game(seeded(seed));
  assert.ok(g.setSoloMode('rpg', zone));
  const pl = g.addPlayer('Héros', 'classic', { hero });
  for (let i = 0; i < C.TICK_HZ * (C.FIRST_WAVE_DELAY + 1); i++) g.step(DT);
  assert.strictEqual(g.phase, 'wave');
  return { g, pl, s: () => g.snakes.get(pl.snakeId) };
}
// Un monstre posé juste devant la tête du joueur
function monsterAhead(g, s, id) {
  const b = g.spawnMonster(id);
  b.ghostUntil = 0;
  b.parts.forEach((p, i) => { p.x = s.head.x + 12 + i * 8; p.y = s.head.y; });
  return b;
}

test('héros : la longueur, ce sont ses points de vie ; force et vitalité comptent', () => {
  const h = RPG.newHero();
  const base = RPG.heroStats(h);
  assert.deepStrictEqual([base.maxHp, base.dmg], [60, 12]);
  h.st.str = 2; h.st.vit = 3; h.lvl = 4;
  const st = RPG.heroStats(h);
  assert.strictEqual(st.maxHp, 60 + 36 + 30);
  assert.strictEqual(st.dmg, 12 + 9 + 10);
  const { s } = rpgGame(1, 'prairie', h);
  assert.strictEqual(s().mass, st.maxHp, 'on part avec tous ses points de vie');
});

test('combat : ma morsure retire des PV au monstre ; sa tête me fait perdre de la longueur', () => {
  const { g, pl, s } = rpgGame(2);
  const me = s(); me.ghostUntil = 0;
  const b = monsterAhead(g, me, 'aspic');
  const hp = b.hp;
  g.rebuildGrid(); g.collide();
  assert.strictEqual(b.hp, hp - Math.round(me.rpgDmg * 1.25), 'tête contre tête : morsure un peu plus forte');
  // Le monstre (sa tête contre mon corps) me mord
  const m = me.mass;
  const b2 = g.spawnMonster('aspic'); b2.ghostUntil = 0;
  b2.parts.forEach((p, i) => { p.x = me.parts[10].x + 4 + i * 8; p.y = me.parts[10].y + 4; });
  b2.hitReady = 0;
  g.rebuildGrid(); g.collide();
  assert.strictEqual(me.mass, m - b2.mon.dmg);
  assert.ok(g.takeEvents().some((e) => e.k === 'hurt' && e.p === pl.id));
});

test('monstre battu : XP, or, quête, et un niveau gagné en pleine partie (soigné)', () => {
  const { g, pl, s } = rpgGame(3);
  const me = s(); me.ghostUntil = 0;
  me.mass = 20;
  pl.hero.xp = RPG.xpFor(1) - 5; // presque niveau 2
  const b = monsterAhead(g, me, 'couleuvre');
  b.hp = 1;
  g.rebuildGrid(); g.collide();
  assert.ok(!b.alive, 'battu');
  assert.strictEqual(pl.hero.lvl, 2, 'niveau gagné');
  assert.strictEqual(me.mass, me.maxHp, 'soigné au niveau gagné');
  assert.strictEqual(pl.hero.q.q1, 1, 'la quête avance');
  const st = g.takeStats(pl.id);
  assert.strictEqual(st.rpg.kills.couleuvre, 1);
  assert.ok(st.rpg.xp > 0 && st.rpg.gold > 0);
});

test('profil : XP et niveaux, points à répartir, quête finie (récompense), zone suivante ouverte', () => {
  const p = P.newProfile('ABC-123456');
  const out = P.credit(p, { maxLen: 100, rpg: { xp: 0, gold: 10, kills: { couleuvre: 8, boa: 1 }, items: [] } });
  const h = p.rpg;
  assert.ok(out.rpg.quests.includes('Chasse aux couleuvres') && out.rpg.quests.includes('Le Grand Boa'));
  assert.strictEqual(h.q.q1, 'done'); assert.strictEqual(h.q.q2, 'done');
  assert.ok(h.zones.includes('foret'), 'le Grand Boa ouvre la Forêt');
  assert.ok(h.lvl > 1 && h.pts === (h.lvl - 1) * RPG.STAT_POINTS, 'des points à répartir');
  assert.strictEqual(h.bag.length, 2, 'un objet par quête');
  assert.ok(h.gold >= 10 + 40 + 150);
  // Points, équipement, vente
  assert.ok(P.rpgStat(p, 'str').ok && h.st.str === 1);
  const it = h.bag[0];
  assert.ok(P.rpgEquip(p, it.id).ok && h.gear[it.slot].id === it.id && h.bag.length === 1);
  const g0 = h.gold;
  assert.ok(P.rpgSell(p, h.bag[0].id).ok && h.gold > g0 && h.bag.length === 0);
  assert.ok(P.rpgUnequip(p, it.slot).ok && !h.gear[it.slot] && h.bag.length === 1);
});

test('objets : les valeurs trafiquées sont ramenées à un plafond raisonnable', () => {
  const it = RPG.cleanItem({ id: 'x', slot: 'head', rar: 'legend', lvl: 3, name: 'Triche', st: { dmg: 99999 } });
  assert.ok(it.st.dmg <= 20);
  assert.strictEqual(RPG.cleanItem({ slot: 'pied', rar: 'rare', lvl: 1, st: { dmg: 3 } }), null);
});

test('zones : la Forêt est fermée tant que le Grand Boa n’est pas battu', () => {
  assert.ok(RPG.zoneOpen(RPG.newHero(), 'prairie'));
  assert.ok(!RPG.zoneOpen(RPG.newHero(), 'foret'));
  const g = new Game(seeded(4));
  assert.ok(!g.setSoloMode('rpg', 'nulle-part'));
});

test('compétences : débloquées par le niveau ; la Charge double les dégâts', () => {
  const h = RPG.newHero(); h.lvl = 6;
  const { g, pl, s } = rpgGame(5, 'prairie', h);
  const me = s(); me.ghostUntil = 0;
  assert.ok(g.useSkill(pl.id, 1), 'Charge');
  assert.ok(!g.useSkill(pl.id, 1), 'en recharge');
  const b = monsterAhead(g, me, 'aspic');
  const hp = b.hp;
  g.rebuildGrid(); g.collide();
  assert.strictEqual(b.hp, hp - Math.round(me.rpgDmg * 2 * 1.25));
  const low = rpgGame(6);
  assert.ok(!low.g.useSkill(low.pl.id, 0), 'niveau 1 : pas encore de Morsure venimeuse');
});

test('la zone garde ses monstres ; pas de vagues, pas de fin de partie', () => {
  const { g } = rpgGame(7);
  for (let i = 0; i < C.TICK_HZ * 30; i++) g.step(DT);
  const mons = [...g.snakes.values()].filter((s) => s.mon);
  assert.ok(mons.length >= 8, `des monstres (${mons.length})`);
  assert.strictEqual(g.phase, 'wave');
});
