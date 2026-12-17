/* =====================================================================
 * PROFILE & WEIGHT TRACKING (v1.28)
 * ---------------------------------------------------------------------
 * Full-screen profile page opened from the avatar button in the top bar.
 *
 * Storage keys (via save()/load() → localStorage + Gist):
 *   'profile' → { name, bio, emoji, photo (small JPEG data URL), color (accent),
 *                 sex ('m'|'f'), age, height (cm), activity (TDEE multiplier),
 *                 goal ('cut'|'maintain'|'bulk'), rate (kg/week), target (kg),
 *                 startW (kg, optional) }
 *   'weight'  → { history:[{d: ISO date-time, w: kg, n?: note}], height }  (unchanged format)
 *
 * Features:
 *   - Avatar (photo / emoji / initials) with accent-colour ring, name and bio
 *   - Accent colour customization (applies to the whole app via --acc)
 *   - Weight log: one entry per day (re-logging the same day replaces it), backdating, notes
 *   - Smoothed trend weight (exponential moving average) so daily water swings don't mislead
 *   - Chart with 1M / 3M / 6M / 1Y / All ranges, goal line, tap a point for details
 *   - Goal progress bar + ETA from the real trend rate (linear regression, last 28 days)
 *   - BMI, BMR (Henry/Oxford under 18, Mifflin-St Jeor 18+), estimated TDEE, and ADAPTIVE TDEE
 *     (average logged food − energy implied by trend change, needs ≥7 logged food days)
 *   - Calorie plan: cut / maintain / bulk + rate → recommended kcal & macros,
 *     one tap applies them to the daily goals used on Today and Calendar
 * ===================================================================== */

// v1.36 iOS glass design: accents come from the app palette (blue by default).
var PF_COLORS = ['#0a66f0','#5a63f2','#8a3fdc','#12b5a5','#f29d1f','#ff3b6b'];
/** The profile accent, falling back to blue when an older colour (outside the palette) is saved. */
function pfAcc(p){ var c = String((p && p.color) || '').toLowerCase(); return PF_COLORS.indexOf(c) >= 0 ? c : PF_COLORS[0]; }
var PF_EMOJI = ['', '💪','🔥','🦍','⚡️','🏋️','🥷','🐺','👑','🚀','🍗','😈'];
var PF_ACT = [[1.2,'Sedentary'],[1.375,'Light (1–3×/wk)'],[1.55,'Moderate (3–5×/wk)'],[1.725,'Very active (6–7×/wk)'],[1.9,'Athlete']];
var PF_DEFAULT = { name:'Jakov', bio:'', emoji:'', photo:'', color:'#0a66f0', sex:'m', age:17, height:178, activity:1.55, goal:'maintain', rate:0.25, target:null, startW:null };

/** Merges stored profile data with defaults (and the old height stored with weight). */
function normProfile(p){
  var o = Object.assign({}, PF_DEFAULT, p || {});
  if ((!p || !p.height) && S.height) o.height = parseFloat(S.height) || o.height;
  return o;
}

/** Applies the profile accent colour to the whole app and refreshes the avatar button. */
function applyProfileTheme(){
  var p = S.profile || PF_DEFAULT, c = pfAcc(p), st = document.documentElement.style;
  st.setProperty('--acc', c);
  st.setProperty('--glow', hexA(c, 0.12));
  var b = document.getElementById('profile-btn');
  if (b) {
    b.innerHTML = avatarInner(p, 14);
    b.style.overflow = 'hidden'; b.style.padding = '0';
  }
}
/** '#rrggbb' + alpha → rgba() string. */
function hexA(h, a){ h = (h || '#0a66f0').replace('#',''); if (h.length === 3) h = h.replace(/./g,'$&$&'); var n = parseInt(h,16); return 'rgba(' + (n>>16&255) + ',' + (n>>8&255) + ',' + (n&255) + ',' + a + ')'; }
/** Inner HTML of an avatar: photo → emoji → initials. */
function avatarInner(p, fs){
  if (p.photo) return '<img src="' + p.photo + '" style="width:100%;height:100%;object-fit:cover;display:block">';
  if (p.emoji) return '<span style="font-size:' + Math.round(fs*1.25) + 'px;line-height:1">' + p.emoji + '</span>';
  var ini = String(p.name || 'J').trim().split(/\s+/).map(function(x){ return x[0] || '' }).join('').slice(0,2).toUpperCase() || 'J';
  return '<span style="font-size:' + fs + 'px;font-weight:700;color:#fff">' + esc(ini) + '</span>';
}

