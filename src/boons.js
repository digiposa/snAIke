'use strict';

// Pouvoirs du mode rogue-like : entre deux vagues, chaque joueur en choisit 1 parmi 3.
// Ils s'additionnent jusqu'à la fin de la partie, puis tout repart de zéro.
// Ce fichier ne contient que le catalogue (partagé avec le client) ; les effets sont dans game.js.

const RARITY = {
  common: { name: 'Commun', weight: 60, color: '#9fb3d1' },
  rare: { name: 'Rare', weight: 30, color: '#38d6f5' },
  legendary: { name: 'Légendaire', weight: 10, color: '#ffc23d' },
};

// max : niveau maximal ; desc(n) : effet au niveau n ; multi : seulement à plusieurs
const BOONS = [
  { id: 'jaw', name: "Mâchoire d'acier", icon: 'i-fang', rarity: 'common', max: 3,
    desc: (n) => `Tu coupes les serpents jusqu'à ${15 * n} % plus gros que toi` },
  { id: 'magnet', name: 'Aimant permanent', icon: 'i-magnet', rarity: 'common', max: 3,
    desc: (n) => `Attire la nourriture autour de toi en permanence (rayon ${110 * n})` },
  { id: 'speed', name: 'Écailles lisses', icon: 'i-bolt', rarity: 'common', max: 3,
    desc: (n) => `+${8 * n} % de vitesse` },
  { id: 'glutton', name: 'Gourmand', icon: 'i-snake', rarity: 'common', max: 3,
    desc: (n) => `La nourriture te fait grandir de +${25 * n} %` },
  { id: 'combo', name: 'Combo infini', icon: 'i-flame', rarity: 'common', max: 2,
    desc: (n) => `Tu as ${4 + 1.5 * n} s au lieu de 4 pour enchaîner les combos`.replace('.', ',') },
  { id: 'treasure', name: 'Chercheur d’or', icon: 'i-coin', rarity: 'common', max: 2,
    desc: (n) => `Chaque serpent mangé laisse ${3 * n} vraies pièces` },
  { id: 'thorns', name: 'Queue épineuse', icon: 'i-thorn', rarity: 'common', max: 2,
    desc: (n) => `Un bot qui te coupe perd ${15 * n} % de sa longueur` },
  { id: 'regen', name: 'Régénération', icon: 'i-spark', rarity: 'common', max: 3,
    desc: (n) => `Tu grandis tout seul de ${2 * n} par seconde` },
  { id: 'reflex', name: 'Réflexe', icon: 'i-dash', rarity: 'rare', max: 2,
    desc: (n) => `Quand un plus gros va te manger, tu esquives par un Dash (recharge ${n > 1 ? 12 : 20} s)` },
  { id: 'vampire', name: 'Vampire', icon: 'i-heart', rarity: 'rare', max: 2,
    desc: (n) => `Chaque serpent mangé a ${8 * n} % de chances de rendre une vie` },
  { id: 'collector', name: 'Collectionneur', icon: 'i-star', rarity: 'rare', max: 2,
    desc: (n) => `Les bonus durent ${40 * n} % plus longtemps` },
  { id: 'guard', name: 'Garde du corps', icon: 'i-shield', rarity: 'rare', max: 1, multi: true,
    desc: () => 'Tes coéquipiers proches de toi ne peuvent pas être coupés' },
  { id: 'explode', name: 'Explosion', icon: 'i-bomb', rarity: 'legendary', max: 1,
    desc: () => 'Quand tu meurs, tu exploses et tu coupes tout autour de toi' },
  { id: 'titan', name: 'Titan', icon: 'i-giant', rarity: 'legendary', max: 2,
    desc: (n) => `Ta taille compte ${n > 1 ? '1,3' : '1,15'} fois pour savoir qui mange qui` },
];
const BY_ID = Object.fromEntries(BOONS.map((b) => [b.id, b]));

// Tire 3 pouvoirs différents (pas ceux déjà au maximum). legendary : au moins un légendaire si possible.
// luck (amélioration Chance, 0 à 5) : rares et légendaires plus fréquents
function drawOffer(owned, rng, { multi = false, legendary = false, count = 3, luck = 0 } = {}) {
  const weight = (b) => RARITY[b.rarity].weight * (b.rarity === 'rare' ? 1 + 0.25 * luck : b.rarity === 'legendary' ? 1 + 0.5 * luck : 1);
  const pool = BOONS.filter((b) => (owned[b.id] || 0) < b.max && (multi || !b.multi));
  const out = [];
  if (legendary) {
    const leg = pool.filter((b) => b.rarity === 'legendary');
    if (leg.length) out.push(leg[Math.floor(rng() * leg.length)]);
  }
  while (out.length < count) {
    const left = pool.filter((b) => !out.includes(b));
    if (!left.length) break;
    const total = left.reduce((s, b) => s + weight(b), 0);
    let x = rng() * total;
    let pick = left[left.length - 1];
    for (const b of left) { x -= weight(b); if (x <= 0) { pick = b; break; } }
    out.push(pick);
  }
  return out.map((b) => b.id);
}

module.exports = { BOONS, BY_ID, RARITY, drawOffer };
