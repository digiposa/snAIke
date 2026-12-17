'use strict';

// Mode Aventure : des chapitres de niveaux courts, chacun avec un objectif, 3 étoiles à gagner
// et un boss à la fin. Partagé entre le serveur (règles, récompenses) et le client (carte).
//
// kind : length (atteindre une longueur), eat (manger N serpents), coins (ramasser N pièces),
//        egg (protéger l'œuf N vagues), survive (tenir N secondes), boss (vaincre le boss).
// Étoiles : 1 = objectif réussi, 2 = sans perdre de vie, 3 = défi bonus (s3).
//   s3 : { t: secondes } (finir en moins de…) ou { len: n } (finir avec au moins n de long).
// Règles d'un chapitre (mods) : quicksand (n zones de sables mouvants qui ralentissent),
//   wind (tempêtes de sable qui poussent tout le monde), ice (sol glissant : on tourne moins vite),
//   blizzard (tout le monde ralentit par moments). wave0 : vagues de départ (difficulté du chapitre).
// Boss : burrow (s'enfouit puis resurgit près d'un joueur), frost (traînée gelée qui ralentit).

const CHAPTERS = [
  {
    id: 'forest', name: 'La Forêt', icon: 'i-snake', color: '#5ff0b5', theme: 'forest', // theme : texture du sol (client/terrain.js)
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
  {
    id: 'desert', name: 'Le Désert', icon: 'i-flame', color: '#ffc23d', theme: 'desert',
    intro: 'Sables mouvants, tempêtes… et sous les dunes, quelque chose de très long qui rôde.',
    levels: [
      { id: 'd1', name: 'Dunes brûlantes', kind: 'coins', n: 40, mods: { quicksand: 5 }, wave0: 3, s3: { t: 120 }, reward: 150,
        text: 'Ramasse 40 pièces. Évite les sables mouvants : ils te ralentissent !' },
      { id: 'd2', name: 'Tempête de sable', kind: 'survive', n: 120, mods: { wind: true }, wave0: 3, s3: { len: 450 }, reward: 170,
        text: 'Survis 2 minutes. Pendant les tempêtes, le vent pousse tout le monde !' },
      { id: 'd3', name: 'Les Scorpions', kind: 'eat', n: 10, mods: { quicksand: 4, wind: true }, botK: 1.4, wave0: 3, s3: { t: 180 }, reward: 190,
        text: 'Mange 10 serpents dans les dunes. Le vent et le sable compliquent la chasse.' },
      { id: 'd4', name: "L'œuf du phénix", kind: 'egg', n: 4, mods: { wind: true }, wave0: 3, s3: { len: 400 }, reward: 210,
        text: "Protège l'œuf pendant 4 vagues, malgré les tempêtes." },
      { id: 'd5', name: 'Mirage', kind: 'length', n: 500, mods: { quicksand: 6, wind: true }, wave0: 3, s3: { t: 150 }, reward: 230,
        text: 'Atteins 500 de long dans un désert piégé.' },
      { id: 'd6', name: 'Le Ver des sables', kind: 'boss', boss: true, hp: 10, bossName: 'Ver des sables', skin: 'tiger',
        burrow: true, mods: { quicksand: 4 }, wave0: 3, s3: { t: 300 }, reward: 500,
        text: "Il s'enfouit sous le sable et resurgit près de toi : sois prêt à frapper ses points faibles quand il sort !" },
    ],
  },
  {
    id: 'ice', name: 'Les Glaces', icon: 'i-shield', color: '#38d6f5', theme: 'ice',
    intro: 'Un monde gelé où tout glisse. Le Serpent de givre y gèle tout sur son passage.',
    levels: [
      { id: 'i1', name: 'Patinoire', kind: 'length', n: 300, mods: { ice: true }, wave0: 6, s3: { t: 90 }, reward: 200,
        text: 'Atteins 300 de long sur la glace : tu tournes beaucoup moins vite, anticipe !' },
      { id: 'i2', name: 'Blizzard', kind: 'survive', n: 150, mods: { blizzard: true }, wave0: 6, s3: { len: 600 }, reward: 220,
        text: 'Survis 2 min 30. Pendant le blizzard, tout le monde ralentit.' },
      { id: 'i3', name: 'Pêche sur glace', kind: 'coins', n: 50, mods: { ice: true }, wave0: 6, s3: { t: 150 }, reward: 240,
        text: 'Ramasse 50 pièces en glissant sur la glace.' },
      { id: 'i4', name: 'Le nid gelé', kind: 'egg', n: 5, mods: { ice: true, blizzard: true }, wave0: 6, s3: { len: 600 }, reward: 260,
        text: "Protège l'œuf pendant 5 vagues, sur la glace et dans le blizzard." },
      { id: 'i5', name: 'Chasse polaire', kind: 'eat', n: 14, mods: { ice: true }, botK: 1.8, wave0: 6, s3: { t: 200 }, reward: 280,
        text: 'Mange 14 serpents sans perdre le contrôle de ta glissade.' },
      { id: 'i6', name: 'Le Serpent de givre', kind: 'boss', boss: true, hp: 12, bossName: 'Serpent de givre', skin: 'frost',
        frost: true, mods: { ice: true }, wave0: 6, s3: { t: 330 }, reward: 600,
        text: 'Sa traînée gelée ralentit tous ceux qui la touchent. Vise ses points faibles et ne reste pas derrière lui !' },
    ],
  },
  { id: 'volcano', name: 'Le Volcan', icon: 'i-flame', color: '#ff4d5e', soon: true, levels: [] },
];

const LEVELS = CHAPTERS.flatMap((c) => c.levels.map((l, i) => ({ ...l, chapter: c.id, index: i })));
const LEVEL = Object.fromEntries(LEVELS.map((l) => [l.id, l]));
const STAR_COINS = 30; // pièces par nouvelle étoile

// Un niveau est débloqué si le précédent est réussi ; le premier d'un chapitre, si le boss
// du chapitre précédent est vaincu (le tout premier niveau est toujours ouvert)
function levelUnlocked(adv, id) {
  const l = LEVEL[id];
  if (!l) return false;
  const ci = CHAPTERS.findIndex((c) => c.id === l.chapter);
  if (l.index > 0) return (adv && adv[CHAPTERS[ci].levels[l.index - 1].id]) > 0;
  if (ci === 0) return true;
  const prev = CHAPTERS[ci - 1].levels;
  return (adv && adv[prev[prev.length - 1].id]) > 0;
}

// Texte des étoiles d'un niveau
function starTexts(l) {
  const third = l.s3.t ? `En moins de ${l.s3.t >= 120 && l.s3.t % 60 === 0 ? `${l.s3.t / 60} min` : `${l.s3.t} s`}`
    : `Finir avec au moins ${l.s3.len} de long`;
  return ['Réussir le niveau', 'Sans perdre de vie', third];
}

module.exports = { CHAPTERS, LEVELS, LEVEL, STAR_COINS, levelUnlocked, starTexts };
