/* Service Worker: legt alle App-Dateien in den Cache → App läuft offline.
   Bei Änderungen an der App VERSION erhöhen, damit Geräte die neue Fassung laden. */
const VERSION = 'emco-roi-v1';
const DATEIEN = [
  './', 'index.html', 'css/style.css',
  'js/calc.js', 'js/defaults.js', 'js/format.js', 'js/chart.js', 'js/storage.js', 'js/app.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Netz zuerst (immer aktuell), bei fehlendem Netz aus dem Cache
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => { const kopie = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, kopie)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
