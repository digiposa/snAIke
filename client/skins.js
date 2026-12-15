// Skins des serpents, construits avec des formes simples de Three.js.
// Chaque skin fournit :
//  - body : géométrie et matériau des segments du corps (répétés en instances),
//  - bodyColor() : couleur de chaque segment,
//  - extras : décorations répétées le long du corps (piques, anneaux…),
//  - head() : la tête, un groupe orienté vers +X, à l'échelle d'un rayon 1.
// Pour brancher un modèle Tripo (GLB) plus tard, il suffit de remplacer head()
// ou body par le modèle chargé.

import {
  CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group,
  Mesh, MeshBasicMaterial, Shape, ShapeGeometry, SphereGeometry, TorusGeometry,
  BoxGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ellipsoidNormals, firstMesh, loadGLB, splitBy, splitHead, tubeNormals } from './models.js';
import { colorize, toon } from './toon.js';
import { CATALOG } from '../src/progress.js';

// Variantes de couleur (boutique) : teinte multipliée par la texture du modèle Tripo.
// v = index de variante (0 = aucune), comme dans les instantanés du serveur.
export function variantOf(skinId, v) {
  const def = CATALOG.skins[skinId];
  return v && def && def.variants[v - 1] ? def.variants[v - 1] : null;
}
export function tintFor(skinId, v) { const x = variantOf(skinId, v); return x ? x.tint : 0; }
// Matériau recoloré pour une variante (partagé par tous les serpents de cette variante)
export function variantMaterial(mat, skinId, v) {
  const x = variantOf(skinId, v);
  return x ? colorize(mat, x.tint, x.strength) : mat;
}
function tint(mat, color) {
  if (!color) return mat;
  for (const skinId of Object.keys(CATALOG.skins)) {
    const x = CATALOG.skins[skinId].variants.find((y) => y.tint === color);
    if (x) return colorize(mat, x.tint, x.strength);
  }
  return colorize(mat, color);
}

export const SKIN_LIST = [
  { id: 'classic', label: 'Classique' },
  { id: 'dragon', label: 'Dragon' },
  { id: 'robot', label: 'Robot' },
];

const GOLD = 0xf2c14e;

// Matériaux partagés par (clé, teinte) pour ne pas en recréer à chaque serpent.
const matCache = new Map();
function mat(key, make) {
  let m = matCache.get(key);
  if (!m) { m = make(); matCache.set(key, m); }
  return m;
}
const hsl = (h, s, l) => new Color().setHSL(((h % 360) + 360) % 360 / 360, s, l);
const std = (key, opts) => mat(key, () => toon(opts));
const basic = (key, opts) => mat(key, () => new MeshBasicMaterial(opts));

function part(geo, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  return m;
}

// Géométries partagées (rayon 1)
const G = {
  sphere: new SphereGeometry(1, 24, 16),
  top: new SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), // demi-sphère du haut
  bottom: new SphereGeometry(1, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), // et du bas
  disc: new CircleGeometry(1, 24).rotateX(-Math.PI / 2), // disque à plat, face vers le haut
  discDown: new CircleGeometry(1, 24).rotateX(Math.PI / 2), // face vers le bas
  upperPlate: new RoundedBoxGeometry(1.9, 0.8, 1.7, 3, 0.25),
  lowerPlate: new RoundedBoxGeometry(1.8, 0.45, 1.6, 3, 0.18),
  eye: new SphereGeometry(1, 16, 12),
  cone: new ConeGeometry(1, 1, 10),
  cyl: new CylinderGeometry(1, 1, 1, 14),
  box: new BoxGeometry(1, 1, 1),
  visor: new RoundedBoxGeometry(0.26, 0.34, 1.45, 2, 0.12),
};

// Une tête qui s'ouvre : le haut et la mâchoire pivotent autour d'une charnière à l'arrière.
// Les pièces sont données dans le repère de la tête, puis rattachées à leur pivot.
function hinged(g, hx, hy) {
  const upper = new Group(), jaw = new Group();
  upper.position.set(hx, hy, 0);
  jaw.position.set(hx, hy, 0);
  g.add(upper, jaw);
  const put = (pivot, ...meshes) => {
    for (const m of meshes) { m.position.sub(pivot.position); pivot.add(m); }
  };
  return { upper, jaw, put };
}

