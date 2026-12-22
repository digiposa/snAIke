// Skins des serpents, construits avec des formes simples de Three.js.
// Chaque skin fournit :
//  - body : géométrie et matériau des segments du corps (répétés en instances),
//  - bodyColor() : couleur de chaque segment,
//  - extras : décorations répétées le long du corps (piques, anneaux…),
//  - head() : la tête, un groupe orienté vers +X, à l'échelle d'un rayon 1.
// Pour brancher un modèle Tripo (GLB) plus tard, il suffit de remplacer head()
// ou body par le modèle chargé.

import {
  BackSide, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group,
  Mesh, MeshBasicMaterial, Shape, ShapeGeometry, SphereGeometry, TorusGeometry,
  BoxGeometry, IcosahedronGeometry, BufferAttribute, BufferGeometry, Float32BufferAttribute,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ellipsoidNormals, firstMesh, loadGLB, splitBy, splitHead, tubeNormals } from './models.js';
import { colorize, toon, glow } from './toon.js';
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
  { id: 'bee', label: 'Abeille' },
  { id: 'candy', label: 'Bonbon' },
  { id: 'jungle', label: 'Jungle' },
  { id: 'lava', label: 'Magma' },
  { id: 'frost', label: 'Givre' },
  { id: 'tiger', label: 'Tigre' },
  { id: 'shark', label: 'Requin' },
  { id: 'skeleton', label: 'Squelette' },
  { id: 'unicorn', label: 'Licorne' },
  { id: 'galaxy', label: 'Galaxie' },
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
const glowBasic = (key, opts) => mat(key, () => glow(new MeshBasicMaterial(opts))); // (brille avec le halo)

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

