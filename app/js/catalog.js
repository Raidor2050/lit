// Lit: Discover. Browse free books from Project Gutenberg (through its own
// OPDS feed), Standard Ebooks, OpenStax, Wikisource and the Internet Archive in
// horizontally scrolling collections, search, pick a language, open a book's
// detail sheet and download it with live progress. Remote text is always
// escaped or set as textContent.
'use strict';

// Networking: the Tauri HTTP plugin when present (no CORS in the native app),
// otherwise the browser's fetch.
const Net = (() => {
  const tfetch = () => window.__TAURI__?.http?.fetch;
  const native = () => typeof tfetch() === 'function';
  function httpError(res) { const e = new Error('HTTP ' + res.status); e.status = res.status; return e; }

  async function request(url, ms, method = 'GET') {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), ms);
    try {
      const f = tfetch();
      const res = f ? await f(url, { method, signal: ac.signal }) : await fetch(url, { method, signal: ac.signal, credentials: 'omit' });
      if (!res.ok) throw httpError(res);
      return { res, ac, t };
    } catch (e) { clearTimeout(t); throw e; }
  }

  async function fetchText(url) {
    const { res, t } = await request(url, 25000);
    try { return await res.text(); } finally { clearTimeout(t); }
  }

  // A file's size in bytes, or 0 when the server doesn't say.
  async function size(url) {
    const { res, t } = await request(url, 20000, 'HEAD');
    clearTimeout(t);
    return +(res.headers?.get?.('content-length') || 0);
  }

  // Streams the body so progress can be shown. onProgress(fraction or -1 when
  // the size is unknown, bytesSoFar, totalBytes).
  async function fetchBytes(url, onProgress, onHead) {
    const { res, ac, t } = await request(url, 30000);
    clearTimeout(t);
    if (onHead) onHead(res.headers);
    const total = +(res.headers?.get?.('content-length') || 0);
    const report = got => { try { onProgress && onProgress(total ? Math.min(1, got / total) : -1, got, total); } catch {} };
    if (!res.body || typeof res.body.getReader !== 'function') {
      const buf = await res.arrayBuffer(); report(buf.byteLength); return buf;
    }
    const rd = res.body.getReader(), parts = [];
    let got = 0, stall = setTimeout(() => ac.abort(), 30000);
    try {
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        clearTimeout(stall); stall = setTimeout(() => ac.abort(), 30000);
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
        parts.push(chunk); got += chunk.byteLength; report(got);
      }
    } finally { clearTimeout(stall); }
    const out = new Uint8Array(got); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.byteLength; }
    return out.buffer;
  }

  return { native, fetchText, fetchBytes, size };
})();

