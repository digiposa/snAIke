// Sons et musique du jeu, entièrement générés avec la Web Audio API (aucun fichier audio).
// Le navigateur n'autorise le son qu'après un geste de l'utilisateur : appeler unlock() sur un clic.

const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // numéro MIDI -> fréquence

export class Sound {
  constructor() {
    this.ctx = null;
    this.vol = { music: 0.5, sfx: 0.7 };
    this.muted = false;
    this.mode = null; // musique voulue : 'menu' | 'game' | null
    this.duck = 1; // baisse de la musique (menu pause)
    this.lastPop = 0;
    this.popCombo = 0;
  }

  // ---------- Mise en route ----------

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain();
      this.master.connect(c.destination);
      this.sfxBus = c.createGain();
      this.musicBus = c.createGain();
      // Un léger compresseur évite que les sons qui s'empilent saturent
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.sfxBus.connect(comp); this.musicBus.connect(comp); comp.connect(this.master);
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolumes();
      this.seq = { step: 0, next: 0 };
      this.timer = setInterval(() => this.schedule(), 25);
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
      });
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
  }

  setVolumes(music, sfx) {
    this.vol.music = music; this.vol.sfx = sfx;
    this.applyVolumes();
  }
  setMuted(m) { this.muted = m; this.applyVolumes(); }
  setDuck(d) { this.duck = d; this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1.8, t, 0.05); // après le compresseur : niveau final
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx * 0.9, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.32 * this.duck, t, 0.15);
  }

  music(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    if (this.seq) this.seq.step = 0;
  }

  // ---------- Briques de synthèse ----------

  tone(freq, dur, { type = 'sine', gain = 0.2, slide = 0, attack = 0.005, at = 0, bus, filter } = {}) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = filter.type || 'lowpass';
      f.frequency.value = filter.freq;
      o.connect(f); node = f;
    }
    node.connect(g); g.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, { gain = 0.2, type = 'bandpass', freq = 1000, q = 1, at = 0, bus, sweep } = {}) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }

  // ---------- Effets sonores ----------

  play(name, opt = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    switch (name) {
      case 'pop': { // petite bouchée : monte en aigu quand on enchaîne
        if (now - this.lastPop < 0.045) return;
        this.popCombo = now - this.lastPop < 0.6 ? Math.min(this.popCombo + 1, 12) : 0;
        this.lastPop = now;
        const f = 520 * 2 ** (this.popCombo / 12);
        this.tone(f, 0.08, { type: 'sine', gain: 0.16, slide: 1.6 });
        break;
      }
      case 'gulp': // grosse bouchée (boule, serpent)
        this.tone(330, 0.22, { type: 'sine', gain: 0.3, slide: 0.45 });
        this.tone(165, 0.25, { type: 'triangle', gain: 0.2, slide: 0.6, at: 0.04 });
        this.noise(0.12, { gain: 0.12, type: 'lowpass', freq: 600, at: 0.02 });
        break;
      case 'cut': // coup de lame
        this.noise(0.18, { gain: 0.35, type: 'highpass', freq: 2500, sweep: 0.3 });
        this.tone(900, 0.15, { type: 'sawtooth', gain: 0.1, slide: 0.25, filter: { freq: 3000 } });
        break;
      case 'hurt': // on se fait couper
        this.tone(300, 0.25, { type: 'square', gain: 0.12, slide: 0.5, filter: { freq: 1500 } });
        this.noise(0.15, { gain: 0.15, type: 'bandpass', freq: 500 });
        break;
      case 'turbo':
        this.noise(0.45, { gain: 0.25, type: 'bandpass', freq: 400, q: 2, sweep: 6 });
        [64, 68, 71, 76].forEach((n, i) => this.tone(NOTE(n), 0.09, { type: 'square', gain: 0.07, at: i * 0.05, filter: { freq: 2500 } }));
        break;
      case 'magnet':
        for (let i = 0; i < 5; i++) this.tone(NOTE(60 + (i % 2) * 7), 0.12, { type: 'sine', gain: 0.14, at: i * 0.06 });
        this.tone(NOTE(84), 0.35, { type: 'triangle', gain: 0.08, at: 0.3 });
        break;
      case 'shield':
        [72, 76, 79, 84].forEach((n) => this.tone(NOTE(n), 0.7, { type: 'triangle', gain: 0.09, attack: 0.01 }));
        this.tone(NOTE(96), 0.5, { type: 'sine', gain: 0.05, at: 0.08 });
        break;
      case 'giant': // grossit : glissando grave qui monte
        this.tone(NOTE(43), 0.6, { type: 'sawtooth', gain: 0.14, slide: 2, filter: { freq: 900 } });
        this.tone(NOTE(55), 0.6, { type: 'square', gain: 0.07, slide: 2, at: 0.05, filter: { freq: 1400 } });
        this.noise(0.4, { gain: 0.1, type: 'lowpass', freq: 300, sweep: 3 });
        break;
      case 'dash': // souffle qui part comme une fusée
        this.noise(0.35, { gain: 0.3, type: 'bandpass', freq: 900, q: 1.5, sweep: 5 });
        this.tone(NOTE(76), 0.2, { type: 'sawtooth', gain: 0.08, slide: 2.5, filter: { freq: 4000 } });
        break;
      case 'rain': // pluie de pièces : cascade de tintements
        for (let i = 0; i < 8; i++) this.tone(NOTE(84 + ((i * 5) % 12)), 0.08, { type: 'square', gain: 0.045, at: i * 0.07, filter: { freq: 5000 } });
        this.tone(NOTE(96), 0.4, { type: 'triangle', gain: 0.07, at: 0.56 });
        break;
      case 'frenzy': // frénésie : alarme qui accélère
        for (let i = 0; i < 6; i++) this.tone(NOTE(i % 2 ? 67 : 72), 0.1, { type: 'sawtooth', gain: 0.09, at: i * (0.14 - i * 0.012), filter: { freq: 2500 } });
        this.noise(0.5, { gain: 0.12, type: 'lowpass', freq: 250, at: 0.1 });
        break;
      case 'boom': // Explosion
        this.noise(0.9, { gain: 0.45, type: 'lowpass', freq: 900, sweep: 0.15 });
        this.tone(90, 0.7, { type: 'sine', gain: 0.35, slide: 0.4 });
        break;
      case 'wave': // clairon de début de vague
        this.tone(NOTE(57), 0.28, { type: 'sawtooth', gain: 0.13, filter: { freq: 1800 } });
        this.tone(NOTE(62), 0.5, { type: 'sawtooth', gain: 0.15, at: 0.25, filter: { freq: 1800 } });
        this.noise(0.3, { gain: 0.1, type: 'lowpass', freq: 200, at: 0.25 });
        break;
      case 'clear': // fanfare de fin de vague
        [60, 64, 67, 72, 76].forEach((n, i) => this.tone(NOTE(n), 0.22, { type: 'square', gain: 0.09, at: i * 0.08, filter: { freq: 3500 } }));
        this.tone(NOTE(84), 0.6, { type: 'triangle', gain: 0.12, at: 0.42 });
        break;
      case 'death': // on se fait manger
        this.tone(440, 0.6, { type: 'sawtooth', gain: 0.14, slide: 0.18, filter: { freq: 1200 } });
        this.noise(0.4, { gain: 0.15, type: 'lowpass', freq: 700, sweep: 0.3 });
        break;
      case 'over':
        [69, 65, 62, 57].forEach((n, i) => this.tone(NOTE(n), 0.4, { type: 'triangle', gain: 0.14, at: i * 0.22 }));
        break;
      case 'click':
        this.tone(1300, 0.03, { type: 'square', gain: 0.05, filter: { freq: 4000 } });
        break;
      case 'combo': { // monte d'un ton à chaque niveau de combo
        const lv = Math.min(opt.level || 2, 10);
        const base = 64 + lv * 2;
        [0, 4, 7, 12].forEach((d, i) => this.tone(NOTE(base + d), 0.12, { type: 'square', gain: 0.07, at: i * 0.045, filter: { freq: 3500 } }));
        break;
      }
      case 'coin':
        this.tone(NOTE(88), 0.05, { type: 'square', gain: 0.05, filter: { freq: 5000 } });
        this.tone(NOTE(95), 0.09, { type: 'square', gain: 0.05, at: 0.04, filter: { freq: 5000 } });
        break;
      case 'record':
        [72, 76, 79, 84, 88].forEach((n, i) => this.tone(NOTE(n), 0.18, { type: 'triangle', gain: 0.1, at: i * 0.07 }));
        break;
      case 'select':
        this.tone(NOTE(76), 0.06, { type: 'square', gain: 0.06, filter: { freq: 4000 } });
        this.tone(NOTE(83), 0.08, { type: 'square', gain: 0.06, at: 0.05, filter: { freq: 4000 } });
        break;
      default:
    }
    void opt;
  }

  // ---------- Musique (séquenceur) ----------
  // Grille de 16 pas par mesure, 4 accords : la mineur, fa, do, sol (Am F C G).

  schedule() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.mode) return;
    const c = this.ctx;
    const bpm = this.mode === 'game' ? 118 : 84;
    const stepDur = 60 / bpm / 4;
    const s = this.seq;
    if (s.next < c.currentTime) s.next = c.currentTime + 0.05;
    while (s.next < c.currentTime + 0.12) {
      this.musicStep(s.step, s.next, stepDur);
      s.next += stepDur;
      s.step = (s.step + 1) % 64;
    }
  }

  musicStep(step, t, sd) {
    const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const bar = Math.floor(step / 16), i = step % 16;
    const ch = CHORDS[bar];
    const bus = this.musicBus;
    const at = t - this.ctx.currentTime;
    const game = this.mode === 'game';
    // Basse : croches (jeu) ou blanches (menu)
    if (game ? i % 2 === 0 : i % 8 === 0) {
      const n = ch[0] - 12 + (game && i % 8 === 6 ? 7 : 0);
      this.tone(NOTE(n), sd * (game ? 1.8 : 7), { type: 'triangle', gain: 0.5, at, bus, attack: 0.01 });
    }
    // Arpège
    if (game || i % 2 === 0) {
      const pat = [0, 1, 2, 1, 2, 0, 1, 2];
      const n = ch[pat[i % 8]] + 12 + (i >= 8 && game ? 12 : 0);
      this.tone(NOTE(n), sd * 0.9, { type: game ? 'square' : 'triangle', gain: game ? 0.09 : 0.12, at, bus, filter: { freq: game ? 2200 : 1400 } });
    }
    // Nappe douce sur l'écran titre
    if (!game && i === 0) {
      for (const n of ch) this.tone(NOTE(n + 12), sd * 15, { type: 'sine', gain: 0.06, attack: 0.4, at, bus });
    }
    if (!game) return;
    // Batterie : grosse caisse, caisse claire, charleston
    if (i % 4 === 0) this.tone(150, 0.18, { type: 'sine', gain: 0.7, slide: 0.3, at, bus });
    if (i % 8 === 4) this.noise(0.14, { gain: 0.35, type: 'bandpass', freq: 1800, q: 0.8, at, bus });
    if (i % 2 === 1) this.noise(0.04, { gain: 0.12, type: 'highpass', freq: 7000, at, bus });
    // Petite mélodie toutes les deux mesures
    if (bar % 2 === 1 && [0, 3, 6, 10, 12].includes(i)) {
      const mel = { 0: 2, 3: 1, 6: 0, 10: 1, 12: 2 };
      this.tone(NOTE(ch[mel[i]] + 24), sd * 2.2, { type: 'triangle', gain: 0.1, at, bus });
    }
  }
}
