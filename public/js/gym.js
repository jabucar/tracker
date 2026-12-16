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

  await save('gym', { w: S.gym, h: S.gymHistory }, 'gym:' + k);
  render();
  if (S.sheet && S.sheet.mode === 'gym_chart' && S.sheet.k === k) {
    openExerciseChart(k, S.sheet.name, nw, S.sheet.reps);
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

  await save('gym', { w: S.gym, h: S.gymHistory }, 'gym:' + k);
  render();
  if (S.sheet && S.sheet.mode === 'gym_chart' && S.sheet.k === k) {
    openExerciseChart(k, S.sheet.name, nw, S.sheet.reps);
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
function openExerciseChart(k, name, currentW, reps){
  S.sheet = { mode: 'gym_chart', k: k, name: name, reps: reps };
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
      '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="' + (isLast ? 6 : 4) + '" fill="' + (isLast ? '#ffffff' : 'var(--acc)') + '" stroke="#000000" stroke-width="2"/>' +
      '<text x="' + c.x.toFixed(1) + '" y="' + (c.y - 8).toFixed(1) + '" font-size="9" font-weight="700" fill="' + (isLast ? '#ffffff' : 'var(--acc)') + '" text-anchor="middle">' + c.p.w + '</text>' +
      '<text x="' + c.x.toFixed(1) + '" y="' + (svgH - 8) + '" font-size="9" fill="rgba(255,255,255,0.45)" text-anchor="middle">' + c.p.label + '</text>' +
    '</g>';
  }).join('');

  var svgHtml = '<svg viewBox="0 0 ' + svgW + ' ' + svgH + '" style="width:100%;height:auto;overflow:visible">' +
    '<line x1="' + padLeft + '" y1="' + (padTop + plotH) + '" x2="' + (svgW - padRight) + '" y2="' + (padTop + plotH) + '" stroke="#2c2c2e" stroke-width="1"/>' +
    '<polyline fill="none" stroke="var(--acc)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="' + polyStr + '"/>' +
    dotsSvg +
  '</svg>';

  var sheetHtml = '<div class="sheet" id="sh" style="max-height:85vh;overflow-y:auto">' +
    '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px">' +
      '<div>' +
        '<div style="font-size:18px;font-weight:800;color:#ffffff;line-height:1.2">' + esc(name) + '</div>' +
        '<div style="font-size:12px;color:var(--mut);margin-top:2px">' + esc(reps) + '</div>' +
      '</div>' +
      '<button onclick="closeSheet()" style="background:#2c2c2e;border:0;color:#fff;border-radius:50%;width:28px;height:28px;font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center">✕</button>' +
    '</div>' +
    '<div style="background:#1c1c1e;border-radius:14px;padding:14px 12px;margin-bottom:16px">' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px">' +
        '<span style="font-size:11px;font-weight:700;color:var(--mut);text-transform:uppercase;letter-spacing:0.5px">Weight Progression (' + spanWeeks + ' wks)</span>' +
        '<span style="font-size:22px;font-weight:800;color:var(--acc);display:flex;align-items:center;gap:6px">' + syncMark('gym:' + k) + currentW + ' <small style="font-size:13px;font-weight:600;color:#ffffff">kg</small></span>' +
      '</div>' +
      svgHtml +
    '</div>' +
    '<div style="display:flex;align-items:center;justify-content:space-between;background:#1c1c1e;border-radius:12px;padding:10px 14px;margin-bottom:14px">' +
      '<span style="font-size:13px;font-weight:600;color:#ffffff">Adjust weight:</span>' +
      '<div style="display:flex;align-items:center;gap:10px">' +
        '<button onclick="adjW(\'' + k + '\',' + currentW + ',-2.5)" style="background:#2c2c2e;border:1px solid var(--line);color:#fff;width:34px;height:34px;border-radius:10px;font-size:18px;font-weight:700;cursor:pointer">−</button>' +
        '<input type="number" id="gymWeightInput" value="' + currentW + '" step="0.5" min="0" style="width:70px;height:34px;border:1px solid var(--line);background:#1c1c1e;color:#fff;border-radius:10px;font-size:16px;font-weight:700;text-align:center;padding:0 8px" onchange="setGymWeightDirect(this.value, \'' + k + '\')">' +
        '<span style="font-size:14px;color:var(--mut);font-weight:600">kg</span>' +
        '<button onclick="adjW(\'' + k + '\',' + currentW + ',2.5)" style="background:#2c2c2e;border:1px solid var(--line);color:#fff;width:34px;height:34px;border-radius:10px;font-size:18px;font-weight:700;cursor:pointer">+</button>' +
      '</div>' +
    '</div>' +
    '<button class="btn" onclick="closeSheet()">Done</button>' +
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
  return '<span style="color:' + (ch > 0 ? 'var(--acc)' : '#ff9f0a') + ';font-weight:700">' + (ch > 0 ? '+' : '−') + Math.abs(ch) + ' kg in 4 wk</span>';
}
