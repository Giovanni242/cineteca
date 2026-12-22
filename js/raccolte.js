'use strict';
/* ============================================================
   Liste e raccolte: le liste fatte da te e i raggruppamenti automatici
   (saghe, registi, attori, temi, case di produzione, generi, paesi, decenni).
   Scheda delle persone: foto, biografia, filmografia.
   ============================================================ */

/* temi: parole chiave di TMDB (un film ci entra se ne ha almeno una) */
const THEMES = [
  ['natale', 'Film di Natale', [207317]],
  ['supereroi', 'Supereroi', [9715]],
  ['libri', 'Tratti da un libro', [818]],
  ['storie-vere', 'Storie vere', [9672, 5565]],
  ['anime', 'Anime', [210024]],
  ['fumetti', 'Dai fumetti', [9717]],
  ['videogiochi', 'Dai videogiochi', [41645]],
  ['tempo', 'Viaggi nel tempo', [4379]],
  ['spazio', 'Nello spazio', [3801, 252634]],
  ['alieni', 'Alieni', [9951]],
  ['robot', 'Robot', [14544]],
  ['magia', 'Magia e streghe', [2343, 616]],
  ['fiabe', 'Fiabe', [3205]],
  ['animali', 'Animali parlanti', [267848]],
  ['dinosauri', 'Dinosauri', [12616]],
  ['pirati', 'Pirati', [12988]],
  ['halloween', 'Halloween', [3335]],
  ['fantasmi', 'Fantasmi e case infestate', [162846, 3358]],
  ['zombie', 'Zombie', [12377]],
  ['vampiri', 'Vampiri', [3133]],
  ['serial-killer', 'Serial killer', [10714]],
  ['mafia', 'Mafia', [10391, 155538]],
  ['rapine', 'Colpi e rapine', [10051]],
  ['spie', 'Spie', [470]],
  ['guerra', 'Seconda guerra mondiale', [1956]],
  ['distopie', 'Futuri distopici', [4565, 4458]],
  ['catastrofi', 'Catastrofi', [10617]],
  ['squali', 'Squali', [15097]],
  ['scuola', 'A scuola', [6270]],
  ['crescere', 'Diventare grandi', [10683]],
  ['viaggi', 'In viaggio', [7312]],
  ['sport', 'Sport', [6075, 209476, 13042]],
  ['corse', 'Corse in auto', [830]],
  ['arti-marziali', 'Arti marziali', [779]],
  ['musical', 'Musical', [4344]],
  ['tribunale', 'In tribunale', [33519]],
  ['prigione', 'In prigione', [378]],
  ['remake', 'Remake', [9714]],
];

const KINDS = {
  saga: { label: 'Saghe', icon: 'layers', min: 1, sub: 'I film di ogni saga, anche quelli che ti mancano' },
  regia: { label: 'Registi', icon: 'film', min: 3, sub: 'I registi di cui hai visto più film' },
  attori: { label: 'Attori', icon: 'user', min: 4, sub: 'Gli attori che hai visto più spesso' },
  temi: { label: 'Temi', icon: 'tag', min: 3, sub: 'Natale, supereroi, storie vere…' },
  studi: { label: 'Case di produzione', icon: 'building', min: 4, sub: 'Disney, Pixar, Warner…' },
  generi: { label: 'Generi', icon: 'grid', min: 1, sub: '' },
  paesi: { label: 'Paesi', icon: 'globe', min: 3, sub: '' },
  decenni: { label: 'Decenni', icon: 'cal', min: 1, sub: '' },
};

