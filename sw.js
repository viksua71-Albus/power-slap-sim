/* Service worker sencillo: caché offline de la app (rutas relativas, válido para GitHub Pages) */
const CACHE = 'power-slap-sim-v5.3';
const ASSETS = ['./', './index.html', './styles.css?v=5.3', './sim.js?v=5.3', './faces.js?v=5.3', './audio.js?v=5.3', './db.js?v=5.3', './career.js?v=5.3', './bulk.js?v=5.3', './visuals.js?v=5.3', './hof.js?v=5.3', './countdown.js?v=5.3', './elo.js?v=5.3', './profile.js?v=5.3', './broadcast.js?v=5.3', './tourney.js?v=5.3', './compare.js?v=5.3', './app.js?v=5.3', './banner.jpg?v=5.3', './manifest.json',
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
