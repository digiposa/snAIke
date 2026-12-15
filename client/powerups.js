// Bonus : pastilles 3D posées sur la carte, et effets visibles sur les serpents qui en profitent.

import {
  AdditiveBlending, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  RingGeometry, Shape, SphereGeometry, TorusGeometry,
} from 'three';
import { outlineGroup, toon } from './toon.js';

// Même ordre que POWERUPS côté serveur : 0 Turbo, 1 Aimant, 2 Bouclier, 3 Géant, 4 Dash
export const POWERUP_INFO = [
  { name: 'Turbo', color: 0xffc23d, css: '#ffc23d', icon: 'i-bolt', hue: 45, sound: 'turbo' },
  { name: 'Aimant', color: 0xff4d5e, css: '#ff4d5e', icon: 'i-magnet', hue: 355, sound: 'magnet' },
  { name: 'Bouclier', color: 0x38d6f5, css: '#38d6f5', icon: 'i-shield', hue: 190, sound: 'shield' },
  { name: 'Géant', color: 0xb07bff, css: '#b07bff', icon: 'i-giant', hue: 268, sound: 'giant', hint: 'Ta taille compte double !' },
  { name: 'Dash', color: 0x5ff0b5, css: '#5ff0b5', icon: 'i-dash', hue: 155, sound: 'dash', hint: 'Tu coupes tout !' },
];
export const MAGNET_R = 320; // doit correspondre à C.MAGNET_R côté serveur

// ---------- Icônes en relief (repère : environ -0,6 → 0,6) ----------

function boltShape() {
  const s = new Shape();
  s.moveTo(0.16, 0.7); s.lineTo(-0.42, -0.06); s.lineTo(-0.02, -0.06); s.lineTo(-0.18, -0.7);
  s.lineTo(0.44, 0.12); s.lineTo(0.04, 0.12); s.closePath();
  return s;
}
function magnetShape() {
  const s = new Shape();
  s.moveTo(0.55, 0.12);
  s.absarc(0, 0.12, 0.55, 0, Math.PI, false);
  s.lineTo(-0.55, -0.6); s.lineTo(-0.25, -0.6); s.lineTo(-0.25, 0.12);
  s.absarc(0, 0.12, 0.25, Math.PI, 0, true);
  s.lineTo(0.25, -0.6); s.lineTo(0.55, -0.6); s.closePath();
  return s;
}
function shieldShape() {
  const s = new Shape();
  s.moveTo(0, 0.66);
  s.quadraticCurveTo(0.32, 0.54, 0.55, 0.54);
  s.lineTo(0.5, 0);
  s.quadraticCurveTo(0.42, -0.44, 0, -0.7);
  s.quadraticCurveTo(-0.42, -0.44, -0.5, 0);
  s.lineTo(-0.55, 0.54);
  s.quadraticCurveTo(-0.32, 0.54, 0, 0.66);
  return s;
}
function giantShape() { // flèche vers le haut posée sur deux marches
  const s = new Shape();
  s.moveTo(0, 0.72); s.lineTo(0.5, 0.2); s.lineTo(0.2, 0.2); s.lineTo(0.2, -0.1); s.lineTo(0.6, -0.1);
  s.lineTo(0.6, -0.7); s.lineTo(-0.6, -0.7); s.lineTo(-0.6, -0.1); s.lineTo(-0.2, -0.1); s.lineTo(-0.2, 0.2);
  s.lineTo(-0.5, 0.2); s.closePath();
  return s;
}
function dashShape() { // double chevron : deux formes séparées
  return [-0.36, 0.14].map((ox) => {
    const s = new Shape();
    s.moveTo(ox - 0.26, 0.6); s.lineTo(ox + 0.04, 0.6); s.lineTo(ox + 0.5, 0); s.lineTo(ox + 0.04, -0.6);
    s.lineTo(ox - 0.26, -0.6); s.lineTo(ox + 0.2, 0); s.closePath();
    return s;
  });
}
const ICON_GEO = [boltShape(), magnetShape(), shieldShape(), giantShape(), dashShape()].map((shape) =>
  new ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 })
    .translate(0, 0, -0.18));
const DISC = new CylinderGeometry(1, 1, 0.26, 40).rotateX(Math.PI / 2);
const RING = new RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
const BEAM = new CylinderGeometry(0.12, 0.5, 1, 20, 1, true).translate(0, 0.5, 0); // rai de lumière fin vers le haut

