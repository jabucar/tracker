/**
 * MACRO TRACKER - CORE LOGIC
 * -------------------------
 * This is a vanilla JavaScript Single Page Application (SPA).
 * It uses a central state object 'S' and a 'render()' function to update the DOM.
 *
 * ARCHITECTURE:
 * - State Management: All application state is stored in the global 'S' object.
 * - Storage: Dual-layer storage using localStorage (instant) and GitHub Gists (sync).
 * - UI: Apple Human Interface Guidelines (HIG) dark theme using CSS variables and SVG.
 * - Routing: Simple tab-based navigation ('today', 'cal', 'gym').
 *
 * FILES (plain scripts loaded in this order by macros.html; they share globals,
 * so the inline onclick="…" handlers keep working):
 *   core.js     config, state S, gym plan, small helpers
 *   sync.js     storage, upload queue, loading, sync marks
 *   render.js   Today screen + main render()
 *   gym.js      Gym tab, weight changes, exercise chart
 *   sheets.js   tabs, add-meal sheet, AI scan, goals editor
 *   calendar.js calendar chart and stats
 *   auth.js     AI scan client, passcode and trusted devices
 *   profile.js  profile page, weight log, TDEE and calorie plan
 *   main.js     start-up, timers, app updates, service worker (/sw.js)
 * Styles are in /css/app.css.
 */

// CONFIGURATION & CONSTANTS
var GOAL = { c: 2000, p: 100, cb: 275, f: 56 }; // Default daily targets
var TZ = 'Europe/Zagreb'; // Timezone for date calculations
// Gym burn (v1.34). Estimated from the logged plan and current body weight:
//   kcal = (MET − 1) × body weight (kg) × hours
// MET 4.0 = weight training, several exercises, normal effort (Compendium of Physical
// Activities: 3.5 light … 6.0 vigorous). We subtract 1 MET because resting burn is
// already part of BMR/TDEE. Duration = warm-up + ~2¼ min per working set (set + rest).
var GYM_MET = 4.0;
var GYM_WARMUP_MIN = 8;
var GYM_MIN_PER_SET = 2.25;
var GYM_DEFAULT_KG = 71; // used only until a weigh-in is logged

/** Returns current date in YYYY-MM-DD format based on local timezone */
function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }

// CENTRAL APPLICATION STATE
var S = {
  pw: {},            // Persistent widths/offsets for animations
  sample: null,      // AI Sample instance for scanning
  lim: null,         // Scanner limits (e.g. image support)
  pre: null,         // Pre-filled form data for editing
  scan: {            // AI Scanner state
    blob: null, url: '', txt: '', busy: false, res: null, err: '', ctl: null
  },
  tab: 'today',      // Current active tab
  view: today(),     // Date currently being viewed
  cal: today().slice(0, 7), // Month currently shown in calendar (YYYY-MM)
  months: {},        // Cached meal data by month
  meals: [],         // Saved meals for quick entry
  goals: GOAL,       // User goals
  sheet: null,       // Current open modal sheet state
  db: null,          // Database handle (reserved)
  uid: null,         // User ID (reserved)
  gym: {},           // Current gym weights by exercise key
  gymOpen: {},       // Accordion state in Gym tab
  gymHistory: {},    // Weight history for charts
  gymLog: {},        // Logged workouts by date: { 'YYYY-MM-DD': { t: time logged, kcal: burn at log time } }
  extraBurn: {},     // Manually added burned calories: { 'YYYY-MM-DD': [{ n: name, c: kcal, t: time }] }
  gymReorder: false, // Gym tab: rearrange mode on/off
  includeBurned: (function() {
    // v1.34: the goal is for food only, so the calendar starts in Food mode (new key resets the old default)
    try { return localStorage.getItem('cal_include_burned2') === '1' }
    catch(e) { return false }
  })(),
  ringsMerged: (function() {
    try { return localStorage.getItem('rings_merged') === '1' }
    catch(e) { return false }
  })(),
  passcode: ''       // Current passcode input buffer
};
// GYM DATA & HELPERS
var GYM_ALIASES = {
  'sagital-plane-pulldown': ['lat-pulldown', 'close-grip-row-one-arm-'],
  'sagittal-plane-pulldown': ['lat-pulldown', 'close-grip-row-one-arm-'],
  'calf-raise': ['calf-raise-leg-press-'],
  'hamstring-curl': ['leg-curl'],
  'inclined-bench-press': ['incline-bench-press'],
  'incline-bench-press': ['inclined-bench-press'],
  'v-ups': ['twisted-leg-raises'],
  'rear-delt': ['reverse-pec-deck-one-arm-'],
  'single-arm-lat-pulldown': ['pull-ups', 'lat-pulldown'],
  'supinations': ['supination'],
  'suspination': ['supinations', 'supination'],
  'single-arm-sagital-plane-pulldown': ['sagital-plane-pulldown', 'sagittal-plane-pulldown'],
  'kelso-shrug': ['kelson-shrug'],
  'rear-delt-cable-fly': ['rear-delt', 'reverse-pec-deck-one-arm-']
};