function addModelWings(g, W, tc = 0, cfg = DRAGON_WINGS_GLB) {
  const { root, scale } = cfg;
  const [ax, ay] = cfg.at || [-1.5, 0.85]; // point d'attache sur la tête
  const wrap = new Group(); // repère du modèle → repère de la tête (envergure sur les côtés)
  wrap.rotation.y = Math.PI / 2;
  wrap.scale.setScalar(scale);
  wrap.position.set(ax, ay - root.y * scale, 0);
  g.add(wrap);
  // Deux pivots par aile : « flap » tourne autour de l'axe avant-arrière (battement),
  // « tilt » couche l'aile à plat, os devant, pour que la membrane soit visible de dessus.
  const sides = [[W.left, -1], [W.right, 1]].map(([geo, side]) => {
    const flap = new Group();
    flap.position.set(side * root.x, root.y, 0);
    const tilt = new Group();
    tilt.rotation.x = cfg.tilt ?? 1.3; // os devant, membrane étalée derrière, bien visible de dessus
    const m = new Mesh(geo, tint(W.material, tc));
    m.position.set(-side * root.x, -root.y, 0);
    m.castShadow = true;
    tilt.add(m);
    flap.add(tilt);
    wrap.add(flap);
    return { flap, side };
  });
  const [slow, fast] = cfg.speed || [0.008, 0.02];
  const [base, amp] = cfg.amp || [0.15, 0.45];
  return (now, s) => {
    const speed = s.b ? fast : slow;
    const a = base + amp * Math.sin(now * speed); // monte et descend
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
// Ailes : la paire est dans le plan XY (envergure en X, hauteur en Y), face vers +Z.
const DRAGON_WINGS_GLB = { url: 'models/dragon-wings.glb', root: { x: 0.03, y: 0.42 }, scale: 4.2 };

// Sépare l'aile gauche et l'aile droite pour les faire battre chacune autour de son épaule
function prepareWings(gltf, seeThrough = false) {
  const { geometry, material } = firstMesh(gltf);
  const [left, right] = splitBy(geometry, (x) => x < 0);
  const mat = seeThrough // ailes d'insecte : translucides, visibles des deux côtés
    ? toon({ map: material.map, transparent: true, opacity: 0.8, side: DoubleSide, depthWrite: false })
    : toon({ map: material.map });
  return { left, right, material: mat };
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

// Coupe une géométrie en deux selon la hauteur : les triangles sous y, et ceux qui dépassent
function splitAbove(geo, y) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const low = [], high = [];
  for (let t = 0; t < pos.count / 3; t++) {
    const top = Math.max(pos.getY(t * 3), pos.getY(t * 3 + 1), pos.getY(t * 3 + 2));
    (top <= y ? low : high).push(t);
  }
  const build = (tris) => {
    const out = new BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const sz = attr.itemSize, n = 3 * sz;
      const arr = new attr.array.constructor(tris.length * n);
      tris.forEach((t, i) => { for (let k = 0; k < n; k++) arr[i * n + k] = attr.array[t * n + k]; });
      out.setAttribute(name, new BufferAttribute(arr, sz, attr.normalized));
    }
    return out;
  };
  return [build(low), build(high)];
}

// Corps de la jungle : l'anneau d'un côté, sa feuille de l'autre (posée seulement sur un anneau sur 4)
function prepareJungleBody(gltf, scale, stretch) {
  const { geometry, material } = firstMesh(gltf);
  const [ring, leaf] = splitAbove(geometry, 0.64);
  ring.computeBoundingBox();
  const b = ring.boundingBox;
  for (const g of [ring, leaf]) g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  // L'anneau est un cylindre à bords droits : on l'arrondit en coussin (sinon on voit une pile de disques)
  const pos = ring.attributes.position, halfH = (b.max.y - b.min.y) / 2;
  for (let i = 0; i < pos.count; i++) {
    const ny = Math.min(1, Math.abs(pos.getY(i)) / halfH);
    const k = 0.6 + 0.4 * Math.sqrt(1 - ny ** 4);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  }
  ring.rotateY(Math.PI / 2);
  // La feuille est plantée debout : vue du dessus, on ne la voyait que par la tranche. On la couche vers l'arrière.
  leaf.rotateY(Math.PI / 2).translate(0, -halfH, 0).rotateZ(1.05).translate(0, halfH * 0.85, 0);
  for (const g of [ring, leaf]) g.scale(scale * stretch, scale, scale);
  ellipsoidNormals(ring);
  leaf.computeVertexNormals();
  return { body: { geometry: ring, material: toon({ map: material.map }) }, leaf: { geometry: leaf, material: toon({ map: material.map }) } };
}

// Queue : base à l'origine, pointe vers +X (on l'oriente ensuite vers l'arrière du serpent).
// flip : le modèle a sa base côté +X (robot) au lieu de -X (dragon).
function prepareTail(gltf, flip = false) {
  const { geometry, material } = firstMesh(gltf);
  if (flip === true) geometry.rotateY(Math.PI);
  else if (flip) geometry.rotateY(flip); // modèle dans un autre axe : angle donné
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
// ---------- Intérieur de la bouche (têtes modèles) ----------
// Dégradé du rose des gencives (bord, à l'avant) vers une gorge sombre (au fond, au centre)
const MOUTH_COLORS = {
  top: { rim: new Color(0xb83a63), mid: new Color(0x6e1430), throat: new Color(0x1a030a) },
  bottom: { rim: new Color(0xe0507e), mid: new Color(0x9c1f48), throat: new Color(0x250510) },
};
function shadeCap(geo, center, top) {
  if (geo.userData.shaded) return geo;
  const pos = geo.attributes.position, c = top ? MOUTH_COLORS.top : MOUTH_COLORS.bottom;
  let minZ = Infinity, maxZ = -Infinity, maxR = 0;
  for (let i = 0; i < pos.count; i++) {
    minZ = Math.min(minZ, pos.getZ(i)); maxZ = Math.max(maxZ, pos.getZ(i));
    maxR = Math.max(maxR, Math.hypot(pos.getX(i) - center[0], pos.getZ(i) - center[1]));
  }
  const col = new Float32Array(pos.count * 3), tmp = new Color();
  for (let i = 0; i < pos.count; i++) {
    const front = (pos.getZ(i) - minZ) / (maxZ - minZ || 1); // 0 au fond, 1 devant
    const edge = Math.hypot(pos.getX(i) - center[0], pos.getZ(i) - center[1]) / (maxR || 1); // 0 au centre, 1 au bord
    const k = Math.min(1, 0.1 + 0.9 * Math.max(edge ** 1.5, front * 0.7)); // la gorge : au fond, au centre
    if (k < 0.55) tmp.copy(c.throat).lerp(c.mid, k / 0.55);
    else tmp.copy(c.mid).lerp(c.rim, (k - 0.55) / 0.45);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.userData.shaded = true;
  return geo;
}
const capMat = () => std('mouth-cap', { vertexColors: true, side: DoubleSide });

// Langue arrondie et fourchue, posée sur le plancher de la bouche (repère de la mâchoire)
const TONGUE_GEO = new SphereGeometry(1, 14, 8);
function roundTongue(M, mesh, hy, hz, tz, len, wide, tilt) {
  const T = std('tongue2', { color: 0xff4f80 });
  const g = new Group();
  const piece = (x, z, sx, sy, sz, ry) => {
    const m = new Mesh(TONGUE_GEO, T);
    m.position.set(x, 0, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
    g.add(m);
  };
  piece(0, 0, wide, 0.016, len, 0);
  for (const side of [-1, 1]) piece(side * wide * 0.4, len * 0.95, wide * 0.3, 0.012, len * 0.3, side * 0.45); // fourche
  g.position.set(0, M.planeY(tz) - hy + 0.014, tz - hz);
  g.rotation.x = tilt;
  return g;
}

// Petites dents le long de l'avant de la mâchoire du haut, et deux crocs un peu plus grands
function addTeeth(M, upper, mesh, hy, hz, opts = {}) {
  if (!M.rim) return;
  const [cx, cz] = M.center;
  const front = M.rim.filter(([, z]) => z > cz + (opts.reach ?? 0.35) * (Math.max(...M.rim.map((p) => p[1])) - cz));
  if (front.length < 2) return;
  front.sort((a, b) => a[0] - b[0]);
  const minX = front[0][0], maxX = front[front.length - 1][0];
  const n = opts.count ?? 7, tooth = std('tooth', { color: 0xfffbea, roughness: 0.25 });
  for (let i = 0; i < n; i++) {
    const x = minX + (maxX - minX) * (0.08 + 0.84 * i / (n - 1));
    let best = front[0]; // point du bord le plus proche en x
    for (const p of front) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
    const z = cz + (best[1] - cz) * 0.93;
    const fangSize = i === 1 || i === n - 2 ? 1.8 : 1; // deux crocs
    const t = mesh(G.cone, tooth);
    const sz = (opts.size ?? 0.022) * fangSize;
    t.scale.set(sz * 0.8, sz * 2.2, sz * 0.8);
    t.rotation.x = Math.PI; // pointe vers le bas
    t.position.set(x, M.planeY(z) - hy - sz * 1.1, z - hz);
    upper.add(t);
  }
}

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
  // Bouche : dégradé gencives → gorge (sauf une bouche spéciale, comme celle du robot)
  const fancy = palate === 'fancy';
  upper.add(mesh(M.upper, tint(M.material, tc)), mesh(fancy ? shadeCap(M.capUpper, M.center, true) : M.capUpper, fancy ? capMat() : palate));
  jaw.add(mesh(M.jaw, tint(M.material, tc)), mesh(fancy ? shadeCap(M.capJaw, M.center, false) : M.capJaw, fancy ? capMat() : floor));
  return { g, upper, jaw, mesh, hy, hz };
}

function modelDragonHead(M, v = 0) {
  const tc = tintFor('dragon', v);
  const Mo = MOUTH();
  const { g, upper, jaw, mesh, hy, hz } = mountHead(M, DRAGON_GLB, 'fancy', 'fancy', tc);
  // Langue posée sur le plancher de la bouche, crocs aux coins des lèvres
  const tz = 0.12, tilt = Math.atan(DRAGON_GLB.cut.slope);
  jaw.add(roundTongue(M, mesh, hy, hz, tz, 0.14, 0.05, tilt));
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

// ---------- Tête d'abeille Tripo ----------
// Repère du modèle : face vers +Z, hauteur 0 → 1. Tête ronde : la bouche s'ouvre comme une balle
// qui s'entrouvre, entre le museau jaune et le menton crème (y ≈ 0,29), charnière à l'arrière.
const BEE_GLB = {
  url: 'models/bee-head.glb',
  cut: { y0: 0.29, z0: 0.45, slope: 0.05 },
  hinge: { y: 0.29, z: -0.3 },
  scale: 2.6,
};
// Corps : « coussin » duveteux, debout ; les morceaux sont teintés par groupes (jaune, noir) pour
// faire de larges rayures d'abeille (les bandes de la texture, trop serrées, faisaient un tigre).
// Queue : abdomen et dard, base côté -X.
// Ailes : la paire dans le plan XY, jointes au centre ; elles vrombissent très vite.
const BEE_BODY_GLB = { url: 'models/bee-body.glb', scale: 2.15, stretch: 1.6 };
// Bandes de couleur sur un corps texturé : une simple teinte ne suffit pas (la texture jaune de
// l'abeille n'a presque pas de bleu : on obtiendrait du brun ou de l'olive). Ces morceaux portent un
// marqueur (bleu > 1,5 dans la couleur d'instance) et le shader les passe en gris très sombre (abeille)
// ou les éclaircit vers le blanc crème (bonbon), en gardant le relief de la texture.
// light : variante pour des bandes claires (bonbon : blanc crème, le relief de la texture reste visible)
function bandMaterial(mat, light = false) {
  const prev = mat.onBeforeCompile;
  const band = light
    ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.93, 0.95), 0.82) * vColor.r;'
    : 'diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) * 0.045 * vColor.r);';
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #if defined( USE_COLOR )
        if (vColor.b > 1.5) { ${band} }
        else diffuseColor.rgb *= vColor.rgb;
      #endif`);
  };
  mat.customProgramCacheKey = () => (light ? 'toon-rim-band-light' : 'toon-rim-band-dark');
  return mat;
}
const BEE_WINGS_GLB = {
  url: 'models/bee-wings.glb', root: { x: 0.02, y: 0.3 }, scale: 2.4, at: [-0.9, 1.35],
  tilt: 1.15, speed: [0.05, 0.07], amp: [0.12, 0.3],
};

function modelBeeHead(M) {
  const Mo = MOUTH();
  const { g, upper, jaw, mesh, hy, hz } = mountHead(M, BEE_GLB, 'fancy', 'fancy');
  // Petite langue rose posée dans la bouche
  const tz = 0.22;
  jaw.add(roundTongue(M, mesh, hy, hz, tz - 0.06, 0.12, 0.08, Math.atan(BEE_GLB.cut.slope)));
  addTeeth(M, upper, mesh, hy, hz, { count: 5 });
  // Ailes qui vrombissent, sur l'arrière de la tête (modèle Tripo, sinon ailes simples)
  let animate;
  if (PROC.bee.wingsModel) animate = addModelWings(g, PROC.bee.wingsModel, 0, BEE_WINGS_GLB);
  else {
    const wm = basic('bee:wing', { color: 0xeaf6ff, transparent: true, opacity: 0.55, side: DoubleSide });
    const wings = [-1, 1].map((z) => {
      const w = part(G.eye, wm, -0.95, 1.35, z * 0.75, 0.7, 0.06, 0.4);
      w.castShadow = false;
      g.add(w);
      return { w, z };
    });
    animate = (now) => { for (const { w, z } of wings) w.rotation.x = z * (0.3 + 0.35 * Math.sin(now / 25)); };
  }
  return {
    group: g, upper, jaw,
    setOpen(o) {
      upper.rotation.x = -o * 0.45;
      jaw.rotation.x = o * 0.6;
    },
    animate,
  };
}

// ---------- Tête de bonbon Tripo ----------
// Repère du modèle : face vers +Z, hauteur 0 → 0,87. Bouche : le sourire, vers y ≈ 0,16 à l'avant.
// Le grand nœud bleu (« ailes » dans Tripo) est noué à l'arrière de la tête, penché pour se voir de dessus.
const CANDY_GLB = {
  url: 'models/candy-head.glb',
  cut: { y0: 0.16, z0: 0.45, slope: 0.12 },
  hinge: { y: 0.2, z: -0.28 },
  scale: 2.75,
};
const CANDY_BOW_GLB = { url: 'models/candy-bow.glb', scale: 2.3, at: [-1.05, 1.15], lean: -0.95, sway: 0.12 };
// Corps : coussin de bonbon rose à spirales blanches (debout, comme l'abeille).
// Queue : sucre d'orge rayé qui se recourbe, base côté -X, petite boule au bout.
const CANDY_BODY_GLB = { url: 'models/candy-body.glb', scale: 2.15, stretch: 1.55 };

// ---------- Jungle Tripo ----------
// Tête : face vers +Z, hauteur 0 → 1 (feuilles sur le crâne), bouche vers y ≈ 0,2 à l'avant.
// Collerette (« ailes » dans Tripo) : couronne de feuilles et d'hibiscus, portée derrière la tête.
// Corps : anneau tacheté debout, une feuille sur le dessus. Queue : base côté -X, feuille au bout.
const JUNGLE_GLB = {
  url: 'models/jungle-head.glb',
  cut: { y0: 0.2, z0: 0.45, slope: 0.1 },
  hinge: { y: 0.22, z: -0.25 },
  scale: 2.9,
};
const JUNGLE_COLLAR_GLB = { url: 'models/jungle-wings.glb', scale: 2.1, at: [-1.05, 0.35], lean: -1.05, sway: 0.05 };
const JUNGLE_BODY_GLB = { url: 'models/jungle-body.glb', scale: 2.1, stretch: 1.6 };

// ---------- Magma Tripo ----------
// Tête : roche à fissures de lave, face vers +Z, bouche vers y ≈ 0,17 à l'avant, flammes sur le crâne.
// Crête (« ailes » dans Tripo) : trois flammes, dressées derrière la tête. Corps : coussin de roche.
// Queue : dans l'axe Z (base côté +Z, flamme côté -Z) : on la tourne pour la mettre dans l'axe X.
const LAVA_GLB = {
  url: 'models/lava-head.glb',
  cut: { y0: 0.17, z0: 0.45, slope: 0.1 },
  hinge: { y: 0.2, z: -0.22 },
  scale: 2.8,
};
const LAVA_CREST_GLB = { url: 'models/lava-wings.glb', scale: 2.6, at: [-0.85, 1.35], lean: -0.5, sway: 0.08 };
const LAVA_BODY_GLB = { url: 'models/lava-body.glb', scale: 2.1, stretch: 1.55 };

// ---------- Squelette Tripo ----------
// Tête : crâne aux yeux rouges, face vers +Z, bouche vers y ≈ 0,17 à l'avant.
// Corps : vertèbre debout (percée au centre). Queue : os de plus en plus fins, base côté -X.
const SKELETON_GLB = {
  url: 'models/skeleton-head.glb',
  cut: { y0: 0.17, z0: 0.5, slope: 0.12 },
  hinge: { y: 0.22, z: -0.2 },
  scale: 2.7,
};
const SKELETON_BODY_GLB = { url: 'models/skeleton-body.glb', scale: 2.1, stretch: 1.6 };

// ---------- Galaxie Tripo ----------
// Tête : face vers +Z, nébuleuse et étoiles, bouche vers y ≈ 0,18 à l'avant.
// Anneau (« ailes » dans Tripo) : disque d'un petit trou noir qui flotte au-dessus de la tête. Corps : galet étoilé.
// Pas de queue : le corps s'affine en pointe.
const GALAXY_GLB = {
  url: 'models/galaxy-head.glb',
  cut: { y0: 0.18, z0: 0.5, slope: 0.1 },
  hinge: { y: 0.22, z: -0.2 },
  scale: 2.7,
};
// L'anneau du modèle est penché (~27° autour de Z) : on le remet à plat, puis on l'incline un peu autour de la tête
// Trou noir qui flotte au-dessus de la tête : l'anneau du modèle sert de disque d'accrétion (blanc, orange, rouge), autour d'une sphère noire
const GALAXY_RING_GLB = { url: 'models/galaxy-wings.glb', scale: 1.9, at: [-0.2, 2.05], ring: { level: -0.48, tilt: [0.3, -1.0] }, spin: 0.004, hole: 0.6 };
const GALAXY_BODY_GLB = { url: 'models/galaxy-body.glb', scale: 2.1, stretch: 1.55 };

// Nœud : centré sur sa boîte, face vers +Z dans le modèle
function prepareBow(gltf, shine = false) {
  const { geometry, material } = firstMesh(gltf);
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  geometry.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  // glow : des flammes, qui brillent par elles-mêmes (pas d'ombre propre)
  return { geometry, material: shine ? glow(new MeshBasicMaterial({ map: material.map })) : toon({ map: material.map }) };
}

// Tête modèle avec une décoration accrochée derrière (nœud du bonbon, collerette de la jungle)
function modelDecoHead(M, CFG, B, BCFG) {
  const Mo = MOUTH();
  const { g, upper, jaw, mesh, hy, hz } = mountHead(M, CFG, 'fancy', 'fancy');
  jaw.add(roundTongue(M, mesh, hy, hz, 0.17, 0.13, 0.08, Math.atan(CFG.cut.slope)));
  addTeeth(M, upper, mesh, hy, hz, CFG.teeth);
  let animate = null;
  if (B && BCFG.ring) { // anneau de planète : incliné autour de la tête, il tourne sur son axe
    const tiltG = new Group();
    tiltG.position.set(BCFG.at[0], BCFG.at[1], 0);
    tiltG.rotation.set(BCFG.ring.tilt[0], 0, BCFG.ring.tilt[1]);
    const spinG = new Group();
    spinG.scale.setScalar(BCFG.scale);
    const m = new Mesh(B.geometry, B.material);
    spinG.add(m);
    tiltG.add(spinG);
    g.add(tiltG);
    let glow = null;
    if (BCFG.hole) { // trou noir : sphère noire au centre du disque, et un halo violet qui palpite
      const core = new Mesh(TONGUE_GEO, new MeshBasicMaterial({ color: 0x05030a }));
      core.scale.setScalar(BCFG.hole);
      tiltG.add(core);
      // (face arrière seulement : le halo se voit autour du trou sans le délaver)
      glow = new Mesh(TONGUE_GEO, new MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.5, depthWrite: false, side: BackSide }));
      glow.scale.setScalar(BCFG.hole * 1.35);
      tiltG.add(glow);
    }
    animate = (now, s) => {
      spinG.rotation.y = now * BCFG.spin * (s.b ? 2.5 : 1); // le disque tourne vite autour du trou
      tiltG.position.y = BCFG.at[1] + 0.08 * Math.sin(now * 0.003); // il flotte
      if (glow) glow.scale.setScalar(BCFG.hole * (1.3 + 0.1 * Math.sin(now * 0.006)));
    };
  } else if (B) {
    const pivot = new Group(); // la décoration se balance autour de son centre
    pivot.position.set(BCFG.at[0], BCFG.at[1], 0);
    const lean = new Group();
    lean.rotation.y = Math.PI / 2; // face vers l'avant…
    lean.rotation.order = 'YXZ';
    lean.rotation.x = BCFG.lean; // … puis penchée en arrière pour qu'on la voie de dessus
    lean.scale.setScalar(BCFG.scale);
    const m = new Mesh(B.geometry, B.material);
    m.castShadow = true;
    lean.add(m);
    pivot.add(lean);
    g.add(pivot);
    animate = (now, s) => {
      const k = s.b ? 0.02 : 0.006;
      pivot.rotation.x = BCFG.sway * Math.sin(now * k);
      pivot.position.y = BCFG.at[1] + 0.05 * Math.sin(now * k * 1.7);
    };
  }
  return {
    group: g, upper, jaw,
    setOpen(o) {
      upper.rotation.x = -o * 0.5;
      jaw.rotation.x = o * 0.6;
    },
    animate,
  };
}

