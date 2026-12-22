'use strict';

// Mode RPG : un héros serpent qui progresse pour de bon (niveau, caractéristiques, équipement, quêtes).
// Partagé entre le serveur (moteur, profil) et le client (village, affichage).
//
// Combat : la longueur sert de points de vie. Une morsure retire des points de vie aux monstres
// (barre de vie, niveau affiché) ; la tête d'un monstre qui te touche te fait perdre de la longueur.
// La nourriture soigne (jusqu'au maximum de points de vie).

const MAX_LEVEL = 30;
const STAT_POINTS = 3; // points à répartir à chaque niveau
const BAG_MAX = 24;
const SLOTS = ['head', 'neck', 'tail'];
const SLOT_NAMES = { head: 'Tête', neck: 'Cou', tail: 'Queue' };
const RARITIES = [
  { id: 'common', name: 'Commun', color: '#c9d1e0', n: 1, k: 1 },
  { id: 'rare', name: 'Rare', color: '#4dabf7', n: 2, k: 1.25 },
  { id: 'epic', name: 'Épique', color: '#b197fc', n: 2, k: 1.6 },
  { id: 'legend', name: 'Légendaire', color: '#ffc23d', n: 3, k: 2 },
];
const STATS = {
  str: { name: 'Force', desc: 'tes morsures font plus mal' },
  vit: { name: 'Vitalité', desc: 'plus de points de vie' },
  agi: { name: 'Agilité', desc: 'plus de vitesse' },
};

// Monstres : niveau (min, max), vie, dégâts, taille (longueur affichée), agressivité, rayon de chasse
const MONSTERS = {
  couleuvre: { name: 'Couleuvre des prés', lvl: [1, 2], hp: 30, dmg: 6, mass: 40, aggr: 0.3, aggro: 320, skin: 'classic', hue: 110 },
  aspic: { name: 'Aspic des champs', lvl: [3, 4], hp: 60, dmg: 10, mass: 70, aggr: 0.75, aggro: 480, skin: 'tiger' },
  orvet: { name: 'Orvet géant', lvl: [5, 5], hp: 260, dmg: 14, mass: 160, aggr: 0.9, aggro: 560, skin: 'shark', elite: true },
  boa: { name: 'Grand Boa des prés', lvl: [6, 6], hp: 900, dmg: 18, mass: 420, aggr: 1, aggro: 700, skin: 'jungle', boss: true },
  vipere: { name: 'Vipère des ronces', lvl: [5, 7], hp: 110, dmg: 14, mass: 90, aggr: 0.6, aggro: 450, skin: 'jungle' },
  mamba: { name: 'Mamba des ombres', lvl: [8, 9], hp: 170, dmg: 20, mass: 130, aggr: 0.85, aggro: 520, skin: 'skeleton' },
  ronce: { name: 'Vieille Ronce', lvl: [10, 10], hp: 600, dmg: 24, mass: 220, aggr: 0.95, aggro: 600, skin: 'frost', elite: true },
  reine: { name: 'Reine des ronces', lvl: [11, 11], hp: 2200, dmg: 30, mass: 600, aggr: 1, aggro: 800, skin: 'jungle', boss: true },
};

// Zones : monstres présents (nombre maintenu), élite et boss (réapparaissent après un moment)
const ZONES = [
  { id: 'prairie', name: 'La Prairie', theme: 'prairie', lvl: [1, 5], mobs: { couleuvre: 9, aspic: 5 }, elite: 'orvet', boss: 'boa',
    text: 'Des couleuvres paisibles… et quelques aspics qui mordent. Le Grand Boa règne au fond des hautes herbes.' },
  { id: 'foret', name: 'La Forêt', theme: 'forest', lvl: [5, 10], mobs: { vipere: 9, mamba: 5 }, elite: 'ronce', boss: 'reine', need: 'q2',
    text: 'Les vipères des ronces et les mambas des ombres gardent le royaume de la Reine des ronces.' },
];
const ZONE = Object.fromEntries(ZONES.map((z) => [z.id, z]));

