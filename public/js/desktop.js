/* =====================================================================
 * DESKTOP DASHBOARD (v1.32)
 * ---------------------------------------------------------------------
 * On a computer (wide window + mouse, or a non-phone browser) the app shows
 * everything on one screen instead of the three phone tabs:
 *   left   → the selected day (rings, macros, meals) + month calendar
 *   middle → KPIs, calorie chart, week-vs-week table, macro split,
 *            weekday pattern, top foods and written insights
 *   right  → weight trend + gym progress (with −/+ steppers)
 *
 * Detection: isDesk() → 'auto' uses the window width (≥ 1024 px) and the input
 * type / user agent. The choice can be forced with the "Phone layout" /
 * "Desktop layout" buttons (localStorage 'view_mode' = auto | desk | mobile).
 *
 * Everything reads the same state S and saves with the same functions as the
 * phone layout, so nothing about storage or sync changes. render() (render.js)
 * calls renderDesk() when isDesk() is true.
 *
 * Averages use finished days only (today is left out until it ends), so a
 * half-logged day doesn't drag the numbers down.
 * ===================================================================== */

var VIEW_KEY = 'view_mode';
function viewPref(){ try { return localStorage.getItem(VIEW_KEY) || 'auto'; } catch(e){ return 'auto'; } }
/** True on a computer-sized screen that isn't a phone. */
function autoDesk(){
  var w = window.innerWidth || 0, ua = navigator.userAgent || '';
  var phone = /iPhone|iPod|Android.+Mobile|Windows Phone|Mobi/i.test(ua);
  var fine = !!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches);
  return w >= 1024 && (fine || !phone);
}
function isDesk(){ var p = viewPref(); return p === 'desk' ? true : p === 'mobile' ? false : autoDesk(); }
/** Switches layout: 'desk', 'mobile' or 'auto'. */
function setView(p){
  try { localStorage.setItem(VIEW_KEY, p); } catch(e){}
  if (p === 'mobile') S.tab = 'today';
  render(); window.scrollTo(0, 0);
}

var deskOn = null;
/** Puts the 'desk' class on <body> and returns whether the desktop layout is active. */
function applyViewMode(){
  var d = isDesk();
  document.body.classList.toggle('desk', d);
  if (d !== deskOn) { deskOn = d; if (d) deskLoadHistory(); else ensureWeekLoaded(); }
  return d;
}
window.addEventListener('resize', function(){
  clearTimeout(applyViewMode.t);
  applyViewMode.t = setTimeout(function(){ var was = deskOn; applyViewMode(); if (was !== deskOn && (!S.sheet || S.sheet === 'profile')) render(); }, 150);
});