const TOKEN_R = 26; // rayon de la pastille, en unités du jeu

export function makePickup(k) {
  const info = POWERUP_INFO[k];
  const g = new Group();
  const token = new Group();
  token.add(new Mesh(DISC, toon({ color: new Color(info.color).multiplyScalar(0.55) })));
  const icon = new Mesh(ICON_GEO[k], toon({ color: info.color }));
  icon.scale.setScalar(0.92);
  token.add(icon);
  outlineGroup(token, 0.08, 0);
  token.traverse((o) => { if (o.isMesh && !o.userData.outline) o.castShadow = true; });
  token.scale.setScalar(TOKEN_R);
  token.position.y = TOKEN_R * 1.6;
  g.add(token);
  const ring = new Mesh(RING, new MeshBasicMaterial({ color: info.color, transparent: true, opacity: 0.55, depthWrite: false }));
  ring.scale.setScalar(TOKEN_R * 1.5);
  ring.position.y = 1;
  g.add(ring);
  const beam = new Mesh(BEAM, new MeshBasicMaterial({
    color: info.color, transparent: true, opacity: 0.09, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  }));
  beam.scale.set(TOKEN_R, TOKEN_R * 6, TOKEN_R);
  g.add(beam);
  return {
    group: g,
    animate(now, left) {
      token.rotation.y = now / 600;
      token.position.y = TOKEN_R * (1.6 + 0.25 * Math.sin(now / 300));
      const s = 1 + 0.12 * Math.sin(now / 200);
      ring.scale.setScalar(TOKEN_R * 1.5 * s);
      g.visible = left > 5 || Math.floor(now / 150) % 2 === 0; // clignote avant de disparaître
    },
  };
}

// ---------- Effets sur un serpent ----------

const BUBBLE = new SphereGeometry(1, 32, 20);
const BUBBLE_RING = new TorusGeometry(1, 0.035, 8, 48).rotateX(Math.PI / 2);
const ARC = new RingGeometry(0.965, 1, 10, 1, 0, Math.PI / 9).rotateX(-Math.PI / 2);

// Groupe posé en coordonnées du jeu (pas dans la tête, qui se cabre et change d'échelle)
export function makeSnakeFx() {
  const g = new Group();
  const shield = new Group();
  const shieldMat = new MeshBasicMaterial({
    color: 0x38d6f5, transparent: true, opacity: 0.16, depthWrite: false, blending: AdditiveBlending,
  });
  const shieldEdge = new MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: 0.8, depthWrite: false });
  shield.add(new Mesh(BUBBLE, shieldMat), new Mesh(BUBBLE_RING, shieldEdge));
  g.add(shield);
  const magnet = new Group();
  const arcMat = new MeshBasicMaterial({ color: 0xff4d5e, transparent: true, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < 9; i++) {
    const a = new Mesh(ARC, arcMat);
    a.rotation.y = (i / 9) * Math.PI * 2;
    magnet.add(a);
  }
  magnet.scale.setScalar(MAGNET_R);
  magnet.position.y = 2;
  g.add(magnet);
  // Géant : halo violet au sol ; Dash : anneau vert qui file
  const giant = new Mesh(RING, new MeshBasicMaterial({
    color: 0xb07bff, transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending,
  }));
  giant.position.y = 2;
  g.add(giant);
  const dash = new Mesh(RING, new MeshBasicMaterial({
    color: 0x5ff0b5, transparent: true, opacity: 0.8, depthWrite: false, blending: AdditiveBlending,
  }));
  dash.position.y = 3;
  g.add(dash);
  return {
    group: g,
    update(s, y0, now) {
      const f = s.f || 0;
      g.position.set(s.p[0], 0, s.p[1]);
      shield.visible = !!(f & 4);
      if (shield.visible) {
        const k = s.r * (2.3 + 0.08 * Math.sin(now / 150));
        shield.scale.setScalar(k);
        shield.position.y = y0;
      }
      giant.visible = !!(f & 8);
      if (giant.visible) giant.scale.setScalar(s.r * (2.1 + 0.25 * Math.sin(now / 120)));
      dash.visible = !!(f & 16);
      if (dash.visible) dash.scale.setScalar(s.r * (1.6 + ((now / 90) % 1) * 1.6));
      magnet.visible = !!(f & 2);
      if (magnet.visible) { magnet.rotation.y = -now / 900; magnet.scale.setScalar(s.mr || MAGNET_R); } // rayon amélioré
    },
  };
}
