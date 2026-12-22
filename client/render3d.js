// Rendu 3D de l'arène avec Three.js.
// Le monde du jeu est en 2D (x, y) : en 3D, x reste x, y devient z, et la hauteur est l'axe Y.
// La caméra garde une orientation fixe (le nord en haut de l'écran), inclinée au-dessus du joueur.

import {
  AdditiveBlending, CanvasTexture, CircleGeometry, Color, NormalBlending, CylinderGeometry, DirectionalLight, DoubleSide, Fog,
  HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Plane, Quaternion,
  Raycaster, RepeatWrapping, RingGeometry, Scene, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, Group,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SKINS, variantMaterial } from './skins.js';
import { SKIN_ORDER } from '../src/progress.js';
import { makePickup, makeSnakeFx } from './powerups.js';
import { OUTLINE, outlineGroup, outlineMaterial, setGlow, setOutlines, toon } from './toon.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { terrainTile } from './terrain.js';

const BG = 0x0a0e17;
const FOV = 45;
const TILT = 57 * Math.PI / 180; // angle de la caméra au-dessus de l'horizon
const UP = new Vector3(0, 1, 0);

export class World3D {
  constructor(canvas, { lowPower = false } = {}) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    const scene = (this.scene = new Scene());
    scene.background = new Color(BG);
    scene.fog = new Fog(BG, 1000, 3000);
    const pmrem = new PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;

    this.camera = new PerspectiveCamera(FOV, 1, 20, 9000);
    scene.add(new HemisphereLight(0xcfe3ff, 0x1a1f2e, 0.75));
    const sun = (this.sun = new DirectionalLight(0xffffff, 2.0));
    sun.castShadow = true;
    const sm = lowPower ? 1024 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    Object.assign(sun.shadow.camera, { left: -900, right: 900, top: 900, bottom: -900, near: 10, far: 3000 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 1.5;
    scene.add(sun, sun.target);

    this.worldR = 0;
    this.arena = null;
    this.setWorldR(2400);

    // Corps et décorations en instances : un lot par skin, et un par variante de couleur (créé au besoin)
    this.batches = {};
    this.batchFor('classic', 0); // les autres lots sont créés à la première apparition du skin
    this.heads = new Map(); // id du serpent -> { key, group, upper, jaw, animate, open, ... }
    this.snakeFx = new Map(); // id du serpent -> effets des bonus (bouclier, aimant)
    this.pickups = new Map(); // id du bonus -> pastille 3D
    this.bulges = new Map(); // id du serpent -> instants où il a avalé quelque chose
    this.flashes = new Map(); // id du serpent -> fin de son clignotement blanc (touché)
    this.lastNow = 0;

    // Nourriture
    this.food = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshBasicMaterial({ color: 0xffffff }), 3000);
    this.food.count = 0;
    this.food.frustumCulled = false;
    scene.add(this.food);
    // Pièces (pluie de pièces) : disques dorés, debout, qui tournent
    const coinGeo = new CylinderGeometry(1, 1, 0.22, 24).rotateX(Math.PI / 2);
    this.coins = new InstancedMesh(coinGeo, toon({ color: 0xffc23d, emissive: 0xffa21a, emissiveIntensity: 0.55 }), 400); // (brillent avec le halo)
    this.coins.count = 0;
    this.coins.frustumCulled = false;
    this.coins.castShadow = true;
    this.coinsOutline = new InstancedMesh(coinGeo, outlineMaterial(0.12), 400);
    this.coinsOutline.instanceMatrix = this.coins.instanceMatrix;
    this.coinsOutline.count = 0;
    this.coinsOutline.frustumCulled = false;
    scene.add(this.coins, this.coinsOutline);

    // Outils réutilisés à chaque image
    this._m = new Matrix4();
    this._q = new Quaternion();
    this._p = new Vector3();
    this._s = new Vector3();
    this._c = new Color();
    this._v = new Vector3();
    this._ray = new Raycaster();
    this._ndc = new Vector2();
    this._ground = new Plane(UP, 0);
    this.W = 1; this.H = 1; this.pxPerUnit = 1;
  }

