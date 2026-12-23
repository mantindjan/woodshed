// v2's service worker: v2 opens with no signal, and the phone never runs
// stale scripts after a deploy. Taken from v1's sw.js (as of 2166337) on
// 2026-12-21 — v2's own, scoped to /v2/ with its own cache, so v1's worker
// and v2's never share a file (CLAUDE.md "V2 is V2").
//
// Network-first. Online, every file is fetched with cache: 'no-cache',
// which revalidates past GitHub Pages' 10-minute HTTP cache, so a deploy is
// picked up on the next load and all files come from the same deploy. Each
// response is stored. Offline, or when the network takes longer than
// NETWORK_TIMEOUT_MS (a weak signal in a practice room), the stored copy is
// served instead.

const CACHE = 'woodshed-v2';
const NETWORK_TIMEOUT_MS = 3000;

// Everything v2 needs, cached at install so the very first visit is enough
// to work offline. tests/v2.spec.js fails if a file in public/v2/ is
// missing from this list. No apostrophes in it: the test reads it.
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/program.js', 'js/library.js', 'js/dashboard.js', 'js/journal.js', 'js/drone.js', 'js/metronome.js',
  'js/sync.js', 'js/events.js', 'js/keys.js', 'js/lines.js', 'js/quiz.js', 'js/read.js', 'js/music.js', 'js/notation.js', 'js/levels.js', 'js/celllib.js', 'js/audio.js', 'js/tempo.js',
  'js/horn/horn.js', 'js/horn/midi.js', 'js/horn/latency.js',
  'fonts/realbook.woff2', 'fonts/symbols.woff2', 'fonts/REALBOOK-LICENSE.txt', 'fonts/DEJAVU-LICENSE.txt',
  'sounds/bass/bass-28.ogg', 'sounds/bass/bass-29.ogg', 'sounds/bass/bass-36.ogg', 'sounds/bass/bass-41.ogg',
  'sounds/bass/bass-46.ogg', 'sounds/bass/bass-54.ogg', 'sounds/kit/ride.ogg', 'sounds/kit/hatfoot.ogg',
  'sounds/kit/kick.ogg', 'sounds/kit/snare.ogg', 'sounds/FLUIDR3-LICENSE.txt',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(a => new Request(a, { cache: 'no-cache' })));
    // Take over straight away instead of waiting for every tab to close.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith(networkFirst(request.url));
});

async function networkFirst(url) {
  const cache = await caches.open(CACHE);
  try {
    // Fetch by URL, not by the original Request: navigation requests can't
    // be re-issued with a new cache mode.
    const res = await withTimeout(fetch(url, { cache: 'no-cache' }), NETWORK_TIMEOUT_MS);
    if (res.ok) await cache.put(url, res.clone());
    return res;
  } catch {
    const cached = await cache.match(url, { ignoreSearch: true });
    return cached || Response.error();
  }
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('network timeout')), ms);
    promise.then(
      v => { clearTimeout(timer); resolve(v); },
      err => { clearTimeout(timer); reject(err); });
  });
}
