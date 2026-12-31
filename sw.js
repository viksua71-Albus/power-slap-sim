/* Service worker sencillo: caché offline de la app (rutas relativas, válido para GitHub Pages) */
const CACHE = 'power-slap-sim-v6.0.1';
const ASSETS = ['./', './index.html', './styles.css?v=6.0.1', './sim.js?v=6.0.1', './faces.js?v=6.0.1', './audio.js?v=6.0.1', './db.js?v=6.0.1', './career.js?v=6.0.1', './bulk.js?v=6.0.1', './visuals.js?v=6.0.1', './hof.js?v=6.0.1', './countdown.js?v=6.0.1', './elo.js?v=6.0.1', './profile.js?v=6.0.1', './broadcast.js?v=6.0.1', './tourney.js?v=6.0.1', './compare.js?v=6.0.1', './app.js?v=6.0.1', './banner.jpg?v=6.0.1', './manifest.json',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // Red primero para HTML (para recibir actualizaciones), caché primero para el resto
  if (e.request.mode === 'navigate') {
    // cache: 'no-cache' → el navegador revalida el HTML con GitHub Pages en cada recarga (sin esperar su caché de 10 min).
    // Se usa la URL porque una petición «navigate» no admite opciones extra.
    e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('./index.html', cp)); return r; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r;
  })));
});
