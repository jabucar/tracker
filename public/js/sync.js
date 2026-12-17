// STORAGE & SYNC (v1.30)
// -----------------------------------------------------------------------------
// Every piece of data lives under a key: meals, gym, goals, weight, profile,
// steps (written by the iPhone Shortcut) and m_YYYY-MM (one month of food logs).
//
// Each key is kept in two places:
//   localStorage 'mt_<key>'  → this device's copy, used instantly and offline
//   /api/sync (GitHub Gist)   → the shared copy for all devices
//
// How a change gets to the cloud without ever being lost:
//   1. save() stamps the object with `_t` (time of the edit), stores it locally and
//      adds the key to the "pending" list (persisted in localStorage 'mt__pending').
//   2. flush() uploads pending keys. A key leaves the list only when the server
//      confirms it. Failed uploads are retried (backoff 2 s → 60 s), when the
//      phone comes back online, and when the app is reopened.
//   3. When loading, a key that is still pending, or whose local copy has a newer
//      `_t` than the cloud copy, keeps the local copy. So bad signal in the gym can
//      no longer bring back old numbers.
//
// What the user sees (sync marks):
//   save(key, value, markId) shows a small icon next to the changed item
//   (any element rendered with syncMark(markId)):
//     spinner  = uploading
//     ✓        = the server has it (fades out after a few seconds)
//     cloud    = no signal, saved on the phone, will upload automatically
//   The pill in the top-left (#sync-ind) shows the same for everything at once.
// -----------------------------------------------------------------------------

var PENDING_KEY = 'mt__pending';
var Sync = {
  pending: {},   // key → _t of the newest local edit that the server hasn't confirmed
  inflight: {},  // key → true while an upload is running
  failed: {},    // key → true when the last upload attempt failed
  mem: {},       // key → latest saved value (used if localStorage is full)
  marks: {},     // markId → { k, t, ok, okAt }
  lastT: 0,
  retryTimer: null,
  backoff: 0,
  okFlash: 0     // time of the last "all synced" moment (for the ✓ pill)
};
try { Sync.pending = JSON.parse(localStorage.getItem(PENDING_KEY)) || {}; } catch (e) { Sync.pending = {}; }

function persistPending() { try { localStorage.setItem(PENDING_KEY, JSON.stringify(Sync.pending)); } catch (e) { } }

/** Reads a key from the local cache only (no network). */
function loadLocal(k) {
  if (Sync.mem[k] !== undefined) return Sync.mem[k];
  try { return JSON.parse(localStorage.getItem('mt_' + k)); } catch (e) { return null; }
}
function storeLocal(k, v) {
  try { localStorage.setItem('mt_' + k, JSON.stringify(v)); delete Sync.mem[k]; }
  catch (e) { Sync.mem[k] = v; } // storage full: keep it in memory so it can still be uploaded
}

/** Saves a key on this device right away and uploads it in the background.
 * @param {string} k - storage key
 * @param {object} v - the whole value for that key
 * @param {string} [mark] - id of the on-screen sync mark to animate (see syncMark)
 */
function save(k, v, mark) {
  var t = Date.now(); if (t <= Sync.lastT) t = Sync.lastT + 1; Sync.lastT = t;
  if (v && typeof v === 'object' && !Array.isArray(v)) v = Object.assign({}, v, { _t: t });
  storeLocal(k, v);
  Sync.pending[k] = t; persistPending();
  if (mark) Sync.marks[mark] = { k: k, t: t, ok: false };
  paintSync();
  flush();
  return Promise.resolve();
}

/** Uploads every pending key that isn't already uploading. */
function flush() {
  Object.keys(Sync.pending).forEach(function (k) { if (!Sync.inflight[k]) send(k); });
}

