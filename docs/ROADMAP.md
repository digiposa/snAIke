# Feuille de route snAIke

## Publication sur le Play Store (plus tard, quand le jeu sera plus abouti)

Le jeu est déjà une application web installable (manifest, icônes, service worker) : il peut être
publié sous forme de **TWA** (appli Android qui affiche le jeu en plein écran), générée avec
PWABuilder ou Bubblewrap, sans code Android à écrire.

À prévoir :
- [ ] Compte développeur Google Play (~25 $ une fois, vérification d'identité).
- [ ] Test fermé obligatoire pour un nouveau compte personnel : une douzaine de testeurs pendant 14 jours.
- [ ] Règles « jeux pour enfants » : politique de confidentialité, pas de pub ciblée, données minimales.
- [ ] Vérifier la licence des modèles Tripo (usage commercial / publication selon la formule).
- [ ] Garder un nom et un visuel bien distincts de Snake Clash.
- [x] Page de politique de confidentialité et CGU sur le site.
- [ ] Fichier `/.well-known/assetlinks.json` (lien entre le site et l'appli).
- [ ] Visuels et textes de la fiche Play Store (icône 512, bannière 1024×500, captures d'écran).
- [ ] Optionnel avant le Store : générer l'APK de test à installer directement sur un téléphone.

## Connexion Google

- [x] Connexion Google active (projet Google Cloud `snaike-517812`, ID client dans `wrangler.toml`).
- [x] Écran de bienvenue « Continuer avec Google » / « Jouer sans compte ».
- [ ] Régénérer le code secret du client OAuth (il a été affiché dans une capture ; le jeu ne l'utilise pas).
- [ ] Publier l'application OAuth (Audience → Publier) ou ajouter les joueurs comme utilisateurs tests.

## Skins

- [x] Dragon et Robot en modèles Tripo.
- [ ] Migrer les 10 skins construits par le code vers des modèles Tripo (prompts dans
  `docs/atelier-skins.html`).
- [ ] Avant d'ajouter beaucoup de modèles : les stocker à part sur Cloudflare (le Worker est limité à
  3 Mo compressés, le jeu en fait ~1,2).

## Idées de contenu

- [ ] Mode Défis à étages (objectifs, 1 à 3 étoiles).
- [ ] Nouveaux ennemis (bots qui foncent, qui fuient, mini-boss).
- [ ] Nouveaux bonus (Géant, Fantôme, Pièces ×2).
- [ ] Succès / trophées avec skins exclusifs.
- [ ] Réglages fins pour téléphone selon les FPS mesurés.
