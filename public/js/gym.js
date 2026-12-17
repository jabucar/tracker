// GYM DATE HELPERS
/** Returns the Monday date (YYYY-MM-DD) of the week containing the given date.
 * Used as the bucket key for weekly gym weight history.
 *
 * @param {string} dateStr - YYYY-MM-DD date string
 * @returns {string} YYYY-MM-DD of the Monday of that week
 */
function getWeekMonday(dateStr) {
  var parts = String(dateStr).slice(0, 10).split('-');
  var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  var day = d.getDay();
  var diff = (day === 0 ? -6 : 1 - day);
  d.setDate(d.getDate() + diff);
  var y = d.getFullYear();
  var m = ('0' + (d.getMonth() + 1)).slice(-2);
  var dt = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + dt;
}

/** Returns the Monday date offset by a number of weeks from a given Monday.
 *
 * @param {string} mondayStr - YYYY-MM-DD (must be a Monday)
 * @param {number} offsetWeeks - weeks to offset (negative = past)
 * @returns {string} YYYY-MM-DD of the offset Monday
 */
function getOffsetWeek(mondayStr, offsetWeeks) {
  var parts = String(mondayStr).slice(0, 10).split('-');
  var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  d.setDate(d.getDate() + (offsetWeeks * 7));
  var y = d.getFullYear();
  var m = ('0' + (d.getMonth() + 1)).slice(-2);
  var dt = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + dt;
}

// GYM HISTORY MANAGEMENT
/** Ensures a weekly weight-history record exists for a given exercise key.
 * Creates an initial "last week" entry (currentW - 2.5kg) if no prior data exists,
 * and ensures the current week has an entry.
 *
 * @param {string} k - Exercise key (e.g. 'chest-press')
 * @param {number} currentW - Current weight in kg
 * @returns {object} weekMap mapping week-start-date → weight
 */
function ensureGymHistory(k, currentW) {
  if (!S.gymHistory) S.gymHistory = {};
  if (!S.gymHistory[k]) S.gymHistory[k] = [];
  var thisMon = getWeekMonday(today());
  var lastMon = getOffsetWeek(thisMon, -1);

  var weekMap = {};
  S.gymHistory[k].forEach(function(item) {
    var wk = item.week || getWeekMonday(item.date || today());
    weekMap[wk] = item.w;
  });

  // If no entry exists strictly before this week, initialize last week with currentW - 2.5
  var hasPrior = Object.keys(weekMap).some(function(wk) { return wk < thisMon; });
  if (!hasPrior) {
    var baseW = (currentW != null && !isNaN(currentW)) ? currentW : 0;
    weekMap[lastMon] = Math.max(0, Math.round((baseW - 2.5) * 2) / 2);
  }

  // Ensure this week has an entry
  if (weekMap[thisMon] == null && currentW != null && !isNaN(currentW)) {
    weekMap[thisMon] = currentW;
  }

  var updated = [];
  Object.keys(weekMap).sort().forEach(function(wk) {
    updated.push({ week: wk, date: wk, w: weekMap[wk] });
  });
  S.gymHistory[k] = updated;
  return weekMap;
}

/** Toggles deload mode and re-renders the gym tab. */
function toggleDeload(){
  S.deload = !S.deload;
  render();
}

// GYM WEIGHT ADJUSTMENT
/** Adjusts an exercise weight by a delta (±2.5kg steps), persisted to gym state
 * and weekly history. Updates the open exercise chart sheet if applicable.
 *
 * @param {string} k - Exercise key
 * @param {number} def - Default weight if none stored yet
 * @param {number} delta - Weight change in kg (positive or negative)
 */
async function adjW(k,def,delta){
  var cur = getGymWeight(k, (def != null ? def : 0));
  ensureGymHistory(k, cur);
  var nw = Math.max(0, Math.round((cur + delta) * 2) / 2);
  S.gym[k] = nw;

  var thisMon = getWeekMonday(today());
  var idx = S.gymHistory[k].findIndex(function(p){
    var wk = p.week || getWeekMonday(p.date || today());
    return wk === thisMon;
  });
  if (idx >= 0) {
    S.gymHistory[k][idx].w = nw;
    S.gymHistory[k][idx].week = thisMon;
    S.gymHistory[k][idx].date = thisMon;
  } else {
    S.gymHistory[k].push({ week: thisMon, date: thisMon, w: nw });
  }

  S.gymHistory[k].sort(function(a, b){
    var wa = a.week || getWeekMonday(a.date || today());
    var wb = b.week || getWeekMonday(b.date || today());
    return wa < wb ? -1 : (wa > wb ? 1 : 0);
  });

  saveGym('gym:' + k);
  render();
  if (S.sheet && S.sheet.mode === 'gym_chart' && S.sheet.k === k) {
    openExerciseChart(k);
  }
}

