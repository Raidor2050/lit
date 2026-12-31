// Lit: page-turn engine.
// Every turn is "a top page T moving away over an under page U" with progress
// q (0 = T lies flat, 1 = T is gone). Going forward, T is the current page and
// q runs 0 -> 1; going back, T is the previous page and q runs 1 -> 0.
// Modes: curl (a real paper fold with a mirrored back, cast shadow and
// shading), slide (parallax), flip (a 3D hinge). Drags follow the finger and
// release into a spring, so a flick finishes a turn and a hesitant drag
// settles back.
'use strict';

const Turn = (() => {
  // ---------- geometry ----------
  // Clip a convex polygon by the half-plane side(X) <= 0 (Sutherland-Hodgman, one edge).
  function clip(poly, side) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const sa = side(a), sb = side(b);
      if (sa <= 0) out.push(a);
      if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
        const t = sa / (sa - sb);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }
  const polyCSS = pts => pts.length < 3 ? 'polygon(0 0,0 0,0 0)' :
    'polygon(' + pts.map(p => p[0].toFixed(2) + 'px ' + p[1].toFixed(2) + 'px').join(',') + ')';

  // Put a band element along the line through M, extending w toward +n.
  // The band is a fixed BAND px tall and only scaled, so a turn never re-lays it out.
  const BAND = 100;
  function band(el, M, n, w, L) {
    const th = Math.atan2(-n[0], n[1]);
    if (el._len !== L) { el._len = L; el.style.width = L + 'px'; el.style.height = BAND + 'px'; }
    el.style.transform = `translate(${M[0]}px,${M[1]}px) rotate(${th}rad) translate(${-L / 2}px,0) scaleY(${Math.max(0, w) / BAND})`;
  }
  const hideBand = el => { el.style.transform = 'scaleY(0)'; };

  // ---------- spring ----------
  // Semi-implicit Euler spring for arrays of numbers. Slightly underdamped for a
  // lively, paper-like settle.
  function spring({ from, to, v0, stiffness = 210, damping = 26, onFrame, onDone, precision = 0.4 }) {
    let x = from.slice(), v = (v0 || from.map(() => 0)).slice();
    let last = performance.now(), raf = 0, stopped = false, rate = 1;
    const step = now => {
      if (stopped) return;
      let dt = Math.min(0.064, (now - last) / 1000) * rate; last = now;
      const sub = Math.ceil(4 * rate); dt /= sub;
      for (let s = 0; s < sub; s++) {
        for (let i = 0; i < x.length; i++) {
          const a = -stiffness * (x[i] - to[i]) - damping * v[i];
          v[i] += a * dt; x[i] += v[i] * dt;
        }
      }
      const done = x.every((xi, i) => Math.abs(xi - to[i]) < precision && Math.abs(v[i]) < precision * 20);
      if (done) { onFrame(to.slice()); onDone && onDone(); return; }
      onFrame(x);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return { stop() { stopped = true; cancelAnimationFrame(raf); }, hurry() { rate = 2.5; } };
  }
  function tween({ from, to, duration, ease, path, onFrame, onDone }) {
    let last = performance.now(), done = 0, rate = 1, raf = 0, stopped = false;
    const step = now => {
      if (stopped) return;
      done += Math.max(0, now - last) * rate; last = now;
      const t = Math.min(1, done / duration);
      const e = ease(t);
      const x = from.map((f, i) => f + (to[i] - f) * e);
      onFrame(path ? path(x, t) : x);
      if (t < 1) raf = requestAnimationFrame(step); else onDone && onDone();
    };
    raf = requestAnimationFrame(step);
    return { stop() { stopped = true; cancelAnimationFrame(raf); }, hurry() { rate = 2.5; } };
  }
  const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const easeOut = t => 1 - (1 - t) ** 3;

  // ---------- engine ----------
  class Engine {
    // dom: { book, castBand, flapOuter, flapWrap, flapShade }
    constructor(dom) { this.d = dom; this.anim = null; this.mode = 'curl'; this.speed = 1; }
    size(W, H, spineX = 0) { this.W = W; this.H = H; this.sx = spineX; } // spineX > 0: two-page spread, the right page turns over the spine

    // Begin a turn. T = top layer element, U = under layer element, F = flap layer element (curl only)
    begin({ T, U, F, dir, mode, cornerY }) {
      this.stop();
      Object.assign(this, { T, U, F, dir, mode: mode || this.mode });
      this.cy = cornerY;
      // A single page with room beside it (PC and tablet landscape): what turns past
      // the spine would hang over bare desk and then blink out, so it fades away there.
      this.beside = !this.sx && this.d.book.offsetLeft > 24;
      // (the flap's box is twice the book's width, so its own left edge of page is at 50%)
      const fade = this.beside ? `linear-gradient(90deg, transparent calc(50% - ${Math.min(90, this.d.book.offsetLeft)}px), #000 50%)` : '';
      this.d.flapOuter.style.maskImage = this.d.flapOuter.style.webkitMaskImage = fade;
      this.d.book.classList.add('turning', 'turn-' + this.mode);
      for (const el of [T, U]) el.classList.add('show');
      this.shadeT = T.querySelector('.shade'); this.shadeU = U.querySelector('.shade');
      // paint the styles that stay the same for the whole turn once, not per frame
      if (this.mode === 'slide') {
        T.style.boxShadow = '12px 0 32px rgba(0,0,0,.26)';
        this.shadeU.style.background = '#000';
      } else if (this.mode === 'flip') {
        T.style.transformOrigin = '0 50%';
        this.shadeU.style.background = '#000';
        this.back = null;
      } else {
        // the soft edge shadow is the costliest effect; phones keep the cast and fold shading only
        this.lift = !matchMedia('(pointer:coarse)').matches;
        if (!this.lift) this.d.flapOuter.style.filter = '';
      }
      U.style.zIndex = 1; T.style.zIndex = 3;
      if (this.mode === 'curl') {
        this.d.flapOuter.style.display = 'block';
        F.classList.add('show');
      }
    }

    // ----- rendering per mode -----
    gone(q, from) { return this.beside ? Math.min(1, Math.max(0, (0.97 - q) / (0.97 - from))) : 1; }

    renderQ(q) { // slide and flip are driven by scalar progress
      const { T, U, W, shadeT, shadeU } = this; this.q = q;
      if (this.mode === 'flip') T.style.opacity = this.gone(q, 0.4);
      if (this.mode === 'slide') {
        T.style.transform = `translate3d(${-q * W}px,0,0)`;
        if (this.beside) T.style.clipPath = `inset(0 -40px 0 ${q * W}px)`; // slips into the binding
        U.style.transform = `translate3d(${(1 - q) * W * 0.28}px,0,0) scale(${0.94 + 0.06 * q})`;
        shadeU.style.opacity = (1 - q) * 0.35;
      } else { // flip: hinge on the left edge
        T.style.transform = `perspective(${W * 2.6}px) rotateY(${-180 * q}deg)`;
        const back = q > 0.5;
        if (back !== this.back) { this.back = back; shadeT.style.background = back ? 'var(--page)' : 'linear-gradient(90deg, rgba(0,0,0,0) 40%, rgba(0,0,0,.35))'; }
        shadeT.style.opacity = back ? 0.86 : Math.sin(Math.PI * Math.max(0, q));
        shadeU.style.opacity = (1 - q) * 0.3;
      }
    }

    renderP(P) { // curl is driven by the corner point P
      const { W, H, T, F } = this, d = this.d, cy = this.cy;
      const C = [W, cy], sx = this.sx || 0, pw = W - sx;
      // keep the paper from tearing at the spine
      const S1 = [sx, cy], S2 = [sx, H - cy], D = Math.hypot(pw, H);
      let v = [P[0] - S1[0], P[1] - S1[1]], l = Math.hypot(v[0], v[1]);
      if (l > pw) P = [S1[0] + v[0] * pw / l, S1[1] + v[1] * pw / l];
      v = [P[0] - S2[0], P[1] - S2[1]]; l = Math.hypot(v[0], v[1]);
      if (l > D) P = [S2[0] + v[0] * D / l, S2[1] + v[1] * D / l];
      this.P = P;
      this.q = Math.min(1, Math.max(0, (W - P[0]) / (2 * pw)));
      d.flapOuter.style.opacity = this.gone(this.q, 0.8);

      const dx = C[0] - P[0], dy = C[1] - P[1], len = Math.hypot(dx, dy);
      if (len < 0.75) {
        T.style.clipPath = ''; d.flapWrap.style.clipPath = 'polygon(0 0,0 0,0 0)';
        hideBand(d.castBand);
        return;
      }
      const n = [dx / len, dy / len];
      const M = [(C[0] + P[0]) / 2, (C[1] + P[1]) / 2];
      const side = X => (X[0] - M[0]) * n[0] + (X[1] - M[1]) * n[1];
      const rect = [[0, 0], [W, 0], [W, H], [0, H]];
      const keep = clip(rect, side);
      const fold = clip(rect, X => -side(X));
      T.style.clipPath = polyCSS(keep);

      // flap = folded part, mirrored across the fold line
      const k = 2 * (M[0] * n[0] + M[1] * n[1]);
      const a = 1 - 2 * n[0] * n[0], b = -2 * n[0] * n[1], dd = 1 - 2 * n[1] * n[1];
      d.flapWrap.style.transform = `matrix(${a},${b},${b},${dd},${k * n[0]},${k * n[1]})`;
      d.flapWrap.style.clipPath = polyCSS(fold);
      let depth = 0; for (const X of fold) depth = Math.max(depth, side(X));
      const L = (W + H) * 3;
      band(d.flapShade, M, n, depth + 2, L);
      // shadow the turning page casts on the page below
      const q = this.q;
      band(d.castBand, M, n, Math.min(len * 0.45, 22 + 60 * Math.sin(Math.PI * Math.min(q, 0.5))), L);
      d.castBand.style.opacity = Math.min(1, len / 40);
      if (this.lift) d.flapOuter.style.filter = `drop-shadow(${-6 * n[0]}px ${-6 * n[1]}px 10px rgba(0,0,0,${0.18 + 0.12 * Math.sin(Math.PI * q)}))`;
      // In a spread the back of the turning leaf is the next left page: mirror it across the spine
      F.style.transformOrigin = '0 0';
      F.style.transform = sx ? `matrix(-1,0,0,1,${2 * sx},0)` : '';
    }

    // map a drag (offset from where the finger went down) to the current mode
    drag(dx, dy, start) {
      this.next = [dx, dy, start];
      if (!this.raf) this.raf = requestAnimationFrame(() => this.flush());
    }
    flush() { // draw a waiting drag position now
      cancelAnimationFrame(this.raf); this.raf = 0;
      const n = this.next; this.next = null;
      if (n) this.drawDrag(...n);
    }
    drawDrag(dx, dy, start) {
      if (this.mode === 'curl') {
        const pw = this.W - (this.sx || 0);
        const lift = -(this.cy > this.H / 2 ? 1 : -1) * this.H * 0.06 * Math.sin(Math.PI * Math.min(1, Math.max(0, (this.W - (start.P[0] + 2 * dx)) / (2 * pw))));
        this.renderP([start.P[0] + 2 * dx, start.P[1] + dy + lift]);
      } else {
        this.renderQ(Math.min(1, Math.max(0, start.q - dx / (this.W - (this.sx || 0)))));
      }
    }
    startState(q0) {
      const P = q0 === 0 ? [this.W, this.cy] : [2 * (this.sx || 0) - this.W, this.cy];
      return { q: q0, P };
    }

    // animate to q target (0 or 1). vx = finger velocity in px/s along x.
    settle(target, vx, done) {
      this.flush(); // the release must start from where the finger really was
      this.stop();
      const finish = () => { this.anim = null; done(); };
      if (this.mode === 'curl') {
        const lo = 2 * (this.sx || 0) - this.W - 2, hi = this.W;
        const to = target === 1 ? [lo, this.cy] : [hi, this.cy];
        const from = this.P || this.startState(1 - target).P;
        // a fast flick keeps its speed, but never throws the paper past where it lands
        const dist = to[0] - from[0];
        let v = Math.max(-5000, Math.min(5000, vx * 2));
        if (Math.sign(v) !== Math.sign(dist) || Math.abs(dist) < 24) v = 0;
        this.anim = spring({ from, to, v0: [v, 0], stiffness: 320 * this.speed ** 2, damping: 34 * this.speed, precision: 2,
          onFrame: P => this.renderP([Math.max(lo, Math.min(hi, P[0])), P[1]]), onDone: finish });
      } else {
        this.anim = spring({ from: [this.q], to: [target], v0: [-vx / this.W], precision: 0.002,
          stiffness: 230 * this.speed ** 2, damping: 28 * this.speed,
          onFrame: x => this.renderQ(Math.min(1.02, Math.max(-0.02, x[0]))), onDone: finish });
      }
    }

    // a full animated turn without a finger (tap, key, wheel, read aloud)
    play(fromQ, toQ, done) {
      this.stop();
      const dur = (this.mode === 'curl' ? 720 : this.mode === 'flip' ? 680 : 460) / this.speed;
      const finish = () => { this.anim = null; done(); };
      if (this.mode === 'curl') {
        const end = 2 * (this.sx || 0) - this.W - 2;
        const A = fromQ === 0 ? [this.W, this.cy] : [end, this.cy];
        const B = toQ === 0 ? [this.W, this.cy] : [end, this.cy];
        const sgn = this.cy > this.H / 2 ? 1 : -1;
        this.anim = tween({ from: A, to: B, duration: dur, ease: easeInOut,
          path: (x, t) => [x[0], x[1] - sgn * this.H * 0.16 * Math.sin(Math.PI * t)],
          onFrame: P => this.renderP(P), onDone: finish });
      } else {
        this.anim = tween({ from: [fromQ], to: [toQ], duration: dur, ease: this.mode === 'flip' ? easeInOut : easeOut,
          onFrame: x => this.renderQ(x[0]), onDone: finish });
      }
      return dur;
    }
    hurry() { this.anim?.hurry?.(); }

    stop() {
      cancelAnimationFrame(this.raf); this.raf = 0; this.next = null;
      if (this.anim) { this.anim.stop(); this.anim = null; }
    }

    // clear all turn styling
    end() {
      const d = this.d;
      for (const el of [this.T, this.U, this.F]) {
        if (!el) continue;
        el.style.clipPath = ''; el.style.transform = ''; el.style.boxShadow = ''; el.style.zIndex = '';
        el.style.transformOrigin = ''; el.style.opacity = '';
        const s = el.querySelector('.shade'); if (s) { s.style.opacity = 0; s.style.background = ''; }
      }
      d.flapOuter.style.display = 'none'; d.flapOuter.style.opacity = '';
      hideBand(d.castBand);
      d.book.classList.remove('turning', 'turn-curl', 'turn-slide', 'turn-flip');
      this.P = null;
    }
  }

  return { Engine, spring, tween, easeOut, easeInOut };
})();
