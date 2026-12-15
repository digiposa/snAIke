'use strict';

// Classement : meilleur score par profil, du jour (UTC) et de tous les temps.
// Fonctions pures sur des tableaux d'entrées { c: code, n: pseudo, s: score, w: vague, k: skin, p: joueurs }.
// Deux classements séparés : solo, et multi (score de l'équipe, p = nombre de joueurs de la partie).

const MAX = 50;

// Ajoute ou améliore l'entrée d'un profil ; renvoie le classement trié (MAX entrées au plus)
function submit(list, e) {
  const out = list.slice();
  const i = out.findIndex((x) => x.c === e.c);
  if (i >= 0) {
    if (e.s <= out[i].s) { out[i] = { ...out[i], n: e.n }; return out; } // garde le meilleur, met à jour le pseudo
    out.splice(i, 1);
  }
  out.push(e);
  out.sort((a, b) => b.s - a.s || b.w - a.w);
  return out.slice(0, MAX);
}

// Vue publique : pas de codes joueur, seulement « c'est moi »
function view(list, code, limit = 20) {
  const rank = list.findIndex((x) => x.c === code);
  return {
    top: list.slice(0, limit).map((x, i) => ({ r: i + 1, n: x.n, s: x.s, w: x.w, k: x.k, p: x.p, me: x.c === code })),
    me: rank >= 0 ? { r: rank + 1, ...list[rank], c: undefined } : null,
  };
}

// Classement d'une partie : multi dès que 2 joueurs ou plus ont joué ensemble
function modeOf(team) { return team >= 2 ? 'multi' : 'solo'; }

// Retire un profil (joueur banni)
function remove(list, code) { return list.filter((x) => x.c !== code); }

// Vue administrateur : avec les codes joueur
function adminView(list) { return list.map((x, i) => ({ r: i + 1, ...x })); }

module.exports = { submit, view, remove, adminView, modeOf, MAX };
