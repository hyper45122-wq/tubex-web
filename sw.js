// TubeX Web service worker: app shell offline + thumbnail cache. API/JSON is handled by the app (not cached here).
const V = 'tubex-web-v8', SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/api.js', 'js/store.js', 'js/i18n.js', 'js/player.js', 'js/install.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'splash/splash-1179x2556.png'];
const IMG = 'tubex-img-v1', MAXIMG = 300;
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
async function trim(c) { const ks = await c.keys(); if (ks.length > MAXIMG) await Promise.all(ks.slice(0, ks.length - MAXIMG).map(k => c.delete(k))); }
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url);
  if (u.hostname === 'i.ytimg.com') { e.respondWith(caches.open(IMG).then(async c => { const hit = await c.match(r); if (hit) return hit; try { const res = await fetch(r); if (res.ok || res.type === 'opaque') { c.put(r, res.clone()); trim(c); } return res; } catch { return hit || Response.error(); } })); return; }
  if (u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async c => { try { const res = await fetch(r, { cache: 'no-cache' }); if (res.ok) c.put(r, res.clone()); return res; } catch { return (await c.match(r, { ignoreSearch: true })) || Response.error(); } })); // network first: updates show at once, cache only when offline
});