// Quêtes : battre des monstres d'une espèce. Récompense à la fin (XP, or, un objet) ; une quête de boss ouvre la zone suivante.
const QUESTS = [
  { id: 'q1', zone: 'prairie', name: 'Chasse aux couleuvres', text: 'Bats 8 Couleuvres des prés', target: 'couleuvre', n: 8, xp: 120, gold: 40, item: 'rare' },
  { id: 'q2', zone: 'prairie', name: 'Le Grand Boa', text: 'Bats le Grand Boa des prés', target: 'boa', n: 1, xp: 400, gold: 150, item: 'epic' },
  { id: 'q3', zone: 'foret', name: 'Les vipères des ronces', text: 'Bats 10 Vipères des ronces', target: 'vipere', n: 10, xp: 500, gold: 160, item: 'rare' },
  { id: 'q4', zone: 'foret', name: 'La Reine des ronces', text: 'Bats la Reine des ronces', target: 'reine', n: 1, xp: 1500, gold: 500, item: 'legend' },
];
const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

// Compétences (débloquées par le niveau)
const SKILLS = [
  { id: 'venom', name: 'Morsure venimeuse', lvl: 3, cd: 8, icon: 'i-fang',
    desc: 'Ta prochaine morsure (dans les 3 s) empoisonne : 4 s de dégâts en plus.' },
  { id: 'charge', name: 'Charge', lvl: 6, cd: 10, icon: 'i-dash',
    desc: 'Tu fonces en avant, invulnérable : tes morsures font double dégâts pendant la charge.' },
];

// ---------- Héros ----------

function xpFor(level) { return Math.round(60 * level ** 1.5); }

function newHero() {
  return { lvl: 1, xp: 0, pts: 0, st: { str: 0, vit: 0, agi: 0 }, gear: { head: null, neck: null, tail: null }, bag: [], gold: 0, q: {}, zones: ['prairie'] };
}

function gearBonus(hero) {
  const b = { dmg: 0, hp: 0, spd: 0 };
  for (const slot of SLOTS) {
    const it = hero.gear && hero.gear[slot];
    if (it) for (const k of Object.keys(b)) b[k] += it.st[k] || 0;
  }
  return b;
}

// Ce que le héros vaut en jeu (points de vie, dégâts, vitesse)
function heroStats(hero) {
  const h = hero || newHero(), g = gearBonus(h), lv = h.lvl;
  return {
    lvl: lv,
    maxHp: Math.round(60 + 12 * (lv - 1) + 10 * h.st.vit + g.hp),
    dmg: Math.round(12 + 3 * (lv - 1) + 5 * h.st.str + g.dmg),
    spd: Math.min(0.6, 0.02 * h.st.agi + g.spd / 100),
  };
}

// Gagne de l'XP : niveaux et points de caractéristiques
function addXp(hero, xp) {
  let ups = 0;
  hero.xp += Math.max(0, Math.floor(xp));
  while (hero.lvl < MAX_LEVEL && hero.xp >= xpFor(hero.lvl)) {
    hero.xp -= xpFor(hero.lvl);
    hero.lvl++;
    hero.pts += STAT_POINTS;
    ups++;
  }
  if (hero.lvl >= MAX_LEVEL) hero.xp = 0;
  return ups;
}

// ---------- Monstres ----------

function monsterAt(id, level) {
  const d = MONSTERS[id];
  const lvl = Math.max(d.lvl[0], Math.min(d.lvl[1], level));
  const k = 1 + 0.25 * (lvl - d.lvl[0]);
  return {
    id, lvl, name: d.name, elite: !!d.elite, boss: !!d.boss,
    hp: Math.round(d.hp * k), dmg: Math.round(d.dmg * (1 + 0.15 * (lvl - d.lvl[0]))),
    mass: d.mass, aggr: d.aggr, aggro: d.aggro, skin: d.skin, hue: d.hue,
    xp: Math.round(10 * lvl * (d.boss ? 15 : d.elite ? 4 : 1)), gold: Math.round(2 * lvl * (d.boss ? 10 : d.elite ? 4 : 1)),
  };
}