/* ---------- Weight math ---------- */
function pfDay(d){ return String(d).slice(0,10); }
/** Weight entries sorted ascending, de-duplicated to one per day (latest wins). */
function pfEntries(){
  var by = {};
  (S.weightHistory || []).forEach(function(e){ if (e && e.w) by[pfDay(e.d)] = { d: pfDay(e.d), w: +e.w, n: e.n || '' }; });
  return Object.keys(by).sort().map(function(k){ return by[k]; });
}
function pfDays(a, b){ return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }
function pfAddDays(d, n){ var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0,10); }
/** Exponential moving average trend, time-aware (handles gaps between weigh-ins). */
function pfTrend(es){
  var t = null, prev = null;
  return es.map(function(e){
    if (t == null) t = e.w;
    else { var gap = Math.max(1, pfDays(prev, e.d)); var a = 1 - Math.pow(0.9, gap); t = t + a * (e.w - t); }
    prev = e.d; return { d: e.d, w: e.w, t: Math.round(t * 100) / 100, n: e.n };
  });
}
/** Trend slope in kg/week from linear regression over the last `days` days. */
function pfRate(tr, days){
  if (tr.length < 2) return null;
  var end = tr[tr.length-1].d, pts = tr.filter(function(e){ return pfDays(e.d, end) <= days; });
  if (pts.length < 2 || pfDays(pts[0].d, end) < 4) return null;
  var xs = pts.map(function(e){ return pfDays(pts[0].d, e.d); }), ys = pts.map(function(e){ return e.t; });
  var n = xs.length, mx = xs.reduce(function(a,b){return a+b},0)/n, my = ys.reduce(function(a,b){return a+b},0)/n, num = 0, den = 0;
  for (var i = 0; i < n; i++){ num += (xs[i]-mx)*(ys[i]-my); den += (xs[i]-mx)*(xs[i]-mx); }
  return den ? num / den * 7 : null;
}
/** Trend value closest to (on or before) `daysAgo` days before the last entry. */
function pfAgo(tr, daysAgo){
  if (!tr.length) return null; var end = tr[tr.length-1].d, best = null;
  tr.forEach(function(e){ if (pfDays(e.d, end) >= daysAgo) best = e; });
  return best;
}
/** BMR (kcal/day). Under 18: Henry (Oxford) equation for ages 10–18, which allows for growth.
 * 18+: Mifflin-St Jeor (validated for adults). */
function pfBmr(p, w){
  var h = p.height || 178, age = p.age || 17, f = p.sex === 'f';
  if (age < 18) return Math.round(f ? 9.39*w + 248.6*h/100 + 461.3 : 15.56*w + 265.3*h/100 + 298.8);
  return Math.round(10*w + 6.25*h - 5*age + (f ? -161 : 5));
}
/** Safe weekly rates. Under 18 the body is still growing, so cutting or bulking stays at 0.5 kg/week max. */
function pfRates(p){ return (p.age || 17) < 18 ? [0.25, 0.5] : [0.25, 0.5, 0.75]; }
/** Adaptive TDEE: avg logged intake − (trend change × 7700 kcal/kg) / days, over last 28 days. */
function pfAdaptive(tr){
  if (tr.length < 2) return null;
  var end = today(), start = pfAddDays(end, -28), sum = 0, cnt = 0;
  for (var d = start; d < end; d = pfAddDays(d, 1)) { var l = dayList(d); if (l.length) { sum += tot(l).c; cnt++; } }
  if (cnt < 7) return { need: 7 - cnt };
  var a = pfAgo(tr, 28) || tr[0], b = tr[tr.length-1], span = pfDays(a.d, b.d);
  if (span < 7) return { need: 0, short: true };
  return { v: Math.round(sum / cnt - (b.t - a.t) * 7700 / span), days: cnt, intake: Math.round(sum / cnt) };
}
function pfBmiCat(b){ return b < 18.5 ? ['Underweight','var(--c)'] : b < 25 ? ['Healthy','var(--acc)'] : b < 30 ? ['Overweight','var(--warn)'] : ['Obese','var(--over)']; }
function pfFmt(n, d){ return n == null || !isFinite(n) ? '—' : (Math.round(n * Math.pow(10, d||1)) / Math.pow(10, d||1)).toFixed(d == null ? 1 : d); }
function pfSigned(n, u){ if (n == null || !isFinite(n)) return '—'; var v = Math.round(n*10)/10; return (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1) + (u || ''); }

/* ---------- UI state ---------- */
S.pf = { range: '3m', sel: null, edit: false, all: false, logW: null, logD: null, note: '' };

/** Opens (or re-renders) the full-screen profile page. */
async function openProfile(){
  var first = S.sheet !== 'profile';
  if (first) { S.pf.sel = null; S.pf.edit = false; S.pf.all = false; S.pf.logW = null; S.pf.logD = today(); S.pf.note = ''; }
  S.profile = normProfile(S.profile);
  renderProfile(first);
  // Load the previous month too so adaptive TDEE has up to 28 days of food data
  if (first) {
    var pm = pfAddDays(today().slice(0,7) + '-01', -1).slice(0,7);
    if (!S.months[pm]) { try { await loadMonth(pm); if (S.sheet === 'profile') renderProfile(false); } catch(e){} }
  }
}

