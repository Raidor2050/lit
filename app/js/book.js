// Lit: the Book model. Epub.open() reads EPUB 2/3 (OPF package, spine,
// EPUB 3 nav or EPUB 2 NCX, cover). Epub.fromSections() builds the same Book
// object from any list of sections, which is how js/formats.js adds TXT, FB2,
// CBZ, PDF and MOBI. Either way chapters become clean, script-free DOM with
// images resolved to blob: URLs.
'use strict';

const Epub = (() => {
  const XML = 'application/xml';
  const MIME = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp',
  };

  // An error whose message can be shown to the reader as is.
  class BookError extends Error {
    constructor(message, code) { super(message); this.name = 'BookError'; this.code = code || 'BAD'; this.userMessage = message; }
  }
  const DRM_MESSAGE = 'This book is copy-protected (DRM), so it can\u2019t be opened';
  const drmError = () => new BookError(DRM_MESSAGE, 'DRM');

  const dirOf = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
  function resolve(base, rel) {
    if (!rel) return rel;
    if (/^[a-z][a-z0-9+.-]*:/i.test(rel)) return rel;
    if (rel[0] === '#') return String(base).split('#')[0] + rel; // same-document anchor
    const [path, frag] = rel.split('#');
    const parts = (dirOf(base) + safeDecode(path)).split('/');
    const out = [];
    for (const s of parts) { if (s === '..') out.pop(); else if (s !== '.' && s !== '') out.push(s); }
    return out.join('/') + (frag !== undefined ? '#' + frag : '');
  }
  function safeDecode(s) { try { return decodeURIComponent(s); } catch { return s; } }
  const byLocal = (doc, name) => [...doc.getElementsByTagName('*')].filter(e => e.localName === name);
  const first = (doc, name) => byLocal(doc, name)[0];

  function parseXML(text) {
    let doc = new DOMParser().parseFromString(text, XML);
    if (doc.getElementsByTagName('parsererror').length) {
      doc = new DOMParser().parseFromString(text, 'text/html');
    }
    return doc;
  }
  // Markup handed over as a string: XHTML goes through the XML parser (with an
  // HTML fallback), anything else through the forgiving HTML parser.
  function parseMarkup(text) {
    text = String(text || '');
    return /^\s*(<\?xml|<!DOCTYPE html PUBLIC "-\/\/W3C\/\/DTD XHTML|<html[^>]*xmlns=)/i.test(text)
      ? parseXML(text) : new DOMParser().parseFromString(text, 'text/html');
  }

  // Deterministic id: the same file always gets the same id, so saved
  // positions and highlights keep working.
  async function hash(buf) {
    try {
      const d = await crypto.subtle.digest('SHA-1', buf.slice(0, Math.min(buf.byteLength, 1 << 20)));
      return [...new Uint8Array(d)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch {
      let h = 2166136261; const u = new Uint8Array(buf, 0, Math.min(buf.byteLength, 65536));
      for (const b of u) h = Math.imul(h ^ b, 16777619);
      return (h >>> 0).toString(16) + buf.byteLength.toString(16);
    }
  }
  const toBuffer = async b => b instanceof ArrayBuffer ? b
    : ArrayBuffer.isView(b) ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : await b.arrayBuffer();

  // Allowed tags; everything else is unwrapped. No scripts, no styles, no forms.
  const DROP = new Set(['script', 'style', 'link', 'meta', 'iframe', 'object', 'embed', 'form', 'input',
    'button', 'select', 'textarea', 'video', 'audio', 'noscript', 'head', 'title', 'base', 'template',
    'frame', 'frameset', 'canvas', 'parsererror']);
  const KEEP_ATTR = new Set(['lang', 'dir', 'colspan', 'rowspan', 'alt', 'title']);
  const XLINK = 'http://www.w3.org/1999/xlink';

  // Copies src's children into dst as fresh, sanitised elements of this document.
  // asset(path) -> Promise<url> resolves images; ids get a per-chapter prefix.
  function copyInto(src, dst, ci, base, asset, jobs) {
    for (const n of [...src.childNodes]) {
      if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName.toLowerCase();
      if (DROP.has(tag)) continue;
      if (tag === 'svg') { // keep inline SVG (illustrations), stripped of scripts and handlers
        const svg = document.importNode(n, true);
        svg.querySelectorAll('script,foreignObject,animate,set,animateTransform,animateMotion').forEach(x => x.remove());
        for (const el of [svg, ...svg.querySelectorAll('*')]) {
          for (const a of [...el.attributes]) if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
          const href = el.getAttribute('href') || el.getAttributeNS(XLINK, 'href');
          if (el.localName === 'image' && href && !/^(data|blob):/i.test(href)) {
            jobs.push(asset(resolve(base, href)).then(u => { el.removeAttributeNS(XLINK, 'href'); el.setAttribute('href', u || ''); }));
          } else if (el.localName === 'a' && href) { el.removeAttribute('href'); el.removeAttributeNS(XLINK, 'href'); }
        }
        dst.appendChild(svg);
        continue;
      }
      const el = document.createElement(/^[a-z][a-z0-9]*$/.test(tag) ? tag : 'span');
      for (const a of n.attributes) {
        const name = a.localName.toLowerCase();
        if (name === 'id') el.id = 'b' + ci + '-' + a.value;
        else if (name === 'class') el.className = a.value;
        else if (KEEP_ATTR.has(name)) el.setAttribute(name, a.value);
        else if (name === 'type' && a.namespaceURI && /ops/.test(a.namespaceURI)) el.dataset.epubType = a.value;
      }
      if (tag === 'img') {
        const src = n.getAttribute('src');
        if (src && /^(data|blob):/i.test(src)) el.src = src;
        else if (src) jobs.push(asset(resolve(base, src)).then(u => { if (u) el.src = u; else el.remove(); }));
        else { continue; } // no source: nothing to show
        el.loading = 'eager';
        el.decoding = 'sync';
      }
      if (tag === 'a') {
        const href = n.getAttribute('href') || '';
        if (/^(https?|mailto):/i.test(href)) { el.href = href; el.target = '_blank'; el.rel = 'noopener'; }
        else if (href && !/^\s*(javascript|data|blob|vbscript):/i.test(href)) { el.dataset.href = resolve(base, href); el.setAttribute('href', '#'); } // focusable, and never read as a page tap
      }
      dst.appendChild(el);
      copyInto(n, el, ci, base, asset, jobs);
    }
  }

  // Assembles the Book object the reader uses.
  //  sections: [{href, title?, className?, size?, load: async () => Document|Element|string(html)}]
  //  resource(path) -> Blob | url string | null, for images that are not already blob:/data: URLs
  //  weights: relative size of each section; wordsPerUnit turns weight into words
  //  sectionTitles: use each section's title as its running head (page-image books)
  function makeBook(o) {
    const { id, sections, resource } = o;
    const title = String(o.title || '').trim() || 'Untitled';
    const author = String(o.author || '').trim() || 'Unknown author';
    const lang = o.lang || 'en', dir = o.dir === 'rtl' ? 'rtl' : 'ltr';
    const spine = sections.map((s, i) => ({ href: s.href || 's' + i, title: s.title || '' }));
    const spineIndex = href => { const p = String(href || '').split('#')[0]; return spine.findIndex(s => s.href === p); };

    const norm = list => (list || []).map(t => {
      const href = t.href || (t.ci >= 0 && spine[t.ci] ? spine[t.ci].href : '');
      const ci = t.ci >= 0 ? t.ci : href ? spineIndex(href) : -1;
      return { label: String(t.label || '').replace(/\s+/g, ' ').trim() || 'Untitled', href, ci, children: norm(t.children) };
    });
    let toc = norm(o.toc);
    if (!toc.length) toc = spine.map((s, i) => ({ label: s.title || 'Section ' + (i + 1), href: s.href, ci: i, children: [] }));

    const weights = (o.weights || sections.map(s => s.size)).map(w => Math.max(1, +w || 1));
    const total = weights.reduce((a, b) => a + b, 0);
    const starts = []; weights.reduce((acc, w, i) => (starts[i] = acc / total, acc + w), 0);
    const wpu = o.wordsPerUnit || 1 / 6.5;

    const urlCache = new Map(), owned = new Map(); // blob URL -> the path it came from
    const chapterCache = new Map(), pending = new Map();
    let dead = false;

    function asset(path) {
      if (urlCache.has(path)) return urlCache.get(path);
      const p = (async () => {
        if (!resource) return '';
        try {
          const r = await resource(path);
          if (!r || dead) return '';
          if (typeof r === 'string') return r;
          const u = URL.createObjectURL(r); owned.set(u, path);
          return u;
        } catch (e) { console.warn('Missing image', path, e); return ''; }
      })();
      urlCache.set(path, p);
      return p;
    }

    async function build(ci) {
      const s = sections[ci];
      let src = await s.load();
      if (typeof src === 'string') src = parseMarkup(src);
      const body = src && src.nodeType === 9 ? (first(src, 'body') || src.documentElement) : src;
      const root = document.createElement('div');
      root.className = 'chapter' + (s.className ? ' ' + s.className : '');
      root.dataset.ci = ci;
      const jobs = [];
      if (body) copyInto(body, root, ci, spine[ci].href, asset, jobs);
      await Promise.all(jobs);
      return { ci, root, title: chapterTitle(ci, root), chars: root.textContent.length };
    }
    function chapter(ci) {
      if (chapterCache.has(ci)) return Promise.resolve(chapterCache.get(ci));
      if (!sections[ci]) return Promise.reject(new RangeError('No section ' + ci));
      if (!pending.has(ci)) {
        pending.set(ci, build(ci).then(ch => { chapterCache.set(ci, ch); pending.delete(ci); return ch; },
          e => { pending.delete(ci); throw e; }));
      }
      return pending.get(ci);
    }

    function trim(ci, keep = 5) {
      if (!o.fixedLayout) return;
      for (const [k, ch] of chapterCache) {
        if (Math.abs(k - ci) <= keep) continue;
        for (const img of ch.root.querySelectorAll('img')) {
          const u = img.getAttribute('src'), path = owned.get(u);
          if (path !== undefined) { URL.revokeObjectURL(u); owned.delete(u); urlCache.delete(path); }
        }
        chapterCache.delete(k);
      }
    }

    function flatToc(list = toc, depth = 0, out = []) {
      for (const t of list) { out.push({ ...t, depth }); flatToc(t.children, depth + 1, out); }
      return out;
    }
    function chapterTitle(ci, root) {
      if (o.sectionTitles && spine[ci] && spine[ci].title) return spine[ci].title;
      const flat = flatToc();
      let best = null;
      for (const t of flat) if (t.ci === ci && !t.href.includes('#')) { best = t.label; break; }
      if (!best) for (const t of flat) if (t.ci !== -1 && t.ci <= ci) best = t.label;
      if (!best && root) best = root.querySelector('h1,h2,h3')?.textContent.trim();
      if (!best && spine[ci]) best = spine[ci].title;
      return best || 'Section ' + (ci + 1);
    }

    return {
      id, title, author, lang, dir, cover: o.cover || null, toc, spine, weights, starts,
      format: o.format || 'epub', fixedLayout: !!o.fixedLayout,
      flatToc, chapter, chapterTitle, spineIndex, trim,
      hires: o.hires || null, // page-image books can redraw a page larger, for zooming
      progressOf: (ci, frac) => (starts[ci] || 0) + (weights[ci] / total) * frac,
      locate(fr) { // global fraction -> {ci, frac}
        fr = Math.min(Math.max(fr, 0), 0.99999);
        let ci = 0; while (ci < spine.length - 1 && starts[ci + 1] <= fr) ci++;
        return { ci, frac: (fr - starts[ci]) / (weights[ci] / total) };
      },
      wordsLeft(ci, frac) {
        let w = weights[ci] * (1 - frac);
        for (let i = ci + 1; i < spine.length; i++) w += weights[i];
        return w * wpu;
      },
      chapterWordsLeft: (ci, frac) => weights[ci] * (1 - frac) * wpu,
      destroy() {
        if (dead) return;
        dead = true;
        for (const u of owned.keys()) URL.revokeObjectURL(u);
        owned.clear(); urlCache.clear(); chapterCache.clear();
        try { o.onDestroy && o.onDestroy(); } catch (e) { console.warn(e); }
      },
    };
  }

  // Public builder for non-EPUB formats (see js/formats.js).
  async function fromSections(o) {
    if (!o || !o.sections || !o.sections.length) throw new BookError('This book has no readable pages');
    const id = o.id || (o.buffer ? await hash(await toBuffer(o.buffer)) : null);
    if (!id) throw new Error('fromSections needs an id or the file buffer');
    return makeBook({ ...o, id });
  }

  // ---------------- EPUB ----------------
  const FONT_OBFUSCATION = new Set(['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC']);
  async function checkDRM(zip) {
    if (zip.has('META-INF/rights.xml') || zip.has('META-INF/license.lcpl') || zip.has('META-INF/sinf.xml')) throw drmError();
    const enc = await zip.text('META-INF/encryption.xml');
    if (!enc) return;
    const methods = byLocal(parseXML(enc), 'EncryptionMethod').map(m => m.getAttribute('Algorithm') || '');
    if (methods.some(a => !FONT_OBFUSCATION.has(a))) throw drmError();
  }

  async function open(buffer) {
    const buf = await toBuffer(buffer);
    const zip = await Zip.open(buf);
    const container = await zip.text('META-INF/container.xml');
    if (!container) throw new BookError('This file has no EPUB container');
    await checkDRM(zip);
    const rootPath = first(parseXML(container), 'rootfile')?.getAttribute('full-path');
    const opfText = rootPath && await zip.text(rootPath);
    if (!opfText) throw new BookError('This EPUB is missing its package file');
    const opf = parseXML(opfText);

    const meta = first(opf, 'metadata') || opf;
    const dc = n => (byLocal(meta, n)[0]?.textContent || '').trim();
    const title = dc('title') || 'Untitled';
    const author = byLocal(meta, 'creator').map(e => e.textContent.trim()).join(', ') || 'Unknown author';
    const lang = dc('language') || 'en';

    const manifest = new Map();
    for (const it of byLocal(opf, 'item')) {
      manifest.set(it.getAttribute('id'), {
        id: it.getAttribute('id'),
        href: resolve(rootPath, it.getAttribute('href')),
        type: it.getAttribute('media-type') || '',
        props: (it.getAttribute('properties') || '').split(/\s+/),
      });
    }
    const spineEl = first(opf, 'spine');
    const dir = spineEl?.getAttribute('page-progression-direction') === 'rtl' ? 'rtl' : 'ltr';
    const spine = byLocal(opf, 'itemref')
      .map(r => manifest.get(r.getAttribute('idref')))
      .filter(it => it && /x?html|xml/.test(it.type));
    if (!spine.length) throw new BookError('This EPUB has no readable chapters');

    // Cover
    let coverItem = [...manifest.values()].find(i => i.props.includes('cover-image'));
    if (!coverItem) {
      const m = byLocal(meta, 'meta').find(e => e.getAttribute('name') === 'cover');
      coverItem = m && manifest.get(m.getAttribute('content'));
    }
    if (!coverItem) coverItem = [...manifest.values()].find(i => /^image\//.test(i.type) && /cover/i.test(i.id + i.href));
    let cover = null;
    if (coverItem && /^image\//.test(coverItem.type)) cover = await zip.blob(coverItem.href, coverItem.type);

    // Table of contents
    const spineIndex = href => spine.findIndex(s => s.href === href.split('#')[0]);
    let toc = [];
    const navItem = [...manifest.values()].find(i => i.props.includes('nav'));
    if (navItem) {
      const nav = parseXML(await zip.text(navItem.href) || '');
      const tocNav = byLocal(nav, 'nav').find(n => /toc/.test(n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '')) || first(nav, 'nav');
      const walk = ol => [...(ol?.children || [])].filter(li => li.localName === 'li').map(li => {
        const a = [...li.children].find(c => c.localName === 'a' || c.localName === 'span');
        const href = a?.getAttribute('href') ? resolve(navItem.href, a.getAttribute('href')) : '';
        return { label: (a?.textContent || '').replace(/\s+/g, ' ').trim(), href, ci: href ? spineIndex(href) : -1,
          children: walk([...li.children].find(c => c.localName === 'ol')) };
      });
      if (tocNav) toc = walk([...tocNav.children].find(c => c.localName === 'ol'));
    }
    if (!toc.length) {
      const ncxItem = manifest.get(spineEl?.getAttribute('toc')) || [...manifest.values()].find(i => /ncx/.test(i.type));
      if (ncxItem) {
        const ncx = parseXML(await zip.text(ncxItem.href) || '');
        const walk = parent => [...parent.children].filter(c => c.localName === 'navPoint').map(np => {
          const href = resolve(ncxItem.href, first(np, 'content')?.getAttribute('src') || '');
          return { label: (first(np, 'text')?.textContent || '').trim(), href, ci: spineIndex(href), children: walk(np) };
        });
        const map = first(ncx, 'navMap');
        if (map) toc = walk(map);
      }
    }
    if (!toc.length) toc = spine.map((s, i) => ({ label: 'Section ' + (i + 1), href: s.href, ci: i, children: [] }));

    const types = new Map([...manifest.values()].map(i => [i.href, i.type]));
    return makeBook({
      id: await hash(buf), title, author, lang, dir, cover, toc, format: 'epub',
      sections: spine.map(s => ({ href: s.href, load: async () => parseXML(await zip.text(s.href) || '') })),
      weights: spine.map(s => zip.size(s.href)),
      wordsPerUnit: 1 / 6.5, // ~6.5 bytes of XHTML per word of text
      resource: path => zip.blob(path, types.get(path) || MIME[path.split('.').pop().toLowerCase()] || 'application/octet-stream'),
    });
  }

  return { open, fromSections, hash, parseXML, parseMarkup, resolve, BookError, DRM_MESSAGE, MIME };
})();
