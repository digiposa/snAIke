// Skins des serpents, construits avec des formes simples de Three.js.
// Chaque skin fournit :
//  - body : géométrie et matériau des segments du corps (répétés en instances),
//  - bodyColor() : couleur de chaque segment,
//  - extras : décorations répétées le long du corps (piques, anneaux…),
//  - head() : la tête, un groupe orienté vers +X, à l'échelle d'un rayon 1.
// Pour brancher un modèle Tripo (GLB) plus tard, il suffit de remplacer head()
// ou body par le modèle chargé.

import {
  Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Shape, ShapeGeometry, SphereGeometry, TorusGeometry,
  BoxGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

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
const std = (key, opts) => mat(key, () => new MeshStandardMaterial(opts));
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
  eye: new SphereGeometry(1, 16, 12),
  cone: new ConeGeometry(1, 1, 10),
  cyl: new CylinderGeometry(1, 1, 1, 14),
  box: new BoxGeometry(1, 1, 1),
  helmet: new RoundedBoxGeometry(1.9, 1.25, 1.7, 3, 0.32),
  visor: new RoundedBoxGeometry(0.26, 0.34, 1.45, 2, 0.12),
};

// ---------- Classique ----------

const classic = {
  body: { geometry: new SphereGeometry(1, 18, 12), material: new MeshStandardMaterial({ roughness: 0.45, metalness: 0.05 }) },
  bodyColor(h, bot, i, out) {
    const stripe = i % 4 < 2;
    return out.setHSL(h / 360, bot ? 0.75 : 0.8, stripe ? (bot ? 0.42 : 0.46) : (bot ? 0.54 : 0.6));
  },
  extras: [],
  head(h, bot) {
    const g = new Group();
    const skin = std(`c:${h}:${bot}`, { color: hsl(h, 0.78, bot ? 0.48 : 0.56), roughness: 0.45 });
    const white = std('white', { color: 0xffffff, roughness: 0.3 });
    const pupil = std(bot ? 'pupil-bot' : 'pupil', { color: bot ? 0xaa0000 : 0x111111, roughness: 0.2 });
    g.add(part(G.sphere, skin, 0.1, 0, 0, 1.22, 0.88, 1.06));
    for (const z of [-1, 1]) {
      g.add(part(G.eye, white, 0.55, 0.42, z * 0.44, 0.33, 0.33, 0.33));
      g.add(part(G.eye, pupil, 0.8, 0.48, z * 0.47, 0.17, 0.17, 0.17));
    }
    return { group: g };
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

const dragon = {
  body: { geometry: new IcosahedronGeometry(1, 2), material: new MeshStandardMaterial({ roughness: 0.55, metalness: 0.1, flatShading: true }) },
  bodyColor(h, bot, i, out) {
    return out.setHSL(h / 360, 0.8, i % 2 ? 0.34 : 0.42);
  },
  extras: [
    {
      // Piques dorées sur le dos, inclinées vers l'arrière
      geometry: new ConeGeometry(1, 1, 6).translate(0, 0.5, 0).rotateZ(0.55),
      material: new MeshStandardMaterial({ color: GOLD, roughness: 0.35, metalness: 0.4 }),
      every: 2, until: 0.88, y: 0.82, scale: [0.32, 0.75, 0.32],
    },
  ],
  head(h) {
    const g = new Group();
    const scale = std(`d:${h}`, { color: hsl(h, 0.8, 0.4), roughness: 0.55, metalness: 0.1, flatShading: true });
    const dark = std(`dd:${h}`, { color: hsl(h, 0.7, 0.22), roughness: 0.7 });
    const gold = std('gold', { color: GOLD, roughness: 0.35, metalness: 0.4 });
    const eye = basic('dragon-eye', { color: 0xffd23f });
    const slit = basic('slit', { color: 0x140804 });
    const wingMat = std(`dw:${h}`, { color: hsl(h, 0.65, 0.32), roughness: 0.8, side: DoubleSide });

    g.add(part(G.sphere, scale, -0.05, 0.08, 0, 1.08, 0.88, 1.02));
    g.add(part(G.sphere, scale, 0.85, -0.08, 0, 0.95, 0.6, 0.78)); // museau
    for (const z of [-1, 1]) {
      g.add(part(G.eye, dark, 1.68, 0.15, z * 0.24, 0.08, 0.08, 0.08)); // narines
      g.add(part(G.eye, eye, 0.42, 0.46, z * 0.5, 0.24, 0.24, 0.24));
      g.add(part(G.box, slit, 0.6, 0.48, z * 0.56, 0.06, 0.32, 0.08));
      const horn = part(G.cone, gold, -0.4, 0.75, z * 0.4, 0.15, 0.95, 0.15);
      horn.rotation.set(z * 0.35, 0, 1.05);
      g.add(horn);
      const frill = part(G.cone, gold, -0.2, 0.05, z * 0.95, 0.12, 0.6, 0.12);
      frill.rotation.set(z * 1.4, 0, 0.6);
      g.add(frill);
    }
    for (let k = 0; k < 3; k++) {
      const sp = part(G.cone, gold, -0.25 - k * 0.32, 0.95 - k * 0.12, 0, 0.09, 0.35, 0.09);
      sp.rotation.z = 0.6;
      g.add(sp);
    }
    // Ailes, posées sur le dos juste derrière la tête
    const wings = [];
    for (const z of [-1, 1]) {
      const pivot = new Group();
      pivot.position.set(-1.25, 0.75, z * 0.3);
      const w = new Mesh(wingGeo, wingMat);
      w.castShadow = true;
      w.scale.set(0.9, 1, z * 0.9);
      pivot.add(w);
      g.add(pivot);
      wings.push({ pivot, z });
    }
    return {
      group: g,
      animate(now, s) {
        const speed = s.b ? 0.02 : 0.008;
        for (const { pivot, z } of wings) pivot.rotation.x = z * (0.25 + 0.45 * Math.sin(now * speed));
      },
    };
  },
};

// ---------- Robot ----------

const robot = {
  body: { geometry: new IcosahedronGeometry(1, 1), material: new MeshStandardMaterial({ roughness: 0.32, metalness: 0.75, flatShading: true }) },
  bodyColor(h, bot, i, out) {
    return out.set(i % 3 === 0 ? 0x6f7a90 : 0xb3bccc);
  },
  extras: [
    {
      // Anneaux lumineux autour du corps, à la couleur du joueur
      geometry: new TorusGeometry(1, 0.09, 8, 24).rotateY(Math.PI / 2),
      material: new MeshBasicMaterial({ color: 0xffffff }),
      every: 3, until: 0.92, y: 0, scale: [1.04, 1.04, 1.04], glow: true,
    },
  ],
  head(h) {
    const g = new Group();
    const metal = std('robot-metal', { color: 0xc3cbd9, roughness: 0.3, metalness: 0.75, flatShading: true });
    const dark = std('robot-dark', { color: 0x4a5368, roughness: 0.5, metalness: 0.6 });
    const glow = basic(`rg:${h}`, { color: hsl(h, 1, 0.62) });
    const flame = basic(`rf:${h}`, { color: hsl(h, 1, 0.7), transparent: true, opacity: 0.85 });

    g.add(part(G.helmet, metal, 0.1, 0.05, 0));
    g.add(part(G.visor, glow, 1.02, 0.2, 0));
    g.add(part(G.box, dark, 0.6, -0.5, 0, 1.2, 0.18, 1.3)); // mâchoire
    g.add(part(G.cyl, dark, -0.25, 0.95, 0, 0.05, 0.7, 0.05)); // antenne
    const ball = part(G.eye, glow, -0.25, 1.38, 0, 0.17, 0.17, 0.17);
    g.add(ball);
    for (const z of [-1, 1]) {
      const ear = part(G.cyl, dark, -0.15, 0.05, z * 0.9, 0.34, 0.12, 0.34);
      ear.rotation.x = Math.PI / 2;
      g.add(ear);
      for (const y of [0.35, -0.25]) {
        const bolt = part(G.cyl, dark, 0.6, y, z * 0.86, 0.07, 0.06, 0.07);
        bolt.rotation.x = Math.PI / 2;
        g.add(bolt);
      }
    }
    // Réacteur qui s'allume en accélération
    const jet = part(G.cone, flame, -1.5, 0.75, 0, 0.28, 1.2, 0.28);
    jet.rotation.z = Math.PI / 2;
    jet.castShadow = false;
    g.add(jet);
    g.add(part(G.cyl, dark, -0.95, 0.75, 0, 0.22, 0.5, 0.22).rotateZ(Math.PI / 2));
    return {
      group: g,
      animate(now, s) {
        ball.visible = Math.floor(now / 450) % 2 === 0;
        jet.visible = !!s.b;
        if (s.b) jet.scale.y = 1 + 0.35 * Math.sin(now * 0.05);
      },
    };
  },
};

export const SKINS = { classic, dragon, robot };
