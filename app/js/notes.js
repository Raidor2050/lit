// Lit — sticky notes. A note is pinned to a page: it can be dragged anywhere on
// it, written on, recoloured and peeled off. Saved per book by chapter and
// position, so it stays with the same words when the text size changes.
'use strict';

const Notes = (() => {
  const COLOURS = ['#FFE27A', '#FFB6C8', '#B6E3FF', '#C4EFB0'];
  let here = () => null; // () -> {book, ci, p, n, chapter, progress, scroll}
  let layer, card, area, dots, cur = null;

  const key = id => 'notes.' + id;
  const list = id => Store.get(key(id), []);
  function save(id, arr) { Store.set(key(id), arr); document.dispatchEvent(new CustomEvent('lit:notes', { detail: id })); }
  const patch = (id, noteId, data) => save(id, list(id).map(n => n.id === noteId ? { ...n, ...data } : n));
  const onPage = (note, h) => note.ci === h.ci && Math.floor(note.frac * h.n + 1e-6) === h.p;
  // a steady small tilt for each note, so they look stuck on by hand
  const tilt = id => (parseInt(id.slice(0, 2), 36) % 70) / 10 - 3.5;

  function paint(dropped) {
    if (!layer) return;
    const h = here();
    const notes = h && !h.scroll ? list(h.book).filter(n => onPage(n, h)) : [];
    layer.replaceChildren(...notes.map(n => {
      const b = document.createElement('button');
      b.className = 'sticky'; b.dataset.id = n.id;
      b.style.cssText = `left:${n.x * 100}%;top:${n.y * 100}%;--nc:${n.color};--tilt:${tilt(n.id)}deg`;
      b.setAttribute('aria-label', 'Sticky note: ' + (n.text || 'empty'));
      const t = document.createElement('span'); t.textContent = n.text || '';
      b.appendChild(t);
      if (n.id === dropped && !Settings.reduce()) b.classList.add('drop');
      return b;
    }));
  }

  function add(opts = {}) {
    const h = here(); if (!h) return;
    if (h.scroll) { toast('Sticky notes go on pages. Switch to Curl, Slide or Flip to add one.'); return; }
    const count = list(h.book).filter(n => onPage(n, h)).length;
    const note = {
      id: Math.random().toString(36).slice(2, 10), ci: h.ci, frac: h.p / h.n, chapter: h.chapter, progress: h.progress,
      x: clamp(opts.x ?? .72 - (count % 3) * .16, .03, .8), y: clamp(opts.y ?? .16 + (count % 4) * .15, .04, .84),
      color: Store.get('notes.colour', COLOURS[0]), text: '', quote: opts.quote || '', at: Date.now(),
    };
    save(h.book, [...list(h.book), note]);
    paint(note.id); haptic('confirm');
    setTimeout(() => open(h.book, note.id), Settings.reduce() ? 0 : 320);
  }

  function open(bookId, noteId) {
    const note = list(bookId).find(n => n.id === noteId); if (!note) return;
    cur = { book: bookId, id: noteId };
    card.style.setProperty('--nc', note.color);
    area.value = note.text;
    card.querySelector('.note-where').textContent = `${note.chapter || ''} · ${Math.round((note.progress || 0) * 100)}%`;
    const q = card.querySelector('.note-quote'); q.textContent = note.quote || ''; q.hidden = !note.quote;
    for (const d of dots.children) d.classList.toggle('on', d.dataset.c === note.color);
    card.classList.add('on');
    area.focus({ preventScroll: true });
  }
  function close() {
    if (!cur) return false;
    const { book, id } = cur; cur = null;
    card.classList.remove('on'); area.blur();
    const note = list(book).find(n => n.id === id);
    if (note && !note.text.trim() && !note.quote) save(book, list(book).filter(n => n.id !== id));
    paint();
    return true;
  }
  function remove(bookId, noteId, undoable = true) {
    const gone = list(bookId).find(n => n.id === noteId); if (!gone) return;
    const done = () => { save(bookId, list(bookId).filter(n => n.id !== noteId)); paint(); };
    const el = layer.querySelector(`[data-id="${noteId}"]`);
    if (el && !Settings.reduce()) el.animate([{ rotate: '0deg', translate: '0 0', opacity: 1 }, { rotate: '24deg', translate: '30px -12px', opacity: 1, offset: .35 }, { rotate: '60deg', translate: '60px 140px', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.5,0,.8,.6)' }).onfinish = done;
    else done();
    if (undoable && (gone.text || gone.quote)) toast('Note removed', 5000, { label: 'Undo', fn: () => { save(bookId, [...list(bookId), gone]); paint(gone.id); } });
    haptic('light');
  }

  function makeCard() {
    card = document.createElement('div');
    card.className = 'note-card';
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Sticky note');
    card.innerHTML = `<div class="note-top"><small class="note-where"></small><button class="ib sm" data-n="del" aria-label="Remove this note">${icon('trash')}</button></div>
      <q class="note-quote" hidden></q>
      <textarea rows="6" maxlength="600" placeholder="Write on the note…" aria-label="Note text"></textarea>
      <div class="note-foot"><div class="note-dots">${COLOURS.map(c => `<button data-c="${c}" style="--sw:${c}" aria-label="Note colour"></button>`).join('')}</div><button class="note-done" data-n="done">Done</button></div>`;
    $('#reader').appendChild(card);
    // a tap anywhere else puts the note back on the page, and does nothing more
    $('#reader').addEventListener('pointerdown', e => {
      if (!cur || card.contains(e.target)) return;
      e.preventDefault(); e.stopImmediatePropagation(); close();
      // the click that follows must not reach the link or button underneath
      const eat = c => { c.preventDefault(); c.stopImmediatePropagation(); };
      addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', eat, true), 600);
    }, true);
    area = card.querySelector('textarea'); dots = card.querySelector('.note-dots');
    area.addEventListener('input', () => cur && patch(cur.book, cur.id, { text: area.value }));
    card.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter' && (e.ctrlKey || e.metaKey)) close(); });
    card.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !cur) return;
      if (b.dataset.c) {
        patch(cur.book, cur.id, { color: b.dataset.c }); Store.set('notes.colour', b.dataset.c);
        card.style.setProperty('--nc', b.dataset.c);
        for (const d of dots.children) d.classList.toggle('on', d === b);
        haptic('tick');
      } else if (b.dataset.n === 'del') { const { book, id } = cur; close(); remove(book, id); }
      else close();
    });
  }

  // drag a note about the page; a tap opens it
  function bindLayer() {
    let d = null;
    layer.addEventListener('pointerdown', e => {
      const b = e.target.closest('.sticky'); if (!b) return;
      e.stopPropagation(); e.preventDefault();
      const r = layer.getBoundingClientRect();
      d = { b, id: e.pointerId, r, x: e.clientX, y: e.clientY, left: b.offsetLeft, top: b.offsetTop, moved: false };
      b.setPointerCapture(e.pointerId);
    });
    layer.addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.id) return;
      const k = d.r.width / layer.offsetWidth; // the page may be zoomed
      const dx = (e.clientX - d.x) / k, dy = (e.clientY - d.y) / k;
      if (!d.moved && Math.hypot(dx, dy) < 6) return;
      d.moved = true; d.b.classList.add('held');
      d.nx = clamp((d.left + dx) / layer.offsetWidth, 0, 1 - d.b.offsetWidth / layer.offsetWidth);
      d.ny = clamp((d.top + dy) / layer.offsetHeight, 0, 1 - d.b.offsetHeight / layer.offsetHeight);
      d.b.style.left = d.nx * 100 + '%'; d.b.style.top = d.ny * 100 + '%';
    });
    const end = e => {
      if (!d || e.pointerId !== d.id) return;
      const g = d; d = null; const h = here(); if (!h) return;
      g.b.classList.remove('held');
      if (g.moved) { patch(h.book, g.b.dataset.id, { x: g.nx, y: g.ny }); haptic('tick'); }
      else if (e.type === 'pointerup') open(h.book, g.b.dataset.id);
    };
    layer.addEventListener('pointerup', end);
    layer.addEventListener('pointercancel', end);
    // a screen reader or switch "click" arrives with no pointer behind it
    layer.addEventListener('click', e => { const b = e.target.closest('.sticky'), h = here(); if (b && h && !e.detail) open(h.book, b.dataset.id); });
    layer.addEventListener('keydown', e => { const b = e.target.closest('.sticky'), h = here(); if (b && h && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); open(h.book, b.dataset.id); } });
  }

  function init(getHere) {
    here = getHere;
    layer = document.createElement('div');
    layer.className = 'notes-layer';
    $('#book').appendChild(layer);
    makeCard();
    bindLayer();
  }

  return { init, paint, add, open, close, remove, list, isOpen: () => !!cur };
})();
