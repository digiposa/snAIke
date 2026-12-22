'use strict';

// Méta-progression : pièces, niveaux, boutique, améliorations, missions du jour.
// Module partagé : le serveur (Cloudflare ou Node) l'utilise pour faire foi, le client pour afficher.
// Toutes les fonctions sont pures : elles prennent un profil et renvoient le profil modifié.

// Ordre canonique des skins (leur index est envoyé dans les instantanés : n'ajouter qu'à la fin)
const ADV = require('./adventure');
const RPG = require('./rpg');

const SKIN_ORDER = ['classic', 'dragon', 'robot', 'bee', 'candy', 'jungle', 'lava', 'frost', 'tiger', 'shark', 'skeleton', 'unicorn', 'galaxy'];

// Variantes de couleur : teinte multipliée par la texture du modèle
const CATALOG = {
  skins: {
    classic: { name: 'Classique', price: 0, variants: [] },
    dragon: {
      name: 'Dragon', price: 400,
      variants: [
        { id: 'ice', name: 'Dragon de glace', price: 200, tint: 0x5cc8ff, strength: 0.9 },
        { id: 'shadow', name: 'Dragon des ombres', price: 250, tint: 0x8a5cff, strength: 0.85 },
      ],
    },
    robot: {
      name: 'Robot', price: 400,
      variants: [
        { id: 'gold', name: 'Robot doré', price: 200, tint: 0xffb21e, strength: 0.85 },
        { id: 'neon', name: 'Robot néon', price: 250, tint: 0x3dff7a, strength: 0.8 },
      ],
    },
    // Skins construits par le code (à remplacer un jour par des modèles Tripo)
    bee: { name: 'Abeille', price: 150, variants: [] },
    candy: { name: 'Bonbon', price: 200, variants: [] },
    jungle: { name: 'Jungle', price: 200, variants: [] },
    lava: { name: 'Magma', price: 250, variants: [] },
    frost: { name: 'Givre', price: 250, variants: [] },
    tiger: { name: 'Tigre', price: 250, variants: [] },
    shark: { name: 'Requin', price: 300, variants: [] },
    skeleton: { name: 'Squelette', price: 300, variants: [] },
    unicorn: { name: 'Licorne', price: 350, variants: [] },
    galaxy: { name: 'Galaxie', price: 400, variants: [] },
  },
};

// Coûts croissants : base × 1,4 par niveau, arrondis à la dizaine
function costCurve(base, max, growth = 1.4) {
  return Array.from({ length: max }, (_, i) => Math.round((base * growth ** i) / 10) * 10);
}

