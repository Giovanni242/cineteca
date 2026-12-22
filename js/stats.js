'use strict';
/* ============================================================
   Statistiche: grafici a barre in HTML (una sola serie, un colore),
   tooltip al passaggio, tabella dei dati sotto ogni grafico.
   ============================================================ */

function niceMax(v) {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return v;
}

/** colonne verticali: data = [{key, label, short, value, sel}] */
function colChart(data, { act, unit = '', ariaLabel = '' } = {}) {
  const top = niceMax(Math.max(1, ...data.map(d => d.value)));
  const maxV = Math.max(...data.map(d => d.value));
  const grid = [0.5, 1].map(f => `<div class="gl" style="bottom:${f * 100}%"></div>`).join('');
  const cols = data.map(d => {
    const h = d.value / top * 100;
    const showV = d.value && (d.sel || d.value === maxV);
    return `<div class="col ${act ? 'clk' : ''} ${d.sel ? 'sel' : ''}" ${act ? `data-act="${act}" data-k="${esc(d.key)}" role="button" tabindex="0"` : ''} data-tip="${esc(`${d.label}: ${Fmt.num(d.value)} ${unit}`)}" aria-label="${esc(`${d.label}: ${Fmt.num(d.value)} ${unit}`)}">
      ${showV ? `<span class="v" style="bottom:calc(${h}% + 2px)">${Fmt.num(d.value)}</span>` : ''}<i style="height:${h}%"></i></div>`;
  }).join('');
  return `<div class="cols" role="group" aria-label="${esc(ariaLabel)}">${grid}${cols}</div>
    <div class="col-lbls" aria-hidden="true">${data.map(d => `<span>${esc(d.short ?? d.label)}</span>`).join('')}</div>`;
}

/** barre orizzontali: rows = [{label, value, act, data}] */
function hbarChart(rows, { unit = '' } = {}) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return `<div class="hbars">${rows.map(r => `<div class="hbar ${r.act ? 'lnk' : ''}" ${r.act ? `data-act="${r.act}" ${Object.entries(r.data || {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} role="button" tabindex="0"` : ''} data-tip="${esc(`${r.label}: ${Fmt.num(r.value)} ${unit}`)}">
    <span class="l">${r.face !== undefined ? faceImg(r.label, r.face, 'xs') : ''}${esc(r.label)}</span><span class="t"><i style="width:${r.value / max * 100}%"></i></span><span class="n">${Fmt.num(r.value)}</span></div>`).join('')}</div>`;
}

