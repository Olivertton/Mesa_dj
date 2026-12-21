/* Service worker: guarda la app en el dispositivo para que funcione sin conexión.
 * Responde desde la caché y, en segundo plano, descarga la versión nueva (se ve en la siguiente apertura). */
var CACHE = 'mesa-dj-v23';
var FILES = ['./', 'index.html', 'style.css', 'analyze.js', 'engine.js', 'fx.js', 'mixer.js', 'sampler.js',
  'waveform.js', 'help.js', 'controls.js', 'panel.js', 'id3.js', 'library.js', 'libui.js', 'gen.js', 'games.js', 'mixgames.js', 'school.js', 'profe.js', 'main.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'logo-mark.svg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; })
        .catch(function () { return hit; });
      return hit || net;
    });
  }));
});
