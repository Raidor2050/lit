// Lit: start-up and the app shell. Four tabs (Library, Discover, Insights,
// Bookmarks) with a sliding nav pill, the app settings sheet, the Android back
// button, and the hooks that join the library, catalogue, insights and quiz.
'use strict';

const App = (() => {
  const TABS = ['library', 'discover', 'insights', 'marks'];
  let tab = 'library';
  const mounted = new Set();

  // ---------- tabs ----------
  function movePill() {
    const nav = $('#nav'), on = $(`#nav button[data-tab="${tab}"]`), pill = $('.nav-pill', nav);
    if (!on || !pill) return;
    const vertical = getComputedStyle(nav).flexDirection === 'column';
    pill.style.transform = vertical ? `translateY(${on.offsetTop}px)` : `translateX(${on.offsetLeft}px)`;
  }
  function mount(t) {
    if (mounted.has(t)) return;
    mounted.add(t);
    if (t === 'discover') Catalog.mount($('#cat-mount'));
    if (t === 'insights') Insights.mount($('#ins-mount'));
  }
  function go(next, opts = {}) {
    if (!TABS.includes(next)) return;
    mount(next);
    if (next === tab) { if (opts.top) $('#' + next).scrollTo({ top: 0, behavior: Settings.reduce() ? 'auto' : 'smooth' }); return; }
    const from = $('#' + tab), to = $('#' + next);
    const dir = TABS.indexOf(next) > TABS.indexOf(tab) ? 1 : -1;
    tab = next;
    $$('#nav button').forEach(b => { const on = b.dataset.tab === next; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
    movePill();
    from.classList.remove('on'); to.classList.add('on');
    if (!Settings.reduce()) {
      from.animate([{ visibility: 'visible', opacity: 1, transform: 'none' }, { visibility: 'visible', opacity: 0, transform: `translateX(${-dir * 16}px)` }], { duration: 160, easing: EASE.exit });
      springAnim(to, [{ opacity: 0, transform: `translateX(${dir * 22}px)` }, { opacity: 1, transform: 'none' }], 'std', { delay: 60, fill: 'backwards' });
    }
    if (next === 'discover') syncQuiz();
    if (next === 'marks') Bookmarks.render(true);
    haptic('tick');
  }
  function pulseTab(t) {
    const b = $(`#nav button[data-tab="${t}"]`); if (!b || Settings.reduce()) return;
    b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
    setTimeout(() => b.classList.remove('pulse'), 800);
  }
  // While a book is open, the tabs underneath stop painting
  function dim(on) { $('.screens').style.visibility = on ? 'hidden' : ''; }

  // ---------- quiz banner ----------
  let quizSig = null;
  function syncQuiz() {
    const s = Quiz.interests();
    const sig = JSON.stringify(s || null);
    const topics = s && Array.isArray(s.topics) ? s.topics : [];
    $('#qbSub').textContent = topics.length ? `Picked for you: ${topics.slice(0, 3).join(', ')}. Take it again any time.` : 'Answer six quick questions and get picks made for you.';
    $('#quizBanner b').textContent = topics.length ? 'Your reading quiz' : 'What should I read next?';
    if (quizSig !== null && sig !== quizSig) Catalog.refreshRows();
    quizSig = sig;
  }
  function openQuiz() {
    haptic('light');
    Quiz.open();
    const t = setInterval(() => { if (!Quiz.isOpen()) { clearInterval(t); syncQuiz(); } }, 600);
  }

  // A book picked in Insights or the quiz: open it from the free library when it's there,
  // otherwise say how to add your own copy.
  async function findBook(info) {
    if (!info) return;
    const id = +info.gutenbergId;
    if (id > 0) {
      if (Library.hasSource('gutenberg:' + id)) return Library.openSource('gutenberg:' + id);
      if (tab !== 'discover') cameFrom = tab;
      go('discover');
      const ok = await Catalog.openBookById(id);
      if (!ok) toast(!Net.native() ? 'Free downloads work in the Lit app for Android and Windows.' : navigator.onLine === false ? 'You’re offline. Connect to get this free book.' : 'The free library couldn’t be reached just now. Try again in a moment.', 3600);
      return;
    }
    toast(`“${info.title}” isn’t in the free libraries. If you have your own copy, add it to your shelf.`, 6000, { label: 'Add file', fn: () => Library.importClick() });
  }

  // ---------- app settings ----------
  function seg(id, opts, val) {
    return `<div class="seg" id="${id}"><i class="ind"></i>${opts.map(([v, n]) => `<button data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  }
  function moveInd(g) {
    const on = $('.on', g), ind = $('.ind', g); if (!on || !ind) return;
    ind.style.width = on.offsetWidth + 'px'; ind.style.transform = `translateX(${on.offsetLeft}px)`;
  }
  function openSettings() {
    const v = Settings.v, body = $('#appsheet-body');
    body.innerHTML = `
      <div class="as-row"><label>App colour</label>${seg('asChrome', [['dark', 'Dark'], ['black', 'Black'], ['ink', 'Ink on paper']], v.chrome)}<p class="hint">Ink on paper draws Lit like a notebook. Black saves battery on OLED screens.</p></div>
      <div class="as-row"><label>Motion</label>${seg('asMotion', [['full', 'Full'], ['calm', 'Reduced']], v.reduce ? 'calm' : 'full')}<p class="hint">Reduced swaps page curls and flights for quick fades.</p></div>
      <div class="as-row"><label>Vibration</label>${seg('asHap', [['off', 'Off'], ['subtle', 'Subtle'], ['full', 'Full']], v.haptics)}</div>
      ${A11y.html()}
      ${Updates.html().replace('class="row upd"', 'class="as-row upd"')}
      <p class="as-about">Lit ${esc(Updates.VERSION)}. Free books come from Project Gutenberg, Standard Ebooks, Wikisource, the Internet Archive and OpenStax. Books you add stay on this device. Fonts: Literata, Figtree, Fraunces, EB Garamond and Atkinson Hyperlegible (SIL Open Font License).</p>`;
    Updates.bind(body);
    A11y.bind(body);
    const bindSeg = (id, fn) => { const g = $('#' + id, body); g.onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('button', g).forEach(x => x.classList.toggle('on', x === b)); moveInd(g); haptic('tick'); fn(b.dataset.v, e); }; };
    bindSeg('asChrome', (x, e) => setChrome(x, e.clientX, e.clientY));
    bindSeg('asMotion', x => { Settings.v.reduce = x === 'calm'; Settings.save(); document.documentElement.classList.toggle('calm', Settings.reduce()); });
    bindSeg('asHap', x => { Settings.v.haptics = x; Settings.save(); haptic('confirm'); });
    MSheet.show($('#appsheet'));
    requestAnimationFrame(() => $$('.seg', body).forEach(moveInd));
  }

  // ---------- back: Android's button, the mouse's, Alt+Left ----------
  let cameFrom = null; // the tab Lit left on its own, to return to
  // Close or step back one thing, topmost first. False when there is nothing left.
  function handleBack() {
    if (Convert.busy()) { Convert.close(); return true; }
    const done = $('.finish button'); if (done) { done.click(); return true; }
    const menu = $('.menu'); if (menu) { menu.remove(); return true; }
    if (MSheet.isOpen()) { MSheet.close(); return true; }
    if (Quiz.isOpen()) { if (!Quiz.back()) Quiz.close(); return true; }
    if (Catalog.close()) return true;
    if (Insights.isOpen()) { Insights.close(); return true; }
    if (Reader.isOpen()) { Reader.back(); return true; }
    if (tab === 'discover' && Catalog.back()) return true;
    if (tab === 'insights' && Insights.back()) return true;
    if (tab !== 'library') { go((tab === 'discover' && cameFrom) || 'library'); cameFrom = null; return true; }
    return false;
  }
  // Android's back button asks here (MainActivity.kt). On the Library with nothing
  // open, a second press within a moment lets Lit step into the background.
  let leaveAt = 0;
  function androidBack() {
    try { if (handleBack()) { leaveAt = 0; return true; } } catch (e) { console.error(e); return true; }
    if (Date.now() - leaveAt < 2500) { leaveAt = 0; return false; }
    leaveAt = Date.now(); toast('Press back again to leave Lit', 2400);
    return true;
  }
  function bindBack() {
    window.litBack = androidBack;
    if (window.__TAURI__) {
      // The apps keep no web history: Android's web view skips entries added without a tap.
      addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); handleBack(); } }, true);
      addEventListener('keydown', e => { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); handleBack(); } }, true);
      return;
    }
    history.replaceState({ lectio: 'root' }, '');
    history.pushState({ lectio: 'top' }, '');
    addEventListener('popstate', () => {
      if (handleBack()) history.pushState({ lectio: 'top' }, '');
    });
  }

  // the start-up candle stays long enough to be seen lighting, then fades
  const bootAt = performance.now();
  function hideBoot() {
    const b = $('#boot'); if (!b) return;
    const hold = Store.get('seen') ? 260 : 900; Store.set('seen', 1);
    const wait = Settings.reduce() ? 0 : Math.max(0, hold - (performance.now() - bootAt));
    setTimeout(() => { b.classList.add('done'); setTimeout(() => b.remove(), 450); }, wait);
  }

  function init() {
    applyTheme();
    document.documentElement.classList.toggle('calm', Settings.reduce());
    for (const n of $$('[data-icon]')) n.insertAdjacentHTML('afterbegin', icon(n.dataset.icon));
    const h = new Date().getHours();
    $('#greet').textContent = h < 5 ? 'Reading late tonight' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';

    $$('#nav button').forEach(b => b.onclick = () => { cameFrom = null; go(b.dataset.tab, { top: true }); });
    $$('[data-open-settings]').forEach(b => b.onclick = openSettings);
    MSheet.drag($('#appsheet'));
    $('#quizBanner').onclick = openQuiz;
    addEventListener('resize', () => requestAnimationFrame(movePill));
    requestAnimationFrame(movePill);
    document.fonts && document.fonts.ready.then(movePill);

    Catalog.onDownloaded = async (buf, info) => {
      await Library.addBuffer(buf, { name: (info.title || 'book').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80) + '.' + (info.ext || 'epub'), title: info.title, sourceId: info.sourceId, offerOpen: true });
    };
    Catalog.isOnShelf = id => Library.hasSource('gutenberg:' + id);
    Catalog.onOpen = sid => Library.openSource(sid);
    Insights.onFindBook = findBook;
    Quiz.onGetFree = findBook;

    Reader.init();
    Bookmarks.onOpen = (bookId, m) => {
      if (Reader.isOpen() && Reader.bookId() === bookId) return Reader.goToMark(m);
      Library.openBook(bookId, null, m);
    };
    bindBack();
    Updates.autoCheck();
    A11y.init();
    Importer.init();
    Library.init()
      .then(() => Bookmarks.init({ libLookup: Library.lookup }))
      .catch(err => { console.error(err); toast('The library could not load'); })
      .finally(hideBoot);
    // tap the wordmark and the flame flares
    $('#library .word').onclick = e => { const w = e.currentTarget; w.classList.remove('flare'); void w.offsetWidth; w.classList.add('flare'); haptic('light'); };
    syncQuiz();

    // installable app when served over https (not inside sandboxed previews)
    if ('serviceWorker' in navigator && location.protocol === 'https:' && !/claude|artifact/.test(location.hostname)) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  return { init, go, pulseTab, dim, pushBack() {}, popBack() {}, tab: () => tab };
})();
App.init();
