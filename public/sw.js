// Service worker : le jeu s'installe comme une application et démarre plus vite.
// Réseau d'abord pour la page et le code (mises à jour immédiates). Modèles 3D, polices et icônes :
// la copie en cache sert tout de suite, et une nouvelle version est téléchargée en arrière-plan pour la
// fois suivante (un modèle mis à jour arrive donc au lancement suivant). Jamais de cache pour l'API et le jeu.
const VERSION = 'snaike-v2'; // changer cette version vide les anciens caches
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
      const fresh = fetch(e.request, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(e.request, res.clone());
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
