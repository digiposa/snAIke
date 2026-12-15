// Aperçu 3D d'un skin dans la boutique et dans « Mes skins » : un serpent qui tourne en rond,
// dessiné dans son propre petit canevas (créé à la première ouverture, réutilisé ensuite).

import { World3D } from './render3d.js';

export class SkinPreview {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pvCanvas';
    this.world = null;
    this.look = { skin: 'classic', v: 0 };
    this.raf = 0;
    this.running = false;
  }

  // Place le canevas dans l'emplacement d'aperçu de la fenêtre ouverte et démarre l'animation
  mount(slot) {
    if (this.canvas.parentNode !== slot) slot.prepend(this.canvas);
    if (!this.world) this.world = new World3D(this.canvas, { lowPower: true });
    this.world.setQuality('medium');
    this.start();
  }

  show(skin, v = 0) { this.look = { skin, v }; }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.draw(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  draw(now) {
    const c = this.canvas, w = this.world;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (w.W !== W || w.H !== H) w.resize(W, H);
    // Serpent en forme de huit couché, tête bien visible au premier plan
    const R = 150, r = 26, n = 40, du = 0.075, u0 = now / 1800;
    const p = [];
    for (let k = 0; k < n; k++) {
      const u = u0 - k * du;
      p.push(Math.sin(u) * R * 1.5, Math.sin(u * 2) * R * 0.45);
    }
    const dx = Math.cos(u0) * R * 1.5, dy = Math.cos(u0 * 2) * R * 0.9;
    const snake = { i: -2, n: '', h: 195, k: this.look.skin, v: this.look.v, r, a: Math.atan2(dy, dx), b: 0, t: 0, g: 0, p };
    w.setView(0, 10, 1.55 * Math.min(1, W / 520 + 0.25));
    w.update([snake], [], now);
    w.render();
  }
}
