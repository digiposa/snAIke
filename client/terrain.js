// Textures du sol des mondes d'aventure, dessinées par le code (aucune image à télécharger).
// Chaque texture est une tuile carrée qui se répète sans raccord visible : tout ce qui déborde
// d'un bord est redessiné de l'autre côté. Tons volontairement sombres pour que la nourriture
// et les serpents restent bien lisibles.

const SIZE = 512; // pixels (= unités du jeu : une tuile couvre 512 × 512)

// Générateur pseudo-aléatoire : la même tuile à chaque fois
function rng(seed) {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}

// Dessine fn(x, y) à sa place et, si besoin, de l'autre côté des bords (raccord parfait)
function wrap(x, y, r, fn) {
  for (const dx of [-SIZE, 0, SIZE]) {
    for (const dy of [-SIZE, 0, SIZE]) {
      const px = x + dx, py = y + dy;
      if (px + r < 0 || px - r > SIZE || py + r < 0 || py - r > SIZE) continue;
      fn(px, py);
    }
  }
}

function blob(g, R, n, colors, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    const x = R() * SIZE, y = R() * SIZE, r = rMin + R() * (rMax - rMin);
    const ry = r * (0.6 + R() * 0.4), rot = R() * Math.PI; // tirés une fois : copies identiques aux bords
    const col = colors[Math.floor(R() * colors.length)];
    wrap(x, y, r, (px, py) => { // tache douce : la couleur s'estompe vers le bord
      const grad = g.createRadialGradient(px, py, 0, px, py, r);
      grad.addColorStop(0, col);
      grad.addColorStop(0.55, col);
      grad.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(px, py, r, ry, rot, 0, Math.PI * 2);
      g.fill();
    });
  }
}

// --- La Forêt : herbe, touffes, feuilles mortes, petites fleurs, coins de terre
function forest(g) {
  const R = rng(11);
  g.fillStyle = '#1d3a24';
  g.fillRect(0, 0, SIZE, SIZE);
  blob(g, R, 26, ['rgba(40,78,46,.55)', 'rgba(22,48,28,.6)', 'rgba(52,90,50,.35)'], 30, 90); // nuances d'herbe
  blob(g, R, 7, ['rgba(70,52,32,.55)', 'rgba(58,42,26,.5)'], 18, 40); // coins de terre
  // Brins d'herbe
  g.lineCap = 'round';
  for (let i = 0; i < 900; i++) {
    const x = R() * SIZE, y = R() * SIZE, h = 5 + R() * 9, a = -Math.PI / 2 + (R() - 0.5) * 0.9;
    g.strokeStyle = R() < 0.5 ? 'rgba(92,150,84,.55)' : 'rgba(60,112,62,.6)';
    g.lineWidth = 1.2 + R();
    wrap(x, y, h, (px, py) => { g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * h, py + Math.sin(a) * h); g.stroke(); });
  }
  // Feuilles mortes
  for (let i = 0; i < 26; i++) {
    const x = R() * SIZE, y = R() * SIZE, s = 5 + R() * 5, a = R() * Math.PI;
    g.fillStyle = ['rgba(150,98,40,.7)', 'rgba(120,70,30,.7)', 'rgba(170,130,50,.6)'][Math.floor(R() * 3)];
    wrap(x, y, s, (px, py) => { g.beginPath(); g.ellipse(px, py, s, s * 0.45, a, 0, Math.PI * 2); g.fill(); });
  }
  // Petites fleurs
  for (let i = 0; i < 18; i++) {
    const x = R() * SIZE, y = R() * SIZE;
    const c = ['#f2f4fa', '#ffd84d', '#ff9de2'][Math.floor(R() * 3)];
    wrap(x, y, 5, (px, py) => {
      g.fillStyle = c;
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc(px + Math.cos(a) * 2.6, py + Math.sin(a) * 2.6, 1.8, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#ffb020'; g.beginPath(); g.arc(px, py, 1.4, 0, Math.PI * 2); g.fill();
    });
  }
}

// --- La Prairie (RPG) : herbe claire et grasse, beaucoup de fleurs, quelques trèfles
function prairie(g) {
  const R = rng(31);
  g.fillStyle = '#3f7a34';
  g.fillRect(0, 0, SIZE, SIZE);
  blob(g, R, 26, ['rgba(92,150,60,.5)', 'rgba(56,110,44,.5)', 'rgba(120,170,70,.35)'], 30, 90); // nuances d'herbe
  g.lineCap = 'round';
  for (let i = 0; i < 1000; i++) { // brins d'herbe
    const x = R() * SIZE, y = R() * SIZE, h = 5 + R() * 8, a = -Math.PI / 2 + (R() - 0.5) * 0.9;
    g.strokeStyle = R() < 0.5 ? 'rgba(150,205,100,.55)' : 'rgba(96,160,70,.6)';
    g.lineWidth = 1.2 + R();
    wrap(x, y, h, (px, py) => { g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * h, py + Math.sin(a) * h); g.stroke(); });
  }
  for (let i = 0; i < 46; i++) { // fleurs
    const x = R() * SIZE, y = R() * SIZE;
    const c = ['#ffffff', '#ffe066', '#ff9de2', '#b197fc', '#ff8787'][Math.floor(R() * 5)];
    wrap(x, y, 6, (px, py) => {
      g.fillStyle = c;
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc(px + Math.cos(a) * 3, py + Math.sin(a) * 3, 2.1, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#ffb020'; g.beginPath(); g.arc(px, py, 1.6, 0, Math.PI * 2); g.fill();
    });
  }
}

