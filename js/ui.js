'use strict';
/* ============================================================
   UI: utilità, formattazione in italiano, icone, dialoghi, toast
   ============================================================ */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

/* ---------- date (sempre in ora locale) */
const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => dayOf(new Date());
const localDay = iso => dayOf(new Date(iso));
const dayToDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = dayToDate(s); d.setDate(d.getDate() + n); return dayOf(d); };
const daysBetween = (a, b) => Math.round((dayToDate(b) - dayToDate(a)) / 864e5);
/** giorno locale 'YYYY-MM-DD' -> ISO alle 21:00 locali (ora tipica di visione) */
const dayToIso = s => { const d = dayToDate(s); d.setHours(21, 0, 0, 0); return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); };

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MON = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const WD = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

const Fmt = {
  date(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
  },
  day(s) { // 'YYYY-MM-DD'
    if (!s) return '';
    const d = dayToDate(s);
    return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
  },
  dayLabel(s) {
    const t = todayStr(), diff = daysBetween(t, s);
    if (diff === 0) return 'Oggi';
    if (diff === 1) return 'Domani';
    if (diff === -1) return 'Ieri';
    const d = dayToDate(s);
    const base = `${WD[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    return d.getFullYear() !== new Date().getFullYear() ? `${base} ${d.getFullYear()}` : base;
  },
  rel(s) { // tra quanto esce
    const diff = daysBetween(todayStr(), s);
    if (diff === 0) return 'oggi';
    if (diff === 1) return 'domani';
    if (diff > 1) return `tra ${diff} giorni`;
    if (diff === -1) return 'ieri';
    return `${-diff} giorni fa`;
  },
  ago(iso) {
    if (!iso) return '';
    const diff = daysBetween(localDay(iso), todayStr());
    if (diff <= 0) return 'oggi';
    if (diff === 1) return 'ieri';
    if (diff < 30) return `${diff} giorni fa`;
    if (diff < 365) { const m = Math.max(1, Math.floor(diff / 30.44)); return m === 1 ? 'un mese fa' : `${m} mesi fa`; }
    const y = Math.floor(diff / 365.25); return y === 1 ? 'un anno fa' : `${y} anni fa`;
  },
  runtime(min) {
    if (!min) return '';
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  },
  /** durata lunga: "12 giorni 4 ore" */
  long(min) {
    if (min < 90) return Fmt.runtime(Math.round(min));
    const totalH = Math.round(min / 60);
    const d = Math.floor(totalH / 24), h = totalH % 24;
    if (!d) return `${h} ${h === 1 ? 'ora' : 'ore'}`;
    return `${d} ${d === 1 ? 'giorno' : 'giorni'}${h ? ` ${h} ${h === 1 ? 'ora' : 'ore'}` : ''}`;
  },
  num: n => (n ?? 0).toLocaleString('it-IT'),
  ep: (s, e) => `S${pad(s)}E${pad(e)}`,
  plural: (n, one, many) => `${Fmt.num(n)} ${n === 1 ? one : many}`,
};

const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };

/* ---------- icone (SVG a tratto) */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M7.5 3v18M16.5 3v18M3 7.5h4.5M3 12h18M3 16.5h4.5M16.5 7.5H21M16.5 16.5H21"/>',
  tv: '<rect x="2.5" y="7" width="19" height="13.5" rx="2.5"/><path d="m16.5 2.5-4.5 4.5-4.5-4.5"/>',
  cal: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 16v-4M12.5 16V8M17 16v-6"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.2-4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checks: '<path d="M17 7 7.5 16.5 3 12M22 9l-7.5 7.5-1.5-1.5"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
  star: '<path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  ext: '<path d="M14 3h7v7M10 14 21 3M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>',
  archive: '<rect x="2.5" y="3.5" width="19" height="5" rx="1"/><path d="M4.5 8.5V19a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5M10 12.5h4"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  rows: '<path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  filter: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
};
const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------- componenti */
function poster(item, cls = '') {
  const t = item.title || '';
  return `<div class="pst ${cls}" style="--h:${hue(t)}"><span class="ph"><b>${esc(t)}</b>${item.year ? `<i>${esc(item.year)}</i>` : ''}</span>${item.poster ? `<img src="${esc(item.poster)}" alt="" loading="lazy" decoding="async">` : ''}</div>`;
}

/** stelle da 0 a 5, a mezzi punti. Se act è dato sono cliccabili. */
function stars(val, act, id) {
  let h = '';
  for (let i = 1; i <= 5; i++) {
    const c = val >= i ? 'on' : val >= i - .5 ? 'half' : '';
    h += `<span class="star ${c}" data-v="${i}"><svg class="s0" viewBox="0 0 24 24" fill="none" stroke="currentColor">${ICONS.star}</svg><svg class="s1" viewBox="0 0 24 24">${ICONS.star}</svg></span>`;
  }
  return act
    ? `<span class="stars edit" role="slider" aria-label="Il mio voto" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${val || 0}" tabindex="0" data-act="${act}" data-id="${esc(id)}">${h}</span>`
    : `<span class="stars" aria-label="${val} su 5">${h}</span>`;
}

const progBar = (p, done) => `<div class="prog ${done ? 'done' : ''}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;

/* ---------- toast */
function toast(msg, opts = {}) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>${opts.action ? `<button type="button">${esc(opts.action)}</button>` : ''}`;
  $('#toasts').append(el);
  while ($('#toasts').children.length > 3) $('#toasts').firstElementChild.remove();
  const rm = () => { el.classList.add('out'); setTimeout(() => el.remove(), 260); };
  const t = setTimeout(rm, opts.ms || 5000);
  if (opts.action) el.querySelector('button').onclick = () => { clearTimeout(t); rm(); opts.onAction(); };
}

