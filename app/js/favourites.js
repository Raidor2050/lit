// Lit — favourite books: a heart on every book, a shelf of their own and a
// small burst of hearts when one is chosen.
'use strict';

const Favs = (() => {
  const ids = () => Store.get('favs', []);
  const has = id => ids().includes(id);
  function set(id, on) {
    Store.set('favs', on ? [...ids().filter(x => x !== id), id] : ids().filter(x => x !== id));
    document.dispatchEvent(new CustomEvent('lit:fav', { detail: { id, on } }));
  }
  function toggle(id, from) {
    const on = !has(id);
    set(id, on);
    haptic(on ? 'confirm' : 'tick');
    if (on && from) burst(from);
    return on;
  }
  const HEART = 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z';
  const svg = () => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg>`;
  function burst({ x, y }) {
    if (Settings.reduce()) return;
    for (let i = 0; i < 9; i++) {
      const h = document.createElement('i');
      h.className = 'fav-spark'; h.innerHTML = svg();
      h.style.left = x + 'px'; h.style.top = y + 'px';
      document.body.appendChild(h);
      const a = i / 9 * 6.283 + Math.random() * .5, d = 34 + Math.random() * 40;
      h.animate([
        { transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d - 14}px)) scale(${.6 + Math.random() * .7}) rotate(${(Math.random() - .5) * 60}deg)`, opacity: 1, offset: .55 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.25}px), calc(-50% + ${Math.sin(a) * d + 16}px)) scale(.2)`, opacity: 0 },
      ], { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = () => h.remove();
    }
  }
  const button = (id, title, cls = 'heart') => `<button class="${cls}${has(id) ? ' on' : ''}" data-fav="${id}" aria-pressed="${has(id)}" aria-label="${has(id) ? 'Remove from favourites' : 'Add to favourites'}: ${esc(title)}">${svg()}</button>`;
  return { has, ids, set, toggle, button, svg };
})();
