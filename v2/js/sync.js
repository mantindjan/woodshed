// v2's GitHub sync: automatic, nothing to tap. Taken from v1's sync.js (as
// of 2166337) on 2026-12-21 — the same GitHub plumbing, back-off and
// conflict retry — but v2's own: its own keys and state, v2's files only.
// v1's sync never sees them (its day files are `<game>/<day>.json`; v2's
// journal is one level deeper) and v2 never touches v1's (CLAUDE.md "V2 is V2").
//
// In the data repo (the same private repo as v1's):
//   v2/journal/<UTC day>.json   the journal — verdicts and runs, one event a line
//   v2/program.json             the program list      } both ways: the phone
//   v2/library.json             his exercises, retired } and the iPad share
//   v2/cells.json               his cells              } them
//   v2/<UTC day>.json           the journal as v1's sync wrote it 2026-12-20 → 21:
//                               read (merged in), never written again
//
// A sync:
//  1. lists the repo (one request);
//  2. PULLS journal days that changed on GitHub since this device last saw
//     them, merging add-only (same event = same t + round). No window and
//     no prune: a few events a day, so every device keeps the whole journal;
//  3. PUSHES days where this device has events GitHub hasn't, retrying once
//     after a merge if GitHub says the file changed underneath;
//  4. syncs the three lists both ways (below).
// Days are UTC dates so a change of time zone never re-files or splits a
// day. The repo address and token live only in this device's localStorage,
// never in the public code.

import { allEvents, addEvents } from './events.js';

const REPO_KEY = 'woodshed.v2.syncRepo';
const TOKEN_KEY = 'woodshed.v2.syncToken';
const STATE_KEY = 'woodshed.v2.syncState';
const BACKOFF_KEY = 'woodshed.v2.syncBackoff';   // ms timestamp: no sync before it (GitHub said slow down)
// v1's repo and token, READ once to fill v2's on a device where v1 was set
// up (no typing them twice) — never written.
const V1_REPO_KEY = 'woodshed.syncRepo';
const V1_TOKEN_KEY = 'woodshed.syncToken';

// The lists, each its own readable JSON file. `state` = where this device
// keeps the text it last synced (and `<state>Sha` the file's sha then).
// Both ways: GitHub's copy is taken when it changed there and not here
// since the last sync; changed here, this device's is written (it wins if
// both changed). A device's FIRST sync of a list (a new phone, or one used
// before the token was pasted) doesn't count as "changed here": GitHub's
// copy is the base and what the device added goes on top (`unite`) — else a
// list touched before the first sync, near empty, would be pushed over the
// real one (boss, 2026-12-21).
const LISTS = [
  { key: 'woodshed.v2.program', path: 'v2/program.json', state: 'program', what: 'program' },
  { key: 'woodshed.v2.library', path: 'v2/library.json', state: 'library', what: 'library' },
  { key: 'woodshed.v2.cells', path: 'v2/cells.json', state: 'cells', what: 'cells' },
];

// --- Days (UTC) and paths ---
export const utcDay = t => new Date(t).toISOString().slice(0, 10);
const pathOf = e => `v2/journal/${utcDay(e.t)}.json`;
const JOURNAL_RE = /^v2\/journal\/\d{4}-\d{2}-\d{2}\.json$/;
const OLD_RE = /^v2\/\d{4}-\d{2}-\d{2}\.json$/;
const keyOf = e => `${e.t}|${e.round}`;
const stripId = ({ id, ...rest }) => rest;

// One event per line: readable, and diffs per entry in git.
function fileText(events) {
  const sorted = [...events].sort((a, b) => a.t - b.t).map(stripId);
  return `[\n${sorted.map(e => JSON.stringify(e)).join(',\n')}\n]\n`;
}
const pretty = json => `${JSON.stringify(json, null, 2)}\n`;

// GitHub's list with what this device added on top (a first sync, above).
// Lists: theirs, then mine not in it (by id, else by value). Objects (the
// library {custom, retired, settings}): key by key — lists united, objects
// merged with GitHub's winning.
export function unite(theirs, mine) {
  if (Array.isArray(theirs) && Array.isArray(mine)) {
    const key = x => (x && typeof x === 'object' && 'id' in x ? `id:${x.id}` : JSON.stringify(x));
    const have = new Set(theirs.map(key));
    return [...theirs, ...mine.filter(x => !have.has(key(x)))];
  }
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  if (isObj(theirs) && isObj(mine)) {
    const out = { ...mine, ...theirs };
    for (const k of Object.keys(out)) {
      if (Array.isArray(theirs[k]) && Array.isArray(mine[k])) out[k] = unite(theirs[k], mine[k]);
      else if (isObj(theirs[k]) && isObj(mine[k])) out[k] = { ...mine[k], ...theirs[k] };
    }
    return out;
  }
  return theirs;
}

