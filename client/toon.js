// Cel shading : ombres en aplats (dégradé en 3 tons) et contour noir façon dessin animé.

import {
  BackSide, DataTexture, DoubleSide, Mesh, MeshBasicMaterial, MeshToonMaterial, NearestFilter, RedFormat, Vector3,
} from 'three';

// Trois paliers de lumière : ombre, demi-teinte, pleine lumière
const gradient = new DataTexture(new Uint8Array([95, 175, 255]), 3, 1, RedFormat);
gradient.minFilter = gradient.magFilter = NearestFilter;
gradient.generateMipmaps = false;
gradient.needsUpdate = true;

// Matériau « toon ». Accepte les mêmes options qu'un matériau standard (les réglages
// de métal / rugosité n'ont pas de sens ici et sont ignorés).
export function toon(opts = {}) {
  const { roughness, metalness, flatShading, ...rest } = opts; // eslint-disable-line no-unused-vars
  return new MeshToonMaterial({ gradientMap: gradient, ...rest });
}

export const OUTLINE_COLOR = 0x07080d;
export const OUTLINE = 0.07; // épaisseur du contour, en fraction du rayon du serpent

// Contour par « coque inversée » : on redessine l'objet un peu gonflé, faces arrière seulement.
const outlineCache = new Map();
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
