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

  async function loadMeta(buf, source, name) {
    const b = await Formats.open(buf, name);
    let coverURL = null, color = null;
    if (b.cover) { coverURL = URL.createObjectURL(b.cover); color = await dominantColor(b.cover); }
    const meta = { id: b.id, title: b.title || Formats.titleFromName(name || ''), author: b.author || '', source, name: name || '', format: b.format || 'epub', coverURL, color, chapters: b.spine.length };
    const cover = b.cover;
    b.destroy && b.destroy();
    return { meta, cover };
  }

  async function init() {
    Object.assign(el, { lib: $('#library'), hero: $('#hero'), shelves: $('#shelves'), file: $('#file'), drop: $('#dropzone') });
    // Android's file picker greys out types it doesn't know, so only filter on desktop
    if (!/Android/i.test(navigator.userAgent)) el.file.accept = Formats.accept;
    let samples = [];
    try { samples = await sampleBuffers(); } catch (e) { console.error(e); }
    const res = await Promise.allSettled(samples.map(async ({ buf, path }) => { const { meta } = await loadMeta(buf, 'sample', path + '.epub'); buffers.set(meta.id, buf); return meta; }));
    books = res.filter(r => r.status === 'fulfilled').map(r => r.value);
    const mine = [];
    for (const s of Store.get('lib', [])) {
      if (books.some(b => b.id === s.id)) continue;
      const cover = await Store.getFile(s.id + ':cover');
      mine.push({ ...s, coverURL: cover ? URL.createObjectURL(cover) : null });
    }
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
  const cardHTML = (b, i) => `<article class="card" data-id="${b.id}" style="--i:${i}" tabindex="0" aria-label="${esc(b.title)}">
      <div class="tilt">${coverHTML(b)}<svg class="ring" viewBox="0 0 36 36" style="--p:${progress(b.id)}"><circle r="15" cx="18" cy="18"/><circle class="v" r="15" cx="18" cy="18"/></svg></div>
      <h3>${esc(b.title)}</h3><p>${esc(b.author)}</p></article>`;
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
          <div class="hero-actions"><button class="btn primary" data-open="${hero.id}">${ps ? 'Resume' : 'Open book'}</button></div>
        </div>`;
    } else el.hero.innerHTML = '';
    const reading = books.filter(b => { const p = progress(b.id); return p > 0 && p < .98; });
    const done = books.filter(b => progress(b.id) >= .98);
    const shelf = (key, title, list, withAdd) => (list.length || withAdd) ? `<section class="shelf" data-shelf="${key}"><h3>${title} <small>${list.length}</small></h3><div class="rack">${withAdd ? addTile() : ''}${list.map(cardHTML).join('')}</div><div class="ledge"></div></section>` : '';
    el.shelves.innerHTML = shelf('reading', 'Reading now', reading) + shelf('all', 'Your books', books, true) + shelf('done', 'Finished', done);
    if (!Settings.reduce()) {
      $$('.rack', el.shelves).forEach((r, ri) => [...r.children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(26px) rotate(-2deg)' }, { opacity: 1, transform: 'none' }],
        { duration: SPRING.fling.duration, delay: (first ? 160 : 0) + ri * 90 + Math.min(i, 8) * 45, easing: SPRING.fling.easing, fill: 'backwards' })));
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
      if (e.target.closest('[data-add]')) return el.file.click();
      const o = e.target.closest('[data-open]'); if (o) return openBook(o.dataset.open);
      const h = e.target.closest('.hero-cover'); if (h) return openBook(h.dataset.id);
      const c = e.target.closest('.card[data-id]'); if (c) return openBook(c.dataset.id, c);
    });
    el.lib.addEventListener('keydown', e => { const c = e.target.closest('.card[data-id]'); if (c && e.key === 'Enter') openBook(c.dataset.id, c); });
    // long-press (touch) or right-click (mouse) offers removal for books you added
    let lp = 0, sx = 0, sy = 0;
    el.lib.addEventListener('pointerdown', e => {
      const c = e.target.closest('.card[data-id]'); if (!c) return;
      sx = e.clientX; sy = e.clientY; clearTimeout(lp);
      lp = setTimeout(() => { const b = get(c.dataset.id); if (b && b.source === 'file' && !$('.menu', c)) { haptic('light'); askRemove(b, c); } }, 550);
    });
    el.lib.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 10) clearTimeout(lp); });
    for (const t of ['pointerup', 'pointercancel']) el.lib.addEventListener(t, () => clearTimeout(lp));
    el.lib.addEventListener('scroll', () => clearTimeout(lp), true);
    el.lib.addEventListener('contextmenu', e => { const c = e.target.closest('.card[data-id]'); if (!c) return; e.preventDefault(); const b = get(c.dataset.id); if (b && b.source === 'file' && !$('.menu', c)) askRemove(b, c); });
    $('#addBtn').onclick = () => el.file.click();
    el.file.onchange = () => { const fs = [...el.file.files]; el.file.value = ''; importQueue(fs); };
    let depth = 0;
    addEventListener('dragenter', e => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; depth++; el.drop.classList.add('on'); });
    addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; el.drop.classList.remove('on'); } });
    addEventListener('dragover', e => e.preventDefault());
    addEventListener('drop', e => { e.preventDefault(); depth = 0; el.drop.classList.remove('on'); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) { App.go('library'); importQueue(fs); } });
  }

  function askRemove(b, card) {
    const m = document.createElement('div');
    m.className = 'menu';
    m.innerHTML = `<button class="danger">${icon('trash')} Remove from shelf</button>`;
    card.appendChild(m);
    springAnim(m, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], 'pop');
    const off = ev => { if (!m.contains(ev.target)) { m.remove(); removeEventListener('pointerdown', off, true); } };
    setTimeout(() => addEventListener('pointerdown', off, true), 0);
    m.querySelector('button').onclick = async ev => {
      ev.stopPropagation(); removeEventListener('pointerdown', off, true);
      const cards = $$(`.card[data-id="${b.id}"]`, el.shelves);
      await Promise.all(cards.map(c => c.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(14px) scale(.6) rotate(-6deg)', opacity: 0 }], { duration: 240, easing: EASE.exit, fill: 'forwards' }).finished));
      books = books.filter(x => x.id !== b.id); saveLib();
      Store.delFile(b.id); Store.delFile(b.id + ':cover'); Store.del('pos.' + b.id); Store.del('hl.' + b.id);
      buffers.delete(b.id);
      render(false);
      haptic('warn');
      toast(`Removed “${b.title}”`);
    };
  }

  // ---------- adding books ----------
  async function importQueue(files) {
    for (const f of files) { await importFile(f); await sleep(140); }
  }
  async function importFile(f) {
    if (!Formats.isSupportedName(f.name)) { toast(`“${f.name}” isn’t a format Lit reads yet. Try EPUB, PDF, MOBI, AZW3, FB2, CBZ or TXT.`, 4200); return null; }
    try {
      const buf = await f.arrayBuffer();
      return await addBuffer(buf, { name: f.name });
    } catch (err) { console.error(err); toast(err.userMessage || `“${f.name}” couldn’t be opened as a book`, 4200); return null; }
  }
  // Used by imports and by Discover downloads. Returns the book's entry.
  async function addBuffer(buf, opts = {}) {
    const { meta, cover } = await loadMeta(buf, 'file', opts.name);
    if (opts.title && !meta.title) meta.title = opts.title;
    if (opts.sourceId) meta.sourceId = opts.sourceId;
    const exists = get(meta.id);
    if (exists) { toast('That book is already on your shelf'); return exists; }
    meta.added = Date.now();
    buffers.set(meta.id, buf);
    books.unshift(meta);
    await Store.putFile(meta.id, buf);
    if (cover) await Store.putFile(meta.id + ':cover', cover);
    saveLib();
    render(false);
    landOnShelf(meta, opts.from);
    haptic('confirm');
    if (!opts.quiet) toast(`Added “${meta.title}”`, 3200, opts.offerOpen ? { label: 'Read', fn: () => { App.go('library'); openBook(meta.id); } } : undefined);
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
    const b = get(id);
    if (!b) { opening = false; toast('That book isn’t on your shelf any more'); return; }
    try {
      const buf = buffers.get(id) || await Store.getFile(id);
      if (!buf) { toast('This book’s file is no longer stored on this device'); opening = false; return; }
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

  function flyEl(src, r) {
    const t = Settings.theme();
    const o = document.createElement('div');
    o.className = 'fly';
    o.style.setProperty('--fp', t.page); o.style.setProperty('--fi', t.ink);
    o.innerHTML = `<div class="fly-page"><i></i><i></i><i></i><i></i></div><div class="fly-cover">${src.outerHTML}</div>`;
    Object.assign(o.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.appendChild(o);
    return o;
  }
  // The cover lifts off the shelf, grows into the page and swings open on its spine.
  function flyOpen(src, target) {
    const r = src.getBoundingClientRect();
    const o = flyEl(src, r);
    src.style.visibility = 'hidden';
    const T = DUR.hero;
    const move = o.animate([
      { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: '6px' },
      { left: target.left + 'px', top: target.top + 'px', width: target.width + 'px', height: target.height + 'px', borderRadius: '0px' },
    ], { duration: T, easing: EASE.emph, fill: 'forwards' });
    const cv = o.querySelector('.fly-cover').animate([
      { transform: 'perspective(1600px) rotateY(0deg)' }, { transform: 'perspective(1600px) rotateY(0deg)', offset: .25 }, { transform: 'perspective(1600px) rotateY(-108deg)' },
    ], { duration: T, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
    const half = new Promise(res => setTimeout(res, T * .8));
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
    const o = flyEl(src, from);
    $('.fly-cover', o).style.transform = 'perspective(1600px) rotateY(-108deg)';
    src.style.visibility = 'hidden';
    $('#reader').hidden = true;
    const T = 520;
    const a = o.animate([
      { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' },
      { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' },
    ], { duration: T, easing: EASE.emph, fill: 'forwards' });
    $('.fly-cover', o).animate([{ transform: 'perspective(1600px) rotateY(-108deg)' }, { transform: 'perspective(1600px) rotateY(0deg)', offset: .7 }, { transform: 'perspective(1600px) rotateY(0deg)' }], { duration: T, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    await a.finished.catch(() => {});
    src.style.visibility = ''; o.remove();
  }

  return {
    init, render, openBook, addBuffer, get, coverHTML,
    lookup: id => { const b = get(id); return b ? { title: b.title, author: b.author, coverURL: b.coverURL, color: b.color } : null; },
    hasSource: sid => books.some(b => b.sourceId === sid),
    openSource: sid => { const b = books.find(x => x.sourceId === sid); if (b) { App.go('library'); openBook(b.id); } },
    importClick: () => el.file.click(),
  };
})();
