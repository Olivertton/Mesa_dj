/* Service worker: guarda la app en el dispositivo para que funcione sin conexión.
 * Responde desde la caché y, en segundo plano, descarga la versión nueva (se ve en la siguiente apertura). */
var CACHE = 'mesa-dj-v24';
var FILES = ['./', 'index.html', 'style.css', 'analyze.js', 'engine.js', 'fx.js', 'mixer.js', 'sampler.js',
  'waveform.js', 'help.js', 'controls.js', 'panel.js', 'id3.js', 'library.js', 'libui.js', 'gen.js', 'games.js', 'mixgames.js', 'school.js', 'profe.js', 'voz.js', 'main.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'logo-mark.svg'];

// Las frases del profe (~2 MB) se guardan aparte, sin retrasar la instalación
function saveVoice(c) {
  return fetch('voz.js').then(function (r) { return r.text(); }).then(function (t) {
    return Promise.all((t.match(/[0-9a-f]{8}(?=":)/g) || []).map(function (k) { return c.add('voz/' + k + '.mp3').catch(function () { /* se pedirá al usarla */ }); }));
  }).catch(function () { /* sin red */ });
}

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES).then(function () { saveVoice(c); }); }).then(function () { return self.skipWaiting(); }));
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
