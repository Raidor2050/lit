// Lit: bookmarks. Each bookmark is a ribbon with a name, colour, mark and
// note, saved per book by chapter and position. The Bookmarks tab lists them
// grouped by book; the reader drops a ribbon onto the page.
'use strict';

// Modal bottom sheets (side sheets in phone landscape) with drag-to-dismiss.
const MSheet = (() => {
  let open = null, back = null;
  const scrim = () => $('#mscrim');
  function show(el) {
    if (open && open !== el) hide(open, true);
    open = el; back = document.activeElement;
    el._out?.cancel(); el._out = null; // reopened while it was still sliding away
    el.hidden = false; scrim().classList.add('on');
    const side = matchMedia('(orientation:landscape) and (max-height:520px)').matches;
    springAnim(el, [{ transform: side ? 'translateX(100%)' : 'translateY(100%)' }, { transform: 'none' }], 'std');
    scrim().onclick = () => hide(el);
    requestAnimationFrame(() => { const f = el.querySelector('input,textarea,button:not(.grab)'); f && f.focus({ preventScroll: true }); });
  }
  function hide(el = open, instant) {
    if (!el || el.hidden) return false;
    if (open === el) open = null;
    scrim().classList.remove('on');
    const done = () => { el.hidden = true; el.style.transform = ''; };
    if (instant || Settings.reduce()) done();
    else {
      const side = matchMedia('(orientation:landscape) and (max-height:520px)').matches;
      const a = el.animate([{ transform: el.style.transform || 'none' }, { transform: side ? 'translateX(100%)' : 'translateY(100%)' }], { duration: 220, easing: EASE.exit });
      a.onfinish = done; el._out = a;
    }
    back && back.focus && back.focus({ preventScroll: true });
    return true;
  }
  function drag(el) {
    const grab = $('.grab', el); let sy = null, dy = 0;
    grab.addEventListener('pointerdown', e => { sy = e.clientY; dy = 0; grab.setPointerCapture(e.pointerId); });
    grab.addEventListener('pointermove', e => { if (sy == null) return; dy = Math.max(0, e.clientY - sy); el.style.transform = `translateY(${dy}px)`; });
    grab.addEventListener('pointerup', () => { if (sy == null) return; sy = null; if (dy > 80) hide(el); else springAnim(el, [{ transform: el.style.transform }, { transform: 'none' }], 'fling').onfinish = () => el.style.transform = ''; });
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.stopImmediatePropagation(); hide(open); } }, true);
  return { show, hide, drag, isOpen: () => !!open, close: () => hide(open) };
})();

