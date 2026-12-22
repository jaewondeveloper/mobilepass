// 오프라인용 서비스 워커: 한 번 열어 두면 인터넷이 없어도 앱이 열린다.
const CACHE = 'vtuber-v1';
const CORE = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/ui.js', 'js/tracker.js', 'js/solver.js', 'js/stage.js', 'js/avatar.js', 'js/face.js', 'js/bg.js', 'js/gestures.js', 'js/show.js', 'js/demo.js', 'js/config.js', 'js/util.js',
  'vendor/three.module.js', 'vendor/three.core.js', 'vendor/mediapipe/vision_bundle.mjs'];
const HEAVY = ['vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  'models/pose_lite.task', 'models/hand.task', 'models/face.task'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    // 큰 파일은 하나씩(실패해도 설치는 계속)
    for (const u of HEAVY) { try { await c.add(u); } catch (err) { /* 나중에 사용할 때 저장 */ } }
    self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; } catch (err) { return hit || Response.error(); }
  })());
});