// Améliorations permanentes (boutique). per : effet par niveau ; fmt(total) : effet affiché.
const UPGRADES = [
  // Serpent
  { id: 'start', cat: 'Serpent', icon: 'i-snake', name: 'Longueur de départ', per: 3, max: 10, cost: costCurve(100, 10),
    desc: 'Tu commences plus long', fmt: (v) => `+${v} de longueur` },
  { id: 'speed', cat: 'Serpent', icon: 'i-bolt', name: 'Vitesse', per: 0.02, max: 10, cost: costCurve(150, 10),
    desc: 'Ton serpent va plus vite', fmt: (v) => `+${Math.round(v * 100)} % de vitesse` },
  { id: 'respawn', cat: 'Serpent', icon: 'i-play', name: 'Retour rapide', per: 0.25, max: 4, cost: costCurve(250, 4, 1.6),
    desc: 'Tu réapparais plus vite après t’être fait manger', fmt: (v) => `−${String(v).replace('.', ',')} s d’attente` },
  { id: 'ghost', cat: 'Serpent', icon: 'i-shield', name: 'Protection d’apparition', per: 0.5, max: 4, cost: costCurve(200, 4, 1.6),
    desc: 'Intouchable plus longtemps quand tu apparais', fmt: (v) => `+${String(v).replace('.', ',')} s` },
  { id: 'lives', cat: 'Serpent', icon: 'i-heart', name: 'Vie en plus', per: 1, max: 2, cost: [1500, 4000],
    desc: 'Une vie d’équipe de plus au début de chaque partie', fmt: (v) => `+${v} vie${v > 1 ? 's' : ''}` },
  // Bonus
  { id: 'bonus', cat: 'Bonus', icon: 'i-star', name: 'Durée des bonus', per: 0.1, max: 10, cost: costCurve(120, 10),
    desc: 'Tous les bonus durent plus longtemps', fmt: (v) => `+${Math.round(v * 100)} % de durée` },
  { id: 'magnet', cat: 'Bonus', icon: 'i-magnet', name: "Rayon de l'aimant", per: 0.1, max: 10, cost: costCurve(100, 10),
    desc: "L'aimant attire de plus loin", fmt: (v) => `+${Math.round(v * 100)} % de rayon` },
  { id: 'turbo', cat: 'Bonus', icon: 'i-dash', name: 'Turbo surpuissant', per: 0.05, max: 6, cost: costCurve(150, 6, 1.5),
    desc: 'Le Turbo va encore plus vite', fmt: (v) => `+${Math.round(v * 100)} % de vitesse en Turbo` },
  // Récompenses
  { id: 'coins', cat: 'Récompenses', icon: 'i-coin', name: 'Pièces en plus', per: 0.05, max: 10, cost: costCurve(200, 10),
    desc: 'Plus de pièces à la fin de chaque partie', fmt: (v) => `+${Math.round(v * 100)} % de pièces` },
  { id: 'xp', cat: 'Récompenses', icon: 'i-spark', name: 'XP en plus', per: 0.05, max: 10, cost: costCurve(150, 10),
    desc: "Plus d'XP à la fin de chaque partie", fmt: (v) => `+${Math.round(v * 100)} % d'XP` },
  // Rogue-like
  { id: 'luck', cat: 'Pouvoirs', icon: 'i-gift', name: 'Chance', per: 1, max: 5, cost: costCurve(300, 5, 1.6),
    desc: 'Les pouvoirs rares et légendaires sortent plus souvent', fmt: (v) => `Chance niveau ${v}` },
  { id: 'reroll', cat: 'Pouvoirs', icon: 'i-dice', name: 'Relance', per: 1, max: 3, cost: [400, 900, 1800],
    desc: 'Relancer les pouvoirs proposés si aucun ne te plaît', fmt: (v) => `${v} relance${v > 1 ? 's' : ''} par partie` },
  { id: 'choice', cat: 'Pouvoirs', icon: 'i-plus', name: 'Choix supplémentaire', per: 1, max: 1, cost: [3000],
    desc: 'Choisis parmi 4 pouvoirs au lieu de 3', fmt: () => '4 pouvoirs proposés' },
];

// Missions du jour : 3 tirées chaque jour dans cette liste (objectif cumulé sur la journée)
const MISSIONS = [
  { id: 'eat', text: 'Mange {n} serpents', stat: 'eats', goal: [3, 5, 8], reward: [60, 90, 130] },
  { id: 'cut', text: 'Coupe {n} serpents', stat: 'cuts', goal: [4, 8, 12], reward: [60, 90, 130] },
  { id: 'wave', text: 'Atteins la vague {n}', stat: 'bestWave', max: true, goal: [3, 5, 7], reward: [60, 100, 150] },
  { id: 'bonus', text: 'Ramasse {n} bonus', stat: 'pickups', goal: [5, 10, 15], reward: [50, 80, 110] },
  { id: 'length', text: 'Atteins {n} de longueur', stat: 'maxLen', max: true, goal: [80, 120, 160], reward: [60, 100, 140] },
  { id: 'games', text: 'Joue {n} parties', stat: 'games', goal: [2, 3, 5], reward: [40, 60, 90] },
];

const LEVEL_COINS = 50; // pièces offertes à chaque niveau gagné

function xpForLevel(level) { return 100 + (level - 1) * 50; } // XP pour passer du niveau level au suivant