const Groups = (() => {
  let rev = -1, data = null;
  const cleanSaga = n => String(n || '').replace(/\s*[-–:]?\s*(la\s+)?(collezione|collection|saga|trilogia|raccolta)\s*$/i, '').trim() || n;
  function build() {
    const map = {};
    for (const k of Object.keys(KINDS)) map[k] = new Map();
    const add = (kind, key, name, m, extra = {}) => {
      const M = map[kind];
      let g = M.get(String(key));
      if (!g) { g = { kind, key: String(key), name, items: [], ...extra }; M.set(String(key), g); }
      if (!g.items.includes(m)) g.items.push(m);
      if (!g.face && extra.face) g.face = extra.face;
    };
    for (const m of Store.movies()) {
      if (m.coll) add('saga', m.coll.id, cleanSaga(m.coll.name), m, { poster: m.coll.poster, bg: m.coll.bg });
      const P = m.people;
      if (P) {
        for (const c of P.crew || []) if (c[2] === 'Regia') add('regia', c[0], c[1], m, { pid: c[0], face: c[3] });
        for (const c of (P.cast || []).slice(0, 8)) add('attori', c[0], c[1], m, { pid: c[0], face: c[3] });
      } else {
        for (const d of m.director) add('regia', 'n:' + d, d, m);
        for (const c of m.cast.slice(0, 6)) add('attori', 'n:' + c, c, m);
      }
      for (const st of m.studios || []) add('studi', st, st, m);
      for (const g of m.genres) add('generi', g, g, m);
      const c0 = (m.country || '').split(', ')[0];
      if (c0) add('paesi', c0, c0, m);
      if (m.year) { const d = Math.floor(m.year / 10) * 10; add('decenni', d, `Anni ${d}`, m); }
      if (m.kw?.length) for (const [k, name, ids] of THEMES) if (ids.some(i => m.kw.includes(i))) add('temi', k, name, m);
    }
    const seen = g => g.items.filter(x => x.status === 'watched').length;
    const out = {};
    for (const [kind, M] of Object.entries(map)) {
      const list = [...M.values()];
      for (const g of list) g.seen = seen(g);
      const by = kind === 'decenni' ? (a, b) => +b.key - +a.key
        : kind === 'saga' ? (a, b) => b.seen - a.seen || b.items.length - a.items.length || a.name.localeCompare(b.name, 'it')
          : (a, b) => b.seen - a.seen || b.items.length - a.items.length || a.name.localeCompare(b.name, 'it');
      out[kind] = list.sort(by);
    }
    return out;
  }
  const all = () => { if (rev !== Store.rev() || !data) { data = build(); rev = Store.rev(); } return data; };
  /** gruppi di un tipo; withAll: anche quelli piccoli */
  const list = (kind, withAll = false) => (all()[kind] || []).filter(g => withAll || (kind === 'regia' || kind === 'attori' ? g.seen : g.items.length) >= KINDS[kind].min);
  const get = (kind, key) => (all()[kind] || []).find(g => g.key === String(key)) || null;
  const sagaTotal = id => DB.peek('coll:' + id)?.parts?.filter(p => p.date && p.date <= todayStr()).length || null;
  /** scarica in sottofondo quanti film ha ogni saga (una volta al mese) */
  let loading = null;
  function loadSagas() {
    if (loading || !API.hasKey()) return loading;
    const ids = list('saga').map(g => g.key).filter(id => DB.peek('coll:' + id) === undefined);
    if (!ids.length) return null;
    loading = Promise.allSettled(ids.map(id => DB.cached('coll:' + id, 30 * 864e5, () => API.collection(id))))
      .then(() => { loading = null; window.App?.rerender(); });
    return loading;
  }
  return { cleanSaga, list, get, sagaTotal, loadSagas, all };
})();

/* ---------------------------------------------------------- card delle raccolte */
const groupHref = g => (g.kind === 'regia' || g.kind === 'attori') && g.pid
  ? `#persona/${g.pid}` : `#raccolta/${g.kind}/${encodeURIComponent(g.key)}`;
function collage(items) {
  const cov = items.filter(x => x.poster).slice(0, 4);
  while (cov.length < 4 && items.length > cov.length) cov.push(items[cov.length]);
  return `<div class="collage">${cov.map(x => poster(x)).join('')}</div>`;
}
function groupCard(g) {
  const n = g.items.length;
  if (g.kind === 'regia' || g.kind === 'attori') {
    return `<a class="pcard" href="${groupHref(g)}">${faceImg(g.name, g.face)}<b>${esc(g.name)}</b><small>${Fmt.plural(g.seen, 'film visto', 'film visti')}</small></a>`;
  }
  if (g.kind === 'saga') {
    const tot = Groups.sagaTotal(g.key);
    const pct = tot ? Math.min(100, g.seen / tot * 100) : 0;
    const bg = API.img(g.bg, 'w780') || API.img(g.poster, 'w342');
    return `<a class="saga-card" href="${groupHref(g)}" style="--h:${hue(g.name)}">${bg ? `<img src="${esc(bg)}" alt="" loading="lazy" decoding="async">` : ''}
      <span class="sc-in"><b>${esc(g.name)}</b><small>${tot ? `${g.seen} di ${tot} visti` : Fmt.plural(g.seen, 'film visto', 'film visti')}</small>${tot ? progBar(pct, g.seen >= tot) : ''}</span></a>`;
  }
  return `<a class="list-card sm" href="${groupHref(g)}">${collage(g.items)}<div class="lc-b"><b>${esc(g.name)}</b><small>${Fmt.plural(n, 'film', 'film')}${g.seen < n ? `, ${g.seen} visti` : ''}</small></div></a>`;
}
function listCard(l) {
  const items = l.items.map(Store.resolveRef).filter(Boolean).map(x => x.item);
  return `<a class="list-card" href="#lista/${encodeURIComponent(l.id)}">${collage(items)}<div class="lc-b"><b>${esc(l.name)}</b><small>${Fmt.plural(items.length, 'titolo', 'titoli')}</small></div></a>`;
}

