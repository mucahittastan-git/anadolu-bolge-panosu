/* Taşımacı KM giriş uygulamasının servis çalışanı: yalnızca /kurye kapsamında çalışır, internet yokken son görülen sürümü açar. */
const CACHE = 'kurye-v2';
const MAX_ENTRIES = 60;
const BASE = new URL('./', self.location.href);
const PAGE = new URL('kurye', BASE).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^(km|kurye)-/.test(k) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function put(key, res) {
  if (!res.ok) return;
  const c = await caches.open(CACHE);
  await c.put(key, res);
  // Eski sürümlerin dosyaları birikmesin: en eski kayıtlar silinir
  const keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) if (k.url !== PAGE) await c.delete(k);
}

async function networkFirst(e, key) {
  try {
    const res = await fetch(e.request);
    e.waitUntil(put(key, res.clone()));
    return res;
  } catch (err) {
    const hit = await caches.match(key);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(e) {
  const hit = await caches.match(e.request.url);
  if (hit) return hit;
  const res = await fetch(e.request);
  e.waitUntil(put(e.request.url, res.clone()));
  return res;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(BASE.href)) return;
  const path = url.pathname.slice(BASE.pathname.length);
  if (path.startsWith('api/')) return; // canlı veri ve oturum önbelleğe alınmaz
  if (e.request.mode === 'navigate') e.respondWith(networkFirst(e, PAGE));
  else if (path.startsWith('assets/')) e.respondWith(cacheFirst(e)); // dosya adında içerik özeti var
  else e.respondWith(networkFirst(e, url.href));
});

// Sayfa, servis çalışanı devreye girmeden önce indirdiği dosyaları bildirir; ilk açılıştan sonra çevrimdışı da açılsın
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'cache') return;
  e.waitUntil(Promise.all([PAGE, ...e.data.urls].filter((u) => u.startsWith(BASE.href) && !u.startsWith(BASE.href + 'api/'))
    .map(async (u) => { if (!(await caches.match(u))) await put(u, await fetch(u)); })));
});

/* Hatırlatma bildirimi: sunucu gönderir, dokununca uygulama açılır */
self.addEventListener('push', (e) => {
  const b = e.data?.json() ?? {};
  e.waitUntil(self.registration.showNotification(b.title ?? 'Kontak', {
    body: b.body, tag: b.tag, lang: 'tr', icon: new URL('kurye-icon-192.png', BASE).href, badge: new URL('kurye-icon-192.png', BASE).href,
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const acik = (await self.clients.matchAll({ type: 'window' })).find((c) => c.url.startsWith(PAGE));
    return acik ? acik.focus() : self.clients.openWindow(PAGE);
  })());
});
