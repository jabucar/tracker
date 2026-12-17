// UI RENDER HELPERS
var bi = 0; // Global counter for bar animations
/** Generates HTML for a progress bar */
function barI(pc, color) {
  var k = 'b' + (bi++);
  return '<div class="bar"><i data-k="' + k + '" data-w="' + pc + '" style="width:' + (S.pw[k] || 0) + '%;background:' + color + '"></i></div>';
}

/** Generates HTML for a macro row with label and bar */
function bar(label, val, goal, color, unit) {
  var pc = Math.min(100, goal ? val / goal * 100 : 0);
  return '<div class="row"><b>' + label + '</b><span>' + r(val) + ' / ' + goal + unit + '</span></div>' + barI(pc, color) + '';
}

/** Formats date for display (e.g. "Wednesday, 2 December") */
function fmtDate(d) { return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) }

/** Generates list of meal items for a date */
function entryHtml(list, date) {
  if (!list.length) return '<div class="empty">Nothing logged yet</div>';
  return list.map(function(e, i) {
    return '<div class="item"><div class="t"><div>' + esc(e.n) + (e.id ? syncMark('e:' + e.id) : '') + '</div><div>' + r(e.c) + ' kcal · P ' + e.p + ' · C ' + e.cb + ' · F ' + e.f + '</div></div><button class="x" onclick="delEntry(\'' + date + '\',' + i + ')">✕</button></div>';
  }).join('');
}

// CALORIE CALCULATIONS
/** Current body weight for burn estimates: smoothed trend weight, or the default. */
function burnBodyW() {
  try { var tr = pfTrend(pfEntries()); if (tr.length) return tr[tr.length - 1].t; } catch (e) { }
  return GYM_DEFAULT_KG;
}
/** Estimated kcal for one gym session (see GYM_MET in core.js), rounded to 5. */
function gymEstimateKcal() {
  var sets = typeof gymSetCount === 'function' ? gymSetCount() : 32;
  var hours = (GYM_WARMUP_MIN + sets * GYM_MIN_PER_SET) / 60;
  return Math.round((GYM_MET - 1) * burnBodyW() * hours / 5) * 5;
}
/** Gym calories for a date. From GYM_LOG_START only logged workouts count; the burn
 * saved when it was logged is used, so later plan or weight changes don't rewrite history. */
function getGymBurnForDate(dateStr) {
  if (dateStr > today()) return 0;
  if (dateStr >= GYM_LOG_START) {
    var lg = S.gymLog && S.gymLog[dateStr];
    return lg ? (lg.kcal != null ? lg.kcal : gymEstimateKcal()) : 0;
  }
  return isScheduledWorkout(dateStr) ? gymEstimateKcal() : 0;
}

/** True on days of the every-other-day plan (anchor 2026-10-30 is a workout day). */
function isScheduledWorkout(dateStr) {
  var parts = String(dateStr).slice(0, 10).split('-');
  var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10) - 1, d = parseInt(parts[2], 10);
  var target = Date.UTC(y, m, d);
  // Anchor date 2026-10-30 is a workout day. Every 2 days is a workout.
  var anchor = Date.UTC(2026, 9, 30);
  var diffDays = Math.round((target - anchor) / 86400000);
  return diffDays % 2 === 0;
}

/** Active calories sent by the iPhone Shortcut (steps / activity) for a date. */
function getActivityBurn(date) {
  var act = S.activity && S.activity[date];
  if (!act) return 0;
  var raw = (act.cal != null) ? act.cal : (typeof act === 'number' ? act : 0);
  // Handle wrongly formatted values (e.g. 45000 meaning 450 kcal)
  if (raw > 15000) raw = Math.round(raw / 100);
  return Math.round(raw) || 0;
}
/** Burned calories the user added by hand (e.g. swimming tracked on a watch). */
function getExtraBurnList(date) { return (S.extraBurn && S.extraBurn[date]) || []; }
function getExtraBurn(date) { return getExtraBurnList(date).reduce(function (a, e) { return a + (+e.c || 0); }, 0); }

/** Gets total active calories burned (steps + logged gym + added by hand) for a date */
function getBurned(date) {
  return getActivityBurn(date) + getGymBurnForDate(date) + getExtraBurn(date);
}