// Charge les modèles 3D ; tant qu'ils ne sont pas là, les têtes construites par le code servent.
export async function loadModels() {
  const jobs = [
    [DRAGON_GLB.url, (g) => { dragon.model = prepareHead(g, DRAGON_GLB.cut); }],
    [DRAGON_BODY_GLB.url, (g) => { dragon.body = prepareSegment(g, DRAGON_BODY_GLB.scale, DRAGON_BODY_GLB.stretch); dragon.bodyModel = true; }],
    [DRAGON_WINGS_GLB.url, (g) => { dragon.wingsModel = prepareWings(g); }],
    [ROBOT_GLB.head.url, (g) => { robot.model = prepareHead(g, ROBOT_GLB.head.cut); }],
    [ROBOT_GLB.body.url, (g) => {
      robot.body = prepareSegment(g, ROBOT_GLB.body.scale, ROBOT_GLB.body.stretch, 'x');
      robot.bodyModel = true;
    }],
    [ROBOT_GLB.pack.url, (g) => { robot.packModel = prepareJetpack(g); }],
    [BEE_GLB.url, (g) => { PROC.bee.model = prepareHead(g, BEE_GLB.cut); }],
    [BEE_BODY_GLB.url, (g) => {
      PROC.bee.body = prepareSegment(g, BEE_BODY_GLB.scale, BEE_BODY_GLB.stretch);
      bandMaterial(PROC.bee.body.material);
      PROC.bee.bodyModel = true;
    }],
    [BEE_WINGS_GLB.url, (g) => { PROC.bee.wingsModel = prepareWings(g, true); }],
    [CANDY_GLB.url, (g) => { PROC.candy.model = prepareHead(g, CANDY_GLB.cut); }],
    [CANDY_BOW_GLB.url, (g) => { PROC.candy.bowModel = prepareBow(g); }],
    [CANDY_BODY_GLB.url, (g) => {
      PROC.candy.body = prepareSegment(g, CANDY_BODY_GLB.scale, CANDY_BODY_GLB.stretch);
      bandMaterial(PROC.candy.body.material, true);
      PROC.candy.bodyModel = true;
    }],
    [JUNGLE_GLB.url, (g) => { PROC.jungle.model = prepareHead(g, JUNGLE_GLB.cut); }],
    [JUNGLE_COLLAR_GLB.url, (g) => { PROC.jungle.collarModel = prepareBow(g); }],
    [JUNGLE_BODY_GLB.url, (g) => {
      const { body, leaf } = prepareJungleBody(g, JUNGLE_BODY_GLB.scale, JUNGLE_BODY_GLB.stretch);
      PROC.jungle.body = body;
      PROC.jungle.leafExtra = { ...leaf, every: 4, until: 0.85, y: 0, scale: [1, 1, 1] };
      PROC.jungle.bodyModel = true;
    }],
    [LAVA_GLB.url, (g) => { PROC.lava.model = prepareHead(g, LAVA_GLB.cut); }],
    [LAVA_CREST_GLB.url, (g) => { PROC.lava.crestModel = prepareBow(g, true); }],
    [LAVA_BODY_GLB.url, (g) => {
      PROC.lava.body = prepareSegment(g, LAVA_BODY_GLB.scale, LAVA_BODY_GLB.stretch);
      PROC.lava.bodyModel = true;
    }],
    [SKELETON_GLB.url, (g) => { PROC.skeleton.model = prepareHead(g, SKELETON_GLB.cut); }],
    [SKELETON_BODY_GLB.url, (g) => {
      PROC.skeleton.body = prepareSegment(g, SKELETON_BODY_GLB.scale, SKELETON_BODY_GLB.stretch);
      PROC.skeleton.bodyModel = true;
    }],
    [GALAXY_GLB.url, (g) => { PROC.galaxy.model = prepareHead(g, GALAXY_GLB.cut); }],
    [GALAXY_RING_GLB.url, (g) => {
      const R = prepareBow(g, true);
      R.geometry.rotateZ(GALAXY_RING_GLB.ring.level); // à plat dans le plan horizontal
      // Disque d'accrétion façon film : blanc brûlant près du trou, puis orange, puis rouge sombre au bord
      const pos = R.geometry.attributes.position, col = new Float32Array(pos.count * 3);
      let r0 = Infinity, r1 = 0;
      for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getZ(i)); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }
      const hot = new Color(0xfff6e0), mid = new Color(0xffa22e), cold = new Color(0xb8320c), c = new Color();
      for (let i = 0; i < pos.count; i++) {
        const k = (Math.hypot(pos.getX(i), pos.getZ(i)) - r0) / (r1 - r0 || 1);
        if (k < 0.45) c.copy(hot).lerp(mid, k / 0.45); else c.copy(mid).lerp(cold, (k - 0.45) / 0.55);
        col.set([c.r, c.g, c.b], i * 3);
      }
      R.geometry.setAttribute('color', new Float32BufferAttribute(col, 3));
      R.material = glow(new MeshBasicMaterial({ vertexColors: true }));
      PROC.galaxy.ringModel = R;
    }],
    [GALAXY_BODY_GLB.url, (g) => {
      PROC.galaxy.body = prepareSegment(g, GALAXY_BODY_GLB.scale, GALAXY_BODY_GLB.stretch);
      PROC.galaxy.bodyModel = true;
    }],
  ];
  await Promise.all(jobs.map(async ([url, use]) => {
    try { use(await loadGLB(url)); } catch (e) { console.warn('Modèle 3D indisponible :', url, e.message); }
  }));
  dragon.version++;
  robot.version++;
  PROC.bee.version = (PROC.bee.version || 0) + 1;
  PROC.candy.version = (PROC.candy.version || 0) + 1;
  PROC.jungle.version = (PROC.jungle.version || 0) + 1;
  PROC.lava.version = (PROC.lava.version || 0) + 1;
  PROC.skeleton.version = (PROC.skeleton.version || 0) + 1;
  PROC.galaxy.version = (PROC.galaxy.version || 0) + 1;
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
  const flameMat = glowBasic(`rf:${h}`, { color: hsl(h, 1, 0.7), transparent: true, opacity: 0.85 });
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
  const glow = glowBasic(`rg:${h}`, { color: hsl(h, 1, 0.62), side: DoubleSide }); // bouche lumineuse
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
  tailScale: [3.6, 1.8, 3.2], // longueur, hauteur, largeur (en rayons) : calé sur la section du bout du corps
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
    const eye = glowBasic('dragon-eye', { color: 0xffd23f });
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
    const glow = glowBasic(`rg:${h}`, { color: hsl(h, 1, 0.62) });
    const flame = glowBasic(`rf:${h}`, { color: hsl(h, 1, 0.7), transparent: true, opacity: 0.85 });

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

