/* =====================================================================
 * NUTRITION GUIDE FEATURES (v1.35)
 * ---------------------------------------------------------------------
 * Ideas from "Praktični vodič za održivu prehranu" turned into app features.
 *
 * PHONE + DESKTOP
 *   Good day checklist: the guide's "minimum standard for a good day".
 *   Six items; some tick themselves from the day's data (calories, protein,
 *   fruit/veg, water), the rest are ticked by hand. A day with all six is a
 *   "good day": it gets a gold dot on the calendars and the week strip, and
 *   good days in a row make the good-day streak.
 *
 *   Water tracker (desktop since v1.35, phone Today + Calendar day since v1.41).
 *
 * DESKTOP ONLY (for testing on a bigger screen first)
 *   Fibre, plate builder (protein / carbs / veg / fat per meal)
 *   with hand-portion quick add, the guide's quick meals in My meals, a
 *   hidden-calorie hint in the add sheet, calm messages after an over-goal day,
 *   meal prep + shopping list, waist + progress photos, tip of the day.
 *
 * Storage (save()/load() → localStorage + Gist, see sync.js):
 *   'habits' → { days: { 'YYYY-MM-DD': { k: { itemKey: 1 }, w: water ml } },
 *               shop: [{ id, n, done }], waist: [{ d, cm }] }
 *   'photos' → { list: [{ id, d, img (small JPEG data URL) }] }  (desktop only,
 *               loaded when the dashboard opens so the phone start stays light)
 *   Food entries can carry two optional fields: fi (fibre g) and g (plate parts,
 *   a string made of p c v f, set by hand; without it the parts are guessed).
 * ===================================================================== */

/* ---------- Data ---------- */
function habits(){ if (!S.habits || typeof S.habits !== 'object') S.habits = {}; if (!S.habits.days) S.habits.days = {}; return S.habits; }
function habDay(d, make){ var H = habits(); if (!H.days[d] && make) H.days[d] = {}; return H.days[d] || {}; }
function saveHabits(mark){ return save('habits', habits(), mark); }

/* ---------- Plate parts (protein / carbs / veg-fruit / fat) ---------- */
var PLATE = [['p', 'Protein', 'var(--p)'], ['c', 'Carbs', 'var(--c)'], ['v', 'Veg / fruit', 'var(--acc)'], ['f', 'Fat', 'var(--f)']];
var VEG_WORDS = /salad|salat|vegetab|povr[cć]|veg\b|brocc|brokul|paprik|pepper|tomat|raj[cč]ic|cucumb|krastav|zucchin|tikvic|kupus|cabbag|mahun|spinach|[sš]pinat|carrot|mrkv|lettuce|onion|\bluk\b|mushroom|gljiv|cauliflower|cvjeta|pumpkin|bundev|fruit|vo[cć]e|apple|jabuk|banan|orange|naran[cč]|berr|borovnic|jagod|grape|gro[zž][dđ]|kiwi|pear\b|kru[sš]k|peach|breskv|plum|[sš]ljiv|mango|pineapple|ananas|melon|lubenic|dinj|cherr|[cč]ere[sš]|tre[sš]nj|avocado|avokad|lentil|le[cć]a|chickpea|slanutak|\bbeans?\b|\bgrah\b|peas\b|gra[sš]ak|hand portion: veg/i;
/** Plate parts of one food entry: the user's own choice (e.g) or a guess from macros and name. */
function plateParts(e){
  if (typeof e.g === 'string') return e.g;
  var k = e.c || (e.p * 4 + e.cb * 4 + e.f * 9) || 1, s = '';
  if (e.p >= 10 && e.p * 4 >= k * 0.25) s += 'p';
  if (e.cb >= 15 && e.cb * 4 >= k * 0.35) s += 'c';
  if (VEG_WORDS.test(e.n || '')) s += 'v';
  if (e.f >= 8 && e.f * 9 >= k * 0.35) s += 'f';
  return s;
}
function dayHasVeg(d){ return dayList(d).some(function(e){ return plateParts(e).indexOf('v') >= 0; }); }
function dayFibre(d){ return dayList(d).reduce(function(a, e){ return a + (+e.fi || 0); }, 0); }