const Catalog = (() => {
  const SITE = 'https://www.gutenberg.org';
  const FEED = `${SITE}/ebooks/search.opds/`;
  const PAGE = 25;
  const ROWS = [
    { key: 'popular', title: 'Popular now', q: {} },
    { key: 'fiction', title: 'Fiction classics', q: { topic: 'fiction' } },
    { key: 'scifi', title: 'Science fiction', q: { topic: 'science fiction' } },
    { key: 'mystery', title: 'Mystery & detective', q: { topic: 'detective' } },
    { key: 'adventure', title: 'Adventure', q: { topic: 'adventure' } },
    { key: 'romance', title: 'Romance', q: { topic: 'love stories' } },
    { key: 'poetry', title: 'Poetry', q: { topic: 'poetry' } },
    { key: 'philosophy', title: 'Philosophy', q: { topic: 'philosophy' } },
    { key: 'children', title: 'Children’s literature', q: { topic: 'children' } },
    { key: 'history', title: 'History', q: { topic: 'history' } },
    { key: 'horror', title: 'Horror', q: { topic: 'horror' } },
  ];
  // Short classics, each well under 100 printed pages. Listed here so the row never waits on the network.
  const SHORT = [[1952, 'The Yellow Wallpaper', 'Charlotte Perkins Gilman'], [1080, 'A Modest Proposal', 'Jonathan Swift'], [5200, 'Metamorphosis', 'Franz Kafka'],
    [11231, 'Bartleby, the Scrivener', 'Herman Melville'], [41, 'The Legend of Sleepy Hollow', 'Washington Irving'], [7256, 'The Gift of the Magi', 'O. Henry'],
    [68283, 'The Call of Cthulhu', 'H. P. Lovecraft'], [43, 'The Strange Case of Dr. Jekyll and Mr. Hyde', 'Robert Louis Stevenson'], [46, 'A Christmas Carol', 'Charles Dickens'],
    [844, 'The Importance of Being Earnest', 'Oscar Wilde'], [1250, 'Anthem', 'Ayn Rand'], [132, 'The Art of War', 'Sunzi'], [147, 'Common Sense', 'Thomas Paine'],
    [4507, 'As a Man Thinketh', 'James Allen']];
  const MORE_ROWS = [
    { key: 'se', title: 'New at Standard Ebooks', q: { source: 'se' }, sub: 'Carefully set classics with fine cover art' },
    { key: 'ox', title: 'Free textbooks', q: { source: 'ox' }, sub: 'From OpenStax, as PDF' },
  ];
  const TOPIC_NAME = { 'detective': 'Mystery', 'love stories': 'Romance', 'conduct of life': 'Self-improvement', humor: 'Humour' };
  const topicTitle = t => TOPIC_NAME[t] || t[0].toUpperCase() + t.slice(1);
  function rows() {
    let mine = [];
    try { mine = (api.forYou() || []).slice(0, 3); } catch {}
    return [
      ...mine.map((t, i) => ({ key: 'fy' + i, title: `For you · ${topicTitle(t)}`, q: { topic: t }, mine: true })),
      { key: 'short', title: 'Under 100 pages', q: { short: true }, sub: 'Classics you can finish in an evening' },
      ROWS[0],
      ...(english() ? MORE_ROWS : []),
      ...ROWS.slice(1),
    ];
  }
  const findRow = key => rows().find(x => x.key === key);
  const LANGS = [['en', 'English'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['it', 'Italian'], ['pt', 'Portuguese'],
    ['nl', 'Dutch'], ['fi', 'Finnish'], ['sv', 'Swedish'], ['la', 'Latin'], ['zh', 'Chinese'], ['', 'All languages']];
  const SVG = {
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
    down: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 10.2 4 4 0 0 0 7 18z"/>',
    ext: '<path d="M14 5h5v5M19 5l-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4"/>',
  };
  const ic = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[n]}</svg>`;
  const calm = () => Settings.reduce();
  const EASE = 'cubic-bezier(.2,.8,.2,1)', SPRING = 'cubic-bezier(.2,.9,.25,1.12)';

  const cache = new Map();   // request URL -> Promise<{count, more, books}>
  const books = new Map();   // Gutenberg id -> book
  const dls = new Map();     // Gutenberg id -> {p, got, phase}
  const dlSet = new Set(Store.get('cat.dl', []));
  const state = { lang: Store.get('cat.lang', 'en'), q: '', list: null, blocked: null, token: 0 };
  let root = null, io = null, searchT = 0;
  const bound = new WeakSet();

  // ---------- polite request queue: two at a time, spaced out ----------
  const Q = { active: 0, last: 0, wait: [] };
  function queued(fn) { return new Promise((res, rej) => { Q.wait.push({ fn, res, rej }); pump(); }); }
  function pump() {
    if (Q.active >= 2 || !Q.wait.length) return;
    const gap = Q.last + 350 - Date.now();
    if (gap > 0) { setTimeout(pump, gap); return; }
    const j = Q.wait.shift(); Q.active++; Q.last = Date.now();
    j.fn().then(j.res, j.rej).finally(() => { Q.active--; pump(); });
  }

  // ---------- data ----------
  const COVER_HOSTS = /(^|\.)(gutenberg\.org|standardebooks\.org|archive\.org)$|^assets\.openstax\.org$/;
  function safeURL(u) {
    try {
      const x = new URL(String(u));
      if (!/^https?:$/.test(x.protocol) || !COVER_HOSTS.test(x.hostname)) return null;
      x.protocol = 'https:'; return x.href;
    } catch { return null; }
  }
  const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  function person(n) {
    n = clean(n).replace(/\s*\([^)]*\)/g, '').trim();
    const p = n.split(', ');
    return p.length === 2 && !/\d/.test(p[1]) ? `${p[1]} ${p[0]}` : n;
  }
  let langNames = null;
  function langName(code) {
    if (code.length > 3) return code;   // already a name, from the feed
    try { langNames = langNames || new Intl.DisplayNames(['en'], { type: 'language' }); return langNames.of(code) || code; } catch { return code; }
  }
  // ---------- Gutenberg's feed ----------
  const tagText = (el, tag) => clean(el.getElementsByTagName(tag)[0]?.textContent);
  const idOf = e => +(/\/ebooks\/(\d+)\.opds/.exec(tagText(e, 'id'))?.[1] || 0);
  function parseFeed(xml) {
    const d = new DOMParser().parseFromString(xml, 'application/xml');
    if (d.documentElement.localName !== 'feed') throw new Error('Unexpected answer from Project Gutenberg');
    return d;
  }
  // One object per book, shared by every list that shows it; details are filled in when opened.
  function makeBook(id, title, authors, lang) {
    if (books.has(id)) return books.get(id);
    const b = {
      id, title, short: title.split(/[;:]\s|\s—\s/)[0], authors, author: authors.slice(0, 2).join(' & ') || 'Anonymous',
      subjects: [], langs: lang ? [lang] : [], downloads: 0, summary: '', full: false, hue: hashHue(title),
      epub: `${SITE}/ebooks/${id}.epub3.images`, cover: safeURL(`${SITE}/cache/epub/${id}/pg${id}.cover.medium.jpg`),
    };
    books.set(id, b); return b;
  }
  function cached(url, read, parse = parseFeed) {
    if (!cache.has(url)) {
      const p = queued(() => Net.fetchText(url)).then(text => read(parse(text)));
      p.catch(() => cache.delete(url));
      cache.set(url, p);
    }
    return cache.get(url);
  }
  function detail(id) {
    return cached(`${SITE}/ebooks/${id}.opds`, d => {
      const e = d.getElementsByTagName('entry')[0];
      if (!e) throw new Error('No such book');
      const lines = [...e.getElementsByTagName('p')].map(p => clean(p.textContent));
      const all = k => lines.filter(l => l.startsWith(k + ': ')).map(l => l.slice(k.length + 2));
      // "Austen, Jane, 1775-1817" -> "Jane Austen"
      const authors = all('Author').map(a => person(a.replace(/,\s*[^,]*\d[^,]*$/, ''))).filter(Boolean);
      const b = makeBook(id, tagText(e, 'title') || 'Untitled', authors, '');
      Object.assign(b, {
        subjects: [...new Set(all('Subject').map(x => x.split(' -- ')[0]))],
        summary: all('Summary')[0] || '', downloads: +all('Downloads')[0] || 0, full: true,
      });
      if (all('Language').length) b.langs = all('Language');
      return b;
    });
  }
  function searchURL(params, page) {
    const u = new URL(FEED);
    const words = clean(clean(params.topic || params.search || '').replace(/[^\p{L}\p{N}' -]+/gu, ' '));
    const q = [words, state.lang && `l.${state.lang}`].filter(Boolean).join(' ');
    u.searchParams.set('sort_order', 'downloads');
    if (q) u.searchParams.set('query', q);
    if (page > 1) u.searchParams.set('start_index', (page - 1) * PAGE + 1);
    return u.href;
  }
  // ---------- the other free libraries ----------
  const SE = 'https://standardebooks.org', OX = 'https://openstax.org', IA = 'https://archive.org';
  const english = () => !state.lang || state.lang === 'en';
  // A book from outside Gutenberg. A stable negative id keeps it apart from
  // Gutenberg's numbers across sessions.
  function extra(key, o) {
    const id = -(hashStr(key) + 1);
    if (!books.has(id)) {
      const author = o.author || 'Anonymous';
      books.set(id, {
        id, short: o.title.split(/[;:]\s|\s—\s/)[0], authors: [author], subjects: [], langs: ['en'],
        downloads: 0, full: true, hue: hashHue(o.title), summary: '', ...o, author, cover: o.cover ? safeURL(o.cover) : null,
      });
    }
    return books.get(id);
  }

  // Standard Ebooks asks people to confirm they are human before a download, so
  // Lit lists its books and hands the download to the browser.
  function seList(html, page) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const list = [...d.querySelectorAll('ol.ebooks-list > li[typeof="schema:Book"]')].map(li => {
      const path = li.getAttribute('about') || '';
      const title = clean(li.querySelector('[property="schema:name"]')?.textContent);
      if (!/^\/ebooks\/[a-z0-9_\-/]+$/.test(path) || !title) return null;
      return extra('se:' + path, {
        title, author: [...li.querySelectorAll('.author [property="schema:name"]')].map(x => clean(x.textContent)).join(' & '),
        // the thumbnail their feeds publish; the page's own images refuse other apps
        cover: `${SE}${path}/downloads/cover-thumbnail.jpg`, web: SE + path, site: 'Standard Ebooks', external: true,
        summary: 'A free, carefully proofread and typeset edition from Standard Ebooks. Their site asks you to confirm you’re a person, so the download happens in your browser. Add the file afterwards with “Add your own books”.',
      });
    }).filter(Boolean);
    return { more: !!d.querySelector(`.pagination a[href*="page=${page + 1}"]`), books: list };
  }
  function standardEbooks(query, page = 1) {
    const u = new URL(`${SE}/ebooks`);
    if (query) u.searchParams.set('query', query);
    u.searchParams.set('per-page', '24');
    u.searchParams.set('page', page);
    return cached(u.href, x => x, html => seList(html, page));
  }

  function openStax() {
    const key = `${OX}/apps/cms/api/books?format=json`;
    return cached(key, x => x, text => (JSON.parse(text).books || [])
      .filter(x => x.book_state === 'live' && String(x.pdf_url).startsWith('https://assets.openstax.org/'))
      .map(x => {
        const b = extra('ox:' + x.id, {
          title: clean(x.title), author: 'OpenStax', cover: x.cover_url, file: x.pdf_url, format: 'pdf', site: 'OpenStax', square: true,
          web: String(x.webview_rex_link).startsWith(`${OX}/`) ? x.webview_rex_link : `${OX}/subjects`,
          summary: 'A free, peer-reviewed textbook from OpenStax, shared under a Creative Commons licence. Textbooks are large files: a phone may struggle with the biggest ones.',
        });
        b.subjects = (x.subjects || []).map(clean);
        return b;
      }));
  }

  // Public-domain scans (printed before 1931, not lending copies).
  async function archiveSearch(q) {
    const words = clean(q.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' '));
    if (!words) return [];
    const u = new URL(`${IA}/advancedsearch.php`);
    u.searchParams.set('q', `(title:(${words}) OR creator:(${words})) AND mediatype:texts AND format:EPUB AND date:[1400-01-01 TO 1930-12-31] AND NOT access-restricted-item:true AND NOT collection:(inlibrary OR printdisabled)`);
    for (const f of ['identifier', 'title', 'creator', 'date']) u.searchParams.append('fl[]', f);
    u.searchParams.append('sort[]', 'downloads desc');
    u.searchParams.set('rows', '24');
    u.searchParams.set('output', 'json');
    const data = JSON.parse(await queued(() => Net.fetchText(u.href)));
    // Google's scans ("…goog") open on a page of notices, which makes a poor cover
    return (data.response?.docs || []).filter(x => /^[\w.-]+$/.test(x.identifier) && !/goog$/.test(x.identifier)).slice(0, 12).map(x => {
      const who = [].concat(x.creator || [])[0] || '';
      return extra('ia:' + x.identifier, {
        title: clean([].concat(x.title)[0] || 'Untitled'), author: person(who.replace(/,\s*[^,]*\d[^,]*$/, '')),
        cover: `${IA}/services/img/${x.identifier}`, web: `${IA}/details/${x.identifier}`, site: 'the Internet Archive',
        summary: `A scan of a ${String(x.date || '').slice(0, 4) || 'public-domain'} printing from the Internet Archive. A computer read the text, so expect some mistakes.`,
        // the EPUB's file name is only in the item's file list
        resolve: async () => {
          const m = JSON.parse(await Net.fetchText(`${IA}/metadata/${x.identifier}`));
          const f = (m.files || []).find(f => /\.epub$/i.test(f.name) && !f.private);
          if (!f) throw Object.assign(new Error('No EPUB'), { name: 'FormatError' });
          return { url: `${IA}/download/${x.identifier}/${f.name.split('/').map(encodeURIComponent).join('/')}`, size: +f.size || 0 };
        },
      });
    });
  }
  const matches = (b, q) => { const t = `${b.title} ${b.subjects.join(' ')}`.toLowerCase(); return q.toLowerCase().split(/\s+/).every(w => t.includes(w)); };

  // ---------- Wikisource ----------
  async function wikisource(q) {
    const lang = state.lang || 'en';
    const u = `https://${lang}.wikisource.org/w/api.php?action=query&list=search&srnamespace=0&srlimit=20&format=json&origin=*&srsearch=${encodeURIComponent('intitle:' + q)}`;
    const data = JSON.parse(await queued(() => Net.fetchText(u)));
    return (data.query?.search || []).filter(r => !r.title.includes('/') && r.wordcount > 300).slice(0, 12).map(r => {
      // a stable negative id keeps these apart from Gutenberg's numbers across sessions
      const id = -(hashStr(lang + ':' + r.title) + 1);
      if (!books.has(id)) books.set(id, {
        id, title: r.title, short: r.title, authors: [], author: 'Wikisource', subjects: [], langs: [lang], downloads: 0, full: true, hue: hashHue(r.title), cover: null,
        summary: `About ${Math.max(1, Math.round(r.wordcount / 230))} minutes of reading, from Wikisource.`,
        web: `https://${lang}.wikisource.org/wiki/${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
        file: `https://ws-export.wmcloud.org/?format=epub&lang=${lang}&page=${encodeURIComponent(r.title)}`,
      });
      return books.get(id);
    });
  }
  const hashStr = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return Math.abs(h); };
  // Search results from the other libraries, under Gutenberg's, each as it arrives.
  const ELSEWHERE = [
    ['Also on Standard Ebooks', q => standardEbooks(q).then(r => r.books.slice(0, 12)), english],
    ['Textbooks from OpenStax', q => openStax().then(l => l.filter(b => matches(b, q)).slice(0, 12)), english],
    ['Also on Wikisource', q => wikisource(q), () => true],
    ['Scans at the Internet Archive', archiveSearch, english],
  ];
  function searchElsewhere(q, token) {
    for (const [title, find, when] of ELSEWHERE) {
      const list = $('.cat-list', root);
      if (!list || !when()) continue;
      const box = document.createElement('div');
      box.className = 'cat-ws'; box.hidden = true;
      list.append(box);
      show(box, title, find, q, token);
    }
  }
  async function show(box, title, find, q, token) {
    try {
      const found = await find(q);
      if (token !== state.token || !box.isConnected) return;
      if (!found.length) return box.remove();
      box.innerHTML = `<div class="cat-lh"><h3>${esc(title)}</h3></div><div class="cat-grid">${found.map(cardHTML).join('')}</div>`;
      box.hidden = false;
      stagger($$('.cat-card', box));
    } catch (err) { console.warn(title, err); box.remove(); }
  }

  const MORE = [['Standard Ebooks', 'https://standardebooks.org/ebooks'], ['Internet Archive', 'https://archive.org/details/texts'], ['Open Library', 'https://openlibrary.org'], ['Wikisource', 'https://wikisource.org'],
    ['Wikibooks', 'https://en.wikibooks.org'], ['Open access books', 'https://www.doabooks.org'], ['Global Grey', 'https://www.globalgreyebooks.com']];
  const moreHTML = () => `<aside class="cat-more-libs"><h3>More free libraries</h3><p>Download an EPUB or PDF there, then add it with “Add your own books”.</p><div>${MORE.map(([n, u]) => `<a class="btn" href="${u}" target="_blank" rel="noopener noreferrer" data-ext>${esc(n)}</a>`).join('')}</div></aside>`;

  function load(params, page = 1) {
    if (params.short) return Promise.resolve({ more: false, books: SHORT.map(([id, title, author]) => makeBook(id, title, [author], 'en')) });
    if (params.source === 'se') return standardEbooks('', page);
    if (params.source === 'ox') return openStax().then(list => ({ more: false, books: list }));
    const lang = state.lang;
    return cached(searchURL(params, page), d => ({
      more: [...d.getElementsByTagName('link')].some(l => l.getAttribute('rel') === 'next'),
      books: [...d.getElementsByTagName('entry')].map(e => {
        const id = idOf(e);
        if (!id) return null;   // the feed also lists shortcuts to authors and subjects
        const by = tagText(e, 'content');
        return makeBook(id, tagText(e, 'title') || 'Untitled', by && !/^[\d,]+ downloads$/.test(by) ? [by] : [], lang);
      }).filter(Boolean),
    }));
  }
  const DEFAULT_SHELF = () => false;
  const onShelf = id => (api.isOnShelf !== DEFAULT_SHELF ? !!safe(() => api.isOnShelf(id)) : dlSet.has(id));
  function safe(fn) { try { return fn(); } catch { return false; } }
  function kindOf(err) {
    if (navigator.onLine === false) return 'offline';
    if (!Net.native() && err && (err.name === 'TypeError' || err.name === 'SecurityError')) return 'blocked';
    return 'error';
  }

  // ---------- markup ----------
  function coverHTML(b) {
    return `<span class="cat-cover" style="--h:${b.hue}"><span class="cat-gen"><b>${esc(b.short)}</b><small>${esc(b.author)}</small></span>` +
      (b.cover ? `<img${b.square ? ' class="cat-sq"' : ''} src="${esc(b.cover)}" alt="" loading="lazy" decoding="async" draggable="false" referrerpolicy="no-referrer">` : '') +
      `<i class="cat-spine"></i><i class="cat-check">${ic('check')}</i></span>`;
  }
  const cardHTML = (b, i) => `<button class="cat-card${onShelf(b.id) ? ' cat-has' : ''}" data-id="${b.id}" style="--i:${i}" aria-label="${esc(b.title)}, by ${esc(b.author)}">${coverHTML(b)}<span class="cat-t">${esc(b.short)}</span><span class="cat-a">${esc(b.author)}</span></button>`;
  const skeletons = (n, ghost) => Array.from({ length: n }, () => `<span class="cat-card cat-sk${ghost ? ' cat-ghost' : ''}" aria-hidden="true"><span class="cat-cover"></span><span class="cat-t"></span><span class="cat-a"></span></span>`).join('');
  const rowHTML = r => `
    <section class="cat-row${r.mine ? ' cat-mine' : ''}${r.q.short ? ' cat-short' : ''}" data-row="${r.key}" aria-labelledby="cat-r-${r.key}">
      <div class="cat-rh">
        <h3 id="cat-r-${r.key}">${esc(r.title)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</h3>
        <button class="cat-all" data-all="${r.key}">See all</button>
        <span class="cat-nav"><button class="cat-arrow" data-dir="-1" aria-label="Scroll ${esc(r.title)} back" disabled>${ic('prev')}</button><button class="cat-arrow" data-dir="1" aria-label="Scroll ${esc(r.title)} forward">${ic('next')}</button></span>
      </div>
      <div class="cat-track" tabindex="-1">${skeletons(8)}</div>
    </section>`;

  function shell() {
    root.innerHTML = `
      <div class="cat${calm() ? ' cat-calm' : ''}">
        <header class="cat-head">
          <div class="cat-titles">
            <h2 class="cat-h">Discover</h2>
            <p class="cat-src">Free books from <a href="${SITE}" target="_blank" rel="noopener noreferrer" data-ext>Project Gutenberg</a>, Standard Ebooks, Wikisource, the Internet Archive and OpenStax</p>
          </div>
          <div class="cat-tools">
            <label class="cat-search">${ic('search')}<input type="search" placeholder="Search books" aria-label="Search the free libraries" enterkeyhint="search" autocomplete="off" spellcheck="false"><button class="cat-clear" type="button" aria-label="Clear search">${ic('close')}</button></label>
            <label class="cat-lang">${ic('globe')}<select aria-label="Book language">${LANGS.map(([c, n]) => `<option value="${c}"${c === state.lang ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          </div>
        </header>
        <div class="cat-note" role="status" hidden></div>
        <div class="cat-body"></div>
      </div>`;
  }

  // ---------- rows ----------
  function showRows(animate) {
    state.list = null;
    const body = $('.cat-body', root);
    body.innerHTML = rows().map(rowHTML).join('') + moreHTML();
    if (animate) enter(body);
    io && io.disconnect();
    if (state.blocked) { $$('.cat-row', body).forEach(ghostRow); return; }
    io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); fillRow(e.target); } }), { rootMargin: '320px 0px' });
    $$('.cat-row', body).forEach(s => io.observe(s));
    $$('.cat-track', body).forEach(t => t.addEventListener('scroll', () => arrows(t), { passive: true }));
  }
  async function fillRow(sec) {
    const r = findRow(sec.dataset.row), track = $('.cat-track', sec);
    if (!r || !track) return;
    const token = state.token;
    try {
      let { books: list } = await load(r.q);
      if (token !== state.token || !sec.isConnected) return;
      track.innerHTML = list.length ? list.slice(0, 24).map(cardHTML).join('') : '<p class="cat-empty">Nothing here in this language yet.</p>';
      stagger($$('.cat-card', track));
      arrows(track);
    } catch (err) { if (token === state.token) rowFailed(sec, err); }
  }
  function rowFailed(sec, err) {
    const kind = kindOf(err);
    if (kind === 'error') {
      $('.cat-track', sec).innerHTML = `<div class="cat-err"><p>${err && err.name === 'AbortError' ? 'The library is taking too long to answer.' : 'This collection couldn’t load.'}</p><button class="btn" data-retry>Try again</button></div>`;
      return;
    }
    if (state.blocked) return ghostRow(sec);
    state.blocked = kind; io && io.disconnect();
    note(kind);
    $$('.cat-row', root).filter(s => !$('.cat-card[data-id]', s)).forEach(ghostRow);
  }
  function ghostRow(sec) { sec.classList.add('cat-off'); $('.cat-track', sec).innerHTML = skeletons(8, true); }
  function note(kind) {
    const n = $('.cat-note', root);
    if (!kind) { n.hidden = true; n.innerHTML = ''; return; }
    n.innerHTML = kind === 'offline'
      ? `<span class="cat-note-ic">${ic('cloud')}</span><div><b>You’re offline</b><p>Connect to the internet to browse and download free books.</p></div><button class="btn" data-retry-all>Try again</button>`
      : `<span class="cat-note-ic">${ic('cloud')}</span><div><b>Free libraries live in the app</b><p>Online libraries open in the Lit app for Android and Windows. This preview can’t reach them.</p></div>`;
    n.hidden = false; enter(n);
  }
  function arrows(track) {
    const sec = track.closest('.cat-row'); if (!sec) return;
    const [a, b] = $$('.cat-arrow', sec), max = track.scrollWidth - track.clientWidth - 4;
    a.disabled = track.scrollLeft <= 4; b.disabled = track.scrollLeft >= max;
  }

  // ---------- list view: search results or a whole collection ----------
  async function showList(params, title, more) {
    const body = $('.cat-body', root);
    const token = ++state.token;
    if (!more) {
      if (!state.list) state.at = root.closest('.screen')?.scrollTop || 0; // where Back returns to
      state.list = { params, title, page: 1, more: false };
      io && io.disconnect();
      body.innerHTML = `<div class="cat-list"><div class="cat-lh"><button class="btn cat-back">${ic('prev')}Collections</button><h3></h3><small class="cat-count"></small></div><div class="cat-grid">${skeletons(12)}</div><div class="cat-foot"></div></div>`;
      $('.cat-lh h3', body).textContent = title;
      enter(body);
    }
    if (!more && params.search && !state.blocked) searchElsewhere(params.search, token);
    const L = state.list, grid = $('.cat-grid', body), foot = $('.cat-foot', body);
    if (state.blocked) { grid.innerHTML = skeletons(12, true); grid.classList.add('cat-off'); return; }
    if (more) foot.innerHTML = '<span class="cat-spin" aria-label="Loading"></span>';
    try {
      const res = await load(params, L.page);
      if (token !== state.token) return;
      if (!more) grid.innerHTML = '';
      const start = grid.children.length;
      grid.insertAdjacentHTML('beforeend', res.books.map((b, i) => cardHTML(b, start + i)).join(''));
      stagger($$('.cat-card', grid).slice(start));
      L.more = res.more;
      const shown = grid.querySelectorAll('.cat-card').length;
      $('.cat-count', body).textContent = shown ? `${shown}${res.more ? '+' : ''} ${shown === 1 ? 'book' : 'books'}` : '';
      foot.innerHTML = res.more ? '<button class="btn cat-more">Show more</button>' : '';
      if (!shown) grid.innerHTML = `<p class="cat-empty">No books match. Try another spelling, or a different language.</p>`;
    } catch (err) {
      if (token !== state.token) return;
      const kind = kindOf(err);
      if (kind !== 'error') { state.blocked = kind; note(kind); grid.innerHTML = skeletons(12, true); grid.classList.add('cat-off'); foot.innerHTML = ''; return; }
      if (!more) grid.innerHTML = '';
      foot.innerHTML = '<div class="cat-err"><p>That didn’t load.</p><button class="btn" data-retry-list>Try again</button></div>';
    }
  }

  // ---------- motion helpers ----------
  function stagger(cards) {
    if (calm()) return;
    cards.forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(22px) scale(.94)' }, { opacity: 1, transform: 'none' }],
      { duration: 560, delay: Math.min(i, 10) * 45, easing: SPRING, fill: 'backwards' }));
  }
  function enter(el) {
    if (calm()) return;
    el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  }

  // ---------- events ----------
  function bind() {
    const input = $('.cat-search input', root), clear = $('.cat-clear', root);
    input.addEventListener('input', () => {
      clearTimeout(searchT);
      clear.classList.toggle('on', !!input.value);
      searchT = setTimeout(() => search(input.value), 400);
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(searchT); search(input.value); input.blur(); } if (e.key === 'Escape' && input.value) { input.value = ''; input.dispatchEvent(new Event('input')); } });
    clear.addEventListener('click', () => { input.value = ''; clear.classList.remove('on'); clearTimeout(searchT); search(''); input.focus(); });
    $('.cat-lang select', root).addEventListener('change', e => {
      state.lang = e.target.value; Store.set('cat.lang', state.lang); haptic();
      rerender(true);
    });
    // covers fade in when they arrive; a broken one leaves the generated cover
    if (bound.has(root)) return;
    bound.add(root);
    root.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
    root.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    root.addEventListener('click', e => {
      const t = e.target;
      const c = t.closest('.cat-card[data-id]'); if (c) { haptic(); return openSheet(+c.dataset.id, c); }
      const all = t.closest('[data-all]'); if (all) { const r = findRow(all.dataset.all); return r && showList(r.q, r.title); }
      const arr = t.closest('.cat-arrow');
      if (arr) { const tr = $('.cat-track', arr.closest('.cat-row')); return tr.scrollBy({ left: +arr.dataset.dir * tr.clientWidth * 0.85, behavior: calm() ? 'auto' : 'smooth' }); }
      if (t.closest('.cat-back')) return toCollections();
      if (t.closest('.cat-more') && state.list) { state.list.page++; return showList(state.list.params, state.list.title, true); }
      if (t.closest('[data-retry-list]') && state.list) return showList(state.list.params, state.list.title, state.list.page > 1);  // retries the same page
      if (t.closest('[data-retry]')) { const sec = t.closest('.cat-row'); $('.cat-track', sec).innerHTML = skeletons(8); return fillRow(sec); }
      if (t.closest('[data-retry-all]')) return api.refresh();
      const a = t.closest('a[data-ext]'); if (a) openExternal(e, a.href);
    });
  }
  // from a search or a full list back to the collections, where the reader left them
  function toCollections() {
    clearTimeout(searchT);
    $('.cat-search input', root).value = ''; $('.cat-clear', root).classList.remove('on');
    state.q = ''; state.token++;
    showRows(true);
    const screen = root.closest('.screen');
    if (screen && state.at != null) screen.scrollTop = state.at;
    state.at = null;
  }
  function search(q) {
    q = clean(q);
    if (q === state.q) return;
    state.q = q;
    if (q.length < 2) { if (state.list) { state.token++; showRows(true); } return; }
    showList({ search: q }, `Results for “${q}”`);
  }
  function rerender(animate) {
    state.token++;
    if (state.list) showList(state.list.params, state.list.title); else showRows(animate);
  }
  function openExternal(e, href) {
    const op = window.__TAURI__?.opener?.openUrl;
    if (typeof op !== 'function') return false;
    e?.preventDefault(); op(href).catch(() => {});
    return true;
  }

  // ---------- detail sheet ----------
  const S = { el: null, scrim: null, id: 0, from: null, back: null };
  function buildSheet() {
    S.scrim = document.createElement('div'); S.scrim.className = 'cat-scrim';
    S.el = document.createElement('div');
    S.el.className = 'cat-sheet'; S.el.hidden = true;
    S.el.setAttribute('role', 'dialog'); S.el.setAttribute('aria-modal', 'true'); S.el.setAttribute('aria-labelledby', 'cat-s-title');
    S.el.innerHTML = `
      <div class="cat-grab" aria-hidden="true"><i></i></div>
      <button class="ib cat-x" aria-label="Close">${ic('close')}</button>
      <div class="cat-s-in">
        <div class="cat-s-cover"></div>
        <div class="cat-s-info">
          <h2 id="cat-s-title"></h2><p class="cat-s-by"></p><p class="cat-s-meta"></p>
          <div class="cat-tags"></div>
          <button class="cat-dl" data-state="idle"><i class="cat-fill"></i><span class="cat-lbl"></span></button>
          <a class="cat-web" target="_blank" rel="noopener noreferrer" data-ext>${ic('ext')}Read online at Project Gutenberg</a>
          <p class="cat-sum"></p>
        </div>
      </div>`;
    document.body.append(S.scrim, S.el);
    S.scrim.addEventListener('click', closeSheet);
    // the sheet lives outside the page root, so its cover needs its own fade-in
    S.el.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
    S.el.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    $('.cat-x', S.el).addEventListener('click', closeSheet);
    $('.cat-dl', S.el).addEventListener('click', () => download(S.id));
    $('.cat-web', S.el).addEventListener('click', e => openExternal(e, e.currentTarget.href));
    S.el.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); closeSheet(); }
      if (e.key !== 'Tab') return;
      const f = $$('button:not([disabled]),a[href]', S.el).filter(x => x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    dragToDismiss();
  }

  function paintInfo(b) {
    $('.cat-s-by', S.el).textContent = b.authors.length ? b.authors.join(', ') : 'Anonymous';
    $('.cat-s-meta', S.el).textContent = [b.langs.map(langName).join(', '), b.downloads ? `${b.downloads.toLocaleString()} downloads` : '',
      b.format === 'pdf' ? 'PDF' : '', b.size ? `${Math.max(1, Math.round(b.size / 1048576))} MB` : ''].filter(Boolean).join(' · ');
    const tags = $('.cat-tags', S.el); tags.textContent = '';
    for (const s of b.subjects.slice(0, 4)) { const t = document.createElement('span'); t.textContent = s; tags.append(t); }
    $('.cat-sum', S.el).textContent = b.summary.replace(/\s*\(This is an automatically generated summary\.\)\s*$/i, '');
  }

  function openSheet(id, card) {
    const b = books.get(id); if (!b || S.closing) return;
    if (!S.el) buildSheet();
    S.id = id; S.from = card || null; S.back = document.activeElement;
    const coverBox = $('.cat-s-cover', S.el);
    coverBox.innerHTML = coverHTML(b);
    coverBox.classList.toggle('cat-has', onShelf(id));
    $('#cat-s-title', S.el).textContent = b.title;
    paintInfo(b);
    // file sizes of textbooks and scans are worth knowing before downloading
    if (!b.size && (b.resolve || (b.format === 'pdf' && b.file))) {
      (b.resolve ? b.resolve().then(f => f.size) : Net.size(b.file))
        .then(n => { b.size = n; if (S.id === id && !S.el.hidden) paintInfo(b); }).catch(() => {});
    }
    if (!b.full) detail(id).then(() => { if (S.id === id && !S.el.hidden) paintInfo(b); }).catch(() => {});
    const web = $('.cat-web', S.el);
    web.href = b.web || `${SITE}/ebooks/${b.id}`;
    web.lastChild.textContent = `Read online at ${b.site || (b.web ? 'Wikisource' : 'Project Gutenberg')}`;
    web.hidden = !!b.external;
    paintBtn(false);
    S.el.classList.toggle('cat-calm', calm());
    S.el.hidden = false; S.el.scrollTop = 0; S.el.style.transform = '';
    S.scrim.classList.add('on');
    const fromCover = card && $('.cat-cover', card), toCover = $('.cat-cover', coverBox);
    if (!calm()) {
      if (fromCover) flyCover(fromCover, toCover, 520); // measures before the sheet starts moving
      S.el.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 520, easing: EASE });
      $$('.cat-s-info > *', S.el).forEach((n, i) => n.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 120 + i * 40, easing: EASE, fill: 'backwards' }));
    }
    requestAnimationFrame(() => $('.cat-dl', S.el).focus({ preventScroll: true }));
  }

  // A copy of the cover flies from the card into the sheet (or back).
  function flyCover(src, dst, ms) {
    const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect();
    if (!a.width || !b.width || a.bottom < 0 || a.top > innerHeight) return Promise.resolve();
    const ghost = src.cloneNode(true);
    ghost.classList.add('cat-fly');
    Object.assign(ghost.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
    document.body.append(ghost);
    dst.style.opacity = '0'; src.style.opacity = '0';
    const s = a.width / b.width;
    return ghost.animate([
      { transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${s})` },
      { transform: 'none' },
    ], { duration: ms, easing: EASE }).finished.catch(() => {}).then(() => { ghost.remove(); dst.style.opacity = ''; src.style.opacity = ''; });
  }

  async function closeSheet() {
    if (!S.el || S.el.hidden || S.closing) return;
    S.closing = true;
    S.scrim.classList.remove('on');
    const card = S.from && S.from.isConnected ? S.from : $(`.cat-card[data-id="${S.id}"]`, root);
    if (!calm()) {
      const cur = getComputedStyle(S.el).transform;
      const sheetAnim = S.el.animate([{ transform: cur === 'none' ? 'none' : cur }, { transform: 'translateY(105%)' }], { duration: 380, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
      const fly = card ? flyBack($('.cat-s-cover .cat-cover', S.el), $('.cat-cover', card)) : null;
      await Promise.all([sheetAnim.finished.catch(() => {}), fly]);
      sheetAnim.cancel();
    }
    S.el.hidden = true; S.el.style.transform = ''; S.closing = false;
    if (S.back && S.back.isConnected) S.back.focus({ preventScroll: true });
  }
  function flyBack(src, dst) {
    if (!src || !dst) return null;
    const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect();
    if (b.bottom < 0 || b.top > innerHeight || !b.width) return null;
    const ghost = src.cloneNode(true);
    ghost.classList.add('cat-fly');
    Object.assign(ghost.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
    document.body.append(ghost); src.style.opacity = '0'; dst.style.opacity = '0';
    return ghost.animate([
      { transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width})` }, { transform: 'none' },
    ], { duration: 420, easing: EASE }).finished.catch(() => {}).then(() => {
      ghost.remove(); src.style.opacity = ''; dst.style.opacity = '';
      if (!calm()) dst.animate([{ transform: 'scale(1.05)' }, { transform: 'none' }], { duration: 320, easing: SPRING });
    });
  }

  // Drag the handle or the cover area down to dismiss; a flick closes too.
  function dragToDismiss() {
    let y0 = 0, dy = 0, t0 = 0, on = false;
    S.el.addEventListener('pointerdown', e => {
      if (!e.target.closest('.cat-grab, .cat-s-cover') || S.el.scrollTop > 0) return;
      on = true; y0 = e.clientY; dy = 0; t0 = performance.now();
      S.el.setPointerCapture(e.pointerId); S.el.classList.add('cat-drag');
    });
    S.el.addEventListener('pointermove', e => {
      if (!on) return;
      dy = Math.max(0, e.clientY - y0) || -Math.sqrt(Math.max(0, y0 - e.clientY)) * 2;
      S.el.style.transform = `translateY(${dy}px)`;
      S.scrim.style.opacity = String(1 - Math.max(0, dy) / Math.max(1, S.el.offsetHeight));
    });
    const end = () => {
      if (!on) return; on = false; S.el.classList.remove('cat-drag'); S.scrim.style.opacity = '';
      const v = dy / Math.max(1, performance.now() - t0);
      if (dy > Math.min(140, S.el.offsetHeight * 0.3) || (v > 0.6 && dy > 30)) return closeSheet();
      S.el.style.transform = '';
      if (!calm() && dy) S.el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: SPRING });
    };
    S.el.addEventListener('pointerup', end); S.el.addEventListener('pointercancel', end);
  }

  // ---------- download ----------
  function paintBtn(animate) {
    if (!S.el || S.el.hidden && animate) return;
    const btn = $('.cat-dl', S.el), lbl = $('.cat-lbl', btn), fill = $('.cat-fill', btn);
    const d = dls.get(S.id), has = onShelf(S.id), canOpen = typeof api.onOpen === 'function';
    let st = 'idle', text = `${ic('down')}<span>Download</span>`, p = 0;
    if (d) {
      st = 'busy'; p = d.p;
      text = d.phase === 'save' ? '<span>Adding to your shelf…</span>' : !d.got ? '<span>Starting download…</span>'
        : d.p < 0 ? `<span>Downloading ${(d.got / 1048576).toFixed(1)} MB</span>` : `<span>Downloading ${Math.round(d.p * 100)}%</span>`;
    } else if (has) { st = 'done'; text = `${ic('check')}<span>${canOpen ? 'Open' : 'On your shelf'}</span>`; }
    else if (books.get(S.id)?.external) text = `${ic('ext')}<span>Get it at Standard Ebooks</span>`;
    const changed = btn.dataset.state !== st;
    btn.dataset.state = st; btn.classList.toggle('cat-ind', st === 'busy' && p < 0);
    btn.setAttribute('aria-disabled', String(st === 'busy' || (st === 'done' && !canOpen)));
    fill.style.transform = `scaleX(${st === 'busy' ? Math.max(0, p) : st === 'done' ? 1 : 0})`;
    if (lbl.innerHTML !== text) lbl.innerHTML = text;
    if (st === 'busy') btn.setAttribute('aria-label', lbl.textContent); else btn.removeAttribute('aria-label');
    if (animate && changed && !calm()) lbl.animate([{ opacity: 0, transform: 'translateY(8px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: SPRING });
  }

  async function download(id) {
    const b = books.get(id); if (!b) return;
    if (dls.has(id)) return;
    if (onShelf(id)) {
      if (typeof api.onOpen === 'function') { await closeSheet(); api.onOpen(`gutenberg:${id}`); }
      return;
    }
    if (b.external) { openExternal(null, b.web) || window.open(b.web, '_blank', 'noopener'); return; }
    haptic(8);
    const d = { p: 0, got: 0, phase: 'get' }; dls.set(id, d);
    let raf = 0;
    const repaint = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (S.id === id) paintBtn(true); }); };
    repaint();
    try {
      const progress = (p, got) => { d.p = p; d.got = got; repaint(); };
      let buf;
      // not every book has the illustrated EPUB 3; fall back to the plainer files
      if (b.resolve) buf = await Net.fetchBytes((await b.resolve()).url, progress);
      else if (b.file) buf = await Net.fetchBytes(b.file, progress);
      else for (const kind of ['epub3.images', 'epub.images', 'epub.noimages']) {
        try { buf = await Net.fetchBytes(`${SITE}/ebooks/${id}.${kind}`, progress); break; }
        catch (e) { if (e.status !== 404 || kind === 'epub.noimages') throw e; }
      }
      const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
      const ext = b.format || 'epub';
      const magic = ext === 'pdf' ? [0x25, 0x50] : [0x50, 0x4b];
      if (head[0] !== magic[0] || head[1] !== magic[1]) throw Object.assign(new Error('Not a book file'), { name: 'FormatError' });
      d.p = 1; d.phase = 'save'; repaint();
      await api.onDownloaded(buf, { title: b.title, author: b.author, coverURL: b.cover, sourceId: `gutenberg:${id}`, ext });
      dlSet.add(id); Store.set('cat.dl', [...dlSet]);
      dls.delete(id);
      if (S.id === id) paintBtn(true);
      celebrate(id);
      haptic(14);
      toast(`“${b.short}” is on your shelf`);
    } catch (err) {
      console.error(err);
      dls.delete(id); if (S.id === id) paintBtn(true);
      const kind = kindOf(err);
      toast(err.name === 'FormatError' ? 'That download wasn’t a readable book'
        : kind === 'offline' ? 'You’re offline. Connect and try again'
        : kind === 'blocked' ? 'Downloads work in the Lit app for Android and Windows'
        : err.name === 'AbortError' ? 'The download stalled. Try again'
        : 'The download didn’t finish. Try again', 3200);
    }
  }
  // The check pops onto every copy of the cover; the sheet's cover gives a little hop.
  function celebrate(id) {
    const cards = $$(`.cat-card[data-id="${id}"]`, root);
    cards.forEach(c => c.classList.add('cat-has'));
    const box = S.id === id && S.el && !S.el.hidden ? $('.cat-s-cover', S.el) : null;
    if (box) box.classList.add('cat-has');
    if (calm()) return;
    const sc = box && $('.cat-cover', box);
    if (sc) sc.animate([{ transform: 'none' }, { transform: 'translateY(-10px) rotate(-2deg) scale(1.03)', offset: .35 }, { transform: 'none' }], { duration: 620, easing: SPRING });
    [...cards, box].filter(Boolean).map(c => $('.cat-check', c)).filter(Boolean)
      .forEach(x => x.animate([{ transform: 'scale(0) rotate(-40deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: 120, easing: SPRING, fill: 'backwards' }));
  }

  // ---------- public ----------
  const api = {
    mount(el) {
      root = el; state.token++;
      shell(); bind(); showRows(true);
      if (state.blocked) note(state.blocked);
    },
    refresh() {
      cache.clear(); state.blocked = null;
      if (!root) return;
      root.firstElementChild && root.firstElementChild.classList.toggle('cat-calm', calm());
      note(null); rerender(true);
    },
    // Override: receives the EPUB and adds it to the library. May return a promise.
    onDownloaded: async () => {},
    // Override: true when the Gutenberg id is already in the library.
    isOnShelf: DEFAULT_SHELF,
    // Optional override: (sourceId) => open that downloaded book in the reader.
    onOpen: null,
    // Override: search topics the reader likes (from the quiz), shown as "For you" rows.
    forYou: () => (typeof Quiz !== 'undefined' ? Quiz.topicQueries() : []),
    // Rebuild the collection rows (e.g. after the quiz changes what the reader likes).
    refreshRows() { if (root && !state.list) { state.token++; showRows(false); } },
    // Opens the detail sheet for one Gutenberg book. Resolves true when it opened.
    async openBookById(id) {
      id = +id; if (!root || !Number.isInteger(id) || id <= 0) return false;
      if (!books.has(id)) {
        try { await detail(id); } catch (err) { note(kindOf(err) === 'error' ? null : kindOf(err)); return false; }
      }
      if (!books.has(id)) return false;
      const card = $(`.cat-card[data-id="${id}"]`, root);
      openSheet(id, card && card.offsetParent ? card : null);
      return true;
    },
    // Closes the detail sheet if it is open (for the Android back button). True if it was open.
    close() { const open = !!(S.el && !S.el.hidden); if (open) closeSheet(); return open; },
    // Back inside Discover: leave a search or a full list
    back() {
      if (!root || (!state.list && !$('.cat-search input', root)?.value)) return false;
      toCollections();
      return true;
    },
  };
  return api;
})();