/** The "Burned" list under Meals: steps, logged workout, added activities + Add button. */
function burnListHtml(date) {
  var rows = '', a = getActivityBurn(date), gy = getGymBurnForDate(date), dq = qa(date);
  if (a) rows += '<div class="item"><div class="t"><div>Steps &amp; activity</div><div>' + r(a) + ' kcal · from iPhone</div></div></div>';
  if (gy) rows += '<div class="item"><div class="t"><div>Workout</div><div>' + r(gy) + ' kcal · ' + (date >= GYM_LOG_START ? 'logged in Gym' : 'planned day') + '</div></div></div>';
  rows += getExtraBurnList(date).map(function (e, i) {
    return '<div class="item"><div class="t"><div>' + esc(e.n || 'Activity') + syncMark('xb') + '</div><div>' + r(e.c) + ' kcal · added by you</div></div><button class="x" onclick="delBurn(\'' + dq + '\',' + i + ')" aria-label="Remove">✕</button></div>';
  }).join('');
  if (!rows) rows = '<div class="burn-empty">Nothing burned yet</div>';
  var add = date <= today() ? '<button class="burn-add" onclick="openBurn(\'' + dq + '\')">+ Add burned calories</button>' : '';
  return '<div class="sec">Burned</div><div class="card list">' + rows + add + '</div>';
}

var BURN_PRESETS = ['Swimming', 'Running', 'Cycling', 'Football', 'Walk'];
/** Sheet for adding burned calories by hand (phone and desktop). */
function openBurn(date) {
  date = date || today();
  var chips = BURN_PRESETS.map(function (n) { return '<button onclick="$(\'xbn\').value=\'' + n + '\';$(\'xbc\').focus()">' + n + '</button>'; }).join('');
  $('modal').innerHTML = '<div class="ov" onclick="if(event.target===this)closeSheet()"><div class="sheet" id="sh">' +
    '<div class="seg" style="margin-bottom:16px"><span style="flex:1;text-align:center;font-weight:700;font-size:16px">Add burned calories</span></div>' +
    '<label>Activity</label><input id="xbn" placeholder="e.g. Swimming" maxlength="40"><div class="chips" style="flex-wrap:wrap;margin:0 0 14px">' + chips + '</div>' +
    '<label>Calories burned (kcal)</label><input type="number" inputmode="numeric" id="xbc" placeholder="e.g. 350" min="1" max="3000">' +
    '<div class="burn-hint">Use the <b>active</b> calories from your watch, not total. If your watch already sends this activity through the iPhone Shortcut, it is in "Steps &amp; activity", so don\'t add it twice.</div>' +
    '<div id="xberr" class="burn-err"></div>' +
    '<button class="btn" onclick="saveBurn(\'' + qa(date) + '\')">Add' + (date === today() ? '' : ' to ' + fmtDate(date)) + '</button>' +
    '<button class="btn g2" style="margin-top:8px" onclick="closeSheet()">Cancel</button>' +
  '</div></div>';
  S.sheet = { mode: 'burn' };
}
function saveBurn(date) {
  var n = String($('xbn').value || '').trim() || 'Activity', c = Math.round(num($('xbc').value));
  if (!(c > 0 && c <= 3000)) { $('xberr').textContent = 'Enter calories between 1 and 3000.'; return; }
  if (!S.extraBurn) S.extraBurn = {};
  (S.extraBurn[date] = S.extraBurn[date] || []).push({ n: n.slice(0, 40), c: c, t: Date.now() });
  saveGym('xb'); closeSheet(); render();
}
function delBurn(date, i) {
  var l = getExtraBurnList(date); l.splice(i, 1);
  if (!l.length) delete S.extraBurn[date];
  saveGym('xb'); render();
}

// INTERACTIVE UI ACTIONS
/** Toggles between split rings (In vs Out) and merged (Net) view */
function toggleRingsMerge(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  S.ringsMerged = !S.ringsMerged;
  try { localStorage.setItem('rings_merged', S.ringsMerged ? '1' : '0'); } catch (err) { }
  var stage = $('rings-stage');
  if (stage) {
    if (S.ringsMerged) stage.classList.add('is-merged');
    else stage.classList.remove('is-merged');
  }
}

