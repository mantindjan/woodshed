// v2's event log — the journal: verdicts and runs (program.js), stored raw
// in IndexedDB in v2's OWN database, `woodshed-v2`. Taken from v1's
// events.js (as of 2166337) on 2026-12-21; v1's database (`woodshed`) is
// v1's alone (CLAUDE.md "V2 is V2"). IndexedDB rather than localStorage:
// async, and its quota is a share of the disk.

const DB_NAME = 'woodshed-v2';
const STORE = 'events';

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        // An index on `t` (the time) for reads in time order.
        req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }).createIndex('t', 't');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Append one event. Resolves once it's durably written.
export async function addEvent(event) {
  const tx = (await openDb()).transaction(STORE, 'readwrite');
  tx.objectStore(STORE).add(event);
  return done(tx);
}

// Append many events in one transaction (sync, the take from v1 below).
export async function addEvents(events) {
  const tx = (await openDb()).transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  for (const e of events) store.add(e);
  return done(tx);
}

// Every event, oldest first (by the time it happened, not when stored:
// synced events are older ones stored later).
export async function allEvents() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).index('t').getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Ask the browser not to evict our storage under disk pressure (Chrome
// decides silently; a no is fine).
export function requestPersistence() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
}

// --- The journal v2 kept in v1's database, 2026-12-20 → 21 (before v2 had
// its own): COPIED here once per device, READ-ONLY — v1's database is
// never written, and never created where it doesn't exist. Events already
// here (same t + round, e.g. pulled by sync first) aren't added twice.
// Nothing is lost if it fails: it tries again on the next start.
const TAKEN_KEY = 'woodshed.v2.journalTaken';
const V2_START = Date.UTC(2026, 11, 19);          // no v2 event is older
export async function takeJournalFromV1() {
  try { if (localStorage.getItem(TAKEN_KEY)) return 0; } catch { return 0; }
  const theirs = await new Promise(resolve => {
    const req = indexedDB.open('woodshed');           // no version: never upgrades v1's
    // Fired only when it doesn't exist: abort, so no empty `woodshed` is
    // left behind for v1 to trip over — and there's nothing to take.
    let none = false;
    req.onupgradeneeded = () => { none = true; req.transaction.abort(); };
    req.onerror = () => resolve(none ? [] : null);
    req.onblocked = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const get = db.transaction('events').objectStore('events').index('t').getAll(IDBKeyRange.lowerBound(V2_START));
        get.onsuccess = () => { db.close(); resolve(get.result.filter(e => e.game === 'v2')); };
        get.onerror = () => { db.close(); resolve(null); };
      } catch { db.close(); resolve([]); }      // no events store: nothing of v2's
    };
  });
  if (theirs === null) return 0;                  // try again next start
  const have = new Set((await allEvents()).map(e => `${e.t}|${e.round}`));
  const fresh = theirs.filter(e => !have.has(`${e.t}|${e.round}`)).map(({ id, ...e }) => e);
  if (fresh.length) await addEvents(fresh);
  try { localStorage.setItem(TAKEN_KEY, '1'); } catch { /* blocked: again next start, nothing doubles */ }
  return fresh.length;
}
