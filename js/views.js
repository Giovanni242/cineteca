'use strict';
/* ============================================================
   Viste: ogni funzione restituisce l'HTML della pagina.
   Le azioni passano dagli attributi data-act (vedi app.js).
   ============================================================ */
const V = {};

/* ---------- stato dell'interfaccia (filtri, schede), ricordato nel browser */
const UIS = (() => {
  const def = {
    movies: { tab: 'watched', sort: 'date', genre: '', decade: '', q: '', view: 'grid' },
    shows: { tab: 'watching', sort: 'last', q: '' },
    stats: { year: null, metric: 'm' },
    open: {},
  };
  try {
    const s = JSON.parse(localStorage.getItem('cineteca.ui') || '{}');
    return { ...def, ...s, movies: { ...def.movies, ...s.movies }, shows: { ...def.shows, ...s.shows }, stats: { ...def.stats, ...s.stats }, open: s.open || {} };
  } catch (e) { return def; }
})();
const saveUIS = () => { try { localStorage.setItem('cineteca.ui', JSON.stringify(UIS)); } catch (e) { /* facoltativo */ } };

const fmtR = v => String(v).replace('.', ',');
const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STATE_LBL = { watching: 'In corso', uptodate: 'Al passo', notstarted: 'Da iniziare', completed: 'Completata', archived: 'Archiviata' };
const SHOW_STATUS = { Running: 'In onda', Ended: 'Conclusa', 'To Be Determined': 'In attesa di rinnovo', 'In Development': 'In sviluppo' };
const bigBg = u => u ? u.replace('/background/medium/', '/background/large/') : u;
/** immagine di sfondo dell'intestazione: se manca lo sfondo usa la locandina sfocata */
const heroBg = (bg, pst) => bg
  ? `<img class="hero-bg" src="${esc(bg)}" ${pst ? `data-fb="${esc(pst)}"` : ''} alt="">`
  : pst ? `<img class="hero-bg fb" src="${esc(pst)}" alt="">` : '';

/* ---------------------------------------------------------- card */
function movieCard(m, { sub, quick = false, rmList = null } = {}) {
  const last = Store.lastView(m);
  const s = sub ?? (m.status === 'watched' && last ? Fmt.date(last) : (m.year || ''));
  const qa = rmList
    ? `<div class="quick"><button class="quick-btn" type="button" data-act="rmFromList" data-l="${esc(rmList)}" data-ref="m:${esc(m.id)}" aria-label="Togli dalla lista" title="Togli dalla lista">${icon('x')}</button></div>`
    : quick && m.status === 'watchlist'
      ? `<div class="quick"><button class="quick-btn" type="button" data-act="movieStatus" data-id="${esc(m.id)}" data-s="watched" aria-label="Segna come visto" title="Segna come visto">${icon('check')}</button></div>` : '';
  return `<a class="card" href="#film/${encodeURIComponent(m.id)}">
    <div class="badges">${m.rating ? `<span class="badge gold">${icon('star')}${fmtR(m.rating)}</span>` : '<span></span>'}${m.fav && !qa ? `<span class="badge fav">${icon('heart')}</span>` : ''}</div>
    ${qa}${poster(m)}
    <div class="cap"><b>${esc(m.title)}</b><small>${esc(s)}</small></div></a>`;
}
function showSub(s, i) {
  if (i.state === 'watching') return i.left > 0 ? `${Fmt.num(i.left)} da vedere` : `${Fmt.plural(i.total, 'episodio visto', 'episodi visti')}`;
  if (i.state === 'notstarted') return i.aired ? `${Fmt.plural(i.aired, 'episodio', 'episodi')}` : 'Da iniziare';
  return STATE_LBL[i.state];
}
function showCard(s, { rmList = null } = {}) {
  const i = Store.info(s);
  const qa = rmList
    ? `<div class="quick"><button class="quick-btn" type="button" data-act="rmFromList" data-l="${esc(rmList)}" data-ref="s:${esc(s.id)}" aria-label="Togli dalla lista">${icon('x')}</button></div>`
    : i.next && i.state === 'watching'
      ? `<div class="quick"><button class="quick-btn" type="button" data-act="markNext" data-id="${esc(s.id)}" aria-label="Segna ${Fmt.ep(i.next[1], i.next[2])} come visto" title="Segna ${Fmt.ep(i.next[1], i.next[2])} come visto">${icon('check')}</button></div>` : '';
  return `<a class="card" href="#serie/${encodeURIComponent(s.id)}">
    <div class="badges">${s.myRating ? `<span class="badge gold">${icon('star')}${fmtR(s.myRating)}</span>` : '<span></span>'}${s.fav && !qa ? `<span class="badge fav">${icon('heart')}</span>` : ''}</div>
    ${qa}${poster(s)}
    <div class="cap"><b>${esc(s.title)}</b><small>${esc(showSub(s, i))}</small>${i.total || i.aired ? `<div style="margin-top:7px">${progBar(i.pct, i.state === 'completed' || i.state === 'uptodate')}</div>` : ''}</div></a>`;
}
function watchCard(s) {
  const i = Store.info(s), nx = i.next;
  return `<div class="wcard">
    <a href="#serie/${encodeURIComponent(s.id)}" tabindex="-1">${poster(s)}</a>
    <div>
      <a class="t" href="#serie/${encodeURIComponent(s.id)}">${esc(s.title)}</a>
      <div class="ep">${nx ? `<b>${Fmt.ep(nx[1], nx[2])}</b> ${esc(nx[3])}` : ''}</div>
      <div class="foot">${progBar(i.pct)}<small>${Fmt.num(i.left)} da vedere</small></div>
      <div class="acts"><button class="btn sm pri" type="button" data-act="markNext" data-id="${esc(s.id)}">${icon('check')} Visto</button></div>
    </div></div>`;
}
const row = (inner, cls = '') => `<div class="row-wrap"><button class="row-nav l" type="button" data-act="rowScroll" data-d="-1" aria-label="Indietro">${icon('back')}</button><div class="row ${cls}">${inner}</div><button class="row-nav r" type="button" data-act="rowScroll" data-d="1" aria-label="Avanti">${icon('chev')}</button></div>`;
const emptyBox = (title, text, btn = '') => `<div class="empty"><h3>${esc(title)}</h3><p>${esc(text)}</p>${btn}</div>`;

/* ---------------------------------------------------------- home */
V.welcome = () => `<div class="page"><section class="welcome">
  <div class="logo"></div>
  <h1>Benvenuto nella Cineteca</h1>
  <p>Il tuo diario di film e serie TV. Hai già la Cineteca sul computer? Porta qui i tuoi dati in un minuto:</p>
  <ol class="steps">
    <li><span>Sul computer apri <b>Impostazioni → Esporta backup</b>.</span></li>
    <li><span>Manda il file sul telefono (OneDrive, Google Drive, una mail a te stesso…).</span></li>
    <li><span>Qui premi <b>Importa un backup</b> e scegli il file.</span></li>
  </ol>
  <div class="big-acts"><button class="btn pri" type="button" data-act="importJson">${icon('upload')} Importa un backup</button><button class="btn" type="button" data-act="openAdd">${icon('search')} Parti da zero</button></div>
</section></div>`;

