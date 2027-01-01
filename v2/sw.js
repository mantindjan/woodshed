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
  'js/main.js', 'js/program.js', 'js/library.js', 'js/dashboard.js', 'js/journal.js', 'js/drone.js', 'js/piano.js', 'js/metronome.js',
  'js/sync.js', 'js/events.js', 'js/keys.js', 'js/lines.js', 'js/quiz.js', 'js/pitch.js', 'js/handsfree.js', 'js/sing.js', 'js/read.js', 'js/music.js', 'js/notation.js', 'js/levels.js', 'js/celllib.js', 'js/audio.js', 'js/tempo.js',
  'js/calls.js', 'js/degrees.js', 'js/horn/horn.js', 'js/horn/midi.js', 'js/horn/latency.js',
  'fonts/realbook.woff2', 'fonts/symbols.woff2', 'fonts/REALBOOK-LICENSE.txt', 'fonts/DEJAVU-LICENSE.txt',
  'sounds/bass/bass-28.ogg', 'sounds/bass/bass-29.ogg', 'sounds/bass/bass-36.ogg', 'sounds/bass/bass-41.ogg',
  'sounds/bass/bass-46.ogg', 'sounds/bass/bass-54.ogg', 'sounds/kit/ride.ogg', 'sounds/kit/hatfoot.ogg',
  'sounds/kit/kick.ogg', 'sounds/kit/snare.ogg', 'sounds/FLUIDR3-LICENSE.txt',
  'sounds/piano/SOURCE.txt', 'sounds/piano/36.mp3', 'sounds/piano/39.mp3', 'sounds/piano/42.mp3', 'sounds/piano/45.mp3', 'sounds/piano/48.mp3', 'sounds/piano/51.mp3', 'sounds/piano/54.mp3', 'sounds/piano/57.mp3', 'sounds/piano/60.mp3', 'sounds/piano/63.mp3', 'sounds/piano/66.mp3', 'sounds/piano/69.mp3', 'sounds/piano/72.mp3', 'sounds/piano/75.mp3', 'sounds/piano/78.mp3', 'sounds/piano/81.mp3', 'sounds/piano/84.mp3', 'sounds/piano/87.mp3', 'sounds/piano/90.mp3', 'sounds/piano/93.mp3',
  'sounds/voice/SOURCE.txt',
  'sounds/voice/maj7-0.mp3', 'sounds/voice/maj7-1.mp3', 'sounds/voice/maj7-2.mp3', 'sounds/voice/maj7-3.mp3', 'sounds/voice/maj7-4.mp3', 'sounds/voice/maj7-5.mp3',
  'sounds/voice/maj7-6.mp3', 'sounds/voice/maj7-7.mp3', 'sounds/voice/maj7-8.mp3', 'sounds/voice/maj7-9.mp3', 'sounds/voice/maj7-10.mp3', 'sounds/voice/maj7-11.mp3',
  'sounds/voice/7-0.mp3', 'sounds/voice/7-1.mp3', 'sounds/voice/7-2.mp3', 'sounds/voice/7-3.mp3', 'sounds/voice/7-4.mp3', 'sounds/voice/7-5.mp3',
  'sounds/voice/7-6.mp3', 'sounds/voice/7-7.mp3', 'sounds/voice/7-8.mp3', 'sounds/voice/7-9.mp3', 'sounds/voice/7-10.mp3', 'sounds/voice/7-11.mp3',
  'sounds/voice/m7-0.mp3', 'sounds/voice/m7-1.mp3', 'sounds/voice/m7-2.mp3', 'sounds/voice/m7-3.mp3', 'sounds/voice/m7-4.mp3', 'sounds/voice/m7-5.mp3',
  'sounds/voice/m7-6.mp3', 'sounds/voice/m7-7.mp3', 'sounds/voice/m7-8.mp3', 'sounds/voice/m7-9.mp3', 'sounds/voice/m7-10.mp3', 'sounds/voice/m7-11.mp3',
  'sounds/voice/m7b5-0.mp3', 'sounds/voice/m7b5-1.mp3', 'sounds/voice/m7b5-2.mp3', 'sounds/voice/m7b5-3.mp3', 'sounds/voice/m7b5-4.mp3', 'sounds/voice/m7b5-5.mp3',
  'sounds/voice/m7b5-6.mp3', 'sounds/voice/m7b5-7.mp3', 'sounds/voice/m7b5-8.mp3', 'sounds/voice/m7b5-9.mp3', 'sounds/voice/m7b5-10.mp3', 'sounds/voice/m7b5-11.mp3',
  'sounds/voice/note/c.mp3', 'sounds/voice/note/c-sharp.mp3', 'sounds/voice/note/d.mp3', 'sounds/voice/note/d-sharp.mp3', 'sounds/voice/note/d-flat.mp3', 'sounds/voice/note/e.mp3',
  'sounds/voice/note/e-flat.mp3', 'sounds/voice/note/f.mp3', 'sounds/voice/note/f-sharp.mp3', 'sounds/voice/note/g.mp3', 'sounds/voice/note/g-sharp.mp3',
  'sounds/voice/note/g-flat.mp3', 'sounds/voice/note/a.mp3', 'sounds/voice/note/a-sharp.mp3', 'sounds/voice/note/a-flat.mp3', 'sounds/voice/note/b.mp3', 'sounds/voice/note/b-flat.mp3',
  'sounds/voice/sung/c-46.mp3', 'sounds/voice/sung/c-48.mp3', 'sounds/voice/sung/c-51.mp3', 'sounds/voice/sung/c-58.mp3', 'sounds/voice/sung/c-60.mp3', 'sounds/voice/sung/c-63.mp3', 'sounds/voice/sung/c-70.mp3', 'sounds/voice/sung/c-72.mp3', 'sounds/voice/sung/c-75.mp3',
  'sounds/voice/sung/c-sharp-47.mp3', 'sounds/voice/sung/c-sharp-49.mp3', 'sounds/voice/sung/c-sharp-52.mp3', 'sounds/voice/sung/c-sharp-59.mp3', 'sounds/voice/sung/c-sharp-61.mp3', 'sounds/voice/sung/c-sharp-64.mp3', 'sounds/voice/sung/c-sharp-71.mp3', 'sounds/voice/sung/c-sharp-73.mp3', 'sounds/voice/sung/c-sharp-76.mp3',
  'sounds/voice/sung/d-48.mp3', 'sounds/voice/sung/d-50.mp3', 'sounds/voice/sung/d-53.mp3', 'sounds/voice/sung/d-60.mp3', 'sounds/voice/sung/d-62.mp3', 'sounds/voice/sung/d-65.mp3', 'sounds/voice/sung/d-72.mp3', 'sounds/voice/sung/d-74.mp3', 'sounds/voice/sung/d-77.mp3',
  'sounds/voice/sung/e-flat-49.mp3', 'sounds/voice/sung/e-flat-51.mp3', 'sounds/voice/sung/e-flat-54.mp3', 'sounds/voice/sung/e-flat-61.mp3', 'sounds/voice/sung/e-flat-63.mp3', 'sounds/voice/sung/e-flat-66.mp3', 'sounds/voice/sung/e-flat-73.mp3', 'sounds/voice/sung/e-flat-75.mp3', 'sounds/voice/sung/e-flat-78.mp3',
  'sounds/voice/sung/e-50.mp3', 'sounds/voice/sung/e-52.mp3', 'sounds/voice/sung/e-55.mp3', 'sounds/voice/sung/e-62.mp3', 'sounds/voice/sung/e-64.mp3', 'sounds/voice/sung/e-67.mp3', 'sounds/voice/sung/e-74.mp3', 'sounds/voice/sung/e-76.mp3', 'sounds/voice/sung/e-79.mp3',
  'sounds/voice/sung/f-44.mp3', 'sounds/voice/sung/f-51.mp3', 'sounds/voice/sung/f-53.mp3', 'sounds/voice/sung/f-56.mp3', 'sounds/voice/sung/f-63.mp3', 'sounds/voice/sung/f-65.mp3', 'sounds/voice/sung/f-68.mp3', 'sounds/voice/sung/f-75.mp3', 'sounds/voice/sung/f-77.mp3', 'sounds/voice/sung/f-80.mp3',
  'sounds/voice/sung/f-sharp-45.mp3', 'sounds/voice/sung/f-sharp-52.mp3', 'sounds/voice/sung/f-sharp-54.mp3', 'sounds/voice/sung/f-sharp-57.mp3', 'sounds/voice/sung/f-sharp-64.mp3', 'sounds/voice/sung/f-sharp-66.mp3', 'sounds/voice/sung/f-sharp-69.mp3', 'sounds/voice/sung/f-sharp-76.mp3', 'sounds/voice/sung/f-sharp-78.mp3', 'sounds/voice/sung/f-sharp-81.mp3',
  'sounds/voice/sung/g-46.mp3', 'sounds/voice/sung/g-53.mp3', 'sounds/voice/sung/g-55.mp3', 'sounds/voice/sung/g-58.mp3', 'sounds/voice/sung/g-65.mp3', 'sounds/voice/sung/g-67.mp3', 'sounds/voice/sung/g-70.mp3', 'sounds/voice/sung/g-77.mp3', 'sounds/voice/sung/g-79.mp3',
  'sounds/voice/sung/a-flat-44.mp3', 'sounds/voice/sung/a-flat-47.mp3', 'sounds/voice/sung/a-flat-54.mp3', 'sounds/voice/sung/a-flat-56.mp3', 'sounds/voice/sung/a-flat-59.mp3', 'sounds/voice/sung/a-flat-66.mp3', 'sounds/voice/sung/a-flat-68.mp3', 'sounds/voice/sung/a-flat-71.mp3', 'sounds/voice/sung/a-flat-78.mp3', 'sounds/voice/sung/a-flat-80.mp3',
  'sounds/voice/sung/a-45.mp3', 'sounds/voice/sung/a-48.mp3', 'sounds/voice/sung/a-55.mp3', 'sounds/voice/sung/a-57.mp3', 'sounds/voice/sung/a-60.mp3', 'sounds/voice/sung/a-67.mp3', 'sounds/voice/sung/a-69.mp3', 'sounds/voice/sung/a-72.mp3', 'sounds/voice/sung/a-79.mp3', 'sounds/voice/sung/a-81.mp3',
  'sounds/voice/sung/b-flat-44.mp3', 'sounds/voice/sung/b-flat-46.mp3', 'sounds/voice/sung/b-flat-49.mp3', 'sounds/voice/sung/b-flat-56.mp3', 'sounds/voice/sung/b-flat-58.mp3', 'sounds/voice/sung/b-flat-61.mp3', 'sounds/voice/sung/b-flat-68.mp3', 'sounds/voice/sung/b-flat-70.mp3', 'sounds/voice/sung/b-flat-73.mp3', 'sounds/voice/sung/b-flat-80.mp3',
  'sounds/voice/sung/b-45.mp3', 'sounds/voice/sung/b-47.mp3', 'sounds/voice/sung/b-50.mp3', 'sounds/voice/sung/b-57.mp3', 'sounds/voice/sung/b-59.mp3', 'sounds/voice/sung/b-62.mp3', 'sounds/voice/sung/b-69.mp3', 'sounds/voice/sung/b-71.mp3', 'sounds/voice/sung/b-74.mp3', 'sounds/voice/sung/b-81.mp3',
  'sounds/voice/sung/refs.mp3', 'sounds/voice/sung/nope-1.mp3', 'sounds/voice/sung/nope-2.mp3', 'sounds/voice/sung/nope-3.mp3',
  'sounds/voice/sung/ref-c.mp3', 'sounds/voice/sung/ref-c-sharp.mp3', 'sounds/voice/sung/ref-d.mp3', 'sounds/voice/sung/ref-e-flat.mp3', 'sounds/voice/sung/ref-e.mp3', 'sounds/voice/sung/ref-f.mp3', 'sounds/voice/sung/ref-f-sharp.mp3', 'sounds/voice/sung/ref-g.mp3', 'sounds/voice/sung/ref-a-flat.mp3', 'sounds/voice/sung/ref-a.mp3', 'sounds/voice/sung/ref-b-flat.mp3', 'sounds/voice/sung/ref-b.mp3',
  'sounds/voice/quick/maj7-0.mp3', 'sounds/voice/quick/maj7-1.mp3', 'sounds/voice/quick/maj7-2.mp3', 'sounds/voice/quick/maj7-3.mp3', 'sounds/voice/quick/maj7-4.mp3', 'sounds/voice/quick/maj7-5.mp3',
  'sounds/voice/quick/maj7-6.mp3', 'sounds/voice/quick/maj7-7.mp3', 'sounds/voice/quick/maj7-8.mp3', 'sounds/voice/quick/maj7-9.mp3', 'sounds/voice/quick/maj7-10.mp3', 'sounds/voice/quick/maj7-11.mp3',
  'sounds/voice/quick/7-0.mp3', 'sounds/voice/quick/7-1.mp3', 'sounds/voice/quick/7-2.mp3', 'sounds/voice/quick/7-3.mp3', 'sounds/voice/quick/7-4.mp3', 'sounds/voice/quick/7-5.mp3',
  'sounds/voice/quick/7-6.mp3', 'sounds/voice/quick/7-7.mp3', 'sounds/voice/quick/7-8.mp3', 'sounds/voice/quick/7-9.mp3', 'sounds/voice/quick/7-10.mp3', 'sounds/voice/quick/7-11.mp3',
  'sounds/voice/quick/m7-0.mp3', 'sounds/voice/quick/m7-1.mp3', 'sounds/voice/quick/m7-2.mp3', 'sounds/voice/quick/m7-3.mp3', 'sounds/voice/quick/m7-4.mp3', 'sounds/voice/quick/m7-5.mp3',
  'sounds/voice/quick/m7-6.mp3', 'sounds/voice/quick/m7-7.mp3', 'sounds/voice/quick/m7-8.mp3', 'sounds/voice/quick/m7-9.mp3', 'sounds/voice/quick/m7-10.mp3', 'sounds/voice/quick/m7-11.mp3',
  'sounds/voice/quick/m7b5-0.mp3', 'sounds/voice/quick/m7b5-1.mp3', 'sounds/voice/quick/m7b5-2.mp3', 'sounds/voice/quick/m7b5-3.mp3', 'sounds/voice/quick/m7b5-4.mp3', 'sounds/voice/quick/m7b5-5.mp3',
  'sounds/voice/quick/m7b5-6.mp3', 'sounds/voice/quick/m7b5-7.mp3', 'sounds/voice/quick/m7b5-8.mp3', 'sounds/voice/quick/m7b5-9.mp3', 'sounds/voice/quick/m7b5-10.mp3', 'sounds/voice/quick/m7b5-11.mp3',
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
