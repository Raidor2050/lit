// Lit: Insights. Key ideas from famous books as an animated card deck.
// Public: Insights.mount(el), Insights.open(bookId, index?), Insights.close(),
// hook Insights.onFindBook({title, author, gutenbergId}).
// Uses $, $$, esc, haptic, toast, Settings, Store from util.js / store.js and
// INSIGHTS from insights-data.js and INSIGHT_COVERS from insights-more.js.
// Cover art is loaded from Open Library; the generated cover stays underneath
// for titles without art and when offline. Animates only transform and opacity.
'use strict';

const Insights = (() => {
  const BOOKS = typeof INSIGHTS !== 'undefined' ? INSIGHTS : [];
  const CATS = ['All', ...new Set(BOOKS.map(b => b.category)), 'Saved'];
  const INDEX = new Map(BOOKS.map(b => [b.id, b]));
  const byId = id => INDEX.get(id);
  const ART = typeof INSIGHT_COVERS !== 'undefined' ? INSIGHT_COVERS : {};
  const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const PAGE = 48; // tiles added to the grid at a time
  const reduce = () => {
    try { if (typeof Settings !== 'undefined' && Settings.reduce()) return true; } catch {}
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  };
  const buzz = ms => { try { typeof haptic === 'function' && haptic(ms); } catch {} };
  const say = msg => { try { if (document.getElementById('toast') && typeof toast === 'function') toast(msg); } catch {} };

  const P = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    prev: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    flip: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
    ribbon: '<path d="M7 3h10v18l-5-4-5 4z"/>',
    ribbonOn: '<path d="M7 3h10v18l-5-4-5 4z" fill="currentColor"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    redo: '<path d="M4 12a8 8 0 1 0 2.3-5.6L4 9"/><path d="M4 4v5h5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  };
  const ic = (n, cls = '') => `<svg class="ins-ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

  // ---------- storage ----------
  const getPos = () => Store.get('ins.pos', {});
  const setPos = (id, i) => { const p = getPos(); p[id] = i; Store.set('ins.pos', p); };
  const getSaved = () => Store.get('ins.saved', []).filter(s => byId(s.b) && byId(s.b).cards[s.i]);
  const isSaved = (b, i) => getSaved().some(s => s.b === b && s.i === i);
  function setSaved(b, i, on) {
    let s = getSaved().filter(x => !(x.b === b && x.i === i));
    if (on) s.unshift({ b, i, at: Date.now() });
    Store.set('ins.saved', s);
    updateSavedCount();
  }

  // ---------- colour ----------
  function mix(hex, to, f) {
    const n = parseInt(String(hex).replace('#', ''), 16) || 0x888888;
    const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => Math.round(v + (to - v) * f));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  const yearTxt = y => (y < 0 ? `c. ${-y} BC` : y < 400 ? `c. AD ${y}` : String(y));

  function artHTML(b, size = 'M') {
    const c = ART[b.id];
    return c ? `<img class="ins-cv-art" src="https://covers.openlibrary.org/b/id/${c}-${size}.jpg?default=false" alt="" loading="lazy" decoding="async" draggable="false" referrerpolicy="no-referrer">` : '';
  }
  // Art fades in when it arrives; a missing one leaves the generated cover.
  function watchArt(el) {
    el.addEventListener('load', e => { if (e.target.classList.contains('ins-cv-art')) e.target.classList.add('ok'); }, true);
    el.addEventListener('error', e => { if (e.target.classList.contains('ins-cv-art')) e.target.remove(); }, true);
  }

  function coverHTML(b) {
    const ang = 140 + (typeof hashHue === 'function' ? hashHue(b.id) % 50 : 20);
    return `<div class="ins-cover" style="--c:${esc(b.color)};--c1:${mix(b.color, 255, .18)};--c2:${mix(b.color, 0, .55)};--ang:${ang}deg" aria-hidden="true">
      <i class="ins-cv-orb"></i><i class="ins-cv-orb b"></i>
      <span class="ins-cv-cat">${esc(b.category)}</span>
      <b class="ins-cv-t">${esc(b.title)}</b>
      <span class="ins-cv-rule"></span>
      <span class="ins-cv-a">${esc(b.author)}</span>
      ${artHTML(b)}
    </div>`;
  }

  // ---------- library view ----------
  let root = null, cat = 'All', query = '', more = null;

  function mount(el) {
    root = el;
    el.innerHTML = `<div class="ins${reduce() ? ' ins-rm' : ''}">
      <header class="ins-head">
        <h1 class="ins-h">Insights</h1>
        <p class="ins-sub">Big ideas from ${BOOKS.length} great books, one card at a time.</p>
        <label class="ins-search">${ic('search')}<input type="search" placeholder="Search by title or author" aria-label="Search Insights by title or author" autocomplete="off" spellcheck="false" value="${esc(query)}"></label>
      </header>
      <div class="ins-chips" role="tablist" aria-label="Categories">
        <i class="ins-pill" aria-hidden="true"></i>
        ${CATS.map(c => `<button role="tab" data-cat="${esc(c)}" aria-selected="${c === cat}" class="${c === cat ? 'on' : ''}">${esc(c)}${c === 'Saved' ? ' <span class="ins-badge"></span>' : ''}</button>`).join('')}
      </div>
      <div class="ins-body"></div>
      <p class="ins-note">Key ideas summarised in Lit's own words.</p>
    </div>`;
    const chips = $('.ins-chips', el);
    chips.addEventListener('click', e => {
      const b = e.target.closest('button[data-cat]');
      if (b && b.dataset.cat !== cat) setCat(b.dataset.cat);
    });
    chips.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const i = CATS.indexOf(cat) + (e.key === 'ArrowRight' ? 1 : -1);
      if (CATS[i]) { e.preventDefault(); setCat(CATS[i]); $(`button[data-cat="${CATS[i]}"]`, chips).focus(); }
    });
    const body = $('.ins-body', el);
    body.addEventListener('click', onBodyClick);
    watchArt(body);
    let typing = 0;
    $('.ins-search input', el).addEventListener('input', e => {
      clearTimeout(typing);
      typing = setTimeout(() => {
        query = e.target.value.trim();
        if (query && cat === 'Saved') setCat('All'); else render(false);
      }, 120);
    });
    updateSavedCount();
    render(true);
    requestAnimationFrame(() => movePill(false));
    if (!mount.bound) {
      mount.bound = true;
      let t = 0;
      addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => movePill(false), 120); });
    }
  }

  function updateSavedCount() {
    if (!root) return;
    const n = getSaved().length, b = $('.ins-badge', root);
    if (b) { b.textContent = n ? n : ''; b.hidden = !n; }
  }

  function movePill(anim = true) {
    if (!root) return;
    const chips = $('.ins-chips', root), pill = $('.ins-pill', root), btn = $('button.on', chips);
    if (!chips || !pill || !btn) return;
    const W = chips.scrollWidth;
    pill.style.width = W + 'px';
    const l = btn.offsetLeft, r = W - (btn.offsetLeft + btn.offsetWidth);
    if (!anim || reduce()) pill.style.transition = 'none';
    pill.style.clipPath = `inset(0 ${r}px 0 ${l}px round 18px)`;
    if (!anim || reduce()) { pill.offsetWidth; pill.style.transition = ''; }
    const vis = btn.offsetLeft - chips.scrollLeft, room = chips.clientWidth;
    if (vis < 16 || vis + btn.offsetWidth > room - 16) {
      chips.scrollTo({ left: btn.offsetLeft - room / 2 + btn.offsetWidth / 2, behavior: reduce() ? 'auto' : 'smooth' });
    }
  }

  function setCat(c) {
    cat = c; buzz(4);
    $$('.ins-chips button', root).forEach(b => { const on = b.dataset.cat === c; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    movePill(true);
    const body = $('.ins-body', root);
    if (reduce()) { render(true); return; }
    body.classList.add('out');
    setTimeout(() => { body.classList.remove('out'); render(true); }, 140);
  }

  function todayPick() {
    const flat = [];
    BOOKS.forEach(b => b.cards.forEach((c, i) => flat.push([b, i])));
    if (!flat.length) return null;
    const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);
    return flat[(day * 7919) % flat.length];
  }

  function progress(b, pos) {
    const n = b.cards.length, p = Math.min(pos[b.id] || 0, n);
    return { info: p >= n ? 'Finished' : p > 0 ? `${p} of ${n} ideas` : `${n} ideas · ${b.minutes} min`, frac: (p / n).toFixed(3) };
  }
  function tileHTML(b, pos) {
    const { info, frac } = progress(b, pos);
    return `<button class="ins-tile ins-in" data-open="${esc(b.id)}" aria-label="${esc(`${b.title} by ${b.author}, ${info}`)}">
        ${coverHTML(b)}
        <span class="ins-tmeta"><b>${esc(b.title)}</b><span>${esc(b.author)}</span>
        <span class="ins-tinfo">${esc(info)}</span>
        <i class="ins-tbar" style="--p:${frac}"></i></span>
      </button>`;
  }
  // Update one tile's reading progress without rebuilding the grid.
  function refreshTile(id) {
    const t = root && $(`.ins-tile[data-open="${id}"]`, root);
    if (!t) return;
    const b = byId(id), { info, frac } = progress(b, getPos());
    $('.ins-tinfo', t).textContent = info;
    $('.ins-tbar', t).style.setProperty('--p', frac);
    t.setAttribute('aria-label', `${b.title} by ${b.author}, ${info}`);
  }

  function render(animate) {
    const body = $('.ins-body', root);
    if (!body) return;
    if (more) { more.disconnect(); more = null; }
    if (cat === 'Saved') return renderSaved(body, animate);
    const q = fold(query);
    const list = BOOKS.filter(b => (cat === 'All' || b.category === cat) && (!q || fold(`${b.title} ${b.author}`).includes(q)));
    const pos = getPos();
    let h = '';
    if (cat === 'All' && !q) {
      const t = todayPick();
      if (t) {
        const [b, i] = t, c = b.cards[i];
        h += `<button class="ins-today ins-in${ART[b.id] ? ' has-art' : ''}" data-open="${esc(b.id)}" data-i="${i}" style="--c:${esc(b.color)};--d:0ms">
          <span class="ins-over">Today's idea · ${esc(b.title)}</span>
          <b class="ins-today-t">${esc(c.title)}</b>
          <span class="ins-today-b">${esc(c.body)}</span>
          <span class="ins-go">Open the deck ${ic('arrow')}</span>
          ${artHTML(b)}
        </button>`;
      }
    }
    h += '<div class="ins-grid">' + list.slice(0, PAGE).map(b => tileHTML(b, pos)).join('') + '</div>';
    if (!list.length) h += `<div class="ins-empty"><b>No titles match</b><span>Try part of a title or an author's name.</span></div>`;
    body.innerHTML = h;
    stagger(body, animate);
    pageIn(body, list);
  }

  // Add the next tiles as the end of the grid comes near.
  function pageIn(body, list) {
    if (list.length <= PAGE) return;
    const grid = $('.ins-grid', body), end = document.createElement('div');
    end.className = 'ins-end';
    body.appendChild(end);
    let shown = PAGE;
    more = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      const pos = getPos();
      grid.insertAdjacentHTML('beforeend', list.slice(shown, shown + PAGE).map(b => tileHTML(b, pos).replace('ins-tile ins-in', 'ins-tile ins-in ins-static')).join(''));
      shown += PAGE;
      more.unobserve(end);
      if (shown >= list.length) end.remove();
      else more.observe(end); // fires again if the end is still in view
    }, { root: body.closest('.screen'), rootMargin: '900px 0px' });
    more.observe(end);
  }

  function stagger(body, animate) {
    const items = $$('.ins-in', body);
    if (!animate || reduce()) { items.forEach(el => el.classList.add('ins-static')); return; }
    const grid = $('.ins-grid', body);
    const cols = grid ? Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length) : 1;
    const head = $('.ins-today', body) ? 1 : 0;
    items.forEach((el, k) => {
      let d;
      if (el.classList.contains('ins-today')) d = 0;
      else if (el.classList.contains('ins-tile')) { const j = k - head; d = Math.min(320, (Math.floor(j / cols) + j % cols + head) * 40); }
      else d = Math.min(8, k) * 30;
      el.style.setProperty('--d', d + 'ms');
    });
    // Items beyond the first 12 appear without motion.
    items.slice(12).forEach(el => el.classList.add('ins-static'));
  }

  function renderSaved(body, animate) {
    const s = getSaved();
    if (!s.length) {
      body.innerHTML = `<div class="ins-empty ins-in"><svg class="ins-empty-r" viewBox="0 0 28 64" aria-hidden="true"><path d="M1 1H27V63L14 52L1 63Z"/></svg>
        <b>No saved cards yet</b><span>Open a book's deck and tap the ribbon to keep an idea here.</span></div>`;
      stagger(body, animate);
      return;
    }
    body.innerHTML = '<div class="ins-saved">' + s.map(x => {
      const b = byId(x.b), c = b.cards[x.i];
      return `<article class="ins-sv ins-in" style="--c:${esc(b.color)}" data-b="${esc(b.id)}" data-i="${x.i}">
        <button class="ins-sv-open" data-open="${esc(b.id)}" data-i="${x.i}">
          <span class="ins-over">${esc(b.title)} · ${esc(b.author)}</span>
          <b>${esc(c.title)}</b><span class="ins-sv-body">${esc(c.body)}</span>
          ${c.action ? `<span class="ins-sv-act"><em>Try this</em> ${esc(c.action)}</span>` : ''}
        </button>
        <button class="ins-ib ins-sv-del" data-unsave aria-label="${esc('Remove ' + c.title + ' from saved')}">${ic('ribbonOn')}</button>
      </article>`;
    }).join('') + '</div>';
    stagger(body, animate);
  }

  function onBodyClick(e) {
    const del = e.target.closest('[data-unsave]');
    if (del) {
      const art = del.closest('.ins-sv'), b = art.dataset.b, i = +art.dataset.i;
      setSaved(b, i, false); buzz(6);
      removeWithFlip(art);
      return;
    }
    const o = e.target.closest('[data-open]');
    if (o) open(o.dataset.open, o.dataset.i != null ? +o.dataset.i : undefined, o);
  }

  // Remove a saved row, sliding the rest up (FLIP, transform only).
  function removeWithFlip(art) {
    const list = art.parentElement, rest = $$('.ins-sv', list).filter(x => x !== art);
    const done = () => {
      const before = rest.map(x => x.getBoundingClientRect().top);
      art.remove();
      if (!rest.length) { render(true); return; }
      if (reduce()) return;
      rest.forEach((x, k) => {
        const dy = before[k] - x.getBoundingClientRect().top;
        if (dy) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,0,0,1)' });
      });
    };
    if (reduce()) { done(); return; }
    const a = art.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-24px) scale(.97)' }], { duration: 220, easing: 'cubic-bezier(.3,0,.8,.15)', fill: 'forwards' });
    a.onfinish = done;
  }

  // ---------- deck ----------
  let D = null; // { book, i, el, flipped, src, prevFocus, cancel }

  function open(id, start, src) {
    const book = byId(id);
    if (!book || D) return;
    const n = book.cards.length;
    let i = start != null ? start : (getPos()[id] || 0);
    if (i >= n || i < 0) i = 0;
    const el = document.createElement('div');
    el.className = 'ins-deck' + (reduce() ? ' ins-rm' : '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', `${book.title}: key ideas`);
    el.style.setProperty('--c', book.color);
    el.style.setProperty('--c2', mix(book.color, 0, .55));
    el.innerHTML = `<div class="ins-scrim"></div>
      <div class="ins-dk">
        <header class="ins-dk-top">
          <button class="ins-ib" data-act="close" aria-label="Close">${ic('close')}</button>
          ${ART[book.id] ? `<span class="ins-dk-art">${artHTML(book, 'S')}</span>` : ''}
          <div class="ins-dk-t"><b>${esc(book.title)}</b><span>${esc(book.author)} · ${esc(yearTxt(book.year))}</span></div>
          <span class="ins-count" aria-live="polite"></span>
        </header>
        <div class="ins-prog" aria-hidden="true"><i></i></div>
        <div class="ins-stage"></div>
        <div class="ins-ctl">
          <div class="ins-dots" aria-hidden="true">${Array.from({ length: n + 1 }, () => '<i></i>').join('')}</div>
          <div class="ins-btns">
            <button class="ins-ib ins-round" data-act="prev" aria-label="Previous idea">${ic('prev')}</button>
            <button class="ins-pillbtn" data-act="flip" aria-pressed="false">${ic('flip')}<span>Try this</span></button>
            <button class="ins-ib ins-round" data-act="save" aria-pressed="false" aria-label="Save card">${ic('ribbon', 'off')}${ic('ribbonOn', 'onn')}</button>
            <button class="ins-ib ins-round" data-act="next" aria-label="Next idea">${ic('next')}</button>
          </div>
          <p class="ins-hint">Swipe to move · tap the card to flip</p>
        </div>
      </div>`;
    watchArt(el);
    document.body.appendChild(el);
    D = { book, i, el, flipped: false, src: src || null, prevFocus: document.activeElement, busy: false };
    renderStack();
    bindDeck(el);
    const card = $('.ins-card.top', el);
    // Entrance: the tile grows into the card (shared element), chrome rises in.
    if (!reduce()) {
      const scrim = $('.ins-scrim', el), top = $('.ins-dk-top', el), ctl = $('.ins-ctl', el);
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'linear' });
      const from = src && (src.querySelector('.ins-cover') || src).getBoundingClientRect();
      const to = card.getBoundingClientRect();
      if (from && from.width && to.width) {
        const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
        card.animate([{ transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width},${from.height / to.height})`, opacity: .4 },
          { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.65,0,.2,1)' });
        $('.ins-flip', card).animate([{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1 }], { duration: 520, easing: 'linear' });
      } else {
        card.animate([{ transform: 'translateY(40px) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.05,.7,.1,1)' });
      }
      [top, ctl].forEach((x, k) => x.animate([{ opacity: 0, transform: `translateY(${k ? 16 : -12}px)` }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 180, easing: 'cubic-bezier(.05,.7,.1,1)', fill: 'backwards' }));
    }
    if (!Store.get('ins.hinted', false)) { Store.set('ins.hinted', true); el.classList.add('hinting'); setTimeout(() => el.classList.remove('hinting'), 4200); }
    buzz(8);
    setTimeout(() => card && card.focus({ preventScroll: true }), 30);
  }

  function cardHTML(book, i) {
    const n = book.cards.length;
    if (i >= n) {
      return `<div class="ins-face ins-front ins-final">
        <span class="ins-done" aria-hidden="true">${ic('check')}</span>
        <span class="ins-k">${esc(book.title)}</span>
        <h2>You finished ${n} ideas</h2>
        <p>Want the whole story? Find the book, or keep these ideas in your saved cards.</p>
        <div class="ins-final-act">
          <button class="ins-btn primary" data-act="find">${ic('search')}<span>Find this book</span></button>
          <button class="ins-btn" data-act="saveall" aria-pressed="false">${ic('ribbon')}<span>Save cards</span></button>
          <button class="ins-btn ghost" data-act="restart">${ic('redo')}<span>Start again</span></button>
        </div>
      </div>`;
    }
    const c = book.cards[i];
    return `<div class="ins-flip">
      <section class="ins-face ins-front">
        <span class="ins-num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
        <span class="ins-k">Idea ${i + 1} of ${n}</span>
        <h2>${esc(c.title)}</h2>
        <p>${esc(c.body)}</p>
        ${c.action ? `<span class="ins-tap">${ic('flip')} Tap for Try this</span>` : ''}
      </section>
      ${c.action ? `<section class="ins-face ins-back" aria-hidden="true">
        <span class="ins-k">Try this</span>
        <p class="ins-act">${esc(c.action)}</p>
        <span class="ins-tap">${ic('flip')} Tap to turn back</span>
      </section>` : ''}
    </div>`;
  }

  function mkCard(i, cls) {
    const d = document.createElement('div');
    d.className = 'ins-card ' + cls;
    d.dataset.i = i;
    d.innerHTML = cardHTML(D.book, i);
    return d;
  }

  function renderStack() {
    const stage = $('.ins-stage', D.el), n = D.book.cards.length;
    stage.textContent = '';
    D.flipped = false;
    const peekI = D.i < n ? D.i + 1 : D.i - 1;
    if (peekI >= 0 && peekI <= n) stage.appendChild(mkCard(peekI, 'peek'));
    const top = mkCard(D.i, 'top');
    top.tabIndex = 0;
    top.setAttribute('aria-roledescription', 'card');
    const c = D.book.cards[D.i];
    top.setAttribute('aria-label', c ? `Idea ${D.i + 1}: ${c.title}. ${c.body}` : `Finished. ${n} ideas.`);
    stage.appendChild(top);
    updateChrome();
    setPos(D.book.id, D.i);
  }

  function setPeek(i) {
    const peek = $('.ins-card.peek', D.el), n = D.book.cards.length;
    if (i < 0 || i > n) { if (peek) peek.style.visibility = 'hidden'; return peek; }
    if (!peek) { const p = mkCard(i, 'peek'); $('.ins-stage', D.el).prepend(p); return p; }
    if (+peek.dataset.i !== i) { peek.dataset.i = i; peek.innerHTML = cardHTML(D.book, i); }
    peek.style.visibility = '';
    return peek;
  }

  function updateChrome() {
    const n = D.book.cards.length, i = D.i, el = D.el;
    $('.ins-count', el).textContent = i < n ? `${i + 1} / ${n}` : 'Done';
    $('.ins-prog i', el).style.transform = `scaleX(${Math.min(1, (i + (i < n ? 1 : 0)) / n)})`;
    $$('.ins-dots i', el).forEach((d, k) => { d.classList.toggle('on', k === i); d.classList.toggle('past', k < i); });
    const c = D.book.cards[i];
    const flip = $('[data-act="flip"]', el), save = $('[data-act="save"]', el);
    flip.disabled = !c || !c.action;
    flip.setAttribute('aria-pressed', 'false');
    $('span', flip).textContent = 'Try this';
    save.disabled = !c;
    const s = !!c && isSaved(D.book.id, i);
    save.setAttribute('aria-pressed', s); save.classList.toggle('on', s);
    save.setAttribute('aria-label', s ? 'Saved. Remove card' : 'Save card');
    $('[data-act="prev"]', el).disabled = i === 0;
    $('[data-act="next"]', el).disabled = i >= n;
    const all = $('[data-act="saveall"]', el);
    if (all) {
      const every = D.book.cards.every((_, k) => isSaved(D.book.id, k));
      all.setAttribute('aria-pressed', every); all.classList.toggle('on', every);
      $('span', all).textContent = every ? 'Cards saved' : 'Save cards';
    }
  }

  function flip() {
    const top = $('.ins-card.top', D.el), c = D.book.cards[D.i];
    if (!top) return;
    if (!c || !c.action) { nudge(top); return; }
    D.flipped = !D.flipped;
    const f = $('.ins-flip', top);
    f.classList.toggle('on', D.flipped);
    $('.ins-front', top).setAttribute('aria-hidden', D.flipped);
    $('.ins-back', top).setAttribute('aria-hidden', !D.flipped);
    const btn = $('[data-act="flip"]', D.el);
    btn.setAttribute('aria-pressed', D.flipped);
    $('span', btn).textContent = D.flipped ? 'The idea' : 'Try this';
    top.setAttribute('aria-label', D.flipped ? `Try this: ${c.action}` : `Idea ${D.i + 1}: ${c.title}. ${c.body}`);
    buzz(6);
  }

  function nudge(el) {
    if (reduce()) return;
    el.animate([{ transform: 'none' }, { transform: 'scale(.97)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.25,1.12)' });
  }
  function refuse(el) {
    buzz(12);
    if (reduce()) return;
    el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], { duration: 320, easing: 'linear' });
  }

  const W = () => Math.max(260, $('.ins-stage', D.el).clientWidth);
  const cardT = (x, w) => `translateX(${x}px) rotate(${(x / w) * 10}deg)`;
  function peekStyle(peek, p) {
    if (!peek) return;
    p = Math.min(1, Math.max(0, p));
    peek.style.transform = `translateY(${(1 - p) * 14}px) scale(${0.93 + 0.07 * p})`;
    peek.style.opacity = String(0.45 + 0.55 * p);
  }

  // Go to the next (dir = 1) or previous (dir = -1) card; the top card flies off.
  function go(dir, v = 0) {
    if (!D || D.busy) return;
    const n = D.book.cards.length, to = D.i + dir;
    const top = $('.ins-card.top', D.el);
    if (to < 0 || to > n) { refuse(top); return; }
    D.busy = true;
    if (D.stopSpring) D.stopSpring();
    const peek = setPeek(to);
    buzz(6);
    const finish = () => { D.i = to; D.busy = false; renderStack(); };
    if (reduce()) {
      const a = top.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
      if (peek) { peek.style.transform = 'none'; peek.style.opacity = '1'; }
      a.onfinish = finish;
      return;
    }
    const w = W();
    const m = (top.style.transform || '').match(/translateX\((-?[\d.]+)px\)/);
    const x0 = m ? +m[1] : 0;
    const x1 = -dir * (w + 160);
    const speed = Math.max(1.6, Math.abs(v)); // px per ms
    const dur = Math.max(200, Math.min(380, Math.abs(x1 - x0) / speed));
    const a = top.animate([{ transform: cardT(x0, w), opacity: 1 }, { transform: cardT(x1, w) + ' translateY(30px)', opacity: .2 }],
      { duration: dur, easing: 'cubic-bezier(.25,.6,.4,1)', fill: 'forwards' });
    if (peek) {
      const fromT = peek.style.transform || 'translateY(14px) scale(.93)', fromO = peek.style.opacity || '.45';
      peek.animate([{ transform: fromT, opacity: fromO }, { transform: 'none', opacity: 1 }],
        { duration: dur + 120, easing: 'cubic-bezier(.2,.9,.25,1.12)', fill: 'forwards' });
    }
    a.onfinish = finish;
  }

  // Critically-damped-ish spring for the drag release (spring "medium").
  function spring(from, v0, onFrame, onDone) {
    let x = from, v = v0, last = performance.now(), id = 0;
    const k = 260, c = 26;
    const step = t => {
      const dt = Math.min(0.032, (t - last) / 1000); last = t;
      for (let s = 0; s < 4; s++) { const h = dt / 4, a = -k * x - c * v; v += a * h; x += v * h; }
      if (Math.abs(x) < 0.4 && Math.abs(v) < 8) { onFrame(0); onDone && onDone(); return; }
      onFrame(x); id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }

  function bindDeck(el) {
    const stage = $('.ins-stage', el);
    let drag = null;

    stage.addEventListener('pointerdown', e => {
      if (!D || D.busy || e.button > 0) return;
      const top = e.target.closest('.ins-card.top');
      if (!top || e.target.closest('button')) return;
      D.el.classList.remove('hinting');
      if (D.stopSpring) { D.stopSpring(); D.stopSpring = null; }
      const m = (top.style.transform || '').match(/translateX\((-?[\d.]+)px\)/);
      drag = { id: e.pointerId, x0: e.clientX - (m ? +m[1] : 0), y0: e.clientY, sx: e.clientX, t0: performance.now(), lastX: e.clientX, lastT: performance.now(), v: 0, axis: null, top, x: m ? +m[1] : 0 };
      try { top.setPointerCapture(e.pointerId); } catch {}
    });
    stage.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.axis) {
        if (Math.abs(dx - drag.x) < 6 && Math.abs(dy) < 6) return;
        drag.axis = Math.abs(dx - drag.x) >= Math.abs(dy) ? 'x' : 'y';
        if (drag.axis === 'x') { drag.top.classList.add('dragging'); drag.top.style.willChange = 'transform'; }
      }
      if (drag.axis !== 'x') return;
      e.preventDefault();
      const now = performance.now(), n = D.book.cards.length;
      drag.v = 0.8 * ((e.clientX - drag.lastX) / Math.max(1, now - drag.lastT)) + 0.2 * drag.v;
      drag.lastX = e.clientX; drag.lastT = now;
      const target = D.i + (dx < 0 ? 1 : -1);
      let x = dx;
      if (target < 0 || target > n) x = Math.sign(dx) * Math.pow(Math.abs(dx), 0.72); // rubber band at the ends
      drag.x = x;
      if (reduce()) return;
      const w = W();
      drag.top.style.transform = cardT(x, w);
      peekStyle(setPeek(target), Math.abs(x) / (w * 0.6));
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      d.top.classList.remove('dragging');
      d.top.style.willChange = '';
      const moved = Math.abs(e.clientX - d.sx);
      if (!d.axis && moved < 8 && performance.now() - d.t0 < 450 && e.type === 'pointerup') { flip(); return; }
      if (d.axis !== 'x') return;
      const w = W(), n = D.book.cards.length;
      const dir = d.x < 0 ? 1 : -1, to = D.i + dir;
      const fling = Math.abs(d.v) > 0.5 && Math.sign(d.v) === Math.sign(d.x);
      if ((Math.abs(d.x) > w * 0.28 || fling) && to >= 0 && to <= n && e.type === 'pointerup') { go(dir, d.v); return; }
      if (reduce()) { d.top.style.transform = ''; return; }
      const peek = $('.ins-card.peek', D.el);
      D.stopSpring = spring(d.x, d.v * 1000, x => {
        d.top.style.transform = x ? cardT(x, w) : '';
        peekStyle(peek, Math.abs(x) / (w * 0.6));
      }, () => { D && (D.stopSpring = null); if (peek) { peek.style.transform = ''; peek.style.opacity = ''; peek.style.visibility = ''; } });
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('lostpointercapture', e => { if (drag && e.pointerId === drag.id) end(Object.assign({}, e, { type: 'pointercancel', clientX: drag.lastX, pointerId: e.pointerId })); });

    el.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      const a = b.dataset.act;
      if (a === 'close') close();
      else if (a === 'prev') go(-1);
      else if (a === 'next') go(1);
      else if (a === 'flip') flip();
      else if (a === 'save') toggleSaveCurrent(b);
      else if (a === 'saveall') saveAll(b);
      else if (a === 'restart') restart();
      else if (a === 'find') findBook();
    });
  }
  document.addEventListener('keydown', onKey);

  function onKey(e) {
    if (!D) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); close(); }
    else if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); go(1); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); go(-1); }
    else if ((k === ' ' || k === 'Enter') && e.target.classList.contains('ins-card')) { e.preventDefault(); flip(); }
    else if (k === 'Tab') {
      const f = $$('button:not([disabled]), [tabindex="0"]', D.el).filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  function dropRibbon(btn) {
    if (reduce()) return;
    const on = $('.onn', btn);
    on && on.animate([{ transform: 'translateY(-10px) scaleY(1.08)', opacity: 0 }, { transform: 'translateY(2px) scaleY(1.04)', opacity: 1, offset: .45 }, { transform: 'translateY(-1px)', offset: .75 }, { transform: 'none', opacity: 1 }],
      { duration: 520, easing: 'cubic-bezier(.5,0,.5,1)' });
  }

  function toggleSaveCurrent(btn) {
    const on = !isSaved(D.book.id, D.i);
    setSaved(D.book.id, D.i, on);
    updateChrome();
    buzz(on ? 10 : 6);
    if (on) { dropRibbon(btn); say('Card saved'); } else say('Removed from saved');
    if (cat === 'Saved') render(false);
  }

  function saveAll(btn) {
    const every = D.book.cards.every((_, k) => isSaved(D.book.id, k));
    D.book.cards.forEach((_, k) => { if (every || !isSaved(D.book.id, k)) setSaved(D.book.id, k, !every); });
    if (!every) {
      // keep reading order in the saved list: first card on top
      const s = getSaved(), mine = s.filter(x => x.b === D.book.id).sort((a, b) => a.i - b.i);
      Store.set('ins.saved', [...mine, ...s.filter(x => x.b !== D.book.id)]);
    }
    updateChrome(); buzz(10);
    if (!every) { dropRibbon(btn); say(`${D.book.cards.length} cards saved`); } else say('Removed from saved');
    if (cat === 'Saved') render(false);
  }

  function restart() {
    if (!D || D.busy) return;
    D.busy = true;
    const top = $('.ins-card.top', D.el);
    const done = () => { D.i = 0; D.busy = false; renderStack(); if (!reduce()) $('.ins-card.top', D.el).animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.05,.7,.1,1)' }); };
    if (reduce()) { done(); return; }
    top.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 180, easing: 'cubic-bezier(.3,0,.8,.15)', fill: 'forwards' }).onfinish = done;
  }

  function findBook() {
    const b = D.book, info = { title: b.title, author: b.author, gutenbergId: b.gutenbergId };
    close().then(() => { try { api.onFindBook(info); } catch (err) { console.warn(err); } });
  }

  function close() {
    if (!D) return Promise.resolve(false);
    const d = D; D = null;
    if (d.stopSpring) d.stopSpring();
    const el = d.el;
    el.style.pointerEvents = 'none';
    // refresh the tile progress behind the deck
    if (cat !== 'Saved') refreshTile(d.book.id);
    const restore = () => {
      el.remove();
      const t = root && $(`.ins-tile[data-open="${d.book.id}"]`, root);
      const f = t || (d.prevFocus && d.prevFocus.isConnected ? d.prevFocus : null);
      try { f && f.focus({ preventScroll: true }); } catch {}
    };
    if (reduce()) {
      const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
      return new Promise(r => { a.onfinish = () => { restore(); r(true); }; });
    }
    const card = $('.ins-card.top', el), tile = root && $(`.ins-tile[data-open="${d.book.id}"] .ins-cover`, root);
    const anims = [$('.ins-scrim', el).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'linear', fill: 'forwards' })];
    [$('.ins-dk-top', el), $('.ins-ctl', el), $('.ins-card.peek', el)].forEach(x => x && anims.push(x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' })));
    if (card) {
      const r = tile && tile.getBoundingClientRect(), c = card.getBoundingClientRect();
      const onScreen = r && r.width && r.bottom > 0 && r.top < innerHeight;
      if (onScreen) {
        const dx = r.left + r.width / 2 - (c.left + c.width / 2), dy = r.top + r.height / 2 - (c.top + c.height / 2);
        anims.push(card.animate([{ transform: card.style.transform || 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(${r.width / c.width},${r.height / c.height})`, opacity: 0 }],
          { duration: 380, easing: 'cubic-bezier(.65,0,.2,1)', fill: 'forwards' }));
      } else {
        anims.push(card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(30px) scale(.94)' }], { duration: 240, easing: 'cubic-bezier(.3,0,.8,.15)', fill: 'forwards' }));
      }
    }
    return Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => { restore(); return true; });
  }

  const api = {
    mount,
    open: (id, i) => open(id, i, root && $(`.ins-tile[data-open="${id}"]`, root)),
    close: () => { const was = !!D; close(); return was; },
    // Back inside Insights: clear a search, then a subject other than All
    back() {
      const input = root && $('.ins-search input', root);
      if (input && input.value) { input.value = ''; query = ''; render(false); return true; }
      if (root && cat !== 'All') { setCat('All'); return true; }
      return false;
    },
    isOpen: () => !!D,
    books: () => BOOKS.slice(),
    onFindBook: () => {},
  };
  return api;
})();
