// Keeps the app's screens available offline-ish and quick to open.
// Budget data (/api/...) is never cached: it always comes fresh from the server.
const CACHE = 'hf-v189';
const SHELL = ['/', '/index.html', '/login.html', '/unlock.html', '/app.css', '/tokens.css', '/store.js', '/local.js', '/backupcrypt.js', '/ics.js', '/runtime.js', '/charts.js', '/calcs.js', '/zip.js', '/page.js', '/business.js', '/import.js', '/brand.js', '/tour.js', '/vehicle.js',
  '/app.js', '/login.js', '/unlock.js', '/i18n.js', '/i18n/es.js', '/showpw.js', '/sample.js', '/receipt.js', '/applock.js', '/a11y.js', '/icons.js', '/pdfstatement.js', '/vendor/qr/qr.js', '/vendor/d3.min.js', '/manifest.webmanifest', '/icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Network first so updates show up right away; fall back to the cached copy when the server can't be reached.
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
