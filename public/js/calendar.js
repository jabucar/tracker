/* =====================================================================
 * CALENDAR TAB (v1.42 rework)
 * ---------------------------------------------------------------------
 * Shared by the phone Calendar tab and the desktop dashboard:
 *   calDay(ds, mode)     one day: food, burned, net, status vs goal
 *   calGridHtml(pick)    month grid; every day shows its kcal and a colour
 *                        (under / within 10% / over the goal)
 *   calLegendHtml()      what the colours, rings and dots mean
 *   calMonthSumHtml()    avg per day, days on goal, days logged, workouts
 * Phone only:
 *   calTrendHtml()       Week / Month bar chart with its own ‹ › navigation and
 *                        a summary row (avg per day, days on goal, balance)
 *
 * How the numbers are counted (same rules as the desktop dashboard):
 *   - A day counts as "logged" when it has at least one food entry. A day with
 *     only steps or a workout is not logged, so it never pulls the average down.
 *   - Averages and the balance use finished days only. Today is drawn (lighter,
 *     "so far") but counts once it ends.
 *   - "On goal" = within ±10% of the daily calorie goal.
 *   - Net mode: food eaten minus calories burned (steps + gym + added).
 *
 * v1.41 and older bugs fixed here:
 *   - The week line dropped to 0 on every day with nothing logged.
 *   - The week always showed the current week and read last month's days from a
 *     month that was often not loaded (weeks across two months showed 0).
 *   - "This week / This month" compared the total with 7 × or 31 × the goal on
 *     day one, so "left" was always huge. Now the balance uses logged days only.
 *   - Today's half-logged day was part of the average.
 * ===================================================================== */

var CAL_WD = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

/** 'on' within ±10% of the goal, 'under' below, 'over' above. */
function calStatus(v, g){ return v > g * 1.1 ? 'over' : v >= g * 0.9 ? 'on' : 'under'; }

/** One day. mode 'net' subtracts burned calories, anything else uses food only. */
function calDay(ds, mode){
  var l = dayList(ds), t = tot(l), b = getBurned(ds), td = today();
  var v = mode === 'net' ? t.c - b : t.c;
  return { d: ds, n: l.length, food: t.c, burn: b, v: v, st: l.length ? calStatus(v, S.goals.c) : 'none', today: ds === td, fut: ds > td };
}
function calMode(){ return S.includeBurned ? 'net' : 'food'; }

/** Short kcal for small spaces: 850, 1.9k, −120. */
function calK(v){ var a = Math.abs(Math.round(v)), s = v < 0 ? '−' : ''; return s + (a >= 1000 ? (Math.round(a / 100) / 10) + 'k' : a); }
function calDS(y, m, d){ return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); }
function calMonthDays(ym){ var y = +ym.slice(0,4), m = +ym.slice(5,7), n = new Date(y, m, 0).getDate(), out = []; for (var d = 1; d <= n; d++) out.push(calDS(y, m, d)); return out; }
function calWeekDays(mon){ var out = []; for (var i = 0; i < 7; i++) out.push(pfAddDays(mon, i)); return out; }
/** The Monday of the week shown in the Week chart (follows the selected day). */
function calWeekStart(){ if (!S.wk) S.wk = getWeekMonday(S.view || today()); return S.wk; }

/** Loads any month the given days need that isn't loaded yet, then redraws. */
var calLoading = {};
function calEnsure(days){
  days.forEach(function(ds){
    var m = ds.slice(0,7);
    if (S.months[m] || calLoading[m] || ds > today()) return;
    calLoading[m] = true;
    loadMonth(m).catch(function(){ S.months[m] = S.months[m] || {}; }).then(function(){ delete calLoading[m]; if (!S.sheet) render(); });
  });
}