/* ---------- Water ---------- */
function bodyKg(){ try { var tr = pfTrend(pfEntries()); if (tr.length) return tr[tr.length - 1].t; } catch(e){} return 71; }
/** Guide: about 1 L per 25–30 kg of body weight. Target = the middle (27.5 kg), rounded to 100 ml. */
function waterTarget(){ return Math.round(bodyKg() / 27.5 * 10) * 100; }
function waterMl(d){ return +habDay(d).w || 0; }

/* ---------- Good day ---------- */
var GD_ITEMS = [
  { k: 'cal', t: 'Calories roughly on target', s: 'or at least kept portions in check' },
  { k: 'pro', t: 'Enough protein' },
  { k: 'veg', t: 'Fruit or veg during the day' },
  { k: 'wat', t: 'Drank enough' },
  { k: 'fill', t: 'Mostly filling, good-quality food' },
  { k: 'back', t: 'Off-plan food stayed one meal', s: 'not the whole day' }
];
/** Items that tick themselves from the day's data. Returns true/false. */
function gdAuto(k, d){
  var l = dayList(d); if (!l.length && k !== 'wat') return false;
  var t = tot(l), g = S.goals || GOAL;
  if (k === 'cal') return t.c >= g.c * 0.85 && t.c <= g.c * 1.1;
  if (k === 'pro') return t.p >= g.p * 0.9;
  if (k === 'veg') return dayHasVeg(d);
  if (k === 'wat') return waterMl(d) >= waterTarget();
  return false;
}
function gdItemDone(k, d){ var m = habDay(d).k || {}; return !!m[k] || gdAuto(k, d); }
function gdCount(d){ return GD_ITEMS.filter(function(it){ return gdItemDone(it.k, d); }).length; }
/** True when every item of the checklist is done for that day. */
function isGoodDay(d){ return d <= today() && gdCount(d) === GD_ITEMS.length; }
/** Good days in a row, ending today (or yesterday while today is still open). */
function gdStreak(){ var d = today(); if (!isGoodDay(d)) d = pfAddDays(d, -1); var n = 0; while (n < 400 && isGoodDay(d)) { n++; d = pfAddDays(d, -1); } return n; }
function gdToggle(k, d){
  var day = habDay(d, true); day.k = day.k || {};
  if (day.k[k]) delete day.k[k]; else day.k[k] = 1;
  saveHabits('gd'); render();
}
/** The Good day card (phone Today, phone Calendar day, desktop day panel). */
function goodDayHtml(d){
  if (d > today()) return '';
  var n = gdCount(d), all = n === GD_ITEMS.length, st = gdStreak(), dq = qa(d);
  var rows = GD_ITEMS.map(function(it){
    var auto = gdAuto(it.k, d), on = auto || !!(habDay(d).k || {})[it.k];
    return '<button class="gd-row' + (on ? ' on' : '') + (auto ? ' auto' : '') + '"' + (auto ? ' disabled title="Ticked from what you logged"' : ' onclick="gdToggle(\'' + it.k + '\',\'' + dq + '\')"') + '>' +
      '<i class="gd-box">' + (on ? '✓' : '') + '</i><span class="gd-t">' + it.t + (it.s ? '<small>' + it.s + '</small>' : '') + '</span>' + (auto ? '<em>auto</em>' : '') + '</button>';
  }).join('');
  return '<div class="sec gd-sec">Good day' + syncMark('gd') + '</div><div class="card gd' + (all ? ' done' : '') + '">' +
    '<div class="gd-h"><div><b>' + (all ? '⭐ Good day!' : n + ' of ' + GD_ITEMS.length + ' done') + '</b><span>' + (all ? 'Everything on the list is done.' : 'Not about perfect, just good enough to repeat.') + '</span></div>' +
    '<div class="gd-st" title="Good days in a row"><b>' + st + '</b><span>streak</span></div></div>' +
    '<div class="gd-prog"><i style="width:' + Math.round(n / GD_ITEMS.length * 100) + '%"></i></div>' + rows + '</div>';
}

