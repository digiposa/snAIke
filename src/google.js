'use strict';

// Vérification d'un jeton de connexion Google (« ID token » renvoyé par le bouton Google).
// Signature RS256 vérifiée avec les clés publiques de Google ; on n'en garde que l'identifiant
// anonyme du compte (sub), jamais l'e-mail.

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

const b64url = (s) => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

let cache = { keys: null, until: 0 };
async function googleKeys(fetchFn = fetch) {
  if (cache.keys && Date.now() < cache.until) return cache.keys;
  const res = await fetchFn(CERTS_URL);
  if (!res.ok) throw new Error('Clés Google indisponibles');
  const age = /max-age=(\d+)/.exec(res.headers.get('cache-control') || '');
  cache = { keys: (await res.json()).keys, until: Date.now() + (age ? +age[1] : 3600) * 1000 };
  return cache.keys;
}

// Renvoie { sub } si le jeton est valide pour ce client, sinon lève une erreur
async function verifyIdToken(token, clientId, { keys, now = Date.now() / 1000 } = {}) {
  if (!clientId) throw new Error('Connexion Google non configurée');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Jeton invalide');
  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  if (header.alg !== 'RS256') throw new Error('Algorithme inattendu');
  const list = keys || (await googleKeys());
  const jwk = list.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Clé inconnue');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new Error('Signature invalide');
  if (!ISSUERS.includes(payload.iss)) throw new Error('Émetteur invalide');
  if (payload.aud !== clientId) throw new Error('Jeton destiné à une autre application');
  if (!(payload.exp > now - 60)) throw new Error('Jeton expiré');
  if (!payload.sub) throw new Error('Compte inconnu');
  return { sub: String(payload.sub) };
}

module.exports = { verifyIdToken, googleKeys };
