// Lit: persistence. Small things (settings, positions, highlights) live in
// localStorage; imported book files live in IndexedDB. Every call is guarded
// so the app still works when storage is unavailable.
'use strict';

const Store = (() => {
  const P = 'lectio.';
  const get = (k, d) => { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch {} };
  const del = k => { try { localStorage.removeItem(P + k); } catch {} };

  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('lectio', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
    return dbp;
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction('files', mode);
      const req = fn(t.objectStore('files'));
      t.oncomplete = () => res(req?.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Storage aborted')); // a full disk only aborts
    });
  }

  return {
    get, set, del,
    putFile: (id, buf) => tx('readwrite', s => s.put(buf, id)).catch(() => null),
    // for the book itself: the caller has to know if it wasn't kept
    keepFile: (id, buf) => tx('readwrite', s => s.put(buf, id)).catch(e => { throw Object.assign(new Error('not saved'), { userMessage: e?.name === 'QuotaExceededError' ? 'Not enough space on this device' : 'Couldn’t save it on this device' }); }),
    getFile: id => tx('readonly', s => s.get(id)).catch(() => null),
    delFile: id => tx('readwrite', s => s.delete(id)).catch(() => null),
  };
})();
