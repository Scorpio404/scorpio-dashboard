// sw.js: service worker. Caches the shell, serves status.json network-first with cache fallback.
const SHELL = 'scorpio-shell-v1';
const DATA = 'scorpio-data-v1';
const SHELL_FILES = ['./', './index.html', './app.js', './styles.css', './manifest.json', './locales/en.json', './locales/ar.json', './icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.endsWith('status.json')) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(DATA).then((c) => c.put(event.request, copy));
          return res;
        })
        .catch(() => caches.match(event.request)),
    );
    return;
  }
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
});

// Web Push receive. Sending needs VAPID keys, which are not configured in this build.
self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { title: 'Scorpio Ops' }; }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Scorpio Ops', {
      body: payload.body || '',
      tag: payload.tag || 'scorpio',
      data: { url: payload.url || './' },
      silent: payload.silent !== false,
      requireInteraction: Boolean(payload.requireInteraction),
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || './';
  event.waitUntil(self.clients.openWindow(url));
});
