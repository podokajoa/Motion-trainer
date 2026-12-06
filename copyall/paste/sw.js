// 설치 가능하게 하는 최소 서비스 워커 (캐시 없음, 항상 최신)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
