// Lit: shared helpers, icons, themes and settings.
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const raf2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

// Hand-drawn 24px line icons (stroke = currentColor)
const ICON = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".6"/><circle cx="4" cy="12" r=".6"/><circle cx="4" cy="18" r=".6"/>',
  type: '<path d="M4 19l5-14h1l5 14M6 14h7M15 19l3-8h.5l3 8M16 16.5h5"/>',
  speak: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  mark: '<path d="M4 20h7M14.5 4.5l5 5L10 19l-5 1 1-5z"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  shelf: '<path d="M3 20h18"/><rect x="4" y="6" width="4" height="14" rx="1"/><rect x="9" y="3" width="4" height="17" rx="1"/><path d="M15.5 8.5l3.6-1 3 11.6-3.6 1z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  spark: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/><circle cx="12" cy="12" r="3"/>',
  ribbon: '<path d="M7 3h10v18l-5-4-5 4z"/>',
  edit: '<path d="M4 20h4l11-11-4-4L4 16z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  quote: '<path d="M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  pin: '<path d="M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

// Reading themes colour only the page area (#stage). The app chrome stays dark (docs/DESIGN.md).
const THEMES = [
  { id: 'dusk', name: 'Dusk', bg: '#121117', page: '#1C1A21', ink: '#E3DCCF', soft: '#9E978B', accent: '#E0B07A', dark: true },
  { id: 'night', name: 'Night', bg: '#000000', page: '#000000', ink: '#D2CABC', soft: '#8A8377', accent: '#C9A57A', dark: true },
  { id: 'paper', name: 'Paper', bg: '#D9D3C7', page: '#F6F1E7', ink: '#2A2723', soft: '#6B6358', accent: '#9A5B16', dark: false },
  { id: 'sepia', name: 'Sepia', bg: '#D8CBB0', page: '#F1E6D0', ink: '#3A2E22', soft: '#5A4A35', accent: '#8E4F12', dark: false },
  { id: 'sage', name: 'Sage', bg: '#C9D3C2', page: '#E4EBDD', ink: '#2E3A30', soft: '#56645A', accent: '#3F6B45', dark: false },
  { id: 'rose', name: 'Rose', bg: '#DCC7CC', page: '#F7ECEE', ink: '#33212A', soft: '#6E5560', accent: '#A8385E', dark: false },
];
const FONTS = [
  { id: 'literata', name: 'Literata', css: "'Literata', Georgia, serif" },
  { id: 'garamond', name: 'Garamond', css: "'EB Garamond', Garamond, Georgia, serif" },
  { id: 'atkinson', name: 'Atkinson', css: "'Atkinson Hyperlegible', system-ui, sans-serif" },
  { id: 'figtree', name: 'Figtree', css: "'Figtree', system-ui, sans-serif" },
];
const MODES = [
  { id: 'curl', name: 'Curl' }, { id: 'slide', name: 'Slide' }, { id: 'flip', name: 'Flip' }, { id: 'scroll', name: 'Scroll' },
];
const MARGINS = { narrow: 18, normal: 30, wide: 52 };

const DEFAULTS = {
  theme: 'dusk', font: 'literata', size: 19, lh: 1.6, margin: 'normal', justify: false, hyphens: true,
  mode: 'curl', speed: 1, haptics: 'subtle', reduce: false, tts: 1, chrome: 'dark', spread: true,
};

const Settings = {
  v: { ...DEFAULTS, ...Store.get('settings', {}) },
  save() { Store.set('settings', this.v); },
  theme() { return THEMES.find(t => t.id === this.v.theme) || THEMES[0]; },
  reduce() { return this.v.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches; },
};
if (Settings.v.haptics === true) Settings.v.haptics = 'subtle';
if (Settings.v.haptics === false) Settings.v.haptics = 'off';
if (!THEMES.some(t => t.id === Settings.v.theme)) Settings.v.theme = 'dusk';

