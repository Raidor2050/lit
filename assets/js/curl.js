/* Lit site: interactive book with four page-turn styles (curl, slide, flip, scroll).
   The curl folds the page along the perpendicular bisector of the dragged corner and
   its target point; the folded flap is the page mirrored across that line. */
(() => {
  'use strict';

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const PAGES = [
    { head: 'The Lamplighter', chap: 'One', title: 'The Hundred Stairs', body: [
      'Every evening, a little before the sea turned the colour of slate, Tobias Wren climbed the hundred stairs of the Gull Point light.',
      'He counted them out loud. Not because he might forget, but because the counting kept him company, and the tower was a lonely place to be a man of few words.'
    ] },
    { head: 'The Lamplighter', body: [
      'At the top waited the lamp: a brass heart the size of a barrel, ringed in glass that caught the last of the daylight and threw it back in pieces.',
      'He trimmed the wick, wiped the lenses with a cloth his sister had hemmed, and struck the match. The flame took its time, the way good things do.'
    ] },
    { head: 'The Lamplighter', body: [
      'Then the whole coast seemed to exhale. Out on the black water a fishing boat changed its course by a hair, and Tobias imagined its captain nodding, the way you nod to a neighbour across the road.',
      'That was the job. Not the light itself, but the nod.'
    ] },
    { head: 'The Lamplighter', body: [
      'In winter the stairs grew cold enough to ring. In spring the gulls nested on the gallery and scolded him for trespassing in his own house.',
      'He kept a notebook of the ships he had seen, their names, their colours, the hour they passed, so that someone, someday, would know they had been here.'
    ] },
    { head: 'The Lamplighter', chap: 'Two', title: 'A Letter by Boat', body: [
      'The letter came folded inside a tin of tea, passed up from the supply boat by a boy who would not meet his eye.',
      'It was the first letter Tobias had received in eleven years, and he did not open it for three days.'
    ] },
    { head: 'The Lamplighter', body: [
      'When he finally did, he read it standing at the lamp, in the one hour of the night when nothing needed him.',
      'It began, as all the important ones do, with an apology. He read it twice, then once more aloud, so the tower could hear it too.'
    ] }
  ];

  function pageHTML(i) {
    const p = PAGES[((i % PAGES.length) + PAGES.length) % PAGES.length];
    const n = ((i % PAGES.length) + PAGES.length) % PAGES.length + 1;
    let h = `<div class="pg-rh">${p.head}</div><div class="pg-body">`;
    if (p.chap) h += `<p class="pg-chap">Chapter ${p.chap}</p><h4 class="pg-title">${p.title}</h4>`;
    p.body.forEach((t, k) => { h += `<p${p.chap && k === 0 ? ' class="dropcap"' : ''}>${t}</p>`; });
    return h + `</div><div class="pg-folio">${n}</div>`;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => 1 - Math.pow(1 - t, 3);
  const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  // Keep the part of polygon pts where (X - M)·n has the given sign (<=0 for sign -1).
  function clipHalf(pts, M, n, sign) {
    const out = [];
    const f = p => ((p.x - M.x) * n.x + (p.y - M.y) * n.y) * sign;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) {
        const t = fa / (fa - fb);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  }
  const poly = pts => pts.length ? 'polygon(' + pts.map(p => `${p.x.toFixed(2)}px ${p.y.toFixed(2)}px`).join(',') + ')' : 'polygon(0 0,0 0,0 0)';

  class Curlbook {
    constructor(el, opts = {}) {
      this.el = el;
      this.idx = 0;
      this.mode = opts.mode || 'curl';
      this.onchange = opts.onchange || (() => {});
      this.turn = null;     // {dir, C, P}
      this.anim = 0;
      this.touched = false;
      this.build();
      this.layout();
      new ResizeObserver(() => { this.layout(); this.render(); }).observe(el);
      this.bind();
      this.fill();
      this.render();
    }

    build() {
      this.el.classList.add('cb');
      this.el.innerHTML = `
        <div class="cb-stage">
          <div class="cb-page cb-under"><div class="cb-content"></div><div class="cb-cast"></div><div class="cb-dim"></div></div>
          <div class="cb-page cb-front"><div class="cb-content"></div><div class="cb-dim"></div></div>
          <div class="cb-flap"><div class="cb-back"><div class="cb-content cb-ghost"></div><div class="cb-fold"></div></div></div>
        </div>
        <div class="cb-scroll" hidden></div>`;
      const q = s => this.el.querySelector(s);
      this.stage = q('.cb-stage');
      this.under = q('.cb-under'); this.uc = this.under.firstElementChild; this.cast = q('.cb-cast'); this.udim = this.under.querySelector('.cb-dim');
      this.front = q('.cb-front'); this.fc = this.front.firstElementChild; this.fdim = this.front.querySelector('.cb-dim');
      this.flap = q('.cb-flap'); this.back = q('.cb-back'); this.ghost = q('.cb-ghost'); this.fold = q('.cb-fold');
      this.scroller = q('.cb-scroll');
      this.scroller.innerHTML = PAGES.map((_, i) => `<div class="cb-sp">${pageHTML(i)}</div>`).join('');
      this.scroller.tabIndex = -1;
    }

    layout() {
      this.W = this.stage.clientWidth || 300;
      this.H = this.stage.clientHeight || 450;
      this.el.style.setProperty('--fs', (this.W / 23).toFixed(2) + 'px');
    }

    fill() {
      const t = this.turn;
      const frontI = t && t.dir < 0 ? this.idx - 1 : this.idx;
      const underI = t ? (t.dir < 0 ? this.idx : this.idx + 1) : this.idx + 1;
      if (this._f !== frontI) { this.fc.innerHTML = pageHTML(frontI); this.ghost.innerHTML = this.fc.innerHTML; this._f = frontI; }
      if (this._u !== underI) { this.uc.innerHTML = pageHTML(underI); this._u = underI; }
    }

    setMode(m) {
      if (m === this.mode) return;
      // the cancelled animation will never report back, so free the book here
      cancelAnimationFrame(this.anim); this.turn = null; this.busy = false;
      this.mode = m;
      this.el.dataset.mode = m;
      const scroll = m === 'scroll';
      this.stage.hidden = scroll; this.scroller.hidden = !scroll;
      if (scroll) this.scroller.scrollTop = 0;
      this.fill(); this.render();
    }

    /* ---------- rendering ---------- */
    reset() {
      const s = (e, css) => Object.assign(e.style, css);
      s(this.front, { clipPath: '', transform: '', boxShadow: '', visibility: '' });
      s(this.under, { transform: '' });
      s(this.flap, { display: 'none', transform: '' });
      this.cast.style.opacity = 0; this.fdim.style.opacity = 0; this.udim.style.opacity = 0;
    }

    render() {
      this.reset();
      const t = this.turn;
      if (!t || this.mode === 'scroll') return;
      const { W, H } = this;
      const P = t.P, C = t.C;
      const p = clamp((W - P.x) / (2 * W), 0, 1);
      if (this.mode === 'slide') {
        this.front.style.transform = `translate3d(${-p * W}px,0,0)`;
        this.front.style.boxShadow = `${8}px 0 30px rgba(0,0,0,${.35 * Math.sin(Math.PI * Math.min(1, p * 1.2))})`;
        this.under.style.transform = `translate3d(${(1 - p) * W * .3}px,0,0)`;
        this.udim.style.opacity = (1 - p) * .25;
        return;
      }
      if (this.mode === 'flip') {
        const a = p * 180;
        this.front.style.transform = `perspective(${W * 3}px) rotateY(${-a}deg)`;
        this.front.style.visibility = a > 90 ? 'hidden' : '';
        this.fdim.style.opacity = Math.min(.5, p);
        this.udim.style.opacity = (1 - p) * .35;
        return;
      }
      // curl
      const dx = C.x - P.x, dy = C.y - P.y, dist = Math.hypot(dx, dy);
      if (dist < .5) return;
      const n = { x: dx / dist, y: dy / dist };
      const M = { x: (P.x + C.x) / 2, y: (P.y + C.y) / 2 };
      const rect = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
      this.front.style.clipPath = poly(clipHalf(rect, M, n, -1));
      const flapPts = clipHalf(rect, M, n, 1);
      this.back.style.clipPath = poly(flapPts);
      const d = { x: -n.y, y: n.x };
      const a = d.x * d.x - d.y * d.y, b = 2 * d.x * d.y, c = b, e = -a;
      const tx = M.x - (a * M.x + c * M.y), ty = M.y - (b * M.x + e * M.y);
      this.flap.style.display = 'block';
      this.flap.style.transform = `matrix(${a},${b},${c},${e},${tx},${ty})`;
      const theta = Math.atan2(d.y, d.x), L = 2 * Math.hypot(W, H);
      const k = Math.sin(Math.PI * clamp(dist / (2 * W), 0, 1));
      const hCast = Math.max(8, Math.min(W * .22, dist * .35));
      const hFold = Math.max(6, Math.min(W * .16, dist * .25));
      const strip = (el, h) => {
        el.style.width = L + 'px'; el.style.height = h + 'px';
        el.style.transform = `translate(${M.x}px,${M.y}px) rotate(${theta}rad) translate(${-L / 2}px,${-h}px)`;
      };
      strip(this.cast, hCast); this.cast.style.opacity = .25 + .55 * k;
      strip(this.fold, hFold); this.fold.style.opacity = .5 + .5 * k;
    }

    /* ---------- motion ---------- */
    start(dir, cy) {
      const { W, H } = this;
      const C = { x: W, y: cy };
      this.turn = { dir, C, P: dir > 0 ? { x: W - .01, y: cy } : { x: -W, y: cy } };
      this.fill();
    }

    constrain(P) {
      const { W, H } = this, C = this.turn.C;
      if (C.y >= H) P.y = clamp(P.y, H * .25, H - .01); else P.y = clamp(P.y, .01, H * .75);
      P.x = clamp(P.x, -W, W - .01);
      const S = { x: 0, y: C.y };
      const r = Math.hypot(P.x - S.x, P.y - S.y);
      if (r > W) { P.x = S.x + (P.x - S.x) * W / r; P.y = S.y + (P.y - S.y) * W / r; }
      const S2 = { x: 0, y: H - C.y }, D = Math.hypot(W, H);
      const r2 = Math.hypot(P.x - S2.x, P.y - S2.y);
      if (r2 > D) { P.x = S2.x + (P.x - S2.x) * D / r2; P.y = S2.y + (P.y - S2.y) * D / r2; }
      return P;
    }

    animateTo(target, ms, lift, done, easing = ease) {
      cancelAnimationFrame(this.anim);
      const t = this.turn, from = { ...t.P };
      if (reduce.matches) ms = Math.min(ms, 120);
      const t0 = performance.now();
      const step = now => {
        const u = clamp((now - t0) / ms, 0, 1), v = easing(u);
        t.P = { x: from.x + (target.x - from.x) * v, y: from.y + (target.y - from.y) * v + lift * Math.sin(Math.PI * v) };
        if (this.mode === 'curl') this.constrain(t.P);
        this.render();
        if (u < 1) this.anim = requestAnimationFrame(step); else done && done();
      };
      this.anim = requestAnimationFrame(step);
    }

    finish(commit) {
      const t = this.turn; if (!t) return;
      const { W } = this;
      const end = commit === (t.dir > 0);
      const target = end ? { x: -W, y: t.C.y } : { x: W - .01, y: t.C.y };
      const ms = 260 + 280 * Math.abs(target.x - t.P.x) / (2 * W);
      this.busy = true;
      this.animateTo(target, ms, 0, () => {
        if (commit) this.idx += t.dir;
        this.turn = null; this.busy = false;
        this.fill(); this.render();
        if (commit) this.onchange(this.idx);
      });
    }

    go(dir) {
      if (this.mode === 'scroll') { this.scroller.scrollBy({ top: dir * this.scroller.clientHeight * .85, behavior: reduce.matches ? 'auto' : 'smooth' }); return; }
      if (this.busy) return;
      this.touched = true;
      const { W, H } = this;
      this.start(dir, H);
      const lift = this.mode === 'curl' ? -H * .14 : 0;
      const target = dir > 0 ? { x: -W, y: H } : { x: W - .01, y: H };
      this.busy = true;
      this.animateTo(target, 440, lift, () => {
        this.idx += dir; this.turn = null; this.busy = false;
        this.fill(); this.render(); this.onchange(this.idx);
      }); // eases out only, so the page is moving as soon as it is tapped
    }

    next() { this.go(1); }
    prev() { this.go(-1); }

    hint() {
      if (this.touched || this.busy || this.turn || this.mode !== 'curl' || reduce.matches) return;
      const { W, H } = this;
      this.start(1, H);
      this.busy = true;
      const mine = this.turn;
      this.animateTo({ x: W * .72, y: H * .86 }, 700, 0, () => {
        setTimeout(() => {
          if (this.turn !== mine) return;   // the reader has moved on
          this.animateTo({ x: W - .01, y: H }, 600, 0, () => { this.turn = null; this.busy = false; this.render(); }, easeInOut);
        }, 260);
      }, easeInOut);
    }

    bind() {
      const st = this.stage;
      let drag = null;
      st.addEventListener('pointerdown', ev => {
        if (this.busy || ev.button > 0) return;
        const r = st.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        const dir = x > this.W * .5 ? 1 : -1;
        this.touched = true;
        drag = { dir, sx: x, sy: y, t: performance.now(), moved: 0, hist: [{ x, t: performance.now() }], id: ev.pointerId, started: false, cy: y > this.H * .5 ? this.H : 0 };
        st.setPointerCapture(ev.pointerId);
      });
      st.addEventListener('pointermove', ev => {
        if (!drag || ev.pointerId !== drag.id) return;
        const r = st.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        drag.moved = Math.max(drag.moved, Math.hypot(x - drag.sx, y - drag.sy));
        const now = performance.now();
        drag.hist.push({ x, t: now }); if (drag.hist.length > 6) drag.hist.shift();
        if (!drag.started) {
          if (drag.moved < 6) return;
          drag.started = true;
          this.start(drag.dir, this.mode === 'curl' ? drag.cy : this.H);
        }
        const k = 1.5;
        const P = { x: (drag.dir > 0 ? this.W : -this.W) + (x - drag.sx) * k, y: this.turn.C.y + (y - drag.sy) * .9 };
        this.turn.P = this.mode === 'curl' ? this.constrain(P) : { x: clamp(P.x, -this.W, this.W - .01), y: P.y };
        this.render();
        ev.preventDefault();
      });
      const end = ev => {
        if (!drag || ev.pointerId !== drag.id) return;
        const d = drag; drag = null;
        if (!d.started) {
          if (d.moved < 6 && performance.now() - d.t < 500) this.go(d.dir);
          return;
        }
        const h = d.hist, a = h[0], b = h[h.length - 1];
        const v = (b.x - a.x) / Math.max(1, b.t - a.t);
        const p = this.turn.P.x;
        const commit = d.dir > 0 ? (p < this.W * .2 || v < -.45) && v < .3 : (p > -this.W * .2 || v > .45) && v > -.3;
        this.finish(commit);
      };
      st.addEventListener('pointerup', end);
      st.addEventListener('pointercancel', end);
      this.el.addEventListener('keydown', ev => {
        if (ev.key === 'ArrowRight' || ev.key === 'PageDown' || ev.key === ' ') { ev.preventDefault(); this.next(); }
        else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); this.prev(); }
      });
    }
  }

  window.Curlbook = Curlbook;
})();
