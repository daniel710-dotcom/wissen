// Service Worker: App offline nutzbar machen.
//  - App-Dateien und Beitragsdetails: aus dem Cache, im Hintergrund aktualisieren
//  - Katalog-Übersicht (index.json): zuerst Netzwerk (damit neue Beiträge kommen), sonst Cache
//  - Bilder von Wikimedia/NASA: Cache, begrenzt
const APP = 'wissen-app-v3';
const IMG = 'wissen-img-v1';
const MAX_IMAGES = 250;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './favicon.svg'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![APP, IMG].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(APP);
  try {
    // no-cache: beim Server nachfragen, ob es eine neue Version gibt (statt bis zu 10 Min. alte Kopie)
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || Response.error();
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const fresh = fetch(req).then(async (res) => {
    if (res.ok || res.type === 'opaque') {
      await cache.put(req, res.clone());
      if (cacheName === IMG) {
        const keys = await cache.keys();
        for (const k of keys.slice(0, Math.max(0, keys.length - MAX_IMAGES))) cache.delete(k);
      }
    }
    return res;
  }).catch(() => cached || Response.error());
  return cached || fresh;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === 'navigate' || url.pathname.endsWith('/catalog/index.json') || url.pathname.endsWith('/index.html')) e.respondWith(networkFirst(req));
    else e.respondWith(staleWhileRevalidate(req, APP));
  } else if (req.destination === 'image' && /wikimedia\.org|nasa\.gov/.test(url.hostname)) {
    e.respondWith(staleWhileRevalidate(req, IMG));
  }
});
