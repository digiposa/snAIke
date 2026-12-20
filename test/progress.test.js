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
  const perks = P.perksOf(p);
  assert.deepStrictEqual([perks.startMass, perks.bonusDur, perks.magnetR, perks.speed, perks.lives, perks.rerolls], [0, 1, 1, 0, 0, 0]);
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
  p.coins = 100000;
  for (let i = 0; i < 10; i++) assert.strictEqual(P.upgrade(p, 'start').ok, true);
  assert.strictEqual(P.upgrade(p, 'start').ok, false, 'niveau max');
  for (const u of P.UPGRADES) for (let i = 1; i < u.cost.length; i++) assert.ok(u.cost[i] > u.cost[i - 1], `${u.id} : coût croissant`);
  P.upgrade(p, 'bonus'); P.upgrade(p, 'magnet'); P.upgrade(p, 'magnet');
  P.upgrade(p, 'speed'); P.upgrade(p, 'speed'); P.upgrade(p, 'reroll'); P.upgrade(p, 'lives');
  const perks = P.perksOf(p);
  assert.strictEqual(perks.startMass, 30);
  assert.strictEqual(perks.speed, 0.04);
  assert.strictEqual(perks.rerolls, 1);
  assert.strictEqual(perks.lives, 1);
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

const LB = require('../src/leaderboard');

test('pseudo : nettoyé et validé', () => {
  const p = P.newProfile('BOA-NAME23');
  assert.match(P.displayName(p), /^Joueur /);
  assert.strictEqual(P.rename(p, '  Léo <script>  ').ok, true);
  assert.strictEqual(p.name, 'Léo script');
  assert.strictEqual(P.rename(p, '!').ok, false);
  assert.strictEqual(P.rename(p, 'Un pseudo beaucoup trop long').ok, true);
  assert.strictEqual(p.name.length, 16);
});

test('récompense quotidienne : une par jour, la série monte puis repart à zéro', () => {
  const p = P.newProfile('BOA-DAYS23');
  assert.strictEqual(P.claimDaily(p, '2026-12-15').amount, P.DAILY_REWARDS[0]);
  assert.strictEqual(P.claimDaily(p, '2026-12-15').ok, false, 'une seule fois par jour');
  assert.strictEqual(P.claimDaily(p, '2026-12-16').amount, P.DAILY_REWARDS[1], 'jour suivant : série');
  assert.strictEqual(P.dailyInfo(p, '2026-12-16').available, false);
  assert.strictEqual(P.claimDaily(p, '2026-12-18').amount, P.DAILY_REWARDS[0], 'un jour sauté : on repart');
  assert.strictEqual(p.coins, P.DAILY_REWARDS[0] * 2 + P.DAILY_REWARDS[1]);
  // 8 jours d'affilée : le cycle de 7 recommence
  const q = P.newProfile('BOA-CYCL23');
  let last;
  for (let d = 1; d <= 8; d++) last = P.claimDaily(q, `2027-01-0${d}`.replace('0-', '-').slice(0, 10));
  assert.strictEqual(last.day, 1);
});

test('classement : meilleur score par profil, trié, sans exposer les codes', () => {
  let list = [];
  list = LB.submit(list, { c: 'A', n: 'Alice', s: 100, w: 2, k: 'dragon' });
  list = LB.submit(list, { c: 'B', n: 'Bob', s: 300, w: 4, k: 'robot' });
  list = LB.submit(list, { c: 'A', n: 'Alice', s: 50, w: 1, k: 'dragon' });
  assert.strictEqual(list.find((x) => x.c === 'A').s, 100, 'un moins bon score ne remplace pas');
  list = LB.submit(list, { c: 'A', n: 'Alice2', s: 400, w: 5, k: 'dragon' });
  assert.deepStrictEqual(list.map((x) => x.c), ['A', 'B']);
  const v = LB.view(list, 'B');
  assert.strictEqual(v.me.r, 2);
  assert.ok(v.top.every((x) => x.c === undefined));
  assert.strictEqual(v.top[1].me, true);
  for (let i = 0; i < 80; i++) list = LB.submit(list, { c: `X${i}`, n: 'x', s: i, w: 0, k: 'classic' });
  assert.strictEqual(list.length, LB.MAX);
});

test('bannissement : profil marqué, retiré du classement, pseudo réinitialisable', () => {
  const p = P.newProfile('BOA-BANN23');
  P.rename(p, 'Insulte');
  P.ban(p, 'triche');
  assert.strictEqual(P.publicView(p).banned, true);
  P.resetName(p);
  assert.strictEqual(p.name, '');
  P.unban(p);
  assert.strictEqual(P.publicView(p).banned, false);
  let list = LB.submit([], { c: 'BOA-BANN23', n: 'x', s: 10, w: 1, k: 'classic' });
  list = LB.submit(list, { c: 'A', n: 'a', s: 5, w: 1, k: 'classic' });
  list = LB.remove(list, 'BOA-BANN23');
  assert.deepStrictEqual(list.map((x) => x.c), ['A']);
  assert.strictEqual(LB.adminView(list)[0].c, 'A');
});

