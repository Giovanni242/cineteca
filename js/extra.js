'use strict';
/* ============================================================
   Diario (tutto quello che hai visto, giorno per giorno),
   «Cosa guardo stasera?» e titoli condivisi da altre app.
   ============================================================ */
UIS.diary ||= { f: 'all', n: 40 };
UIS.tonight ||= { src: 'new', len: 0 };

/* ---------------------------------------------------------- diario */
function epRange(keys, s) {
  const ks = keys.map(k => k.split('x').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (ks.length === 1) {
    const e = Store.eps(s.id).find(x => x[1] === ks[0][0] && x[2] === ks[0][1]);
    return `${Fmt.ep(ks[0][0], ks[0][1])}${e?.[3] ? ` · ${esc(e[3])}` : ''}`;
  }
  const [a, b] = [ks[0], ks[ks.length - 1]];
  return `${Fmt.plural(ks.length, 'episodio', 'episodi')} · ${a[0] === b[0] ? `${Fmt.ep(a[0], a[1])}–E${pad(b[1])}` : `da ${Fmt.ep(a[0], a[1])} a ${Fmt.ep(b[0], b[1])}`}`;
}
V.diary = () => {
  const D = UIS.diary, f = D.f;
  const days = new Map();
  const day = iso => { const d = localDay(iso); let x = days.get(d); if (!x) days.set(d, x = { m: [], e: new Map(), min: 0 }); return x; };
  if (f !== 'e') for (const m of Store.movies()) for (const w of m.watched) { const x = day(w); x.m.push(m); x.min += m.runtime || 0; }
  if (f !== 'm') for (const s of Store.shows()) {
    const rt = new Map(Store.eps(s.id).map(e => [e[1] + 'x' + e[2], e[6]]));
    for (const [k, w] of Object.entries(s.watched || {})) {
      if (!w) continue;
      const x = day(w);
      let a = x.e.get(s); if (!a) x.e.set(s, a = []);
      a.push(k); x.min += rt.get(k) || s.runtime || 0;
    }
  }
  const keys = [...days.keys()].sort().reverse();
  const seg = `<div class="seg" role="group" aria-label="Mostra">${[['all', 'Tutto'], ['m', 'Film'], ['e', 'Episodi']].map(([v, l]) => `<button type="button" class="${f === v ? 'on' : ''}" data-act="diaryF" data-v="${v}" aria-pressed="${f === v}">${l}</button>`).join('')}</div>`;
  if (!keys.length) return `<div class="page"><div class="page-h"><div><h1>Diario</h1></div>${seg}</div>${emptyBox('Il diario è vuoto', 'Quando segni un film o un episodio come visto, compare qui con la data.')}</div>`;
  // totali per mese (su tutti i giorni, anche quelli non ancora mostrati)
  const months = new Map();
  for (const [d, x] of days) {
    const k = d.slice(0, 7);
    const t = months.get(k) || { m: 0, e: 0, min: 0 };
    t.m += x.m.length; t.e += [...x.e.values()].reduce((a, b) => a + b.length, 0); t.min += x.min;
    months.set(k, t);
  }
  const counts = (m, e) => [m ? Fmt.plural(m, 'film', 'film') : '', e ? Fmt.plural(e, 'episodio', 'episodi') : ''].filter(Boolean).join(' · ');
  let html = '', curMonth = '';
  for (const d of keys.slice(0, D.n)) {
    const x = days.get(d), mk = d.slice(0, 7);
    if (mk !== curMonth) {
      if (curMonth) html += '</div>';
      curMonth = mk;
      const t = months.get(mk), [y, mo] = mk.split('-').map(Number);
      html += `<div class="dy-m"><h2>${MONTHS[mo - 1][0].toUpperCase() + MONTHS[mo - 1].slice(1)} ${y}</h2><small>${counts(t.m, t.e)}${t.min ? ` · ${Fmt.long(t.min)}` : ''}</small></div><div class="dy-month">`;
    }
    const ne = [...x.e.values()].reduce((a, b) => a + b.length, 0);
    const items = [
      ...x.m.map(m => `<a class="dy-i" href="#film/${encodeURIComponent(m.id)}">${poster(m)}<span><b>${esc(m.title)}</b><small>Film${m.year ? ` · ${m.year}` : ''}${m.runtime ? ` · ${Fmt.runtime(m.runtime)}` : ''}</small></span>${m.rating ? `<span class="badge gold">${icon('star')}${fmtR(m.rating)}</span>` : ''}</a>`),
      ...[...x.e.entries()].sort((a, b) => b[1].length - a[1].length).map(([s, ks]) => `<a class="dy-i" href="#serie/${encodeURIComponent(s.id)}">${poster(s)}<span><b>${esc(s.title)}</b><small>${epRange(ks, s)}</small></span></a>`),
    ];
    html += `<section class="dy"><h3 class="dy-h">${esc(Fmt.dayLabel(d))}<small>${counts(x.m.length, ne)}</small></h3><div class="dy-l">${items.join('')}</div></section>`;
  }
  if (curMonth) html += '</div>';
  const more = keys.length > D.n ? `<div class="big-acts" style="justify-content:center;margin-top:18px"><button class="btn" type="button" data-act="diaryMore">Mostra i giorni prima</button></div>` : '';
  return `<div class="page">
    <div class="page-h"><div><h1>Diario</h1><p class="mut" style="margin:4px 0 0">Tutto quello che hai visto, giorno per giorno: ${Fmt.plural(keys.length, 'giorno', 'giorni')}.</p></div>${seg}</div>
    ${html}${more}
  </div>`;
};

/* ---------------------------------------------------------- cosa guardo stasera? */
const Tonight = { cur: null, key: '', recs: null, shown: new Set() };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** film consigliati da TMDB partendo da quelli che ti sono piaciuti di più */
async function tonightRecs() {
  if (Tonight.recs) return Tonight.recs;
  const ms = Store.movies().filter(m => m.status === 'watched' && m.tmdb && !m.tmdbTv);
  const loved = ms.filter(m => m.fav || (m.rating || 0) >= 4);
  const recent = [...ms].sort((a, b) => (Store.lastView(b) || '').localeCompare(Store.lastView(a) || '')).slice(0, 30);
  const seeds = shuffle([...new Set([...shuffle(loved).slice(0, 6), ...shuffle(recent).slice(0, 4)])]).slice(0, 8);
  const found = new Map();
  await Promise.all(seeds.map(async m => {
    try {
      const x = await DB.cached(`x:movie:${m.tmdb}`, 3 * 864e5, () => API.extras('movie', m.tmdb));
      for (const r of x?.recs || []) {
        if (Store.movie(r.id)) continue; // già nella tua Cineteca
        const f = found.get(r.id) || { ...r, n: 0, because: [] };
        f.n++; f.because.push(m.title);
        found.set(r.id, f);
      }
    } catch (e) { /* offline */ }
  }));
  Tonight.recs = [...found.values()].sort((a, b) => b.n - a.n);
  return Tonight.recs;
}
const LEN = [[0, 'Qualsiasi durata'], [105, 'Fino a 1 h 45'], [150, 'Fino a 2 h 30']];
async function tonightPick() {
  const T = UIS.tonight;
  const fits = min => !T.len || (min && min <= T.len);
  const fresh = id => !Tonight.shown.has(id);
  let pool = [];
  if (T.src === 'ep') {
    pool = Store.shows().filter(s => !s.archived).map(s => [s, Store.info(s)]).filter(([, i]) => i.state === 'watching' && i.next)
      .map(([s, i]) => ({ t: 'e', id: 's' + s.id, s, e: i.next, left: i.aired - i.watchedAired }));
  } else if (T.src === 'again') {
    const ms = Store.movies().filter(m => m.status === 'watched' && fits(m.runtime));
    let good = ms.filter(m => m.fav || (m.rating || 0) >= 4);
    if (good.length < 10) good = [...good, ...ms.filter(m => (m.imdbRating || m.tmdbRating || 0) >= 7.5)];
    // meglio quelli che non vedi da tanto
    const old = good.filter(m => Date.now() - new Date(Store.lastView(m) || 0) > 365 * 864e5);
    pool = (old.length >= 5 ? old : good).map(m => ({ t: 'm', id: m.id, m, why: `L'hai visto ${Fmt.ago(Store.lastView(m))}` }));
  } else {
    pool = Store.movies().filter(m => m.status === 'watchlist' && fits(m.runtime)).map(m => ({ t: 'm', id: m.id, m, why: 'È nella tua lista Da vedere' }));
    if (API.hasKey()) {
      const recs = await tonightRecs();
      // i più consigliati prima, ma con un po' di varietà
      pool.push(...recs.slice(0, 60).map(r => ({ t: 'r', id: r.id, r, why: `Perché ti è piaciuto «${r.because[0]}»${r.because.length > 1 ? ` e altri ${r.because.length - 1}` : ''}` })));
    }
  }
  let cand = pool.filter(x => fresh(x.id));
  if (!cand.length && pool.length) { Tonight.shown.clear(); cand = pool; }
  if (!cand.length) return null;
  // per i consigliati controllo durata e trama scaricando la scheda (al massimo qualche tentativo)
  for (const x of shuffle(cand).slice(0, 6)) {
    Tonight.shown.add(x.id);
    if (x.t !== 'r') return x;
    try {
      const d = await DB.cached(`tn:${x.id}`, 30 * 864e5, () => API.movieById(x.id));
      if (!d) continue;
      x.d = d;
      if (fits(d.runtime)) return x;
    } catch (e) { return x; }
  }
  return null;
}
V.tonight = async () => {
  const T = UIS.tonight;
  const key = T.src + ':' + T.len;
  if (!Tonight.cur || Tonight.key !== key) { Tonight.key = key; Tonight.cur = await tonightPick(); }
  const x = Tonight.cur;
  const srcSeg = `<div class="seg" role="group" aria-label="Cosa cerchi">${[['new', 'Un film nuovo'], ['ep', 'Un episodio'], ['again', 'Un film da rivedere']].map(([v, l]) => `<button type="button" class="${T.src === v ? 'on' : ''}" data-act="tonightSrc" data-v="${v}" aria-pressed="${T.src === v}">${l}</button>`).join('')}</div>`;
  const lenSel = T.src === 'ep' ? '' : `<select class="field sm" data-act-change="tonightLen" aria-label="Durata">${LEN.map(([v, l]) => `<option value="${v}" ${T.len === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  let card;
  if (!x) {
    card = emptyBox(T.src === 'ep' ? 'Nessuna serie in corso' : 'Nessun titolo da proporre',
      T.src === 'ep' ? 'Quando inizi una serie, qui ti propongo il prossimo episodio da vedere.' : T.src === 'new' && !API.hasKey() ? 'Aggiungi film a Da vedere, o inserisci la chiave di TMDB in Impostazioni per avere consigli su misura.' : 'Prova con un\'altra durata o un\'altra scelta.');
  } else if (x.t === 'e') {
    const { s, e } = x;
    card = `<div class="tn-card">
      <a class="tn-p" href="#serie/${encodeURIComponent(s.id)}">${poster(s)}</a>
      <div class="tn-i"><span class="tn-why">${icon('tv')} Continua a guardare · ${x.left > 1 ? `te ne mancano ${x.left}` : 'è l\'ultimo uscito'}</span>
        <h2>${esc(s.title)}</h2>
        <div class="tn-meta"><b>${Fmt.ep(e[1], e[2])}</b>${e[3] ? `<span>${esc(e[3])}</span>` : ''}${e[6] || s.runtime ? `<span>${Fmt.runtime(e[6] || s.runtime)}</span>` : ''}</div>
        ${s.summary ? `<p class="tn-plot">${esc(s.summary)}</p>` : ''}
        <div class="big-acts"><button class="btn pri" type="button" data-act="toggleEp" data-id="${esc(s.id)}" data-k="${e[1]}x${e[2]}">${icon('check')} Segna come visto</button><button class="btn" type="button" data-act="tonightNext">${icon('shuffle')} Un'altra serie</button></div>
      </div></div>`;
  } else {
    const m = x.t === 'm' ? x.m : { ...x.r, ...(x.d || {}) };
    const href = `#film/${encodeURIComponent(m.id)}`;
    const rs = ratingsOf(m, 'm');
    card = `<div class="tn-card">
      <a class="tn-p" href="${href}">${poster(m)}</a>
      <div class="tn-i"><span class="tn-why">${icon(x.t === 'r' ? 'heart' : x.t === 'm' && T.src === 'again' ? 'history' : 'bookmark')} ${esc(x.why)}</span>
        <h2>${esc(m.title)}</h2>
        <div class="tn-meta">${m.year ? `<span>${m.year}</span>` : ''}${m.runtime ? `<span>${Fmt.runtime(m.runtime)}</span>` : ''}${(m.genres || []).slice(0, 3).map(g => `<span>${esc(g)}</span>`).join('')}${metaRatings(rs)}</div>
        ${m.plot ? `<p class="tn-plot">${esc(m.plot)}</p>` : ''}
        <div class="big-acts"><a class="btn pri" href="${href}">Apri la scheda</a>${x.t === 'r' ? `<button class="btn" type="button" data-act="srMovie" data-id="${esc(m.id)}" data-s="watchlist">${icon('bookmark')} Da vedere</button>` : ''}<button class="btn" type="button" data-act="tonightNext">${icon('shuffle')} Un altro</button></div>
      </div></div>`;
  }
  return `<div class="page">
    <div class="page-h"><div><h1>Cosa guardo stasera?</h1><p class="mut" style="margin:4px 0 0">Una proposta alla volta: se non ti convince, chiedine un'altra.</p></div></div>
    <div class="tn-bar">${srcSeg}${lenSel}</div>
    ${card}
  </div>`;
};

/* ---------------------------------------------------------- titoli condivisi da altre app (IMDb, Netflix, un link...) */
async function openShared(text) {
  text = String(text || '');
  const tm = /themoviedb\.org\/(movie|tv)\/(\d+)/.exec(text);
  if (tm) { location.hash = (tm[1] === 'movie' ? '#film/tmdb-' : '#serie/tmdb-') + tm[2]; return; }
  const tt = /\btt\d{7,10}\b/.exec(text)?.[0];
  if (tt) {
    const own = Store.movie(tt) || Store.show(tt);
    if (own) { location.hash = (Store.movie(tt) ? '#film/' : '#serie/') + encodeURIComponent(own.id); return; }
    if (API.hasKey()) {
      try { const f = await API.findImdb(tt); if (f.tv && !f.movie) { location.hash = '#serie/tmdb-' + f.tv.id; return; } } catch (e) { /* provo come film */ }
    }
    location.hash = '#film/' + tt;
    return;
  }
  // nessun codice: cerco il titolo (tra virgolette, se c'è: «Guarda "Titolo" su Netflix»)
  const quoted = /[«"“]([^»"”]{2,80})[»"”]/.exec(text)?.[1];
  const q = (quoted || text.replace(/https?:\/\/\S+/g, '')).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!q) return;
  location.hash = '#home';
  setTimeout(() => { const i = $('#q'); i.value = q; Search.input(q); i.focus(); }, 200);
}
