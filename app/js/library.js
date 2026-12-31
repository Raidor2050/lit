// Lit: the library. A lamp-lit "continue reading" card whose glow takes the
// cover's colour, shelves of standing covers on lit ledges (Reading now, Your
// books, Finished), import in seven formats with the new book dropping onto the
// shelf, and the cover-opens-into-the-page transition into the reader.
'use strict';

const Library = (() => {
  let books = [];            // {id, title, author, source, format, name, sourceId, coverURL, color, added, chapters}
  const buffers = new Map(); // id -> ArrayBuffer (samples and this session's books)
  const el = {};

  const pos = id => Store.get('pos.' + id, null);
  const progress = id => (pos(id) || {}).progress || 0;
  const FMT = { epub: 'EPUB', pdf: 'PDF', mobi: 'MOBI', azw3: 'AZW3', kf8: 'AZW3', fb2: 'FB2', fb2zip: 'FB2', cbz: 'CBZ', txt: 'TXT', html: 'HTML' };

  async function sampleBuffers() {
    const list = await (await fetch('samples/books.json')).json();
    return Promise.all(list.map(b => Zip.build([['mimetype', 'application/epub+zip'], ...Object.entries(b.files)]).then(buf => ({ buf, path: b.slug }))));
  }

  // covers are shown a few hundred pixels wide at most: keep them that size, so a big shelf stays light
  async function thumb(blob) {
    try {
      const bm = await createImageBitmap(blob);
      if (bm.width <= 520) { bm.close(); return blob; }
      const c = document.createElement('canvas'); c.width = 440; c.height = Math.round(bm.height * 440 / bm.width);
      c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); bm.close();
      return await new Promise(done => c.toBlob(b => done(b || blob), 'image/jpeg', .86));
    } catch { return blob; }
  }

  async function loadMeta(buf, source, name) {
    const b = await Formats.open(buf, name);
    let coverURL = null, color = null;
    const cover = b.cover ? await thumb(b.cover) : null;
    if (cover) { coverURL = URL.createObjectURL(cover); color = await dominantColor(cover); }
    const meta = { id: b.id, title: b.title || Formats.titleFromName(name || ''), author: b.author || '', source, name: name || '', format: b.format || 'epub', coverURL, color, chapters: b.spine.length };
    b.destroy && b.destroy();
    return { meta, cover };
  }

  async function init() {
    Object.assign(el, { lib: $('#library'), hero: $('#hero'), shelves: $('#shelves'), file: $('#file'), drop: $('#dropzone') });
    let samples = [];
    try { samples = await sampleBuffers(); } catch (e) { console.error(e); }
    const res = await Promise.allSettled(samples.map(async ({ buf, path }) => { const { meta } = await loadMeta(buf, 'sample', path + '.epub'); buffers.set(meta.id, buf); return meta; }));
    books = res.filter(r => r.status === 'fulfilled').map(r => r.value);
    const mine = await Promise.all(Store.get('lib', []).filter(s => !books.some(b => b.id === s.id)).map(async s => {
      const cover = await Store.getFile(s.id + ':cover');
      return { ...s, coverURL: cover ? URL.createObjectURL(cover) : null };
    }));
    books = [...mine.sort((a, b) => (b.added || 0) - (a.added || 0)), ...books];
    render(true);
    bind();
  }
  const saveLib = () => Store.set('lib', books.filter(b => b.source === 'file').map(({ coverURL, ...b }) => b));
  const lastOpened = () => books.map(b => ({ b, at: (pos(b.id) || {}).at || 0 })).sort((a, b) => b.at - a.at)[0]?.b || books[0];
  const get = id => books.find(b => b.id === id) || null;

  function coverHTML(b, cls = '') {
    const fmt = b.format && b.format !== 'epub' ? `<span class="fmt">${FMT[b.format] || esc(String(b.format).toUpperCase())}</span>` : '';
    if (b.coverURL) return `<div class="cover ${cls}" style="--c:${b.color || '#444'}"><img src="${b.coverURL}" alt="" draggable="false"><i class="spine"></i><i class="gloss"></i>${fmt}</div>`;
    const hue = hashHue(b.title || '?');
    return `<div class="cover gen ${cls}" style="--h:${hue};--c:hsl(${hue} 45% 32%)"><div class="gen-in"><b>${esc(b.title)}</b><small>${esc(b.author)}</small></div><i class="spine"></i><i class="gloss"></i>${fmt}</div>`;
  }
  const cardHTML = (b, i) => `<article class="card${Favs.has(b.id) ? ' fav' : ''}" data-id="${b.id}" style="--i:${i}" tabindex="0" aria-label="${esc(b.title)}">
      <div class="tilt">${coverHTML(b)}${Favs.button(b.id, b.title)}<svg class="ring" viewBox="0 0 36 36" style="--p:${progress(b.id)}"><circle r="15" cx="18" cy="18"/><circle class="v" r="15" cx="18" cy="18"/></svg></div>
      <h3>${esc(b.title)}</h3><p>${esc(b.author)}</p><span class="pct">${progress(b.id) ? Math.round(progress(b.id) * 100) + '%' : 'New'}</span></article>`;
  const addTile = () => `<button class="card add" data-add aria-label="Add your own books"><span>${icon('plus')}</span><b>Add your books</b><small>EPUB · PDF · MOBI · AZW3 · FB2 · CBZ · TXT</small></button>`;

  function render(first) {
    const hero = lastOpened();
    if (hero) {
      const p = progress(hero.id), ps = pos(hero.id);
      document.documentElement.style.setProperty('--glow-c', hero.color || '#FFB35C');
      el.hero.innerHTML = `
        <div class="hero-cover" data-id="${hero.id}">${coverHTML(hero, 'big')}</div>
        <div class="hero-txt">
          <p class="kicker">${ps ? 'Continue reading' : 'Start here'}</p>
          <h2>${esc(hero.title)}</h2>
          <p class="by">${esc(hero.author)}</p>
          <div class="hbar"><i style="--p:${p}"></i></div>
          <p class="meta">${ps ? Math.round(p * 100) + '% read' : hero.chapters ? hero.chapters + (hero.chapters === 1 ? ' part' : ' chapters') : ''}</p>
          <div class="hero-actions"><button class="btn primary" data-open="${hero.id}">${ps ? 'Resume' : 'Open book'}</button>${hero.format === 'pdf' ? `<button class="btn" data-epub="${hero.id}">Make EPUB</button>` : ''}${Favs.button(hero.id, hero.title, 'btn heart-btn')}</div>
        </div>`;
    } else el.hero.innerHTML = '';
    const reading = books.filter(b => { const p = progress(b.id); return p > 0 && p < .98; });
    const done = books.filter(b => progress(b.id) >= .98);
    const shelf = (key, title, list, withAdd) => (list.length || withAdd) ? `<section class="shelf" data-shelf="${key}"><h3>${title} <small>${list.length}</small></h3><div class="rack">${withAdd ? addTile() : ''}${list.map(cardHTML).join('')}</div><div class="ledge"></div></section>` : '';
    el.shelves.innerHTML = shelf('fav', 'Favourites', books.filter(b => Favs.has(b.id))) + shelf('reading', 'Reading now', reading) + shelf('all', 'Your books', books, true) + shelf('done', 'Finished', done);
    if (!Settings.reduce()) {
      let left = 24; // only about what fits on screen: a big library mustn't animate hundreds of cards
      $$('.rack', el.shelves).forEach((r, ri) => [...r.children].slice(0, 9).forEach((c, i) => left-- > 0 && c.animate([{ opacity: 0, transform: 'translateY(26px) rotate(-2deg)' }, { opacity: 1, transform: 'none' }],
        { duration: SPRING.fling.duration, delay: (first ? 160 : 0) + ri * 90 + i * 45, easing: SPRING.fling.easing, fill: 'backwards' })));
      if (first) springAnim(el.hero, [{ opacity: 0, transform: 'translateY(18px) scale(.98)' }, { opacity: 1, transform: 'none' }], 'slow');
    }
  }

  // 3D tilt that follows a mouse
  function bindTilt() {
    el.lib.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || Settings.reduce()) return;
      const t = e.target.closest('.tilt, .hero-cover'); if (!t) return;
      const r = t.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      t.style.setProperty('--rx', (-y * 14).toFixed(2) + 'deg'); t.style.setProperty('--ry', (x * 16).toFixed(2) + 'deg'); t.style.setProperty('--gx', (x * 100 + 50) + '%');
      t.classList.add('hov');
    });
    el.lib.addEventListener('pointerout', e => {
      const t = e.target.closest('.tilt, .hero-cover'); if (!t || t.contains(e.relatedTarget)) return;
      t.classList.remove('hov'); t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg');
    });
  }

  function bind() {
    bindTilt();
    el.lib.addEventListener('click', e => {
      if (e.target.closest('.menu')) return;
      const heart = e.target.closest('[data-fav]'); if (heart) return favourite(heart.dataset.fav, heart);
      if (e.target.closest('[data-add]')) return Importer.open();
      const ep = e.target.closest('[data-epub]'); if (ep) return Convert.start(ep.dataset.epub);
      const o = e.target.closest('[data-open]'); if (o) return openBook(o.dataset.open);
      const h = e.target.closest('.hero-cover'); if (h) return openBook(h.dataset.id);
      const c = e.target.closest('.card[data-id]'); if (c) return openBook(c.dataset.id, c);
    });
    el.lib.addEventListener('keydown', e => { if (e.target.closest('[data-fav]')) return; const c = e.target.closest('.card[data-id]'); if (c && e.key === 'Enter') openBook(c.dataset.id, c); });
    // long-press (touch) or right-click (mouse) offers removal for books you added
    let lp = 0, sx = 0, sy = 0;
    el.lib.addEventListener('pointerdown', e => {
      const c = e.target.closest('.card[data-id]'); if (!c || e.target.closest('[data-fav]')) return;
      sx = e.clientX; sy = e.clientY; clearTimeout(lp);
      lp = setTimeout(() => { const b = get(c.dataset.id); if (b && !$('.menu', c)) { haptic('light'); cardMenu(b, c); } }, 550);
    });
    el.lib.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 10) clearTimeout(lp); });
    for (const t of ['pointerup', 'pointercancel']) el.lib.addEventListener(t, () => clearTimeout(lp));
    el.lib.addEventListener('scroll', () => clearTimeout(lp), true);
    el.lib.addEventListener('contextmenu', e => { const c = e.target.closest('.card[data-id]'); if (!c) return; e.preventDefault(); const b = get(c.dataset.id); if (b && !$('.menu', c)) cardMenu(b, c); });
    $('#addBtn').onclick = () => Importer.open();
    let depth = 0;
    addEventListener('dragenter', e => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; depth++; el.drop.classList.add('on'); });
    addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; el.drop.classList.remove('on'); } });
    addEventListener('dragover', e => e.preventDefault());
    addEventListener('drop', e => { e.preventDefault(); depth = 0; el.drop.classList.remove('on'); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) { App.go('library'); Importer.files(fs); } });
  }

  // The heart: mark it, redraw the shelves, then let the new heart land.
  function favourite(id, from) {
    const r = from.getBoundingClientRect(), shelf = from.closest('.shelf')?.dataset.shelf;
    const top = el.lib.scrollTop, before = $('.shelf[data-shelf="fav"]', el.shelves)?.offsetHeight || 0;
    Favs.toggle(id, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    render(false);
    // the Favourites shelf sits above: hold the view still when it appears or goes
    if (shelf && shelf !== 'fav') el.lib.scrollTop = top + ($('.shelf[data-shelf="fav"]', el.shelves)?.offsetHeight || 0) - before;
    const again = $(`.shelf[data-shelf="${shelf}"] [data-fav="${id}"]`, el.shelves) || $(`[data-fav="${id}"]`, el.lib);
    springAnim(again, [{ transform: 'scale(1.7)' }, { transform: 'none' }], 'pop');
  }
  document.addEventListener('lit:fav', () => { if (!$('#reader').hidden) render(false); });

  function cardMenu(b, card) {
    const m = document.createElement('div');
    m.className = 'menu';
    m.innerHTML = `<button data-m="fav">${Favs.svg()} ${Favs.has(b.id) ? 'Remove from favourites' : 'Add to favourites'}</button>${b.format === 'pdf' ? `<button data-m="epub">${icon('book')} Turn into EPUB</button>` : ''}${b.source === 'file' && b.format === 'epub' ? `<button data-m="save">${icon('book')} Save EPUB file</button>` : ''}${b.source === 'file' ? `<button class="danger" data-m="del">${icon('trash')} Remove from shelf</button>` : ''}`;
    card.appendChild(m);
    springAnim(m, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], 'pop');
    const off = ev => { if (!m.contains(ev.target)) { m.remove(); removeEventListener('pointerdown', off, true); } };
    setTimeout(() => addEventListener('pointerdown', off, true), 0);
    m.querySelector('[data-m="fav"]').onclick = ev => { ev.stopPropagation(); removeEventListener('pointerdown', off, true); m.remove(); favourite(b.id, card.querySelector('[data-fav]')); };
    for (const [sel, fn] of [['epub', Convert.start], ['save', Convert.saveBook]]) {
      const x = m.querySelector(`[data-m="${sel}"]`);
      if (x) x.onclick = ev => { ev.stopPropagation(); removeEventListener('pointerdown', off, true); m.remove(); fn(b.id); };
    }
    const del = m.querySelector('[data-m="del"]');
    if (del) del.onclick = async ev => {
      ev.stopPropagation(); removeEventListener('pointerdown', off, true);
      const cards = $$(`.card[data-id="${b.id}"]`, el.shelves);
      await Promise.all(cards.map(c => c.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(14px) scale(.6) rotate(-6deg)', opacity: 0 }], { duration: 240, easing: EASE.exit, fill: 'forwards' }).finished));
      const at = books.indexOf(b);
      books = books.filter(x => x.id !== b.id); saveLib();
      render(false);
      haptic('warn');
      // the file, the place and the notes go only once Undo has passed
      const forget = setTimeout(() => {
        if (get(b.id)) return;
        Store.delFile(b.id); Store.delFile(b.id + ':cover'); Store.del('pos.' + b.id); Store.del('hl.' + b.id); Store.del('notes.' + b.id); Favs.set(b.id, false);
        buffers.delete(b.id);
      }, 7000);
      toast(`Removed “${b.title}”`, 6000, { label: 'Undo', fn: () => { clearTimeout(forget); if (!get(b.id)) books.splice(at, 0, b); saveLib(); render(false); } });
    };
  }

  // ---------- adding books ----------
  // Used by imports and by Discover downloads. Returns the book's entry.
  // opts.bulk: one of many, so don't hold its file in memory or redraw for it.
  async function addBuffer(buf, opts = {}) {
    const { meta, cover } = await loadMeta(buf, 'file', opts.name);
    if (opts.title && !meta.title) meta.title = opts.title;
    if (opts.sourceId) meta.sourceId = opts.sourceId;
    const exists = get(meta.id);
    if (exists) {
      // listed but its file never made it to disk: keep this copy
      if (exists.source === 'file' && !buffers.has(meta.id) && !await Store.getFile(meta.id)) await Store.keepFile(meta.id, buf);
      if (!opts.quiet) toast('That book is already on your shelf');
      return exists;
    }
    meta.added = Date.now();
    await Store.keepFile(meta.id, buf);
    if (!opts.bulk) buffers.set(meta.id, buf);
    books.unshift(meta);
    if (cover) await Store.putFile(meta.id + ':cover', cover);
    saveLib();
    if (opts.bulk) return meta;
    render(false);
    landOnShelf(meta, opts.from);
    haptic('confirm');
    if (!opts.quiet) toast(`Added “${meta.title}”`, 3200, opts.offerOpen ? { label: 'Read', fn: () => openBook(meta.id) } : undefined);
    return meta;
  }
  // The new book drops onto the shelf and lands with a squash and a warm glow
  function landOnShelf(meta, from) {
    if (Settings.reduce()) return;
    const card = $(`.shelf[data-shelf=all] .card[data-id="${meta.id}"]`, el.shelves);
    if (!card || !el.lib.classList.contains('on')) { App.pulseTab('library'); return; }
    const rack = card.parentElement;
    rack.scrollTo({ left: 0, behavior: 'smooth' });
    const r = card.getBoundingClientRect();
    const dx = from ? (from.left + from.width / 2) - (r.left + r.width / 2) : 0;
    const dy = from ? (from.top + from.height / 2) - (r.top + r.height / 2) : -Math.min(r.top + r.height, 420);
    card.animate([{ transform: `translate(${dx}px,${dy}px) rotate(-10deg) scale(${from ? .7 : 1.12})`, opacity: from ? 1 : 0 },
      { transform: 'translate(0,6px) rotate(1deg) scale(1)', opacity: 1, offset: .78 }, { transform: 'none', opacity: 1 }],
    { duration: 640, easing: EASE.emph });
    const tilt = $('.tilt', card);
    tilt && tilt.animate([{ transform: 'scale(1)' }, { transform: 'scale(1)', offset: .74 }, { transform: 'scale(1.07,.9)', offset: .84 }, { transform: 'scale(1)' }], { duration: 820, easing: 'ease-out' });
    $('.cover', card)?.animate([{ boxShadow: '0 0 0 0 rgba(255,179,92,0)' }, { boxShadow: '0 0 0 3px rgba(255,179,92,.8), 0 0 40px rgba(255,179,92,.6)', offset: .8 }, { boxShadow: '0 0 0 0 rgba(255,179,92,0)' }], { duration: 1200 });
    // the ledge under the shelf glows as the book lands
    $('.shelf[data-shelf=all] .ledge', el.shelves)?.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.8)', offset: .8 }, { filter: 'brightness(1)' }], { duration: 1000 });
  }

  // ---------- open & close with a book-opening transition ----------
  let opening = false;
  async function openBook(id, fromCard, mark) {
    if (opening) return; opening = true;
    Catalog.close(); // a book's Discover sheet mustn't stay open underneath
    const b = get(id);
    if (!b) { opening = false; toast('That book isn’t on your shelf any more'); return; }
    try {
      const buf = buffers.get(id) || await Store.getFile(id);
      if (!buf) { toast('This book’s file is no longer stored on this device'); opening = false; return; }
      // hold one book in memory, not every one opened this session (samples have no other copy)
      for (const k of buffers.keys()) if (k !== id && get(k)?.source !== 'sample') buffers.delete(k);
      buffers.set(id, buf);
      const onLib = el.lib.classList.contains('on');
      const src = onLib ? ((fromCard && $('.cover', fromCard)) || $(`.hero-cover[data-id="${id}"] .cover`, el.hero) || $(`.card[data-id="${id}"] .cover`, el.shelves)) : null;
      const bookP = Formats.open(buf, b.name);
      $('#reader').hidden = false; Reader.prepare();
      const target = Reader.pageRect();
      $('#reader').hidden = true;
      const fly = src && !Settings.reduce() ? flyOpen(src, target) : null;
      let bk;
      try { bk = await bookP; } catch (e) { if (fly) fly.cancel(); throw e; }
      if (fly) await fly.half;
      App.dim(true);
      await Reader.open(b, bk, closeBook);
      if (mark) Reader.goToMark(mark);
      App.pushBack('reader', () => Reader.close());
      $('#reader').classList.add('enter');
      if (fly) await fly.done;
      setTimeout(() => $('#reader').classList.remove('enter'), 50);
    } catch (err) {
      console.error(err); toast(err.userMessage || 'Could not open this book', 3600);
      App.dim(false); $('#reader').hidden = true; document.body.classList.remove('reading');
    }
    opening = false;
  }

  // Each part is laid out once and only transformed: the page at its full size,
  // the cover at its shelf size, so neither is re-laid out while it flies.
  function flyEl(src, r, page) {
    const t = Settings.theme();
    const o = document.createElement('div');
    o.className = 'fly';
    o.style.setProperty('--fp', t.page); o.style.setProperty('--fi', t.ink);
    o.innerHTML = `<div class="fly-page"><i></i><i></i><i></i><i></i></div><div class="fly-cover">${src.outerHTML}</div>`;
    const box = (n, b) => Object.assign(n.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
    const sheet = o.querySelector('.fly-page'), cover = o.querySelector('.fly-cover');
    box(sheet, page); box(cover, r);
    document.body.appendChild(o);
    const sx = page.width / r.width, sy = page.height / r.height;
    // the cover's transform: flat on the shelf (k = 0) or over the page (k = 1), turned by deg
    const coverAt = (k, deg) => `translate(${(page.left - r.left) * k}px,${(page.top + page.height / 2 - r.top - r.height / 2) * k}px) perspective(1600px) rotateY(${deg}deg) scale(${1 + (sx - 1) * k},${1 + (sy - 1) * k})`;
    const small = `translate(${r.left - page.left}px,${r.top - page.top}px) scale(${1 / sx},${1 / sy})`;
    // the page's transform at the same k, so the two stay together
    const sheetAt = k => `translate(${(r.left - page.left) * (1 - k)}px,${(r.top - page.top) * (1 - k)}px) scale(${1 / sx + (1 - 1 / sx) * k},${1 / sy + (1 - 1 / sy) * k})`;
    return { o, sheet, cover, coverAt, sheetAt, small };
  }
  // The cover lifts off the shelf, grows into the page and swings open on its spine.
  function flyOpen(src, target) {
    const r = src.getBoundingClientRect();
    const f = flyEl(src, r, target), o = f.o;
    src.style.visibility = 'hidden';
    const T = 700, opts = { duration: T, fill: 'both' };
    // [time, how far to the page, cover angle, easing to the next pose]
    const poses = [[0, 0, 0, 'ease-out'], [.17, -.025, 3, 'cubic-bezier(.6,0,.7,.6)'], [.5, .55, -12, 'cubic-bezier(.2,.5,.5,1)'], [.76, 1.012, -80, 'ease-out'], [1, 1, -108]];
    const move = f.sheet.animate(poses.map(([offset, k, , easing = 'linear']) => ({ offset, easing, transform: f.sheetAt(k) })), opts);
    const cv = f.cover.animate(poses.map(([offset, k, deg, easing = 'linear']) => ({ offset, easing, transform: f.coverAt(k, deg) })), opts);
    const half = new Promise(res => setTimeout(res, T * .78));
    let cancelled = false;
    const done = (async () => {
      try { await Promise.all([move.finished, cv.finished]); } catch {}
      if (!cancelled) await o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.catch(() => {});
      o.remove(); src.style.visibility = '';
    })();
    return { half, done, cancel() { cancelled = true; move.cancel(); cv.cancel(); } };
  }

  async function closeBook(ent) {
    App.popBack('reader');
    App.dim(false);
    render(false);
    if (Settings.reduce()) { $('#reader').hidden = true; return; }
    const src = el.lib.classList.contains('on') ? ($(`.hero-cover[data-id="${ent.id}"] .cover`, el.hero) || $(`.card[data-id="${ent.id}"] .cover`, el.shelves)) : null;
    if (!src) { $('#reader').hidden = true; return; }
    const from = Reader.pageRect(), r = src.getBoundingClientRect();
    const f = flyEl(src, r, from);
    src.style.visibility = 'hidden';
    $('#reader').hidden = true;
    const opts = { duration: 520, easing: EASE.emph, fill: 'both' };
    const a = f.sheet.animate([{ transform: 'none' }, { transform: f.small }], opts);
    const c = f.cover.animate([
      { transform: f.coverAt(1, -108) }, { transform: f.coverAt(.45, -40), offset: .45 }, { transform: f.coverAt(.12, 0), offset: .75 }, { transform: f.coverAt(0, 0) },
    ], opts);
    await Promise.all([a.finished, c.finished]).catch(() => {});
    src.style.visibility = ''; f.o.remove();
    src.animate([{ scale: '1 1' }, { scale: '1.09 .9', offset: .22 }, { scale: '.95 1.06', offset: .52 }, { scale: '1.02 .985', offset: .76 }, { scale: '1 1' }], { duration: 520, easing: 'ease-out' });
  }

  return {
    init, render, openBook, addBuffer, get, coverHTML,
    lookup: id => { const b = get(id); return b ? { title: b.title, author: b.author, coverURL: b.coverURL, color: b.color } : null; },
    hasSource: sid => books.some(b => b.sourceId === sid),
    bySource: sid => books.find(b => b.sourceId === sid) || null,
    fileOf: async id => buffers.get(id) || await Store.getFile(id),
    openSource: sid => { const b = books.find(x => x.sourceId === sid); if (b) openBook(b.id); },
    importClick: () => Importer.open(),
    count: () => books.length,
    refresh: () => render(false),
  };
})();
