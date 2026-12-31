// Lit — zooming into a page: pinch, double-tap, Ctrl + wheel, the + and − keys
// and a slider that pops up on the left. Drag to move around; double-tap again
// for the original size. The page is scaled with a transform, so pagination is
// untouched and every page turn starts again at 100%.
'use strict';

const Zoom = (() => {
  const MIN = 1, MAX = 4, TAP_ZOOM = 2.2, DOUBLE = 230;
  let z = 1, tx = 0, ty = 0;
  let reader, stage, book, scroller, bar, track, pct;
  let hooks = { cancel() {}, sharpen() {}, soften() {} };
  const pts = new Map();
  let pinch = null, pan = null, last = null, pending = 0, settleT = 0, sharpT = 0;

  const view = () => Settings.v.mode === 'scroll' ? scroller : book;
  const zoomed = () => z > 1.001;

  // where the page sits before any zoom (offsets ignore transforms)
  function box() {
    const v = view(), s = stage.getBoundingClientRect();
    return { s, x: v.offsetLeft, y: v.offsetTop, w: v.offsetWidth, h: v.offsetHeight };
  }
  // keep the zoomed page covering the screen, or centred when it is smaller
  const bound = (t, size, room, at) => size <= room ? (room - size) / 2 - at : clamp(t, room - size - at, -at);

  function paint(animate) {
    const v = view();
    if (!zoomed()) { z = 1; tx = ty = 0; }
    else { const b = box(); tx = bound(tx, b.w * z, b.s.width, b.x); ty = bound(ty, b.h * z, b.s.height, b.y); }
    v.style.transformOrigin = '0 0';
    v.style.transition = animate && !Settings.reduce() ? 'transform .45s cubic-bezier(.2,.9,.25,1.04)' : 'none';
    v.style.transform = zoomed() ? `translate(${tx}px,${ty}px) scale(${z})` : '';
    reader.classList.toggle('zoomed', zoomed());
    const f = Math.log(z) / Math.log(MAX);
    track.style.setProperty('--f', f.toFixed(4));
    track.setAttribute('aria-valuenow', Math.round(z * 100));
    pct.textContent = Math.round(z * 100) + '%';
    // once the zoom rests, ask for a sharper copy of a page image (PDF)
    clearTimeout(sharpT);
    if (z > 1.3) sharpT = setTimeout(() => hooks.sharpen(), 260);
    else if (!zoomed()) hooks.soften();
  }

  // zoom so that the point under (sx, sy) stays under it
  function zoomAt(next, sx, sy, animate) {
    const b = box(), n = clamp(next, MIN, MAX);
    const px = sx - b.s.left - b.x, py = sy - b.s.top - b.y;
    tx = px - n * ((px - tx) / z); ty = py - n * ((py - ty) / z);
    z = n < 1.02 ? 1 : n;
    paint(animate);
  }
  const zoomCentre = (next, animate) => { const s = stage.getBoundingClientRect(); zoomAt(next, s.left + s.width / 2, s.top + s.height / 2, animate); };

  function panBy(dx, dy) {
    const wanted = ty + dy;
    tx += dx; ty = wanted;
    paint(false);
    // in scroll mode, dragging past the edge carries on through the book
    if (view() === scroller && Math.abs(wanted - ty) > .5) scroller.scrollTop -= (wanted - ty) / z;
  }

  function reset(animate) {
    clearTimeout(pending); last = null; pinch = pan = null;
    if (!reader || !zoomed()) return false;
    z = 1; paint(animate);
    return true;
  }

  // Called by the reader for a plain tap. Edges still turn pages at once; in the
  // middle a second tap soon after zooms, otherwise `single` runs.
  function tap(e, xFrac, single) {
    if (!zoomed() && (xFrac < .22 || xFrac > .78)) return false;
    const now = performance.now();
    if (last && now - last.t < DOUBLE && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 40) {
      clearTimeout(pending); last = null;
      if (zoomed()) reset(true); else zoomAt(TAP_ZOOM, e.clientX, e.clientY, true);
      haptic('light');
      return true;
    }
    last = { t: now, x: e.clientX, y: e.clientY };
    clearTimeout(pending);
    pending = setTimeout(single, DOUBLE);
    return true;
  }

  const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

  function down(e) {
    if (!stage.contains(e.target)) return;
    if (e.pointerType === 'mouse' && e.button > 0) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      clearTimeout(pending); last = null; pan = null;
      hooks.cancel();
      const m = two();
      pinch = { d: m.d, x: m.x, y: m.y, z };
      reader.classList.add('pinching');
      try { getSelection().removeAllRanges(); } catch {}
      e.stopPropagation();
    } else if (zoomed() && !e.target.closest('a[href], .sticky, .ribbon')) {
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    }
  }
  function move(e) {
    const p = pts.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (pinch && pts.size > 1) {
      const m = two();
      panBy(m.x - pinch.x, m.y - pinch.y);
      pinch.x = m.x; pinch.y = m.y;
      zoomAt(pinch.z * m.d / pinch.d, m.x, m.y, false);
      e.stopPropagation();
    } else if (pan && pan.id === e.pointerId) {
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (!pan.on && Math.hypot(dx, dy) < 8) return;
      if (!pan.on) { pan.on = true; try { stage.setPointerCapture(e.pointerId); } catch {} reader.classList.add('panning'); }
      pan.x = e.clientX; pan.y = e.clientY;
      panBy(dx, dy);
    }
  }
  function up(e) {
    if (!pts.delete(e.pointerId)) return;
    if (pan && pan.id === e.pointerId) pan = null;
    if (pinch && pts.size < 2) {
      pinch = null;
      reader.classList.remove('pinching');
      if (z < 1.12) { z = 1; } paint(true);
      haptic('tick');
    }
    if (!pts.size) reader.classList.remove('panning');
  }

  function wheel(e) {
    if (!stage.contains(e.target)) return;
    if (e.ctrlKey) { // Ctrl + wheel, and the trackpad pinch
      e.preventDefault(); e.stopPropagation();
      zoomAt(z * Math.exp(-clamp(e.deltaY, -60, 60) * .006), e.clientX, e.clientY, false);
    } else if (zoomed()) {
      e.preventDefault(); e.stopPropagation();
      panBy(-e.deltaX, -e.deltaY);
    }
  }

  function key(e) {
    if (e.key === '+' || e.key === '=') zoomCentre(z * 1.25, true);
    else if (e.key === '-') zoomCentre(z / 1.25, true);
    else if (e.key === '0') reset(true);
    else if (e.key === 'Escape') return reset(true);
    else return false;
    e.preventDefault();
    return true;
  }

  function makeBar() {
    bar = document.createElement('div');
    bar.className = 'zoombar';
    bar.innerHTML = `<button class="zb" data-z="in" aria-label="Zoom in">+</button>
      <div class="ztrack" role="slider" tabindex="0" aria-label="Zoom" aria-orientation="vertical" aria-valuemin="100" aria-valuemax="400" aria-valuenow="100"><i class="zfill"></i><i class="zknob"></i></div>
      <button class="zb" data-z="out" aria-label="Zoom out">−</button>
      <button class="zpct" aria-label="Back to original size">100%</button>`;
    reader.appendChild(bar);
    track = bar.querySelector('.ztrack'); pct = bar.querySelector('.zpct');
    let drag = null;
    const set = e => { const r = track.getBoundingClientRect(); zoomCentre(Math.pow(MAX, clamp((r.bottom - e.clientY) / r.height, 0, 1)), false); };
    track.addEventListener('pointerdown', e => { drag = e.pointerId; track.setPointerCapture(drag); bar.classList.add('held'); set(e); });
    track.addEventListener('pointermove', e => { if (drag === e.pointerId) set(e); });
    for (const t of ['pointerup', 'pointercancel']) track.addEventListener(t, () => { drag = null; bar.classList.remove('held'); });
    track.addEventListener('keydown', e => {
      const k = e.key === 'ArrowUp' ? 1.15 : e.key === 'ArrowDown' ? 1 / 1.15 : 0;
      if (k) { e.preventDefault(); e.stopPropagation(); zoomCentre(z * k, true); }
    });
    bar.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.z) zoomCentre(b.dataset.z === 'in' ? z * 1.35 : z / 1.35, true);
      else reset(true);
      haptic('tick');
    });
  }

  function init(h) {
    hooks = h;
    reader = $('#reader'); stage = $('#stage'); book = $('#book'); scroller = $('#scroller');
    makeBar();
    reader.addEventListener('pointerdown', down, true);
    reader.addEventListener('pointermove', move, true);
    reader.addEventListener('pointerup', up, true);
    reader.addEventListener('pointercancel', up, true);
    reader.addEventListener('wheel', wheel, { capture: true, passive: false });
    // two fingers (and any drag while zoomed) belong to the zoom, not to native scrolling
    stage.addEventListener('touchmove', e => { if (e.touches.length > 1 || zoomed()) e.preventDefault(); }, { passive: false });
    // a double-click zooms rather than selecting a word
    stage.addEventListener('mousedown', e => { if (e.detail > 1) e.preventDefault(); });
  }

  return { init, tap, key, reset, zoomed, busy: () => !!pinch || zoomed() };
})();