/* ===================== DESKTOP ONLY ===================== */

/* ---------- Tip of the day ---------- */
var GD_TIPS = [
  'One day is not a result. The trend over a few weeks is.',
  'Carbs don\'t make you fat. Gaining fat comes from eating more than you burn over time.',
  'Eating after 6 pm is fine. The clock doesn\'t change your energy balance.',
  'Fruit doesn\'t get more fattening after sunset.',
  'Sweating a lot isn\'t burning fat. Sweat cools you down.',
  'Ab exercises make the core stronger, but don\'t burn belly fat on their own.',
  'Healthy food still has calories. Nuts, oil and peanut butter add up fast.',
  'Drinks count too. Juice and soda can add a lot of calories without you noticing.',
  'You don\'t need 5–6 meals a day. Total intake matters more than the number of meals.',
  'Eating as little as possible isn\'t faster. Too big a deficit hurts training, recovery and sticking to the plan.',
  'Pizza or a burger now and then fits a good diet. Just not every day.',
  'Ate too much? Don\'t skip meals tomorrow. Go back to normal at the next meal.',
  'Missed a workout? Don\'t make up for it. Just do the next one.',
  'Hungry all the time? Add volume: veg, fruit, potatoes, lean protein, and check your sleep.',
  'Detox drinks only detox your wallet. Your liver and kidneys already do that job.',
  'Protein right after training isn\'t urgent. Total protein over the day matters more.',
  'Change one thing at a time. If you slip, go back at the next meal.',
  'The best diet isn\'t one you can follow for 7 days. It\'s one you can follow for months.'
];
function deskTip(){
  var d = new Date(today() + 'T12:00:00'), n = Math.floor((d - new Date(d.getFullYear(), 0, 1)) / 864e5);
  return '<div class="card gd-tip"><span class="gd-tip-k">💡 Tip of the day</span>' + GD_TIPS[n % GD_TIPS.length] + '</div>';
}

/* ---------- Calm messages (used in Insights) ---------- */
/** Extra insight lines from the guide: no compensating after a big day, and give the plan time. */
function guideInsights(){
  var out = [], y = pfAddDays(today(), -1), l = dayList(y), g = S.goals || GOAL;
  if (l.length && tot(l).c > g.c * 1.1) out.push('🌱 Yesterday went over your goal. That\'s fine: no need to eat less or skip meals today. Just go back to your normal plan at the next meal.');
  return out;
}
/** Days of weigh-ins behind the trend (the guide: judge the plan after a few weeks, not two days). */
function trendDays(){ var es = pfEntries(); return es.length ? pfDays(es[0].d, today()) : 0; }

