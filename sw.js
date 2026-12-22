/* Genet Farms: the phone's helper (service worker).
 *
 * What it does, in plain words:
 *  - The page itself (index.html) and config.js: asks the internet FIRST, so you always get the newest
 *    version. Only if the internet is off, or takes longer than 4 seconds, it shows the copy saved on
 *    the phone.
 *  - Pictures and icons: uses the copy saved on the phone first (they rarely change).
 *  - Calls to Apps Script (saving, loading figures) are NEVER touched or saved here. They go straight
 *    to Google.
 *  - Every wait has a time limit: 2 seconds for the phone's storage, 4 seconds for the internet.
 *    If anything goes wrong, it simply asks the internet. Nothing can leave the page waiting for ever.
 *
 *  - 19 Dec 2026 (home): new VERSION so phones take the new Home, views by role, batch review and reports.
 *  - 22 Dec 2026 (broilers): new VERSION so phones take recipes by the batch, broilers, Money spent and the Guide.
 *  - 22 Dec 2026 (typenew): new VERSION so phones take type-a-new-name, How much did they pay? and Make feed.
 *  - 20 Dec 2026 (record): new VERSION so phones take the simpler Record screen and the short-step forms.
 *  - 20 Dec 2026 (breeds): new VERSION so phones take Breeds, the supplier check, daily care, the monthly recap and the farm calendar.
 *  - 18 Dec 2026 (amber): new VERSION so phones take the amber look and the vaccine calendar; help page in amber.
 *  - Phone alerts (18 Dec 2026): shows each alert the farm sends, adds 1 to the number on the app icon,
 *    and opens the right screen when the alert is tapped.
 *
 * ▶ CHANGE THIS NAME EVERY TIME YOU UPLOAD A NEW VERSION (any new text works, e.g. add the date).
 *   Phones then throw away the old saved copy and take the new one.
 */
const VERSION = 'genetfarms-2026-12-22-broilers';

