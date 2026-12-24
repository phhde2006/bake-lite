const CACHE_NAME = 'bakelite-shell-__BUILD__';
const STATIC_ASSETS = ['/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', /* __ASSETS__ */];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(STATIC_ASSETS.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => (k === 'bakelite-v1' || k.startsWith('bakelite-shell-')) &&
      k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // 在线始终检查新入口，离线回到本次已完整安装的应用。
    event.respondWith((async () => {
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res.ok || res.status < 500) return res;
      } catch { /* 离线 */ }
      return (await caches.open(CACHE_NAME)).match('/index.html');
    })());
    return;
  }
  if (STATIC_ASSETS.includes(url.pathname) || url.pathname.startsWith('/recipes/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic' && res.status === 200) {
        try { await cache.put(req, res.clone()); } catch { /* 照片缓存空间不足仍能联网浏览 */ }
      }
      return res;
    })());
  }
});
