// Lists every Lit release with its notes and downloads. Text from GitHub is
// only ever set as textContent.
'use strict';
const list = document.getElementById('list');
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };

// Notes are plain paragraphs and "- " bullets.
function notes(into, body) {
  let ul = null;
  for (const raw of String(body || '').split(/\r?\n/)) {
    const line = raw.replace(/[*`#]/g, '').trim();
    if (!line) { ul = null; continue; }
    if (line.startsWith('- ')) { if (!ul) into.append(ul = el('ul')); ul.append(el('li', line.slice(2))); }
    else { ul = null; into.append(el('p', line)); }
  }
}

fetch('https://api.github.com/repos/Raidor2050/lit-releases/releases?per_page=20')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(releases => {
    list.textContent = '';
    releases.forEach((rel, i) => {
      const art = el('article', '', 'page');
      art.style.animationDelay = `${i * 90}ms`;
      const h = el('h2', `Lit ${rel.tag_name.replace(/^v/, '')}`);
      if (!i) h.append(el('span', 'Latest', 'tag'));
      h.append(el('small', new Date(rel.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })));
      art.append(h);
      notes(art, rel.body);
      const files = el('div', '', 'files');
      for (const f of rel.assets) {
        if (!/\.(exe|apk)$/i.test(f.name)) continue;
        const a = el('a', `${/apk$/i.test(f.name) ? 'Android APK' : 'Windows installer'} · ${(f.size / 1048576).toFixed(1)} MB`);
        a.href = f.browser_download_url; files.append(a);
      }
      art.append(files);
      list.append(art);
    });
  })
  .catch(() => { list.textContent = ''; const a = el('article', '', 'page'); a.append(el('p', 'GitHub did not answer just now. The buttons above and the link below still work.')); list.append(a); });