function newProfile(code) {
  return {
    v: 1, code, coins: 0, xp: 0, level: 1,
    owned: { classic: true }, // skins et variantes possédés : 'dragon', 'dragon:ice'…
    equip: { skin: 'classic', variant: '' },
    up: { start: 0, bonus: 0, magnet: 0 },
    adv: {}, // Aventure : étoiles par niveau { f1: 3, … }
    day: '', missions: [], // missions du jour : { id, tier, progress, done }
    stats: { games: 0, eats: 0, cuts: 0, pickups: 0, bestWave: 0, maxLen: 0, bestScore: 0, bestCombo: 0 },
    name: '', // pseudo (classement, multijoueur)
    daily: { last: '', streak: 0 }, // récompense quotidienne
  };
}

// ---------- Pseudo ----------
// Lettres (accents compris), chiffres, espace, - et _ ; 2 à 16 caractères.
function cleanName(name) {
  const n = String(name || '').normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return n.length >= 2 ? n : '';
}
function rename(p, name) {
  const n = cleanName(name);
  if (!n) return { ok: false, error: 'Pseudo invalide (2 à 16 lettres ou chiffres)' };
  p.name = n;
  return { ok: true };
}
const displayName = (p) => p.name || `Joueur ${p.code.split('-')[1].slice(0, 4)}`;

// ---------- Récompense quotidienne ----------
// Une par jour ; jouer des jours d'affilée fait monter la récompense (cycle de 7 jours).
const DAILY_REWARDS = [50, 70, 90, 110, 140, 170, 250];
function prevDay(day) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function dailyInfo(p, today = dayKey()) {
  const d = p.daily || { last: '', streak: 0 };
  const available = d.last !== today;
  const streak = available ? (d.last === prevDay(today) ? d.streak + 1 : 1) : d.streak;
  const day = ((streak - 1) % DAILY_REWARDS.length) + 1;
  return { available, streak, day, reward: DAILY_REWARDS[day - 1], rewards: DAILY_REWARDS };
}
function claimDaily(p, today = dayKey()) {
  const info = dailyInfo(p, today);
  if (!info.available) return { ok: false, error: 'Déjà récupérée aujourd’hui' };
  p.daily = { last: today, streak: info.streak };
  p.coins += info.reward;
  return { ok: true, amount: info.reward, day: info.day };
}

// Petit générateur déterministe : mêmes missions pour un joueur donné un jour donné
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function dayKey(date = new Date()) { return date.toISOString().slice(0, 10); } // jour UTC

function refreshMissions(p, today = dayKey()) {
  if (p.day === today && p.missions.length) return p;
  let h = hash(p.code + today);
  const pool = MISSIONS.map((m) => m.id);
  const picks = [];
  while (picks.length < 3 && pool.length) {
    const i = h % pool.length;
    picks.push(pool.splice(i, 1)[0]);
    h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
  }
  p.day = today;
  p.missions = picks.map((id, i) => ({ id, tier: (hash(id + today + p.code) + i) % 3, progress: 0, done: false }));
  return p;
}

function missionInfo(m) {
  const def = MISSIONS.find((d) => d.id === m.id);
  const goal = def.goal[m.tier];
  return { ...m, text: def.text.replace('{n}', goal), goal, reward: def.reward[m.tier] };
}

// Pièces et XP gagnés pour une partie, d'après ce qui s'y est passé (calculé par le serveur)
const MAX_GAME_COINS = 5000; // plafond de pièces gagnées en une partie (hors niveaux et missions)

