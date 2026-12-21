// Chargement des modèles 3D (GLB, par exemple générés avec Tripo) et préparation pour le jeu.

import { BufferGeometry, Float32BufferAttribute } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/* global __MODEL_V__ */
const MODEL_V = typeof __MODEL_V__ !== 'undefined' ? __MODEL_V__ : {};
export async function loadGLB(url) {
  // L'empreinte du fichier dans l'adresse : un modèle modifié ne sort jamais d'un ancien cache
  const res = await fetch(MODEL_V[url] ? `${url}?v=${MODEL_V[url]}` : url);
  if (!res.ok) throw new Error(`${url} : ${res.status}`);
  return new GLTFLoader().parseAsync(await res.arrayBuffer(), '');
}

// Récupère le premier maillage du modèle, positions exprimées dans le repère de la scène.
export function firstMesh(gltf) {
  gltf.scene.updateMatrixWorld(true);
  let found = null;
  gltf.scene.traverse((o) => { if (!found && o.isMesh) found = o; });
  if (!found) throw new Error('aucun maillage dans le modèle');
  const geometry = found.geometry.clone().applyMatrix4(found.matrixWorld);
  return { geometry, material: found.material };
}

// Sépare les triangles d'un maillage en deux groupes selon test(cx, cy, cz) sur leur centre.
export function splitBy(geometry, test) {
  const pos = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const tri = index ? index.array : Array.from({ length: pos.count }, (_, i) => i);
  const yes = [], no = [];
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    (test(cx, cy, cz) ? yes : no).push(a, b, c);
  }
  const part = (idx) => { const g = geometry.clone(); g.setIndex(idx); return g; };
  return [part(yes), part(no)];
}

// Coupe une tête fermée en deux le long de la ligne de la bouche, pour pouvoir l'ouvrir.
// La ligne est un plan : y = cut.y0 + cut.slope * (cut.z0 - z) (repère du modèle, face vers +Z).
// Renvoie le haut, la mâchoire et un « bouchon » qui ferme la coupe (palais / plancher de la bouche).
export function splitHead(geometry, cut) {
  const pos = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const tri = index ? index.array : Array.from({ length: pos.count }, (_, i) => i);
  const planeY = (z) => cut.y0 + cut.slope * (cut.z0 - z);

  const upperIdx = [], jawIdx = [];
  const owner = new Map(); // arête -> 1 (haut), 2 (mâchoire), 3 (les deux)
  const edgeKey = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const isJaw = cy < planeY(cz);
    (isJaw ? jawIdx : upperIdx).push(a, b, c);
    const bit = isJaw ? 2 : 1;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = edgeKey(p, q);
      owner.set(k, (owner.get(k) || 0) | bit);
    }
  }
  const part = (idx) => {
    const g = geometry.clone();
    g.setIndex(idx);
    return g;
  };

  // Bord de la coupe : sommets des arêtes partagées entre le haut et la mâchoire
  const pts = [];
  for (const [k, v] of owner) {
    if (v !== 3) continue;
    for (const i of [Math.floor(k / 1e6), k % 1e6]) pts.push([pos.getX(i), pos.getZ(i)]);
  }
  const hull = convexHull(pts);
  const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length;
  const cz = hull.reduce((s, p) => s + p[1], 0) / hull.length;
  const shrink = 0.96;
  const ring = hull.map(([x, z]) => [cx + (x - cx) * shrink, cz + (z - cz) * shrink]);
  const cap = (dy) => {
    const v = [];
    for (let i = 0; i < ring.length; i++) {
      const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length];
      v.push(cx, planeY(cz) + dy, cz, x1, planeY(z1) + dy, z1, x2, planeY(z2) + dy, z2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return g;
  };
  return { upper: part(upperIdx), jaw: part(jawIdx), capUpper: cap(0.004), capJaw: cap(-0.004), planeY, rim: ring, center: [cx, cz] };
}

function convexHull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// Cel shading : remplace les normales d'un modèle très détaillé par celles d'une forme lisse.
// Les détails (écailles…) restent dans la texture, mais la lumière se découpe en grands
// aplats nets au lieu d'un moucheté sur chaque petite bosse.

// Forme d'ovale (ellipsoïde) qui englobe le modèle, centré sur l'origine.
export function ellipsoidNormals(geometry) {
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  const a = (b.max.x - b.min.x) / 2, h = (b.max.y - b.min.y) / 2, c = (b.max.z - b.min.z) / 2;
  const cx = (b.max.x + b.min.x) / 2, cy = (b.max.y + b.min.y) / 2, cz = (b.max.z + b.min.z) / 2;
  const pos = geometry.getAttribute('position'), nor = geometry.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - cx) / (a * a), y = (pos.getY(i) - cy) / (h * h), z = (pos.getZ(i) - cz) / (c * c);
    const l = Math.hypot(x, y, z) || 1;
    nor.setXYZ(i, x / l, y / l, z / l);
  }
  nor.needsUpdate = true;
}

// Forme de tube le long de X (pour une queue) : la section est mesurée tranche par tranche,
// ce qui suit aussi une queue qui se recourbe.
export function tubeNormals(geometry, slices = 24) {
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  const pos = geometry.getAttribute('position'), nor = geometry.getAttribute('normal');
  const len = b.max.x - b.min.x || 1;
  const sl = Array.from({ length: slices }, () => ({ y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity }));
  const slice = (x) => Math.min(slices - 1, Math.floor(((x - b.min.x) / len) * slices));
  for (let i = 0; i < pos.count; i++) {
    const s = sl[slice(pos.getX(i))], y = pos.getY(i), z = pos.getZ(i);
    s.y0 = Math.min(s.y0, y); s.y1 = Math.max(s.y1, y); s.z0 = Math.min(s.z0, z); s.z1 = Math.max(s.z1, z);
  }
  for (let i = 0; i < pos.count; i++) {
    const s = sl[slice(pos.getX(i))];
    const hy = Math.max(1e-4, (s.y1 - s.y0) / 2), hz = Math.max(1e-4, (s.z1 - s.z0) / 2);
    const y = (pos.getY(i) - (s.y1 + s.y0) / 2) / (hy * hy), z = (pos.getZ(i) - (s.z1 + s.z0) / 2) / (hz * hz);
    const l = Math.hypot(y, z) || 1;
    nor.setXYZ(i, 0, y / l, z / l);
  }
  nor.needsUpdate = true;
}
