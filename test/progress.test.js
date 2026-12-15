'use strict';

const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/progress');

const ST = (o = {}) => ({ eats: 0, cuts: 0, pickups: 0, bestWave: 0, maxLen: 0, ...o });

test('un nouveau profil a le skin classique, rien d’autre', () => {
  const p = P.newProfile('DRAGON-ABC234');
  assert.deepStrictEqual(p.owned, { classic: true });
  assert.strictEqual(p.coins, 0);
  assert.strictEqual(p.level, 1);
  assert.deepStrictEqual(P.perksOf(p), { startMass: 0, bonusDur: 1, magnetR: 1 });
});

test('une partie moyenne rapporte de quoi débloquer un skin en 5 à 8 parties', () => {
  const r = P.rewardsFor(ST({ bestWave: 4, eats: 3, cuts: 4, pickups: 5, maxLen: 80 }));
  const games = P.CATALOG.skins.dragon.price / r.coins;
  assert.ok(games >= 4 && games <= 8, `${games.toFixed(1)} parties`);
  assert.ok(r.xp > r.coins);
});

test('créditer une partie : pièces, XP, niveaux et statistiques', () => {
  const p = P.newProfile('ROBOT-ABC234');
  const out = P.credit(p, ST({ bestWave: 6, eats: 10, cuts: 5, pickups: 6, maxLen: 150 }), '2026-12-15');
  assert.ok(out.coins > 0 && p.coins === out.coins);
  assert.ok(out.levels >= 1 && p.level === 1 + out.levels, 'au moins un niveau gagné');
  assert.strictEqual(p.stats.games, 1);
  assert.strictEqual(p.stats.bestWave, 6);
});

test('missions du jour : 3 missions différentes, stables pour la journée, puis renouvelées', () => {
  const p = P.newProfile('COBRA-ABC234');
  P.refreshMissions(p, '2026-12-15');
  const a = p.missions.map((m) => m.id);
  assert.strictEqual(new Set(a).size, 3);
  P.refreshMissions(p, '2026-12-15');
  assert.deepStrictEqual(p.missions.map((m) => m.id), a);
  P.refreshMissions(p, '2026-12-16');
  assert.strictEqual(p.day, '2026-12-16');
});

test('une mission accomplie donne sa récompense une seule fois', () => {
  const p = P.newProfile('MAMBA-ABC234');
  P.refreshMissions(p, '2026-12-15');
  p.missions = [{ id: 'games', tier: 0, progress: 0, done: false }]; // « Joue 2 parties »
  P.credit(p, ST(), '2026-12-15');
  assert.strictEqual(p.missions[0].done, false);
  const coins = p.coins;
  const out = P.credit(p, ST(), '2026-12-15');
  assert.strictEqual(p.missions[0].done, true);
  assert.strictEqual(out.missions.length, 1);
  assert.ok(p.coins - coins >= out.missions[0].reward);
  const again = P.credit(p, ST(), '2026-12-15');
  assert.strictEqual(again.missions.length, 0);
});

test('boutique : acheter un skin, une variante, et refuser sans assez de pièces', () => {
  const p = P.newProfile('BOA-ABC234');
  assert.strictEqual(P.buy(p, 'dragon').ok, false, 'pas assez de pièces');
  p.coins = 1000;
  assert.strictEqual(P.buy(p, 'dragon:ice').ok, false, 'variante avant le skin : refusé');
  assert.strictEqual(P.buy(p, 'dragon').ok, true);
  assert.strictEqual(p.coins, 600);
  assert.deepStrictEqual(p.equip, { skin: 'dragon', variant: '' }, 'équipé directement');
  assert.strictEqual(P.buy(p, 'dragon').ok, false, 'déjà possédé');
  assert.strictEqual(P.buy(p, 'dragon:ice').ok, true);
  assert.deepStrictEqual(p.equip, { skin: 'dragon', variant: 'ice' });
  assert.strictEqual(P.buy(p, 'licorne').ok, false);
});

test('améliorations : coût croissant, plafond, effets appliqués', () => {
  const p = P.newProfile('NAJA-ABC234');
  p.coins = 10000;
  for (let i = 0; i < 5; i++) assert.strictEqual(P.upgrade(p, 'start').ok, true);
  assert.strictEqual(P.upgrade(p, 'start').ok, false, 'niveau max');
  P.upgrade(p, 'bonus'); P.upgrade(p, 'magnet'); P.upgrade(p, 'magnet');
  const perks = P.perksOf(p);
  assert.strictEqual(perks.startMass, 15);
  assert.ok(Math.abs(perks.bonusDur - 1.1) < 1e-9);
  assert.ok(Math.abs(perks.magnetR - 1.2) < 1e-9);
});

test('on ne peut jouer qu’avec un skin possédé', () => {
  const p = P.newProfile('KRAIT-ABC234');
  assert.deepStrictEqual(P.allowedSkin(p, 'dragon', ''), { skin: 'classic', variant: '' });
  p.owned.dragon = true;
  assert.deepStrictEqual(P.allowedSkin(p, 'dragon', 'ice'), { skin: 'dragon', variant: '' });
  p.owned['dragon:ice'] = true;
  assert.deepStrictEqual(P.allowedSkin(p, 'dragon', 'ice'), { skin: 'dragon', variant: 'ice' });
  assert.deepStrictEqual(P.allowedSkin(null, 'robot', ''), { skin: 'classic', variant: '' });
});

test('codes joueur : format lisible et validation', () => {
  const c = P.newCode();
  assert.match(c, /^[A-Z]{3,8}-[A-Z0-9]{6}$/);
  assert.strictEqual(P.cleanCode(c.toLowerCase()), c);
  assert.strictEqual(P.cleanCode('n importe quoi'), null);
});

test('code cadeau : crédité une fois par profil, codes inconnus refusés', () => {
  const p = P.newProfile('BOA-GIFT23');
  const list = JSON.stringify({ 'TEST-5000': 5000 });
  assert.strictEqual(P.giftAmount(list, 'test-5000'), 5000);
  assert.strictEqual(P.giftAmount(list, 'AUTRE'), 0);
  assert.strictEqual(P.giftAmount(undefined, 'TEST-5000'), 0);
  assert.strictEqual(P.redeem(p, 'TEST-5000', 5000).ok, true);
  assert.strictEqual(p.coins, 5000);
  assert.strictEqual(P.redeem(p, 'TEST-5000', 5000).ok, false, 'une seule fois');
  assert.strictEqual(p.coins, 5000);
  assert.strictEqual(P.redeem(p, '', 0).ok, false);
});
