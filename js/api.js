'use strict';
/* ============================================================
   API
   - TMDB: database principale di film, serie e persone, in italiano (serve una chiave gratuita)
   - Cinemeta (IMDb): voto IMDb e riserva per i titoli che TMDB non ha; nessuna chiave
   - TVmaze: episodi delle serie per cui è più completo di TMDB (o se manca la chiave)
   Identificativi usati negli indirizzi dell'app:
     tmdb-123 = TMDB · tmdbtv-123 = film che TMDB elenca come serie (miniserie TV)
     tt0123456 = IMDb · 12345 = TVmaze (serie vecchie)
   ============================================================ */
const API = (() => {
  const TMDB = 'https://api.themoviedb.org/3';
  const TIMG = 'https://image.tmdb.org/t/p/';
  const CM = 'https://v3-cinemeta.strem.io';
  const TM = 'https://api.tvmaze.com';
  const posterUrl = (id, size = 'medium') => `https://images.metahub.space/poster/${size}/${id}/img`;
  const backdropUrl = (id, size = 'medium') => `https://images.metahub.space/background/${size}/${id}/img`;
  const timg = (path, size) => path ? TIMG + size + path : null;
  /** immagine da un percorso di TMDB ('/abc.jpg') o da un indirizzo completo */
  const img = (p, size = 'w185') => !p ? null : /^https?:/.test(p) ? p : TIMG + size + p;
  const META_V = 3; // 3: numero di voti TMDB, voto IMDb delle serie, anno di TMDB
/** generi sempre in italiano, qualunque sia la fonte (TMDB, Cinemeta, TVmaze) */
const GENRES_IT = {
  'televisione film': 'Film TV', 'TV Movie': 'Film TV', Action: 'Azione', Adventure: 'Avventura', Animation: 'Animazione', Comedy: 'Commedia',
  Documentary: 'Documentario', Drama: 'Dramma', Family: 'Famiglia', History: 'Storia', Music: 'Musica', Mystery: 'Mistero',
  'Sci-Fi': 'Fantascienza', 'Science-Fiction': 'Fantascienza', 'Science Fiction': 'Fantascienza', War: 'Guerra', Biography: 'Biografico',
  Sports: 'Sport', Children: 'Bambini', Kids: 'Bambini', Supernatural: 'Soprannaturale', Espionage: 'Spionaggio', Legal: 'Legale',
  Medical: 'Medico', Food: 'Cucina', Travel: 'Viaggi', Nature: 'Natura', Adult: 'Adulti', 'Action & Adventure': 'Azione e avventura',
  'Sci-Fi & Fantasy': 'Fantascienza e fantasy', 'War & Politics': 'Guerra e politica', News: 'Notizie', Talk: 'Talk show',
  'Talk-Show': 'Talk show', 'Game-Show': 'Quiz', 'Reality-TV': 'Reality', 'Film-Noir': 'Noir',
};
const genresIt = list => [...new Set((list || []).map(g => {
  const n = GENRES_IT[g] || String(g || '').trim();
  return n && n[0].toUpperCase() + n.slice(1);
}).filter(Boolean))]; // versione dei dati: con la 2 arrivano cast con le foto, saga, temi, case di produzione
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

  /* ---------- persone nei titoli: [id, nome, ruolo, foto] (per le serie anche il numero di episodi) */
  const JOBS = { Director: 'Regia', Screenplay: 'Sceneggiatura', Writer: 'Sceneggiatura', Story: 'Soggetto', Novel: 'Romanzo', 'Original Music Composer': 'Musiche', 'Director of Photography': 'Fotografia', Creator: 'Ideazione' };
  const castOf = (list, n = 15) => (list || []).slice(0, n).map(c => {
    const r = [c.id, c.name, c.character || c.roles?.[0]?.character || '', c.profile_path || ''];
    if (c.total_episode_count) r.push(c.total_episode_count);
    return r;
  });
  function crewOf(list, n = 8) {
    const out = [], seen = new Set();
    for (const c of list || []) {
      const j = JOBS[c.job];
      if (!j || seen.has(c.id + j)) continue;
      seen.add(c.id + j);
      out.push([c.id, c.name, j, c.profile_path || '']);
    }
    const rank = j => ['Ideazione', 'Regia'].includes(j) ? 0 : 1;
    return out.sort((a, b) => rank(a[2]) - rank(b[2])).slice(0, n);
  }
  function trailerOf(d) {
    const vids = (d.videos?.results || []).filter(v => v.site === 'YouTube');
    const tr = vids.find(v => v.type === 'Trailer' && v.iso_639_1 === 'it') || vids.find(v => v.type === 'Trailer') || vids.find(v => v.type === 'Teaser');
    return tr ? tr.key : null;
  }

  /* ---------- film */
  function normMovie(d) {
    const crew = d.credits?.crew || [];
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
      genres: genresIt((d.genres || []).map(g => g.name)),
      runtime: d.runtime || null,
      director: crew.filter(c => c.job === 'Director').map(c => c.name),
      cast: (d.credits?.cast || []).slice(0, 12).map(c => c.name),
      plot: d.overview || '',
      tmdbRating: d.vote_count ? Math.round(d.vote_average * 10) / 10 : null,
      tmdbVotes: d.vote_count || 0,
      country: (d.production_countries || []).map(c => nameOf(REGIONS, c.iso_3166_1)).join(', '),
      trailer: trailerOf(d),
      released: (itDate || d.release_date || '').slice(0, 10) || null,
      people: { cast: castOf(d.credits?.cast), crew: crewOf(crew) },
      coll: d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: d.belongs_to_collection.name, poster: d.belongs_to_collection.poster_path || '', bg: d.belongs_to_collection.backdrop_path || '' } : null,
      studios: (d.production_companies || []).slice(0, 3).map(c => c.name),
      kw: (d.keywords?.keywords || []).map(k => k.id),
      orig: d.original_title || '', lang: d.original_language || '',
      metaV: META_V,
    };
  }
  /** scheda completa da TMDB; con rating:true aggiunge il voto IMDb (da Cinemeta) */
  async function movieTmdb(id, { rating = true } = {}) {
    const d = await tmdb(`/movie/${id}`, { append_to_response: 'credits,videos,external_ids,release_dates,keywords', include_video_language: 'it,en,null' });
    if (!d) return null;
    const m = normMovie(d);
    if (!m.plot) m.plot = (await tmdb(`/movie/${id}`, { language: 'en-US' }).catch(() => null))?.overview || '';
    if (rating && m.imdb) m.imdbRating = await imdbRating(m.imdb, m).catch(() => null);
    return m;
  }
  /** film che TMDB elenca come serie (miniserie e film TV in due puntate): scheda da film */
  async function movieTv(id, { rating = true } = {}) {
    const d = await tmdb(`/tv/${id}`, { append_to_response: 'credits,aggregate_credits,external_ids,videos,keywords', include_video_language: 'it,en,null' });
    if (!d) return null;
    if (!d.overview) d.overview = (await tmdb(`/tv/${id}`, { language: 'en-US' }).catch(() => null))?.overview || '';
    const imdb = d.external_ids?.imdb_id || null;
    const title = d.name || d.original_name;
    const per = (d.episode_run_time || [])[0] || d.last_episode_to_air?.runtime || null;
    const crew = [
      ...(d.created_by || []).map(c => ({ ...c, job: 'Creator' })),
      ...(d.credits?.crew || []),
      ...(d.aggregate_credits?.crew || []).flatMap(c => (c.jobs || []).map(j => ({ ...c, job: j.job }))),
    ];
    const people = { cast: castOf(d.aggregate_credits?.cast?.length ? d.aggregate_credits.cast : d.credits?.cast).map(c => c.slice(0, 4)), crew: crewOf(crew) };
    const m = {
      id: imdb || 'tmdbtv-' + d.id, imdb, tmdb: d.id, tmdbTv: true, db: 'tmdb',
      title, aka: d.original_name && d.original_name !== title ? [d.original_name] : [],
      year: yearOf(d.first_air_date),
      poster: timg(d.poster_path, 'w342'), background: timg(d.backdrop_path, 'w1280'), logo: null,
      genres: genresIt((d.genres || []).map(g => g.name)),
      runtime: per ? per * (d.number_of_episodes || 1) : null,
      director: people.crew.filter(c => c[2] === 'Regia').map(c => c[1]),
      cast: people.cast.slice(0, 12).map(c => c[1]),
      plot: d.overview || '',
      tmdbRating: d.vote_count ? Math.round(d.vote_average * 10) / 10 : null,
      country: (d.origin_country || []).map(c => nameOf(REGIONS, c)).join(', '),
      trailer: trailerOf(d),
      released: d.first_air_date || null,
      people, studios: (d.production_companies || []).slice(0, 3).map(c => c.name),
      kw: (d.keywords?.results || []).map(k => k.id),
      orig: d.original_name || '', lang: d.original_language || '',
      metaV: META_V,
    };
    if (rating && imdb) m.imdbRating = await imdbRating(imdb, m, 'series').catch(() => null);
    return m;
  }
  /** voto IMDb; null se Cinemeta descrive un film diverso */
  async function imdbRating(imdb, ref, type = 'movie') {
    const d = await getJson(`${CM}/meta/${type}/${imdb}.json`);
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
      genres: genresIt(m.genres || m.genre),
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
    const tv = /^tmdbtv-(\d+)$/.exec(id);
    if (tv) return movieTv(+tv[1]);
    if (/^tt\d+$/.test(id)) {
      if (key) {
        const f = await find(id, 'imdb_id');
        if (f.movie) return movieTmdb(f.movie.id);
        if (f.tv) return movieTv(f.tv.id);
      }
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
    let d;
    try { d = await tmdb('/search/movie', { query: q, include_adult: 'false' }); } catch (e) { if (e.nokey) return searchMoviesImdb(q); throw e; }
    return (d?.results || []).map(r => ({
      id: 'tmdb-' + r.id, tmdb: r.id, db: 'tmdb', title: r.title || r.original_title,
      orig: r.original_title && r.original_title !== r.title ? r.original_title : '',
      year: yearOf(r.release_date), poster: timg(r.poster_path, 'w185'),
    }));
  }
  /** abbina a TMDB un film della libreria: col codice IMDb, altrimenti per titolo e anno */
  async function matchMovie(m) {
    let id = null;
    if (m.imdb) {
      const f = await find(m.imdb, 'imdb_id');
      id = f.movie?.id || m.tmdb || null;
      if (!id && f.tv) return movieTv(f.tv.id, { rating: false }); // per TMDB è una miniserie
    } else if (m.tmdb) id = m.tmdb;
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
      genres: genresIt((d.genres || []).map(g => g.name)),
      status,
      network: (d.networks || [])[0]?.name || '',
      country: nameOf(REGIONS, (d.origin_country || [])[0]),
      language: cap(nameOf(LANGS, d.original_language)),
      runtime: (d.episode_run_time || [])[0] || d.last_episode_to_air?.runtime || d.next_episode_to_air?.runtime || null,
      summary: d.overview || '',
      rating: d.vote_count ? Math.round(d.vote_average * 10) / 10 : null,
      votes: d.vote_count || 0,
      premiered: d.first_air_date || null,
      ended: status === 'Ended' ? (d.last_air_date || null) : null,
      people: {
        cast: castOf(d.aggregate_credits?.cast?.length ? d.aggregate_credits.cast : d.credits?.cast),
        crew: crewOf((d.created_by || []).map(c => ({ ...c, job: 'Creator' })), 4),
      },
      kw: (d.keywords?.results || []).map(k => k.id),
      metaV: META_V,
    };
  }
  /** scheda completa + episodi (le stagioni a gruppi di 20 per richiesta; gli speciali restano fuori) */
  async function tvTmdb(id) {
    const d = await tmdb(`/tv/${id}`, { append_to_response: 'external_ids,aggregate_credits,keywords' });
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
    t.show.imdbRating = c?.show.imdbRating || null;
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
        genres: genresIt(m.genres || m.genre), status, network: '', country: m.country || '', language: '',
        runtime, summary: m.description || '', rating: parseFloat(m.imdbRating) || null, imdbRating: parseFloat(m.imdbRating) || null,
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
    let d;
    try { d = await tmdb('/search/tv', { query: q }); } catch (e) { if (e.nokey) return searchShowsTvmaze(q); throw e; }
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
    const s = await tm(`/shows/${id}?embed[]=episodes&embed[]=images&embed[]=cast`);
    if (!s) return null;
    const imdbR = s.externals?.imdb ? await imdbRating(s.externals.imdb, null, 'series').catch(() => null) : null;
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
        genres: genresIt(s.genres), status: s.status, network: net.name || '', country: net.country?.name || '',
        language: s.language || '', runtime: rt, summary: stripHtml(s.summary), rating: s.rating?.average || null, imdbRating: imdbR,
        premiered: s.premiered || null, ended: s.ended || null,
        people: { cast: (s._embedded?.cast || []).slice(0, 15).map(c => [null, c.person?.name || '', c.character?.name || '', c.person?.image?.medium || '']), crew: [] },
        metaV: META_V,
      },
      episodes: (s._embedded?.episodes || []).filter(e => e.number != null)
        .map(e => [e.id, e.season, e.number, e.name || '', e.airdate || '', e.airstamp || '', e.runtime || rt || 0]),
    };
  }

  /** episodi da TVmaze (più completo per questa serie), titolo, immagini, trama e cast da TMDB */
  async function showHybrid(tvmazeId, tmdbId) {
    const t = await showTvmaze(tvmazeId);
    if (!t || !tmdbId || !key) return t;
    const d = await tmdb(`/tv/${tmdbId}`, { append_to_response: 'external_ids,aggregate_credits,keywords' }).catch(() => null);
    if (!d) return t;
    if (!d.overview) d.overview = (await tmdb(`/tv/${tmdbId}`, { language: 'en-US' }).catch(() => null))?.overview || '';
    const show = normTv(d);
    for (const k of ['status', 'premiered', 'ended', 'runtime', 'tvdb', 'imdb', 'imdbRating']) show[k] = t.show[k] ?? show[k];
    show.id = t.show.id; show.db = 'tvmaze';
    return { show, episodes: t.episodes };
  }

  /* ---------- dettagli degli episodi (voto, trama, immagine), per numero «stagione x episodio».
     Dalla stessa fonte degli episodi della serie: TVmaze, IMDb (Cinemeta) o TMDB. */
  /** tutti gli episodi di una serie TMDB (20 stagioni per richiesta) */
  async function tmdbAllEpisodes(id) {
    const d = await tmdb(`/tv/${id}`);
    if (!d) throw new Error('offline');
    const nums = (d.seasons || []).map(x => x.season_number).filter(n => n > 0);
    const all = [];
    for (let i = 0; i < nums.length; i += 20) {
      const g = nums.slice(i, i + 20);
      const part = await tmdb(`/tv/${id}`, { append_to_response: g.map(n => 'season/' + n).join(',') }).catch(() => null);
      for (const n of g) all.push(...(part?.['season/' + n]?.episodes || []));
    }
    return all;
  }
  const tmdbEp = e => ({ r: e.vote_count ? Math.round(e.vote_average * 10) / 10 : null, v: e.vote_count || 0, ov: e.overview || '', st: e.still_path ? timg(e.still_path, 'w300') : '', src: 'TMDB' });
  /** voti, trama e immagine di ogni episodio: mappa "SxE" -> { r: voto su 10, v: numero di voti, ov: trama, st: immagine, src } */
  async function episodeDetails(s) {
    const out = {};
    const put = (sn, en, x) => { if (sn > 0 && en != null) out[sn + 'x' + en] = x; };
    const mix = (k, t) => { // aggiunge il voto TMDB a un episodio già trovato altrove (e la trama in italiano, se c'è)
      const o = out[k]; if (!o) return;
      if (t.r != null) { o.r = t.r; o.v = t.v; o.src = 'TMDB'; }
      if (t.ov) o.ov = t.ov;
      o.st ||= t.st;
    };
    if (s.db === 'tvmaze' && /^\d+$/.test(String(s.id))) {
      const list = await tm(`/shows/${s.id}/episodes`);
      if (!list) throw new Error('offline');
      for (const e of list) put(e.season, e.number, { r: e.rating?.average || null, v: 0, ov: stripHtml(e.summary || ''), st: e.image?.medium || '', src: e.rating?.average ? 'TVmaze' : '' });
      // la numerazione di TVmaze e di TMDB può essere diversa: abbino gli episodi per data di uscita
      if (s.tmdb && key) {
        try {
          const te = (await tmdbAllEpisodes(s.tmdb)).filter(e => e.season_number > 0);
          const byDate = (arr, d) => { const m = new Map(); for (const x of arr) { const k = d(x); if (k) (m.get(k) || m.set(k, []).get(k)).push(x); } return m; };
          const A = byDate(list.filter(e => e.season > 0 && e.number != null), e => e.airdate);
          const B = byDate(te, e => e.air_date);
          let hit = 0;
          for (const [d, a] of A) { const b = B.get(d); if (!b || b.length !== a.length) continue;
            a.forEach((e, i) => { mix(e.season + 'x' + e.number, tmdbEp(b[i])); hit++; }); }
          // nessuna data in comune ma stesse stagioni con lo stesso numero di episodi: abbino per numero
          if (!hit) {
            const cnt = arr => arr.reduce((m, [sn]) => (m[sn] = (m[sn] || 0) + 1, m), {});
            const ca = cnt(list.filter(e => e.season > 0 && e.number != null).map(e => [e.season])), cb = cnt(te.map(e => [e.season_number]));
            if (JSON.stringify(ca) === JSON.stringify(cb)) for (const e of te) mix(e.season_number + 'x' + e.episode_number, tmdbEp(e));
          }
        } catch (e) { /* restano i dati di TVmaze */ }
      }
      return out;
    }
    if (s.db === 'imdb' && s.imdb) {
      const d = await getJson(`${CM}/meta/series/${s.imdb}.json`);
      if (!d?.meta) throw new Error('offline');
      for (const v of d.meta.videos || []) put(v.season, v.episode ?? v.number, { r: null, v: 0, ov: v.overview || v.description || '', st: v.thumbnail || '', src: '' });
      // i voti da TMDB, con la stessa numerazione
      if (s.tmdb && key) { try { for (const e of await tmdbAllEpisodes(s.tmdb)) mix(e.season_number + 'x' + e.episode_number, tmdbEp(e)); } catch (e) { /* solo IMDb */ } }
      return out;
    }
    if (!s.tmdb || !key) return out;
    for (const e of await tmdbAllEpisodes(s.tmdb)) put(e.season_number, e.episode_number, tmdbEp(e));
    return out;
  }

  /* ---------- dove guardarlo (in Italia, dati JustWatch) e titoli consigliati */
  const PROV = [['flatrate', 'In abbonamento'], ['free', 'Gratis'], ['ads', 'Gratis con pubblicità'], ['rent', 'Noleggio o acquisto'], ['buy', 'Noleggio o acquisto']];
  async function extras(kind, id) { // kind: movie | tv
    const [p, r] = await Promise.all([
      tmdb(`/${kind}/${id}/watch/providers`).catch(() => null),
      tmdb(`/${kind}/${id}/recommendations`).catch(() => null),
    ]);
    if (!p && !r) throw new Error('offline');
    const it = p?.results?.IT;
    const groups = [], seen = new Set();
    for (const [k, label] of PROV) {
      const list = (it?.[k] || []).sort((a, b) => a.display_priority - b.display_priority)
        .filter(x => !seen.has(x.provider_id)).map(x => { seen.add(x.provider_id); return { id: x.provider_id, name: x.provider_name, logo: x.logo_path }; });
      if (!list.length) continue;
      const g = groups.find(x => x[0] === label);
      if (g) g[1].push(...list); else groups.push([label, list]);
    }
    const recs = (r?.results || []).filter(x => x.poster_path).slice(0, 18).map(x => ({
      id: 'tmdb-' + x.id, tmdb: x.id, db: 'tmdb',
      title: kind === 'movie' ? x.title || x.original_title : x.name || x.original_name,
      year: yearOf(kind === 'movie' ? x.release_date : x.first_air_date), poster: timg(x.poster_path, 'w342'),
    }));
    return { link: it?.link || null, providers: groups, recs };
  }

  /* ---------- persone */
  const SKIP_TV = [10767, 10763]; // talk show e notiziari: apparizioni come ospite
  async function searchPeople(q) {
    const d = await tmdb('/search/person', { query: q });
    return (d?.results || []).map(r => ({
      id: r.id, name: r.name, profile: r.profile_path || '', dept: r.known_for_department || '', gender: r.gender || 0,
      known: (r.known_for || []).map(k => k.title || k.name).filter(Boolean).slice(0, 3), pop: r.popularity || 0,
    }));
  }
  async function person(id) {
    const d = await tmdb(`/person/${id}`, { append_to_response: 'combined_credits' });
    if (!d) return null;
    let bio = d.biography || '';
    if (!bio) bio = (await tmdb(`/person/${id}`, { language: 'en-US' }).catch(() => null))?.biography || '';
    const credits = [];
    const base = c => ({
      media: c.media_type, id: c.id, title: c.title || c.name || c.original_title || c.original_name || '',
      date: c.release_date || c.first_air_date || '', poster: c.poster_path || '',
      votes: c.vote_count || 0, pop: c.popularity || 0,
    });
    for (const c of d.combined_credits?.cast || []) {
      if (c.media_type === 'tv' && ((c.genre_ids || []).some(g => SKIP_TV.includes(g)) || /^(self|himself|herself|sé stess|se stess)/i.test(c.character || ''))) continue;
      credits.push({ ...base(c), kind: 'cast', role: c.character || '', eps: c.episode_count || 0 });
    }
    for (const c of d.combined_credits?.crew || []) {
      const job = JOBS[c.job] || (c.job === 'Producer' ? 'Produzione' : null);
      if (!job) continue;
      credits.push({ ...base(c), kind: 'crew', role: job, eps: c.episode_count || 0 });
    }
    return {
      id: d.id, name: d.name, profile: d.profile_path || '', bio,
      birthday: d.birthday || null, deathday: d.deathday || null, place: d.place_of_birth || '',
      dept: d.known_for_department || '', gender: d.gender || 0, imdb: d.imdb_id || null, credits,
    };
  }
  /** una saga: tutti i film, in ordine di uscita */
  async function collection(id) {
    const d = await tmdb(`/collection/${id}`);
    if (!d) return null;
    let ov = d.overview || '';
    if (!ov) ov = (await tmdb(`/collection/${id}`, { language: 'en-US' }).catch(() => null))?.overview || '';
    return {
      id: d.id, name: d.name, overview: ov, poster: d.poster_path || '', bg: d.backdrop_path || '',
      parts: (d.parts || []).sort((a, b) => (a.release_date || '9999').localeCompare(b.release_date || '9999'))
        .map(x => ({ id: x.id, title: x.title || x.original_title, year: yearOf(x.release_date), date: x.release_date || '', poster: x.poster_path || '' })),
    };
  }

  return {
    hasKey, getKey, setKey, testKey, img, META_V, genresIt, episodeDetails, findImdb: id => find(id, 'imdb_id'),
    searchMovies, searchMoviesImdb, movieById, matchMovie,
    searchShows, searchShowsImdb, showById, showHybrid, matchShow,
    extras, searchPeople, person, collection,
    posterUrl, backdropUrl,
  };
})();