/** Copies saved weight + chart history from an old exercise key (alias) to the new key,
 * so renamed exercises keep their data. Runs in memory after loading; it is saved with
 * the next weight change. */
function migrateGymAliases() {
  if (!S.gym) S.gym = {};
  if (!S.gymHistory) S.gymHistory = {};
  GYM.forEach(function(e) {
    var k = exKey(e);
    if (S.gym[k] != null) return;
    var aliases = GYM_ALIASES[k] || [];
    for (var i = 0; i < aliases.length; i++) {
      var ak = aliases[i];
      if (S.gym[ak] != null) {
        S.gym[k] = S.gym[ak];
        if (S.gymHistory[ak] && !S.gymHistory[k]) S.gymHistory[k] = JSON.parse(JSON.stringify(S.gymHistory[ak]));
        break;
      }
    }
  });
}

/** Get weight for an exercise, checking aliases if not found */
function getGymWeight(k, defVal) {
  if (S.gym && S.gym[k] != null) return S.gym[k];
  var aliases = GYM_ALIASES[k] || [];
  for (var i = 0; i < aliases.length; i++) {
    var ak = aliases[i];
    if (S.gym && S.gym[ak] != null) return S.gym[ak];
  }
  return defVal;
}

// Exercise list: [Name, Sets × Reps, Default Weight (kg)]
// Plan: FBEOD (leđa i biceps bias). Saved weights (S.gym) always win over these defaults;
// defaults for new exercises (Shoulder press, Single arm triceps extension, Reverse curls) are estimates.
var GYM_PLAN_NAME = 'FBEOD (leđa i biceps bias)';
var GYM_DEFAULT = [
  ['Single arm lat pulldown', '2 × 8', 25],
  ['Recline curl', '2 × 6', 12],
  ['Single arm sagital plane pulldown', '2 × 8', 60],
  ['Preacher curl', '1 × 8', 30],
  ['Chest press', '2 × 8-12', 70],
  ['Leg extension', '1 × 8', 55],
  ['Lower back', '1 × 16', 50],
  ['Inclined bench press', '1 × 8', 55],
  ['Adductor', '1 × 10', 32.5],
  ['Hamstring curl', '1 × 8', 57.5],
  ['Lateral raise', '2 × 6-8', 17.5],
  ['Kelso shrug', '1 × failure', 70],
  ['V-ups', '2 × 15', 0],
  ['Dips', '2 × failure', 0],
  ['Leg press', '1 × 8', 100],
  ['Rear delt cable fly', '1 × 10', 15],
  ['Shoulder press', '1 × 8', 40],
  ['Single arm triceps extension', '1 × 10', 15],
  ['Calf raise', '1 × failure', 110],
  ['Suspination', '2 × 12', 15],
  ['Reverse curls', '2 × 10-12', 25],
  ['Meow meow curls', '2 × failure', 60]
];
// The plan the app uses. v1.33: it can be edited in the app (rename, sets × reps, add,
// remove, reorder) and is saved with the gym data as `plan` (see sync.js applyData).
// Each entry: [Name, Sets × Reps, Default Weight, key]. The key (4th item) stays the same
// when the exercise is renamed, so its weight and chart history are kept.
var GYM = gymDefaultPlan();
function gymDefaultPlan() { return GYM_DEFAULT.map(function(e) { return [e[0], e[1], e[2], gkey(e[0])]; }); }
/** Storage key of an exercise (weights and history are saved under it). */
function exKey(e) { return e[3] || gkey(e[0]); }
// From this date the gym burn is only counted on days with a logged workout
// (before it, the every-other-day schedule is used, as in older versions).
var GYM_LOG_START = '2026-12-16';

// UTILITY FUNCTIONS
/** Creates a URL-friendly key from a string */
function gkey(name) { return name.toLowerCase().replace(/[^a-z0-9]+/g, '-') }
/** Short alias for getElementById */
function $(id) { return document.getElementById(id) }
/** HTML-escapes a string for safe rendering */
function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML }
/** Parses a string to number, handles commas, returns 0 if invalid */
function num(v) { v = parseFloat(String(v).replace(',', '.')); return isFinite(v) && v > 0 ? Math.round(v * 10) / 10 : 0 }
/** Generates a unique ID */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }

/** Calculates total macros for a list of entries */
function tot(list) {
  return list.reduce(function(a, e) {
    a.c += (e.c || 0); a.p += (e.p || 0); a.cb += (e.cb || 0); a.f += (e.f || 0);
    return a;
  }, { c: 0, p: 0, cb: 0, f: 0 });
}

/** Round to nearest integer */
function r(n) { return Math.round(n) }