// --- Config and state (localStorage) ---
function ls(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { return null; }
  return null;
}
export function syncConfig() {
  // Never set on this device (null — an emptied field is ''): v1's, read.
  if (ls(REPO_KEY) === null && ls(TOKEN_KEY) === null && ls(V1_REPO_KEY) && ls(V1_TOKEN_KEY)) {
    ls(REPO_KEY, ls(V1_REPO_KEY));
    ls(TOKEN_KEY, ls(V1_TOKEN_KEY));
  }
  return { repo: ls(REPO_KEY) || '', token: ls(TOKEN_KEY) || '' };
}
export function setSyncConfig(repo, token) {
  // A different repo: start the bookkeeping over. Same repo (e.g. a
  // renewed token): keep it, so nothing is re-uploaded for no reason.
  if (repo.trim() !== syncConfig().repo) ls(STATE_KEY, null);
  ls(REPO_KEY, repo.trim());
  ls(TOKEN_KEY, token.trim());
}
const isConfigured = () => { const c = syncConfig(); return !!(c.repo && c.token); };
function loadState() {
  try { return JSON.parse(ls(STATE_KEY)) || { files: {} }; } catch { return { files: {} }; }
}
const saveState = st => ls(STATE_KEY, JSON.stringify(st));
export const syncState = loadState;

// --- GitHub REST API (v1's, as it was) ---
class SyncError extends Error {}

// GitHub's "slow down" (rate limits: ~80 writes a minute, 500 an hour,
// 5,000 requests an hour). It answers 403 or 429 with `retry-after`
// (seconds), or `x-ratelimit-remaining: 0` and `x-ratelimit-reset` (epoch
// seconds), or a "rate limit" message. Returns when to try again (ms), or
// null if it's another error. Nothing is lost while waiting.
const SLOW_DEFAULT_MS = 5 * 60000;
async function slowDownUntil(res) {
  if (res.status !== 403 && res.status !== 429) return null;
  const retry = Number(res.headers.get('retry-after'));
  const remaining = res.headers.get('x-ratelimit-remaining');
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  let text = '';
  try { text = (await res.clone().json()).message || ''; } catch { /* no JSON body */ }
  if (retry > 0) return Date.now() + retry * 1000;
  if (remaining === '0' && reset > 0) return reset * 1000;
  return /rate limit/i.test(text) ? Date.now() + SLOW_DEFAULT_MS : null;
}
const slowMessage = until =>
  `GitHub says slow down — will sync after ${new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;

const b64encode = text => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64decode = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), c => c.charCodeAt(0)));

async function gh(method, path, body) {
  const { repo, token } = syncConfig();
  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new SyncError('Offline — will sync next time.');
  }
  const until = await slowDownUntil(res);
  if (until) { ls(BACKOFF_KEY, String(until)); throw new SyncError(slowMessage(until)); }
  if (res.status === 401) throw new SyncError('Token rejected — make a new one on GitHub and paste it here.');
  if (res.status === 403) throw new SyncError('Token can’t use that repo — it needs Contents: read and write.');
  if (res.status === 404 && path === '') throw new SyncError('Repo not found — check the name, and that the token covers it.');
  return res;
}

// path → blob sha for every file in the repo (empty repo → empty map).
async function listRemote() {
  const info = await gh('GET', '');
  if (!info.ok) throw new SyncError(`GitHub error ${info.status}.`);
  const { default_branch: branch } = await info.json();
  const res = await gh('GET', `/git/trees/${branch}?recursive=1`);
  if (res.status === 409 || res.status === 404) return new Map();   // empty repo
  if (!res.ok) throw new SyncError(`GitHub error ${res.status}.`);
  const { tree } = await res.json();
  return new Map(tree.filter(x => x.type === 'blob').map(x => [x.path, x.sha]));
}

async function readFile(path) {
  const res = await gh('GET', `/contents/${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new SyncError(`GitHub error ${res.status}.`);
  const json = await res.json();
  return { sha: json.sha, text: b64decode(json.content) };
}

// Write a file; returns its new sha, or null if GitHub says it changed
// underneath (someone else wrote it since `sha`).
async function writeFile(path, text, sha, message) {
  const res = await gh('PUT', `/contents/${path}`, { message, content: b64encode(text), ...(sha ? { sha } : {}) });
  if (res.status === 409 || res.status === 422) return null;
  if (!res.ok) throw new SyncError(`GitHub error ${res.status}.`);
  return (await res.json()).content.sha;
}

// --- The sync ---
let running = null;

