// The installed copy opens at once, also on a weak line: files come from this release's own store. A new release (a new C) fetches all of its
// files first and then replaces the old copy as a whole, so files of two releases never mix.
const C = 'miran-50', CORE = ['/', '/app.js', '/lib.js', '/pricing.js', '/shop.js', '/own.js', '/loads.js', '/live.js', '/hosts.js', '/docs.js', '/map.js', '/icons.js', '/app.css', '/fonts/vazirmatn-2.woff2'];
// Pictures and the map: taken along when the line allows, otherwise at their first use.
const MORE = ['/img/logo.webp', '/img/logo-big.webp', '/img/pin.webp', '/vendor/leaflet.js', '/vendor/leaflet.css', '/img/burger30.webp', '/img/german.webp', '/img/hotdog.webp', '/img/cocktail.webp', '/img/dry-roll.webp', '/img/mortadella-family.webp', '/img/mortadella-roll.webp'];
const NOTE = 'miran-note', fresh = (u) => new Request(u, { cache: 'no-cache' });
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then(async (c) => {
  await c.addAll(CORE.map(fresh));
  await Promise.race([Promise.allSettled(MORE.map((u) => c.add(fresh(u)))), new Promise((ok) => setTimeout(ok, 15000))]);
  await self.skipWaiting();
})));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C && x !== NOTE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|app|guide)\//.test(u.pathname) || u.pathname === '/sw.js') return;
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(C).then(async (c) => await c.match(key) || fetch(e.request).then((r) => { if (r.ok && r.status === 200) { const k = r.clone(); e.waitUntil(c.put(key, k)); } return r; })));
});

// A push carries no content: ask for this person's own news and show it. iPhones require every push to show something.
async function news() {
  const box = await caches.open(NOTE), m = await box.match('/last'), last = m ? await m.text() : '';
  const d = await fetch('/api/notices' + (last ? '?after=' + last : ''), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (d) await box.put('/last', new Response(String(d.last)));
  const list = d?.list.length ? d.list : [d?.top || { title: 'میران', body: 'خبر تازه دارید. برنامه را باز کنید.', link: '#/' }];
  const here = (await self.clients.matchAll({ type: 'window' })).find((c) => c.focused), ios = /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent);
  for (const n of list) if (ios || !here || !n.link.startsWith('#/chat/') || !here.url.endsWith(n.link)) await self.registration.showNotification(n.title, { body: n.body, tag: n.link, renotify: !!d?.list.length, icon: '/img/app-192.png', badge: '/img/badge.png', dir: 'rtl', lang: 'fa', data: n.link });
}
self.addEventListener('push', (e) => e.waitUntil(news()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (l) => { const c = l[0]; if (!c) return self.clients.openWindow('/' + e.notification.data); await c.focus(); c.postMessage({ go: e.notification.data }); }));
});
