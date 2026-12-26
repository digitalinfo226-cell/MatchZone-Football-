const CACHE_NAME = 'matchzone-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  // Never intercept cross-origin API/CDN/video calls (Vercel, ESPN, Wikipedia, HLS streams)
  if (reqUrl.origin !== self.location.origin) return;
  // Let browser handle navigation directly so SW never causes ERR_FAILED on updates or DNS blips
  if (event.request.mode === 'navigate') return;
});
