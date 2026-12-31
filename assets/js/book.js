/* The site is one book. Scrolling turns its leaves; each page inks itself as it
   lands. On narrow screens it shows one page at a time; with reduced motion or a
   very short window it becomes a plain column of pages. No dependencies. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const html = document.documentElement;
  const book = $('[data-book]'), desk = $('[data-desk]'), snaps = $('[data-snaps]');
  const pages = $$('.pg', book);
  html.classList.add('js');

  /* ================= ink for words ================= */
  // Headlines bleed in letter by letter, paragraphs word by word.
  function split(el, perLetter) {
    let i = 0;
    const walk = node => [...node.childNodes].forEach(c => {
      if (c.nodeType === 1) return walk(c);
      if (c.nodeType !== 3) return;
      const frag = document.createDocumentFragment();
      c.textContent.split(/(\s+)/).forEach(w => {
        if (!w) return;
        if (/^\s+$/.test(w)) return frag.append(' ');
        const word = document.createElement('span'); word.className = 'w';
        if (perLetter) [...w].forEach(ch => { const s = document.createElement('span'); s.className = 'l'; s.style.setProperty('--i', i++); s.textContent = ch; word.append(s); });
        else { word.style.setProperty('--i', i++); word.textContent = w; }
        frag.append(word);
      });
      c.replaceWith(frag);
    });
    walk(el);
  }
  if (!still.matches) {
    $$('[data-bleed]').forEach(el => split(el, true));
    $$('p[data-write]').forEach(el => split(el, false));
  }
  $$('ul[data-write] li').forEach((li, i) => li.style.setProperty('--i', i));

  /* ================= drawings ================= */
  const drawings = new Map(pages.map(p => [p, window.Ink ? $$('[data-draw]', p).map(h => new Ink.Drawing(h)) : []]));
  const inkHooks = new Map(), dryHooks = new Map();   // page -> extra things that happen when inked / left
  const onInk = (el, on, off) => { const p = el.closest('.pg'); inkHooks.set(p, on); if (off) dryHooks.set(p, off); };
  function ink(p) {
    if (p.classList.contains('inked')) return;
    p.classList.add('inked');
    drawings.get(p).forEach(d => d.play(.15));
    inkHooks.get(p)?.();
  }
  function dry(p) {
    if (!p.classList.contains('inked') || p.classList.contains('cover')) return;
    p.classList.remove('inked');
    drawings.get(p).forEach(d => d.reset());
    dryHooks.get(p)?.();
  }

  /* ================= the book ================= */
  let mode = '', leaves = [], views = [], cur = 0, target = 0, step = innerHeight, raf = 0, lastT = 0, settled = -1;
  const bar = $('[data-bar]'), folio = $('[data-folio]'), ticks = $('[data-ticks]'), under = $('[data-under]');

  const wanted = () => still.matches || innerHeight < 500 ? 'flat' : innerWidth < 820 || innerWidth / innerHeight < 1 ? 'single' : 'spread';

  function teardown() {
    pages.forEach(p => { p.classList.remove('base-l', 'base-r'); p.removeAttribute('inert'); book.append(p); });
    leaves.forEach(l => l.el.remove());
    $$('.boards,.edge', book).forEach(e => e.remove());
    leaves = []; snaps.textContent = ''; book.style.cssText = ''; flatIO?.disconnect();
  }
  let flatIO = null;
  function build() {
    const next = wanted();
    if (next === mode) { measure(); return; }
    const at = mode ? currentPage() : 0;
    teardown(); mode = next; settled = -1;
    html.classList.toggle('booked', mode !== 'flat');
    html.dataset.mode = mode;
    if (mode === 'flat') {
      flatIO = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? ink(e.target) : 0), { threshold: .15 });
      // with motion turned off there is nothing to wait for: every drawing is there from the start
      pages.forEach(p => p.classList.contains('blank') || (still.matches ? queueMicrotask(() => ink(p)) : flatIO.observe(p)));
      views = pages.slice(1).map(p => [p]);
    } else {
      const boards = document.createElement('div'); boards.className = 'boards'; book.prepend(boards);
      const leaf = (front, back) => {
        const el = document.createElement('div'); el.className = 'leaf';
        const f = document.createElement('div'); f.className = 'face front'; f.append(front);
        const b = document.createElement('div'); b.className = 'face back'; if (back) b.append(back);
        el.append(f, b); book.append(el);
        leaves.push({ el, f, b, t: -1 });
      };
      if (mode === 'spread') {
        views = [];
        for (let i = 0; i < pages.length; i += 2) views.push([pages[i], pages[i + 1]]);
        pages[0].classList.add('base-l'); pages[pages.length - 1].classList.add('base-r');
        for (let k = 0; k < views.length - 1; k++) leaf(views[k][1], views[k + 1][0]);
        ['edge l', 'edge r'].forEach(c => { const e = document.createElement('div'); e.className = c; book.append(e); });
      } else {
        views = pages.slice(1).map(p => [p]);
        pages[0].remove();
        pages[pages.length - 1].classList.add('base-r');
        for (let k = 0; k < views.length - 1; k++) leaf(views[k][0], null);
      }
      for (let i = 0; i < views.length; i++) { const s = document.createElement('div'); s.className = 'snap'; snaps.append(s); }
    }
    ticks.textContent = '';
    let prev = '';
    views.forEach((v, i) => {
      const name = v[v.length - 1].dataset.ch;
      if (name === prev) return;
      prev = name;
      const b = document.createElement('button'); b.title = name; b.setAttribute('aria-label', 'Go to ' + name); b.dataset.i = i; ticks.append(b);
    });
    measure();
    goTo(viewOf(pages[Math.max(1, at)] || pages[1]), true);
  }
  const viewOf = page => Math.max(0, views.findIndex(v => v.includes(page)));
  const currentPage = () => { const v = views[clamp(Math.round(cur), 0, views.length - 1)]; return v ? pages.indexOf(v[v.length - 1]) : 1; };

  function measure() {
    if (mode !== 'flat') {
      step = snaps.firstElementChild?.offsetHeight || innerHeight;
      // the page box: as large as the desk allows, in book proportions
      const W = desk.clientWidth, H = desk.clientHeight;
      let w, h;
      if (mode === 'spread') { h = Math.min(H, 760); w = Math.min(W, h * 1.5, 1180); h = Math.min(h, w / 1.3); }
      else { w = Math.min(W, 480); h = Math.min(H, w * 2.05); }
      book.style.width = Math.round(w) + 'px'; book.style.height = Math.round(h) + 'px';
      target = scrollY / step; cur = target;
    }
    fit();
    render(true);
  }
  // Safety net: if a page's words don't fit, set them a little smaller.
  function fit() {
    $$('.pg-in', book).forEach(el => {
      el.style.removeProperty('--fit');
      if (mode === 'flat') return;
      let f = 1;
      while (el.scrollHeight > el.clientHeight + 2 && f > .66) { f -= .04; el.style.setProperty('--fit', f.toFixed(2)); }
    });
  }

  function place(force) {
    const N = leaves.length;
    leaves.forEach((l, k) => {
      const t = clamp(cur - k, 0, 1);
      const moving = t > .001 && t < .999;
      // only the sheets near the reader are painted; this depends on where the reader is,
      // so it is checked even for sheets that have not moved
      const shown = Math.abs(k - cur + .5) < 2.6 || moving;
      if (shown !== l.shown) { l.shown = shown; l.el.style.visibility = shown ? '' : 'hidden'; }
      if (!force && Math.abs(t - l.t) < .0004) return;
      l.t = t;
      const turned = t > .5;
      // ease the hinge so the sheet lifts, swings and settles
      const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const lift = Math.sin(Math.PI * t);
      l.el.style.transform = mode === 'spread'
        ? `translateZ(${(lift * 60).toFixed(1)}px) rotateY(${(-180 * e).toFixed(2)}deg) skewY(${(-lift * 1.6).toFixed(2)}deg)`
        : `rotateY(${(-115 * e).toFixed(2)}deg) skewY(${(-lift * 1.4).toFixed(2)}deg)`;
      l.el.style.zIndex = moving ? 3000 - Math.round(Math.abs(k - cur + .5) * 10) : turned ? 100 + k : 2000 - k;
      l.el.style.setProperty('--sh', lift.toFixed(3));
      l.el.style.opacity = mode === 'single' ? clamp((1 - t) * 3, 0, 1).toFixed(3) : 1;
      l.el.classList.toggle('turned', turned);
    });
    if (mode === 'spread') {
      const open = clamp(cur, 0, 1);
      book.style.setProperty('--open', open.toFixed(4));
      book.style.setProperty('--shift', ((1 - open) * -25).toFixed(3) + '%');
      book.style.setProperty('--el', (N ? clamp(cur / N, 0, 1) : 0).toFixed(3));
    }
  }

  function render(force) {
    if (mode === 'flat') { pages.forEach(p => p.classList.contains('cover') && ink(p)); paintBar(); return; }
    place(force);
    paintBar();
    const near = Math.round(cur);
    if (Math.abs(cur - near) < .3 && near !== settled && views[near]) {
      const first = settled < 0;
      settled = near;
      views.forEach((v, i) => v.forEach(p => {
        const here = i === near;
        p.toggleAttribute('inert', !here);
        if (here) ink(p); else if (Math.abs(i - near) > 0) dry(p);
      }));
      if (!first) splash();
    }
  }
  function paintBar() {
    const i = clamp(Math.round(mode === 'flat' ? flatIndex() : cur), 0, views.length - 1);
    const name = views[i]?.[views[i].length - 1].dataset.ch || 'Cover';
    if (folio.textContent !== name) folio.textContent = name;
    const marks = $$('button', ticks);
    let on = 0;
    marks.forEach((b, k) => { if (+b.dataset.i <= i) on = k; });
    marks.forEach((b, k) => { b.classList.toggle('on', k === on); b.classList.toggle('done', k < on); });
    document.body.classList.toggle('at-cover', i === 0 && (mode === 'flat' ? scrollY < innerHeight * .5 : cur < .4));
    document.body.classList.toggle('at-end', i === views.length - 1);
  }
  const flatIndex = () => { let i = 0; views.forEach((v, k) => { if (v[0].getBoundingClientRect().top < innerHeight * .5) i = k; }); return i; };

  let tween = null; // a turn asked for by a tap
  function loop(now) {
    const dt = Math.min(50, now - lastT || 16); lastT = now;
    if (tween && Math.abs(target - tween.to) > .01) tween = null; // the reader scrolled: follow the finger
    if (tween) {
      const k = clamp((now - tween.t0) / 380, 0, 1);
      cur = tween.from + (tween.to - tween.from) * (1 - Math.pow(1 - k, 3));
      if (k === 1) { cur = target = tween.to; tween = null; }
    } else {
      cur += (target - cur) * (1 - Math.pow(1 - .2, dt / 16.7));
      if (Math.abs(target - cur) < .002) cur = target;
    }
    render();
    raf = cur === target ? 0 : requestAnimationFrame(loop);
  }
  function onScroll() {
    if (mode === 'flat') return paintBar();
    target = scrollY / step;
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(loop); }
  }
  function goTo(i, instant) {
    i = clamp(i, 0, views.length - 1);
    if (mode === 'flat') { views[i][0].scrollIntoView({ behavior: instant ? 'auto' : 'smooth', block: 'start' }); return; }
    if (instant) { scrollTo({ top: i * step, behavior: 'instant' }); target = cur = i; render(true); return; }
    // A tapped turn starts on this frame and takes a set, short time. The browser's
    // own smooth scroll, followed by the easing below, took several times as long.
    tween = { from: cur, to: i, t0: performance.now() };
    scrollTo({ top: i * step, behavior: 'instant' }); target = i;
    if (!raf) raf = requestAnimationFrame(loop);
  }
  const here = () => mode === 'flat' ? flatIndex() : Math.round(target);
  const turn = d => goTo(here() + d);

  /* ---------- controls ---------- */
  addEventListener('scroll', onScroll, { passive: true });
  let rt = 0;
  let wide = innerWidth, tall = innerHeight;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (document.activeElement?.tagName === 'INPUT') return;
      const small = innerWidth === wide && Math.abs(innerHeight - tall) < 160;
      wide = innerWidth; tall = innerHeight;
      if (small) measure(); else build();
    }, 140);
  });
  still.addEventListener?.('change', build);
  document.addEventListener('click', e => {
    if (e.target.closest('[data-next]')) return turn(1);
    if (e.target.closest('[data-prev]')) return turn(-1);
    const tick = e.target.closest('[data-ticks] button'); if (tick) return goTo(+tick.dataset.i);
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); return goTo(viewOf(document.getElementById(go.dataset.go))); }
  });
  addEventListener('keydown', e => {
    if (mode === 'flat' || e.target.closest?.('input,textarea,#modeBook')) return;
    const fwd = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.target.closest('button,a'));
    const back = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key);
    if (fwd || back) { e.preventDefault(); turn(fwd ? 1 : -1); }
    if (e.key === 'Home') { e.preventDefault(); goTo(0); }
    if (e.key === 'End') { e.preventDefault(); goTo(views.length - 1); }
  });
  // a sideways swipe turns the page too
  let sw = null;
  desk.addEventListener('touchstart', e => { sw = e.target.closest('[data-noswipe]') ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, at: here() }; }, { passive: true });
  desk.addEventListener('touchend', e => {
    if (!sw || mode === 'flat') return;
    const dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) goTo(sw.at + (dx < 0 ? 1 : -1));
    sw = null;
  }, { passive: true });

  /* ================= ink in the air ================= */
  const cv = $('.dust'), ctx = cv.getContext('2d');
  let parts = [], cw = 0, ch = 0;
  function sizeCanvas() {
    const d = Math.min(devicePixelRatio || 1, 2);
    cw = innerWidth; ch = innerHeight; cv.width = cw * d; cv.height = ch * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  const GLYPHS = ['a', 'g', '&', '¶', 'Q', 'e', 'fi', '“', '*', 'y', '?'];
  const motes = Array.from({ length: Math.min(34, Math.round(innerWidth / 40)) }, (_, i) => ({
    g: i % 2 ? GLYPHS[i % GLYPHS.length] : '', x: Math.random(), y: Math.random(), s: i % 2 ? 14 + Math.random() * 22 : .6 + Math.random() * 1.4,
    v: .00012 + Math.random() * .0004, t: Math.random() * 6, a: i % 2 ? .07 + Math.random() * .08 : .2 + Math.random() * .4,
  }));
  function splash() {
    if (still.matches || mode === 'flat') return;
    const r = book.getBoundingClientRect(), x = mode === 'spread' ? r.left + r.width / 2 : r.left + 6;
    for (let i = 0; i < 16; i++) parts.push({ x, y: Math.random() < .5 ? r.top : r.bottom, vx: (Math.random() - .5) * 5, vy: (Math.random() - .5) * 4, r: 1 + Math.random() * 3, life: 1 });
  }
  function air() {
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#ffd9a8';
    for (const m of motes) {
      m.t += .008; m.y -= m.v; if (m.y < -.05) { m.y = 1.05; m.x = Math.random(); }
      ctx.globalAlpha = m.a * (.7 + .3 * Math.sin(m.t * 2));
      const x = m.x * cw + Math.sin(m.t) * 16, y = m.y * ch;
      if (m.g) { ctx.font = `italic ${m.s | 0}px Fraunces, serif`; ctx.fillText(m.g, x, y); }
      else { ctx.beginPath(); ctx.arc(x, y, m.s, 0, 6.3); ctx.fill(); }
    }
    ctx.fillStyle = '#8fa2ef';
    parts = parts.filter(p => (p.life -= .022) > 0);
    for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += .14; ctx.globalAlpha = p.life * .8; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, 6.3); ctx.fill(); }
    ctx.globalAlpha = 1;
    requestAnimationFrame(air);
  }
  sizeCanvas(); addEventListener('resize', sizeCanvas);
  if (!still.matches) requestAnimationFrame(air);

  // the lamp follows your hand
  const lamp = $('.lamp');
  if (!still.matches) addEventListener('pointermove', e => { lamp.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`; lamp.classList.add('on'); }, { passive: true });

  // a drop of ink wherever you touch the paper
  book.addEventListener('pointerdown', e => {
    const p = e.target.closest('.pg-in');
    if (!p || still.matches || e.target.closest('button,a,input,label,[data-noswipe]')) return;
    const r = p.getBoundingClientRect(), NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '-50 -50 100 100'); s.setAttribute('class', 'blot');
    const path = document.createElementNS(NS, 'path');
    let d = Ink.blob(0, 0, 24, 1 + (Math.random() * 9999 | 0));
    for (let i = 0; i < 6; i++) { const a = Math.random() * 6.3, q = 30 + Math.random() * 14; d += Ink.blob(Math.cos(a) * q, Math.sin(a) * q, 1.5 + Math.random() * 3, 5 + i * 31); }
    path.setAttribute('d', d); s.append(path);
    s.style.left = (e.clientX - r.left) * (p.offsetWidth / r.width) + 'px';
    s.style.top = (e.clientY - r.top) * (p.offsetHeight / r.height) + p.scrollTop + 'px';
    p.append(s);
    s.addEventListener('animationend', () => s.remove());
  });

  /* ================= the features, to try ================= */
  // I · tap the middle for the menu
  const screen = $('.ph-screen'), phone = $('[data-phone]');
  let demoT = 0;
  const menu = on => { screen.classList.toggle('menu', on); screen.setAttribute('aria-pressed', on); };
  screen.addEventListener('click', () => { clearTimeout(demoT); phone.classList.add('tried'); menu(!screen.classList.contains('menu')); });
  onInk(screen, () => { demoT = setTimeout(() => { if (!phone.classList.contains('tried')) menu(true); }, 1800); }, () => { clearTimeout(demoT); if (!phone.classList.contains('tried')) menu(false); });

  // II · page turns
  const modeEl = $('#modeBook');
  let curl = null;
  if (window.Curlbook) {
    curl = new Curlbook(modeEl);
    modeEl.classList.add('small');
    const tabs = $$('[data-mode][role=tab]');
    tabs.forEach(t => t.addEventListener('click', () => {
      tabs.forEach(x => x.setAttribute('aria-selected', x === t));
      curl.setMode(t.dataset.mode);
      if (mode === 'single') turn(1);
      if (t.dataset.mode !== 'scroll') setTimeout(() => curl.next(), mode === 'single' ? 900 : 200);
    }));
    $$('[data-turn]').forEach(b => b.addEventListener('click', () => b.dataset.turn === 'next' ? curl.next() : curl.prev()));
    let hintT = 0;
    onInk(modeEl, () => { curl.layout(); curl.render(); hintT = setInterval(() => curl.hint(), 3600); setTimeout(() => curl.hint(), 700); }, () => clearInterval(hintT));
  }

  // III · where you are
  const scrub = $('.scrub');
  const CHAPS = ['The hundred stairs', 'Salt and brass', 'The supply boat', 'The letter', 'Night watch', 'The long winter', 'Gulls', 'The nod', 'A visitor', 'Home'];
  function paintPos() {
    const v = +scrub.value, total = 300, at = Math.round(v / 100 * total), ci = Math.min(9, Math.floor(v / 10)), left = v >= 100 ? 0 : Math.max(0, (ci + 1) * 30 - at - 1);
    const mins = Math.round((total - at) * .94);
    $('[data-pct]').textContent = v + '%';
    $('[data-chapname]').textContent = `Chapter ${ci + 1} · ${CHAPS[ci]}`;
    $('[data-pl]').textContent = left + (left === 1 ? ' page' : ' pages');
    $('[data-bl]').textContent = (total - at) + ' pages';
    $('[data-tl]').textContent = mins < 60 ? mins + ' min' : `${Math.floor(mins / 60)} h ${mins % 60} min`;
    scrub.style.setProperty('--v', v + '%');
  }
  let scrubRaf = 0;
  scrub.addEventListener('input', () => { cancelAnimationFrame(scrubRaf); paintPos(); });
  onInk(scrub, () => {
    if (still.matches) return;
    const t0 = performance.now();
    const go = now => { const q = clamp((now - t0 - 500) / 1600, 0, 1); scrub.value = Math.round(4 + 30 * (1 - Math.pow(1 - q, 3))); paintPos(); if (q < 1) scrubRaf = requestAnimationFrame(go); };
    scrubRaf = requestAnimationFrame(go);
  }, () => cancelAnimationFrame(scrubRaf));
  paintPos();

  // IV · highlights and the ribbon
  const sents = $$('.sent'), inkBtns = $$('[data-hl]');
  let hl = 'sun', markT = 0;
  inkBtns.forEach(b => b.addEventListener('click', () => { hl = b.dataset.hl; inkBtns.forEach(x => x.setAttribute('aria-checked', x === b)); sents.filter(s => s.dataset.on).forEach(s => s.dataset.on = hl); }));
  sents.forEach(s => s.addEventListener('click', () => { if (s.dataset.on === hl) delete s.dataset.on; else s.dataset.on = hl; }));
  const ribbon = $('.ribbon'), ribbonBtn = $('[data-ribbon]');
  const drop = on => { ribbon.classList.toggle('on', on); ribbonBtn.setAttribute('aria-pressed', on); ribbonBtn.textContent = on ? 'Lift the ribbon' : 'Drop a ribbon'; };
  ribbonBtn.addEventListener('click', () => { const on = !ribbon.classList.contains('on'); drop(on); if (on && mode === 'single') turn(1); });
  onInk(sents[0], () => { markT = setTimeout(() => { sents[1].dataset.on = hl; drop(true); }, 900); }, () => clearTimeout(markT));

  // V · search and dictionary
  const find = $('.find input'), dictP = $('[data-dict]'), found = $('[data-findn]');
  const baseHTML = dictP.innerHTML;
  function search(q) {
    dictP.innerHTML = baseHTML;
    q = q.trim();
    if (q.length < 2) { found.textContent = ''; return; }
    let n = 0;
    const walker = document.createTreeWalker(dictP, NodeFilter.SHOW_TEXT), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const text = node.data, low = text.toLowerCase(), want = q.toLowerCase();
      let at = low.indexOf(want), last = 0;
      if (at < 0) return;
      const frag = document.createDocumentFragment();
      while (at >= 0) {
        const m = document.createElement('mark'); m.className = 'hit'; m.textContent = text.slice(at, at + q.length); m.style.setProperty('--i', n++);
        frag.append(text.slice(last, at), m); last = at + q.length; at = low.indexOf(want, last);
      }
      frag.append(text.slice(last)); node.replaceWith(frag);
    });
    found.textContent = n ? `${n} ${n === 1 ? 'match' : 'matches'}${mode === 'single' ? ', over the page' : ''}` : 'No matches. Try “light”.';
  }
  let typeT = 0;
  find.addEventListener('input', () => { clearInterval(typeT); search(find.value); });
  find.addEventListener('keydown', e => { if (e.key === 'Enter') { find.blur(); if (mode === 'single') turn(1); } });
  onInk(find, () => {
    if (find.value) return;
    if (still.matches) { find.value = 'light'; return search(find.value); }
    let i = 0;
    typeT = setInterval(() => { find.value = 'light'.slice(0, ++i); search(find.value); if (i >= 5) clearInterval(typeT); }, 190);
  }, () => clearInterval(typeT));
  const DEF = {
    lamp: ['noun', 'A vessel that gives light by burning oil or gas, or by electricity.'],
    gallery: ['noun', 'A narrow balcony running round the outside of a lighthouse lantern.'],
    mariner: ['noun', 'A sailor; someone who makes a living on the sea.'],
  };
  const card = $('[data-card]');
  dictP.addEventListener('click', e => {
    const w = e.target.closest('.word'); if (!w) return;
    const [part, def] = DEF[w.dataset.w];
    $('[data-dw]').textContent = w.dataset.w; $('[data-dp]').textContent = part; $('[data-dd]').textContent = def;
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
  });
  onInk(dictP, () => { card.classList.add('pop'); if (find.value) search(find.value); }, () => card.classList.remove('pop'));

  // VI · light: the whole book takes the new paper
  const THEMES = [
    ['Paper', '#f6f1e7', '#2a2723', '#9a5b16'], ['Sepia', '#f1e6d0', '#3a2e22', '#8e4f12'], ['Sage', '#e4ebdd', '#2e3a30', '#3f6b45'],
    ['Rose', '#f6e6e6', '#4a2a33', '#a8365f'], ['Dusk', '#1c1a21', '#e3dccf', '#e0b07a'], ['Night', '#000000', '#c9c2b6', '#c9a57a'],
  ];
  const sw8 = $('.swatches');
  THEMES.forEach(([name, pg, fg, ac], i) => {
    const b = document.createElement('button');
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', i === 0); b.style.cssText = `--sw:${pg};--swi:${fg}`; b.innerHTML = `<span>Aa</span><small>${name}</small>`;
    b.addEventListener('click', e => {
      $$('button', sw8).forEach(x => x.setAttribute('aria-checked', x === b));
      const apply = () => { const s = html.style; s.setProperty('--paper', pg); s.setProperty('--fg', fg); s.setProperty('--pa', ac); html.classList.toggle('dark-paper', i >= 4); };
      if (still.matches || !book.animate) return apply();
      const r = book.getBoundingClientRect(), bb = b.getBoundingClientRect();
      const x = (e.clientX || bb.left + bb.width / 2) - r.left, y = (e.clientY || bb.top + bb.height / 2) - r.top;
      const flood = document.createElement('div'); flood.className = 'flood'; flood.style.background = pg; book.append(flood);
      const R = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) * (r.width / book.offsetWidth || 1);
      flood.animate([{ clipPath: `circle(0px at ${x}px ${y}px)`, opacity: .95 }, { clipPath: `circle(${R * 1.3}px at ${x}px ${y}px)`, opacity: .95 }], { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).onfinish = () => {
        apply();
        flood.animate([{ opacity: .95 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).onfinish = () => flood.remove();
      };
    });
    sw8.append(b);
  });
  $('[data-warm]').addEventListener('input', e => html.style.setProperty('--warm', e.target.value / 100));
  $('[data-bright]').addEventListener('input', e => html.style.setProperty('--dim', 1 - e.target.value / 100));

  // VII · read aloud
  const ss = $$('[data-aloud] .s'), play = $('[data-play]'), aloudPg = play.closest('.pg');
  let si = 0, autoT = 0, speaking = false, voice = 0;   // voice: which reading is current
  const light = i => ss.forEach((s, k) => s.classList.toggle('now', k === i));
  const auto = () => { clearInterval(autoT); if (still.matches) return; light(si = 0); autoT = setInterval(() => light(si = (si + 1) % ss.length), 2300); };
  function stop(quiet) {
    if (!speaking) return;
    speaking = false; voice++; speechSynthesis.cancel(); play.textContent = 'Play it to me'; play.setAttribute('aria-pressed', 'false'); aloudPg.classList.remove('speaking');
    if (!quiet) auto();
  }
  play.addEventListener('click', () => {
    if (speaking) return stop();
    if (!('speechSynthesis' in window)) return auto();
    clearInterval(autoT); speaking = true; speechSynthesis.cancel();
    play.textContent = 'Stop'; play.setAttribute('aria-pressed', 'true'); aloudPg.classList.add('speaking');
    const mine = ++voice;
    const say = i => {
      if (!speaking || mine !== voice) return;
      if (i >= ss.length) return stop();
      light(i);
      const u = new SpeechSynthesisUtterance(ss[i].textContent); u.lang = 'en-GB'; u.rate = .96;
      u.onend = () => say(i + 1); u.onerror = () => { if (mine === voice) stop(); };
      speechSynthesis.speak(u);
    };
    say(0);
  });
  onInk(play, auto, () => { clearInterval(autoT); stop(true); });
  addEventListener('pagehide', () => stop(true));

  // VIII · the shelf, four ways
  const BOOKS = [['Moby-Dick', 'Melville', 205, 62], ['Persuasion', 'Austen', 335, 0], ['Frankenstein', 'Shelley', 150, 18], ['The Odyssey', 'Homer', 28, 0], ['Walden', 'Thoreau', 90, 40], ['Dracula', 'Stoker', 355, 0]];
  const lib = $('[data-lib]');
  lib.innerHTML = BOOKS.map(([t, a, h, p], i) => `<div class="bk" style="--h:${h};--p:${p}%;--i:${i}"><span class="cv"><b>${t}</b></span><span class="meta"><b>${t}</b><small>${a}${p ? ` · ${p}% read` : ''}</small></span></div>`).join('');
  $$('[data-view]').forEach(b => b.addEventListener('click', () => {
    $$('[data-view]').forEach(x => x.setAttribute('aria-checked', x === b));
    const items = $$('.bk', lib), from = items.map(x => [x.offsetLeft, x.offsetTop, x.offsetWidth]);
    lib.className = 'lib ' + b.dataset.view;
    if (still.matches) return;
    items.forEach((x, i) => {
      const [l, t, w] = from[i];
      x.animate([{ transform: `translate(${l - x.offsetLeft}px,${t - x.offsetTop}px) scale(${Math.min(1.6, w / x.offsetWidth)})` }, { transform: 'none' }], { duration: 620, delay: i * 35, easing: 'cubic-bezier(.2,.9,.25,1.12)', fill: 'backwards' });
    });
  }));
  const getBook = $('[data-getbook]');
  let dlT = 0;
  const resetGet = () => { clearTimeout(dlT); getBook.className = 'btn getbook'; $('span', getBook).textContent = 'Get “The Time Machine”'; };
  getBook.addEventListener('click', () => {
    if (getBook.classList.contains('busy') || getBook.classList.contains('done')) return resetGet();
    getBook.classList.add('busy'); $('span', getBook).textContent = 'Downloading…';
    dlT = setTimeout(() => { getBook.classList.replace('busy', 'done'); $('span', getBook).textContent = '✓ On your shelf'; }, 800);
  });
  onInk(getBook, () => {}, resetGet);

  // IX · insight cards and the three-tap quiz
  const INSIGHTS = [
    ['Meditations', 'Events don’t upset you. Your story about them does.'],
    ['Walden', 'Simplify, and keep the difference.'],
    ['The Art of War', 'The best win is the fight you never have to have.'],
  ];
  const cards = $('[data-cards]');
  cards.innerHTML = INSIGHTS.map(([t, k], i) => `<button class="fc" aria-pressed="false" style="--i:${i}"><span class="fc-in"><span class="f1"><small>Insight</small><b>${t}</b></span><span class="f2">${k}</span></span></button>`).join('');
  cards.addEventListener('click', e => { const c = e.target.closest('.fc'); if (c) c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true'); });

  const QS = [
    ['mood', 'What are you in the mood for?', [['adventure', 'Adventure'], ['love', 'Love and manners'], ['eerie', 'Something eerie'], ['ideas', 'Big ideas']]],
    ['time', 'How much time do you have?', [['evening', 'An evening'], ['weekend', 'A weekend'], ['season', 'A season']]],
    ['place', 'Pick a place to be.', [['sea', 'At sea'], ['house', 'A country house'], ['city', 'A foggy city']]],
  ];
  const RECS = [
    ['Treasure Island', 'Robert Louis Stevenson', 'adventure', 'weekend', 'sea'], ['Moby-Dick', 'Herman Melville', 'adventure', 'season', 'sea'],
    ['Persuasion', 'Jane Austen', 'love', 'evening', 'sea'], ['Pride and Prejudice', 'Jane Austen', 'love', 'weekend', 'house'],
    ['Dr Jekyll and Mr Hyde', 'Robert Louis Stevenson', 'eerie', 'evening', 'city'], ['Dracula', 'Bram Stoker', 'eerie', 'season', 'house'],
    ['Walden', 'Henry David Thoreau', 'ideas', 'season', 'house'], ['Sherlock Holmes', 'Arthur Conan Doyle', 'adventure', 'evening', 'city'],
    ['Meditations', 'Marcus Aurelius', 'ideas', 'evening', 'city'],
  ];
  const quiz = $('[data-quiz]');
  let qi = 0, ans = {};
  function ask() {
    if (qi < QS.length) {
      const [, q, opts] = QS[qi];
      quiz.innerHTML = `<div class="qc"><small>Card ${qi + 1} of ${QS.length}</small><h3>${q}</h3>${opts.map(([v, n], i) => `<button data-v="${v}" style="--i:${i}">${n}</button>`).join('')}</div>`;
    } else {
      const score = r => (r[2] === ans.mood ? 4 : 0) + (r[3] === ans.time ? 2 : 0) + (r[4] === ans.place ? 2 : 0);
      const [t, a] = RECS.slice().sort((x, y) => score(y) - score(x))[0];
      quiz.innerHTML = `<div class="qc done"><small>Tonight, read</small><h3>${t}</h3><p>${a}</p><button data-again>Ask again</button></div>`;
    }
  }
  quiz.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-again')) { qi = 0; ans = {}; } else { ans[QS[qi][0]] = b.dataset.v; qi++; }
    ask(); $('button', quiz)?.focus({ preventScroll: true });
  });
  ask();

  /* ================= downloads ================= */
  $$('[data-stamp]').forEach(a => a.addEventListener('click', () => { a.classList.remove('press'); void a.offsetWidth; a.classList.add('press'); }));
  const os = /Android/i.test(navigator.userAgent) ? 'android' : /Windows/i.test(navigator.userAgent) ? 'windows' : '';
  if (os) $$(`[data-get="${os}"]`).forEach(a => a.classList.add('mine'));
  const size = b => (b / 1048576).toFixed(1) + ' MB';
  function release(rel) {
    if (!rel?.tag_name) return;
    const v = String(rel.tag_name).replace(/^v/i, ''), assets = rel.assets || [];
    const pick = { android: assets.find(a => /\.apk$/i.test(a.name)), windows: assets.find(a => /setup.*\.exe$/i.test(a.name)) };
    for (const k in pick) {
      const a = pick[k]; if (!a) continue;
      $$(`[data-get="${k}"]`).forEach(x => x.href = a.browser_download_url);
      $(`[data-meta="${k}"]`).textContent = `${k === 'android' ? 'APK' : 'Installer'} · v${v} · ${size(a.size)}`;
    }
    $('[data-version]').textContent = `Version ${v} · free`;
    if (rel.body) { $('[data-relnote] b').textContent = `New in ${v}`; $('[data-relnote] span').textContent = rel.body; }
  }
  try {
    const c = JSON.parse(sessionStorage.getItem('lit-rel') || 'null');
    if (c && Date.now() - c.t < 6e5) release(c.r);
    else fetch('https://api.github.com/repos/Raidor2050/lit-releases/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
      .then(r => r.ok ? r.json() : null)
      .then(r => {
        if (!r) return;
        const slim = { tag_name: r.tag_name, body: String(r.body || '').split(/\r?\n\s*\r?\n/)[0].replace(/[#*_`>]/g, '').trim().slice(0, 200), assets: (r.assets || []).map(a => ({ name: a.name, size: a.size, browser_download_url: a.browser_download_url })) };
        try { sessionStorage.setItem('lit-rel', JSON.stringify({ t: Date.now(), r: slim })); } catch {}
        release(slim);
      })
      .catch(() => {});
  } catch {}

  /* ================= open ================= */
  const hash = decodeURIComponent(location.hash.slice(1));
  history.scrollRestoration = 'manual';
  build();
  const wantedPage = hash ? document.getElementById(hash) : null;
  goTo(wantedPage?.classList.contains('pg') ? viewOf(wantedPage) : 0, true);
  addEventListener('hashchange', () => { const el = document.getElementById(location.hash.slice(1)); if (el?.classList.contains('pg')) goTo(viewOf(el)); });
  document.fonts?.ready.then(() => fit());
})();
