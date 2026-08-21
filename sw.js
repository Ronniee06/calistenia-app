const CACHE = 'calistenia-app-v21';
const ASSETS = ['./','./index.html','./styles.css','./app.js','./manifest.webmanifest','./icons/calisteniapp-icon-192.png','./icons/calisteniapp-icon-512.png','./assets/brand/calisteniapp-mark.png','./assets/brand/calisteniapp-app-icon.png','./assets/exercises/upper-body-sprite.png','./assets/exercises/core-legs-sprite.png','./assets/exercises/mobility-recovery-sprite.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy)));
      }
      return response;
    }).catch(() => request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
  );
});