const CACHE = 'genetos-app-' + VERSION;
const STORE_WAIT = 2000;      // longest wait for the phone's saved copy
const NET_WAIT = 4000;        // longest wait for the internet before using the saved copy
const LAST_WAIT = 20000;      // when there is no saved copy at all, wait this long for the internet, then show a help page
const APP_FILES = ['./', './index.html', './config.js', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

const scope = () => self.registration.scope;                       // e.g. https://you.github.io/genetos/
const here = (p) => new URL(p, scope()).href;
function limit(promise, ms) {                                     // a promise that gives up after ms
  return Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error('time limit')), ms))]);
}
function saveable(res) {                                          // only clean, complete answers from our own site
  return res && res.ok && res.status === 200 && !res.redirected && res.type === 'basic';
}
function put(key, res) {
  if (!saveable(res)) return;
  const copy = res.clone();
  limit(caches.open(CACHE).then(c => c.put(key, copy)), 5000).catch(() => {});
}
function fromStore(key) {
  return limit(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })), STORE_WAIT).catch(() => undefined);
}
function helpPage() {
  return new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Genet Farms</title>
<body style="margin:0;background:#15110B;color:#F4EEE3;font:16px -apple-system,Segoe UI,Roboto,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box">
<div style="max-width:360px;text-align:center"><h2 style="margin:0 0 8px">Can't reach the internet</h2>
<p style="color:#B9AC95">The app has not been saved on this phone yet, so it needs the internet the first time.</p>
<p><a href="./" style="display:inline-block;background:#E9A23B;color:#1A1205;padding:12px 18px;border-radius:12px;font-weight:800;text-decoration:none">Try again</a></p>
<p><a href="./?reset" style="color:#E9A23B">Repair the app</a></p></div></body>`, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// ---------- install: save the app's own files (never fails, so it can never block an update)
self.addEventListener('install', (event) => {
  event.waitUntil(
    limit(caches.open(CACHE).then(c => Promise.all(APP_FILES.map(f =>
      limit(fetch(here(f), { cache: 'no-store' }), 10000).then(r => { if (saveable(r)) return c.put(here(f), r); }).catch(() => {})
    ))), 20000).catch(() => {}).then(() => self.skipWaiting())
  );
});

// ---------- activate: delete every older saved version, then take charge of open pages straight away
self.addEventListener('activate', (event) => {
  event.waitUntil(
    limit(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('genetos-app-') && k !== CACHE).map(k => caches.delete(k)))), 5000)
      .catch(() => {}).then(() => self.clients.claim())
  );
});

// ---------- the page and config.js: internet first, saved copy only when slow or offline
async function pageFirstFromNet(event, key) {
  const net = fetch(new URL(event.request.url).href.split('#')[0], { cache: 'no-store', credentials: 'same-origin' })
    .then(res => { put(key, res); return res; });
  try {
    const res = await limit(net, NET_WAIT);
    if (res.ok) return res;
    const saved = await fromStore(key);                // the site answered with an error: a saved copy is better
    return saved || res;
  } catch (e) {
    const saved = await fromStore(key);                // slow or no internet: use the saved copy
    if (saved) return saved;
    try { return await limit(net, LAST_WAIT); } catch (e2) { return key === here('./index.html') ? helpPage() : new Response('', { status: 504 }); }
  }
}

// ---------- pictures and icons: saved copy first
async function savedFirst(event) {
  const req = event.request;
  const saved = await fromStore(req.url);
  if (saved) return saved;
  try { const res = await limit(fetch(req), 10000); put(req.url, res); return res; }
  catch (e) { return new Response('', { status: 504 }); }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                             // saving and data calls: not touched
  let url; try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;               // Google / Apps Script: not touched, never saved
  if (/[?&]reset\b/.test(url.search)) return;                    // the repair link always comes fresh from the internet
  const path = url.pathname;
  const isPage = req.mode === 'navigate' || path.endsWith('/index.html') || path === new URL(scope()).pathname;
  const isConfig = path.endsWith('/config.js');
  const isPicture = /\.(png|jpg|jpeg|svg|webp|ico|webmanifest)$/.test(path);
  let answer;
  if (isPage) answer = pageFirstFromNet(event, here('./index.html'));
  else if (isConfig) answer = pageFirstFromNet(event, here('./config.js'));
  else if (isPicture) answer = savedFirst(event);
  else return;                                                   // anything else: the browser handles it normally
  // Last line of defence: if anything above fails, just ask the internet.
  event.respondWith(answer.catch(() => fetch(req)));
});

// ---------- phone alerts (18 Dec 2026)
// Each alert carries a title, a text, the screen to open and its own tag, so several alerts stay as several alerts.
const BADGE = 'genetfarms-badge';     // not removed when a new version arrives
self.addEventListener('push', (event) => {
  let d = {};
  try { const j = event.data ? event.data.json() : {}; d = j.data || (j.notification ? { title: j.notification.title, body: j.notification.body } : j) || {}; }
  catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Genet Farms', { body: d.body || '', icon: './icon-192.png', badge: './icon-192.png', data: { url: d.url || './' }, tag: d.tag || ('gf-' + Date.now()) }),
    countBadge()
  ]).catch(() => {}));
});
// One more on the app icon for each alert, until the app is opened (the app clears it).
function countBadge() {
  if (!self.navigator || !self.navigator.setAppBadge) return Promise.resolve();
  return caches.open(BADGE).then(c => c.match('/__gf_badge').then(r => r ? r.json() : {}).catch(() => ({})).then(b => {
    const n = (Number(b.n) || 0) + 1;
    return c.put('/__gf_badge', new Response(JSON.stringify({ n }), { headers: { 'Content-Type': 'application/json' } })).then(() => self.navigator.setAppBadge(n));
  })).catch(() => {});
}
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = here((event.notification.data && event.notification.data.url) || './');
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if (c.url.startsWith(scope()) && 'focus' in c) { c.postMessage({ type: 'gf-go', url }); return c.focus(); } }
    return self.clients.openWindow ? self.clients.openWindow(url) : null;
  }));
});