// Statistiques d'une partie : nombres finis, positifs, raisonnables
function cleanStats(st) {
  const n = (v, max) => (Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), max) : 0);
  return {
    ...st,
    eats: n(st.eats, 1e5), cuts: n(st.cuts, 1e5), pickups: n(st.pickups, 1e5), coins: n(st.coins, 1e5),
    bestWave: n(st.bestWave, 1000), maxLen: n(st.maxLen, 1e9), maxCombo: n(st.maxCombo, 1e4), score: n(st.score, 1e15),
    win: n(st.win, 1),
    // Aventure : niveau réussi et étoiles (1 à 3), calculés par le serveur de jeu
    adv: st.adv && ADV.LEVEL[st.adv.id] ? { id: st.adv.id, stars: Math.max(1, Math.min(3, n(st.adv.stars, 3))) } : null,
    rpg: st.rpg ? cleanRpg(st.rpg, n) : null,
  };
}

// RPG : ce qu'une partie a rapporté au héros (borné : XP, or, monstres battus, objets trouvés)
function cleanRpg(r, n) {
  const kills = {};
  for (const [id, v] of Object.entries((r && r.kills) || {})) if (RPG.MONSTERS[id]) kills[id] = n(v, 500);
  const items = (Array.isArray(r.items) ? r.items : []).slice(0, 20).map(RPG.cleanItem).filter(Boolean);
  return { xp: n(r.xp, 50000), gold: n(r.gold, 20000), kills, items };
}

// ---------- RPG : le héros ----------

function heroOf(p) {
  if (!p.rpg) p.rpg = RPG.newHero();
  return p.rpg;
}

// Crédite au héros une partie RPG : XP (niveaux), or, objets, quêtes (et zones qu'elles ouvrent)
function rpgCredit(p, r, rng = Math.random) {
  const h = heroOf(p);
  const out = { xp: r.xp, gold: r.gold, levels: 0, items: [], quests: [], zones: [] };
  const take = (it) => {
    if (h.bag.length < RPG.BAG_MAX) { h.bag.push(it); out.items.push(it); }
    else { const g = RPG.itemPrice(it); h.gold += g; out.gold += g; } // sac plein : vendu
  };
  h.gold += r.gold;
  out.levels += RPG.addXp(h, r.xp);
  for (const it of r.items) take({ ...it, id: Math.floor(rng() * 36 ** 6).toString(36).padStart(6, '0') });
  // Quêtes des zones ouvertes : les monstres battus les font avancer
  for (const q of RPG.QUESTS) {
    if (h.q[q.id] === 'done' || !h.zones.includes(q.zone)) continue;
    const got = (h.q[q.id] || 0) + (r.kills[q.target] || 0);
    if (got < q.n) { if (r.kills[q.target]) h.q[q.id] = got; continue; }
    h.q[q.id] = 'done';
    h.gold += q.gold; out.gold += q.gold;
    out.xp += q.xp; out.levels += RPG.addXp(h, q.xp);
    const z = RPG.ZONE[q.zone];
    take(RPG.makeItem(z.lvl[1], q.item, rng));
    out.quests.push(q.name);
    for (const nz of RPG.ZONES) if (nz.need === q.id && !h.zones.includes(nz.id)) { h.zones.push(nz.id); out.zones.push(nz.name); }
  }
  return out;
}

// Village : répartir un point, équiper, ranger, vendre
function rpgStat(p, stat) {
  const h = heroOf(p);
  if (!RPG.STATS[stat]) return { ok: false, error: 'Caractéristique inconnue' };
  if (h.pts <= 0) return { ok: false, error: 'Plus de points à répartir' };
  h.pts--; h.st[stat]++;
  return { ok: true };
}
function rpgEquip(p, id) {
  const h = heroOf(p);
  const i = h.bag.findIndex((it) => it.id === id);
  if (i < 0) return { ok: false, error: 'Objet introuvable' };
  const it = h.bag[i];
  if (it.lvl > h.lvl + 2) return { ok: false, error: `Il faut être niveau ${it.lvl - 2}` };
  h.bag.splice(i, 1);
  if (h.gear[it.slot]) h.bag.push(h.gear[it.slot]); // l'ancien retourne dans le sac
  h.gear[it.slot] = it;
  return { ok: true };
}
function rpgUnequip(p, slot) {
  const h = heroOf(p);
  if (!RPG.SLOTS.includes(slot) || !h.gear[slot]) return { ok: false, error: 'Rien à enlever' };
  if (h.bag.length >= RPG.BAG_MAX) return { ok: false, error: 'Ton sac est plein' };
  h.bag.push(h.gear[slot]); h.gear[slot] = null;
  return { ok: true };
}
function rpgSell(p, id) {
  const h = heroOf(p);
  const i = h.bag.findIndex((it) => it.id === id);
  if (i < 0) return { ok: false, error: 'Objet introuvable' };
  h.gold += RPG.itemPrice(h.bag[i]);
  h.bag.splice(i, 1);
  return { ok: true };
}