// ---------- Skins procéduraux ----------
// Un skin = une description : couleurs et motif du corps, yeux, accessoires de tête, décorations
// le long du corps, queue. Chacun pourra être remplacé plus tard par des modèles Tripo.

const cone = new ConeGeometry(1, 1, 8).translate(0, 0.5, 0); // pointe vers le haut, base à 0
const flatCone = new ConeGeometry(1, 1, 4).translate(0, 0.5, 0).scale(1, 1, 0.25); // aileron / feuille
const gem = new IcosahedronGeometry(1, 1);

// Motifs : couleur du segment i
const PATTERN = {
  stripes: (cols, i, period = 2) => cols[Math.floor(i / period) % cols.length],
  cycle: (cols, i) => cols[i % cols.length],
  spots: (cols, i) => cols[(Math.imul(i + 7, 2654435761) >>> 28) % cols.length],
};

// Accessoires de tête (dans le repère de la tête : avant = +X, haut = +Y, rayon 1)
const ACC = {
  antennae(put, upper, M) {
    for (const z of [-1, 1]) {
      const stem = part(G.cyl, M.dark, -0.1, 1.05, z * 0.32, 0.04, 0.7, 0.04);
      stem.rotation.set(z * -0.35, 0, 0.35);
      put(upper, stem, part(G.eye, M.dark, -0.3, 1.38, z * 0.5, 0.13, 0.13, 0.13));
    }
  },
  horn(put, upper, M) { // corne de licorne
    const h = part(cone, M.gold, 0.4, 0.7, 0, 0.2, 1.35, 0.2);
    h.rotation.z = -0.5;
    put(upper, h);
  },
  mane(put, upper, M) {
    for (let k = 0; k < 5; k++) {
      const c = part(cone, k % 2 ? M.accent : M.accent2, -0.2 - k * 0.22, 0.7 - k * 0.06, 0, 0.13, 0.55, 0.13);
      c.rotation.z = 0.9;
      put(upper, c);
    }
  },
  ears(put, upper, M) {
    for (const z of [-1, 1]) {
      const e = part(cone, M.main, -0.15, 0.62, z * 0.5, 0.24, 0.45, 0.12);
      e.rotation.x = z * 0.35;
      put(upper, e, part(cone, M.dark, -0.12, 0.68, z * 0.52, 0.12, 0.25, 0.06));
    }
  },
  flames(put, upper, M) {
    for (let k = 0; k < 4; k++) {
      const f = part(cone, k % 2 ? M.glow : M.glow2, -0.1 - k * 0.25, 0.7 - k * 0.04, 0, 0.16, 0.6 - k * 0.08, 0.16);
      f.rotation.z = 0.5;
      put(upper, f);
    }
  },
  crystals(put, upper, M) {
    for (let k = 0; k < 3; k++) {
      for (const z of k ? [-1, 1] : [0]) {
        const c = part(gem, M.accent, -0.2 - k * 0.2, 0.75 - k * 0.1, z * 0.25, 0.14, 0.32, 0.14);
        c.rotation.set(z * 0.4, 0, 0.5);
        put(upper, c);
      }
    }
  },
  fin(put, upper, M) { // aileron de requin
    const f = part(flatCone, M.main, -0.35, 0.72, 0, 0.55, 0.9, 1);
    f.rotation.z = 0.55;
    put(upper, f);
  },
  bow(put, upper, M) { // nœud de bonbon
    for (const z of [-1, 1]) {
      const c = part(cone, M.accent, -0.2, 0.92, z * 0.22, 0.2, 0.36, 0.14);
      c.rotation.x = z * 1.4;
      put(upper, c);
    }
    put(upper, part(G.eye, M.accent, -0.2, 0.92, 0, 0.13, 0.13, 0.13));
  },
  leaves(put, upper, M) {
    for (let k = -2; k <= 2; k++) {
      const l = part(flatCone, k % 2 ? M.accent : M.accent2, -0.2, 0.72, k * 0.18, 0.28, 0.7, 1);
      l.rotation.set(k * 0.35, 0, 0.25);
      put(upper, l);
    }
  },
  ring(put, upper, M, g) { // anneau de planète autour de la tête
    const r = new Mesh(new TorusGeometry(1.35, 0.05, 8, 40).rotateX(Math.PI / 2), M.glow);
    r.rotation.set(0.35, 0, 0.25);
    g.add(r);
  },
};

