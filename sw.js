// 지장경 읽기 - 오프라인용 서비스 워커
// 앱 화면(index.html 등)을 고쳐 다시 올릴 때는 VERSION 숫자를 올려 주세요.
const VERSION = 'jijang-v2';
const AUDIO_RT = 'jijang-audio-rt';   // 들은 음성 파일이 저절로 쌓이는 곳
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      // 앱 화면 캐시만 정리하고, 음성 파일 캐시(jijang-audio-*)는 남겨 둔다
      .then(keys => Promise.all(keys.filter(k => k.startsWith('jijang-v') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;

  // 음성 mp3: 저장된 게 있으면 그걸로, 없으면 받아서 저장
  if (same && /\/audio\/[^/]+\.mp3$/.test(url.pathname)) {
    e.respondWith((async () => {
      const hit = await caches.match(url.href);
      if (hit) return hit;
      const res = await fetch(url.href);   // Range 없이 통째로 받아야 저장할 수 있음
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(AUDIO_RT).then(c => c.put(url.href, copy))); }
      return res;
    })());
    return;
  }

  // 음성 목록(manifest.json): 새 것 먼저, 인터넷 없으면 저장본
  if (same && url.pathname.endsWith('/audio/manifest.json')) {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(url.href, copy)); }
        return res;
      }).catch(() => caches.match(url.href).then(r => r || Response.error()))
    );
    return;
  }

  const ok = same || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!ok) return;
  // 그 밖의 파일: 저장본을 바로 보여 주고 뒤에서 새 버전으로 갱신
  e.respondWith(
    caches.open(VERSION).then(async cache => {
      const hit = await cache.match(req, { ignoreSearch: same });
      const net = fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      const res = await net;
      if (res) return res;
      if (req.mode === 'navigate') return cache.match('./index.html');
      return Response.error();
    })
  );
});
