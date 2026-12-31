// Lit: turns a PDF on the shelf into an EPUB, on the device. pdf.js gives the
// words and where they sit; from that this works out columns, lines, paragraphs,
// headings and chapters, drops running heads and page numbers, and keeps figures
// (and pages that are only pictures) as images. A scan has no words to work with,
// so it is turned down: there is no text recognition here.
'use strict';

const Convert = (() => {
  const xml = s => esc(String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, ''));
  const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  const mode = (a, step = 1) => { const n = new Map(); let best = a[0] || 0, top = 0; for (const v of a) { const k = Math.round(v / step) * step, c = (n.get(k) || 0) + 1; n.set(k, c); if (c > top) { top = c; best = k; } } return best; };
  const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
  const BULLET = /^([•●▪◦‣■□]|[-–]\s|\(?\d{1,2}[.)]\s|\([a-z]\)\s)/;
  const PAGENO = /^[\s\-–—|.·[\]()]*(page\s+)?(\d{1,4}|[ivxlc]{1,7})(\s*(of|\/)\s*\d{1,4})?[\s\-–—|.·[\]()]*$/i;
  const CHAPTER = /^(chapter|part|book|section)\s+(\d{1,3}|[ivxlc]{1,7}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i;
  const stop = () => Object.assign(new Error('cancelled'), { cancelled: true });

  // ---------------- one page: its words and its pictures ----------------
  async function readPage(pdfjs, page) {
    const vp = page.getViewport({ scale: 1 });
    const ops = await page.getOperatorList(); // also loads the fonts, whose names say bold and italic
    const content = await page.getTextContent();
    const style = new Map();
    const styleOf = name => {
      if (!style.has(name)) {
        let f = '';
        try { if (page.commonObjs.has(name)) f = page.commonObjs.get(name)?.name || ''; } catch {}
        style.set(name, { b: /bold|black|heavy|semibold|demi/i.test(f), i: /italic|oblique/i.test(f) });
      }
      return style.get(name);
    };
    const items = [];
    for (const it of content.items) {
      if (!it.str || !it.str.trim()) continue;
      const m = pdfjs.Util.transform(vp.transform, it.transform);
      const size = Math.hypot(m[2], m[3]);
      if (size < 3 || Math.abs(m[1]) > Math.abs(m[0]) * .2) continue; // invisible, or set sideways
      const x = m[4], y = m[5];
      if (x > vp.width || y > vp.height + 2 || x + it.width < 0 || y < 0) continue;
      items.push({ t: it.str, x, y, w: it.width, size, ...styleOf(it.fontName) });
    }
    // where the pictures are: follow the drawing matrix through the page's instructions
    const O = pdfjs.OPS, images = [], stack = [];
    let ctm = [1, 0, 0, 1, 0, 0], drawn = 0;
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], args = ops.argsArray[i];
      if (fn === O.save) stack.push(ctm);
      else if (fn === O.restore) ctm = stack.pop() || ctm;
      else if (fn === O.transform) ctm = pdfjs.Util.transform(ctm, args);
      else if (fn === O.paintFormXObjectBegin) { stack.push(ctm); if (args?.[0]) ctm = pdfjs.Util.transform(ctm, args[0]); }
      else if (fn === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
      else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageMaskXObject || fn === O.paintJpegXObject) {
        drawn++;
        const m = pdfjs.Util.transform(vp.transform, ctm);
        const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]], ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
        const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys));
        const w = Math.min(vp.width, Math.max(...xs)) - x, h = Math.min(vp.height, Math.max(...ys)) - y;
        if (w >= 60 && h >= 45) images.push({ x, y, w, h });
      } else if (fn === O.constructPath) drawn++;
    }
    return { w: vp.width, h: vp.height, items, images, drawn };
  }

  // ---------------- layout: items -> lines, in reading order ----------------
  function rowsOf(items) {
    const rows = [];
    for (const it of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const r = rows[rows.length - 1];
      if (r && Math.abs(it.y - r.y) <= .45 * Math.max(it.size, r.size)) {
        r.items.push(it);
        if (it.size > r.size) { r.size = it.size; r.y = it.y; }
      } else rows.push({ y: it.y, size: it.size, items: [it] });
    }
    for (const r of rows) r.items.sort((a, b) => a.x - b.x);
    return rows;
  }
  const chars = items => items.reduce((n, i) => n + i.t.length, 0);
  const extent = items => items.length ? Math.max(...items.map(i => i.x + i.w)) - items[0].x : 0;
  // does this row run across x = g (so it isn't split into two columns there)?
  function across(row, g) {
    let left = -Infinity, right = Infinity;
    for (const i of row.items) {
      if (i.x < g - 1 && i.x + i.w > g + 1) return true;
      if (i.x + i.w <= g + 1) left = Math.max(left, i.x + i.w); else right = Math.min(right, i.x);
    }
    return right - left < row.size * .8; // only a word space falls there
  }
  // The gap between two columns of text, if this page has them. Judged row by row:
  // justified columns have word spaces as wide as the gutter, but not all in one place.
  function gutter(rows, W) {
    const total = rows.reduce((n, r) => n + chars(r.items), 0);
    let best = null;
    for (let g = W * .32; g <= W * .68; g += 3) {
      const split = rows.filter(r => !across(r, g));
      const cross = rows.length - split.length;
      if (cross > rows.length * .2 || (best && cross >= best.cross)) continue;
      const left = split.map(r => r.items.filter(i => i.x + i.w <= g + 1)).filter(l => l.length);
      const right = split.map(r => r.items.filter(i => i.x + i.w > g + 1)).filter(l => l.length);
      if (left.length < 6 || right.length < 6) continue;
      if (left.reduce((n, l) => n + chars(l), 0) < total * .22 || right.reduce((n, l) => n + chars(l), 0) < total * .22) continue;
      if (median(left.map(extent)) < W * .22 || median(right.map(extent)) < W * .22) continue; // a table, not columns
      best = { g, cross };
    }
    return best && best.g;
  }
  function orderedLines(pg) {
    const rows = rowsOf(pg.items), g = gutter(rows, pg.w);
    const line = (r, items, col) => ({ y: r.y, size: Math.max(...items.map(i => i.size)), x0: items[0].x, x1: Math.max(...items.map(i => i.x + i.w)), col, items });
    if (!g) return rows.map(r => line(r, r.items, 0));
    const out = [];
    let left = [], right = [];
    const close = () => { out.push(...left, ...right); left = []; right = []; };
    for (const r of rows) {
      if (across(r, g)) { close(); out.push(line(r, r.items, 0)); continue; } // a title across both columns closes the columns above it
      const l = r.items.filter(i => i.x + i.w <= g + 1), rt = r.items.filter(i => i.x + i.w > g + 1);
      if (l.length) left.push(line(r, l, 1));
      if (rt.length) right.push(line(r, rt, 2));
    }
    close();
    return out;
  }
  // a line's words as runs of the same style
  function runs(line) {
    const out = [];
    let end = null;
    for (const it of line.items) {
      const sup = it.size < line.size * .78 && it.y < line.y - line.size * .2;
      let t = it.t.replace(/\s+/g, ' ');
      const last = out[out.length - 1];
      if (last && end != null && it.x - end > it.size * .17 && !/\s$/.test(last.t) && !/^\s/.test(t) && !sup) t = ' ' + t;
      if (last && last.b === it.b && last.i === it.i && last.sup === sup) last.t += t;
      else out.push({ t, b: it.b, i: it.i, sup });
      end = it.x + it.w;
    }
    if (out.length) { out[0].t = out[0].t.replace(/^\s+/, ''); out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, ''); }
    return out.filter(r => r.t);
  }

  // Running heads, running feet and page numbers: in the margins, and repeating
  function stripFurniture(pages) {
    const margin = (pg, l) => l.y < pg.h * .095 || l.y > pg.h * .915;
    const key = l => l.text.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
    const seen = new Map();
    for (const pg of pages) for (const k of new Set(pg.lines.filter(l => margin(pg, l)).map(key))) seen.set(k, (seen.get(k) || 0) + 1);
    for (const pg of pages) pg.lines = pg.lines.filter(l => !margin(pg, l) || !(PAGENO.test(l.text) || (seen.get(key(l)) >= 3 && l.text.length < 120)));
  }

  // ---------------- lines and pictures -> headings and paragraphs ----------------
  function blocksOf(pages) {
    const sizes = [];
    for (const pg of pages) for (const l of pg.lines) for (let n = 0; n < l.text.length; n += 8) sizes.push(l.size);
    const body = mode(sizes, .5) || 11;
    const isBody = l => Math.abs(l.size - body) < body * .12;
    const gaps = [];
    for (const pg of pages) pg.lines.forEach((l, i) => { const p = pg.lines[i - 1]; if (p && isBody(l) && isBody(p) && l.y > p.y && l.y - p.y < body * 3) gaps.push(l.y - p.y); });
    const lead = median(gaps) || body * 1.25;
    // does this book mark a new paragraph by indenting it?
    let indented = 0, seen = 0;
    for (const pg of pages) {
      const ls = pg.lines.filter(isBody);
      for (const col of [0, 1, 2]) {
        const c = ls.filter(l => l.col === col), left = mode(c.map(l => l.x0), 2);
        for (const l of c) { seen++; if (l.x0 - left > l.size * .9 && l.x0 - left < l.size * 4) indented++; }
      }
    }
    const indents = indented > seen * .04;

    const blocks = [];
    let par = null, prev = null, waiting = []; // pictures wait for the paragraph around them to end
    const flush = () => { blocks.push(...waiting); waiting = []; };
    pages.forEach((pg, pi) => {
      const margins = new Map();
      for (const col of [0, 1, 2]) {
        const ls = pg.lines.filter(l => l.col === col && isBody(l));
        if (ls.length) { const x1 = [...ls.map(l => l.x1)].sort((a, b) => a - b); margins.set(col, { left: mode(ls.map(l => l.x0), 2), right: x1[Math.floor(x1.length * .9)] }); }
      }
      const images = [...pg.figures].sort((a, b) => a.y - b.y);
      pg.lines.forEach((l, li) => {
        while (images.length && images[0].y + images[0].h / 2 < l.y && l.col !== 2) waiting.push({ kind: 'img', src: images.shift().src, page: pi });
        const m = margins.get(l.col) || { left: l.x0, right: l.x1 };
        const allBold = l.runs.every(r => r.b || !r.t.trim());
        const next = pg.lines[li + 1];
        const letters = /\p{L}/u.test(l.text);
        let level = 0;
        if (letters && l.text.length <= 140) {
          const ratio = l.size / body;
          if (CHAPTER.test(l.text) && l.text.length <= 70 && ratio >= .98 && (ratio > 1.1 || allBold || !/[.,;]$/.test(l.text))) level = 1;
          else if (ratio >= 1.55) level = 1;
          else if (ratio >= 1.3) level = 2;
          else if (ratio >= 1.14) level = 3;
          else if (allBold && l.text.length <= 80 && !/[.,;:]$/.test(l.text) && !BULLET.test(l.text) && (!next || !next.runs.every(r => r.b))) level = 3;
        }
        const indent = l.x0 - m.left, step = prev && prev.page === pi && prev.col === l.col ? l.y - prev.y : null;
        let fresh = !par || !prev;
        if (!fresh && level) fresh = par.level !== level || step == null || step > Math.max(lead, l.size * 1.25) * 1.5;
        else if (!fresh && par.level) fresh = true;
        else if (!fresh) {
          const startsLow = /^\p{Ll}/u.test(l.text), ends = /[.!?:…]["'”’)\]]?$/.test(prev.text), short = prev.x1 < prev.right - prev.size * 2.5;
          fresh = Math.abs(l.size - prev.size) > body * .12
            || BULLET.test(l.text)
            || (step != null && (step > lead * 1.45 || step < -lead))
            || (indent > l.size * .9 && prev.indent <= prev.size * .9 && !startsLow)
            || (short && ends && !startsLow)
            || (step == null && !startsLow && !/[-\u00ad]$/.test(prev.text) && (short || (ends && !indents) || indent > l.size * .9));
        }
        if (fresh) { flush(); par = { kind: level ? 'h' : 'p', level, runs: [], page: pi, bullet: !level && BULLET.test(l.text) }; blocks.push(par); }
        append(par, l.runs);
        prev = { page: pi, col: l.col, y: l.y, x1: l.x1, right: m.right, size: l.size, text: l.text, indent };
      });
      for (const im of images) waiting.push({ kind: 'img', src: im.src, page: pi });
      if (pg.picture) { flush(); blocks.push({ kind: 'img', src: pg.picture, page: pi, whole: true }); par = null; prev = null; }
    });
    flush();
    for (const b of blocks) if (b.runs) b.text = b.runs.map(r => r.t).join('').trim();
    return blocks.filter(b => b.kind === 'img' || b.text);
  }
  function append(par, add) {
    if (!add.length) return;
    const copy = add.map(r => ({ ...r })), last = par.runs[par.runs.length - 1];
    if (last) {
      const a = last.t, b = copy[0].t;
      if (/\u00ad$/.test(a) || (/\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b))) last.t = a.slice(0, -1); // a word broken across lines
      else if (!(CJK.test(a.slice(-1)) && CJK.test(b[0]))) last.t += ' ';
    }
    par.runs.push(...copy);
  }

  // ---------------- chapters ----------------
  const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  async function outlineOf(pdf) {
    const items = await pdf.getOutline().catch(() => null);
    const out = [];
    const walk = async (list, depth) => {
      for (const it of list || []) {
        if (out.length >= 400) return;
        let page = -1;
        try {
          let d = it.dest;
          if (typeof d === 'string') d = await pdf.getDestination(d);
          if (Array.isArray(d) && d[0] != null) page = typeof d[0] === 'number' ? d[0] : await pdf.getPageIndex(d[0]);
        } catch {}
        const title = String(it.title || '').replace(/\s+/g, ' ').trim();
        if (page >= 0 && title) out.push({ title, page, depth });
        if (depth < 1) await walk(it.items, depth + 1);
      }
    };
    await walk(items, 0);
    return out;
  }
  // where each chapter starts: the PDF's own contents if it has them, else its headings
  function chaptersOf(blocks, outline) {
    let marks = [];
    let from = 0;
    for (const e of outline) {
      const want = norm(e.title);
      let at = -1;
      for (let i = from; i < blocks.length && blocks[i].page <= e.page; i++) {
        const b = blocks[i];
        if (b.page === e.page && b.text && want && (norm(b.text).startsWith(want) || (b.kind === 'h' && want.endsWith(norm(b.text))))) { at = i; break; }
      }
      if (at < 0) at = blocks.findIndex((b, i) => i >= from && b.page >= e.page);
      if (at >= 0) { marks.push({ at, title: e.title, depth: e.depth }); from = at; }
    }
    if (marks.length < 2) {
      const heads = lv => blocks.map((b, at) => ({ b, at })).filter(x => x.b.kind === 'h' && x.b.level === lv);
      const lv = [1, 2, 3].find(l => heads(l).length >= 2);
      marks = lv ? heads(lv).map(x => ({ at: x.at, title: x.b.text, depth: 0 })) : [];
    }
    const deepest = marks.filter(m => m.depth === 0).length < 3 ? 1 : 0; // one title over all the chapters
    const cuts = [...new Set([0, ...marks.filter(m => m.depth <= deepest).map(m => m.at)])].sort((a, b) => a - b);
    // a very long stretch is divided too, so no chapter is slow to open
    const parts = [];
    for (let c = 0; c < cuts.length; c++) {
      let start = cuts[c], size = 0;
      const end = c + 1 < cuts.length ? cuts[c + 1] : blocks.length;
      for (let i = start; i < end; i++) {
        size += blocks[i].text ? blocks[i].text.length : 600;
        if (size > 30000 && i + 1 < end) { parts.push([start, i + 1]); start = i + 1; size = 0; }
      }
      if (end > start) parts.push([start, end]);
    }
    return { parts, marks };
  }

  // ---------------- writing the EPUB ----------------
  const inline = rs => rs.map(r => { let t = xml(r.t); if (r.sup) t = `<sup>${t}</sup>`; if (r.i) t = `<em>${t}</em>`; if (r.b) t = `<strong>${t}</strong>`; return t; }).join('');
  const page = (title, body, lang) => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xml(lang)}" xml:lang="${xml(lang)}"><head><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>\n${body}\n</body></html>`;

  async function write({ id, title, author, lang, blocks, outline, cover, images }) {
    const { parts, marks } = chaptersOf(blocks, outline);
    const file = n => 'ch' + String(n + 1).padStart(3, '0') + '.xhtml';
    const where = new Map(); // block index -> link
    const chapters = parts.map(([a, b], n) => {
      let html = '';
      for (let i = a; i < b; i++) {
        const x = blocks[i];
        const anchor = marks.some(m => m.at === i);
        if (anchor) where.set(i, file(n) + '#s' + i);
        const at = anchor ? ` id="s${i}"` : '';
        if (x.kind === 'img') html += `<figure${at}${x.whole ? ' class="whole"' : ''}><img src="${x.src}" alt="${x.whole ? 'Page ' + (x.page + 1) : 'Figure'}"/></figure>\n`;
        else if (x.kind === 'h') html += `<h${x.level}${at}>${inline(x.runs)}</h${x.level}>\n`;
        else html += `<p${at}${x.bullet ? ' class="li"' : ''}>${inline(x.runs)}</p>\n`;
      }
      const first = marks.find(m => m.at === a);
      return { name: file(n), title: first ? first.title : n === 0 ? title : `Page ${blocks[a].page + 1}`, html };
    });
    // the contents: marks as found, one level of nesting; without any, the parts
    let entries = marks.map(m => ({ title: m.title, href: where.get(m.at), depth: m.depth }));
    if (!entries.length) entries = chapters.map((c, n) => ({ title: n ? c.title : 'Beginning', href: c.name, depth: 0 }));
    else if (!marks.some(m => m.at === 0)) entries.unshift({ title: 'Beginning', href: chapters[0].name, depth: 0 });
    const tree = [];
    for (const e of entries) (e.depth && tree.length ? tree[tree.length - 1].kids : tree).push({ ...e, kids: [] });
    const ol = l => `<ol>${l.map(e => `<li><a href="${e.href}">${xml(e.title)}</a>${e.kids.length ? ol(e.kids) : ''}</li>`).join('')}</ol>`;
    let play = 0;
    const points = l => l.map(e => `<navPoint id="n${++play}" playOrder="${play}"><navLabel><text>${xml(e.title)}</text></navLabel><content src="${e.href}"/>${points(e.kids)}</navPoint>`).join('');

    const manifest = [
      '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
      '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
      '<item id="css" href="style.css" media-type="text/css"/>',
      cover ? '<item id="cover" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>' : '',
      ...chapters.map((c, n) => `<item id="c${n}" href="${c.name}" media-type="application/xhtml+xml"/>`),
      ...images.map(([name], n) => `<item id="i${n}" href="${name}" media-type="image/jpeg"/>`),
    ].join('\n');
    const opf = `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">\n<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n<dc:identifier id="uid">urn:lit:pdf:${id}</dc:identifier>\n<dc:title>${xml(title)}</dc:title>\n${author ? `<dc:creator>${xml(author)}</dc:creator>\n` : ''}<dc:language>${xml(lang)}</dc:language>\n<meta property="dcterms:modified">2000-01-01T00:00:00Z</meta>\n${cover ? '<meta name="cover" content="cover"/>\n' : ''}</metadata>\n<manifest>\n${manifest}\n</manifest>\n<spine toc="ncx">${chapters.map((c, n) => `<itemref idref="c${n}"/>`).join('')}</spine>\n</package>`;
    const files = [
      ['mimetype', 'application/epub+zip'],
      ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
      ['OEBPS/content.opf', opf],
      ['OEBPS/nav.xhtml', page('Contents', `<nav epub:type="toc"><h1>Contents</h1>${ol(tree)}</nav>`, lang)],
      ['OEBPS/toc.ncx', `<?xml version="1.0" encoding="utf-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:lit:pdf:${id}"/></head><docTitle><text>${xml(title)}</text></docTitle><navMap>${points(tree)}</navMap></ncx>`],
      ['OEBPS/style.css', 'img{max-width:100%;height:auto}figure{margin:1em 0;text-align:center}p{margin:0 0 .7em}p.li{margin-left:1.2em;text-indent:-1.2em}'],
      ...chapters.map(c => ['OEBPS/' + c.name, page(c.title, c.html, lang)]),
    ];
    if (cover) files.push(['OEBPS/cover.jpg', cover]);
    for (const [name, bytes] of images) files.push(['OEBPS/' + name, bytes]);
    return { epub: await Zip.build(files), chapters: chapters.length };
  }

  // ---------------- the whole job ----------------
  async function render(pdfPage, maxSide) {
    const v = pdfPage.getViewport({ scale: 1 });
    const vp = pdfPage.getViewport({ scale: Math.min(2.2, maxSide / Math.max(v.width, v.height)) });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
    const ctx = c.getContext('2d', { alpha: false, willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pdfPage.render({ canvasContext: ctx, viewport: vp, background: 'rgb(255,255,255)' }).promise;
    return { c, scale: vp.scale };
  }
  const jpeg = async c => new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', .84))).arrayBuffer());
  function blank(c) {
    const s = document.createElement('canvas'); s.width = s.height = 40;
    const g = s.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 40, 40);
    const d = g.getImageData(0, 0, 40, 40).data;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 720) return false;
    return true;
  }

  // buf: the PDF's bytes. Returns {epub, title, author, stats}.
  async function pdfToEpub(buf, { name = '', title = '', onProgress = () => {}, job = {} } = {}) {
    const pdfjs = await Formats.pdfjs();
    const task = pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, useSystemFonts: true, enableXfa: false, verbosity: 0 });
    let pdf;
    try { pdf = await task.promise; } catch (e) {
      task.destroy();
      throw new Epub.BookError(e?.name === 'PasswordException' ? 'This PDF is locked with a password, so it can’t be converted' : 'This PDF couldn’t be read');
    }
    try {
      const n = pdf.numPages, pages = [];
      for (let i = 0; i < n; i++) {
        if (job.cancelled) throw stop();
        onProgress(i / n * .7, `Reading page ${i + 1} of ${n}`);
        const p = await pdf.getPage(i + 1);
        const pg = await readPage(pdfjs, p);
        pg.letters = pg.items.reduce((a, it) => a + it.t.trim().length, 0);
        pg.lines = orderedLines(pg);
        for (const l of pg.lines) { l.runs = runs(l); l.text = l.runs.map(r => r.t).join(''); }
        pg.lines = pg.lines.filter(l => l.text.trim());
        pg.figures = []; pg.items = null;
        pages.push(pg);
        p.cleanup();
      }
      const withText = pages.filter(p => p.letters >= 40).length, inked = pages.filter(p => p.letters || p.drawn).length;
      if (!withText && !pages.some(p => p.letters >= 8) || withText < inked * .2)
        throw new Epub.BookError('This PDF is pictures of pages (a scan), so there is no text to put in an EPUB. You can still read it as it is.', 'SCAN');
      stripFurniture(pages);

      // pictures: figures from text pages, and whole pages that have no words
      const images = [], stats = { pages: n, figures: 0, pictures: 0 };
      let cover = null;
      for (let i = 0; i < n; i++) {
        const pg = pages[i];
        const whole = pg.lines.reduce((a, l) => a + l.text.trim().length, 0) < 8 && pg.drawn > 0; // running heads don't count
        // a picture as large as the page, under text, is its background
        const figures = whole ? [] : pg.images.filter(m => m.w * m.h < pg.w * pg.h * .8).slice(0, 8);
        if (i && !whole && !figures.length) continue;
        if (job.cancelled) throw stop();
        onProgress(.7 + i / n * .25, `Keeping the pictures, page ${i + 1} of ${n}`);
        const p = await pdf.getPage(i + 1);
        const { c, scale } = await render(p, 1500);
        if (i === 0) cover = await jpeg(c);
        else if (whole && !blank(c)) { pg.picture = `images/page${i + 1}.jpg`; images.push([pg.picture, await jpeg(c)]); stats.pictures++; }
        for (const [k, f] of figures.entries()) {
          const cut = document.createElement('canvas');
          cut.width = Math.max(1, Math.round(f.w * scale)); cut.height = Math.max(1, Math.round(f.h * scale));
          cut.getContext('2d').drawImage(c, f.x * scale, f.y * scale, f.w * scale, f.h * scale, 0, 0, cut.width, cut.height);
          if (blank(cut)) continue;
          const src = `images/fig${i + 1}-${k + 1}.jpg`;
          images.push([src, await jpeg(cut)]); pg.figures.push({ ...f, src }); stats.figures++;
          cut.width = cut.height = 0;
        }
        c.width = c.height = 0;
        p.cleanup();
      }

      onProgress(.96, 'Binding the book');
      const blocks = blocksOf(pages);
      if (!blocks.length) throw new Epub.BookError('There was no text in this PDF to convert');
      const meta = await pdf.getMetadata().catch(() => null), info = meta?.info || {};
      const clean = s => String(s || '').replace(/^\s*(Microsoft (Word|PowerPoint) - )/i, '').replace(/\.(docx?|pptx?|indd|pdf)$/i, '').trim();
      const t = title || clean(info.Title) || Formats.titleFromName(name) || 'Untitled';
      const author = clean(info.Author);
      const lang = String(info.Language || 'en').trim() || 'en';
      const out = await write({ id: await Epub.hash(buf), title: t, author, lang, blocks, outline: await outlineOf(pdf), cover, images });
      stats.chapters = out.chapters;
      return { epub: out.epub, title: t, author, stats };
    } finally { pdf.destroy().catch(() => {}); }
  }

  // ---------------- saving a copy out of Lit ----------------
  const fileName = t => (String(t).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Book') + '.epub';
  async function save(title, buf) {
    const name = fileName(title);
    if (window.LitFiles) { // Android: the web view can't download a file it made itself
      const u = new Uint8Array(buf);
      let ok = LitFiles.begin(name);
      for (let i = 0; ok && i < u.length; i += 393216) {
        ok = LitFiles.add(btoa(String.fromCharCode.apply(null, u.subarray(i, i + 393216))));
      }
      const where = ok ? LitFiles.end() : '';
      toast(where ? `Saved ${name} to ${where}` : 'Couldn’t save the file on this phone', 4600);
      return;
    }
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/epub+zip' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(`Saved ${name} to your Downloads`, 4200);
  }
  async function saveBook(id) {
    const b = Library.get(id), buf = b && await Library.fileOf(id);
    if (!buf) return toast('This book’s file is no longer stored on this device');
    save(b.title, buf);
  }

  // ---------------- the dialog ----------------
  let box = null, job = null;
  const busy = () => !!box;
  function close() {
    if (job) job.cancelled = true;
    job = null;
    box?.remove(); box = null;
  }
  function show(html) {
    if (!box) {
      box = document.createElement('div');
      box.className = 'conv';
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Turn a PDF into an EPUB');
      for (const t of ['keydown', 'pointerdown', 'pointerup', 'click']) box.addEventListener(t, e => e.stopPropagation()); // nothing behind reacts
      box.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
      document.body.append(box);
    }
    box.innerHTML = `<div class="conv-card">${html}</div>`;
  }
  // open the EPUB, closing the PDF first if it is the one being read
  async function openResult(id) {
    close();
    if (Reader.isOpen()) await Reader.close();
    Library.openBook(id);
  }
  async function start(id) {
    if (busy()) return;
    const b = Library.get(id);
    if (!b) return;
    const sid = 'pdf:' + id, made = Library.bySource(sid);
    if (made) return toast('This PDF is already an EPUB on your shelf', 4200, { label: 'Read', fn: () => openResult(made.id) });
    const me = job = {};
    show(`<h2>Making an EPUB</h2><p class="conv-name">${esc(b.title)}</p><div class="conv-bar"><i></i></div><p class="conv-step">Opening the PDF</p><div class="conv-row"><button class="btn" data-no>Cancel</button></div>`);
    box.querySelector('[data-no]').onclick = close;
    box.querySelector('[data-no]').focus({ preventScroll: true });
    try {
      const buf = await Library.fileOf(id);
      if (!buf) throw new Epub.BookError('This book’s file is no longer stored on this device');
      const res = await pdfToEpub(buf, {
        name: b.name, title: b.title, job: me,
        onProgress: (p, text) => { if (job !== me) return; box.querySelector('.conv-bar i').style.transform = `scaleX(${p})`; box.querySelector('.conv-step').textContent = text; },
      });
      if (me.cancelled) return;
      const added = await Library.addBuffer(res.epub, { name: fileName(res.title), sourceId: sid, quiet: true });
      if (me.cancelled) return;
      job = null;
      haptic('confirm');
      const s = res.stats, n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
      const kept = [s.figures ? n(s.figures, 'picture') : '', s.pictures ? n(s.pictures, 'page') + ' kept as images' : ''].filter(Boolean).join(', ');
      show(`<h2>Your EPUB is on the shelf</h2><p class="conv-name">${esc(res.title)}</p><p class="conv-step">${n(s.pages, 'PDF page')} into ${n(s.chapters, 'chapter')}${kept ? ' · ' + kept : ''}</p>
        <p class="conv-note">Tables, formulas and unusual layouts may not come through perfectly. Your PDF is still here.</p>
        <div class="conv-row"><button class="btn primary" data-read>Read it</button><button class="btn" data-save>Save EPUB file</button><button class="btn" data-no>Done</button></div>`);
      box.querySelector('[data-read]').onclick = () => openResult(added.id);
      box.querySelector('[data-save]').onclick = () => save(res.title, res.epub);
      box.querySelector('[data-no]').onclick = close;
    } catch (err) {
      if (err.cancelled || me.cancelled) return;
      if (!err.userMessage) console.error(err);
      job = null;
      show(`<h2>${err.code === 'SCAN' ? 'This one is a scan' : 'Couldn’t make an EPUB'}</h2><p class="conv-note">${esc(err.userMessage || 'Something in this PDF couldn’t be read.')}</p><div class="conv-row"><button class="btn primary" data-no>OK</button></div>`);
      box.querySelector('[data-no]').onclick = close;
    }
  }

  return { start, pdfToEpub, save, saveBook, busy, close };
})();