// Motion tokens (docs/DESIGN.md §5). Springs are sampled once into CSS linear() easings
// so fire-and-forget animations run on the compositor.
const DUR = { micro: 100, small: 200, medium: 300, large: 450, hero: 550 };
const SPRINGS = { tap: { k: 1400, z: .9 }, std: { k: 700, z: .9 }, slow: { k: 300, z: .9 }, fling: { k: 380, z: .8 }, pop: { k: 800, z: .6 }, ribbon: { k: 520, z: .39 } };
const EASE = { standard: 'cubic-bezier(.2,0,0,1)', enter: 'cubic-bezier(.05,.7,.1,1)', exit: 'cubic-bezier(.3,0,.8,.15)', emph: 'cubic-bezier(.65,0,.2,1)', gravity: 'cubic-bezier(.5,0,.9,.6)' };
const SPRING = {};
(() => {
  let linearOK = false;
  try { linearOK = CSS.supports('animation-timing-function', 'linear(0, 1)'); } catch {}
  for (const [name, { k, z }] of Object.entries(SPRINGS)) {
    const c = 2 * z * Math.sqrt(k), step = 1 / 120; let x = 0, v = 0, t = 0; const pts = [];
    while (t < 2) { v += (k * (1 - x) - c * v) * step; x += v * step; t += step; pts.push(+x.toFixed(4)); if (Math.abs(1 - x) < 1e-3 && Math.abs(v) < 1e-2) break; }
    const keep = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
    SPRING[name] = { easing: linearOK ? `linear(0,${keep.join(',')})` : (z < .7 ? 'cubic-bezier(.3,1.5,.5,1)' : EASE.enter), duration: Math.round(t * 1000) };
    document.documentElement.style.setProperty('--spring-' + name, SPRING[name].easing);
    document.documentElement.style.setProperty('--spring-' + name + '-d', SPRING[name].duration + 'ms');
  }
})();
// animate() with a named spring, or a plain fade when motion is reduced
function springAnim(el, frames, name = 'std', extra = {}) {
  if (!el) return null;
  if (Settings.reduce()) {
    const a = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, ...extra, easing: 'linear' });
    return a;
  }
  const s = SPRING[name] || SPRING.std;
  return el.animate(frames, { duration: s.duration, easing: s.easing, ...extra });
}

function pageVars(t = Settings.theme()) {
  return { '--bg': t.bg, '--page': t.page, '--ink': t.ink, '--soft': t.soft, '--accent': t.accent };
}
function applyTheme(t = Settings.theme()) {
  const stage = document.getElementById('stage');
  if (stage) { for (const [k, v] of Object.entries(pageVars(t))) stage.style.setProperty(k, v); stage.classList.toggle('dark', t.dark); }
  const root = document.documentElement;
  root.dataset.chrome = Settings.v.chrome === 'black' ? 'black' : 'dark';
  const meta = $('meta[name=theme-color]'); if (meta) meta.content = Settings.v.chrome === 'black' ? '#000000' : '#0F0E13';
}

// Theme change with a circular "ink spreading" reveal from the tap point.
function switchTheme(id, x = innerWidth / 2, y = innerHeight / 2) {
  Settings.v.theme = id; Settings.save();
  const t = Settings.theme();
  if (!document.startViewTransition || Settings.reduce()) { applyTheme(t); return Promise.resolve(); }
  const vt = document.startViewTransition(() => applyTheme(t));
  vt.ready.then(() => {
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 620, easing: 'cubic-bezier(.65,0,.25,1)', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
  return vt.finished.catch(() => {});
}

let toastTimer = 0;
// toast(message, ms?, {label, fn}?) — an optional action button such as Undo.
function toast(msg, ms = 2600, action) {
  const el = $('#toast'), m = $('.t-msg', el), b = $('.t-act', el);
  m.textContent = msg;
  if (action) { b.hidden = false; b.textContent = action.label; b.onclick = () => { el.classList.remove('on'); action.fn(); }; }
  else { b.hidden = true; b.onclick = null; }
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), action ? Math.max(ms, 5000) : ms);
}
// Dominant colour of an image blob (for ambient glow and accents)
async function dominantColor(blob) {
  try {
    const url = URL.createObjectURL(blob);
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = 24; c.height = 36;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 24, 36);
    const d = g.getImageData(0, 0, 24, 36).data; URL.revokeObjectURL(url);
    let r = 0, gg = 0, b = 0, wsum = 0;
    for (let i = 0; i < d.length; i += 4) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      const w = 0.15 + (mx - mn) / 255; // favour saturated pixels
      r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; wsum += w;
    }
    return `rgb(${r / wsum | 0},${gg / wsum | 0},${b / wsum | 0})`;
  } catch { return null; }
}
function hashHue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }
function fmtMins(words) {
  const m = Math.max(1, Math.round(words / 230));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// Short vibrations. Kinds: tick (selection), light, confirm, heavy, warn; a number is milliseconds.
// "Subtle" skips ticks; "Off" skips everything.
const HAPTIC = { tick: 4, light: 8, confirm: [10, 40, 14], heavy: 22, warn: [16, 60, 16] };
function haptic(kind = 'light') {
  const mode = Settings.v.haptics;
  if (mode === 'off' || !navigator.vibrate) return;
  if (mode === 'subtle' && kind === 'tick') return;
  const pat = typeof kind === 'number' ? kind : HAPTIC[kind] || 8;
  try { navigator.vibrate(pat); } catch {}
}
