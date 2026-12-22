# snAIke 🐍

Jeu de serpent multijoueur **coopératif** dans le navigateur, dans l'esprit des jeux « .io ».
Les joueurs humains forment une équipe et affrontent des **manches de serpents contrôlés par l'IA**.

## Règles

- Mangez les orbes pour grandir. **On ne meurt que si sa tête se fait manger** (ou contre la bordure) :
  - tête contre tête (ou près de la tête), ou en fonçant dans plus long que soi : **le plus long
    mange le plus petit** (à égalité, celui qui fonce perd) et récupère 60 % de sa longueur ;
  - en fonçant dans le **corps** d'un plus petit (ailleurs que la tête) : on le **coupe** à cet
    endroit. Il survit, plus court, et la partie détachée devient de **grosses boules à manger**
    au style de son skin.
  La longueur de chaque serpent est affichée au-dessus de lui : **vert** = plus petit que toi
  (mangeable), **rouge** = aussi long ou plus (danger).
- **Sprint** (Espace ou bouton éclair) : gratuit, 0,8 s plus vite que le Turbo avec un coup
  d'accélérateur au départ, rechargé en 3,5 s. Lignes de vitesse et léger recul de la caméra.
- **Séries** : manger plusieurs serpents à moins de 5 s d'intervalle annonce DOUBLE, TRIPLE,
  QUADRUPLE, CARNAGE… avec un bonus de longueur qui grimpe et des pièces dès le TRIPLE. Chaque
  bouchée ou coupe donne un petit arrêt sur image, un flash et une secousse.
- Les **coéquipiers se traversent** : pas de tir allié.
- Un serpent mangé laisse un peu de nourriture ; un serpent écrasé contre la bordure en laisse
  beaucoup. Chaque ennemi mangé rapporte des points à l'équipe.
