'use strict';
/* ============================================================
   App: navigazione, azioni, avvio
   ============================================================ */
{
  const NAV = [
    { r: 'home', l: 'Home', i: 'home' },
    { r: 'film', l: 'Film', i: 'film' },
    { r: 'serie', l: 'Serie', i: 'tv' },
    { r: 'liste', l: 'Liste', i: 'list' },
    { r: 'calendario', l: 'Calendario', i: 'cal' },
    { r: 'stasera', l: 'Cosa guardo?', i: 'shuffle' },
    { r: 'diario', l: 'Diario', i: 'history' },
    { r: 'stats', l: 'Statistiche', i: 'chart' },
    { r: 'impostazioni', l: 'Impostazioni', i: 'gear' },
  ];
  const TABS = ['home', 'film', 'serie', 'liste', 'altro'];
  const PARENT = { lista: 'liste', raccolta: 'liste', raccolte: 'liste', altro: 'altro', diario: 'altro', stasera: 'altro' };

  /* ---------------------------------------------------------- router */
  let renderSeq = 0, currentRoute = '', pendingRender = false;
  let booted = false; // niente disegni prima che i dati siano caricati

  function parseHash() {
    const [name, ...rest] = (location.hash.slice(1) || 'home').split('/');
    return { name, arg: rest.length ? decodeURIComponent(rest.join('/')) : null };
  }

  async function render({ keepScroll = false } = {}) {
    if (!booted) return;
    const { name, arg } = parseHash();
    let fn;
    if (name === 'film' && arg) fn = () => V.movie(arg);
    else if (name === 'serie' && arg) fn = () => V.show(arg);
    else if (name === 'lista' && arg) fn = () => V.list(arg);
    else if (name === 'persona' && arg) fn = () => V.person(arg);
    else if (name === 'raccolte' && arg) fn = () => V.groups(arg);
    else if (name === 'raccolta' && arg) { const [kind, ...k] = arg.split('/'); fn = () => V.group(kind, k.join('/')); }
    else fn = { home: V.home, film: V.movies, serie: V.shows, calendario: V.calendar, stats: V.stats, liste: V.lists, impostazioni: V.settings, altro: V.more, diario: V.diary, stasera: V.tonight }[name] || V.home;
    const seq = ++renderSeq;
    const y = window.scrollY;
    const route = location.hash;
    let html = fn();
    if (html instanceof Promise) {
      // se la pagina arriva dalla rete, dopo un attimo mostro che sta caricando
      const slow = keepScroll ? null : setTimeout(() => { if (seq === renderSeq) $('#view').innerHTML = '<div class="boot"><div class="boot-logo"></div><p>Carico…</p></div>'; }, 140);
      html = await html;
      clearTimeout(slow);
      if (seq !== renderSeq) return;
    }
    const same = keepScroll || route === currentRoute;
    const swap = () => {
      $('#view').innerHTML = html;
      window.scrollTo(0, same ? y : 0);
      runLazy($('#view'));
    };
    // cambio di pagina morbido (dove il browser lo sa fare)
    if (!same && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(swap);
    else swap();
    currentRoute = route;
    updateNav(PARENT[name] || name);
    pendingRender = false;
  }

  /** ridisegna dopo una modifica, senza interrompere chi sta scrivendo */
  const rerender = () => {
    const a = document.activeElement;
    if (a && $('#view').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { pendingRender = true; return; }
    requestAnimationFrame(() => render({ keepScroll: true }));
  };
  /* aggiornamenti in sottofondo: ridisegno quando hai smesso di scorrere la pagina */
  let soonT = null, lastScroll = 0;
  window.addEventListener('scroll', () => { lastScroll = Date.now(); }, { passive: true });
  const rerenderSoon = () => {
    clearTimeout(soonT);
    soonT = setTimeout(function tick() {
      if (Date.now() - lastScroll < 900 || $('#dlg').classList.contains('open')) { soonT = setTimeout(tick, 900); return; }
      rerender();
    }, 1200);
  };
  window.App = { rerender: rerenderSoon };

  function renderNav() {
    $('#nav').innerHTML = NAV.map(n => `<a href="#${n.r}" data-r="${n.r}">${icon(n.i)}<span>${n.l}</span><span class="count" data-c="${n.r}"></span></a>`).join('');
    $('#tabbar').innerHTML = TABS.map(r => {
      const n = NAV.find(x => x.r === r) || { r: 'altro', l: 'Altro', i: 'more' };
      return `<a href="#${n.r}" data-r="${n.r}">${icon(n.i)}<span>${n.l}</span></a>`;
    }).join('');
    $('.search-i').innerHTML = icon('search');
    $('.add-btn .i-plus').replaceWith(document.createRange().createContextualFragment(icon('plus')));
  }
  function updateNav(name) {
    const tabName = ['stats', 'calendario', 'impostazioni', 'diario', 'stasera'].includes(name) ? 'altro' : name;
    $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === name));
    $$('#tabbar a').forEach(a => a.classList.toggle('on', a.dataset.r === tabName));
    const ms = Store.movies(), today = todayStr(), wk = addDays(today, 7);
    const counts = {
      film: ms.filter(m => m.status === 'watched').length,
      serie: Store.shows().filter(s => Store.info(s).state === 'watching').length,
      calendario: Store.shows().filter(s => !s.archived).reduce((a, s) => a + Store.info(s).upcoming.filter(e => e[4] && e[4] <= wk).length, 0) || '',
    };
    $$('#nav .count').forEach(c => { c.textContent = counts[c.dataset.c] !== undefined ? Fmt.num(counts[c.dataset.c]) || '' : ''; });
  }

  /* ---------------------------------------------------------- stato del salvataggio */
  function renderSideFoot() {
    const F = DB.File, ss = Store.saveState;
    const t = d => d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
    let html;
    if (ss.error) html = `<div class="save"><span class="dot warn"></span>Errore di salvataggio</div>`;
    else if (F.state === 'ok') html = `<div class="save"><span class="dot ok"></span>Salvato su file${F.lastWrite ? ` · ${t(F.lastWrite)}` : ''}</div>`;
    else if (F.state === 'perm') html = `<a class="save" href="#impostazioni"><span class="dot warn"></span>Salvataggio su file in pausa</a>`;
    else html = `<a class="save" href="#impostazioni"><span class="dot"></span>Salvato nel browser${ss.at ? ` · ${t(ss.at)}` : ''}</a>`;
    if (Sync.cfg) {
      const st = Sync.state, err = st.error && st.error.kind !== 'offline';
      html += `<a class="save" href="#impostazioni">${st.busy ? '<span class="spin"></span>Sincronizzo…' : err ? '<span class="dot warn"></span>Sincronizzazione da sistemare' : `<span class="dot ${st.at ? 'ok' : ''}"></span>${st.at ? `Sincronizzato · ${t(st.at)}` : st.error ? 'Sincronizzo appena c\'è rete' : 'Sincronizzazione attiva'}`}</a>`;
    }
    $('#sideFoot').innerHTML = html;
  }
  let linkProg = null; // { done, total } mentre collego la libreria a TMDB
  /* striscia in alto: solo per le cose importanti (il promemoria del backup sta nella home) */
  function renderBanner() {
    const F = DB.File, ss = Store.saveState;
    let html = '';
    if (ss.error) {
      html = `<div class="banner warn">${icon('save')}<span><b>Non riesco a salvare le modifiche</b> (${esc(ss.error)}). Fai subito un backup per non perderle.</span><button class="btn sm pri" type="button" data-act="exportJson">Fai il backup</button></div>`;
    } else if (linkProg) {
      const pct = linkProg.total ? Math.round(linkProg.done / linkProg.total * 100) : 0;
      html = `<div class="banner"><span class="spin"></span><span>Preparo la tua Cineteca con titoli, trame ed episodi in italiano… <b>${pct}%</b></span></div>`;
    } else if (Sync.cfg && Sync.state.error && ['auth', 'perm', 'missing', 'public'].includes(Sync.state.error.kind) && parseHash().name !== 'impostazioni') {
      html = `<div class="banner warn">${icon('refresh')}<span><b>La sincronizzazione è ferma.</b> ${esc(Sync.state.error.message)}</span><a class="btn sm pri" href="#impostazioni">Sistema</a></div>`;
    } else if (F.state === 'perm') {
      html = `<div class="banner">${icon('save')}<span>Il salvataggio automatico su <b>${esc(F.name)}</b> è in pausa.</span><button class="btn sm pri" type="button" data-act="regrant">Riattiva</button></div>`;
    }
    const b = $('#banner');
    if (b.innerHTML !== html) b.innerHTML = html;
  }

  async function runLink(opts = {}) {
    if (!API.hasKey()) return null;
    let res = null;
    try {
      res = await Store.linkLibrary({
        ...opts,
        onProgress: (done, total) => {
          if (total < 5) return; // pochi titoli: niente avviso
          linkProg = { done, total };
          renderBanner();
        },
      });
    } catch (e) {
      if (e.nokey) toast('La chiave di TMDB non funziona: controllala in Impostazioni.');
    } finally { linkProg = null; renderBanner(); }
    if (res && res.total >= 5 && res.movies + res.shows > 0) toast('La tua Cineteca è pronta, con i dati in italiano');
    if (parseHash().name === 'impostazioni') render({ keepScroll: true });
    return res;
  }

  /* ---------------------------------------------------------- dialoghi composti */
  async function addToListDialog(ref) {
    const body = () => `<div class="form">
      ${Store.lists().length ? `<div class="chips">${Store.lists().map(l => `<button type="button" class="chip ${l.items.includes(ref) ? 'acc' : ''}" data-l="${esc(l.id)}">${l.items.includes(ref) ? icon('check') : icon('plus')}${esc(l.name)}</button>`).join('')}</div>` : '<p class="mut">Non hai ancora liste.</p>'}
      <div style="display:flex;gap:8px"><input class="field" id="newListName" placeholder="Nuova lista…" style="flex:1" autocomplete="off"><button class="btn" type="button" data-new>Crea</button></div></div>`;
    await dialog({
      title: 'Aggiungi a una lista', body: body(), actions: [{ label: 'Fatto', value: true, primary: true }],
      onOpen(box) {
        const b = $('.dlg-b', box);
        b.onclick = e => {
          const c = e.target.closest('[data-l]');
          if (c) { Store.toggleInList(c.dataset.l, ref); b.innerHTML = body(); }
          if (e.target.closest('[data-new]')) {
            const name = $('#newListName', b).value.trim();
            if (!name) return;
            const id = Store.createList(name);
            Store.toggleInList(id, ref);
            b.innerHTML = body();
          }
        };
      },
    });
  }

  async function addTitlesDialog(listId) {
    const l = Store.lists().find(x => x.id === listId);
    if (!l) return;
    const rowHtml = (ref, it, sub, online) => {
      const has = l.items.includes(ref);
      return `<div class="sr-item">${poster(it)}<div class="t"><b>${esc(it.title)}</b><small>${esc(sub)}</small></div><div class="a">${has
        ? `<button class="btn sm on" type="button" data-ref="${esc(ref)}">${icon('check')} Nella lista</button>`
        : `<button class="btn sm pri" type="button" ${online ? `data-online="${esc(it.id)}"` : `data-ref="${esc(ref)}"`}>${icon('plus')} Aggiungi</button>`}</div></div>`;
    };
    await dialog({
      title: `Aggiungi a «${l.name}»`, wide: true,
      body: `<input class="field" id="atQ" type="search" style="width:100%" autocomplete="off" placeholder="Cerca un film o una serie…">
        <div id="atRes" class="at-res"><p class="mut" style="font-size:14px">Cerca nella tua Cineteca${API.hasKey() ? ' e online: i film trovati online finiscono anche in «Da vedere»' : ''}.</p></div>`,
      actions: [{ label: 'Fatto', value: true, primary: true }],
      onOpen(box) {
        const res = $('#atRes', box), q = $('#atQ', box);
        let online = [];
        const draw = () => {
          const v = norm(q.value.trim());
          if (v.length < 2) return;
          const ms = Store.movies().filter(m => norm([m.title, ...m.aka].join(' ')).includes(v)).slice(0, 12);
          const ss = Store.shows().filter(s => norm([s.title, ...(s.aka || [])].join(' ')).includes(v)).slice(0, 6);
          const on = online.filter(r => !Store.movie(r.id)).slice(0, 8);
          res.innerHTML = [...ss.map(s => rowHtml('s:' + s.id, s, 'Serie' + (s.year ? ` · ${s.year}` : ''))),
            ...ms.map(m => rowHtml('m:' + m.id, m, (m.year || '') + (m.status === 'watched' ? ' · visto' : ' · da vedere'))),
            ...on.map(r => rowHtml('', r, `Film${r.year ? ` · ${r.year}` : ''} · online`, true))].join('') || '<p class="mut" style="font-size:14px">Nessun titolo trovato.</p>';
        };
        const find = debounce(async () => {
          const v = q.value.trim();
          draw();
          if (v.length < 2 || !API.hasKey()) return;
          try { online = await API.searchMovies(v); } catch (e) { online = []; }
          if (q.value.trim() === v) draw();
        }, 300);
        q.oninput = () => { online = []; find(); };
        res.onclick = async e => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.ref) { Store.toggleInList(listId, b.dataset.ref); draw(); return; }
          if (b.dataset.online) {
            b.disabled = true; b.innerHTML = '<span class="spin"></span>';
            let data = null;
            try { data = await API.movieById(b.dataset.online); } catch (err) { data = null; }
            if (!data) { toast('Non riesco a scaricare il film: riprova.'); b.disabled = false; return; }
            const m = Store.addMovie(data, 'watchlist');
            if (m) Store.toggleInList(listId, 'm:' + m.id, true);
            draw();
          }
        };
        q.focus();
      },
    });
  }

  async function relinkDialog(kind, oldId, current) {
    const isM = kind === 'm';
    return dialog({
      title: isM ? 'Correggi abbinamento del film' : 'Collega la serie',
      wide: true,
      body: `<p class="mut" style="font-size:14.5px">Cerca il titolo giusto: ${isM ? 'le tue visioni, i voti e le note restano.' : 'voto, note e liste restano; gli episodi già visti restano nel conteggio.'}</p>
        <input class="field" id="rlQ" type="search" value="${esc(current)}" style="width:100%" autocomplete="off" placeholder="Titolo…">
        <div id="rlRes" style="margin-top:12px;display:grid;gap:4px"></div>`,
      actions: [{ label: 'Annulla', value: null }],
      onOpen(box, close) {
        const res = $('#rlRes', box), q = $('#rlQ', box);
        const run = debounce(async () => {
          const v = q.value.trim();
          if (v.length < 2) { res.innerHTML = ''; return; }
          res.innerHTML = '<span class="spin"></span>';
          try {
            const list = isM ? await API.searchMovies(v) : await API.searchShows(v);
            let more = [];
            if (API.hasKey() && list.length < 3) more = await (isM ? API.searchMoviesImdb(v) : API.searchShowsImdb(v)).catch(() => []);
            res.innerHTML = [...list.slice(0, 10), ...more.slice(0, 5)].map(r => `<div class="sr-item"><div>${poster(r)}</div><div class="t"><b>${esc(r.title)}</b><small>${r.year || ''}${r.network ? ` · ${esc(r.network)}` : ''}${r.orig ? ` · ${esc(r.orig)}` : ''}${r.db === 'imdb' && API.hasKey() ? ' · da IMDb' : ''}</small></div><div class="a"><button class="btn sm pri" type="button" data-pick="${esc(r.id)}">Scegli</button></div></div>`).join('') || '<div class="sr-empty">Nessun risultato.</div>';
          } catch (e) { res.innerHTML = '<div class="sr-empty">Ricerca non riuscita: controlla la connessione.</div>'; }
        }, 350);
        q.oninput = run; run();
        res.onclick = async e => {
          const b = e.target.closest('[data-pick]');
          if (!b) return;
          b.disabled = true; b.innerHTML = '<span class="spin"></span>';
          try {
            if (isM) {
              const data = await API.movieById(b.dataset.pick);
              if (!data) throw new Error();
              const nid = Store.relinkMovie(oldId, data);
              close(true); location.hash = '#film/' + encodeURIComponent(nid);
            } else {
              const r = await API.showById(b.dataset.pick);
              if (!r) throw new Error();
              const nid = await Store.relinkShow(oldId, r.show, r.episodes);
              close(true); location.hash = '#serie/' + encodeURIComponent(nid);
            }
          } catch (err) { toast('Non riesco a scaricare i dati: riprova.'); b.disabled = false; b.textContent = 'Scegli'; }
        };
      },
    });
  }

  async function addMovieQuick(id, status, btn) {
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>'; }
    let data = previewCache.get(id);
    try { data ||= await API.movieById(id); } catch (e) { data = null; }
    if (!data) {
      const r = [...(Search.online.movies || []), ...(Search.online.imdb?.movies || [])].find(x => x.id === id);
      if (!r) { toast('Non riesco a scaricare i dati del film: riprova.'); if (btn) btn.disabled = false; return; }
      data = { id: r.imdb || id, imdb: r.imdb || null, tmdb: r.tmdb || null, db: r.db, title: r.title, year: r.year, poster: r.poster, genres: [], director: [], cast: [] };
    }
    Store.addMovie(data, status);
  }
  async function followShow(id, all, btn) {
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>'; }
    let p = showPreview.get(String(id));
    try { p ||= await API.showById(id); } catch (e) { p = null; }
    if (!p) { toast('Non riesco a scaricare la serie: riprova.'); if (btn) btn.disabled = false; return; }
    await Store.addShow(p.show, p.episodes, { allWatched: all });
  }

  /* ---------------------------------------------------------- azioni */
  const A = {
    go: el => { location.hash = el.dataset.href; },
    back: el => { if (history.length > 1 && sessionStorage.getItem('cineteca.nav')) history.back(); else location.hash = el.dataset.to || '#home'; },
    openAdd: () => { Search.hint = true; $('#q').focus(); if (!$('#q').value) { Search.open(); Search.render(); } },
    rowScroll: el => { const r = el.parentElement.querySelector('.row'); r.scrollBy({ left: +el.dataset.d * r.clientWidth * .8, behavior: 'smooth' }); },

    tab: (el, e) => { UIS[el.dataset.scope].tab = el.dataset.v; saveUIS(); const want = el.dataset.scope === 'movies' ? '#film' : '#serie'; if (location.hash !== want) { e.preventDefault(); location.hash = want; } else render({ keepScroll: true }); },
    setView: el => { UIS.movies.view = el.dataset.v; saveUIS(); render({ keepScroll: true }); },
    clearFilters: () => { Object.assign(UIS.movies, { q: '', genre: '', decade: '' }); saveUIS(); render({ keepScroll: true }); },
    filterPerson: el => { Object.assign(UIS.movies, { tab: 'watched', q: el.dataset.name, genre: '', decade: '' }); saveUIS(); location.hash = '#film'; },
    /* scheda di una persona trovata per nome (dati vecchi senza codice, o serie di TVmaze) */
    openPerson: async el => {
      const name = el.dataset.name;
      if (!API.hasKey()) return A.filterPerson(el);
      try {
        const r = await API.searchPeople(name);
        const best = r.find(x => titleKey(x.name) === titleKey(name)) || r[0];
        if (best) location.hash = '#persona/' + best.id; else toast(`Non trovo la scheda di ${name}`);
      } catch (e) { toast('Non riesco a cercare: controlla la connessione'); }
    },
    personFilter: el => { UIS.person = { f: el.dataset.v }; saveUIS(); render({ keepScroll: true }); },
    bioMore: el => { const b = el.previousElementSibling; b.classList.toggle('clamp'); el.textContent = b.classList.contains('clamp') ? 'Leggi tutto' : 'Mostra meno'; },
    filters: async () => {
      await dialog({ title: 'Filtri e ordine', body: `<div class="form fsheet">${movieFilters()}<button class="btn ghost" type="button" data-act2="clear">Togli i filtri</button></div>`, actions: [{ label: 'Fatto', value: true, primary: true }],
        onOpen(box) {
          box.addEventListener('click', e => {
            const b = e.target.closest('[data-act="setView"]');
            if (b) { UIS.movies.view = b.dataset.v; saveUIS(); $$('[data-act="setView"]', box).forEach(x => x.classList.toggle('on', x === b)); $('#mlist').innerHTML = moviesList(); }
            if (e.target.closest('[data-act2="clear"]')) { Object.assign(UIS.movies, { genre: '', decade: '', sort: 'date' }); saveUIS(); $('.fsheet', box).innerHTML = movieFilters() + '<button class="btn ghost" type="button" data-act2="clear">Togli i filtri</button>'; $('#mlist').innerHTML = moviesList(); }
          });
        } });
      render({ keepScroll: true });
    },
    groupToList: el => { const refs = JSON.parse(el.dataset.refs || '[]'); location.hash = '#lista/' + encodeURIComponent(Store.createListWith(el.dataset.name, refs)); },
    addTitles: el => addTitlesDialog(el.dataset.id),
    restoreSnap: async el => {
      if (!(await confirmBox('Ripristinare questa copia?', `La Cineteca tornerà com'era in quel momento (${el.dataset.n}). Prima faccio una copia di com'è adesso, così puoi sempre tornare indietro.`, { ok: 'Ripristina' }))) return;
      try { await Store.restoreSnapshot(el.dataset.k); location.hash = '#home'; Store.refreshStale().catch(() => {}); } catch (e) { toast(e.message || 'Ripristino non riuscito'); }
    },
    filterGenre: el => { Object.assign(UIS.movies, { tab: 'watched', q: '', genre: el.dataset.g, decade: '' }); saveUIS(); location.hash = '#film'; },
    surprise: () => {
      const wl = Store.movies().filter(m => m.status === 'watchlist');
      if (!wl.length) return;
      const m = wl[Math.floor(Math.random() * wl.length)];
      location.hash = '#film/' + encodeURIComponent(m.id);
      toast(`Stasera: «${m.title}»`);
    },

    // film
    movieStatus: el => Store.setMovieStatus(el.dataset.id, el.dataset.s),
    previewAdd: el => addMovieQuick(el.dataset.id, el.dataset.s, el),
    srMovie: el => addMovieQuick(el.dataset.id, el.dataset.s, el),
    addViewing: async el => { const d = await datePromptBox('Quando l\'hai visto?'); if (d) Store.addViewing(el.dataset.id, d === todayStr() ? nowIso() : dayToIso(d)); },
    rmViewing: el => Store.removeViewing(el.dataset.id, +el.dataset.i),
    delMovie: async el => {
      const m = Store.movie(el.dataset.id);
      if (await confirmBox('Eliminare il film?', `«${m.title}» verrà tolto dalla libreria con visioni, voto e note.`, { ok: 'Elimina', danger: true })) {
        location.hash = '#film'; Store.removeMovie(m.id);
      }
    },
    relinkMovie: el => relinkDialog('m', el.dataset.id, Store.movie(el.dataset.id).title),

    // comuni
    fav: el => Store.toggleFav(el.dataset.t, el.dataset.id),
    addToList: el => addToListDialog(el.dataset.ref),

    // serie
    markNext: el => Store.markNext(el.dataset.id),
    toggleEp: el => { const s = Store.show(el.dataset.id); Store.toggleEp(s.id, el.dataset.k, !s.watched[el.dataset.k]); },
    /* scheda di un episodio: immagine, trama, voti, il tuo voto, visto/non visto */
    openEp: async el => {
      const s = Store.show(el.dataset.id), k = el.dataset.k;
      if (!s) return;
      const e = Store.info(s).reg.find(x => x[1] + 'x' + x[2] === k);
      if (!e) return;
      let X = DB.peek('epx:' + s.id);
      const body = loading => epSheet(Store.show(s.id) || s, e, X?.[k], loading);
      let box = null;
      dialog({ title: s.title, body: body(X === undefined && epxOk(s)), actions: [], onOpen(b) {
        box = b;
        b.addEventListener('click', ev => {
          if (!ev.target.closest('[data-epw]')) return;
          const cur = Store.show(s.id);
          Store.toggleEp(cur.id, k, !cur.watched[k]);
          $('.dlg-b', b).innerHTML = body(false);
        });
      } });
      if (X === undefined && epxOk(s)) {
        X = await DB.cached('epx:' + s.id, 7 * 864e5, () => API.episodeDetails(s)).catch(() => null);
        if (box?.isConnected) $('.dlg-b', box).innerHTML = body(false);
      }
    },
    upTo: el => Store.markUpTo(el.dataset.id, el.dataset.k),
    markSeason: el => Store.markSeason(el.dataset.id, +el.dataset.s, el.dataset.on === '1'),
    markAll: async el => {
      const on = el.dataset.on === '1', s = Store.show(el.dataset.id);
      if (!on && !(await confirmBox('Azzerare gli episodi?', `Tutti gli episodi di «${s.title}» torneranno non visti.`, { ok: 'Azzera', danger: true }))) return;
      Store.markAll(s.id, on);
    },
    toggleSeason: el => {
      const s = Store.show(el.dataset.id), n = +el.dataset.s;
      const box = el.closest('.season');
      const open = !box.classList.contains('open');
      box.classList.toggle('open', open);
      el.setAttribute('aria-expanded', open);
      const i = Store.info(s);
      let cur = UIS.open[s.id] || $$('.season.open', box.parentElement).map(b => +b.dataset.season).filter(x => x !== n);
      cur = open ? [...new Set([...cur, n])] : cur.filter(x => x !== n);
      UIS.open[s.id] = cur; saveUIS();
      if (open && !$('.season-b', box).innerHTML) $('.season-b', box).innerHTML = seasonRows(s, n);
      void i;
    },
    extra: el => Store.manualExtra(el.dataset.id, +el.dataset.d),
    archive: el => Store.setArchived(el.dataset.id, el.dataset.v === '1'),
    delShow: async el => {
      const s = Store.show(el.dataset.id);
      if (await confirmBox('Eliminare la serie?', `«${s.title}» verrà tolta dalla libreria con tutti gli episodi segnati.`, { ok: 'Elimina', danger: true })) {
        location.hash = '#serie'; Store.removeShow(s.id);
      }
    },
    relinkShow: el => relinkDialog('s', el.dataset.id, Store.show(el.dataset.id).title),
    refreshShow: async el => {
      el.disabled = true; el.innerHTML = '<span class="spin"></span> Aggiorno…';
      try { await Store.refreshShow(el.dataset.id) ? toast('Episodi aggiornati') : toast('Aggiornamento non riuscito'); } catch (e) { toast('Aggiornamento non riuscito: controlla la connessione'); render({ keepScroll: true }); }
    },
    follow: el => followShow(el.dataset.id, el.dataset.all === '1', el),
    srFollow: el => followShow(el.dataset.id, false, el),
    refreshCal: async el => {
      el.disabled = true; el.innerHTML = '<span class="spin"></span> Aggiorno…';
      const n = await Store.refreshStale({ running: true });
      toast(n ? `Aggiornate ${n} serie` : 'Tutto già aggiornato');
      render({ keepScroll: true });
    },
    searchImdb: () => Search.fetchImdb(),
    linkNow: async el => { el.disabled = true; el.innerHTML = '<span class="spin"></span> Collego…'; await runLink({ force: true }); },
    saveKey: async () => {
      const inp = $('#tmdbKey'), k = inp.value.trim();
      if (!k) {
        if (API.hasKey() && await confirmBox('Togliere la chiave di TMDB?', 'La ricerca tornerà a usare IMDb per i film e TVmaze per le serie.', { ok: 'Togli' })) { API.setKey(''); render({ keepScroll: true }); }
        return;
      }
      let ok = false;
      try { ok = await API.testKey(k); } catch (e) { toast('Non riesco a controllare la chiave: sei online?'); return; }
      if (!ok) { toast('Questa chiave non funziona: copia la «API Key» da themoviedb.org.'); inp.focus(); return; }
      API.setKey(k);
      toast('Chiave di TMDB salvata');
      render({ keepScroll: true });
      runLink();
    },
    refreshAll: async el => {
      el.disabled = true;
      const n = await Store.refreshStale({ force: true, onProgress: (i, t) => { el.innerHTML = `<span class="spin"></span> ${i} di ${t}…`; } });
      toast(`Aggiornate ${n} serie`);
      render({ keepScroll: true });
    },

    // diario e «cosa guardo stasera?»
    diaryF: el => { UIS.diary.f = el.dataset.v; UIS.diary.n = 40; saveUIS(); render({ keepScroll: true }); },
    diaryMore: () => { UIS.diary.n += 60; saveUIS(); render({ keepScroll: true }); },
    tonightSrc: el => { UIS.tonight.src = el.dataset.v; saveUIS(); render({ keepScroll: true }); },
    tonightNext: el => { el.disabled = true; Tonight.cur = null; Tonight.key = ''; render({ keepScroll: true }); },

    // statistiche
    statYear: el => { UIS.stats.year = +el.dataset.k; saveUIS(); render({ keepScroll: true }); },
    statMetric: el => { UIS.stats.metric = el.dataset.v; saveUIS(); render({ keepScroll: true }); },

    // liste
    newList: async () => { const name = await promptBox('Nuova lista', { label: 'Nome', placeholder: 'Per esempio: Film di Natale', ok: 'Crea' }); if (name) location.hash = '#lista/' + encodeURIComponent(Store.createList(name)); },
    renameList: async el => { const l = Store.lists().find(x => x.id === el.dataset.id); const name = await promptBox('Rinomina lista', { label: 'Nome', value: l.name }); if (name) Store.renameList(l.id, name); },
    delList: async el => { const l = Store.lists().find(x => x.id === el.dataset.id); if (await confirmBox('Eliminare la lista?', `La lista «${l.name}» verrà eliminata. I film e le serie restano nella libreria.`, { ok: 'Elimina', danger: true })) { location.hash = '#liste'; Store.deleteList(l.id); } },
    rmFromList: el => Store.toggleInList(el.dataset.l, el.dataset.ref),

    // impostazioni
    linkFile: async () => {
      try { await DB.File.link(); await Store.flush(); toast(`Salvo tutto in ${DB.File.name}`); } catch (e) { if (e.name !== 'AbortError') { console.warn(e); toast(`Non è stato possibile collegare il file (${e.name || 'errore'}). Intanto usa Esporta backup.`); } }
      renderBanner(); renderSideFoot(); render({ keepScroll: true });
    },
    unlinkFile: async () => { await DB.File.unlink(); toast('File scollegato'); renderBanner(); renderSideFoot(); render({ keepScroll: true }); },
    regrant: async () => { if (await DB.File.regrant()) { await Store.flush(); toast('Salvataggio su file riattivato'); } renderBanner(); renderSideFoot(); render({ keepScroll: true }); },
    bannerOff: () => { try { localStorage.setItem('cineteca.bannerOff', Date.now() + 14 * 864e5); } catch (e) { /* */ } render({ keepScroll: true }); },
    exportJson: async () => {
      const name = `cineteca-backup-${todayStr()}.json`, text = Store.exportText(true);
      const done = msg => { try { localStorage.setItem('cineteca.lastExport', nowIso()); } catch (e) { /* */ } toast(msg); renderBanner(); render({ keepScroll: true }); };
      // sul telefono: si apre il menu Condividi, per salvarlo subito su Drive o mandarlo per mail
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
        const file = new File([text], name, { type: 'application/json' });
        if (navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: 'Backup della Cineteca' }); done('Backup pronto'); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
      }
      download(name, text);
      done('Backup salvato nella cartella Download');
    },
    importJson: () => $('#importFile').click(),
    syncSetup: () => syncSetup(),
    syncNow: () => Sync.now({ loud: true }).then(ok => { if (ok) toast('Sincronizzato'); }),
    syncPhone: () => {
      const link = Sync.phoneLink();
      if (!link) return;
      dialog({
        title: 'Collega un telefono',
        body: `<div class="qr-box">${QR.svg(link, { ecl: 'L', label: 'Codice QR per collegare il telefono' })}</div>
          <ol class="qr-steps"><li>Sul telefono apri la <b>fotocamera</b> e inquadra il codice.</li><li>Tocca il link che compare: si apre la Cineteca e ti chiede di collegarla.</li><li>I tuoi dati arrivano da soli. Poi, dal menu di Chrome (⋮), scegli <b>Installa app</b>.</li></ol>
          <p class="mut" style="font-size:13.5px;margin:8px 0 0">Il codice contiene la chiave del tuo archivio: non mostrarlo ad altri. In alternativa puoi importare sul telefono un backup fatto qui, che contiene anche il collegamento.</p>`,
        actions: [{ label: 'Fatto', value: null, primary: true }],
      });
    },
    syncOff: async () => {
      if (!(await confirmBox('Disattivare la sincronizzazione?', 'Questo dispositivo smette di sincronizzarsi. I dati restano qui e nell\'archivio su GitHub: puoi riattivarla quando vuoi.', { ok: 'Disattiva' }))) return;
      await Sync.disconnect();
      toast('Sincronizzazione disattivata');
      renderSideFoot(); render({ keepScroll: true });
    },
    theme: el => { try { localStorage.setItem('cineteca.theme', el.dataset.v); } catch (e) { /* */ } applyTheme(); render({ keepScroll: true }); },
    manualMovie: async () => {
      const r = await dialog({
        title: 'Aggiungi un film a mano',
        body: `<div class="form">
          <div><label class="lbl" for="mmT">Titolo</label><input class="field" id="mmT" autocomplete="off"></div>
          <div class="two"><div><label class="lbl" for="mmY">Anno</label><input class="field" id="mmY" type="number" min="1890" max="2100" inputmode="numeric"></div>
          <div><label class="lbl" for="mmR">Durata (minuti)</label><input class="field" id="mmR" type="number" min="1" max="600" inputmode="numeric"></div></div>
          <div><label class="lbl" for="mmS">Stato</label><select class="field" id="mmS"><option value="watched">Visto oggi</option><option value="watchlist">Da vedere</option></select></div></div>`,
        actions: [{ label: 'Annulla', value: null }, { label: 'Aggiungi', primary: true, value: b => { const t = $('#mmT', b).value.trim(); if (!t) { $('#mmT', b).focus(); return false; } return { t, y: +$('#mmY', b).value || null, r: +$('#mmR', b).value || null, s: $('#mmS', b).value }; } }],
      });
      if (!r) return;
      const m = Store.addMovie({ id: 'x-' + Date.now().toString(36), imdb: null, title: r.t, year: r.y, runtime: r.r, poster: null, genres: [], director: [], cast: [] }, r.s);
      if (m) location.hash = '#film/' + encodeURIComponent(m.id);
    },
    manualShow: async () => {
      const r = await dialog({
        title: 'Aggiungi una serie a mano',
        body: `<div class="form"><div><label class="lbl" for="msT">Titolo</label><input class="field" id="msT" autocomplete="off"></div>
          <div><label class="lbl" for="msN">Episodi già visti</label><input class="field" id="msN" type="number" min="0" value="0" inputmode="numeric"></div>
          <p class="mut" style="font-size:14px;margin:0">Prima prova a cercarla in alto: quasi tutte le serie sono su TMDB o IMDb, con l'elenco degli episodi e le date di uscita.</p></div>`,
        actions: [{ label: 'Annulla', value: null }, { label: 'Aggiungi', primary: true, value: b => { const t = $('#msT', b).value.trim(); if (!t) return false; return { t, n: Math.max(0, +$('#msN', b).value || 0) }; } }],
      });
      if (!r) return;
      const id = 'x-' + Date.now().toString(36);
      await Store.addShow({ id, manual: true, title: r.t, status: 'Ended', genres: [], runtime: null, poster: null }, []);
      if (r.n) Store.commit('', () => { const s = Store.show(id); s.extra = Array(r.n).fill(nowIso()); }, { undo: false, silent: true });
      location.hash = '#serie/' + encodeURIComponent(id);
    },
    resetAll: async () => {
      const web = document.documentElement.dataset.build === 'web';
      if (!(await confirmBox(web ? 'Cancellare tutti i dati?' : 'Ripristinare i dati iniziali?', `${web ? 'Film, serie e liste di questo dispositivo verranno cancellati.' : 'Tutte le modifiche fatte in questo browser verranno cancellate.'} Prima faccio una copia di sicurezza: se cambi idea la ritrovi in Impostazioni.`, { ok: web ? 'Cancella tutto' : 'Ripristina', danger: true }))) return;
      await Store.resetAll();
      location.hash = '#home';
      location.reload();
    },
  };

  /* ---------------------------------------------------------- sincronizzazione */
  function syncSetup() {
    return dialog({
      title: 'Attiva la sincronizzazione', wide: true, body: syncSetupBody(), actions: [{ label: 'Chiudi', value: null }],
      onOpen: (box, close) => {
        const go = $('#ghGo', box), inp = $('#ghTok', box), msg = $('#ghMsg', box);
        const run = async () => {
          if (!inp.value.trim()) { inp.focus(); return; }
          go.disabled = true; go.innerHTML = '<span class="spin"></span> Controllo…';
          msg.className = 'sync-msg'; msg.textContent = '';
          try {
            const c = await Sync.connect(inp.value);
            close(true);
            toast(`Sincronizzazione attiva con ${c.owner}/${c.repo}`);
            render({ keepScroll: true }); renderSideFoot();
          } catch (e) {
            msg.className = 'sync-msg err'; msg.textContent = e.message || 'Non è stato possibile collegarsi.';
            go.disabled = false; go.textContent = 'Collega';
          }
        };
        go.onclick = run;
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(); } });
      },
    });
  }
  /** aperta dal codice QR: #collega=<chiave>~<utente>~<archivio> */
  async function linkFromHash(c) {
    const ok = await confirmBox('Collegare questo dispositivo?', `La Cineteca si sincronizzerà con l'archivio privato «${c.owner}/${c.repo}» su GitHub: i film, le serie e le liste di qui e dell'altro dispositivo verranno uniti. Collega solo un codice che hai creato tu.`, { ok: 'Collega' });
    if (!ok) return;
    toast('Collego e scarico i tuoi dati…');
    try {
      await Sync.connect(c.token, { owner: c.owner, repo: c.repo });
      toast('Fatto: questo dispositivo è sincronizzato');
      render({ keepScroll: true }); renderSideFoot();
    } catch (e) { toast(e.message || 'Collegamento non riuscito', { ms: 9000 }); }
  }

  /* ---------------------------------------------------------- eventi */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && !el.closest('.dlg-root')) {
      const fn = A[el.dataset.act];
      if (fn) {
        if (el.closest('a') && el.dataset.act !== 'tab') e.preventDefault();
        fn(el, e);
        return;
      }
    }
    // chiudi la ricerca cliccando fuori
    if (Search.isOpen() && e.target.id === 'sres') { Search.close(); }
    if (Search.isOpen() && e.target.closest('#sres a')) { Search.close(); $('#q').value = ''; Search.q = ''; }
  });

  // stelle: clic a metà stella = mezzo punto
  const starVal = (e, starsEl) => {
    const st = e.target.closest('.star');
    if (!st) return null;
    const r = st.getBoundingClientRect();
    return +st.dataset.v - (e.clientX - r.left < r.width / 2 ? .5 : 0);
  };
  // riferimenti: m:<film>, s:<serie>, e:<serie>:<stagione>x<episodio>
  const rateRef = ref => { const [t, ...r] = ref.split(':'); const k = t === 'e' ? r.pop() : null; return { t, id: r.join(':'), k }; };
  const rateGet = ref => {
    const x = rateRef(ref);
    if (x.t === 'e') return Store.show(x.id)?.epRate?.[x.k] || 0;
    return (x.t === 'm' ? Store.movie(x.id)?.rating : Store.show(x.id)?.myRating) || 0;
  };
  const rateSet = (el, v) => {
    const ref = el.dataset.id, x = rateRef(ref);
    if (x.t === 'e') Store.setEpRating(x.id, x.k, v); else Store.setRating(x.t, x.id, v);
    if (el.closest('#dlg')) el.outerHTML = stars(v, 'rate', ref); // la finestra non si ridisegna da sola
  };
  document.addEventListener('click', e => {
    const s = e.target.closest('.stars.edit');
    if (!s) return;
    const v = starVal(e, s);
    if (v == null) return;
    rateSet(s, rateGet(s.dataset.id) === v ? 0 : v);
  }, true);
  document.addEventListener('mousemove', e => {
    const s = e.target.closest('.stars.edit');
    if (!s) return;
    const v = starVal(e, s);
    $$('.star', s).forEach((st, i) => { st.classList.toggle('hov', v != null && i + 1 <= v); st.classList.toggle('hovh', v != null && i + .5 === v); });
  });
  document.addEventListener('mouseout', e => {
    const s = e.target.closest?.('.stars.edit');
    if (s && !s.contains(e.relatedTarget)) $$('.star', s).forEach(st => st.classList.remove('hov', 'hovh'));
  });
  document.addEventListener('keydown', e => {
    const s = e.target.closest?.('.stars.edit');
    if (!s || !['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const ref = s.dataset.id;
    const v = Math.max(0, Math.min(5, rateGet(ref) + (/Right|Up/.test(e.key) ? .5 : -.5)));
    rateSet(s, v);
    requestAnimationFrame(() => document.querySelector(`.stars.edit[data-id="${CSS.escape(ref)}"]`)?.focus());
  });

  // immagini che non si caricano: prima il ripiego (data-fb), poi il segnaposto
  document.addEventListener('error', e => {
    const t = e.target;
    if (!t || t.tagName !== 'IMG') return;
    if (t.dataset.fb) { const f = t.dataset.fb; delete t.dataset.fb; t.classList.add('fb'); t.src = f; return; }
    t.classList.add('broken');
  }, true);

  // tooltip dei grafici
  document.addEventListener('mouseover', e => {
    const el = e.target.closest?.('[data-tip]');
    if (el) Tip.show(el, el.dataset.tip); else Tip.hide();
  });
  document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (el) Tip.show(el, el.dataset.tip); });
  window.addEventListener('scroll', () => Tip.hide(), { passive: true });

  // filtri (input/select con data-f="sezione.campo")
  const applyFilter = el => {
    const [scope, key] = el.dataset.f.split('.');
    UIS[scope][key] = el.value; saveUIS();
    if (scope === 'movies') $('#mlist').innerHTML = moviesList();
    if (scope === 'shows') $('#slist').innerHTML = showsList();
  };
  const applyFilterDeb = debounce(applyFilter, 150);
  document.addEventListener('input', e => {
    if (e.target.dataset.f) (e.target.tagName === 'INPUT' ? applyFilterDeb : applyFilter)(e.target);
    if (e.target.id === 'q') Search.input(e.target.value);
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.f && t.tagName === 'SELECT') applyFilter(t);
    if (t.dataset.actChange === 'tonightLen') { UIS.tonight.len = +t.value; saveUIS(); render({ keepScroll: true }); }
    if (t.dataset.notes) { const [k, ...id] = t.dataset.notes.split(':'); Store.setNotes(k, id.join(':'), t.value); }
    if (t.id === 'importFile' && t.files[0]) {
      try {
        const obj = JSON.parse(await t.files[0].text());
        const L = obj.library || obj;
        const empty = !Store.movies().length && !Store.shows().length;
        if (empty || await confirmBox('Importare il backup?', `Il backup contiene ${L.movies?.length ?? 0} film e ${L.shows?.length ?? 0} serie e sostituirà i dati attuali.`, { ok: 'Importa' })) {
          await Store.importData(obj);
          location.hash = '#home';
          if (Sync.cfg) Sync.now({ loud: true });
          runLink().then(() => Store.upgradeMeta()).then(() => Store.refreshStale({ force: false })).catch(() => {});
        }
      } catch (err) { toast(err.message || 'File non valido'); }
      t.value = '';
    }
  });
  document.addEventListener('focusout', e => {
    if (pendingRender && $('#view').contains(e.target)) setTimeout(() => { if (pendingRender) rerender(); }, 50);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('[role=button][data-act]')) { e.preventDefault(); e.target.click(); }
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); $('#q').focus(); }
    if (e.key === 'Escape' && Search.isOpen()) { Search.close(); $('#q').blur(); }
  });
  $('#q').addEventListener('focus', () => { if ($('#q').value.trim()) { Search.open(); Search.render(); } });

  /* ---------------------------------------------------------- tema */
  function applyTheme() {
    let t = 'dark';
    try { t = localStorage.getItem('cineteca.theme') || 'dark'; } catch (e) { /* */ }
    document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : t;
  }
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);

  /* ---------------------------------------------------------- installazione come app */
  window.Install = {
    prompt: null,
    standalone: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    ios: /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); Install.prompt = e; if (parseHash().name === 'impostazioni') render({ keepScroll: true }); });
  window.addEventListener('appinstalled', () => { Install.prompt = null; toast('Cineteca installata'); });
  A.install = async () => {
    if (!Install.prompt) return;
    Install.prompt.prompt();
    await Install.prompt.userChoice.catch(() => {});
    Install.prompt = null;
    render({ keepScroll: true });
  };

  /* ---------------------------------------------------------- avvio */
  (async function boot() {
    const qrLink = Sync.parseLink(location.hash);
    // titolo condiviso da un'altra app (Android: Condividi → Cineteca)
    const sp = new URLSearchParams(location.search);
    const shared = ['title', 'text', 'url'].map(k => sp.get(k)).filter(Boolean).join(' ');
    if (shared) history.replaceState(null, '', location.pathname + '#home');
    if (qrLink || location.hash.startsWith('#collega=')) history.replaceState(null, '', location.pathname + location.search + '#home');
    renderNav();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.storage?.persist?.().catch(() => {});
    try {
      await DB.open();
    } catch (e) {
      $('#view').innerHTML = `<div class="page">${emptyBox('Il browser non permette di salvare i dati', 'Apri la Cineteca con Chrome, Edge o Firefox (non in modalità privata).')}</div>`;
      return;
    }
    await DB.File.init();
    try {
      await Store.load(msg => { $('#bootMsg').textContent = msg; });
    } catch (e) {
      console.error(e);
      $('#view').innerHTML = `<div class="page">${emptyBox('Non riesco a caricare i dati', String(e.message || e))}</div>`;
      return;
    }
    Store.on(bg => { if (bg) rerenderSoon(); else rerender(); renderBanner(); if (!bg && Search.isOpen() && Search.q) Search.render(); });
    Store.onSave(() => { renderSideFoot(); renderBanner(); });
    window.addEventListener('hashchange', () => { sessionStorage.setItem('cineteca.nav', '1'); if (Search.isOpen() || Search.q) { Search.close(); Search.q = ''; $('#q').value = ''; } Tip.hide(); render(); });
    booted = true;
    await render();
    renderBanner();
    renderSideFoot();
    if (DB.File.state === 'ok') Store.flush();
    Sync.on(() => {
      renderSideFoot(); renderBanner();
      const p = $('#syncPanel');
      if (p && !p.contains(document.activeElement)) p.innerHTML = `<h3>${icon('refresh')} Telefono e computer sincronizzati</h3>${syncBox()}`;
    });
    Sync.init();
    if (qrLink) setTimeout(() => linkFromHash(qrLink), 300);
    if (shared) setTimeout(() => openShared(shared), 200);
    // in sottofondo: le serie in onda (una volta al giorno), poi i dati dei film (una volta al mese);
    // prima, una volta sola, collega a TMDB i titoli che non lo sono ancora
    setTimeout(async () => {
      await Store.dailySnapshot();
      DB.pruneCache().catch(() => {});
      await runLink();
      try { await Store.upgradeMeta(); } catch (e) { /* offline */ }
      try { await Store.refreshStale(); } catch (e) { /* offline */ }
      try { await Store.refreshMovies(); } catch (e) { /* offline */ }
    }, 1500);
    const flushNow = () => { if (Store.pending()) Store.flush(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
    window.addEventListener('pagehide', flushNow);
  })();
}