/* ---------- Water card ---------- */
function waterAdd(d, ml){
  var day = habDay(d, true); day.w = Math.max(0, Math.min(8000, (+day.w || 0) + ml));
  saveHabits('wat'); render();
}
function deskWater(d){
  var w = waterMl(d), t = waterTarget(), kg = bodyKg(), lo = Math.round(kg / 30 * 10) / 10, hi = Math.round(kg / 25 * 10) / 10, dq = qa(d);
  var pc = Math.min(100, w / t * 100), cups = '';
  for (var i = 0; i < Math.ceil(t / 250); i++) cups += '<i class="' + (w >= (i + 1) * 250 ? 'on' : w > i * 250 ? 'half' : '') + '"></i>';
  return dkCard('Water' + syncMark('wat'), '<span class="dk-mut">goal ' + (t / 1000).toFixed(1) + ' L</span>',
    '<div class="wt-top"><div class="wt-big">' + (w / 1000).toFixed(2).replace(/0$/, '') + '<small> L</small></div>' +
    '<div class="wt-btns"><button class="dk-btn" onclick="waterAdd(\'' + dq + '\',-250)" title="Remove a glass">−</button><button class="dk-btn" onclick="waterAdd(\'' + dq + '\',250)">+ Glass <small>250 ml</small></button><button class="dk-btn" onclick="waterAdd(\'' + dq + '\',500)">+ Bottle <small>500 ml</small></button></div></div>' +
    '<div class="wt-bar"><i style="width:' + pc + '%"></i></div><div class="wt-cups">' + cups + '</div>' +
    '<div class="dk-foot">About 1 L per 25–30 kg of body weight, so ' + lo + '–' + hi + ' L for you. Drink more on training days and when it\'s hot.</div>');
}

/** Phone water card (v1.41): same data as the desktop card, with big thumb-sized buttons. */
function waterHtml(d){
  if (d > today()) return '';
  var w = waterMl(d), t = waterTarget(), dq = qa(d), pc = Math.min(100, w / t * 100), cups = '', left = Math.max(0, t - w);
  for (var i = 0; i < Math.ceil(t / 250); i++) cups += '<i class="' + (w >= (i + 1) * 250 ? 'on' : w > i * 250 ? 'half' : '') + '"></i>';
  return '<div class="sec"><span>Water' + syncMark('wat') + '</span><span class="sec-r">goal ' + (t / 1000).toFixed(1) + ' L</span></div>' +
    '<div class="card wt-card' + (w >= t ? ' done' : '') + '"><div class="wt-top"><div class="wt-big">' + (w / 1000).toFixed(2).replace(/0$/, '') + '<small> L</small></div>' +
    '<div class="wt-left">' + (w >= t ? 'Goal reached' : (left >= 1000 ? (left / 1000).toFixed(1) + ' L' : left + ' ml') + ' to go') + '</div></div>' +
    '<div class="wt-bar"><i style="width:' + pc + '%"></i></div><div class="wt-cups">' + cups + '</div>' +
    '<div class="wt-pbtns"><button class="wt-pb min" onclick="waterAdd(\'' + dq + '\',-250)" aria-label="Remove a glass"' + (w ? '' : ' disabled') + '>−</button>' +
    '<button class="wt-pb" onclick="waterAdd(\'' + dq + '\',250)">+ Glass<small>250 ml</small></button>' +
    '<button class="wt-pb" onclick="waterAdd(\'' + dq + '\',500)">+ Bottle<small>500 ml</small></button></div></div>';
}