function dataTable(rows, c1, c2) {
  return `<details class="data"><summary>Mostra i dati</summary><table class="tbl"><thead><tr><th>${esc(c1)}</th><th class="num">${esc(c2)}</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.label)}</td><td class="num">${Fmt.num(r.value)}</td></tr>`).join('')}</tbody></table></details>`;
}

const countTop = (arr, n) => {
  const c = new Map();
  for (const x of arr) if (x) c.set(x, (c.get(x) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'it')).slice(0, n);
};

V.stats = () => {
  const st = UIS.stats;
  const allMovies = Store.movies();
  const movies = allMovies.filter(m => m.status === 'watched');
  const shows = Store.shows();
  const infos = shows.map(s => [s, Store.info(s)]);

  // date di visione
  const movieDays = movies.flatMap(m => m.watched.map(localDay));
  const epDays = shows.flatMap(s => [...Object.values(s.watched), ...(s.extra || [])].filter(Boolean).map(localDay));
  const days = st.metric === 'e' ? epDays : movieDays;
  const unit = st.metric === 'e' ? 'episodi' : 'film';

  // totali
  const movieMin = movies.reduce((a, m) => a + (m.runtime || 0) * m.watched.length, 0);
  const epTot = infos.reduce((a, [, i]) => a + i.total, 0);
  const epMin = infos.reduce((a, [, i]) => a + i.minutes, 0);
  const done = infos.filter(([, i]) => i.state === 'completed').length;
  const rewatched = movies.filter(m => m.watched.length > 1).length;

  // anni
  const yearsAll = [...movieDays, ...epDays].map(d => +d.slice(0, 4));
  const y0 = Math.min(...yearsAll, new Date().getFullYear()), y1 = Math.max(...yearsAll, new Date().getFullYear());
  const perYear = new Map();
  for (const d of days) perYear.set(+d.slice(0, 4), (perYear.get(+d.slice(0, 4)) || 0) + 1);
  const years = [];
  for (let y = y0; y <= y1; y++) years.push(y);
  let selYear = st.year && years.includes(+st.year) ? +st.year : null;
  if (!selYear) selYear = [...years].reverse().find(y => perYear.get(y)) || y1;
  const yearData = years.map(y => ({ key: y, label: String(y), short: years.length > 8 ? `'${String(y).slice(2)}` : String(y), value: perYear.get(y) || 0, sel: y === selYear }));
  const perMonth = Array(12).fill(0);
  for (const d of days) if (+d.slice(0, 4) === selYear) perMonth[+d.slice(5, 7) - 1]++;
  const monthData = perMonth.map((v, i) => ({ key: i, label: `${MONTHS[i]} ${selYear}`, short: MON[i], value: v }));
  const bestMonth = perMonth.indexOf(Math.max(...perMonth));

  // generi, decenni, persone
  const genres = countTop(movies.flatMap(m => m.genres), 12);
  const decadesMap = new Map();
  for (const m of movies) if (m.year) { const d = Math.floor(m.year / 10) * 10; decadesMap.set(d, (decadesMap.get(d) || 0) + 1); }
  const decs = [...decadesMap.keys()].sort((a, b) => a - b);
  const decData = [];
  if (decs.length) for (let d = decs[0]; d <= decs[decs.length - 1]; d += 10) decData.push({ key: d, label: `Anni ${d}`, short: String(d), value: decadesMap.get(d) || 0 });
  const topDec = [...decData].sort((a, b) => b.value - a.value)[0];
  // persone: dalle raccolte (con foto e scheda), contando solo i film visti
  const topPeople = (kind, n) => Groups.list(kind, true).filter(g => g.seen).sort((a, b) => b.seen - a.seen || a.name.localeCompare(b.name, 'it')).slice(0, n)
    .map(g => ({ label: g.name, value: g.seen, face: g.face || null, ...(g.pid ? { act: 'go', data: { href: '#persona/' + g.pid } } : { act: 'filterPerson', data: { name: g.name } }) }));
  const directors = topPeople('regia', 10);
  const actors = topPeople('attori', 12);
  const topShows = infos.filter(([, i]) => i.total).sort((a, b) => b[1].total - a[1].total).slice(0, 10);
  const rated = [...allMovies.map(m => m.rating), ...shows.map(s => s.myRating)].filter(Boolean);
  const ratingData = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(v => ({ key: v, label: `${fmtR(v)} stelle`, short: fmtR(v), value: rated.filter(r => r === v).length }));
  const avg = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : 0;
  const longest = [...movies].filter(m => m.runtime).sort((a, b) => b.runtime - a.runtime)[0];
  const oldest = [...movies].filter(m => m.year).sort((a, b) => a.year - b.year)[0];
  const importDay = (() => { // giorno con più film registrati (importazione)
    const c = countTop(movieDays, 1)[0];
    return c && c[1] > 40 ? c : null;
  })();

  return `<div class="page">
    <div class="page-h"><div><h1>Statistiche</h1><div class="sub">Tutto quello che hai visto, in numeri</div></div></div>
    <div class="figs">
      <div class="fig acc"><b>${Fmt.num(movies.length)}</b><span>film visti${rewatched ? `, ${rewatched} rivisti` : ''}</span></div>
      <div class="fig"><b>${esc(Fmt.long(movieMin).split(' ').slice(0, 2).join(' '))}</b><span>di film</span></div>
      <div class="fig acc"><b>${Fmt.num(epTot)}</b><span>episodi visti</span></div>
      <div class="fig"><b>${esc(Fmt.long(epMin).split(' ').slice(0, 2).join(' '))}</b><span>di serie</span></div>
      <div class="fig"><b>${Fmt.num(shows.length)}</b><span>serie, ${done} completate</span></div>
    </div>

    <div class="st-grid">
      <div class="st-card full">
        <div class="hd"><div><h3>${st.metric === 'e' ? 'Episodi' : 'Film'} per anno</h3>
          <p class="lede">Nel <b>${selYear}</b> hai visto <b>${Fmt.num(perYear.get(selYear) || 0)} ${unit}</b>. Tocca un anno per vederne i mesi.</p></div>
          <div class="seg"><button type="button" class="${st.metric !== 'e' ? 'on' : ''}" data-act="statMetric" data-v="m">Film</button><button type="button" class="${st.metric === 'e' ? 'on' : ''}" data-act="statMetric" data-v="e">Episodi</button></div>
        </div>
        ${colChart(yearData, { act: 'statYear', unit, ariaLabel: `${unit} per anno` })}
        ${importDay && st.metric !== 'e' ? `<p class="dim" style="font-size:13px;margin:12px 0 0">Per i film importati da Movies FAD la data è quella in cui li hai registrati: il ${esc(Fmt.day(importDay[0]))} ne hai inseriti ${Fmt.num(importDay[1])} in una volta.</p>` : ''}
        ${dataTable(yearData, 'Anno', unit)}
      </div>

      <div class="st-card full">
        <h3>Mese per mese nel ${selYear}</h3>
        <p class="lede">${perMonth.some(Boolean) ? `Il mese più intenso è stato <b>${MONTHS[bestMonth]}</b>, con ${Fmt.num(perMonth[bestMonth])} ${unit}.` : `Nessun ${st.metric === 'e' ? 'episodio' : 'film'} registrato nel ${selYear}.`}</p>
        ${colChart(monthData, { unit, ariaLabel: `${unit} per mese nel ${selYear}` })}
        ${dataTable(monthData, 'Mese', unit)}
      </div>

      <div class="st-card">
        <h3>Generi preferiti</h3>
        <p class="lede">${genres.length ? `Il genere che guardi di più è <b>${esc(genres[0][0])}</b>: ${Fmt.num(genres[0][1])} film.` : 'Nessun genere disponibile.'}</p>
        ${hbarChart(genres.map(([g, v]) => ({ label: g, value: v, act: 'filterGenre', data: { g } })), { unit: 'film' })}
      </div>

      <div class="st-card">
        <h3>Decenni di uscita</h3>
        <p class="lede">${topDec ? `Il tuo decennio è quello degli <b>anni ${topDec.key}</b>${oldest ? `; il film più vecchio che hai visto è <b>${esc(oldest.title)}</b> (${oldest.year})` : ''}.` : ''}</p>
        ${decData.length ? colChart(decData, { unit: 'film', ariaLabel: 'film per decennio di uscita' }) : ''}
        ${dataTable(decData, 'Decennio', 'film')}
      </div>

      <div class="st-card">
        <h3>Registi più visti</h3>
        <p class="lede">${directors.length ? `<b>${esc(directors[0].label)}</b> guida la classifica con ${Fmt.num(directors[0].value)} film.` : ''}</p>
        ${hbarChart(directors, { unit: 'film' })}
      </div>

      <div class="st-card">
        <h3>Attori più visti</h3>
        <p class="lede">${actors.length ? `Hai visto <b>${esc(actors[0].label)}</b> in ${Fmt.num(actors[0].value)} film.` : ''}</p>
        ${hbarChart(actors, { unit: 'film' })}
      </div>

      <div class="st-card">
        <h3>Serie con più episodi visti</h3>
        <p class="lede">${topShows.length ? `In cima c'è <b>${esc(topShows[0][0].title)}</b>, con ${Fmt.num(topShows[0][1].total)} episodi.` : ''}</p>
        ${hbarChart(topShows.map(([s, i]) => ({ label: s.title, value: i.total, act: 'go', data: { href: '#serie/' + encodeURIComponent(s.id) } })), { unit: 'episodi' })}
      </div>

      <div class="st-card">
        <h3>I tuoi voti</h3>
        <p class="lede">${rated.length ? `Hai votato <b>${Fmt.num(rated.length)}</b> titoli, con una media di <b>${fmtR(avg.toFixed(1))}</b> stelle.` : 'Non hai ancora dato voti: apri la scheda di un film e scegli le stelle.'}</p>
        ${rated.length ? colChart(ratingData, { unit: 'titoli', ariaLabel: 'distribuzione dei voti' }) + dataTable(ratingData, 'Voto', 'titoli') : ''}
        ${longest ? `<p class="dim" style="font-size:13.5px;margin:16px 0 0">Il film più lungo che hai visto: <a href="#film/${encodeURIComponent(longest.id)}" style="text-decoration:underline">${esc(longest.title)}</a>, ${Fmt.runtime(longest.runtime)}.</p>` : ''}
      </div>
    </div>
  </div>`;
};
