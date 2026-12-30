// Lit: the selectable library views and the gentle rewards for reading: a daily
// goal with a streak (it never scolds for a missed day) and a small celebration
// when a book is finished. Self-contained; it watches the library and reader.
'use strict';

const Delight = (() => {
  const VIEWS = [['shelf', 'Shelves'], ['grid', 'Grid'], ['list', 'List'], ['spot', 'Spotlight']];
  const GOALS = [5, 10, 20, 30];
  const TICK = 5, IDLE = 120000; // seconds counted per tick; no input for this long means away
  let shelves, seg, chip, lastInput = Date.now();

  const calm = () => Settings.reduce();
  const view = () => VIEWS.some(v => v[0] === Settings.v.view) ? Settings.v.view : 'shelf';

  // ---------- views ----------
  function indicator() {
    const on = $('.on', seg), ind = $('.ind', seg); if (!on || !ind) return;
    ind.style.width = on.offsetWidth + 'px'; ind.style.transform = `translateX(${on.offsetLeft}px)`;
  }
  // Books fly from where they were to where they now belong, one after another.
  function setView(v) {
    if (v === view()) return;
    const cards = $$('.card', shelves), before = cards.map(c => c.getBoundingClientRect());
    Settings.v.view = v; Settings.save();
    shelves.dataset.view = v;
    $$('button', seg).forEach(b => { b.classList.toggle('on', b.dataset.view === v); b.setAttribute('aria-pressed', b.dataset.view === v); });
    indicator(); haptic('tick');
    $$('.rack', shelves).forEach(r => r.scrollLeft = 0);
    spotlight();
    if (calm()) return;
    cards.forEach((c, i) => {
      const a = before[i], b = c.getBoundingClientRect();
      if (!b.width || b.top > innerHeight && a.top > innerHeight) return;
      // `translate` and `scale` leave the spotlight's own transform alone
      c.animate([
        { translate: `${a.left + a.width / 2 - b.left - b.width / 2}px ${a.top + a.height / 2 - b.top - b.height / 2}px`, scale: '1 1' },
        { scale: '.93 1.07', offset: .4 }, { translate: '0 -5px', scale: '1.05 .95', offset: .72 }, { translate: '0 0', scale: '1 1' },
      ], { duration: 620, delay: Math.min(i, 10) * 28, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' });
    });
  }

  // Spotlight: each book turns by how far it is from the middle of its row.
  let spotRaf = 0;
  function spotlight() {
    cancelAnimationFrame(spotRaf);
    spotRaf = requestAnimationFrame(() => {
      if (view() !== 'spot') return;
      for (const rack of $$('.rack', shelves)) {
        const cards = [...rack.children], mid = rack.scrollLeft + rack.clientWidth / 2;
        const ds = cards.map(c => clamp((c.offsetLeft + c.offsetWidth / 2 - mid) / (c.offsetWidth * 1.3), -1, 1));
        cards.forEach((c, i) => { c.style.setProperty('--d', ds[i].toFixed(3)); c.style.setProperty('--a', Math.abs(ds[i]).toFixed(3)); });
      }
    });
  }

  // ---------- daily goal and streak ----------
  const dayKey = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  const log = () => Store.get('readlog', {});
  const goal = () => GOALS.includes(Settings.v.goal) ? Settings.v.goal : 10;
  function streak(l) { // days in a row with a met goal; today only counts once it is met
    let n = l[dayKey()]?.met ? 1 : 0;
    for (let i = 1; l[dayKey(i)]?.met; i++) n++;
    return n;
  }
  function paintGoal() {
    const l = log(), mins = Math.floor((l[dayKey()]?.s || 0) / 60), s = streak(l);
    chip.style.setProperty('--p', Math.min(1, mins / goal()));
    $('b', chip).textContent = `${mins} of ${goal()} min today`;
    $('small', chip).textContent = s ? `${s}-day streak` : 'Tap to change your goal';
    chip.setAttribute('aria-label', `${mins} of ${goal()} minutes read today. Change daily goal.`);
  }
  function tick() {
    if (!Reader.isOpen() || document.hidden) return;
    if (Date.now() - lastInput > IDLE && !speechSynthesis?.speaking) return;
    const l = log(), k = dayKey(), d = l[k] || (l[k] = { s: 0, met: false });
    d.s += TICK;
    if (!d.met && d.s >= goal() * 60) { d.met = true; toast(`Daily goal reached. ${streak(l)}-day streak.`, 3600); haptic('confirm'); }
    const keep = Object.keys(l).slice(-400);
    Store.set('readlog', Object.fromEntries(keep.map(x => [x, l[x]])));
    paintGoal();
  }

  // ---------- finishing a book ----------
  function finished({ id, title }) {
    const done = Store.get('finished', []);
    if (done.includes(id) || $('.finish')) return;
    Store.set('finished', [...done, id]);
    const o = document.createElement('div');
    o.className = 'finish';
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Book finished');
    o.innerHTML = `<div class="finish-card"><h2>The end.</h2><p>You finished “${esc(title)}”.</p><button class="btn primary">Lovely</button></div>`;
    document.body.appendChild(o);
    const close = () => { o.remove(); removeEventListener('keydown', key, true); };
    const key = e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); close(); } };
    addEventListener('keydown', key, true);
    o.onclick = e => { if (e.target === o || e.target.closest('button')) close(); };
    $('button', o).focus();
    haptic('confirm');
    if (!calm()) embers();
  }
  function embers() { // a burst of candle sparks: up, out, then gravity
    const colours = ['#FFB35C', '#FFE7A6', '#FF7A35', '#A9B9FF'];
    for (let i = 0; i < 36; i++) {
      const e = document.createElement('i');
      e.className = 'ember'; e.style.setProperty('--c', colours[i % colours.length]);
      document.body.appendChild(e);
      const a = -Math.PI / 2 + (Math.random() - .5) * 2.6, v = 140 + Math.random() * 230, x = Math.cos(a) * v, y = Math.sin(a) * v;
      e.animate([
        { transform: 'translate(0,0) scale(.3)', opacity: 1 },
        { transform: `translate(${x * .8}px,${y}px) rotate(${x}deg) scale(1)`, opacity: 1, offset: .45, easing: 'cubic-bezier(.4,0,1,.8)' },
        { transform: `translate(${x * 1.25}px,${y + 260}px) rotate(${x * 2}deg) scale(.5)`, opacity: 0 },
      ], { duration: 1100 + Math.random() * 600, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' }).onfinish = () => e.remove();
    }
  }

  // ---------- page movement: the ribbon keeps swinging after the page stops ----------
  function pageTurned(dir) {
    const r = $('#ribbon');
    if (calm() || !r?.classList.contains('on')) return;
    r.animate([0, 11, -7, 4, -2, 0].map(a => ({ transform: `rotate(${a * dir}deg)` })), { duration: 900, easing: 'ease-out' });
  }

  function init() {
    shelves = $('#shelves');
    const bar = document.createElement('div');
    bar.className = 'lib-bar';
    bar.innerHTML = `<div class="seg" role="group" aria-label="Library view"><i class="ind"></i>${VIEWS.map(([v, n]) => `<button data-view="${v}" class="${v === view() ? 'on' : ''}" aria-pressed="${v === view()}">${n}</button>`).join('')}</div>
      <button class="goal"><svg viewBox="0 0 36 36" aria-hidden="true"><circle r="15" cx="18" cy="18"/><circle class="v" r="15" cx="18" cy="18"/></svg><span><b></b><small></small></span></button>`;
    shelves.before(bar);
    seg = $('.seg', bar); chip = $('.goal', bar);
    shelves.dataset.view = view();
    seg.onclick = e => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); };
    chip.onclick = () => { Settings.v.goal = GOALS[(GOALS.indexOf(goal()) + 1) % GOALS.length]; Settings.save(); paintGoal(); haptic('tick'); };
    shelves.addEventListener('scroll', spotlight, true);
    new MutationObserver(spotlight).observe(shelves, { childList: true });
    addEventListener('resize', () => { indicator(); spotlight(); });
    for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, () => lastInput = Date.now(), { passive: true, capture: true });
    document.addEventListener('lit:finished', e => finished(e.detail));
    document.addEventListener('lit:turned', e => pageTurned(e.detail));
    document.fonts.ready.then(indicator);
    requestAnimationFrame(indicator);
    paintGoal();
    setInterval(tick, TICK * 1000);
  }
  return { init };
})();
Delight.init();
