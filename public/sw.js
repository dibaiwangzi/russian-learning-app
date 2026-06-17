// Service Worker — 离线缓存 / PWA 安装支持
const CACHE = 'ru-app-v1';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/app.js',
  '/assets/api.js'
];

// 安装：预缓存核心资源
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

// 激活：清理旧缓存
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE).map(k => caches.delete(k))
    ))
  );
  self.clients.claim();
});

// 请求：缓存优先，网络失败时降级
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(cached =>
      cached || fetch(e.request).catch(() => {
        // HTML 请求降级到缓存首页
        if (e.request.headers.get('accept')?.includes('text/html')) {
          return caches.match('/');
        }
      })
    )
  );
});
