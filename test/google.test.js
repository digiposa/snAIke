'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { verifyIdToken } = require('../src/google');

const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function setup() {
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
  const sign = async (payload, header = { alg: 'RS256', kid: 'k1' }) => {
    const data = `${enc(header)}.${enc(payload)}`;
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(data));
    return `${data}.${Buffer.from(sig).toString('base64url')}`;
  };
  return { keys: [jwk], sign };
}
const NOW = 1_800_000_000;
const good = { iss: 'https://accounts.google.com', aud: 'CLIENT', sub: '1234567890', exp: NOW + 600, email: 'x@example.com' };

test('jeton Google valide : on obtient seulement l’identifiant anonyme', async () => {
  const { keys, sign } = await setup();
  const r = await verifyIdToken(await sign(good), 'CLIENT', { keys, now: NOW });
  assert.deepStrictEqual(r, { sub: '1234567890' });
});

test('jetons refusés : autre application, expiré, falsifié, émetteur, non configuré', async () => {
  const { keys, sign } = await setup();
  const opts = { keys, now: NOW };
  await assert.rejects(verifyIdToken(await sign({ ...good, aud: 'AUTRE' }), 'CLIENT', opts), /autre application/);
  await assert.rejects(verifyIdToken(await sign({ ...good, exp: NOW - 3600 }), 'CLIENT', opts), /expiré/);
  await assert.rejects(verifyIdToken(await sign({ ...good, iss: 'evil.com' }), 'CLIENT', opts), /Émetteur/);
  const t = (await sign(good)).split('.');
  t[1] = enc({ ...good, sub: 'pirate' });
  await assert.rejects(verifyIdToken(t.join('.'), 'CLIENT', opts), /Signature/);
  await assert.rejects(verifyIdToken(await sign(good, { alg: 'none', kid: 'k1' }), 'CLIENT', opts), /Algorithme/);
  await assert.rejects(verifyIdToken(await sign(good), '', opts), /non configurée/);
});
