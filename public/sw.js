// Service worker: keeps the app's own files on the phone so it opens instantly,
// even with bad or no signal. Data (/api/*) is never cached here — that is handled
// by the app's sync code (localStorage + upload queue).
// New versions: the page downloads the new files into this cache and reloads
// (see checkForAppUpdates in js/main.js). Keep FILES in sync with APP_FILES there.
var CACHE = 'tracker-shell';
var FILES = ['/macros.html', '/css/app.css', '/js/core.js', '/js/sync.js', '/js/render.js', '/js/gym.js', '/js/sheets.js', '/js/barcode.js', '/js/calendar.js', '/js/auth.js', '/js/profile.js','/js/desktop.js', '/js/guide.js', '/js/main.js', '/favicon.png', '/apple-touch-icon.png', '/img/meals/breakfast.jpg', '/img/meals/lunch.jpg', '/img/meals/dinner.jpg', '/img/meals/snack.jpg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var path = url.pathname;
  // The home screen app may start at "/" (which only redirects): open the app directly.
  if (path === '/' && req.mode === 'navigate') path = '/macros.html';
  // /vendor/ (the barcode decoder) is cached the first time it is used, so it works offline.
  if (FILES.indexOf(path) < 0 && path.indexOf('/vendor/') !== 0) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(path).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok && path === url.pathname) c.put(path, res.clone());
        return res;
      });
    });
  }));
});