function rewardsFor(st) {
  st = cleanStats(st);
  // La longueur rapporte de moins en moins (elle grandit vite au fil des vagues) : 40 → 12, 1000 → 56, 100 000 → 135
  const length = 12 * Math.log2(1 + st.maxLen / 40);
  const coins = Math.min(MAX_GAME_COINS, Math.max(0, Math.floor(
    5 + st.bestWave * 8 + st.eats * 6 + st.cuts * 3 + st.pickups * 2 + length
      + Math.max(0, st.maxCombo - 1) * 5 // bonus de combo
      + Math.min(200, st.coins) // Pluie de pièces : chaque pièce ramassée en est une vraie
      + st.win * 150, // victoire dans un mode coopératif
  )));
  return { coins, xp: Math.floor(coins * 1.5) };
}

// Crédite une partie : pièces, XP (et niveaux), statistiques, missions. Renvoie le résumé.
function credit(p, st, today = dayKey()) {
  st = cleanStats(st);
  refreshMissions(p, today);
  const r = rewardsFor(st);
  r.coins = Math.floor(r.coins * (1 + upTotal(p, 'coins'))); // Pièces en plus
  r.xp = Math.floor(r.xp * (1 + upTotal(p, 'xp'))); // XP en plus
  const prev = p.stats;
  // Records battus (pour l'écran de fin de partie) ; une première partie ne compte pas comme record
  const records = prev.games ? [
    (st.score || 0) > (prev.bestScore || 0) && 'score',
    st.bestWave > prev.bestWave && 'wave',
    st.maxLen > prev.maxLen && 'length',
    (st.maxCombo || 0) > (prev.bestCombo || 0) && (st.maxCombo || 0) > 1 && 'combo',
  ].filter(Boolean) : [];
  const out = { coins: r.coins, xp: r.xp, levels: 0, missions: [], records, game: { ...st }, startXp: p.xp, startLevel: p.level };
  p.coins += r.coins;
  p.xp += r.xp;
  while (p.xp >= xpForLevel(p.level) && out.levels < 100) {
    p.xp -= xpForLevel(p.level);
    p.level++;
    p.coins += LEVEL_COINS;
    out.levels++;
    out.coins += LEVEL_COINS;
  }
  const s = p.stats;
  s.games++;
  s.eats += st.eats; s.cuts += st.cuts; s.pickups += st.pickups;
  s.bestWave = Math.max(s.bestWave, st.bestWave);
  s.maxLen = Math.max(s.maxLen, st.maxLen);
  s.bestScore = Math.max(s.bestScore || 0, st.score || 0);
  s.bestCombo = Math.max(s.bestCombo || 0, st.maxCombo || 0);
  const day = { ...st, games: 1 };
  for (const m of p.missions) {
    if (m.done) continue;
    const def = MISSIONS.find((d) => d.id === m.id);
    const v = day[def.stat] || 0;
    m.progress = def.max ? Math.max(m.progress, v) : m.progress + v;
    const info = missionInfo(m);
    if (m.progress >= info.goal) {
      m.progress = info.goal;
      m.done = true;
      p.coins += info.reward;
      out.coins += info.reward;
      out.missions.push({ text: info.text, reward: info.reward });
    }
  }
  // Aventure : récompense à la première réussite, et pour chaque nouvelle étoile
  if (st.adv) {
    const def = ADV.LEVEL[st.adv.id];
    p.adv = p.adv || {};
    const prev = p.adv[st.adv.id] || 0;
    if (st.adv.stars > prev) {
      const coins = (prev ? 0 : def.reward) + (st.adv.stars - prev) * ADV.STAR_COINS;
      p.adv[st.adv.id] = st.adv.stars;
      p.coins += coins;
      out.coins += coins;
      out.adv = { id: st.adv.id, stars: st.adv.stars, prev, coins };
    } else out.adv = { id: st.adv.id, stars: st.adv.stars, prev, coins: 0 };
  }
  if (st.rpg && (st.rpg.xp || st.rpg.gold || st.rpg.items.length || Object.keys(st.rpg.kills).length)) out.rpg = rpgCredit(p, st.rpg);
  return out;
}