// Intérieur de la bouche commun : palais, plancher, langue fourchue
const MOUTH = () => ({
  palate: std('palate', { color: 0x5a0c22, roughness: 0.9, side: DoubleSide }),
  floor: std('mouth-floor', { color: 0xc2185b, roughness: 0.6, side: DoubleSide }),
  tongue: std('tongue', { color: 0xff6fa0, roughness: 0.4 }),
  tooth: std('tooth', { color: 0xfffbea, roughness: 0.25 }),
});
function tongue(put, jaw, mat, x, y, len) {
  const t = part(G.box, mat, x, y, 0, len, 0.05, 0.14);
  const f1 = part(G.box, mat, x + len * 0.5 + 0.08, y, 0.06, 0.22, 0.05, 0.06);
  const f2 = part(G.box, mat, x + len * 0.5 + 0.08, y, -0.06, 0.22, 0.05, 0.06);
  f1.rotation.y = -0.5; f2.rotation.y = 0.5;
  put(jaw, t, f1, f2);
}
function fang(mat, x, y, z, size, up) {
  const f = part(G.cone, mat, x, y, z, size * 0.35, size, size * 0.35);
  if (!up) f.rotation.x = Math.PI; // pointe vers le bas
  return f;
}

// ---------- Classique ----------

const classic = {
  body: { geometry: new SphereGeometry(1, 16, 10), material: toon() },
  bodyColor(h, bot, i, out) {
    const stripe = i % 4 < 2;
    return out.setHSL(h / 360, bot ? 0.75 : 0.8, stripe ? (bot ? 0.42 : 0.46) : (bot ? 0.54 : 0.6));
  },
  extras: [],
  head(h, bot) {
    const g = new Group();
    const skin = std(`c:${h}:${bot}`, { color: hsl(h, 0.78, bot ? 0.48 : 0.56), roughness: 0.45 });
    const chin = std(`cc:${h}:${bot}`, { color: hsl(h, 0.6, bot ? 0.6 : 0.68), roughness: 0.5 });
    const white = std('white', { color: 0xffffff, roughness: 0.3 });
    const pupil = std(bot ? 'pupil-bot' : 'pupil', { color: bot ? 0xaa0000 : 0x111111, roughness: 0.2 });
    const M = MOUTH();
    const { upper, jaw, put } = hinged(g, -0.95, 0);
    put(upper,
      part(G.top, skin, 0.08, 0, 0, 1.25, 0.85, 1.06),
      part(G.discDown, M.palate, 0.08, -0.005, 0, 1.2, 1, 1.0),
      fang(M.tooth, 0.95, -0.1, 0.38, 0.28), fang(M.tooth, 0.95, -0.1, -0.38, 0.28));
    for (const z of [-1, 1]) {
      put(upper, part(G.eye, white, 0.5, 0.45, z * 0.44, 0.33, 0.33, 0.33), part(G.eye, pupil, 0.76, 0.52, z * 0.47, 0.17, 0.17, 0.17));
    }
    put(jaw, part(G.bottom, chin, 0.08, 0, 0, 1.2, 0.55, 1.0), part(G.disc, M.floor, 0.08, 0.005, 0, 1.15, 1, 0.95));
    tongue(put, jaw, M.tongue, 0.35, 0.04, 0.8);
    return { group: g, upper, jaw };
  },
};

// ---------- Dragon ----------

const wingShape = new Shape();
wingShape.moveTo(0, 0);
wingShape.lineTo(0.5, 0.6);
wingShape.lineTo(0.2, 2.3);
wingShape.quadraticCurveTo(-0.3, 1.7, -0.6, 1.9);
wingShape.quadraticCurveTo(-0.8, 1.3, -1.3, 1.4);
wingShape.quadraticCurveTo(-1.2, 0.7, -1.5, 0.5);
wingShape.lineTo(-0.7, 0);
wingShape.lineTo(0, 0);
const wingGeo = new ShapeGeometry(wingShape).rotateX(Math.PI / 2); // l'envergure part vers +Z

const WING_MAT = () => std('dw', { color: 0x7a0c0c, roughness: 0.8, side: DoubleSide });

