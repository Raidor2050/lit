// Lit download site: live download links, scroll reveals and a little tilt.
'use strict';
document.documentElement.classList.add('js');

const RELEASES = 'https://api.github.com/repos/Raidor2050/lectio-releases/releases/latest';
const FILES = { win: /setup\.exe$/i, apk: /\.apk$/i };

// Point each button at the file in the newest release; say so when there is none yet.
(async () => {
  let rel = null;
  try { const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } }); if (r.ok) rel = await r.json(); else if (r.status !== 404) return fallback(); }
  catch { return fallback(); }
  for (const a of document.querySelectorAll('[data-dl]')) {
    const file = rel?.assets?.find(x => FILES[a.dataset.dl].test(x.name));
    if (file) { a.href = file.browser_download_url; a.querySelector('small').textContent += ` · ${(file.size / 1048576).toFixed(1)} MB`; }
    else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.querySelector('small').textContent = 'Coming soon'; }
  }
  if (rel) for (const v of document.querySelectorAll('[data-ver]')) v.textContent = `Latest version ${rel.tag_name.replace(/^v/, '')}`;
})();
// GitHub limits anonymous lookups; the releases page always works.
function fallback() {
  for (const a of document.querySelectorAll('[data-dl]')) a.href = 'https://github.com/Raidor2050/lectio-releases/releases/latest';
}

const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: .12 });
document.querySelectorAll('.reveal').forEach(el => seen.observe(el));

if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) {
  const tilt = (area, target, depth) => {
    let raf = 0;
    area.addEventListener('pointermove', e => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = area.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        target.style.setProperty('--ry', `${x * depth}deg`); target.style.setProperty('--rx', `${-y * depth}deg`);
      });
    });
    area.addEventListener('pointerleave', () => { cancelAnimationFrame(raf); target.style.removeProperty('--ry'); target.style.removeProperty('--rx'); });
  };
  tilt(document.querySelector('.hero'), document.querySelector('.book3d'), 26);
  document.querySelectorAll('.show figure').forEach(f => tilt(f, f.querySelector('img'), 9));
}
