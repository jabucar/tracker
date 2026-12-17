// TAB NAVIGATION
/** Syncs the tab bar UI (active state + pill position) to match S.tab. */
function syncTabs(){$('tb-today').className=S.tab==='today'?'on':'';$('tb-cal').className=S.tab==='cal'?'on':'';$('tb-gym').className=S.tab==='gym'?'on':'';var b=$('tb-'+S.tab);$('pill').style.transform=b?'translateX('+(b.offsetLeft-4)+'px)':'none'}

/** Switches the active tab. Loads the calendar month if switching to Calendar.
 * Triggers a re-render with a cross-fade animation on the app container.
 *
 * @param {string} t - Tab identifier: 'today', 'cal', or 'gym'
 */
async function setTab(t){if(t===S.tab)return;S.tab=t;syncTabs();if(t==='cal'){S.view=today();S.cal=today().slice(0,7);S.wk=null;await loadMonth(S.cal)}render();var a=$('app');a.classList.remove('fade');void a.offsetWidth;a.classList.add('fade')}

/** Navigates the calendar month by an offset (+1 or -1), loads that month's data,
 * and re-renders.
 *
 * @param {number} n - Month offset (-1 previous, +1 next)
 */
async function moveMonth(n){var y=+S.cal.slice(0,4),m=+S.cal.slice(5,7)-1+n;var d=new Date(y,m,1);S.cal=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2);var t=today(),f=S.view.slice(0,7)===S.cal?S.view:S.cal===t.slice(0,7)?t:S.cal+'-01';S.wk=getWeekMonday(f);await loadMonth(S.cal);render()}

/** Selects a specific date to view. Sets S.view and re-renders. */
function pickDay(d){S.view=d;S.wk=getWeekMonday(d);var m=d.slice(0,7);if(m!==S.cal){S.cal=m;if(!S.months[m]){loadMonth(m).then(render);return}}render()}

/** Deletes a meal entry at index i for a given date, then re-renders. */
async function delEntry(date,i){var l=dayList(date).slice();l.splice(i,1);await setDay(date,l);render()}

// EDIT A LOGGED MEAL (v1.41, phone + desktop)
/** Opens a sheet to change a logged entry: meal, name, calories, macros (and fibre on desktop). */
function openEditEntry(date,i){
  var e=dayList(date)[i];if(!e)return;
  S.sheet={mode:'edit',cat:mealCat(e,i),date:date,i:i,id:e.id||null};
  var fi=isDesk()?'<label>Fibre (g) <span style="color:var(--mut);font-weight:500">optional</span></label><input type="number" inputmode="decimal" id="efi" value="'+(e.fi!=null?e.fi:'')+'">':'';
  $('modal').innerHTML='<div class="ov" onclick="if(event.target===this)closeSheet()"><div class="sheet" id="sh">'+
    '<div class="seg" style="margin-bottom:16px"><span style="flex:1;text-align:center;font-weight:700;font-size:16px">Edit meal'+(date===today()?'':' · '+fmtDate(date))+'</span></div>'+
    catPickHtml()+
    '<label>Name</label><input type="text" id="en" autocomplete="off" maxlength="60" value="'+qa(e.n)+'">'+
    '<label>Calories (kcal)</label><input type="number" inputmode="decimal" id="ec" value="'+(e.c||'')+'">'+
    '<div class="g"><div><label>Protein (g)</label><input type="number" inputmode="decimal" id="ep" value="'+(e.p||'')+'"></div><div><label>Carbs (g)</label><input type="number" inputmode="decimal" id="eb" value="'+(e.cb||'')+'"></div></div>'+
    '<label>Fat (g)</label><input type="number" inputmode="decimal" id="ef" value="'+(e.f||'')+'">'+fi+
    '<div id="eerr" class="burn-err"></div>'+
    '<button class="btn" onclick="saveEditEntry()">Save changes</button>'+
    '<div class="g ed-row"><button class="btn g2" onclick="closeSheet()">Cancel</button><button class="btn g2 del" onclick="delEditEntry()">Delete</button></div>'+
  '</div></div>';
}
/** Index of the entry being edited (by id, so a sync in the meantime can't point it at another meal). */
function editIdx(){var s=S.sheet,l=dayList(s.date);if(s.id){for(var j=0;j<l.length;j++)if(l[j].id===s.id)return j;return -1}return s.i<l.length?s.i:-1}
async function saveEditEntry(){
  var s=S.sheet;if(!s||s.mode!=='edit')return;
  var j=editIdx();if(j<0){$('eerr').textContent='This meal was changed somewhere else. Close and try again.';return}
  var c=num($('ec').value),p=num($('ep').value),b=num($('eb').value),f=num($('ef').value);
  if(!c&&!p&&!b&&!f){$('eerr').textContent='Enter calories or at least one macro.';$('ec').focus();return}
  var l=dayList(s.date).slice(),e=Object.assign({},l[j],{n:$('en').value.trim()||'Quick add',c:c,p:p,cb:b,f:f,m:s.cat});
  if(!e.id)e.id=uid();
  if($('efi')){var fv=num($('efi').value);if(fv)e.fi=fv;else delete e.fi}
  l[j]=e;await setDay(s.date,l,'e:'+e.id);closeSheet();render();
}
async function delEditEntry(){var s=S.sheet;if(!s||s.mode!=='edit')return;var j=editIdx();closeSheet();if(j>=0)await delEntry(s.date,j)}