// Ailes posées sur le dos, juste derrière la tête ; renvoie l'animation de battement
function addWings(g, wingMat, x, y, tc = 0) {
  if (dragon.wingsModel) return addModelWings(g, dragon.wingsModel, tc);
  const wings = [];
  for (const z of [-1, 1]) {
    const pivot = new Group();
    pivot.position.set(x, y, z * 0.3);
    const w = new Mesh(wingGeo, wingMat);
    w.castShadow = true;
    w.scale.set(0.9, 1, z * 0.9);
    pivot.add(w);
    g.add(pivot);
    wings.push({ pivot, z });
  }
  return (now, s) => {
    const speed = s.b ? 0.02 : 0.008;
    for (const { pivot, z } of wings) pivot.rotation.x = z * (0.25 + 0.45 * Math.sin(now * speed));
  };
}

function addModelWings(g, W, tc = 0) {
  const { root, scale } = DRAGON_WINGS_GLB;
  const wrap = new Group(); // repère du modèle → repère de la tête (envergure sur les côtés)
  wrap.rotation.y = Math.PI / 2;
  wrap.scale.setScalar(scale);
  wrap.position.set(-1.5, 0.85 - root.y * scale, 0);
  g.add(wrap);
  // Deux pivots par aile : « flap » tourne autour de l'axe avant-arrière (battement),
  // « tilt » couche l'aile à plat, os devant, pour que la membrane soit visible de dessus.
  const sides = [[W.left, -1], [W.right, 1]].map(([geo, side]) => {
    const flap = new Group();
    flap.position.set(side * root.x, root.y, 0);
    const tilt = new Group();
    tilt.rotation.x = 1.3; // os devant, membrane étalée derrière, bien visible de dessus
    const m = new Mesh(geo, tint(W.material, tc));
    m.position.set(-side * root.x, -root.y, 0);
    m.castShadow = true;
    tilt.add(m);
    flap.add(tilt);
    wrap.add(flap);
    return { flap, side };
  });
  return (now, s) => {
    const speed = s.b ? 0.02 : 0.008;
    const a = 0.15 + 0.45 * Math.sin(now * speed); // monte et descend
    for (const { flap, side } of sides) flap.rotation.z = side * a;
  };
}

// ---------- Tête de dragon Tripo ----------
// Repère du modèle : face vers +Z, hauteur 0 → 1, centré en X et Z.
const DRAGON_GLB = {
  url: 'models/dragon-head.glb',
  cut: { y0: 0.11, z0: 0.383, slope: 0.25 }, // ligne de la bouche, relevée sur le profil
  hinge: { y: 0.27, z: -0.28 }, // charnière de la mâchoire, vers l'arrière de la tête
  scale: 3.0,
};
const DRAGON_BODY_GLB = { url: 'models/dragon-body.glb', scale: 2.15, stretch: 1.45 };
const DRAGON_TAIL_GLB = { url: 'models/dragon-tail.glb' };
// Ailes : la paire est dans le plan XY (envergure en X, hauteur en Y), face vers +Z.
const DRAGON_WINGS_GLB = { url: 'models/dragon-wings.glb', root: { x: 0.03, y: 0.42 }, scale: 4.2 };

// Sépare l'aile gauche et l'aile droite pour les faire battre chacune autour de son épaule
function prepareWings(gltf) {
  const { geometry, material } = firstMesh(gltf);
  const [left, right] = splitBy(geometry, (x) => x < 0);
  return { left, right, material: toon({ map: material.map }) };
}

// Prépare un modèle répété le long du corps : centré, face avant vers +X, matériau toon texturé.
// axis : axe du modèle dans le sens de la marche ('z' pour le dragon, 'x' pour le robot).
function prepareSegment(gltf, scale, stretch = 1, axis = 'z') {
  const { geometry, material } = firstMesh(gltf);
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  geometry.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  if (axis === 'z') geometry.rotateY(Math.PI / 2);
  // Allongé dans le sens de la marche : les morceaux se chevauchent et forment un corps continu
  geometry.scale(scale * stretch, scale, scale);
  ellipsoidNormals(geometry); // grands aplats de cel shading malgré les écailles en relief
  return { geometry, material: toon({ map: material.map }) };
}

// Queue : base à l'origine, pointe vers +X (on l'oriente ensuite vers l'arrière du serpent).
// flip : le modèle a sa base côté +X (robot) au lieu de -X (dragon).
function prepareTail(gltf, flip = false) {
  const { geometry, material } = firstMesh(gltf);
  if (flip) geometry.rotateY(Math.PI);
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  geometry.translate(-b.min.x, -(b.min.y + b.max.y) / 2 + 0.06, -(b.min.z + b.max.z) / 2);
  tubeNormals(geometry); // même cel shading que le corps
  return { geometry, material: toon({ map: material.map }) };
}

