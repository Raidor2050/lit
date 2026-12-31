// Lit — the pen behind "Ink on paper": washes of ink behind the screens, titles
// that bleed into the paper, a flourish drawn with a nib beside the greeting and
// a small blot where you tap. Idle unless that app colour is on.
'use strict';

const InkPen = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const on = () => document.documentElement.dataset.chrome === 'ink';
  const moving = () => on() && !Settings.reduce();

  // Paper grain for the Ink reading page: drawn once into a small tile, because a
  // live SVG noise filter was repainted with every page turn.
  function grain() {
    const S = 180, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), px = g.createImageData(S, S);
    for (let i = 0; i < px.data.length; i += 4) {
      px.data[i] = 92; px.data[i + 1] = 66; px.data[i + 2] = 31;
      px.data[i + 3] = (Math.random() + Math.random()) * 10; // about 4% ink, unevenly
    }
    g.putImageData(px, 0, 0);
    document.documentElement.style.setProperty('--grain', `url(${c.toDataURL()})`);
  }
  grain();

  // a wobbly closed blob, the same on every visit for a given seed
  function blob(cx, cy, r, seed) {
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = 11, pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * 6.283, k = r * (.72 + rnd() * .56); pts.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]); }
    const mid = (a, b) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
    let d = 'M' + mid(pts[n - 1], pts[0]);
    for (let i = 0; i < n; i++) d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mid(pts[i], pts[(i + 1) % n])}`;
    return d + 'Z';
  }
  function svg(cls, box, inner) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', box); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = inner;
    return s;
  }

  function washes() {
    const box = document.createElement('div');
    box.className = 'ink-washes'; box.setAttribute('aria-hidden', 'true');
    // diluted ink: dense at the heart, feathering to nothing, with a faint tide line
    [['w1', 7, '#8EA0E6'], ['w2', 23, '#E5A862'], ['w3', 41, '#8FB58C']].forEach(([c, seed, col]) => box.appendChild(svg(c, '0 0 200 200',
      `<defs><radialGradient id="ink-${c}"><stop offset="0" stop-color="${col}"/><stop offset=".62" stop-color="${col}" stop-opacity=".62"/><stop offset=".9" stop-color="${col}" stop-opacity=".34"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient></defs><path fill="url(#ink-${c})" d="${blob(100, 100, 82, seed)}"/><path fill="url(#ink-${c})" d="${blob(92, 108, 54, seed + 5)}"/>`)));
    $('#app').prepend(box);
  }

  // one span per letter so each can soak in a beat after the one before
  function letters(el) {
    const text = el.textContent;
    if (!text || el.querySelector('.ink-ch')) return;
    el.setAttribute('aria-label', text);
    el.textContent = '';
    [...text].forEach((c, i) => {
      const s = document.createElement('span');
      s.className = 'ink-ch'; s.textContent = c; s.style.setProperty('--i', i);
      s.setAttribute('aria-hidden', 'true');
      el.appendChild(s);
    });
  }

  // ---------- the flourish: drawn stroke first, nib riding the tip ----------
  let flourish, line, nib, raf = 0;
  function makeFlourish() {
    flourish = svg('ink-flourish', '0 0 150 44',
      '<path class="l" d="M4 30C24 8 46 40 66 24C72 18 68 10 62 16C56 24 70 32 78 22C86 32 100 22 94 16C89 12 84 19 92 25C108 40 126 8 146 24"/>' +
      '<path class="nib" d="M0 0L5-11C9-15 13-21 19-30C22-27 24-25 27-23C20-17 14-11 11-7Z"/>');
    line = flourish.querySelector('.l'); nib = flourish.querySelector('.nib');
    $('#greet').appendChild(flourish);
  }
  function draw(delay = 650) {
    cancelAnimationFrame(raf);
    nib.style.opacity = 0;
    if (!moving()) { line.style.strokeDasharray = line.style.strokeDashoffset = ''; return; }
    const len = line.getTotalLength();
    if (!len) return;
    line.style.strokeDasharray = len; line.style.strokeDashoffset = len;
    const t0 = performance.now() + delay, DUR_MS = 1300;
    const step = now => {
      const t = Math.max(0, Math.min(1, (now - t0) / DUR_MS)), e = t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
      line.style.strokeDashoffset = len * (1 - e);
      if (t > 0 && t < 1) {
        const p = line.getPointAtLength(len * e);
        nib.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
        nib.style.opacity = 1;
      } else nib.style.opacity = 0;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  // ---------- a blot where you tap (never on the page you are reading) ----------
  let blots = 0;
  function blot(e) {
    if (!moving() || blots > 2 || e.button > 0) return;
    if (!e.target.closest?.('button, [role=button], .card, .hero-cover, .mk, a') || e.target.closest('#stage')) return;
    const s = svg('ink-blot', '0 0 100 100', `<path d="${blob(50, 50, 30, 1 + Math.floor(Math.random() * 9999))}"/>`);
    s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px';
    document.body.appendChild(s); blots++;
    const done = () => { s.remove(); blots--; };
    s.animate([{ transform: 'scale(.1)', opacity: .42 }, { transform: 'scale(.8)', opacity: .22, offset: .4 }, { transform: 'scale(1.05) rotate(14deg)', opacity: 0 }],
      { duration: 900, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = done;
  }

  // Offer the theme once to people who have not tried it.
  function invite() {
    if (on() || Store.get('inkSeen', false)) return;
    setTimeout(() => {
      if (Reader.isOpen() || on()) return;
      Store.set('inkSeen', true);
      toast('New in Lit: Ink on paper', 9000, { label: 'Try it', fn: () => setChrome('ink', innerWidth / 2, innerHeight - 80) });
    }, 2600);
  }

  function init() {
    washes();
    letters($('#greet'));
    $$('.screen .top .h1').forEach(letters);
    makeFlourish();
    addEventListener('pointerdown', blot, { passive: true });
    const library = $('#library');
    let shown = library.classList.contains('on');
    new MutationObserver(() => {
      const now = library.classList.contains('on');
      if (now && !shown) draw(350);
      shown = now;
    }).observe(library, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('lit:chrome', () => draw(on() ? 700 : 0));
    draw(1100);
    invite();
  }
  return { init };
})();
InkPen.init();
