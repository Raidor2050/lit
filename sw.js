// The web app used to live here and now lives in app/. This replaces its old
// offline worker so returning visitors see the website, then removes itself.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('lit-v')) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) if (!new URL(c.url).pathname.includes('/app/')) c.navigate(c.url);
})()));