// Tête Tripo coupée le long de la ligne de la bouche (cut, relevée sur le profil du modèle)
function prepareHead(gltf, cut) {
  const { geometry, material } = firstMesh(gltf);
  const parts = splitHead(geometry, cut);
  return { ...parts, material: toon({ map: material.map }) };
}

// Monte une tête Tripo : repère du modèle (face vers +Z, sol à y = 0) → repère de la tête
// (avant = +X, sol à -0,62), haut et mâchoire articulés autour de la charnière.
function mountHead(M, cfg, palate, floor, tc = 0) {
  const g = new Group();
  const wrap = new Group();
  wrap.rotation.y = Math.PI / 2;
  wrap.scale.setScalar(cfg.scale);
  wrap.position.set(0.15, -0.62, 0);
  g.add(wrap);
  const { y: hy, z: hz } = cfg.hinge;
  const upper = new Group(), jaw = new Group();
  upper.position.set(0, hy, hz);
  jaw.position.set(0, hy, hz);
  wrap.add(upper, jaw);
  const mesh = (geo, mat) => {
    const m = new Mesh(geo, mat);
    m.position.set(0, -hy, -hz);
    m.castShadow = true;
    return m;
  };
  upper.add(mesh(M.upper, tint(M.material, tc)), mesh(M.capUpper, palate));
  jaw.add(mesh(M.jaw, tint(M.material, tc)), mesh(M.capJaw, floor));
  return { g, upper, jaw, mesh, hy, hz };
}

function modelDragonHead(M, v = 0) {
  const tc = tintFor('dragon', v);
  const Mo = MOUTH();
  const { g, upper, jaw, mesh, hy, hz } = mountHead(M, DRAGON_GLB, Mo.palate, Mo.floor, tc);
  // Langue posée sur le plancher de la bouche, crocs aux coins des lèvres
  const tz = 0.17, tilt = Math.atan(DRAGON_GLB.cut.slope);
  const tongueMesh = mesh(G.box, Mo.tongue);
  tongueMesh.scale.set(0.07, 0.012, 0.3);
  tongueMesh.position.set(0, M.planeY(tz) - hy + 0.008, tz - hz);
  tongueMesh.rotation.x = tilt;
  jaw.add(tongueMesh);
  for (const x of [-1, 1]) {
    const f = mesh(G.cone, Mo.tooth);
    f.scale.set(0.03, 0.08, 0.03);
    f.rotation.x = Math.PI;
    f.position.set(x * 0.11, M.planeY(0.33) - hy - 0.02, 0.33 - hz);
    upper.add(f);
    const f2 = mesh(G.cone, Mo.tooth);
    f2.scale.set(0.022, 0.05, 0.022);
    f2.position.set(x * 0.16, M.planeY(0.25) - hy + 0.015, 0.25 - hz);
    jaw.add(f2);
  }
  const flap = addWings(g, WING_MAT(), -1.45, 1.2, tc);
  return {
    group: g, upper, jaw,
    setOpen(o) {
      upper.rotation.x = -o * 0.85;
      jaw.rotation.x = o * 0.55;
    },
    animate: flap,
  };
}

// Charge les modèles 3D ; tant qu'ils ne sont pas là, les têtes construites par le code servent.
export async function loadModels() {
  const jobs = [
    [DRAGON_GLB.url, (g) => { dragon.model = prepareHead(g, DRAGON_GLB.cut); }],
    [DRAGON_BODY_GLB.url, (g) => { dragon.body = prepareSegment(g, DRAGON_BODY_GLB.scale, DRAGON_BODY_GLB.stretch); dragon.bodyModel = true; }],
    [DRAGON_TAIL_GLB.url, (g) => { dragon.tailModel = prepareTail(g); }],
    [DRAGON_WINGS_GLB.url, (g) => { dragon.wingsModel = prepareWings(g); }],
    [ROBOT_GLB.head.url, (g) => { robot.model = prepareHead(g, ROBOT_GLB.head.cut); }],
    [ROBOT_GLB.body.url, (g) => {
      robot.body = prepareSegment(g, ROBOT_GLB.body.scale, ROBOT_GLB.body.stretch, 'x');
      robot.bodyModel = true;
    }],
    [ROBOT_GLB.tail.url, (g) => { robot.tailModel = prepareTail(g, true); }],
    [ROBOT_GLB.pack.url, (g) => { robot.packModel = prepareJetpack(g); }],
  ];
  await Promise.all(jobs.map(async ([url, use]) => {
    try { use(await loadGLB(url)); } catch (e) { console.warn('Modèle 3D indisponible :', url, e.message); }
  }));
  dragon.version++;
  robot.version++;
}

