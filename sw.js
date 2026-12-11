// Service worker: lets the game open and play offline once it has been visited.
// Everything it caches is a file of this project, served from the same origin.
// Each response is answered from the cache at once and refreshed from the network
// behind it, so the next visit gets the newest files. Bump CACHE when the shell
// list below changes, so old caches are dropped on activate.

const CACHE = 'rain-street-racer-v2';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './styles/main.css',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(respond(request));
});

async function respond(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });

  if (cached) {
    // Refresh in the background; the cached copy answers now.
    network.catch(() => {});
    return cached;
  }
  return network.catch(() => Response.error());
}
