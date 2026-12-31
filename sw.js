/* 生辰造像馆 Service Worker：只缓存应用外壳与静态资源，不缓存任何出生资料或接口请求。 */
const VERSION = 'v1-2026-12-31';
const PREFIX = 'shengchen-shell-';
const CACHE = PREFIX + VERSION;
const BASE = new URL('./', self.location.href);
const abs = (path = '') => new URL(path, BASE).href;

const SHELL = [
  abs(''),
  abs('index.html'),
  abs('manifest.webmanifest'),
  abs('favicon.svg'),
  abs('icons/icon-192.png'),
  abs('icons/icon-512.png'),
  abs('icons/icon-512-maskable.png'),
  abs('icons/apple-touch-icon-180.png'),
];

const OFFLINE = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>生辰造像馆 · 暂时离线</title>
<style>html,body{height:100%;margin:0;background:#102b37;color:#e8eef1;font-family:Arial,'PingFang SC','Microsoft YaHei',sans-serif;display:grid;place-items:center;text-align:center;padding:24px}
h1{font-size:20px;letter-spacing:2px;font-weight:500;color:#d6ac71}p{font-size:14px;line-height:1.9;color:#b9cbd3;max-width:26em}a{color:#d6ac71}</style></head>
<body><main><h1>生辰造像馆</h1><p>现在没有网络，页面外壳已缓存在本机。恢复网络后刷新即可继续排盘。</p><p><a href="./">重新加载</a></p></main></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        SHELL.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      );
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))
      );
      try {
        await self.registration.navigationPreload?.disable();
      } catch {}
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING' || event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  // 跨域（文字解读接口、画像 CDN）一律走网络，不进缓存
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE.pathname)) return;
  if (request.headers.has('range')) return;

  // 页面导航：网络优先，离线回落缓存的外壳
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            const cache = await caches.open(CACHE);
            cache.put(abs('index.html'), fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const cached =
            (await caches.match(abs('index.html'))) || (await caches.match(abs('')));
          return (
            cached ||
            new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
          );
        }
      })()
    );
    return;
  }

  // 静态资源（带哈希的 js/css、图标）：先用缓存，后台静默更新
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })()
  );
});