/* ---------------------------------------------------------- pagina Liste */
V.lists = () => {
  const ls = Store.lists();
  Groups.loadSagas();
  const sec = kind => {
    const gs = Groups.list(kind);
    if (!gs.length) return '';
    const K = KINDS[kind], many = gs.length > 12;
    const body = kind === 'generi' || kind === 'paesi' || kind === 'decenni'
      ? `<div class="chips big">${gs.map(g => `<a class="chip" href="${groupHref(g)}">${esc(g.name)} <span class="n">${g.items.length}</span></a>`).join('')}</div>`
      : row(gs.slice(0, 18).map(groupCard).join(''), kind === 'regia' || kind === 'attori' ? 'people' : kind === 'saga' ? 'sagas' : 'groups');
    return `<section class="sec"><div class="sec-h"><h2>${K.label}</h2>${many && !['generi', 'paesi', 'decenni'].includes(kind) ? `<a class="more" href="#raccolte/${kind}">Vedi ${kind === 'saga' || kind === 'temi' ? 'tutte' : 'tutti'} (${gs.length}) ${icon('chev')}</a>` : ''}</div>${K.sub ? `<p class="sec-sub">${esc(K.sub)}</p>` : ''}${body}</section>`;
  };
  const noData = !Store.movies().some(m => m.people || m.coll || m.kw);
  return `<div class="page">
    <div class="page-h"><div><h1>Liste</h1><div class="sub">Le tue liste e i film raggruppati per saga, regista, attore e tema</div></div><button class="btn pri" type="button" data-act="newList">${icon('plus')} Nuova lista</button></div>
    <section class="sec"><div class="sec-h"><h2>Le tue liste</h2></div>
      ${ls.length ? `<div class="lgrid">${ls.map(listCard).join('')}</div>` : `<div class="note soft">${icon('list')}<span>Crea le tue liste, per esempio «Da vedere con gli amici» o «I miei film del cuore». Puoi metterci film e serie.</span><button class="btn sm" type="button" data-act="newList">${icon('plus')} Nuova lista</button></div>`}
    </section>
    ${noData && API.hasKey() ? `<div class="note soft">${icon('refresh')}<span>Sto scaricando saghe, attori e temi dei tuoi film: tra un minuto qui trovi tutte le raccolte.</span></div>` : ''}
    ${['saga', 'regia', 'attori', 'temi', 'studi', 'generi', 'paesi', 'decenni'].map(sec).join('')}
  </div>`;
};

/* tutte le raccolte di un tipo */
V.groups = kind => {
  const K = KINDS[kind];
  if (!K) return V.lists();
  if (kind === 'saga') Groups.loadSagas();
  const gs = Groups.list(kind, kind !== 'regia' && kind !== 'attori');
  const people = kind === 'regia' || kind === 'attori';
  return `<div class="page">
    <div class="page-h"><div><a class="mut back-link" href="#liste">← Liste</a><h1>${esc(K.label)}</h1><div class="sub">${Fmt.num(gs.length)} ${kind === 'saga' ? 'saghe' : people ? 'persone' : 'raccolte'}</div></div></div>
    <div class="${people ? 'pgrid' : kind === 'saga' ? 'sgrid' : 'lgrid sm'}">${gs.map(groupCard).join('')}</div>
  </div>`;
};