const Bookmarks = (() => {
  // Colour pairs: bright for dark pages, deep for light pages
  const COLORS = [
    { id: 'amber', d: '#FFB35C', l: '#B8650F' }, { id: 'rose', d: '#FF8FB1', l: '#B3315F' },
    { id: 'sky', d: '#7CC4FF', l: '#1F6FB2' }, { id: 'mint', d: '#6FE0A7', l: '#1E8A55' },
    { id: 'violet', d: '#B9A3FF', l: '#6A4BC4' }, { id: 'coral', d: '#FF8F6B', l: '#B8452A' },
    { id: 'teal', d: '#5FD6D0', l: '#167D78' }, { id: 'snow', d: '#ECE8F1', l: '#4A4552' },
  ];
  const ICONS = ['ribbon', 'star', 'heart', 'bulb', 'quote', 'flag', 'pin', 'moon', 'check', 'edit'];
  const listeners = new Set();
  let lib = () => null; // (bookId) -> {title, author, coverURL, color}

  const key = id => 'bm.' + id;
  const index = () => Store.get('bm.books', []);
  function list(bookId) { return Store.get(key(bookId), []).sort((a, b) => a.ci - b.ci || a.frac - b.frac); }
  function save(bookId, arr) {
    Store.set(key(bookId), arr);
    const ix = index().filter(x => x !== bookId);
    if (arr.length) ix.unshift(bookId);
    Store.set('bm.books', ix);
    listeners.forEach(f => f(bookId));
  }
  const color = (id, dark = true) => { const c = COLORS.find(c => c.id === id) || COLORS[0]; return dark ? c.d : c.l; };
  const last = () => Store.get('bm.last', { color: 'amber', icon: 'ribbon' });

  function add(bookId, m) {
    const s = last();
    const mark = { id: Math.random().toString(36).slice(2, 10), name: '', color: s.color, icon: s.icon, note: '', at: Date.now(), ...m };
    save(bookId, [...list(bookId), mark]);
    return mark;
  }
  function update(bookId, id, patch) {
    const arr = list(bookId).map(m => m.id === id ? { ...m, ...patch } : m);
    save(bookId, arr);
    if (patch.color || patch.icon) Store.set('bm.last', { color: patch.color || last().color, icon: patch.icon || last().icon });
  }
  function remove(bookId, id, undoable = true) {
    const before = list(bookId), gone = before.find(m => m.id === id);
    save(bookId, before.filter(m => m.id !== id));
    if (gone && undoable) toast('Bookmark removed', 5000, { label: 'Undo', fn: () => { save(bookId, [...list(bookId), gone]); haptic('light'); } });
  }

  const ribHTML = (m, dark = true) => `<span class="bm-rib" style="--rc:${color(m.color, dark)}"><i>${m.icon && m.icon !== 'ribbon' ? icon(m.icon) : ''}</i></span>`;
  const when = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  // ---------- editor ----------
  let cur = null;
  function edit(bookId, mark, where, opts = {}) {
    const sh = $('#bmsheet');
    cur = { bookId, id: mark.id, color: mark.color, icon: mark.icon, opts };
    $('#bm-name').value = mark.name || '';
    $('#bm-note').value = mark.note || '';
    $('#bm-where').textContent = where || '';
    $('#bm-h').textContent = opts.isNew ? 'New bookmark' : 'Edit bookmark';
    $('#bm-colors').innerHTML = COLORS.map(c => `<button data-c="${c.id}" style="--sw:${c.d}" class="${c.id === mark.color ? 'on' : ''}" aria-label="${c.id}"></button>`).join('');
    $('#bm-icons').innerHTML = ICONS.map(i => `<button data-i="${i}" class="${i === mark.icon ? 'on' : ''}" aria-label="${i}">${icon(i)}</button>`).join('');
    paintPrev(false);
    MSheet.show(sh);
  }
  function paintPrev(bounce) {
    const p = $('#bm-prev');
    p.style.setProperty('--rc', color(cur.color));
    $('i', p).innerHTML = cur.icon && cur.icon !== 'ribbon' ? icon(cur.icon) : '';
    if (bounce) springAnim(p, [{ transform: 'translateY(-10px) scaleY(1.1)' }, { transform: 'none' }], 'ribbon');
  }
  function bindEditor() {
    const sh = $('#bmsheet');
    MSheet.drag(sh);
    $('#bm-colors').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; cur.color = b.dataset.c; $$('#bm-colors button').forEach(x => x.classList.toggle('on', x === b)); paintPrev(true); haptic('tick'); });
    $('#bm-icons').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; cur.icon = b.dataset.i; $$('#bm-icons button').forEach(x => x.classList.toggle('on', x === b)); paintPrev(true); haptic('tick'); });
    $('#bm-save').onclick = () => {
      update(cur.bookId, cur.id, { name: $('#bm-name').value.trim(), note: $('#bm-note').value.trim(), color: cur.color, icon: cur.icon });
      MSheet.hide(sh); haptic('confirm');
      cur.opts.onSave && cur.opts.onSave();
    };
    $('#bm-del').onclick = () => { MSheet.hide(sh); remove(cur.bookId, cur.id); cur.opts.onDelete && cur.opts.onDelete(); };
    $('#bm-name').addEventListener('keydown', e => { if (e.key === 'Enter') $('#bm-save').click(); });
  }

  // ---------- Bookmarks tab ----------
  let screenEl = null;
  function render(animate) {
    if (!screenEl) return;
    const ids = index().filter(id => list(id).length && lib(id)); // not for books that were removed
    if (!ids.length) {
      screenEl.innerHTML = `<div class="mk-empty">${ribHTML({ color: 'amber', icon: 'star' })}<b>No ribbons yet</b><p>While reading, tap the big bookmark button in the reader menu to mark a page. Give it a name, a colour and a note, and it will wait for you here.</p></div>`;
      return;
    }
    screenEl.innerHTML = ids.map(id => {
      const b = lib(id), marks = list(id);
      const cov = b.coverURL ? `<div class="cover" style="--c:${b.color || '#333'}"><img src="${b.coverURL}" alt=""></div>` : `<div class="cover gen" style="--h:${hashHue(b.title)}"></div>`;
      return `<section class="mk-book" data-book="${esc(id)}"><div class="mk-head">${cov}<div><b>${esc(b.title)}</b><small>${marks.length} ${marks.length === 1 ? 'bookmark' : 'bookmarks'}</small></div></div>
        <div class="mk-list">${marks.map((m, i) => `<div class="mk" data-id="${m.id}" style="--k:${i}" tabindex="0">${ribHTML(m)}<div class="mk-txt"><b>${esc(m.name || m.chapter || 'Bookmark')}</b><small>${esc(m.chapter || '')} · ${Math.round((m.progress || 0) * 100)}% · ${when(m.at)}</small>${m.note ? `<p>${esc(m.note)}</p>` : ''}${m.excerpt ? `<q>${esc(m.excerpt)}</q>` : ''}</div><button class="ib sm ed" aria-label="Edit bookmark">${icon('edit')}</button></div>`).join('')}</div></section>`;
    }).join('');
    if (animate && !Settings.reduce()) $$('.mk', screenEl).forEach((m, i) => m.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: SPRING.std.duration, delay: Math.min(i, 12) * 35, easing: SPRING.std.easing, fill: 'backwards' }));
  }
  function bindScreen() {
    screenEl.addEventListener('click', e => {
      const row = e.target.closest('.mk'); if (!row) return;
      const bookId = row.closest('.mk-book').dataset.book, m = list(bookId).find(x => x.id === row.dataset.id); if (!m) return;
      if (e.target.closest('.ed')) { edit(bookId, m, `${m.chapter || ''} · ${Math.round((m.progress || 0) * 100)}%`); return; }
      api.onOpen(bookId, m);
    });
    screenEl.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('mk')) e.target.click(); });
    // swipe a bookmark left to remove it
    let s = null;
    screenEl.addEventListener('pointerdown', e => { const row = e.target.closest('.mk'); if (!row || e.target.closest('.ed')) return; s = { row, x: e.clientX, y: e.clientY, dx: 0, on: false }; });
    screenEl.addEventListener('pointermove', e => {
      if (!s) return; s.dx = e.clientX - s.x;
      if (!s.on && Math.abs(s.dx) > 12 && Math.abs(s.dx) > Math.abs(e.clientY - s.y) * 1.3) { s.on = true; s.row.setPointerCapture(e.pointerId); }
      if (s.on) { const d = Math.min(0, s.dx); s.row.style.transform = `translateX(${d}px)`; s.row.style.opacity = 1 + d / 400; }
    });
    const end = () => {
      if (!s) return; const { row, dx, on } = s; s = null; if (!on) return;
      row.addEventListener('click', ev => ev.stopPropagation(), { once: true, capture: true });
      if (dx < -110) {
        const bookId = row.closest('.mk-book').dataset.book;
        row.animate([{ transform: row.style.transform, opacity: row.style.opacity }, { transform: 'translateX(-110%)', opacity: 0 }], { duration: 200, easing: EASE.exit }).onfinish = () => remove(bookId, row.dataset.id);
        haptic('light');
      } else springAnim(row, [{ transform: row.style.transform, opacity: row.style.opacity }, { transform: 'none', opacity: 1 }], 'fling').onfinish = () => { row.style.transform = ''; row.style.opacity = ''; };
    };
    screenEl.addEventListener('pointerup', end); screenEl.addEventListener('pointercancel', end);
  }

  const api = {
    COLORS, ICONS, list, add, update, remove, color, edit, ribHTML,
    onChange: f => listeners.add(f),
    init({ libLookup }) { lib = libLookup; bindEditor(); screenEl = $('#marks-list'); bindScreen(); listeners.add(() => render(false)); render(false); },
    render,
    onOpen: () => {},
  };
  return api;
})();