/* ---------- Extra data: the last ~3 months of food logs ---------- */
function monthShift(ym, n){ var y = +ym.slice(0,4), m = +ym.slice(5,7) - 1 + n, d = new Date(y, m, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
var deskHist = {}, deskBusy = false, deskTried = 0;
/** Loads the 3 previous months in one request (needed for 30/90-day analysis). */
async function deskLoadHistory(){
  if (deskBusy || Date.now() - deskTried < 30000) return;
  var cur = today().slice(0,7), need = [];
  for (var i = 1; i <= 3; i++) { var m = monthShift(cur, -i); if (!deskHist[m]) need.push(m); }
  if (!need.length) return;
  deskBusy = true; deskTried = Date.now();
  try {
    var r = await loadMany(need.map(function(m){ return 'm_' + m; }));
    need.forEach(function(m){
      var v = r.values['m_' + m];
      // keep months the user already opened (they may hold unsaved edits in memory)
      if (!S.months[m] || r.online) S.months[m] = (v && v.days) || S.months[m] || {};
      if (r.online) deskHist[m] = true;
    });
    if (r.online) deskTried = 0;
  } catch(e){}
  deskBusy = false;
  if (isDesk() && !S.sheet) render();
}
/** Phone layout: the "This week" strip needs last month too when the week started in it. */
function ensureWeekLoaded(){
  var mon = getWeekMonday(today()).slice(0,7);
  if (mon !== today().slice(0,7) && !S.months[mon]) loadMonth(mon).then(function(){ if (!S.sheet && !isDesk()) render(); }).catch(function(){});
}

/* ---------- Number helpers ---------- */
function nf(n){ return Math.round(n || 0).toLocaleString('en-GB'); }
function dkDay(ds){ var l = dayList(ds), t = tot(l); return { d: ds, n: l.length, c: t.c, p: t.p, cb: t.cb, f: t.f, b: getBurned(ds), list: l }; }
/** n days ending `endOffset` days before today (0 = include today). Oldest first. */
function dkRange(n, endOffset){ var out = [], t = today(); for (var i = n - 1 + endOffset; i >= endOffset; i--) out.push(dkDay(pfAddDays(t, -i))); return out; }
function dkLogged(arr){ return arr.filter(function(x){ return x.n > 0; }); }
function dkAvg(arr, k){ var L = dkLogged(arr); return L.length ? L.reduce(function(a, x){ return a + x[k]; }, 0) / L.length : null; }
function dkAvgAll(arr, k){ return arr.length ? arr.reduce(function(a, x){ return a + x[k]; }, 0) / arr.length : null; }
/** Signed difference with a colour: good = green, bad = orange. `goodUp` says which way is good (null = neutral). */
function dkDelta(v, unit, goodUp){
  if (v == null || !isFinite(v)) return '<span class="dk-mut">—</span>';
  var rv = Math.round(v), col = rv === 0 || goodUp == null ? 'var(--mut)' : (rv > 0) === goodUp ? 'var(--acc)' : 'var(--warn)';
  return '<span style="color:' + col + ';font-weight:700">' + (rv > 0 ? '+' : rv < 0 ? '−' : '±') + nf(Math.abs(rv)) + (unit || '') + '</span>';
}
function dkShort(ds){ return new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
function dkCard(title, right, body, cls){
  return '<div class="card dk-card' + (cls ? ' ' + cls : '') + '">' + (title ? '<div class="dk-ch"><div class="dk-t">' + title + '</div>' + (right || '') + '</div>' : '') + body + '</div>';
}
function dkKpi(label, val, sub){ return '<div class="dk-kpi"><div class="dk-k">' + label + '</div><div class="dk-v">' + val + '</div><div class="dk-s">' + (sub || '&nbsp;') + '</div></div>'; }
/** Picks a day (from the chart, calendar or tables) and shows it in the day panel. */
function deskPick(d){ S.view = d; S.cal = d.slice(0,7); if (!S.months[S.cal]) loadMonth(S.cal).then(render); else render(); }
function deskRange(n){ S.dkR = n; try { localStorage.setItem('dk_range', String(n)); } catch(e){} render(); }
function dkRangeN(){ if (!S.dkR) { var v = 30; try { v = parseInt(localStorage.getItem('dk_range'), 10) || 30; } catch(e){} S.dkR = [14, 30, 90].indexOf(v) >= 0 ? v : 30; } return S.dkR; }
/** Logged food days in a row, ending today (or yesterday if nothing is logged today yet). */
function dkStreak(){ var d = today(); if (!dayList(d).length) d = pfAddDays(d, -1); var n = 0; while (dayList(d).length && n < 400) { n++; d = pfAddDays(d, -1); } return n; }

/* ---------- Main ---------- */
function renderDesk(){
  bi = 0;
  var g = S.goals, td = today(), p = S.profile || PF_DEFAULT;
  if (!S.view) S.view = td;
  var h = '<div class="dk">';
  // Header
  h += '<header class="dk-head"><div><div class="sub" style="margin-top:0">' + fmtDate(td) + '</div><h1>Dashboard</h1></div>' +
    '<div class="dk-actions">' +
      '<div class="dk-goal">Daily goal <b>' + nf(g.c) + ' kcal</b> · P ' + g.p + 'g · C ' + g.cb + 'g · F ' + g.f + 'g' + syncMark('goals') + '<button onclick="openGoals()">Edit</button></div>' +
      '<button class="dk-btn" onclick="setView(\'mobile\')" title="Show the phone layout with tabs">Phone layout</button>' +
      '<button class="dk-btn pri" onclick="openSheet()" title="Shortcut: N">+ Add meal</button>' +
      '<button class="dk-av" onclick="openProfile()" title="Profile" style="box-shadow:0 0 0 2px var(--bg),0 0 0 3.5px ' + pfAcc(p) + '">' + avatarInner(p, 15) + '</button>' +
    '</div></header>';

  h += '<div class="dk-grid">';
  // LEFT: selected day + calendar
  var isT = S.view === td;
  h += '<div class="dk-col dk-a">' +
    '<div class="dk-dayhead"><div><div class="dk-k">' + (isT ? 'Today' : 'Selected day') + '</div><div class="dk-dayt">' + (isT ? fmtDate(td) : fmtDate(S.view)) + '</div></div>' +
    (isT ? '' : '<button class="dk-btn" onclick="deskPick(today())">Back to today</button>') + '</div>' +
    summary(S.view) + goodDayHtml(S.view) + deskWater(S.view) + deskPlate(S.view) + deskCalendar() + '</div>';
  // MIDDLE: analysis
  h += '<div class="dk-col dk-b">' + deskTip() + deskKpis() + deskCalChart() +
    '<div class="dk-2">' + deskCompare() + deskSplit() + '</div>' +
    '<div class="dk-2">' + deskWeekday() + deskTopFoods() + '</div>' +
    deskInsights() + deskShop() + '</div>';
  // RIGHT: weight + gym
  h += '<div class="dk-col dk-c">' + deskWeight() + deskBody() + deskGym() + '</div>';
  h += '</div><div class="today-version">Tracker ' + CURRENT_VERSION + ' · desktop layout</div></div>';

  $('app').innerHTML = h;
  void $('app').offsetWidth;
  $('app').querySelectorAll('i[data-w]').forEach(function(e){ e.style.width = e.dataset.w + '%'; S.pw[e.dataset.k] = e.dataset.w; });
  $('app').querySelectorAll('circle[data-o]').forEach(function(e){ e.style.strokeDashoffset = e.dataset.o; S.pw[e.dataset.k] = e.dataset.o; });
  deskLoadHistory();
}

/* ---------- KPI tiles ---------- */
function deskKpis(){
  var g = S.goals, w7 = dkRange(7, 1), p7 = dkRange(7, 8), m30 = dkRange(30, 1);
  var a7 = dkAvg(w7, 'c'), b7 = dkAvg(p7, 'c'), pr7 = dkAvg(w7, 'p');
  var l7 = dkLogged(w7), pHit = l7.filter(function(x){ return x.p >= g.p * 0.9; }).length;
  var l30 = dkLogged(m30), onT = l30.filter(function(x){ return x.c >= g.c * 0.9 && x.c <= g.c * 1.1; }).length;
  var es = pfEntries(), tr = pfTrend(es), last = tr[tr.length - 1], rate = pfRate(tr, 28);
  var pf = S.profile || PF_DEFAULT, ad = pfAdaptive(tr), tdee = last ? Math.round(pfBmr(pf, last.t) * (pf.activity || 1.55)) : null;
  var streak = dkStreak();
  return '<div class="dk-kpis">' +
    dkKpi('Avg intake · 7 days', a7 == null ? '—' : nf(a7) + '<small> kcal</small>', a7 == null ? 'no food logged' : dkDelta(Math.round(a7) - g.c, ' vs goal', false) + ' · ' + dkDelta(b7 == null ? null : a7 - b7, ' vs last wk', null)) +
    dkKpi('Avg protein · 7 days', pr7 == null ? '—' : Math.round(pr7) + '<small> g</small>', l7.length ? 'goal hit on <b style="color:var(--fg)">' + pHit + ' of ' + l7.length + '</b> days' : '&nbsp;') +
    dkKpi('On target · 30 days', l30.length ? onT + '<small> / ' + l30.length + ' days</small>' : '—', 'within ±10% of ' + nf(g.c) + ' kcal') +
    dkKpi('Logging streak', streak + '<small> day' + (streak === 1 ? '' : 's') + '</small>', l30.length + ' of last 30 days logged') +
    dkKpi('Weight trend', last ? pfFmt(last.t) + '<small> kg</small>' : '—', rate == null ? (last ? 'need more weigh-ins for a rate' : 'log weight in your profile') : dkDeltaKg(rate) + ' per week') +
    dkKpi('Maintenance (TDEE)', ad && ad.v ? nf(ad.v) + '<small> kcal</small>' : tdee ? nf(tdee) + '<small> kcal</small>' : '—', ad && ad.v ? 'adaptive · from your logs' : tdee ? 'formula estimate' : 'add weight in profile') +
  '</div>';
}
function dkDeltaKg(v){ var wantDown = (S.profile && S.profile.goal) === 'cut'; var col = Math.abs(v) < 0.05 ? 'var(--mut)' : (v < 0) === wantDown ? 'var(--acc)' : 'var(--warn)'; return '<span style="color:' + col + ';font-weight:700">' + pfSigned(v, ' kg') + '</span>'; }

/* ---------- Calorie chart (bars + 7-day average + goal) ---------- */
function deskCalChart(){
  var n = dkRangeN(), days = dkRange(n, 0), g = S.goals.c, td = today();
  var W = 800, H = 240, L = 46, R = 14, T = 16, B = 30;
  var mx = g * 1.3; days.forEach(function(x){ if (x.c > mx) mx = x.c; }); mx *= 1.06;
  var step = mx > 4000 ? 1000 : mx > 2000 ? 500 : 250;
  var cw = (W - L - R) / n, bw = Math.max(2, Math.min(28, cw * 0.66));
  function Y(v){ return T + (H - T - B) * (1 - v / mx); }
  var s = '';
  for (var v = 0; v <= mx; v += step) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="rgba(20,20,20,' + (v ? 0.06 : 0.14) + ')"/><text x="' + (L - 6) + '" y="' + (Y(v) + 3).toFixed(1) + '" font-size="10" fill="var(--mut)" text-anchor="end">' + nf(v) + '</text>';
  var avgPts = [];
  days.forEach(function(x, i){
    var cx = L + i * cw + cw / 2, isT = x.d === td, sel = x.d === S.view;
    var col = !x.n ? 'rgba(20,20,20,0.08)' : x.c > g * 1.1 ? 'var(--warn)' : x.c < g * 0.9 ? 'color-mix(in srgb,var(--acc) 55%,transparent)' : 'var(--acc)';
    var y = x.n ? Y(x.c) : Y(0) - 3, hgt = Math.max(3, Y(0) - y);
    var tip = dkShort(x.d) + (isT ? ' (today, so far)' : '') + '\n' + (x.n ? nf(x.c) + ' kcal eaten · ' + nf(x.b) + ' burned · net ' + nf(x.c - x.b) + '\nP ' + r(x.p) + ' g · C ' + r(x.cb) + ' g · F ' + r(x.f) + ' g · ' + x.n + ' item' + (x.n === 1 ? '' : 's') : 'nothing logged');
    s += '<g class="dk-bar" onclick="deskPick(\'' + x.d + '\')"><title>' + esc(tip) + '</title><rect x="' + (L + i * cw).toFixed(1) + '" y="' + T + '" width="' + cw.toFixed(1) + '" height="' + (H - T - B) + '" fill="transparent"/>' +
      '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + hgt.toFixed(1) + '" rx="' + Math.min(4, bw / 2).toFixed(1) + '" fill="' + col + '"' + (isT ? ' opacity="0.55"' : '') + (sel ? ' stroke="var(--fg)" stroke-width="2"' : '') + '/></g>';
    // rolling 7-day average of logged, finished days
    if (!isT) { var win = days.slice(Math.max(0, i - 6), i + 1), a = dkAvg(win, 'c'); if (a != null) avgPts.push((cx).toFixed(1) + ',' + Y(a).toFixed(1)); }
    var lab = n <= 14 || (n <= 31 && (n - 1 - i) % 5 === 0) || (n > 31 && /-(01|15)$/.test(x.d));
    if (lab) s += '<text x="' + cx.toFixed(1) + '" y="' + (H - 10) + '" font-size="10" fill="' + (isT ? 'var(--acc)' : 'var(--mut)') + '" font-weight="' + (isT ? 700 : 500) + '" text-anchor="middle">' + (n <= 14 ? new Date(x.d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2) + ' ' + (+x.d.slice(8)) : new Date(x.d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) + '</text>';
  });
  s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(g).toFixed(1) + '" y2="' + Y(g).toFixed(1) + '" stroke="var(--acc)" stroke-dasharray="5 5" stroke-width="1.5" opacity="0.85" pointer-events="none"/>';
  if (avgPts.length > 1) s += '<polyline points="' + avgPts.join(' ') + '" fill="none" stroke="var(--fg)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity="0.85" pointer-events="none"/>';
  var fin = days.filter(function(x){ return x.d !== td; }), avg = dkAvg(fin, 'c'), l = dkLogged(fin).length;
  var seg = '<div class="pf-rg">' + [14, 30, 90].map(function(k){ return '<button class="' + (k === n ? 'on' : '') + '" onclick="deskRange(' + k + ')">' + k + ' days</button>'; }).join('') + '</div>';
  var head = '<div class="dk-legend"><span><i style="background:var(--acc)"></i>On target (±10%)</span><span><i style="background:color-mix(in srgb,var(--acc) 55%,transparent)"></i>Under</span><span><i style="background:var(--warn)"></i>Over</span><span><i style="background:var(--fg);height:2px"></i>7-day average</span><span><i style="background:transparent;border-top:1.5px dashed var(--acc);height:0"></i>Goal ' + nf(g) + '</span>' +
    '<span class="dk-mut" style="margin-left:auto">Avg <b style="color:var(--fg)">' + (avg == null ? '—' : nf(avg)) + '</b> kcal on ' + l + ' logged days · click a bar to open that day</span></div>';
  return dkCard('Calories eaten', seg, head + '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block">' + s + '</svg>');
}

/* ---------- Last 7 days vs previous 7 vs 30-day ---------- */
function deskCompare(){
  var g = S.goals, a = dkRange(7, 1), b = dkRange(7, 8), m = dkRange(30, 1);
  function row(label, k, goal, goodUp, unit){
    var va = dkAvg(a, k), vb = dkAvg(b, k), vm = dkAvg(m, k);
    return '<tr><td>' + label + '</td><td><b>' + (va == null ? '—' : nf(va)) + '</b></td><td>' + (vb == null ? '—' : nf(vb)) + '</td><td>' + (vm == null ? '—' : nf(vm)) + '</td><td class="dk-mut">' + (goal == null ? '' : nf(goal)) + '</td><td>' + dkDelta(va != null && vb != null ? va - vb : null, unit, goodUp) + '</td></tr>';
  }
  var burnA = dkAvgAll(a, 'b'), burnB = dkAvgAll(b, 'b'), burnM = dkAvgAll(m, 'b');
  var netA = dkAvg(a.map(function(x){ return Object.assign({}, x, { nt: x.c - x.b }); }), 'nt'), netB = dkAvg(b.map(function(x){ return Object.assign({}, x, { nt: x.c - x.b }); }), 'nt'), netM = dkAvg(m.map(function(x){ return Object.assign({}, x, { nt: x.c - x.b }); }), 'nt');
  var la = dkLogged(a).length, lb = dkLogged(b).length, lm = dkLogged(m).length;
  var cutting = (S.profile && S.profile.goal) === 'cut', bulking = (S.profile && S.profile.goal) === 'bulk';
  var calGood = cutting ? false : bulking ? true : null;
  var body = '<table class="dk-tbl"><thead><tr><th></th><th>Last 7 d</th><th>Prev. 7 d</th><th>30 d</th><th>Goal</th><th>Change</th></tr></thead><tbody>' +
    row('Calories', 'c', g.c, calGood, '') + row('Protein (g)', 'p', g.p, true, '') + row('Carbs (g)', 'cb', g.cb, null, '') + row('Fat (g)', 'f', g.f, null, '') +
    '<tr><td>Burned</td><td><b>' + (burnA == null ? '—' : nf(burnA)) + '</b></td><td>' + (burnB == null ? '—' : nf(burnB)) + '</td><td>' + (burnM == null ? '—' : nf(burnM)) + '</td><td></td><td>' + dkDelta(burnA != null && burnB != null ? burnA - burnB : null, '', true) + '</td></tr>' +
    '<tr><td>Net (eaten − burned)</td><td><b>' + (netA == null ? '—' : nf(netA)) + '</b></td><td>' + (netB == null ? '—' : nf(netB)) + '</td><td>' + (netM == null ? '—' : nf(netM)) + '</td><td></td><td>' + dkDelta(netA != null && netB != null ? netA - netB : null, '', calGood) + '</td></tr>' +
    '<tr><td>Days logged</td><td><b>' + la + '</b>/7</td><td>' + lb + '/7</td><td>' + lm + '/30</td><td></td><td>' + dkDelta(la - lb, '', true) + '</td></tr>' +
    '</tbody></table><div class="dk-foot">Daily averages over logged days. Today is counted once it ends.</div>';
  return dkCard('Week vs week', '', body);
}

/* ---------- Where the calories come from (P / C / F share) ---------- */
function deskSplit(){
  var g = S.goals, m = dkLogged(dkRange(30, 1)), p = 0, c = 0, f = 0;
  m.forEach(function(x){ p += x.p * 4; c += x.cb * 4; f += x.f * 9; });
  var t = p + c + f, gt = g.p * 4 + g.cb * 4 + g.f * 9;
  function bar(a, b, cc){ var s = a + b + cc || 1; return '<div class="dk-stack"><i style="width:' + (a / s * 100) + '%;background:var(--p)"></i><i style="width:' + (b / s * 100) + '%;background:var(--c)"></i><i style="width:' + (cc / s * 100) + '%;background:var(--f)"></i></div>'; }
  function pc(a, s){ return s ? Math.round(a / s * 100) + '%' : '—'; }
  var body = '';
  if (!t) body = '<div class="empty">Log a few days of food to see your macro split.</div>';
  else {
    body = '<div class="dk-k" style="margin-bottom:6px">You · last 30 days</div>' + bar(p, c, f) +
      '<div class="dk-k" style="margin:14px 0 6px">Your goal</div>' + bar(g.p * 4, g.cb * 4, g.f * 9) +
      '<table class="dk-tbl" style="margin-top:14px"><thead><tr><th></th><th>You</th><th>Goal</th><th>Avg / day</th></tr></thead><tbody>' +
      '<tr><td><i class="dk-dot" style="background:var(--p)"></i>Protein</td><td><b>' + pc(p, t) + '</b></td><td>' + pc(g.p * 4, gt) + '</td><td>' + Math.round(p / 4 / m.length) + ' g</td></tr>' +
      '<tr><td><i class="dk-dot" style="background:var(--c)"></i>Carbs</td><td><b>' + pc(c, t) + '</b></td><td>' + pc(g.cb * 4, gt) + '</td><td>' + Math.round(c / 4 / m.length) + ' g</td></tr>' +
      '<tr><td><i class="dk-dot" style="background:var(--f)"></i>Fat</td><td><b>' + pc(f, t) + '</b></td><td>' + pc(g.f * 9, gt) + '</td><td>' + Math.round(f / 9 / m.length) + ' g</td></tr>' +
      '</tbody></table>' +
      (dkBodyW() ? '<div class="dk-foot">That is ' + (Math.round(p / 4 / m.length / dkBodyW() * 10) / 10) + ' g of protein per kg of body weight (1.6–2.2 is the usual target when training).</div>' : '');
  }
  return dkCard('Macro split', '', body);
}

/** Current trend body weight, or null. */
function dkBodyW(){ var tr = pfTrend(pfEntries()); return tr.length ? tr[tr.length - 1].t : null; }

/* ---------- Average by weekday (last 90 days) ---------- */
function deskWeekday(){
  var days = dkLogged(dkRange(90, 1)), g = S.goals.c, sum = [0,0,0,0,0,0,0], cnt = [0,0,0,0,0,0,0];
  days.forEach(function(x){ var w = (new Date(x.d + 'T12:00:00').getDay() + 6) % 7; sum[w] += x.c; cnt[w]++; });
  var av = sum.map(function(s, i){ return cnt[i] ? s / cnt[i] : null; });
  var names = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  if (days.length < 7) return dkCard('By weekday', '', '<div class="empty">Needs at least a week of logged days.</div>');
  var W = 380, H = 180, L = 10, R = 10, T = 22, B = 26, mx = g * 1.25;
  av.forEach(function(v){ if (v != null && v > mx) mx = v * 1.08; });
  var cw = (W - L - R) / 7, bw = cw * 0.6;
  function Y(v){ return T + (H - T - B) * (1 - v / mx); }
  var s = '';
  av.forEach(function(v, i){
    var cx = L + i * cw + cw / 2;
    if (v != null) {
      var col = v > g * 1.1 ? 'var(--warn)' : v < g * 0.9 ? 'color-mix(in srgb,var(--acc) 55%,transparent)' : 'var(--acc)';
      s += '<g><title>' + names[i] + ': ' + nf(v) + ' kcal avg over ' + cnt[i] + ' days</title><rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + Y(v).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (Y(0) - Y(v)).toFixed(1) + '" rx="5" fill="' + col + '"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (Y(v) - 5).toFixed(1) + '" font-size="10" font-weight="700" fill="var(--fg)" text-anchor="middle">' + nf(v) + '</text></g>';
    }
    s += '<text x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" font-size="11" fill="' + (i >= 5 ? 'var(--fg)' : 'var(--mut)') + '" font-weight="600" text-anchor="middle">' + names[i] + '</text>';
  });
  s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(g).toFixed(1) + '" y2="' + Y(g).toFixed(1) + '" stroke="var(--acc)" stroke-dasharray="5 5" opacity="0.8"/>';
  var we = (sum[5] + sum[6]) / ((cnt[5] + cnt[6]) || 1), wd = sum.slice(0,5).reduce(function(a,b){return a+b},0) / (cnt.slice(0,5).reduce(function(a,b){return a+b},0) || 1);
  var foot = (cnt[5] + cnt[6]) && cnt.slice(0,5).some(Boolean) ? 'Weekends ' + dkDelta(we - wd, ' kcal', null) + ' vs weekdays on average.' : '';
  return dkCard('By weekday', '<span class="dk-mut">last 90 days</span>', '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block">' + s + '</svg><div class="dk-foot">' + foot + '</div>');
}

/* ---------- Most eaten foods (last 30 days) ---------- */
function deskTopFoods(){
  var by = {}, total = 0;
  dkRange(30, 0).forEach(function(x){ x.list.forEach(function(e){
    var k = String(e.n || 'Quick add').trim().toLowerCase();
    if (!by[k]) by[k] = { n: e.n || 'Quick add', cnt: 0, c: 0, p: 0 };
    by[k].cnt++; by[k].c += e.c || 0; by[k].p += e.p || 0; total += e.c || 0;
  }); });
  var list = Object.keys(by).map(function(k){ return by[k]; }).sort(function(a, b){ return b.c - a.c; }).slice(0, 8);
  if (!list.length) return dkCard('Top foods', '', '<div class="empty">Nothing logged in the last 30 days.</div>');
  var body = '<table class="dk-tbl dk-foods"><thead><tr><th>Food</th><th>Times</th><th>Avg kcal</th><th>Protein / 100 kcal</th><th>Share of kcal</th></tr></thead><tbody>' +
    list.map(function(x){
      var sh = total ? x.c / total * 100 : 0, dens = x.c ? x.p / x.c * 100 : 0;
      return '<tr><td title="' + qa(x.n) + '">' + esc(x.n) + '</td><td>' + x.cnt + '×</td><td>' + nf(x.c / x.cnt) + '</td><td style="color:' + (dens >= 8 ? 'var(--acc)' : dens < 3 ? 'var(--warn)' : 'var(--fg)') + '">' + (Math.round(dens * 10) / 10) + ' g</td>' +
        '<td><div class="dk-share"><i style="width:' + sh.toFixed(1) + '%"></i></div><span class="dk-mut">' + Math.round(sh) + '%</span></td></tr>';
    }).join('') + '</tbody></table><div class="dk-foot">Sorted by total calories. Green = protein-dense (8 g+ per 100 kcal).</div>';
  return dkCard('Top foods', '<span class="dk-mut">last 30 days</span>', body);
}

/* ---------- Written insights ---------- */
function deskInsights(){
  var g = S.goals, out = guideInsights(), w7 = dkRange(7, 1), p7 = dkRange(7, 8), l7 = dkLogged(w7);
  var a7 = dkAvg(w7, 'c'), b7 = dkAvg(p7, 'c');
  if (a7 != null) {
    var d = Math.round(a7) - g.c;
    out.push(Math.abs(d) <= g.c * 0.05 ? '✅ Last 7 days you averaged <b>' + nf(a7) + ' kcal</b>, right on your ' + nf(g.c) + ' goal.' :
      (d > 0 ? '⬆️' : '⬇️') + ' Last 7 days you averaged <b>' + nf(a7) + ' kcal</b>, <b>' + nf(Math.abs(d)) + ' ' + (d > 0 ? 'above' : 'below') + '</b> your goal.');
    if (b7 != null && Math.abs(a7 - b7) >= 100) out.push('📈 That is ' + nf(Math.abs(a7 - b7)) + ' kcal/day ' + (a7 > b7 ? 'more' : 'less') + ' than the week before.');
  }
  if (l7.length) {
    var hit = l7.filter(function(x){ return x.p >= g.p * 0.9; }).length, pa = dkAvg(w7, 'p');
    out.push(hit === l7.length ? '💪 Protein goal hit every logged day this week.' : '🥩 Protein goal hit on ' + hit + ' of ' + l7.length + ' days (avg ' + Math.round(pa) + ' g of ' + g.p + ' g). ' + (pa < g.p ? 'About ' + Math.round(g.p - pa) + ' g/day more would get you there.' : ''));
  }
  if (l7.length < 7 && l7.length) out.push('📝 ' + (7 - l7.length) + ' of the last 7 days have no food logged. Averages are more reliable with every day logged.');
  var days = dkLogged(dkRange(90, 1)), we = [], wd = [];
  days.forEach(function(x){ var w = new Date(x.d + 'T12:00:00').getDay(); (w === 0 || w === 6 ? we : wd).push(x.c); });
  if (we.length >= 2 && wd.length >= 4) { var A = we.reduce(function(a,b){return a+b},0)/we.length, Bv = wd.reduce(function(a,b){return a+b},0)/wd.length; if (Math.abs(A - Bv) >= 200) out.push('📅 On weekends you eat about <b>' + nf(Math.abs(A - Bv)) + ' kcal ' + (A > Bv ? 'more' : 'less') + '</b> than on weekdays.'); }
  var tr = pfTrend(pfEntries()), rate = pfRate(tr, 28), p = S.profile || PF_DEFAULT;
  if (rate != null) {
    var bal = Math.round(rate * 7700 / 7);
    out.push('⚖️ Weight trend is ' + (Math.abs(rate) < 0.05 ? 'flat' : (rate < 0 ? 'down ' : 'up ') + pfFmt(Math.abs(rate), 2) + ' kg/week') + ', which means roughly a <b>' + (bal > 0 ? '+' : '') + nf(bal) + ' kcal/day</b> balance.' +
      // v1.35: only suggest a change once the trend covers 3+ weeks (guide: give the plan time, then make a small change)
      ((p.goal === 'cut' && rate > -0.05) || (p.goal === 'bulk' && rate < 0.05) ? (trendDays() < 21 ? ' Give it a few weeks before changing anything: short-term moves are mostly water.' : p.goal === 'cut' ? ' You\'re set to cut, so a small cut of about 100–200 kcal/day would get it moving.' : ' You\'re set to bulk, so about 100–200 kcal/day more would help.') : ''));
  }
  var wk = 0; for (var i = 0; i < 7; i++) if (getGymBurnForDate(pfAddDays(today(), -i)) > 0) wk++;
  out.push('🏋️ ' + wk + ' workout' + (wk === 1 ? '' : 's') + ' in the last 7 days. ' + (isScheduledWorkout(today()) ? 'Today is a workout day' + (S.gymLog && S.gymLog[today()] ? ' and it\'s logged.' : ', not logged yet.') : 'Today is a rest day.'));
  if (!out.length) out.push('Log a few days of food and weight to see insights here.');
  return dkCard('Insights', '', '<ul class="dk-ins">' + out.map(function(x){ return '<li>' + x + '</li>'; }).join('') + '</ul>');
}

/* ---------- Month calendar (heat map) ---------- */
function deskCalendar(){
  var y = +S.cal.slice(0,4), mo = +S.cal.slice(5,7), first = new Date(y, mo - 1, 1), dim = new Date(y, mo, 0).getDate();
  var off = (first.getDay() + 6) % 7, td = today(), g = S.goals.c, h = '<div class="cal dk-cal">';
  ['M','T','W','T','F','S','S'].forEach(function(d){ h += '<div class="h">' + d + '</div>'; });
  for (var i = 0; i < off; i++) h += '<button class="no" disabled></button>';
  var logged = 0, sum = 0, onT = 0, burn = 0, gymN = 0;
  for (var d = 1; d <= dim; d++) {
    var ds = S.cal + '-' + (d < 10 ? '0' : '') + d, x = dkDay(ds), st = '';
    if (ds <= td) { burn += x.b; if (getGymBurnForDate(ds) > 0) gymN++; }
    if (x.n) {
      logged++; sum += x.c; if (x.c >= g * 0.9 && x.c <= g * 1.1) onT++;
      var over = x.c > g * 1.1;
      st = ' style="background:' + (over ? 'rgba(255,79,31,0.55)' : 'color-mix(in srgb,var(--acc) ' + Math.round(22 + 50 * Math.min(1, x.c / g)) + '%,transparent)') + '"';
    }
    var gl = S.gymLog && S.gymLog[ds];
    h += '<button class="' + (ds === td ? 'td ' : '') + (ds === S.view ? 'sel ' : '') + (gl ? 'gl ' : '') + (isGoodDay(ds) ? 'gd' : '') + '"' + st + ' onclick="deskPick(\'' + ds + '\')" title="' + (x.n ? nf(x.c) + ' kcal' : 'nothing logged') + (gl ? ' · workout logged' : '') + '">' + d + '</button>';
  }
  h += '</div>';
  var nav = '<div class="nav"><button onclick="moveMonth(-1)">‹</button><b>' + first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</b><button onclick="moveMonth(1)">›</button></div>';
  var stats = '<div class="dk-mini">' +
    '<div><div class="dk-k">Avg/day</div><b>' + (logged ? nf(sum / logged) : '—') + '</b></div>' +
    '<div><div class="dk-k">Target</div><b>' + onT + '/' + logged + '</b></div>' +
    '<div><div class="dk-k">Burned</div><b>' + nf(burn) + '</b></div>' +
    '<div><div class="dk-k">Gym</div><b>' + gymN + '</b></div></div>' +
    '<div class="dk-legend" style="margin:12px 0 0"><span><i style="background:color-mix(in srgb,var(--acc) 60%,transparent)"></i>Logged (darker = closer to goal)</span><span><i style="background:rgba(255,79,31,0.55)"></i>Over by 10%+</span><span><i class="gl-dot"></i>Workout logged</span><span><i class="gd-dot"></i>Good day</span></div>';
  return '<div class="card dk-card" style="margin-top:4px">' + nav + h + stats + '</div>';
}

/* ---------- Weight ---------- */
function deskWeight(){
  var p = S.profile || PF_DEFAULT, acc = pfAcc(p), tr = pfTrend(pfEntries()), last = tr[tr.length - 1];
  if (!last) return dkCard('Weight', '<button class="dk-btn" onclick="openProfile()">Log weight</button>', '<div class="empty">No weigh-ins yet.</div>');
  var end = today(), pts = tr.filter(function(e){ return pfDays(e.d, end) <= 90; });
  if (!pts.length) pts = tr.slice(-10);
  var W = 380, H = 160, L = 34, R = 8, T = 10, B = 22, startD = pts[0].d, span = Math.max(1, pfDays(startD, end));
  var vals = pts.map(function(e){ return e.w; }).concat(pts.map(function(e){ return e.t; })); if (p.target) vals.push(p.target);
  var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals); if (mx - mn < 2) { var mid = (mx + mn) / 2; mn = mid - 1; mx = mid + 1; }
  mn = Math.floor(mn - 0.3); mx = Math.ceil(mx + 0.3);
  function X(d){ return L + pfDays(startD, d) / span * (W - L - R); } function Y(v){ return T + (mx - v) / (mx - mn) * (H - T - B); }
  var s = '';
  for (var i = 0; i <= 3; i++) { var v = mn + (mx - mn) * i / 3; s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="rgba(20,20,20,0.06)"/><text x="' + (L - 5) + '" y="' + (Y(v) + 3).toFixed(1) + '" font-size="9" fill="var(--mut)" text-anchor="end">' + v.toFixed(1) + '</text>'; }
  if (p.target && p.target >= mn && p.target <= mx) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(p.target).toFixed(1) + '" y2="' + Y(p.target).toFixed(1) + '" stroke="' + acc + '" stroke-dasharray="4 4" opacity="0.7"/>';
  s += pts.map(function(e){ return '<circle cx="' + X(e.d).toFixed(1) + '" cy="' + Y(e.w).toFixed(1) + '" r="2.6" fill="rgba(20,20,20,0.45)"><title>' + dkShort(e.d) + ': ' + pfFmt(e.w) + ' kg (trend ' + pfFmt(e.t) + ')</title></circle>'; }).join('');
  s += '<path d="' + pts.map(function(e, i){ return (i ? 'L' : 'M') + X(e.d).toFixed(1) + ' ' + Y(e.t).toFixed(1); }).join(' ') + '" fill="none" stroke="' + acc + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
  s += [startD, end].map(function(d, i){ return '<text x="' + X(d).toFixed(1) + '" y="' + (H - 6) + '" font-size="9" fill="var(--mut)" text-anchor="' + (i ? 'end' : 'start') + '">' + new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</text>'; }).join('');
  var a7 = pfAgo(tr, 7), a30 = pfAgo(tr, 30), rate = pfRate(tr, 28);
  var eta = '';
  if (p.target) {
    var left = p.target - last.t;
    if (Math.abs(left) < 0.2) eta = '🎉 Target reached';
    else if (rate && (left < 0) === (rate < 0) && Math.abs(rate) > 0.02) { var wks = Math.abs(left / rate); eta = '🎯 ' + pfFmt(p.target) + ' kg around <b style="color:var(--fg)">' + new Date(pfAddDays(today(), Math.round(wks * 7)) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</b> (' + pfSigned(left, ' kg') + ')'; }
    else eta = '🎯 ' + pfFmt(p.target) + ' kg · ' + pfSigned(left, ' kg') + ' to go';
  }
  var body = '<div class="dk-mini" style="margin:0 0 10px">' +
    '<div><div class="dk-k">Trend</div><b>' + pfFmt(last.t) + ' kg</b></div>' +
    '<div><div class="dk-k">7 days</div><b>' + (a7 ? dkDeltaKg(last.t - a7.t) : '—') + '</b></div>' +
    '<div><div class="dk-k">30 days</div><b>' + (a30 ? dkDeltaKg(last.t - a30.t) : '—') + '</b></div>' +
    '<div><div class="dk-k">Per week</div><b>' + (rate == null ? '—' : dkDeltaKg(rate)) + '</b></div></div>' +
    '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block">' + s + '</svg>' +
    '<div class="dk-foot">Last weigh-in ' + pfFmt(last.w) + ' kg, ' + pfRel(last.d) + (eta ? ' · ' + eta : '') + '</div>';
  return dkCard('Weight', '<button class="dk-btn" onclick="openProfile()">Log / details</button>', body);
}

/* ---------- Gym ---------- */
function deskGym(){
  var td = today(), sched = isScheduledWorkout(td), lg = S.gymLog && S.gymLog[td], dl = !!S.deload, ro = !!S.gymReorder, up = 0, total = 0, rows = '';
  GYM.forEach(function(e, i){
    var k = exKey(e), w0 = getGymWeight(k, e[2] || 0), w = dl ? Math.round(w0 * 0.7) : w0, ch = gymChange(k, w0, 4);
    total++; if (ch != null && ch > 0) up++;
    var hist = gymSeries(k, w0, 8), spark = '';
    if (hist.length > 1) {
      var mn = Math.min.apply(null, hist), mx = Math.max.apply(null, hist), rg = mx - mn || 1;
      spark = '<svg viewBox="0 0 60 20" width="60" height="20"><polyline points="' + hist.map(function(v, i){ return (i / (hist.length - 1) * 58 + 1).toFixed(1) + ',' + (18 - (v - mn) / rg * 16).toFixed(1); }).join(' ') + '" fill="none" stroke="' + (ch > 0 ? 'var(--acc)' : 'var(--mut)') + '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>';
    }
    var stp = ro ? gymHandleHtml(i) : syncMark('gym:' + k) + (w0 === 0 ? '<button onclick="event.stopPropagation();adjW(\'' + k + '\',' + (e[2] || 0) + ',2.5)" style="width:auto;padding:0 8px;border-radius:8px;font-size:12px">BW</button>' :
      '<button onclick="event.stopPropagation();adjW(\'' + k + '\',' + (e[2] || 0) + ',-2.5)">−</button><div class="w">' + w + '<small>kg</small></div><button onclick="event.stopPropagation();adjW(\'' + k + '\',' + (e[2] || 0) + ',2.5)">+</button>');
    rows += '<div class="gex dk-gex" data-i="' + i + '"' + (ro ? ' style="cursor:default"' : ' onclick="openExerciseChart(\'' + k + '\')"') + '>' +
      '<div class="t">' + (ro ? '<i class="gnum">' + (i + 1) + '</i>' : '') + '<b>' + esc(e[0]) + '</b><span>' + esc(e[1]) + (ch && !ro ? ' · ' + gymChangeHtml(ch) : '') + '</span></div>' +
      (ro ? '' : '<div class="dk-spark">' + spark + '</div>') + '<div class="stp">' + stp + '</div></div>';
  });
  var head = '<div class="dk-mini" style="margin:0 0 10px">' +
    '<div><div class="dk-k">Today</div><b style="color:' + (sched ? 'var(--acc)' : 'var(--mut)') + '">' + (sched ? 'Workout' : 'Rest') + '</b></div>' +
    '<div><div class="dk-k">This week</div><b style="color:var(--gl)">' + gymWeekCount() + ' logged</b></div>' +
    '<div><div class="dk-k" title="Exercises with a heavier weight than 4 weeks ago">Improved</div><b>' + up + '/' + total + '</b></div>' +
    '<div><div class="dk-k" title="Estimated per workout from your sets and body weight">Burn</div><b>~' + gymEstimateKcal() + '</b></div></div>' +
    gymLogHtml() +
    '<div class="dk-gymbar"><div class="dk-foot" style="margin:0">' + esc(GYM_PLAN_NAME) + ' · ' + GYM.length + ' exercises · ' + gymSetCount() + ' sets' + (ro ? ' · drag ≡ to reorder' : ' · click one to edit') + '</div>' +
      '<div style="display:flex;gap:6px">' + (ro ? '' : '<button class="dk-btn" onclick="openGymAdd()">+ Add</button>') +
      '<button class="dk-btn' + (ro ? ' pri' : '') + '" onclick="toggleGymReorder()">' + (ro ? 'Done' : 'Rearrange') + '</button></div></div>';
  var right = '<button class="dk-btn' + (dl ? ' on' : '') + '" onclick="toggleDeload()" title="Show weights at 70% for a deload week">Deload ' + (dl ? 'on' : 'off') + '</button>';
  return dkCard('Gym', right, head + '<div class="dk-gym' + (ro ? ' reorder' : '') + '"><div class="glist">' + rows + '</div></div>');
}

/* ---------- Keyboard (desktop) ---------- */
document.addEventListener('keydown', function(e){
  var tag = (e.target && e.target.tagName) || '';
  if (e.key === 'Escape' && S.sheet) { if (S.sheet === 'profile') { closeSheet(); render(); } else closeSheet(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.metaKey || e.ctrlKey || e.altKey || S.sheet || !isDesk()) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openSheet(); }
});