// Yeux : ronds, mignons (grands), féroces (sourcils), lumineux, orbites de crâne
function eyes(put, upper, M, style, bot) {
  const pupil = std(bot ? 'pupil-bot' : 'pupil', { color: bot ? 0xaa0000 : 0x111111 });
  for (const z of [-1, 1]) {
    if (style === 'glow') {
      put(upper, part(G.eye, M.eyeGlow, 0.55, 0.45, z * 0.44, 0.26, 0.2, 0.26));
    } else if (style === 'socket') {
      put(upper, part(G.eye, M.socket, 0.58, 0.42, z * 0.42, 0.3, 0.3, 0.3));
      put(upper, part(G.eye, M.eyeGlow, 0.78, 0.44, z * 0.45, 0.1, 0.1, 0.1));
    } else {
      const big = style === 'cute' ? 1.25 : 1;
      put(upper, part(G.eye, M.white, 0.5, 0.45, z * 0.44, 0.33 * big, 0.33 * big, 0.33 * big));
      put(upper, part(G.eye, pupil, 0.76, 0.5, z * 0.47, 0.17 * big, 0.17 * big, 0.17 * big));
      if (style === 'angry') {
        const brow = part(G.box, M.dark, 0.55, 0.72, z * 0.42, 0.4, 0.08, 0.3);
        brow.rotation.x = z * -0.4;
        put(upper, brow);
      }
    }
  }
}