test('fin de partie : records battus et bonus de combo', () => {
  const p = P.newProfile('BOA-RECO23');
  const first = P.credit(p, ST({ bestWave: 2, maxLen: 40, score: 100, maxCombo: 2 }), '2026-12-15');
  assert.deepStrictEqual(first.records, [], 'pas de record à la première partie');
  const out = P.credit(p, ST({ bestWave: 3, maxLen: 30, score: 150, maxCombo: 4 }), '2026-12-15');
  assert.deepStrictEqual(out.records.sort(), ['combo', 'score', 'wave']);
  assert.strictEqual(out.game.maxCombo, 4);
  assert.ok(P.rewardsFor(ST({ maxCombo: 5 })).coins > P.rewardsFor(ST({ maxCombo: 1 })).coins);
});

test('Pluie de pièces : chaque pièce ramassée rapporte une vraie pièce', () => {
  const base = { eats: 0, cuts: 0, pickups: 0, bestWave: 1, maxLen: 50, maxCombo: 0 };
  const a = P.rewardsFor(base).coins;
  assert.strictEqual(P.rewardsFor({ ...base, coins: 12 }).coins, a + 12);
});

test('améliorations Pièces en plus et XP en plus', () => {
  const st = { eats: 5, cuts: 3, pickups: 2, bestWave: 4, maxLen: 120, maxCombo: 3, score: 900 };
  const a = P.newProfile('BOA-AAA234');
  const b = P.newProfile('BOA-BBB234');
  b.up.coins = 4; b.up.xp = 2; // +20 % de pièces, +10 % d'XP
  const base = P.rewardsFor(st);
  // (on retire les bonus de niveau et des missions du jour, tirées au hasard selon le profil)
  const net = (r) => r.coins - r.levels * 50 - r.missions.reduce((x, m) => x + m.reward, 0);
  const ra = P.credit(a, st), rb = P.credit(b, st);
  assert.strictEqual(net(ra), base.coins);
  assert.strictEqual(net(rb), Math.floor(base.coins * 1.2));
  assert.strictEqual(rb.xp, Math.floor(base.xp * 1.1));
});

test('récompenses bornées même avec des nombres énormes', () => {
  const st = { eats: 300, cuts: 500, pickups: 40, coins: 50, bestWave: 13, maxLen: 1.6e13, maxCombo: 48, score: 1.3e14, team: 2 };
  const r = P.rewardsFor(st);
  assert.ok(r.coins <= 5000, `pièces plafonnées (${r.coins})`);
  assert.ok(P.rewardsFor({ ...st, maxLen: 1e6 }).coins - P.rewardsFor({ ...st, maxLen: 1e3 }).coins < 200, 'la longueur rapporte de moins en moins');
  const p = P.newProfile('BOA-HUGE234');
  P.credit(p, { ...st, maxLen: Infinity, score: NaN });
  assert.ok(Number.isFinite(p.coins) && Number.isFinite(p.xp) && p.level < 200);
  assert.strictEqual(p.stats.bestScore, 0, 'un score invalide ne compte pas');
});

test('compte Google : un profil ne change jamais de main, un ancien profil retient son compte', () => {
  const fresh = P.newProfile('ABC-123456');
  assert.deepStrictEqual(P.linkGoogle(fresh, 'G1'), { ok: true, changed: true });
  assert.ok(fresh.google && fresh.gsub === 'G1');
  assert.deepStrictEqual(P.linkGoogle(fresh, 'G1'), { ok: true, changed: false }, 'même compte : rien ne change');
  assert.strictEqual(P.linkGoogle(fresh, 'G2').ok, false, 'un autre compte ne peut pas le prendre');
  assert.strictEqual(P.linkGoogle(fresh, 'G2', true).ok, false, '… même en se disant propriétaire');
  const old = P.newProfile('ABC-654321'); old.google = true; // relié avant qu'on retienne le compte
  assert.strictEqual(P.linkGoogle(old, 'G3').ok, false, 'un inconnu ne prend pas un ancien profil relié');
  assert.ok(P.linkGoogle(old, 'G3', true).ok && old.gsub === 'G3', 'son compte, lui, le retrouve et est retenu');
  assert.strictEqual(P.linkGoogle(P.newProfile('ABC-111111'), '').ok, false);
  assert.ok(!('gsub' in P.publicView(fresh)), "l'identifiant du compte ne sort jamais");
});