V.home = () => {
  const movies = Store.movies(), shows = Store.shows();
  if (!movies.length && !shows.length) return V.welcome();
  const watched = movies.filter(m => m.status === 'watched' && m.watched.length);
  const byLast = [...watched].sort((a, b) => Store.lastView(b).localeCompare(Store.lastView(a)));
  const infos = shows.map(s => [s, Store.info(s)]);
  const cont = infos.filter(([, i]) => i.state === 'watching' && i.next).sort((a, b) => (b[1].last || '').localeCompare(a[1].last || ''));
  const year = new Date().getFullYear();

  // hero: l'ultima cosa vista
  const lastM = byLast[0];
  const lastS = cont[0];
  let hero = '';
  if (lastS && (!lastM || (lastS[1].last || '') > Store.lastView(lastM))) {
    const [s, i] = lastS, nx = i.next;
    hero = `<section class="hero">
      ${heroBg(s.background, s.posterHi || s.poster)}
      <div class="hero-in">
        <div class="kicker">${icon('play')} Continua a guardare</div>
        <h1>${esc(s.title)}</h1>
        <div class="meta"><b>${Fmt.ep(nx[1], nx[2])}</b><span>${esc(nx[3])}</span><span>${Fmt.num(i.left)} da vedere</span></div>
        ${s.summary ? `<p class="plot">${esc(s.summary)}</p>` : ''}
        <div class="acts">
          <button class="btn pri" type="button" data-act="markNext" data-id="${esc(s.id)}">${icon('check')} Segna ${Fmt.ep(nx[1], nx[2])} come visto</button>
          <a class="btn" href="#serie/${encodeURIComponent(s.id)}">Episodi</a>
        </div>
      </div></section>`;
  } else if (lastM) {
    const m = lastM;
    hero = `<section class="hero">
      ${heroBg(bigBg(m.background), m.poster)}
      <div class="hero-in">
        <div class="kicker">${icon('film')} Ultimo film visto, ${Fmt.ago(Store.lastView(m))}</div>
        <h1>${esc(m.title)}</h1>
        <div class="meta">${m.year ? `<b>${m.year}</b>` : ''}${m.runtime ? `<span>${Fmt.runtime(m.runtime)}</span>` : ''}${m.genres.length ? `<span>${esc(m.genres.slice(0, 3).join(', '))}</span>` : ''}${m.imdbRating ? `<span>IMDb ${fmtR(m.imdbRating)}</span>` : ''}</div>
        ${m.plot ? `<p class="plot">${esc(m.plot)}</p>` : ''}
        <div class="acts">
          <a class="btn pri" href="#film/${encodeURIComponent(m.id)}">Scheda del film</a>
          ${m.rating ? '' : `<a class="btn" href="#film/${encodeURIComponent(m.id)}">${icon('star')} Dai un voto</a>`}
        </div>
      </div></section>`;
  }

  // numeri
  const movieMin = watched.reduce((a, m) => a + (m.runtime || 0) * m.watched.length, 0);
  const epTot = infos.reduce((a, [, i]) => a + i.total, 0);
  const epMin = infos.reduce((a, [, i]) => a + i.minutes, 0);
  const thisYear = watched.reduce((a, m) => a + m.watched.filter(d => localDay(d).startsWith(year)).length, 0);
  const figs = `<div class="figs">
    <div class="fig acc"><b>${Fmt.num(watched.length)}</b><span>film visti</span></div>
    <div class="fig"><b>${Fmt.num(thisYear)}</b><span>film nel ${year}</span></div>
    <div class="fig"><b>${Fmt.num(epTot)}</b><span>episodi visti</span></div>
    <div class="fig"><b>${Fmt.num(Math.round((movieMin + epMin) / 1440))}</b><span>giorni davanti allo schermo</span></div>
  </div>`;

  // in uscita
  const today = todayStr(), lim = addDays(today, 14);
  const up = [];
  for (const [s, i] of infos) {
    if (s.archived) continue;
    for (const e of i.reg) if (e[4] && e[4] >= today && e[4] <= lim) up.push([s, e]);
  }
  up.sort((a, b) => a[1][4].localeCompare(b[1][4]) || (a[1][5] || '').localeCompare(b[1][5] || ''));

  const watchlist = movies.filter(m => m.status === 'watchlist').sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
  const md = today.slice(5);
  const onThisDay = watched.filter(m => m.watched.some(d => { const ld = localDay(d); return ld.slice(5) === md && ld.slice(0, 4) < String(year); }));
  const favs = movies.filter(m => m.fav);

  const secs = [];
  if (cont.length) secs.push(`<section class="sec"><div class="sec-h"><h2>Continua a guardare</h2><a class="more" href="#serie">Tutte le serie ${icon('chev')}</a></div>${row(cont.slice(0, 14).map(([s]) => watchCard(s)).join(''), 'wide')}</section>`);
  if (up.length) secs.push(`<section class="sec"><div class="sec-h"><h2>In uscita</h2><a class="more" href="#calendario">Calendario ${icon('chev')}</a></div>
    <div class="cal-items">${up.slice(0, 5).map(([s, e]) => calItem(s, e, true)).join('')}</div></section>`);
  secs.push(`<section class="sec"><div class="sec-h"><h2>Visti di recente</h2><a class="more" href="#film">Tutti i film ${icon('chev')}</a></div>${byLast.length ? row(byLast.slice(0, 24).map(m => movieCard(m, { sub: Fmt.ago(Store.lastView(m)) })).join('')) : emptyBox('Nessun film ancora', 'Cerca un film in alto e segnalo come visto.')}</section>`);
  secs.push(`<section class="sec"><div class="sec-h"><h2>Da vedere</h2>${watchlist.length > 1 ? `<button class="btn sm" type="button" data-act="surprise">${icon('shuffle')} Sorprendimi</button>` : ''}<a class="more" href="#film" data-act="tab" data-scope="movies" data-v="watchlist">La lista ${icon('chev')}</a></div>
    ${watchlist.length ? row(watchlist.slice(0, 24).map(m => movieCard(m, { quick: true })).join('')) : emptyBox('La lista è vuota', 'Quando trovi un film che ti incuriosisce, premi «Da vedere» e lo ritrovi qui.', `<button class="btn" type="button" data-act="openAdd">${icon('search')} Cerca un film</button>`)}</section>`);
  if (onThisDay.length) secs.push(`<section class="sec"><div class="sec-h"><h2>Un giorno come oggi</h2></div>${row(onThisDay.map(m => { const d = m.watched.find(x => localDay(x).slice(5) === md); return movieCard(m, { sub: `${localDay(d).slice(0, 4)} · ${Fmt.ago(d)}` }); }).join(''))}</section>`);
  if (favs.length) secs.push(`<section class="sec"><div class="sec-h"><h2>I tuoi preferiti</h2></div>${row(favs.map(m => movieCard(m)).join(''))}</section>`);

  return `${hero}<div class="page">${figs}${secs.join('')}</div>`;
};

function calItem(s, e, withDate = false) {
  const t = e[5] ? new Date(e[5]) : null;
  const when = withDate ? `${Fmt.dayLabel(e[4])}${t ? `, ${pad(t.getHours())}:${pad(t.getMinutes())}` : ''}` : (t ? `${pad(t.getHours())}:${pad(t.getMinutes())}` : '');
  const seen = s.watched[e[1] + 'x' + e[2]];
  return `<div class="cal-item">
    <a href="#serie/${encodeURIComponent(s.id)}">${poster(s)}</a>
    <a href="#serie/${encodeURIComponent(s.id)}"><b>${esc(s.title)}</b><small>${Fmt.ep(e[1], e[2])}${e[3] ? ` · ${esc(e[3])}` : ''}${when ? ` · ${esc(when)}` : ''}${s.network ? ` · ${esc(s.network)}` : ''}</small></a>
    ${e[4] <= todayStr() ? `<button class="check ${seen ? 'on' : ''}" type="button" data-act="toggleEp" data-id="${esc(s.id)}" data-k="${e[1]}x${e[2]}" aria-pressed="${!!seen}" aria-label="Visto">${icon('check')}</button>` : `<span class="chip">${esc(Fmt.rel(e[4]))}</span>`}
  </div>`;
}

/* ---------------------------------------------------------- film */
const MOVIE_SORTS = { date: 'Data di visione', title: 'Titolo', year: 'Anno di uscita', rating: 'Il mio voto', imdb: 'Voto IMDb', runtime: 'Durata', added: 'Aggiunti di recente' };

function filteredMovies() {
  const st = UIS.movies;
  let list = Store.movies();
  if (st.tab === 'watched') list = list.filter(m => m.status === 'watched');
  else if (st.tab === 'watchlist') list = list.filter(m => m.status === 'watchlist');
  else if (st.tab === 'fav') list = list.filter(m => m.fav);
  if (st.genre) list = list.filter(m => m.genres.includes(st.genre));
  if (st.decade) list = list.filter(m => m.year && Math.floor(m.year / 10) * 10 === +st.decade);
  if (st.q) {
    const q = norm(st.q);
    list = list.filter(m => norm([m.title, ...m.aka, ...m.director, ...m.cast, m.year].join(' ')).includes(q));
  }
  const k = st.sort;
  const by = {
    date: (a, b) => (Store.lastView(b) || b.addedAt || '').localeCompare(Store.lastView(a) || a.addedAt || ''),
    added: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''),
    title: (a, b) => a.title.localeCompare(b.title, 'it'),
    year: (a, b) => (b.year || 0) - (a.year || 0),
    rating: (a, b) => (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title, 'it'),
    imdb: (a, b) => (b.imdbRating || 0) - (a.imdbRating || 0),
    runtime: (a, b) => (b.runtime || 0) - (a.runtime || 0),
  }[k] || ((a, b) => 0);
  return [...list].sort(by);
}