// Queues procédurales : base à l'origine, pointe vers +X (même convention que les queues Tripo)
const TAILS = {
  stinger: (M) => part(cone, M.dark, 0, 0, 0, 0.35, 1, 0.35).rotateZ(-Math.PI / 2),
  icicle: (M) => part(gem, M.accent, 0.5, 0, 0, 0.6, 0.22, 0.22),
  flame: (M) => part(cone, M.glow, 0, 0, 0, 0.4, 1.1, 0.4).rotateZ(-Math.PI / 2),
  fin: (M) => {
    const g = new Group();
    for (const s of [-1, 1]) {
      const f = part(flatCone, M.main, 0.1, 0, 0, 0.45, 1, 1);
      f.rotation.z = -Math.PI / 2 + s * 0.7;
      g.add(f);
    }
    return g;
  },
  leaf: (M) => part(flatCone, M.accent, 0, 0, 0, 0.45, 1, 1).rotateZ(-Math.PI / 2),
};

function procSkin(id, d) {
  const mats = () => ({
    main: std(`${id}:main`, { color: d.head }),
    chin: std(`${id}:chin`, { color: d.chin ?? d.head }),
    dark: std(`${id}:dark`, { color: d.dark ?? 0x1c1c22 }),
    accent: std(`${id}:acc`, { color: d.accent ?? 0xffffff }),
    accent2: std(`${id}:acc2`, { color: d.accent2 ?? d.accent ?? 0xffffff }),
    gold: std('gold', { color: GOLD }),
    white: std('white', { color: 0xffffff }),
    glow: glowBasic(`${id}:glow`, { color: d.glow ?? 0xffa024 }),
    glow2: glowBasic(`${id}:glow2`, { color: d.glow2 ?? d.glow ?? 0xffe066 }),
    eyeGlow: glowBasic(`${id}:eye`, { color: d.eyeGlow ?? 0xff3b30 }),
    socket: std('socket', { color: 0x111015 }),
  });
  const pattern = PATTERN[d.pattern || 'stripes'];
  const skin = {
    body: { geometry: d.gem ? new IcosahedronGeometry(1, 1) : new SphereGeometry(1, 16, 10), material: toon({ flatShading: !!d.gem }) },
    bodyColor(h, bot, i, out) {
      if (d.rainbow) return out.setHSL(((i * 22) % 360) / 360, 0.75, 0.68);
      return out.set(pattern(d.colors, i, d.period));
    },
    extras: (d.extras || []).map((e) => ({
      geometry: e.geo === 'cone' ? cone : e.geo === 'flat' ? flatCone : e.geo === 'gem' ? gem : e.geo === 'torus'
        ? new TorusGeometry(1, 0.12, 6, 16, Math.PI).rotateY(Math.PI / 2) : new SphereGeometry(1, 8, 6),
      material: e.glow ? glow(new MeshBasicMaterial({ color: e.color })) : toon({ color: e.color }),
      every: e.every || 2, until: e.until ?? 0.9, y: e.y ?? 0.8, scale: e.scale || [0.3, 0.6, 0.3],
    })),
    head(h, bot) {
      const g = new Group();
      const M = { ...MOUTH(), ...mats() };
      const { upper, jaw, put } = hinged(g, -0.95, 0);
      put(upper,
        part(G.top, M.main, 0.08, 0, 0, 1.25, 0.85, 1.06),
        part(G.discDown, M.palate, 0.08, -0.005, 0, 1.2, 1, 1.0));
      const teeth = d.teeth ? [0.95, 0.75, 0.55] : [0.95];
      for (const x of teeth) for (const z of [-1, 1]) put(upper, fang(M.tooth, x, -0.1, z * (0.38 + (0.95 - x) * 0.2), 0.26));
      eyes(put, upper, M, d.eyes || 'round', bot);
      put(jaw, part(G.bottom, M.chin, 0.08, 0, 0, 1.2, 0.55, 1.0), part(G.disc, M.floor, 0.08, 0.005, 0, 1.15, 1, 0.95));
      tongue(put, jaw, M.tongue, 0.35, 0.04, 0.8);
      for (const a of d.acc || []) ACC[a](put, upper, M, g);
      // Petites ailes d'abeille qui vrombissent
      let buzz = null;
      if (d.buzz) {
        const wm = basic(`${id}:wing`, { color: 0xeaf6ff, transparent: true, opacity: 0.55, side: DoubleSide });
        buzz = [-1, 1].map((z) => {
          const w = part(G.eye, wm, -1.1, 0.95, z * 0.55, 0.55, 0.06, 0.32);
          w.castShadow = false;
          g.add(w);
          return { w, z };
        });
      }
      return {
        group: g, upper, jaw,
        animate: buzz ? (now) => { for (const { w, z } of buzz) w.rotation.x = z * (0.3 + 0.35 * Math.sin(now / 25)); } : null,
      };
    },
  };
  if (d.tail) {
    skin.tailScale = d.tailScale || [1.6, 0.9, 0.9];
    skin.tail = () => {
      const g = new Group();
      const t = TAILS[d.tail](mats());
      t.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      g.add(t);
      return g;
    };
  }
  return skin;
}