  // Décorations répétées le long du corps (feuilles, piques…)
  makeExtras(skin, cap) {
    return skin.extras.map((e) => {
      const m = new InstancedMesh(e.geometry, e.material, Math.ceil(cap / e.every));
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = !e.glow;
      this.scene.add(m);
      return { def: e, mesh: m };
    });
  }

  // Lot d'instances (corps, contour, décorations, boules) pour un skin et une variante
  batchFor(skinId, v = 0) {
    const key = v ? `${skinId}:${v}` : skinId;
    let b = this.batches[key];
    if (b) return b;
    const skin = SKINS[skinId];
    const scene = this.scene;
    const cap = skinId === 'classic' ? 7000 : v ? 1500 : 3000;
    const mat = variantMaterial(skin.body.material, skinId, v);
    const inst = (geo, material, n) => {
      const mesh = new InstancedMesh(geo, material, n);
      mesh.count = 0;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    const body = inst(skin.body.geometry, mat, cap);
    body.castShadow = true; // pas d'ombres reçues : elles striaient le corps
    // Contour façon dessin animé : même géométrie, mêmes positions, gonflée et en noir
    const outline = inst(skin.body.geometry, outlineMaterial(OUTLINE), cap);
    outline.instanceMatrix = body.instanceMatrix;
    const extras = this.makeExtras(skin, cap);
    // Grosses boules laissées par un serpent coupé : même forme et même texture que son corps
    const chunk = inst(skin.body.geometry, mat, 400);
    chunk.castShadow = true;
    const chunkOutline = inst(skin.body.geometry, outlineMaterial(OUTLINE), 400);
    chunkOutline.instanceMatrix = chunk.instanceMatrix;
    b = { key, skinId, v, skin, cap, baseMat: skin.body.material, body, outline, extras, chunk, chunkOutline, front: frontOf(skin) };
    this.batches[key] = b;
    return b;
  }

  setWorldR(r) {
    if (r === this.worldR) return;
    this.worldR = r;
    if (this.arena) {
      this.scene.remove(this.arena.floor, this.arena.outside, this.arena.wall);
      if (this.arena.anim) this.scene.remove(this.arena.anim);
    }
    this.animTex = {}; // (leur répétition dépend de la taille de l'arène)
    const tile = hexTile();
    const floorTex = new CanvasTexture(tile);
    floorTex.wrapS = floorTex.wrapT = RepeatWrapping;
    floorTex.colorSpace = SRGBColorSpace;
    floorTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    floorTex.repeat.set((2 * r) / tile.width, (2 * r) / tile.height);
    const floor = new Mesh(new CircleGeometry(r, 128), new MeshStandardMaterial({ map: floorTex, color: 0x7b8598, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const outside = new Mesh(new RingGeometry(r, r * 4, 128, 1), new MeshStandardMaterial({ color: 0x2a0b14, roughness: 1 }));
    outside.rotation.x = -Math.PI / 2;
    outside.position.y = -0.5;
    const wall = new Mesh(
      new CylinderGeometry(r, r, 36, 160, 1, true),
      new MeshBasicMaterial({ color: 0xff3d5a, transparent: true, opacity: 0.42, side: DoubleSide, depthWrite: false }),
    );
    wall.position.y = 18;
    this.scene.add(floor, outside, wall);
    this.arena = { floor, outside, wall, hexTex: floorTex };
    // Sol animé des mondes de l'Aventure : un calque qui glisse au-dessus (ombres de nuages, reflets de glace)
    const anim = new Mesh(new CircleGeometry(r, 96), new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    anim.rotation.x = -Math.PI / 2;
    anim.position.y = 0.6;
    anim.visible = false;
    this.scene.add(anim);
    this.arena.anim = anim;
    this.terrains = {}; // (les textures des mondes dépendent de la taille de l'arène)
    this.theme = undefined; // nouveau sol : la lueur du chapitre sera réappliquée
  }

  // Qualité graphique : high (tout), medium (moins de pixels et d'ombre), low (ni ombres ni contours)
  setQuality(q) {
    this.quality = q;
    if (this.arena && this.arena.anim) this.arena.anim.visible = !!this.arena.anim.userData.kind && q !== 'low';
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'high' ? Math.min(dpr, 2) : q === 'medium' ? Math.min(dpr, 1.5) : 1);
    if (this.W > 1) this.renderer.setSize(this.W, this.H, false);
    this.sun.castShadow = q !== 'low';
    const sm = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== sm) {
      this.sun.shadow.mapSize.set(sm, sm);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    setOutlines(q !== 'low');
    // Halo lumineux (qualité haute) : seuls les matériaux « lumineux » dépassent le seuil
    this.bloomOn = q === 'high';
    setGlow(this.bloomOn ? 1.7 : 1);
    if (this.bloomOn && !this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.9, 0.55, 0.98); // force, rayon, seuil
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); if (this.W > 1) this.composer.setSize(this.W, this.H); }
  }

  resize(W, H) {
    this.W = W; this.H = H;
    this.renderer.setSize(W, H, false);
    if (this.composer) this.composer.setSize(W, H);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
  }

  // Place la caméra au-dessus de (cx, cy). zoom ~1 en jeu, plus grand = plus près.
  setView(cx, cy, zoom) {
    const { W, H } = this;
    const halfMin = (800 * Math.min(W, H)) / Math.hypot(W, H) / zoom; // même surface visible qu'en 2D
    const t = Math.tan((FOV * Math.PI) / 360);
    const aspect = W / H;
    const D = halfMin / (t * Math.min(aspect, 1 / Math.sin(TILT)));
    const cam = this.camera;
    cam.position.set(cx, D * Math.sin(TILT), cy + D * Math.cos(TILT));
    cam.lookAt(cx, 0, cy);
    cam.updateMatrixWorld();
    this.scene.fog.near = D * 1.15;
    this.scene.fog.far = D * 2.6;
    this.sun.position.set(cx - 1000, 750, cy + 250); // soleil assez bas et de côté : bandes d'ombre nettes
    this.sun.target.position.set(cx, 0, cy);
    this.pxPerUnit = H / (2 * D * t);
  }

  // Met à jour toutes les instances pour l'image courante.
  // Sol d'un monde d'aventure (forest, desert, ice), ou le quadrillage normal (null)
  setTheme(theme) {
    const t = theme || null;
    if (!this.arena || this.theme === t) return;
    this.theme = t;
    const mat = this.arena.floor.material;
    this.terrains = this.terrains || {};
    if (t && this.terrains[t] === undefined) { // texture dessinée une seule fois par monde
      const tile = terrainTile(t);
      let tex = null;
      if (tile) {
        tex = new CanvasTexture(tile);
        tex.wrapS = tex.wrapT = RepeatWrapping;
        tex.colorSpace = SRGBColorSpace;
        tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        tex.repeat.set((2 * this.worldR) / tile.width, (2 * this.worldR) / tile.height);
      }
      this.terrains[t] = tex;
    }
    const tex = t && this.terrains[t];
    // Calque animé : ombres de nuages (forêt, désert), reflets qui glissent (glace)
    const A = this.arena.anim;
    const kind = t === 'ice' ? 'glint' : t === 'forest' || t === 'desert' || t === 'prairie' ? 'clouds' : null;
    this.animTex = this.animTex || {};
    if (kind && !this.animTex[kind]) {
      const at = new CanvasTexture(overlayTile(kind));
      at.wrapS = at.wrapT = RepeatWrapping;
      at.repeat.set((2 * this.worldR) / (kind === 'glint' ? 900 : 1400), (2 * this.worldR) / (kind === 'glint' ? 900 : 1400));
      this.animTex[kind] = at;
    }
    A.userData.kind = kind;
    if (kind) {
      A.material.map = this.animTex[kind];
      A.material.blending = kind === 'glint' ? AdditiveBlending : NormalBlending;
      A.material.opacity = kind === 'glint' ? 0.55 : t === 'desert' ? 0.16 : 0.24;
      A.material.needsUpdate = true;
    }
    A.visible = !!kind && this.quality !== 'low';
    mat.map = tex || this.arena.hexTex;
    mat.color.setHex(tex ? 0xe6e6e6 : 0x7b8598);
    mat.needsUpdate = true;
  }

  // Défends l'œuf : l'œuf de dragon au centre (x, y, rayon, vie, vie max) ; null pour le cacher
  setEgg(e, now) {
    if (!e) { if (this.egg) this.egg.group.visible = false; return; }
    if (!this.egg) {
      const group = new Group();
      const mat = toon({ color: 0xffe7a8 });
      const shell = new Mesh(new SphereGeometry(1, 40, 28), mat);
      shell.scale.set(1, 1.3, 1);
      shell.castShadow = true;
      group.add(shell);
      const spotMat = toon({ color: 0xff8a3d });
      for (let i = 0; i < 9; i++) { // taches de dragon
        const a = i * 2.4, yy = -0.8 + (i / 9) * 1.6;
        const rr = Math.sqrt(1 - (yy / 1.3) ** 2 * 0.9);
        const spot = new Mesh(new SphereGeometry(0.16 + (i % 3) * 0.05, 12, 8), spotMat);
        spot.position.set(Math.cos(a) * rr * 0.96, yy * 1.0, Math.sin(a) * rr * 0.96);
        spot.scale.set(1, 0.4, 1);
        spot.lookAt(0, 0, 0);
        group.add(spot);
      }
      outlineGroup(group, 0.04, 0);
      this.scene.add(group);
      this.egg = { group, mat, lastHp: e[3], hitAt: 0, base: new Color(0xffe7a8), hurt: new Color(0xff6b5a) };
    }
    const g = this.egg;
    const [x, y, r, hp, max] = e;
    if (hp < g.lastHp) g.hitAt = now;
    g.lastHp = hp;
    const shake = Math.max(0, 1 - (now - g.hitAt) / 400);
    g.group.visible = true;
    g.group.position.set(x + Math.sin(now / 25) * 8 * shake, r * 1.3, y);
    g.group.rotation.z = Math.sin(now / 900) * 0.06 + Math.sin(now / 30) * 0.12 * shake;
    g.group.scale.setScalar(r);
    g.mat.color.copy(g.base).lerp(g.hurt, 1 - hp / max);
  }

  update(snakes, food, now, pu = [], chunks = [], coins = []) {
    const A = this.arena && this.arena.anim;
    if (A && A.visible && A.material.map) { // le calque du sol glisse doucement
      const sp = A.userData.kind === 'glint' ? 0.000018 : 0.000008;
      A.material.map.offset.set(now * sp, now * sp * 0.6);
    }
    const m = this._m, q = this._q, pos = this._p, sc = this._s, col = this._c;
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    for (const id in this.batches) {
      const b = this.batches[id];
      if (b.body.geometry !== b.skin.body.geometry || b.baseMat !== b.skin.body.material) { // modèle 3D chargé
        b.body.geometry = b.outline.geometry = b.skin.body.geometry;
        b.chunk.geometry = b.chunkOutline.geometry = b.skin.body.geometry;
        b.baseMat = b.skin.body.material;
        b.body.material = b.chunk.material = variantMaterial(b.baseMat, b.skinId, b.v);
        // … ses décorations et sa longueur changent aussi
        for (const ex of b.extras) { this.scene.remove(ex.mesh); ex.mesh.dispose(); }
        b.extras = this.makeExtras(b.skin, b.cap);
        b.front = frontOf(b.skin);
      }
    }
    // La bouche s'ouvre aussi devant les boules
    const mouthFood = chunks.length || coins.length ? food.slice() : food;
    for (let i = 0; i < chunks.length; i += 6) mouthFood.push(chunks[i], chunks[i + 1], chunks[i + 2], chunks[i + 3]);
    for (let i = 0; i < coins.length; i += 4) mouthFood.push(coins[i], coins[i + 1], coins[i + 2], 45);
    const counts = {};
    const countFor = (b) => counts[b.key] || (counts[b.key] = { body: 0, extras: b.extras.map(() => 0) });
    const seen = new Set();

    for (const s of snakes) {
      const skinId = SKINS[s.k] ? s.k : 'classic';
      const batch = this.batchFor(skinId, s.v || 0);
      const cnt = countFor(batch);
      const p = s.p, n = p.length / 2;
      if (n < 2) continue;
      const blink = s.g && Math.floor(now / 110) % 2 === 0;
      const bot = !!s.t;
      const r = s.r;
      const y0 = r * 0.62;

      const fl = this.flashes.get(s.i);
      const flashK = fl && now < fl ? (fl - now) / 220 : 0;
      if (fl && now >= fl) this.flashes.delete(s.i);
      const bulges = this.bulges.get(s.i);
      if (bulges) {
        while (bulges.length && (now - bulges[0]) / BULGE_MS > n + 3) bulges.shift();
        if (!bulges.length) this.bulges.delete(s.i);
      }
      if (!blink) {
        for (let k = 1; k < n; k++) {
          if (cnt.body >= batch.body.instanceMatrix.count) break;
          const x = p[k * 2], z = p[k * 2 + 1];
          const yaw = Math.atan2(p[k * 2 - 1] - z, p[k * 2 - 2] - x);
          // Corps en modèle 3D (morceaux allongés) : les premiers morceaux dépasseraient devant la charnière
          // de la mâchoire et se verraient dans la bouche ouverte. Ils restent à leur place mais sont
          // raccourcis vers l'avant juste ce qu'il faut (ceux qui sont déjà dans la tête ne se dessinent pas).
          let sx = 1;
          if (batch.skin.bodyModel && k < 12) {
            const room = Math.hypot(x - p[0], z - p[1]) - 0.55 * r; // place libre derrière la charnière
            if (room < 0.15 * r) continue;
            sx = Math.min(1, room / (batch.front * r));
          }
          const t = k / (n - 1);
          const taper = t > TAPER_FROM ? 1 - ((t - TAPER_FROM) / (1 - TAPER_FROM)) ** 1.4 * TAPER : 1; // (en pointe : pas de queue)
          let rr = r * taper;
          if (bulges) {
            for (const t0 of bulges) {
              const d = k - (now - t0) / BULGE_MS;
              if (d > -3 && d < 3) rr *= 1 + 0.42 * Math.exp(-(d * d) / 2.2);
            }
          }
          q.setFromAxisAngle(UP, -yaw);
          pos.set(x, y0 * taper + (r - rr) * 0.1, z);
          sc.set(rr * sx, rr, rr); // (sx : morceau raccourci vers l'avant, près de la tête)
          m.compose(pos, q, sc);
          batch.body.setMatrixAt(cnt.body, m);
          batch.skin.bodyColor(s.h, bot, k, col, s.v);
          if (s.b) { if (batch.skin.bodyModel) col.multiplyScalar(1.35); else col.lerp(WHITE, 0.22); }
          if (flashK > 0) { if (batch.skin.bodyModel) col.setScalar(1 + 0.45 * flashK); else col.lerp(WHITE, 0.8 * flashK); } // (< 1,5 : pas le marqueur des rayures)
          batch.body.setColorAt(cnt.body, col);
          cnt.body++;

          batch.extras.forEach((ex, j) => {
            const d = ex.def;
            if (k % d.every !== 0 || t > d.until || (d.hideWithModel && batch.skin.bodyModel)) return;
            if (cnt.extras[j] >= ex.mesh.instanceMatrix.count) return;
            pos.set(x, y0 * taper + d.y * rr, z);
            sc.set(rr * d.scale[0], rr * d.scale[1], rr * d.scale[2]);
            m.compose(pos, q, sc);
            ex.mesh.setMatrixAt(cnt.extras[j], m);
            if (d.glow) ex.mesh.setColorAt(cnt.extras[j], col.setHSL(s.h / 360, 1, s.b ? 0.75 : 0.62));
            cnt.extras[j]++;
          });
        }
      }

      // Tête
      seen.add(s.i);
      const key = `${skinId}:${s.v || 0}:${s.h}:${bot ? 1 : 0}:${batch.skin.version || 0}`;
      let head = this.heads.get(s.i);
      if (head && head.key !== key) { this.scene.remove(head.group); head = null; }
      if (!head) {
        head = { key, ...batch.skin.head(s.h, bot, s.v || 0) };
        outlineGroup(head.group);
        this.scene.add(head.group);
        this.heads.set(s.i, head);
      }
      head.group.visible = !blink;
      head.group.position.set(p[0], y0, p[1]);
      head.group.rotation.y = -s.a;
      head.group.scale.setScalar(r);
      this.mouth(head, s, mouthFood, now, dt);
      if (head.animate) head.animate(now, s);

      // Effets des bonus (bouclier, aimant)
      let fx = this.snakeFx.get(s.i);
      if (s.f && !fx) {
        fx = makeSnakeFx();
        this.scene.add(fx.group);
        this.snakeFx.set(s.i, fx);
      }
      if (fx) fx.update(s, y0, now);
    }

    for (const [id, head] of this.heads) {
      if (!seen.has(id)) { this.scene.remove(head.group); this.heads.delete(id); this.bulges.delete(id); }
    }
    for (const [id, fx] of this.snakeFx) {
      if (!seen.has(id)) { this.scene.remove(fx.group); this.snakeFx.delete(id); }
    }
    for (const id in this.batches) {
      const b = this.batches[id];
      const ct = countFor(b);
      b.body.count = ct.body;
      b.body.visible = b.outline.visible = ct.body > 0;
      b.body.instanceMatrix.needsUpdate = true;
      b.outline.count = ct.body;
      if (b.body.instanceColor) b.body.instanceColor.needsUpdate = true;
      b.extras.forEach((ex, j) => {
        ex.mesh.count = ct.extras[j];
        ex.mesh.visible = ct.extras[j] > 0;
        ex.mesh.instanceMatrix.needsUpdate = true;
        if (ex.mesh.instanceColor) ex.mesh.instanceColor.needsUpdate = true;
      });
    }

    // Nourriture : petites gemmes qui sautillent comme de la gelée (elles s'écrasent en touchant le sol)
    let fc = 0;
    const cap = this.food.instanceMatrix.count;
    for (let i = 0; i < food.length && fc < cap; i += 4) {
      const x = food[i], z = food[i + 1], r = food[i + 2], h = food[i + 3];
      const ph = now / 400 + i;
      q.setFromAxisAngle(UP, ph * 0.6);
      const hop = Math.abs(Math.sin(ph * 0.9)); // 0 au sol, 1 en haut du saut
      const squash = (1 - hop) ** 3; // écrasée juste au contact
      const k = r * 1.25;
      pos.set(x, r * (1.1 - 0.25 * squash) + hop * 5, z);
      sc.set(k * (1 + 0.22 * squash), k * (1 - 0.3 * squash + 0.08 * hop), k * (1 + 0.22 * squash));
      m.compose(pos, q, sc);
      this.food.setMatrixAt(fc, m);
      this.food.setColorAt(fc, col.setHSL(h / 360, 1, 0.62));
      fc++;
    }
    this.food.count = fc;

    // Pièces : x, y, rayon, id ; elles tombent du ciel à leur apparition puis tournent
    let nCoin = 0;
    const coinSeen = this._coinSeen || (this._coinSeen = new Map());
    for (let i = 0; i < coins.length && nCoin < 400; i += 4) {
      const id = coins[i + 3], r = coins[i + 2];
      if (!coinSeen.has(id)) coinSeen.set(id, now);
      const age = (now - coinSeen.get(id)) / 1000;
      const fall = age < 0.5 ? (1 - age / 0.5) ** 2 * 420 : 0;
      q.setFromAxisAngle(UP, now / 260 + id);
      pos.set(coins[i], r * 1.5 + fall + Math.sin(now / 300 + id) * 3, coins[i + 1]);
      sc.set(r, r, r);
      m.compose(pos, q, sc);
      this.coins.setMatrixAt(nCoin++, m);
    }
    if (coinSeen.size > 600) for (const k of coinSeen.keys()) { coinSeen.delete(k); if (coinSeen.size < 300) break; }
    this.coins.count = this.coinsOutline.count = nCoin;
    this.coins.instanceMatrix.needsUpdate = true;

    // Boules des serpents coupés : x, y, rayon, teinte, skin (+ 100 × variante), id
    const SKIN_IDS = SKIN_ORDER;
    const cc = {};
    for (let i = 0; i < chunks.length; i += 6) {
      const sk = chunks[i + 4] % 100, variant = Math.floor(chunks[i + 4] / 100); // skin + 100 × variante
      const b = this.batchFor(SKINS[SKIN_IDS[sk]] ? SKIN_IDS[sk] : 'classic', variant);
      const key = b.key;
      const n = cc[key] || (cc[key] = { n: 0 });
      if (n.n >= b.chunk.instanceMatrix.count) continue;
      const r = chunks[i + 2], id = chunks[i + 5];
      const ph = now / 500 + id;
      q.setFromAxisAngle(UP, id * 1.7 + now / 2500); // chacune tourne doucement sur elle-même
      pos.set(chunks[i], r * (0.8 + 0.08 * Math.sin(ph)), chunks[i + 1]);
      sc.setScalar(r * (1 + 0.05 * Math.sin(ph * 1.3)));
      m.compose(pos, q, sc);
      b.chunk.setMatrixAt(n.n, m);
      b.skin.bodyColor(chunks[i + 3], false, id, col, variant);
      b.chunk.setColorAt(n.n, col);
      n.n++;
    }
    for (const id in this.batches) {
      const b = this.batches[id], n = cc[id] ? cc[id].n : 0;
      b.chunk.count = b.chunkOutline.count = n;
      b.chunk.visible = b.chunkOutline.visible = n > 0;
      b.chunk.instanceMatrix.needsUpdate = true;
      if (b.chunk.instanceColor) b.chunk.instanceColor.needsUpdate = true;
    }

    // Bonus posés sur la carte : [id, x, y, type, secondes restantes] à la suite
    const here = new Set();
    for (let i = 0; i < pu.length; i += 5) {
      const id = pu[i];
      here.add(id);
      let pk = this.pickups.get(id);
      if (!pk) {
        pk = makePickup(pu[i + 3]);
        this.scene.add(pk.group);
        this.pickups.set(id, pk);
      }
      pk.group.position.set(pu[i + 1], 0, pu[i + 2]);
      pk.animate(now, pu[i + 4]);
    }
    for (const [id, pk] of this.pickups) {
      if (!here.has(id)) { this.scene.remove(pk.group); this.pickups.delete(id); }
    }
    this.food.instanceMatrix.needsUpdate = true;
    if (this.food.instanceColor) this.food.instanceColor.needsUpdate = true;
  }

  // La bouche s'ouvre quand de la nourriture approche devant la tête,
  // puis claque quand elle disparaît (avalée) et une bosse descend le long du corps.
  mouth(head, s, food, now, dt) {
    if (!head.upper) return;
    if (head.open === undefined) { head.open = 0; head.target = null; head.snapAt = 0; head.cycle = -1; }
    const hx = s.p[0], hy = s.p[1], r = s.r;
    let want = 0;
    if (s.i === -1) {
      // Serpent de démonstration du menu : bouchée toutes les 2,4 s
      const ph = (now % 2400) / 2400, cyc = Math.floor(now / 2400);
      want = ph > 0.35 && ph < 0.8 ? Math.min(1, (ph - 0.35) / 0.3) : 0;
      if (ph >= 0.8 && head.cycle !== cyc) { head.cycle = cyc; this.swallow(head, s.i, now); }
    } else {
      // A-t-on avalé la nourriture visée à l'image précédente ?
      // La nourriture visée a-t-elle disparu (avalée) ? On la cherche près de sa dernière position,
      // car l'aimant la fait glisser.
      if (head.target && head.open > 0.3) {
        let still = false;
        const tx = head.target[0], ty = head.target[1];
        for (let i = 0; i < food.length && !still; i += 4) {
          const dx = food[i] - tx, dy = food[i + 1] - ty;
          still = dx * dx + dy * dy < 45 * 45;
        }
        if (!still) this.swallow(head, s.i, now);
      }
      head.target = null;
      const ca = Math.cos(s.a), sa = Math.sin(s.a), reach = r * 4.5;
      let best = Infinity;
      for (let i = 0; i < food.length; i += 4) {
        const dx = food[i] - hx, dy = food[i + 1] - hy;
        if (dx > reach || dx < -reach || dy > reach || dy < -reach) continue;
        const fwd = dx * ca + dy * sa;
        if (fwd < -r * 0.3) continue; // derrière la tête
        const d = Math.hypot(dx, dy) - food[i + 2];
        if (d < best) { best = d; if (d < r * 2.2) head.target = [food[i], food[i + 1]]; }
      }
      if (best < reach) want = Math.min(1, 1.25 - best / (r * 3.6));
    }
    if (now - head.snapAt < 140) {
      head.open = Math.max(0, head.open - dt * 16); // claquement
    } else {
      head.open += (want - head.open) * Math.min(1, dt * (want > head.open ? 9 : 5));
    }
    const o = head.open;
    // La tête se cabre en ouvrant la bouche : la mâchoire reste au-dessus du sol
    head.group.rotation.z = o * BITE_PITCH;
    head.group.position.y += o * BITE_LIFT * r;
    if (head.setOpen) head.setOpen(o);
    else {
      head.upper.rotation.z = o * 0.85;
      head.jaw.rotation.z = -o * 0.55;
    }
  }

  swallow(head, id, now) {
    head.snapAt = now;
    head.target = null;
    let list = this.bulges.get(id);
    if (!list) { list = []; this.bulges.set(id, list); }
    if (list.length < 6) list.push(now);
  }

  render() {
    if (this.bloomOn && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  // Un serpent touché (coupé, mordu) clignote en blanc un instant
  flash(id, now) { this.flashes.set(id, now + 220); }

  // Point du sol (coordonnées du jeu) sous un point de l'écran, ou null.
  screenToGround(sx, sy) {
    this._ndc.set((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1);
    this._ray.setFromCamera(this._ndc, this.camera);
    const hit = this._ray.ray.intersectPlane(this._ground, this._v);
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  // Position à l'écran d'un point du jeu à une hauteur donnée.
  project(x, y, h = 0) {
    const v = this._v.set(x, h, y).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.W, y: ((1 - v.y) / 2) * this.H, front: v.z < 1 };
  }
}

const WHITE = new Color(0xffffff);
const TAPER_FROM = 0.5; // le corps commence à s'amincir à mi-longueur…
const TAPER = 0.8; // … jusqu'à 20 % du rayon au bout : il finit en pointe (plus de queue séparée)
// Taille de la queue, en rayons du serpent : longueur, hauteur, largeur.
// Sa base (creuse) doit tenir dans le dernier morceau du corps, qui est large et plat :
// on élargit donc la queue sur les côtés pour qu'elle prolonge la forme du corps.
const BITE_PITCH = 0.45; // inclinaison de la tête (radians) bouche grande ouverte
const BITE_LIFT = 0.42; // et léger soulèvement, en fraction du rayon
const BULGE_MS = 55; // temps pour que la bosse avance d'un segment

// Avancée d'un morceau du corps devant son centre (en rayons) : les modèles 3D sont allongés
function frontOf(skin) {
  skin.body.geometry.computeBoundingBox();
  return Math.max(1, skin.body.geometry.boundingBox.max.x);
}

// Calques animés du sol (tuiles qui se répètent sans couture)
// clouds : grandes ombres douces de nuages ; glint : traits de lumière en diagonale sur la glace
function overlayTile(kind) {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = kind === 'glint' ? 7 : 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const wrap = (fn) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) fn(dx, dy); }; // copies aux bords
  if (kind === 'clouds') {
    for (let i = 0; i < 7; i++) {
      const x = rnd() * S, y = rnd() * S, r = 60 + rnd() * 90, sx = 1 + rnd() * 0.8;
      wrap((dx, dy) => {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.save(); g.translate(x + dx, y + dy); g.scale(sx, 1); g.translate(-(x + dx), -(y + dy));
        g.fillStyle = gr; g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); g.restore();
      });
    }
  } else {
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const x = rnd() * S, y = rnd() * S, len = 60 + rnd() * 120, w = 3 + rnd() * 6;
      wrap((dx, dy) => {
        const gr = g.createLinearGradient(x + dx, y + dy, x + dx + len, y + dy - len);
        gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(235,250,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.strokeStyle = gr; g.lineWidth = w;
        g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + len, y + dy - len); g.stroke();
      });
    }
  }
  return c;
}

// Tuile hexagonale du sol (même motif que l'ancienne version 2D)
function hexTile() {
  const s = 60, h = Math.round(Math.sqrt(3) * s);
  const c = document.createElement('canvas');
  c.width = s * 3; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#0e1524';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(120,150,210,0.16)';
  g.lineWidth = 3;
  const hex = (cx, cy) => {
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      g.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
    }
    g.closePath();
    g.stroke();
  };
  for (const [x, y] of [[0, 0], [s * 3, 0], [0, h], [s * 3, h], [s * 1.5, h / 2]]) hex(x, y);
  return c;
}