async function send(k) {
  var t = Sync.pending[k], v = loadLocal(k);
  if (t == null) return;
  if (v == null) { delete Sync.pending[k]; persistPending(); paintSync(); return; }
  Sync.inflight[k] = true; paintSync();
  var ok = false, status = 0;
  try {
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 20000);
    var res = await fetch('/api/sync?key=' + encodeURIComponent(k), {
      method: 'POST', cache: 'no-store', signal: ctl.signal,
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(v)
    });
    clearTimeout(tm);
    status = res.status; ok = res.ok;
  } catch (e) { }
  Sync.inflight[k] = false;
  if (ok) {
    delete Sync.failed[k];
    if (Sync.pending[k] === t) { delete Sync.pending[k]; persistPending(); }
    var now = Date.now();
    Object.keys(Sync.marks).forEach(function (id) {
      var m = Sync.marks[id];
      if (m.k === k && m.t <= t && !m.ok) { m.ok = true; m.okAt = now; }
    });
    Sync.backoff = 0;
    if (!Object.keys(Sync.pending).length) Sync.okFlash = now;
    setTimeout(paintSync, 2600);
  } else {
    Sync.failed[k] = true;
    if (status === 401) authExpired();
    scheduleRetry();
  }
  paintSync();
  // Edited again while the upload was running → send the newer version too
  if (Sync.pending[k] != null && Sync.pending[k] !== t && !Sync.failed[k]) send(k);
}

function scheduleRetry() {
  if (Sync.retryTimer) return;
  Sync.backoff = Math.min(60000, Sync.backoff ? Sync.backoff * 2 : 2000);
  Sync.retryTimer = setTimeout(function () { Sync.retryTimer = null; flush(); }, Sync.backoff);
}

/** Retry right now (tap on the sync pill, back online, app reopened). */
function syncNow() {
  if (Sync.retryTimer) { clearTimeout(Sync.retryTimer); Sync.retryTimer = null; }
  Sync.backoff = 0;
  flush();
}
window.addEventListener('online', syncNow);

/** Loads several keys in one request. Returns { values: {key: value}, online: bool }.
 * The newer of the local and cloud copy wins (see the notes at the top). */
async function loadMany(keys) {
  var cloud = null;
  try {
    // 8 s timeout so a stalled request (common when an iOS home-screen app resumes) can't block startup
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 8000);
    var r = await fetch('/api/sync?keys=' + keys.map(encodeURIComponent).join(','), { cache: 'no-store', signal: ctl.signal, headers: authHeaders() });
    clearTimeout(tm);
    if (r.status === 401) authExpired();
    if (r.ok) cloud = await r.json();
  } catch (e) { }
  var out = {}, requeue = false;
  keys.forEach(function (k) {
    var local = loadLocal(k), c = cloud ? cloud[k] : undefined;
    if (!cloud || c == null || Sync.pending[k] != null) { out[k] = local; return; }
    var lt = (local && local._t) || 0, ct = (c && c._t) || 0;
    if (lt > ct) {
      // The cloud copy is older than ours (an upload got lost, or GitHub served a stale copy).
      Sync.pending[k] = lt; requeue = true; out[k] = local; return;
    }
    storeLocal(k, c); out[k] = c;
  });
  if (requeue) persistPending();
  if (cloud) syncNow();   // the connection works → push anything still waiting
  paintSync();
  return { values: out, online: !!cloud };
}

/** Loads one key (cloud with local fallback). */
async function load(k) { return (await loadMany([k])).values[k]; }

/** Loads meal data for a specific month */
async function loadMonth(m) {
  var d = await load('m_' + m);
  S.months[m] = (d && d.days) || {};
}

/** Returns the list of entries for a given date */
function dayList(date) {
  var m = S.months[date.slice(0, 7)] || {};
  return m[date] || [];
}

/** Updates the list of entries for a given date and saves it. */
async function setDay(date, list, mark) {
  var m = date.slice(0, 7);
  if (!S.months[m]) await loadMonth(m);
  if (list.length) S.months[m][date] = list; else delete S.months[m][date];
  await save('m_' + m, { days: S.months[m] }, mark);
}

// DATA LOADING
/** Puts loaded data (from cloud or cache) into state S. */
function applyData(v, mk) {
  var m = v.meals, g = v.gym, w = v.weight, gl = v.goals, act = v.steps, month = v['m_' + mk];
  S.meals = (m && m.list) || [];
  S.gym = (g && g.w) || {}; S.gymHistory = (g && g.h) || {}; S.gymLog = (g && g.log) || {}; S.extraBurn = (g && g.x) || {};
  GYM = (g && Array.isArray(g.plan)) ? g.plan.map(function (e) { return [e[0], e[1], e[2], e[3] || gkey(e[0])]; }) : gymDefaultPlan();
  migrateGymAliases();
  S.weightHistory = (w && w.history) || []; S.height = (w && w.height) || '';
  if (gl && gl.c) S.goals = { c: gl.c, p: gl.p, cb: gl.cb, f: gl.f };
  S.activity = (act && act.days) || {};
  S.months[mk] = (month && month.days) || {};
  S.profile = normProfile(v.profile); applyProfileTheme();
  S.habits = (v.habits && typeof v.habits === 'object') ? v.habits : {};   // v1.35 good day, water, shopping, waist (guide.js)
}