/* ---------- Plate + fibre card ---------- */
var HAND = [
  { n: 'Hand portion: palm of protein', c: 120, p: 24, cb: 2, f: 2, fi: 0, g: 'p', b: '✋ Palm', s: 'protein' },
  { n: 'Hand portion: fist of carbs', c: 120, p: 3, cb: 25, f: 1, fi: 2, g: 'c', b: '✊ Fist', s: 'carbs' },
  { n: 'Hand portion: fist of veg', c: 25, p: 1.5, cb: 4, f: 0.3, fi: 2.5, g: 'v', b: '✊ Fist', s: 'veg' },
  { n: 'Hand portion: thumb of fat', c: 90, p: 0, cb: 0, f: 10, fi: 0, g: 'f', b: '👍 Thumb', s: 'fat' }
];
async function handAdd(i, d){
  var h = HAND[i], e = { id: uid(), n: h.n, c: h.c, p: h.p, cb: h.cb, f: h.f, fi: h.fi, g: h.g }; withCat(e);
  await setDay(d, dayList(d).concat([e]), 'e:' + e.id); render();
}
async function plateToggle(d, i, part){
  var l = dayList(d).slice(), e = Object.assign({}, l[i]), s = plateParts(e);
  s = s.indexOf(part) >= 0 ? s.replace(part, '') : s + part;
  e.g = 'pcvf'.split('').filter(function(x){ return s.indexOf(x) >= 0; }).join('');
  l[i] = e; await setDay(d, l, 'plate'); render();
}
function deskPlate(d){
  var l = dayList(d), dq = qa(d), have = {}, rows = '';
  l.forEach(function(e, i){
    var s = plateParts(e);
    s.split('').forEach(function(x){ have[x] = 1; });
    rows += '<div class="pl-row"><span class="pl-n" title="' + qa(e.n) + '">' + esc(e.n) + '</span><span class="pl-chips">' + PLATE.map(function(x){
      var on = s.indexOf(x[0]) >= 0;
      return '<button class="pl-c' + (on ? ' on' : '') + '" style="--pc:' + x[2] + '" title="' + x[1] + (on ? ' (click to remove)' : ' (click to add)') + '" onclick="plateToggle(\'' + dq + '\',' + i + ',\'' + x[0] + '\')">' + x[0].toUpperCase() + '</button>';
    }).join('') + '</span></div>';
  });
  var parts = PLATE.map(function(x){ return '<span class="pl-part' + (have[x[0]] ? ' on' : '') + '" style="--pc:' + x[2] + '"><i></i>' + x[1] + '</span>'; }).join('');
  var miss = PLATE.filter(function(x){ return !have[x[0]]; }).map(function(x){ return x[1].toLowerCase(); });
  var fi = dayFibre(d), fpc = Math.min(100, fi / 30 * 100);
  var hand = HAND.map(function(h, i){ return '<button class="dk-btn hp" onclick="handAdd(' + i + ',\'' + dq + '\')" title="Adds about ' + h.c + ' kcal">' + h.b + '<small>' + h.s + '</small></button>'; }).join('');
  return dkCard('Plate &amp; fibre' + syncMark('plate'), '<span class="dk-mut">protein + carbs + veg + fat</span>',
    '<div class="pl-parts">' + parts + '</div>' +
    (l.length ? '<div class="dk-foot" style="margin:2px 0 10px">' + (miss.length ? 'Still missing today: <b style="color:var(--fg)">' + miss.join(', ') + '</b>.' : '✅ Every part of the plate is covered.') + '</div>' + '<div class="pl-list">' + rows + '</div>' +
      '<div class="dk-foot" style="margin-top:6px">Parts are guessed from the macros and name. Click a letter to fix it.</div>'
      : '<div class="dk-foot" style="margin:2px 0 10px">Log a meal to see which parts of the plate it covers.</div>') +
    '<div class="fi-row"><span class="dk-k">Fibre</span><b>' + r(fi) + '<small> / 25–35 g</small></b></div><div class="wt-bar fi"><i style="width:' + fpc + '%"></i><em style="left:' + (25 / 35 * 100).toFixed(1) + '%"></em></div>' +
    '<div class="dk-foot" style="margin-top:6px">Counts the fibre you entered (add meal form, barcode, quick meals, hand portions). Easy wins: veg, fruit, whole grains, beans, nuts.</div>' +
    '<div class="dk-k" style="margin-top:14px">Hand portions · not weighing today?</div><div class="hp-row">' + hand + '</div>');
}

