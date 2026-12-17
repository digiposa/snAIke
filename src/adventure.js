'use strict';

// Mode Aventure : des chapitres de niveaux courts, chacun avec un objectif, 3 étoiles à gagner
// et un boss à la fin. Partagé entre le serveur (règles, récompenses) et le client (carte).
//
// kind : length (atteindre une longueur), eat (manger N serpents), coins (ramasser N pièces),
//        egg (protéger l'œuf N vagues), survive (tenir N secondes), boss (vaincre le boss).
// Étoiles : 1 = objectif réussi, 2 = sans perdre de vie, 3 = défi bonus (s3).
//   s3 : { t: secondes } (finir en moins de…) ou { len: n } (finir avec au moins n de long).

const CHAPTERS = [
  {
    id: 'forest', name: 'La Forêt', icon: 'i-snake', color: '#5ff0b5',
    intro: 'Une forêt paisible… jusqu’à ce que la Reine des ronces réveille ses serpents.',
    levels: [
      { id: 'f1', name: 'Premiers pas', kind: 'length', n: 150, s3: { t: 60 }, reward: 100,
        text: 'Atteins 150 de long en mangeant la nourriture et les petits serpents.' },
      { id: 'f2', name: 'Chasse au Python', kind: 'eat', n: 8, s3: { t: 150 }, reward: 120,
        text: 'Mange 8 serpents. Fonce sur les plus petits (chiffre vert).' },
      { id: 'f3', name: 'Pluie d’or', kind: 'coins', n: 40, s3: { t: 120 }, reward: 140,
        text: 'Ramasse 40 pièces avant que les serpents ne les mangent.' },
      { id: 'f4', name: 'Le nid', kind: 'egg', n: 3, s3: { len: 250 }, reward: 160,
        text: "Protège l'œuf au centre pendant 3 vagues." },
      { id: 'f5', name: 'Tenir bon', kind: 'survive', n: 120, s3: { len: 400 }, reward: 180,
        text: 'Survis 2 minutes : les ennemis arrivent de plus en plus forts.' },
      { id: 'f6', name: 'La Reine des ronces', kind: 'boss', boss: true, hp: 8, bossName: 'Reine des ronces',
        skin: 'jungle', s3: { t: 240 }, reward: 400,
        text: 'Vise ses points faibles dorés. Attention : elle appelle ses serpents dès le début !' },
    ],
  },
  { id: 'desert', name: 'Le Désert', icon: 'i-flame', color: '#ffc23d', soon: true, levels: [] },
  { id: 'ice', name: 'Les Glaces', icon: 'i-shield', color: '#38d6f5', soon: true, levels: [] },
];

const LEVELS = CHAPTERS.flatMap((c) => c.levels.map((l, i) => ({ ...l, chapter: c.id, index: i })));
const LEVEL = Object.fromEntries(LEVELS.map((l) => [l.id, l]));
const STAR_COINS = 30; // pièces par nouvelle étoile

// Un niveau est débloqué si c'est le premier d'un chapitre ouvert, ou si le précédent est réussi
function levelUnlocked(adv, id) {
  const l = LEVEL[id];
  if (!l) return false;
  if (l.index === 0) return true;
  const ch = CHAPTERS.find((c) => c.id === l.chapter);
  return (adv && adv[ch.levels[l.index - 1].id]) > 0;
}

// Texte des étoiles d'un niveau
function starTexts(l) {
  const third = l.s3.t ? `En moins de ${l.s3.t >= 120 && l.s3.t % 60 === 0 ? `${l.s3.t / 60} min` : `${l.s3.t} s`}`
    : `Finir avec au moins ${l.s3.len} de long`;
  return ['Réussir le niveau', 'Sans perdre de vie', third];
}

module.exports = { CHAPTERS, LEVELS, LEVEL, STAR_COINS, levelUnlocked, starTexts };
