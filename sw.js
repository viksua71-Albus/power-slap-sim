/* Service worker sencillo: caché offline de la app (rutas relativas, válido para GitHub Pages) */
const CACHE = 'power-slap-sim-v5.6';
const ASSETS = ['./', './index.html', './styles.css?v=5.5', './sim.js?v=5.5', './faces.js?v=5.5', './audio.js?v=5.5', './db.js?v=5.5', './career.js?v=5.5', './bulk.js?v=5.5', './visuals.js?v=5.5', './hof.js?v=5.5', './countdown.js?v=5.5', './elo.js?v=5.5', './profile.js?v=5.5', './broadcast.js?v=5.5', './tourney.js?v=5.5', './compare.js?v=5.5', './app.js?v=5.5', './banner.jpg?v=5.5', './manifest.json',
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