// Sync now. Resolves to {ok, added, uploaded, pulled (keys of the lists
// taken from GitHub), message}. Concurrent calls share one run. Does
// nothing if not set up.
export function sync() {
  if (!isConfigured()) return Promise.resolve({ ok: false, off: true, message: 'Not set up.' });
  // Asked to slow down: no request at all until then (kept across reloads).
  const until = Number(ls(BACKOFF_KEY));
  if (until > Date.now()) return Promise.resolve({ ok: false, message: slowMessage(until) });
  if (!running) running = run().finally(() => { running = null; });
  return running;
}

async function run() {
  const state = loadState();
  const result = { ok: true, added: 0, uploaded: 0, pulled: [] };
  try {
    const remote = await listRemote();

    // Local events grouped by day file.
    const local = new Map();
    for (const e of await allEvents()) {
      const p = pathOf(e);
      if (!local.has(p)) local.set(p, []);
      local.get(p).push(e);
    }

    // Merge a remote file's events into local (add-only), each into its
    // day's file; returns how many the file held.
    async function merge(text) {
      const theirs = JSON.parse(text);
      const fresh = [];
      for (const e of theirs) {
        const into = pathOf(e);
        const mine = local.get(into) || [];
        if (mine.some(m => keyOf(m) === keyOf(e))) continue;
        const ev = stripId(e);
        local.set(into, [...mine, ev]);
        fresh.push(ev);
      }
      if (fresh.length) { await addEvents(fresh); result.added += fresh.length; }
      return theirs.length;
    }

    // 1. Pull the journal days that changed on GitHub (and the days v1's
    // sync wrote, 2026-12-20 → 21, read the same way).
    for (const [path, sha] of remote) {
      if (!JOURNAL_RE.test(path) && !OLD_RE.test(path)) continue;
      if (state.files[path]?.sha === sha) continue;
      const file = await readFile(path);
      if (!file) continue;
      const count = await merge(file.text);
      state.files[path] = { sha: file.sha, count };
    }

    // 2. Push the days where this device has more than GitHub.
    for (const [path, events] of local) {
      const known = state.files[path];
      if (known && known.sha === remote.get(path) && known.count >= events.length) continue;
      const day = path.slice('v2/journal/'.length, -5);
      const message = `woodshed v2: journal ${day} (${events.length})`;
      let sha = await writeFile(path, fileText(local.get(path)), remote.get(path), message);
      if (sha === null) {
        // Changed underneath: take theirs in, then write the union.
        const file = await readFile(path);
        if (file) await merge(file.text);
        sha = await writeFile(path, fileText(local.get(path)), file?.sha, message);
        if (sha === null) throw new SyncError('GitHub kept changing — will retry next time.');
      }
      state.files[path] = { sha, count: local.get(path).length };
      result.uploaded++;
    }

    // 3. The lists, both ways.
    for (const L of LISTS) {
      const lib = ls(L.key);
      const shaKey = `${L.state}Sha`;
      let text = lib === null ? null : pretty(JSON.parse(lib));
      if (text !== null && state[shaKey] === undefined && remote.has(L.path)) {
        // This device's first sync of it: GitHub's, plus what it added.
        const file = await readFile(L.path);
        if (file) {
          const merged = unite(JSON.parse(file.text), JSON.parse(lib));
          ls(L.key, JSON.stringify(merged));
          state[L.state] = pretty(JSON.parse(file.text));
          state[shaKey] = file.sha;
          result.pulled.push(L.key);
          text = pretty(merged);                  // pushed below if it added anything
        }
      }
      const changedHere = text !== null && text !== state[L.state];
      if (!changedHere && remote.has(L.path) && remote.get(L.path) !== state[shaKey]) {
        const file = await readFile(L.path);
        if (file) {
          ls(L.key, JSON.stringify(JSON.parse(file.text)));
          state[L.state] = pretty(JSON.parse(file.text));
          state[shaKey] = file.sha;
          if (!result.pulled.includes(L.key)) result.pulled.push(L.key);
        }
      } else if (changedHere) {
        const sha = await writeFile(L.path, text, remote.get(L.path), `woodshed v2: ${L.what}`)
          ?? await writeFile(L.path, text, (await readFile(L.path))?.sha, `woodshed v2: ${L.what}`);
        if (sha) { state[L.state] = text; state[shaKey] = sha; }
      }
    }

    state.last = Date.now();
    state.error = null;
    result.message = 'Synced.';
  } catch (err) {
    if (!(err instanceof SyncError)) console.error(err);   // a bug, not a network state
    state.error = err.message;
    result.ok = false;
    result.message = err.message;
  }
  saveState(state);
  return result;
}