const PROC = {
  bee: procSkin('bee', {
    colors: [0xffc21a, 0x1c1c22], period: 2, head: 0xffc21a, chin: 0xffe27a, eyes: 'cute',
    acc: ['antennae'], buzz: true, tail: 'stinger', tailScale: [1.3, 0.7, 0.7],
  }),
  candy: procSkin('candy', {
    colors: [0xff5fa2, 0xfff1f7], period: 1, head: 0xff79b4, chin: 0xffd0e4, accent: 0x7ad7ff, eyes: 'cute', acc: ['bow'],
  }),
  jungle: procSkin('jungle', {
    colors: [0x2f9e44, 0x51cf66, 0x2b8a3e], pattern: 'spots', head: 0x37b24d, chin: 0x8ce99a,
    accent: 0x2b8a3e, accent2: 0x69db7c, acc: ['leaves'], tail: 'leaf', tailScale: [1.5, 0.9, 0.9],
    extras: [{ geo: 'flat', color: 0x2b8a3e, every: 3, y: 0.75, scale: [0.35, 0.7, 1.2] }],
  }),
  lava: procSkin('lava', {
    colors: [0x2a1a14, 0x3a2219, 0x24130e], pattern: 'spots', head: 0x33201a, chin: 0x4a2a20, eyes: 'glow',
    eyeGlow: 0xffb020, glow: 0xff5a1a, glow2: 0xffc23d, acc: ['flames'], tail: 'flame', tailScale: [1.8, 1, 1],
    extras: [{ geo: 'sphere', glow: true, color: 0xff6a1a, every: 2, y: 0.72, scale: [0.32, 0.32, 0.32] }],
  }),
  frost: procSkin('frost', {
    colors: [0xbfefff, 0x8fd6ff], period: 1, gem: true, head: 0xc9f2ff, chin: 0xe9fbff, eyes: 'glow',
    eyeGlow: 0x38d6f5, accent: 0xe9fbff, acc: ['crystals'], tail: 'icicle', tailScale: [2, 1, 1],
    extras: [{ geo: 'cone', color: 0xe9fbff, every: 2, y: 0.8, scale: [0.22, 0.7, 0.22] }],
  }),
  tiger: procSkin('tiger', {
    colors: [0xff8c1a, 0xff8c1a, 0x1c1c22], pattern: 'cycle', head: 0xff8c1a, chin: 0xfff4e6, eyes: 'angry', acc: ['ears'],
  }),
  shark: procSkin('shark', {
    colors: [0x5b7f9e, 0x6b8fae], period: 3, head: 0x5b7f9e, chin: 0xf1f3f5, eyes: 'angry', teeth: true,
    acc: ['fin'], tail: 'fin', tailScale: [1.4, 1.1, 1.1],
    extras: [{ geo: 'flat', color: 0x4a6b88, every: 9, until: 0.7, y: 0.75, scale: [0.6, 1.1, 1.4] }],
  }),
  skeleton: procSkin('skeleton', {
    colors: [0xe9e4d6, 0xd2ccb9], period: 1, head: 0xf1ede2, chin: 0xe2dccb, eyes: 'socket', eyeGlow: 0xff3b30,
    extras: [{ geo: 'torus', color: 0xf8f4ea, every: 2, y: 0.05, scale: [1.12, 1.12, 1.12] }],
  }),
  unicorn: procSkin('unicorn', {
    rainbow: true, colors: [0xffffff], head: 0xfffaff, chin: 0xffe3f6, accent: 0xff8fd1, accent2: 0xb197fc,
    eyes: 'cute', acc: ['horn', 'mane'],
  }),
  galaxy: procSkin('galaxy', {
    colors: [0x1b1446, 0x2b1f6b, 0x0d1b4f], pattern: 'cycle', head: 0x221a5a, chin: 0x3b2f8f, eyes: 'glow',
    eyeGlow: 0xd0bfff, glow: 0x9b8cff, acc: ['ring'],
    extras: [
      { geo: 'sphere', glow: true, color: 0xffffff, every: 2, y: 0.9, scale: [0.14, 0.14, 0.14] },
      { geo: 'sphere', glow: true, color: 0xd0bfff, every: 3, y: 0.55, scale: [0.1, 0.1, 0.1] },
    ],
  }),
};

// Bonbon : la tête modèle (Tripo) et son grand nœud remplacent la tête construite par le code
{
  const candy = PROC.candy;
  const procHead = candy.head, procColor = candy.bodyColor;
  candy.model = null;
  candy.head = (h, bot, v) => (candy.model ? modelDecoHead(candy.model, CANDY_GLB, candy.bowModel, CANDY_BOW_GLB) : procHead(h, bot, v));
  // Corps : bandes de sucre d'orge, 2 morceaux roses puis 2 blanc crème (marqueur : voir bandMaterial)
  candy.bodyColor = (h, bot, i, out, v) => {
    if (!candy.bodyModel) return procColor(h, bot, i, out, v);
    return Math.floor(i / 2) % 2 ? out.setRGB(1, 1, 2) : out.setScalar(1);
  };
  // Queue en sucre d'orge (pas de queue tant que le modèle n'est pas chargé)
  candy.tailScale = [3.3, 2.7, 2.9];
  candy.tail = () => {
    if (!candy.tailModel) return null;
    const m = new Mesh(candy.tailModel.geometry, candy.tailModel.material);
    m.castShadow = true;
    const g = new Group();
    g.add(m);
    return g;
  };
}

