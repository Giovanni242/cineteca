'use strict';
/* ============================================================
   App: navigazione, azioni, avvio
   ============================================================ */
{
  const NAV = [
    { r: 'home', l: 'Home', i: 'home' },
    { r: 'film', l: 'Film', i: 'film' },
    { r: 'serie', l: 'Serie', i: 'tv' },
    { r: 'calendario', l: 'Calendario', i: 'cal' },
    { r: 'liste', l: 'Liste', i: 'list' },
    { r: 'stats', l: 'Statistiche', i: 'chart' },
    { r: 'impostazioni', l: 'Impostazioni', i: 'gear' },
  ];
  const TABS = ['home', 'film', 'serie', 'calendario', 'altro'];
  const PARENT = { lista: 'liste', altro: 'altro' };

  /* ---------------------------------------------------------- router */
  let renderSeq = 0, currentRoute = '', pendingRender = false;

  function parseHash() {
    const [name, ...rest] = (location.hash.slice(1) || 'home').split('/');
    return { name, arg: rest.length ? decodeURIComponent(rest.join('/')) : null };
  }

  async function render({ keepScroll = false } = {}) {
    const { name, arg } = parseHash();
    let fn;
    if (name === 'film' && arg) fn = () => V.movie(arg);
    else if (name === 'serie' && arg) fn = () => V.show(arg);
    else if (name === 'lista' && arg) fn = () => V.list(arg);
    else fn = { home: V.home, film: V.movies, serie: V.shows, calendario: V.calendar, stats: V.stats, liste: V.lists, impostazioni: V.settings, altro: V.more }[name] || V.home;
    const seq = ++renderSeq;
    const y = window.scrollY;
    const route = location.hash;
    let html = fn();
    if (html instanceof Promise) {
      if (!keepScroll) $('#view').innerHTML = '<div class="boot"><div class="boot-logo"></div><p>Carico…</p></div>';
      html = await html;
      if (seq !== renderSeq) return;
    }
    $('#view').innerHTML = html;
    const same = keepScroll || route === currentRoute;
    currentRoute = route;
    window.scrollTo(0, same ? y : 0);
    updateNav(PARENT[name] || name);
    pendingRender = false;
  }

  /** ridisegna dopo una modifica, senza interrompere chi sta scrivendo */
  const rerender = () => {
    const a = document.activeElement;
    if (a && $('#view').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { pendingRender = true; return; }
    requestAnimationFrame(() => render({ keepScroll: true }));
  };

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
    const tabName = ['stats', 'liste', 'impostazioni'].includes(name) ? 'altro' : name;
    $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === name));
    $$('#tabbar a').forEach(a => a.classList.toggle('on', a.dataset.r === tabName));
    const ms = Store.movies(), today = todayStr(), wk = addDays(today, 7);
    const counts = {
      film: ms.filter(m => m.status === 'watched').length,
      serie: Store.shows().filter(s => Store.info(s).state === 'watching').length,
      calendario: Store.shows().filter(s => !s.archived).reduce((a, s) => a + Store.info(s).upcoming.filter(e => e[4] && e[4] <= wk).length, 0) || '',
      liste: Store.lists().length || '',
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
    $('#sideFoot').innerHTML = html;
  }
  let linkProg = null; // { done, total } mentre collego la libreria a TMDB
  function renderBanner() {
    const F = DB.File;
    let dismissed = false, lastExp = null;
    try { dismissed = +localStorage.getItem('cineteca.bannerOff') > Date.now(); lastExp = localStorage.getItem('cineteca.lastExport'); } catch (e) { /* */ }
    const empty = !Store.movies().length && !Store.shows().length;
    const later = '<button class="btn sm ghost" type="button" data-act="bannerOff">Più tardi</button>';
    let html = '';
    if (linkProg) {
      const pct = linkProg.total ? Math.round(linkProg.done / linkProg.total * 100) : 0;
      html = `<div class="banner">${icon('refresh')}<span>Collego la tua libreria a TMDB per avere titoli, trame ed episodi in italiano… <b>${linkProg.done} di ${linkProg.total}</b> (${pct}%)</span></div>`;
    } else if (F.state === 'perm') {
      html = `<div class="banner">${icon('save')}<span>Il salvataggio automatico su <b>${esc(F.name)}</b> è in pausa finché non lo riattivi.</span><button class="btn sm pri" type="button" data-act="regrant">Riattiva</button></div>`;
    } else if (empty || dismissed) {
      html = '';
    } else if (F.state === 'none') {
      html = `<div class="banner">${icon('save')}<span>I tuoi dati sono salvati solo in questo browser. Collega un file di backup (per esempio in OneDrive) e non li perderai mai.</span><button class="btn sm pri" type="button" data-act="linkFile">Collega un file</button>${later}</div>`;
    } else if (F.state === 'unsupported' && (!lastExp || Date.now() - new Date(lastExp) > 30 * 864e5)) {
      // telefono, o app aperta come file dal computer: niente salvataggio su file, ricorda di esportare ogni tanto
      html = `<div class="banner">${icon('save')}<span>${lastExp ? `L'ultimo backup è del <b>${esc(Fmt.date(lastExp))}</b>.` : 'Non hai ancora esportato un backup.'} Salvane uno su Drive o OneDrive: se il dispositivo si rompe o cancelli i dati del browser non perdi niente.</span><button class="btn sm pri" type="button" data-act="exportJson">Esporta backup</button>${later}</div>`;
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
    if (res && res.movies + res.shows > 0) {
      toast(`Collegati a TMDB: ${Fmt.plural(res.movies, 'film', 'film')} e ${Fmt.plural(res.shows, 'serie', 'serie')}${res.missMovies + res.missShows ? ` (${res.missMovies + res.missShows} non trovati)` : ''}`);
    }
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
    bannerOff: () => { try { localStorage.setItem('cineteca.bannerOff', Date.now() + 14 * 864e5); } catch (e) { /* */ } renderBanner(); },
    exportJson: () => { download(`cineteca-backup-${todayStr()}.json`, Store.exportText(true)); try { localStorage.setItem('cineteca.lastExport', nowIso()); } catch (e) { /* */ } toast('Backup esportato'); renderBanner(); render({ keepScroll: true }); },
    importJson: () => $('#importFile').click(),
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
      if (!(await confirmBox(web ? 'Cancellare tutti i dati?' : 'Ripristinare i dati iniziali?', web ? 'Film, serie e liste di questo dispositivo andranno persi (esporta prima un backup se ti servono).' : 'Tutte le modifiche fatte in questo browser andranno perse (esporta prima un backup se ti servono).', { ok: web ? 'Cancella tutto' : 'Ripristina', danger: true }))) return;
      await Store.resetAll();
      location.hash = '#home';
      location.reload();
    },
  };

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
  document.addEventListener('click', e => {
    const s = e.target.closest('.stars.edit');
    if (!s) return;
    const v = starVal(e, s);
    if (v == null) return;
    const [t, ...id] = s.dataset.id.split(':');
    const cur = t === 'm' ? Store.movie(id.join(':')).rating : Store.show(id.join(':')).myRating;
    Store.setRating(t, id.join(':'), cur === v ? 0 : v);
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
    const [t, ...id] = s.dataset.id.split(':');
    const cur = (t === 'm' ? Store.movie(id.join(':')).rating : Store.show(id.join(':')).myRating) || 0;
    const v = Math.max(0, Math.min(5, cur + (/Right|Up/.test(e.key) ? .5 : -.5)));
    Store.setRating(t, id.join(':'), v);
    requestAnimationFrame(() => $('.stars.edit')?.focus());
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
    if (t.dataset.notes) { const [k, ...id] = t.dataset.notes.split(':'); Store.setNotes(k, id.join(':'), t.value); }
    if (t.id === 'importFile' && t.files[0]) {
      try {
        const obj = JSON.parse(await t.files[0].text());
        const L = obj.library || obj;
        const empty = !Store.movies().length && !Store.shows().length;
        if (empty || await confirmBox('Importare il backup?', `Il backup contiene ${L.movies?.length ?? 0} film e ${L.shows?.length ?? 0} serie e sostituirà i dati attuali.`, { ok: 'Importa' })) {
          await Store.importData(obj);
          location.hash = '#home';
          runLink().then(() => Store.refreshStale({ force: false })).catch(() => {});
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
    Store.on(() => { rerender(); renderBanner(); if (Search.isOpen() && Search.q) Search.render(); });
    Store.onSave(renderSideFoot);
    window.addEventListener('hashchange', () => { sessionStorage.setItem('cineteca.nav', '1'); if (Search.isOpen() || Search.q) { Search.close(); Search.q = ''; $('#q').value = ''; } Tip.hide(); render(); });
    await render();
    renderBanner();
    renderSideFoot();
    if (DB.File.state === 'ok') Store.flush();
    // in sottofondo: le serie in onda (una volta al giorno), poi i dati dei film (una volta al mese);
    // prima, una volta sola, collega a TMDB i titoli che non lo sono ancora
    setTimeout(async () => {
      await runLink();
      try { await Store.refreshStale(); } catch (e) { /* offline */ }
      try { await Store.refreshMovies(); } catch (e) { /* offline */ }
    }, 1500);
    const flushNow = () => { if (Store.pending()) Store.flush(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
    window.addEventListener('pagehide', flushNow);
  })();
}
