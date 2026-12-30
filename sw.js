// The web app used to live here and now lives in app/. This replaces its old
// offline worker so returning visitors see the website, then removes itself.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith('lit-v'));
  for (const k of old) await caches.delete(k);
  await self.clients.claim();
  const open = await self.clients.matchAll({ type: 'window' });
  await self.registration.unregister();
  // reload only when there was an old copy to replace, so this can never loop
  if (old.length) for (const c of open) if (!new URL(c.url).pathname.includes('/app/')) c.navigate(c.url).catch(() => {});
})()));
