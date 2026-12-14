// Chargement des modèles 3D (GLB, par exemple générés avec Tripo) et préparation pour le jeu.

import { BufferGeometry, Float32BufferAttribute } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export async function loadGLB(url) {
  const res = await fetch(url);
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
  return { upper: part(upperIdx), jaw: part(jawIdx), capUpper: cap(0.004), capJaw: cap(-0.004), planeY };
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