// --- Le Désert : sable, ondulations des dunes, cailloux, sol craquelé
function desert(g) {
  const R = rng(23);
  g.fillStyle = '#6e5232';
  g.fillRect(0, 0, SIZE, SIZE);
  blob(g, R, 22, ['rgba(140,106,64,.45)', 'rgba(96,70,40,.45)', 'rgba(160,124,76,.3)'], 40, 110);
  // Ondulations : des vagues qui se raccordent (période = taille de la tuile)
  for (let row = 0; row < 22; row++) {
    const y0 = (row / 22) * SIZE + R() * 6;
    const amp = 5 + R() * 6, ph = R() * Math.PI * 2;
    g.strokeStyle = row % 2 ? 'rgba(200,160,100,.32)' : 'rgba(60,40,22,.32)';
    g.lineWidth = 2 + R() * 1.5;
    for (const dy of [-SIZE, 0, SIZE]) {
      g.beginPath();
      for (let x = 0; x <= SIZE; x += 8) {
        const y = y0 + dy + Math.sin((x / SIZE) * Math.PI * 4 + ph) * amp;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  // Craquelures
  g.strokeStyle = 'rgba(48,32,18,.45)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) {
    let x = R() * SIZE, y = R() * SIZE;
    const pts = [[x, y]];
    for (let k = 0; k < 4; k++) { x += (R() - 0.5) * 50; y += (R() - 0.5) * 50; pts.push([x, y]); }
    wrap(pts[0][0], pts[0][1], 110, (px, py) => {
      const ox = px - pts[0][0], oy = py - pts[0][1];
      g.beginPath(); pts.forEach(([a, b], j) => (j ? g.lineTo(a + ox, b + oy) : g.moveTo(a + ox, b + oy))); g.stroke();
    });
  }
  // Cailloux
  for (let i = 0; i < 40; i++) {
    const x = R() * SIZE, y = R() * SIZE, r = 1.5 + R() * 3.5;
    wrap(x, y, r + 2, (px, py) => {
      g.fillStyle = 'rgba(40,28,16,.5)'; g.beginPath(); g.ellipse(px + 1, py + 1.5, r, r * 0.7, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = ['#9c8462', '#857055', '#b09670'][i % 3]; g.beginPath(); g.ellipse(px, py, r, r * 0.7, 0, 0, Math.PI * 2); g.fill();
    });
  }
}

// --- Les Glaces : glace bleutée, reflets, fissures, plaques de givre
function ice(g) {
  const R = rng(37);
  g.fillStyle = '#2b4660';
  g.fillRect(0, 0, SIZE, SIZE);
  blob(g, R, 24, ['rgba(70,110,145,.45)', 'rgba(32,56,80,.5)', 'rgba(110,150,185,.25)'], 40, 120);
  // Reflets : traits clairs en diagonale
  g.lineCap = 'round';
  for (let i = 0; i < 30; i++) {
    const x = R() * SIZE, y = R() * SIZE, l = 20 + R() * 50;
    g.strokeStyle = `rgba(210,235,255,${0.08 + R() * 0.12})`;
    g.lineWidth = 2 + R() * 4;
    wrap(x, y, l, (px, py) => { g.beginPath(); g.moveTo(px, py); g.lineTo(px + l, py - l * 0.6); g.stroke(); });
  }
  // Fissures ramifiées
  const crack = (x, y, a, len, depth) => {
    const segs = [];
    let cx = x, cy = y;
    for (let k = 0; k < 5; k++) {
      a += (R() - 0.5) * 0.9;
      const nx = cx + Math.cos(a) * len / 5, ny = cy + Math.sin(a) * len / 5;
      segs.push([cx, cy, nx, ny]);
      if (depth < 2 && R() < 0.35) segs.push(...crack(nx, ny, a + (R() < 0.5 ? 0.9 : -0.9), len * 0.5, depth + 1));
      cx = nx; cy = ny;
    }
    return segs;
  };
  for (let i = 0; i < 8; i++) {
    const x = R() * SIZE, y = R() * SIZE;
    const segs = crack(x, y, R() * Math.PI * 2, 90 + R() * 80, 0);
    wrap(x, y, 200, (px, py) => {
      const ox = px - x, oy = py - y;
      for (const [a, b, c, d] of segs) {
        g.strokeStyle = 'rgba(10,22,36,.55)'; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(a + ox, b + oy); g.lineTo(c + ox, d + oy); g.stroke();
        g.strokeStyle = 'rgba(200,230,255,.35)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(a + ox + 1, b + oy + 1); g.lineTo(c + ox + 1, d + oy + 1); g.stroke();
      }
    });
  }
  // Givre : petits points blancs regroupés
  for (let i = 0; i < 14; i++) {
    const x = R() * SIZE, y = R() * SIZE;
    for (let k = 0; k < 25; k++) {
      const a = R() * Math.PI * 2, d = R() * 26, r = 0.8 + R() * 1.6;
      g.fillStyle = `rgba(230,245,255,${0.25 + R() * 0.35})`;
      wrap(x + Math.cos(a) * d, y + Math.sin(a) * d, r, (px, py) => { g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill(); });
    }
  }
}

const PAINTERS = { forest, desert, ice, prairie };

// Tuile (canvas) d'un monde, ou null si le monde n'a pas de texture propre
export function terrainTile(theme) {
  const paint = PAINTERS[theme];
  if (!paint) return null;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  paint(c.getContext('2d'));
  return c;
}