/* una raccolta */
V.group = async (kind, key) => {
  const K = KINDS[kind];
  if (!K) return V.lists();
  if (kind === 'saga') return sagaPage(key);
  const g = Groups.get(kind, key);
  if (!g) return `<div class="page">${emptyBox('Raccolta vuota', 'Non ci sono più film in questa raccolta.', '<a class="btn" href="#liste">Torna alle liste</a>')}</div>`;
  const items = [...g.items].sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, 'it'));
  const refs = items.map(m => 'm:' + m.id);
  return `<div class="page">
    <div class="page-h"><div><a class="mut back-link" href="#liste">← ${esc(K.label)}</a><h1>${esc(g.name)}</h1>
      <div class="sub">${Fmt.plural(items.length, 'film', 'film')} nella tua Cineteca, ${Fmt.plural(g.seen, 'visto', 'visti')}</div></div>
      <button class="btn" type="button" data-act="groupToList" data-name="${esc(g.name)}" data-refs="${esc(JSON.stringify(refs))}">${icon('list')} Salva come lista</button></div>
    <div class="grid">${items.map(m => movieCard(m, { sub: m.status === 'watched' ? String(m.year || '') : 'Da vedere' })).join('')}</div>
  </div>`;
};

async function sagaPage(id) {
  let c = DB.peek('coll:' + id);
  if (c === undefined) c = await DB.cached('coll:' + id, 30 * 864e5, () => API.collection(id)).catch(() => null);
  const mine = Store.movies().filter(m => String(m.coll?.id) === String(id));
  const name = Groups.cleanSaga(c?.name || mine[0]?.coll?.name || 'Saga');
  const today = todayStr();
  let cards, seen = mine.filter(m => m.status === 'watched').length, tot = mine.length;
  if (c?.parts?.length) {
    const released = c.parts.filter(p => p.date && p.date <= today);
    tot = released.length;
    seen = released.filter(p => Store.movie('tmdb-' + p.id)?.status === 'watched').length;
    cards = c.parts.map((p, i) => {
      const sub = !p.date ? 'Data da annunciare' : p.date > today ? `Esce il ${Fmt.day(p.date)}` : String(p.year || '');
      const inLib = Store.movie('tmdb-' + p.id);
      return `<div class="saga-part"><span class="num">${i + 1}</span>${inLib ? movieCard(inLib, { sub: inLib.status === 'watched' ? `${p.year || ''} · visto` : `${p.year || ''} · da vedere` }) : extCard({ id: 'tmdb-' + p.id, tmdb: p.id, title: p.title, year: p.year, poster: API.img(p.poster, 'w342') }, 'movie', sub)}</div>`;
    }).join('');
  } else {
    cards = mine.sort((a, b) => (a.year || 0) - (b.year || 0)).map(m => movieCard(m)).join('');
  }
  const bg = API.img(c?.bg || mine[0]?.coll?.bg, 'w1280'), pst = API.img(c?.poster || mine[0]?.coll?.poster, 'w342');
  const missing = tot - seen;
  return `<section class="hero dhero saga-hero">
    ${heroBg(bg, pst)}
    <button class="back-btn icon-btn" type="button" data-act="back" data-to="#liste" aria-label="Indietro">${icon('back')}</button>
    <div class="hero-in">${poster({ title: name, poster: pst })}
      <div><div class="kicker">${icon('layers')} Saga</div><h1>${esc(name)}</h1>
        <div class="meta"><b>${seen} di ${tot} visti</b>${missing > 0 ? `<span>${missing === 1 ? 'te ne manca uno' : `te ne mancano ${missing}`}</span>` : tot ? '<span>completata</span>' : ''}</div>
        <div style="max-width:420px">${progBar(tot ? seen / tot * 100 : 0, tot && seen >= tot)}</div>
        ${c?.overview ? `<p class="plot">${esc(c.overview)}</p>` : ''}
      </div></div></section>
    <div class="page"><div class="grid saga-grid">${cards}</div>
      ${!c && API.hasKey() ? '<p class="mut" style="margin-top:20px">Senza connessione vedo solo i film della saga che hai nella Cineteca.</p>' : ''}</div>`;
}