// Jungle : tête, collerette, corps et queue modèles (Tripo) dès qu'ils sont chargés
{
  const jungle = PROC.jungle;
  const procHead = jungle.head, procTail = jungle.tail, procColor = jungle.bodyColor, procExtras = jungle.extras;
  jungle.model = null;
  jungle.head = (h, bot, v) => (jungle.model ? modelDecoHead(jungle.model, JUNGLE_GLB, jungle.collarModel, JUNGLE_COLLAR_GLB) : procHead(h, bot, v));
  // Corps : la texture du modèle, un anneau sur deux un peu plus sombre pour bien lire les segments
  jungle.bodyColor = (h, bot, i, out, v) => (jungle.bodyModel ? out.setScalar(i % 2 ? 0.88 : 1) : procColor(h, bot, i, out, v));
  Object.defineProperty(jungle, 'tailScale', { get: () => (jungle.tailModel ? [3.3, 2.9, 2.9] : [1.5, 0.9, 0.9]) });
  Object.defineProperty(jungle, 'extras', { get: () => (jungle.bodyModel ? [jungle.leafExtra] : procExtras) }); // une feuille tous les 4 anneaux
  jungle.tail = (...a) => {
    if (!jungle.tailModel) return procTail(...a);
    const m = new Mesh(jungle.tailModel.geometry, jungle.tailModel.material);
    m.castShadow = true;
    const g = new Group();
    g.add(m);
    return g;
  };
}

// Magma : tête, crête de flammes, corps et queue modèles (Tripo) dès qu'ils sont chargés
{
  const lava = PROC.lava;
  const procHead = lava.head, procTail = lava.tail, procColor = lava.bodyColor, procExtras = lava.extras, procScale = lava.tailScale;
  lava.model = null;
  lava.head = (h, bot, v) => (lava.model ? modelDecoHead(lava.model, LAVA_GLB, lava.crestModel, LAVA_CREST_GLB) : procHead(h, bot, v));
  lava.bodyColor = (h, bot, i, out, v) => (lava.bodyModel ? out.setScalar(i % 2 ? 0.9 : 1) : procColor(h, bot, i, out, v));
  Object.defineProperty(lava, 'extras', { get: () => (lava.bodyModel ? [] : procExtras) }); // les fissures de lave du modèle suffisent
  Object.defineProperty(lava, 'tailScale', { get: () => (lava.tailModel ? [3.4, 3.0, 3.0] : procScale) });
  lava.tail = (...a) => {
    if (!lava.tailModel) return procTail(...a);
    const m = new Mesh(lava.tailModel.geometry, lava.tailModel.material);
    m.castShadow = true;
    const g = new Group();
    g.add(m);
    return g;
  };
}

// Squelette : crâne, vertèbres et queue modèles (Tripo) dès qu'ils sont chargés
{
  const sk = PROC.skeleton;
  const procHead = sk.head, procTail = sk.tail, procColor = sk.bodyColor, procExtras = sk.extras, procScale = sk.tailScale;
  sk.model = null;
  sk.head = (h, bot, v) => (sk.model ? modelDecoHead(sk.model, SKELETON_GLB, null, null) : procHead(h, bot, v));
  // (le corps est plus éclairé que le crâne : on l'assombrit un peu pour qu'ils aient le même ton d'os)
  sk.bodyColor = (h, bot, i, out, v) => (sk.bodyModel ? out.setRGB(i % 2 ? 0.7 : 0.76, i % 2 ? 0.68 : 0.74, i % 2 ? 0.64 : 0.7) : procColor(h, bot, i, out, v));
  Object.defineProperty(sk, 'extras', { get: () => (sk.bodyModel ? [] : procExtras) }); // les côtes du modèle suffisent
  Object.defineProperty(sk, 'tailScale', { get: () => (sk.tailModel ? [3.6, 3.2, 3.2] : procScale) });
  sk.tail = (...a) => {
    if (!sk.tailModel) return typeof procTail === 'function' ? procTail(...a) : null; // (pas de queue dessinée)
    const m = new Mesh(sk.tailModel.geometry, sk.tailModel.material);
    m.castShadow = true;
    const g = new Group();
    g.add(m);
    return g;
  };
}

// Galaxie : tête, anneau et corps modèles (Tripo) ; pas de queue, le corps finit en pointe
{
  const gx = PROC.galaxy;
  const procHead = gx.head, procColor = gx.bodyColor, procExtras = gx.extras;
  gx.model = null;
  gx.head = (h, bot, v) => (gx.model ? modelDecoHead(gx.model, GALAXY_GLB, gx.ringModel, GALAXY_RING_GLB) : procHead(h, bot, v));
  gx.bodyColor = (h, bot, i, out, v) => (gx.bodyModel ? out.setScalar(i % 2 ? 0.9 : 1) : procColor(h, bot, i, out, v));
  Object.defineProperty(gx, 'extras', { get: () => (gx.bodyModel ? [] : procExtras) }); // les étoiles du modèle suffisent
}

// Abeille : la tête modèle (Tripo) remplace la tête construite par le code dès qu'elle est chargée
{
  const bee = PROC.bee;
  const procHead = bee.head, procTail = bee.tail, procColor = bee.bodyColor;
  bee.model = null;
  bee.head = (h, bot, v) => (bee.model ? modelBeeHead(bee.model) : procHead(h, bot, v));
  // Corps : larges rayures, 3 morceaux jaunes puis 3 noirs (marqueur : voir bandMaterial)
  bee.bodyColor = (h, bot, i, out, v) => {
    if (!bee.bodyModel) return procColor(h, bot, i, out, v);
    return Math.floor(i / 3) % 2 ? out.setRGB(1, 1, 2) : out.setScalar(1.05);
  };
  // Queue : abdomen et dard du modèle, à la taille du bout du corps
  Object.defineProperty(bee, 'tailScale', { get: () => (bee.tailModel ? [3.3, 3.1, 3.0] : [1.3, 0.7, 0.7]) });
  bee.tail = (v) => {
    if (!bee.tailModel) return procTail(v);
    const m = new Mesh(bee.tailModel.geometry, bee.tailModel.material);
    m.castShadow = true;
    const g = new Group();
    g.add(m);
    return g;
  };
}

export const SKINS = { classic, dragon, robot, ...PROC };