/* ---------- dialoghi (alert/confirm/prompt sono costruiti nella pagina) */
function dialog({ title, body = '', actions = [{ label: 'Chiudi', value: null }], wide = false, onOpen }) {
  return new Promise(resolve => {
    const root = $('#dlg');
    root.innerHTML = `<div class="dlg-back" data-close></div>
      <div class="dlg ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="dlg-h"><h3>${esc(title)}</h3><button class="icon-btn" type="button" data-close aria-label="Chiudi">${icon('x')}</button></div>
        <div class="dlg-b">${body}</div>
        ${actions.length ? `<div class="dlg-f">${actions.map((a, i) => `<button type="button" class="btn ${a.primary ? 'pri' : ''} ${a.danger ? 'danger' : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
      </div>`;
    root.classList.add('open');
    const box = $('.dlg', root);
    const prevFocus = document.activeElement;
    const close = v => {
      root.classList.remove('open'); root.innerHTML = ''; root.onclick = null;
      document.removeEventListener('keydown', onKey, true);
      prevFocus?.focus?.({ preventScroll: true });
      resolve(v);
    };
    const finish = i => {
      const a = actions[i];
      const v = typeof a.value === 'function' ? a.value(box) : a.value;
      if (v === false) return; // validazione fallita: resta aperto
      close(v);
    };
    const onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        const p = actions.findIndex(a => a.primary);
        if (p >= 0) { e.preventDefault(); finish(p); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    root.onclick = e => {
      if (e.target.closest('[data-close]')) return close(null);
      const b = e.target.closest('[data-i]');
      if (b) finish(+b.dataset.i);
    };
    onOpen?.(box, close);
    (box.querySelector('input,textarea,select') || box.querySelector('.btn.pri') || box.querySelector('.btn'))?.focus();
  });
}
const confirmBox = (title, msg, { ok = 'Conferma', danger = false } = {}) => dialog({
  title, body: `<p>${esc(msg)}</p>`,
  actions: [{ label: 'Annulla', value: null }, { label: ok, value: true, primary: !danger, danger }],
});
const promptBox = (title, { label = '', value = '', placeholder = '', ok = 'Salva' } = {}) => dialog({
  title,
  body: `<div class="form"><div>${label ? `<label class="lbl" for="pIn">${esc(label)}</label>` : ''}<input id="pIn" class="field" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"></div></div>`,
  actions: [{ label: 'Annulla', value: null }, { label: ok, primary: true, value: b => b.querySelector('input').value.trim() || false }],
});
const datePromptBox = (title, { value = todayStr(), ok = 'Aggiungi' } = {}) => dialog({
  title,
  body: `<div class="form"><div><label class="lbl" for="dIn">Data</label><input id="dIn" type="date" class="field" value="${esc(value)}" max="${todayStr()}"></div></div>`,
  actions: [{ label: 'Annulla', value: null }, { label: ok, primary: true, value: b => b.querySelector('input').value || false }],
});

/* ---------- tooltip per i grafici */
const Tip = {
  show(el, text) {
    const t = $('#tip'), r = el.getBoundingClientRect();
    t.textContent = text; t.hidden = false;
    t.style.left = `${r.left + r.width / 2}px`;
    t.style.top = `${r.top}px`;
  },
  hide() { $('#tip').hidden = true; },
};


/** somiglianza fra due titoli, da 0 a 1 (coppie di caratteri in comune; vale anche per giapponese, cinese…) */
const titleKey = t => String(t || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function titleSim(a, b) {
  const x = titleKey(a), y = titleKey(b);
  if (!x || !y) return 0;
  if (x.length < 2 || y.length < 2) return x === y ? 1 : 0;
  const c = new Map();
  for (let i = 0; i < x.length - 1; i++) { const g = x.slice(i, i + 2); c.set(g, (c.get(g) || 0) + 1); }
  let n = 0;
  for (let i = 0; i < y.length - 1; i++) { const g = y.slice(i, i + 2); if (c.get(g) > 0) { n++; c.set(g, c.get(g) - 1); } }
  return 2 * n / (x.length + y.length - 2);
}
/** stessa opera? Diversa solo se l'anno è lontano più di 4 anni E il titolo non somiglia a nessuno dei nomi noti */
function sameWork(a, b) {
  if (!a.year || !b.year || Math.abs(a.year - b.year) <= 4) return true;
  const names = t => [t.title, ...(t.aka || [])].filter(Boolean);
  return Math.max(0, ...names(a).flatMap(x => names(b).map(y => titleSim(x, y)))) >= 0.6;
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