/** Sets a gym weight directly from user input (e.g. number field in chart sheet).
 * Validates the value, updates gym state and weekly history, then re-renders.
 *
 * @param {string|number} val - New weight value
 * @param {string} k - Exercise key
 */
async function setGymWeightDirect(val, k) {
  var nw = num(val);
  if (nw <= 0 && val !== '' && val !== '0') return;
  var cur = getGymWeight(k, 0);
  ensureGymHistory(k, cur);
  S.gym[k] = nw;

  var thisMon = getWeekMonday(today());
  var idx = S.gymHistory[k].findIndex(function(p){
    var wk = p.week || getWeekMonday(p.date || today());
    return wk === thisMon;
  });
  if (idx >= 0) {
    S.gymHistory[k][idx].w = nw;
    S.gymHistory[k][idx].week = thisMon;
    S.gymHistory[k][idx].date = thisMon;
  } else {
    S.gymHistory[k].push({ week: thisMon, date: thisMon, w: nw });
  }

  S.gymHistory[k].sort(function(a, b){
    var wa = a.week || getWeekMonday(a.date || today());
    var wb = b.week || getWeekMonday(b.date || today());
    return wa < wb ? -1 : (wa > wb ? 1 : 0);
  });

  saveGym('gym:' + k);
  render();
  if (S.sheet && S.sheet.mode === 'gym_chart' && S.sheet.k === k) {
    openExerciseChart(k);
  }
}

// GYM CHART SHEET
/** Opens the bottom-sheet chart for a single exercise, showing its weight
 * progression over the last several weeks. Includes +/- buttons and a
 * direct weight input for adjustment.
 *
 * @param {string} k - Exercise key
 * @param {string} name - Display name of the exercise
 * @param {number} currentW - Current weight in kg
 * @param {string} reps - Reps/sets string (e.g. '2 × 8-12')
 */