/** Toggles whether burned calories are subtracted from total in trends */
function toggleBurnedCal() {
  S.includeBurned = !S.includeBurned;
  try { localStorage.setItem('cal_include_burned2', S.includeBurned ? '1' : '0'); } catch (e) { }
  render();
}

// SUMMARY / DAILY CARD
/** Generates the daily summary card for a given date.
 * Renders the hero readout (calories left or net, switchable; v1.36 replaced the rings),
 * macro progress bars (protein/carbs/fat), and the logged meals list.
 *
 * @param {string} date - YYYY-MM-DD date string to summarize
 * @returns {string} HTML string for the daily summary card
 *
 * RINGS LOGIC:
 * - Split mode (default): Two rings side-by-side (eaten kcal vs burned kcal)
 * - Merged mode: Single ring showing net calories (eaten - burned)
 * - Each ring uses CSS stroke-dashoffset animation, with stored offsets in S.pw
 *   so animations are smooth between renders.
 *
 * The "left/over" calculation:
 *   effCal = includeBurned ? max(0, eaten - burned) : eaten
 *   left = goal - effCal   (negative = over goal)
 */
/* v1.39 meal categories: Breakfast, Lunch, Dinner and Snack are always shown, each
 * with its own fixed photo. An entry keeps its category in e.m ('b','l','d','s'),
 * chosen in the add sheet. Older entries without one fall back to their place in the
 * day (1st breakfast, 2nd lunch, 3rd dinner, then snacks). */
