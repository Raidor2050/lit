// Lit: in-app updates, shown in Settings.
// - Windows app (Tauri): the Tauri updater downloads a signed installer from
//   the latest GitHub release, shows progress, and restarts into it.
// - Android app (Tauri): Android apps can't replace themselves, so Lit
//   reads the latest GitHub release and offers its APK to download and install.
// - Installed web app (PWA): the service worker fetches the new version and a
//   tap reloads into it.
// - Previews that can't do any of this say that they always run the newest code.
'use strict';

const Updates = (() => {
  const VERSION = '0.2.1';
  // Finished apps are published to a separate public repo, so the code repo can stay private.
  const REPO = 'Raidor2050/lectio-releases';
  const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
  const T = () => window.__TAURI__;
  const isAndroid = /Android/i.test(navigator.userAgent);
  const platform = () => T() ? (isAndroid ? 'android' : 'windows') : ('serviceWorker' in navigator && navigator.serviceWorker.controller ? 'pwa' : 'web');
  let state = { s: 'idle' }, box = null, pending = null;

  const newer = (a, b) => { // is version a newer than b?
    const pa = String(a).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
    return false;
  };

  async function check(quiet) {
    set({ s: 'checking' });
    const started = performance.now();
    let r;
    try {
      const p = platform();
      if (p === 'windows') {
        const upd = await T().updater.check();
        r = upd ? { s: 'available', version: upd.version, notes: upd.body || '', kind: 'install' } : { s: 'latest' };
        pending = upd;
      } else if (p === 'android') {
        const res = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } });
        if (!res.ok) throw new Error('release feed ' + res.status);
        const rel = await res.json();
        const apk = (rel.assets || []).find(a => /\.apk$/i.test(a.name));
        r = newer(rel.tag_name, VERSION) && apk
          ? { s: 'available', version: rel.tag_name.replace(/^v/, ''), notes: rel.body || '', kind: 'apk', url: apk.browser_download_url }
          : { s: 'latest' };
      } else if (p === 'pwa') {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
        r = reg && reg.waiting ? { s: 'available', version: 'new', notes: '', kind: 'reload' } : { s: 'latest' };
      } else {
        r = { s: 'web' };
      }
      Store.set('upd.last', Date.now());
    } catch (e) {
      console.warn('update check failed', e);
      r = { s: 'error' };
    }
    const wait = 700 - (performance.now() - started); // let the spinner read as a real check
    if (wait > 0) await sleep(wait);
    set(r);
    if (quiet && r.s === 'available') toast(`Lit ${r.version === 'new' ? 'has an update' : r.version + ' is ready'}. Open Settings to install it.`, 4200);
    return r;
  }

  async function install() {
    const p = platform();
    if (state.kind === 'install' && pending) {
      set({ ...state, s: 'downloading', pct: 0 });
      let total = 0, got = 0;
      try {
        await pending.downloadAndInstall(ev => {
          if (ev.event === 'Started') total = ev.data.contentLength || 0;
          if (ev.event === 'Progress') { got += ev.data.chunkLength; set({ ...state, pct: total ? got / total : 0 }); }
          if (ev.event === 'Finished') set({ ...state, s: 'restarting', pct: 1 });
        });
        await T().process.relaunch();
      } catch (e) { console.warn(e); set({ s: 'error' }); }
    } else if (state.kind === 'apk') {
      try { await T().opener.openUrl(state.url); } catch { location.href = state.url; }
      set({ ...state, s: 'handed' });
    } else if (state.kind === 'reload' && p === 'pwa') {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.waiting) {
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
        reg.waiting.postMessage('skipWaiting');
      } else location.reload();
    }
  }

  function set(s) { state = s; paint(); }

  const LABEL = { windows: 'Windows app', android: 'Android app', pwa: 'Installed web app', web: 'Web preview' };
  function html() {
    const auto = Store.get('upd.auto', true);
    return `<div class="row upd" id="upd">
      <label>Updates</label>
      <div class="upd-card">
        <div class="upd-top"><div><b>Lit ${VERSION}</b><small>${LABEL[platform()]}</small></div>
          <button class="btn upd-btn" id="updBtn"><i class="spin"></i><span>Check for updates</span></button></div>
        <div class="upd-msg" id="updMsg" aria-live="polite"></div>
        <div class="upd-bar"><i></i></div>
        <label class="tg"><input type="checkbox" id="tAutoUpd" ${auto ? 'checked' : ''}><span></span>Check automatically</label>
      </div></div>`;
  }
  function bind(root) {
    box = $('#upd', root);
    $('#updBtn', box).onclick = () => (state.s === 'available' ? install() : check(false));
    $('#tAutoUpd', box).onchange = e => Store.set('upd.auto', e.target.checked);
    paint();
  }
  function paint() {
    if (!box || !box.isConnected) return;
    const btn = $('#updBtn', box), msg = $('#updMsg', box);
    box.dataset.s = state.s;
    const say = {
      idle: '',
      checking: 'Checking for a newer version…',
      latest: 'You have the latest version.',
      web: 'This preview always runs the newest version, so there is nothing to install.',
      error: 'Couldn’t reach the update server. Check your connection and try again.',
      available: state.version === 'new' ? 'A new version is ready.' : `Version ${state.version} is ready.`,
      downloading: `Downloading version ${state.version}…`,
      restarting: 'Installing. Lit will restart in a moment.',
      handed: 'The installer is downloading. Open it to update Lit.',
    }[state.s] || '';
    msg.textContent = say;
    if (state.s === 'available' && state.notes) {
      const n = document.createElement('p'); n.className = 'notes'; n.textContent = state.notes.slice(0, 600); msg.appendChild(n);
    }
    $('span', btn).textContent = state.s === 'available'
      ? (state.kind === 'install' ? 'Install and restart' : state.kind === 'apk' ? 'Download update' : 'Reload to update')
      : ({ checking: 'Checking', downloading: 'Downloading', restarting: 'Restarting', handed: 'Downloading' }[state.s] || 'Check for updates');
    btn.classList.toggle('primary', state.s === 'available');
    btn.disabled = ['checking', 'downloading', 'restarting'].includes(state.s);
    $('.upd-bar i', box).style.transform = `scaleX(${state.pct || 0})`;
  }

  // a quiet check at start-up, at most once a day, in the native apps only
  function autoCheck() {
    if (!Store.get('upd.auto', true) || !T()) return;
    if (Date.now() - Store.get('upd.last', 0) < 864e5) return;
    setTimeout(() => check(true), 4000);
  }

  return { VERSION, html, bind, check, autoCheck };
})();