function openExerciseChart(k){
  var ex = gymFind(k);
  if (!ex) { closeSheet(); return; }
  var name = ex[0], reps = ex[1], currentW = getGymWeight(k, ex[2] != null ? ex[2] : 0);
  S.sheet = { mode: 'gym_chart', k: k };
  var weekMap = ensureGymHistory(k, currentW);

  var thisMon = getWeekMonday(today());
  var lastMon = getOffsetWeek(thisMon, -1);

  // Sync current week to currentW
  weekMap[thisMon] = currentW;

  // Filter weeks up to current week
  var recordedWeeks = Object.keys(weekMap).filter(function(wk){ return wk <= thisMon; }).sort();
  var earliestMon = recordedWeeks.length ? recordedWeeks[0] : lastMon;

  var dEarly = new Date(earliestMon + 'T12:00:00Z');
  var dThis = new Date(thisMon + 'T12:00:00Z');
  var diffW = Math.round((dThis - dEarly) / (7 * 24 * 3600 * 1000));
  var spanWeeks = Math.min(8, Math.max(2, diffW + 1));

  var points = [];
  var lastVal = weekMap[lastMon] != null ? weekMap[lastMon] : Math.max(0, currentW - 2.5);

  for (var wi = spanWeeks - 1; wi >= 0; wi--) {
    var wDate = getOffsetWeek(thisMon, -wi);
    var label = (wi === 0) ? 'This wk' : ((wi === 1) ? 'Last wk' : ('W-' + wi));
    var val = weekMap[wDate];
    if (val != null) {
      lastVal = val;
    } else {
      val = lastVal;
    }
    points.push({ label: label, week: wDate, w: val });
  }

  if (points.length) {
    points[points.length - 1].w = currentW;
  }

  var minW = 9999, maxW = 0;
  points.forEach(function(p){
    if (p.w < minW) minW = p.w;
    if (p.w > maxW) maxW = p.w;
  });
  if (minW === 9999) minW = 0;
  if (maxW === 0) maxW = 50;
  var rangeW = Math.max(5, maxW - minW);
  var padTop = 15, padBottom = 30, padLeft = 35, padRight = 20;
  var svgW = 320, svgH = 160;
  var plotW = svgW - padLeft - padRight;
  var plotH = svgH - padTop - padBottom;

  function getY(val) {
    return padTop + plotH * (1 - ((val - minW) / (rangeW * 1.25 || 1)));
  }

  var coords = points.map(function(p, i){
    var x = points.length === 1 ? (padLeft + plotW / 2) : (padLeft + (i / (points.length - 1)) * plotW);
    var y = getY(p.w);
    return { x: x, y: y, p: p };
  });

  var polyStr = coords.map(function(c){ return c.x.toFixed(1) + ',' + c.y.toFixed(1); }).join(' ');
  var dotsSvg = coords.map(function(c, i){
    var isLast = i === coords.length - 1;
    return '<g>' +
      '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="' + (isLast ? 6 : 4) + '" fill="' + (isLast ? 'var(--fg)' : 'var(--acc)') + '" stroke="var(--card)" stroke-width="2"/>' +
      '<text x="' + c.x.toFixed(1) + '" y="' + (c.y - 8).toFixed(1) + '" font-size="9" font-weight="700" fill="' + (isLast ? 'var(--fg)' : 'var(--acc)') + '" text-anchor="middle">' + c.p.w + '</text>' +
      '<text x="' + c.x.toFixed(1) + '" y="' + (svgH - 8) + '" font-size="9" fill="rgba(20,20,20,0.45)" text-anchor="middle">' + c.p.label + '</text>' +
    '</g>';
  }).join('');

  var svgHtml = '<svg viewBox="0 0 ' + svgW + ' ' + svgH + '" style="width:100%;height:auto;overflow:visible">' +
    '<line x1="' + padLeft + '" y1="' + (padTop + plotH) + '" x2="' + (svgW - padRight) + '" y2="' + (padTop + plotH) + '" stroke="var(--pill)" stroke-width="1"/>' +
    '<polyline fill="none" stroke="var(--acc)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="' + polyStr + '"/>' +
    dotsSvg +
  '</svg>';

  var sr = gymSplitReps(reps), kq = qa(k).replace(/'/g, '&#39;');
  var sheetHtml = '<div class="sheet" id="sh" style="max-height:85vh;overflow-y:auto">' +
    '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px">' +
      '<div>' +
        '<div id="gx-name" style="font-size:18px;font-weight:800;color:var(--fg);line-height:1.2">' + esc(name) + '</div>' +
        '<div id="gx-reps" style="font-size:12px;color:var(--mut);margin-top:2px">' + esc(reps) + '</div>' +
      '</div>' +
      '<button onclick="closeSheet()" style="background:var(--pill);border:0;color:var(--fg);border-radius:50%;width:28px;height:28px;font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center">✕</button>' +
    '</div>' +
    '<div class="gx-ed">' +
      '<div class="gx-row"><span>Weight</span><div class="gx-ctl">' +
        '<button onclick="adjW(\'' + kq + '\',' + currentW + ',-2.5)">−</button>' +
        '<input type="number" inputmode="decimal" id="gymWeightInput" value="' + currentW + '" step="0.5" min="0" onchange="setGymWeightDirect(this.value, \'' + kq + '\')">' +
        '<em>kg</em>' +
        '<button onclick="adjW(\'' + kq + '\',' + currentW + ',2.5)">+</button>' +
      '</div></div>' +
      '<div class="gx-row"><span>Sets</span><div class="gx-ctl">' +
        '<button onclick="gymSets(\'' + kq + '\',-1)">−</button>' +
        '<b id="gx-sets">' + sr.sets + '</b>' +
        '<button onclick="gymSets(\'' + kq + '\',1)">+</button>' +
      '</div></div>' +
      '<div class="gx-row"><span>Reps</span><div class="gx-ctl">' +
        '<button onclick="gymRepsStep(\'' + kq + '\',-1)">−</button>' +
        '<input type="text" id="gx-repin" value="' + qa(sr.reps) + '" placeholder="8-12" oninput="gymReps(\'' + kq + '\',this.value)">' +
        '<button onclick="gymRepsStep(\'' + kq + '\',1)">+</button>' +
      '</div></div>' +
      '<div class="gx-hint">Reps can be a number, a range like 8-12, or "failure".</div>' +
      '<div class="gx-row"><span>Name</span><input type="text" class="gx-namein" value="' + qa(name) + '" oninput="gymRename(\'' + kq + '\',this.value)"></div>' +
    '</div>' +
    '<div style="background:var(--card);border-radius:14px;padding:14px 12px;margin-bottom:16px">' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px">' +
        '<span style="font-size:11px;font-weight:700;color:var(--mut);text-transform:uppercase;letter-spacing:0.5px">Weight Progression (' + spanWeeks + ' wks)</span>' +
        '<span style="font-size:22px;font-weight:800;color:var(--acc);display:flex;align-items:center;gap:6px">' + syncMark('gym:' + k) + currentW + ' <small style="font-size:13px;font-weight:600;color:var(--fg)">kg</small></span>' +
      '</div>' +
      svgHtml +
    '</div>' +
    '<button class="btn" onclick="closeSheet()">Done</button>' +
    '<button class="gx-del" id="gx-del" onclick="gymRemove(\'' + kq + '\')">Remove from workout</button>' +
  '</div>';

  $('modal').innerHTML = '<div class="ov" onclick="if(event.target===this)closeSheet()">' + sheetHtml + '</div>';
}

// GYM PROGRESS HELPERS (v1.32, used by the Gym tab and the desktop dashboard)
/** Weight change (kg) for an exercise compared with `weeks` weeks ago (or its first record). null if no history. */
function gymChange(k, cur, weeks) {
  var h = (S.gymHistory && S.gymHistory[k]) || [];
  if (!h.length) return null;
  var cutoff = getOffsetWeek(getWeekMonday(today()), -weeks), base = null;
  h.forEach(function(p) { var wk = p.week || getWeekMonday(p.date || today()); if (wk <= cutoff) base = p.w; });
  if (base == null) base = h[0].w;
  var d = Math.round((cur - base) * 2) / 2;
  return d;
}
/** Weekly weights for the last `n` weeks (carried forward between records), ending with the current weight. */
function gymSeries(k, cur, n) {
  var h = (S.gymHistory && S.gymHistory[k]) || [];
  if (!h.length) return [];
  var map = {}; h.forEach(function(p) { map[p.week || getWeekMonday(p.date || today())] = p.w; });
  var thisMon = getWeekMonday(today()), out = [], last = null;
  Object.keys(map).sort().forEach(function(wk) { if (wk < getOffsetWeek(thisMon, -(n - 1))) last = map[wk]; });
  for (var i = n - 1; i >= 0; i--) {
    var wk = getOffsetWeek(thisMon, -i);
    if (map[wk] != null) last = map[wk];
    if (last != null) out.push(last);
  }
  if (out.length) out[out.length - 1] = cur;
  return out;
}
/** "+5 kg / 4 wk" label coloured green (up) or orange (down). */
function gymChangeHtml(ch) {
  if (!ch) return '';
  return '<span style="color:' + (ch > 0 ? 'var(--acc)' : 'var(--warn)') + ';font-weight:700">' + (ch > 0 ? '+' : '−') + Math.abs(ch) + ' kg in 4 wk</span>';
}

/* =====================================================================
 * WORKOUT EDITING, REARRANGING AND LOGGING (v1.33)
 * ---------------------------------------------------------------------
 * The workout plan (GYM) is saved with the gym data: { w, h, plan, log }.
 *   plan → [[name, 'sets × reps', default kg, key], …] in the order shown
 *   log  → { 'YYYY-MM-DD': { t: ms } } days with a logged workout
 * Tap an exercise → sheet with chart, weight, sets, reps, name, remove.
 * "Rearrange" → the weight steppers turn into grab handles (≡). Drag a handle
 * to move an exercise; the rest of the row still scrolls the page.
 * "Log workout" (bottom of the Gym tab / top of the desktop Gym card) adds
 * the workout to that day. Only logged days count gym calories (from
 * GYM_LOG_START) and get the blue outline in the calendar and week strip.
 * Phone and desktop layouts both use these functions.
 * ===================================================================== */

/** Saves weights, history, plan and log together (one storage key). */
function saveGym(mark) {
  return save('gym', { w: S.gym, h: S.gymHistory, plan: GYM, log: S.gymLog || {}, x: S.extraBurn || {} }, mark);
}
var gymSaveT = null;
/** Saves after typing pauses (name / reps fields). */
function saveGymSoon(mark) {
  clearTimeout(gymSaveT);
  gymSaveT = setTimeout(function () { saveGym(mark); if (!S.sheet || S.sheet.mode === 'gym_chart') render(); }, 500);
}
function gymIndex(k) { for (var i = 0; i < GYM.length; i++) if (exKey(GYM[i]) === k) return i; return -1; }
function gymFind(k) { var i = gymIndex(k); return i < 0 ? null : GYM[i]; }
function gymSetCount() { return GYM.reduce(function (a, e) { return a + (parseInt(e[1], 10) || 0); }, 0); }

/** '2 × 8-12' → { sets: 2, reps: '8-12' } */
function gymSplitReps(str) {
  var m = String(str || '').match(/^\s*(\d+)\s*[×xX*]\s*(.*)$/);
  return m ? { sets: parseInt(m[1], 10), reps: m[2].trim() } : { sets: 1, reps: String(str || '').trim() };
}
function gymJoinReps(sets, reps) { return sets + ' × ' + (reps || '?'); }
function gymSetReps(k, sets, reps) {
  var e = gymFind(k); if (!e) return;
  e[1] = gymJoinReps(sets, reps);
  var el = $('gx-reps'); if (el) el.textContent = e[1];
  var se = $('gx-sets'); if (se) se.textContent = sets;
}
/** Sets stepper (1–10). */
function gymSets(k, d) {
  var e = gymFind(k); if (!e) return;
  var sr = gymSplitReps(e[1]), n = Math.max(1, Math.min(10, sr.sets + d));
  gymSetReps(k, n, sr.reps); saveGym('gym:' + k); render();
}
/** Reps typed in the field (number, range or 'failure'). */
function gymReps(k, val) {
  var e = gymFind(k); if (!e) return;
  gymSetReps(k, gymSplitReps(e[1]).sets, String(val).trim().slice(0, 20)); saveGymSoon('gym:' + k);
}
/** Reps −/+ : 8 → 9, 8-12 → 9-13. Words (failure) switch to a number. */
function gymRepsStep(k, d) {
  var e = gymFind(k); if (!e) return;
  var sr = gymSplitReps(e[1]), r = sr.reps, m = r.match(/^(\d+)\s*-\s*(\d+)$/), nr;
  if (m) nr = Math.max(1, +m[1] + d) + '-' + Math.max(1, +m[2] + d);
  else if (/^\d+$/.test(r)) nr = String(Math.max(1, +r + d));
  else nr = d > 0 ? '8' : '6';
  gymSetReps(k, sr.sets, nr);
  var inp = $('gx-repin'); if (inp) inp.value = nr;
  saveGym('gym:' + k); render();
}
function gymRename(k, val) {
  var e = gymFind(k), v = String(val).trim().slice(0, 40); if (!e || !v) return;
  e[0] = v; var el = $('gx-name'); if (el) el.textContent = v;
  saveGymSoon('gym:' + k);
}
/** Remove needs two taps (no pop-up dialogs in this app). Weights stay saved under the key. */
function gymRemove(k) {
  var b = $('gx-del');
  if (b && !b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Tap again to remove'; setTimeout(function () { if (b) { b.classList.remove('arm'); b.textContent = 'Remove from workout'; } }, 3000); return; }
  var i = gymIndex(k); if (i < 0) return;
  GYM.splice(i, 1); saveGym(); closeSheet(); render();
}

/** Sheet to add a new exercise at the end of the workout. */
function openGymAdd() {
  S.sheet = { mode: 'gym_add' };
  var h = '<div class="sheet" id="sh">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px"><div style="font-size:18px;font-weight:800">Add exercise</div>' +
    '<button onclick="closeSheet()" style="background:var(--pill);border:0;color:var(--fg);border-radius:50%;width:28px;height:28px;font-size:14px;cursor:pointer">✕</button></div>' +
    '<div class="gx-ed">' +
      '<div class="gx-row"><span>Name</span><input type="text" class="gx-namein" id="ga-n" placeholder="e.g. Cable row" onkeydown="if(event.key===\'Enter\')gymAddSave()"></div>' +
      '<div class="gx-row"><span>Sets</span><div class="gx-ctl"><button onclick="gaStep(\'ga-s\',-1)">−</button><b id="ga-s">2</b><button onclick="gaStep(\'ga-s\',1)">+</button></div></div>' +
      '<div class="gx-row"><span>Reps</span><div class="gx-ctl"><input type="text" id="ga-r" value="8-12"></div></div>' +
      '<div class="gx-row"><span>Weight</span><div class="gx-ctl"><input type="number" inputmode="decimal" id="ga-w" value="" placeholder="0" step="0.5" min="0"><em>kg</em></div></div>' +
      '<div class="gx-hint">Leave the weight empty for body-weight exercises.</div>' +
    '</div>' +
    '<button class="btn" onclick="gymAddSave()">Add to workout</button></div>';
  $('modal').innerHTML = '<div class="ov" onclick="if(event.target===this)closeSheet()">' + h + '</div>';
  setTimeout(function () { var n = $('ga-n'); if (n) n.focus(); }, 300);
}
function gaStep(id, d) { var el = $(id); el.textContent = Math.max(1, Math.min(10, (parseInt(el.textContent, 10) || 1) + d)); }
function gymAddSave() {
  var name = ($('ga-n').value || '').trim().slice(0, 40);
  if (!name) { $('ga-n').focus(); $('ga-n').classList.add('bad'); return; }
  var sets = parseInt($('ga-s').textContent, 10) || 1, reps = ($('ga-r').value || '').trim() || '8-12', w = num($('ga-w').value);
  var k = gkey(name); if (!k || gymIndex(k) >= 0) k = (k || 'ex') + '-' + uid();
  GYM.push([name, gymJoinReps(sets, reps.slice(0, 20)), w, k]);
  if (w > 0 && S.gym[k] == null) { S.gym[k] = w; ensureGymHistory(k, w); }
  saveGym('gym:' + k); closeSheet(); render();
}

/* ---------- Rearrange mode ---------- */
function toggleGymReorder() { S.gymReorder = !S.gymReorder; render(); }
var GRIP_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="5" y1="8" x2="19" y2="8"/><line x1="5" y1="12" x2="19" y2="12"/><line x1="5" y1="16" x2="19" y2="16"/></svg>';
/** The grab handle shown instead of the weight stepper in rearrange mode. */
function gymHandleHtml(i) { return '<div class="ghandle" onpointerdown="gymDragStart(event,' + i + ')" aria-label="Drag to reorder">' + GRIP_SVG + '</div>'; }

var gDrag = null;
function gymDragStart(ev, i) {
  if (gDrag || (ev.button != null && ev.button > 0)) return;
  ev.preventDefault();
  var hd = ev.currentTarget, row = hd.closest('.gex'), list = row.parentNode;
  var rows = [].slice.call(list.querySelectorAll('.gex[data-i]'));
  var sc = row.closest('.dk-gym');
  gDrag = { i: i, to: i, hd: hd, row: row, list: list, rows: rows, sc: sc,
    tops: rows.map(function (r) { return r.offsetTop; }), hs: rows.map(function (r) { return r.offsetHeight; }),
    y0: ev.clientY, y: ev.clientY, s0: sc ? sc.scrollTop : window.scrollY, raf: 0 };
  try { hd.setPointerCapture(ev.pointerId); } catch (e) { }
  row.classList.add('drag'); list.classList.add('dragging');
  if (navigator.vibrate) navigator.vibrate(12);
  hd.addEventListener('pointermove', gymDragMove);
  hd.addEventListener('pointerup', gymDragEnd);
  hd.addEventListener('pointercancel', gymDragEnd);
  gDrag.raf = requestAnimationFrame(gymDragTick);
}
function gymDragMove(ev) { if (gDrag) { gDrag.y = ev.clientY; gymDragPaint(); } }
/** Scrolls while a row is held near the top or bottom edge. */
function gymDragTick() {
  if (!gDrag) return;
  var y = gDrag.y, v = 0, top, bot;
  if (gDrag.sc) { var r = gDrag.sc.getBoundingClientRect(); top = r.top; bot = r.bottom; }
  else { top = 60; bot = window.innerHeight - 100; }
  if (y < top + 50) v = -Math.min(14, (top + 50 - y) / 4);
  else if (y > bot - 50) v = Math.min(14, (y - (bot - 50)) / 4);
  if (v) { if (gDrag.sc) gDrag.sc.scrollTop += v; else window.scrollBy(0, v); gymDragPaint(); }
  gDrag.raf = requestAnimationFrame(gymDragTick);
}
function gymDragPaint() {
  var g = gDrag, scroll = g.sc ? g.sc.scrollTop : window.scrollY;
  var dy = g.y - g.y0 + (scroll - g.s0), i = g.i, n = g.rows.length;
  var minDy = g.tops[0] - g.tops[i], maxDy = g.tops[n - 1] + g.hs[n - 1] - g.tops[i] - g.hs[i];
  dy = Math.max(minDy, Math.min(maxDy, dy));
  var mid = g.tops[i] + g.hs[i] / 2 + dy, to = i;
  for (var j = 0; j < n; j++) {
    if (j === i) continue;
    var mj = g.tops[j] + g.hs[j] / 2, shift = 0;
    if (j < i && mid < mj) { shift = g.hs[i]; to = Math.min(to, j); }
    if (j > i && mid > mj) { shift = -g.hs[i]; to = Math.max(to, j); }
    g.rows[j].style.transform = shift ? 'translateY(' + shift + 'px)' : '';
  }
  g.to = to;
  g.row.style.transform = 'translateY(' + dy + 'px)';
}
function gymDragEnd() {
  var g = gDrag; if (!g) return;
  gDrag = null; cancelAnimationFrame(g.raf);
  g.hd.removeEventListener('pointermove', gymDragMove);
  g.hd.removeEventListener('pointerup', gymDragEnd);
  g.hd.removeEventListener('pointercancel', gymDragEnd);
  if (g.to !== g.i) {
    var it = GYM.splice(g.i, 1)[0]; GYM.splice(g.to, 0, it);
    if (navigator.vibrate) navigator.vibrate(8);
    saveGym('gymorder');
  }
  render();
}

/* ---------- Log workout ---------- */
function gymTime(t) { return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ }); }
/** Logged workouts this week (Mon–Sun). */
function gymWeekCount() { var mon = getWeekMonday(today()), n = 0; for (var i = 0; i < 7; i++) if (S.gymLog && S.gymLog[pfAddDays(mon, i)]) n++; return n; }
/** All workouts ever logged (v1.37: shown on the Gym tab instead of this week's count). */
function gymTotalCount() { return Object.keys(S.gymLog || {}).filter(function (d) { return S.gymLog[d]; }).length; }
/** The log card: says if today is a workout or rest day and holds the Log button. */
function gymLogHtml() {
  var td = today(), sched = isScheduledWorkout(td), lg = S.gymLog && S.gymLog[td], wk = gymTotalCount();
  var day = '<div class="glog-day' + (sched ? ' on' : '') + '"><b>' + (sched ? 'Workout day' : 'Rest day') + '</b><span>' +
    (lg ? 'Logged at ' + gymTime(lg.t) + ' · ~' + getGymBurnForDate(td) + ' kcal added to Burned' :
      sched ? 'Log it when you\'re done (~' + gymEstimateKcal() + ' kcal)' : 'Next workout tomorrow. Went anyway? You can still log it.') + '</span></div>';
  var btn = lg ?
    '<div class="glog-done"><span class="glog-ck">' + GLOG_CHECK + '</span>Workout logged' + syncMark('gymlog') + '</div><button class="glog-undo" onclick="gymUnlog()">Undo</button>' :
    '<button class="glog-btn' + (sched ? '' : ' rest') + '" onclick="gymLogToday(this)"><span class="glog-fill"></span><span class="glog-lbl">' + GLOG_ICON + 'Log workout</span></button>';
  return '<div class="glog' + (lg ? ' is-done' : '') + '">' + day + btn +
    '<div class="glog-wk">' + wk + ' workout' + (wk === 1 ? '' : 's') + ' logged in total</div></div>';
}
var GLOG_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m6.5 6.5 11 11"/><path d="m21 21-1-1"/><path d="m3 3 1 1"/><path d="m18 22 4-4"/><path d="m2 6 4-4"/><path d="m3 10 7-7"/><path d="m14 21 7-7"/></svg>';
var GLOG_CHECK = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** Logs today's workout with a little celebration (fill, check, burst, haptic). */
function gymLogToday(btn) {
  var td = today();
  if (!S.gymLog) S.gymLog = {};
  if (S.gymLog[td] || (btn && btn.classList.contains('go'))) return;
  S.gymLog[td] = { t: Date.now(), kcal: gymEstimateKcal() };
  saveGym('gymlog');
  if (navigator.vibrate) navigator.vibrate([18, 60, 30]);
  if (!btn) { render(); return; }
  btn.classList.add('go');
  btn.querySelector('.glog-lbl').innerHTML = '<span class="glog-ck">' + GLOG_CHECK + '</span>Nice work!';
  var cols = ['var(--acc)', 'var(--c)', 'var(--p)', 'var(--f)', 'var(--mut)'];
  for (var i = 0; i < 18; i++) {
    var p = document.createElement('i'), a = (i / 18) * Math.PI * 2 + Math.random() * 0.3, d = 60 + Math.random() * 70;
    p.className = 'glog-p';
    p.style.background = cols[i % cols.length];
    p.style.setProperty('--x', Math.cos(a) * d + 'px'); p.style.setProperty('--y', Math.sin(a) * d * 0.6 + 'px');
    btn.appendChild(p);
  }
  setTimeout(function () { if (!S.sheet || S.sheet === 'profile') render(); }, 1300);
}
function gymUnlog() {
  if (!S.gymLog) return;
  delete S.gymLog[today()]; saveGym('gymlog'); render();
}