/* ---------- Quick meals from the guide (My meals, desktop) ---------- */
var GUIDE_MEALS = [
  { n: 'Skyr (200 g) + banana', c: 235, p: 23, cb: 36, f: 1, fi: 3, g: 'pcv' },
  { n: '3 eggs + 2 slices bread + veg', c: 400, p: 26, cb: 36, f: 17, fi: 4.5, g: 'pcvf' },
  { n: 'Whey (30 g) + banana', c: 225, p: 25, cb: 30, f: 2, fi: 3, g: 'pcv' },
  { n: 'Roast chicken (150 g) + rice (75 g dry) + frozen veg', c: 620, p: 52, cb: 69, f: 13, fi: 5, g: 'pcv' },
  { n: 'Tuna (1 can) + potatoes (250 g) + salad + 1 tsp oil', c: 415, p: 37, cb: 53, f: 6, fi: 6, g: 'pcvf' }
];
function guideMealsMissing(){ var have = {}; (S.meals || []).forEach(function(m){ have[m.n] = 1; }); return GUIDE_MEALS.filter(function(m){ return !have[m.n]; }); }
async function addGuideMeals(){
  guideMealsMissing().forEach(function(m){ S.meals.push(Object.assign({ id: uid() }, m)); });
  await save('meals', { list: S.meals }); drawSheet();
}
/** Extra block under My meals on the desktop. */
function guideMealsHtml(){
  if (!isDesk()) return '';
  var miss = guideMealsMissing(); if (!miss.length) return '';
  return '<div class="gm-box"><b>Quick meals for busy days</b><span>' + miss.map(function(m){ return esc(m.n); }).join(' · ') + '</span><button class="btn g2" onclick="addGuideMeals()">+ Add ' + (miss.length === GUIDE_MEALS.length ? 'these ' + miss.length : 'the other ' + miss.length) + ' to My meals</button></div>';
}
/** Hint under the add form on the desktop. */
function hiddenCalHint(){
  return isDesk() ? '<div class="hc-hint">🫙 Don\'t forget the easy-to-miss calories: <b>cooking oil, sauces, nuts, snacks and drinks</b>.</div>' : '';
}
function fibreFieldHtml(v){
  return isDesk() ? '<label>Fibre (g) <span style="color:var(--mut);font-weight:500">optional</span></label><input type="number" inputmode="decimal" id="ffi" value="' + (v && v.fi != null ? v.fi : '') + '">' : '';
}

/* ---------- Meal prep + shopping list ---------- */
var SHOP_STAPLES = ['Chicken', 'Turkey', 'Beef', 'Fish', 'Eggs', 'Skyr', 'Rice', 'Potatoes', 'Pasta', 'Tortillas', 'Oats', 'Bread', 'Frozen veg', 'Peppers', 'Zucchini', 'Salad', 'Broccoli', 'Fruit', 'Olive oil', 'Nuts'];
function shopList(){ var H = habits(); if (!Array.isArray(H.shop)) H.shop = []; return H.shop; }
function shopAdd(n){
  n = String(n || '').trim().slice(0, 60); if (!n) return;
  var l = shopList(); if (l.some(function(x){ return !x.done && x.n.toLowerCase() === n.toLowerCase(); })) return;
  l.push({ id: uid(), n: n, done: 0 }); saveHabits('shop'); render();
  setTimeout(function(){ var i = $('shop-in'); if (i) i.focus(); }, 0);
}
function shopToggle(id){ shopList().forEach(function(x){ if (x.id === id) x.done = x.done ? 0 : 1; }); saveHabits('shop'); render(); }
function shopDel(id){ habits().shop = shopList().filter(function(x){ return x.id !== id; }); saveHabits('shop'); render(); }
function shopClear(){ habits().shop = shopList().filter(function(x){ return !x.done; }); saveHabits('shop'); render(); }
function deskShop(){
  var l = shopList(), open = l.filter(function(x){ return !x.done; }), done = l.filter(function(x){ return x.done; });
  var item = function(x){ return '<div class="sh-i' + (x.done ? ' done' : '') + '"><button class="sh-ck" onclick="shopToggle(\'' + x.id + '\')">' + (x.done ? '✓' : '') + '</button><span>' + esc(x.n) + '</span><button class="sh-x" onclick="shopDel(\'' + x.id + '\')" title="Remove">✕</button></div>'; };
  var have = {}; open.forEach(function(x){ have[x.n.toLowerCase()] = 1; });
  var chips = SHOP_STAPLES.filter(function(s){ return !have[s.toLowerCase()]; }).map(function(s){ return '<button onclick="shopAdd(\'' + s + '\')">+ ' + s + '</button>'; }).join('');
  return dkCard('Meal prep &amp; shopping' + syncMark('shop'), done.length ? '<button class="dk-btn" onclick="shopClear()">Clear ' + done.length + ' bought</button>' : '',
    '<div class="sh-add"><input id="shop-in" placeholder="Add an item and press Enter" maxlength="60" onkeydown="if(event.key===\'Enter\'){shopAdd(this.value);this.value=\'\'}"><button class="dk-btn pri" onclick="var i=$(\'shop-in\');shopAdd(i.value);i.value=\'\'">Add</button></div>' +
    '<div class="sh-chips">' + chips + '</div>' +
    (l.length ? '<div class="sh-list">' + open.map(item).join('') + done.map(item).join('') + '</div>' : '<div class="dk-foot">Plan your shopping around the meals you\'ll eat, not your mood in the shop.</div>') +
    '<div class="sh-tips"><b>Prep formula:</b> protein + carbs + veg + fat, e.g. 200 g raw chicken + 100 g dry rice + 150 g veg + 10 g olive oil.<br>Weigh meat and fish <b>raw</b>, rice and pasta <b>dry</b>. Cook protein and sides in bigger batches, keep frozen veg at home, and always have 2–3 quick meals ready.</div>');
}

