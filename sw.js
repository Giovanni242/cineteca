/* ============================================================
   Service worker: fa funzionare l'app anche senza rete
   e la rende installabile sul telefono.
   - file dell'app: prima la rete (così gli aggiornamenti arrivano subito), poi la cache
   - locandine e immagini: prima la cache (si vedono anche offline)
   - API (Cinemeta, TVmaze): sempre dalla rete
   ============================================================ */
const VERSION = 'cineteca-v5';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/ui.js', './js/db.js', './js/api.js', './js/store.js', './js/qr.js', './js/sync.js', './js/views.js', './js/raccolte.js', './js/stats.js', './js/extra.js', './js/app.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/tmdb.svg',
];
const IMG_CACHE = 'cineteca-img2'; // la vecchia cache (risposte opache, pesanti per la quota) viene cancellata
const IMG_MAX = 3000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== IMG_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function trimImages() {
  const c = await caches.open(IMG_CACHE);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - IMG_MAX; i++) await c.delete(keys[i]);
}
let trimT = null;
const trimSoon = () => { clearTimeout(trimT); trimT = setTimeout(trimImages, 4000); };

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // immagini (locandine, sfondi): cache prima
  if (req.destination === 'image' && /metahub\.space|tvmaze\.com|media-amazon\.com|image\.tmdb\.org/.test(url.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(IMG_CACHE);
      const hit = await c.match(req.url);
      if (hit) return hit;
      try {
        // richiesta "cors": in cache l'immagine occupa il suo spazio vero
        // (le risposte opache il browser le conta diversi MB l'una e riempirebbero lo spazio dei dati)
        const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
        if (res.ok) { c.put(req.url, res.clone()); trimSoon(); }
        return res;
      } catch (err) {
        // il sito non lo permette (o sei offline): la carico come sempre, senza tenerla
        try { return await fetch(req); } catch (e2) { return Response.error(); }
      }
    })());
    return;
  }

  // font di Google: cache prima
  if (/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }

  // file dell'app: rete prima, cache se offline
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok && !url.search && !url.pathname.includes('/data/')) (await caches.open(VERSION)).put(req, res.clone());
        return res;
      } catch (err) {
        const hit = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await caches.match('./index.html'));
        return hit || Response.error();
      }
    })());
  }
  // tutto il resto (API) va in rete normalmente
});
