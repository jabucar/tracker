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
/** Estimates gym burn based on alternate day pattern */
function getGymBurnForDate(dateStr) {
  if (dateStr > today()) return 0;
  var parts = String(dateStr).slice(0, 10).split('-');
  var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10) - 1, d = parseInt(parts[2], 10);
  var target = Date.UTC(y, m, d);
  // Anchor date 2026-10-30 is a workout day. Every 2 days is a workout.
  var anchor = Date.UTC(2026, 9, 30);
  var diffDays = Math.round((target - anchor) / 86400000);
  var isWorkout = (diffDays % 2 === 0);
  return isWorkout ? FBEOD_CAL : 0;
}

/** Gets total active calories burned (steps + gym) for a date */
function getBurned(date) {
  var act = S.activity && S.activity[date];
  var actCal = 0;
  if (act) {
    var raw = (act.cal != null) ? act.cal : (typeof act === 'number' ? act : 0);
    // Handle potential raw step counts or large values
    if (raw > 15000) raw = Math.round(raw / 100);
    actCal = Math.round(raw);
  }
  return actCal + getGymBurnForDate(date);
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
  try { localStorage.setItem('cal_include_burned', S.includeBurned ? '1' : '0'); } catch (e) { }
  render();
}

// SUMMARY / DAILY CARD
/** Generates the daily summary card for a given date.
 * Renders the hero section with animated rings (calories eaten vs burned vs net),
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
function summary(date){
  var list=dayList(date),t=tot(list),g=S.goals,burned=getBurned(date);
  var isCalNet = (S.tab === 'cal' && S.includeBurned);
  var effCal = isCalNet ? Math.max(0, t.c - burned) : t.c;
  var left=g.c-effCal,C=439.8,over=left<0,pc=Math.min(100,effCal/g.c*100),k='r'+(bi++);
  var st=S.pw[k]!=null?S.pw[k]:C;
  var ringSvg='<svg class="ring" viewBox="0 0 176 176"><circle class="rt" cx="88" cy="88" r="70"/><circle class="rp" data-k="'+k+'" data-o="'+(C*(1-pc/100))+'" cx="88" cy="88" r="70" transform="rotate(-90 88 88)" stroke-dasharray="'+C+'" style="stroke-dashoffset:'+st+';stroke:'+(over?'#ff453a':'var(--acc)')+'"/></svg>';
  function mc(n,v,goal,col){return '<div class="mc"><div class="n"><i style="background:'+col+'"></i>'+n+'</div><div class="v">'+r(v)+'<small> / '+goal+'g</small></div>'+barI(Math.min(100,goal?v/goal*100:0),col)+'</div>'}
  var burnedGoal = 600; // Apple Fitness standard active kcal target
  var bPc = Math.min(100, burned ? (burned / burnedGoal * 100) : 0);
  var bk = 'rb' + (bi++);
  var bst = S.pw[bk] != null ? S.pw[bk] : C;
  var burnedSvg = '<svg class="ring" viewBox="0 0 176 176"><circle class="rt" cx="88" cy="88" r="70"/><circle class="rp" data-k="'+bk+'" data-o="'+(C*(1-bPc/100))+'" cx="88" cy="88" r="70" transform="rotate(-90 88 88)" stroke-dasharray="'+C+'" style="stroke-dashoffset:'+bst+';stroke:#fa114f"/></svg>';

  var netCalories = r(t.c - burned);
  var netPc = Math.min(100, g.c ? (Math.max(0, netCalories) / g.c * 100) : 0);
  var mk = 'rm' + (bi++);
  var mst = S.pw[mk] != null ? S.pw[mk] : C;
  var netOver = netCalories > g.c;
  var mergedSvg = '<svg class="ring" viewBox="0 0 176 176"><circle class="rt" cx="88" cy="88" r="70"/><circle class="rp" data-k="'+mk+'" data-o="'+(C*(1-netPc/100))+'" cx="88" cy="88" r="70" transform="rotate(-90 88 88)" stroke-dasharray="'+C+'" style="stroke-dashoffset:'+mst+';stroke:'+(netOver?'#ff453a':'var(--acc)')+'"/></svg>';

  var ringsHtml = '<div class="rings-stage'+(S.ringsMerged?' is-merged':'')+'" id="rings-stage">'+
    '<div class="ring-split-box">'+
      '<div class="ring-split-left"><div class="ringw" style="width:130px;height:130px;margin:0">'+ringSvg+'<div class="rc"><div class="big" style="font-size:30px">'+r(Math.abs(left))+'</div><div class="lb" style="font-size:10px">kcal '+(over?'over':'left')+'</div></div></div></div>'+
      '<button class="ring-plus-btn" onclick="toggleRingsMerge(event)" title="Merge rings" aria-label="Merge eaten and burned calories"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button>'+
      '<div class="ring-split-right"><div class="ringw" style="width:130px;height:130px;margin:0">'+burnedSvg+'<div class="rc"><div class="big" style="font-size:30px;color:#fa114f">'+r(burned)+'</div><div class="lb" style="font-size:10px;color:#fa114f">kcal spent</div></div></div></div>'+
    '</div>'+
    '<div class="ring-merged-box" onclick="toggleRingsMerge(event)" title="Tap to split rings">'+
      '<div class="ringw" style="width:150px;height:150px;margin:0">'+mergedSvg+'<div class="rc"><div class="big" style="font-size:34px;color:'+(netOver?'#ff453a':'var(--acc)')+'">'+(netCalories>0?'+':'')+netCalories+'</div><div class="lb" style="font-size:10px;letter-spacing:0.5px">NET KCAL</div><div style="font-size:11px;color:var(--mut);margin-top:2px;font-weight:600">'+r(t.c)+' in − '+r(burned)+' out</div><div style="font-size:9px;color:rgba(255,255,255,0.45);margin-top:4px;font-weight:600">Tap to split ⤢</div></div></div>'+
    '</div>'+
  '</div>';

  var netCalories = r(t.c - burned);
  return '<div class="card hero">'+ringsHtml+
    '<div class="eg" style="gap:20px;font-size:12px;margin-bottom:14px"><span>Eaten <b>'+r(t.c)+'</b></span><span>Burned <b style="color:#fa114f">'+r(burned)+'</b></span><span>Net <b style="color:'+(netCalories<=g.c?'var(--acc)':'#ff453a')+'">'+netCalories+'</b></span><span>Goal <b>'+g.c+'</b></span></div>'+
    '<div class="macros">'+mc('Protein',t.p,g.p,'var(--p)')+mc('Carbs',t.cb,g.cb,'var(--c)')+mc('Fat',t.f,g.f,'var(--f)')+'</div></div>'+

    '<div class="sec">Meals</div><div class="card list">'+entryHtml(list,date)+'</div>';
}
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
    h='<div class="sub">'+fmtDate(today())+'</div><h1>Today</h1>';
    h+='<div class="goals-edit"><span>Goal: '+g.c+' kcal · P '+g.p+'g · C '+g.cb+'g · F '+g.f+'g'+syncMark('goals')+'</span><button onclick="openGoals()">Edit</button></div>';
    h+=summary(today());
    h+=weekStripHtml();
    h+='<div class="today-version">Tracker ' + CURRENT_VERSION + (window.innerWidth>=700||viewPref()==='mobile'?' · <a href="#" onclick="setView(\'desk\');return false">Desktop layout</a>':'') + '</div>';
    h+='<button class="fab" onclick="openSheet()" aria-label="Add meal"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button>';
  }else if(S.tab==='gym'){
    var td = today();
    var todayBurn = getGymBurnForDate(td);
    var isTodayWorkout = todayBurn > 0;
    var deloadActive = !!S.deload;
    var sets=GYM.reduce(function(a,e){return a+(parseInt(e[1],10)||0)},0);
    h='<h1 style="margin-top:14px">Gym</h1>';
    h+='<div class="gym-top"><div class="gym-today'+(isTodayWorkout?' on':'')+'"><b>'+(isTodayWorkout?'Workout day':'Rest day')+'</b><span>'+(isTodayWorkout?'~'+FBEOD_CAL+' kcal burned':'Next workout tomorrow')+'</span></div>'+
      '<button class="gym-dl'+(deloadActive?' on':'')+'" onclick="toggleDeload()">Deload '+(deloadActive?'ON · −30%':'off')+'</button></div>';
    h+='<div class="gday open" style="margin-bottom:18px">';
    h+='<div class="hd" style="cursor:default"><div class="dn"><b style="font-size:17px">'+esc(GYM_PLAN_NAME)+'</b><span style="font-size:12px;color:var(--mut);margin-top:3px;display:block">'+GYM.length+' exercises · '+sets+' working sets · tap an exercise for its chart</span></div></div>';
    h+='<div class="bd" style="display:block">';
    h+=GYM.map(function(e){
      var k=gkey(e[0]), w=getGymWeight(k, e[2]), ch=gymChange(k, w, 4);
      if(deloadActive) w = Math.round(w * 0.7);
      var stp=(w==null||w===0)?'<button onclick="event.stopPropagation();adjW(\''+k+'\','+e[2]+',2.5)" style="padding:0 8px;width:auto;border-radius:8px;font-size:12px;font-weight:700">BW</button>':'<button onclick="event.stopPropagation();adjW(\''+k+'\','+e[2]+',-2.5)">−</button><div class="w">'+w+'<small>kg</small></div><button onclick="event.stopPropagation();adjW(\''+k+'\','+e[2]+',2.5)">+</button>';
      if (k === 'v-ups' && (w == null || w === 0)) {
        stp = '<div class="w" style="opacity:.65;font-size:13px;margin:0 4px">BW</div>';
      }
      stp = syncMark('gym:' + k) + stp;
      return '<div class="gex" onclick="openExerciseChart(\''+k+'\',\''+esc(e[0])+'\','+(w!=null?w:(e[2]!=null?e[2]:0))+',\''+esc(e[1])+'\')" style="cursor:pointer">'+
        '<div class="t"><b>'+esc(e[0])+' <svg style="display:inline-block;vertical-align:middle;margin-left:3px;opacity:0.45" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></b><span>'+esc(e[1])+(ch?' · '+gymChangeHtml(ch):'')+'</span></div>'+
        '<div class="stp">'+stp+'</div>'+
      '</div>';
    }).join('');
    h+='</div></div>';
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
      h+='<button class="'+(ds===td?'td ':'')+(ds===S.view?'sel':'')+'"'+st+' onclick="pickDay(\''+ds+'\')">'+d+'</button>';
    }
    h+='</div></div>';
    h+=calorieChartHtml();
    h+=statsHtml();
    h+='<div class="sec" style="margin-top:6px">'+fmtDate(S.view)+'</div>'+summary(S.view);
  }
  $('app').innerHTML=h;syncTabs();
  void $('app').offsetWidth;
  $('app').querySelectorAll('i[data-w]').forEach(function(e){e.style.width=e.dataset.w+'%';S.pw[e.dataset.k]=e.dataset.w});
  $('app').querySelectorAll('circle[data-o]').forEach(function(e){e.style.strokeDashoffset=e.dataset.o;S.pw[e.dataset.k]=e.dataset.o});
  $('tbt').textContent=S.tab==='today'?'Today':S.tab==='cal'?'Calendar':'Gym';
}

// THIS WEEK STRIP (phone Today screen, v1.32)
/** Mon–Sun mini bars of calories eaten vs goal; tap a day to open it in the Calendar. */
function weekStripHtml(){
  var td=today(),mon=getWeekMonday(td),g=S.goals.c,cols='',sum=0,n=0,names=['M','T','W','T','F','S','S'];
  for(var i=0;i<7;i++){
    var d=pfAddDays(mon,i),l=dayList(d),c=l.length?tot(l).c:0,fut=d>td;
    if(l.length&&d!==td){sum+=c;n++}
    var pc=Math.min(100,g?c/g*100:0),col=c>g*1.1?'#ff9f0a':'var(--acc)';
    cols+='<button class="wk-d'+(d===td?' td':'')+(fut?' fut':'')+'" onclick="openCalDay(\''+d+'\')"><div class="wk-v">'+(l.length?(c>=1000?(Math.round(c/100)/10)+'k':r(c)):'')+'</div><div class="wk-b"><i style="height:'+pc+'%;background:'+col+'"></i></div><div class="wk-n">'+names[i]+'</div></button>';
  }
  var avg=n?r(sum/n):null;
  return '<div class="sec">This week</div><div class="card wk">'+
    '<div class="wk-h"><span>'+(avg==null?'No finished days logged yet':'Avg <b>'+avg+'</b> kcal/day')+'</span>'+(avg==null?'':'<span style="color:'+(avg>g*1.1?'#ff9f0a':avg<g*0.9?'var(--mut)':'var(--acc)')+'">'+(avg>g?'+':'')+(avg-g)+' vs goal</span>')+'</div>'+
    '<div class="wk-row">'+cols+'</div><div class="wk-f">Bar full = daily goal · tap a day to open it</div></div>';
}
/** Opens the Calendar tab on a given day. */
async function openCalDay(d){S.tab='cal';S.view=d;S.cal=d.slice(0,7);if(!S.months[S.cal])await loadMonth(S.cal);syncTabs();render();window.scrollTo(0,0)}
