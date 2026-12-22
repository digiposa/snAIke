'use strict';

// Simulation autoritaire côté serveur : une instance de Game = une salle.
// Les joueurs humains forment une équipe et affrontent des vagues de serpents IA.

const C = Object.freeze({
  WORLD_R: 2400,
  TICK_HZ: 30,
  FOOD_TARGET: 1100, // beaucoup à manger : il se passe toujours quelque chose près de soi
  FOOD_MAX: 2200,
  BASE_SPEED: 220,
  BOOST_SPEED: 390,
  TURN_RATE: 20, // rad/s pour les joueurs : demi-tour en ~0,15 s, quelle que soit la taille
  BOT_TURN_RATE: 6.0, // rad/s pour un petit bot (voir turnRateFor) : moins agiles que les joueurs
  START_MASS: 18,
  COMBO_WINDOW: 4, // secondes pour enchaîner un combo (manger ou couper)
  EAT_GAIN: 0.6, // part de la longueur d'un serpent mangé récupérée par celui qui le mange
  HEAD_ZONE: 0.12, // contact sur les premiers 12 % du corps = contact « tête » (le plus long mange)
  CHUNK_EVERY: 4, // un morceau coupé donne une grosse boule tous les 4 segments
  CHUNK_KEEP: 0.85, // part de la longueur coupée qui se retrouve dans les boules
  MIN_BOOST_MASS: 16,
  BOOST_COST: 7, // masse perdue par seconde en boost
  MAX_PARTS: 260,
  R_SOFT: 34, // rayon atteint vers 570 de longueur ; au-delà, le serpent continue d'épaissir plus lentement
  MAX_R: 96, // rayon maximal (vers 35 000 de longueur)
  START_LIVES: 3,
  MAX_LIVES: 9,
  RESPAWN_DELAY: 3,
  SPAWN_GHOST: 2, // secondes d'invulnérabilité à l'apparition (joueurs)
  BOT_SPAWN_GHOST: 3, // bots : ils clignotent, intouchables, le temps de se dérouler
  BOT_SPAWN_DIST: 1100, // distance minimale aux joueurs pour faire apparaître un bot (si possible)
  FIRST_WAVE_DELAY: 4,
  WAVE_BREAK: 6,
  GAMEOVER_DELAY: 8,
  MAX_BOTS: 30,
  AMBIENT_BOTS: 16, // bots « rôdeurs » toujours présents (ne comptent pas pour finir une vague)
  AMBIENT_EVERY: 1.5, // secondes entre deux apparitions de rôdeur
  BOT_CAP: 55, // taille « visée » d'un bot (hors Léviathan) en vague 0…
  BOT_CAP_WAVE: 18, // … + tant par vague. Au-delà, chaque bouchée le fait de moins en moins grandir
  // (évite que les bots s'emballent en se mangeant), sans jamais le bloquer net.
  // Équilibrage : les bots se calent sur le plus gros joueur (référence) pour rester dangereux
  HUNTER_SHARE: 0.15, // part de chasseurs (plus gros que l'équipe) en vague 1…
  HUNTER_SHARE_WAVE: 0.04, // … + tant par vague (45 % au plus)
  RIVAL_SHARE: 0.35, // part de rivaux (à peu près de la taille de l'équipe), le reste : des proies
  EXPECT_BASE: 120, // taille « attendue » d'un joueur en vague 1…
  EXPECT_GROWTH: 1.35, // … × 1,35 par vague. Au-delà de 1,5 fois, on grandit de moins en moins
  MAX_MASS: 1e8, // filet de sécurité
  RESPAWN_SHARE: 0.35, // on réapparaît avec 35 % de la taille du plus gros de l'équipe (ou de la sienne)
  // Classique et Infini : des manches. Chaque manche a une taille de référence fixe (elle ne suit
  // jamais la taille du joueur) : ses champions font à peu près cette taille, on repart d'environ
  // 60 % de cette taille, on grossit en mangeant les petits, puis on dévore les champions.
  ROUNDS: 10, // Classique : 10 manches, puis le boss final
  ROUND_BASE: 150, // taille des champions en manche 1…
  ROUND_GROWTH: 1.29, // … × 1,29 par manche (environ 415 en manche 5, 1 500 en manche 10)
  ROUND_START: 0.6, // taille de départ du joueur, en part de la taille des champions
  MAX_PLAYERS: 8,
  VIEW_R: 1500,
  // Bonus à ramasser (joueurs seulement)
  POWERUP_BASE: 5, // nombre visé sur la carte, + 1 par joueur
  POWERUP_LIFE: 35, // secondes avant de disparaître s'il n'est pas pris
  POWERUP_EVERY: 3, // secondes entre deux apparitions
  POWERUP_PICK: 26, // distance de ramassage en plus du rayon de la tête
  MAGNET_R: 320, // rayon d'attraction de l'aimant
  MAGNET_PULL: 460, // vitesse de la nourriture attirée
  DASH_SPEED: 680, // Dash : bond en avant
  // Sprints : celui des bots est annoncé (élan) puis plus rare ; celui du joueur se recharge
  BOT_SPRINT_SPEED: 345,
  BOT_WINDUP: 0.45, // secondes d'élan (le bot ralentit et s'entoure d'un éclair rouge) avant de foncer
  BOT_SPRINT_CD: 3.5, // récupération entre deux sprints (+ jusqu'à 1 s au hasard)
  SPRINT_DUR: 0.8, // sprint du joueur : durée…
  SPRINT_CD: 3.5, // … et recharge (gratuit)
  SPRINT_SPEED: 440, // plus vite que le Turbo…
  SPRINT_KICK: 1.3, // … avec un coup d'accélérateur au départ (×1,3 pendant SPRINT_KICK_T s)
  SPRINT_KICK_T: 0.18,
  STREAK_WINDOW: 5, // série : serpents mangés à moins de 5 s d'intervalle (DOUBLE, TRIPLE…)
  // Événements pendant la partie
  EVENT_FIRST: 40, // secondes avant le premier événement (+ jusqu'à 20 au hasard)
  EVENT_EVERY: 55, // puis un toutes les 55 à 85 s
  RAIN_DUR: 10, // Pluie de pièces : durée
  RAIN_RATE: 7, // pièces par seconde
  RAIN_R: 280, // rayon de la zone où elles tombent
  COIN_SCORE: 10,
  FRENZY_DUR: 15, // Frénésie : durée
  FRENZY_SPEED: 1.25, // tout le monde va plus vite
  OFFER_TIME: 20, // secondes pour choisir un pouvoir (ensuite : au hasard)
  EXPLODE_R: 380, // rayon de l'Explosion
  GUARD_R: 400, // portée du Garde du corps
  // Modes coopératifs
  TETHER_MAX: 850, // Attelage : au-delà, le lien casse
  EGG_HP: 150, EGG_R: 85, EGG_WAVES: 5, EGG_HEAL: 15, // Défends l'œuf (5 vagues : une victoire à portée)
  EGG_TRICKLE: 1.5, // les ennemis arrivent un par un (secondes entre deux), après les 3 premiers
  RAID_MASS: 2500, // Raid : taille du Titan (au moins)
  BANK_R: 170, // Gardien et Éclaireur : distance pour rapporter les pièces
  RESCUE_GOAL: 10, CAGES: 4, BASE_R: 260, // Sauvetage
});

// Bonus : durée de l'effet en secondes
const POWERUPS = Object.freeze([
  { k: 'speed', name: 'Turbo', dur: 6 },
  { k: 'magnet', name: 'Aimant', dur: 9 },
  { k: 'shield', name: 'Bouclier', dur: 6 },
  { k: 'giant', name: 'Géant', dur: 8 }, // ta taille compte double : tu manges ce qui te dépasse
  { k: 'dash', name: 'Dash', dur: 1.6 }, // bond en avant, invulnérable, coupe tout ce qu'il touche
]);
const FX = { SPEED: 0, MAGNET: 1, SHIELD: 2, GIANT: 3, DASH: 4 };

const BOT_NAMES = [
  'Vipère', 'Cobra', 'Mamba', 'Crotale', 'Anaconda', 'Boa', 'Aspic', 'Taïpan',
  'Naja', 'Couleuvre', 'Basilic', 'Python', 'Héloderme', 'Sidewinder', 'Krait',
];
const { variantIndex, SKIN_ORDER } = require('./progress');
const { drawOffer } = require('./boons');
const { MODE_IDS, SOLO_MODES } = require('./modes');
const { LEVEL } = require('./adventure');
const RPG = require('./rpg');

// Niveau d'un pouvoir (mode rogue-like) sur un serpent : 0 pour les bots
function lv(s, id) { return s && s.boons ? s.boons[id] || 0 : 0; }
// Ennemi : un bot qui n'est pas un allié (les bébés du Sauvetage sont dans l'équipe)
function enemy(s) { return s.isBot && !s.ally; }
// Distance d'un point au segment [a, b]
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy || 1;
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
  return Math.hypot(px - ax - k * dx, py - ay - k * dy);
}
const SKINS = SKIN_ORDER;
// Longueur (masse) qui correspond à un nombre de segments : inverse de lengthFor
function massForLength(n) { return Math.max(0, (n - 12) / 0.45); }
const PLAYER_HUES = [195, 130, 55, 265, 165, 220, 95, 240];

const TAU = Math.PI * 2;

const SOFT_MASS = ((C.R_SOFT - 9) / 1.05) ** 2; // ≈ 567
function radiusFor(mass) {
  if (mass <= SOFT_MASS) return 9 + Math.sqrt(Math.max(0, mass)) * 1.05;
  // Au-delà : +11 de rayon à chaque doublement (1500 → 49, 3000 → 60, 10 000 → 80)
  return Math.min(C.MAX_R, C.R_SOFT + 11 * Math.log2(mass / SOFT_MASS));
}
function lengthFor(mass) { return Math.min(C.MAX_PARTS, Math.floor(12 + mass * 0.45)); }
// Écart entre segments : au-delà du rayon « souple », le corps épaissit sans s'allonger (la carte n'est pas infinie)
function spacingFor(r) { return Math.min(r, C.R_SOFT) * 0.42; }
// Vitesse de virage. Joueurs : quasi instantanée, comme dans Snake Clash. Bots : plus lente, et
// un peu moins vive quand ils sont gros. Partagée avec la prédiction du client.
function turnRateFor(r, isBot = false) {
  return isBot ? C.BOT_TURN_RATE / (1 + (r - 9) / 55) : C.TURN_RATE;
}
function normAngle(a) { return ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Grille spatiale (hachage par cellule) pour les collisions et la vision des bots.
class Grid {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  clear() { this.map.clear(); }
  _key(cx, cy) { return (cx + 4096) * 8192 + (cy + 4096); }
  insert(x, y, item) {
    const k = this._key(Math.floor(x / this.cell), Math.floor(y / this.cell));
    let a = this.map.get(k);
    if (!a) { a = []; this.map.set(k, a); }
    a.push(item);
  }
  query(x, y, rad, fn) {
    const c = this.cell;
    const x0 = Math.floor((x - rad) / c), x1 = Math.floor((x + rad) / c);
    const y0 = Math.floor((y - rad) / c), y1 = Math.floor((y + rad) / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const a = this.map.get(this._key(cx, cy));
        if (!a) continue;
        for (let i = 0; i < a.length; i++) if (fn(a[i]) === true) return;
      }
    }
  }
}

class Snake {
  constructor(id, opts) {
    this.id = id;
    this.name = opts.name;
    this.hue = opts.hue;
    this.skin = opts.skin || 'classic';
    this.variant = opts.variant || '';
    this.magnetR = C.MAGNET_R * (opts.magnetR || 1); // améliorations du joueur
    this.bonusDur = opts.bonusDur || 1;
    this.speedUp = opts.speedUp || 0; // améliorations Vitesse et Turbo surpuissant
    this.turboUp = opts.turboUp || 0;
    this.isBot = !!opts.isBot;
    this.playerId = opts.playerId || 0;
    this.mass = opts.mass;
    this.angle = opts.angle;
    this.targetAngle = opts.angle;
    this.boost = false;
    this.boosting = false;
    this.dropAcc = 0;
    this.ghostUntil = opts.ghostUntil || 0;
    this.fx = [0, 0, 0, 0, 0]; // fin des effets des bonus : turbo, aimant, bouclier, géant, dash
    this.alive = true;
    this.minX = this.maxX = opts.x;
    this.minY = this.maxY = opts.y;
    // État de l'IA
    this.aggr = opts.aggr || 0;
    this.ambient = !!opts.ambient; // rôdeur : hors vague
    this.foodTarget = null;
    this.foodRetarget = 0;
    this.prey = null;
    this.huntUntil = 0;
    this.nextHuntCheck = 0;
    this.boostUntil = 0;
    this.wander = opts.angle;

    this.parts = [];
    const sp = spacingFor(this.r);
    const n = lengthFor(this.mass);
    if (opts.compact) {
      // Enroulé en spirale autour de (x, y), tête à l'extérieur : il se déroule en avançant
      // au lieu d'apparaître avec un long corps en ligne droite.
      for (let i = 0; i < n; i++) this.parts.push({ x: 0, y: 0, s: this });
      this.coil(opts.x, opts.y, opts.angle);
    } else {
      for (let i = 0; i < n; i++) {
        this.parts.push({ x: opts.x - Math.cos(opts.angle) * sp * i, y: opts.y - Math.sin(opts.angle) * sp * i, s: this });
      }
    }
  }
  // Enroule le corps en spirale autour de (x, y), la tête à l'extérieur, tournée vers angle
  coil(x, y, angle) {
    const n = this.parts.length, sp = spacingFor(this.r);
    const gap = Math.max(30, this.r * 2.2); // écart entre deux tours
    const a = gap / TAU; // spirale r = a·θ
    const L = n * sp;
    const tMax = Math.sqrt((2 * L) / a);
    const phi = angle - Math.PI / 2 - tMax; // la tête part dans la direction voulue
    for (let i = 0; i < n; i++) {
      const t = Math.sqrt((2 * Math.max(0, L - i * sp)) / a);
      this.parts[i].x = x + a * t * Math.cos(t + phi);
      this.parts[i].y = y + a * t * Math.sin(t + phi);
    }
    this.angle = this.targetAngle = angle;
  }

  get r() { return radiusFor(this.mass); }
  get head() { return this.parts[0]; }
  isGhost(time) { return time < this.ghostUntil; }
  has(fx, time) { return time < this.fx[fx]; }
  // Protégé : invulnérabilité d'apparition, bouclier ou dash
  isSafe(time) { return this.isGhost(time) || this.has(FX.SHIELD, time) || this.has(FX.DASH, time); }
  // Taille qui compte pour savoir qui mange qui : double sous Géant
  eff(time) {
    const titan = lv(this, 'titan');
    return this.mass * (this.has(FX.GIANT, time) ? 2 : 1) * (titan > 1 ? 1.3 : titan ? 1.15 : 1)
      * (this.role === 'guard' ? 1.3 : 1); // Gardien : compte plus gros
  }
}