// BOTTOM SHEET — MEAL ENTRY
/** Opens the "Add meal" bottom sheet in quick-add mode. */
function openSheet(cat){S.sheet={mode:'quick',cat:/^[blds]$/.test(cat)?cat:guessCat()};drawSheet()}
/** Picks the meal category in the add sheet without redrawing it (keeps typed values). */
function setCat(k){if(!S.sheet)return;S.sheet.cat=k;document.querySelectorAll('.cat-pick button').forEach(function(b){b.classList.toggle('on',b.dataset.k===k)})}
function catPickHtml(){var k=S.sheet.cat||guessCat();return '<div class="cat-pick" role="group" aria-label="Meal">'+MEAL_CATS.map(function(c){return '<button data-k="'+c[0]+'" class="'+(c[0]===k?'on':'')+'" onclick="setCat(\''+c[0]+'\')"><img src="/img/meals/'+c[2]+'.jpg" alt="">'+c[1]+'</button>'}).join('')+'</div>'}

/** Closes the bottom sheet with a fade-out animation, then clears the modal DOM. */
function closeSheet(){bcStop();S.sheet=null;var o=document.querySelector('.ov');if(o){o.classList.add('out');setTimeout(function(){if(!S.sheet)$('modal').innerHTML=''},270)}}

/** Switches the sheet mode (quick / scan / barcode / meals / new) and redraws sheet content. */
function setMode(m){if(m!=='barcode')bcStop();S.sheet.mode=m;drawSheet();if(m==='scan'&&S.sample){var had=!!(S.lim&&S.lim.images);S.sample.limits().then(function(l){S.lim=l;if(!!(l&&l.images)!==had)redrawScan()}).catch(function(){})}}
function qa(x){return esc(String(x)).replace(/"/g,'&quot;')}

/** Builds the meal form HTML (name, calories, protein, carbs, fat inputs).
 * @param {boolean} saveOnly - if true, only saves to "My meals" without adding to today
 */
function formHtml(saveOnly){
  var v=S.pre||{n:'',c:'',p:'',cb:'',f:''};S.pre=null;
  return '<label>Name</label><input type="text" id="fn" placeholder="e.g. Chicken and rice" autocomplete="off" value="'+qa(v.n)+'">'+
  '<label>Calories (kcal)</label><input type="number" inputmode="decimal" id="fc" value="'+v.c+'">'+
  '<div class="g"><div><label>Protein (g)</label><input type="number" inputmode="decimal" id="fp" value="'+v.p+'"></div><div><label>Carbs (g)</label><input type="number" inputmode="decimal" id="fb" value="'+v.cb+'"></div></div>'+
  '<label>Fat (g)</label><input type="number" inputmode="decimal" id="ff" value="'+v.f+'">'+
  fibreFieldHtml(v)+(saveOnly?'':hiddenCalHint())+
  (saveOnly?'':'<label class="chk"><input type="checkbox" id="fs"> Also save as a meal for later</label>')+
  '<button class="btn" onclick="submitForm('+(saveOnly?'true':'false')+')">'+(saveOnly?'Save meal':'Add to today')+'</button>';
}
// BOTTOM SHEET — RENDERING
/** Redraws the bottom sheet content based on the current sheet mode.
 * Handles dynamic re-render when the sheet is already open (avoids remounting).
 */
function drawSheet(){
  var m=S.sheet.mode,h=(m==='new'?'':catPickHtml())+'<div class="seg">'+
   '<button class="'+(m==='quick'?'on':'')+'" onclick="setMode(\'quick\')">Quick add</button>'+
   '<button class="'+(m==='scan'?'on':'')+'" onclick="setMode(\'scan\')">AI scan</button>'+
   '<button class="'+(m==='barcode'?'on':'')+'" onclick="setMode(\'barcode\')">Barcode</button>'+
   '<button class="'+(m==='meals'||m==='new'?'on':'')+'" onclick="setMode(\'meals\')">My meals</button></div>';
  if(m==='quick')h+=formHtml(false);
  else if(m==='scan')h+=scanHtml();
  else if(m==='barcode')h+=bcHtml();
  else if(m==='new')h+=formHtml(true)+'<button class="btn g2" onclick="setMode(\'meals\')">Back</button>';
  else{
    h+=S.meals.length?S.meals.map(function(e,i){return '<div class="item"><div class="t"><div>'+esc(e.n)+(e.id?syncMark('meal:'+e.id):'')+'</div><div>'+r(e.c)+' kcal · P '+e.p+' · C '+e.cb+' · F '+e.f+'</div></div><button class="add" onclick="useMeal('+i+')">Add</button><button class="x" onclick="delMeal('+i+')">✕</button></div>'}).join(''):'<div class="empty">No saved meals yet</div>';
    h+='<button class="btn" onclick="setMode(\'new\')">+ Create new meal</button>'+guideMealsHtml();
  }
  var o=document.querySelector('.ov'),sh=$('sh');
  if(o&&!o.classList.contains('out')&&sh){sh.innerHTML=h;sh.classList.remove('fx');void sh.offsetWidth}
  else $('modal').innerHTML='<div class="ov" onclick="if(event.target===this)closeSheet()"><div class="sheet" id="sh">'+h+'</div></div>';
  if(m==='barcode')bcAfterDraw();
}
// BOTTOM SHEET — FORM HANDLING
/** Reads values from the meal form inputs and returns a meal entry object.
 * Returns null if no valid data (focuses the calories input).
 */
function readForm(){
  var n=$('fn').value.trim(),c=num($('fc').value),p=num($('fp').value),b=num($('fb').value),f=num($('ff').value);
  if(!n)n='Quick add';
  if(!c&&!p&&!b&&!f){$('fc').focus();return null}
  var e={id:uid(),n:n,c:c,p:p,cb:b,f:f};
  if($('ffi')&&num($('ffi').value))e.fi=num($('ffi').value); // fibre (desktop only, v1.35)
  return e;
}
/** Submits the meal form: optionally saves to "My meals", optionally adds to today's log,
 * then closes the sheet and re-renders.
 *
 * @param {boolean} saveOnly - if true, only save as a saved meal; if false, add to today
 */
async function submitForm(saveOnly){
  var e=readForm();if(!e)return;
  if(saveOnly||($('fs')&&$('fs').checked)){S.meals.push(e);await save('meals',{list:S.meals},'meal:'+e.id)}
  if(saveOnly){setMode('meals');return}
  var d=today(),ne=withCat(Object.assign({},e,{id:uid()}));await setDay(d,dayList(d).concat([ne]),'e:'+ne.id);closeSheet();render();
}
/** Adds a saved meal (by index) to today's log, then closes the sheet and re-renders. */
async function useMeal(i){var e=withCat(Object.assign({},S.meals[i],{id:uid()})),d=today();await setDay(d,dayList(d).concat([e]),'e:'+e.id);closeSheet();render()}

/** Deletes a saved meal from "My meals", saves, and redraws the sheet. */
async function delMeal(i){S.meals.splice(i,1);await save('meals',{list:S.meals});drawSheet()}


// AI MEAL SCANNER
/** Builds the AI scanner bottom-sheet HTML. Take/choose a photo and/or describe the meal;
 * /api/scan (mode "meal") answers with a list of foods and grams, with per-100 g
 * nutrition from the app's food table (or the nutrition label). Each item's grams can be
 * edited or the item removed, and the totals update as you type.
 *
 * The scan state lives in S.scan: { imgs: [{blob,url}], txt, busy, res, err, ctl }.
 * Photos are numbered 1..n in the order they were added; the server tells the AI the same
 * numbers so the text can say "photo 2 is ...".
 * S.scan.res = { n, note, items: [{ name, grams, conf, src, match, per: {k,p,c,f} }] }
 */
function scanHtml(){
  var c=S.scan,h='';
  if(!S.sample)return '<div class="empty">Scanning isn\'t available in this view.</div>';
  if(S.lim&&S.lim.images){
    var im=c.imgs||[];
    h+='<input type="file" id="sf" accept="image/*" multiple hidden onchange="pickImg(this)">';
    if(!im.length)h+='<button class="btn g2" style="margin-top:0" onclick="document.getElementById(\'sf\').click()">Take or choose a photo</button>';
    else{
      h+='<div class="scan-ph">'+im.map(function(x,i){return '<div class="sp"><img src="'+x.url+'" alt="Photo '+(i+1)+'"><span class="n">'+(i+1)+'</span><button class="x" aria-label="Remove photo '+(i+1)+'" onclick="dropImg('+i+')">✕</button></div>'}).join('')+
        (im.length<SCAN_MAX?'<button class="sp plus" aria-label="Add another photo" onclick="document.getElementById(\'sf\').click()">+</button>':'')+'</div>';
      if(im.length>1)h+='<div class="scan-hint">Refer to photos by number, e.g. “photo 2 is the sauce”.</div>';
    }
  }else h+='<div class="sub">Photos can\'t be sent from this view, but you can describe the meal in text below and I\'ll still calculate it.</div>';
  h+='<label>Extra info (optional)</label><textarea id="st" rows="3" placeholder="e.g. 200 g cooked rice, chicken fried in 1 tbsp oil" oninput="S.scan.txt=this.value">'+esc(c.txt)+'</textarea>';
  if(c.busy)h+='<button class="btn" disabled style="opacity:.6">Analysing…</button><button class="btn g2" onclick="stopScan()">Stop</button>';
  else h+='<button class="btn" onclick="runScan()">'+(c.res?'Scan again':'Scan')+'</button>';
  if(c.err)h+='<div class="foot" style="color:var(--over);font-size:14px">'+esc(c.err)+'</div>';
  if(c.res){
    var x=c.res;
    h+='<div class="rs fx"><label style="margin-top:0">Name</label><input type="text" id="rn" value="'+qa(x.n)+'">'+
      '<label>Foods · edit grams if needed</label>'+
      (x.items.length?x.items.map(scanItemHtml).join(''):'<div class="empty">No food found. Add more detail in the text box.</div>')+
      '<div id="sct">'+scanTotHtml(scanTot())+'</div>'+
      (x.note?'<div class="foot" style="text-align:left;font-size:13px">'+esc(x.note)+'</div>':'')+
      '<button class="btn" onclick="useScan(0)">Add to today</button>'+
      '<button class="btn g2" onclick="useScan(1)">Save as meal &amp; add to today</button>'+
      '<button class="btn g2" onclick="useScan(2)">Save as meal only</button>'+
      '<button class="btn g2" onclick="editScan()">Edit values</button></div>';
  }
  return h;
}
var SCAN_SRC={db:'food table',label:'from label',usda:'USDA',ai:'AI estimate'};
/** One editable row of the scan result. */
function scanItemHtml(it,i){
  var low=it.conf==='low'||it.src==='ai';
  return '<div class="si"><div class="t"><div>'+esc(it.name)+'</div><div id="sik'+i+'">'+scanItemKcal(it)+'</div>'+
    '<div class="src'+(low?' low':'')+'">'+esc(SCAN_SRC[it.src]||'')+(it.match&&it.match.toLowerCase()!==it.name.toLowerCase()?' · '+esc(it.match):'')+(it.conf==='low'?' · unsure':'')+'</div></div>'+
    '<input type="number" inputmode="decimal" value="'+it.grams+'" oninput="scanGrams('+i+',this.value)"><span class="u">g</span>'+
    '<button class="x" onclick="scanDel('+i+')">✕</button></div>';
}
function scanItemKcal(it){return r(it.per.k*it.grams/100)+' kcal · P '+Math.round(it.per.p*it.grams/10)/10+' · C '+Math.round(it.per.c*it.grams/10)/10+' · F '+Math.round(it.per.f*it.grams/10)/10}
/** Sum of all items for their current grams. */
function scanTot(){
  var t={c:0,p:0,cb:0,f:0};
  (S.scan.res?S.scan.res.items:[]).forEach(function(it){var k=it.grams/100;t.c+=it.per.k*k;t.p+=it.per.p*k;t.cb+=it.per.c*k;t.f+=it.per.f*k});
  return {c:Math.round(t.c),p:Math.round(t.p*10)/10,cb:Math.round(t.cb*10)/10,f:Math.round(t.f*10)/10};
}
function scanTotHtml(t){return '<div class="big" style="margin:14px 0 6px">'+t.c+' <small>kcal</small></div><div class="row"><span>Protein <b>'+t.p+'g</b></span><span>Carbs <b>'+t.cb+'g</b></span><span>Fat <b>'+t.f+'g</b></span></div>'}
/** Grams edited: update that row and the totals without redrawing (keeps the keyboard open). */
function scanGrams(i,v){var it=S.scan.res&&S.scan.res.items[i];if(!it)return;it.grams=num(v);var e=$('sik'+i);if(e)e.innerHTML=scanItemKcal(it);var t=$('sct');if(t)t.innerHTML=scanTotHtml(scanTot())}
function scanDel(i){var x=S.scan.res;if(!x)return;var n=$('rn');if(n)x.n=n.value;x.items.splice(i,1);redrawScan()}

/** Redraws the scan sheet if the scan mode is currently active. */
function redrawScan(){if(S.sheet&&S.sheet.mode==='scan')drawSheet()}

/** Resizes an image file to a max dimension of 1280px (canvas JPEG at 0.8 quality)
 * to keep uploads small for the AI scan endpoint (several photos go in one request).
 */
function shrink(file){return new Promise(function(ok,no){
  var u=URL.createObjectURL(file),im=new Image();
  im.onload=function(){var m=1280,k=Math.min(1,m/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);URL.revokeObjectURL(u);cv.toBlob(function(b){b?ok(b):no()},'image/jpeg',.8)};
  im.onerror=function(){URL.revokeObjectURL(u);no()};im.src=u;
})}
var SCAN_MAX=5;
/** Handles image file selection (one or several files): shrinks each one, appends it to
 * S.scan.imgs (up to SCAN_MAX) and redraws the scan sheet.
 */
async function pickImg(inp){
  var fs=Array.prototype.slice.call(inp.files||[]);inp.value='';if(!fs.length)return;var c=S.scan;
  c.imgs=c.imgs||[];
  for(var i=0;i<fs.length&&c.imgs.length<SCAN_MAX;i++){
    try{var b=await shrink(fs[i]);c.imgs.push({blob:b,url:URL.createObjectURL(b)});c.res=null;c.err=''}
    catch(e){c.err="Couldn't read that image. Try another one."}
  }
  if(c.imgs.length>=SCAN_MAX&&i<fs.length)c.err='Up to '+SCAN_MAX+' photos per scan.';
  redrawScan();
}
/** Removes photo i; the remaining photos are renumbered. */
function dropImg(i){var c=S.scan,x=c.imgs&&c.imgs[i];if(!x)return;URL.revokeObjectURL(x.url);c.imgs.splice(i,1);c.res=null;redrawScan()}
/** Aborts any in-progress scan request via the AbortController. */
function stopScan(){if(S.scan.ctl)S.scan.ctl.abort()}

/** Runs the AI scan (photo and/or text) and stores the food list in S.scan.res. */
async function runScan(){
  var c=S.scan;
  if(!(c.imgs&&c.imgs.length)&&!c.txt.trim()){c.err='Add a photo or some text first.';redrawScan();return}
  c.busy=true;c.err='';c.res=null;c.ctl=new AbortController();redrawScan();
  try{
    var d=await S.sample.meal(c.txt.trim(),(c.imgs||[]).map(function(x){return x.blob}),c.ctl.signal);
    var items=(d.items||[]).map(function(it){var p=it.per||{};return {name:String(it.name||'Food').slice(0,50),grams:num(it.grams),conf:it.conf,src:it.src,match:it.match||'',per:{k:+p.k||0,p:+p.p||0,c:+p.c||0,f:+p.f||0}}}).filter(function(it){return it.grams>0});
    if(!items.length)c.err=d.note||"Couldn't find any food. Add more detail in the text box.";
    else c.res={n:String(d.name||'Scanned meal').slice(0,60),note:d.note?String(d.note).slice(0,200):'',items:items};
  }catch(e){
    var k=e&&e.code;
    c.err=k==='cancelled'?'':k==='not_granted'?'Permission was declined, so scanning is off for this visit.':k==='rate_limited'?(e.message&&e.message!=='x'?e.message:'Too many requests. Wait a moment and try again.'):k==='net'?'No connection. Try again when you\'re online.':k==='image_rejected'||k==='images_unavailable'?"That image couldn't be used. Try another one.":'Something went wrong. Try again.';
  }
  c.busy=false;c.ctl=null;redrawScan();
}
/** Returns the scan meal name from the name input field, falling back to the result name. */
function scanName(){var e=document.getElementById('rn');return (e&&e.value.trim())||S.scan.res.n}

/** Applies a scan result: optionally saves as a meal, optionally adds to today's log.
 * @param {number} mode - 0=add to today, 1=save meal + add to today, 2=save meal only
 */
async function useScan(mode){
  var x=S.scan.res;if(!x)return;var t=scanTot();if(!t.c&&!t.p&&!t.cb&&!t.f)return;
  var e={id:uid(),n:scanName(),c:t.c,p:t.p,cb:t.cb,f:t.f};
  if(mode>=1){S.meals.push(e);await save('meals',{list:S.meals},'meal:'+e.id)}
  if(mode<=1){var d=today(),ne=withCat(Object.assign({},e,{id:uid()}));await setDay(d,dayList(d).concat([ne]),'e:'+ne.id);closeSheet();resetScan();render()}
  else{resetScan();setMode('meals')}
}
/** Clears the scan state (revokes object URL, resets all scan fields). */
function resetScan(){(S.scan.imgs||[]).forEach(function(x){URL.revokeObjectURL(x.url)});S.scan={imgs:[],txt:'',busy:false,res:null,err:'',ctl:null}}

/** Switches from scan results back to the quick-add form, pre-filling the totals. */
function editScan(){var x=S.scan.res;if(!x)return;var t=scanTot();S.pre={n:scanName(),c:t.c,p:t.p,cb:t.cb,f:t.f};setMode('quick')}

// GOALS EDITOR
/** Opens the bottom sheet for editing daily calorie/macro goals. */
function openGoals(){
  var g=S.goals;
  $('modal').innerHTML='<div class="ov" onclick="if(event.target===this)closeSheet()"><div class="sheet" id="sh">'+
    '<div class="seg" style="margin-bottom:20px"><span style="flex:1;text-align:center;font-weight:700;font-size:16px">Edit Daily Goals</span></div>'+
    '<label>Calories (kcal)</label><input type="number" inputmode="decimal" id="gc" value="'+g.c+'">'+
    '<div class="g"><div><label>Protein (g)</label><input type="number" inputmode="decimal" id="gp" value="'+g.p+'"></div>'+
    '<div><label>Carbs (g)</label><input type="number" inputmode="decimal" id="gcb" value="'+g.cb+'"></div></div>'+
    '<label>Fat (g)</label><input type="number" inputmode="decimal" id="gf" value="'+g.f+'">'+
    '<button class="btn" onclick="saveGoals()">Save Goals</button>'+
    '<button class="btn g2" style="margin-top:8px" onclick="closeSheet()">Cancel</button>'+
  '</div></div>';
  S.sheet={mode:'goals'};
}
/** Saves edited daily goals to state and storage, then closes the sheet and re-renders. */
async function saveGoals(){
  var c=num($('gc').value)||S.goals.c,p=num($('gp').value)||S.goals.p,cb=num($('gcb').value)||S.goals.cb,f=num($('gf').value)||S.goals.f;
  S.goals={c:c,p:p,cb:cb,f:f};
  await save('goals',S.goals,'goals');
  closeSheet();render();
}

/* ---------------------------------------------------------------------------
 * SLIDING TAB BAR (v1.38, phone)
 * Besides tapping, you can put a finger on the glass tab bar and slide: the glass
 * bubble follows the finger (slightly lifted) and snaps to the tab you let go on.
 * A short tap still works as before (the browser's click on the button).
 * ------------------------------------------------------------------------- */
(function () {
  var tabs = $('tabs'), pill = $('pill'), ids = ['today', 'cal', 'gym'], drag = null, noClickUntil = 0;
  if (!tabs || !pill) return;
  function btns() { return ids.map(function (t) { return $('tb-' + t); }); }
  /** Index of the tab whose centre is nearest to screen x. */
  function nearest(x) {
    var best = 0, bd = 1e9;
    btns().forEach(function (b, i) { var r = b.getBoundingClientRect(), d = Math.abs(x - (r.left + r.width / 2)); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function follow(x) {
    var r = tabs.getBoundingClientRect(), w = pill.offsetWidth;
    var left = Math.max(4, Math.min(r.width - w - 4, x - r.left - w / 2));
    pill.style.transform = 'translateX(' + (left - 4) + 'px) scale(1.08)';
    var i = nearest(x);
    btns().forEach(function (b, j) { b.classList.toggle('hov', j === i); });
  }
  function stop() {
    tabs.classList.remove('dragging');
    btns().forEach(function (b) { b.classList.remove('hov'); });
  }
  tabs.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = { x0: e.clientX, id: e.pointerId, moved: false };
  });
  tabs.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.x0) < 6) return;   // still a tap
      drag.moved = true;
      try { tabs.setPointerCapture(e.pointerId); } catch (err) { }
      tabs.classList.add('dragging');
    }
    follow(e.clientX);
  });
  tabs.addEventListener('pointerup', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    if (!d.moved) return;                                // a tap: the click handles it
    stop();
    noClickUntil = Date.now() + 400;
    var t = ids[nearest(e.clientX)];
    if (t !== S.tab) setTab(t); else syncTabs();
  });
  tabs.addEventListener('pointercancel', function () { if (drag) { drag = null; stop(); syncTabs(); } });
  // After a slide, ignore the click the browser may still send to the button.
  tabs.addEventListener('click', function (e) { if (Date.now() < noClickUntil) { e.stopPropagation(); e.preventDefault(); } }, true);
})();
