'use strict';
// Regroupe le client (client/*.js + Three.js) en un seul fichier public/client.js.
const path = require('path');
const esbuild = require('esbuild');

esbuild.buildSync({
  entryPoints: [path.join(__dirname, '..', 'client', 'main.js')],
  outfile: path.join(__dirname, '..', 'public', 'client.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'none',
  logLevel: 'warning',
});
console.log('client: public/client.js');
