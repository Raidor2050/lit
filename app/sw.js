// Lit offline cache: app shell first, network for everything else.
// Bump CACHE with every release so installed copies pick up the new files.
const CACHE = 'lit-v0.4.2';
// pdf.js loads on demand and is cached the first time a PDF opens
const SHELL = ['./', 'index.html', 'css/fonts.css', 'css/app.css', 'css/catalog.css', 'css/insights.css', 'css/quiz.css', 'css/motion.css', 'css/extras.css', 'css/ink.css', 'js/favourites.js', 'js/notes.js', 'js/zoom.js', 'js/a11y.js', 'js/importer.js', 'js/early.js', 'js/ink.js', 'js/store.js', 'js/util.js', 'js/zip.js', 'js/book.js', 'js/formats.js', 'js/turn.js', 'js/updates.js', 'js/bookmarks.js', 'js/reader.js', 'js/convert.js', 'js/library.js', 'js/catalog.js', 'js/insights-data.js', 'js/insights-more.js', 'js/insights.js', 'js/quiz.js', 'js/app.js', 'js/delight.js', 'js/vendor/foliate/mobi.js', 'fonts/atkinson-hyperlegible-latin-400-italic.woff2', 'fonts/atkinson-hyperlegible-latin-400-normal.woff2', 'fonts/atkinson-hyperlegible-latin-700-normal.woff2', 'fonts/eb-garamond-latin-400-italic.woff2', 'fonts/eb-garamond-latin-400-normal.woff2', 'fonts/eb-garamond-latin-600-normal.woff2', 'fonts/figtree-latin-400-normal.woff2', 'fonts/figtree-latin-500-normal.woff2', 'fonts/figtree-latin-600-normal.woff2', 'fonts/figtree-latin-700-normal.woff2', 'fonts/fraunces-latin-500-normal.woff2', 'fonts/fraunces-latin-700-normal.woff2', 'fonts/literata-latin-400-italic.woff2', 'fonts/literata-latin-400-normal.woff2', 'fonts/literata-latin-600-normal.woff2', 'fonts/literata-latin-700-normal.woff2', 'samples/books.json', 'icon.svg', 'icon-maskable.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => { if (!self.registration.active) self.skipWaiting(); })));
// Settings > Updates asks the waiting version to take over
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
    if (res.ok && new URL(e.request.url).origin === location.origin) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  })));
});
