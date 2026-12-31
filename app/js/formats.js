// Lit: opens the reader's own DRM-free files in every supported format and
// hands back the same Book object as Epub.open(), so the reader needs no
// changes. EPUB, TXT, FB2 (and .fb2.zip), CBZ, PDF (pdf.js, loaded lazily),
// MOBI / AZW3 (foliate-js mobi.js, loaded lazily) and single HTML files.
// Format is sniffed from the bytes; the filename is only a hint and the
// source of a title when the file has none.
'use strict';

const Formats = (() => {
  const { BookError, DRM_MESSAGE } = Epub;
  const drm = () => new BookError(DRM_MESSAGE, 'DRM');
  // vendor/ sits next to this script
  const HERE = (document.currentScript && document.currentScript.src) || new URL('js/formats.js', document.baseURI).href;
  const vendor = p => new URL('vendor/' + p, HERE).href;

  const LABEL = { epub: 'EPUB', txt: 'text', fb2: 'FB2', fb2zip: 'FB2', cbz: 'comic (CBZ)', pdf: 'PDF', mobi: 'Kindle (MOBI/AZW3)', html: 'HTML' };
  const EXT = ['.epub', '.txt', '.text', '.fb2', '.fbz', '.fb2.zip', '.cbz', '.pdf', '.mobi', '.azw3', '.azw', '.prc', '.html', '.htm', '.xhtml'];
  const MIMES = ['application/epub+zip', 'text/plain', 'application/x-fictionbook+xml', 'application/vnd.comicbook+zip',
    'application/x-cbz', 'application/pdf', 'application/x-mobipocket-ebook', 'application/vnd.amazon.ebook', 'text/html'];
  const accept = [...EXT.filter(e => e !== '.fb2.zip'), '.zip', ...MIMES].join(',');
  const IMG_RE = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;
  const IMG_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' };
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  const toBuffer = async b => b instanceof ArrayBuffer ? b
    : ArrayBuffer.isView(b) ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : await b.arrayBuffer();
  const latin1 = (u, s = 0, e = u.length) => { let r = ''; for (let i = s; i < Math.min(e, u.length); i++) r += String.fromCharCode(u[i]); return r; };
  const titleFromName = name => String(name || '').split(/[\\/]/).pop()
    .replace(/\.(fb2\.zip|epub|txt|text|fb2|fbz|cbz|zip|pdf|mobi|azw3?|prc|x?html?)$/i, '')
    .replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Adapter DOM is built in an inert document: nothing in it loads or runs.
  // Epub.fromSections() copies it into real, sanitised elements later.
  const inert = document.implementation.createHTMLDocument('');
  const el = (tag, cls, text) => { const e = inert.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function sniffImage(u) {
    if (u[0] === 0xff && u[1] === 0xd8) return 'image/jpeg';
    if (u[0] === 0x89 && u[1] === 0x50) return 'image/png';
    if (u[0] === 0x47 && u[1] === 0x49) return 'image/gif';
    if (latin1(u, 8, 12) === 'WEBP') return 'image/webp';
    if (u[0] === 0x42 && u[1] === 0x4d) return 'image/bmp';
    return 'application/octet-stream';
  }
  // TOC for page-image books without one: every page, or every n-th page.
  function pageToc(n, href) {
    const stepOpts = [1, 2, 5, 10, 20, 25, 50, 100];
    const step = stepOpts.find(s => n / s <= 40) || Math.ceil(n / 40);
    const out = [];
    for (let i = 0; i < n; i += step) out.push({ label: 'Page ' + (i + 1), href: href(i), ci: i, children: [] });
    return out;
  }

  // ---------------- detection ----------------
  async function detect(buffer, filename = '') {
    const buf = await toBuffer(buffer);
    const u = new Uint8Array(buf, 0, Math.min(buf.byteLength, 8192));
    const name = String(filename || '').toLowerCase();
    const head = latin1(u, 0, 1024);
    if (u.length < 4) return 'unknown';
    if (head.startsWith('PK\x03\x04') || head.startsWith('PK\x05\x06')) {
      let zip;
      try { zip = await Zip.open(buf); } catch { return 'unknown'; }
      if (zip.has('META-INF/container.xml') || (await zip.text('mimetype') || '').trim() === 'application/epub+zip') return 'epub';
      const names = [...zip.entries.keys()].filter(n => !n.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(n));
      if (names.some(n => /\.fb2$/i.test(n))) return 'fb2zip';
      const imgs = names.filter(n => IMG_RE.test(n)).length;
      if (imgs && imgs >= names.length * 0.5) return 'cbz';
      return /\.epub$/.test(name) ? 'epub' : 'zip';
    }
    if (head.includes('%PDF-')) return 'pdf';
    const magic = latin1(u, 60, 68);
    if (magic === 'BOOKMOBI') return 'mobi';
    if (magic === 'TEXtREAd') return 'palmdoc';
    if (head.startsWith('TPZ')) return 'topaz';
    if (head.startsWith('\xeaDRMION\xee')) return 'kfx-drm';
    if (head.startsWith('CONT\x02\x00')) return 'kfx';
    if (head.startsWith('Rar!')) return 'cbr';
    if (head.startsWith('7z\xbc\xaf')) return 'cb7';
    const utf16 = (u[0] === 0xff && u[1] === 0xfe) || (u[0] === 0xfe && u[1] === 0xff);
    if (!utf16) {
      let ctl = 0;
      for (const b of u) { if (b === 0) return 'unknown'; if (b < 9 || (b > 13 && b < 32)) ctl++; }
      if (ctl > u.length * 0.05) return 'unknown';
    }
    const lower = (utf16 ? new TextDecoder(u[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(u) : head).slice(0, 2048).toLowerCase();
    if (lower.includes('<fictionbook')) return 'fb2';
    if (/\.(fb2)$/.test(name) && lower.includes('<?xml')) return 'fb2';
    if (/<!doctype html|<html[\s>]|<body[\s>]/.test(lower) && !/\.txt$/.test(name)) return 'html';
    return 'txt';
  }

  // ---------------- open ----------------
  async function open(buffer, filename = '') {
    const buf = await toBuffer(buffer);
    const kind = await detect(buf, filename);
    const fname = titleFromName(filename);
    try {
      switch (kind) {
        case 'epub': return await Epub.open(buf);
        case 'txt': return await openTxt(buf, fname);
        case 'fb2': return await openFb2(new Uint8Array(buf), buf, fname);
        case 'fb2zip': {
          const zip = await Zip.open(buf);
          const entry = [...zip.entries.keys()].find(n => /\.fb2$/i.test(n));
          return await openFb2(await zip.bytes(entry), buf, fname, 'fb2zip');
        }
        case 'cbz': return await openCbz(buf, fname);
        case 'pdf': return await openPdf(buf, fname);
        case 'mobi': return await openMobi(buf, fname);
        case 'html': return await openHtml(buf, fname);
        case 'kfx-drm': throw drm();
        case 'kfx': case 'topaz': throw new BookError('This Kindle format (KFX) can\u2019t be opened. DRM-free MOBI or AZW3 files work', 'UNSUPPORTED');
        case 'palmdoc': throw new BookError('Old Palm (PDB) books aren\u2019t supported', 'UNSUPPORTED');
        case 'cbr': case 'cb7': throw new BookError('RAR and 7z comics (CBR, CB7) aren\u2019t supported yet. Convert it to CBZ to read it here', 'UNSUPPORTED');
        default: throw new BookError('Lit can\u2019t open this kind of file. Try EPUB, PDF, MOBI, AZW3, FB2, CBZ or TXT', 'UNSUPPORTED');
      }
    } catch (e) {
      if (e instanceof BookError) throw e;
      console.error(e);
      const err = new BookError(`This ${LABEL[kind] || ''} file couldn\u2019t be opened. It may be damaged`.replace('  ', ' '), 'BROKEN');
      err.cause = e;
      throw err;
    }
  }

  // ---------------- TXT ----------------
  function decodeText(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    const s = new TextDecoder('utf-8').decode(bytes);
    let bad = 0;
    for (let i = s.indexOf('\uFFFD'); i !== -1 && bad < 100000; i = s.indexOf('\uFFFD', i + 1)) bad++;
    if (bad > 2 && bad > s.length / 4000) return new TextDecoder('windows-1252').decode(bytes);
    return s;
  }
  const LANGS = { english: 'en', french: 'fr', german: 'de', spanish: 'es', italian: 'it', portuguese: 'pt', dutch: 'nl', russian: 'ru',
    latin: 'la', swedish: 'sv', finnish: 'fi', danish: 'da', norwegian: 'no', polish: 'pl', greek: 'el', chinese: 'zh', japanese: 'ja' };
  const PART_RE = /^(part|book|volume|vol\.)\s+\S+/i;
  const KEY_HEAD = /^(?:(?:chapter|chap\.|part|book|volume|vol\.|canto|letter|act|stave)\s+[\w\u00C0-\u024F.\-]+(?:[\s.:\-\u2013\u2014].{0,60})?|(?:prologue|epilogue|preface|foreword|introduction|afterword|appendix|interlude|conclusion|postscript)\b.{0,50})$/i;
  const NUM_HEAD = /^(?:[IVXLCDM]{1,7}|\d{1,3})(?:\.?|[.:]\s.{1,60})$/; // case-sensitive: "I." or "IV: The Storm" or "12"
  const isHead = t => KEY_HEAD.test(t) || NUM_HEAD.test(t);
  const bareNum = t => /^(\d{1,3}|[IVXLCDM]{1,7})\.?$/.test(t);
  const isBreak = l => /^[\s*#~•·\-_=]{3,}$/.test(l) && /[*#~•·]|-{3,}|_{3,}|={3,}/.test(l);

  async function openTxt(buf, fname) {
    let text = decodeText(new Uint8Array(buf)).replace(/\r\n?/g, '\n').replace(/\u000c/g, '\n\n');
    let title = '', author = '', lang = 'en';
    // Project Gutenberg plain texts: take the metadata, drop the licence boilerplate.
    const start = text.match(/^\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG E-?BOOK[^\n]*$/im);
    if (start) {
      const header = text.slice(0, start.index);
      title = (header.match(/^Title:\s*(.+(?:\n[ \t]+.+)*)/im) || [])[1] || '';
      author = (header.match(/^Author:\s*(.+)/im) || [])[1] || '';
      lang = LANGS[((header.match(/^Language:\s*(\w+)/im) || [])[1] || '').toLowerCase()] || 'en';
      text = text.slice(start.index + start[0].length);
      const end = text.search(/^\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG E-?BOOK/im);
      if (end > 0) text = text.slice(0, end);
      text = text.replace(/^\s*(?:Produced|Transcribed|E-text prepared) by[^\n]*(?:\n[^\n]+)*/i, '');
    }
    title = title.replace(/\s+/g, ' ').trim() || fname || 'Untitled';
    const lines = text.split('\n');
    const blank = l => !l.trim();
    // Texts with no blank lines between paragraphs: every line is a paragraph.
    const blanks = lines.filter(blank).length;
    const linePerPara = lines.length > 40 && blanks < lines.length / 20;

    // heading candidates: short lines matching isHead() with a blank line (or the start) before and after
    const cands = [];
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t || t.length > 72 || !isHead(t)) continue;
      if (!linePerPara && !((i === 0 || blank(lines[i - 1])) && (i + 1 >= lines.length || blank(lines[i + 1]) || isHead(lines[i + 1].trim())))) continue;
      cands.push({ i, t, part: PART_RE.test(t) });
    }
    // keep headings that are followed by real text (drops contents lists), and
    // part headings that lead straight into a kept chapter heading
    const charsUntil = (a, b) => { let n = 0; for (let k = a + 1; k < b; k++) n += lines[k].trim().length; return n; };
    for (let k = 0; k < cands.length; k++) cands[k].len = charsUntil(cands[k].i, k + 1 < cands.length ? cands[k + 1].i : lines.length);
    for (const c of cands) if (!c.part) c.keep = c.len >= 150;
    for (let k = 0; k < cands.length; k++) { const c = cands[k]; if (c.part) c.keep = c.len >= 150 || (c.len < 150 && !!cands[k + 1] && !cands[k + 1].part && cands[k + 1].keep); }
    const heads = cands.filter(c => c.keep);
    // bare numbers / numerals only count when there are plenty of them
    const strong = heads.filter(h => !bareNum(h.t));
    const useHeads = heads.length >= 2 && (strong.length >= 2 || heads.length >= 3) && heads.length < text.length / 400;

    // paragraphs of a range of lines
    const paras = (a, b) => {
      const out = [];
      if (linePerPara) { for (let k = a; k < b; k++) { const t = lines[k].trim(); if (t) out.push([t]); } return out; }
      let cur = [];
      for (let k = a; k < b; k++) {
        if (blank(lines[k])) { if (cur.length) out.push(cur), cur = []; } else cur.push(lines[k]);
      }
      if (cur.length) out.push(cur);
      return out;
    };
    const plen = p => p.reduce((n, l) => n + l.length + 1, 0);
    const chapters = []; // {title, heading?, part?, paras}
    const pushSized = (title, list, heading, part) => { // split very long runs at paragraph breaks
      const target = heading ? 40000 : 12000, maxLen = heading ? 60000 : 18000;
      const total = list.reduce((n, p) => n + plen(p), 0);
      if (total <= maxLen) { chapters.push({ title, heading, part, paras: list }); return; }
      let cur = [], n = 0, first = true;
      for (const p of list) {
        cur.push(p); n += plen(p);
        if (n >= target) { chapters.push({ title, heading: first ? heading : null, part, paras: cur, cont: !first }); cur = []; n = 0; first = false; }
      }
      if (cur.length) {
        if (n < target / 4 && chapters.length && !first) chapters[chapters.length - 1].paras.push(...cur);
        else chapters.push({ title, heading: first ? heading : null, part, paras: cur, cont: !first });
      }
    };
    if (useHeads) {
      const pre = paras(0, heads[0].i);
      if (pre.reduce((n, p) => n + plen(p), 0) > 200) pushSized('Opening', pre, null, false);
      else if (pre.length) heads[0].pre = pre;
      heads.forEach((h, k) => {
        const body = paras(h.i + 1, k + 1 < heads.length ? heads[k + 1].i : lines.length);
        const at = chapters.length;
        pushSized(h.t.replace(/\s+/g, ' '), body, h.t, h.part);
        if (h.pre && chapters[at]) chapters[at].pre = h.pre;
      });
    } else {
      const all = paras(0, lines.length);
      const total = all.reduce((n, p) => n + plen(p), 0);
      let cur = [], n = 0;
      const flush = () => { if (cur.length) chapters.push({ title: '', paras: cur }); cur = []; n = 0; };
      for (const p of all) { cur.push(p); n += plen(p); if (n >= 12000 && total - n > 3000) { flush(); } }
      flush();
      chapters.forEach((c, i) => { c.title = chapters.length > 1 ? 'Part ' + (i + 1) : title; });
    }
    if (!chapters.length) throw new BookError('This text file is empty');

    const href = i => 't' + i;
    const toc = [];
    let partEntry = null;
    chapters.forEach((c, i) => {
      if (c.cont) return;
      const entry = { label: c.title, href: href(i), ci: i, children: [] };
      if (useHeads && c.part) { toc.push(entry); partEntry = entry; }
      else if (partEntry) partEntry.children.push(entry);
      else toc.push(entry);
    });
    const build = c => {
      const root = el('div', 'txt');
      for (const p of c.pre || []) root.appendChild(el('p', 'front', p.map(l => l.trim()).join(' ')));
      if (c.heading) root.appendChild(el(c.part ? 'h1' : 'h2', 'txt-head', c.heading.replace(/\s+/g, ' ')));
      for (const p of c.paras) {
        if (p.length === 1 && isBreak(p[0])) { root.appendChild(el('hr', 'scene-break')); continue; }
        const lens = p.map(l => l.trim().length);
        const verse = p.length > 1 && Math.max(...lens) < 56 && lens.reduce((a, b) => a + b, 0) / p.length < 46;
        const node = el('p');
        if (verse) {
          node.className = 'verse';
          p.forEach((l, k) => { if (k) node.appendChild(inert.createElement('br')); node.appendChild(inert.createTextNode(l.trim())); });
        } else node.textContent = p.map(l => l.trim()).join(' ');
        root.appendChild(node);
      }
      return root;
    };
    return Epub.fromSections({
      id: await Epub.hash(buf), title, author, lang, format: 'txt', toc,
      sections: chapters.map((c, i) => ({ href: href(i), title: c.title, size: c.paras.reduce((n, p) => n + plen(p), 0), load: async () => build(c) })),
      wordsPerUnit: 1 / 5.8,
    });
  }

  // ---------------- FB2 ----------------
  const XLINK = 'http://www.w3.org/1999/xlink';
  function decodeXmlBytes(bytes) {
    const head = latin1(bytes, 0, 200);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    const enc = (head.match(/encoding\s*=\s*["']([\w.:-]+)["']/i) || [])[1] || 'utf-8';
    let s;
    try { s = new TextDecoder(enc).decode(bytes); } catch { s = new TextDecoder('utf-8').decode(bytes); }
    return s.replace(/^\uFEFF?\s*<\?xml[^>]*\?>/, '');
  }
  function parseFb2(text) {
    const P = new DOMParser();
    let doc = P.parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) { // common breakage: bare ampersands
      doc = P.parseFromString(text.replace(/&(?!(?:[a-zA-Z][\w.-]*|#\d+|#x[\da-fA-F]+);)/g, '&amp;'), 'application/xml');
    }
    if (doc.getElementsByTagName('parsererror').length) throw new BookError('This FB2 file is damaged and couldn\u2019t be read', 'BROKEN');
    return doc;
  }
  const kids = (n, name) => n ? [...n.children].filter(c => !name || c.localName === name) : [];
  const kid = (n, name) => kids(n, name)[0];
  const href = n => n.getAttributeNS(XLINK, 'href') || [...n.attributes].find(a => /(^|:)href$/i.test(a.name))?.value || '';

  async function openFb2(bytes, fileBuf, fname, format = 'fb2') {
    const doc = parseFb2(decodeXmlBytes(bytes));
    const fb = doc.documentElement;
    if (!fb || fb.localName.toLowerCase() !== 'fictionbook') throw new BookError('This doesn\u2019t look like an FB2 book', 'BROKEN');
    const desc = kid(fb, 'description'), ti = kid(desc, 'title-info');
    const title = (kid(ti, 'book-title')?.textContent || '').trim() || fname;
    const author = kids(ti, 'author').map(a => ['first-name', 'middle-name', 'last-name'].map(k => (kid(a, k)?.textContent || '').trim()).filter(Boolean).join(' ')
      || (kid(a, 'nickname')?.textContent || '').trim()).filter(Boolean).join(', ');
    const lang = (kid(ti, 'lang')?.textContent || 'en').trim() || 'en';
    const binaries = new Map(kids(fb, 'binary').map(b => [b.getAttribute('id'), b]));
    const binBlob = id => {
      const b = binaries.get(String(id).replace(/^#/, ''));
      if (!b) return null;
      const bin = atob(b.textContent.replace(/[^A-Za-z0-9+/=]/g, ''));
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return new Blob([u], { type: b.getAttribute('content-type') || sniffImage(u) });
    };
    const coverImg = kid(kid(ti, 'coverpage'), 'image');
    let cover = null;
    try { cover = coverImg ? binBlob(href(coverImg)) : null; } catch (e) { console.warn(e); }

    // chapters: [{nodes, title, depth}]
    const chapters = [], toc = [];
    const titleText = s => kids(kid(s, 'title'), 'p').map(p => p.textContent.trim()).filter(Boolean).join(' \u2014 ')
      || (kid(s, 'title')?.textContent || '').replace(/\s+/g, ' ').trim();
    const len = n => n.textContent.length;
    const chHref = i => 'f' + i;
    let anchorN = 0;
    const subToc = (sec, ci) => kids(sec, 'section').map(s => {
      const t = titleText(s);
      if (!s.getAttribute('id')) s.setAttribute('id', 'fb2s' + (++anchorN));
      const sub = subToc(s, ci);
      return t ? [{ label: t, href: chHref(ci) + '#' + s.getAttribute('id'), ci, children: sub }] : sub;
    }).flat();
    function walk(sec, list, depth) {
      const subs = kids(sec, 'section'), t = titleText(sec);
      if (subs.length && len(sec) > 30000) {
        const intro = kids(sec).filter(c => c.localName !== 'section');
        let entry = null;
        if (intro.length) {
          const ci = chapters.push({ nodes: intro, title: t, depth, size: intro.reduce((n, c) => n + len(c), 0) }) - 1;
          entry = { label: t || 'Part', href: chHref(ci), ci, children: [] };
          if (t) list.push(entry);
        }
        for (const s of subs) walk(s, entry && t ? entry.children : list, depth + 1);
      } else {
        const ci = chapters.push({ nodes: [sec], title: t, depth, size: len(sec), wrap: true }) - 1;
        const sub = subToc(sec, ci);
        if (t) list.push({ label: t, href: chHref(ci), ci, children: sub });
        else list.push(...sub);
      }
    }
    const bodies = kids(fb, 'body');
    bodies.forEach((body, bi) => {
      const notes = bi > 0 || /notes|comments/i.test(body.getAttribute('name') || '');
      if (notes) {
        if (!body.textContent.trim()) return;
        const ci = chapters.push({ nodes: kids(body), title: titleText(body) || 'Notes', depth: 1, size: len(body) }) - 1;
        toc.push({ label: titleText(body) || 'Notes', href: chHref(ci), ci, children: [] });
        return;
      }
      const intro = kids(body).filter(c => c.localName !== 'section');
      if (intro.some(c => c.textContent.trim() || c.localName === 'image')) chapters.push({ nodes: intro, title, depth: 1, size: intro.reduce((n, c) => n + len(c), 0) });
      const secs = kids(body, 'section');
      if (secs.length) for (const s of secs) walk(s, toc, 1);
    });
    if (!chapters.length) throw new BookError('This FB2 book has no text', 'BROKEN');

    // id -> chapter, for footnote links
    const idMap = new Map();
    chapters.forEach((c, ci) => c.nodes.forEach(n => { if (n.getAttribute('id')) idMap.set(n.getAttribute('id'), ci); n.querySelectorAll('[id]').forEach(x => idMap.set(x.getAttribute('id'), ci)); }));

    const MAP = { p: 'p', emphasis: 'em', strong: 'strong', strikethrough: 's', sub: 'sub', sup: 'sup', code: 'code', style: 'span',
      poem: 'div.poem', stanza: 'div.stanza', v: 'p.verse', 'text-author': 'p.text-author', date: 'p.date', epigraph: 'blockquote.epigraph',
      cite: 'blockquote.cite', annotation: 'div.annotation', subtitle: 'h4.subtitle', table: 'table', tr: 'tr', td: 'td', th: 'th', section: 'section' };
    function conv(src, dst, depth) {
      for (const n of [...src.childNodes]) {
        if (n.nodeType === 3) { dst.appendChild(inert.createTextNode(n.nodeValue)); continue; }
        if (n.nodeType !== 1) continue;
        const name = n.localName;
        let out;
        if (name === 'title') {
          out = el('h' + Math.min(6, depth + 1), 'fb2-title');
          kids(n, 'p').forEach((p, k) => { if (k) out.appendChild(inert.createElement('br')); conv(p, out, depth); });
          if (!kids(n, 'p').length) out.textContent = n.textContent.trim();
          dst.appendChild(out); continue;
        }
        if (name === 'empty-line') { dst.appendChild(el('p', 'empty-line')).appendChild(inert.createElement('br')); continue; }
        if (name === 'image') {
          const img = el('img', 'fb2-img'); img.setAttribute('src', 'fb2:' + href(n).replace(/^#/, '')); img.alt = n.getAttribute('alt') || '';
          if (dst.localName === 'p' || dst.localName === 'span' || dst.localName === 'em') dst.appendChild(img);
          else dst.appendChild(el('div', 'fb2-figure')).appendChild(img);
          continue;
        }
        if (name === 'a') {
          out = el('a');
          const h = href(n);
          if (/^#/.test(h) && idMap.has(h.slice(1))) out.setAttribute('href', chHref(idMap.get(h.slice(1))) + h);
          else if (/^https?:/i.test(h)) out.setAttribute('href', h);
          if (n.getAttribute('type') === 'note') { const sup = el('sup', 'noteref'); sup.appendChild(out); dst.appendChild(sup); conv(n, out, depth); continue; }
        } else if (MAP[name]) {
          const [tag, cls] = MAP[name].split('.');
          out = el(tag, cls);
        } else out = el(/^(p|v)$/.test(name) ? 'p' : 'span');
        if (n.getAttribute('id')) out.setAttribute('id', n.getAttribute('id'));
        dst.appendChild(out);
        conv(n, out, name === 'section' ? depth + 1 : depth);
      }
    }
    const load = c => async () => {
      const root = el('div', 'fb2');
      if (c.wrap) conv({ childNodes: c.nodes }, root, c.depth - 1);
      else {
        if (c.title && !c.nodes.some(n => n.localName === 'title')) root.appendChild(el('h' + Math.min(6, c.depth), 'fb2-title', c.title));
        conv({ childNodes: c.nodes }, root, c.depth);
      }
      return root;
    };
    return Epub.fromSections({
      id: await Epub.hash(fileBuf), title, author, lang, cover, toc, format,
      sections: chapters.map((c, i) => ({ href: chHref(i), title: c.title, size: c.size, load: load(c) })),
      wordsPerUnit: 1 / 5.8,
      resource: path => path.startsWith('fb2:') ? binBlob(path.slice(4)) : null,
    });
  }

  // ---------------- CBZ ----------------
  async function openCbz(buf, fname) {
    const zip = await Zip.open(buf);
    const pages = [...zip.entries.keys()].filter(n => IMG_RE.test(n) && !/(^|\/)(__MACOSX|\.)/.test(n)).sort(collator.compare);
    if (!pages.length) throw new BookError('This comic has no pages', 'BROKEN');
    let title = fname, author = '', lang = 'en', dir = 'ltr', coverIndex = 0;
    const infoName = [...zip.entries.keys()].find(n => /(^|\/)comicinfo\.xml$/i.test(n));
    if (infoName) {
      try {
        const info = new DOMParser().parseFromString(await zip.text(infoName), 'application/xml');
        const g = k => (info.getElementsByTagName(k)[0]?.textContent || '').trim();
        const series = g('Series'), num = g('Number');
        title = g('Title') ? (series && !g('Title').includes(series) ? `${series}: ${g('Title')}` : g('Title')) : series ? series + (num ? ' #' + num : '') : title;
        author = [...new Set(['Writer', 'Penciller', 'Artist'].map(g).filter(Boolean).join(', ').split(/\s*,\s*/))].join(', ');
        lang = g('LanguageISO') || lang;
        if (/^YesAndRightToLeft$/i.test(g('Manga'))) dir = 'rtl';
        const fc = [...info.getElementsByTagName('Page')].find(p => /FrontCover/i.test(p.getAttribute('Type') || ''));
        if (fc && +fc.getAttribute('Image') < pages.length) coverIndex = +fc.getAttribute('Image');
      } catch (e) { console.warn('ComicInfo.xml', e); }
    }
    const mime = p => IMG_MIME[p.split('.').pop().toLowerCase()] || 'application/octet-stream';
    const cover = await zip.blob(pages[coverIndex], mime(pages[coverIndex]));
    const href = i => 'c' + i;
    const folders = [...new Set(pages.map(p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''))];
    let toc;
    if (folders.length > 1) {
      toc = folders.map(f => ({ label: f.split('/').pop() || title, ci: pages.findIndex(p => p.startsWith(f ? f + '/' : '') && (f || !p.includes('/'))), children: [] }))
        .filter(t => t.ci >= 0).sort((a, b) => a.ci - b.ci).map(t => ({ ...t, href: href(t.ci) }));
    } else toc = pageToc(pages.length, href);
    return Epub.fromSections({
      id: await Epub.hash(buf), title: title || 'Comic', author, lang, dir, cover, toc, format: 'cbz', fixedLayout: true, sectionTitles: true,
      sections: pages.map((p, i) => ({
        href: href(i), title: 'Page ' + (i + 1), className: 'page-image comic',
        load: async () => { const d = el('div'); const img = el('img', 'comic-page'); img.setAttribute('src', 'cbz:' + p); img.alt = 'Page ' + (i + 1); d.appendChild(img); return d; },
      })),
      wordsPerUnit: 60, // a comic page reads in about 15 seconds
      resource: path => path.startsWith('cbz:') ? zip.blob(path.slice(4), mime(path)) : null,
    });
  }

  // ---------------- PDF (pdf.js) ----------------
  let pdfjsP = null;
  function loadPdfjs() {
    if (!pdfjsP) {
      pdfjsP = import(vendor('pdfjs/pdf.min.js')).then(m => { m.GlobalWorkerOptions.workerSrc = vendor('pdfjs/pdf.worker.min.js'); return m; });
      pdfjsP.catch(() => { pdfjsP = null; });
    }
    return pdfjsP;
  }
  const PAGE_MAX_H = 1600, PAGE_MAX_W = 1600, COVER_H = 720;

  async function openPdf(buf, fname) {
    const id = await Epub.hash(buf);
    const pdfjs = await loadPdfjs();
    // pdf.js transfers its input to the worker, so give it a copy and keep the caller's buffer intact
    const task = pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, useSystemFonts: true,
      enableXfa: false, disableAutoFetch: true, disableStream: true, verbosity: 0 });
    let pdf;
    try { pdf = await task.promise; } catch (e) {
      task.destroy();
      if (e && e.name === 'PasswordException') throw new BookError('This PDF is locked with a password, so it can\u2019t be opened', 'PASSWORD');
      if (/encrypt|security handler/i.test(String(e && e.message))) throw drm();
      throw e;
    }
    let dead = false;
    try {
      const n = pdf.numPages;
      const meta = await pdf.getMetadata().catch(() => null);
      const info = (meta && meta.info) || {};
      const clean = s => String(s || '').replace(/^\s*(Microsoft (Word|PowerPoint) - )/i, '').replace(/\.(docx?|pptx?|indd|pdf)$/i, '').trim();
      const metaTitle = clean(info.Title || (meta && meta.metadata && meta.metadata.get && meta.metadata.get('dc:title')));
      const title = metaTitle && !/^(untitled|document\d*)$/i.test(metaTitle) ? metaTitle : fname;
      const author = clean(info.Author);

      let queue = Promise.resolve();
      const renderPage = (num, maxH, quality = 0.85) => {
        const job = queue.then(async () => {
          if (dead) return null;
          const page = await pdf.getPage(num);
          const v1 = page.getViewport({ scale: 1 });
          const scale = Math.max(0.1, Math.min(maxH / v1.height, (maxH === PAGE_MAX_H ? PAGE_MAX_W : maxH) / v1.width, 4));
          const vp = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(vp.width)); canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext('2d', { alpha: false });
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, background: 'rgb(255,255,255)' }).promise;
          const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', quality));
          canvas.width = canvas.height = 0;
          page.cleanup();
          return blob;
        });
        queue = job.catch(() => {});
        return job;
      };

      const href = i => 'p' + (i + 1);
      let toc = await pdfOutline(pdf, href);
      const flat = []; const flatten = l => l.forEach(t => { if (t.ci >= 0) flat.push(t); flatten(t.children); }); flatten(toc);
      flat.sort((a, b) => a.ci - b.ci);
      const label = i => { let b = null; for (const t of flat) { if (t.ci <= i) b = t.label; else break; } return b; };
      if (!toc.length) toc = pageToc(n, href);
      const cover = await renderPage(1, COVER_H, 0.8).catch(() => null);
      return await Epub.fromSections({
        id, title, author, lang: (info.Language || 'en').toString(), cover, toc, format: 'pdf', fixedLayout: true, sectionTitles: true,
        sections: Array.from({ length: n }, (_, i) => ({
          href: href(i), title: label(i) && flat.length ? `Page ${i + 1} \u00b7 ${label(i)}` : 'Page ' + (i + 1), className: 'page-image pdf',
          load: async () => { const d = el('div'); const img = el('img', 'pdf-page'); img.setAttribute('src', 'pdfpage:' + (i + 1)); img.alt = 'Page ' + (i + 1); d.appendChild(img); return d; },
        })),
        wordsPerUnit: 250, // a typical text page
        resource: path => path.startsWith('pdfpage:') ? renderPage(+path.slice(8), PAGE_MAX_H) : null,
        hires: ci => renderPage(ci + 1, 3000, .9),
        onDestroy: () => { dead = true; pdf.destroy().catch(() => {}); },
      });
    } catch (e) { dead = true; pdf.destroy().catch(() => {}); throw e; }
  }
  async function pdfOutline(pdf, href) {
    const items = await pdf.getOutline().catch(() => null);
    if (!items || !items.length) return [];
    let count = 0;
    const pageOf = async dest => {
      try {
        if (typeof dest === 'string') dest = await pdf.getDestination(dest);
        if (!Array.isArray(dest) || dest[0] == null) return -1;
        return typeof dest[0] === 'number' ? dest[0] : await pdf.getPageIndex(dest[0]);
      } catch { return -1; }
    };
    const walk = async list => {
      const out = [];
      for (const it of list) {
        if (++count > 600) break;
        const ci = await pageOf(it.dest);
        out.push({ label: (it.title || '').trim() || 'Untitled', ci, href: ci >= 0 ? href(ci) : '', children: it.items && it.items.length ? await walk(it.items) : [] });
      }
      return out;
    };
    return walk(items);
  }

  // ---------------- MOBI / AZW3 (foliate-js) ----------------
  let mobiP = null;
  function loadMobi() {
    if (!mobiP) { mobiP = import(vendor('foliate/mobi.js')); mobiP.catch(() => { mobiP = null; }); }
    return mobiP;
  }
  const unzlib = async data => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  function cssUnescape(s) { return s.replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1'); }
  // foliate hands out anchor(doc) functions; run one against a stand-in document to learn the fragment id
  const FAKE_DOC = {
    getElementById: id => ({ frag: id }),
    querySelector: sel => {
      const m = /^\[(id|name|aid)="(.*)"\]$/.exec(sel || '');
      return m ? { frag: (m[1] === 'aid' ? 'aid-' : '') + cssUnescape(m[2]) } : null;
    },
  };

  async function openMobi(buf, fname) {
    const dv = new DataView(buf);
    const rec0 = dv.getUint32(78);
    if (rec0 + 16 > buf.byteLength) throw new BookError('This Kindle file is damaged', 'BROKEN');
    if (dv.getUint16(rec0 + 12) !== 0) throw drm();
    const id = await Epub.hash(buf);
    const { MOBI } = await loadMobi();
    const book = await new MOBI({ unzlib }).open(new Blob([buf]));
    try {
      const kf8 = typeof book.getIndexByFID === 'function';
      const usable = [], raw = new Map();
      if (kf8) {
        // make each section's createDocument() hand back the raw markup, so it can be cleaned up here
        book.createDocument = function (section) { return this.loadText(section); };
        book.sections.forEach((s, i) => { if (s && typeof s.createDocument === 'function') usable.push([i, s]); });
      } else {
        // MOBI6: foliate caches the text of the guide and contents sections before it knows the
        // filepos targets, so those sections lack anchors. Rebuild each section's text here instead.
        book.createDocument = section => section; // hands back foliate's internal {raw, start, end}
        const lat = new TextDecoder('windows-1252'); // one char per byte, so indices stay byte offsets
        const targets = new Set();
        for (const [i, s] of book.sections.entries()) {
          const sec = s && typeof s.createDocument === 'function' ? await s.createDocument() : null;
          if (!sec || !sec.raw) continue;
          const str = lat.decode(sec.raw);
          for (const m of str.matchAll(/<[^<>]+filepos=['"]{0,1}(\d+)[^<>]*>/gi)) targets.add(m[1]);
          if (!str.replace(/<[^>]*>/g, '').trim() && !/<img\b/i.test(str)) continue; // empty section
          raw.set(i, sec); usable.push([i, s]);
        }
        const list = [...targets].map(f => ({ f, n: Number(f) })).sort((a, b) => a.n - b.n);
        const enc = new TextEncoder();
        book.mobi6Text = sec => {
          const parts = []; let at = 0;
          for (const { f, n } of list) {
            if (n < sec.start || n >= sec.end) continue;
            parts.push(sec.raw.subarray(at, n - sec.start), enc.encode(`<a id="filepos${f}"></a>`)); at = n - sec.start;
          }
          parts.push(sec.raw.subarray(at));
          const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0;
          for (const p of parts) { out.set(p, o); o += p.length; }
          return book.mobi.decode(out).replace(/<\s*(?:mbp:)?pagebreak[^>]*>/gi, '');
        };
      }
      if (!usable.length) throw new BookError('This Kindle book has no readable text', 'BROKEN');
      const map = new Map(usable.map(([i], ci) => [i, ci])); // foliate section index -> ci
      const href = ci => 'k' + ci;
      const target = async h => {
        try {
          const r = await book.resolveHref(h);
          if (!r || !map.has(r.index)) return null;
          let frag = null;
          try { frag = r.anchor(FAKE_DOC)?.frag || null; } catch { /* no anchor */ }
          return { ci: map.get(r.index), frag };
        } catch { return null; }
      };
      const linkFor = t => href(t.ci) + (t.frag ? '#' + t.frag : '');

      const tocIn = book.toc || [];
      const mapToc = async list => {
        const out = [];
        for (const t of list || []) {
          const tg = t.href ? await target(t.href) : null;
          out.push({ label: t.label || '', href: tg ? linkFor(tg) : '', ci: tg ? tg.ci : -1, children: await mapToc(t.subitems) });
        }
        return out;
      };
      const toc = await mapToc(tocIn);

      const loadSection = (i, s) => async () => {
        let str = kf8 ? String(await s.createDocument() || '') : book.mobi6Text(raw.get(i));
        let doc;
        if (kf8) {
          str = str.replace(/<link\b[^>]*>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
          const replaced = await book.replaceResources(str);
          doc = new DOMParser().parseFromString(replaced, 'application/xhtml+xml');
          if (doc.getElementsByTagName('parsererror').length || !doc.documentElement?.namespaceURI) doc = new DOMParser().parseFromString(replaced, 'text/html');
        } else {
          doc = new DOMParser().parseFromString(str, 'text/html');
          await book.replaceResources(doc);
          doc.querySelectorAll('guide').forEach(g => g.remove());
        }
        for (const e of doc.querySelectorAll('[aid]:not([id])')) e.setAttribute('id', 'aid-' + e.getAttribute('aid'));
        for (const e of doc.querySelectorAll('a[name]:not([id])')) e.setAttribute('id', e.getAttribute('name'));
        for (const a of doc.querySelectorAll('a[href]')) {
          const h = a.getAttribute('href');
          if (/^(filepos|kindle):/i.test(h)) { const t = await target(h); if (t) a.setAttribute('href', linkFor(t)); else a.removeAttribute('href'); }
        }
        for (const img of doc.querySelectorAll('img[src^="kindle:"]')) img.remove();
        return doc;
      };

      let cover = null;
      try {
        const c = await book.getCover();
        if (c) { const u = new Uint8Array(await c.slice(0, 16).arrayBuffer()); cover = new Blob([c], { type: sniffImage(u) }); }
      } catch (e) { console.warn('MOBI cover', e); }
      const md = book.metadata || {};
      const author = Array.isArray(md.author) ? md.author.filter(Boolean).join(', ') : md.author || '';
      const lang = Array.isArray(md.language) ? md.language[0] : md.language;
      return await Epub.fromSections({
        id, title: md.title || fname, author, lang: lang || 'en', dir: book.dir === 'rtl' ? 'rtl' : 'ltr', cover, toc, format: kf8 ? 'azw3' : 'mobi',
        sections: usable.map(([i, s], ci) => ({ href: href(ci), size: s.size, load: loadSection(i, s) })),
        wordsPerUnit: 1 / 6.5,
        onDestroy: () => book.destroy(),
      });
    } catch (e) { try { book.destroy(); } catch { /* ignore */ } throw e; }
  }

  // ---------------- single HTML file ----------------
  async function openHtml(buf, fname) {
    const bytes = new Uint8Array(buf);
    const cs = (latin1(bytes, 0, 2048).match(/charset\s*=\s*["']?([\w.:-]+)/i) || [])[1] || 'utf-8';
    let text;
    try { text = new TextDecoder(cs).decode(bytes); } catch { text = new TextDecoder('utf-8').decode(bytes); }
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const title = (doc.querySelector('title')?.textContent || doc.querySelector('h1')?.textContent || '').replace(/\s+/g, ' ').trim() || fname;
    const author = (doc.querySelector('meta[name="author" i]')?.getAttribute('content') || '').trim();
    const lang = doc.documentElement.getAttribute('lang') || 'en';
    // split at headings that sit directly in <body> (or its only wrapper)
    let box = doc.body;
    while (box && box.children.length === 1 && !/^h[1-6]$/i.test(box.children[0].localName)) box = box.children[0];
    const level = ['h1', 'h2'].find(h => box && [...box.children].filter(c => c.localName === h).length >= 2);
    const groups = [];
    if (level && box.textContent.length > 15000) {
      let cur = { title: '', nodes: [] };
      for (const c of [...box.childNodes]) {
        if (c.nodeType === 1 && c.localName === level) { if (cur.nodes.some(n => (n.textContent || '').trim())) groups.push(cur); cur = { title: c.textContent.replace(/\s+/g, ' ').trim(), nodes: [] }; }
        cur.nodes.push(c);
      }
      if (cur.nodes.length) groups.push(cur);
    } else groups.push({ title, nodes: [...doc.body.childNodes] });
    return Epub.fromSections({
      id: await Epub.hash(buf), title, author, lang, format: 'html',
      toc: groups.length > 1 ? groups.map((g, i) => ({ label: g.title || (i ? 'Section ' + (i + 1) : 'Opening'), href: 'h' + i, ci: i })) : [{ label: title, href: 'h0', ci: 0 }],
      sections: groups.map((g, i) => ({ href: 'h' + i, title: g.title, size: g.nodes.reduce((n, x) => n + (x.textContent || '').length, 0),
        load: async () => { const d = doc.createElement('div'); g.nodes.forEach(n => d.appendChild(n.cloneNode(true))); return d; } })),
      wordsPerUnit: 1 / 5.8,
    });
  }

  const isSupportedName = name => EXT.some(e => String(name || '').toLowerCase().endsWith(e));
  return { detect, open, accept, extensions: EXT, isSupportedName, titleFromName, pdfjs: loadPdfjs };
})();
