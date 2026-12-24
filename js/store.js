'use strict';
/* ============================================================
   Store: la libreria (film, serie, liste), salvataggio, annulla,
   stato delle serie calcolato dagli episodi.
   ============================================================ */
const Store = (() => {
  let lib = null;            // { version, movies[], shows[], lists[], updatedAt }
  const EPS = {};            // id serie -> [[id, stagione, numero, titolo, data, airstamp, durata], ...]
  let movieIdx = new Map(), showIdx = new Map();
  let movieAlt = new Map(), showAlt = new Map(); // tmdb-123 / tt0123456 -> elemento
  let infoCache = new Map();
  let rev = 0; // cresce a ogni modifica (per i calcoli che si possono riusare)
  const undoStack = [];
  const subs = new Set(), saveSubs = new Set();

  const MOVIE_META = ['imdb', 'tmdb', 'tmdbTv', 'db', 'tmdbRating', 'tmdbVotes', 'title', 'year', 'poster', 'background', 'logo', 'genres', 'runtime', 'director', 'cast', 'plot', 'imdbRating', 'country', 'trailer', 'released', 'people', 'coll', 'studios', 'kw', 'orig', 'lang', 'metaV'];
  const SHOW_META = ['tmdb', 'db', 'tvdb', 'imdb', 'title', 'year', 'poster', 'posterHi', 'background', 'genres', 'status', 'network', 'country', 'language', 'runtime', 'summary', 'rating', 'votes', 'imdbRating', 'premiered', 'ended', 'people', 'kw', 'metaV'];

  const on = fn => subs.add(fn);
  const onSave = fn => saveSubs.add(fn);
  /** avvisa la pagina; bg = aggiornamento in sottofondo (la pagina può aspettare un momento tranquillo) */
  function emit(bg = false) { rev++; infoCache = new Map(); subs.forEach(f => f(bg)); }
  const tmdbKey = m => (m.tmdbTv ? 'tmdbtv-' : 'tmdb-') + m.tmdb;
  function reindex() {
    movieIdx = new Map(lib.movies.map(m => [String(m.id), m]));
    showIdx = new Map(lib.shows.map(s => [String(s.id), s]));
    movieAlt = new Map(); showAlt = new Map();
    for (const m of lib.movies) { if (m.tmdb) movieAlt.set(tmdbKey(m), m); if (m.imdb && !movieAlt.has(m.imdb)) movieAlt.set(m.imdb, m); }
    for (const x of lib.shows) { if (x.tmdb) showAlt.set('tmdb-' + x.tmdb, x); if (x.imdb && !showAlt.has(x.imdb)) showAlt.set(x.imdb, x); }
  }

  /* ---------------------------------------------------------- caricamento */
  function loadSeedScript() {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'data/seed.js';
      s.onload = res;
      s.onerror = () => rej(new Error('Impossibile leggere data/seed.js'));
      document.head.append(s);
    });
  }
  async function load(onMsg = () => {}) {
    lib = await DB.get('library');
    if (!lib) {
      // primo avvio: se c'è data/seed.js (versione sul computer) importa i dati iniziali,
      // altrimenti (versione online) parte con una libreria vuota
      let seed = null;
      try { onMsg('Prima apertura: preparo la Cineteca…'); await loadSeedScript(); seed = window.SEED_DATA; } catch (e) { seed = null; }
      lib = { version: 1, movies: seed?.movies || [], shows: seed?.shows || [], lists: seed?.lists || [], createdAt: nowIso(), updatedAt: nowIso() };
      Object.assign(EPS, seed?.episodes || {});
      await DB.setMany([['library', lib], ...Object.entries(EPS).map(([id, e]) => ['eps:' + id, e])]);
      delete window.SEED_DATA;
    } else {
      Object.assign(EPS, await DB.getPrefix('eps:'));
    }
    migrate();
    reindex();
  }
  function migrate() {
    lib.lists ||= [];
    for (const m of lib.movies) { m.watched ||= []; m.aka ||= []; m.genres = API.genresIt(m.genres); m.director ||= []; m.cast ||= []; }
    for (const s of lib.shows) { s.watched ||= {}; s.extra ||= []; s.genres = API.genresIt(s.genres); s.aka ||= []; }
  }

  /* ---------------------------------------------------------- salvataggio */
  let saveT = null;
  let saveState = { at: null, error: null };
  function save() {
    lib.updatedAt = nowIso();
    clearTimeout(saveT);
    saveT = setTimeout(flush, 300);
  }
  async function flush() {
    clearTimeout(saveT); saveT = null;
    try {
      await DB.set('library', lib);
      if (DB.File.state === 'ok') await DB.File.write(exportText());
      saveState = { at: new Date(), error: null };
    } catch (e) {
      console.error(e);
      saveState = { at: saveState.at, error: e.message || String(e) };
    }
    saveSubs.forEach(f => f(saveState));
  }
  const pending = () => saveT !== null;

  /** applica una modifica; con undo:true salva un'istantanea e propone "Annulla" */
  function commit(label, fn, { undo = true, silent = false, bg = false } = {}) {
    const snap = undo ? JSON.stringify(lib) : null;
    const r = fn(lib);
    if (undo) { undoStack.push({ label, snap }); if (undoStack.length > 30) undoStack.shift(); }
    reindex(); save(); emit(bg);
    if (label && !silent) toast(label, undo ? { action: 'Annulla', onAction: undoLast } : {});
    return r;
  }
  function undoLast() {
    const u = undoStack.pop();
    if (!u) return;
    lib = JSON.parse(u.snap);
    migrate(); reindex(); save(); emit();
    toast('Modifica annullata');
  }

  /* ---------------------------------------------------------- lettura */
  const movies = () => lib.movies;
  const shows = () => lib.shows;
  const lists = () => lib.lists;
  const movie = id => movieIdx.get(String(id)) || movieAlt.get(String(id));
  const show = id => showIdx.get(String(id)) || showAlt.get(String(id));
  /** lo stesso titolo è già in libreria? (per id, codice TMDB o IMDb) */
  const movieLike = d => movie(d.id) || (d.tmdb && movie(tmdbKey(d))) || (d.imdb && movie(d.imdb));
  const showLike = d => show(d.id) || (d.tmdb && show('tmdb-' + d.tmdb)) || (d.imdb && show(d.imdb));
  const eps = id => EPS[String(id)] || [];
  const lastView = m => m.watched.length ? m.watched[m.watched.length - 1] : null;
  const firstView = m => m.watched.length ? m.watched[0] : null;

  /** stato derivato di una serie */
  function info(s) {
    const key = String(s.id);
    if (infoCache.has(key)) return infoCache.get(key);
    const all = EPS[key] || [];
    const today = todayStr();
    const reg = all.filter(e => e[1] > 0).sort((a, b) => a[1] - b[1] || a[2] - b[2]);
    const w = s.watched || {};
    const aired = [], upcoming = [];
    for (const e of reg) (e[4] && e[4] <= today ? aired : upcoming).push(e);
    let watchedAired = 0, next = null;
    for (const e of aired) {
      if (w[e[1] + 'x' + e[2]]) watchedAired++;
      else if (!next) next = e;
    }
    const extra = (s.extra || []).length;
    const keys = Object.keys(w);
    const total = keys.length + extra;
    let last = null;
    for (const k of keys) if (w[k] && (!last || w[k] > last)) last = w[k];
    for (const d of s.extra || []) if (d && (!last || d > last)) last = d;
    const left = aired.length - watchedAired;
    let state;
    if (s.archived) state = 'archived';
    else if (total === 0) state = 'notstarted';
    else if (left > 0 || !reg.length) state = 'watching';
    else state = s.status === 'Ended' ? 'completed' : 'uptodate';
    const pct = aired.length ? Math.round(watchedAired / aired.length * 100) : (total ? 100 : 0);
    const rt = new Map(all.map(e => [e[1] + 'x' + e[2], e[6]]));
    const minutes = keys.reduce((a, k) => a + (rt.get(k) || s.runtime || 30), 0) + extra * (s.runtime || 30);
    const seasons = [...new Set(reg.map(e => e[1]))];
    const res = {
      reg, seasons, aired: aired.length, watchedAired, left, next, total, extra, upcoming,
      nextAir: upcoming.find(e => e[4]) || null, last, state, pct, minutes,
    };
    infoCache.set(key, res);
    return res;
  }

  /* ---------------------------------------------------------- film */
  function addMovie(data, status, dateIso) {
    const ex = movieLike(data);
    if (ex) {
      if (status === 'watched' && ex.status !== 'watched') return setMovieStatus(ex.id, 'watched');
      toast(`«${ex.title}» è già nella tua libreria`);
      return ex;
    }
    return commit(status === 'watched' ? `«${data.title}» segnato come visto` : `«${data.title}» aggiunto a Da vedere`, L => {
      const m = {
        ...data, aka: data.aka || [], status, metaAt: nowIso(),
        watched: status === 'watched' ? [dateIso || nowIso()] : [],
        addedAt: nowIso(), rating: null, fav: false, notes: '', src: 'app',
      };
      L.movies.unshift(m);
      return m;
    });
  }
  function setMovieStatus(id, status) {
    const m = movie(id);
    if (!m) return;
    commit(status === 'watched' ? `«${m.title}» segnato come visto` : `«${m.title}» spostato in Da vedere`, () => {
      m.status = status;
      if (status === 'watched' && !m.watched.length) m.watched.push(nowIso());
      if (status === 'watchlist') m.watched = [];
    });
  }
  function addViewing(id, iso) {
    const m = movie(id);
    commit(`Visione aggiunta: ${Fmt.date(iso)}`, () => {
      m.watched.push(iso); m.watched.sort(); m.status = 'watched';
    });
  }
  function removeViewing(id, i) {
    const m = movie(id);
    commit('Visione rimossa', () => {
      m.watched.splice(i, 1);
      if (!m.watched.length) m.status = 'watchlist';
    });
  }
  function removeMovie(id) {
    const m = movie(id);
    commit(`«${m.title}» eliminato`, L => {
      L.movies = L.movies.filter(x => x !== m);
      for (const l of L.lists) l.items = l.items.filter(r => r !== 'm:' + m.id);
    });
  }
  function relinkMovie(oldId, data) {
    const m = movie(oldId);
    const target = movieLike(data);
    if (target && target !== m) { // esiste già: uniamo le visioni
      commit(`Unito a «${target.title}»`, L => mergeMovieInto(L, m, target));
      return target.id;
    }
    commit(`Abbinato a «${data.title}»`, L => {
      const oldTitle = m.title;
      for (const k of MOVIE_META) m[k] = data[k] ?? null;
      m.id = data.id; m.metaAt = nowIso(); delete m.tmdbTry;
      m.aka = [...new Set([...m.aka, oldTitle, ...(data.aka || [])])].filter(a => a && a !== m.title);
      moveRefs(L, 'm', oldId, data.id);
    });
    return data.id;
  }

  /* ---------------------------------------------------------- aggiornamento film
     I dati dei film vengono riletti una volta al mese, pochi alla volta, e quando apri la scheda.
     Da TMDB arrivano titolo, trama e generi in italiano; senza chiave si usa Cinemeta (IMDb),
     ma solo se descrive davvero lo stesso film. */
  const MOVIE_FRESH = ['background', 'logo', 'genres', 'runtime', 'director', 'cast', 'plot', 'imdbRating', 'tmdbRating', 'tmdbVotes', 'country', 'trailer', 'released', 'people', 'coll', 'studios', 'kw', 'orig', 'lang', 'metaV'];
  const MONTH = 30 * 864e5;
  const has = v => v != null && v !== '' && (!Array.isArray(v) || v.length > 0);
  function applyMovieData(m, d) {
    m.metaAt = nowIso(); // anche se non arriva niente: riprovo tra un mese
    if (!d) return;
    if (d.db === 'tmdb') {
      const old = m.title;
      m.tmdb = d.tmdb; m.db = 'tmdb';
      if (d.tmdbTv) m.tmdbTv = true; else delete m.tmdbTv;
      if (d.title) m.title = d.title;
      if (d.poster) m.poster = d.poster;
      if (!m.imdb && d.imdb) m.imdb = d.imdb;
      if (d.year) m.year = d.year; // l'anno di TMDB è più affidabile di quello importato
      m.aka = [...new Set([...(m.aka || []), old, ...(d.aka || [])])].filter(a => a && a !== m.title);
    } else {
      if (!sameWork(m, d)) return;
      if (!m.watched.length && d.year) m.year = d.year; // un film non ancora visto può cambiare data d'uscita
    }
    for (const k of MOVIE_FRESH) if (has(d[k])) m[k] = d[k];
    if (d.db === 'tmdb' && d.metaV && !d.coll) delete m.coll; // non fa parte di una saga
  }
  const movieStale = (m, ttl = MONTH) => !!(m.imdb || m.tmdb) && (!m.metaAt || Date.now() - new Date(m.metaAt) > ttl);
  async function fetchMeta(list) {
    const got = [];
    await Promise.all(list.map(async m => {
      const id = m.db === 'tmdb' && API.hasKey() ? tmdbKey(m) : m.imdb || 'tmdb-' + m.tmdb;
      try { got.push([m, await API.movieById(id)]); } catch (e) { /* offline o errore: riprovo la prossima volta */ }
    }));
    if (got.length) commit('', () => { for (const [m, d] of got) if (lib.movies.includes(m)) applyMovieData(m, d); }, { undo: false, silent: true, bg: true });
    return got.length;
  }
  /** una volta sola: scarica i dati nuovi (cast con le foto, saga, temi) di tutti i film e le serie collegati */
  let upgrading = false, upgradeAgain = false;
  async function upgradeMeta() {
    if (!API.hasKey()) return 0;
    if (upgrading) { upgradeAgain = true; return 0; }
    upgrading = true; upgradeAgain = false;
    let n = 0;
    try {
      // un tentativo fallito vale una settimana, ma solo per la versione attuale dei dati
      const recent = m => m.upTry && m.upV === API.META_V && Date.now() - new Date(m.upTry) < 7 * 864e5;
      const tried = m => { m.upTry = nowIso(); m.upV = API.META_V; };
      const old = () => lib.movies.filter(m => m.db === 'tmdb' && (m.metaV || 0) < API.META_V && !recent(m));
      for (let list = old().slice(0, 40); list.length; list = old().slice(0, 40)) {
        const got = await fetchMeta(list);
        if (!got) break; // offline: riprovo al prossimo avvio
        for (const m of list) if ((m.metaV || 0) < API.META_V) tried(m); // TMDB non risponde per questo film: non insisto
        n += got;
      }
      for (const s of lib.shows.filter(x => !x.manual && (x.metaV || 0) < API.META_V && !recent(x))) {
        tried(s);
        try { if (await refreshShow(s.id)) { n++; delete s.upTry; delete s.upV; } } catch (e) { /* riprovo la prossima volta */ }
      }
    } finally { upgrading = false; }
    if (upgradeAgain) n += await upgradeMeta();
    return n;
  }
  let refreshingM = false;
  /** in sottofondo: i film controllati più di un mese fa, prima quelli da vedere e quelli con dati mancanti */
  async function refreshMovies({ limit = 40 } = {}) {
    if (refreshingM) return 0;
    refreshingM = true;
    try {
      const prio = m => (m.status === 'watched' ? 2 : 0) + (m.plot && (m.imdbRating || m.tmdbRating) ? 1 : 0);
      const list = lib.movies.filter(m => movieStale(m))
        .sort((a, b) => prio(a) - prio(b) || String(a.metaAt || '').localeCompare(String(b.metaAt || '')))
        .slice(0, limit);
      return await fetchMeta(list);
    } finally { refreshingM = false; }
  }
  const refreshingOne = new Set();
  /** quando apri la scheda: rilegge il film se non è stato controllato nell'ultima settimana */
  async function refreshMovie(id) {
    const m = movie(id);
    if (!m || !movieStale(m, 7 * 864e5) || refreshingOne.has(m.id)) return 0;
    refreshingOne.add(m.id);
    try { return await fetchMeta([m]); } finally { refreshingOne.delete(m.id); }
  }

  /* ---------------------------------------------------------- collegamento a TMDB
     Collega a TMDB i film e le serie già in libreria (con i codici IMDb e TVDB, o per titolo).
     Gli episodi visti passano alla numerazione di TMDB: stessa data di uscita, poi stesso numero,
     poi stessa posizione; quelli che non si ritrovano restano "extra" (contano nelle statistiche). */
  const epKey = e => e[1] + 'x' + e[2];
  const regular = l => (l || []).filter(e => e[1] > 0).sort((a, b) => a[1] - b[1] || a[2] - b[2]);
  function shiftDay(d, n) { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  /** allinea gli episodi della fonte vecchia a quelli nuovi: indice vecchio -> indice nuovo */
  function alignEpisodes(O, N) {
    const match = new Array(O.length).fill(-1), used = new Array(N.length).fill(false);
    const pos = new Map(N.map((e, i) => [epKey(e), i]));
    const byDay = new Map();
    N.forEach((e, i) => { if (e[4]) { if (!byDay.has(e[4])) byDay.set(e[4], []); byDay.get(e[4]).push(i); } });
    const oldDay = new Map();
    O.forEach((e, i) => { if (e[4]) { if (!oldDay.has(e[4])) oldDay.set(e[4], []); oldDay.get(e[4]).push(i); } });
    const take = (i, j) => { match[i] = j; used[j] = true; };
    // 1. stessa data (a parità di data: stesso numero, poi stesso ordine)
    O.forEach((e, i) => {
      const g = e[4] && byDay.get(e[4]);
      if (!g) return;
      const same = g.find(j => !used[j] && epKey(N[j]) === epKey(e));
      const j = same ?? (g.length === 1 ? g[0] : g[oldDay.get(e[4]).indexOf(i)]);
      if (j != null && !used[j]) take(i, j);
    });
    // 2. un giorno prima o dopo (fusi orari), se c'è un solo candidato
    O.forEach((e, i) => {
      if (match[i] >= 0 || !e[4]) return;
      const c = [-1, 1].flatMap(n => byDay.get(shiftDay(e[4], n)) || []).filter(j => !used[j]);
      if (c.length === 1) take(i, c[0]);
    });
    // 3. i buchi fra due episodi già abbinati si riempiono in ordine
    for (let a = 0; a < O.length;) {
      if (match[a] >= 0) { a++; continue; }
      let b = a;
      while (b + 1 < O.length && match[b + 1] < 0) b++;
      const P = a > 0 ? match[a - 1] : -1, Q = b + 1 < O.length ? match[b + 1] : N.length;
      if (Q > P) {
        const free = [];
        for (let j = P + 1; j < Q; j++) if (!used[j]) free.push(j);
        for (let k = 0; k <= b - a && k < free.length; k++) take(a + k, free[k]);
      }
      a = b + 1;
    }
    // 4. stesso numero di stagione ed episodio
    O.forEach((e, i) => { if (match[i] < 0) { const j = pos.get(epKey(e)); if (j != null && !used[j]) take(i, j); } });
    return match;
  }
  function remapWatched(oldEps, watched, newEps) {
    const O = regular(oldEps), N = regular(newEps);
    const match = alignEpisodes(O, N);
    const oldIdx = new Map(O.map((e, i) => [epKey(e), i]));
    const newPos = new Map(N.map((e, i) => [epKey(e), i]));
    const used = new Set(), out = {}, extra = [];
    for (const [k, d] of Object.entries(watched || {})) {
      const i = oldIdx.get(k);
      let j = i != null ? match[i] : -1;
      if (j < 0 && i == null && newPos.has(k)) j = newPos.get(k); // non era nell'elenco vecchio: stesso numero
      if (j >= 0 && !used.has(j)) { used.add(j); out[epKey(N[j])] = d; } else extra.push(d);
    }
    return { watched: out, extra };
  }
  /** serie che prima non aveva l'elenco degli episodi: TV Time segnava i primi episodi in ordine */
  function firstEpisodes(dates, newEps) {
    const N = regular(newEps), today = todayStr();
    const aired = N.filter(e => e[4] && e[4] <= today);
    const pool = aired.length ? aired : N;
    const ds = [...dates].sort(), out = {};
    const n = Math.min(ds.length, pool.length);
    for (let i = 0; i < n; i++) out[epKey(pool[i])] = ds[i];
    return { watched: out, extra: ds.slice(n) };
  }
  function moveRefs(L, t, oldId, newId) {
    for (const l of L.lists) l.items = [...new Set(l.items.map(r => r === t + ':' + oldId ? t + ':' + newId : r))];
  }
  function mergeMovieInto(L, m, target) {
    target.watched = [...new Set([...target.watched, ...m.watched])].sort();
    if (target.watched.length) target.status = 'watched';
    target.fav ||= m.fav;
    target.rating ??= m.rating;
    target.notes = [target.notes, m.notes].filter(Boolean).join('\n');
    target.aka = [...new Set([...target.aka, ...m.aka, m.title])].filter(a => a !== target.title);
    L.movies = L.movies.filter(x => x !== m);
    moveRefs(L, 'm', m.id, target.id);
  }
  /* Episodi visti su TV Time con la numerazione originale (TVDB): data/tvtime.js, solo sul computer.
     TMDB numera quasi sempre come TVDB, quindi si ritrovano anche gli episodi che TVmaze non elencava. */
  let tvtime;
  function loadTvtime() {
    if (tvtime !== undefined) return Promise.resolve(tvtime);
    return new Promise(res => {
      const el = document.createElement('script');
      el.src = 'data/tvtime.js';
      const done = t => { tvtime = t; el.remove(); res(t); };
      el.onload = () => {
        const t = window.TVTIME || null;
        delete window.TVTIME;
        if (t) { t.until = ''; for (const w of Object.values(t.shows)) for (const d of Object.values(w)) if (d && d > t.until) t.until = d; }
        done(t);
      };
      el.onerror = () => done(null);
      document.head.append(el);
    });
  }
  /** visti secondo TV Time + quelli segnati nell'app dopo l'esportazione; null se la parte importata è cambiata */
  function fromTvtime(s, tt, oldEps, newEps) {
    const until = tvtime.until;
    const appW = {};
    let imported = 0;
    for (const [k, d] of Object.entries(s.watched)) { if (d && d > until) appW[k] = d; else imported++; }
    const appExtra = s.extra.filter(d => d && d > until);
    imported += s.extra.length - appExtra.length;
    if (imported !== Object.keys(tt).length) return null; // hai tolto o cambiato episodi importati: non uso TV Time
    const N = new Set(regular(newEps).map(epKey));
    const watched = {}, extra = [];
    for (const [k, d] of Object.entries(tt)) { if (N.has(k)) watched[k] = d; else extra.push(d); }
    const add = remapWatched(oldEps, appW, newEps);
    for (const [k, d] of Object.entries(add.watched)) { if (watched[k]) extra.push(d); else watched[k] = d; }
    return { watched, extra: [...extra, ...add.extra], keepExtra: appExtra };
  }
  /** come portare gli episodi visti su TMDB; keep:true se TMDB è meno completo della fonte di prima */
  function planShowLink(s, r) {
    const oldEps = EPS[String(s.id)];
    const noEps = s.manual || !regular(oldEps).length;
    const fresh = noEps && !Object.keys(s.watched).length; // aveva solo il conteggio, senza numeri
    let map = fresh ? firstEpisodes(s.extra, r.episodes) : remapWatched(oldEps, s.watched, r.episodes);
    let keepExtra = fresh ? [] : s.extra;
    const tt = tvtime?.shows?.[String(s.tvdb)];
    const B = tt ? fromTvtime(s, tt, oldEps, r.episodes) : null;
    if (B) { // la numerazione di TV Time vale se concorda con gli episodi già ritrovati per data
      const aKeys = Object.keys(map.watched);
      const agree = aKeys.filter(k => k in B.watched).length;
      if (Object.keys(B.watched).length >= aKeys.length && agree >= 0.9 * aKeys.length) { map = B; keepExtra = B.keepExtra; }
    }
    // serie vista tutta: se TMDB divide gli episodi in modo diverso, anche quelli che avanzano sono visti
    const today = todayStr();
    const oldAired = regular(oldEps).filter(e => e[4] && e[4] <= today);
    if (map.extra.length && oldAired.length && oldAired.every(e => s.watched[epKey(e)])) {
      const left = regular(r.episodes).filter(e => e[4] && e[4] <= today && !map.watched[epKey(e)]);
      if (left.length && left.length <= map.extra.length) {
        const ds = [...map.extra].sort();
        map = { ...map, watched: { ...map.watched }, extra: ds.slice(left.length) };
        left.forEach((e, i) => { map.watched[epKey(e)] = ds[i]; });
      }
    }
    const oldN = regular(oldEps).length, newN = regular(r.episodes).length;
    const total = Object.keys(s.watched).length + s.extra.length;
    const lost = map.extra.length + keepExtra.length - s.extra.length; // episodi che perderebbero il numero
    const keep = !noEps && (newN < 0.8 * oldN || lost > Math.max(3, 0.05 * total));
    return { map, keepExtra, keep };
  }
  function linkShowData(L, s, r, plan) {
    const { map, keepExtra } = plan;
    const other = L.shows.find(x => x !== s && x.db && x.tmdb && x.tmdb === r.show.tmdb);
    if (other) { // la stessa serie era in libreria due volte: le unisco
      for (const [k, d] of Object.entries(map.watched)) if (!other.watched[k] || d < other.watched[k]) other.watched[k] = d;
      other.extra = [...other.extra, ...keepExtra, ...map.extra].sort();
      other.fav ||= s.fav;
      other.myRating ??= s.myRating;
      other.notes = [other.notes, s.notes].filter(Boolean).join('\n');
      L.shows = L.shows.filter(x => x !== s);
      moveRefs(L, 's', s.id, other.id);
      return false;
    }
    const old = s.title;
    for (const k of SHOW_META) if (r.show[k] != null || k === 'ended') s[k] = r.show[k] ?? null;
    s.manual = false; s.epsFetchedAt = nowIso(); delete s.tmdbTry; delete s.tmdbWhy;
    s.aka = [...new Set([...(s.aka || []), old, ...(r.show.aka || [])])].filter(a => a && a !== s.title);
    s.watched = map.watched;
    s.extra = [...keepExtra, ...map.extra].sort();
    return true;
  }

  let linking = null;
  const RETRY = 30 * 864e5;
  const LINK_V = 2; // con la 2: miniserie TV abbinate come film, serie miste TVmaze + TMDB (riprovo una volta subito)
  const tried = x => x.tmdbTry && Date.now() - new Date(x.tmdbTry) < RETRY && (x.linkV || 0) >= LINK_V;
  function linkPending({ force = false } = {}) {
    return {
      movies: lib.movies.filter(m => !m.db && (force || !tried(m))),
      shows: lib.shows.filter(s => !s.db && (force || !tried(s))),
    };
  }
  function linkStatus() {
    const S = lib.shows;
    return {
      movies: lib.movies.filter(m => m.db === 'tmdb').length, moviesTotal: lib.movies.length,
      // una serie è a posto se ha l'elenco degli episodi da TMDB, IMDb o TVmaze
      shows: S.filter(s => !s.manual).length, showsTotal: S.length,
      fromImdb: S.filter(s => s.db === 'imdb').length,
      fromTvmaze: S.filter(s => !s.manual && (s.db === 'tvmaze' || !s.db)).length,
      missing: [...lib.movies.filter(m => !m.db && m.tmdbTry), ...S.filter(s => s.manual)].map(item => ({ t: item.watched && !Array.isArray(item.watched) ? 's' : 'm', item })),
      running: !!linking,
    };
  }
  /** collega a TMDB quello che non è ancora collegato; onProgress(fatti, totale) */
  function linkLibrary(opts = {}) {
    if (!API.hasKey()) return Promise.resolve(null);
    if (!linking) linking = doLink(opts).finally(() => { linking = null; });
    return linking;
  }
  async function doLink({ force = false, onProgress } = {}) {
    const { movies: ms, shows: ss } = linkPending({ force });
    const total = ms.length + ss.length;
    const res = { movies: 0, shows: 0, missMovies: 0, missShows: 0, keptShows: 0, total };
    if (!total) return res;
    let done = 0;
    const tick = () => onProgress?.(++done, total);
    onProgress?.(0, total);
    // il collegamento cambia la numerazione degli episodi: un «Annulla» precedente non è più sicuro
    const put = fn => { commit('', L => { fn(L); undoStack.length = 0; }, { undo: false, silent: true }); };
    for (let i = 0; i < ms.length; i += 40) { // film: a gruppi, salvati man mano
      const part = await Promise.all(ms.slice(i, i + 40).map(async m => {
        let d;
        try { d = await API.matchMovie(m); } catch (e) { if (e.nokey) throw e; d = undefined; }
        tick();
        return [m, d];
      }));
      put(L => {
        for (const [m, d] of part) {
          if (d === undefined || !L.movies.includes(m)) continue; // errore di rete: riprovo al prossimo avvio
          m.linkV = LINK_V;
          if (!d) { m.tmdbTry = nowIso(); m.tmdbWhy = 'missing'; res.missMovies++; continue; }
          const dup = L.movies.find(x => x !== m && ((x.db === 'tmdb' && x.tmdb === d.tmdb && !!x.tmdbTv === !!d.tmdbTv) || (d.imdb && x.imdb === d.imdb)));
          if (dup && dup !== m) { mergeMovieInto(L, m, dup); res.movies++; continue; } // era in libreria due volte
          applyMovieData(m, d); delete m.tmdbTry; delete m.tmdbWhy; res.movies++;
        }
      });
    }
    if (ss.length) { await loadTvtime(); await snapshot('link'); }
    for (let i = 0; i < ss.length; i += 6) { // serie: a gruppi di 6
      const part = await Promise.all(ss.slice(i, i + 6).map(async s => {
        let r;
        try { r = await API.matchShow(s); } catch (e) { if (e.nokey) throw e; r = undefined; }
        tick();
        return [s, r];
      }));
      const plans = new Map(part.filter(([, r]) => r).map(([s, r]) => [s, planShowLink(s, r)])); // prima di cambiare gli episodi
      const linked = [];
      put(L => {
        for (const [s, r] of part) {
          if (r === undefined || !L.shows.includes(s)) continue;
          s.linkV = LINK_V;
          if (!r) { s.tmdbTry = nowIso(); s.tmdbWhy = 'missing'; res.missShows++; continue; }
          const plan = plans.get(s);
          if (plan.keep) {
            // TMDB ha meno episodi: gli episodi restano quelli di TVmaze; se TMDB ne ha almeno 4 su 10
            // è la stessa serie divisa in modo diverso, e da TMDB prendo titolo, immagini, trama e cast in italiano
            const oldN = regular(EPS[String(s.id)]).length, newN = regular(r.episodes).length;
            if (/^\d+$/.test(String(s.id)) && newN >= 0.4 * oldN) {
              for (const k of ['title', 'poster', 'posterHi', 'background', 'genres', 'summary', 'rating', 'language', 'country', 'people', 'kw', 'metaV']) if (r.show[k] != null) s[k] = r.show[k];
              s.aka = [...new Set([...(s.aka || []), ...(r.show.aka || [])])].filter(a => a && a !== s.title);
              s.tmdb = r.show.tmdb; s.db = 'tvmaze'; delete s.tmdbTry; delete s.tmdbWhy;
              res.shows++; continue;
            }
            s.tmdbTry = nowIso(); s.tmdbWhy = 'fewer'; res.keptShows++; continue; // resta su TVmaze
          }
          if (linkShowData(L, s, r, plan)) linked.push([s, r]);
          res.shows++;
        }
      });
      for (const [s, r] of linked) if (lib.shows.includes(s)) await storeEps(s.id, r.episodes);
      if (linked.length) emit();
    }
    return res;
  }

  /* ---------------------------------------------------------- comuni */
  function setRating(type, id, v) {
    const it = type === 'm' ? movie(id) : show(id);
    commit(v ? `Voto: ${String(v).replace('.', ',')} su 5` : 'Voto rimosso', () => { if (type === 'm') it.rating = v || null; else it.myRating = v || null; });
  }
  /** il tuo voto a un episodio (mezze stelle); 0 lo toglie */
  function setEpRating(showId, k, v) {
    const s = show(showId);
    if (!s) return;
    commit(v ? `Voto all'episodio: ${String(v).replace('.', ',')}` : 'Voto all\'episodio tolto', () => {
      s.epRate ||= {};
      if (v) s.epRate[k] = v; else delete s.epRate[k];
      if (!Object.keys(s.epRate).length) delete s.epRate;
    }, { undo: false });
  }
  function toggleFav(type, id) {
    const it = type === 'm' ? movie(id) : show(id);
    commit(it.fav ? 'Tolto dai preferiti' : 'Aggiunto ai preferiti', () => { it.fav = !it.fav; });
  }
  function setNotes(type, id, text) {
    const it = type === 'm' ? movie(id) : show(id);
    if ((it.notes || '') === text) return;
    commit('Note salvate', () => { it.notes = text; }, { undo: false });
  }

  /* ---------------------------------------------------------- serie */
  async function storeEps(id, list) {
    EPS[String(id)] = list;
    infoCache.delete(String(id));
    await DB.set('eps:' + id, list);
  }
  async function addShow(data, epsList, { allWatched = false } = {}) {
    const ex = showLike(data);
    if (ex) { toast(`«${ex.title}» è già nella tua libreria`); return ex; }
    await storeEps(data.id, epsList);
    return commit(allWatched ? `«${data.title}» segnata come vista tutta` : `Ora segui «${data.title}»`, L => {
      const s = {
        ...data, aka: data.aka || [], watched: {}, extra: [], addedAt: nowIso(),
        archived: false, fav: false, myRating: null, notes: '', epsFetchedAt: nowIso(),
      };
      if (allWatched) {
        const now = nowIso(), today = todayStr();
        for (const e of epsList) if (e[1] > 0 && e[4] && e[4] <= today) s.watched[e[1] + 'x' + e[2]] = now;
      }
      L.shows.unshift(s);
      return s;
    });
  }
  function toggleEp(id, key, on) {
    const s = show(id);
    const [se, n] = key.split('x');
    commit(on ? `${Fmt.ep(se, n)} visto` : `${Fmt.ep(se, n)} non visto`, () => {
      if (on) s.watched[key] = nowIso(); else delete s.watched[key];
    });
  }
  function markNext(id) {
    const s = show(id);
    const nx = info(s).next;
    if (!nx) return;
    commit(`${s.title}: ${Fmt.ep(nx[1], nx[2])} visto`, () => { s.watched[nx[1] + 'x' + nx[2]] = nowIso(); });
  }
  function markSeason(id, season, on) {
    const s = show(id);
    const today = todayStr();
    const list = info(s).reg.filter(e => e[1] === season);
    commit(on ? `Stagione ${season} segnata come vista` : `Stagione ${season} segnata come non vista`, () => {
      const now = nowIso();
      for (const e of list) {
        const k = e[1] + 'x' + e[2];
        if (on && e[4] && e[4] <= today) s.watched[k] ||= now;
        if (!on) delete s.watched[k];
      }
    });
  }
  function markUpTo(id, key) {
    const s = show(id);
    const today = todayStr();
    const [se, n] = key.split('x').map(Number);
    commit(`Visti tutti gli episodi fino a ${Fmt.ep(se, n)}`, () => {
      const now = nowIso();
      for (const e of info(s).reg) {
        if (e[1] > se || (e[1] === se && e[2] > n)) break;
        if (e[4] && e[4] <= today) s.watched[e[1] + 'x' + e[2]] ||= now;
      }
    });
  }
  function markAll(id, on) {
    const s = show(id);
    const today = todayStr();
    commit(on ? `«${s.title}» segnata come vista tutta` : `Episodi di «${s.title}» azzerati`, () => {
      const now = nowIso();
      if (!on) { s.watched = {}; return; }
      for (const e of info(s).reg) if (e[4] && e[4] <= today) s.watched[e[1] + 'x' + e[2]] ||= now;
    });
  }
  function manualExtra(id, delta) {
    const s = show(id);
    commit(delta > 0 ? 'Episodio aggiunto' : 'Episodio tolto', () => {
      if (delta > 0) s.extra.push(nowIso()); else s.extra.pop();
      s.extra.sort();
    });
  }
  function setArchived(id, v) {
    const s = show(id);
    commit(v ? `«${s.title}» archiviata` : `«${s.title}» di nuovo tra le serie seguite`, () => { s.archived = v; });
  }
  function removeShow(id) {
    const s = show(id);
    commit(`«${s.title}» eliminata`, L => {
      L.shows = L.shows.filter(x => x !== s);
      for (const l of L.lists) l.items = l.items.filter(r => r !== 's:' + s.id);
    });
  }
  async function relinkShow(oldId, data, epsList) {
    const s = show(oldId);
    const target = showLike(data);
    if (target && target !== s) { // è già in libreria: unisco gli episodi visti
      commit(`Unita a «${target.title}»`, L => {
        const map = remapWatched(EPS[String(s.id)], s.watched, eps(target.id));
        for (const [k, d] of Object.entries(map.watched)) if (!target.watched[k] || d < target.watched[k]) target.watched[k] = d;
        target.extra = [...target.extra, ...s.extra, ...map.extra].sort();
        target.fav ||= s.fav;
        L.shows = L.shows.filter(x => x !== s);
        moveRefs(L, 's', s.id, target.id);
      });
      return target.id;
    }
    // la numerazione degli episodi può cambiare: gli episodi visti si ritrovano per data e numero
    const map = s.manual && !Object.keys(s.watched).length ? firstEpisodes(s.extra, epsList) : remapWatched(EPS[String(s.id)], s.watched, epsList);
    const keepExtra = s.manual && !Object.keys(s.watched).length ? [] : s.extra;
    await storeEps(data.id, epsList);
    commit(`Abbinata a «${data.title}»`, L => {
      const old = s.title;
      for (const k of SHOW_META) s[k] = data[k] ?? null;
      s.aka = [...new Set([...(s.aka || []), old, ...(data.aka || [])])].filter(a => a && a !== s.title);
      s.watched = map.watched;
      s.extra = [...keepExtra, ...map.extra].sort();
      s.id = data.id; s.manual = false; s.epsFetchedAt = nowIso(); delete s.tmdbTry;
      moveRefs(L, 's', oldId, data.id);
    });
    return data.id;
  }
  async function refreshShow(id) {
    const s = show(id);
    if (!s || s.manual) return false;
    const r = s.db === 'tvmaze'
      ? await API.showHybrid(s.id, API.hasKey() ? s.tmdb : null)
      : await API.showById(s.tmdb && s.db && API.hasKey() ? 'tmdb-' + s.tmdb : s.db === 'imdb' ? s.imdb : s.id);
    if (!r || !lib.shows.includes(s)) return false;
    // la fonte più completa è cambiata (TMDB <-> IMDb): gli episodi visti passano alla nuova numerazione
    const switched = !!(s.db && r.show.db && r.show.db !== s.db);
    const map = switched ? remapWatched(EPS[String(s.id)], s.watched, r.episodes) : null;
    await storeEps(s.id, r.episodes);
    commit('', () => {
      for (const k of SHOW_META) if (r.show[k] != null || k === 'ended') s[k] = r.show[k] ?? null;
      if (map) { s.watched = map.watched; s.extra = [...s.extra, ...map.extra].sort(); undoStack.length = 0; }
      s.epsFetchedAt = nowIso();
    }, { undo: false, silent: true, bg: true });
    return true;
  }
  /** aggiorna gli episodi delle serie ancora in corso (o di tutte con force) */
  let refreshing = false;
  async function refreshStale({ force = false, running = false, onProgress } = {}) {
    if (refreshing) return 0;
    refreshing = true;
    const DAY = 20 * 3600e3;
    const stale = s => running || !s.epsFetchedAt || Date.now() - new Date(s.epsFetchedAt) > DAY;
    const list = lib.shows.filter(s => !s.manual &&
      (force || !EPS[String(s.id)] || (!s.archived && s.status !== 'Ended' && stale(s))));
    let n = 0;
    try {
      for (const s of list) {
        try { if (await refreshShow(s.id)) n++; } catch (e) { console.warn('Aggiornamento non riuscito', s.title, e); }
        onProgress?.(n, list.length);
      }
    } finally { refreshing = false; }
    return n;
  }

  /* ---------------------------------------------------------- liste */
  function createList(name) {
    const id = 'l-' + Date.now().toString(36);
    commit(`Lista «${name}» creata`, L => { L.lists.push({ id, name, items: [], createdAt: nowIso() }); });
    return id;
  }
  function createListWith(name, refs) {
    const id = 'l-' + Date.now().toString(36);
    commit(`Lista «${name}» creata con ${Fmt.plural(refs.length, 'titolo', 'titoli')}`, L => { L.lists.push({ id, name, items: [...refs], createdAt: nowIso() }); });
    return id;
  }
  function renameList(id, name) {
    const l = lib.lists.find(x => x.id === id);
    commit('Lista rinominata', () => { l.name = name; });
  }
  function deleteList(id) {
    const l = lib.lists.find(x => x.id === id);
    commit(`Lista «${l.name}» eliminata`, L => { L.lists = L.lists.filter(x => x !== l); });
  }
  function toggleInList(id, ref, on) {
    const l = lib.lists.find(x => x.id === id);
    const has = l.items.includes(ref);
    if (on === has) return;
    commit(has ? `Tolto da «${l.name}»` : `Aggiunto a «${l.name}»`, () => {
      l.items = has ? l.items.filter(r => r !== ref) : [ref, ...l.items];
    });
  }
  const listsOf = ref => lib.lists.filter(l => l.items.includes(ref));
  function resolveRef(ref) {
    const [t, ...rest] = ref.split(':');
    const id = rest.join(':');
    const item = t === 'm' ? movie(id) : show(id);
    return item ? { type: t, item } : null;
  }

  /* ---------------------------------------------------------- copie di sicurezza automatiche
     Nel browser restano alcune copie della libreria: una al giorno e una prima di ogni operazione
     importante (importare un backup, cancellare tutto, ripristinare). Si possono ripristinare da Impostazioni. */
  const SNAP_REASON = { auto: 'Copia del giorno', import: 'Prima di importare un backup', restore: 'Prima di un ripristino', link: 'Prima del collegamento a TMDB', reset: 'Prima di cancellare tutto', sync: 'Prima di una sincronizzazione' };
  const snapList = async () => (await DB.get('snapidx').catch(() => null)) || [];
  async function snapshot(reason) {
    if (!lib || (!lib.movies.length && !lib.shows.length)) return;
    try {
      const at = nowIso(), old = await snapList();
      // chiave unica anche per due copie nello stesso secondo (es. copia del giorno e collegamento)
      let k = 'snap:' + new Date().toISOString();
      while (old.some(x => x.k === k)) k += '+';
      await DB.set(k, lib);
      const idx = [{ k, at, reason, movies: lib.movies.length, shows: lib.shows.length, lists: lib.lists.length }, ...old.filter((x, i, a) => a.findIndex(y => y.k === x.k) === i)]
        .sort((a, b) => b.at.localeCompare(a.at));
      // tengo le 3 più recenti e la più recente di ognuno degli ultimi 7 giorni con copie
      const keep = new Set(idx.slice(0, 3).map(x => x.k)), days = new Set();
      for (const x of idx) { const d = localDay(x.at); if (!days.has(d) && days.size < 7) { days.add(d); keep.add(x.k); } }
      await DB.set('snapidx', idx.filter(x => keep.has(x.k)));
      for (const x of idx) if (!keep.has(x.k)) await DB.del(x.k).catch(() => {});
    } catch (e) { console.warn('Copia di sicurezza non riuscita', e); }
  }
  async function dailySnapshot() {
    const idx = await snapList();
    if (!idx.length || Date.now() - new Date(idx[0].at) > 20 * 3600e3) await snapshot('auto');
  }
  async function restoreSnapshot(k) {
    const L = await DB.get(k);
    if (!L || !Array.isArray(L.movies)) throw new Error('Copia non trovata');
    await snapshot('restore');
    await window.Sync?.forgetBase(); // alla prossima sincronizzazione unisco, senza togliere niente dall'altro dispositivo
    commit(`Ripristinata la copia: ${Fmt.plural(L.movies.length, 'film', 'film')} e ${Fmt.plural(L.shows.length, 'serie', 'serie')}`, () => { lib = L; migrate(); });
  }

  /* ---------------------------------------------------------- sincronizzazione tra dispositivi
     Nel file condiviso vanno solo i dati tuoi (stato, visioni, episodi visti, voti, note, preferiti, liste)
     più quello che serve a riconoscere il titolo: trame, attori, generi... ogni dispositivo li riscarica da TMDB. */
  const SYNC_ID = new Set(['id', 'db', 'tmdb', 'tmdbTv', 'imdb', 'tvdb', 'title', 'year', 'poster', 'manual']);
  const NO_SYNC_ALWAYS = new Set(['metaAt', 'upTry', 'upV', 'epsFetchedAt', 'tmdbTry', 'tmdbWhy', 'linkV']);
  // attenzione: per i film «status» (visto / da vedere) e «rating» (le tue stelle) sono dati tuoi, per le serie no
  const NO_SYNC = {
    m: new Set([...MOVIE_META, ...NO_SYNC_ALWAYS].filter(k => !SYNC_ID.has(k))),
    s: new Set([...SHOW_META, ...NO_SYNC_ALWAYS].filter(k => !SYNC_ID.has(k))),
  };
  const isManualItem = x => !!x.manual || !x.db; // inserito a mano: non c'è da dove riscaricarlo, va tutto
  const synced = (x, k, kind) => isManualItem(x) ? !NO_SYNC_ALWAYS.has(k) : !NO_SYNC[kind].has(k);
  function syncView() {
    const strip = kind => x => { const o = {}; for (const k of Object.keys(x)) if (synced(x, k, kind) && x[k] !== undefined) o[k] = x[k]; return o; };
    const eps = {};
    for (const s of lib.shows) if (isManualItem(s) && EPS[String(s.id)]?.length) eps[String(s.id)] = EPS[String(s.id)];
    return JSON.parse(JSON.stringify({ movies: lib.movies.map(strip('m')), shows: lib.shows.map(strip('s')), lists: lib.lists, eps }));
  }
  /** applica la libreria unita; restituisce quanti titoli sono arrivati nuovi */
  async function applySync(v) {
    for (const [id, list] of Object.entries(v.eps || {})) if (JSON.stringify(EPS[id] || null) !== JSON.stringify(list)) await storeEps(id, list);
    let added = 0;
    const fit = (cur, arr, kind) => arr.map(sx => {
      const x = cur.get(String(sx.id));
      if (!x) { added++; return JSON.parse(JSON.stringify(sx)); }
      for (const k of Object.keys(x)) if (synced(sx, k, kind) && !(k in sx)) delete x[k];
      return Object.assign(x, JSON.parse(JSON.stringify(sx)));
    });
    commit('', L => {
      L.movies = fit(new Map(L.movies.map(m => [String(m.id), m])), v.movies, 'm');
      L.shows = fit(new Map(L.shows.map(s => [String(s.id), s])), v.shows, 's');
      L.lists = JSON.parse(JSON.stringify(v.lists || []));
      migrate();
    }, { undo: false, silent: true });
    undoStack.length = 0; // gli «Annulla» di prima non valgono più
    return added;
  }

  /* ---------------------------------------------------------- backup */
  /** con withEpisodes il backup contiene anche gli elenchi degli episodi (utile per passare al telefono) */
  const exportObj = (withEpisodes = false) => ({
    app: 'cineteca', version: 1, exportedAt: nowIso(), library: lib,
    ...(API.hasKey() || window.Sync?.exportCfg() ? { settings: { ...(API.hasKey() ? { tmdbKey: API.getKey() } : {}), ...(window.Sync?.exportCfg() ? { sync: window.Sync.exportCfg() } : {}) } } : {}),
    ...(withEpisodes ? { episodes: Object.fromEntries(lib.shows.filter(s => EPS[String(s.id)]).map(s => [String(s.id), EPS[String(s.id)]])) } : {}),
  });
  const exportText = (withEpisodes = false) => JSON.stringify(exportObj(withEpisodes));
  async function importData(obj) {
    const L = obj && (obj.library || obj);
    if (!L || !Array.isArray(L.movies) || !Array.isArray(L.shows)) throw new Error('Il file non sembra un backup della Cineteca');
    await snapshot('import');
    if (obj.settings?.tmdbKey && !API.hasKey()) API.setKey(obj.settings.tmdbKey);
    if (window.Sync) { if (obj.settings?.sync && !Sync.cfg) await Sync.adopt(obj.settings.sync); else await Sync.forgetBase(); }
    if (obj.episodes && typeof obj.episodes === 'object') {
      Object.assign(EPS, obj.episodes);
      await DB.setMany(Object.entries(obj.episodes).map(([id, e]) => ['eps:' + id, e]));
    }
    commit(`Backup importato: ${L.movies.length} film, ${L.shows.length} serie`, () => { lib = L; migrate(); });
  }
  async function resetAll() {
    await snapshot('reset');
    await window.Sync?.disconnect(); // così l'archivio sincronizzato (e l'altro dispositivo) restano com'erano
    clearTimeout(saveT);
    const ks = await DB.keys();
    for (const k of ks) if (k === 'library' || String(k).startsWith('eps:')) await DB.del(k);
  }

  return {
    load, on, onSave, flush, pending, commit, undoLast, get saveState() { return saveState; }, rev: () => rev,
    get ready() { return !!lib; }, get updatedAt() { return lib?.updatedAt; }, syncView, applySync,
    movies, shows, lists, movie, show, eps, info, lastView, firstView, linkLibrary, linkStatus, upgradeMeta,
    addMovie, setMovieStatus, addViewing, removeViewing, removeMovie, relinkMovie, refreshMovies, refreshMovie,
    setRating, setEpRating, toggleFav, setNotes,
    addShow, toggleEp, markNext, markSeason, markUpTo, markAll, manualExtra, setArchived, removeShow, relinkShow, refreshShow, refreshStale,
    createList, createListWith, renameList, deleteList, toggleInList, listsOf, resolveRef,
    exportObj, exportText, importData, resetAll,
    snapshot, dailySnapshot, snapList, restoreSnapshot, SNAP_REASON,
  };
})();
