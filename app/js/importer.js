// Lit — adding books, one or hundreds: files, a whole folder, a zip, or Google
// Drive links (a file, a Google Doc, or a folder shared as "Anyone with the
// link"). One queue, one progress list, and it keeps going if you close it.
'use strict';

const Importer = (() => {
  const HOSTS = ['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'];
  const MAX_FILES = 500, MAX_DEPTH = 4;
  let sheet, list, head, sub, bar, stopBtn, job = null;

  const isZip = name => /\.zip$/i.test(name) && !/\.fb2\.zip$/i.test(name);
  const fail = msg => Object.assign(new Error(msg), { userMessage: msg });

  // ---------- Google Drive ----------
  function parseLink(text) {
    let u;
    try { u = new URL(/^https?:/i.test(text) ? text : 'https://' + text); } catch { return null; }
    if (!HOSTS.includes(u.hostname)) return null;
    const rk = u.searchParams.get('resourcekey') || '';
    let m;
    if ((m = u.pathname.match(/\/folders\/([\w-]{10,})/))) return { kind: 'folder', id: m[1], rk };
    if (u.hostname === 'docs.google.com' && (m = u.pathname.match(/\/document\/d\/([\w-]{10,})/))) return { kind: 'doc', id: m[1], rk };
    if ((m = u.pathname.match(/\/file\/d\/([\w-]{10,})/))) return { kind: 'file', id: m[1], rk };
    const id = u.searchParams.get('id') || '';
    if (!/^[\w-]{10,}$/.test(id)) return null;
    return { kind: /folderview/.test(u.pathname) ? 'folder' : 'file', id, rk };
  }
  const keyed = (url, rk) => rk ? url + '&resourcekey=' + encodeURIComponent(rk) : url;

  // The public folder listing. Parsed with DOMParser, which runs no scripts and loads nothing.
  async function listFolder(id, rk, depth, seen, out) {
    if (seen.has(id) || depth > MAX_DEPTH) return;
    seen.add(id);
    let html;
    try { html = await Net.fetchText(keyed(`https://drive.google.com/embeddedfolderview?id=${id}`, rk)); }
    catch (e) {
      if ([401, 403, 404].includes(e.status)) throw fail('This folder isn’t shared. In Drive, set it to “Anyone with the link”, or pick the files with “Files on this device”.');
      throw fail('Couldn’t reach Google Drive. Check your connection and try again.');
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const entry of doc.querySelectorAll('.flip-entry')) {
      if (out.length >= MAX_FILES) return;
      const eid = entry.id.replace(/^entry-/, ''), name = entry.querySelector('.flip-entry-title')?.textContent.trim() || eid;
      const link = parseLink(entry.querySelector('a[href]')?.getAttribute('href') || '');
      if (link?.kind === 'folder') await listFolder(link.id, link.rk, depth + 1, seen, out);
      // a link we don't recognise is a sheet, slides or a form: listed, then skipped
      else out.push(link ? driveItem(link, name) : { name, known: true, get: async () => { throw fail('Not a book'); }, other: true });
    }
  }

  function headerName(h) {
    const cd = h?.get?.('content-disposition') || '';
    const star = cd.match(/filename\*=UTF-8''([^;]+)/i);
    if (star) { try { return decodeURIComponent(star[1]); } catch {} }
    const plain = cd.match(/filename="?([^";]+)"?/i);
    if (!plain) return '';
    // headers arrive byte per character; put UTF-8 names back together
    try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(plain[1], c => c.charCodeAt(0))); } catch { return plain[1]; }
  }

  function driveItem(link, name) {
    const doc = link.kind === 'doc';
    return {
      name: name || (doc ? 'Google Doc' : 'Drive file'),
      known: !!name, // the listing told us the name, so unreadable formats are skipped before downloading
      sniff: doc, // a Google Doc called "notes.docx" still exports as EPUB
      sourceId: 'drive:' + link.id,
      async get(progress) {
        const url = doc ? `https://docs.google.com/document/d/${link.id}/export?format=epub`
          : `https://drive.usercontent.google.com/download?id=${link.id}&export=download&confirm=t`;
        let real = '', page = false, buf;
        try {
          buf = await Net.fetchBytes(keyed(url, link.rk), progress, h => {
            real = headerName(h);
            page = !h?.get?.('content-disposition') && /text\/html/i.test(h?.get?.('content-type') || '');
          });
        } catch (e) {
          if ([401, 403, 404].includes(e.status)) throw fail('Not shared: set it to “Anyone with the link”');
          throw fail('Download failed');
        }
        if (page) throw fail('Google didn’t hand it over (private, or its download limit is reached)');
        let file = real || this.name;
        if (doc && !/\.epub$/i.test(file)) file += '.epub';
        return { buf, name: file };
      },
    };
  }

  // ---------- the queue ----------
  // sniff: a zip that holds no book files may still be a comic, so look inside rather than at its name
  const fileItem = f => ({ name: f.name, known: true, sniff: isZip(f.name), get: async () => ({ buf: await f.arrayBuffer(), name: f.name }) });

  // A zip of books (Drive's "Download all" makes one) becomes those books. A zip that
  // is itself a book (an EPUB, a comic, one FB2) stays whole: returns null.
  async function booksInside(buf, name) {
    try {
      const zip = await Zip.open(buf);
      const names = [...zip.entries.keys()].filter(n => !/(^|\/)(\.|__MACOSX)/.test(n) && !n.endsWith('/'));
      const kind = await Formats.detect(buf, name);
      if (kind === 'epub' || kind === 'cbz' || (kind === 'fb2zip' && names.filter(n => /\.fb2$/i.test(n)).length < 2)) return null;
      const books = names.filter(n => Formats.isSupportedName(n));
      return books.length ? books.map(n => ({
        name: n.split('/').pop(), known: true,
        get: async () => ({ buf: (await zip.bytes(n)).slice().buffer, name: n.split('/').pop() }),
      })) : null;
    } catch { return null; }
  }

  async function files(fs) {
    fs = [...fs].filter(f => !f.name.startsWith('.'));
    if (!fs.length) return;
    // a chosen folder is full of other things too: take the books only
    if (fs.some(f => f.webkitRelativePath)) fs = fs.filter(f => Formats.isSupportedName(f.name) || isZip(f.name));
    if (!fs.length) return toast('No books Lit can read in that folder', 3600);
    const items = fs.map(fileItem);
    MSheet.close();
    // one book keeps the landing animation; more get the list
    enqueue(items, items.length > 1);
  }

  async function links(text, note) {
    const found = text.split(/[\s,]+/).filter(Boolean).map(parseLink).filter(Boolean);
    if (!found.length) return note('That isn’t a Google Drive link. Copy it with “Share → Copy link”.');
    note('Looking in Drive…');
    const items = [], seen = new Set();
    try {
      for (const l of found) {
        if (l.kind === 'folder') await listFolder(l.id, l.rk, 0, seen, items);
        else items.push(driveItem(l, ''));
      }
    } catch (e) { console.error(e); return note(e.userMessage || 'Couldn’t read that link.'); }
    if (!items.length) return note('There’s nothing in that folder.');
    note('');
    MSheet.close();
    enqueue(items, true);
  }

  function enqueue(items, showList) {
    const fresh = !job;
    if (fresh) { job = { items: [], at: 0, added: 0, had: 0, skipped: 0, failed: 0, stop: false }; list.textContent = ''; }
    if (job.stop) { drop(job, job.at + 1); job.stop = false; } // added again after Stop
    for (const it of items) { it.row = row(it.name); job.items.push(it); }
    if (showList) MSheet.show(sheet);
    if (fresh) run(job);
    paint();
  }

  function row(name) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="imp-name"></span><span class="imp-state">Waiting</span>';
    li.firstChild.textContent = name;
    list.appendChild(li);
    return li;
  }
  const state = (it, text, cls) => { it.row.lastChild.textContent = text; it.row.className = cls || ''; };
  const drop = (j, from) => { for (const it of j.items.splice(from)) state(it, 'Stopped'); };

  async function one(it, j, alone) {
    if (it.sourceId && Library.hasSource(it.sourceId)) { j.had++; return state(it, 'On your shelf', 'had'); }
    if (it.known && !it.sniff && !it.sourceId && !Formats.isSupportedName(it.name)) {
      j.skipped++; if (alone) toast(`“${it.name}” isn’t a format Lit reads yet`, 4200); return state(it, 'Not a book format', 'bad');
    }
    // Drive listings name Google Docs without an extension, so only skip what clearly isn't a book
    if (it.other) { j.skipped++; return state(it, 'Not a book format', 'bad'); }
    if (it.sourceId && it.known && !it.sniff && /\.(jpe?g|png|gif|webp|mp[34]|wav|m4a|mov|avi|mkv|exe|apk|pptx?|xlsx?|docx?|rar|7z)$/i.test(it.name)) { j.skipped++; return state(it, 'Not a book format', 'bad'); }
    state(it, 'Adding…', 'now');
    it.row.scrollIntoView?.({ block: 'nearest' });
    try {
      const { buf, name } = await it.get((f, got) => state(it, f >= 0 ? Math.round(f * 100) + '%' : (got / 1048576).toFixed(1) + ' MB', 'now'));
      const inside = isZip(name) && await booksInside(buf, name);
      if (inside) {
        for (const x of inside) { x.row = row(x.name); j.items.push(x); }
        MSheet.show(sheet);
        return state(it, `${inside.length} inside`, 'ok');
      }
      if (!it.sniff && !isZip(name) && !Formats.isSupportedName(name)) { j.skipped++; return state(it, 'Not a book format', 'bad'); }
      it.row.firstChild.textContent = name;
      const before = Library.count();
      await Library.addBuffer(buf, { name, sourceId: it.sourceId, quiet: !alone, bulk: !alone });
      if (Library.count() > before) { j.added++; state(it, 'Added', 'ok'); } else { j.had++; state(it, 'On your shelf', 'had'); }
    } catch (e) {
      console.error(e); j.failed++;
      const why = e.userMessage || 'Couldn’t be opened as a book';
      state(it, why, 'bad');
      if (alone) toast(why, 4200);
    }
  }

  async function run(j) {
    stopBtn.textContent = 'Stop';
    stopBtn.hidden = false;
    while (j.at < j.items.length && !j.stop) {
      await one(j.items[j.at], j, j.items.length === 1);
      j.at++; paint();
      if (j.added && j.at % 4 === 0) Library.refresh();
      await sleep(30);
    }
    const done = j.at, total = j.items.length;
    if (j.stop) drop(j, j.at);
    Library.refresh();
    const many = total > 1;
    job = null;
    stopBtn.hidden = true;
    bar.style.transform = `scaleX(${done / total})`;
    head.textContent = j.stop ? 'Stopped' : 'All done';
    sub.textContent = summary(j);
    if (many) { toast(summary(j), 4200); haptic('confirm'); }
  }
  const summary = j => [`${j.added} ${j.added === 1 ? 'book' : 'books'} added`, j.had && `${j.had} already there`, j.skipped && `${j.skipped} skipped`, j.failed && `${j.failed} failed`].filter(Boolean).join(' · ');

  function paint() {
    if (!job) return;
    head.textContent = `Adding ${Math.min(job.at + 1, job.items.length)} of ${job.items.length}`;
    sub.textContent = job.at ? summary(job) : 'You can close this and keep reading.';
    bar.style.transform = `scaleX(${job.at / job.items.length})`;
  }

  // ---------- the sheets ----------
  function open() {
    if (job) return MSheet.show(sheet);
    MSheet.show($('#addsheet'));
  }

  function init() {
    const add = $('#addsheet'), file = $('#file'), folder = $('#folder'), link = $('#add-link'), msg = $('#add-msg');
    sheet = $('#importsheet');
    list = $('#imp-list'); head = $('#imp-h'); sub = $('#imp-sub'); bar = $('#imp-bar'); stopBtn = $('#imp-stop');
    MSheet.drag(add); MSheet.drag(sheet);
    const android = /Android/i.test(navigator.userAgent);
    // Android's file picker greys out types it doesn't know, so only filter on desktop
    if (!android) file.accept = Formats.accept;
    $('#add-folder').hidden = android || !('webkitdirectory' in folder);
    $('#add-hint').textContent = android
      ? 'Your Google Drive is in the file picker too. Press and hold one book to select many.'
      : 'Select many at once, a whole folder, or a zip downloaded from Drive.';
    const native = Net.native();
    $('#add-drive').hidden = !native;
    $('#add-web').hidden = native;
    $('#add-files').onclick = () => { haptic('tick'); file.click(); };
    $('#add-folder').onclick = () => { haptic('tick'); folder.click(); };
    for (const input of [file, folder]) input.onchange = () => { const fs = [...input.files]; input.value = ''; files(fs); };
    let busy = false;
    $('#add-go').onclick = async () => {
      if (busy) return;
      busy = true; haptic('tick');
      await links(link.value.trim(), t => { msg.textContent = t; });
      if (!msg.textContent) link.value = '';
      busy = false;
    };
    stopBtn.onclick = () => { if (job) { job.stop = true; stopBtn.textContent = 'Stopping…'; } };
    $('#imp-hide').onclick = () => MSheet.hide(sheet);
  }

  return { init, open, files, parseLink, busy: () => !!job };
})();
