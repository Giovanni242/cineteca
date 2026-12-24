'use strict';
/* ============================================================
   Sync: sincronizzazione automatica tra dispositivi.
   I dati (film, serie, episodi visti, voti, liste) stanno in un file
   cineteca.json dentro un archivio PRIVATO su GitHub dell'utente,
   letto e scritto con una chiave (fine-grained token) che può usare
   solo quell'archivio. Nessun server nostro: il browser parla con GitHub.

   Unione delle modifiche a tre vie: «base» è l'ultima versione
   sincronizzata; quello che è cambiato solo da una parte vince,
   se cambia da tutte e due le parti si uniscono (episodi, visioni,
   liste) e per il resto vince la modifica più recente.
   ============================================================ */
const Sync = (() => {
  const GH = 'https://api.github.com';
  const FILE = 'cineteca.json';
  const LSK = 'cineteca.sync';
  const ONLINE = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : 'https://giovanni242.github.io/cineteca/';
  const REPO_NAME = 'cineteca-dati';
  const NEW_REPO_URL = `https://github.com/new?name=${REPO_NAME}&visibility=private&description=${encodeURIComponent('Dati della Cineteca (privato)')}`;
  const NEW_TOKEN_URL = `https://github.com/settings/personal-access-tokens/new?name=Cineteca&description=${encodeURIComponent('Sincronizzazione della Cineteca tra telefono e computer')}&expires_in=none&contents=write`;

  let cfg = readCfg();
  const state = { busy: false, at: null, error: null, pulled: 0 };
  const subs = new Set();
  const notify = () => subs.forEach(f => { try { f(state); } catch (e) { console.warn(e); } });

  function readCfg() {
    try {
      const c = JSON.parse(localStorage.getItem(LSK) || 'null');
      return c && c.token && c.owner && c.repo ? c : null;
    } catch (e) { return null; }
  }
  function writeCfg(c) {
    cfg = c;
    try { if (c) localStorage.setItem(LSK, JSON.stringify(c)); else localStorage.removeItem(LSK); } catch (e) { /* */ }
  }

  /* ---------------------------------------------------------- errori comprensibili */
  class SyncError extends Error { constructor(kind, msg, status) { super(msg); this.kind = kind; this.status = status; } }
  const MSG = {
    offline: 'Senza connessione: sincronizzo appena torna la rete.',
    auth: 'La chiave di GitHub non è valida o è scaduta: creane una nuova e incollala qui.',
    perm: 'La chiave non può scrivere nell\'archivio: quando la crei, in «Contents» scegli «Read and write».',
    missing: 'Non trovo l\'archivio. Quando crei la chiave, in «Repository access» scegli «Only select repositories» e poi l\'archivio cineteca-dati.',
    public: 'L\'archivio è pubblico: per proteggere i tuoi dati deve essere privato. Rendilo privato su GitHub (Settings, in fondo alla pagina).',
    rate: 'GitHub chiede di aspettare qualche minuto: riprovo da solo.',
    bad: 'Il file nell\'archivio non sembra della Cineteca.',
    conflict: 'Le modifiche arrivavano da due parti nello stesso momento: riprovo tra poco.',
    other: 'GitHub non ha risposto come previsto: riprovo tra poco.',
  };
  const fail = (kind, status) => new SyncError(kind, MSG[kind] + (kind === 'other' && status ? ` (codice ${status})` : ''), status);
  async function httpFail(r) {
    if (r.status === 401) return fail('auth', 401);
    if (r.status === 403 || r.status === 429) {
      const left = r.headers.get('x-ratelimit-remaining');
      let msg = '';
      try { msg = (await r.clone().json()).message || ''; } catch (e) { /* */ }
      if (left === '0' || /rate limit/i.test(msg) || r.status === 429) return fail('rate', r.status);
      return fail('perm', r.status);
    }
    if (r.status === 404) return fail('missing', 404);
    return fail('other', r.status);
  }

  /* ---------------------------------------------------------- GitHub */
  async function gh(path, { method = 'GET', body, raw = false, token = cfg?.token } = {}) {
    let r;
    try {
      r = await fetch(GH + path, {
        method, cache: 'no-store',
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) { throw fail('offline'); }
    return r;
  }
  const repoPath = () => `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
  function toB64(str) {
    const b = new TextEncoder().encode(str);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }

  /** sha del file nell'archivio (null se non c'è ancora) */
  async function remoteSha() {
    const r = await gh(`${repoPath()}/contents/`);
    if (r.status === 404) { // archivio vuoto (appena creato) o inesistente
      const rr = await gh(repoPath());
      if (rr.ok) return null;
      throw await httpFail(rr);
    }
    if (!r.ok) throw await httpFail(r);
    const list = await r.json();
    return (Array.isArray(list) ? list : []).find(x => x.name === FILE && x.type === 'file')?.sha || null;
  }
  async function readRemote(sha) {
    const r = await gh(`${repoPath()}/git/blobs/${sha}`, { raw: true });
    if (!r.ok) throw await httpFail(r);
    let d;
    try { d = JSON.parse(await r.text()); } catch (e) { throw fail('bad'); }
    if (!d || d.app !== 'cineteca-sync' || !Array.isArray(d.movies) || !Array.isArray(d.shows)) throw fail('bad');
    return d;
  }
  const device = () => /android/i.test(navigator.userAgent) ? 'telefono Android' : /iphone|ipad/i.test(navigator.userAgent) ? 'iPhone' : 'computer';
  async function writeRemote(data, sha) {
    const r = await gh(`${repoPath()}/contents/${FILE}`, {
      method: 'PUT',
      body: { message: `Cineteca: modifiche dal ${device()}`, content: toB64(JSON.stringify(data)), ...(sha ? { sha } : {}) },
    });
    if (r.status === 409 || r.status === 422) throw fail('conflict', r.status);
    if (!r.ok) throw await httpFail(r);
    return (await r.json()).content.sha;
  }

  /* ---------------------------------------------------------- unione a tre vie */
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  function eq(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!eq(a[i], b[i])) return false;
      return true;
    }
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !eq(a[k], b[k])) return false;
    return true;
  }
  /** b = base comune (undefined se non c'è), l = qui, r = dall'archivio; newer: 'l' o 'r' */
  function merge3(b, l, r, newer) {
    if (eq(l, r)) return l;
    if (eq(b, l)) return r;       // cambiato solo nell'archivio (anche: aggiunto o tolto)
    if (eq(b, r)) return l;       // cambiato solo qui
    if (l === undefined) return r; // tolto qui ma cambiato di là: lo tengo
    if (r === undefined) return l;
    if (isObj(l) && isObj(r)) {
      const bb = isObj(b) ? b : undefined, out = {};
      for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
        const v = merge3(bb?.[k], l[k], r[k], newer);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (Array.isArray(l) && Array.isArray(r)) return mergeArr(Array.isArray(b) ? b : undefined, l, r, newer);
    return newer === 'r' ? r : l;
  }
  const keyed = a => a.length > 0 && a.every(x => isObj(x) && x.id != null);
  const prim = a => a.every(x => x === null || typeof x !== 'object');
  function mergeArr(b, l, r, newer) {
    if ((keyed(l) || keyed(r)) && (keyed(l) || !l.length) && (keyed(r) || !r.length)) return mergeKeyed(b, l, r, newer);
    if (prim(l) && prim(r) && (!b || prim(b))) {
      // come insiemi con ripetizioni (una visione due volte resta due volte)
      const cnt = a => { const m = new Map(); for (const x of a || []) m.set(x, (m.get(x) || 0) + 1); return m; };
      const B = cnt(b), Lc = cnt(l), R = cnt(r), want = new Map(), got = new Map();
      for (const x of new Set([...l, ...r])) {
        const nl = Lc.get(x) || 0, nr = R.get(x) || 0;
        want.set(x, b ? Math.max(0, nl + nr - (B.get(x) || 0)) : Math.max(nl, nr));
      }
      let out = [];
      for (const x of [...l, ...r]) if ((got.get(x) || 0) < want.get(x)) { out.push(x); got.set(x, (got.get(x) || 0) + 1); }
      const noDup = a => new Set(a).size === a.length;
      if (noDup(l) && noDup(r)) out = [...new Set(out)];
      const sorted = a => a.every((x, i) => !i || String(a[i - 1]) <= String(x));
      if ((l.length > 1 || r.length > 1) && sorted(l) && sorted(r)) out.sort((x, y) => String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0);
      return out;
    }
    return newer === 'r' ? r : l;
  }
  function mergeKeyed(b, l, r, newer) {
    const map = a => new Map((a || []).filter(isObj).map(x => [String(x.id), x]));
    const B = map(b), Lm = map(l), R = map(r), out = [], seen = new Set();
    for (const x of r) { const k = String(x.id); if (!Lm.has(k) && !B.has(k)) { out.push(x); seen.add(k); } } // nuovi di là: in cima
    for (const x of l) { const k = String(x.id); if (seen.has(k)) continue; seen.add(k); const v = merge3(B.get(k), x, R.get(k), newer); if (v !== undefined) out.push(v); }
    for (const x of r) { const k = String(x.id); if (seen.has(k)) continue; seen.add(k); const v = merge3(B.get(k), undefined, x, newer); if (v !== undefined) out.push(v); }
    return out;
  }
  const pick = d => ({ movies: d.movies || [], shows: d.shows || [], lists: d.lists || [], eps: d.eps || {} });

  /* ---------------------------------------------------------- sincronizza */
  async function getBase() { try { return await DB.get('sync:base'); } catch (e) { return null; } }
  async function setBase(sha, data) { await DB.set('sync:base', { sha, data, at: nowIso() }); }
  async function forgetBase() { try { await DB.del('sync:base'); } catch (e) { /* */ } }
  const count = v => v.movies.length + v.shows.length;
  let applying = false;

  async function once() {
    for (let attempt = 0; attempt < 4; attempt++) {
      const base = await getBase();
      const local = Store.syncView();
      const sha = await remoteSha();
      let remote = null, view = local;
      if (sha && base && sha === base.sha) remote = { at: base.at, ...base.data, key: base.key };
      else if (sha) remote = await readRemote(sha);
      if (remote?.key && !API.hasKey()) API.setKey(remote.key);
      if (remote && !(base && sha === base.sha)) {
        // ci sono novità nell'archivio: le unisco alle mie
        const newer = String(remote.at || '') > String(Store.updatedAt || '') ? 'r' : 'l';
        let merged = merge3(base?.data, local, pick(remote), newer);
        const ids = v => new Set([...v.movies.map(x => 'm' + x.id), ...v.shows.map(x => 's' + x.id)]);
        const after = ids(merged);
        const lost = [...ids(local)].filter(k => !after.has(k)).length;
        if (lost > 10 && lost > count(local) * 0.25) {
          const ok = await confirmBox('Togliere tanti titoli?', `Sull'altro dispositivo sono stati tolti ${lost} titoli. Vuoi toglierli anche qui? Se scegli «Tieni tutto», restano su tutti e due.`, { ok: 'Toglili', danger: true });
          if (!ok) merged = merge3(undefined, local, pick(remote), newer);
        }
        if (!eq(merged, local)) {
          if (!base || lost) await Store.snapshot('sync');
          applying = true;
          try { state.pulled = await Store.applySync(merged); } finally { applying = false; }
          view = Store.syncView();
        }
      }
      const needKey = API.hasKey() && remote && !remote.key;
      if (!remote || !eq(view, pick(remote)) || needKey) {
        const data = { app: 'cineteca-sync', v: 1, at: Store.updatedAt || nowIso(), by: device(), ...view, ...(API.hasKey() ? { key: API.getKey() } : {}) };
        try {
          const nsha = await writeRemote(data, sha);
          await DB.set('sync:base', { sha: nsha, data: view, at: data.at, key: data.key });
        } catch (e) {
          if (e.kind === 'conflict') continue; // qualcuno ha scritto nel frattempo: rileggo e riunisco
          throw e;
        }
      } else if (!base || base.sha !== sha) {
        await DB.set('sync:base', { sha, data: view, at: remote.at, key: remote.key });
      }
      return;
    }
    throw fail('conflict');
  }

  let running = null, again = false, dirty = false, lastTry = 0, pushT = null;
  function now(opts = {}) {
    if (!cfg || !Store.ready) return Promise.resolve(false);
    if (running) { again = true; return running; }
    clearTimeout(pushT); pushT = null;
    state.busy = true; notify();
    running = (async () => {
      let ok = false;
      try {
        do { again = false; lastTry = Date.now(); dirty = false; await once(); } while (again);
        state.at = new Date(); state.error = null; ok = true;
      } catch (e) {
        if (!(e instanceof SyncError)) console.error(e);
        state.error = e instanceof SyncError ? e : fail('other');
        if (opts.loud && state.error.kind !== 'offline') toast(state.error.message, { ms: 8000 });
      } finally {
        state.busy = false; running = null; notify();
      }
      if (ok && state.pulled) {
        // titoli arrivati dall'altro dispositivo: scarico locandine, trame ed episodi
        const n = state.pulled; state.pulled = 0;
        setTimeout(() => { Store.upgradeMeta().then(() => Store.refreshStale()).catch(() => {}); }, 500);
        if (opts.loud || n > 0) toast(`Arrivati ${Fmt.plural(n, 'titolo', 'titoli')} dall'altro dispositivo`);
      }
      return ok;
    })();
    return running;
  }
  /** dopo una modifica: sincronizzo quando hai finito (qualche secondo senza altre modifiche) */
  function soon(ms = 6000) {
    if (!cfg) return;
    dirty = true;
    clearTimeout(pushT);
    pushT = setTimeout(() => now(), ms);
  }

  /* ---------------------------------------------------------- collegamento */
  /** verifica la chiave, trova l'archivio privato e fa la prima sincronizzazione */
  async function connect(token, { owner, repo } = {}) {
    token = String(token || '').trim().replace(/^Bearer\s+/i, '');
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) throw new SyncError('auth', 'Non sembra una chiave di GitHub: deve iniziare con github_pat_ (copiala tutta, senza spazi).');
    const u = await gh('/user', { token });
    if (!u.ok) throw await httpFail(u);
    const login = (await u.json()).login;
    owner ||= login; repo ||= REPO_NAME;
    let r = await gh(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { token });
    let info = r.ok ? await r.json() : null;
    if (!info) {
      if (r.status !== 404) throw await httpFail(r);
      // la chiave potrebbe vedere un archivio con un altro nome: se ce n'è uno solo privato, è quello
      const l = await gh('/user/repos?per_page=100&affiliation=owner', { token });
      const priv = l.ok ? (await l.json()).filter(x => x.private) : [];
      if (priv.length !== 1) throw fail('missing');
      info = priv[0];
    }
    if (!info.private) throw fail('public');
    writeCfg({ token, owner: info.owner.login, repo: info.name });
    await forgetBase(); // prima volta: unisco i dati delle due parti, senza togliere niente
    state.error = null;
    const ok = await now();
    if (!ok && state.error) { const e = state.error; if (['auth', 'perm', 'missing', 'public', 'bad'].includes(e.kind)) { writeCfg(null); } throw e; }
    return cfg;
  }
  async function disconnect() { writeCfg(null); await forgetBase(); state.error = null; state.at = null; notify(); }
  /** collegamento arrivato con un backup o con il codice QR (verifico alla prima sincronizzazione) */
  async function adopt(c) {
    if (!c?.token || !c.owner || !c.repo) return false;
    writeCfg({ token: c.token, owner: c.owner, repo: c.repo });
    await forgetBase();
    return true;
  }
  const phoneLink = () => cfg ? `${ONLINE}#collega=${cfg.token}~${cfg.owner}~${cfg.repo}` : '';
  function parseLink(hash) {
    const m = /^#collega=((?:github_pat_|ghp_)[A-Za-z0-9_]+)~([A-Za-z0-9-]+)~([A-Za-z0-9._-]+)$/.exec(hash || '');
    return m ? { token: m[1], owner: m[2], repo: m[3] } : null;
  }

  /* ---------------------------------------------------------- avvio e momenti in cui sincronizzare */
  function init() {
    Store.on(bg => { if (!bg && !applying) soon(); });
    document.addEventListener('visibilitychange', () => {
      if (!cfg) return;
      if (document.visibilityState === 'hidden') { if (dirty || pushT) now(); }
      else if (Date.now() - lastTry > 30e3) now();
    });
    window.addEventListener('online', () => { if (cfg) now(); });
    setInterval(() => { if (cfg && document.visibilityState === 'visible' && Date.now() - lastTry > 4 * 60e3) now(); }, 60e3);
    if (cfg) now();
  }

  return {
    init, now, soon, connect, disconnect, adopt, forgetBase, phoneLink, parseLink, state,
    on: f => subs.add(f),
    get cfg() { return cfg ? { owner: cfg.owner, repo: cfg.repo } : null; },
    exportCfg: () => cfg ? { ...cfg } : null,
    NEW_REPO_URL, NEW_TOKEN_URL, REPO_NAME,
    _merge3: merge3, _eq: eq,
  };
})();
