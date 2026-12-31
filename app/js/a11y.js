// Lit — accessibility: the settings that reshape the app, and the plumbing that
// makes it work by keyboard, by screen reader, or with less to squint at.
'use strict';

const A11y = (() => {
  const OPTS = [
    ['contrast', 'High contrast', 'Solid text and strong outlines'],
    ['bold', 'Bold book text'],
    ['easy', 'Easy-reading spacing', 'Atkinson font with open letters and lines'],
    ['big', 'Larger app text'],
    ['menubtn', 'Menu button on the page', 'Instead of tapping the middle'],
    ['keys', 'Single-key shortcuts', 'M for the menu, + − 0 to zoom'],
  ];
  const on = k => k === 'keys' ? Settings.v.keys !== false : !!Settings.v[k];
  const keys = () => on('keys');

  function apply() {
    const c = document.documentElement.classList;
    for (const [k] of OPTS) if (k !== 'keys') c.toggle('a-' + k, on(k));
  }

  // the rows for the app settings sheet
  const html = () => `<fieldset class="as-row a11y"><legend>Accessibility</legend>${OPTS.map(([k, name, hint]) =>
    `<label class="tg"><input type="checkbox" data-a11y="${k}" ${on(k) ? 'checked' : ''}><span></span><i>${name}${hint ? `<small>${hint}</small>` : ''}</i></label>`).join('')}</fieldset>`;
  function bind(root) {
    root.querySelectorAll('[data-a11y]').forEach(box => box.addEventListener('change', () => {
      Settings.v[box.dataset.a11y] = box.checked; Settings.save(); apply(); haptic('tick');
      if (['bold', 'easy'].includes(box.dataset.a11y)) document.dispatchEvent(new Event('lit:type'));
    }));
  }

  // ---------- screen readers ----------
  const PRESSABLE = '.seg button, .sw, .tabs button, #bm-colors button, #bm-icons button, .note-dots button';
  const pressed = b => b.setAttribute('aria-pressed', b.classList.contains('on'));

  function init() {
    apply();
    const reader = $('#reader'), nav = $('#nav');

    // chosen buttons say so
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'attributes') { if (m.target.matches?.(PRESSABLE)) pressed(m.target); }
        else for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches(PRESSABLE)) pressed(n); n.querySelectorAll(PRESSABLE).forEach(pressed); }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    document.querySelectorAll(PRESSABLE).forEach(pressed);

    // what is off screen can't be tabbed to
    const chrome = () => {
      const open = !reader.hidden, menu = reader.classList.contains('chrome');
      nav.inert = open;
      for (const bar of reader.querySelectorAll('.r-top, .r-bottom')) bar.inert = !menu;
      $('#r-menu').setAttribute('aria-expanded', menu);
    };
    new MutationObserver(chrome).observe(reader, { attributes: true, attributeFilter: ['class', 'hidden'] });
    chrome();

    // the reader's two panels behave as dialogs: focus moves in, and comes back
    for (const panel of [$('#contents'), $('#sheet')]) {
      panel.setAttribute('role', 'dialog');
      let was = false, back = null;
      const sync = () => {
        const open = panel.classList.contains('on');
        panel.inert = !open;
        if (open && !was) { back = document.activeElement; requestAnimationFrame(() => panel.querySelector('button:not(.grab)')?.focus({ preventScroll: true })); }
        else if (!open && was && back?.isConnected) back.focus({ preventScroll: true });
        was = open;
      };
      new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['class'] });
      sync();
    }

    // say where we are after a turn or a jump
    const live = $('#live'); let t = 0, last = '';
    const say = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const text = [$('#r-chap').textContent, $('#r-pages').textContent].filter(Boolean).join(', ');
        if (!reader.hidden && text && text !== last) live.textContent = last = text;
      }, 500);
    };
    new MutationObserver(say).observe($('#r-pages'), { childList: true, characterData: true, subtree: true });
    // a screen reader scrolling inside a page must not shift the columns
    $('#book').addEventListener('scroll', e => { if (e.target.classList?.contains('clip')) { e.target.scrollLeft = 0; e.target.scrollTop = 0; } }, true);

    // the reading menu, without a touchscreen
    const toggle = () => { reader.classList.toggle('chrome'); if (reader.classList.contains('chrome')) requestAnimationFrame(() => $('#r-back').focus({ preventScroll: true })); };
    $('#r-menu').onclick = () => { haptic('tick'); toggle(); };
    addEventListener('keydown', e => {
      if (reader.hidden || !keys() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea')) return;
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggle(); }
    });
  }

  return { init, apply, html, bind, keys };
})();
