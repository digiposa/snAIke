'use strict';
// Intègre les fichiers de public/ dans le Worker (src/assets.gen.js),
// pour ne pas dépendre de l'envoi séparé des fichiers statiques.
const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const OUT = path.join(__dirname, '..', 'src', 'assets.gen.js');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

const assets = {};
(function walk(dir, prefix) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) { walk(path.join(dir, f.name), prefix + f.name + '/'); continue; }
    const type = MIME[path.extname(f.name)];
    if (!type) continue;
    const buf = fs.readFileSync(path.join(dir, f.name));
    const text = type.startsWith('text/') || type === 'image/svg+xml';
    assets[prefix + f.name] = { type, body: text ? buf.toString('utf8') : buf.toString('base64'), b64: !text };
  }
})(PUBLIC_DIR, '/');
fs.writeFileSync(OUT, '// Généré par scripts/build-assets.js : ne pas modifier.\nexport default ' + JSON.stringify(assets) + ';\n');
console.log(`assets: ${Object.keys(assets).join(', ')}`);
