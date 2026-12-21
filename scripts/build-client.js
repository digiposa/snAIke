'use strict';
// Regroupe le client (client/*.js + Three.js) en un seul fichier public/client.js.
// Calcule aussi un numéro de version du jeu (empreinte des sources) et une empreinte par modèle 3D :
// le client compare sa version à celle du serveur (et se recharge s'il est en retard), et demande
// chaque modèle avec son empreinte (un modèle modifié n'est jamais servi depuis un ancien cache).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
function files(dir, skip) {
  const out = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (!skip(p)) out.push(p);
    }
  })(dir);
  return out;
}
const sources = [
  ...files(path.join(ROOT, 'client'), () => false),
  ...files(path.join(ROOT, 'src'), (p) => p.endsWith('.gen.js')),
  ...files(path.join(ROOT, 'public'), (p) => p.endsWith(path.join('public', 'client.js'))),
];
const all = crypto.createHash('sha1');
for (const f of sources) all.update(path.relative(ROOT, f)).update(fs.readFileSync(f));
const BUILD = all.digest('hex').slice(0, 12);
const MODEL_V = {};
for (const f of files(path.join(ROOT, 'public', 'models'), () => false)) {
  MODEL_V['models/' + path.basename(f)] = sha(fs.readFileSync(f));
}

esbuild.buildSync({
  entryPoints: [path.join(ROOT, 'client', 'main.js')],
  outfile: path.join(ROOT, 'public', 'client.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'none',
  logLevel: 'warning',
  define: { __BUILD__: JSON.stringify(BUILD), __MODEL_V__: JSON.stringify(MODEL_V) },
});
// Le serveur annonce la même version (voir /api/config)
const GEN = path.join(ROOT, 'src', 'build.gen.js');
const gen = `// Généré par scripts/build-client.js : ne pas modifier.\nexport const BUILD = ${JSON.stringify(BUILD)};\n`;
if (!fs.existsSync(GEN) || fs.readFileSync(GEN, 'utf8') !== gen) fs.writeFileSync(GEN, gen); // (seulement s'il change)
console.log(`client: public/client.js (version ${BUILD})`);
