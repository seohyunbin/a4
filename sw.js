const prefix = self.registration.scope + 'shell-';
const version = prefix + '7';
const assets = ['./', './index.html', './base.css', './app.js', './archive.js',
  './viewer.js', './closet.js', './cut.js', './closet.css', './icon.jpeg', './home.jpeg', './manifest.webmanifest'];
const urls = new Set(assets.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(assets)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !urls.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    return (await cache.match(request)) || fetch(request);
  })());
});