/** Totals over finished, logged days: { n, avg, on, bal, sum }. */
function calSummary(days){
  var fin = days.filter(function(x){ return x.n && !x.today && !x.fut; }), g = S.goals.c, sum = 0, on = 0;
  fin.forEach(function(x){ sum += x.v; if (x.st === 'on') on++; });
  return { n: fin.length, sum: sum, avg: fin.length ? sum / fin.length : null, on: on, bal: sum - fin.length * g };
}

/* ---------- Month grid (phone + desktop) ---------- */
/** pick: name of the function a tap calls with the date ('pickDay' or 'deskPick'). */
function calGridHtml(pick, mode){
  mode = mode || calMode();
  var y = +S.cal.slice(0,4), mo = +S.cal.slice(5,7), off = (new Date(y, mo - 1, 1).getDay() + 6) % 7;
  var h = '<div class="cal cal2">';
  ['M','T','W','T','F','S','S'].forEach(function(d){ h += '<div class="h">' + d + '</div>'; });
  for (var i = 0; i < off; i++) h += '<span class="no"></span>';
  calMonthDays(S.cal).forEach(function(ds){
    var x = calDay(ds, mode), gl = S.gymLog && S.gymLog[ds], gd = isGoodDay(ds);
    var tip = fmtDate(ds) + ': ' + (x.n ? nf0(x.v) + ' kcal' + (mode === 'net' ? ' net' : '') + (x.today ? ' so far' : '') : 'nothing logged') + (gl ? ', workout logged' : '') + (gd ? ', good day' : '');
    h += '<button class="st-' + x.st + (x.today ? ' td' : '') + (x.fut ? ' fut' : '') + (ds === S.view ? ' sel' : '') + (gl ? ' gl' : '') + (gd ? ' gd' : '') + '" onclick="' + pick + '(\'' + ds + '\')" title="' + tip + '" aria-label="' + tip + '">' +
      '<b>' + (+ds.slice(8)) + '</b><small>' + (x.n ? calK(x.v) : '') + '</small></button>';
  });
  return h + '</div>';
}

function calLegendHtml(){
  return '<div class="cal-key">' +
    '<span><i class="k-under"></i>Under</span><span><i class="k-on"></i>On goal ±10%</span><span><i class="k-over"></i>Over</span>' +
    '<span><i class="gl-dot"></i>Workout</span><span><i class="gd-dot"></i>Good day</span></div>';
}

/** Four numbers for the month on screen. */
function calMonthSumHtml(mode){
  mode = mode || calMode();
  var days = calMonthDays(S.cal), list = days.map(function(d){ return calDay(d, mode); }), s = calSummary(list), td = today();
  var logged = list.filter(function(x){ return x.n; }).length, past = list.filter(function(x){ return !x.fut; }).length;
  var gym = days.filter(function(d){ return d <= td && getGymBurnForDate(d) > 0; }).length;
  return '<div class="cal-sum">' +
    '<div><span>Avg a day</span><b>' + (s.avg == null ? '—' : nf0(s.avg)) + '</b></div>' +
    '<div><span>On goal</span><b>' + s.on + '<small>/' + s.n + '</small></b></div>' +
    '<div><span>Logged</span><b>' + logged + '<small>/' + past + '</small></b></div>' +
    '<div><span>Workouts</span><b>' + gym + '</b></div></div>';
}

/* ---------- Week / Month chart (phone) ---------- */
function setChartRange(r){ S.chartRange = r; render(); }
/** Moves the Week chart by n weeks (never past the current week). */
function moveWeek(n){
  var w = pfAddDays(calWeekStart(), 7 * n), cur = getWeekMonday(today());
  S.wk = w > cur ? cur : w;
  render();
}
function calRangeTitle(days){
  var a = new Date(days[0] + 'T12:00:00'), b = new Date(days[days.length - 1] + 'T12:00:00');
  if (days.length > 7) return a.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  var same = a.getMonth() === b.getMonth();
  return a.getDate() + (same ? '' : ' ' + a.toLocaleDateString('en-GB', { month: 'short' })) + ' – ' + b.getDate() + ' ' + b.toLocaleDateString('en-GB', { month: 'short' });
}

