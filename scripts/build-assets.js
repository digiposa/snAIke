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
};

const assets = {};
for (const f of fs.readdirSync(PUBLIC_DIR)) {
  const type = MIME[path.extname(f)];
  if (!type) continue;
  const buf = fs.readFileSync(path.join(PUBLIC_DIR, f));
  const text = type.startsWith('text/') || type === 'image/svg+xml';
  assets['/' + f] = { type, body: text ? buf.toString('utf8') : buf.toString('base64'), b64: !text };
}
fs.writeFileSync(OUT, '// Généré par scripts/build-assets.js : ne pas modifier.\nexport default ' + JSON.stringify(assets) + ';\n');
console.log(`assets: ${Object.keys(assets).join(', ')}`);
