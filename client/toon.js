// Cel shading : ombres en aplats (dégradé en 4 tons) et contour noir façon dessin animé.

import {
  BackSide, DataTexture, DoubleSide, Mesh, MeshBasicMaterial, MeshToonMaterial, NearestFilter, RedFormat, Vector3,
} from 'three';

// Quatre paliers de lumière : ombre, demi-teinte, lumière, plein soleil
const gradient = new DataTexture(new Uint8Array([80, 145, 210, 255]), 4, 1, RedFormat);
gradient.minFilter = gradient.magFilter = NearestFilter;
gradient.generateMipmaps = false;
gradient.needsUpdate = true;

// Matériau « toon ». Accepte les mêmes options qu'un matériau standard (les réglages
// de métal / rugosité n'ont pas de sens ici et sont ignorés).
// Un liseré d'ombre franc borde chaque forme (là où la surface se détourne de la caméra) :
// le relief se lit en aplats même sur une texture chargée comme les écailles du dragon.
const RIM = 0.6; // largeur du liseré (0 = aucun, 1 = toute la surface)
const RIM_DARK = 0.58; // luminosité dans le liseré
export function toon(opts = {}) {
  const { roughness, metalness, flatShading, ...rest } = opts; // eslint-disable-line no-unused-vars
  const m = new MeshToonMaterial({ gradientMap: gradient, ...rest });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rimDot = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
      outgoingLight *= rimDot > ${RIM.toFixed(2)} ? ${RIM_DARK.toFixed(2)} : 1.0;
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'toon-rim';
  return m;
}

export const OUTLINE_COLOR = 0x07080d;
export const OUTLINE = 0.07; // épaisseur du contour, en fraction du rayon du serpent

// Contour par « coque inversée » : on redessine l'objet un peu gonflé, faces arrière seulement.
const outlineCache = new Map();
let outlinesOn = true;
// Affiche ou masque tous les contours (option de qualité « Basse »)
// Matériaux lumineux (flammes, yeux, lave, trou noir…) : avec le halo (qualité haute), leur couleur
// dépasse 1 et seuls eux « bavent » de lumière ; sinon ils gardent leur couleur normale.
const glowMats = new Set();
let glowK = 1;
// boost : force propre à l'élément (un disque sombre a besoin de plus pour briller qu'une flamme claire)
export function glow(m, boost = 1) {
  m.userData.glowBase = m.color.clone();
  m.userData.glowBoost = boost;
  m.color.copy(m.userData.glowBase).multiplyScalar(1 + (glowK - 1) * boost);
  glowMats.add(m);
  return m;
}
export function setGlow(k) {
  glowK = k;
  for (const m of glowMats) m.color.copy(m.userData.glowBase).multiplyScalar(1 + (k - 1) * m.userData.glowBoost);
}

export function setOutlines(on) {
  outlinesOn = on;
  for (const m of outlineCache.values()) m.visible = on;
}
export function outlineMaterial(thickness) {
  const t = Math.round(thickness * 1000) / 1000;
  let m = outlineCache.get(t);
  if (!m) {
    m = new MeshBasicMaterial({ color: OUTLINE_COLOR, side: BackSide });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\ntransformed += normalize(normal) * ${t.toFixed(4)};`,
      );
    };
    m.customProgramCacheKey = () => `outline-${t}`;
    m.visible = outlinesOn;
    outlineCache.set(t, m);
  }
  return m;
}

// Ajoute un contour aux pièces principales d'une tête (les petits détails n'en ont pas besoin).
const _s = new Vector3();
export function outlineGroup(group, thickness = 0.06, minScale = 0.3) {
  group.updateMatrixWorld(true);
  const meshes = [];
  group.traverse((o) => { if (o.isMesh && !o.userData.outline) meshes.push(o); });
  for (const mesh of meshes) {
    const mat = mesh.material;
    if (mat.transparent || mat.side === DoubleSide) continue;
    mesh.getWorldScale(_s);
    const s = (_s.x + _s.y + _s.z) / 3 / group.scale.x;
    if (s < minScale) continue;
    const o = new Mesh(mesh.geometry, outlineMaterial(thickness / s));
    o.userData.outline = true;
    o.castShadow = false;
    mesh.add(o);
  }
}

// Variante de couleur : on garde la luminosité de la texture (détails des écailles, des plaques)
// et on la colore avec la teinte voulue. strength : 0 = couleurs d'origine, 1 = entièrement teinté.
const colorized = new Map();
export function colorize(mat, tint, strength = 0.8) {
  if (!tint) return mat;
  const key = `${mat.uuid}:${tint}:${strength}`;
  let m = colorized.get(key);
  if (m) return m;
  m = mat.clone();
  const base = mat.onBeforeCompile;
  // La teinte est donnée en sRGB (comme dans un éditeur d'image) ; le shader calcule en linéaire
  const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const r = lin(((tint >> 16) & 255) / 255), g = lin(((tint >> 8) & 255) / 255), b = lin((tint & 255) / 255);
  const vec = `vec3(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)})`;
  m.onBeforeCompile = (shader, renderer) => {
    if (base) base.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${vec} * clamp(lum * 3.2, 0.0, 1.4), ${strength.toFixed(2)}); }`);
  };
  const baseKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  m.customProgramCacheKey = () => `${baseKey}-tint-${tint}-${strength}`;
  colorized.set(key, m);
  return m;
}