/* ---------- Waist + progress photos ---------- */
function waistList(){ var H = habits(); if (!Array.isArray(H.waist)) H.waist = []; return H.waist; }
function waistLog(){
  var v = num($('waist-in') && $('waist-in').value); if (!v || v < 40 || v > 200) { var m = $('waist-msg'); if (m) m.textContent = 'Enter your waist in cm (40–200).'; return; }
  var d = today(); habits().waist = waistList().filter(function(x){ return x.d !== d; }).concat([{ d: d, cm: v }]).sort(function(a, b){ return a.d < b.d ? -1 : 1; });
  saveHabits('waist'); render();
}
function waistDel(d){ habits().waist = waistList().filter(function(x){ return x.d !== d; }); saveHabits('waist'); render(); }

var photosLoaded = false, photosBusy = false;
async function loadPhotos(){
  if (photosLoaded || photosBusy) return; photosBusy = true;
  try { var v = await load('photos'); S.photos = (v && Array.isArray(v.list)) ? v.list : []; photosLoaded = true; } catch(e){}
  photosBusy = false; if (isDesk() && !S.sheet) render();
}
function photoList(){ return S.photos || []; }
var PHOTO_MAX = 40;
/** Shrinks a photo to 360 px wide JPEG before saving (keeps sync small). */
function photoPick(inp){
  var f = inp.files && inp.files[0]; if (!f) return;
  var img = new Image(), url = URL.createObjectURL(f);
  img.onload = function(){
    var w = 360, h = Math.round(img.height * w / img.width), c = document.createElement('canvas');
    if (h > 640) { h = 640; w = Math.round(img.width * h / img.height); }
    c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
    var l = photoList().concat([{ id: uid(), d: today(), img: c.toDataURL('image/jpeg', 0.72) }]);
    if (l.length > PHOTO_MAX) l = l.slice(l.length - PHOTO_MAX);
    S.photos = l; save('photos', { list: l }, 'photo'); render();
  };
  img.src = url;
}
function photoDel(id){ if (!confirm('Delete this photo?')) return; S.photos = photoList().filter(function(p){ return p.id !== id; }); save('photos', { list: S.photos }, 'photo'); closeSheet(); render(); }
/** Opens a photo big, next to the first photo for comparison. */
function photoOpen(id){
  var l = photoList(), p = l.filter(function(x){ return x.id === id; })[0]; if (!p) return;
  var first = l[0], cmp = first && first.id !== p.id;
  $('modal').innerHTML = '<div class="ov" onclick="if(event.target===this)closeSheet()"><div class="sheet ph-sheet" id="sh">' +
    '<div class="ph-cmp">' + (cmp ? '<figure><img src="' + first.img + '"><figcaption>' + dkShort(first.d) + ' · first</figcaption></figure>' : '') +
    '<figure><img src="' + p.img + '"><figcaption>' + dkShort(p.d) + '</figcaption></figure></div>' +
    '<button class="btn g2" onclick="photoDel(\'' + p.id + '\')" style="color:var(--over)">Delete photo</button><button class="btn" style="margin-top:8px" onclick="closeSheet()">Close</button></div></div>';
  S.sheet = 'photo';
}
function deskBody(){
  var wl = waistList(), last = wl[wl.length - 1], first = wl[0], spark = '';
  if (wl.length > 1) {
    var pts = wl.slice(-12), mn = Math.min.apply(null, pts.map(function(x){ return x.cm; })), mx = Math.max.apply(null, pts.map(function(x){ return x.cm; })), rg = mx - mn || 1;
    spark = '<svg viewBox="0 0 120 30" width="120" height="30"><polyline points="' + pts.map(function(x, i){ return (i / (pts.length - 1) * 116 + 2).toFixed(1) + ',' + (27 - (x.cm - mn) / rg * 24).toFixed(1); }).join(' ') + '" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }
  var waist = '<div class="bd-w"><div><div class="dk-k">Waist</div><div class="wt-big">' + (last ? pfFmt(last.cm) + '<small> cm</small>' : '—') + '</div><div class="dk-mut">' +
    (last ? (wl.length > 1 ? dkDelta(last.cm - first.cm, ' cm since ' + dkShort(first.d), false).replace(/(\d)( cm)/, '$1$2') : 'measured ' + pfRel(last.d)) : 'measure at the belly button, relaxed') + '</div></div>' + spark + '</div>' +
    '<div class="sh-add" style="margin-top:10px"><input id="waist-in" type="number" step="0.5" inputmode="decimal" placeholder="Today\'s waist (cm)" onkeydown="if(event.key===\'Enter\')waistLog()"><button class="dk-btn pri" onclick="waistLog()">Save</button></div><div id="waist-msg" class="dk-foot" style="margin:4px 0 0;color:var(--warn)"></div>' +
    (wl.length ? '<div class="bd-hist">' + wl.slice(-4).reverse().map(function(x){ return '<span>' + dkShort(x.d) + ' <b>' + pfFmt(x.cm) + '</b><button onclick="waistDel(\'' + x.d + '\')" title="Remove">✕</button></span>'; }).join('') + '</div>' : '');
  var pl = photoList(), ph = '';
  if (!photosLoaded) { loadPhotos(); ph = '<div class="dk-foot">Loading photos…</div>'; }
  else ph = '<div class="ph-grid">' + pl.slice(-8).reverse().map(function(p){ return '<button onclick="photoOpen(\'' + p.id + '\')" title="' + dkShort(p.d) + '"><img src="' + p.img + '" loading="lazy"><span>' + new Date(p.d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</span></button>'; }).join('') +
    '<label class="ph-add">＋<span>Add photo</span><input type="file" accept="image/*" hidden onchange="photoPick(this)"></label></div>' +
    '<div class="dk-foot">Same light, same spot, every 2–4 weeks. Click a photo to compare it with your first one.' + (pl.length >= PHOTO_MAX - 5 ? ' Keeps the latest ' + PHOTO_MAX + '.' : '') + '</div>';
  return dkCard('Body' + syncMark('waist') + syncMark('photo'), '<span class="dk-mut">the scale isn\'t everything</span>', waist + '<div class="dk-k" style="margin-top:16px;margin-bottom:8px">Progress photos</div>' + ph);
}