// ---------- Robot Tripo ----------
// Tête : face vers +Z. Corps : tonneau dans l'axe X. Queue : cône, base côté +X.
// Jetpack : réacteurs tournés vers +Z (on les oriente vers l'arrière du serpent).
const ROBOT_GLB = {
  head: {
    url: 'models/robot-head.glb', scale: 2.8,
    cut: { y0: 0.13, z0: 0.34, slope: 0.35 }, // sous la plaque du nez, au-dessus du menton
    hinge: { y: 0.33, z: -0.22 },
  },
  body: { url: 'models/robot-body.glb', scale: 2.15, stretch: 1.35 },
  tail: { url: 'models/robot-tail.glb' },
  pack: { url: 'models/robot-jetpack.glb', scale: 2.3, nozzles: [[-0.27, 0.16, 0.3], [0.27, 0.16, 0.3]] },
};

function prepareJetpack(gltf) {
  const { geometry, material } = firstMesh(gltf);
  return { geometry, material: toon({ map: material.map }) };
}

const FLAME = new ConeGeometry(1, 1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.5); // pointe vers +Z

// Jetpack posé sur le dos, juste derrière la tête ; flammes aux réacteurs pendant le Turbo
function addJetpack(g, P, h, tc = 0) {
  const { scale, nozzles } = ROBOT_GLB.pack;
  const wrap = new Group();
  wrap.rotation.y = -Math.PI / 2; // réacteurs (+Z du modèle) vers l'arrière du serpent
  wrap.scale.setScalar(scale);
  wrap.position.set(-1.25, 0.55, 0);
  const m = new Mesh(P.geometry, tint(P.material, tc));
  m.castShadow = true;
  wrap.add(m);
  const flameMat = basic(`rf:${h}`, { color: hsl(h, 1, 0.7), transparent: true, opacity: 0.85 });
  const flames = nozzles.map(([x, y, z]) => {
    const f = new Mesh(FLAME, flameMat);
    f.position.set(x, y, z);
    f.scale.set(0.1, 0.1, 0.45);
    wrap.add(f);
    return f;
  });
  g.add(wrap);
  return (now, s) => {
    wrap.position.y = 0.55 + 0.04 * Math.sin(now / 220); // léger flottement
    for (const f of flames) {
      f.visible = !!s.b;
      if (s.b) f.scale.z = 0.45 + 0.15 * Math.sin(now / 30 + f.position.x * 10);
    }
  };
}

function modelRobotHead(M, h, v = 0) {
  const tc = tintFor('robot', v);
  const glow = basic(`rg:${h}`, { color: hsl(h, 1, 0.62), side: DoubleSide }); // bouche lumineuse
  const grill = std('robot-grill', { color: 0x1a1f2b, roughness: 0.8, side: DoubleSide });
  const { g, upper, jaw } = mountHead(M, ROBOT_GLB.head, grill, glow, tc);
  const fly = robot.packModel ? addJetpack(g, robot.packModel, h, tc) : null;
  return {
    group: g, upper, jaw,
    setOpen(o) {
      upper.rotation.x = -o * 0.8;
      jaw.rotation.x = o * 0.5;
    },
    animate: fly,
  };
}

