
const VERSION = 'mh2-v6';
const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
const SHELL = [
'./',
'index.html',
'css/style.css',
'js/app.js',
'js/config.js',
'js/store.js',
'js/countries.js',
'manifest.json',
  'assets/icon-192.png', 
  'assets/icon-512.png', 
  'assets/icon-180.png',
    FB + 'firebase-app.js', 
    FB + 'firebase-auth.js', 
    FB + 'firebase-database.js'

];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  const own = url.origin === location.origin;
  if (!own && !e.request.url.startsWith(FB)) return;
  const save = res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return res;
  };
  if (own) e.respondWith(fetch(e.request).then(save).catch(() => caches.match(e.request, { ignoreSearch: true })));
  else e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(save)));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l[0] ? l[0].focus() : self.clients.openWindow('./')));
});