function pfCard(inner, extra){ return '<div class="pf-card"' + (extra ? ' style="' + extra + '"' : '') + '>' + inner + '</div>'; }
function pfStat(label, val, sub, color){
  return '<div class="pf-stat"><div class="pf-k">' + label + '</div><div class="pf-v"' + (color ? ' style="color:' + color + '"' : '') + '>' + val + '</div>' + (sub ? '<div class="pf-s">' + sub + '</div>' : '') + '</div>';
}

function renderProfile(animate){
  var p = S.profile, acc = pfAcc(p);
  var es = pfEntries(), tr = pfTrend(es), last = tr[tr.length-1] || null;
  var cur = last ? last.w : null, trendW = last ? last.t : null;
  var rate = pfRate(tr, 28);
  var a7 = pfAgo(tr, 7), a30 = pfAgo(tr, 30);
  var startW = p.startW || (tr[0] && tr[0].w) || null;
  var bmi = trendW && p.height ? trendW / Math.pow(p.height/100, 2) : null;
  var bmr = trendW ? pfBmr(p, trendW) : null, tdee = bmr ? Math.round(bmr * (p.activity || 1.55)) : null;
  var ad = pfAdaptive(tr), useT = ad && ad.v ? ad.v : tdee;
  var g = S.goals || GOAL;

  var h = '<div class="ov pf' + (animate ? ' pf-in' : '') + '" id="pfov"><div class="pf-wrap">';
  // Header bar
  h += '<div class="pf-top"><button class="pf-ic" onclick="closeSheet();render()" aria-label="Close">✕</button><b>Profile</b><button class="pf-ic" onclick="S.pf.edit=!S.pf.edit;renderProfile()" style="width:auto;padding:0 14px;font-size:14px;font-weight:700;color:' + acc + '">' + (S.pf.edit ? 'Done' : 'Edit') + '</button></div>';

  // HERO
  h += '<div class="pf-hero" style="background:radial-gradient(120% 90% at 50% 0%,' + hexA(acc,0.28) + ',transparent 70%)">' +
    '<div class="pf-av" onclick="document.getElementById(\'pf-file\').click()" style="background:conic-gradient(' + acc + ',' + hexA(acc,0.25) + ',' + acc + ')"><div class="pf-av-in">' + avatarInner(p, 38) + '</div><div class="pf-cam">📷</div></div>' +
    '<input type="file" id="pf-file" accept="image/*" style="display:none" onchange="pfPhoto(this)">' +
    '<div class="pf-name">' + esc(p.name || 'You') + '</div>' +
    '<div class="pf-sub">' + (p.age ? p.age + ' y · ' : '') + (p.height ? p.height + ' cm · ' : '') + ({cut:'Cutting',maintain:'Maintaining',bulk:'Bulking'})[p.goal] + '</div>' +
    (p.bio ? '<div class="pf-bio">' + esc(p.bio) + '</div>' : '') +
    '<div class="pf-chips">' +
      '<span class="pf-chip"><b>' + (trendW ? pfFmt(trendW) : '—') + '</b> kg trend</span>' +
      '<span class="pf-chip"><b>' + es.length + '</b> weigh-ins</span>' +
      '<span class="pf-chip"><b>' + pfStreak(es) + '</b> day streak</span>' +
    '</div></div>';

  // CUSTOMIZE (edit mode)
  if (S.pf.edit) {
    var sw = PF_COLORS.map(function(c){ return '<button class="pf-sw' + (c === acc ? ' on' : '') + '" style="background:' + c + '" onclick="pfSet(\'color\',\'' + c + '\')"></button>'; }).join('');
    var em = PF_EMOJI.map(function(e){ return '<button class="pf-em' + ((p.emoji||'') === e && !p.photo ? ' on' : '') + '" onclick="pfEmoji(\'' + e + '\')">' + (e || '<span style="font-size:12px;font-weight:800">' + esc(String(p.name||'J').slice(0,1).toUpperCase()) + '</span>') + '</button>'; }).join('');
    h += '<div class="pf-sec">Customize</div>' + pfCard(
      '<label style="margin-top:0">Name</label><input id="pf-name" value="' + esc(p.name || '') + '" maxlength="24" onchange="pfSet(\'name\',this.value.trim())">' +
      '<label>Bio / motto</label><input id="pf-bio" value="' + esc(p.bio || '') + '" maxlength="60" placeholder="e.g. Road to 80 kg lean" onchange="pfSet(\'bio\',this.value.trim())">' +
      '<label>Accent colour</label><div class="pf-row-wrap">' + sw + '</div>' +
      '<label>Avatar</label><div class="pf-row-wrap">' + em + '</div>' +
      '<div class="pf-row-wrap" style="margin-top:10px"><button class="pf-mini" onclick="document.getElementById(\'pf-file\').click()">📷 Upload photo</button>' + (p.photo ? '<button class="pf-mini" style="color:var(--over)" onclick="pfSet(\'photo\',\'\')">Remove photo</button>' : '') + '</div>'
    ) +
    '<div class="pf-sec">Body</div>' + pfCard(
      '<div class="seg" style="margin-bottom:6px"><button class="' + (p.sex !== 'f' ? 'on' : '') + '" onclick="pfSet(\'sex\',\'m\')">Male</button><button class="' + (p.sex === 'f' ? 'on' : '') + '" onclick="pfSet(\'sex\',\'f\')">Female</button></div>' +
      '<div class="g"><div><label>Age</label><input type="number" inputmode="numeric" value="' + (p.age || '') + '" onchange="pfSet(\'age\',num(this.value))"></div>' +
      '<div><label>Height (cm)</label><input type="number" inputmode="decimal" value="' + (p.height || '') + '" onchange="pfSet(\'height\',num(this.value))"></div></div>' +
      '<label>Activity level</label><select onchange="pfSet(\'activity\',parseFloat(this.value))">' + PF_ACT.map(function(x){ return '<option value="' + x[0] + '"' + (Math.abs(x[0] - p.activity) < 0.01 ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<div class="g"><div><label>Start weight</label><input type="number" inputmode="decimal" step="0.1" placeholder="' + (tr[0] ? tr[0].w : '') + '" value="' + (p.startW || '') + '" onchange="pfSet(\'startW\',num(this.value)||null)"></div>' +
      '<div><label>Target weight</label><input type="number" inputmode="decimal" step="0.1" placeholder="—" value="' + (p.target || '') + '" onchange="pfSet(\'target\',num(this.value)||null)"></div></div>'
    );
  }

  // WEIGHT OVERVIEW
  var d7 = a7 && last ? last.t - a7.t : null, d30 = a30 && last ? last.t - a30.t : null, dAll = startW && trendW ? trendW - startW : null;
  var wantDown = p.target && startW ? p.target < startW : p.goal === 'cut';
  function col(v){ if (v == null || Math.abs(v) < 0.05) return 'var(--mut)'; return (v < 0) === wantDown ? 'var(--acc)' : 'var(--warn)'; }
  h += '<div class="pf-sec">Weight</div>';
  var top = '<div style="display:flex;justify-content:space-between;align-items:flex-end">' +
    '<div><div class="pf-k">Trend weight</div><div class="pf-big">' + (trendW ? pfFmt(trendW) : '—') + '<small> kg</small></div>' +
    '<div class="pf-s">Last weigh-in ' + (last ? '<b style="color:var(--fg)">' + pfFmt(cur) + ' kg</b> · ' + pfRel(last.d) : '—') + '</div></div>' +
    '<div style="text-align:right"><div class="pf-k">Weekly rate</div><div style="font-size:22px;font-weight:800;color:' + col(rate) + '">' + (rate == null ? '—' : pfSigned(rate, '')) + '<small style="font-size:12px;color:var(--mut)"> kg/wk</small></div></div></div>' +
    '<div class="pf-3">' + pfStat('7 days', pfSigned(d7, ' kg'), '', col(d7)) + pfStat('30 days', pfSigned(d30, ' kg'), '', col(d30)) + pfStat('Total', pfSigned(dAll, ' kg'), startW ? 'from ' + pfFmt(startW) : '', col(dAll)) + '</div>';
  // Goal progress
  if (p.target && startW && trendW) {
    var total = p.target - startW, done = trendW - startW, pct = total ? Math.max(0, Math.min(100, done / total * 100)) : 100, left = p.target - trendW;
    var eta = '';
    if (Math.abs(left) < 0.2) eta = '🎉 Goal reached!';
    else if (rate && (left < 0) === (rate < 0) && Math.abs(rate) > 0.02) { var wks = Math.abs(left / rate), dd = pfAddDays(today(), Math.round(wks * 7)); eta = 'ETA <b style="color:var(--fg)">' + new Date(dd + 'T12:00:00').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'}) + '</b> · ~' + Math.ceil(wks) + ' wks'; }
    else eta = 'Trend is not moving toward the goal yet';
    top += '<div style="margin-top:16px"><div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--mut);margin-bottom:6px"><span>' + pfFmt(startW) + ' kg</span><span style="color:' + acc + '">' + Math.round(pct) + '% · ' + pfSigned(left, ' kg') + ' to go</span><span>🎯 ' + pfFmt(p.target) + ' kg</span></div>' +
      '<div class="pf-bar"><i style="width:' + pct + '%;background:linear-gradient(90deg,' + hexA(acc,0.55) + ',' + acc + ')"></i></div><div class="pf-s" style="margin-top:6px">' + eta + '</div></div>';
  } else {
    top += '<button class="pf-mini" style="margin-top:14px" onclick="S.pf.edit=true;renderProfile();document.getElementById(\'pfov\').scrollTop=0">🎯 Set a target weight</button>';
  }
  h += pfCard(top);

  // CHART
  h += pfCard(pfChart(tr, p, acc), 'padding:16px 12px 12px');

  // LOG WEIGHT
  var lw = S.pf.logW != null ? S.pf.logW : (cur || 70), ld = S.pf.logD || today();
  var exists = es.some(function(e){ return e.d === ld; });
  h += pfCard(
    '<div style="display:flex;justify-content:space-between;align-items:center"><div class="pf-k" style="margin:0">Log weight</div><input type="date" value="' + ld + '" max="' + today() + '" onchange="S.pf.logD=this.value||today();renderProfile()" class="pf-date"></div>' +
    '<div class="pf-step"><button onclick="pfStep(-0.1)">−</button><div><input id="pf-w" type="number" inputmode="decimal" step="0.1" value="' + pfFmt(lw) + '" onchange="S.pf.logW=num(this.value)||S.pf.logW"><span>kg</span></div><button onclick="pfStep(0.1)">+</button></div>' +
    '<input id="pf-note" placeholder="Note (optional) — e.g. after refeed, morning, fasted" value="' + esc(S.pf.note || '') + '" maxlength="60" onchange="S.pf.note=this.value" style="font-size:14px;padding:11px 14px">' +
    '<button class="btn" style="margin-top:12px;background:' + acc + ';box-shadow:0 4px 16px ' + hexA(acc,0.3) + '" onclick="pfLog()">' + (exists ? 'Update ' + (ld === today() ? 'today' : ld) : 'Save weigh-in') + '</button>' +
    '<div id="pf-msg" class="pf-s" style="text-align:center;margin-top:8px;min-height:14px"></div>'
  );

  // INSIGHTS
  h += '<div class="pf-sec">Insights</div>';
  var bc = bmi ? pfBmiCat(bmi) : null;
  var adTxt = ad && ad.v ? '<b>' + ad.v + '</b>' : '—', adSub = ad && ad.v ? 'from ' + ad.days + ' food days · avg ' + ad.intake + ' in' : ad && ad.need ? 'log food ' + ad.need + ' more days' : 'need 7+ days of weigh-ins';
  h += '<div class="pf-grid">' +
    pfStat('BMI', bmi ? pfFmt(bmi) : '—', bc ? bc[0] : 'add height', bc ? bc[1] : null) +
    pfStat('BMR', bmr ? bmr : '—', (p.age || 17) < 18 ? 'kcal at rest · teen formula' : 'kcal at rest') +
    pfStat('TDEE (formula)', tdee ? tdee : '—', 'kcal / day') +
    pfStat('TDEE (adaptive)', adTxt, adSub, ad && ad.v ? acc : null) +
    pfStat('Lowest', es.length ? pfFmt(Math.min.apply(null, es.map(function(e){return e.w}))) + ' kg' : '—', '') +
    pfStat('Highest', es.length ? pfFmt(Math.max.apply(null, es.map(function(e){return e.w}))) + ' kg' : '—', '') +
  '</div>';

  // CALORIE PLAN
  var rates = pfRates(p), rateU = Math.min(p.rate || 0.25, rates[rates.length-1]);
  var delta = p.goal === 'cut' ? -Math.round(rateU * 7700 / 7) : p.goal === 'bulk' ? Math.round(rateU * 7700 / 7) : 0;
  var rec = useT ? Math.round((useT + delta) / 10) * 10 : null;
  // Never recommend eating below BMR × 1.2 (resting needs + a little daily movement)
  var floor = bmr ? Math.round(bmr * 1.2 / 10) * 10 : 0, floored = rec && floor && rec < floor;
  if (floored) rec = floor;
  var bw = trendW || 70, rp = Math.round(bw * (p.goal === 'cut' ? 2.2 : 2.0)), rf = Math.round(bw * 0.8), rcb = rec ? Math.max(0, Math.round((rec - rp*4 - rf*9) / 4)) : null;
  h += '<div class="pf-sec">Calorie plan</div>' + pfCard(
    '<div class="seg">' + ['cut','maintain','bulk'].map(function(k){ return '<button class="' + (p.goal === k ? 'on' : '') + '" onclick="pfSet(\'goal\',\'' + k + '\')">' + ({cut:'Cut',maintain:'Maintain',bulk:'Lean bulk'})[k] + '</button>'; }).join('') + '</div>' +
    (p.goal !== 'maintain' ? '<div class="pf-row-wrap" style="margin-bottom:14px">' + rates.map(function(x){ return '<button class="pf-mini' + (rateU === x ? ' on' : '') + '" style="' + (rateU === x ? 'background:' + hexA(acc,0.2) + ';color:' + acc + ';border-color:' + acc : '') + '" onclick="pfSet(\'rate\',' + x + ')">' + (p.goal === 'cut' ? '−' : '+') + x + ' kg/wk</button>'; }).join('') + '</div>' : '') +
    '<div style="display:flex;justify-content:space-between;align-items:flex-end"><div><div class="pf-k">Recommended</div><div class="pf-big" style="color:' + acc + '">' + (rec || '—') + '<small> kcal</small></div><div class="pf-s">Based on ' + (ad && ad.v ? 'adaptive' : 'formula') + ' TDEE ' + (useT || '—') + (delta ? ' ' + (delta > 0 ? '+' : '−') + ' ' + Math.abs(delta) : '') + (floored ? ' · raised to the safe minimum' : '') + '</div></div>' +
    '<div style="text-align:right"><div class="pf-k">Current goal</div><div style="font-size:20px;font-weight:800">' + g.c + '</div><div class="pf-s">' + g.p + 'P · ' + g.cb + 'C · ' + g.f + 'F</div></div></div>' +
    '<div class="pf-s" style="margin-top:10px">This goal is for <b>food only</b>. TDEE already includes your usual workouts and steps, so burned calories are shown next to it, not added to it.</div>' +
    (rec ? '<div class="pf-3" style="margin-top:14px">' + pfStat('Protein', rp + ' g', '', 'var(--p)') + pfStat('Carbs', rcb + ' g', '', 'var(--c)') + pfStat('Fat', rf + ' g', '', 'var(--f)') + '</div>' +
      '<button class="btn" style="margin-top:14px;background:' + acc + ';box-shadow:0 4px 16px ' + hexA(acc,0.3) + '" onclick="pfApply(' + rec + ',' + rp + ',' + rcb + ',' + rf + ')">Apply to daily goals</button>' : '<div class="pf-s" style="margin-top:10px">Log a weigh-in to get a recommendation.</div>')
  );

  // HISTORY
  h += '<div class="pf-sec">History</div>';
  if (!tr.length) h += pfCard('<div class="pf-s" style="text-align:center;padding:10px">No weigh-ins yet. Log your first one above.</div>');
  else {
    var rev = tr.slice().reverse(), shown = S.pf.all ? rev : rev.slice(0, 14), lastMonth = '', rows = '';
    shown.forEach(function(e, i){
      var prev = rev[i+1], diff = prev ? e.w - prev.w : null, mo = e.d.slice(0,7);
      if (mo !== lastMonth) { lastMonth = mo; rows += '<div class="pf-mo">' + new Date(e.d + 'T12:00:00').toLocaleDateString('en-GB', {month:'long', year:'numeric'}) + '</div>'; }
      rows += '<div class="pf-hr"><div><div style="font-weight:700">' + new Date(e.d + 'T12:00:00').toLocaleDateString('en-GB', {weekday:'short', day:'numeric', month:'short'}) + '</div>' + (e.n ? '<div class="pf-s">' + esc(e.n) + '</div>' : '<div class="pf-s">trend ' + pfFmt(e.t) + '</div>') + '</div>' +
        '<div style="display:flex;align-items:center;gap:10px"><span style="font-size:12px;font-weight:700;color:' + col(diff) + '">' + (diff == null ? '' : pfSigned(diff, '')) + '</span><b style="font-size:16px">' + pfFmt(e.w) + '</b>' +
        '<button class="pf-del" onclick="pfDelete(\'' + e.d + '\')" aria-label="Delete">✕</button></div></div>';
    });
    if (rev.length > 14) rows += '<button class="pf-mini" style="width:100%;margin-top:10px" onclick="S.pf.all=!S.pf.all;renderProfile()">' + (S.pf.all ? 'Show less' : 'Show all ' + rev.length) + '</button>';
    h += pfCard(rows, 'padding:6px 18px 14px');
  }
  h += '<div class="today-version" style="margin-top:20px">Tracker ' + CURRENT_VERSION + '</div>';
  h += '</div></div>';

  var old = document.getElementById('pfov'), sc = old ? old.scrollTop : 0;
  $('modal').innerHTML = h; S.sheet = 'profile';
  if (sc) document.getElementById('pfov').scrollTop = sc;
}

/** Weight chart SVG with range selector, trend line, raw dots, goal line and tap-to-inspect. */
function pfChart(tr, p, acc){
  var ranges = [['1m','1M',31],['3m','3M',92],['6m','6M',183],['1y','1Y',366],['all','All',99999]];
  var rg = ranges.filter(function(x){ return x[0] === S.pf.range; })[0] || ranges[1];
  var seg = '<div class="pf-rg">' + ranges.map(function(x){ return '<button class="' + (x[0] === rg[0] ? 'on' : '') + '" onclick="S.pf.range=\'' + x[0] + '\';S.pf.sel=null;renderProfile()">' + x[1] + '</button>'; }).join('') + '</div>';
  var end = today(), pts = tr.filter(function(e){ return pfDays(e.d, end) <= rg[2]; });
  if (pts.length < 1) return seg + '<div class="pf-s" style="text-align:center;padding:40px 0">No weigh-ins in this range</div>';
  var W = 340, H = 190, L = 34, R = 10, T = 14, B = 24;
  var startD = pts[0].d; // zoom to the data inside the range
  var spanD = Math.max(1, pfDays(startD, end));
  var vals = pts.map(function(e){ return e.w; }).concat(pts.map(function(e){ return e.t; }));
  if (p.target) vals.push(p.target);
  var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
  if (mx - mn < 2) { var mid = (mx + mn) / 2; mn = mid - 1; mx = mid + 1; }
  mn = Math.floor(mn - 0.3); mx = Math.ceil(mx + 0.3);
  function X(d){ return L + pfDays(startD, d) / spanD * (W - L - R); }
  function Y(v){ return T + (mx - v) / (mx - mn) * (H - T - B); }
  var grid = '', step = (mx - mn) / 4;
  for (var i = 0; i <= 4; i++) { var v = mn + step * i, y = Y(v); grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="rgba(20,20,20,0.06)"/><text x="' + (L - 6) + '" y="' + (y + 3).toFixed(1) + '" font-size="9" fill="var(--mut)" text-anchor="end">' + v.toFixed(1) + '</text>'; }
  // x labels: start, middle, end
  var xl = [startD, pfAddDays(startD, Math.round(spanD / 2)), end].map(function(d, i){ return '<text x="' + X(d).toFixed(1) + '" y="' + (H - 6) + '" font-size="9" fill="var(--mut)" text-anchor="' + (['start','middle','end'][i]) + '">' + new Date(d + 'T12:00:00').toLocaleDateString('en-GB', {day:'numeric', month:'short'}) + '</text>'; }).join('');
  var line = pts.map(function(e, i){ return (i ? 'L' : 'M') + X(e.d).toFixed(1) + ' ' + Y(e.t).toFixed(1); }).join(' ');
  var area = pts.length > 1 ? line + ' L' + X(pts[pts.length-1].d).toFixed(1) + ' ' + (H - B) + ' L' + X(pts[0].d).toFixed(1) + ' ' + (H - B) + ' Z' : '';
  var goal = p.target ? '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(p.target).toFixed(1) + '" y2="' + Y(p.target).toFixed(1) + '" stroke="' + acc + '" stroke-dasharray="4 4" stroke-opacity="0.7"/><text x="' + (W - R) + '" y="' + (Y(p.target) - 4).toFixed(1) + '" font-size="9" font-weight="700" fill="' + acc + '" text-anchor="end">🎯 ' + p.target + '</text>' : '';
  var dots = pts.map(function(e, i){
    var s = S.pf.sel === e.d;
    return '<circle cx="' + X(e.d).toFixed(1) + '" cy="' + Y(e.w).toFixed(1) + '" r="' + (s ? 5 : 3) + '" fill="' + (s ? 'var(--fg)' : 'rgba(20,20,20,0.45)') + '"/>' +
      '<rect x="' + (X(e.d) - 9).toFixed(1) + '" y="' + T + '" width="18" height="' + (H - T - B) + '" fill="transparent" onclick="S.pf.sel=\'' + e.d + '\';renderProfile()"/>';
  }).join('');
  var sel = pts.filter(function(e){ return e.d === S.pf.sel; })[0] || pts[pts.length-1];
  var selLine = S.pf.sel ? '<line x1="' + X(sel.d).toFixed(1) + '" x2="' + X(sel.d).toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="rgba(20,20,20,0.25)"/>' : '';
  var head = '<div style="display:flex;justify-content:space-between;align-items:flex-start;padding:0 6px 8px"><div><div class="pf-k">' + new Date(sel.d + 'T12:00:00').toLocaleDateString('en-GB', {weekday:'short', day:'numeric', month:'short', year:'numeric'}) + '</div>' +
    '<div style="font-size:22px;font-weight:800">' + pfFmt(sel.w) + ' <small style="font-size:12px;color:var(--mut)">kg</small> <span style="font-size:13px;color:' + acc + ';font-weight:700">trend ' + pfFmt(sel.t) + '</span></div>' + (sel.n ? '<div class="pf-s">' + esc(sel.n) + '</div>' : '') + '</div>' + seg + '</div>';
  return head + '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block"><defs><linearGradient id="pfg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + acc + '" stop-opacity="0.35"/><stop offset="1" stop-color="' + acc + '" stop-opacity="0"/></linearGradient></defs>' +
    grid + xl + (area ? '<path d="' + area + '" fill="url(#pfg)"/>' : '') + goal + selLine +
    '<path d="' + line + '" fill="none" stroke="' + acc + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' + dots + '</svg>' +
    '<div class="pf-s" style="padding:6px 6px 0;display:flex;gap:14px"><span><i class="pf-lg" style="background:rgba(20,20,20,0.45)"></i>Weigh-ins</span><span><i class="pf-lg" style="background:' + acc + '"></i>Trend</span>' + (p.target ? '<span><i class="pf-lg" style="background:transparent;border:1px dashed ' + acc + '"></i>Target</span>' : '') + '</div>';
}

/* ---------- Helpers & actions ---------- */
function pfRel(d){ var n = pfDays(d, today()); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; }
/** Consecutive days (ending today or yesterday) with a weigh-in. */
function pfStreak(es){
  var set = {}; es.forEach(function(e){ set[e.d] = 1; });
  var d = today(); if (!set[d]) d = pfAddDays(d, -1);
  var n = 0; while (set[d]) { n++; d = pfAddDays(d, -1); } return n;
}
/** Saves one profile field, re-applies theme and re-renders. */
function pfSet(k, v){
  S.profile = normProfile(S.profile); S.profile[k] = v;
  if (k === 'height') S.height = v;
  save('profile', S.profile); applyProfileTheme(); renderProfile();
}
function pfEmoji(e){ S.profile.emoji = e; S.profile.photo = ''; save('profile', S.profile); applyProfileTheme(); renderProfile(); }
/** Reads an image, crops it square and shrinks it to 256px JPEG before saving (keeps sync small). */
function pfPhoto(inp){
  var f = inp.files && inp.files[0]; if (!f) return;
  var img = new Image(), url = URL.createObjectURL(f);
  img.onload = function(){
    var s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 256;
    c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
    URL.revokeObjectURL(url); pfSet('photo', c.toDataURL('image/jpeg', 0.82));
  };
  img.src = url;
}
function pfStep(d){
  var el = document.getElementById('pf-w'), v = num(el && el.value) || S.pf.logW || 70;
  v = Math.round((v + d) * 10) / 10; S.pf.logW = v; if (el) el.value = v.toFixed(1);
}
/** Logs (or replaces) the weigh-in for the selected date. */
async function pfLog(){
  var w = num(document.getElementById('pf-w').value), d = S.pf.logD || today();
  var note = (document.getElementById('pf-note').value || '').trim();
  if (!w || w < 25 || w > 350) { document.getElementById('pf-msg').textContent = 'Enter a valid weight'; return; }
  var list = (S.weightHistory || []).filter(function(e){ return pfDay(e.d) !== d; });
  var iso = d === today() ? new Date().toISOString() : d + 'T08:00:00.000Z';
  var e = { d: iso, w: w }; if (note) e.n = note;
  list.push(e); list.sort(function(a, b){ return a.d < b.d ? -1 : 1; });
  S.weightHistory = list; S.pf.logW = w; S.pf.note = ''; S.pf.sel = null;
  await save('weight', { history: list, height: S.profile.height || S.height }, 'weight');
  renderProfile();
  var m = document.getElementById('pf-msg'); if (m) { m.style.color = 'var(--acc)'; m.innerHTML = 'Saved ' + w.toFixed(1) + ' kg ' + syncMark('weight'); }
  if (navigator.vibrate) try { navigator.vibrate(10) } catch(x){}
}
/** Deletes the weigh-in(s) for one day (asks first). */
function pfDelete(d){
  if (!confirm('Delete weigh-in from ' + d + '?')) return;
  S.weightHistory = (S.weightHistory || []).filter(function(e){ return pfDay(e.d) !== d; });
  save('weight', { history: S.weightHistory, height: S.profile.height || S.height });
  if (S.pf.sel === d) S.pf.sel = null; renderProfile();
}
/** Writes the recommended plan into the daily goals (used by Today + Calendar). */
async function pfApply(c, p, cb, f){
  if (!confirm('Set daily goals to ' + c + ' kcal · ' + p + 'P / ' + cb + 'C / ' + f + 'F?')) return;
  S.goals = { c: c, p: p, cb: cb, f: f }; await save('goals', S.goals, 'goals'); renderProfile(); render();
}