const dragon = {
  body: { geometry: new SphereGeometry(1, 16, 10), material: toon() },
  tailScale: [3.2, 1.75, 2.9], // longueur, hauteur, largeur (en rayons)
  bodyColor(h, bot, i, out, v = 0) {
    if (dragon.bodyModel) return out.setScalar(1); // la texture donne les couleurs (variante : matériau recoloré)
    return out.set(i % 2 ? 0x8c0f0c : 0xb01a10); // rouge feu, comme la tête du modèle Tripo
  },
  // Queue Tripo, posée au bout du corps
  tail(v = 0) {
    if (!dragon.tailModel) return null;
    const m = new Mesh(dragon.tailModel.geometry, tint(dragon.tailModel.material, tintFor('dragon', v)));
    m.castShadow = true;
    const g = new Group();
    g.add(m);
    return g;
  },
  extras: [
    {
      // Piques dorées sur le dos, inclinées vers l'arrière
      geometry: new ConeGeometry(1, 1, 6).translate(0, 0.5, 0).rotateZ(0.55),
      material: toon({ color: GOLD }),
      every: 2, until: 0.88, hideWithModel: true, y: 0.82, scale: [0.32, 0.75, 0.32],
    },
  ],
  version: 0,
  model: null, // tête Tripo découpée, quand elle est chargée
  head(h, bot, v = 0) {
    if (dragon.model) return modelDragonHead(dragon.model, v);
    const g = new Group();
    const scale = std('d', { color: 0xb01a10, roughness: 0.55, metalness: 0.1, flatShading: true });
    const dark = std('dd', { color: 0x4a0606, roughness: 0.7 });
    const gold = std('gold', { color: GOLD, roughness: 0.35, metalness: 0.4 });
    const eye = basic('dragon-eye', { color: 0xffd23f });
    const slit = basic('slit', { color: 0x140804 });
    const wingMat = WING_MAT();

    const belly = std('dbl', { color: 0xd9534a, roughness: 0.6, flatShading: true });
    const M = MOUTH();
    const { upper, jaw, put } = hinged(g, -1.05, 0);
    put(upper,
      part(G.top, scale, -0.1, 0, 0, 1.08, 0.92, 1.02),
      part(G.top, scale, 0.85, 0, 0, 1.0, 0.5, 0.74), // museau
      part(G.discDown, M.palate, -0.1, -0.005, 0, 1.04, 1, 0.98),
      part(G.discDown, M.palate, 0.85, -0.006, 0, 0.96, 1, 0.7));
    put(jaw,
      part(G.bottom, belly, -0.1, 0, 0, 1.04, 0.55, 0.98),
      part(G.bottom, belly, 0.8, 0, 0, 0.98, 0.42, 0.7),
      part(G.disc, M.floor, -0.1, 0.005, 0, 1.0, 1, 0.94),
      part(G.disc, M.floor, 0.8, 0.006, 0, 0.94, 1, 0.66));
    tongue(put, jaw, M.tongue, 0.55, 0.04, 1.0);
    // Crocs : en haut vers le bas, en bas vers le haut, plus gros devant
    for (const z of [-1, 1]) {
      for (const [x, sz] of [[0.3, 0.2], [0.75, 0.22], [1.2, 0.26], [1.58, 0.36]]) {
        const edge = 0.74 * Math.sqrt(Math.max(0, 1 - ((x - 0.85) / 1.0) ** 2)) * 0.82;
        put(upper, fang(M.tooth, x, -0.12, z * edge, sz));
        if (x < 1.5) put(jaw, fang(M.tooth, x + 0.2, 0.1, z * edge * 0.95, sz * 0.8, true));
      }
    }
    for (const z of [-1, 1]) {
      put(upper,
        part(G.eye, dark, 1.68, 0.3, z * 0.24, 0.08, 0.08, 0.08), // narines
        part(G.eye, eye, 0.4, 0.5, z * 0.5, 0.24, 0.24, 0.24),
        part(G.box, slit, 0.58, 0.52, z * 0.56, 0.06, 0.32, 0.08));
      const horn = part(G.cone, gold, -0.45, 0.78, z * 0.4, 0.15, 0.95, 0.15);
      horn.rotation.set(z * 0.35, 0, 1.05);
      const frill = part(G.cone, gold, -0.3, 0.1, z * 0.95, 0.12, 0.6, 0.12);
      frill.rotation.set(z * 1.4, 0, 0.6);
      put(upper, horn, frill);
    }
    for (let k = 0; k < 3; k++) {
      const sp = part(G.cone, gold, -0.3 - k * 0.32, 0.98 - k * 0.12, 0, 0.09, 0.35, 0.09);
      sp.rotation.z = 0.6;
      put(upper, sp);
    }
    const flap = addWings(g, wingMat, -1.25, 0.75);
    return {
      group: g, upper, jaw,
      animate: flap,
    };
  },
};

// ---------- Robot ----------