function moviesList() {
  const st = UIS.movies;
  const list = filteredMovies();
  if (!list.length) {
    if (st.q || st.genre || st.decade) return emptyBox('Nessun film con questi filtri', 'Prova a togliere qualche filtro.', `<button class="btn" type="button" data-act="clearFilters">Togli i filtri</button>`);
    if (st.tab === 'watchlist') return emptyBox('Nessun film da vedere', 'Cerca un film in alto e premi «Da vedere».', `<button class="btn" type="button" data-act="openAdd">${icon('search')} Cerca un film</button>`);
    if (st.tab === 'fav') return emptyBox('Nessun preferito', 'Apri la scheda di un film e premi il cuore.');
    return emptyBox('Nessun film', 'Cerca un film in alto per aggiungerlo.');
  }
  const count = `<p class="mut" style="margin:-8px 0 16px;font-size:14px">${Fmt.plural(list.length, 'film', 'film')}</p>`;
  if (st.view === 'rows') {
    return count + `<div class="scroll"><table class="tbl"><thead><tr><th class="thumb"></th><th>Titolo</th><th class="num">Anno</th><th class="hide-sm">Genere</th><th class="num hide-sm">Durata</th><th class="num">${st.tab === 'watchlist' ? 'Aggiunto' : 'Visto'}</th><th class="num">Voto</th></tr></thead><tbody>
      ${list.map(m => `<tr class="lnk" data-act="go" data-href="#film/${encodeURIComponent(m.id)}"><td class="thumb">${poster(m)}</td><td class="t"><b>${esc(m.title)}</b>${m.fav ? ` <span style="color:var(--acc)">${icon('heart')}</span>` : ''}</td><td class="num">${m.year || ''}</td><td class="hide-sm mut">${esc(m.genres.slice(0, 2).join(', '))}</td><td class="num hide-sm">${Fmt.runtime(m.runtime)}</td><td class="num">${esc(Fmt.date(st.tab === 'watchlist' ? m.addedAt : Store.lastView(m)))}</td><td class="num">${m.rating ? fmtR(m.rating) : ''}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  if (st.sort === 'date' && st.tab === 'watched' && !st.q) {
    const groups = new Map();
    for (const m of list) { const y = Store.lastView(m) ? localDay(Store.lastView(m)).slice(0, 4) : 'Senza data'; if (!groups.has(y)) groups.set(y, []); groups.get(y).push(m); }
    return [...groups].map(([y, ms]) => `<div class="year-h"><h2>${esc(y)}</h2><span>${Fmt.plural(ms.length, 'film', 'film')}</span></div><div class="grid">${ms.map(m => movieCard(m)).join('')}</div>`).join('');
  }
  return count + `<div class="grid">${list.map(m => movieCard(m, { quick: true })).join('')}</div>`;
}

V.movies = () => {
  const st = UIS.movies, all = Store.movies();
  const n = { watched: all.filter(m => m.status === 'watched').length, watchlist: all.filter(m => m.status === 'watchlist').length, fav: all.filter(m => m.fav).length };
  const genres = {};
  for (const m of all) for (const g of m.genres) genres[g] = (genres[g] || 0) + 1;
  const decades = [...new Set(all.filter(m => m.year).map(m => Math.floor(m.year / 10) * 10))].sort((a, b) => b - a);
  const tab = (v, l) => `<button type="button" class="${st.tab === v ? 'on' : ''}" data-act="tab" data-scope="movies" data-v="${v}">${l} <span class="n">${Fmt.num(n[v])}</span></button>`;
  return `<div class="page">
    <div class="page-h"><div><h1>Film</h1></div>
      <div class="seg" role="tablist">${tab('watched', 'Visti')}${tab('watchlist', 'Da vedere')}${tab('fav', 'Preferiti')}</div>
    </div>
    <div class="tools">
      <input class="field grow" id="mq" type="search" placeholder="Filtra per titolo, regista, attore…" value="${esc(st.q)}" data-f="movies.q" aria-label="Filtra i film">
      <select class="field" id="mgenre" data-f="movies.genre" aria-label="Genere"><option value="">Tutti i generi</option>${Object.entries(genres).sort((a, b) => b[1] - a[1]).map(([g, c]) => `<option value="${esc(g)}" ${st.genre === g ? 'selected' : ''}>${esc(g)} (${c})</option>`).join('')}</select>
      <select class="field" id="mdecade" data-f="movies.decade" aria-label="Decennio"><option value="">Tutti gli anni</option>${decades.map(d => `<option value="${d}" ${String(st.decade) === String(d) ? 'selected' : ''}>Anni ${d}</option>`).join('')}</select>
      <select class="field" id="msort" data-f="movies.sort" aria-label="Ordina">${Object.entries(MOVIE_SORTS).map(([k, l]) => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="seg"><button type="button" class="${st.view === 'grid' ? 'on' : ''}" data-act="setView" data-v="grid" aria-label="Griglia">${icon('grid')}</button><button type="button" class="${st.view === 'rows' ? 'on' : ''}" data-act="setView" data-v="rows" aria-label="Elenco">${icon('rows')}</button></div>
    </div>
    <div id="mlist">${moviesList()}</div>
  </div>`;
};

/* ---------------------------------------------------------- serie */
const SHOW_TABS = [['watching', 'In corso'], ['uptodate', 'Al passo'], ['notstarted', 'Da iniziare'], ['completed', 'Completate'], ['archived', 'Archiviate'], ['all', 'Tutte']];
const SHOW_SORTS = { last: 'Visti di recente', title: 'Titolo', left: 'Episodi da vedere', progress: 'Avanzamento', added: 'Aggiunte di recente' };

function showsList() {
  const st = UIS.shows;
  let list = Store.shows().map(s => [s, Store.info(s)]);
  if (st.tab !== 'all') list = list.filter(([, i]) => i.state === st.tab);
  if (st.q) { const q = norm(st.q); list = list.filter(([s]) => norm([s.title, ...(s.aka || []), s.network].join(' ')).includes(q)); }
  const by = {
    last: (a, b) => (b[1].last || b[0].addedAt || '').localeCompare(a[1].last || a[0].addedAt || ''),
    title: (a, b) => a[0].title.localeCompare(b[0].title, 'it'),
    left: (a, b) => b[1].left - a[1].left,
    progress: (a, b) => b[1].pct - a[1].pct,
    added: (a, b) => (b[0].addedAt || '').localeCompare(a[0].addedAt || ''),
  }[st.sort] || (() => 0);
  list.sort(by);
  if (!list.length) {
    const msgs = {
      watching: ['Nessuna serie in corso', 'Le serie che stai guardando appaiono qui.'],
      uptodate: ['Nessuna serie al passo', 'Qui finiscono le serie ancora in onda di cui hai visto tutto.'],
      notstarted: ['Niente da iniziare', 'Cerca una serie in alto e premi «Segui».'],
      completed: ['Nessuna serie completata', 'Le serie concluse che hai finito appaiono qui.'],
      archived: ['Nessuna serie archiviata', 'Archivia le serie che hai abbandonato per toglierle di mezzo.'],
      all: ['Nessuna serie', 'Cerca una serie in alto per iniziare a seguirla.'],
    }[st.tab];
    return emptyBox(...msgs, st.q ? '' : `<button class="btn" type="button" data-act="openAdd">${icon('search')} Cerca una serie</button>`);
  }
  return `<div class="grid">${list.map(([s]) => showCard(s)).join('')}</div>`;
}

V.shows = () => {
  const st = UIS.shows;
  const infos = Store.shows().map(s => Store.info(s));
  const cnt = k => k === 'all' ? infos.length : infos.filter(i => i.state === k).length;
  const left = infos.filter(i => i.state === 'watching').reduce((a, i) => a + i.left, 0);
  return `<div class="page">
    <div class="page-h"><div><h1>Serie TV</h1><div class="sub">${Fmt.plural(cnt('watching'), 'serie in corso', 'serie in corso')}, ${Fmt.plural(left, 'episodio', 'episodi')} da vedere</div></div></div>
    <div class="tools">
      <div class="seg" role="tablist">${SHOW_TABS.map(([v, l]) => `<button type="button" class="${st.tab === v ? 'on' : ''}" data-act="tab" data-scope="shows" data-v="${v}">${l} <span class="n">${cnt(v)}</span></button>`).join('')}</div>
      <input class="field grow" id="sq" type="search" placeholder="Filtra le serie…" value="${esc(st.q)}" data-f="shows.q" aria-label="Filtra le serie">
      <select class="field" id="ssort" data-f="shows.sort" aria-label="Ordina">${Object.entries(SHOW_SORTS).map(([k, l]) => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div id="slist">${showsList()}</div>
  </div>`;
};

/* ---------------------------------------------------------- calendario */
V.calendar = () => {
  const today = todayStr(), until = addDays(today, 60), since = addDays(today, -30);
  const up = [], miss = [];
  for (const s of Store.shows()) {
    if (s.archived) continue;
    const i = Store.info(s);
    for (const e of i.reg) {
      if (!e[4]) continue;
      if (e[4] >= today && e[4] <= until) up.push([s, e]);
      else if (e[4] >= since && e[4] < today && i.total > 0 && !s.watched[e[1] + 'x' + e[2]]) miss.push([s, e]);
    }
  }
  const sortE = (a, b) => a[1][4].localeCompare(b[1][4]) || (a[1][5] || '').localeCompare(b[1][5] || '') || a[0].title.localeCompare(b[0].title);
  up.sort(sortE); miss.sort((a, b) => b[1][4].localeCompare(a[1][4]) || a[0].title.localeCompare(b[0].title) || a[1][1] - b[1][1] || a[1][2] - b[1][2]);
  const days = new Map();
  for (const it of up) { if (!days.has(it[1][4])) days.set(it[1][4], []); days.get(it[1][4]).push(it); }
  const running = Store.shows().filter(s => !s.archived && s.status === 'Running').length;
  return `<div class="page">
    <div class="page-h"><div><h1>Calendario</h1><div class="sub">Le uscite dei prossimi due mesi per ${Fmt.plural(running, 'serie in onda', 'serie in onda')} che segui</div></div>
      <button class="btn" type="button" data-act="refreshCal">${icon('refresh')} Aggiorna</button></div>
    ${miss.length ? `<section class="sec"><div class="sec-h"><h2>Usciti da poco, da vedere</h2></div><div class="cal-items">${miss.map(([s, e]) => calItem(s, e, true)).join('')}</div></section>` : ''}
    <section class="sec">
      ${miss.length ? '<div class="sec-h"><h2>Prossime uscite</h2></div>' : ''}
      ${days.size ? [...days].map(([d, items]) => {
        const dd = dayToDate(d);
        return `<div class="cal-day ${d === today ? 'today' : ''}"><div class="d"><b>${dd.getDate()} ${MON[dd.getMonth()]}</b><small>${esc(Fmt.dayLabel(d))}</small></div><div class="cal-items">${items.map(([s, e]) => calItem(s, e)).join('')}</div></div>`;
      }).join('') : emptyBox('Nessuna uscita in vista', running ? 'Nessun nuovo episodio annunciato nei prossimi due mesi. Premi «Aggiorna» per controllare.' : 'Le serie che segui sono tutte concluse. Segui una serie in onda per vederne qui le uscite.', `<button class="btn" type="button" data-act="openAdd">${icon('search')} Cerca una serie</button>`)}
    </section>
  </div>`;
};

/* ---------------------------------------------------------- dettaglio film */
const previewCache = new Map();

V.movie = async id => {
  let m = Store.movie(id);
  const inLib = !!m;
  if (!m) {
    m = previewCache.get(id);
    if (!m) {
      try { m = await API.movieById(id); } catch (e) { m = null; }
      if (!m) return `<div class="page">${emptyBox('Film non trovato', 'Non riesco a caricare questo film. Controlla la connessione e riprova.', '<a class="btn" href="#film">Torna ai film</a>')}</div>`;
      previewCache.set(id, m);
    }
    m = { ...m, aka: m.aka || [], watched: [], status: null, fav: false, rating: null, notes: '' };
  }
  if (inLib) Store.refreshMovie(m.id).catch(() => {}); // dati aggiornati in sottofondo, la pagina si ridisegna da sola
  const last = Store.lastView(m);
  const kicker = !inLib ? 'Non è nella tua libreria' : m.status === 'watched' ? `Visto ${last ? `il ${Fmt.date(last)}` : ''}${m.watched.length > 1 ? ` · ${m.watched.length} visioni` : ''}` : 'Da vedere';
  const imdbUrl = m.imdb ? `https://www.imdb.com/title/${encodeURIComponent(m.imdb)}/` : null;
  const trailer = m.trailer ? `https://www.youtube.com/watch?v=${encodeURIComponent(m.trailer)}` : null;
  const ref = 'm:' + m.id;
  const acts = !inLib
    ? `<button class="btn pri" type="button" data-act="previewAdd" data-id="${esc(m.id)}" data-s="watched">${icon('check')} L'ho visto</button>
       <button class="btn" type="button" data-act="previewAdd" data-id="${esc(m.id)}" data-s="watchlist">${icon('bookmark')} Da vedere</button>`
    : m.status === 'watched'
      ? `<button class="btn pri" type="button" data-act="addViewing" data-id="${esc(m.id)}">${icon('plus')} Rivisto</button>
         <button class="btn ${m.fav ? 'on' : ''}" type="button" data-act="fav" data-t="m" data-id="${esc(m.id)}" aria-pressed="${m.fav}">${icon('heart')} ${m.fav ? 'Preferito' : 'Preferiti'}</button>`
      : `<button class="btn pri" type="button" data-act="movieStatus" data-id="${esc(m.id)}" data-s="watched">${icon('check')} Segna come visto</button>
         <button class="btn ${m.fav ? 'on' : ''}" type="button" data-act="fav" data-t="m" data-id="${esc(m.id)}" aria-pressed="${m.fav}">${icon('heart')}</button>`;
  const sameDir = inLib && m.director.length
    ? Store.movies().filter(x => x !== m && x.director.some(d => m.director.includes(d))) : [];
  const sharedCast = inLib && m.cast.length
    ? Store.movies().filter(x => x !== m && !sameDir.includes(x) && x.cast.slice(0, 4).some(c => m.cast.slice(0, 4).includes(c))).slice(0, 12) : [];

  return `<section class="hero dhero">
    ${heroBg(bigBg(m.background), m.poster)}
    <button class="back-btn icon-btn" type="button" data-act="back" data-to="#film" aria-label="Indietro">${icon('back')}</button>
    <div class="hero-in">
      ${poster(m)}
      <div>
        <div class="kicker">${esc(kicker)}</div>
        <h1>${esc(m.title)}</h1>
        <div class="meta">${m.year ? `<b>${m.year}</b>` : ''}${m.runtime ? `<span>${Fmt.runtime(m.runtime)}</span>` : ''}${m.genres.length ? `<span>${esc(m.genres.join(', '))}</span>` : ''}${m.imdbRating ? `<span>IMDb <b>${fmtR(m.imdbRating)}</b></span>` : m.tmdbRating ? `<span>TMDB <b>${fmtR(m.tmdbRating)}</b></span>` : ''}</div>
        <div class="acts">${acts}${trailer ? `<a class="btn" href="${esc(trailer)}" target="_blank" rel="noopener">${icon('play')} Trailer</a>` : ''}</div>
      </div>
    </div>
  </section>
  <div class="dbody">
    <div class="main">
      ${m.plot ? `<section><h2 style="margin-bottom:12px">Trama</h2><p class="plot-full">${esc(m.plot)}</p></section>` : ''}
      ${m.director.length || m.cast.length ? `<section>
        ${m.director.length ? `<h3 style="margin-bottom:10px">Regia</h3><div class="chips" style="margin-bottom:18px">${m.director.map(d => `<button class="chip" type="button" data-act="filterPerson" data-name="${esc(d)}">${esc(d)}</button>`).join('')}</div>` : ''}
        ${m.cast.length ? `<h3 style="margin-bottom:10px">Cast</h3><div class="chips">${m.cast.map(c => `<button class="chip" type="button" data-act="filterPerson" data-name="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      </section>` : ''}
      ${sameDir.length ? `<section><div class="sec-h"><h2>Dello stesso regista</h2></div><div class="grid sm">${sameDir.slice(0, 12).map(x => movieCard(x)).join('')}</div></section>` : ''}
      ${sharedCast.length ? `<section><div class="sec-h"><h2>Con gli stessi attori</h2></div><div class="grid sm">${sharedCast.map(x => movieCard(x)).join('')}</div></section>` : ''}
    </div>
    <aside>
      ${inLib ? `
      <div class="panel"><h3>Il mio voto</h3>
        <div class="rating-line">${stars(m.rating || 0, 'rate', ref)}<span class="val">${m.rating ? fmtR(m.rating) : ''}</span></div>
      </div>
      <div class="panel"><h3>Visioni <span class="r"><button class="btn sm" type="button" data-act="addViewing" data-id="${esc(m.id)}">${icon('plus')} Aggiungi</button></span></h3>
        ${m.watched.length ? `<div class="views">${m.watched.map((d, i) => `<div class="view-row">${icon('eye')}<span>${esc(Fmt.date(d))}</span><span class="dim">${esc(Fmt.ago(d))}</span><button class="icon-btn x" type="button" data-act="rmViewing" data-id="${esc(m.id)}" data-i="${i}" aria-label="Rimuovi visione">${icon('x')}</button></div>`).join('')}</div>` : '<p class="mut" style="font-size:14.5px;margin:0">Non l\'hai ancora visto.</p>'}
      </div>
      ${listsPanel(ref)}
      <div class="panel"><h3>Note</h3><textarea class="field" id="notes-${esc(m.id)}" data-notes="${esc(ref)}" placeholder="Cosa ne pensi, con chi l'hai visto…">${esc(m.notes || '')}</textarea></div>` : ''}
      <div class="panel"><h3>Informazioni</h3><dl class="kv">
        ${m.aka.length ? `<dt>Conosciuto come</dt><dd>${esc(m.aka.join(' · '))}</dd>` : ''}
        ${m.released ? `<dt>Uscita</dt><dd>${esc(Fmt.day(m.released))}</dd>` : ''}
        ${m.country ? `<dt>Paese</dt><dd>${esc(m.country)}</dd>` : ''}
        ${m.runtime ? `<dt>Durata</dt><dd>${Fmt.runtime(m.runtime)}</dd>` : ''}
        ${inLib && m.addedAt ? `<dt>In libreria dal</dt><dd>${esc(Fmt.date(m.addedAt))}</dd>` : ''}
        ${imdbUrl ? `<dt>IMDb</dt><dd><a href="${esc(imdbUrl)}" target="_blank" rel="noopener" style="text-decoration:underline">${esc(m.imdb)}</a></dd>` : ''}
        ${m.db === 'tmdb' ? `<dt>TMDB</dt><dd><a href="https://www.themoviedb.org/movie/${encodeURIComponent(m.tmdb)}" target="_blank" rel="noopener" style="text-decoration:underline">scheda</a></dd>` : ''}
      </dl></div>
      ${inLib ? `<div class="big-acts">
        ${m.status === 'watched' ? `<button class="btn sm" type="button" data-act="movieStatus" data-id="${esc(m.id)}" data-s="watchlist">${icon('bookmark')} Sposta in Da vedere</button>` : ''}
        <button class="btn sm" type="button" data-act="relinkMovie" data-id="${esc(m.id)}">${icon('link')} Correggi abbinamento</button>
        <button class="btn sm danger" type="button" data-act="delMovie" data-id="${esc(m.id)}">${icon('trash')} Elimina</button>
      </div>` : ''}
    </aside>
  </div>`;
};

function listsPanel(ref) {
  const ls = Store.listsOf(ref);
  return `<div class="panel"><h3>Liste <span class="r"><button class="btn sm" type="button" data-act="addToList" data-ref="${esc(ref)}">${icon('plus')} Aggiungi</button></span></h3>
    ${ls.length ? `<div class="chips">${ls.map(l => `<a class="chip acc" href="#lista/${encodeURIComponent(l.id)}">${icon('list')}${esc(l.name)}</a>`).join('')}</div>` : '<p class="mut" style="font-size:14.5px;margin:0">Non è in nessuna lista.</p>'}
  </div>`;
}

/* ---------------------------------------------------------- dettaglio serie */
const showPreview = new Map();

function seasonRows(s, n) {
  const today = todayStr();
  return Store.info(s).reg.filter(e => e[1] === n).map(e => {
    const k = e[1] + 'x' + e[2], w = s.watched[k], future = !e[4] || e[4] > today;
    const when = !e[4] ? 'Data da annunciare' : future ? `Esce ${Fmt.dayLabel(e[4]).toLowerCase()} (${Fmt.rel(e[4])})` : Fmt.day(e[4]);
    return `<div class="ep-row ${future ? 'future' : ''}">
      <span class="num">E${pad(e[2])}</span>
      <div class="nm">${esc(e[3] || `Episodio ${e[2]}`)}<small>${esc(when)}${w ? ` · visto il ${esc(Fmt.date(w))}` : ''}</small></div>
      ${!future && !w ? `<button class="icon-btn upto" type="button" data-act="upTo" data-id="${esc(s.id)}" data-k="${k}" title="Segna visti tutti fino a qui" aria-label="Segna visti tutti fino a ${Fmt.ep(e[1], e[2])}">${icon('checks')}</button>` : '<span></span>'}
      ${future ? '<span></span>' : `<button class="check ${w ? 'on' : ''}" type="button" data-act="toggleEp" data-id="${esc(s.id)}" data-k="${k}" aria-pressed="${!!w}" aria-label="${Fmt.ep(e[1], e[2])} visto">${icon('check')}</button>`}
    </div>`;
  }).join('');
}

function seasonsBlock(s, i) {
  if (!i.seasons.length) return '';
  let open = UIS.open[s.id];
  if (!open) open = [i.next ? i.next[1] : i.nextAir ? i.nextAir[1] : (i.seasons.length === 1 ? i.seasons[0] : null)].filter(Boolean);
  const today = todayStr();
  return `<section><div class="sec-h"><h2>Episodi</h2><span class="mut" style="font-size:14px">${Fmt.plural(i.seasons.length, 'stagione', 'stagioni')}</span></div><div class="seasons">${i.seasons.map(n => {
    const eps = i.reg.filter(e => e[1] === n);
    const aired = eps.filter(e => e[4] && e[4] <= today);
    const w = aired.filter(e => s.watched[e[1] + 'x' + e[2]]).length;
    const all = aired.length > 0 && w === aired.length;
    const isOpen = open.includes(n);
    return `<div class="season ${isOpen ? 'open' : ''}" data-season="${n}">
      <div class="season-h" data-act="toggleSeason" data-id="${esc(s.id)}" data-s="${n}" role="button" tabindex="0" aria-expanded="${isOpen}">
        ${icon('chev', 'chev')}<h3>Stagione ${n}</h3>${aired.length ? progBar(aired.length ? w / aired.length * 100 : 0, all) : ''}
        <span class="cnt">${w}/${aired.length}${eps.length > aired.length ? ` · ${eps.length - aired.length} in arrivo` : ''}</span>
        ${aired.length ? `<button class="btn sm ghost" type="button" data-act="markSeason" data-id="${esc(s.id)}" data-s="${n}" data-on="${all ? 0 : 1}">${all ? 'Segna non vista' : 'Segna vista'}</button>` : ''}
      </div>
      <div class="season-b">${isOpen ? seasonRows(s, n) : ''}</div>
    </div>`;
  }).join('')}</div></section>`;
}

V.show = async id => {
  let s = Store.show(id);
  const inLib = !!s;
  if (!s) {
    let p = showPreview.get(String(id));
    if (!p) {
      try { p = await API.showById(id); } catch (e) { p = null; }
      if (!p) return `<div class="page">${emptyBox('Serie non trovata', 'Non riesco a caricare questa serie. Controlla la connessione e riprova.', '<a class="btn" href="#serie">Torna alle serie</a>')}</div>`;
      showPreview.set(String(id), p);
      showPreview.set(String(p.show.id), p);
    }
    return showPreviewPage(p);
  }
  const i = Store.info(s);
  const sid = esc(s.id), ref = 's:' + s.id;
  const years = s.premiered ? `${s.premiered.slice(0, 4)}${s.ended ? `–${s.ended.slice(0, 4)}` : s.status === 'Running' ? '–' : ''}` : '';
  const nx = i.next, na = i.nextAir;
  return `<section class="hero dhero">
    ${heroBg(s.background, s.posterHi || s.poster)}
    <button class="back-btn icon-btn" type="button" data-act="back" data-to="#serie" aria-label="Indietro">${icon('back')}</button>
    <div class="hero-in">
      ${poster({ ...s, poster: s.posterHi || s.poster })}
      <div>
        <div class="kicker">${esc(STATE_LBL[i.state])}${s.manual ? ' · inserita a mano' : ''}</div>
        <h1>${esc(s.title)}</h1>
        <div class="meta">${years ? `<b>${esc(years)}</b>` : ''}${s.network ? `<span>${esc(s.network)}</span>` : ''}${s.status ? `<span>${esc(SHOW_STATUS[s.status] || s.status)}</span>` : ''}${s.genres.length ? `<span>${esc(s.genres.join(', '))}</span>` : ''}${s.rating ? `<span>${s.db === 'tmdb' || (s.db === 'imdb' && s.tmdb) ? 'TMDB' : s.db === 'imdb' ? 'IMDb' : 'TVmaze'} <b>${fmtR(s.rating)}</b></span>` : ''}</div>
        <div class="acts">
          ${nx ? `<button class="btn pri" type="button" data-act="markNext" data-id="${sid}">${icon('check')} Segna ${Fmt.ep(nx[1], nx[2])} come visto</button>` : ''}
          <button class="btn ${s.fav ? 'on' : ''}" type="button" data-act="fav" data-t="s" data-id="${sid}" aria-pressed="${s.fav}">${icon('heart')} ${s.fav ? 'Preferita' : 'Preferiti'}</button>
        </div>
      </div>
    </div>
  </section>
  <div class="dbody">
    <div class="main">
      ${nx ? `<div class="next-ep"><div class="t"><small>Prossimo episodio da vedere</small><b>${Fmt.ep(nx[1], nx[2])} · ${esc(nx[3])}</b><small>Uscito il ${esc(Fmt.day(nx[4]))}</small></div><button class="check" type="button" data-act="markNext" data-id="${sid}" aria-label="Segna come visto">${icon('check')}</button></div>` : ''}
      ${na ? `<div class="panel" style="display:flex;gap:14px;align-items:center">${icon('cal')}<div><small class="mut" style="display:block;font-size:13px">Prossima uscita</small><b>${Fmt.ep(na[1], na[2])}${na[3] ? ` · ${esc(na[3])}` : ''}</b> <span class="mut">· ${esc(Fmt.dayLabel(na[4]))} (${esc(Fmt.rel(na[4]))})</span></div></div>` : ''}
      ${s.summary ? `<section><h2 style="margin-bottom:12px">Trama</h2><p class="plot-full">${esc(s.summary)}</p></section>` : ''}
      ${s.manual ? `<div class="panel"><h3>Episodi visti</h3>
          <p class="mut" style="font-size:14.5px">Questa serie non è ancora collegata a un database, quindi non ho l'elenco degli episodi. Puoi tenere il conto a mano oppure collegarla a una serie trovata online.</p>
          <div class="rating-line"><button class="btn" type="button" data-act="extra" data-id="${sid}" data-d="-1" aria-label="Togli un episodio" ${i.total ? '' : 'disabled'}>−</button><span class="val">${Fmt.num(i.total)}</span><button class="btn" type="button" data-act="extra" data-id="${sid}" data-d="1" aria-label="Aggiungi un episodio">+</button>
          <button class="btn" type="button" data-act="relinkShow" data-id="${sid}">${icon('link')} Cerca online</button></div></div>` : seasonsBlock(s, i)}
      ${!s.manual && !i.seasons.length ? emptyBox('Episodi non ancora caricati', 'Premi «Aggiorna episodi» per scaricarli.', `<button class="btn" type="button" data-act="refreshShow" data-id="${sid}">${icon('refresh')} Aggiorna episodi</button>`) : ''}
    </div>
    <aside>
      <div class="panel"><div class="prog-panel">
        <div class="ring ${i.state === 'completed' || i.state === 'uptodate' ? 'done' : ''}" style="--p:${i.pct}"><div><b>${i.pct}%</b><small>visto</small></div></div>
        <div class="lines">
          <span><b>${Fmt.num(i.watchedAired + (s.manual ? i.total : 0))}</b> ${s.manual ? 'episodi visti' : `di ${Fmt.num(i.aired)} episodi visti`}</span>
          ${i.left > 0 ? `<span><b>${Fmt.num(i.left)}</b> da vedere</span>` : ''}
          ${i.minutes ? `<span class="mut">${esc(Fmt.long(i.minutes))} di visione</span>` : ''}
          ${i.last ? `<span class="mut">Ultimo visto ${esc(Fmt.ago(i.last))}</span>` : ''}
        </div>
      </div>
      ${i.extra && !s.manual ? `<p class="mut" style="font-size:13.5px;margin:14px 0 0">In più, ${Fmt.plural(i.extra, 'episodio importato', 'episodi importati')} da TV Time che il database non elenca: contano nelle statistiche.</p>` : ''}
      </div>
      <div class="panel"><h3>Il mio voto</h3><div class="rating-line">${stars(s.myRating || 0, 'rate', ref)}<span class="val">${s.myRating ? fmtR(s.myRating) : ''}</span></div></div>
      ${listsPanel(ref)}
      <div class="panel"><h3>Note</h3><textarea class="field" id="notes-s-${sid}" data-notes="${esc(ref)}" placeholder="Appunti sulla serie…">${esc(s.notes || '')}</textarea></div>
      <div class="panel"><h3>Informazioni</h3><dl class="kv">
        ${s.network ? `<dt>Rete</dt><dd>${esc(s.network)}${s.country ? ` (${esc(s.country)})` : ''}</dd>` : ''}
        ${s.language ? `<dt>Lingua</dt><dd>${esc(s.language)}</dd>` : ''}
        ${s.runtime ? `<dt>Durata episodio</dt><dd>${Fmt.runtime(s.runtime)}</dd>` : ''}
        ${s.premiered ? `<dt>Prima TV</dt><dd>${esc(Fmt.day(s.premiered))}</dd>` : ''}
        ${s.ended ? `<dt>Ultima puntata</dt><dd>${esc(Fmt.day(s.ended))}</dd>` : ''}
        ${s.addedAt ? `<dt>La segui dal</dt><dd>${esc(Fmt.date(s.addedAt))}</dd>` : ''}
        ${s.imdb ? `<dt>IMDb</dt><dd><a href="https://www.imdb.com/title/${encodeURIComponent(s.imdb)}/" target="_blank" rel="noopener" style="text-decoration:underline">${esc(s.imdb)}</a></dd>` : ''}
        ${s.tmdb && s.db ? `<dt>TMDB</dt><dd><a href="https://www.themoviedb.org/tv/${encodeURIComponent(s.tmdb)}" target="_blank" rel="noopener" style="text-decoration:underline">scheda</a></dd>`
          : !s.manual && !s.db && /^\d+$/.test(s.id) ? `<dt>TVmaze</dt><dd><a href="https://www.tvmaze.com/shows/${encodeURIComponent(s.id)}" target="_blank" rel="noopener" style="text-decoration:underline">scheda</a></dd>` : ''}
      </dl></div>
      <div class="big-acts">
        ${!s.manual ? `<button class="btn sm" type="button" data-act="refreshShow" data-id="${sid}">${icon('refresh')} Aggiorna episodi</button>` : ''}
        ${!s.manual && i.left > 0 ? `<button class="btn sm" type="button" data-act="markAll" data-id="${sid}" data-on="1">${icon('checks')} Vista tutta</button>` : ''}
        ${!s.manual && i.watchedAired > 0 ? `<button class="btn sm" type="button" data-act="markAll" data-id="${sid}" data-on="0">Azzera episodi</button>` : ''}
        <button class="btn sm" type="button" data-act="archive" data-id="${sid}" data-v="${s.archived ? 0 : 1}">${icon('archive')} ${s.archived ? 'Ripristina' : 'Archivia'}</button>
        ${!s.manual ? `<button class="btn sm" type="button" data-act="relinkShow" data-id="${sid}">${icon('link')} Correggi abbinamento</button>` : ''}
        <button class="btn sm danger" type="button" data-act="delShow" data-id="${sid}">${icon('trash')} Elimina</button>
      </div>
    </aside>
  </div>`;
};

function showPreviewPage(p) {
  const s = p.show;
  const n = p.episodes.filter(e => e[1] > 0 && e[4] && e[4] <= todayStr()).length;
  const seasons = new Set(p.episodes.filter(e => e[1] > 0).map(e => e[1])).size;
  return `<section class="hero dhero">
    ${heroBg(s.background, s.posterHi || s.poster)}
    <button class="back-btn icon-btn" type="button" data-act="back" data-to="#serie" aria-label="Indietro">${icon('back')}</button>
    <div class="hero-in">${poster({ ...s, poster: s.posterHi || s.poster })}
      <div><div class="kicker">Non è nella tua libreria</div><h1>${esc(s.title)}</h1>
        <div class="meta">${s.year ? `<b>${s.year}</b>` : ''}${s.network ? `<span>${esc(s.network)}</span>` : ''}<span>${esc(SHOW_STATUS[s.status] || s.status || '')}</span><span>${Fmt.plural(seasons, 'stagione', 'stagioni')}, ${Fmt.plural(n, 'episodio', 'episodi')}</span></div>
        <div class="acts"><button class="btn pri" type="button" data-act="follow" data-id="${esc(s.id)}">${icon('plus')} Segui</button><button class="btn" type="button" data-act="follow" data-id="${esc(s.id)}" data-all="1">${icon('checks')} L'ho già vista tutta</button></div>
      </div></div></section>
    <div class="dbody"><div class="main">${s.summary ? `<section><h2 style="margin-bottom:12px">Trama</h2><p class="plot-full">${esc(s.summary)}</p></section>` : ''}</div>
    <aside><div class="panel"><h3>Informazioni</h3><dl class="kv">${s.genres.length ? `<dt>Generi</dt><dd>${esc(s.genres.join(', '))}</dd>` : ''}${s.language ? `<dt>Lingua</dt><dd>${esc(s.language)}</dd>` : ''}${s.premiered ? `<dt>Prima TV</dt><dd>${esc(Fmt.day(s.premiered))}</dd>` : ''}${s.runtime ? `<dt>Durata episodio</dt><dd>${Fmt.runtime(s.runtime)}</dd>` : ''}</dl></div></aside></div>`;
}

/* ---------------------------------------------------------- liste */
V.lists = () => {
  const ls = Store.lists();
  return `<div class="page">
    <div class="page-h"><div><h1>Liste</h1><div class="sub">Raccolte di film e serie, come vuoi tu</div></div><button class="btn pri" type="button" data-act="newList">${icon('plus')} Nuova lista</button></div>
    ${ls.length ? `<div class="lgrid">${ls.map(l => {
      const items = l.items.map(Store.resolveRef).filter(Boolean);
      const cov = items.slice(0, 4);
      return `<a class="list-card" href="#lista/${encodeURIComponent(l.id)}"><div class="collage">${cov.map(x => poster(x.item)).join('')}</div><div class="lc-b"><b>${esc(l.name)}</b><small>${Fmt.plural(items.length, 'titolo', 'titoli')}</small></div></a>`;
    }).join('')}</div>` : emptyBox('Nessuna lista', 'Crea una lista (per esempio «Film di Natale» o «Da vedere con gli amici») e aggiungi titoli dalle loro schede.', `<button class="btn pri" type="button" data-act="newList">${icon('plus')} Nuova lista</button>`)}
  </div>`;
};
V.list = id => {
  const l = Store.lists().find(x => x.id === id);
  if (!l) return `<div class="page">${emptyBox('Lista non trovata', 'Forse è stata eliminata.', '<a class="btn" href="#liste">Tutte le liste</a>')}</div>`;
  const items = l.items.map(Store.resolveRef).filter(Boolean);
  return `<div class="page">
    <div class="page-h"><div><a class="mut" href="#liste" style="font-weight:650;font-size:14px">← Liste</a><h1 style="margin-top:6px">${esc(l.name)}</h1><div class="sub">${Fmt.plural(items.length, 'titolo', 'titoli')}</div></div>
      <button class="btn" type="button" data-act="renameList" data-id="${esc(l.id)}">${icon('edit')} Rinomina</button>
      <button class="btn danger" type="button" data-act="delList" data-id="${esc(l.id)}">${icon('trash')} Elimina</button></div>
    ${items.length ? `<div class="grid">${items.map(x => x.type === 'm' ? movieCard(x.item, { rmList: l.id }) : showCard(x.item, { rmList: l.id })).join('')}</div>`
      : emptyBox('Lista vuota', 'Apri la scheda di un film o di una serie e premi «Aggiungi» nel riquadro Liste.')}
  </div>`;
};

/* ---------------------------------------------------------- impostazioni */
V.settings = () => {
  const F = DB.File;
  const theme = (() => { try { return localStorage.getItem('cineteca.theme') || 'dark'; } catch (e) { return 'dark'; } })();
  const m = Store.movies(), s = Store.shows();
  const lastExport = (() => { try { return localStorage.getItem('cineteca.lastExport'); } catch (e) { return null; } })();
  const I = window.Install || {};
  const installBox = I.standalone?.()
    ? `<p><span class="tag">${icon('check')} Installata</span> Stai usando la Cineteca come app.</p>`
    : I.prompt
      ? `<p>Aggiungi la Cineteca alla schermata Home: si apre a tutto schermo, come un'app normale, e funziona anche senza rete.</p><div class="big-acts"><button class="btn pri" type="button" data-act="install">${icon('download')} Installa l'app</button></div>`
      : I.ios
        ? `<p>Su iPhone: apri questa pagina con <b>Safari</b>, tocca il tasto <b>Condividi</b> (il quadrato con la freccia) e scegli <b>Aggiungi alla schermata Home</b>.</p>`
        : /^https?:$/.test(location.protocol)
          ? `<p>Su Android: apri il menu di Chrome (⋮) e scegli <b>Installa app</b> o <b>Aggiungi a schermata Home</b>.</p>`
          : `<p>Per installarla sul telefono la Cineteca deve essere online (per esempio su GitHub Pages): da un file sul computer non si può installare.</p>`;
  const fileBox = {
    unsupported: location.protocol === 'file:'
      ? `<p>Aperta come file dal computer, la Cineteca non può salvarsi da sola su un file: Chrome non lo permette. Funziona invece dalla versione online, aperta con Chrome o Edge. Intanto esporta un backup ogni tanto e conservalo in OneDrive o Google Drive.</p>`
      : `<p>Su questo dispositivo il salvataggio automatico su file non è disponibile (funziona con Chrome o Edge sul computer). Esporta un backup ogni tanto e conservalo in OneDrive o Google Drive.</p>`,
    none: `<p>Collega un file (per esempio nella cartella OneDrive) e la Cineteca lo aggiornerà da sola a ogni modifica. Così i tuoi dati sono al sicuro anche se pulisci il browser.</p><div class="big-acts"><button class="btn pri" type="button" data-act="linkFile">${icon('save')} Collega un file di salvataggio</button></div>`,
    ok: `<p><span class="tag">${icon('check')} Attivo</span> Salvo ogni modifica in <b>${esc(F.name)}</b>${F.lastWrite ? `, l'ultima volta alle ${pad(F.lastWrite.getHours())}:${pad(F.lastWrite.getMinutes())}` : ''}.</p><div class="big-acts"><button class="btn" type="button" data-act="linkFile">Scegli un altro file</button><button class="btn ghost" type="button" data-act="unlinkFile">Scollega</button></div>`,
    perm: `<p>Il salvataggio su <b>${esc(F.name)}</b> è in pausa: il browser chiede di nuovo il permesso dopo un riavvio.</p><div class="big-acts"><button class="btn pri" type="button" data-act="regrant">Riattiva il salvataggio</button><button class="btn ghost" type="button" data-act="unlinkFile">Scollega</button></div>`,
    error: `<p>Non sono riuscito a scrivere su <b>${esc(F.name)}</b>. Il file potrebbe essere stato spostato.</p><div class="big-acts"><button class="btn pri" type="button" data-act="linkFile">Scegli di nuovo il file</button></div>`,
  }[F.state];
  const LS = Store.linkStatus();
  const keyRow = (pri) => `<div class="keyrow"><input class="field" id="tmdbKey" type="password" value="${esc(API.getKey())}" placeholder="Chiave API di TMDB" autocomplete="off" spellcheck="false" aria-label="Chiave API di TMDB"><button class="btn ${pri ? 'pri' : ''}" type="button" data-act="saveKey">Salva</button></div>`;
  const dbBox = API.hasKey()
    ? `<p><span class="tag">${icon('check')} Attivo</span> Film e serie arrivano da <b>TMDB</b>, con titoli, trame ed episodi in italiano. Se un titolo non c'è, lo cerco su IMDb.</p>
       <dl class="kv"><dt>Film collegati</dt><dd>${Fmt.num(LS.movies)} di ${Fmt.num(LS.moviesTotal)}</dd><dt>Serie collegate</dt><dd>${Fmt.num(LS.shows)} di ${Fmt.num(LS.showsTotal)}</dd></dl>
       ${LS.running ? `<p class="mut" style="font-size:14px"><span class="spin"></span> Collegamento in corso…</p>` : ''}
       ${LS.kept.length ? `<p class="mut" style="font-size:14px">Restano su TVmaze, dove sono più complete: ${LS.kept.map(x => `<a href="#serie/${encodeURIComponent(x.id)}" style="text-decoration:underline">${esc(x.title)}</a>`).join(', ')}.</p>` : ''}
       ${LS.missing.length ? `<p class="mut" style="font-size:14px">Non trovati su TMDB: ${LS.missing.slice(0, 8).map(x => `<a href="#${x.t === 'm' ? 'film' : 'serie'}/${encodeURIComponent(x.item.id)}" style="text-decoration:underline">${esc(x.item.title)}</a>`).join(', ')}${LS.missing.length > 8 ? ` e altri ${LS.missing.length - 8}` : ''}.</p>` : ''}
       ${LS.kept.length || LS.missing.length ? `<p class="mut" style="font-size:14px">Riprovo da solo ogni mese.</p>` : ''}
       ${!LS.running && (LS.movies < LS.moviesTotal || LS.shows < LS.showsTotal) ? `<div class="big-acts"><button class="btn" type="button" data-act="linkNow">${icon('refresh')} Riprova ora</button></div>` : ''}
       <details class="keybox"><summary>Chiave di TMDB</summary>${keyRow(false)}</details>`
    : `<p>Inserisci la tua chiave gratuita di <b>TMDB</b> per avere film e serie di tutto il mondo, con titoli, trame ed episodi in italiano. Senza chiave la Cineteca usa IMDb per i film e TVmaze per le serie.</p>${keyRow(true)}`;
  return `<div class="page">
    <div class="page-h"><div><h1>Impostazioni</h1></div></div>
    <div class="set-grid">
      <div class="panel"><h3>${icon('film')} Database di film e serie</h3>${dbBox}</div>
      <div class="panel"><h3>${icon('save')} Salvataggio automatico su file</h3>${fileBox}</div>
      <div class="panel"><h3>${icon('download')} Backup</h3>
        <p>I dati vivono in questo browser. Esporta un backup per spostarli sul telefono o su un altro computer, o per sicurezza; importalo per ripristinarli.${lastExport ? ` Ultimo backup esportato: <b>${esc(Fmt.date(lastExport))}</b>.` : ''}</p>
        <div class="big-acts"><button class="btn" type="button" data-act="exportJson">${icon('download')} Esporta backup</button><button class="btn" type="button" data-act="importJson">${icon('upload')} Importa backup</button></div>
      </div>
      <div class="panel"><h3>${icon('tv')} App sul telefono</h3>${installBox}</div>
      <div class="panel"><h3>${icon('sun')} Aspetto</h3><p>Tema dell'interfaccia.</p>
        <div class="seg">${[['dark', 'Scuro'], ['light', 'Chiaro'], ['auto', 'Come il sistema']].map(([v, l]) => `<button type="button" class="${theme === v ? 'on' : ''}" data-act="theme" data-v="${v}">${l}</button>`).join('')}</div>
      </div>
      <div class="panel"><h3>${icon('plus')} Aggiungi a mano</h3><p>Per i titoli che non trovi con la ricerca.</p>
        <div class="big-acts"><button class="btn" type="button" data-act="manualMovie">${icon('film')} Film</button><button class="btn" type="button" data-act="manualShow">${icon('tv')} Serie</button></div>
      </div>
      <div class="panel"><h3>${icon('refresh')} Aggiorna dati</h3><p>Le serie in onda si aggiornano da sole una volta al giorno. I dati dei film (voto IMDb, trama, cast) si aggiornano da soli una volta al mese, pochi alla volta, e ogni volta che apri la scheda di un film. Il tasto qui sotto scarica di nuovo episodi, stato e immagini di tutte le serie.</p>
        <div class="big-acts"><button class="btn" type="button" data-act="refreshAll">${icon('refresh')} Aggiorna tutte le serie</button></div>
      </div>
      <div class="panel"><h3>${icon('chart')} La tua libreria</h3>
        <dl class="kv"><dt>Film</dt><dd>${Fmt.num(m.length)} (${Fmt.num(m.filter(x => x.status === 'watched').length)} visti)</dd><dt>Serie</dt><dd>${Fmt.num(s.length)}</dd><dt>Liste</dt><dd>${Fmt.num(Store.lists().length)}</dd></dl>
        <p class="credits" style="margin-top:14px">Film importati da Movies FAD e TV Time, serie ed episodi da TV Time. Dati e immagini di film e serie da <a href="https://www.themoviedb.org" target="_blank" rel="noopener">TMDB</a>: questo prodotto usa l'API di TMDB ma non è approvato né certificato da TMDB. Voti IMDb e titoli mancanti da <a href="https://www.stremio.com" target="_blank" rel="noopener">Cinemeta</a>; serie non ancora collegate da <a href="https://www.tvmaze.com" target="_blank" rel="noopener">TVmaze</a> (licenza CC BY-SA).</p>
      </div>
      ${document.documentElement.dataset.build === 'web'
        ? `<div class="panel"><h3>${icon('trash')} Ricomincia</h3><p>Cancella tutti i film, le serie e le liste salvati su questo dispositivo. Esporta prima un backup se ti servono.</p>
        <div class="big-acts"><button class="btn danger" type="button" data-act="resetAll">Cancella tutto</button></div>
      </div>`
        : `<div class="panel"><h3>${icon('trash')} Ricomincia</h3><p>Cancella i dati di questo browser e reimporta quelli iniziali di Movies FAD e TV Time. Il file di salvataggio collegato non viene toccato.</p>
        <div class="big-acts"><button class="btn danger" type="button" data-act="resetAll">Ripristina i dati iniziali</button></div>
      </div>`}
    </div>
  </div>`;
};

V.more = () => `<div class="page">
  <div class="page-h"><div><h1>Altro</h1></div></div>
  <div class="more-links">
    <a href="#stats">${icon('chart')} Statistiche ${icon('chev')}</a>
    <a href="#liste">${icon('list')} Liste ${icon('chev')}</a>
    <a href="#impostazioni">${icon('gear')} Impostazioni e backup ${icon('chev')}</a>
  </div></div>`;

/* ---------------------------------------------------------- ricerca */
const Search = {
  q: '', seq: 0, online: { movies: null, shows: null, err: null, imdb: null }, hint: false,
  open() { $('#sres').hidden = false; },
  close() { $('#sres').hidden = true; this.hint = false; },
  isOpen() { return !$('#sres').hidden; },
  local(q) {
    const n = norm(q);
    const ms = Store.movies().filter(m => norm([m.title, ...m.aka].join(' ')).includes(n)).slice(0, 6);
    const ss = Store.shows().filter(s => norm([s.title, ...(s.aka || [])].join(' ')).includes(n)).slice(0, 4);
    return [...ss.map(s => ({ t: 's', it: s })), ...ms.map(m => ({ t: 'm', it: m }))];
  },
  input(q) {
    this.q = q.trim();
    if (!this.q) { this.hint ? this.render() : this.close(); return; }
    this.online = { movies: null, shows: null, err: null, imdb: null };
    this.open(); this.render();
    this.fetch();
  },
  fetch: debounce(async function () {
    const q = Search.q, seq = ++Search.seq;
    if (q.length < 2) return;
    const [m, s] = await Promise.allSettled([API.searchMovies(q), API.searchShows(q)]);
    if (seq !== Search.seq) return;
    Search.online = {
      movies: m.status === 'fulfilled' ? m.value : [],
      shows: s.status === 'fulfilled' ? s.value : [],
      err: m.status === 'rejected' && s.status === 'rejected' ? 'Non riesco a cercare online: controlla la connessione.' : null,
      imdb: null,
    };
    Search.render();
    // niente su TMDB? cerco subito anche su IMDb
    if (API.hasKey() && !Search.online.err && !Search.online.movies.length && !Search.online.shows.length) Search.fetchImdb();
  }, 380),
  async fetchImdb() {
    const q = Search.q, seq = Search.seq;
    if (!API.hasKey() || Search.online.imdb) return;
    Search.online.imdb = { loading: true };
    Search.render();
    const [m, s] = await Promise.allSettled([API.searchMoviesImdb(q), API.searchShowsImdb(q)]);
    if (seq !== Search.seq) return;
    // via quelli che TMDB ha già trovato (IMDb usa spesso il titolo inglese: confronto anche l'originale e l'anno)
    const tm = [...(Search.online.movies || []), ...(Search.online.shows || [])];
    const fresh = r => !tm.some(t => (!t.year || !r.year || Math.abs(t.year - r.year) <= 1) && Math.max(titleSim(r.title, t.title), titleSim(r.title, t.orig || '')) >= 0.8);
    Search.online.imdb = {
      movies: m.status === 'fulfilled' ? m.value.filter(fresh) : [],
      shows: s.status === 'fulfilled' ? s.value.filter(fresh) : [],
    };
    Search.render();
  },
  render() {
    const q = this.q;
    if (!q) {
      $('#sres').innerHTML = `<div class="sres-in"><div class="sres-box"><div class="sr-empty">Scrivi il titolo di un film o di una serie: cerco nella tua libreria e online${API.hasKey() ? ', su TMDB e su IMDb' : ''}.</div></div></div>`;
      return;
    }
    const loc = this.local(q);
    const O = this.online;
    const spin = '<span class="spin"></span>';
    const locHTML = loc.map(({ t, it }) => `<div class="sr-item"><a href="#${t === 'm' ? 'film' : 'serie'}/${encodeURIComponent(it.id)}">${poster(it)}</a><a class="t" href="#${t === 'm' ? 'film' : 'serie'}/${encodeURIComponent(it.id)}"><b>${esc(it.title)}</b><small>${t === 'm' ? 'Film' : 'Serie'}${it.year ? ` · ${it.year}` : ''} · ${t === 'm' ? (it.status === 'watched' ? 'visto' : 'da vedere') : esc(STATE_LBL[Store.info(it).state].toLowerCase())}</small></a><span></span></div>`).join('');
    const from = r => r.db === 'imdb' && API.hasKey() ? ' · da IMDb' : '';
    const movRow = r => {
      const ex = Store.movie(r.id);
      return `<div class="sr-item"><a href="#film/${encodeURIComponent(r.id)}">${poster(r)}</a><a class="t" href="#film/${encodeURIComponent(r.id)}"><b>${esc(r.title)}</b><small>Film${r.year ? ` · ${r.year}` : ''}${r.orig ? ` · ${esc(r.orig)}` : ''}${from(r)}</small></a>
        <div class="a">${ex ? `<span class="tag">${icon('check')} ${ex.status === 'watched' ? 'Visto' : 'Da vedere'}</span>` : `<button class="btn sm pri" type="button" data-act="srMovie" data-id="${esc(r.id)}" data-s="watched">${icon('check')} Visto</button><button class="btn sm" type="button" data-act="srMovie" data-id="${esc(r.id)}" data-s="watchlist" aria-label="Da vedere" title="Da vedere">${icon('bookmark')}</button>`}</div></div>`;
    };
    const showRow = r => {
      const ex = Store.show(r.id);
      return `<div class="sr-item"><a href="#serie/${encodeURIComponent(r.id)}">${poster(r)}</a><a class="t" href="#serie/${encodeURIComponent(r.id)}"><b>${esc(r.title)}</b><small>Serie${r.year ? ` · ${r.year}` : ''}${r.network ? ` · ${esc(r.network)}` : ''}${r.orig ? ` · ${esc(r.orig)}` : ''}${from(r)}</small></a>
        <div class="a">${ex ? `<span class="tag">${icon('check')} La segui</span>` : `<button class="btn sm pri" type="button" data-act="srFollow" data-id="${esc(r.id)}">${icon('plus')} Segui</button>`}</div></div>`;
    };
    const I = O.imdb;
    const mov = O.movies && [...O.movies.slice(0, 8), ...(I?.movies || []).slice(0, 5)].map(movRow).join('');
    const shw = O.shows && [...O.shows.slice(0, 6), ...(I?.shows || []).slice(0, 4)].map(showRow).join('');
    const more = API.hasKey() && O.movies && O.shows && !O.err
      ? (I?.loading ? `<div class="sr-empty">${spin} Cerco anche su IMDb…</div>`
        : !I ? `<div class="sr-empty">Non lo trovi? <button class="btn sm" type="button" data-act="searchImdb">${icon('search')} Cerca anche su IMDb</button></div>` : '')
      : '';
    $('#sres').innerHTML = `<div class="sres-in"><div class="sres-box">
      ${loc.length ? `<h4>${icon('home')} Nella tua libreria</h4>${locHTML}` : ''}
      <div class="sres-cols">
        <div><h4>${icon('film')} Film online ${O.movies ? '' : spin}</h4>${O.movies ? (mov || '<div class="sr-empty">Nessun film trovato.</div>') : ''}</div>
        <div><h4>${icon('tv')} Serie online ${O.shows ? '' : spin}</h4>${O.shows ? (shw || '<div class="sr-empty">Nessuna serie trovata.</div>') : ''}</div>
      </div>
      ${more}
      ${O.err ? `<div class="sr-empty">${esc(O.err)}</div>` : ''}
    </div></div>`;
  },
};