function baseKeys(mk) { return ['meals', 'gym', 'weight', 'goals', 'steps', 'm_' + mk, 'profile', 'habits']; }

/** Instantly fills state from localStorage so the first screen renders without waiting for the network. */
function loadCachedAll() {
  var mk = today().slice(0, 7), v = {};
  baseKeys(mk).forEach(function (k) { v[k] = loadLocal(k); });
  applyData(v, mk);
}

/** Loads everything in one request (meals, gym, weight, goals, activity, this month, profile). */
async function loadAll() {
  var mk = today().slice(0, 7), keys = baseKeys(mk);
  if (S.tab === 'cal' && S.cal !== mk) keys.push('m_' + S.cal);
  var r = await loadMany(keys);
  applyData(r.values, mk);
  if (S.tab === 'cal' && S.cal !== mk) S.months[S.cal] = (r.values['m_' + S.cal] || {}).days || {};
  // First run only (nothing saved anywhere yet): start "My meals" with the 3 usual meals.
  if (r.online && r.values.meals == null) {
    var seed = [{ n: '250g (pola) 0% masti jogurta', c: 125, p: 20.8, cb: 10.3, f: 0 }, { n: 'Marenda (2 sendvica)', c: 525, p: 30, cb: 60, f: 16 }, { n: 'Mahune i kruv', c: 780, p: 28, cb: 85, f: 38 }];
    S.meals = seed.map(function (s) { return Object.assign({ id: uid() }, s); });
    save('meals', { list: S.meals });
  }
}

// SYNC MARKS (UI)
var SYNC_ICONS = {
  saving: '<svg viewBox="0 0 24 24" class="sm-spin"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="42 100"/></svg>',
  ok: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  wait: '<svg viewBox="0 0 24 24"><path d="M7 18h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.2 4.5 4.5 0 0 0 7 18z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M12 10v4M12 16.6v.1" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>'
};

/** State of one mark: 'saving' | 'wait' | 'ok' | '' (nothing to show). */
function markState(id) {
  var m = Sync.marks[id]; if (!m) return '';
  if (m.ok) { if (Date.now() - m.okAt < 2500) return 'ok'; delete Sync.marks[id]; return ''; }
  return Sync.failed[m.k] && !Sync.inflight[m.k] ? 'wait' : 'saving';
}

/** HTML for a sync mark next to an item. It keeps its state across re-renders. */
function syncMark(id) {
  var s = markState(id);
  return '<span class="sm' + (s ? ' sm-' + s : '') + '" data-sm="' + qa(id) + '"' + (s === 'wait' ? ' title="Saved on this phone, will sync when online"' : '') + '>' + (s ? SYNC_ICONS[s] : '') + '</span>';
}

/** Updates every sync mark and the top pill without re-rendering the page. */
function paintSync() {
  document.querySelectorAll('[data-sm]').forEach(function (el) {
    var s = markState(el.getAttribute('data-sm'));
    if (el.getAttribute('data-st') === s) return;
    el.setAttribute('data-st', s);
    el.className = 'sm' + (s ? ' sm-' + s : '');
    el.innerHTML = s ? SYNC_ICONS[s] : '';
    el.title = s === 'wait' ? 'Saved on this phone, will sync when online' : '';
  });
  var pill = document.getElementById('sync-ind'); if (!pill) return;
  var keys = Object.keys(Sync.pending), n = keys.length;
  var busy = keys.some(function (k) { return Sync.inflight[k] || !Sync.failed[k]; });
  var st = !n ? (Date.now() - Sync.okFlash < 2500 ? 'ok' : '') : busy ? 'saving' : 'wait';
  pill.className = 'sync-ind' + (st ? ' on sm-' + st : '');
  pill.innerHTML = st ? SYNC_ICONS[st] + '<span>' + (st === 'ok' ? 'Synced' : st === 'saving' ? 'Saving' : 'Offline · ' + n + ' waiting') + '</span>' : '';
  pill.title = st === 'wait' ? 'Saved on this phone. Tap to retry now.' : '';
}