// ---------- Boutique ----------

function itemPrice(item) {
  const [skin, variant] = item.split(':');
  const def = CATALOG.skins[skin];
  if (!def) return null;
  if (!variant) return def.price;
  const v = def.variants.find((x) => x.id === variant);
  return v ? v.price : null;
}

function buy(p, item) {
  const price = itemPrice(item);
  if (price === null) return { ok: false, error: 'Article inconnu' };
  if (p.owned[item]) return { ok: false, error: 'Déjà possédé' };
  const [skin, variant] = item.split(':');
  if (variant && !p.owned[skin]) return { ok: false, error: `Il faut d'abord le skin ${CATALOG.skins[skin].name}` };
  if (p.coins < price) return { ok: false, error: 'Pas assez de pièces' };
  p.coins -= price;
  p.owned[item] = true;
  equip(p, skin, variant || '');
  return { ok: true };
}

function upgrade(p, id) {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) return { ok: false, error: 'Amélioration inconnue' };
  const lvl = p.up[id] || 0;
  if (lvl >= def.max) return { ok: false, error: 'Niveau maximum atteint' };
  const cost = def.cost[lvl];
  if (p.coins < cost) return { ok: false, error: 'Pas assez de pièces' };
  p.coins -= cost;
  p.up[id] = lvl + 1;
  return { ok: true };
}

function equip(p, skin, variant = '') {
  if (!p.owned[skin]) return { ok: false, error: 'Skin non débloqué' };
  if (variant && !p.owned[`${skin}:${variant}`]) return { ok: false, error: 'Variante non débloquée' };
  p.equip = { skin, variant: variant || '' };
  return { ok: true };
}

// Code cadeau (ex. pièces de test) : montant validé par le serveur, utilisable une fois par profil
function redeem(p, gift, amount) {
  if (!gift || !(amount > 0)) return { ok: false, error: 'Code cadeau invalide' };
  p.redeemed = p.redeemed || {};
  if (p.redeemed[gift]) return { ok: false, error: 'Code cadeau déjà utilisé sur ce profil' };
  p.redeemed[gift] = true;
  p.coins += amount;
  return { ok: true, amount };
}
// Liste des codes cadeaux : variable d'environnement GIFT_CODES = {"CODE": montant}
function giftAmount(giftCodes, gift) {
  try {
    const list = typeof giftCodes === 'string' ? JSON.parse(giftCodes) : giftCodes || {};
    const key = String(gift || '').trim().toUpperCase();
    return Number(list[key]) || 0;
  } catch { return 0; }
}

// ---------- Modération ----------
// Un profil banni ne peut plus jouer avec sa progression, ni acheter, ni entrer au classement.
function ban(p, reason) {
  p.banned = { at: new Date().toISOString(), reason: String(reason || '').slice(0, 120) };
  return { ok: true };
}
function unban(p) { delete p.banned; return { ok: true }; }
function resetName(p) { p.name = ''; return { ok: true }; }

// Ce que le serveur de jeu applique au serpent du joueur
// Total d'une amélioration (niveau × effet par niveau)
function upTotal(p, id) {
  const def = UPGRADES.find((u) => u.id === id);
  return Math.round(((p.up || {})[id] || 0) * def.per * 1000) / 1000;
}

