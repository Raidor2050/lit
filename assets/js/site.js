/* Lit site: the page is a book. Opening cover, chapters, and the small demos. No dependencies. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const API = 'https://api.github.com/repos/Raidor2050/lit-releases/releases/latest';

  /* ---------- chapter titles are set letter by letter ---------- */
  $$('[data-letters]').forEach(el => {
    const text = el.textContent.trim();
    let i = 0;
    el.innerHTML = text.split(' ').map(w => `<span class="wd" aria-hidden="true">${[...w].map(c => `<span class="l" style="--i:${i++}">${c}</span>`).join('')}</span>`).join(' ');
    el.setAttribute('aria-label', text);
  });

  /* ---------- reveal on scroll ---------- */
  $$('.prose > *, .perks li, .turn-demo, .ch-sub, .hand-tip, .drawer, .checkout, .footnotes details, .footnotes .fn-title, .colophon p, .ink-text, .ink-note, .ink-tools, .ch-kicker')
    .forEach((el, i) => el.classList.add('rv'));
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px', threshold: .15 });
  $$('.rv, [data-letters]').forEach(el => io.observe(el));

  /* pause decorative loops off screen */
  const pauser = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('paused', !e.isIntersecting)));
  $$('.aurora, .ink-page').forEach(el => pauser.observe(el));

  /* ---------- lamp that follows the pointer ---------- */
  if (finePointer && !reduce) {
    const lamp = $('.lamp');
    let lx = innerWidth / 2, ly = innerHeight / 3, tx = lx, ty = ly, raf = 0;
    const loop = () => {
      lx += (tx - lx) * .12; ly += (ty - ly) * .12;
      lamp.style.transform = `translate3d(${lx}px,${ly}px,0)`;
      raf = Math.abs(tx - lx) + Math.abs(ty - ly) > .5 ? requestAnimationFrame(loop) : 0;
    };
    addEventListener('pointermove', e => {
      document.body.classList.add('pointer');
      tx = e.clientX; ty = e.clientY;
      if (!raf) raf = requestAnimationFrame(loop);
    }, { passive: true });
  }

  /* ---------- letters and dust drifting in the lamplight; they shy away from the pointer ---------- */
  (() => {
    const cv = $('.dust');
    const ctx = !reduce && cv.getContext ? cv.getContext('2d') : null;
    if (!ctx) return;
    let w, h, run = true, raf, px = -999, py = -999;
    const GL = ['a', 'g', '&', '\u00b6', '\u00a7', 'Q', 'e', 'R', 'fi', '\u201c', '*', 'y', 'k', '?', 'L'];
    const items = [];
    function size() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = innerWidth; h = innerHeight;
      cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    size(); addEventListener('resize', size);
    const nG = Math.min(26, Math.round(innerWidth / 55)), nD = Math.min(30, Math.round(innerWidth / 45));
    for (let i = 0; i < nG + nD; i++) {
      const g = i < nG;
      items.push({ g: g ? GL[i % GL.length] : null, x: Math.random() * w, y: Math.random() * h, s: g ? 14 + Math.random() * 30 : Math.random() * 1.4 + .4,
        vx: (Math.random() - .5) * .14, vy: -(Math.random() * .2 + .05), a: g ? .05 + Math.random() * .1 : .15 + Math.random() * .45,
        t: Math.random() * 6, rot: (Math.random() - .5) * .6, vr: (Math.random() - .5) * .003, ox: 0, oy: 0 });
    }
    addEventListener('pointermove', e => { px = e.clientX; py = e.clientY; }, { passive: true });
    document.addEventListener('pointerleave', () => { px = py = -999; });
    function draw() {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#ffd9a8';
      for (const m of items) {
        m.t += .01; m.x += m.vx + Math.sin(m.t) * .08; m.y += m.vy; m.rot += m.vr;
        const dx = m.x + m.ox - px, dy = m.y + m.oy - py, d2 = dx * dx + dy * dy;
        if (d2 < 19600) { const d = Math.sqrt(d2) || 1, f = (140 - d) / 140 * 3; m.ox += dx / d * f; m.oy += dy / d * f; }
        m.ox *= .94; m.oy *= .94;
        if (m.y < -40) { m.y = h + 40; m.x = Math.random() * w; }
        if (m.x < -40) m.x = w + 40; else if (m.x > w + 40) m.x = -40;
        const x = m.x + m.ox, y = m.y + m.oy;
        ctx.globalAlpha = m.a * (.65 + .35 * Math.sin(m.t * 2));
        if (m.g) {
          ctx.save(); ctx.translate(x, y); ctx.rotate(m.rot);
          ctx.font = `italic 400 ${m.s.toFixed(0)}px Fraunces, Georgia, serif`;
          ctx.fillText(m.g, 0, 0); ctx.restore();
        } else { ctx.beginPath(); ctx.arc(x, y, m.s, 0, 6.283); ctx.fill(); }
      }
      if (run) raf = requestAnimationFrame(draw);
    }
    document.addEventListener('visibilitychange', () => { run = !document.hidden; cancelAnimationFrame(raf); if (run) raf = requestAnimationFrame(draw); });
    raf = requestAnimationFrame(draw);
  })();

  /* ---------- scroll velocity: shelves sway, numerals lean, then settle ---------- */
  const root = document.documentElement;
  let vel = 0, lastY = scrollY, lastT = performance.now(), velRaf = 0;
  function velLoop(now) {
    const dt = Math.max(1, now - lastT), y = scrollY;
    const inst = clamp((y - lastY) / dt * 4, -8, 8);
    lastY = y; lastT = now;
    vel += (inst - vel) * .14;
    root.style.setProperty('--vel', vel.toFixed(3));
    if (Math.abs(vel) > .01 || Math.abs(inst) > .01) velRaf = requestAnimationFrame(velLoop);
    else { root.style.setProperty('--vel', 0); velRaf = 0; }
  }
  if (!reduce) addEventListener('scroll', () => { if (!velRaf) { lastY = scrollY; lastT = performance.now(); velRaf = requestAnimationFrame(velLoop); } }, { passive: true });

  /* ---------- words light up as you read them ---------- */
  const readable = reduce ? [] : $$('.prose p, .ink-note');
  readable.forEach(p => {
    const walk = n => [...n.childNodes].forEach(c => {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach(t => {
          if (!t) return;
          if (/^\s+$/.test(t)) frag.appendChild(document.createTextNode(t));
          else { const sp = document.createElement('span'); sp.className = 'rw'; sp.textContent = t; frag.appendChild(sp); }
        });
        c.replaceWith(frag);
      } else if (c.nodeType === 1 && !c.classList.contains('wave')) walk(c);
    });
    walk(p);
  });
  const readWords = readable.map(p => $$('.rw', p));
  function lightWords() {
    const vh = innerHeight;
    readable.forEach((p, i) => {
      const r = p.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const q = clamp((vh * .85 - r.top) / (r.height + vh * .2), 0, 1);
      const ws = readWords[i], n = Math.round(q * ws.length);
      ws.forEach((wd, k) => wd.classList.toggle('lit', k < n));
    });
  }

  /* ---------- the books ---------- */
  const heroEl = $('#heroBook'), modeEl = $('#modeBook');
  let hero = null;
  if (window.Curlbook) {
    const hint = $('.drag-hint');
    const gone = () => hint.classList.add('gone');
    hero = new Curlbook(heroEl, { onchange: gone });
    heroEl.addEventListener('pointerdown', gone, { once: true });

    const pageno = $('[data-pageno]');
    const mode = new Curlbook(modeEl, { onchange: i => {
      pageno.textContent = ((i % 6) + 6) % 6 + 1;
      pageno.classList.remove('tick'); void pageno.offsetWidth; pageno.classList.add('tick');
    } });
    $$('[data-turn]').forEach(b => b.addEventListener('click', () => b.dataset.turn === 'next' ? mode.next() : mode.prev()));
    const tabs = $$('.contents [data-mode]');
    tabs.forEach(t => t.addEventListener('click', () => {
      tabs.forEach(x => x.setAttribute('aria-selected', x === t));
      mode.setMode(t.dataset.mode);
      $('.turn-controls .pageno').style.visibility = t.dataset.mode === 'scroll' ? 'hidden' : '';
      if (t.dataset.mode !== 'scroll') setTimeout(() => mode.next(), 200);
    }));
    $('.contents').addEventListener('keydown', e => {
      const i = tabs.indexOf(document.activeElement); if (i < 0) return;
      const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click(); }
    });
  }

  /* ---------- the cover opens ---------- */
  const tome = $('[data-tome]'), lid = $('[data-cover]'), opening = $('.opening');
  let opened = false;
  function afterOpen() {
    opening.classList.add('opened');
    if (!hero || reduce) return;
    let timer = 0;
    new IntersectionObserver(es => es.forEach(e => {
      clearInterval(timer);
      if (e.isIntersecting) { setTimeout(() => hero.hint(), 700); timer = setInterval(() => hero.hint(), 6500); }
    }), { threshold: .5 }).observe(heroEl);
  }
  function openBook(instant) {
    if (opened) return;
    opened = true;
    const mobile = matchMedia('(max-width: 760px)').matches;
    const D = instant || reduce ? 0 : 1600;
    tome.classList.add('moving');
    lid.style.transition = 'none';
    const t0 = performance.now();
    const frame = now => {
      const u = D ? clamp((now - t0) / D, 0, 1) : 1, e = easeInOut(u), a = -180 * e;
      lid.style.transform = `rotateY(${a}deg)`;
      lid.style.setProperty('--dim', (Math.min(1, -a / 90) * .5).toFixed(3));
      lid.style.opacity = a < -120 ? Math.max(0, 1 - (-a - 120) / 55) : 1;
      if (!mobile) { tome.style.setProperty('--shift', (1 - e).toFixed(4)); tome.style.setProperty('--vo', Math.min(1, e * 1.7).toFixed(3)); }
      if (e > .55) tome.classList.add('open');
      if (u < 1) requestAnimationFrame(frame);
      else { lid.hidden = true; tome.classList.remove('moving'); tome.classList.add('open'); tome.style.setProperty('--vo', 1); tome.style.setProperty('--shift', 0); afterOpen(); }
    };
    requestAnimationFrame(frame);
  }
  lid.addEventListener('click', () => openBook());
  /* the open book leans toward your hand */
  if (finePointer && !reduce) {
    let tx = 0, ty = 0, cx = 0, cy = 0, tr = 0, holding = false;
    const tilt = () => {
      cx += (tx - cx) * .08; cy += (ty - cy) * .08;
      tome.style.setProperty('--try', cx.toFixed(2) + 'deg'); tome.style.setProperty('--trx', cy.toFixed(2) + 'deg');
      tr = Math.abs(tx - cx) + Math.abs(ty - cy) > .02 ? requestAnimationFrame(tilt) : 0;
    };
    const go = () => { if (!tr) tr = requestAnimationFrame(tilt); };
    opening.addEventListener('pointermove', e => {
      if (holding) return;
      const r = opening.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - .5) * 9; ty = -((e.clientY - r.top) / r.height - .5) * 7;
      go();
    });
    opening.addEventListener('pointerleave', () => { tx = ty = 0; go(); });
    heroEl.addEventListener('pointerdown', () => { holding = true; tx = ty = 0; go(); });
    addEventListener('pointerup', () => { holding = false; });
  }

  /* ---------- the intro: the site opens like a book, then dives into the first page ---------- */
  const intro = $('[data-intro]'), skip = $('[data-intro-skip]');
  const playIntro = !!intro && !reduce && scrollY < innerHeight * .5 && !location.hash;
  if (!playIntro) {
    intro && intro.remove(); skip && skip.remove();
    openBook(true);
  } else {
    const html = document.documentElement;
    html.classList.add('intro-on');
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      intro.classList.add('done'); skip.classList.add('done');
      html.classList.remove('intro-on');
      openBook(true);
      removeEventListener('keydown', onKey);
      setTimeout(() => { intro.remove(); skip.remove(); }, 650);
    };
    const onKey = e => { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); end(); } };
    addEventListener('keydown', onKey);
    skip.addEventListener('click', end);
    intro.addEventListener('click', end);
    setTimeout(end, 3050);
    skip.focus({ preventScroll: true });
  }

  /* ---------- covers ---------- */
  const BOOKS = [
    ['Moby-Dick', 'Herman Melville', 205, 'orn'], ['Pride and Prejudice', 'Jane Austen', 330, 'orn sq'], ['Frankenstein', 'Mary Shelley', 150, 'orn ln'],
    ['The Odyssey', 'Homer', 28, 'orn'], ['Jane Eyre', 'Charlotte Brontë', 6, 'orn sq'], ['Walden', 'Henry David Thoreau', 84, 'orn ln'],
    ['Meditations', 'Marcus Aurelius', 258, 'orn'], ['Little Women', 'Louisa May Alcott', 345, 'orn sq'], ['The Time Machine', 'H. G. Wells', 190, 'orn ln'],
    ['Treasure Island', 'Robert Louis Stevenson', 38, 'orn'], ['Dracula', 'Bram Stoker', 352, 'orn sq'], ['Middlemarch', 'George Eliot', 120, 'orn ln'],
    ['Wuthering Heights', 'Emily Brontë', 230, 'orn'], ['Great Expectations', 'Charles Dickens', 48, 'orn sq']
  ];
  const cover = (t, h, o) => `<span class="cover" style="--h:${h}"><i class="${o}"></i><span class="t">${t}</span></span>`;
  const track = $('[data-shelf]');
  track.innerHTML = BOOKS.map((b, i) => `<div class="sb${i === 2 ? ' reading' : ''}">${cover(b[0], b[2], b[3])}${i === 2 ? '<span class="ring" style="--p:62"></span>' : ''}<span class="sb-cap"><b>${b[0]}</b><span>${i === 2 ? 'Continue reading · 62%' : b[1]}</span></span></div>`).join('')
    + `<div class="sb add"><span class="cover"><span class="plus" aria-hidden="true">+</span></span><span class="sb-cap"><b>Your own books</b><span>Add any EPUB</span></span></div>`;
  const sbs = $$('.sb', track);

  /* ---------- chapter entrances ---------- */
  $$('.contents li').forEach((li, k) => li.style.setProperty('--k', k));
  sbs.forEach((b, k) => b.style.setProperty('--k', Math.min(k, 9)));
  const seen = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    e.target.classList.add('seen');
    if (e.target.matches('[data-hand]')) {
      const cs = $$('.ic', e.target);
      cs.forEach((c, k) => c.style.setProperty('--dd', (k * .09) + 's'));
      setTimeout(() => cs.forEach(c => c.style.removeProperty('--dd')), 1300);
    }
  }), { threshold: .06, rootMargin: '0px 0px -10% 0px' });
  $$('.chapter, .shelf-scene, .ink-page, .hand, .drawer, .footnotes').forEach(el => seen.observe(el));
  const pars = reduce ? [] : $$('[data-par]');

  /* ---------- scroll: ribbon, folio, parallax, shelf ---------- */
  const rnav = $('.rnav'), rlis = $$('.rnav-list li'), folio = $('[data-folio]');
  const chapters = $$('[data-chapter]'), numerals = $$('.numeral'), scene = $('.shelf-scene'), inkEl = $('[data-ink]');
  let tops = [], maxScroll = 1, active = -1, ticking = false;
  function measure() {
    maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    tops = chapters.map(s => s.getBoundingClientRect().top + scrollY);
    rlis.forEach((li, i) => li.style.setProperty('--y', clamp((tops[i] || 0) / maxScroll, 0, 1).toFixed(4)));
    onScroll();
  }
  function onScroll() {
    ticking = false;
    const y = scrollY, vh = innerHeight;
    rnav.style.setProperty('--p', clamp(y / maxScroll, 0, 1).toFixed(4));
    document.body.classList.toggle('past-cover', y > vh * .6);
    let a = 0;
    tops.forEach((t, i) => { if (t <= y + vh * .45) a = i; });
    if (a !== active) {
      active = a;
      rlis.forEach((li, i) => li.classList.toggle('on', i === a));
      folio.textContent = chapters[a].dataset.chapter;
      folio.classList.remove('swap'); void folio.offsetWidth; folio.classList.add('swap');
    }
    if (reduce) return;
    const hp = clamp(y / (vh * .9), 0, 1);
    tome.style.setProperty('--sc', (1 - hp * .16).toFixed(4));
    tome.style.setProperty('--ty', (hp * -50).toFixed(1) + 'px');
    tome.style.setProperty('--rx', (hp * 16).toFixed(2) + 'deg');
    const ir = inkEl.getBoundingClientRect();
    if (ir.top < vh && ir.bottom > 0) {
      const fp = clamp((vh - ir.top) / (vh * .85), 0, 1);
      if (fp < 1) { inkEl.classList.add("flood"); inkEl.style.setProperty('--flood', `ellipse(${(fp * 95 + 5).toFixed(1)}% ${(fp * 140 + 10).toFixed(1)}% at 50% 0%)`); }
      else inkEl.classList.remove("flood");
    }
    lightWords();
    pars.forEach(el => {
      const r = el.parentElement.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) return;
      el.style.setProperty('--py', ((r.top + r.height / 2 - vh / 2) * -el.dataset.par).toFixed(1) + 'px');
    });
    numerals.forEach(n => {
      const r = n.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      n.style.setProperty('--par', ((r.top - vh * .4) * -.18).toFixed(1) + 'px');
    });
    const r = scene.getBoundingClientRect();
    if (r.bottom > 0 && r.top < vh) {
      const total = scene.offsetHeight - vh;
      const q = total > 0 ? clamp(-r.top / total, 0, 1) : 0;
      const last = sbs[sbs.length - 1];
      const dist = Math.max(0, last.offsetLeft + last.offsetWidth / 2 - innerWidth / 2);
      const tx = -q * dist;
      track.style.transform = `translate3d(${tx.toFixed(1)}px,0,0)`;
      const mid = innerWidth / 2;
      sbs.forEach(b => {
        const cx = b.offsetLeft + b.offsetWidth / 2 + tx;
        const d = clamp((cx - mid) / mid, -1.6, 1.6), ad = Math.abs(d);
        b.style.setProperty('--ry', (-d * 34).toFixed(2) + 'deg');
        b.style.setProperty('--tz', ((1 - Math.min(1, ad)) * 70).toFixed(1) + 'px');
        b.style.setProperty('--ty', (Math.min(1, ad) * 14).toFixed(1) + 'px');
        b.style.setProperty('--f', Math.max(0, 1 - ad * 2.4).toFixed(3));
        b.firstElementChild.style.setProperty('--sheen', d.toFixed(3));
      });
    }
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', measure);
  addEventListener('load', measure);
  if (document.fonts) document.fonts.ready.then(measure);
  new ResizeObserver(() => measure()).observe(document.body);
  measure();

  /* ---------- III. ink ---------- */
  const TH = {
    paper: { n: 'Paper', pg: '#f6f1e7', pgi: '#2a2622', pga: '#b5651a', pgs: '#776d63', dark: 0 },
    sepia: { n: 'Sepia', pg: '#f1e3c8', pgi: '#46361f', pga: '#9a5b16', pgs: '#7d6a4b', dark: 0 },
    sage:  { n: 'Sage',  pg: '#e3ead9', pgi: '#2f3a2c', pga: '#4d7a2a', pgs: '#5f6d58', dark: 0 },
    rose:  { n: 'Rose',  pg: '#f6e3e6', pgi: '#4a2a33', pga: '#b23a66', pgs: '#85606b', dark: 0 },
    dusk:  { n: 'Dusk',  pg: '#24202f', pgi: '#e9e3f2', pga: '#ffb35c', pgs: '#b3abc2', dark: 1 },
    night: { n: 'Night', pg: '#000000', pgi: '#c9c4d3', pga: '#ffb35c', pgs: '#8c869a', dark: 1 }
  };
  const RIB = { amber: ['#FFB35C', '#B5651A'], coral: ['#FF7A70', '#D9483D'], rose: ['#FF8FC0', '#D2457F'], violet: ['#B69CFF', '#7B5CE0'], sky: ['#6CC4FF', '#1F7FD1'], teal: ['#46D6C2', '#13897A'], moss: ['#A3D16A', '#5E8A22'], silver: ['#C9C4D3', '#6E6880'] };
  const ink = $('[data-ink]'), spill = $('.ink-spill', ink), sw = $('.swatches', ink), rib = $('.ribbon', ink), rc = $('.ribbon-colors', ink), dropBtn = $('[data-ribbon-drop]', ink);
  let theme = 'dusk', ribCol = 'coral', ribOn = false;
  const setText = t => {
    const s = ink.style;
    s.setProperty('--pgi', t.pgi); s.setProperty('--pga', t.pga); s.setProperty('--pgs', t.pgs);
    s.setProperty('--pgl', t.dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.12)');
    s.setProperty('--hl', t.dark ? 'rgba(157,178,255,.24)' : 'rgba(70,120,220,.17)');
    s.setProperty('--mk', t.dark ? 'rgba(255,214,102,.36)' : 'rgba(255,196,0,.45)');
    s.setProperty('--rib', RIB[ribCol][t.dark ? 0 : 1]);
  };
  sw.innerHTML = Object.entries(TH).map(([k, t]) => `<button role="radio" aria-checked="${k === theme}" aria-label="${t.n}" data-t="${k}" style="--sw:${t.pg};--swi:${t.pgi}">Aa</button>`).join('');
  rc.innerHTML = Object.entries(RIB).map(([k, c]) => `<button role="radio" aria-checked="${k === ribCol}" aria-label="${k}" data-c="${k}" style="--c:${c[0]}"></button>`).join('');
  $$('button', sw).concat($$('button', rc)).forEach((x, k) => x.style.setProperty('--k', k));
  sw.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.dataset.t === theme) return;
    theme = b.dataset.t; const t = TH[theme];
    $$('button', sw).forEach(x => x.setAttribute('aria-checked', x === b));
    const r = ink.getBoundingClientRect(), br = b.getBoundingClientRect();
    const x = (e.clientX || br.left + br.width / 2) - r.left, y = (e.clientY || br.top + br.height / 2) - r.top;
    const rad = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
    setText(t);
    const done = () => { ink.style.setProperty('--pg', t.pg); spill.style.clipPath = 'circle(0 at 50% 50%)'; };
    if (reduce || !spill.animate) return done();
    spill.style.setProperty('--spill', t.pg);
    const anim = spill.animate([{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${rad}px at ${x}px ${y}px)` }], { duration: 900, easing: 'cubic-bezier(.2,0,0,1)', fill: 'forwards' });
    anim.onfinish = () => { done(); anim.cancel(); };
  });
  const drop = () => {
    ribOn = true; rib.classList.add('on'); dropBtn.textContent = 'Lift ribbon';
    if (reduce || !rib.animate) return;
    rib.animate([
      { transform: 'translateY(-110%) scaleY(1)', easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: 'translateY(6px) scaleY(1.06)', offset: .32, easing: 'cubic-bezier(.2,0,0,1)' },
      { transform: 'translateY(-4px) scaleY(.98)', offset: .52 },
      { transform: 'translateY(2px) scaleY(1.01)', offset: .72 },
      { transform: 'translateY(0) scaleY(1)' }
    ], { duration: 800 });
    navigator.vibrate && navigator.vibrate(10);
  };
  const lift = () => {
    ribOn = false; dropBtn.textContent = 'Drop ribbon';
    const fin = () => rib.classList.remove('on');
    if (reduce || !rib.animate) return fin();
    rib.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(5px)', offset: .2 }, { transform: 'translateY(-110%) scaleY(.92)' }], { duration: 320, easing: 'cubic-bezier(.3,0,.8,.15)' }).onfinish = fin;
  };
  dropBtn.addEventListener('click', () => ribOn ? lift() : drop());
  rc.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    ribCol = b.dataset.c; $$('button', rc).forEach(x => x.setAttribute('aria-checked', x === b));
    ink.style.setProperty('--rib', RIB[ribCol][TH[theme].dark ? 0 : 1]);
    if (!ribOn) return drop();
    if (!reduce && rib.animate) rib.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-5deg)', offset: .3 }, { transform: 'rotate(3deg)', offset: .65 }, { transform: 'rotate(0)' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1.12)' });
  });
  new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { setTimeout(drop, 600); o.disconnect(); } }), { threshold: .35 }).observe(ink);

  /* read aloud: light each sentence in turn */
  const al = $('[data-aloud]');
  if (al) {
    const parts = [];
    al.childNodes.forEach(n => {
      if (n.nodeType === 3) (n.textContent.match(/[^.!?]+[.!?]+/g) || []).forEach(s => s.trim() && parts.push(`<span class="s">${s.trim()}</span>`));
      else if (n.nodeType === 1) parts.push(`<span class="s">${n.outerHTML}</span>`);
    });
    al.innerHTML = parts.join(' ');
    const ss = $$('.s', al); let k = -1, t = 0;
    const tick = () => { ss.forEach(s => s.classList.remove('now')); k = (k + 1) % (ss.length + 1); if (k < ss.length) ss[k].classList.add('now'); };
    new IntersectionObserver(es => es.forEach(e => { clearInterval(t); if (e.isIntersecting && !reduce) { tick(); t = setInterval(tick, 2400); } })).observe(al);
  }

  /* ---------- IV. a hand of Insights cards ---------- */
  const INSIGHTS = [
    { t: 'Meditations', a: 'Marcus Aurelius', h: 258, k: 'Events don\u2019t upset you. Your story about them does.', p: 'You rarely control what happens, but you always control the judgment you add to it. Drop the judgment and much of the hurt goes with it.' },
    { t: 'The Art of War', a: 'Sun Tzu', h: 10, k: 'The best win is the fight you never have to have.', p: 'Know the ground, your rival and above all yourself. Most contests are decided by preparation long before anyone moves.' },
    { t: 'Walden', a: 'Henry David Thoreau', h: 120, k: 'Simplify, and keep the difference.', p: 'Everything you own asks for some of your time. Owning less leaves more of your life for the few things you would choose.' },
    { t: 'Autobiography', a: 'Benjamin Franklin', h: 205, k: 'Practise one virtue at a time, and keep score.', p: 'Franklin worked on a single habit each week and tracked it on a small chart. Small, measured practice added up to a changed character.' },
    { t: 'Letters from a Stoic', a: 'Seneca', h: 28, k: 'Guard your time more closely than your money.', p: 'People defend their property fiercely, yet give their hours to anyone who asks. Time is the one thing you can never earn back.' }
  ];
  const hand = $('[data-hand]'), tip = $('[data-hand-tip]');
  if (hand) {
    const n = INSIGHTS.length;
    hand.innerHTML = INSIGHTS.map((c, j) => `<div class="ic" role="button" tabindex="0" aria-pressed="false" aria-label="${c.t} by ${c.a}" style="--h:${c.h};z-index:${j + 1}">
      <div class="inner">
        <div class="face front"><small>Insight ${j + 1} of ${n}</small><h4>${c.t}</h4><span class="by">${c.a}</span></div>
        <div class="face back"><small>Key takeaway</small><h5>${c.k}</h5><p>${c.p}</p></div>
      </div></div>`).join('');
    const cards = $$('.ic', hand);
    const fan = () => {
      const step = innerWidth < 600 ? 6 : 9;
      cards.forEach((c, j) => c.style.setProperty('--rot', ((j - (n - 1) / 2) * step) + 'deg'));
    };
    fan(); addEventListener('resize', fan);
    const close = () => {
      cards.forEach(c => { c.classList.remove('active', 'flipped'); c.setAttribute('aria-pressed', 'false'); });
      hand.classList.remove('has-active'); tip.textContent = 'Pick a card';
    };
    const pickCard = c => {
      if (c.classList.contains('active')) { close(); return; }
      close();
      c.classList.add('active'); c.setAttribute('aria-pressed', 'true'); hand.classList.add('has-active');
      setTimeout(() => c.classList.contains('active') && c.classList.add('flipped'), reduce ? 0 : 380);
      tip.textContent = 'Tap it again to put it back';
    };
    hand.addEventListener('click', e => { const c = e.target.closest('.ic'); c ? pickCard(c) : close(); });
    hand.addEventListener('keydown', e => {
      const c = e.target.closest('.ic'); if (!c) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickCard(c); }
      else if (e.key === 'Escape') close();
    });
  }

  /* ---------- V. the card catalogue quiz ---------- */
  const QS = [
    { q: 'What are you in the mood for?', key: 'mood', s: 'Subject: mood', o: [['adventure', 'Adventure'], ['ideas', 'Big ideas'], ['love', 'Love and manners'], ['eerie', 'Something eerie']] },
    { q: 'How much time do you have?', key: 'time', s: 'Subject: time', o: [['evening', 'An evening'], ['weekend', 'A weekend'], ['season', 'A whole season']] },
    { q: 'Pick a place to be.', key: 'place', s: 'Subject: place', o: [['sea', 'The open sea'], ['house', 'A country house'], ['city', 'A foggy city'], ['mind', 'Inside your own head']] }
  ];
  const RECS = [
    { t: 'Treasure Island', a: 'Robert Louis Stevenson', mood: 'adventure', time: 'weekend', place: 'sea', why: 'A map, a mutiny and a cook you can\u2019t quite trust. It moves fast and never lets go.' },
    { t: 'Moby-Dick', a: 'Herman Melville', mood: 'adventure', time: 'season', place: 'sea', why: 'A long voyage worth taking slowly: part chase, part sermon, all ocean.' },
    { t: 'Pride and Prejudice', a: 'Jane Austen', mood: 'love', time: 'weekend', place: 'house', why: 'Sharp, funny and warm. Two proud people learn to read each other properly.' },
    { t: 'Persuasion', a: 'Jane Austen', mood: 'love', time: 'evening', place: 'sea', why: 'A quiet second chance at love, with sea air blowing through it.' },
    { t: 'Frankenstein', a: 'Mary Shelley', mood: 'eerie', time: 'weekend', place: 'mind', why: 'Less a monster story than a haunting one about making something and walking away.' },
    { t: 'Dr Jekyll and Mr Hyde', a: 'Robert Louis Stevenson', mood: 'eerie', time: 'evening', place: 'city', why: 'Fog, footsteps and a locked door. You can finish it before the tea goes cold.' },
    { t: 'Meditations', a: 'Marcus Aurelius', mood: 'ideas', time: 'evening', place: 'mind', why: 'Short notes an emperor wrote to himself. Read a page, then think about it all day.' },
    { t: 'Walden', a: 'Henry David Thoreau', mood: 'ideas', time: 'season', place: 'house', why: 'Two years in a cabin by a pond, and a gentle case for wanting less.' },
    { t: 'The Adventures of Sherlock Holmes', a: 'Arthur Conan Doyle', mood: 'adventure', time: 'evening', place: 'city', why: 'Twelve tidy mysteries in gaslit London. One a night is the perfect dose.' },
    { t: 'Dracula', a: 'Bram Stoker', mood: 'eerie', time: 'season', place: 'house', why: 'Told in letters and diaries, it creeps up on you one entry at a time.' }
  ];
  const quiz = $('[data-quiz]');
  if (quiz) {
    const slot = $('.drawer-slot', quiz);
    let step = 0, ans = {}, typing = 0;
    const CH = 26;
    const type = (el, text, done) => {
      clearInterval(typing);
      if (reduce) { el.textContent = text; done && done(); return; }
      let i = 0; el.textContent = '';
      typing = setInterval(() => { el.textContent = text.slice(0, ++i); if (i >= text.length) { clearInterval(typing); done && done(); } }, CH);
    };
    const show = (html, after) => {
      const old = $('.icard', slot);
      const put = () => { slot.innerHTML = html; after && after($('.icard', slot)); };
      if (old && !reduce) { old.classList.add('out'); setTimeout(put, 380); } else put();
    };
    const ask = () => {
      const Q = QS[step];
      const d0 = reduce ? 0 : Q.q.length * CH + 120;
      show(`<div class="icard"><div class="ic-head"><span>${Q.s}</span><span>Card ${step + 1} of ${QS.length}</span></div>
        <h3><span class="sr">${Q.q}</span><span class="tx" aria-hidden="true"></span><span class="caret" aria-hidden="true"></span></h3>
        <ul class="ic-opts" style="--d0:${d0}ms">${Q.o.map((o, i) => `<li><button style="--i:${i}" data-v="${o[0]}"><span class="box" aria-hidden="true">[ ]</span> ${o[1]}</button></li>`).join('')}</ul></div>`,
        card => {
          type($('.tx', card), Q.q, () => { if (step > 0) { const f = $('button', card); f && f.focus({ preventScroll: true }); } });
        });
    };
    const result = () => {
      const score = b => (b.mood === ans.mood ? 4 : 0) + (b.time === ans.time ? 2 : 0) + (b.place === ans.place ? 2 : 0);
      const best = RECS.slice().sort((a, b) => score(b) - score(a))[0];
      show(`<div class="icard shake"><div class="ic-head"><span>Checked out</span><span>Tonight</span></div>
        <h3><span class="sr">${best.t}</span><span class="tx" aria-hidden="true"></span><span class="caret" aria-hidden="true"></span></h3>
        <p class="by">${best.a}</p><p class="why">${best.why}</p>
        <div class="row"><a class="btn btn-ink" href="#take-it-home">Read it in Lit</a><button class="btn btn-line" data-restart>Ask again</button></div>
        <span class="rstamp">Your next read<small>due tonight</small></span></div>`,
        card => type($('.tx', card), best.t));
    };
    slot.addEventListener('click', e => {
      if (e.target.closest('[data-restart]')) { step = 0; ans = {}; ask(); return; }
      const b = e.target.closest('.ic-opts button'); if (!b || b.disabled) return;
      $$('.ic-opts button', slot).forEach(x => x.disabled = true);
      b.classList.add('pick'); $('.box', b).textContent = '[x]';
      ans[QS[step].key] = b.dataset.v; step++;
      setTimeout(() => step < QS.length ? ask() : result(), reduce ? 0 : 420);
    });
    new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { ask(); o.disconnect(); } }), { threshold: .3 }).observe(quiz);
  }


  /* ---------- phones: download bar, finger lamp, tilt ---------- */
  const getbar = $('[data-getbar]'), homeSec = $('#take-it-home');
  function getbarTick() {
    if (!getbar) return;
    const y = scrollY, vh = innerHeight;
    const homeTop = homeSec.getBoundingClientRect().top;
    document.body.classList.toggle('getbar-on', y > vh * .8 && homeTop > vh * .9);
    document.body.classList.toggle('scrolled', y > 8);
  }
  addEventListener('scroll', getbarTick, { passive: true });
  getbarTick();
  if (getbar && !/Android/i.test(navigator.userAgent)) {
    $('.getbar-text b', getbar).textContent = 'Lit for Android & Windows';
    $('[data-getbar-meta]', getbar).textContent = 'Free · no ads · no account';
  }

  if (!reduce && !finePointer) {
    const lamp = $('.lamp');
    let hideT = 0;
    addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; lamp.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`; lamp.classList.add('touch'); clearTimeout(hideT); }, { passive: true });
    addEventListener('pointermove', e => { if (e.pointerType !== 'touch') return; lamp.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`; }, { passive: true });
    addEventListener('pointerup', () => { hideT = setTimeout(() => lamp.classList.remove('touch'), 500); }, { passive: true });
  }

  /* Android: the open book leans as you tilt the phone */
  if (!reduce && !finePointer && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    const recto = $('.recto');
    let gx = 0, gy = 0, cx = 0, cy = 0, base = null, raf = 0, live = true;
    new IntersectionObserver(es => es.forEach(e => { live = e.isIntersecting; })).observe(recto);
    const tick = () => {
      cx += (gx - cx) * .08; cy += (gy - cy) * .08;
      recto.style.transform = `rotateY(${cx.toFixed(2)}deg) rotateX(${cy.toFixed(2)}deg)`;
      raf = Math.abs(gx - cx) + Math.abs(gy - cy) > .02 ? requestAnimationFrame(tick) : 0;
    };
    addEventListener('deviceorientation', e => {
      if (!live || e.gamma == null) return;
      if (!base) base = { b: e.beta, g: e.gamma };
      gx = clamp((e.gamma - base.g) * .35, -7, 7);
      gy = clamp(-(e.beta - base.b) * .25, -6, 6);
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
  }

  /* ---------- VI. downloads ---------- */
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? 'android' : /Windows/i.test(ua) ? 'windows' : null;
  const dlA = $('[data-dl="android"]'), dlW = $('[data-dl="windows"]'), primary = $('[data-dl-primary]');
  if (os) {
    $(`[data-row="${os}"]`).classList.add('mine');
    $('span', primary).textContent = os === 'android' ? 'Download for Android' : 'Download for Windows';
  }
  const fmt = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB';
  function apply(rel) {
    if (!rel || !rel.tag_name) return;
    const assets = rel.assets || [];
    const apk = assets.find(a => /\.apk$/i.test(a.name));
    const win = assets.find(a => /setup.*\.exe$/i.test(a.name)) || assets.find(a => /\.msi$/i.test(a.name)) || assets.find(a => /\.exe$/i.test(a.name));
    const v = String(rel.tag_name).replace(/^v/i, '');
    if (apk) { dlA.href = apk.browser_download_url; $('[data-dl-meta]', dlA.closest('.co-row')).textContent = `APK · v${v} · ${fmt(apk.size)}`; }
    if (win) { dlW.href = win.browser_download_url; $('[data-dl-meta]', dlW.closest('.co-row')).textContent = `${/\.msi$/i.test(win.name) ? 'MSI' : 'Installer'} · v${v} · ${fmt(win.size)}`; }
    $('[data-version]').textContent = `Version ${v} · free for Android and Windows`;
    $('[data-version-line]').textContent = `Version ${v} is out now, free for Android and Windows.`;
    const rn = $('[data-relnote]');
    if (rn && rel.body) { $('b', rn).textContent = `New in ${v}`; $('span', rn).textContent = rel.body; }
    if (apk) {
      const gl = $('[data-getbar-link]'), fa = $('[data-foot-dl="android"]');
      if (fa) fa.href = apk.browser_download_url;
      if (gl && os === 'android') { gl.href = apk.browser_download_url; $('[data-getbar-meta]').textContent = `Free · v${v} · ${fmt(apk.size)}`; }
    }
    if (win) { const fw = $('[data-foot-dl="windows"]'); if (fw) fw.href = win.browser_download_url; }
    if (os === 'android' && apk) primary.href = apk.browser_download_url;
    if (os === 'windows' && win) primary.href = win.browser_download_url;
  }
  try {
    const c = JSON.parse(sessionStorage.getItem('lit-rel') || 'null');
    if (c && Date.now() - c.t < 6e5) apply(c.r);
    else fetch(API, { headers: { Accept: 'application/vnd.github+json' } })
      .then(r => r.ok ? r.json() : null)
      .then(r => {
        if (!r) return;
        const slim = { tag_name: r.tag_name, body: String(r.body || '').split(/\r?\n\s*\r?\n/)[0].replace(/[#*_`>]/g, '').trim().slice(0, 240), assets: (r.assets || []).map(a => ({ name: a.name, size: a.size, browser_download_url: a.browser_download_url })) };
        try { sessionStorage.setItem('lit-rel', JSON.stringify({ t: Date.now(), r: slim })); } catch (_) {}
        apply(slim);
      })
      .catch(() => {});
  } catch (_) {}
})();