class Game {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.snakes = new Map(); // seulement les serpents vivants
    this.players = new Map();
    this.food = [];
    this.grid = new Grid(80);
    this.nextId = 1;
    this.time = 0;
    this.tick = 0;
    this.events = [];
    this.ambientTarget = C.AMBIENT_BOTS;
    this.boonsOn = true; // rogue-like : pouvoirs à choisir (désactivable, pour les tests)
    this.mode = 'classic'; // mode de jeu (choisi dans le salon)
    this.level = 'f1'; // niveau du mode Aventure
    this._ser = null;
    this._serTick = -1;
    this.reset();
  }

  // ---------- Cycle de partie ----------

  reset() {
    for (const s of [...this.snakes.values()]) this.snakes.delete(s.id);
    this.food.length = 0;
    this.powerups = [];
    this.nextPowerup = this.time + 1;
    this.nextAmbient = this.time + 0.5;
    this.wave = 0;
    this.phase = 'break';
    this.phaseEnd = this.time + C.FIRST_WAVE_DELAY;
    this.lives = C.START_LIVES;
    this.score = 0;
    this.bestWave = 0;
    this.startOffered = false; // premier pouvoir proposé en début de partie
    this.event = null; // événement en cours : { k: 'rain' | 'frenzy', until, x, y }
    this.lastEvent = '';
    this.rainAcc = 0;
    this.nextEvent = this.time + C.EVENT_FIRST + this.rng() * 20;
    this.peak = this.players.size; // joueurs humains ayant joué ensemble pendant cette partie (≥ 2 : multi)
    while (this.food.length < C.FOOD_TARGET) this.spawnFood();
    for (const pl of this.players.values()) {
      pl.snakeId = 0;
      pl.kills = 0;
      pl.lastMass = 0; // nouvelle partie : on repart de la taille de départ
      pl.boons = {}; pl.offer = null; // rogue-like : on repart sans pouvoirs
      pl.overTaken = false;
      pl.rerolls = pl.perks.rerolls;
      this.lives = Math.max(this.lives, C.START_LIVES + pl.perks.lives); // Vie en plus
      this.spawnPlayer(pl);
    }
    this.setupMode();
    this.rebuildGrid();
  }

  // ---------- Salon (multijoueur) ----------
  // On s'y retrouve avant de lancer la partie, et on y revient à la fin. L'hôte (le premier arrivé
  // encore présent) lance la partie.

  toLobby() {
    this.lobbyMode = true;
    for (const s of [...this.snakes.values()]) this.snakes.delete(s.id);
    this.powerups = [];
    this.event = null;
    for (const pl of this.players.values()) { pl.snakeId = 0; pl.offer = null; pl.boons = {}; }
    this.phase = 'lobby';
    this.wave = 0;
    this.score = 0;
    this.links = []; this.egg = null; this.raid = null; this.rescue = null; // état du mode
  }

  hostId() {
    let id = 0;
    for (const pl of this.players.values()) if (!id || pl.id < id) id = pl.id;
    return id;
  }

  // L'hôte choisit le mode de jeu dans le salon
  setMode(pid, mode) {
    if (this.phase !== 'lobby' || pid !== this.hostId() || !MODE_IDS.includes(mode)) return false;
    this.mode = mode;
    if (mode === 'rpg' && !RPG.ZONE[this.level]) this.level = RPG.ZONES[0].id; // RPG : la première zone par défaut
    if (mode === 'adventure' && !LEVEL[this.level]) this.level = 'f1';
    return true;
  }

  // Partie solo : le mode est choisi sur l'écran d'accueil, avant de rejoindre la salle
  setSoloMode(mode, level) {
    if (mode === 'adventure') {
      if (!LEVEL[level]) return false;
      this.level = level;
    } else if (mode === 'rpg') { // RPG : la zone
      if (!RPG.ZONE[level]) return false;
      this.level = level;
    } else if (!SOLO_MODES.includes(mode)) return false;
    this.mode = mode;
    this.setupMode();
    return true;
  }

  // Aventure à plusieurs : l'hôte choisit le niveau dans le salon (le serveur vérifie qu'il l'a débloqué)
  setLevel(pid, level) {
    if (this.phase !== 'lobby' || pid !== this.hostId() || !(this.mode === 'rpg' ? RPG.ZONE[level] : LEVEL[level])) return false;
    this.level = level;
    return true;
  }

  // Gardien et Éclaireur : chacun choisit son rôle dans le salon
  setRole(pid, role) {
    const pl = this.players.get(pid);
    if (!pl || this.phase !== 'lobby' || !['guard', 'scout'].includes(role)) return false;
    pl.role = role;
    return true;
  }

  // L'hôte lance la partie depuis le salon
  startGame(pid) {
    if (this.phase !== 'lobby' || pid !== this.hostId()) return false;
    this.reset();
    this.events.push({ k: 'start' });
    return true;
  }

  // opts : { variant, perks } fournis par le profil du joueur (méta-progression)
  addPlayer(name, skin, opts = {}) {
    const id = this.nextId++;
    const used = new Set([...this.players.values()].map((p) => p.hue));
    const hue = PLAYER_HUES.find((h) => !used.has(h)) ?? Math.floor(this.rng() * 360);
    const pl = {
      id, name, hue, skin: SKINS.includes(skin) ? skin : 'classic', variant: opts.variant || '',
      perks: {
        startMass: 0, bonusDur: 1, magnetR: 1, speed: 0, turbo: 0, respawn: 0, ghost: 0, lives: 0,
        luck: 0, rerolls: 0, choices: 0, ...(opts.perks || {}),
      },
      stats: { eats: 0, cuts: 0, pickups: 0, coins: 0, bestWave: this.phase === 'over' ? 0 : this.wave, maxLen: 0, maxCombo: 0 }, combo: 0,
      comboUntil: 0, snakeId: 0, kills: 0, respawnAt: 0, killedBy: null,
      boons: {}, offer: null, // rogue-like : pouvoirs de la partie, choix proposé
      hero: JSON.parse(JSON.stringify(opts.hero || RPG.newHero())), skillReady: [0, 0], // RPG : le héros et ses compétences
      lastX: 0, lastY: 0, inputAngle: 0, inputBoost: false,
    };
    this.players.set(id, pl);
    if (this.phase !== 'over') this.peak = Math.max(this.peak || 0, this.players.size);
    if (this.phase !== 'over' && this.phase !== 'lobby') this.spawnPlayer(pl); // rejoindre est gratuit
    pl.rerolls = pl.perks.rerolls; // Relance (amélioration)
    if (this.phase === 'break' && this.wave === 0) { // partie pas encore commencée : Vie en plus
      this.lives = Math.max(this.lives, C.START_LIVES + pl.perks.lives);
      if (this.startOffered) this.offerTo(pl, false); // premier pouvoir
    }
    return pl;
  }

  removePlayer(id) {
    const pl = this.players.get(id);
    if (!pl) return;
    const s = pl.snakeId && this.snakes.get(pl.snakeId);
    if (s) this.killSnake(s, null, true);
    this.players.delete(id);
  }

  setInput(id, angle, boost) {
    const pl = this.players.get(id);
    if (!pl) return;
    if (typeof angle === 'number' && Number.isFinite(angle)) pl.inputAngle = normAngle(angle);
    pl.inputBoost = !!boost;
    const s = pl.snakeId && this.snakes.get(pl.snakeId);
    if (s) s.targetAngle = pl.inputAngle; // plus d'accélération manuelle : seul le bonus Turbo accélère
  }

  // ---------- Apparitions ----------

  randomInDisk(maxR) {
    const a = this.rng() * TAU;
    const r = maxR * Math.sqrt(this.rng());
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  }

  // Cherche un point éloigné des serpents de l'équipe adverse (ou de tous).
  findSpot(maxR, minDist, avoid) {
    let best = null, bestD = -1;
    for (let tries = 0; tries < 40; tries++) {
      const p = this.randomInDisk(maxR);
      let d = Infinity;
      for (const s of this.snakes.values()) {
        if (!avoid(s)) continue;
        for (let i = 0; i < s.parts.length; i += 4) {
          const q = s.parts[i];
          const dd = Math.hypot(q.x - p.x, q.y - p.y);
          if (dd < d) d = dd;
        }
      }
      if (d >= minDist) return p;
      if (d > bestD) { bestD = d; best = p; }
    }
    return best;
  }

  // Réapparition : une part de la taille du plus gros coéquipier vivant, ou de la sienne avant de mourir,
  // pour ne pas revenir minuscule au milieu de bots calés sur l'équipe. Nouvelle partie : taille de départ.
  respawnMass(pl) {
    let m = pl.lastMass || 0;
    for (const s of this.snakes.values()) if (!s.isBot && s.mass > m) m = s.mass;
    return m * C.RESPAWN_SHARE;
  }

  spawnPlayer(pl) {
    let pos = null;
    const allies = [...this.snakes.values()].filter((s) => !s.isBot);
    if (allies.length) {
      // Réapparaître près d'un coéquipier vivant
      const ally = allies[Math.floor(this.rng() * allies.length)];
      const a = this.rng() * TAU;
      const h = ally.head;
      const p = { x: h.x + Math.cos(a) * 220, y: h.y + Math.sin(a) * 220 };
      const lim = C.WORLD_R * 0.85;
      const d = Math.hypot(p.x, p.y);
      if (d > lim) { p.x *= lim / d; p.y *= lim / d; }
      pos = p;
    } else {
      pos = this.findSpot(C.WORLD_R * 0.7, 500, (s) => s.isBot);
    }
    const angle = Math.atan2(-pos.y, -pos.x) + (this.rng() - 0.5);
    const s = new Snake(this.nextId++, {
      name: pl.name, hue: pl.hue, skin: pl.skin, variant: pl.variant, playerId: pl.id,
      mass: Math.max(C.START_MASS + pl.perks.startMass, this.isRun() && this.wave > 0 ? this.startSize(pl) * 0.8 : this.respawnMass(pl)), magnetR: pl.perks.magnetR, bonusDur: pl.perks.bonusDur,
      x: pos.x, y: pos.y, angle, ghostUntil: this.time + C.SPAWN_GHOST + pl.perks.ghost, compact: true,
      speedUp: pl.perks.speed, turboUp: pl.perks.turbo,
    });
    s.boons = pl.boons; // pouvoirs du joueur (même objet : un nouveau choix s'applique tout de suite)
    if (this.rpg) this.applyHero(s, pl, true); // RPG : la longueur, ce sont les points de vie du héros
    if (this.mode === 'roles') this.applyRole(s, pl);
    if (this.mods && this.mods.ice) s.turnMul = 0.3; // sol glissant
    pl.inputAngle = angle;
    pl.inputBoost = false;
    pl.snakeId = s.id;
    pl.killedBy = null;
    this.snakes.set(s.id, s);
    return s;
  }

  // Un bot apparaît loin des joueurs, enroulé sur un point et tourné à l'opposé du joueur le plus proche,
  // puis clignote quelques secondes (intouchable) le temps de se dérouler : jamais de corps géant
  // qui surgit en travers de la route d'un joueur.
  spawnBot(mass, aggr, name, ambient = false, skin = 'classic') {
    const pos = this.findSpot(C.WORLD_R * 0.88, C.BOT_SPAWN_DIST, (s) => !s.isBot);
    let angle = this.rng() * TAU, near = Infinity;
    for (const o of this.snakes.values()) {
      if (o.isBot) continue;
      const d = Math.hypot(o.head.x - pos.x, o.head.y - pos.y);
      if (d < near) { near = d; angle = Math.atan2(pos.y - o.head.y, pos.x - o.head.x) + (this.rng() - 0.5) * 1.2; }
    }
    const hue = this.rng() < 0.5 ? Math.floor(this.rng() * 35) : 335 + Math.floor(this.rng() * 25);
    const s = new Snake(this.nextId++, {
      name: name || BOT_NAMES[Math.floor(this.rng() * BOT_NAMES.length)],
      hue, isBot: true, mass, x: pos.x, y: pos.y, angle, aggr, ambient, skin,
      compact: true, ghostUntil: this.time + C.BOT_SPAWN_GHOST,
    });
    this.snakes.set(s.id, s);
    return s;
  }

  // ---------- RPG ----------

  // Caractéristiques du héros sur son serpent (au départ, à chaque niveau gagné) ; full : tous ses PV
  applyHero(s, pl, full) {
    const hs = RPG.heroStats(pl.hero);
    s.maxHp = hs.maxHp;
    s.rpgDmg = hs.dmg;
    s.speedUp = pl.perks.speed + hs.spd;
    if (full) s.mass = hs.maxHp;
  }

  // Un monstre de la zone (niveau tiré dans sa fourchette)
  spawnMonster(id) {
    const d = RPG.MONSTERS[id];
    const lvl = d.lvl[0] + Math.floor(this.rng() * (d.lvl[1] - d.lvl[0] + 1));
    const mon = RPG.monsterAt(id, lvl);
    const b = this.spawnBot(mon.mass, mon.aggr, mon.name, false, mon.skin);
    if (d.hue !== undefined) b.hue = d.hue;
    b.mon = mon; b.hp = mon.hp; b.spawnMass = mon.mass;
    if (mon.boss) { b.boss = true; this.events.push({ k: 'rpgBoss', n: mon.name }); }
    return b;
  }

  updateRpg(dt) {
    const R = this.rpg, Z = R.zone, t = this.time;
    if (this.phase !== 'wave') return;
    // Les monstres de la zone : leur nombre est maintenu (un à la fois, toutes les 1,5 s)
    R.acc += dt;
    if (R.acc >= 1.5) {
      R.acc = 0;
      const count = {};
      for (const s of this.snakes.values()) if (s.mon) count[s.mon.id] = (count[s.mon.id] || 0) + 1;
      const k = 1 + 0.3 * (Math.max(1, this.players.size) - 1); // (un peu plus de monstres à plusieurs)
      const missing = Object.entries(Z.mobs).find(([id, n]) => (count[id] || 0) < Math.round(n * k));
      if (missing) this.spawnMonster(missing[0]);
      if (!count[Z.elite] && t >= R.eliteAt) this.spawnMonster(Z.elite);
      if (!count[Z.boss] && t >= R.bossAt) this.spawnMonster(Z.boss);
    }
    // Poison (Morsure venimeuse) : des dégâts chaque seconde
    for (const b of [...this.snakes.values()]) {
      if (!b.mon || !b.poison) continue;
      if (t >= b.poison.until) { b.poison = null; continue; }
      if (t < b.poison.next) continue;
      b.poison.next = t + 1;
      this.rpgDamage(b, b.poison.dps, b.poison.by, true);
    }
  }

  // Contact entre un monstre et un joueur : la tête du joueur mord, la tête du monstre blesse
  rpgContact(a, b, idx, dead) {
    const t = this.time;
    if (!a.mon && !a.isBot && b.mon) { // je mords le monstre
      if (t < (a.biteReady || 0)) return;
      a.biteReady = t + 0.4;
      const charge = a.chargeUntil > t;
      const dmg = Math.round(a.rpgDmg * (charge ? 2 : 1) * (idx < 4 ? 1.25 : 1)); // (tête contre tête : un peu plus)
      if (a.venomUntil > t) { // Morsure venimeuse
        a.venomUntil = 0;
        b.poison = { until: t + 4, next: t + 1, dps: Math.max(1, Math.round(a.rpgDmg * 0.35)), by: a };
        this.events.push({ k: 'venom', x: Math.round(b.head.x), y: Math.round(b.head.y) });
      }
      this.rpgDamage(b, dmg, a, false, charge);
    } else if (a.mon && b.playerId && !b.isSafe(t)) { // le monstre me mord
      if (t < (a.hitReady || 0) || dead.has(b)) return;
      a.hitReady = t + 0.9;
      b.mass -= a.mon.dmg;
      const h = b.head;
      this.events.push({ k: 'hurt', p: b.playerId, i: b.id, v: a.mon.dmg, x: Math.round(h.x), y: Math.round(h.y) });
      if (b.mass < C.START_MASS) dead.set(b, { killer: a, eaten: true }); // plus de vie : mangé
    }
  }

  // Un monstre perd des points de vie ; à zéro, il est battu (XP, or, objets, quêtes)
  rpgDamage(b, dmg, by, poison, crit) {
    if (!b.alive) return;
    b.hp -= dmg;
    this.events.push({ k: 'dmg', i: b.id, v: dmg, x: Math.round(b.head.x), y: Math.round(b.head.y), ...(poison ? { po: 1 } : {}), ...(crit ? { c: 1 } : {}) });
    if (b.hp > 0) return;
    this.rpgKill(b, by);
    this.killSnake(b, by && by.alive ? by : null, false, true);
  }

  // Monstre battu : chaque joueur tout proche (coop) gagne l'XP et l'or, compte le monstre pour ses quêtes
  // et peut trouver un objet
  rpgKill(b, by) {
    const m = b.mon, R = this.rpg;
    if (m.elite) R.eliteAt = this.time + 60;
    if (m.boss) { R.bossAt = this.time + 120; this.events.push({ k: 'rpgBossDown', n: m.name }); }
    for (const pl of this.players.values()) {
      const s = pl.snakeId && this.snakes.get(pl.snakeId);
      const near = s && Math.hypot(s.head.x - b.head.x, s.head.y - b.head.y) < 1200;
      if (!near && !(by && by.playerId === pl.id)) continue;
      const r = pl.stats.rpg || (pl.stats.rpg = { xp: 0, gold: 0, kills: {}, items: [] });
      r.xp += m.xp; r.gold += m.gold;
      r.kills[m.id] = (r.kills[m.id] || 0) + 1;
      this.events.push({ k: 'xp', p: pl.id, v: m.xp, g: m.gold, x: Math.round(b.head.x), y: Math.round(b.head.y) });
      // Niveau gagné en pleine partie : plus fort tout de suite, et soigné
      const ups = RPG.addXp(pl.hero, m.xp);
      if (ups && s) { this.applyHero(s, pl, true); this.events.push({ k: 'lvl', p: pl.id, lvl: pl.hero.lvl, x: Math.round(s.head.x), y: Math.round(s.head.y) }); }
      // Quêtes (affichage en direct ; le profil fait foi)
      for (const q of RPG.QUESTS) {
        if (q.target !== m.id || pl.hero.q[q.id] === 'done' || !pl.hero.zones.includes(q.zone)) continue;
        const n = (pl.hero.q[q.id] || 0) + 1;
        pl.hero.q[q.id] = n >= q.n ? 'done' : n;
        if (n >= q.n) this.events.push({ k: 'quest', p: pl.id, n: q.name });
      }
      // Butin
      if (this.rng() < RPG.lootChance(m)) {
        const it = RPG.makeItem(m.lvl, RPG.lootRarity(m, () => this.rng()), () => this.rng());
        if (r.items.length < 20) r.items.push(it);
        this.events.push({ k: 'loot', p: pl.id, n: it.name, r: it.rar, x: Math.round(b.head.x), y: Math.round(b.head.y) });
      }
    }
  }

  // Ce que le joueur voit de son héros : niveau, XP, PV, dégâts, compétences (recharge, -1 : pas encore),
  // quête en cours dans la zone
  heroView(pl, me) {
    const h = pl.hero, t = this.time;
    const q = RPG.QUESTS.find((x) => x.zone === this.rpg.zone.id && h.q[x.id] !== 'done');
    return {
      lv: h.lvl, xp: h.xp, xn: RPG.xpFor(h.lvl), hp: me ? Math.floor(me.mass) : 0, mh: me ? me.maxHp : RPG.heroStats(h).maxHp,
      dm: me ? me.rpgDmg : RPG.heroStats(h).dmg,
      sk: RPG.SKILLS.map((sk, i) => (h.lvl < sk.lvl ? -1 : Math.max(0, Math.round(((pl.skillReady[i] || 0) - t) * 10) / 10))),
      q: q ? [q.name, q.text, typeof h.q[q.id] === 'number' ? h.q[q.id] : 0, q.n] : null,
    };
  }

  // Compétences du héros (0 : Morsure venimeuse, 1 : Charge)
  useSkill(pid, i) {
    const pl = this.players.get(pid), sk = RPG.SKILLS[i];
    const s = pl && pl.snakeId && this.snakes.get(pl.snakeId);
    if (!this.rpg || !s || !sk || pl.hero.lvl < sk.lvl || this.time < (pl.skillReady[i] || 0)) return false;
    pl.skillReady[i] = this.time + sk.cd;
    if (sk.id === 'venom') s.venomUntil = this.time + 3;
    if (sk.id === 'charge') { s.fx[FX.DASH] = this.time + 0.6; s.chargeUntil = this.time + 0.8; }
    this.events.push({ k: 'skill', p: pid, s: sk.id, x: Math.round(s.head.x), y: Math.round(s.head.y) });
    return true;
  }

  // ---------- Manches (Classique, Infini) ----------

  isRun() { return this.mode === 'classic' || this.mode === 'endless'; }
  roundSize(n = this.wave) { return C.ROUND_BASE * C.ROUND_GROWTH ** (Math.max(1, n) - 1); }
  startSize(pl, n = this.wave) { return this.roundSize(n) * C.ROUND_START + pl.perks.startMass; }

  // Une manche : des proies (petites), quelques rivaux, et les champions à battre. La taille de tout
  // le monde suit une courbe fixe ; chaque joueur repart de la taille de départ de la manche.
  spawnRound() {
    const n = this.wave, Cn = this.roundSize(n);
    const np = Math.max(1, this.players.size), k = 1 + 0.35 * (np - 1);
    const final = this.mode === 'classic' && n > C.ROUNDS;
    for (const pl of this.players.values()) { // chaque manche repart d'une taille de départ…
      const s = pl.snakeId && this.snakes.get(pl.snakeId);
      if (s && !final) s.mass = this.startSize(pl); // … sauf le boss final : on garde sa taille de la manche 10
    }
    if (final) { // boss final
      const hp = 10 + 4 * (np - 1);
      this.raid = { hp, max: hp, phase: 1, weak: [], nextMinion: 0, nextCharge: 0, titanId: 0, early: true, final: true,
        name: 'Roi des serpents', title: 'Le Roi des serpents', skin: 'galaxy' };
      this.events.push({ k: 'wave', w: n, fin: 1 });
      this.spawnTitan();
      return;
    }
    const r = () => this.rng();
    const preys = Math.min(22, Math.round((9 + n) * k));
    const rivals = Math.min(8, Math.round((1 + n / 3) * k));
    const champs = (n <= 3 ? 1 : n <= 7 ? 2 : 3) + (np > 2 ? 1 : 0);
    for (let i = 0; i < preys; i++) this.spawnBot(Cn * (0.15 + r() * 0.25), 0.1).roundBot = true;
    for (let i = 0; i < rivals; i++) this.spawnBot(Cn * (0.45 + r() * 0.3), 0.4).roundBot = true;
    const flashy = ['dragon', 'robot', 'tiger', 'shark', 'skeleton', 'lava', 'galaxy', 'frost'];
    for (let i = 0; i < champs; i++) {
      const mass = Cn * (0.85 + r() * 0.2);
      const hydra = n % 5 === 0 && i === 0; // manches 5, 10… : un des champions est une Hydre
      const aggr = Math.min(0.8, 0.15 + n * 0.07); // chasse quand il te croise, de plus en plus au fil des manches
      const c = this.spawnBot(mass, aggr, hydra ? 'Hydre' : null, false, hydra ? 'jungle' : flashy[Math.floor(r() * flashy.length)]);
      c.champion = true; c.spawnMass = mass;
      if (hydra) { c.hydra = true; c.boss = true; }
    }
    for (const pl of this.players.values()) pl.stats.bestWave = Math.max(pl.stats.bestWave, n);
    this.events.push({ k: 'wave', w: n, ch: champs });
  }

  // Taille de référence de l'équipe : le plus gros joueur vivant (au moins une taille de départ)
  teamRef() {
    let m = 0;
    for (const s of this.snakes.values()) if (!s.isBot && s.mass > m) m = s.mass;
    for (const pl of this.players.values()) if (!pl.snakeId && (pl.lastMass || 0) * 0.6 > m) m = pl.lastMass * 0.6;
    // (plafonnée à 4 fois la taille attendue : la vague suivante ne s'emballe pas)
    return Math.max(C.START_MASS * 1.5, Math.min(m, this.expected() * 4));
  }

  // Une vague : des proies (plus petites), des rivaux (même taille) et des chasseurs (plus gros),
  // tous calés sur la taille de l'équipe. Plus les vagues avancent, plus il y a de chasseurs.
  spawnWave() {
    if (this.isRun()) { this.spawnRound(); return; }
    const n = Math.max(1, this.players.size);
    const w = this.wave;
    const egg = !!this.egg; // Défends l'œuf : des vagues plus douces (il faut aussi protéger l'œuf)
    const modeK = this.mode === 'rescue' ? 0.7 : egg ? 0.6 : 1; // moins d'ennemis
    const count = Math.min(C.MAX_BOTS, Math.round((3 + w * 2.5) * (1 + 0.35 * (n - 1)) * modeK));
    const aggr = egg ? Math.min(0.5, 0.1 + w * 0.05) : Math.min(0.85, 0.1 + w * 0.07);
    const ref = this.teamRef();
    // Chasseurs (plus gros que l'équipe) : aucun les 3 premières vagues de l'œuf, puis 15 % au plus
    const hunters = egg ? (w <= 3 ? 0 : Math.round(count * Math.min(0.15, (w - 3) * 0.04)))
      : Math.max(1, Math.round(count * Math.min(0.5, C.HUNTER_SHARE + (w - 1) * C.HUNTER_SHARE_WAVE)));
    const rivals = Math.round(count * (egg ? 0.3 : C.RIVAL_SHARE));
    const r = () => this.rng();
    const wave = [];
    for (let i = 0; i < count; i++) {
      let mass, a = aggr;
      if (i < hunters) { mass = ref * (1.2 + r() * 0.4 + Math.min(0.6, w * 0.03)); a = Math.max(0.75, aggr); }
      else if (i < hunters + rivals) mass = ref * (egg ? 0.6 + r() * 0.3 : 0.8 + r() * 0.35);
      else mass = Math.max(10, ref * (0.25 + r() * (egg ? 0.3 : 0.35)));
      wave.push([mass, a]);
    }
    // Œuf : 3 ennemis tout de suite, les autres au compte-gouttes (on n'est pas submergé d'un coup)
    const now = egg ? wave.splice(0, 3) : wave;
    for (const [mass, a] of now) this.spawnBot(mass, a).spawnMass = mass;
    this.spawnQueue = egg ? wave : [];
    this.nextQueued = this.time + C.EGG_TRICKLE;
    if (w % 10 === 0) { // l'Hydre : se divise quand on la coupe
      const m = Math.max(120 + w * 25, ref * 2.2);
      const hy = this.spawnBot(m, 0.9, 'Hydre', false, 'jungle');
      hy.boss = true; hy.hydra = true; hy.spawnMass = m;
    } else if (w % 5 === 0) { // (œuf : un Léviathan plus raisonnable pour la vague finale)
      this.spawnBot(egg ? Math.max(100, ref * 1.3) : Math.max(120 + w * 25, ref * 2.2), egg ? 0.5 : 0.9, 'Léviathan').boss = true;
    }
    for (const pl of this.players.values()) pl.stats.bestWave = Math.max(pl.stats.bestWave, w);
    this.events.push({ k: 'wave', w });
  }

  spawnFood(x, y, v) {
    if (this.food.length >= C.FOOD_MAX) return;
    if (x === undefined) {
      const p = this.randomInDisk(C.WORLD_R - 20);
      x = p.x; y = p.y;
      const r = this.rng();
      v = r < 0.6 ? 1 : r < 0.9 ? 2 : 3;
    }
    this.food.push({
      id: this.nextFoodId = (this.nextFoodId || 0) + 1, // identifiant stable : le client lisse son mouvement (aimant)
      x, y, v,
      r: Math.min(12, 3.5 + Math.sqrt(v) * 2.2),
      h: Math.floor(this.rng() * 360),
      eaten: false,
    });
  }

  // ---------- Boucle ----------

  step(dt) {
    this.time += dt;
    this.tick++;
    for (const s of this.snakes.values()) this.moveSnake(s, dt);
    this.rebuildGrid();
    this.magnets(dt);
    this.eatFood();
    this.pickPowerups();
    this.collide();
    this.updateMode(dt);
    for (const s of this.snakes.values()) {
      if (s.isBot && (this.tick + s.id) % 2 === 0) this.think(s);
    }
    let missing = C.FOOD_TARGET - this.food.length;
    while (missing-- > 0) this.spawnFood();
    this.updatePowerups();
    this.updateAmbient();
    this.updateEvent(dt);
    this.updateOffers(dt);
    // Plafond de taille des bots (le Léviathan est un boss : pas de plafond)
    const baseCap = C.BOT_CAP + this.wave * C.BOT_CAP_WAVE;
    for (const s of this.snakes.values()) {
      if (s.mon) { s.mass = s.mon.mass; continue; } // RPG : un monstre garde sa taille (sa vie, c'est sa barre de vie)
      if (s.maxHp && s.mass > s.maxHp) s.mass = s.maxHp; // RPG : la nourriture soigne jusqu'au maximum
      if (s.isBot) { // filet de sécurité
        const cap = Math.max(baseCap, (s.spawnMass || 0) * 1.3);
        if (!s.boss && s.mass > cap * 2) s.mass = cap * 2;
        continue;
      }
      const pl = this.players.get(s.playerId);
      if (lv(s, 'regen')) s.mass += 2 * lv(s, 'regen') * dt * this.growth(s); // Régénération
      if (s.mass > C.MAX_MASS) s.mass = C.MAX_MASS;
      if (pl && s.mass > pl.stats.maxLen) pl.stats.maxLen = Math.floor(s.mass);
    }
    this.updatePhase();
  }

  // ---------- Bonus ----------

  // Rôdeurs : la carte n'est jamais vide. Tailles variées, peu agressifs, ils grossissent un peu
  // avec les vagues. Ils réapparaissent quand ils meurent.
  updateAmbient() {
    if (this.phase === 'over' || this.phase === 'lobby' || this.time < this.nextAmbient) return;
    let n = 0;
    for (const s of this.snakes.values()) if (s.ambient) n++;
    if (n >= this.ambientTarget) return;
    this.nextAmbient = this.time + C.AMBIENT_EVERY;
    const w = this.wave;
    // Une fois sur deux, le rôdeur porte un skin au hasard : la carte est plus variée
    const skin = this.rng() < 0.5 ? SKINS[1 + Math.floor(this.rng() * (SKINS.length - 1))] : 'classic';
    // Un rôdeur sur trois est un « costaud » de la taille de l'équipe : entre les vagues aussi, il y a du danger
    if (this.rng() < 0.33) {
      const mass = (this.isRun() ? this.roundSize(Math.max(1, w)) * 0.6 : this.teamRef()) * (0.5 + this.rng() * 0.8);
      this.spawnBot(mass, 0.6, null, true, skin).spawnMass = mass;
    } else {
      this.spawnBot(8 + this.rng() * (22 + w * 6), Math.min(0.5, 0.05 + w * 0.03), null, true, skin);
    }
  }

  // Croissance d'un bot : normale jusqu'à 60 % de sa taille visée, puis de plus en plus lente
  // (35 % à la taille visée, 10 % au-delà de 1,5 fois). Joueurs et Léviathan : toujours normale.
  // Taille attendue d'un joueur à cette vague : la croissance reste exponentielle mais douce
  expected() { return this.isRun() ? this.roundSize() : C.EXPECT_BASE * C.EXPECT_GROWTH ** Math.max(1, this.wave); }

  growth(s) {
    if (!s.isBot) { // joueur : pleine croissance jusqu'à 1,5 fois la taille attendue, puis de moins en moins
      // Jamais moins de 25 % : on ne reste pas bloqué à un chiffre. Pas d'emballement pour autant,
      // car les bots ne suivent la taille du joueur que jusqu'à 4 fois la taille attendue (teamRef).
      const x = s.mass / this.expected();
      return x <= 1.5 ? 1 : Math.max(0.25, 1 - (x - 1.5) * 0.5);
    }
    if (s.champion) return 0; // un champion ne grossit pas : la cible ne s'éloigne pas
    if (s.boss) return 1;
    const cap = Math.max(C.BOT_CAP + this.wave * C.BOT_CAP_WAVE, (s.spawnMass || 0) * 1.3);
    const x = s.mass / cap;
    if (x <= 0.6) return 1;
    return Math.max(0.1, 1 - (x - 0.6) * 1.65);
  }

  // ---------- Statistiques de partie (méta-progression) ----------

  stat(snake, key) {
    const pl = snake.playerId && this.players.get(snake.playerId);
    if (pl) pl.stats[key]++;
  }

  // Combo : manger ou couper plusieurs serpents d'affilée (moins de COMBO_WINDOW s entre deux).
  // Chaque coup rapporte base × combo points à l'équipe ; l'événement « hit » sert aux effets du client.
  hit(snake, kind, base, x, y) {
    const pl = snake.playerId && this.players.get(snake.playerId);
    if (!pl) return;
    pl.combo = this.time < pl.comboUntil ? pl.combo + 1 : 1;
    pl.comboUntil = this.time + C.COMBO_WINDOW + 1.5 * lv(snake, 'combo'); // Combo infini
    pl.stats.maxCombo = Math.max(pl.stats.maxCombo, pl.combo);
    const gain = Math.floor(base * pl.combo);
    this.score += gain;
    this.events.push({ k: 'hit', p: pl.id, t: kind, c: pl.combo, g: gain, x: Math.round(x), y: Math.round(y) });
  }

  // Série : plusieurs serpents mangés d'affilée. DOUBLE, TRIPLE… : un bonus de longueur qui grimpe
  // (+15 % de la proie par cran) et des pièces dès le TRIPLE (une par cran, 4 au plus)
  streak(snake, prey) {
    const pl = this.players.get(snake.playerId);
    if (!pl) return;
    pl.streak = this.time < (pl.streakUntil || 0) ? pl.streak + 1 : 1;
    pl.streakUntil = this.time + C.STREAK_WINDOW;
    const n = pl.streak;
    if (n < 2) return;
    snake.mass += prey.mass * C.EAT_GAIN * 0.15 * Math.min(5, n - 1) * this.growth(snake);
    const coins = n >= 3 ? Math.min(4, n - 2) : 0;
    pl.stats.coins += coins;
    this.events.push({ k: 'streak', p: pl.id, n, c: coins, x: Math.round(snake.head.x), y: Math.round(snake.head.y) });
  }

  // Statistiques accumulées depuis le dernier crédit, sans les remettre à zéro (sauvegarde en cours de partie)
  peekStats(pid) {
    const pl = this.players.get(pid);
    if (!pl || pl.overTaken) return null;
    return { ...pl.stats, score: Math.floor(this.score), team: Math.max(1, this.peak || 0), boons: { ...pl.boons }, mode: this.mode };
  }

  // Statistiques accumulées depuis le dernier crédit, puis remise à zéro
  takeStats(pid) {
    const pl = this.players.get(pid);
    if (!pl) return null;
    // Fin de partie : on crédite une seule fois (pas les secondes jouées après, en quittant)
    if (this.phase === 'over') { if (pl.overTaken) return null; pl.overTaken = true; }
    // score de l'équipe (classement) ; team = nombre de joueurs de la partie (classement solo ou multi)
    const st = { ...pl.stats, score: Math.floor(this.score), team: Math.max(1, this.peak || 0), boons: { ...pl.boons }, mode: this.mode };
    pl.stats = { eats: 0, cuts: 0, pickups: 0, coins: 0, win: 0, bestWave: this.phase === 'over' ? 0 : this.wave, maxLen: 0, maxCombo: 0 };
    return st;
  }

  // ---------- Événements : Pluie de pièces et Frénésie ----------

  updateEvent(dt) {
    const t = this.time;
    if (this.phase === 'over' || this.phase === 'lobby' || !this.players.size || this.rpg) { this.event = null; return; }
    if (this.event && t >= this.event.until) {
      this.events.push({ k: 'evEnd', t: this.event.k });
      this.event = null;
    }
    if (this.event && this.event.k === 'rain') {
      this.rainAcc += dt * C.RAIN_RATE;
      while (this.rainAcc >= 1) {
        this.rainAcc--;
        const a = this.rng() * TAU, d = Math.sqrt(this.rng()) * C.RAIN_R;
        this.spawnCoin(this.event.x + Math.cos(a) * d, this.event.y + Math.sin(a) * d);
      }
    }
    if (this.coinExpire && t > this.coinExpire) { // les pièces oubliées finissent par disparaître
      this.coinExpire = 0;
      const food = this.food;
      let j = 0;
      for (let i = 0; i < food.length; i++) if (!food[i].coin) food[j++] = food[i];
      food.length = j;
    }
    if (!this.event && t >= this.nextEvent) this.startEvent(
      this.lastEvent === 'rain' ? 'frenzy' : this.lastEvent === 'frenzy' ? 'rain' : this.rng() < 0.5 ? 'rain' : 'frenzy');
  }

  startEvent(k) {
    const t = this.time;
    let x = 0, y = 0;
    if (k === 'rain') { // pas trop loin des joueurs, mais il faut quand même foncer
      const p = this.randomInDisk(C.WORLD_R * 0.6);
      x = p.x; y = p.y;
    }
    this.event = { k, until: t + (k === 'rain' ? C.RAIN_DUR : C.FRENZY_DUR), x, y };
    if (k === 'rain') this.coinExpire = this.event.until + 20;
    this.lastEvent = k;
    this.rainAcc = 0;
    this.nextEvent = this.event.until + C.EVENT_EVERY + this.rng() * 30;
    this.events.push({ k: 'event', t: k, x: Math.round(x), y: Math.round(y) });
  }

  spawnCoin(x, y) {
    if (this.food.length >= C.FOOD_MAX) return;
    this.food.push({ id: this.nextFoodId = (this.nextFoodId || 0) + 1, x, y, v: 2, r: 13, h: 45, coin: true, eaten: false });
  }

  // ---------- Modes coopératifs (prototypes) ----------

  setupMode() {
    this.links = []; this.egg = null; this.raid = null; this.rescue = null; this.adv = null;
    this.mods = {}; this.zones = null; this.wind = null; this.blizzard = null; this.trail = null;
    this.spawnQueue = []; // Défends l'œuf : ennemis qui arrivent au compte-gouttes
    this.ambientTarget = C.AMBIENT_BOTS;
    this.eggWaves = C.EGG_WAVES;
    if (this.mode === 'egg') this.egg = { x: 0, y: 0, r: C.EGG_R, hp: C.EGG_HP, max: C.EGG_HP };
    this.rpg = null;
    if (this.mode === 'rpg') { // RPG : une zone, ses monstres (maintenus), son élite et son boss
      const zone = RPG.ZONE[this.level] || RPG.ZONES[0];
      this.level = zone.id;
      this.rpg = { zone, eliteAt: 20, bossAt: 45, acc: 0 };
      this.ambientTarget = 0;
    }
    if (this.mode === 'adventure') {
      const def = LEVEL[this.level] || LEVEL.f1;
      const wave0 = def.wave0 || 0; // difficulté du chapitre : on démarre à une vague plus avancée
      this.adv = { def, start: 0, deaths: 0, eats: 0, coins: 0, maxLen: 0, nextWave: 0, acc: 0, wave0 };
      if (def.kind === 'egg') { this.egg = { x: 0, y: 0, r: C.EGG_R, hp: C.EGG_HP, max: C.EGG_HP }; this.eggWaves = wave0 + def.n; }
      if (def.kind === 'boss') {
        const hp = def.hp + 4 * Math.max(0, this.players.size - 1);
        this.raid = {
          hp, max: hp, phase: 1, weak: [], nextMinion: 0, nextCharge: 0, titanId: 0, early: true,
          name: def.bossName, title: def.name, skin: def.skin, burrow: !!def.burrow, frost: !!def.frost, nextBurrow: 0, up: 0,
        };
      }
      // Règles du chapitre
      this.mods = def.mods || {};
      if (this.mods.quicksand) { // sables mouvants : des zones qui ralentissent, loin du centre
        this.zones = [];
        for (let i = 0; i < this.mods.quicksand; i++) {
          const p = this.randomInDisk(C.WORLD_R * 0.78);
          if (Math.hypot(p.x, p.y) < 500) { i--; continue; }
          this.zones.push({ x: p.x, y: p.y, r: 220 + this.rng() * 120 });
        }
      }
      if (this.mods.wind) this.wind = { on: false, next: this.time + 15, until: 0, dx: 0, dy: 0 };
      if (this.mods.blizzard) this.blizzard = { on: false, next: this.time + 15, until: 0 };
      if (def.frost) this.trail = [];
      for (const pl of this.players.values()) { // sol glissant : on tourne moins vite
        const sn = pl.snakeId && this.snakes.get(pl.snakeId);
        if (sn) sn.turnMul = this.mods.ice ? 0.3 : 1;
      }
      this.ambientTarget = def.kind === 'boss' ? 6 : def.kind === 'survive' || def.kind === 'egg' ? 8 : 10;
    }
    if (this.mode === 'raid') {
      const hp = 10 + 4 * Math.max(0, this.players.size - 1);
      this.raid = { hp, max: hp, phase: 1, weak: [], nextMinion: 0, nextCharge: 0, titanId: 0 };
      this.ambientTarget = 8;
    }
    if (this.mode === 'rescue') this.rescue = { saved: 0, goal: C.RESCUE_GOAL, cages: [], nextCage: 0 };
    if (this.mode === 'roles') { // rôles par défaut : le premier Gardien, les autres Éclaireurs
      const pls = [...this.players.values()];
      if (pls.length && !pls.some((p) => p.role === 'guard')) pls[0].role = 'guard';
      for (const pl of pls) {
        if (!pl.role) pl.role = 'scout';
        const sn = pl.snakeId && this.snakes.get(pl.snakeId);
        if (sn) this.applyRole(sn, pl);
      }
    }
  }

  updateMode(dt) {
    if (this.phase === 'lobby' || this.phase === 'over') return;
    if (this.mode === 'tether') this.updateTether();
    else if (this.mode === 'egg') this.updateEgg();
    else if (this.mode === 'raid') this.updateRaid();
    else if (this.mode === 'roles') this.updateRoles(dt);
    else if (this.mode === 'rescue') this.updateRescue();
    else if (this.mode === 'adventure') this.updateAdventure(dt);
    else if (this.rpg) this.updateRpg(dt);
    else if (this.raid) this.updateRaid(); // boss final du Classique
  }

  // Fin de partie gagnée (modes avec un objectif) : récompense et retour au salon
  win(text) {
    this.phase = 'over';
    this.phaseEnd = this.time + C.GAMEOVER_DELAY;
    this.score += 2000;
    const stars = this.adv ? this.advStars() : 0;
    for (const pl of this.players.values()) {
      pl.stats.win = 1;
      if (this.adv) pl.stats.adv = { id: this.adv.def.id, stars }; // Aventure : étoiles gagnées
    }
    this.events.push({ k: 'over', w: this.wave, sc: Math.floor(this.score), win: 1, txt: text, ...(stars ? { st: stars } : {}) });
  }

  // ---------- Aventure ----------

  // Étoiles : réussite, sans perdre de vie, défi bonus (temps ou longueur)
  advStars() {
    const A = this.adv, s3 = A.def.s3;
    const third = s3.t ? this.time - A.start <= s3.t : A.maxLen >= s3.len;
    return 1 + (A.deaths === 0 ? 1 : 0) + (third ? 1 : 0);
  }

  // Le niveau commence (fin de la préparation)
  startAdventure() {
    const A = this.adv, k = A.def.kind;
    A.start = this.time;
    // À plusieurs, les objectifs d'équipe grandissent (+60 % par joueur en plus) : serpents à manger, pièces
    const np = Math.max(1, this.players.size);
    A.goal = k === 'eat' || k === 'coins' ? Math.round(A.def.n * (1 + 0.6 * (np - 1))) : A.def.n;
    if (A.wave0) this.wave = A.wave0 + 1; // chapitre plus avancé : des vagues plus fortes
    if (k === 'eat') this.advBots();
    if (k === 'survive' || k === 'egg') this.spawnWave();
    if (k === 'survive') A.nextWave = this.time + 25;
    if (k === 'boss') this.spawnTitan();
  }

  // Chasse au Python : toujours 6 serpents à manger, plutôt petits
  advBots() {
    let n = 0;
    for (const s of this.snakes.values()) if (enemy(s) && !s.ambient) n++;
    const k = this.adv.def.botK || 1; // chapitres avancés : des proies plus costaudes et plus mordantes
    for (; n < 6; n++) this.spawnBot((10 + this.rng() * Math.max(20, this.teamRef() * 0.7)) * k, Math.min(0.8, 0.3 * k));
  }

  // Règles des chapitres : tempêtes, blizzard, traînée gelée, boss qui s'enfouit
  updateChapter(dt) {
    const t = this.time;
    const W = this.wind;
    if (W) {
      if (!W.on && t >= W.next) {
        const a = this.rng() * TAU;
        Object.assign(W, { on: true, until: t + 8, dx: Math.cos(a) * 130, dy: Math.sin(a) * 130 });
        this.events.push({ k: 'storm', t: 'wind', a: Math.round(a * 100) / 100 });
      } else if (W.on && t >= W.until) { W.on = false; W.next = t + 16 + this.rng() * 8; }
    }
    const B = this.blizzard;
    if (B) {
      if (!B.on && t >= B.next) { B.on = true; B.until = t + 7; this.events.push({ k: 'storm', t: 'blizzard' }); }
      else if (B.on && t >= B.until) { B.on = false; B.next = t + 16 + this.rng() * 8; }
    }
    const ti = this.titan();
    if (this.trail && ti && !ti.hidden) { // Serpent de givre : traînée gelée derrière lui
      const tail = ti.parts[Math.min(ti.parts.length - 1, 12)];
      const last = this.trail[this.trail.length - 1];
      if (!last || Math.hypot(last.x - tail.x, last.y - tail.y) > 50) this.trail.push({ x: tail.x, y: tail.y, t });
      while (this.trail.length && t - this.trail[0].t > 9) this.trail.shift();
      for (const s of this.snakes.values()) {
        if (s.isBot) continue;
        const h = s.head;
        if (this.trail.some((p) => (p.x - h.x) ** 2 + (p.y - h.y) ** 2 < 70 * 70)) {
          if (!(s.slowUntil > t)) this.events.push({ k: 'frozen', p: s.playerId, x: Math.round(h.x), y: Math.round(h.y) });
          s.slowUntil = t + 1.5;
        }
      }
    }
    const R = this.raid;
    if (R && R.burrow && ti) { // Ver des sables : s'enfouit, puis resurgit près d'un joueur
      if (!ti.hidden && t >= R.nextBurrow && R.nextBurrow && !(R.openUntil > t) && !R.chargeEnd) {
        ti.hidden = true; ti.ghostUntil = t + 4; R.up = t + 4;
        this.events.push({ k: 'burrow', x: Math.round(ti.head.x), y: Math.round(ti.head.y) });
      } else if (ti.hidden && t >= R.up) {
        const humans = [...this.snakes.values()].filter((s) => !s.isBot);
        const target = humans[Math.floor(this.rng() * humans.length)];
        if (target) {
          const a = this.rng() * TAU;
          const x = target.head.x + Math.cos(a) * 520, y = target.head.y + Math.sin(a) * 520;
          const d = Math.hypot(x, y), lim = C.WORLD_R * 0.75;
          const k = d > lim ? lim / d : 1;
          ti.coil(x * k, y * k, Math.atan2(target.head.y - y * k, target.head.x - x * k));
        }
        ti.hidden = false; ti.ghostUntil = t + 0.6;
        R.nextBurrow = t + (R.phase === 3 ? 8 : 12);
        this.events.push({ k: 'emerge', x: Math.round(ti.head.x), y: Math.round(ti.head.y) });
      }
      if (!R.nextBurrow) R.nextBurrow = t + 10;
    }
  }

  updateAdventure(dt) {
    const A = this.adv, def = A.def, t = this.time;
    if (this.phase === 'wave') this.updateChapter(dt);
    for (const s of this.snakes.values()) if (!s.isBot && s.mass > A.maxLen) A.maxLen = s.mass;
    if (this.egg) this.updateEgg();
    if (this.raid) this.updateRaid();
    if (this.phase !== 'wave') return;
    const done = (txt) => this.win(txt);
    if (def.kind === 'length' && A.maxLen >= def.n) done(`${def.n} de long atteint !`);
    else if (def.kind === 'eat') {
      this.advBots();
      if (A.eats >= A.goal) done(`${A.goal} serpents mangés !`);
    } else if (def.kind === 'coins') {
      A.acc += dt;
      if (A.acc >= 0.5) {
        A.acc = 0;
        if (this.food.filter((f) => f.coin).length < 45) { const p = this.randomInDisk(C.WORLD_R * 0.7); this.spawnCoin(p.x, p.y); }
      }
      if (A.coins >= A.goal) done(`${A.goal} pièces ramassées !`);
    } else if (def.kind === 'survive') {
      if (t >= A.nextWave) { this.wave++; this.spawnWave(); A.nextWave = t + 25; }
      if (t - A.start >= def.n) done('Tu as tenu bon !');
    }
  }

  lose(text) {
    this.phase = 'over';
    this.phaseEnd = this.time + C.GAMEOVER_DELAY;
    this.events.push({ k: 'over', w: this.wave, sc: Math.floor(this.score), txt: text });
  }

  // --- Attelage : un rayon entre les têtes des joueurs (dans l'ordre d'arrivée) coupe les ennemis
  updateTether() {
    const t = this.time;
    const heads = [...this.players.values()].map((pl) => pl.snakeId && this.snakes.get(pl.snakeId)).filter(Boolean);
    this.links = [];
    for (let i = 0; i + 1 < heads.length; i++) {
      const A = heads[i], B = heads[i + 1];
      const ax = A.head.x, ay = A.head.y, bx = B.head.x, by = B.head.y;
      const on = Math.hypot(bx - ax, by - ay) <= C.TETHER_MAX;
      this.links.push([A.id, B.id, on ? 1 : 0]);
      if (!on) continue;
      for (const b of [...this.snakes.values()]) {
        if (!enemy(b) || !b.alive || b.isSafe(t) || t < (b.zapCd || 0)) continue;
        if (b.maxX < Math.min(ax, bx) - 60 || b.minX > Math.max(ax, bx) + 60
          || b.maxY < Math.min(ay, by) - 60 || b.minY > Math.max(ay, by) + 60) continue;
        let idx = -1;
        for (let k = 0; k < b.parts.length; k += 2) {
          const q = b.parts[k];
          if (distSeg(q.x, q.y, ax, ay, bx, by) < b.r * 0.8 + 6) { idx = k; break; }
        }
        if (idx < 0) continue;
        b.zapCd = t + 0.4;
        const by_ = Math.hypot(b.parts[idx].x - ax, b.parts[idx].y - ay) < Math.hypot(b.parts[idx].x - bx, b.parts[idx].y - by) ? A : B;
        this.events.push({ k: 'zap', x: Math.round(b.parts[idx].x), y: Math.round(b.parts[idx].y) });
        if (b.titan) continue;
        if (idx < Math.max(4, b.parts.length * C.HEAD_ZONE)) { // tête tranchée : le serpent est détruit
          this.stat(by_, 'eats');
          this.hit(by_, 'eat', 20 + Math.floor(b.mass / 2), b.head.x, b.head.y);
          this.killSnake(b, by_, false, false);
        } else this.cutSnake(b, idx, by_);
      }
    }
  }

  // --- Défends l'œuf : un ennemi qui l'atteint l'abîme (et disparaît)
  updateEgg() {
    const e = this.egg;
    if (this.spawnQueue && this.spawnQueue.length && this.phase === 'wave' && this.time >= this.nextQueued) {
      const [mass, a] = this.spawnQueue.shift(); // le suivant arrive
      this.spawnBot(mass, a).spawnMass = mass;
      this.nextQueued = this.time + C.EGG_TRICKLE;
    }
    for (const b of [...this.snakes.values()]) {
      if (!enemy(b) || b.ambient || !b.alive) continue;
      const h = b.head;
      if (Math.hypot(h.x - e.x, h.y - e.y) > e.r + b.r) continue;
      const dmg = Math.max(6, Math.min(18, Math.round(6 + Math.sqrt(b.mass) / 4))); // (sans défense, l'œuf tombe)
      e.hp = Math.max(0, e.hp - dmg);
      this.events.push({ k: 'eggHit', d: dmg, x: Math.round(h.x), y: Math.round(h.y) });
      this.killSnake(b, null, true, false);
      if (e.hp <= 0) { this.lose("L'œuf a été détruit"); return; }
    }
  }

  // --- Raid : le Titan, ses points faibles, ses phases et ses sbires
  spawnTitan() {
    const R0 = this.raid;
    const mass = R0.final ? this.roundSize(C.ROUNDS) * 3 : R0.early ? Math.max(900, this.teamRef() * 4) : Math.max(C.RAID_MASS, this.teamRef() * 4);
    const ti = this.spawnBot(mass, 0.6, R0.name || 'Titan', false, R0.skin || 'lava');
    ti.titan = true; ti.boss = true; ti.spawnMass = mass;
    this.raid.titanId = ti.id;
    this.raid.mass = mass;
    this.raid.weak = [0.3, 0.55, 0.8].map((f) => ({ f, down: 0 }));
    this.raid.nextCharge = this.time + 4; this.raid.chargeEnd = 0; this.raid.openUntil = 0; // première charge
    // Être grand compte quand même : au-delà de « armor », sa morsure coupe en deux au lieu de tuer ;
    // au-delà de « big », chaque coup sur un point faible lui retire 2 vies
    this.raid.armor = Math.round(mass * 0.12); this.raid.big = Math.round(mass * 0.35);
    this.events.push({ k: 'raid', ph: 1, n: R0.title || 'Le Titan' });
  }

  titan() { return this.raid && this.snakes.get(this.raid.titanId); }

  // Une tête de joueur touche le Titan : sur un point faible, ça le blesse (et on rebondit) ; sinon règles normales
  hitWeakPoint(a, ti, idx) {
    const t = this.time;
    const n = ti.parts.length;
    const open = this.raid.openUntil > t; // points faibles ouverts seulement quand il est étourdi
    for (const w of this.raid.weak) {
      if (!open || t < w.down || Math.abs(idx - Math.floor(w.f * n)) > 4) continue;
      const dmg = a.eff(t) >= this.raid.big ? 2 : 1; // un grand serpent frappe plus fort
      this.raid.hp = Math.max(0, this.raid.hp - dmg);
      w.down = this.raid.openUntil; // fermé jusqu'au prochain étourdissement
      w.f = 0.2 + this.rng() * 0.7; // il réapparaîtra ailleurs
      a.ghostUntil = t + 0.8; // on rebondit sans risque
      a.angle = a.targetAngle = normAngle(a.angle + Math.PI);
      const p = ti.parts[idx];
      this.stat(a, 'cuts');
      this.hit(a, 'cut', 100, p.x, p.y);
      this.events.push({ k: 'weak', p: a.playerId, i: ti.id, x: Math.round(p.x), y: Math.round(p.y), hp: this.raid.hp, d: dmg });
      if (this.raid.hp <= 0) this.titanDown(ti);
      return true;
    }
    return a.has(FX.DASH, t); // en Dash, on traverse le Titan sans risque
  }

  // Tête contre le corps blindé du boss : on rebondit et on perd un peu de longueur
  bonk(a, ti, idx) {
    const t = this.time, p = ti.parts[idx];
    a.angle = a.targetAngle = Math.atan2(a.head.y - p.y, a.head.x - p.x);
    a.ghostUntil = t + 0.6;
    a.mass = Math.max(C.START_MASS, a.mass * 0.92);
    if (!(a.bonkMsg > t)) { // (un seul message de temps en temps)
      a.bonkMsg = t + 2;
      this.events.push({ k: 'bonk', p: a.playerId, i: a.id, x: Math.round(p.x), y: Math.round(p.y) });
    }
  }

  // Morsure du boss sur un serpent assez long : il perd la moitié de sa longueur (en boules à rattraper)
  bite(s, ti) {
    const t = this.time, lost = s.mass * 0.5;
    s.mass -= lost;
    const n = 6, v = (lost * C.CHUNK_KEEP) / n, r = Math.max(14, s.r * 0.95);
    for (let i = 0; i < n; i++) {
      const p = s.parts[Math.min(s.parts.length - 1, Math.floor((0.3 + 0.7 * i / n) * s.parts.length))];
      this.spawnChunk(p.x + (this.rng() - 0.5) * 60, p.y + (this.rng() - 0.5) * 60, v, r, s);
    }
    s.angle = s.targetAngle = Math.atan2(s.head.y - ti.head.y, s.head.x - ti.head.x); // projeté loin de la tête
    s.ghostUntil = t + 1.2;
    this.events.push({ k: 'bite', p: s.playerId, i: s.id, x: Math.round(s.head.x), y: Math.round(s.head.y), h: s.hue });
  }

  titanDown(ti) {
    for (let i = 0; i < 40; i++) {
      const p = ti.parts[Math.floor(this.rng() * ti.parts.length)];
      this.spawnCoin(p.x + (this.rng() - 0.5) * 80, p.y + (this.rng() - 0.5) * 80);
    }
    this.coinExpire = Math.max(this.coinExpire || 0, this.time + 25);
    this.killSnake(ti, null, false, false);
    this.win(this.raid.final ? 'Le Roi des serpents est vaincu !' : 'Le Titan est vaincu !');
  }

  updateRaid() {
    const R = this.raid, ti = this.titan(), t = this.time;
    if (!ti) return;
    ti.mass = R.mass; // le Titan ne grossit ni ne rapetisse
    const ph = R.hp / R.max > 0.66 ? 1 : R.hp / R.max > 0.33 ? 2 : 3;
    if (ph !== R.phase) {
      R.phase = ph;
      ti.turnMul = ph === 3 ? 1.6 : 1.2;
      this.events.push({ k: 'raid', ph, n: R.title || 'Le Titan' });
      this.offerAll(ph === 3); // un pouvoir à chaque nouvelle phase
    }
    // Le combat : il annonce sa charge (cercle rouge), fonce, puis reste étourdi quelques secondes.
    // Ses points faibles ne s'ouvrent que pendant l'étourdissement : la taille ne compte pas, il faut
    // esquiver la charge puis contre-attaquer.
    if (R.chargeEnd && t >= R.chargeEnd) {
      R.chargeEnd = 0;
      const stun = ph === 3 ? 4 : ph === 2 ? 4.5 : 5;
      R.openUntil = t + stun;
      R.nextCharge = R.openUntil + (ph === 3 ? 2 : ph === 2 ? 3 : 4);
      for (const w of R.weak) w.down = 0; // tous ses points faibles s'ouvrent
      this.events.push({ k: 'daze', x: Math.round(ti.head.x), y: Math.round(ti.head.y), d: stun });
    } else if (!R.chargeEnd && !(R.openUntil > t) && !ti.hidden && t >= R.nextCharge) {
      if (this.chargeAt(ti)) R.chargeEnd = ti.sprintAt + ti.sprintDur;
      else R.nextCharge = t + 0.5; // personne à portée : il s'approche d'abord
    }
    if (t >= R.nextMinion) { // sbires, dès le début : de quoi grossir pendant le combat
      R.nextMinion = t + (ph === 3 ? 8 : 11);
      const tail = ti.parts[ti.parts.length - 1];
      // Des sbires plus petits que les joueurs : les manger fait regrossir (la longueur protège du boss)
      if (!R.minionMsg) { R.minionMsg = 1; this.events.push({ k: 'minions' }); }
      for (let i = 0; i < ph + 1; i++) {
        const m = this.spawnBot(this.teamRef() * (0.25 + this.rng() * 0.3), 0.5);
        m.parts.forEach((q) => { q.x = tail.x + (this.rng() - 0.5) * 60; q.y = tail.y + (this.rng() - 0.5) * 60; });
        m.ghostUntil = t + 1.5;
      }
    }
  }

  thinkTitan(b) {
    const R = this.raid, t = this.time;
    b.aggr = R.openUntil > t ? 0 : 1; // étourdi : il ne chasse plus
  }

  // Charge du boss : annoncée (0,8 s d'élan, cercle rouge), droit vers le joueur le plus proche
  chargeAt(ti) {
    let best = null, bd = Infinity;
    for (const s of this.snakes.values()) {
      if (s.isBot || !s.alive) continue;
      const d = Math.hypot(s.head.x - ti.head.x, s.head.y - ti.head.y);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best || bd > 950) return false; // il charge seulement quand on le voit venir
    ti.angle = ti.targetAngle = ti.chargeAngle = Math.atan2(best.head.y - ti.head.y, best.head.x - ti.head.x);
    this.botSprint(ti, 1.5, 0.8);
    return true;
  }

  // --- Gardien et Éclaireur
  applyRole(s, pl) {
    s.role = pl.role || 'scout';
    if (s.role === 'guard') {
      s.mass = Math.max(s.mass, C.START_MASS * 3 + pl.perks.startMass);
      s.speedUp = pl.perks.speed - 0.2;
    } else s.speedUp = pl.perks.speed + 0.3;
  }

  updateRoles(dt) {
    // Des pièces apparaissent régulièrement sur la carte
    this.coinAcc = (this.coinAcc || 0) + dt;
    if (this.coinAcc >= 1.2) {
      this.coinAcc = 0;
      if (this.food.filter((f) => f.coin).length < 60) {
        const p = this.randomInDisk(C.WORLD_R * 0.85);
        this.spawnCoin(p.x, p.y);
      }
    }
    // Un Éclaireur qui rejoint un Gardien lui confie ses pièces
    const guards = [...this.snakes.values()].filter((g) => g.role === 'guard');
    for (const sc of this.snakes.values()) {
      if (sc.role !== 'scout' || !sc.cargo) continue;
      const near = guards.some((g) => g.parts.some((q, i) => i % 3 === 0 && Math.hypot(q.x - sc.head.x, q.y - sc.head.y) < C.BANK_R));
      if (!near) continue;
      const n = sc.cargo;
      sc.cargo = 0;
      const pl = this.players.get(sc.playerId);
      if (pl) pl.stats.coins += n;
      this.score += n * C.COIN_SCORE * 2;
      this.events.push({ k: 'bank', p: sc.playerId, n, x: Math.round(sc.head.x), y: Math.round(sc.head.y) });
    }
  }

  // --- Sauvetage : cages, bébés alliés, base au centre
  updateRescue() {
    const S = this.rescue, t = this.time;
    if (S.cages.length < C.CAGES && t >= S.nextCage) {
      S.nextCage = t + 6;
      const p = this.findSpot(C.WORLD_R * 0.85, 0, () => false);
      if (Math.hypot(p.x, p.y) > C.BASE_R + 500) S.cages.push({ id: this.nextId++, x: p.x, y: p.y, hits: 0, cd: 0 });
    }
    // Coups de tête dans les cages
    for (const s of this.snakes.values()) {
      if (s.isBot) continue;
      for (let i = S.cages.length - 1; i >= 0; i--) {
        const c = S.cages[i];
        if (t < c.cd || Math.hypot(c.x - s.head.x, c.y - s.head.y) > 50 + s.r) continue;
        c.hits++;
        c.cd = t + 0.5;
        if (c.hits < 3) { this.events.push({ k: 'cage', x: Math.round(c.x), y: Math.round(c.y), n: c.hits }); continue; }
        S.cages.splice(i, 1);
        S.nextCage = Math.max(S.nextCage, t + 4);
        for (let k = 0; k < 2; k++) { // deux bébés par cage
          const baby = new Snake(this.nextId++, {
            name: 'Bébé', hue: 300, isBot: true, mass: 14, x: c.x + k * 30, y: c.y, angle: this.rng() * TAU,
            skin: 'candy', ghostUntil: t + 1.5, compact: true,
          });
          baby.ally = s.playerId;
          this.snakes.set(baby.id, baby);
        }
        this.events.push({ k: 'freed', p: s.playerId, x: Math.round(c.x), y: Math.round(c.y) });
      }
    }
    // Bébés arrivés à la base
    for (const b of [...this.snakes.values()]) {
      if (!b.ally || Math.hypot(b.head.x, b.head.y) > C.BASE_R) continue;
      b.alive = false;
      this.snakes.delete(b.id);
      S.saved++;
      this.score += 300;
      const pl = this.players.get(b.ally);
      if (pl) pl.stats.coins += 3;
      this.events.push({ k: 'saved', x: Math.round(b.head.x), y: Math.round(b.head.y), n: S.saved });
      if (S.saved >= S.goal) { this.win('Tous les bébés sont sauvés !'); return; }
    }
  }

  // Bébé allié : suit son sauveteur, mord les petits ennemis tout proches
  thinkAlly(b) {
    const h = b.head, t = this.time;
    const pl = this.players.get(b.ally);
    let lead = pl && pl.snakeId && this.snakes.get(pl.snakeId);
    if (!lead) for (const s of this.snakes.values()) if (!s.isBot) { lead = s; break; }
    let desired = b.angle;
    let prey = null, pd = 200;
    for (const s of this.snakes.values()) {
      if (!enemy(s) || s.mass >= b.mass * 0.9 || s.isSafe(t)) continue;
      const d = Math.hypot(s.head.x - h.x, s.head.y - h.y);
      if (d < pd) { pd = d; prey = s; }
    }
    if (prey) desired = Math.atan2(prey.head.y - h.y, prey.head.x - h.x);
    else if (lead) {
      const tx = lead.head.x - Math.cos(lead.angle) * (lead.r * 4 + 60), ty = lead.head.y - Math.sin(lead.angle) * (lead.r * 4 + 60);
      if (Math.hypot(tx - h.x, ty - h.y) > 40) desired = Math.atan2(ty - h.y, tx - h.x);
    }
    b.targetAngle = normAngle(desired);
    b.boost = false;
  }

  // ---------- Rogue-like : pouvoirs ----------

  offerAll(legendary) {
    if (this.rpg) return; // (RPG : le héros a ses propres compétences)
    for (const pl of this.players.values()) this.offerTo(pl, legendary);
  }

  offerTo(pl, legendary) {
    if (!this.boonsOn) return;
    const ids = drawOffer(pl.boons, this.rng, {
      multi: this.players.size > 1, legendary, count: 3 + pl.perks.choices, luck: pl.perks.luck,
    });
    pl.offer = ids.length ? { ids, until: this.time + C.OFFER_TIME, leg: legendary } : null;
  }

  // Relance (amélioration) : nouveaux pouvoirs proposés
  rerollBoon(pid) {
    const pl = this.players.get(pid);
    if (!pl || !pl.offer || !(pl.rerolls > 0)) return false;
    pl.rerolls--;
    this.offerTo(pl, pl.offer.leg);
    return true;
  }

  // Choix d'un pouvoir parmi les 3 proposés (index 0, 1 ou 2)
  pickBoon(pid, i) {
    const pl = this.players.get(pid);
    if (!pl || !pl.offer || !Number.isInteger(i)) return false;
    const id = pl.offer.ids[i];
    if (!id) return false;
    pl.boons[id] = (pl.boons[id] || 0) + 1;
    pl.offer = null;
    this.events.push({ k: 'boon', p: pid, id, n: pl.boons[id], who: pl.name });
    return true;
  }

  updateOffers() {
    for (const pl of this.players.values()) {
      if (!pl.offer) continue;
      if (this.time >= pl.offer.until) { this.pickBoon(pl.id, Math.floor(this.rng() * pl.offer.ids.length)); continue; }
      const s = pl.snakeId && this.snakes.get(pl.snakeId);
      if (s) s.ghostUntil = Math.max(s.ghostUntil, this.time + 0.4); // protégé pendant qu'il choisit
    }
  }

  // Récompenses d'un joueur qui mange un serpent : Chercheur d'or, Vampire
  eatRewards(big, small) {
    const gold = lv(big, 'treasure');
    if (gold) {
      for (let i = 0; i < 3 * gold; i++) {
        const a = this.rng() * TAU, d = 20 + this.rng() * 70;
        this.spawnCoin(small.head.x + Math.cos(a) * d, small.head.y + Math.sin(a) * d);
      }
      this.coinExpire = Math.max(this.coinExpire || 0, this.time + 25);
    }
    const vamp = lv(big, 'vampire');
    if (vamp && this.rng() < 0.08 * vamp && this.lives < C.MAX_LIVES) {
      this.lives++;
      this.events.push({ k: 'life', p: big.playerId, who: big.name });
    }
  }

  // Garde du corps : un coéquipier qui a ce pouvoir est tout près
  guarded(s) {
    for (const o of this.snakes.values()) {
      if (o === s || o.isBot || !lv(o, 'guard')) continue;
      if (Math.hypot(o.head.x - s.head.x, o.head.y - s.head.y) < C.GUARD_R) return true;
    }
    return false;
  }

  // Explosion : tout ce qui est à portée est coupé (ou détruit si la tête est prise)
  explode(s) {
    const h = s.head, R2 = C.EXPLODE_R * C.EXPLODE_R;
    const hits = [];
    for (const b of this.snakes.values()) {
      if (!b.isBot || !b.alive || b.isSafe(this.time) || b.titan) continue; // (un Titan ne tombe que par ses points faibles)
      const idx = b.parts.findIndex((p) => (p.x - h.x) ** 2 + (p.y - h.y) ** 2 < R2);
      if (idx >= 0) hits.push([b, idx]);
    }
    for (const [b, idx] of hits) {
      if (idx < 4) this.killSnake(b, s, false, false);
      else this.cutSnake(b, idx, s);
    }
    this.events.push({ k: 'boom', p: s.playerId, x: Math.round(h.x), y: Math.round(h.y), r: C.EXPLODE_R });
  }

  // Hydre : le morceau coupé repart comme un nouveau serpent (tête au bout de l'ancienne queue)
  splitHydra(s, lostParts, lost) {
    const m = lost * 0.85;
    const tail = lostParts.slice().reverse();
    const a = Math.atan2(tail[0].y - tail[1].y, tail[0].x - tail[1].x);
    const nh = new Snake(this.nextId++, {
      name: 'Hydre', hue: s.hue, isBot: true, mass: m, x: tail[0].x, y: tail[0].y, angle: a,
      aggr: s.aggr, skin: s.skin, ghostUntil: this.time + 1,
    });
    nh.parts = tail.slice(0, lengthFor(m)).map((p) => ({ x: p.x, y: p.y, s: nh }));
    nh.hydra = true; nh.boss = true; nh.spawnMass = m; nh.champion = s.champion;
    this.snakes.set(nh.id, nh);
    this.events.push({ k: 'split', x: Math.round(tail[0].x), y: Math.round(tail[0].y) });
  }

  updatePowerups() {
    const t = this.time;
    if (this.phase === 'lobby') { this.powerups = []; return; }
    this.powerups = this.powerups.filter((p) => p.until > t);
    const target = C.POWERUP_BASE + this.players.size;
    if (this.powerups.length < target && t >= this.nextPowerup) {
      this.nextPowerup = t + C.POWERUP_EVERY;
      const pos = this.randomInDisk(C.WORLD_R * 0.88);
      this.powerups.push({
        id: this.nextId++, k: Math.floor(this.rng() * POWERUPS.length),
        x: pos.x, y: pos.y, until: t + C.POWERUP_LIFE,
      });
    }
  }

  pickPowerups() {
    if (!this.powerups.length) return;
    for (const s of this.snakes.values()) {
      if (s.isBot) continue;
      const h = s.parts[0];
      const rr = s.r + C.POWERUP_PICK;
      for (let i = this.powerups.length - 1; i >= 0; i--) {
        const p = this.powerups[i];
        const dx = p.x - h.x, dy = p.y - h.y;
        if (dx * dx + dy * dy > rr * rr) continue;
        const def = POWERUPS[p.k];
        const dur = def.dur * s.bonusDur * (1 + 0.4 * lv(s, 'collector')); // Collectionneur
        s.fx[p.k] = Math.max(s.fx[p.k], this.time) + dur; // reprendre le même bonus prolonge l'effet
        this.stat(s, 'pickups');
        this.powerups.splice(i, 1);
        this.events.push({ k: 'pu', t: p.k, n: s.name, p: s.playerId, x: Math.round(p.x), y: Math.round(p.y) });
      }
    }
  }

  // Aimant : la nourriture proche glisse vers la tête
  magnets(dt) {
    const t = this.time;
    for (const s of this.snakes.values()) {
      const R = Math.max(s.has(1, t) ? s.magnetR : 0, 110 * lv(s, 'magnet'), s.role === 'scout' ? 170 : 0); // bonus, Aimant permanent, Éclaireur
      if (!R) continue;
      const R2 = R * R;
      const h = s.parts[0];
      for (const f of this.food) {
        const dx = h.x - f.x, dy = h.y - f.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > R2 || d2 < 1) continue;
        const d = Math.sqrt(d2), step = Math.min(d, C.MAGNET_PULL * dt);
        f.x += (dx / d) * step;
        f.y += (dy / d) * step;
      }
    }
  }

  inQuicksand(h) {
    for (const z of this.zones) if ((h.x - z.x) ** 2 + (h.y - z.y) ** 2 < z.r * z.r) return true;
    return false;
  }

  // Vitesse : Dash > accélération (Turbo, bots) > normale ; la Frénésie accélère tout le monde
  speedOf(s) {
    const t = this.time;
    const sprinting = !s.isBot && s.sprintUntil > t;
    let v = s.has(FX.DASH, t) ? C.DASH_SPEED
      : sprinting ? Math.max(C.SPRINT_SPEED, C.BOOST_SPEED * (1 + s.turboUp)) * (t < s.sprintUntil - C.SPRINT_DUR + C.SPRINT_KICK_T ? C.SPRINT_KICK : 1)
      : s.boosting ? (s.isBot && !s.has(FX.SPEED, t) ? C.BOT_SPRINT_SPEED : C.BOOST_SPEED * (1 + s.turboUp))
      : C.BASE_SPEED;
    if (s.sprintAt && t < s.sprintAt) v *= 0.55; // bot qui prend son élan
    v *= 1 + 0.08 * lv(s, 'speed') + s.speedUp; // Écailles lisses (pouvoir) et Vitesse (amélioration)
    if (this.zones && this.inQuicksand(s.parts[0])) v *= 0.55; // sables mouvants
    if (this.blizzard && this.blizzard.on) v *= 0.65; // blizzard
    if (s.slowUntil > this.time) v *= 0.5; // traînée gelée
    if (s.champion) v *= 0.9; // champions : plus lourds, on peut les rattraper
    if (s.mon) v *= s.mon.boss ? 0.8 : 0.86; // RPG : les monstres sont un peu plus lents (on peut fuir pour se soigner)
    if (s.titan && this.raid && this.raid.openUntil > t) v *= 0.25; // boss étourdi
    if (this.egg && s.isBot && !s.ambient && !s.ally) v *= 0.85; // ceux qui foncent sur l'œuf : le temps de les intercepter
    return this.event && this.event.k === 'frenzy' ? v * C.FRENZY_SPEED : v;
  }

  moveSnake(s, dt) {
    const r = s.r;
    const diff = normAngle(s.targetAngle - s.angle);
    const turn = turnRateFor(r, s.isBot) * (s.turnMul || 1) * dt;
    s.angle = normAngle(s.angle + clamp(diff, -turn, turn));

    const turbo = s.has(FX.SPEED, this.time);
    if (s.sprintAt && this.time >= s.sprintAt) { s.boostUntil = this.time + s.sprintDur; s.sprintAt = 0; } // fin de l'élan : il fonce
    const sprint = s.sprintUntil > this.time; // sprint du joueur (gratuit)
    s.boosting = turbo || sprint || (s.boost && s.mass > C.MIN_BOOST_MASS);
    const speed = this.speedOf(s);
    const h = s.parts[0];
    h.x += Math.cos(s.angle) * speed * dt;
    h.y += Math.sin(s.angle) * speed * dt;
    if (this.wind && this.wind.on && !s.titan) { h.x += this.wind.dx * dt; h.y += this.wind.dy * dt; } // tempête

    if (s.boosting && !turbo && !sprint && s.isBot) { // les bots paient leurs sprints, pas le Turbo
      const lost = C.BOOST_COST * dt;
      s.mass -= lost;
      s.dropAcc += lost;
      if (s.dropAcc >= 2) {
        s.dropAcc -= 2;
        const t = s.parts[s.parts.length - 1];
        this.spawnFood(t.x + (this.rng() - 0.5) * 8, t.y + (this.rng() - 0.5) * 8, 1.4);
      }
    }

    // Les segments suivent le précédent à distance fixe (chaîne).
    const sp = spacingFor(r);
    const parts = s.parts;
    for (let i = 1; i < parts.length; i++) {
      const prev = parts[i - 1], p = parts[i];
      const dx = p.x - prev.x, dy = p.y - prev.y;
      const d = Math.hypot(dx, dy) || 1;
      p.x = prev.x + (dx / d) * sp;
      p.y = prev.y + (dy / d) * sp;
    }
    const n = lengthFor(s.mass);
    while (parts.length < n) {
      const t = parts[parts.length - 1];
      parts.push({ x: t.x, y: t.y, s });
    }
    if (parts.length > n) parts.length = n;
  }

  rebuildGrid() {
    this.grid.clear();
    this.maxR = C.R_SOFT; // plus gros rayon présent : marge des recherches de collision
    for (const s of this.snakes.values()) {
      const r = s.r;
      if (r > this.maxR) this.maxR = r;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of s.parts) {
        this.grid.insert(p.x, p.y, p);
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      s.minX = minX; s.maxX = maxX; s.minY = minY; s.maxY = maxY;
    }
  }

  eatFood() {
    const heads = [...this.snakes.values()];
    const food = this.food;
    for (let i = food.length - 1; i >= 0; i--) {
      const f = food[i];
      for (const s of heads) {
        const h = s.parts[0];
        const dx = f.x - h.x, dy = f.y - h.y;
        const rr = s.r + f.r + 8;
        if (dx * dx + dy * dy < rr * rr) {
          const v = this.event && this.event.k === 'frenzy' ? f.v * 2 : f.v; // Frénésie : nourriture double
          s.mass += v * this.growth(s) * (1 + 0.25 * lv(s, 'glutton')); // Gourmand
          if (!s.isBot) this.score += v;
          if (f.coin && !s.isBot && s.role === 'scout') { // Éclaireur : il porte la pièce
            s.cargo = (s.cargo || 0) + 1;
            this.events.push({ k: 'coin', p: s.playerId, x: Math.round(f.x), y: Math.round(f.y), c: 1 });
          } else if (f.coin && !s.isBot) {
            if (this.adv) this.adv.coins++; // Aventure : pièces ramassées
            this.score += C.COIN_SCORE;
            this.stat(s, 'coins');
            this.events.push({ k: 'coin', p: s.playerId, x: Math.round(f.x), y: Math.round(f.y) });
          }
          f.eaten = true;
          food[i] = food[food.length - 1];
          food.pop();
          break;
        }
      }
    }
  }

  // Contact entre ennemis (joueurs contre bots, ou bots entre eux) : le plus long mange le plus
  // petit, quel que soit celui qui a foncé. À égalité, celui qui a foncé perd. Le bouclier et
  // l'invulnérabilité d'apparition protègent ; les coéquipiers se traversent.
  collide() {
    const dead = new Map(); // serpent -> { killer, eaten }
    const t = this.time;
    const R = C.WORLD_R;
    for (const a of this.snakes.values()) {
      if (dead.has(a)) continue;
      const h = a.parts[0];
      if (h.x * h.x + h.y * h.y > R * R) {
        if (a.isSafe(t) || a.titan || a.champion || a.mon || (this.rpg && !a.isBot)) { // repoussé au lieu de mourir (invulnérabilité, bouclier, boss et champions)
          a.angle = a.targetAngle = Math.atan2(-h.y, -h.x);
          continue;
        }
        dead.set(a, { killer: null, eaten: false });
        continue;
      }
      if (a.isGhost(t)) continue; // vient d'apparaître : traverse tout
      const ra = a.r;
      let other = null, part = null;
      this.grid.query(h.x, h.y, ra + this.maxR, (p) => {
        const b = p.s;
        if (b === a || dead.has(b)) return false;
        if (!enemy(a) && !enemy(b)) return false; // coéquipiers (et bébés alliés) : on se traverse
        if (a.mon && b.mon) return false; // RPG : les monstres se traversent
        if (b.isGhost(t)) return false;
        const rr = ra * 0.55 + b.r;
        const dx = p.x - h.x, dy = p.y - h.y;
        if (dx * dx + dy * dy < rr * rr) { other = p.s; part = p; return true; }
        return false;
      });
      if (!other) continue;
      const idx = other.parts.indexOf(part);
      if (this.rpg && (a.mon || other.mon)) { this.rpgContact(a, other, idx, dead); continue; } // RPG : morsures et dégâts
      if (other.titan && !a.isBot && this.hitWeakPoint(a, other, idx)) continue; // Raid : point faible touché
      const headZone = idx < Math.max(4, other.parts.length * C.HEAD_ZONE);
      if (other.titan && !a.isBot && !headZone) { this.bonk(a, other, idx); continue; } // corps blindé : on rebondit
      const dashing = a.has(FX.DASH, t);
      const jaw = 1 + 0.15 * lv(a, 'jaw'); // Mâchoire d'acier : coupe plus gros que soi
      if (!headZone && (a.titan || a.eff(t) * jaw > other.eff(t) || dashing)) { // (la tête du boss coupe tout)
        // Ma tête dans le corps d'un plus petit (ou n'importe qui pendant un Dash) : je le coupe là
        if (!other.isSafe(t)) this.cutSnake(other, idx, a);
        continue;
      }
      // Tête contre tête (ou presque), ou je fonce dans plus gros que moi : le plus long mange
      // (Géant : la taille compte double)
      const [big, small] = a.titan ? [a, other] : other.titan ? [other, a] : a.eff(t) > other.eff(t) ? [a, other] : [other, a];
      if (small.isSafe(t) || small.titan) continue; // protégé (un Titan ne tombe que par ses points faibles)
      if (big.titan && small.playerId && small.mass >= this.raid.armor) { this.bite(small, big); continue; } // assez long : il survit
      const reflex = lv(small, 'reflex');
      if (reflex && t >= (small.reflexReady || 0)) { // Réflexe : on esquive par un Dash
        small.fx[FX.DASH] = t + 1;
        small.reflexReady = t + (reflex > 1 ? 12 : 20);
        this.events.push({ k: 'reflex', p: small.playerId, x: Math.round(small.head.x), y: Math.round(small.head.y) });
        continue;
      }
      dead.set(small, { killer: big, eaten: true });
      if (big.playerId) this.eatRewards(big, small);
      if (this.adv && big.playerId && enemy(small)) this.adv.eats++; // Aventure : serpents mangés
      big.mass += small.mass * C.EAT_GAIN * this.growth(big);
      if (big.playerId) this.streak(big, small);
      this.stat(big, 'eats');
      this.hit(big, 'eat', 20 + Math.floor(small.mass / 2), small.head.x, small.head.y);
    }
    for (const [s, d] of dead) this.killSnake(s, d.killer, false, d.eaten);
  }

  // Coupe un serpent au segment idx : la partie reliée à la tête survit (une coupe ne tue jamais,
  // on ne meurt que si sa tête se fait manger), le reste devient de grosses boules à manger,
  // aux couleurs du serpent.
  cutSnake(s, idx, by) {
    if (!s.isBot && this.guarded(s)) return; // Garde du corps : un coéquipier veille
    if (s.titan || s.role === 'guard') return; // le Titan et le Gardien ne se coupent pas
    const keepMass = Math.max(4, massForLength(idx));
    const lostParts = s.parts.slice(idx);
    const lost = Math.max(0, s.mass - keepMass);
    s.mass = keepMass;
    s.parts.length = idx;
    const thorns = lv(s, 'thorns');
    if (thorns && by.isBot) by.mass = Math.max(10, by.mass * (1 - 0.15 * thorns)); // Queue épineuse
    if (s.hydra && lost >= 80 && lostParts.length >= 12) {
      this.splitHydra(s, lostParts, lost); // l'Hydre : le morceau coupé devient une nouvelle tête
    } else {
      const n = Math.max(1, Math.round(lostParts.length / C.CHUNK_EVERY));
      const v = (lost * C.CHUNK_KEEP) / n;
      const r = Math.max(14, s.r * 0.95);
      for (let i = 0; i < n; i++) {
        const p = lostParts[Math.min(lostParts.length - 1, Math.floor((i + 0.5) * lostParts.length / n))];
        this.spawnChunk(p.x, p.y, v, r, s);
      }
    }
    if (by.playerId) this.score += 10 + Math.floor(lost);
    this.stat(by, 'cuts');
    const h = lostParts[0];
    this.hit(by, 'cut', 10, h.x, h.y);
    this.events.push({ k: 'cut', v: s.name, i: s.id, by: by.name, vb: s.isBot ? 1 : 0, x: Math.round(h.x), y: Math.round(h.y), h: s.hue });
  }

  // Grosse boule laissée par un morceau de serpent coupé (rendue avec le skin du serpent)
  spawnChunk(x, y, v, r, s) {
    this.food.push({
      id: this.nextFoodId = (this.nextFoodId || 0) + 1,
      x, y, v, r, h: s.hue, k: Math.max(0, SKINS.indexOf(s.skin)) + 100 * variantIndex(s.skin, s.variant), eaten: false,
    });
  }

  killSnake(s, killer, silent, eaten = false) {
    if (!s.alive) return;
    s.alive = false;
    this.snakes.delete(s.id);
    const h = s.parts[0];

    // Le cadavre se transforme en nourriture (moins s'il a été mangé : le mangeur en a déjà pris)
    const total = s.mass * (eaten ? 0.25 : 0.7);
    const count = Math.max(1, Math.min(s.parts.length, Math.ceil(total / 2.5)));
    const step = s.parts.length / count;
    const v = total / count;
    for (let i = 0; i < count; i++) {
      const p = s.parts[Math.floor(i * step)];
      const j = s.r * 0.8;
      this.spawnFood(p.x + (this.rng() - 0.5) * j, p.y + (this.rng() - 0.5) * j, v);
    }

    if (s.playerId && lv(s, 'explode')) this.explode(s); // Explosion : on part avec panache
    if (s.cargo) { // Éclaireur : il perd les pièces qu'il portait
      for (let i = 0; i < s.cargo; i++) this.spawnCoin(h.x + (this.rng() - 0.5) * 120, h.y + (this.rng() - 0.5) * 120);
      this.coinExpire = Math.max(this.coinExpire || 0, this.time + 25);
    }

    if (s.playerId && this.adv && this.phase === 'wave') this.adv.deaths++; // Aventure : une vie perdue
    if (s.playerId) {
      const pl = this.players.get(s.playerId);
      if (pl) {
        pl.snakeId = 0;
        pl.lastMass = s.mass;
        pl.respawnAt = this.time + C.RESPAWN_DELAY - pl.perks.respawn; // Retour rapide
        pl.lastX = h.x; pl.lastY = h.y;
        pl.killedBy = killer ? killer.name : 'la bordure';
      }
    }
    if (killer && killer.playerId && killer.alive) {
      const kp = this.players.get(killer.playerId);
      if (kp) kp.kills++;
      this.score += 50 + Math.floor(s.mass);
    }
    if (!silent) {
      this.events.push({
        k: 'd', v: s.name, vb: s.isBot ? 1 : 0, by: killer ? killer.name : null, e: eaten ? 1 : 0,
        bb: killer ? (killer.isBot ? 1 : 0) : 0,
        x: Math.round(h.x), y: Math.round(h.y), h: s.hue,
      });
    }
  }

  updatePhase() {
    let botsAlive = 0, humansAlive = 0;
    for (const s of this.snakes.values()) {
      if (!s.isBot) humansAlive++;
      else if (!s.ambient && !s.ally && (!this.isRun() || s.champion || s.titan)) botsAlive++; // seuls les bots de la vague comptent (manches : les champions)
    }
    botsAlive += (this.spawnQueue || []).length; // (et ceux qui ne sont pas encore arrivés)
    this.botsAlive = botsAlive;

    if (this.phase === 'lobby') return; // salon : on attend que l'hôte lance la partie
    if (this.phase === 'over') {
      if (this.time >= this.phaseEnd) { if (this.lobbyMode) this.toLobby(); else this.reset(); } // multi : retour au salon
      return;
    }
    if (this.phase === 'break' && this.wave === 0 && !this.startOffered && this.players.size) {
      this.startOffered = true;
      this.offerAll(false); // premier pouvoir avant la vague 1
    }
    // Tant qu'un joueur choisit son pouvoir, la pause entre deux vagues attend (20 s au plus)
    if (this.phase === 'break' && [...this.players.values()].some((p) => p.offer)) {
      this.phaseEnd = Math.max(this.phaseEnd, this.time + 3); // le temps de lire son nouveau pouvoir
    }
    if (this.phase === 'break' && this.time >= this.phaseEnd) {
      this.wave++;
      this.phase = 'wave';
      if (this.mode === 'raid') this.spawnTitan();
      else if (this.mode === 'adventure') this.startAdventure();
      else if (!this.rpg) this.spawnWave(); // (RPG : les monstres de la zone sont toujours là)
    } else if (this.phase === 'wave' && this.raid && this.raid.final && !this.titan()) {
      this.win('Le Roi des serpents est vaincu !'); // boss final tombé (quelle que soit la façon) : victoire, jamais une manche de plus
    } else if (this.phase === 'wave' && botsAlive === 0 && this.mode !== 'raid' && !this.rpg
      && !(this.mode === 'adventure' && this.adv.def.kind !== 'egg')) { // vagues seulement là où elles comptent
      this.bestWave = this.wave;
      this.phase = 'break';
      this.phaseEnd = this.time + C.WAVE_BREAK;
      this.lives = Math.min(C.MAX_LIVES, this.lives + 1);
      this.score += 250 * this.wave;
      this.events.push({ k: 'clear', w: this.wave });
      if (this.isRun()) for (const s of this.snakes.values()) if (s.roundBot) s.ambient = true; // les petits restent, en rôdeurs
      if (this.egg) {
        this.egg.hp = Math.min(this.egg.max, this.egg.hp + C.EGG_HEAL); // l'œuf se remet un peu
        if (this.wave >= this.eggWaves) { this.win("L'œuf a éclos !"); return; }
      }
      this.offerAll(this.wave % 5 === 0); // rogue-like : un pouvoir à choisir ; après un boss, un légendaire
    }

    for (const pl of this.players.values()) {
      const freeLives = this.mode === 'egg' || !!this.rpg; // Défends l'œuf, RPG : on réapparaît toujours
      if (!pl.snakeId && this.time >= pl.respawnAt && (this.lives > 0 || freeLives)) {
        if (!freeLives) this.lives--;
        this.spawnPlayer(pl);
        humansAlive++;
      }
    }
    if (this.players.size > 0 && humansAlive === 0 && this.lives === 0 && this.mode !== 'egg' && !this.rpg) { // (œuf : on ne perd que si l'œuf tombe)
      this.phase = 'over';
      this.phaseEnd = this.time + C.GAMEOVER_DELAY;
      this.events.push({ k: 'over', w: this.wave, sc: Math.floor(this.score) });
    }
  }

  // ---------- IA ----------

  isDanger(b, x, y) {
    const R = C.WORLD_R;
    const r = b.r;
    const lim = R - r * 2 - 30;
    if (x * x + y * y > lim * lim) return true;
    let hit = false;
    this.grid.query(x, y, r + this.maxR + 10, (p) => {
      if (p.s === b) return false;
      if ((b.champion || b.mon) && !p.s.isBot) return false; // un champion (ou un monstre) n'évite pas les joueurs : c'est un bagarreur
      if (p.s.eff(this.time) < b.mass && !p.s.isSafe(this.time)) return false; // plus petit : c'est une proie
      const rr = p.s.r + r + 8;
      const dx = p.x - x, dy = p.y - y;
      if (dx * dx + dy * dy < rr * rr) { hit = true; return true; }
      return false;
    });
    return hit;
  }

  // Sprint d'un bot : un élan visible (windup) avant de foncer, puis une récupération
  botSprint(b, dur, windup) {
    const t = this.time;
    b.sprintAt = t + windup;
    b.sprintDur = dur;
    b.nextSprint = b.sprintAt + dur + C.BOT_SPRINT_CD + this.rng();
  }

  // Sprint du joueur : vitesse du Turbo pendant SPRINT_DUR, rechargé en SPRINT_CD
  sprint(pid) {
    const pl = this.players.get(pid);
    const s = pl && pl.snakeId && this.snakes.get(pl.snakeId);
    if (!s || this.time < (pl.sprintReady || 0) || this.phase === 'lobby') return false;
    s.sprintUntil = this.time + C.SPRINT_DUR;
    pl.sprintReady = this.time + C.SPRINT_CD;
    this.events.push({ k: 'sprint', p: pid });
    return true;
  }

  // Quand un joueur a presque sa taille, le champion vient le défier : il rôde autour de lui.
  champRoam(b, h) {
    let best = null, bd = Infinity;
    for (const s of this.snakes.values()) {
      if (s.isBot || !s.alive || (!b.titan && s.eff(this.time) < b.mass * 0.75)) continue; // il vient défier ceux qui sont prêts (le boss : tout le monde)
      const d = Math.hypot(s.head.x - h.x, s.head.y - h.y);
      if (d < bd) { bd = d; best = s; }
    }
    if (b.titan && this.raid && this.raid.openUntil > this.time) return null; // boss étourdi
    if (!best || bd < (b.titan ? 450 : 700)) return null;
    const side = b.id % 2 ? 1 : -1; // on vise à côté du joueur, pas droit sur lui
    const a = Math.atan2(best.head.y - h.y, best.head.x - h.x) + side * 0.5;
    return a;
  }

  think(b) {
    if (b.ally) { this.thinkAlly(b); return; }
    const h = b.parts[0];
    const r = b.r;
    const t = this.time;
    let desired = b.angle;
    if (b.titan) this.thinkTitan(b);

    // 1) Chasse : couper la route d'un joueur proche
    if (b.aggr > 0 && t >= b.nextHuntCheck) {
      b.nextHuntCheck = t + 1.5;
      if (!b.prey || !b.prey.alive || t > b.huntUntil) {
        b.prey = null;
        let best = null, bestD = b.mon ? b.mon.aggro : 650;
        for (const s of this.snakes.values()) {
          if (s.isBot || s.isSafe(t) || (!b.mon && s.eff(t) > b.mass * 0.9)) continue; // seulement les plus petits (un monstre : tout le monde)
          const d = Math.hypot(s.head.x - h.x, s.head.y - h.y);
          if (d < bestD) { bestD = d; best = s; }
        }
        if (best && this.rng() < b.aggr) { b.prey = best; b.huntUntil = t + 3 + this.rng() * 3; }
      }
    }
    const prey = b.prey && b.prey.alive && t < b.huntUntil && (b.mon || b.prey.eff(t) < b.mass) && !b.prey.isSafe(t) ? b.prey : null;
    // Fuir un joueur plus gros tout proche
    let threat = null, threatD = 260 + r * 3;
    for (const s of this.snakes.values()) {
      if (s.isBot || (s.eff(t) <= b.mass && !s.has(FX.DASH, t))) continue; // fuit les plus gros et les Dash
      const d = Math.hypot(s.head.x - h.x, s.head.y - h.y);
      if (d < threatD) { threatD = d; threat = s; }
    }
    // Défends l'œuf : les bots de la vague foncent sur l'œuf (sauf proie toute proche)
    const toEgg = this.mode === 'egg' && this.egg && !b.ambient
      && !(prey && Math.hypot(prey.head.x - h.x, prey.head.y - h.y) < 250);
    if (threat && !b.titan && !b.champion && !b.mon) { // (les champions et les monstres ne fuient pas)
      desired = Math.atan2(h.y - threat.head.y, h.x - threat.head.x);
    } else if (toEgg) {
      desired = Math.atan2(this.egg.y - h.y, this.egg.x - h.x);
    } else if (prey) {
      const ph = prey.head;
      const lead = prey.r * 1.5 + 20; // on vise la tête : au contact, le plus gros mange
      const tx = ph.x + Math.cos(prey.angle) * lead;
      const ty = ph.y + Math.sin(prey.angle) * lead;
      desired = Math.atan2(ty - h.y, tx - h.x);
      const d = Math.hypot(tx - h.x, ty - h.y);
      if (d < 300 && b.mass > 22 && !b.titan && !b.sprintAt && t >= (b.nextSprint || 0) && this.rng() < b.aggr * 0.25) {
        this.botSprint(b, 0.5 + this.rng() * 0.5, C.BOT_WINDUP);
      }
    } else if ((b.champion || b.titan) && (b.roam = this.champRoam(b, h))) {
      desired = b.roam; // un champion rôde autour des joueurs : on n'a pas à traverser la carte pour le trouver
    } else {
      // 2) Nourriture
      if (!b.foodTarget || b.foodTarget.eaten || t > b.foodRetarget) {
        b.foodTarget = null;
        b.foodRetarget = t + 1 + this.rng();
        let best = null, bestScore = 0;
        for (const f of this.food) {
          const dx = f.x - h.x, dy = f.y - h.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > 420 * 420) continue;
          const sc = f.v / (Math.sqrt(d2) + 30);
          if (sc > bestScore) { bestScore = sc; best = f; }
        }
        b.foodTarget = best;
      }
      if (b.foodTarget) {
        desired = Math.atan2(b.foodTarget.y - h.y, b.foodTarget.x - h.x);
      } else {
        // 3) Errance, en revenant vers le centre si on s'en éloigne
        b.wander = normAngle(b.wander + (this.rng() - 0.5) * 0.4);
        desired = Math.hypot(h.x, h.y) > C.WORLD_R * 0.7 ? Math.atan2(-h.y, -h.x) : b.wander;
      }
    }

    // Évitement : on teste des directions autour de la direction voulue
    const look = r * 2.5 + 70 + (b.boosting ? 60 : 0);
    const offsets = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI];
    let chosen = null;
    for (const off of offsets) {
      const a = desired + off;
      const ca = Math.cos(a), sa = Math.sin(a);
      if (this.isDanger(b, h.x + ca * look * 0.45, h.y + sa * look * 0.45)) continue;
      if (this.isDanger(b, h.x + ca * look, h.y + sa * look)) continue;
      chosen = a;
      break;
    }
    if (chosen === null) chosen = b.angle + 2.2;
    b.targetAngle = normAngle(chosen);
    if (b.titan && this.raid && this.raid.chargeEnd) b.targetAngle = b.chargeAngle; // charge : tout droit (on peut l'esquiver)
    b.boost = t < b.boostUntil && chosen === desired;
    if (b.titan && this.raid && this.raid.chargeEnd) b.boost = t < b.boostUntil;
  }

  // ---------- Réseau ----------

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  serialized() {
    if (this._serTick === this.tick) return this._ser;
    const out = new Map();
    for (const s of this.snakes.values()) {
      const p = [];
      for (let i = 0; i < s.parts.length; i += 2) {
        p.push(Math.round(s.parts[i].x), Math.round(s.parts[i].y));
      }
      out.set(s.id, {
        i: s.id, n: s.name, h: s.hue, k: s.skin, v: variantIndex(s.skin, s.variant), mr: Math.round(s.magnetR),
        m: Math.floor(s.mass), r: Math.round(s.r * 10) / 10,
        a: Math.round(s.angle * 100) / 100, b: s.boosting ? 1 : 0,
        t: s.isBot ? 1 : 0, g: s.isGhost(this.time) ? 1 : 0, p,
        f: (s.has(0, this.time) ? 1 : 0) | (s.has(1, this.time) ? 2 : 0) | (s.has(2, this.time) ? 4 : 0)
          | (s.has(FX.GIANT, this.time) ? 8 : 0) | (s.has(FX.DASH, this.time) ? 16 : 0)
          | (s.sprintAt && this.time < s.sprintAt ? 32 : 0), // 32 : bot qui prend son élan (il va foncer)
        sp: Math.round(this.speedOf(s)), // vitesse réelle (prédiction côté client)
        ...(s.role ? { ro: s.role === 'guard' ? 'g' : 's' } : {}), ...(s.ally ? { al: 1 } : {}), ...(s.titan ? { ti: 1 } : {}),
        ...(s.hidden ? { hid: 1 } : {}), ...(s.champion ? { ch: 1 } : {}), ...(s.turnMul && s.turnMul !== 1 && !s.isBot ? { tm: s.turnMul } : {}),
        // RPG : niveau, vie en % et rang (0 normal, 1 élite, 2 boss) ; pour un joueur, sa vie (longueur / PV max)
        ...(s.mon ? { rp: [s.mon.lvl, Math.max(0, Math.round((100 * s.hp) / s.mon.hp)), s.mon.boss ? 2 : s.mon.elite ? 1 : 0] }
          : s.maxHp ? { rp: [this.players.get(s.playerId) ? this.players.get(s.playerId).hero.lvl : 1, Math.round((100 * s.mass) / s.maxHp), 0] } : {}),
      });
    }
    const allies = [];
    const botHeads = [];
    for (const s of this.snakes.values()) {
      if (s.isBot) botHeads.push(Math.round(s.head.x), Math.round(s.head.y));
      else allies.push([s.playerId, s.name, Math.round(s.head.x), Math.round(s.head.y), s.hue]);
    }
    const lb = [...this.snakes.values()]
      .sort((a, b) => b.mass - a.mass).slice(0, 8)
      .map((s) => [s.name, Math.floor(s.mass), s.isBot ? 1 : 0, s.playerId]);
    this._ser = {
      snakes: out,
      team: {
        w: this.wave, ph: this.phase, pe: Math.max(0, Math.ceil(this.phaseEnd - this.time)),
        l: this.lives, sc: Math.floor(this.score), bl: this.botsAlive || 0,
        np: this.players.size, al: allies, bh: botHeads,
        ch: [...this.players.values()].filter((p) => p.offer).map((p) => p.name), // qui choisit encore son pouvoir
        ho: this.hostId(), // hôte (lance la partie depuis le salon)
        pl: this.phase === 'lobby' ? [...this.players.values()].map((p) => [p.id, p.name, p.skin, p.hue, p.role || '']) : null,
        pw: this.powerups.flatMap((p) => [Math.round(p.x), Math.round(p.y), p.k]),
        // Événement en cours : genre, secondes restantes, centre (pluie de pièces)
        ev: this.event ? [this.event.k, Math.ceil(this.event.until - this.time), Math.round(this.event.x), Math.round(this.event.y)] : null,
        mo: this.mode, // mode de jeu
        // Champions de la manche (et le boss final) : position et taille, pour les flèches
        cp: [...this.snakes.values()].filter((s) => (s.champion && this.isRun()) || (s.titan && !s.hidden)) // (et les boss)
          .flatMap((s) => [Math.round(s.head.x), Math.round(s.head.y), Math.round(s.mass), s.titan ? 1 : 0]),
        lv: this.mode === 'adventure' || this.mode === 'rpg' ? this.level : undefined, // niveau d'aventure (ou zone du RPG)
        md: this.modeState(),
      },
      lb,
    };
    this._serTick = this.tick;
    return this._ser;
  }

  // État du mode, pour l'affichage (objectif, éléments sur la carte)
  modeState() {
    const t = this.time;
    const md = {};
    if (this.mode === 'tether') { md.tl = this.links || []; md.max = C.TETHER_MAX; }
    if (this.egg) md.egg = [Math.round(this.egg.x), Math.round(this.egg.y), this.egg.r, this.egg.hp, this.egg.max, this.eggWaves];
    if (this.raid) {
      const ti = this.titan();
      const open = this.raid.openUntil > t;
      md.wp = []; // x, y, ouvert (1) ou blindé (0)
      if (ti && !ti.hidden) for (const w of this.raid.weak) {
        if (open && t < w.down) continue; // déjà touché pendant cet étourdissement
        const q = ti.parts[Math.min(ti.parts.length - 1, Math.floor(w.f * ti.parts.length))];
        md.wp.push(Math.round(q.x), Math.round(q.y), open ? 1 : 0);
      }
      md.raid = [this.raid.hp, this.raid.max, this.raid.phase, this.raid.name || 'Titan',
        open ? Math.ceil(this.raid.openUntil - t) : 0, this.raid.chargeEnd ? 1 : 0, this.raid.armor || 0, this.raid.big || 0];
    }
    if (this.rescue) {
      md.rs = [this.rescue.saved, this.rescue.goal, C.BASE_R];
      md.cg = this.rescue.cages.flatMap((c) => [Math.round(c.x), Math.round(c.y), c.hits]);
    }
    if (this.adv) {
      const A = this.adv, k = A.def.kind;
      const prog = k === 'length' ? Math.floor(A.maxLen) : k === 'eat' ? A.eats : k === 'coins' ? A.coins
        : k === 'survive' ? (this.phase === 'wave' ? Math.floor(t - A.start) : 0) : k === 'egg' ? Math.max(0, this.wave - A.wave0) : 0;
      md.adv = [A.def.id, k, prog, A.goal || A.def.n || 0, this.phase === 'wave' ? Math.floor(t - A.start) : 0, A.deaths];
    }
    if (this.zones) md.qs = this.zones.flatMap((z) => [Math.round(z.x), Math.round(z.y), Math.round(z.r)]);
    if (this.wind && this.wind.on) md.wind = [Math.round(this.wind.dx), Math.round(this.wind.dy), Math.ceil(this.wind.until - t)];
    if (this.blizzard && this.blizzard.on) md.bz = Math.ceil(this.blizzard.until - t);
    if (this.trail && this.trail.length) md.ft = this.trail.flatMap((p) => [Math.round(p.x), Math.round(p.y)]);
    if (this.raid && this.titan() && this.titan().hidden) md.dig = [Math.round(this.titan().head.x), Math.round(this.titan().head.y)];
    return Object.keys(md).length ? md : null;
  }

  snapshotFor(pid, events) {
    const pl = this.players.get(pid);
    if (!pl) return null;
    const ser = this.serialized();
    const me = pl.snakeId ? this.snakes.get(pl.snakeId) : null;
    let cx = pl.lastX, cy = pl.lastY;
    if (me) { cx = me.head.x; cy = me.head.y; } else {
      for (const s of this.snakes.values()) {
        if (!s.isBot) { cx = s.head.x; cy = s.head.y; break; }
      }
    }
    const V = C.VIEW_R;
    const snakes = [];
    for (const s of this.snakes.values()) {
      if (s.maxX < cx - V || s.minX > cx + V || s.maxY < cy - V || s.minY > cy + V) continue;
      snakes.push(ser.snakes.get(s.id));
    }
    const food = [];
    for (const f of this.food) {
      if (Math.abs(f.x - cx) > V || Math.abs(f.y - cy) > V) continue;
      food.push(f.id, Math.round(f.x), Math.round(f.y), Math.round(f.r), f.h, f.coin ? -2 : f.k === undefined ? -1 : f.k);
    }
    const pu = [];
    for (const p of this.powerups) {
      if (Math.abs(p.x - cx) > V || Math.abs(p.y - cy) > V) continue;
      pu.push(p.id, Math.round(p.x), Math.round(p.y), p.k, Math.ceil(p.until - this.time));
    }
    const fx = me ? me.fx.map((u) => Math.max(0, Math.ceil((u - this.time) * 10) / 10)) : [0, 0, 0];
    return {
      t: 's',
      tm: Math.round(this.time * 1000),
      me: {
        s: me ? me.id : 0, m: me ? Math.floor(me.mass) : 0, k: pl.kills,
        rs: me ? 0 : Math.max(0, Math.ceil(pl.respawnAt - this.time)),
        kb: pl.killedBy, cam: [Math.round(cx), Math.round(cy)], fx,
        bo: pl.boons, // pouvoirs (rogue-like)
        cg: me && me.cargo ? me.cargo : 0, ro: pl.role || '', // Gardien et Éclaireur
        sr: Math.max(0, Math.round(((pl.sprintReady || 0) - this.time) * 10) / 10), // sprint : secondes avant d'être prêt
        of: pl.offer ? [pl.offer.ids, Math.max(0, Math.ceil(pl.offer.until - this.time)), pl.rerolls || 0] : null, // choix en cours
        ...(this.rpg ? { rp: this.heroView(pl, me) } : {}),
      },
      snakes, food, pu, team: ser.team, lb: ser.lb, ev: events,
    };
  }
}

module.exports = { Game, Snake, C, SKINS, POWERUPS, FX, turnRateFor, radiusFor, normAngle };
