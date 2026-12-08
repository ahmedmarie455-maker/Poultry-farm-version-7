/* Isolated Staging PWA worker. Never clears the Production cache namespace. */
const CACHE_VERSION = 'mar3y-staging-erp-v3';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './js/supabase-data-layer.js',
  './js/supabase-transaction-layer.js',
  './js/cloud-migration-planner.js',
  './js/partner-allocation-engine.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/mar3y-logo.svg',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_VERSION).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('mar3y-staging-erp-') && key !== CACHE_VERSION).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then(response => {
      const copy = response.clone();
      caches.open(CACHE_VERSION).then(cache => cache.put('./index.html', copy));
      return response;
    }).catch(() => caches.match(req).then(hit => hit || caches.match('./index.html'))));
    return;
  }
  event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE_VERSION).then(cache => cache.put(req, copy)); }
    return response;
  })));
});