// Effets en jeu des améliorations
function perksOf(p) {
  const t = (id) => upTotal(p, id);
  return {
    startMass: t('start'), bonusDur: 1 + t('bonus'), magnetR: 1 + t('magnet'),
    speed: t('speed'), turbo: t('turbo'), respawn: t('respawn'), ghost: t('ghost'), lives: t('lives'),
    luck: t('luck'), rerolls: t('reroll'), choices: t('choice'),
  };
}

// Skin réellement autorisé (on ne joue qu'avec ce qu'on possède)
function allowedSkin(p, skin, variant) {
  if (!p) return { skin: skin === 'classic' ? 'classic' : 'classic', variant: '' };
  if (!p.owned[skin]) return { skin: 'classic', variant: '' };
  if (variant && !p.owned[`${skin}:${variant}`]) return { skin, variant: '' };
  return { skin, variant: variant || '' };
}

// Index de variante (0 = aucune) pour l'envoyer en petit dans les instantanés
function variantIndex(skin, variant) {
  const def = CATALOG.skins[skin];
  if (!def || !variant) return 0;
  return def.variants.findIndex((v) => v.id === variant) + 1;
}

// Profil tel qu'on l'envoie au client (missions détaillées, niveau suivant)
// Aventure : ce niveau est-il débloqué pour ce profil ?
function levelUnlocked(p, id) { return ADV.levelUnlocked(p && p.adv, id); }

function publicView(p, today = dayKey()) {
  refreshMissions(p, today);
  return {
    code: p.code, coins: p.coins, xp: p.xp, level: p.level, next: xpForLevel(p.level),
    owned: p.owned, equip: p.equip, up: p.up, stats: p.stats,
    missions: p.missions.map(missionInfo),
    name: p.name || '', displayName: displayName(p), daily: dailyInfo(p, today), google: !!p.google,
    banned: !!p.banned, adv: p.adv || {}, rpg: p.rpg || RPG.newHero(),
  };
}

// Code joueur : un mot + 6 caractères faciles à lire (pas de 0/O ni 1/I)
const WORDS = ['DRAGON', 'ROBOT', 'COBRA', 'VIPERE', 'PYTHON', 'MAMBA', 'BOA', 'NAJA', 'KRAIT', 'TAIPAN'];
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Relie un profil à un compte Google (sub = identifiant anonyme du compte). Un profil déjà relié à un
// autre compte, ou relié avant qu'on retienne le compte, ne change pas de main (owner : c'est le compte
// qui pointe déjà vers ce profil, on retient alors simplement son identifiant).
function linkGoogle(p, sub, owner = false) {
  if (!sub) return { ok: false, error: 'Compte inconnu' };
  if (p.gsub ? p.gsub !== sub : p.google && !owner) return { ok: false, error: 'Profil déjà relié à un autre compte' };
  if (p.google && p.gsub === sub) return { ok: true, changed: false };
  p.google = true; p.gsub = sub;
  return { ok: true, changed: true };
}

function newCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += CHARS[Math.floor(rand() * CHARS.length)];
  return `${WORDS[Math.floor(rand() * WORDS.length)]}-${s}`;
}
function cleanCode(code) {
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
  return /^[A-Z]{3,8}-[A-Z0-9]{6}$/.test(c) ? c : null;
}

module.exports = {
  CATALOG, UPGRADES, MISSIONS, SKIN_ORDER, LEVEL_COINS,
  newProfile, xpForLevel, rewardsFor, credit, refreshMissions, missionInfo, dayKey,
  buy, upgrade, equip, redeem, upTotal, levelUnlocked, ban, unban, resetName, giftAmount, rename, cleanName, displayName, dailyInfo, claimDaily, DAILY_REWARDS, perksOf, allowedSkin, variantIndex, itemPrice, publicView, newCode, cleanCode, linkGoogle, heroOf, rpgCredit, rpgStat, rpgEquip, rpgUnequip, rpgSell,
};
