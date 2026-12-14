# Snake Coop 🐍

Jeu de serpent multijoueur **coopératif** dans le navigateur, dans l'esprit des jeux « .io ».
Les joueurs humains forment une équipe et affrontent des **vagues de serpents contrôlés par l'IA**.

## Règles

- Mangez les orbes pour grandir. Touchez le corps d'un ennemi avec votre tête : vous mourez.
- Les **coéquipiers se traversent** : pas de tir allié.
- Quand un ennemi meurt (en touchant votre corps, celui d'un allié, un autre bot ou la bordure),
  il se transforme en nourriture. Les éliminations rapportent des points à l'équipe.
- Chaque **réapparition coûte une vie d'équipe** (3 au départ). On réapparaît près d'un coéquipier vivant.
- **Finir une vague rend une vie** (max 9) et donne un bonus. Toutes les 5 vagues, un *Léviathan* apparaît.
- Plus de vies et plus personne en vie : l'équipe a perdu, une nouvelle partie démarre automatiquement.

## Commandes

| Action | Souris / clavier | Mobile |
| --- | --- | --- |
| Diriger | Souris, ou ← → (A/D, Q/D) | Glisser le doigt |
| Accélérer (coûte de la longueur) | Clic maintenu ou Espace | Bouton ⚡ |

## Lancer en local

```bash
npm install
npm start          # http://localhost:3000
```

Pour jouer à plusieurs, chacun ouvre la même adresse avec le même **code de salle**
(bouton « Copier le lien » en jeu). Sur un réseau local, utilisez l'IP de la machine qui
héberge le serveur, par exemple `http://192.168.1.20:3000/?room=ABCDE`.
Le port se change avec la variable d'environnement `PORT`.

## Tests

```bash
npm test
```

## Architecture

- `server.js` : serveur HTTP (fichiers statiques) + WebSocket (`ws`), salles de 8 joueurs max,
  simulation à 30 Hz, envoi d'instantanés à 15 Hz limités à la zone visible de chaque joueur.
- `src/game.js` : simulation autoritaire (déplacements, collisions via grille spatiale,
  nourriture, vagues, vies d'équipe, IA des bots qui chassent, mangent et évitent les obstacles).
- `public/` : client Canvas 2D avec interpolation des instantanés, minimap, flèches vers les
  coéquipiers hors écran, fil des éliminations.

## Déploiement (Cloudflare Workers)

Le jeu est en ligne sur **https://snaike.digiposa-pro.workers.dev**.

```bash
npm run deploy     # wrangler deploy
npm run dev        # version Cloudflare en local : http://localhost:8787
```

- `src/worker.js` : Worker qui sert les fichiers de `public/` et route `/ws?room=CODE`
  vers un **Durable Object** `Room` (une instance par salle, qui fait tourner `src/game.js`).
- `scripts/build-assets.js` : intègre `public/` dans le Worker au build (fichier généré
  `src/assets.gen.js`, ignoré par git).
- Le token Cloudflare est fourni par l'environnement Claude Code web (proxy) ; en local,
  définissez `CLOUDFLARE_API_TOKEN`.

`server.js` reste utilisable sur n'importe quel hébergeur Node qui accepte les WebSockets
(`npm start`, port lu dans `PORT`).
