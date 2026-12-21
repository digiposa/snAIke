// Service worker : le jeu s'installe comme une application et démarre plus vite.
// Réseau d'abord pour la page et le code (mises à jour immédiates). Modèles 3D, polices et icônes :
// la copie en cache sert tout de suite (les modèles sont demandés avec l'empreinte de leur contenu :
// un modèle modifié a une nouvelle adresse, il est donc téléchargé tout de suite). Jamais de cache pour l'API et le jeu.
const VERSION = 'snaike-v3'; // changer cette version vide les anciens caches
const HEAVY = /^\/(models|fonts|icons)\//;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/ws' || url.pathname === '/health') return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    if (HEAVY.test(url.pathname)) {
      const hit = await cache.match(e.request);
      const fresh = fetch(e.request, { cache: 'no-cache' }).then(async (res) => {
        if (res.ok) {
          await cache.put(e.request, res.clone());
          // Modèles demandés avec leur empreinte (?v=…) : on oublie les anciennes versions du même fichier
          if (url.search) for (const k of await cache.keys()) { const u = new URL(k.url); if (u.pathname === url.pathname && u.search !== url.search) cache.delete(k); }
        }
        return res;
      });
      if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
      return fresh;
    }
    try {
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request)) || (await cache.match('/')) || Response.error();
    }
  })());
});