const robot = {
  body: { geometry: new SphereGeometry(1, 12, 8), material: toon() },
  version: 0,
  model: null,
  tailScale: [3.2, 1.18, 1.3], // longueur, hauteur, largeur (en rayons) : la base tient dans le corps
  bodyColor(h, bot, i, out, v = 0) {
    if (robot.bodyModel) return out.setScalar(1);
    return out.set(i % 3 === 0 ? 0x6f7a90 : 0xb3bccc);
  },
  tail(v = 0) {
    if (!robot.tailModel) return null;
    const m = new Mesh(robot.tailModel.geometry, tint(robot.tailModel.material, tintFor('robot', v)));
    m.castShadow = true;
    const g = new Group();
    g.add(m);
    return g;
  },
  extras: [
    {
      // Anneaux lumineux autour du corps, à la couleur du joueur
      geometry: new TorusGeometry(1, 0.09, 8, 24).rotateY(Math.PI / 2),
      material: new MeshBasicMaterial({ color: 0xffffff }),
      every: 3, until: 0.92, y: 0, scale: [1.04, 1.04, 1.04], glow: true, hideWithModel: true,
    },
  ],
  head(h, bot, v = 0) {
    if (robot.model) return modelRobotHead(robot.model, h, v);
    const g = new Group();
    const metal = std('robot-metal', { color: 0xc3cbd9, roughness: 0.3, metalness: 0.75, flatShading: true });
    const dark = std('robot-dark', { color: 0x4a5368, roughness: 0.5, metalness: 0.6 });
    const glow = basic(`rg:${h}`, { color: hsl(h, 1, 0.62) });
    const flame = basic(`rf:${h}`, { color: hsl(h, 1, 0.7), transparent: true, opacity: 0.85 });

    const steel = std('robot-steel', { color: 0x8a94a8, roughness: 0.35, metalness: 0.7, flatShading: true });
    const grill = std('robot-grill', { color: 0x1a1f2b, roughness: 0.8, side: DoubleSide });
    const { upper, jaw, put } = hinged(g, -0.9, -0.12);
    put(upper,
      part(G.upperPlate, metal, 0.1, 0.3, 0),
      part(G.visor, glow, 1.02, 0.32, 0),
      part(G.box, grill, 0.1, -0.11, 0, 1.75, 0.02, 1.5),
      part(G.cyl, dark, -0.25, 0.95, 0, 0.05, 0.7, 0.05)); // antenne
    const ball = part(G.eye, glow, -0.25, 1.38, 0, 0.17, 0.17, 0.17);
    put(upper, ball);
    put(jaw,
      part(G.lowerPlate, steel, 0.1, -0.35, 0),
      part(G.box, glow, 0.2, -0.12, 0, 1.4, 0.03, 1.2)); // bouche lumineuse
    // Dents carrées en métal
    for (let k = -2; k <= 2; k++) {
      put(upper, part(G.box, metal, 0.95, -0.17, k * 0.28, 0.14, 0.16, 0.14));
      put(jaw, part(G.box, metal, 0.85, -0.05, k * 0.28 + 0.14, 0.12, 0.14, 0.12));
    }
    for (const z of [-1, 1]) {
      const ear = part(G.cyl, dark, -0.15, 0.25, z * 0.9, 0.3, 0.12, 0.3);
      ear.rotation.x = Math.PI / 2;
      put(upper, ear);
      for (const [y, pivot] of [[0.45, upper], [-0.35, jaw]]) {
        const bolt = part(G.cyl, dark, 0.6, y, z * 0.86, 0.07, 0.06, 0.07);
        bolt.rotation.x = Math.PI / 2;
        put(pivot, bolt);
      }
    }
    // Réacteur qui s'allume en accélération
    const jet = part(G.cone, flame, -1.5, 0.75, 0, 0.28, 1.2, 0.28);
    jet.rotation.z = Math.PI / 2;
    jet.castShadow = false;
    g.add(jet);
    g.add(part(G.cyl, dark, -0.95, 0.75, 0, 0.22, 0.5, 0.22).rotateZ(Math.PI / 2));
    return {
      group: g, upper, jaw,
      animate(now, s) {
        ball.visible = Math.floor(now / 450) % 2 === 0;
        jet.visible = !!s.b;
        if (s.b) jet.scale.y = 1 + 0.35 * Math.sin(now * 0.05);
      },
    };
  },
};

export const SKINS = { classic, dragon, robot };