var MEAL_CATS = [['b', 'Breakfast', 'breakfast'], ['l', 'Lunch', 'lunch'], ['d', 'Dinner', 'dinner'], ['s', 'Snack', 'snack']];
function mealCat(e, i) { if (e && /^[blds]$/.test(e.m)) return e.m; return ['b', 'l', 'd'][i] || 's'; }
function catInfo(k) { for (var i = 0; i < MEAL_CATS.length; i++) if (MEAL_CATS[i][0] === k) return MEAL_CATS[i]; return MEAL_CATS[3]; }
/** Category that fits the time of day, used when the sheet opens without one. */
function guessCat() { var h = new Date().getHours(); return h >= 5 && h < 11 ? 'b' : h >= 11 && h < 16 ? 'l' : h >= 16 && h < 22 ? 'd' : 's'; }
function mealTilesHtml(list, date) {
  var canAdd = date === today(), groups = { b: [], l: [], d: [], s: [] };
  list.forEach(function (e, i) { groups[mealCat(e, i)].push([e, i]); });
  return '<div class="meals">' + MEAL_CATS.map(function (c) {
    var g = groups[c[0]], kc = g.reduce(function (a, x) { return a + (x[0].c || 0); }, 0);
    var rows = g.map(function (x) {
      var e = x[0];
      // v1.41: tap a meal to edit it (any day, phone and desktop).
      return '<div class="mrow"><button class="mrow-t" onclick="openEditEntry(\'' + date + '\',' + x[1] + ')" aria-label="Edit ' + qa(e.n) + '"><div class="meal-n">' + esc(e.n) + (e.id ? syncMark('e:' + e.id) : '') + '</div><div class="meal-m">' + r(e.c) + ' kcal, P ' + e.p + ' C ' + e.cb + ' F ' + e.f + '</div></button>' +
        '<button class="mrow-e" onclick="openEditEntry(\'' + date + '\',' + x[1] + ')" aria-label="Edit ' + qa(e.n) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button>' +
        '<button class="mrow-x" onclick="delEntry(\'' + date + '\',' + x[1] + ')" aria-label="Remove ' + qa(e.n) + '">✕</button></div>';
    }).join('');
    return '<article class="meal' + (g.length ? '' : ' is-empty') + '"><div class="meal-ph"><img src="/img/meals/' + c[2] + '.jpg" alt="" loading="lazy">' +
      '<span class="meal-tag glass">' + c[1] + '</span>' +
      (canAdd ? '<button class="meal-plus glass" onclick="openSheet(\'' + c[0] + '\')" aria-label="Add to ' + c[1] + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>' : '') +
      (kc ? '<span class="meal-kc glass dark">' + r(kc) + ' kcal</span>' : '') + '</div>' +
      '<div class="meal-b">' + (rows || '<div class="meal-none">' + (canAdd ? 'Nothing yet' : 'Nothing logged') + '</div>') + '</div></article>';
  }).join('') + '</div>';
}
/** Sets the chosen category on a new entry (from the open add sheet, else by time). */
function withCat(e) { e.m = (S.sheet && S.sheet.cat) || guessCat(); return e; }

function summary(date){
  var list=dayList(date),t=tot(list),g=S.goals,burned=getBurned(date);
  var isCalNet = (S.tab === 'cal' && S.includeBurned);
  var effCal = isCalNet ? Math.max(0, t.c - burned) : t.c;
  var left=g.c-effCal,over=left<0,pc=Math.min(100,effCal/g.c*100);
  var netCalories = r(t.c - burned), netOver = netCalories > g.c;
  var netPc = Math.min(100, g.c ? (Math.max(0, netCalories) / g.c * 100) : 0);
  // v1.36: arc gauge in place of the rings. Tapping it switches "left" and "net"
  // (same setting as the old ring merge: S.ringsMerged, toggleRingsMerge, #rings-stage).
  function arc(p, col){ return '<svg viewBox="0 0 300 168" aria-hidden="true"><path d="M30 150 A120 120 0 0 1 270 150" fill="none" stroke="var(--pill)" stroke-width="20" stroke-linecap="round"/>' + (p > 0 ? '<path d="M30 150 A120 120 0 0 1 270 150" fill="none" stroke="' + col + '" stroke-width="20" stroke-linecap="round" pathLength="100" stroke-dasharray="' + Math.max(0.5, p).toFixed(1) + ' 100"/>' : '') + '</svg>'; }
  var grad = '<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="arcg" x1="0" x2="1"><stop offset="0" stop-color="#8f95ff"/><stop offset="1" stop-color="#5a63f2"/></linearGradient></defs></svg>';
  var ringsHtml = '<div class="rings-stage'+(S.ringsMerged?' is-merged':'')+'" id="rings-stage" onclick="toggleRingsMerge(event)" title="Tap to switch between calories left and net">'+grad+
    '<div class="gauge g-left">'+arc(pc, over?'var(--over)':'url(#arcg)')+'<div class="g-read"><div class="g-num"'+(over?' style="color:var(--over)"':'')+'>'+nf0(Math.abs(left))+'</div><div class="g-lbl">kcal '+(over?'over':'left')+' of '+nf0(g.c)+'</div></div></div>'+
    '<div class="gauge g-net">'+arc(netPc, netOver?'var(--over)':'var(--c)')+'<div class="g-read"><div class="g-num">'+(netCalories>0?'+':'')+nf0(netCalories)+'</div><div class="g-lbl">net kcal, '+nf0(t.c)+' in, '+nf0(burned)+' out</div></div></div>'+
  '</div>';
  var nMeals = list.length;
  var sentence = nMeals ? 'You\'ve logged <b>'+nMeals+' meal'+(nMeals===1?'':'s')+'</b> and <b>'+r(t.p)+' g of protein</b>.'+(over?' You\'re over today\'s goal.':'') : 'Nothing logged yet. Add your first meal to start the day.';
  function mc(n,v,goal,col){var p=Math.min(100,goal?v/goal*100:0),lf=r(goal-v);return '<div class="mc"><div class="mc-k" style="color:'+col+'">'+n+'</div><div class="mring"><svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="32" fill="none" stroke="var(--pill)" stroke-width="8"/>'+(p>0?'<circle cx="38" cy="38" r="32" fill="none" stroke="'+col+'" stroke-width="8" stroke-linecap="round" pathLength="100" stroke-dasharray="'+p.toFixed(1)+' 100" transform="rotate(-90 38 38)"/>':'')+'</svg><div class="mring-v"><b>'+r(v)+'</b><small>/'+goal+' g</small></div></div><div class="mc-l">'+(lf>=0?lf+' g left':(-lf)+' g over')+'</div></div>'}
  return '<div class="card hero">'+ringsHtml+
    '<p class="g-sent">'+sentence+'</p>'+
    '<div class="eg"><span><b>'+nf0(t.c)+'</b>eaten</span><span class="eg-b"><b>'+nf0(burned)+'</b>burned</span><span><b>'+nf0(netCalories)+'</b>net</span></div></div>'+
    '<div class="sec">Meals<span class="sec-r">'+(nMeals?nMeals+' logged':'')+'</span></div>'+mealTilesHtml(list,date)+
    '<div class="card macros-card"><div class="card-h">Macros</div><div class="macros">'+mc('Protein',t.p,g.p,'var(--p)')+mc('Carbs',t.cb,g.cb,'var(--c)')+mc('Fat',t.f,g.f,'var(--f)')+'</div></div>'+
    burnListHtml(date);
}
/** Whole number with thousands separators (1,230). */
function nf0(n){ return Math.round(n || 0).toLocaleString('en-GB'); }
// RENDER
/** Main render function — single source of truth for building the UI from state S.
 * Constructs the entire app shell (Today / Calendar / Gym tabs) as HTML string,
 * then injects it into #app. After injection, it animates bars and rings
 * by reading stored stroke-dashoffset values from S.pw.
 *
 * Called by: setTab(), moveMonth(), pickDay(), delEntry(), toggleBurnedCal(),
 * toggleRingsMerge(), adjW(), setGymWeightDirect(), submitForm(), useMeal(),
 * useScan(), saveGoals(), init(), and the 20-second/visibility-change pollers.
 *
 * RENDER CYCLE (per tab):
 *   today → shows current date, goals bar, summary card, FAB
 *   gym   → shows FBEOD accordion with exercise weights (+/- buttons)
 *   cal   → shows monthly calendar grid, calorie chart, stats, selected-day summary
 */
function render(){
  if(applyViewMode()){renderDesk();return}
  bi=0;var h='';
  if(S.tab==='today'){
    var g=S.goals;
    h='<h1>Today</h1><div class="sub">'+fmtDate(today())+'</div>';
    h+='<div class="goals-edit"><span>Goal: '+g.c+' kcal · P '+g.p+'g · C '+g.cb+'g · F '+g.f+'g'+syncMark('goals')+'</span><button onclick="openGoals()">Edit</button></div>';
    h+=summary(today());
    h+=waterHtml(today());
    h+=goodDayHtml(today());
    h+=weekStripHtml();
    h+='<div class="today-version">Tracker ' + CURRENT_VERSION + (window.innerWidth>=700||viewPref()==='mobile'?' · <a href="#" onclick="setView(\'desk\');return false">Desktop layout</a>':'') + '</div>';
    // v1.36: the Add meal button lives in the glass dock (macros.html), on every tab.
  }else if(S.tab==='gym'){
    h=gymTabHtml();
  }else{
    var y=+S.cal.slice(0,4),mo=+S.cal.slice(5,7),first=new Date(y,mo-1,1),dim=new Date(y,mo,0).getDate();
    var off=(first.getDay()+6)%7,mData=S.months[S.cal]||{},td=today();
    var burnActive = !!S.includeBurned;
    h='<div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;margin-bottom:4px"><h1 style="margin:0">Calendar</h1><div class="pf-rg cal-mode"><button class="'+(burnActive?'':'on')+'" onclick="if(S.includeBurned)toggleBurnedCal()">Food</button><button class="'+(burnActive?'on':'')+'" onclick="if(!S.includeBurned)toggleBurnedCal()">Net</button></div></div><div class="cal-hint">'+(burnActive?'Showing <b>net</b> calories: food eaten minus calories burned (steps + gym).':'Showing calories <b>eaten</b> from food only.')+'</div><div class="card"><div class="nav"><button onclick="moveMonth(-1)">‹</button><b>'+first.toLocaleDateString('en-GB',{month:'long',year:'numeric'})+'</b><button onclick="moveMonth(1)">›</button></div><div class="cal">';
    ['M','T','W','T','F','S','S'].forEach(function(d){h+='<div class="h">'+d+'</div>'});
    for(var i=0;i<off;i++)h+='<button class="no" disabled></button>';
    for(var d=1;d<=dim;d++){
      var ds=S.cal+'-'+(d<10?'0':'')+d,has=mData[ds]&&mData[ds].length,st='';
      if(has){var c=tot(mData[ds]).c;
      if(S.includeBurned){ c = Math.max(0, c - getBurned(ds)); }
      var q=Math.min(1,c/S.goals.c);st=' style="background:color-mix(in srgb,var(--acc) '+Math.round(22+50*q)+'%,transparent)"'}
      h+='<button class="'+(ds===td?'td ':'')+(ds===S.view?'sel ':'')+(S.gymLog&&S.gymLog[ds]?'gl ':'')+(isGoodDay(ds)?'gd':'')+'"'+st+' onclick="pickDay(\''+ds+'\')"'+(S.gymLog&&S.gymLog[ds]?' title="Workout logged"':'')+'>'+d+'</button>';
    }
    h+='</div><div class="cal-legend"><span><i class="gl-dot"></i>Workout logged</span><span><i class="gd-dot"></i>Good day</span></div></div>';
    h+=calorieChartHtml();
    h+=statsHtml();
    h+='<div class="sec" style="margin-top:6px">'+fmtDate(S.view)+'</div>'+summary(S.view)+waterHtml(S.view)+goodDayHtml(S.view);
  }
  $('app').innerHTML=h;syncTabs();
  void $('app').offsetWidth;
  $('app').querySelectorAll('i[data-w]').forEach(function(e){e.style.width=e.dataset.w+'%';S.pw[e.dataset.k]=e.dataset.w});
  $('app').querySelectorAll('circle[data-o]').forEach(function(e){e.style.strokeDashoffset=e.dataset.o;S.pw[e.dataset.k]=e.dataset.o});
  $('tbt').textContent=S.tab==='today'?'Today':S.tab==='cal'?'Calendar':'Gym';
}

// THIS WEEK STRIP (phone Today screen, v1.32)
/** v1.39: the week's difference from the goal as a percentage only (+4%, −6%). */
function wkPct(avg,g){var p=g?Math.round((avg-g)/g*100):0;return (p>0?'+':p<0?'−':'')+Math.abs(p)+'%'}
/** Mon–Sun mini bars of calories eaten vs goal; tap a day to open it in the Calendar. */
function weekStripHtml(){
  var td=today(),mon=getWeekMonday(td),g=S.goals.c,cols='',sum=0,n=0,names=['M','T','W','T','F','S','S'];
  for(var i=0;i<7;i++){
    var d=pfAddDays(mon,i),l=dayList(d),c=l.length?tot(l).c:0,fut=d>td;
    if(l.length&&d!==td){sum+=c;n++}
    var pc=Math.min(100,g?c/g*100:0),col=c>g*1.1?'var(--warn)':'var(--acc)';
    cols+='<button class="wk-d'+(d===td?' td':'')+(fut?' fut':'')+(S.gymLog&&S.gymLog[d]?' gl':'')+(isGoodDay(d)?' gd':'')+'" onclick="openCalDay(\''+d+'\')"><div class="wk-v">'+(l.length?(c>=1000?(Math.round(c/100)/10)+'k':r(c)):'')+'</div><div class="wk-b"><i style="height:'+pc+'%;background:'+col+'"></i></div><div class="wk-n">'+names[i]+'</div></button>';
  }
  var avg=n?r(sum/n):null;
  return '<div class="sec">This week</div><div class="card wk">'+
    '<div class="wk-h"><span>'+(avg==null?'No finished days logged yet':'Avg <b>'+avg+'</b> kcal/day')+'</span>'+(avg==null?'':'<span style="color:'+(avg>g*1.1?'var(--warn)':avg<g*0.9?'var(--mut)':'var(--acc)')+'">'+wkPct(avg,g)+' vs goal</span>')+'</div>'+
    '<div class="wk-row">'+cols+'</div><div class="wk-f">Bar full = daily goal · <span class="gl-txt">outline = workout logged</span> · <span class="gd-txt">gold dot = good day</span> · tap a day to open it</div></div>';
}
/** Opens the Calendar tab on a given day. */
async function openCalDay(d){S.tab='cal';S.view=d;S.cal=d.slice(0,7);if(!S.months[S.cal])await loadMonth(S.cal);syncTabs();render();window.scrollTo(0,0)}
