// Service worker: lets the app open with no signal, and stops the phone
// running stale scripts after a deploy.
//
// Strategy is network-first. Online, every file is fetched from the server
// with cache: 'no-cache', which revalidates past GitHub Pages' 10-minute
// HTTP cache, so a deploy is picked up on the next load and all files come
// from the same deploy. Each response is stored. Offline, or when the
// network takes longer than NETWORK_TIMEOUT_MS (a weak signal in a practice
// room), the stored copy is served instead.

const CACHE = 'woodshed';
const NETWORK_TIMEOUT_MS = 3000;

// Everything the app needs, cached at install so the very first visit is
// enough to work offline. tests/offline.spec.js fails if a file in public/
// is missing from this list.
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/app.js', 'js/migrate.js', 'js/degrees-ui.js', 'js/lanes-ui.js', 'js/cells-ui.js', 'js/midi.js', 'js/music.js', 'js/audio.js', 'js/events.js', 'js/drill.js',
  'js/notation.js', 'js/weakspots.js', 'js/backup.js',
  'js/levels.js', 'js/scoring.js', 'js/heatmap.js', 'js/summary.js', 'js/sync.js', 'js/scales.js', 'js/free.js', 'js/tempo.js', 'js/scalelevels.js', 'js/rangemap.js', 'js/scaletempo.js', 'js/latency.js', 'js/cells.js', 'js/celllib.js', 'js/approachlib.js', 'js/approach-ui.js', 'js/band.js', 'js/guides.js', 'js/guidelib.js', 'js/guides-ui.js', 'js/rhythm.js', 'js/rhythm-ui.js', 'js/transcribe.js', 'js/transcribe-ui.js', 'js/staff.js', 'js/program.js', 'js/log.js', 'js/rating.js', 'js/trio.js',
  // Samples for the trio (FluidR3 Mono GM, MIT, licence alongside). No apostrophes in this list: tests/offline.spec.js reads it.
  'sounds/bass/bass-28.ogg', 'sounds/bass/bass-29.ogg', 'sounds/bass/bass-36.ogg', 'sounds/bass/bass-41.ogg',
  'sounds/bass/bass-46.ogg', 'sounds/bass/bass-54.ogg', 'sounds/kit/ride.ogg', 'sounds/kit/hatfoot.ogg',
  'sounds/kit/kick.ogg', 'sounds/kit/snare.ogg', 'sounds/FLUIDR3-LICENSE.txt', 'fonts/realbook.woff2', 'fonts/symbols.woff2',
  'fonts/REALBOOK-LICENSE.txt', 'fonts/DEJAVU-LICENSE.txt', 'fonts/BRAVURA-LICENSE.txt',
  // Woodshed v2 (docs/v2.md): its own page, same worker and cache.
  'v2/', 'v2/index.html', 'v2/manifest.webmanifest', 'v2/js/main.js', 'v2/js/program.js', 'v2/js/metronome.js', 'v2/js/journal.js', 'v2/js/library.js', 'v2/js/dashboard.js', 'v2/js/drone.js',
  // The trio samples again for v2: audio.js loadTrio fetches sounds/… relative to the PAGE, so v2 needs them under v2/.
  'v2/sounds/bass/bass-28.ogg', 'v2/sounds/bass/bass-29.ogg', 'v2/sounds/bass/bass-36.ogg', 'v2/sounds/bass/bass-41.ogg',
  'v2/sounds/bass/bass-46.ogg', 'v2/sounds/bass/bass-54.ogg', 'v2/sounds/kit/ride.ogg', 'v2/sounds/kit/hatfoot.ogg',
  'v2/sounds/kit/kick.ogg', 'v2/sounds/kit/snare.ogg', 'v2/sounds/FLUIDR3-LICENSE.txt',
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