// ---------- Objets ----------

const ITEM_NAMES = {
  head: ['Couronne', 'Casque', 'Diadème'],
  neck: ['Collier', 'Amulette', 'Pendentif'],
  tail: ['Anneau', 'Grelot', 'Bague de queue'],
};
const STAT_SUFFIX = { dmg: 'des crocs', hp: "de l'écaille", spd: 'du vent' };

// Valeur d'une caractéristique d'objet selon son niveau et sa rareté
function statRoll(stat, lvl, k, rng) {
  const base = stat === 'dmg' ? 2 + lvl * 0.9 : stat === 'hp' ? 8 + lvl * 4 : 2 + lvl * 0.4; // spd : en %
  return Math.max(1, Math.round(base * k * (0.8 + rng() * 0.4)));
}
// Plafond accepté par le serveur (contre les objets trafiqués)
function statCap(stat, lvl) { return Math.ceil((stat === 'dmg' ? 2 + lvl * 0.9 : stat === 'hp' ? 8 + lvl * 4 : 2 + lvl * 0.4) * 2 * 1.2) + 1; }

function makeItem(lvl, rarity, rng = Math.random) {
  const R = RARITIES.find((r) => r.id === rarity) || RARITIES[0];
  const slot = SLOTS[Math.floor(rng() * SLOTS.length)];
  const keys = ['dmg', 'hp', 'spd'];
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  const st = {};
  for (const k of keys.slice(0, R.n)) st[k] = statRoll(k, lvl, R.k, rng);
  const names = ITEM_NAMES[slot];
  const id = Math.floor(rng() * 36 ** 6).toString(36).padStart(6, '0');
  return { id, slot, rar: R.id, lvl, name: `${names[Math.floor(rng() * names.length)]} ${STAT_SUFFIX[keys[0]]}`, st };
}

// Rareté d'un butin : les élites et les boss donnent mieux
function lootRarity(mon, rng) {
  const r = rng();
  if (mon.boss) return r < 0.25 ? 'legend' : 'epic';
  if (mon.elite) return r < 0.1 ? 'legend' : r < 0.45 ? 'epic' : 'rare';
  return r < 0.02 ? 'epic' : r < 0.2 ? 'rare' : 'common';
}
// Chance qu'un monstre lâche un objet
function lootChance(mon) { return mon.boss ? 1 : mon.elite ? 0.7 : 0.12; }

// Objet valide (envoyé par une partie) : emplacement, rareté et valeurs plausibles
function cleanItem(it) {
  if (!it || typeof it !== 'object' || !SLOTS.includes(it.slot) || !RARITIES.some((r) => r.id === it.rar)) return null;
  const lvl = Math.max(1, Math.min(MAX_LEVEL + 5, Math.floor(Number(it.lvl) || 1)));
  const st = {};
  for (const k of ['dmg', 'hp', 'spd']) {
    const v = Math.floor(Number(it.st && it.st[k]) || 0);
    if (v > 0) st[k] = Math.min(v, statCap(k, lvl));
  }
  if (!Object.keys(st).length) return null;
  return { id: String(it.id || '').replace(/[^a-z0-9]/g, '').slice(0, 8) || '0', slot: it.slot, rar: it.rar, lvl, name: String(it.name || 'Objet').slice(0, 40), st };
}
function itemPrice(it) { return Math.max(1, Math.round(Object.values(it.st).reduce((a, b) => a + b, 0) * (1 + RARITIES.findIndex((r) => r.id === it.rar)))); }

// Zone ouverte pour ce héros ?
function zoneOpen(hero, id) { return !!ZONE[id] && !!hero && (hero.zones || []).includes(id); }

module.exports = {
  MAX_LEVEL, STAT_POINTS, BAG_MAX, SLOTS, SLOT_NAMES, RARITIES, STATS, MONSTERS, ZONES, ZONE, QUESTS, QUEST, SKILLS,
  xpFor, newHero, heroStats, gearBonus, addXp, monsterAt, makeItem, lootRarity, lootChance, cleanItem, itemPrice, zoneOpen,
};