function calTrendHtml(){
  var range = S.chartRange === 'month' ? 'month' : 'week', mode = calMode(), g = S.goals.c, td = today();
  var dates = range === 'week' ? calWeekDays(calWeekStart()) : calMonthDays(S.cal);
  calEnsure(dates);
  var days = dates.map(function(d){ return calDay(d, mode); }), s = calSummary(days);
  var isCur = range === 'week' ? dates.indexOf(td) >= 0 : S.cal === td.slice(0,7);
  var canNext = range === 'week' ? !isCur : true;

  // Chart geometry (viewBox scales to the card width)
  var W = 340, H = range === 'week' ? 176 : 150, L = 8, R = 8, T = range === 'week' ? 20 : 12, B = 22;
  var mx = g * 1.25; days.forEach(function(x){ if (x.n && x.v > mx) mx = x.v * 1.08; });
  var n = days.length, cw = (W - L - R) / n, bw = Math.max(4, Math.min(26, cw * (range === 'week' ? 0.56 : 0.62)));
  function Y(v){ return T + (H - T - B) * (1 - Math.max(0, v) / mx); }
  var base = Y(0), sv = '';
  days.forEach(function(x, i){
    var cx = L + i * cw + cw / 2, sel = x.d === S.view;
    var tip = fmtDate(x.d) + ': ' + (x.n ? nf0(x.v) + ' kcal' + (x.today ? ' so far' : '') : x.fut ? 'coming up' : 'nothing logged');
    sv += '<g class="tb' + (sel ? ' sel' : '') + '" onclick="pickDay(\'' + x.d + '\')"><title>' + esc(tip) + '</title>' +
      '<rect x="' + (L + i * cw).toFixed(1) + '" y="0" width="' + cw.toFixed(1) + '" height="' + H + '" fill="transparent"/>';
    if (x.n) {
      var y = Math.min(Y(x.v), base - 3);
      sv += '<rect class="b-' + x.st + (x.today ? ' b-today' : '') + '" x="' + (cx - bw / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (base - y).toFixed(1) + '" rx="' + Math.min(6, bw / 2).toFixed(1) + '"/>';
      if (range === 'week') sv += '<text class="tv" x="' + cx.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '">' + calK(x.v) + '</text>';
    } else if (!x.fut) {
      // nothing logged: a hollow stub so it reads as "missing", not as 0 kcal
      sv += '<rect class="b-none" x="' + (cx - bw / 2).toFixed(1) + '" y="' + (base - 4) + '" width="' + bw.toFixed(1) + '" height="4" rx="2"/>';
    }
    if (sel) sv += '<rect class="b-selmark" x="' + (cx - bw / 2 - 3).toFixed(1) + '" y="' + (base + 3) + '" width="' + (bw + 6).toFixed(1) + '" height="3" rx="1.5"/>';
    var dn = +x.d.slice(8), lab = range === 'week' ? CAL_WD[i].slice(0,2) + ' ' + dn : (dn === 1 || dn % 5 === 0 || sel || x.today ? '' + dn : '');
    if (lab) sv += '<text class="tx' + (x.today ? ' tdy' : '') + (sel ? ' sl' : '') + '" x="' + cx.toFixed(1) + '" y="' + (H - 5) + '">' + lab + '</text>';
    sv += '</g>';
  });
  var gy = Y(g).toFixed(1);
  sv = '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + base + '" y2="' + base + '" class="t-axis"/>' + sv +
    '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '" class="t-goal"/>' +
    (s.avg != null ? '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(s.avg).toFixed(1) + '" y2="' + Y(s.avg).toFixed(1) + '" class="t-avg"/>' : '');

  var pct = s.avg == null ? null : Math.round((s.avg - g) / g * 100);
  var avgCol = s.avg == null ? '' : calStatus(s.avg, g);
  var balTxt = s.n ? (s.bal > 0 ? '+' : s.bal < 0 ? '−' : '') + nf0(Math.abs(s.bal)) : '—';
  var sum = '<div class="tr-sum">' +
    '<div><span>Avg a day</span><b>' + (s.avg == null ? '—' : nf0(s.avg)) + '</b><em class="c-' + avgCol + '">' + (pct == null ? 'no finished days' : (pct > 0 ? '+' : pct < 0 ? '−' : '±') + Math.abs(pct) + '% vs goal') + '</em></div>' +
    '<div><span>On goal</span><b>' + s.on + '<small> of ' + s.n + '</small></b><em>within ±10%</em></div>' +
    '<div><span>Balance</span><b class="c-' + (s.n ? (avgCol === 'over' ? 'over' : 'on') : '') + '">' + balTxt + '</b><em>' + (s.n ? 'kcal ' + (s.bal > 0 ? 'over' : 'under') + ' goal' : 'nothing to count yet') + '</em></div></div>';

  var nav = range === 'week' ? 'moveWeek' : 'moveMonth';
  return '<div class="card tr-card">' +
    '<div class="tr-top"><div class="pf-rg tr-seg"><button class="' + (range === 'week' ? 'on' : '') + '" onclick="setChartRange(\'week\')">Week</button><button class="' + (range === 'month' ? 'on' : '') + '" onclick="setChartRange(\'month\')">Month</button></div>' +
      '<div class="tr-nav"><button onclick="' + nav + '(-1)" aria-label="Previous ' + range + '">‹</button><div><b>' + calRangeTitle(dates) + '</b><span>' + (isCur ? 'This ' + range : (mode === 'net' ? 'Net kcal' : 'Food kcal')) + '</span></div><button onclick="' + nav + '(1)" aria-label="Next ' + range + '"' + (canNext ? '' : ' disabled') + '>›</button></div></div>' +
    sum +
    '<svg class="tr-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Calories per day">' + sv + '</svg>' +
    '<div class="tr-key"><span><i class="t-goal-k"></i>Goal ' + nf0(g) + '</span>' + (s.avg != null ? '<span><i class="t-avg-k"></i>Average</span>' : '') + '<span><i class="b-none-k"></i>Not logged</span></div>' +
    '<div class="tr-note">Averages count finished days with food logged. Today counts once it ends. Tap a bar to open that day.</div>' +
  '</div>';
}

/* ---------- Phone Calendar tab ---------- */
function calTabHtml(){
  var net = !!S.includeBurned, td = today(), first = new Date(S.cal + '-01T12:00:00');
  var h = '<div class="cal-head"><h1>Calendar</h1><div class="pf-rg cal-mode"><button class="' + (net ? '' : 'on') + '" onclick="if(S.includeBurned)toggleBurnedCal()">Food</button><button class="' + (net ? 'on' : '') + '" onclick="if(!S.includeBurned)toggleBurnedCal()">Net</button></div></div>' +
    '<div class="cal-hint">' + (net ? 'Numbers are <b>net</b>: food eaten minus calories burned.' : 'Numbers are calories <b>eaten</b>. Switch to Net to subtract what you burned.') + '</div>';
  h += '<div class="card cal-card"><div class="nav"><button onclick="moveMonth(-1)" aria-label="Previous month">‹</button><b>' + first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</b><button onclick="moveMonth(1)" aria-label="Next month">›</button></div>' +
    calGridHtml('pickDay') + calLegendHtml() + calMonthSumHtml() + '</div>';
  h += calTrendHtml();
  h += '<div class="cal-dayhead"><div class="sec">' + (S.view === td ? 'Today' : fmtDate(S.view)) + '</div>' + (S.view === td ? '' : '<button onclick="pickDay(today())">Back to today</button>') + '</div>' +
    summary(S.view) + waterHtml(S.view) + goodDayHtml(S.view);
  return h;
}
