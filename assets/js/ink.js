/* Ink: every drawing in the book is penned live. Shapes are described as plain
   paths, given a slight hand wobble once, then drawn stroke by stroke with a nib
   that follows the line. No dependencies, original artwork. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- shape helpers (all return path data) ---------- */
  const L = (...p) => 'M' + p.join(' L');
  const rect = (x, y, w, h, r = 4) => `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y}`;
  const circ = (cx, cy, r) => `M${cx - r} ${cy} C${cx - r} ${cy - r * 1.34} ${cx + r} ${cy - r * 1.34} ${cx + r} ${cy} C${cx + r} ${cy + r * 1.34} ${cx - r} ${cy + r * 1.34} ${cx - r} ${cy}`;
  // seeded noise so a drawing looks the same on every visit
  const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function blob(cx, cy, r, seed) {
    const R = rnd(seed), n = 11, pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * 6.283, k = r * (.74 + R() * .52); pts.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k * .9]); }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let d = 'M' + mid(pts[n - 1], pts[0]).map(v => v.toFixed(1)).join(' ');
    for (let i = 0; i < n; i++) d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mid(pts[i], pts[(i + 1) % n]).map(v => v.toFixed(1)).join(' ')}`;
    return d + 'Z';
  }
  const drops = (cx, cy, spread, n, seed) => {
    const R = rnd(seed);
    return Array.from({ length: n }, () => blob(cx + (R() - .5) * spread, cy + (R() - .5) * spread * .7, 1.2 + R() * 3.4, 1 + Math.floor(R() * 9999)));
  };

  /* ---------- the drawings ---------- */
  const AMBER = '#ffb35c', BLUE = '#7d93e8', ROSE = '#e8857a', GREEN = '#8fbf7a';
  const ART = {
    cover() {
      return { box: '0 0 200 190', wash: [[blob(100, 70, 52, 7), AMBER, .3]], lines: [
        'M100 22 C120 50 134 66 128 86 C123 101 112 108 100 108 C88 108 77 101 72 86 C66 66 80 50 100 22',
        'M100 58 C108 72 114 80 111 90 C108 97 105 99 100 99 C95 99 92 97 89 90 C86 80 92 72 100 58',
        'M100 108 C99 116 101 122 100 128',
        'M100 128 C78 118 52 118 30 126 L30 170 C52 162 78 162 100 174 C122 162 148 162 170 170 L170 126 C148 118 122 118 100 128 L100 174',
        'M42 136 C58 132 74 133 88 138', 'M42 148 C58 144 74 145 88 150', 'M112 138 C126 133 142 132 158 136', 'M112 150 C126 145 142 144 158 148',
        L('100 6', '100 14'), L('140 30', '133 37'), L('60 30', '67 37'), L('158 72', '148 73'), L('42 72', '52 73')
      ] };
    },
    lamp() {
      return { box: '0 0 400 380', wash: [[blob(285, 120, 86, 11), AMBER, .34], [blob(120, 176, 40, 23), BLUE, .26]], lines: [
        'M30 292 C90 270 140 272 190 300 C240 272 290 270 350 292',
        'M30 292 L36 214 C92 192 146 196 190 224 C234 196 288 192 344 214 L350 292',
        L('190 224', '190 300'),
        'M20 300 C86 284 142 288 190 314 C238 288 294 284 360 300',
        'M60 226 C92 218 124 220 160 234', 'M60 242 C92 234 124 236 166 250', 'M62 258 C92 250 120 252 150 262', 'M64 272 C92 265 118 267 164 280',
        'M220 234 C252 220 288 218 322 226', 'M216 250 C248 236 284 234 320 242', 'M224 264 C252 252 280 250 318 258', 'M218 280 C248 268 284 265 316 272',
        'M270 204 L270 138 C270 132 274 130 278 130 L298 130 C302 130 306 132 306 138 L306 200',
        'M270 142 C276 150 280 142 284 152 C286 164 292 162 292 150 C296 142 302 148 306 140',
        L('288 130', '290 116'),
        'M290 62 C304 84 312 96 306 108 C302 116 296 119 290 119 C284 119 278 116 274 108 C268 96 280 84 290 62',
        'M290 88 C296 98 299 103 296 108 C294 112 292 113 290 113 C288 113 286 112 284 108 C281 103 285 98 290 88',
        L('290 30', '290 46'), L('338 58', '324 68'), L('242 58', '256 68'), L('356 108', '338 108'), L('224 108', '242 108'),
        'M252 206 C272 214 310 214 330 204 C326 220 256 222 252 206',
        'M62 186 C56 176 60 164 74 160 L74 150 L106 150 L106 160 C120 164 124 176 118 186 C110 200 70 200 62 186',
        L('72 150', '108 150'), 'M66 176 C80 182 100 182 114 176',
        'M92 148 C96 112 120 66 170 40 C172 80 144 120 96 140', 'M94 146 C112 108 136 76 166 46',
        L('116 108', '140 106'), L('126 92', '152 86'), L('110 124', '128 126')
      ], fill: drops(56, 118, 56, 6, 3) };
    },
    road() {
      return { box: '0 0 400 230', wash: [[blob(330, 52, 42, 5), AMBER, .4], [blob(120, 190, 90, 8), GREEN, .2]], lines: [
        'M14 208 C90 214 130 188 108 168 C84 146 150 130 214 140 C286 150 320 130 286 110 C256 92 300 70 368 74',
        'M44 222 C128 226 170 190 140 172 C130 160 170 152 214 158 C296 168 350 134 312 108 C292 94 320 86 372 88',
        L('96 168', '96 128'), 'M96 128 C108 124 114 136 128 130 L124 148 C114 154 106 142 96 146',
        L('226 138', '226 98'), 'M226 98 C238 94 244 106 258 100 L254 118 C244 124 236 112 226 116',
        L('344 74', '344 34'), 'M344 34 C356 30 362 42 376 36 L372 54 C362 60 354 48 344 52',
        circ(52, 214, 7), 'M16 120 C40 96 56 104 70 84 C84 100 104 96 118 120', 'M150 96 C166 76 180 82 190 66 C200 82 214 80 224 92'
      ] };
    },
    sky() {
      return { box: '0 0 400 380', wash: [[blob(108, 108, 66, 4), AMBER, .42], [blob(302, 100, 58, 19), BLUE, .28], [blob(210, 296, 110, 31), AMBER, .22]], lines: [
        circ(108, 108, 34),
        L('108 52', '108 30'), L('108 164', '108 186'), L('52 108', '30 108'), L('164 108', '186 108'), L('68 68', '52 52'), L('148 148', '164 164'), L('148 68', '164 52'), L('68 148', '52 164'),
        'M316 58 C276 64 264 116 296 138 C316 152 342 146 352 132 C312 136 290 100 316 58',
        L('244 56', '244 72'), L('236 64', '252 64'), L('364 184', '364 198'), L('357 191', '371 191'), L('230 148', '230 160'), L('224 154', '236 154'),
        'M160 262 L196 202 L262 202 L292 262 C262 272 192 272 160 262',
        L('226 268', '226 334'), 'M188 344 C190 330 262 330 264 344 Z', L('110 346', '330 346'),
        'M180 276 C170 300 160 318 148 332', 'M272 276 C282 300 292 318 304 332', 'M226 280 L226 292',
        L('248 270', '250 300'), circ(250, 305, 4)
      ], fill: drops(344, 306, 46, 5, 17) };
    },
    sound() {
      return { box: '0 0 400 220', wash: [[blob(200, 112, 74, 13), BLUE, .24]], lines: [
        'M142 126 C136 40 264 40 258 126',
        'M152 126 C150 54 250 54 248 126',
        rect(132, 122, 30, 58, 14), rect(238, 122, 30, 58, 14),
        'M110 116 C96 134 96 170 110 188', 'M88 100 C66 130 66 176 88 204', 'M66 88 C36 124 36 184 66 214',
        'M290 116 C304 134 304 170 290 188', 'M312 100 C334 130 334 176 312 204', 'M334 88 C364 124 364 184 334 214',
        'M186 150 C190 130 196 170 200 150 C204 130 210 170 214 150'
      ], fill: drops(58, 58, 56, 6, 29) };
    },
    globe() {
      const books = [[62, 62, -18], [318, 70, 14], [52, 180, 12], [326, 176, -10]];
      return { box: '0 0 400 240', wash: [[blob(200, 122, 82, 21), BLUE, .26], [blob(326, 180, 30, 2), ROSE, .4], [blob(62, 64, 30, 9), AMBER, .45]], lines: [
        circ(200, 120, 72),
        'M200 48 C156 72 156 168 200 192', 'M200 48 C244 72 244 168 200 192', L('200 48', '200 192'), L('128 120', '272 120'),
        'M140 82 C172 96 228 96 260 82', 'M140 158 C172 144 228 144 260 158',
        'M94 150 C40 100 150 30 260 44 C360 58 372 130 300 172',
        ...books.flatMap(([x, y, a]) => {
          const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
          const p = (dx, dy) => `${(x + dx * c - dy * s).toFixed(1)} ${(y + dx * s + dy * c).toFixed(1)}`;
          return [L(p(-22, -15), p(0, -10), p(22, -15), p(22, 14), p(0, 19), p(-22, 14), p(-22, -15)), L(p(0, -10), p(0, 19))];
        })
      ] };
    },
    end() {
      return { box: '0 0 300 90', wash: [[blob(150, 44, 34, 41), AMBER, .34]], lines: [
        'M16 52 C56 20 96 76 130 46 C140 36 132 26 124 34 C116 46 140 58 150 44 C160 58 184 46 176 34 C168 26 160 36 170 46 C204 76 244 20 284 52',
        'M150 20 C156 28 158 34 154 38 C152 41 148 41 146 38 C142 34 144 28 150 20'
      ], fill: drops(48, 40, 44, 4, 51) };
    }
  };

  /* ---------- hand wobble: resample each path and nudge the points ---------- */
  function wobble(d, amp, seed, host) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d); host.appendChild(p);
    const len = p.getTotalLength(), n = Math.max(2, Math.ceil(len / 7)), R = rnd(seed), pts = [];
    for (let i = 0; i <= n; i++) {
      const q = p.getPointAtLength(len * i / n), end = i === 0 || i === n ? .35 : 1;
      pts.push([q.x + (R() - .5) * amp * end, q.y + (R() - .5) * amp * end]);
    }
    p.remove();
    let out = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < n; i++) out += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${((pts[i][0] + pts[i + 1][0]) / 2).toFixed(1)} ${((pts[i][1] + pts[i + 1][1]) / 2).toFixed(1)}`;
    return [out + ` L${pts[n][0].toFixed(1)} ${pts[n][1].toFixed(1)}`, len];
  }

  class Drawing {
    constructor(host) {
      const art = ART[host.dataset.draw]();
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', art.box); svg.setAttribute('class', 'ink'); svg.setAttribute('aria-hidden', 'true');
      host.appendChild(svg);
      const add = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
      (art.wash || []).forEach(([d, fill, o], i) => {
        const w = add('path', { d, fill, class: 'wash' });
        w.style.setProperty('--o', o); w.style.setProperty('--d', (.5 + i * .25) + 's');
      });
      (art.fill || []).forEach((d, i) => { const f = add('path', { d, class: 'drop' }); f.style.setProperty('--d', (.9 + i * .09) + 's'); });
      this.strokes = [];
      let t = .1;
      art.lines.forEach((raw, i) => {
        const [d, len] = wobble(raw, 1.7, 100 + i * 13, svg);
        const ghost = add('path', { d: wobble(raw, 3.4, 900 + i * 7, svg)[0], class: 'ln ghost', pathLength: 1 });
        const main = add('path', { d, class: 'ln', pathLength: 1 });
        const dur = Math.min(.62, Math.max(.09, len / 620));
        this.strokes.push({ main, ghost, t, dur, len: 0 });
        t += dur * .62;
      });
      this.total = t + .7;
      this.nib = add('g', { class: 'nib' });
      add('path', { d: 'M0 0 L7 -16 C12 -22 18 -30 26 -44 C30 -40 34 -36 38 -33 C28 -24 20 -16 16 -10 Z' }, this.nib);
      add('path', { d: 'M0 0 L10 -13', class: 'slit' }, this.nib);
      add('circle', { cx: 11, cy: -14, r: 1.8, class: 'slit' }, this.nib);
      this.svg = svg; this.raf = 0;
      this.reset();
    }
    set(s, q) { s.main.style.strokeDashoffset = s.ghost.style.strokeDashoffset = (1 - q).toFixed(4); s.main.style.opacity = s.ghost.style.opacity = q ? '' : 0; }
    reset() {
      cancelAnimationFrame(this.raf); this.raf = 0;
      this.strokes.forEach(s => this.set(s, 0));
      this.nib.style.opacity = 0; this.svg.classList.remove('go');
    }
    finish() { cancelAnimationFrame(this.raf); this.strokes.forEach(s => this.set(s, 1)); this.nib.style.opacity = 0; this.svg.classList.add('go'); }
    play(delay = 0) {
      this.reset();
      if (still.matches) return this.finish();
      this.svg.classList.add('go');
      const t0 = performance.now() + delay * 1000;
      const step = now => {
        const t = (now - t0) / 1000;
        let tip = null;
        for (const s of this.strokes) {
          const q = Math.max(0, Math.min(1, (t - s.t) / s.dur)), e = q < .5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
          if (s.q !== e || !q) { this.set(s, e); s.q = e; }
          if (q > 0 && q < 1) tip = [s, e];
        }
        if (tip) {
          const [s, e] = tip; s.len = s.len || s.main.getTotalLength();
          const p = s.main.getPointAtLength(s.len * e);
          this.nib.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
          this.nib.style.opacity = 1;
        } else if (t > 0) this.nib.style.opacity = 0;
        if (t < this.total) this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    }
  }

  window.Ink = { Drawing, blob };
})();
