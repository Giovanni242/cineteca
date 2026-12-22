'use strict';
/* ============================================================
   API
   - TMDB: database principale di film e serie, in italiano (serve una chiave gratuita)
   - Cinemeta (IMDb): voto IMDb e riserva per i titoli che TMDB non ha; nessuna chiave
   - TVmaze: solo per le serie non ancora collegate a TMDB (o se manca la chiave)
   Identificativi usati negli indirizzi dell'app:
     tmdb-123 = TMDB · tt0123456 = IMDb · 12345 = TVmaze (serie vecchie)
   ============================================================ */
const API = (() => {
  const TMDB = 'https://api.themoviedb.org/3';
  const TIMG = 'https://image.tmdb.org/t/p/';
  const CM = 'https://v3-cinemeta.strem.io';
  const TM = 'https://api.tvmaze.com';
  const posterUrl = (id, size = 'medium') => `https://images.metahub.space/poster/${size}/${id}/img`;
  const backdropUrl = (id, size = 'medium') => `https://images.metahub.space/background/${size}/${id}/img`;
  const timg = (path, size) => path ? TIMG + size + path : null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const yearOf = d => d ? parseInt(String(d).slice(0, 4)) || null : null;

  /* ---------- chiave TMDB: in Impostazioni, nel backup o in data/config.js (solo sul computer) */
  const KEY = 'cineteca.tmdbKey';
  let key = '';
  try { key = localStorage.getItem(KEY) || ''; } catch (e) { /* */ }
  if (!key && window.CINETECA_CONFIG?.tmdbKey) {
    key = String(window.CINETECA_CONFIG.tmdbKey).trim();
    try { localStorage.setItem(KEY, key); } catch (e) { /* */ }
  }
  const hasKey = () => !!key;
  const getKey = () => key;
  function setKey(k) {
    key = String(k || '').trim();
    try { if (key) localStorage.setItem(KEY, key); else localStorage.removeItem(KEY); } catch (e) { /* */ }
  }
  async function testKey(k) {
    const r = await fetch(`${TMDB}/configuration?api_key=${encodeURIComponent(String(k).trim())}`);
    return r.ok;
  }

  async function getJson(url) {
    const r = await fetch(url);
    if (r.status === 404) return null;
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return r.json();
  }

  /* ---------- TMDB: al massimo 8 richieste insieme, si riprova se il server chiede di rallentare */
  let active = 0;
  const waiting = [];
  const take = () => active < 8 ? (active++, Promise.resolve()) : new Promise(r => waiting.push(r));
  const give = () => { const next = waiting.shift(); if (next) next(); else active--; };
  async function tmdb(path, params = {}) {
    if (!key) { const e = new Error('Manca la chiave di TMDB'); e.nokey = true; throw e; }
    const u = new URL(TMDB + path);
    u.searchParams.set('api_key', key);
    u.searchParams.set('language', 'it-IT');
    for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
    await take();
    try {
      for (let i = 0; i < 4; i++) {
        let r;
        try { r = await fetch(u); } catch (e) { if (i < 2) { await sleep(800 * (i + 1)); continue; } throw e; }
        if (r.status === 404) return null;
        if (r.status === 429 || r.status >= 500) { await sleep(1000 * (i + 1)); continue; }
        if (r.status === 401) { const e = new Error('La chiave di TMDB non è valida'); e.status = 401; e.nokey = true; throw e; }
        if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
        return r.json();
      }
      throw new Error('TMDB non risponde');
    } finally { give(); }
  }

  // nomi di paesi e lingue in italiano
  const names = type => { try { return new Intl.DisplayNames(['it'], { type }); } catch (e) { return null; } };
  const REGIONS = names('region'), LANGS = names('language');
  const nameOf = (dn, code) => { if (!code) return ''; try { return dn ? dn.of(code) : code; } catch (e) { return code; } };
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

  /** codici TMDB a partire da IMDb o TVDB */
  async function find(id, source) {
    const d = await tmdb(`/find/${encodeURIComponent(id)}`, { external_source: source });
    return { movie: d?.movie_results?.[0] || null, tv: d?.tv_results?.[0] || null };
  }

  /* ---------- film */
  function normMovie(d) {
    const crew = d.credits?.crew || [];
    const vids = (d.videos?.results || []).filter(v => v.site === 'YouTube');
    const tr = vids.find(v => v.type === 'Trailer' && v.iso_639_1 === 'it') || vids.find(v => v.type === 'Trailer') || vids.find(v => v.type === 'Teaser');
    const itRel = (d.release_dates?.results || []).find(r => r.iso_3166_1 === 'IT');
    const itDate = itRel ? itRel.release_dates.map(x => x.release_date).filter(Boolean).sort()[0] : null;
    const imdb = d.imdb_id || d.external_ids?.imdb_id || null;
    const title = d.title || d.original_title;
    return {
      id: imdb || 'tmdb-' + d.id, imdb, tmdb: d.id, db: 'tmdb',
      title, aka: d.original_title && d.original_title !== title ? [d.original_title] : [],
      year: yearOf(d.release_date),
      poster: timg(d.poster_path, 'w342'),
      background: timg(d.backdrop_path, 'w1280'),
      logo: null,
      genres: (d.genres || []).map(g => g.name),
      runtime: d.runtime || null,
      director: crew.filter(c => c.job === 'Director').map(c => c.name),
      cast: (d.credits?.cast || []).slice(0, 8).map(c => c.name),
      plot: d.overview || '',
      tmdbRating: d.vote_count ? Math.round(d.vote_average * 10) / 10 : null,
      country: (d.production_countries || []).map(c => nameOf(REGIONS, c.iso_3166_1)).join(', '),
      trailer: tr ? tr.key : null,
      released: (itDate || d.release_date || '').slice(0, 10) || null,
    };
  }
  /** scheda completa da TMDB; con rating:true aggiunge il voto IMDb (da Cinemeta) */
  async function movieTmdb(id, { rating = true } = {}) {
    const d = await tmdb(`/movie/${id}`, { append_to_response: 'credits,videos,external_ids,release_dates', include_video_language: 'it,en,null' });
    if (!d) return null;
    const m = normMovie(d);
    if (!m.plot) m.plot = (await tmdb(`/movie/${id}`, { language: 'en-US' }).catch(() => null))?.overview || '';
    if (rating && m.imdb) m.imdbRating = await imdbRating(m.imdb, m).catch(() => null);
    return m;
  }
  /** voto IMDb; null se Cinemeta descrive un film diverso */
  async function imdbRating(imdb, ref) {
    const d = await getJson(`${CM}/meta/movie/${imdb}.json`);
    const m = d?.meta;
    if (!m) return null;
    if (ref && !sameWork(ref, { title: m.name, year: parseInt(m.releaseInfo || m.year) || null })) return null;
    return parseFloat(m.imdbRating) || null;
  }
  async function movieCinemeta(imdb) {
    const d = await getJson(`${CM}/meta/movie/${imdb}.json`);
    const m = d?.meta;
    if (!m || !m.name) return null;
    const tr = (m.trailers || []).find(t => t.source);
    return {
      id: imdb, imdb, db: 'imdb', title: m.name, aka: [],
      year: parseInt(m.releaseInfo || m.year) || null,
      poster: posterUrl(imdb),
      background: m.background ? backdropUrl(imdb) : null,
      logo: m.logo || null,
      genres: m.genres || m.genre || [],
      runtime: parseInt(m.runtime) || null,
      director: m.director || [],
      cast: (m.cast || []).slice(0, 8),
      plot: m.description || '',
      imdbRating: parseFloat(m.imdbRating) || null,
      country: m.country || '',
      trailer: tr ? tr.source : null,
      released: (m.released || '').slice(0, 10) || null,
    };
  }
  /** scheda di un film dal suo identificativo (tmdb-123 o tt0123456) */
  async function movieById(id) {
    id = String(id);
    const t = /^tmdb-(\d+)$/.exec(id);
    if (t) return movieTmdb(+t[1]);
    if (/^tt\d+$/.test(id)) {
      if (key) { const f = await find(id, 'imdb_id'); if (f.movie) return movieTmdb(f.movie.id); }
      return movieCinemeta(id);
    }
    return null;
  }
  async function searchMoviesImdb(q) {
    const d = await getJson(`${CM}/catalog/movie/top/search=${encodeURIComponent(q)}.json`);
    return (d?.metas || []).filter(m => /^tt\d+$/.test(m.id))
      .map(m => ({ id: m.id, imdb: m.id, db: 'imdb', title: m.name, year: parseInt(m.releaseInfo || m.year) || null, poster: posterUrl(m.id) }));
  }
  async function searchMovies(q) {
    if (!key) return searchMoviesImdb(q);
    const d = await tmdb('/search/movie', { query: q, include_adult: 'false' });
    return (d?.results || []).map(r => ({
      id: 'tmdb-' + r.id, tmdb: r.id, db: 'tmdb', title: r.title || r.original_title,
      orig: r.original_title && r.original_title !== r.title ? r.original_title : '',
      year: yearOf(r.release_date), poster: timg(r.poster_path, 'w185'),
    }));
  }
  /** abbina a TMDB un film della libreria: col codice IMDb, altrimenti per titolo e anno */
  async function matchMovie(m) {
    let id = null;
    if (m.imdb) id = (await find(m.imdb, 'imdb_id')).movie?.id || m.tmdb || null;
    else if (m.tmdb) id = m.tmdb;
    else {
      for (const q of [m.title, ...(m.aka || [])].filter(Boolean).slice(0, 3)) {
        const d = await tmdb('/search/movie', { query: q });
        const best = (d?.results || [])
          .filter(r => !m.year || !r.release_date || Math.abs(yearOf(r.release_date) - m.year) <= 1)
          .map(r => ({ r, s: Math.max(titleSim(q, r.title), titleSim(q, r.original_title)) }))
          .sort((a, b) => b.s - a.s)[0];
        if (best && best.s >= 0.75) { id = best.r.id; break; }
      }
    }
    return id ? movieTmdb(id, { rating: false }) : null;
  }

  /* ---------- serie */
  // «Giovanni Falcone» e «Giovanni Falcone - L'uomo che sfidò Cosa Nostra»: stesso inizio, almeno due parole
  const prefixSim = (q, t) => q.trim().split(/\s+/).length >= 2 && titleKey(t).startsWith(titleKey(q)) ? 0.8 : 0;
  const TV_STATUS = { 'Returning Series': 'Running', Ended: 'Ended', Canceled: 'Ended', 'In Production': 'In Development', Planned: 'In Development', Pilot: 'In Development' };
  function normTv(d) {
    const status = TV_STATUS[d.status] || d.status || '';
    const title = d.name || d.original_name;
    return {
      id: 'tmdb-' + d.id, tmdb: d.id, db: 'tmdb',
      tvdb: d.external_ids?.tvdb_id || null, imdb: d.external_ids?.imdb_id || null,
      title, aka: d.original_name && d.original_name !== title ? [d.original_name] : [],
      year: yearOf(d.first_air_date),
      poster: timg(d.poster_path, 'w342'), posterHi: timg(d.poster_path, 'w780'),
      background: timg(d.backdrop_path, 'w1280'),
      genres: (d.genres || []).map(g => g.name),
      status,
      network: (d.networks || [])[0]?.name || '',
      country: nameOf(REGIONS, (d.origin_country || [])[0]),
      language: cap(nameOf(LANGS, d.original_language)),
      runtime: (d.episode_run_time || [])[0] || d.last_episode_to_air?.runtime || d.next_episode_to_air?.runtime || null,
      summary: d.overview || '',
      rating: d.vote_count ? Math.round(d.vote_average * 10) / 10 : null,
      premiered: d.first_air_date || null,
      ended: status === 'Ended' ? (d.last_air_date || null) : null,
    };
  }
  /** scheda completa + episodi (le stagioni a gruppi di 20 per richiesta; gli speciali restano fuori) */
  async function tvTmdb(id) {
    const d = await tmdb(`/tv/${id}`, { append_to_response: 'external_ids' });
    if (!d) return null;
    if (!d.overview) d.overview = (await tmdb(`/tv/${id}`, { language: 'en-US' }).catch(() => null))?.overview || '';
    const show = normTv(d);
    const nums = (d.seasons || []).map(s => s.season_number).filter(n => n > 0);
    const groups = [];
    for (let i = 0; i < nums.length; i += 20) groups.push(nums.slice(i, i + 20));
    const parts = await Promise.all(groups.map(g => tmdb(`/tv/${id}`, { append_to_response: g.map(n => 'season/' + n).join(',') })));
    const episodes = [];
    groups.forEach((g, i) => {
      for (const n of g) for (const e of parts[i]?.['season/' + n]?.episodes || []) {
        episodes.push([e.id, e.season_number, e.episode_number, e.name || '', e.air_date || '', '', e.runtime || show.runtime || null]);
      }
    });
    return { show, episodes };
  }
  /** TMDB; se IMDb ha molti più episodi (succede con le soap italiane) gli episodi arrivano da IMDb */
  async function tvBest(id) {
    const t = await tvTmdb(id);
    if (!t || !t.show.imdb) return t;
    const c = await seriesCinemeta(t.show.imdb).catch(() => null);
    const n = l => l.filter(e => e[1] > 0).length;
    if (c && n(c.episodes) >= Math.max(n(t.episodes) * 1.25, n(t.episodes) + 10)) {
      return { show: { ...t.show, db: 'imdb', runtime: t.show.runtime || c.show.runtime }, episodes: c.episodes };
    }
    return t;
  }
  async function seriesCinemeta(imdb) {
    const d = await getJson(`${CM}/meta/series/${imdb}.json`);
    const m = d?.meta;
    if (!m || !m.name) return null;
    const runtime = parseInt(m.runtime) || null;
    const status = m.status === 'Ended' ? 'Ended' : m.status ? 'Running' : '';
    return {
      show: {
        id: imdb, imdb, db: 'imdb', title: m.name, aka: [],
        year: parseInt(m.releaseInfo || m.year) || null,
        poster: posterUrl(imdb), posterHi: posterUrl(imdb, 'large'),
        background: m.background ? backdropUrl(imdb) : null,
        genres: m.genres || m.genre || [], status, network: '', country: m.country || '', language: '',
        runtime, summary: m.description || '', rating: parseFloat(m.imdbRating) || null,
        premiered: (m.released || '').slice(0, 10) || null, ended: null,
      },
      episodes: (m.videos || []).filter(v => v.season > 0 && v.episode != null)
        .map(v => [v.id, v.season, v.episode, v.name || v.title || '', (v.released || '').slice(0, 10), '', runtime]),
    };
  }
  async function searchShowsImdb(q) {
    const d = await getJson(`${CM}/catalog/series/top/search=${encodeURIComponent(q)}.json`);
    return (d?.metas || []).filter(m => /^tt\d+$/.test(m.id))
      .map(m => ({ id: m.id, imdb: m.id, db: 'imdb', title: m.name, year: parseInt(m.releaseInfo || m.year) || null, poster: posterUrl(m.id), network: '' }));
  }
  async function searchShows(q) {
    if (!key) return searchShowsTvmaze(q);
    const d = await tmdb('/search/tv', { query: q });
    return (d?.results || []).map(r => ({
      id: 'tmdb-' + r.id, tmdb: r.id, db: 'tmdb', title: r.name || r.original_name,
      orig: r.original_name && r.original_name !== r.name ? r.original_name : '',
      year: yearOf(r.first_air_date), poster: timg(r.poster_path, 'w185'),
      network: nameOf(REGIONS, (r.origin_country || [])[0]),
    }));
  }
  /** scheda + episodi dal suo identificativo (tmdb-123, tt0123456 o, per le serie vecchie, TVmaze) */
  async function showById(id) {
    id = String(id);
    const t = /^tmdb-(\d+)$/.exec(id);
    if (t) return tvBest(+t[1]);
    if (/^tt\d+$/.test(id)) {
      if (key) { const f = await find(id, 'imdb_id'); if (f.tv) return tvBest(f.tv.id); }
      return seriesCinemeta(id);
    }
    if (/^\d+$/.test(id)) return showTvmaze(id);
    return null;
  }
  /** abbina a TMDB una serie della libreria: con TVDB o IMDb, altrimenti per titolo */
  async function matchShow(s) {
    let id = null;
    if (s.tvdb) id = (await find(s.tvdb, 'tvdb_id')).tv?.id || null;
    if (!id && s.imdb) id = (await find(s.imdb, 'imdb_id')).tv?.id || null;
    if (!id) {
      for (const q of [s.title, ...(s.aka || [])].filter(Boolean).slice(0, 3)) {
        const d = await tmdb('/search/tv', { query: q });
        const best = (d?.results || [])
          .filter(r => !s.year || !r.first_air_date || Math.abs(yearOf(r.first_air_date) - s.year) <= 1)
          .map(r => ({ r, s: Math.max(titleSim(q, r.name), titleSim(q, r.original_name), prefixSim(q, r.name), prefixSim(q, r.original_name)) }))
          .sort((a, b) => b.s - a.s)[0];
        if (best && best.s >= 0.75) { id = best.r.id; break; }
      }
    }
    return id ? tvBest(id) : null;
  }

  /* ---------- TVmaze: serie aggiunte prima di TMDB, o senza chiave */
  let tmChain = Promise.resolve();
  let tmLast = 0;
  function tm(path) { // circa 20 richieste ogni 10 secondi: in fila
    const p = tmChain.then(async () => {
      const wait = Math.max(0, tmLast + 350 - Date.now());
      if (wait) await sleep(wait);
      tmLast = Date.now();
      for (let i = 0; i < 3; i++) {
        try { return await getJson(TM + path); } catch (e) {
          if (e.status === 429 || !e.status) { await sleep(1500 * (i + 1)); continue; }
          throw e;
        }
      }
      throw new Error('TVmaze non risponde');
    });
    tmChain = p.catch(() => {});
    return p;
  }
  const stripHtml = html => html ? (new DOMParser().parseFromString(html, 'text/html').body.textContent || '').trim() : '';
  async function searchShowsTvmaze(q) {
    const d = await tm(`/search/shows?q=${encodeURIComponent(q)}`);
    return (d || []).map(({ show: s }) => ({
      id: s.id, db: 'tvmaze', title: s.name, year: yearOf(s.premiered),
      poster: s.image?.medium || null, network: (s.network || s.webChannel)?.name || '',
    }));
  }
  async function showTvmaze(id) {
    const s = await tm(`/shows/${id}?embed[]=episodes&embed[]=images`);
    if (!s) return null;
    const imgs = s._embedded?.images || [];
    const bg = imgs.find(i => i.type === 'background' && i.main) || imgs.find(i => i.type === 'background');
    const net = s.network || s.webChannel || {};
    const rt = s.runtime || s.averageRuntime || null;
    return {
      show: {
        id: s.id, db: 'tvmaze', tvdb: s.externals?.thetvdb || null, imdb: s.externals?.imdb || null,
        title: s.name, aka: [], year: yearOf(s.premiered),
        poster: s.image?.medium || null, posterHi: s.image?.original || null,
        background: bg ? (bg.resolutions.medium?.url || bg.resolutions.original?.url) : null,
        genres: s.genres || [], status: s.status, network: net.name || '', country: net.country?.name || '',
        language: s.language || '', runtime: rt, summary: stripHtml(s.summary), rating: s.rating?.average || null,
        premiered: s.premiered || null, ended: s.ended || null,
      },
      episodes: (s._embedded?.episodes || []).filter(e => e.number != null)
        .map(e => [e.id, e.season, e.number, e.name || '', e.airdate || '', e.airstamp || '', e.runtime || rt || 0]),
    };
  }

  return {
    hasKey, getKey, setKey, testKey,
    searchMovies, searchMoviesImdb, movieById, matchMovie,
    searchShows, searchShowsImdb, showById, matchShow,
    posterUrl, backdropUrl,
  };
})();