/* ---------------------------------------------------------- liste fatte da te */
V.list = id => {
  const l = Store.lists().find(x => x.id === id);
  if (!l) return `<div class="page">${emptyBox('Lista non trovata', 'Forse è stata eliminata.', '<a class="btn" href="#liste">Tutte le liste</a>')}</div>`;
  const items = l.items.map(Store.resolveRef).filter(Boolean);
  return `<div class="page">
    <div class="page-h"><div><a class="mut back-link" href="#liste">← Liste</a><h1>${esc(l.name)}</h1><div class="sub">${Fmt.plural(items.length, 'titolo', 'titoli')}</div></div>
      <button class="btn pri" type="button" data-act="addTitles" data-id="${esc(l.id)}">${icon('plus')} Aggiungi titoli</button>
      <button class="btn" type="button" data-act="renameList" data-id="${esc(l.id)}">${icon('edit')} Rinomina</button>
      <button class="btn danger" type="button" data-act="delList" data-id="${esc(l.id)}">${icon('trash')} Elimina</button></div>
    ${items.length ? `<div class="grid">${items.map(x => x.type === 'm' ? movieCard(x.item, { rmList: l.id }) : showCard(x.item, { rmList: l.id })).join('')}</div>`
      : emptyBox('Lista vuota', 'Premi «Aggiungi titoli» per cercare film e serie, oppure aggiungili dalle loro schede.', `<button class="btn pri" type="button" data-act="addTitles" data-id="${esc(l.id)}">${icon('plus')} Aggiungi titoli</button>`)}
  </div>`;
};