/* ---------- Phone Gym tab ---------- */
function gymTabHtml() {
  var td = today(), sched = isScheduledWorkout(td), lg = S.gymLog && S.gymLog[td];
  var deloadActive = !!S.deload, ro = !!S.gymReorder, h;
  h = '<h1 style="margin-top:14px">Gym</h1>';
  h += '<div class="gym-top"><div class="gym-today' + (sched || lg ? ' on' : '') + '"><b>' + (sched ? 'Workout day' : 'Rest day') + '</b><span>' + (lg ? 'Logged ✓' : sched ? 'Not logged yet' : 'Next workout tomorrow') + '</span></div>' +
    '<button class="gym-dl' + (deloadActive ? ' on' : '') + '" onclick="toggleDeload()">Deload ' + (deloadActive ? 'ON · −30%' : 'off') + '</button></div>';
  h += '<div class="gday open' + (ro ? ' reorder' : '') + '" style="margin-bottom:18px">';
  h += '<div class="hd" style="cursor:default"><div class="dn"><b style="font-size:17px">' + esc(GYM_PLAN_NAME) + '</b><span style="font-size:12px;color:var(--mut);margin-top:3px;display:block">' +
    (ro ? 'Hold ≡ and drag to change the order' : GYM.length + ' exercises · ' + gymSetCount() + ' working sets · tap one to edit') + '</span></div>' +
    '<button class="gro-btn' + (ro ? ' on' : '') + '" onclick="toggleGymReorder()">' + (ro ? 'Done' : GRIP_SVG.replace(/20/g, '15') + 'Rearrange') + '</button></div>';
  h += '<div class="bd" style="display:block"><div class="glist">';
  h += GYM.map(function (e, i) {
    var k = exKey(e), w = getGymWeight(k, e[2]), ch = gymChange(k, w, 4);
    if (deloadActive) w = Math.round(w * 0.7);
    var stp;
    if (ro) stp = gymHandleHtml(i);
    else {
      stp = (w == null || w === 0) ? '<button onclick="event.stopPropagation();adjW(\'' + k + '\',' + (e[2] || 0) + ',2.5)" style="padding:0 8px;width:auto;border-radius:8px;font-size:12px;font-weight:700">BW</button>' :
        '<button onclick="event.stopPropagation();adjW(\'' + k + '\',' + (e[2] || 0) + ',-2.5)">−</button><div class="w">' + w + '<small>kg</small></div><button onclick="event.stopPropagation();adjW(\'' + k + '\',' + (e[2] || 0) + ',2.5)">+</button>';
      if (k === 'v-ups' && (w == null || w === 0)) stp = '<div class="w" style="opacity:.65;font-size:13px;margin:0 4px">BW</div>';
      stp = syncMark('gym:' + k) + stp;
    }
    return '<div class="gex" data-i="' + i + '"' + (ro ? '' : ' onclick="openExerciseChart(\'' + k + '\')" style="cursor:pointer"') + '>' +
      '<div class="t">' + (ro ? '<i class="gnum">' + (i + 1) + '</i>' : '') + '<b>' + esc(e[0]) + (ro ? '' : ' <svg style="display:inline-block;vertical-align:middle;margin-left:3px;opacity:0.45" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>') + '</b><span>' + esc(e[1]) + (ch && !ro ? ' · ' + gymChangeHtml(ch) : '') + '</span></div>' +
      '<div class="stp">' + stp + '</div>' +
    '</div>';
  }).join('');
  h += '</div>' + (ro ? '' : '<button class="gadd" onclick="openGymAdd()">+ Add exercise</button>') + '</div></div>';
  h += gymLogHtml();
  return h;
}