- **Classique = 10 manches puis un boss final** (le *Roi des serpents*). **Combat de boss** (Roi, Titan du
  Raid, boss d'Aventure) : la taille ne compte pas. Le corps est blindé (on rebondit en perdant un
  peu de longueur), la tête est mortelle. Le boss annonce sa charge (cercle rouge), fonce tout droit,
  puis reste **étourdi** 4 à 5 s : ses points faibles s'ouvrent (dorés) et chaque coup lui retire
  un point de vie (3 au plus par étourdissement). Être grand compte quand même : au-delà de 12 % de
  la taille du boss, sa morsure coupe en deux au lieu de tuer ; au-delà de 35 %, chaque coup compte
  double. En Classique, on garde sa taille de la manche 10 pour le Roi. Ses sbires, plus petits que
  les joueurs, arrivent dès le début : les manger fait regrossir. **Infini** : les manches ne s'arrêtent jamais. Chaque manche a une
  taille de référence **fixe** (150 en manche 1, ×1,29 par manche ; elle ne suit jamais la taille
  du joueur). Au début de chaque manche, chaque joueur **repart d'une taille neuve** (60 % de la
  référence, + bonus de la boutique) ; les pouvoirs choisis restent. La manche contient des proies
  (15-40 %), quelques rivaux (45-75 %) et **1 à 3 champions** (85-105 %, couronne dorée, flèche au
  bord de l'écran : verte quand on peut le manger). La manche est gagnée quand tous les champions
  sont mangés. Un champion ne grossit pas, ne fuit pas et rebondit sur la bordure ; quand un joueur
  atteint 75 % de sa taille, il vient rôder autour de lui pour le défier. Manches 5 et 10 : un des
  champions est une Hydre. Les autres modes gardent des vagues calées sur la taille de l'équipe.
- Des **bots rôdeurs** (12) peuplent toujours la carte (un sur trois à la taille de l'équipe) ; ils
  réapparaissent quand ils meurent et ne comptent pas pour finir une vague.
- Au-delà de 570 de long, un serpent ne s'allonge plus mais **continue d'épaissir**.
- Chaque **réapparition coûte une vie d'équipe** (3 au départ). On réapparaît près d'un coéquipier vivant.
- **Bonus** : des pastilles apparaissent au hasard sur la carte (35 s chacune). Passe dessus pour
  les ramasser : **Turbo** (6 s, vitesse doublée), **Aimant** (9 s, attire la nourriture proche),
  **Bouclier** (6 s, invincible), **Géant** (8 s, ta taille compte double), **Dash** (1,6 s, bond
  en avant, invulnérable, coupe tout ce qu'il touche). Reprendre le même bonus prolonge l'effet.
  Seuls les joueurs peuvent les ramasser ; il n'y a plus d'accélération manuelle.
- **Événements** toutes les 1 à 1,5 min environ, en alternance : **Pluie de pièces** (10 s, des
  pièces tombent à un endroit indiqué par une flèche dorée ; chacune est une vraie pièce de la
  boutique) et **Frénésie** (15 s, tout le monde va plus vite, la nourriture compte double).
- **Finir une manche (ou une vague) rend une vie** (max 9) et donne un bonus.
- **Aventure** (bouton sur l'accueil ; contenu dans `src/adventure.js`) : des chapitres de niveaux
  courts, chacun avec un objectif (longueur, serpents à manger, pièces, œuf, survie, boss) et
  3 étoiles (réussi, sans perdre de vie, défi bonus). Chapitres : « La Forêt » (Reine des ronces), « Le Désert » (sables mouvants,
  tempêtes de sable ; boss le Ver des sables, qui s'enfouit et resurgit), « Les Glaces » (sol
  glissant, blizzard ; boss le Serpent de givre et sa traînée gelée). Battre un boss ouvre le
  chapitre suivant. À plusieurs, les objectifs d'équipe (serpents à manger, pièces) augmentent de 60 %
  par joueur en plus, et le boss a plus de vie. Le niveau suivant se débloque en réussissant le précédent ; pièces à la
  première réussite et pour chaque nouvelle étoile ; étoiles calculées et enregistrées par le
  serveur. Jouable à plusieurs : l'hôte choisit le niveau dans le salon (mode Aventure).
- **Modes coopératifs** (prototypes, choisis par l'hôte dans le salon ; catalogue dans `src/modes.js`) :
  *Attelage* (un rayon entre les têtes coupe les ennemis), *Défends l'œuf* (5 vagues à protéger
  l'œuf au centre), *Raid du Titan* (boss impossible à couper, points faibles, 3 phases),
  *Gardien et Éclaireur* (rôles asymétriques, pièces à rapporter), *Sauvetage* (cages, bébés alliés
  à ramener à la base). Victoire : +150 pièces. Le classement ne compte que le mode Classique.
- **RPG** (bouton sur l'accueil ; contenu dans `src/rpg.js`, première version) : un héros serpent qui
  progresse pour de bon. Le **Village** montre le héros (niveau 1 à 30, XP, or ; 3 points à répartir par
  niveau en Force, Vitalité, Agilité), l'équipement (tête, cou, queue ; objets commun, rare, épique,
  légendaire, à équiper ou vendre ; sac de 24 places), les quêtes, les compétences et les zones.
  En jeu, la longueur sert de points de vie (la nourriture soigne) ; les monstres ont un niveau et une
  barre de vie, la morsure leur retire des points (un peu plus tête contre tête), leur tête fait perdre
  de la longueur. Zones : la Prairie (niveaux 1 à 5, boss le Grand Boa des prés) et la Forêt (5 à 10,
  boss la Reine des ronces, ouverte en battant le Grand Boa), chacune avec ses monstres, une élite et un
  boss qui reviennent. 4 quêtes (récompense : XP, or, un objet). Compétences : Morsure venimeuse
  (niveau 3) et Charge (niveau 6), touches 1 et 2. Un niveau gagné en pleine partie rend plus fort et
  soigne ; l'XP, l'or, les objets et les quêtes sont crédités au profil par le serveur (objets bornés).
  À plusieurs (mode RPG du salon) : chaque joueur a son héros, les monstres battus comptent pour tous
  ceux qui sont proches.
- **Salon multijoueur** : on s'y retrouve avant la partie (code, invitation, liste des joueurs) ;
  l'hôte la lance, et tout le monde y revient à la fin. Le solo démarre directement.
- **Rogue-like** : au début de la partie et après chaque vague, chaque joueur choisit **1 pouvoir
  parmi 3** (communs, rares, légendaires ; un légendaire garanti après un boss). Les pouvoirs
  s'additionnent jusqu'à la fin de la partie (catalogue dans `src/boons.js`). Pendant le choix
  (20 s au plus, sinon au hasard), le joueur est intouchable et la vague suivante attend.
- Plus de vies et plus personne en vie : l'équipe a perdu, une nouvelle partie démarre automatiquement.

## Progression

- **Pièces et XP** gagnés à chaque partie (vague atteinte, serpents mangés et coupés, bonus,
  longueur max), calculés par le serveur. Chaque niveau donne 50 pièces.
- **Boutique** : skins en modèles Tripo (Dragon et Robot à 400 pièces ; Abeille, Bonbon, Jungle, Magma,
  Squelette et Galaxie, qui gardent un modèle construit par le code tant que le leur charge), 4 skins
  construits par le code (Givre, Tigre, Requin, Licorne ; 150 à 400). Têtes modèles : bouche en
  dégradé (gencives roses, gorge sombre), petites dents, langue fourchue,
  variantes de couleur (dragon de glace / des ombres, robot doré / néon).
- **13 améliorations permanentes** (jusqu'à 10 niveaux, coûts croissants), en 4 catégories :
  Serpent (longueur de départ, vitesse, retour rapide, protection d'apparition, vie en plus),
  Bonus (durée, rayon de l'aimant, Turbo surpuissant), Récompenses (pièces et XP en plus),
  Pouvoirs du rogue-like (chance, relance, choix supplémentaire).
- **Missions du jour** : 3 objectifs par jour, récompensés en pièces.
- **Cadeau du jour** : 50 à 250 pièces, de plus en plus quand on joue des jours d'affilée (cycle de 7 jours).
- **Classement** en ligne (du jour et depuis toujours) : meilleur score de chaque profil, avec son pseudo.
- **Pseudo** modifiable dans les options ; **connexion Google obligatoire** dès que `GOOGLE_CLIENT_ID` est défini (le serveur refuse les profils invités et les parties sans compte relié ; un ancien profil invité est relié au compte à la connexion) (variable `GOOGLE_CLIENT_ID`,
  vide = désactivée) qui relie le compte au profil, sans garder l'e-mail.
- **Modération** : page `/admin.html` protégée par la clé `ADMIN_KEY` (secret Cloudflare) : classement avec
  codes joueur, fiche d'un joueur, bannir / débannir, réinitialiser le pseudo. Un profil banni ne peut plus
  jouer avec sa progression ni entrer au classement. Règles publiques : `/cgu.html` et `/confidentialite.html`.
- **Application installable** (manifest, icônes, service worker) : bouton « Installer » sur l'écran titre,
  aide pas à pas sur iPhone.
- **Code joueur** (ex. `NAJA-D2D63A`), visible dans les options : il permet de retrouver sa
  progression sur un autre appareil. Pas de compte ni de mot de passe.
- Stockage : un Durable Object `Profile` par code sur Cloudflare ; `data/profiles.json` avec
  `npm start`. Règles dans `src/progress.js` (partagé serveur / client, testé).

## Commandes

| Action | Souris / clavier | Mobile |
| --- | --- | --- |
| Diriger | Souris (le serpent va vers le pointeur), ou flèches / ZQSD / WASD en 8 directions | Joystick flottant : pose le doigt n'importe où et glisse |
| Zoom (4 niveaux, mémorisé) | Molette, + / − ou boutons loupe | Boutons + / − |
| Menu / pause (pause réelle en solo) | Échap ou bouton ☰ | Bouton ☰ |

Les **options** (qualité graphique Haute / Moyenne / Basse, zoom, volume de la musique et des
effets, FPS, minimap, noms, plein écran ; touche **M** pour couper le son)
sont accessibles depuis l'écran titre et le menu en jeu, et sont mémorisées dans le navigateur.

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
- Virage des joueurs **quasi instantané** (demi-tour en ~0,15 s, quelle que soit la taille) ; les
  bots tournent plus lentement.
- Fluidité : le client **prédit son propre serpent** (il avance et tourne tout de suite selon les
  commandes, en tenant compte du temps d'aller-retour mesuré) ; le serveur reste l'arbitre et les
  petites corrections sont lissées. Les autres serpents sont interpolés.
- `client/` : client du jeu, regroupé avec Three.js dans `public/client.js` par
  `npm run build` (fait automatiquement par `npm start` et `npm run deploy`).
  - `main.js` : menu (skin, solo / multijoueur), réseau, entrées, HUD, interpolation, minimap.
  - `render3d.js` : arène 3D (caméra inclinée qui suit le joueur, ombres, corps des serpents
    en instances pour rester fluide sur mobile).
  - `skins.js` : skins Classique, Dragon et Robot. Dragon et Robot utilisent les modèles Tripo
    de `public/models/` (tête découpée au niveau de la bouche pour pouvoir l'ouvrir, morceau de
    corps répété, ailes pour le dragon, jetpack à flammes pour le robot ; plus de queue séparée :
    le corps de tous les skins s'affine en pointe jusqu'à 20 % de son rayon) ; le Classique
    est construit par le code. Voir
    `docs/atelier-skins.html` pour fabriquer de nouveaux modèles.
  - Skins procéduraux (dans `skins.js`, `procSkin`) : couleurs et motif du corps, yeux,
    accessoires de tête, décorations le long du corps. Abeille, Bonbon, Jungle, Magma, Squelette et
    Galaxie ont désormais leurs modèles Tripo (tête, décoration, corps). Les bots rôdeurs portent des skins au hasard.
  - `models.js` : chargement des GLB et découpe des têtes (haut / mâchoire).
  - `audio.js` : sons et musique générés par le code (Web Audio API, aucun fichier audio) :
    bouchées, coupe, bonus, vagues, mort ; musique d'écran titre calme et musique de jeu rythmée.
  - `toon.js` : cel shading (ombres en 4 tons, liseré d'ombre) et contours noirs.
  - `powerups.js` : pastilles des bonus sur la carte et effets sur les serpents.
  - La bouche s'ouvre à l'approche de la nourriture, claque en l'avalant, et une bosse
    descend le long du corps.
- `public/` : page HTML, styles, polices (Lilita One et Nunito, licence OFL, dans `public/fonts`)
  et modèles 3D (`public/models`).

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
