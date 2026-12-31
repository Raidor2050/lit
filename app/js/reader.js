// Lit: the reading screen. Paginates chapters with CSS columns, keeps the
// current, next and previous pages rendered in separate layers so a turn can
// start on the first frame of a drag, and runs gestures, highlights, read
// aloud, contents, settings and the progress scrubber.
'use strict';

const Reader = (() => {
  let book = null, entry = null, loc = { ci: 0, p: 0 }, onClose = null;
  let W = 0, H = 0, step = 0, cw = 0, ch = 0, pitch = 0, spread = false, mxv = 0;
  const pageCounts = new Map();
  let L = {}, measure = null, engine = null, busy = false, queued = 0, layoutToken = 0;
  let highlights = [];
  const el = {};

  // ---------------- layers ----------------
  function makeLayer(extra = '') {
    const d = document.createElement('div');
    d.className = 'page ' + extra;
    d.innerHTML = '<div class="head"></div><div class="head2"></div><div class="clip"><div class="flow"></div></div><div class="folio"></div><div class="shade"></div>';
    return { el: d, flow: d.querySelector('.flow'), head: d.querySelector('.head'), head2: d.querySelector('.head2'), folio: d.querySelector('.folio'), ci: -1, ver: -1, loc: null };
  }

  async function getChapter(ci) {
    const c = await book.chapter(ci);
    if (!c.hl) { // apply saved highlights once, into the master copy
      c.hl = true; c.ver = c.ver || 0;
      for (const h of highlights.filter(h => h.ci === ci)) wrapHighlight(c.root, h);
    }
    return c;
  }

  async function setLayer(layer, at, force) {
    layer.loc = at;
    if (!at) return;
    const c = await getChapter(at.ci);
    if (layer.loc !== at) return; // asked for something else while we waited
    if (force || layer.ci !== at.ci || layer.ver !== c.ver) {
      layer.flow.replaceChildren(c.root.cloneNode(true));
      layer.ci = at.ci; layer.ver = c.ver;
    }
    layer.flow.style.transform = `translate3d(${-at.p * step}px,0,0)`;
    layer.head.textContent = spread ? book.title : c.title;
    layer.head2.textContent = c.title;
    const folio = n => spread ? `<span>${at.p * 2 + 1}</span><span>${at.p * 2 + 2 <= n.cols ? at.p * 2 + 2 : ''}</span>` : `${at.p + 1} of ${n.n}`;
    const foot = m => {
      const style = Settings.v.footer || 'page', left = m - 1 - at.p;
      if (style === 'off') return '';
      if (book.fixedLayout && !spread) { // PDFs and comics: each chapter is one page, so count the book's
        const all = book.spine.length, rest = all - 1 - at.ci;
        return style === 'left' ? (rest ? `${rest} ${rest === 1 ? 'page' : 'pages'} left` : 'Last page') : `${at.ci + 1} of ${all}`;
      }
      if (style === 'left') return left ? `${left} ${left === 1 ? 'page' : 'pages'} left in chapter` : 'Last page of chapter';
      if (style === 'time') return `${fmtMins(book.chapterWordsLeft(at.ci, at.p / m))} left in chapter`;
      return folio({ n: m, cols: colCounts.get(at.ci) || m * 2 });
    };
    const n = pageCounts.get(at.ci);
    layer.folio.innerHTML = n ? foot(n) : '';
    if (!n) pages(at.ci).then(m => { if (layer.loc === at) layer.folio.innerHTML = foot(m); });
  }
  // Pages left in the chapter are exact; for the whole book they are estimated
  // from how many words fit on a page of this chapter at the current text size.
  function pagesLine(fr) {
    const time = `${fmtMins(book.wordsLeft(loc.ci, fr))} left in book`;
    const n = pageCounts.get(loc.ci);
    if (Settings.v.mode === 'scroll' || !n) return time;
    const per = spread ? 2 : 1, cols = spread ? (colCounts.get(loc.ci) || n * 2) : n;
    const here = Math.max(0, cols - (loc.p + 1) * per);
    // A title page or other short chapter says nothing about how full a page is,
    // so there the figure comes from the page's size and the type size instead.
    const fit = (cw * H) / (Settings.v.size ** 2 * Settings.v.lh * 0.48) / 5.7;
    const words = cols >= 4 ? book.chapterWordsLeft(loc.ci, 0) / cols : Math.max(60, fit);
    const all = Math.max(here, Math.round(book.wordsLeft(loc.ci, fr) / words));
    const s = k => k === 1 ? 'page' : 'pages';
    return `${here} ${s(here)} left in chapter · about ${all} ${s(all)} left in book · ${time}`;
  }
  const colCounts = new Map();

  async function pages(ci) {
    if (pageCounts.has(ci)) return pageCounts.get(ci);
    const token = layoutToken;
    const c = await getChapter(ci);
    measure.flow.replaceChildren(c.root.cloneNode(true));
    measure.ci = -1;
    await Promise.all([...measure.flow.querySelectorAll('img')].map(i => i.decode ? i.decode().catch(() => {}) : 0));
    // The multi-column box's scroll width counts its columns in one read; the
    // last line's position is the fallback when an engine reports it oddly.
    let cols = Math.round((measure.flow.scrollWidth + (pitch - cw)) / pitch);
    if (!(cols >= 1) || measure.flow.scrollWidth <= measure.flow.clientWidth + 2) {
      const fr = measure.flow.getBoundingClientRect();
      const r = document.createRange(); r.selectNodeContents(measure.flow);
      let maxX = 0;
      const rects = r.getClientRects();
      for (let i = rects.length - 1; i >= Math.max(0, rects.length - 40); i--) { const rc = rects[i]; if (rc.width || rc.height) maxX = Math.max(maxX, rc.left - fr.left); }
      for (const im of measure.flow.querySelectorAll('img,svg')) { const rc = im.getBoundingClientRect(); maxX = Math.max(maxX, rc.left - fr.left); }
      cols = Math.max(cols || 1, Math.floor((maxX + 2) / pitch) + 1);
    }
    cols = Math.max(1, cols);
    const n = spread ? Math.ceil(cols / 2) : cols;
    measure.flow.replaceChildren();
    if (token === layoutToken) { pageCounts.set(ci, n); colCounts.set(ci, cols); }
    return n;
  }
  async function nextLoc(a) {
    if (!a) return null;
    if (a.p + 1 < await pages(a.ci)) return { ci: a.ci, p: a.p + 1 };
    return a.ci + 1 < book.spine.length ? { ci: a.ci + 1, p: 0 } : null;
  }
  async function prevLoc(a) {
    if (!a) return null;
    if (a.p > 0) return { ci: a.ci, p: a.p - 1 };
    return a.ci > 0 ? { ci: a.ci - 1, p: (await pages(a.ci - 1)) - 1 } : null;
  }

  function showOnly(layer) {
    for (const k of ['cur', 'nxt', 'prv']) L[k].el.classList.toggle('show', L[k] === layer);
    for (const k of ['cur', 'nxt', 'prv']) L[k].el.classList.toggle('active', L[k] === layer);
  }

  async function render() { // place current page and preload neighbours
    const token = layoutToken;
    await pages(loc.ci);
    loc.p = clamp(loc.p, 0, pageCounts.get(loc.ci) - 1);
    await setLayer(L.cur, loc);
    if (token !== layoutToken) return;
    showOnly(L.cur);
    updateProgress();
    savePos();
    const [n, p] = await Promise.all([nextLoc(loc), prevLoc(loc)]);
    if (token !== layoutToken) return;
    await setLayer(L.nxt, n); await setLayer(L.prv, p); await setLayer(L.flap, flapLoc(1));
    paintRibbon(false); paintMarkTicks();
    book.trim?.(loc.ci);
  }

  // ---------------- layout ----------------
  function computeSize() {
    const s = el.stage.getBoundingClientRect();
    const fs = Settings.v.size, landscape = s.width > s.height * 1.15;
    const phoneLand = landscape && s.height < 520;
    let mx = MARGINS[Settings.v.margin];
    // Two pages side by side when each column can hold at least 18em (docs/DESIGN.md §7)
    spread = Settings.v.mode !== 'scroll' && Settings.v.spread !== false && landscape && (s.width - (phoneLand ? 0 : 96)) >= 2 * (18 * fs) + 4 * mx + 24;
    const wide = !phoneLand && s.width > 820;
    if (spread) {
      W = Math.round(phoneLand ? s.width : Math.min(s.width - 96, 1280));
      H = Math.round(phoneLand ? s.height : s.height - 64);
      if (wide) mx += 12;
    } else {
      W = Math.round(wide ? Math.min(s.width - 96, 720) : phoneLand ? Math.min(s.width, Math.max(520, 34 * fs + 2 * mx)) : s.width);
      H = Math.round(wide ? s.height - 72 : s.height);
      if (wide) mx += 18;
    }
    mxv = mx;
    const top = phoneLand ? 40 : 54, bottom = phoneLand ? 34 : 46;
    const gap = mx * 2;
    cw = spread ? Math.floor((W - 2 * mx - gap) / 2) : Math.max(120, W - mx * 2);
    ch = Math.max(120, H - top - bottom);
    pitch = cw + gap; step = spread ? 2 * pitch : pitch;
    const clipw = spread ? 2 * cw + gap : cw;
    const b = el.book.style;
    b.width = W + 'px'; b.height = H + 'px';
    b.setProperty('--cw', cw + 'px'); b.setProperty('--clipw', clipw + 'px'); b.setProperty('--ch', ch + 'px'); b.setProperty('--gap', gap + 'px');
    b.setProperty('--mx', mx + 'px'); b.setProperty('--top', top + 'px'); b.setProperty('--bottom', bottom + 'px');
    el.book.classList.toggle('wide', wide);
    el.book.classList.toggle('spread', spread);
    engine.size(W, H, spread ? W / 2 : 0);
  }
  function applyType() {
    const v = Settings.v, r = el.reader.style;
    r.setProperty('--fs', v.size + 'px');
    r.setProperty('--lh', v.lh);
    r.setProperty('--ff', (FONTS.find(f => f.id === v.font) || FONTS[0]).css);
    el.reader.classList.toggle('justify', v.justify);
    el.reader.classList.toggle('hyph', v.hyphens);
    engine.mode = v.mode === 'scroll' ? 'curl' : (spread && v.mode === 'flip') ? 'curl' : v.mode;
    engine.speed = Settings.reduce() ? 2.2 : v.speed;
  }
  async function relayout(animate) {
    if (!book) return;
    if (el.reader.hidden || closing) return; // nothing on screen to measure, so keep the place
    Zoom.reset(false); cancelTurn();
    const frac = currentFrac();
    layoutToken++;
    pageCounts.clear(); colCounts.clear();
    for (const k in L) { L[k].ci = -1; }
    applyType();
    computeSize(); applyType();
    await document.fonts.ready;
    if (Settings.v.mode === 'scroll') { await enterScroll(frac); return; }
    leaveScroll();
    const n = await pages(loc.ci);
    loc.p = clamp(Math.round(frac * n), 0, n - 1);
    if (animate && !Settings.reduce()) el.book.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
    await render();
  }
  function currentFrac() {
    if (Settings.v.mode === 'scroll' && scrollState.frac != null) return scrollState.frac;
    const n = pageCounts.get(loc.ci);
    return n ? loc.p / n : (loc.frac || 0);
  }

  // ---------------- turning ----------------
  // The flap shows the back of the turning leaf: the same page faintly in single-page
  // mode, the next left page (mirrored back by the engine) in a spread.
  const flapLoc = dir => spread ? (dir > 0 ? L.nxt.loc : loc) : (dir > 0 ? loc : L.prv.loc);
  async function turn(dir, opts = {}) {
    Zoom.reset(false);
    if (Settings.v.mode === 'scroll') { el.scroller.scrollBy({ top: dir * el.scroller.clientHeight * 0.9, behavior: 'smooth' }); return; }
    if (busy) { queued = clamp(queued + dir, -2, 2); engine.hurry(); return; }
    busy = true;
    const token = layoutToken;
    if (preparing) { await preparing; if (token !== layoutToken) return; }
    const target = dir > 0 ? L.nxt.loc : L.prv.loc;
    if (!target) { busy = false; queued = 0; bump(dir); return; }
    if (Settings.reduce()) { haptic('turn'); return finishTurn(dir, true, { ...opts, fade: true }); }
    await setLayer(L.flap, flapLoc(dir));
    if (token !== layoutToken) return; // the layout moved on: cancelTurn has tidied up
    const T = dir > 0 ? L.cur : L.prv, U = dir > 0 ? L.nxt : L.cur;
    engine.begin({ T: T.el, U: U.el, F: L.flap.el, dir, cornerY: opts.cornerY ?? H });
    const done = () => finishTurn(dir, true, opts);
    const ms = engine.play(dir > 0 ? 0 : 1, dir > 0 ? 1 : 0, done);
    clearTimeout(landing); landing = setTimeout(() => haptic('turn'), ms * 0.75); // felt as the leaf comes down
    if (queued) engine.hurry();
  }

  let landing = 0, preparing = null;
  // the volume buttons belong to the page only while a book is open and nothing is playing
  const volumeKeys = () => window.LitBars?.volume?.(!!(Settings.v.volume && !el.reader.hidden && !$('#tts').classList.contains('on')));
  // A jump, a resize or closing the book arrives while a page is in the air:
  // drop the turn where it is, so it cannot land on top of the new layout.
  function cancelTurn() {
    const inFlight = busy || preparing || (g && (g.drag || g.rubber));
    preparing = null;
    g = null; queued = 0; clearTimeout(landing);
    if (!inFlight) return;
    layoutToken++;
    engine.stop(); engine.end();
    busy = false;
    L.cur.el.style.transform = '';
    showOnly(L.cur);
  }

  let turnedAt = 0;
  function learnPace() {
    const now = performance.now(), secs = (now - turnedAt) / 1000; turnedAt = now;
    const n = pageCounts.get(loc.ci);
    if (!n || book.fixedLayout || TTS.on || secs < 8 || secs > 150) return; // skimming, or away
    const wpm = clamp(book.chapterWordsLeft(loc.ci, 0) / n / secs * 60, 90, 600);
    Store.set('wpm', Math.round(Store.get('wpm', 230) * .85 + wpm * .15));
  }

  async function finishTurn(dir, committed, opts = {}) {
    if (committed) {
      if (dir > 0) [L.prv, L.cur, L.nxt] = [L.cur, L.nxt, L.prv];
      else [L.nxt, L.cur, L.prv] = [L.cur, L.prv, L.nxt];
      loc = { ...L.cur.loc };
      showOnly(L.cur);
    } else showOnly(L.cur);
    engine.end();
    if (opts.fade) L.cur.el.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    if (committed) {
      paintRibbon(false); // at once, so the last page's ribbon doesn't flash on this one
      if (dir > 0) learnPace();
      hideChrome();
      updateProgress(); savePos();
      const token = layoutToken, at = { ...loc };
      book.trim?.(at.ci);
      const job = preparing = (async () => {
        const side = await (dir > 0 ? nextLoc(at) : prevLoc(at));
        if (token !== layoutToken) return;
        await setLayer(dir > 0 ? L.nxt : L.prv, side);
        if (token !== layoutToken) return;
        await setLayer(L.flap, flapLoc(1));
        if (dir > 0 && !side && entry) document.dispatchEvent(new CustomEvent('lit:finished', { detail: { id: entry.id, title: book.title } }));
      })().catch(e => console.error(e)).finally(() => { if (preparing === job) preparing = null; });
      if (TTS.on && !opts.fromTTS) TTS.restartFromPage();
      document.dispatchEvent(new CustomEvent('lit:turned', { detail: dir }));
    }
    busy = false;
    if (queued) { const q = Math.sign(queued); queued -= q; turn(q); }
  }

  function bump(dir) { // rubber-band at the start or end of the book
    const a = L.cur.el.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * 26}px)` }, { transform: 'translateX(0)' }],
      { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
    a.onfinish = () => a.cancel();
    toast(dir > 0 ? 'You reached the end of the book' : 'This is the first page');
    haptic('warn');
  }

  // ---------------- gestures ----------------
  let g = null;
  function onDown(e) {
    if (e.button > 0 || Settings.v.mode === 'scroll') { g = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, scroll: true }; return; }
    if (e.target.closest('a[href], .hl-pop')) return;
    if (e.target.closest('.sticky')) return;
    g = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, type: e.pointerType, pts: [[e.clientX, performance.now()]] };
    if (Zoom.zoomed() && e.pointerType === 'mouse') e.preventDefault(); // zoomed: a drag moves the page
    else if (e.pointerType === 'mouse') { // edges turn pages, the middle selects text
      const r = el.book.getBoundingClientRect(), lx = e.clientX - r.left;
      if (lx < W * 0.22 || lx > W * 0.78 || lx < 0 || lx > W) e.preventDefault();
    }
  }
  function selectionActive() { const s = getSelection(); return s && !s.isCollapsed && s.toString().trim().length > 0; }
  async function onMove(e) {
    if (!g || g.id !== e.pointerId || g.scroll || Zoom.busy()) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.pts.push([e.clientX, performance.now()]); if (g.pts.length > 6) g.pts.shift();
    if (!g.drag && !g.rubber) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.15 || selectionActive()) return;
      const r = el.book.getBoundingClientRect();
      const lx = g.x - r.left;
      if (g.type === 'mouse' && lx > W * 0.22 && lx < W * 0.78) { g = null; return; } // middle: let the mouse select text
      if (busy || preparing) return;
      const dir = dx < 0 ? 1 : -1;
      const target = dir > 0 ? L.nxt.loc : L.prv.loc;
      try { el.stage.setPointerCapture(e.pointerId); } catch {}
      if (!target) { g.rubber = dir; haptic('warn'); return; }
      busy = true; g.drag = dir;
      try { getSelection().removeAllRanges(); } catch {}
      closePop();
      const G = g, cornerY = (g.y - r.top) < H * 0.33 ? 0 : H;
      G.x0 = e.clientX; G.y0 = e.clientY; // start measuring from here so nothing jumps
      // The finger may lift while the flap is still being laid out; onUp waits for this.
      const token = layoutToken;
      G.ready = (async () => {
        await setLayer(L.flap, flapLoc(dir));
        if (token !== layoutToken) return;
        const T = dir > 0 ? L.cur : L.prv, U = dir > 0 ? L.nxt : L.cur;
        engine.begin({ T: T.el, U: U.el, F: L.flap.el, dir, cornerY });
        G.start = engine.startState(dir > 0 ? 0 : 1);
        G.started = true;
        if (G.lx != null) engine.drag(G.lx - G.x0, G.ly - G.y0, G.start);
      })();
      hideChrome();
    }
    if (g && g.drag) {
      g.lx = e.clientX; g.ly = e.clientY;
      if (g.started) {
        engine.drag(e.clientX - g.x0, e.clientY - g.y0, g.start);
        // a notch under the finger where letting go will turn the page
        const moved = g.drag > 0 ? engine.q ?? 0 : 1 - (engine.q ?? 1);
        if (!g.past && moved > 0.35) { g.past = true; haptic('detent'); }
        else if (g.past && moved < 0.31) { g.past = false; haptic('detent'); }
      }
    }
    else if (g.rubber) L.cur.el.style.transform = `translateX(${dx * 0.22}px)`;
  }
  // a second finger arrived: the gesture is a pinch, so put the page back
  function abortGesture() {
    const G = g; g = null;
    if (!G) return;
    if (G.rubber) L.cur.el.style.transform = '';
    if (G.drag) G.ready.then(() => { engine.flush(); engine.settle(G.drag > 0 ? 0 : 1, 0, () => finishTurn(G.drag, false)); },
      () => { engine.end(); showOnly(L.cur); busy = false; });
  }
  function onUp(e) {
    if (!g || g.id !== e.pointerId) return;
    const G = g; g = null;
    if (G.rubber) {
      const x = parseFloat((L.cur.el.style.transform.match(/-?[\d.]+/) || [0])[0]);
      L.cur.el.style.transform = '';
      L.cur.el.animate([{ transform: `translateX(${x}px)` }, { transform: 'translateX(0)' }], { duration: 380, easing: 'cubic-bezier(.3,1.5,.5,1)' });
      toast(G.rubber > 0 ? 'You reached the end of the book' : 'This is the first page');
      return;
    }
    if (G.drag) {
      const p = G.pts, a = p[0], b = p[p.length - 1];
      const vx = b[1] > a[1] ? (b[0] - a[0]) / ((b[1] - a[1]) / 1000) : 0; // px/s
      const dir = G.drag;
      const flick = dir > 0 ? vx < -380 : vx > 380;
      const back = dir > 0 ? vx > 300 : vx < -300;
      G.ready.then(() => {
        engine.flush();
        const q = engine.q ?? 0, moved = dir > 0 ? q : 1 - q;
        const commit = !back && (flick || moved > 0.33);
        if (commit) haptic('turn');
        engine.settle(dir > 0 ? (commit ? 1 : 0) : (commit ? 0 : 1), vx, () => finishTurn(dir, commit));
      }, err => { console.error(err); engine.end(); showOnly(L.cur); busy = false; });
      return;
    }
    // a quick flick that ended before the next page was ready still turns it
    const fx = e.clientX - G.x;
    if (!G.scroll && preparing && Math.abs(fx) > 40 && Math.abs(fx) > Math.abs(e.clientY - G.y)) return turn(fx < 0 ? 1 : -1);
    // tap
    if (G.scroll && Settings.v.mode !== 'scroll') return;
    const moved = Math.hypot(e.clientX - G.x, e.clientY - G.y);
    if (moved > 10 || performance.now() - G.t > 450) return;
    if (selectionActive()) return;
    if (e.target.closest && e.target.closest('.ribbon')) { editMarkHere(); return; }
    const mark = e.target.closest && e.target.closest('mark.hl');
    if (mark) { openMarkPop(mark); return; }
    if (el.pop.classList.contains('on')) { closePop(); return; }
    const r = el.stage.getBoundingClientRect();
    const x = Settings.v.mode === 'scroll' ? 0.5 : (e.clientX - r.left) / r.width;
    if (Zoom.tap(e, x, () => toggleChrome())) return; // the middle: menu, or twice to zoom
    turn(x >= 0.5 ? 1 : -1, { cornerY: (e.clientY - r.top) < r.height * 0.33 ? 0 : H });
  }
  let wheelT = 0;
  function onWheel(e) {
    if (Settings.v.mode === 'scroll' || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 12) return;
    e.preventDefault();
    const now = performance.now(); if (now - wheelT < 380) return; wheelT = now;
    turn((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1);
  }
  function onKey(e) {
    if (!book || el.reader.hidden) return;
    if (e.target.closest && e.target.closest('input,textarea')) return;
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button,a,summary,[role=button]')) return; // the focused control gets it
    if (e.key === 'Escape') { if (Notes.close() || closeOverlays() || Zoom.reset(true)) return; close(); return; }
    if (!e.ctrlKey && !e.metaKey && A11y.keys() && Zoom.key(e)) return;
    if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); turn(1); }
    else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); turn(-1); }
  }

  // ---------------- scroll mode ----------------
  const scrollState = { frac: null, first: 0, last: -1 };
  async function sectionFor(ci) {
    const c = await getChapter(ci);
    const s = document.createElement('section');
    s.className = 'sc-sec'; s.dataset.ci = ci;
    s.innerHTML = `<div class="sc-head">${esc(c.title)}</div>`;
    s.appendChild(c.root.cloneNode(true));
    return s;
  }
  async function enterScroll(frac) {
    el.book.hidden = true; el.scroller.hidden = false;
    el.scroller.replaceChildren();
    const s = await sectionFor(loc.ci);
    el.scroller.appendChild(s);
    scrollState.first = scrollState.last = loc.ci;
    const place = () => { el.scroller.scrollTop = Math.max(0, s.offsetTop - 70 + frac * s.offsetHeight); };
    await raf2(); place();
    scrollState.frac = frac;
    await fillScroll(); place();
    updateProgress();
  }
  function leaveScroll() { el.book.hidden = false; el.scroller.hidden = true; el.scroller.replaceChildren(); scrollState.frac = null; }
  let filling = false;
  async function fillScroll() {
    if (filling) return; filling = true;
    const sc = el.scroller;
    while (sc.scrollHeight - sc.scrollTop - sc.clientHeight < sc.clientHeight * 1.5 && scrollState.last + 1 < book.spine.length) {
      sc.appendChild(await sectionFor(++scrollState.last));
    }
    if (sc.scrollTop < sc.clientHeight && scrollState.first > 0) {
      const s = await sectionFor(--scrollState.first);
      const before = sc.scrollHeight;
      sc.prepend(s);
      sc.scrollTop += sc.scrollHeight - before;
    }
    filling = false;
  }
  function onScroll() {
    const sc = el.scroller, y = sc.scrollTop + 60;
    let cur = null;
    for (const s of sc.children) { if (s.offsetTop <= y) cur = s; else break; }
    if (!cur) return;
    loc.ci = +cur.dataset.ci;
    scrollState.frac = clamp((y - cur.offsetTop) / cur.offsetHeight, 0, 0.999);
    updateProgress(); savePosSoon();
    fillScroll();
  }

  // ---------------- position, progress, chrome ----------------
  function globalFrac() { return book.progressOf(loc.ci, currentFrac()); }
  function savePos() {
    if (!book) return;
    const fr = currentFrac();
    Store.set('pos.' + entry.id, { ci: loc.ci, frac: fr, progress: book.progressOf(loc.ci, fr), at: Date.now() });
  }
  let saveT = 0; function savePosSoon() { clearTimeout(saveT); saveT = setTimeout(savePos, 300); }

  function updateProgress() {
    if (!book) return;
    const gf = globalFrac(), fr = currentFrac();
    el.fill.style.transform = `scaleX(${gf})`;
    el.thumb.style.left = (gf * 100) + '%';
    el.chap.textContent = book.chapterTitle(loc.ci);
    el.left.textContent = `${fmtMins(book.chapterWordsLeft(loc.ci, fr))} left in chapter`;
    el.pct.textContent = `${Math.round(gf * 100)}%`;
    el.pagesLeft.textContent = pagesLine(fr);
    el.ring.style.setProperty('--p', gf);
  }
  function showChrome() { el.reader.classList.add('chrome'); }
  function hideChrome() { el.reader.classList.remove('chrome'); }
  function toggleChrome() { el.reader.classList.toggle('chrome'); }

  // scrubber
  function scrubFrac(e) { const r = el.track.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); }
  function bindScrubber() {
    let active = false;
    const show = f => {
      const t = book.locate(f);
      el.bubble.innerHTML = `<b>${esc(book.chapterTitle(t.ci))}</b><span>${Math.round(f * 100)}%</span>`;
      el.bubble.style.left = (f * 100) + '%';
      el.thumb.style.left = (f * 100) + '%';
      el.fill.style.transform = `scaleX(${f})`;
    };
    el.track.addEventListener('pointerdown', e => { active = true; el.track.setPointerCapture(e.pointerId); el.scrub.classList.add('on'); show(scrubFrac(e)); });
    el.track.addEventListener('pointermove', e => active && show(scrubFrac(e)));
    const up = e => { if (!active) return; active = false; el.scrub.classList.remove('on'); const t = book.locate(scrubFrac(e)); jump(t.ci, t.frac); };
    el.track.addEventListener('pointerup', up);
    el.track.addEventListener('keydown', e => {
      const step = { ArrowLeft: -.01, ArrowDown: -.01, ArrowRight: .01, ArrowUp: .01, PageDown: -.1, PageUp: .1, Home: -1, End: 1 }[e.key];
      if (!step) return;
      e.preventDefault(); e.stopPropagation();
      const t = book.locate(clamp(book.progressOf(loc.ci, pageFrac()) + step, 0, 1));
      jump(t.ci, t.frac);
    });
    el.track.addEventListener('pointercancel', () => { active = false; el.scrub.classList.remove('on'); updateProgress(); });
  }
  function drawTicks() {
    el.ticks.innerHTML = book.fixedLayout || book.starts.length > 80 ? '' : book.starts.slice(1).map(s => `<i style="left:${s * 100}%"></i>`).join('');
    el.book.classList.toggle('fixed', !!book.fixedLayout);
  }

  // jump with a quick riffle/fade
  async function jump(ci, frac, afterPage, opts = {}) {
    Zoom.reset(false); Notes.close(); cancelTurn();
    if (!opts.noBack) rememberBack();
    if (Settings.v.mode === 'scroll') { loc.ci = ci; await enterScroll(frac); return; }
    const anim = !Settings.reduce() && el.book.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
    if (anim) await anim.finished;
    const n = await pages(ci);
    loc = { ci, p: clamp(Math.floor(frac * n), 0, n - 1) };
    await setLayer(L.cur, loc);
    if (afterPage) { const p = afterPage(L.cur); if (p != null) loc.p = clamp(p, 0, n - 1); }
    const drawn = render();
    if (anim) { el.book.animate([{ opacity: 0, transform: 'scale(1.02)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }); anim.cancel(); }
    await drawn;
    if (TTS.on) TTS.restartFromPage();
  }
  // After any jump, a pill offers the way back (from Kindle's Page Flip / Books' Undo Page Skip)
  let backTo = null, backT = 0;
  function rememberBack() {
    if (!backTo || el.backpill.hidden) {
      const fr = currentFrac();
      backTo = { ci: loc.ci, frac: fr, label: `Back to ${Math.round(book.progressOf(loc.ci, fr) * 100)}%` };
    }
    clearTimeout(backT);
    setTimeout(() => {
      if (!backTo || !book) return;
      el.backpill.innerHTML = icon('undo') + esc(backTo.label);
      el.backpill.hidden = false;
      backT = setTimeout(() => { el.backpill.hidden = true; backTo = null; }, 9000);
    }, 400);
  }
  function goBack() {
    if (!backTo) return;
    const b = backTo; backTo = null; el.backpill.hidden = true; clearTimeout(backT);
    jump(b.ci, b.frac, null, { noBack: true });
  }

  // ---------------- bookmarks on the page ----------------
  const pageFrac = () => { const n = pageCounts.get(loc.ci) || 1; return loc.p / n; };
  function marksHere() {
    if (!book || Settings.v.mode === 'scroll') return [];
    const n = pageCounts.get(loc.ci) || 1;
    return Bookmarks.list(entry.id).filter(m => m.ci === loc.ci && Math.floor(m.frac * n + 1e-6) === loc.p);
  }
  function paintRibbon(drop) {
    Notes.paint();
    const r = el.ribbon, m = marksHere()[0];
    el.markBtn.classList.toggle('on', !!m);
    if (!m) { r.classList.remove('on'); return; }
    r.style.setProperty('--rc', Bookmarks.color(m.color, Settings.theme().dark));
    $('i', r).innerHTML = m.icon && m.icon !== 'ribbon' ? icon(m.icon) : '';
    r.classList.add('on');
    if (drop && !Settings.reduce()) {
      // gravity fall, then a ribbon spring with a stretch on impact (docs/DESIGN.md §5.2)
      r.animate([{ transform: 'translateY(-110%)' }, { transform: 'translateY(0)' }], { duration: 240, easing: EASE.gravity }).onfinish = () =>
        r.animate([{ transform: 'scaleY(1.16) scaleX(.94)' }, { transform: 'none' }], { duration: SPRING.ribbon.duration, easing: SPRING.ribbon.easing });
    } else if (!drop) r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  }
  function paintMarkTicks() {
    if (!book) return;
    el.mticks.innerHTML = Bookmarks.list(entry.id).map(m => `<i style="left:${book.progressOf(m.ci, m.frac) * 100}%;--rc:${Bookmarks.color(m.color)}"></i>`).join('');
  }
  function excerptHere() {
    try {
      const r = L.cur.el.querySelector('.clip').getBoundingClientRect();
      let pos = document.caretRangeFromPoint ? document.caretRangeFromPoint(r.left + 4, r.top + 8) : null;
      const node = pos && pos.startContainer;
      if (!node || !L.cur.el.contains(node)) return '';
      const root = L.cur.flow.querySelector('.chapter');
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); w.currentNode = node;
      let out = node.nodeType === 3 ? node.nodeValue.slice(pos.startOffset) : '', n;
      while (out.length < 160 && (n = w.nextNode())) out += ' ' + n.nodeValue;
      return out.replace(/\s+/g, ' ').trim().slice(0, 140);
    } catch { return ''; }
  }
  function toggleMark() {
    if (!book) return;
    if (Settings.v.mode === 'scroll') { toast('Bookmarks drop onto pages. Switch to Curl, Slide or Flip to place one.'); return; }
    const here = marksHere()[0];
    if (here) { editMarkHere(); return; }
    const fr = pageFrac();
    const m = Bookmarks.add(entry.id, { ci: loc.ci, frac: fr, chapter: book.chapterTitle(loc.ci), progress: book.progressOf(loc.ci, fr), excerpt: excerptHere() });
    paintRibbon(true); paintMarkTicks(); haptic('confirm');
    toast('Page bookmarked', 4000, { label: 'Customise', fn: () => editMarkHere() });
    return m;
  }
  function editMarkHere() {
    const m = marksHere()[0]; if (!m) return;
    Bookmarks.edit(entry.id, m, `${m.chapter} · ${Math.round(m.progress * 100)}%`, {
      onSave: () => paintRibbon(true),
      onDelete: () => {
        const r = el.ribbon;
        if (Settings.reduce()) return paintRibbon(false);
        r.animate([{ transform: 'none' }, { transform: 'translateY(6px)', offset: .25 }, { transform: 'translateY(-110%)' }], { duration: 280, easing: EASE.exit }).onfinish = () => paintRibbon(false);
      },
    });
  }
  function renderBookmarks() {
    const list = Bookmarks.list(entry.id);
    if (!list.length) { el.bms.innerHTML = '<p class="empty">Tap the big bookmark button in the reader menu to mark this page.</p>'; return; }
    el.bms.innerHTML = list.map((m, i) => `<button class="bm-i" data-id="${m.id}" style="--k:${i}">${Bookmarks.ribHTML(m)}<div><b>${esc(m.name || m.chapter)}</b><small>${esc(m.chapter)} · ${Math.round(m.progress * 100)}%</small>${m.note ? `<small style="display:block;color:var(--tx-soft)">${esc(m.note)}</small>` : ''}</div></button>`).join('');
    el.bms.onclick = e => {
      const b = e.target.closest('.bm-i'); if (!b) return;
      const m = list.find(x => x.id === b.dataset.id); if (!m) return;
      closeOverlays(); jump(m.ci, m.frac);
    };
  }
  async function goToMark(m) { await jump(m.ci, m.frac); }

  function pageOfNode(layer, node) {
    const fr = layer.flow.getBoundingClientRect();
    const r = node.getClientRects ? node.getClientRects()[0] : null;
    if (!r) return null;
    return Math.floor((r.left - fr.left + 2) / step);
  }

  // ---------------- contents drawer ----------------
  function openContents(tab = 'toc') {
    const flat = book.flatToc();
    el.toc.innerHTML = flat.map((t, i) => `<button class="toc-i ${t.ci === loc.ci ? 'cur' : ''} ${t.ci >= 0 && t.ci < loc.ci ? 'read' : ''}" data-i="${i}" style="--d:${t.depth};--k:${i}"><span>${esc(t.label)}</span></button>`).join('');
    el.toc.onclick = e => {
      const b = e.target.closest('.toc-i'); if (!b) return;
      const t = flat[+b.dataset.i]; if (t.ci < 0) return;
      closeOverlays();
      const frag = t.href.split('#')[1];
      jump(t.ci, 0, frag ? layer => { const n = layer.flow.querySelector('#b' + t.ci + '-' + CSS.escape(frag)); return n ? pageOfNode(layer, n) : null; } : null);
    };
    renderHighlights(); renderBookmarks();
    setTab(tab);
    openPanel(el.contents);
    requestAnimationFrame(() => { const c = el.toc.querySelector('.cur'); c && c.scrollIntoView({ block: 'center' }); });
  }
  // ---------------- search in the book ----------------
  let findRun = 0, findT = 0;
  function clearFind() { findRun++; $('#find-q').value = ''; $('#find-list').textContent = ''; $('#find-n').textContent = ''; try { CSS.highlights && CSS.highlights.delete('lit-find'); } catch {} }
  async function findInBook(q) {
    const run = ++findRun, list = $('#find-list'), count = $('#find-n'), want = q.trim().toLowerCase();
    list.textContent = '';
    if (book.fixedLayout) { count.textContent = 'Search isn’t available for this kind of book.'; return; }
    if (want.length < 2) { count.textContent = ''; return; }
    count.textContent = 'Searching…';
    let found = 0;
    for (let ci = 0; ci < book.spine.length && found < 100; ci++) {
      const text = (await getChapter(ci)).root.textContent, low = text.toLowerCase();
      if (run !== findRun) return;
      for (let at = low.indexOf(want); at >= 0 && found < 100; at = low.indexOf(want, at + want.length)) {
        found++;
        const b = document.createElement('button'); b.className = 'find-i'; b.style.setProperty('--k', found - 1);
        const small = document.createElement('small'); small.textContent = book.chapterTitle(ci);
        const line = document.createElement('p'), mark = document.createElement('mark');
        mark.textContent = text.slice(at, at + want.length);
        line.append((at > 40 ? '…' : '') + text.slice(Math.max(0, at - 40), at), mark, text.slice(at + want.length, at + want.length + 60) + '…');
        b.append(small, line);
        b.onclick = () => showFound(ci, at, want.length, at / Math.max(1, text.length));
        list.append(b);
      }
    }
    count.textContent = !found ? 'No matches in this book.' : found >= 100 ? 'First 100 matches' : `${found} ${found === 1 ? 'match' : 'matches'}`;
  }
  function rangeAt(root, start, len) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), r = document.createRange();
    let pos = 0, node, begun = false;
    while ((node = walk.nextNode())) {
      const end = pos + node.length;
      if (!begun && start < end) { r.setStart(node, start - pos); begun = true; }
      if (begun && start + len <= end) { r.setEnd(node, start + len - pos); return r; }
      pos = end;
    }
    return null;
  }
  function showFound(ci, at, len, frac) {
    closeOverlays(); hideChrome();
    jump(ci, frac, layer => {
      const r = rangeAt(layer.flow, at, len);
      if (!r) return null;
      try { CSS.highlights.set('lit-find', new Highlight(r)); } catch {}
      return pageOfNode(layer, r);
    });
  }
  function applyComfort() {
    $('#r-dim').style.opacity = Settings.v.dim || 0;
    $('#r-warm').style.opacity = Settings.v.warm || 0;
    keepAwake();
  }
  let lock = null;
  async function keepAwake() {
    const want = !!book && Settings.v.awake !== false && !el.reader.hidden;
    try {
      if (want && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
      else if (!want && lock) { const l = lock; lock = null; await l.release(); }
    } catch {}
  }

  function setTab(tab) {
    for (const b of $$('.tab', el.contents)) b.classList.toggle('on', b.dataset.tab === tab);
    el.contents.dataset.tab = tab;
    moveIndicator($('.tabs', el.contents));
  }
  // everything written in this book, as Markdown, ready to paste anywhere
  async function copyNotes(stuck) {
    const at = (ci, progress) => [book.chapterTitle(ci), progress != null ? Math.round(progress * 100) + '%' : ''].filter(Boolean).join(', ');
    const out = [`# ${book.title}`, book.author ? `_${book.author}_` : ''];
    for (const h of highlights.slice().sort((a, b) => a.ci - b.ci || a.start - b.start)) out.push('', `> ${h.text.trim()}`, `(${at(h.ci)})`, h.note || '');
    for (const n of stuck) out.push('', n.quote ? `> ${n.quote}` : '', `Sticky note (${at(n.ci, n.progress)}): ${n.text || ''}`);
    const marks = Bookmarks.list(entry.id);
    if (marks.length) out.push('', '## Bookmarks', ...marks.map(m => `- ${m.name || m.chapter || 'Bookmark'} (${at(m.ci, m.progress)})${m.note ? ': ' + m.note : ''}`));
    const text = out.filter((l, i) => l !== '' || out[i - 1] !== '').join('\n').trim() + '\n';
    try { await navigator.clipboard.writeText(text); }
    catch {
      const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select();
      const ok = document.execCommand('copy'); t.remove();
      if (!ok) return toast('Couldn’t copy on this device');
    }
    haptic('confirm'); toast('Notes copied');
  }

  function renderHighlights() {
    const stuck = Notes.list(entry.id).sort((a, b) => a.ci - b.ci || a.frac - b.frac);
    if (!highlights.length && !stuck.length) { el.hls.innerHTML = '<p class="empty">Add a sticky note from the menu, or select text and pick a colour to highlight it.</p>'; return; }
    el.hls.innerHTML = `<button class="btn copy-notes">Copy all notes</button>` + stuck.map(n => `<button class="stuck-i" data-note="${n.id}" style="--nc:${n.color}"><small>${esc(n.chapter || '')} · ${Math.round((n.progress || 0) * 100)}%</small><p>${esc((n.text || n.quote || 'Empty note').slice(0, 220))}</p></button>`).join('') + highlights.slice().sort((a, b) => a.ci - b.ci || a.start - b.start).map(h =>
      `<div class="hl-i" data-id="${h.id}"><i class="dot c-${h.color}"></i><div><small>${esc(book.chapterTitle(h.ci))}</small><p>${esc(h.text.slice(0, 220))}</p><p class="hl-note">${esc(h.note || '')}</p><button class="hl-add">${h.note ? 'Edit note' : 'Add note'}</button></div><button class="ib sm del" aria-label="Delete highlight">${icon('trash')}</button></div>`).join('');
    el.hls.onclick = async e => {
      if (e.target.closest('.copy-notes')) return copyNotes(stuck);
      const s = e.target.closest('.stuck-i');
      if (s) {
        const n = stuck.find(x => x.id === s.dataset.note); if (!n) return;
        closeOverlays(); await jump(n.ci, n.frac);
        Notes.open(entry.id, n.id); return;
      }
      const row = e.target.closest('.hl-i'); if (!row) return;
      const h = highlights.find(x => x.id === row.dataset.id);
      if (e.target.closest('textarea')) return;
      if (e.target.closest('.hl-add')) {
        const box = document.createElement('textarea'); box.className = 'hl-edit'; box.rows = 3; box.value = h.note || ''; box.setAttribute('aria-label', 'Note');
        box.onblur = () => { h.note = box.value.trim(); Store.set('hl.' + entry.id, highlights); renderHighlights(); };
        e.target.closest('.hl-add').replaceWith(box); box.focus(); return;
      }
      if (e.target.closest('.del')) { removeHighlight(h.id); row.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(40px)' }], { duration: 220 }).onfinish = renderHighlights; return; }
      closeOverlays();
      jump(h.ci, 0, layer => { const m = layer.flow.querySelector(`mark[data-id="${h.id}"]`); return m ? pageOfNode(layer, m) : null; });
    };
  }

  // ---------------- favourite, sticky note, zoom ----------------
  function paintFav() {
    if (!entry) return;
    const on = Favs.has(entry.id);
    el.favBtn.classList.toggle('on', on);
    el.favBtn.setAttribute('aria-pressed', on);
    el.favBtn.setAttribute('aria-label', on ? 'Remove from favourites' : 'Add to favourites');
  }
  const centreOf = n => { const b = n.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
  function noteFromSelection(id) {
    const h = id && highlights.find(x => x.id === id);
    const s = getSelection(), range = !h && s.rangeCount ? s.getRangeAt(0) : null;
    const mark = h && L.cur.el.querySelector(`mark[data-id="${id}"]`);
    const at = (range || mark)?.getBoundingClientRect(), b = el.book.getBoundingClientRect();
    const quote = (h ? h.text : s.toString()).trim().slice(0, 180);
    s.removeAllRanges(); closePop();
    Notes.add(at ? { quote, x: (at.right - b.left) / b.width - .2, y: (at.bottom - b.top) / b.height + .01 } : { quote });
  }
  // page images (PDF) are drawn again at a higher resolution while zoomed in
  let sharp = null, sharpRun = 0, drawing = {};
  async function sharpen() {
    if (!book || !book.hires) return;
    const mid = innerHeight / 2;
    const imgs = Settings.v.mode === 'scroll'
      ? [...el.scroller.querySelectorAll('img.pdf-page')].filter(i => { const r = i.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; })
      : [...L.cur.el.querySelectorAll('img.pdf-page')];
    const img = imgs[0]; if (!img || sharp?.img === img) return;
    soften();
    const run = sharpRun;
    if (drawing.img !== img) { // don't queue the same page again on every pan
      const job = book.hires(+img.closest('.chapter').dataset.ci).catch(() => null);
      drawing = { img, job };
      job.then(() => { if (drawing.job === job) drawing = {}; });
    }
    const blob = await drawing.job;
    if (!blob || run !== sharpRun || !img.isConnected || !Zoom.zoomed()) return;
    const url = URL.createObjectURL(blob), pic = new Image();
    pic.src = url;
    await pic.decode().catch(() => {});
    if (run !== sharpRun) return URL.revokeObjectURL(url);
    sharp = { img, was: img.src, url };
    img.src = url;
  }
  function soften() {
    sharpRun++;
    if (!sharp) return;
    sharp.img.src = sharp.was; URL.revokeObjectURL(sharp.url); sharp = null;
  }

  // ---------------- panels ----------------
  function openPanel(p) {
    closeOverlays(true);
    p.classList.add('on'); el.scrim.classList.add('on');
    el.scrim.onclick = () => closeOverlays();
  }
  function closeOverlays(silent) {
    let any = false;
    for (const p of [el.contents, el.sheet]) if (p.classList.contains('on')) { p.classList.remove('on'); any = true; }
    el.scrim.classList.remove('on');
    if ($('#define').classList.contains('on')) { closeDefine(); any = true; }
    if (el.pop.classList.contains('on')) { closePop(); any = true; }
    return any;
  }

  // sliding indicator for segmented controls and tabs
  function moveIndicator(group) {
    const on = group.querySelector('.on'), ind = group.querySelector('.ind');
    if (!on || !ind) return;
    ind.style.width = on.offsetWidth + 'px';
    ind.style.transform = `translateX(${on.offsetLeft}px)`;
  }

  // ---------------- settings sheet ----------------
  function buildSettings() {
    const v = Settings.v;
    el.sheetBody.innerHTML = `
      <div class="row themes">${THEMES.map(t => `<button class="sw ${Settings.theme().id === t.id ? 'on' : ''}" data-theme="${t.id}" style="--sb:${t.page};--si:${t.ink};--sa:${t.accent}" aria-label="${t.name} theme"><span>Aa</span><small>${t.name}</small></button>`).join('')}</div>
      <div class="row"><label>Size</label><div class="stepper"><button class="ib" data-size="-1" aria-label="Smaller text">A</button><input type="range" id="fsz" min="14" max="30" step="1" value="${v.size}" aria-label="Text size"><button class="ib big" data-size="1" aria-label="Larger text">A</button></div></div>
      <div class="row"><label>Font</label><div class="seg" id="segFont"><i class="ind"></i>${FONTS.map(f => `<button data-font="${f.id}" class="${v.font === f.id ? 'on' : ''}" style="font-family:${f.css}">${f.name}</button>`).join('')}</div></div>
      <div class="row"><label>Spacing</label><div class="seg" id="segLh"><i class="ind"></i>${[[1.35, 'Tight'], [1.6, 'Normal'], [1.9, 'Airy']].map(([x, n]) => `<button data-lh="${x}" class="${v.lh === x ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      <div class="row"><label>Margins</label><div class="seg" id="segMg"><i class="ind"></i>${Object.keys(MARGINS).map(m => `<button data-margin="${m}" class="${v.margin === m ? 'on' : ''}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div></div>
      <div class="row"><label>Page turn</label><div class="seg" id="segMode"><i class="ind"></i>${MODES.map(m => `<button data-mode="${m.id}" class="${v.mode === m.id ? 'on' : ''}">${m.name}</button>`).join('')}</div></div>
      <div class="row"><label>Turn speed</label><input type="range" id="spd" min="0.6" max="1.6" step="0.1" value="${v.speed}" aria-label="Page turn speed"></div>
      <div class="row toggles">
        <label class="tg"><input type="checkbox" id="tJust" ${v.justify ? 'checked' : ''}><span></span>Justify</label>
        <label class="tg"><input type="checkbox" id="tHyph" ${v.hyphens ? 'checked' : ''}><span></span>Hyphenate</label>
      </div>
      <div class="row toggles"><label class="tg"><input type="checkbox" id="tSpread" ${v.spread !== false ? 'checked' : ''}><span></span>Two pages in landscape</label></div>
      <div class="row"><label>Page foot</label><div class="seg" id="segFoot"><i class="ind"></i>${[['page', 'Page'], ['left', 'Pages left'], ['time', 'Time left'], ['off', 'None']].map(([x, n]) => `<button data-foot="${x}" class="${(v.footer || 'page') === x ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      <div class="row"><label>Brightness</label><input type="range" id="bright" min="0.3" max="1" step="0.05" value="${1 - (v.dim || 0)}" aria-label="Brightness"></div>
      <div class="row"><label>Warmth</label><input type="range" id="warm" min="0" max="0.4" step="0.02" value="${v.warm || 0}" aria-label="Warm light"></div>
      <div class="row toggles"><label class="tg"><input type="checkbox" id="tAwake" ${v.awake !== false ? 'checked' : ''}><span></span>Keep screen on</label></div>
      ${window.LitBars?.volume ? `<div class="row toggles"><label class="tg"><input type="checkbox" id="tVol" ${v.volume ? 'checked' : ''}><span></span>Volume buttons turn pages</label></div>` : ''}`;
    requestAnimationFrame(() => $$('.seg', el.sheetBody).forEach(moveIndicator));
  }
  function bindSettings() {
    let relayT = 0;
    const relay = (anim = true) => { clearTimeout(relayT); relayT = setTimeout(() => relayout(anim), 120); };
    el.sheet.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const v = Settings.v, d = b.dataset;
      if (d.theme) { $$('.sw', el.sheet).forEach(x => x.classList.toggle('on', x === b)); switchTheme(d.theme, e.clientX, e.clientY); haptic('tick'); return; }
      if (d.size) { v.size = clamp(v.size + +d.size, 14, 30); $('#fsz').value = v.size; Settings.save(); relay(); return; }
      const seg = b.closest('.seg');
      if (seg) {
        seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); moveIndicator(seg); haptic('tick');
        if (d.font) v.font = d.font;
        if (d.lh) v.lh = +d.lh;
        if (d.margin) v.margin = d.margin;
        if (d.foot) v.footer = d.foot;
        if (d.mode) { v.mode = d.mode; Settings.save(); relayout(false); demoTurn(); return; }
        Settings.save(); relay();
      }
    });
    el.sheet.addEventListener('input', e => {
      const v = Settings.v;
      if (e.target.id === 'fsz') { v.size = +e.target.value; Settings.save(); relay(); }
      if (e.target.id === 'spd') { v.speed = +e.target.value; Settings.save(); applyType(); }
      if (e.target.id === 'warm') { v.warm = +e.target.value; Settings.save(); applyComfort(); }
      if (e.target.id === 'bright') { v.dim = Math.round((1 - e.target.value) * 100) / 100; Settings.save(); applyComfort(); }
    });
    el.sheet.addEventListener('change', e => {
      const v = Settings.v, id = e.target.id;
      if (id === 'tJust') { v.justify = e.target.checked; relay(); }
      if (id === 'tHyph') { v.hyphens = e.target.checked; relay(); }
      if (id === 'tAwake') { v.awake = e.target.checked; keepAwake(); }
      if (id === 'tSpread') { v.spread = e.target.checked; relay(); }
      if (id === 'tVol') { v.volume = e.target.checked; volumeKeys(); }
      Settings.save();
    });
    // drag the sheet down to dismiss
    const grab = $('.grab', el.sheet);
    let sy = null, dy = 0;
    grab.addEventListener('pointerdown', e => { sy = e.clientY; dy = 0; grab.setPointerCapture(e.pointerId); el.sheet.style.transition = 'none'; });
    grab.addEventListener('pointermove', e => { if (sy == null) return; dy = Math.max(0, e.clientY - sy); el.sheet.style.transform = `translateY(${dy}px)`; });
    grab.addEventListener('pointerup', () => {
      if (sy == null) return; sy = null; el.sheet.style.transition = ''; el.sheet.style.transform = '';
      if (dy > 80) closeOverlays();
    });
  }
  async function demoTurn() { // show the new turn style straight away
    if (Settings.v.mode === 'scroll') return;
    await sleep(260);
    if (preparing) await preparing;
    if (L.nxt.loc) { await turn(1, { force: true }); }
  }

  // ---------------- highlights ----------------
  const offsetIn = (root, node, off) => { const r = document.createRange(); r.setStart(root, 0); r.setEnd(node, off); return r.toString().length; };
  function rangeIn(root, start, end) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let pos = 0, n, r = document.createRange(), s = false;
    while ((n = w.nextNode())) {
      const len = n.nodeValue.length;
      if (!s && pos + len >= start) { r.setStart(n, start - pos); s = true; }
      if (s && pos + len >= end) { r.setEnd(n, end - pos); return r; }
      pos += len;
    }
    return s ? r : null;
  }
  function wrapHighlight(root, h, fresh) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const t = []; let pos = 0, n;
    while ((n = w.nextNode())) {
      const a = pos, b = pos + n.nodeValue.length;
      if (b > h.start && a < h.end) t.push([n, Math.max(h.start, a) - a, Math.min(h.end, b) - a]);
      pos = b;
    }
    for (const [node0, a, b] of t) {
      let node = node0;
      if (!node.nodeValue.slice(a, b).trim()) continue;
      if (a > 0) node = node.splitText(a);
      if (b - a < node.nodeValue.length) node.splitText(b - a);
      const m = document.createElement('mark');
      m.className = `hl c-${h.color}${fresh ? ' fresh' : ''}`; m.dataset.id = h.id;
      node.parentNode.insertBefore(m, node); m.appendChild(node);
    }
  }
  function unwrapHighlight(root, id) {
    for (const m of root.querySelectorAll(`mark[data-id="${id}"]`)) { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); m.remove(); p.normalize(); }
  }
  function saveHighlights() { Store.set('hl.' + entry.id, highlights); }
  async function refreshVisible() {
    for (const k of ['cur', 'nxt', 'prv', 'flap']) if (L[k].loc) await setLayer(L[k], L[k].loc, true);
    if (Settings.v.mode === 'scroll') {
      for (const s of [...el.scroller.children]) {
        const c = await getChapter(+s.dataset.ci);
        s.querySelector('.chapter').replaceWith(c.root.cloneNode(true));
      }
    }
  }
  async function addHighlight(color) {
    const s = getSelection(); if (!s.rangeCount) return;
    const r = s.getRangeAt(0);
    const root = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer.closest('.chapter') : r.commonAncestorContainer.parentElement.closest('.chapter');
    if (!root) return;
    const ci = +root.dataset.ci;
    const h = { id: Math.random().toString(36).slice(2, 10), ci, start: offsetIn(root, r.startContainer, r.startOffset), end: offsetIn(root, r.endContainer, r.endOffset), color, text: r.toString().trim(), at: Date.now() };
    if (h.end <= h.start) return;
    s.removeAllRanges();
    highlights.push(h); saveHighlights();
    const c = await getChapter(ci);
    wrapHighlight(c.root, h, true); c.ver++;
    await refreshVisible();
    setTimeout(() => c.root.querySelectorAll('mark.fresh').forEach(m => m.classList.remove('fresh')), 900);
    haptic('light'); closePop();
  }
  async function recolor(id, color) {
    const h = highlights.find(x => x.id === id); if (!h) return;
    h.color = color; saveHighlights();
    const c = await getChapter(h.ci);
    c.root.querySelectorAll(`mark[data-id="${id}"]`).forEach(m => m.className = `hl c-${color}`); c.ver++;
    await refreshVisible(); closePop();
  }
  async function removeHighlight(id) {
    const h = highlights.find(x => x.id === id); if (!h) return;
    highlights = highlights.filter(x => x.id !== id); saveHighlights();
    const c = await getChapter(h.ci); unwrapHighlight(c.root, id); c.ver++;
    await refreshVisible(); closePop();
  }

  // the floating highlight palette
  function placePop(rect) {
    const p = el.pop, pr = p.getBoundingClientRect();
    let x = rect.left + rect.width / 2 - pr.width / 2, y = rect.top - pr.height - 12;
    if (y < 60) y = rect.bottom + 12;
    p.style.left = clamp(x, 8, innerWidth - pr.width - 8) + 'px';
    p.style.top = clamp(y, 8, innerHeight - pr.height - 8) + 'px';
  }
  function openSelPop() {
    const s = getSelection(); if (!s.rangeCount) return;
    const r = s.getRangeAt(0), rect = r.getBoundingClientRect();
    el.pop.dataset.mode = 'new'; delete el.pop.dataset.id;
    el.pop.classList.add('on');
    placePop(rect);
  }
  function openMarkPop(m) {
    el.pop.dataset.mode = 'edit'; el.pop.dataset.id = m.dataset.id;
    el.pop.classList.add('on');
    placePop(m.getBoundingClientRect());
  }
  // ---------------- dictionary (Wiktionary) ----------------
  let defRun = 0;
  // ---------------- links and footnotes ----------------
  const isNoteRef = a => /noteref/i.test((a.dataset.epubType || '') + ' ' + (a.getAttribute('role') || '')) ||
    /^[\[(]?\s*(\d{1,3}|[*†‡§¶]{1,3}|[a-z])\s*[\])]?$/i.test(a.textContent.trim());
  async function openLink(a) {
    const [path, frag] = a.dataset.href.split('#');
    const ci = book.spineIndex(path); if (ci < 0) return;
    const find = root => frag ? root.querySelector('#b' + ci + '-' + CSS.escape(frag)) : null;
    const go = () => { closeDefine(); jump(ci, 0, frag ? layer => { const n = find(layer.flow); return n ? pageOfNode(layer, n) : null; } : null); };
    if (!frag || !isNoteRef(a)) return go();
    // a footnote opens over the page, so the reader never loses the sentence
    const run = ++defRun;
    let n = find((await getChapter(ci)).root);
    if (run !== defRun) return;
    while (n && n.textContent.trim().length < 12 && n.parentElement) n = n.parentElement;
    const text = n?.textContent.replace(/\s+/g, ' ').replace(/\s*[↩↑⤴]\uFE0E?/g, '').replace(/^\s*[\[(]?\d{1,3}[\]).:]\s*/, '').trim(); // the card's title has the number
    if (!text || text.length > 1500) return go();
    const box = $('#define');
    const line = (tag, t, cls) => { const x = document.createElement(tag); x.textContent = t; if (cls) x.className = cls; box.append(x); return x; };
    box.textContent = ''; box.setAttribute('aria-label', 'Footnote');
    line('button', 'Close', 'btn').onclick = closeDefine;
    line('h3', 'Note ' + a.textContent.trim().replace(/[\[\]()]/g, ''));
    line('p', text);
    line('button', 'Go to note', 'btn note-go').onclick = go;
    box.classList.add('on'); haptic('light');
  }

  function closeDefine() { defRun++; $('#define').classList.remove('on'); }
  async function define(text) {
    const word = (text.trim().split(/\s+/)[0] || '').replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    if (!word) return;
    const run = ++defRun, box = $('#define');
    box.setAttribute('aria-label', 'Dictionary');
    const line = (tag, t) => { const n = document.createElement(tag); n.textContent = t; box.append(n); return n; };
    const head = () => { box.textContent = ''; const x = line('button', 'Close'); x.className = 'btn'; x.onclick = closeDefine; line('h3', word); };
    head(); line('p', 'Looking it up…'); box.classList.add('on');
    const tries = [...new Set([word, word.toLowerCase()])];
    for (const w of tries) {
      try {
        const data = JSON.parse(await Net.fetchText(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(w)}`));
        if (run !== defRun) return;
        head();
        const langs = data.en || Object.values(data)[0] || [];
        for (const part of langs.slice(0, 3)) {
          line('small', part.partOfSpeech || '');
          const ol = line('ol', '');
          for (const d of part.definitions || []) {
            const t = new DOMParser().parseFromString(d.definition || '', 'text/html').body.textContent.trim();
            if (t) { const li = document.createElement('li'); li.textContent = t; ol.append(li); }
            if (ol.children.length === 3) break;
          }
        }
        line('p', 'From Wiktionary').className = 'src';
        return;
      } catch {}
    }
    if (run !== defRun) return;
    head(); line('p', navigator.onLine === false ? 'You’re offline. Connect to look words up.' : 'No definition found.');
  }

  function closePop() { el.pop.classList.remove('on'); }
  function bindPop() {
    el.pop.addEventListener('pointerdown', e => e.preventDefault()); // keep the selection alive
    el.pop.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      const id = el.pop.dataset.id;
      if (b.dataset.color) { id ? recolor(id, b.dataset.color) : addHighlight(b.dataset.color); return; }
      if (b.dataset.act === 'note') return noteFromSelection(id);
      if (b.dataset.act === 'define') {
        const text = id ? highlights.find(h => h.id === id)?.text : getSelection().toString();
        closePop(); getSelection().removeAllRanges(); define(text || ''); return;
      }
      if (b.dataset.act === 'copy') {
        const text = id ? highlights.find(h => h.id === id)?.text : getSelection().toString();
        try { await navigator.clipboard.writeText(text || ''); toast('Copied'); } catch { toast('Copy is not available here'); }
        closePop(); return;
      }
      if (b.dataset.act === 'del' && id) removeHighlight(id);
      if (b.dataset.act === 'speak') { const t = id ? highlights.find(h => h.id === id)?.text : getSelection().toString(); TTS.sayOnce(t); closePop(); }
    });
    let selT = 0;
    document.addEventListener('selectionchange', () => {
      clearTimeout(selT);
      selT = setTimeout(() => {
        if (el.reader.hidden) return;
        const s = getSelection();
        if (s && !s.isCollapsed && s.toString().trim() && el.stage.contains(s.anchorNode)) openSelPop();
        else if (el.pop.dataset.mode === 'new') closePop();
      }, 220);
    });
  }

  // ---------------- read aloud ----------------
  const TTS = {
    on: false, paused: false, sents: [], idx: 0, ci: -1, gen: 0,
    supported: () => Speech.supported(),
    noVoice() { this.stop(); toast('There is no voice to read with. Add one in your device’s text-to-speech settings.', 6000); },
    async build(ci) {
      const c = await getChapter(ci); const text = c.root.textContent;
      let segs;
      try { segs = [...new Intl.Segmenter(book.lang || 'en', { granularity: 'sentence' }).segment(text)].map(s => ({ start: s.index, end: s.index + s.segment.length, text: s.segment })); }
      catch { segs = []; const re = /[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g; let m; while ((m = re.exec(text))) segs.push({ start: m.index, end: m.index + m[0].length, text: m[0] }); }
      this.sents = segs.map(s => { const lead = s.text.length - s.text.trimStart().length; return { start: s.start + lead, end: s.start + s.text.trimEnd().length, text: s.text.trim() }; }).filter(s => /\w/.test(s.text));
      this.ci = ci;
    },
    root() {
      if (Settings.v.mode === 'scroll') return el.scroller.querySelector(`.sc-sec[data-ci="${this.ci}"] .chapter`);
      return L.cur.loc && L.cur.loc.ci === this.ci ? L.cur.flow.querySelector('.chapter') : null;
    },
    pageOf(i) {
      const s = this.sents[i], root = this.root(); if (!s || !root) return null;
      const r = rangeIn(root, s.start, s.end); if (!r) return null;
      const rc = r.getClientRects()[0]; if (!rc) return null;
      return Math.floor((rc.left - L.cur.flow.getBoundingClientRect().left + 2) / step);
    },
    async start() {
      if (!this.supported()) { toast('Read aloud is not available on this device'); return; }
      if (book.fixedLayout) {
        if (entry.format !== 'pdf') return toast('Read aloud works with text books. Comic pages are pictures to Lit.', 4200);
        const id = entry.id;
        return toast('To hear this PDF, turn it into an EPUB first.', 5200, { label: 'Make EPUB', fn: () => Convert.start(id) });
      }
      this.on = true; this.paused = false; el.tts.classList.add('on'); el.reader.classList.add('speaking');
      this.syncBtn();
      await this.restartFromPage();
    },
    async restartFromPage() {
      const gen = ++this.gen;
      Speech.cancel();
      await this.build(loc.ci);
      if (gen !== this.gen) return;
      let i = 0;
      if (Settings.v.mode === 'scroll') {
        const root = this.root(), top = el.scroller.getBoundingClientRect().top + 40;
        while (i < this.sents.length - 1) { const r = rangeIn(root, this.sents[i].start, this.sents[i].end); const rc = r && r.getClientRects()[0]; if (rc && rc.bottom > top) break; i++; }
      } else {
        while (i < this.sents.length - 1) { const p = this.pageOf(i); if (p == null || p >= loc.p) break; i++; }
      }
      this.idx = i;
      if (!this.paused) this.speak(gen);
    },
    async speak(gen) {
      if (!this.on || this.paused || gen !== this.gen) return;
      const s = this.sents[this.idx];
      if (!s) { // chapter finished: move on
        if (loc.ci + 1 >= book.spine.length) { this.stop(); toast('Finished reading aloud'); return; }
        await jump(loc.ci + 1, 0, null, { noBack: true }); return; // jump restarts us
      }
      if (Settings.v.mode === 'scroll') {
        const root = this.root(); const r = root && rangeIn(root, s.start, s.end); const rc = r && r.getClientRects()[0];
        if (rc && (rc.bottom > innerHeight * 0.8 || rc.top < 60)) el.scroller.scrollBy({ top: rc.top - innerHeight * 0.3, behavior: 'smooth' });
      } else {
        const p = this.pageOf(this.idx);
        if (p != null && p > loc.p) {
          if (p === loc.p + 1 && !busy) { await new Promise(res => { turn(1, { fromTTS: true }); const t = setInterval(() => { if (!busy) { clearInterval(t); res(); } }, 50); }); }
          else { const n = pageCounts.get(loc.ci); loc.p = clamp(p, 0, n - 1); await render(); }
          if (gen !== this.gen) return;
        }
      }
      this.mark(s);
      Speech.speak(s.text, {
        rate: Settings.v.tts || 1, lang: book.lang || 'en',
        onend: () => { if (gen === this.gen && this.on && !this.paused) { this.idx++; this.speak(gen); } },
        onerror: () => { if (gen === this.gen) this.noVoice(); },
      });
    },
    mark(s) {
      try {
        const root = this.root(); if (!root || !window.Highlight || !CSS.highlights) return;
        const r = rangeIn(root, s.start, s.end); if (r) CSS.highlights.set('lectio-tts', new Highlight(r));
      } catch {}
    },
    toggle() {
      if (!this.on) return this.start();
      this.paused = !this.paused; this.gen++;
      if (this.paused) Speech.cancel(); else this.speak(this.gen);
      this.syncBtn();
    },
    stop() {
      this.on = false; this.paused = false; this.gen++;
      try { Speech.cancel(); CSS.highlights && CSS.highlights.delete('lectio-tts'); } catch {}
      el.tts.classList.remove('on'); el.reader.classList.remove('speaking');
    },
    rate() {
      const rates = [0.8, 1, 1.25, 1.5, 2];
      Settings.v.tts = rates[(rates.indexOf(Settings.v.tts) + 1) % rates.length] || 1; Settings.save();
      $('.rate', el.tts).textContent = Settings.v.tts + '×';
      if (this.on && !this.paused) { this.gen++; Speech.cancel(); this.speak(this.gen); }
    },
    syncBtn() { $('.pp', el.tts).innerHTML = icon(this.paused ? 'play' : 'pause'); el.tts.classList.toggle('paused', this.paused); },
    sayOnce(t) {
      if (!t) return;
      if (!this.supported()) return toast('Read aloud is not available on this device');
      if (this.on && !this.paused) this.toggle(); // pause the reading; Play picks it up again
      Speech.cancel();
      Speech.speak(t, { rate: Settings.v.tts || 1, onerror: () => this.noVoice() });
    },
  };

  // ---------------- open / close ----------------
  function init() {
    Object.assign(el, {
      reader: $('#reader'), stage: $('#stage'), book: $('#book'), scroller: $('#scroller'),
      fill: $('#r-fill'), thumb: $('#r-thumb'), track: $('#r-track'), ticks: $('#r-ticks'), bubble: $('#r-bubble'), scrub: $('#r-scrub'),
      chap: $('#r-chap'), left: $('#r-left'), pagesLeft: $('#r-pages'), pct: $('#r-pct'), ring: $('#r-ring'), title: $('#r-title'),
      contents: $('#contents'), toc: $('#toc'), hls: $('#hls'), sheet: $('#sheet'), sheetBody: $('#sheet-body'),
      scrim: $('#scrim'), pop: $('#hlpop'), tts: $('#tts'), favBtn: $('#r-fav'),
      ribbon: $('#ribbon'), markBtn: $('#r-mark'), mticks: $('#r-mticks'), bms: $('#bms'), backpill: $('#backpill'),
    });
    L = { cur: makeLayer(), nxt: makeLayer(), prv: makeLayer(), flap: makeLayer('flap') };
    measure = makeLayer('measure');
    const cast = $('.cast-band'), flapOuter = $('.flap-outer'), flapWrap = $('.flap-wrap'), flapShade = $('.flap-shade');
    el.book.prepend(L.cur.el, L.nxt.el, L.prv.el, measure.el);
    flapWrap.prepend(L.flap.el);
    engine = new Turn.Engine({ book: el.book, castBand: cast, flapOuter, flapWrap, flapShade });

    el.stage.addEventListener('pointerdown', onDown);
    el.stage.addEventListener('pointermove', onMove);
    el.stage.addEventListener('pointerup', onUp);
    el.stage.addEventListener('pointercancel', e => { if (g && g.drag) onUp(e); if (g && g.rubber) L.cur.el.style.transform = ''; g = null; });
    el.stage.addEventListener('wheel', onWheel, { passive: false });
    el.stage.addEventListener('click', e => { const a = e.target.closest('a[data-href]'); if (!a) return; e.preventDefault(); openLink(a); });
    el.scroller.addEventListener('scroll', onScroll, { passive: true });
    addEventListener('keydown', onKey);
    let rsT = 0;
    new ResizeObserver(() => { if (!book || el.reader.hidden) return; clearTimeout(rsT); rsT = setTimeout(() => relayout(false), 160); }).observe(el.stage);

    document.addEventListener('lit:type', () => { applyType(); if (book && !el.reader.hidden) relayout(false); });
    for (const node of [el.reader, $('#tts')]) new MutationObserver(volumeKeys).observe(node, { attributes: true, attributeFilter: ['hidden', 'class'] });
    addEventListener('lit:volume', e => { if (book && !el.reader.hidden) turn(e.detail); });
    $('#r-back').onclick = () => close();
    el.markBtn.onclick = () => toggleMark();
    el.favBtn.innerHTML = Favs.svg();
    $('#r-epub').onclick = () => { hideChrome(); TTS.stop(); Convert.start(entry.id); };
    el.favBtn.onclick = () => { Favs.toggle(entry.id, centreOf(el.favBtn)); paintFav(); springAnim(el.favBtn, [{ transform: 'scale(1.6)' }, { transform: 'none' }], 'pop'); };
    Notes.init(() => book && entry ? { book: entry.id, ci: loc.ci, p: loc.p, n: pageCounts.get(loc.ci) || 1, chapter: book.chapterTitle(loc.ci), progress: book.progressOf(loc.ci, pageFrac()), scroll: Settings.v.mode === 'scroll' } : null);
    $('#r-note').onclick = () => { hideChrome(); Notes.add(); };
    Zoom.init({ cancel: abortGesture, sharpen, soften });
    $('#r-zoom').onclick = () => { if (!Zoom.reset(true)) Zoom.key({ key: '+', preventDefault() {} }); };
    el.backpill.onclick = () => goBack();
    Bookmarks.onChange(id => { if (book && entry && id === entry.id) { paintRibbon(false); paintMarkTicks(); } });
    $('#r-toc').onclick = () => openContents('toc');
    $('#r-find').onclick = () => { openContents('find'); setTimeout(() => $('#find-q').focus(), 250); };
    $('#find-q').addEventListener('input', e => { clearTimeout(findT); findT = setTimeout(() => findInBook(e.target.value), 300); });
    document.addEventListener('visibilitychange', keepAwake);
    $('#r-set').onclick = () => { buildSettings(); openPanel(el.sheet); requestAnimationFrame(() => $$('.seg', el.sheet).forEach(moveIndicator)); };
    $('#r-tts').onclick = () => TTS.on ? TTS.stop() : TTS.start();
    $$('.tab', el.contents).forEach(b => b.onclick = () => setTab(b.dataset.tab));
    $('.pp', el.tts).onclick = () => TTS.toggle();
    $('.rate', el.tts).onclick = () => TTS.rate();
    $('.x', el.tts).onclick = () => TTS.stop();
    $('.rate', el.tts).textContent = (Settings.v.tts || 1) + '×';
    bindScrubber(); bindSettings(); bindPop();
  }

  async function open(ent, bk, closeCb) {
    entry = ent; book = bk; onClose = closeCb;
    highlights = Store.get('hl.' + ent.id, []);
    const pos = Store.get('pos.' + ent.id, null);
    loc = { ci: pos ? clamp(pos.ci, 0, book.spine.length - 1) : 0, p: 0, frac: pos ? pos.frac : 0 };
    el.title.textContent = book.title;
    $('#r-epub').hidden = ent.format !== 'pdf';
    paintFav(); Zoom.reset(false);
    el.reader.hidden = false; document.body.classList.add('reading');
    applyTheme(); el.backpill.hidden = true; backTo = null;
    el.reader.dir = book.dir === 'rtl' ? 'rtl' : 'ltr';
    for (const k in L) { L[k].ci = -1; L[k].loc = null; L[k].flow.replaceChildren(); }
    drawTicks();
    layoutToken++; pageCounts.clear(); colCounts.clear();
    applyType(); computeSize(); clearFind(); applyComfort();
    await document.fonts.ready;
    if (Settings.v.mode === 'scroll') await enterScroll(loc.frac || 0);
    else { leaveScroll(); const n = await pages(loc.ci); loc.p = clamp(Math.round((loc.frac || 0) * n), 0, n - 1); await render(); }
    if (!Store.get('hinted', false)) { setTimeout(() => toast('Swipe or tap the edges to turn. Tap the middle for the menu.', 3600), 900); Store.set('hinted', true); }
  }
  function pageRect() { // where the page sits on screen (for the open/close animation)
    const s = el.stage.getBoundingClientRect(); applyType(); computeSize();
    return { left: s.left + (s.width - W) / 2, top: s.top + (s.height - H) / 2, width: W, height: H };
  }
  let closing = false;
  async function close() {
    if (!book || closing) return; // a second Back while the book is still shutting
    closing = true;
    TTS.stop(); closeOverlays(); Notes.close(); Zoom.reset(false); soften(); cancelTurn(); hideChrome(); savePos();
    const b = book, ent = entry;
    document.body.classList.remove('reading');
    if (onClose) await onClose(ent, globalFrac());
    el.reader.hidden = true; keepAwake();
    for (const k in L) { L[k].flow.replaceChildren(); L[k].ci = -1; }
    leaveScroll();
    b.destroy(); book = null; entry = null;
    closing = false;
  }

  // Android back and Escape close one thing at a time
  function back() { if (Notes.close() || closeOverlays() || Zoom.reset(true)) return; close(); }

  return {
    back, init, open, close, pageRect, closeOverlays, goToMark, isOpen: () => !!book, bookId: () => entry && entry.id,
    prepare: () => { applyType(); },
    overlayOpen: () => [el.contents, el.sheet].some(p => p.classList.contains('on')) || el.pop.classList.contains('on'),
  };
})();
