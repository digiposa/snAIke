'use strict';

// Modes de jeu (choisis par l'hôte dans le salon multijoueur). Partagé entre le serveur et le client.
// Les modes coopératifs sont des prototypes à tester : on gardera ceux qui valent la peine.

const MODES = [
  { id: 'classic', name: 'Classique', icon: 'i-snake',
    desc: '10 manches puis un boss final. À chaque manche, grossis en mangeant les petits, puis dévore les champions !' },
  { id: 'endless', name: 'Infini', icon: 'i-star',
    desc: 'Les manches ne s’arrêtent jamais et les champions grossissent toujours : jusqu’où irez-vous ?' },
  { id: 'tether', name: 'Attelage', icon: 'i-link',
    desc: 'Un rayon relie vos têtes : tout serpent qui le traverse est coupé net. Restez proches, sinon le lien casse !' },
  { id: 'egg', name: "Défends l'œuf", icon: 'i-egg',
    desc: "Les ennemis foncent sur l'œuf de dragon au centre. Protégez-le pendant 5 vagues pour qu'il éclose. Vous réapparaissez toujours : seul l'œuf compte !" },
  { id: 'raid', name: 'Raid du Titan', icon: 'i-trophy',
    desc: "Un serpent titanesque au corps blindé. Esquivez sa charge : étourdi, il ouvre ses points faibles dorés. Frappez vite !" },
  { id: 'roles', name: 'Gardien et Éclaireur', icon: 'i-shield',
    desc: "Le Gardien est gros, lent et impossible à couper. L'Éclaireur est rapide et ramasse les pièces, qui ne comptent que s'il les rapporte au Gardien." },
  { id: 'adventure', name: 'Aventure', icon: 'i-map',
    desc: "Les niveaux du mode Aventure, à deux : l'hôte choisit le niveau parmi ceux qu'il a débloqués." },
  { id: 'rpg', name: 'RPG', icon: 'i-user',
    desc: "Vos héros partent ensemble dans une zone du royaume : battez les monstres, trouvez du butin et finissez vos quêtes. L'hôte choisit la zone." },
  { id: 'rescue', name: 'Sauvetage', icon: 'i-heart',
    desc: 'Cassez les cages à coups de tête pour libérer les bébés serpents, puis ramenez-les à la base au centre. Sauvez-en 10 !' },
];
const MODE_IDS = MODES.map((m) => m.id);
// Modes jouables seul (l'Attelage et Gardien / Éclaireur demandent au moins deux joueurs)
const SOLO_MODES = ['classic', 'endless', 'egg', 'raid', 'rescue'];

module.exports = { MODES, MODE_IDS, SOLO_MODES };