/* ---------------------------------------------------------- scheda di una persona */
function ageText(p) {
  if (!p.birthday) return '';
  const b = dayToDate(p.birthday), end = p.deathday ? dayToDate(p.deathday) : new Date();
  let age = end.getFullYear() - b.getFullYear();
  if (end.getMonth() < b.getMonth() || (end.getMonth() === b.getMonth() && end.getDate() < b.getDate())) age--;
  const f = p.gender === 1;
  const born = `${f ? 'Nata' : 'Nato'} il ${Fmt.day(p.birthday)}${p.place ? ` a ${p.place.split(',')[0]}` : ''}`;
  return p.deathday ? `${born} · ${f ? 'morta' : 'morto'} il ${Fmt.day(p.deathday)}, a ${age} anni` : `${born} · ${age} anni`;
}
function mergeCredits(list) {
  const map = new Map();
  for (const c of list) {
    const k = c.media + c.id;
    const ex = map.get(k);
    if (!ex) { map.set(k, { ...c, roles: c.role ? [c.role] : [], kinds: [c.kind] }); continue; }
    if (c.role && !ex.roles.includes(c.role)) ex.roles.push(c.role);
    if (!ex.kinds.includes(c.kind)) ex.kinds.push(c.kind);
    ex.eps = Math.max(ex.eps || 0, c.eps || 0);
  }
  return [...map.values()];
}
const creditLib = c => c.media === 'movie' ? Store.movie('tmdb-' + c.id) : Store.show('tmdb-' + c.id);
function creditCard(c) {
  const y = c.date ? c.date.slice(0, 4) : 'In arrivo';
  const role = c.roles.slice(0, 2).map(roleIt).join(', ');
  const sub = [y, role, c.media === 'tv' ? 'serie' : ''].filter(Boolean).join(' · ');
  const item = { id: 'tmdb-' + c.id, tmdb: c.id, title: c.title, year: c.date ? +c.date.slice(0, 4) : null, poster: API.img(c.poster, 'w342') };
  const lib = creditLib(c);
  if (lib) {
    const done = c.media === 'movie' ? lib.status === 'watched' : Store.info(lib).total > 0;
    const href = (c.media === 'movie' ? '#film/' : '#serie/') + encodeURIComponent(lib.id);
    return `<a class="card" href="${href}"><div class="badges">${done ? `<span class="badge ok">${icon('check')}${c.media === 'movie' ? 'Visto' : 'Vista'}</span>` : `<span class="badge">${icon('bookmark')}</span>`}</div>${poster({ ...item, poster: lib.poster || item.poster })}<div class="cap"><b>${esc(lib.title)}</b><small>${esc(sub)}</small></div></a>`;
  }
  return extCard(item, c.media === 'movie' ? 'movie' : 'tv', sub);
}
V.person = async id => {
  let p = DB.peek('person:' + id);
  if (p === undefined) p = await DB.cached('person:' + id, 14 * 864e5, () => API.person(id)).catch(() => null);
  if (!p) return `<div class="page">${emptyBox('Persona non trovata', API.hasKey() ? 'Non riesco a caricare questa scheda: controlla la connessione e riprova.' : 'Per le schede delle persone serve la chiave di TMDB (Impostazioni).', '<a class="btn" href="#home">Torna alla home</a>')}</div>`;
  const all = mergeCredits(p.credits);
  const st = UIS.person ||= { f: 'all' };
  const isDir = p.dept === 'Directing' || p.dept === 'Writing';
  const mineM = all.filter(c => c.media === 'movie' && creditLib(c));
  const seenM = mineM.filter(c => creditLib(c).status === 'watched').length;
  const mineS = all.filter(c => c.media === 'tv' && creditLib(c)).length;
  const known = [...all].filter(c => c.poster && (isDir ? c.kinds.includes('crew') : c.kinds.includes('cast')))
    .sort((a, b) => b.votes - a.votes).slice(0, 12);
  const filters = [['all', 'Tutto'], ['movie', 'Film'], ['tv', 'Serie'], ['seen', 'Nella tua Cineteca']];
  if (all.some(c => c.kinds.includes('crew')) && all.some(c => c.kinds.includes('cast'))) filters.splice(3, 0, ['crew', 'Dietro la macchina da presa']);
  const f = filters.some(x => x[0] === st.f) ? st.f : 'all';
  const list = all.filter(c => f === 'all' || (f === 'seen' ? !!creditLib(c) : f === 'crew' ? c.kinds.includes('crew') : c.media === f))
    .sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999'));
  const role = deptLabel(p.dept, p.gender);
  // via le frasi di servizio che TMDB copia da Wikipedia
  const bio = p.bio.replace(/^\s*(Da Wikipedia, l'enciclopedia libera\.?|From Wikipedia, the free encyclopedia\.?)\s*/i, '')
    .replace(/\n+\s*(Description above from|Descrizione (presa|tratta) da|Fonte:)[^\n]*$/i, '').trim();
  return `<div class="page person">
    <button class="back-btn icon-btn inline" type="button" data-act="back" data-to="#home" aria-label="Indietro">${icon('back')}</button>
    <div class="p-head">
      <div class="p-photo" style="--h:${hue(p.name)}"><i>${esc(initials(p.name))}</i>${p.profile ? `<img src="${esc(API.img(p.profile, 'h632'))}" alt="">` : ''}</div>
      <div class="p-info">
        ${role ? `<div class="kicker">${esc(role)}</div>` : ''}
        <h1>${esc(p.name)}</h1>
        ${p.birthday ? `<div class="p-meta">${esc(ageText(p))}</div>` : ''}
        <div class="p-mine">${mineM.length || mineS
          ? `${icon('check')}<span>Nella tua Cineteca: <b>${Fmt.plural(seenM, 'film visto', 'film visti')}</b>${mineM.length > seenM ? `, ${mineM.length - seenM} da vedere` : ''}${mineS ? `, ${Fmt.plural(mineS, 'serie', 'serie')}` : ''}</span>`
          : `<span>Non hai ancora visto niente con ${p.gender === 1 ? 'lei' : p.gender === 2 ? 'lui' : 'questa persona'}.</span>`}</div>
      </div>
      ${bio ? `<div class="p-bio"><div class="bio ${bio.length > 420 ? 'clamp' : ''}"><p>${esc(bio).replace(/\n+/g, '</p><p>')}</p></div>${bio.length > 420 ? '<button class="btn sm ghost bio-more" type="button" data-act="bioMore">Leggi tutto</button>' : ''}</div>` : ''}
    </div>
    ${known.length ? `<section class="sec"><div class="sec-h"><h2>Noto per</h2></div>${row(known.map(creditCard).join(''))}</section>` : ''}
    <section class="sec"><div class="sec-h"><h2>Filmografia</h2><span class="mut" style="font-size:14px">${Fmt.plural(all.length, 'titolo', 'titoli')}</span></div>
      <div class="seg scrollx" style="margin-bottom:18px">${filters.map(([k, l]) => `<button type="button" class="${f === k ? 'on' : ''}" data-act="personFilter" data-v="${k}">${l}</button>`).join('')}</div>
      ${list.length ? `<div class="grid">${list.map(creditCard).join('')}</div>` : emptyBox('Niente qui', 'Prova un altro filtro.')}
    </section>
    <p class="src" style="margin-top:28px">Dati e foto: <a href="https://www.themoviedb.org/person/${p.id}" target="_blank" rel="noopener">TMDB</a></p>
  </div>`;
};
