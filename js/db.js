'use strict';
/* ============================================================
   DB: archivio nel browser (IndexedDB) + salvataggio automatico
   su un file a scelta (File System Access API, Chrome/Edge).
   ============================================================ */
const DB = (() => {
  const NAME = 'cineteca', STORE = 'kv';
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function run(mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => res(req && 'result' in req ? req.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  const get = k => run('readonly', s => s.get(k));
  const set = (k, v) => run('readwrite', s => s.put(v, k));
  const del = k => run('readwrite', s => s.delete(k));
  const keys = () => run('readonly', s => s.getAllKeys());
  async function setMany(entries) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, 'readwrite');
      const s = t.objectStore(STORE);
      for (const [k, v] of entries) s.put(v, k);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    });
  }
  async function getPrefix(prefix) {
    const db = await open();
    return new Promise((res, rej) => {
      const out = {};
      const t = db.transaction(STORE, 'readonly');
      const range = IDBKeyRange.bound(prefix, prefix + '￿');
      const r = t.objectStore(STORE).openCursor(range);
      r.onsuccess = () => {
        const c = r.result;
        if (c) { out[c.key.slice(prefix.length)] = c.value; c.continue(); }
      };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  }
  async function clear() { await run('readwrite', s => s.clear()); }

  /* ---------- risposte salvate (schede di attori, saghe, dove guardarlo…): in memoria e nel browser.
     Fresche per ttl millisecondi; senza rete si usa l'ultima risposta salvata. */
  const mem = new Map();
  const peek = key => mem.get(key)?.v;
  async function cached(key, ttl, fetcher) {
    let hit = mem.get(key);
    if (!hit) { try { hit = await get('c:' + key); } catch (e) { hit = null; } if (hit) mem.set(key, hit); }
    if (hit && Date.now() - hit.at < ttl) return hit.v;
    try {
      const v = await fetcher();
      if (v == null) return hit ? hit.v : null;
      const rec = { at: Date.now(), v };
      mem.set(key, rec);
      set('c:' + key, rec).catch(() => {});
      return v;
    } catch (e) {
      if (hit) return hit.v;
      throw e;
    }
  }

  /* ---------- file di salvataggio automatico */
  const File = {
    // aperta come file (file://) Chrome non riesce a memorizzare il file collegato («Failed to write blobs»)
    supported: typeof window.showSaveFilePicker === 'function' && location.protocol !== 'file:',
    handle: null,
    state: 'none', // none | ok | perm | error | unsupported
    name: '',
    lastWrite: null,
    async init() {
      if (!this.supported) { this.state = 'unsupported'; return; }
      try {
        this.handle = await get('fileHandle');
        if (!this.handle) { this.state = 'none'; return; }
        this.name = this.handle.name;
        // se il browser non risponde, non bloccare l'avvio: si riattiva con un clic
        const p = await Promise.race([this.handle.queryPermission({ mode: 'readwrite' }), new Promise(r => setTimeout(() => r('prompt'), 2500))]);
        this.state = p === 'granted' ? 'ok' : 'perm';
      } catch (e) { this.state = 'none'; }
    },
    async link() {
      const h = await window.showSaveFilePicker({
        suggestedName: 'cineteca-backup.json',
        types: [{ description: 'Backup Cineteca', accept: { 'application/json': ['.json'] } }],
      });
      this.handle = h; this.name = h.name;
      await set('fileHandle', h);
      this.state = 'ok';
    },
    async regrant() {
      if (!this.handle) return false;
      const p = await this.handle.requestPermission({ mode: 'readwrite' });
      this.state = p === 'granted' ? 'ok' : 'perm';
      return this.state === 'ok';
    },
    async unlink() {
      this.handle = null; this.name = ''; this.state = 'none';
      await del('fileHandle');
    },
    async write(text) {
      if (!this.handle || this.state !== 'ok') return false;
      try {
        const w = await this.handle.createWritable();
        await w.write(text);
        await w.close();
        this.lastWrite = new Date();
        return true;
      } catch (e) {
        console.warn('Salvataggio su file non riuscito', e);
        this.state = 'error';
        return false;
      }
    },
  };

  /** toglie le risposte salvate non usate da tempo, così l'archivio non cresce all'infinito */
  async function pruneCache(days = 90) {
    const db = await open(), limit = Date.now() - days * 864e5;
    return new Promise(res => {
      let n = 0;
      const t = db.transaction(STORE, 'readwrite');
      const r = t.objectStore(STORE).openCursor(IDBKeyRange.bound('c:', 'c:\uffff'));
      r.onsuccess = () => {
        const c = r.result;
        if (!c) return;
        if (!c.value?.at || c.value.at < limit) { c.delete(); n++; }
        c.continue();
      };
      t.oncomplete = () => res(n);
      t.onerror = t.onabort = () => res(n);
    });
  }
  return { open, get, set, del, keys, setMany, getPrefix, clear, File, cached, peek, pruneCache };
})();
