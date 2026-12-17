// BARCODE SCANNER
/** "Barcode" tab of the add-meal sheet.
 *
 * Reads EAN/UPC barcodes with the camera (live), from a photo, or typed by hand, then
 * looks the product up in Open Food Facts through /api/food. You set how many grams
 * you ate and the kcal/macros are calculated from the product's per-100 g values.
 *
 * Decoding: the browser's own BarcodeDetector where it exists (Chrome on Android);
 * elsewhere (iPhone Safari, Firefox) the free zxing-wasm decoder in /vendor/zxing,
 * which is only downloaded the first time it is needed and then kept for offline use.
 *
 * Looked-up products are kept in localStorage, so scanning the same product again
 * works offline and doesn't use the Open Food Facts rate limit.
 *
 * State: S.bc = { stream, timer, busy, err, prod, grams, manual }
 */
S.bc={stream:null,timer:0,busy:false,err:'',prod:null,grams:'',manual:''};
var BC_CACHE='off_cache_v1';
var BC_FORMATS=['ean_13','ean_8','upc_a','upc_e'];
var bcDet=null; // native BarcodeDetector, if supported
var bcZx=null;  // promise of the zxing-wasm module

function bcCache(){try{return JSON.parse(localStorage.getItem(BC_CACHE)||'{}')}catch(e){return {}}}
function bcRemember(p){
  var c=bcCache();c[p.code]=Object.assign({},p,{at:Date.now()});
  var ks=Object.keys(c).sort(function(a,b){return c[b].at-c[a].at});ks.slice(150).forEach(function(k){delete c[k]});
  try{localStorage.setItem(BC_CACHE,JSON.stringify(c))}catch(e){}
}
function bcRecent(){var c=bcCache();return Object.keys(c).map(function(k){return c[k]}).sort(function(a,b){return b.at-a.at}).slice(0,6)}

/** Totals for the chosen grams. */
function bcCalc(p,g){var k=g/100;return {c:Math.round(p.per.k*k),p:Math.round(p.per.p*k*10)/10,cb:Math.round(p.per.c*k*10)/10,f:Math.round(p.per.f*k*10)/10,fi:Math.round((p.per.fi||0)*k*10)/10}}

function bcHtml(){
  var b=S.bc,h='';
  if(b.prod){
    var p=b.prod,t=bcCalc(p,num(b.grams));
    h+='<div class="rs fx" style="margin-top:0"><div style="font-size:18px;font-weight:700">'+esc(p.name)+'</div>'+
      '<div class="sub" style="margin:4px 0 0">'+esc([p.brand,p.qty].filter(Boolean).join(' · '))+'</div>'+
      '<div class="sub" style="margin:6px 0 0">Per 100 g: '+r(p.per.k)+' kcal · P '+p.per.p+' · C '+p.per.c+' · F '+p.per.f+'</div>'+
      (p.missing?'<div class="foot" style="color:var(--warn);text-align:left;font-size:13px">This product has no nutrition data in Open Food Facts. Use AI scan on the label instead.</div>':'')+
      '<label>How much did you eat (g)</label><input type="number" inputmode="decimal" id="bcg" value="'+qa(b.grams)+'" oninput="bcGrams(this.value)">'+
      (p.serving?'<div class="chips"><button onclick="bcSetGrams('+p.serving+')">1 serving ('+p.serving+' g)</button><button onclick="bcSetGrams(100)">100 g</button></div>':'')+
      '<div id="bct">'+bcTotHtml(t)+'</div>'+
      '<button class="btn" onclick="bcUse(0)">Add to today</button>'+
      '<button class="btn g2" onclick="bcUse(1)">Save as meal &amp; add to today</button>'+
      '<button class="btn g2" onclick="bcReset()">Scan another</button></div>';
    return h;
  }
  if(b.stream){
    h+='<div class="cam"><video id="bcv" playsinline muted autoplay></video><i class="aim"></i></div>'+
      '<div class="sub" style="text-align:center">Hold the barcode inside the frame</div>'+
      '<button class="btn g2" onclick="bcStop();bcRedraw()">Stop camera</button>';
  }else if(b.busy){
    h+='<button class="btn" disabled style="opacity:.6;margin-top:0">Looking up…</button>';
  }else{
    h+='<button class="btn" style="margin-top:0" onclick="bcStart()">Scan with camera</button>'+
      '<button class="btn g2" onclick="document.getElementById(\'bcf\').click()">Photo of a barcode</button><input type="file" id="bcf" accept="image/*" hidden onchange="bcPhoto(this)">'+
      '<label>Or type the barcode</label><div style="display:flex;gap:8px"><input type="text" inputmode="numeric" id="bcm" placeholder="e.g. 3850102123456" value="'+qa(b.manual)+'" oninput="S.bc.manual=this.value" onkeydown="if(event.key===\'Enter\')bcManual()"><button class="add" style="flex:none;padding:0 18px" onclick="bcManual()">Find</button></div>';
  }
  if(b.err)h+='<div class="foot" style="color:var(--over);font-size:14px">'+esc(b.err)+'</div>';
  if(b.nf&&!b.stream&&!b.busy)h+='<button class="btn g2" onclick="S.bc.nf=false;S.bc.err=\'\';setMode(\'scan\')">Scan the label with AI</button>';
  if(!b.stream&&!b.busy){
    var rec=bcRecent();
    if(rec.length){
      h+='<label>Recent products</label>'+rec.map(function(p){
        return '<div class="item"><div class="t"><div>'+esc(p.name)+'</div><div>'+r(p.per.k)+' kcal / 100 g'+(p.brand?' · '+esc(p.brand):'')+'</div></div><button class="add" onclick="bcPick(\''+p.code+'\')">Use</button></div>';
      }).join('');
    }
  }
  return h;
}
function bcTotHtml(t){return '<div class="big" style="margin:14px 0 6px">'+t.c+' <small>kcal</small></div><div class="row"><span>Protein <b>'+t.p+'g</b></span><span>Carbs <b>'+t.cb+'g</b></span><span>Fat <b>'+t.f+'g</b></span></div>'}
function bcGrams(v){S.bc.grams=v;var e=$('bct');if(e&&S.bc.prod)e.innerHTML=bcTotHtml(bcCalc(S.bc.prod,num(v)))}
function bcSetGrams(g){var e=$('bcg');if(e)e.value=g;bcGrams(String(g))}

/** Redraws the sheet if the barcode tab is open, and re-attaches the live camera. */
function bcRedraw(){if(S.sheet&&S.sheet.mode==='barcode')drawSheet()}
/** Called by drawSheet() after the barcode tab is drawn (the video element is new). */
function bcAfterDraw(){var v=$('bcv');if(v&&S.bc.stream&&v.srcObject!==S.bc.stream){v.srcObject=S.bc.stream;v.play().catch(function(){})}}

function bcReset(){bcStop();S.bc.prod=null;S.bc.err='';S.bc.grams='';bcRedraw()}

// DECODERS
/** Returns a function that decodes a video frame / image to a barcode string (or ''). */
async function bcDecoder(){
  if(bcDet===null){
    bcDet=false;
    try{if('BarcodeDetector' in window){var f=await BarcodeDetector.getSupportedFormats();if(f.indexOf('ean_13')>=0)bcDet=new BarcodeDetector({formats:BC_FORMATS.filter(function(x){return f.indexOf(x)>=0})})}}catch(e){bcDet=false}
  }
  if(bcDet)return async function(src){var r1=await bcDet.detect(src);return r1&&r1[0]?r1[0].rawValue:''};
  var zx=await bcLoadZxing();
  var opts={formats:['EAN13','EAN8','UPCA','UPCE'],tryHarder:true,maxNumberOfSymbols:1};
  return async function(src){
    var input=src;
    if(src instanceof HTMLVideoElement)input=bcFrame(src);
    if(!input)return '';
    var res=await zx.readBarcodes(input,opts);
    return res&&res[0]&&res[0].isValid!==false?res[0].text:'';
  };
}
function bcLoadZxing(){
  if(bcZx)return bcZx;
  bcZx=new Promise(function(ok,no){
    var s=document.createElement('script');s.src='/vendor/zxing/zxing-reader.js';
    s.onload=function(){
      try{window.ZXingWASM.prepareZXingModule({overrides:{locateFile:function(p,pre){return p.slice(-5)==='.wasm'?'/vendor/zxing/'+p:pre+p}},fireImmediately:true});ok(window.ZXingWASM)}catch(e){no(e)}
    };
    s.onerror=function(){bcZx=null;no(new Error('load'))};
    document.head.appendChild(s);
  });
  return bcZx;
}
var bcCv=null;
/** Grabs the middle band of the video frame (where the aim box is) as ImageData. */
function bcFrame(v){
  var w=v.videoWidth,h=v.videoHeight;if(!w||!h)return null;
  var cw=Math.round(w*.8),ch=Math.round(h*.5),sc=Math.min(1,900/cw);
  bcCv=bcCv||document.createElement('canvas');bcCv.width=Math.round(cw*sc);bcCv.height=Math.round(ch*sc);
  var g=bcCv.getContext('2d',{willReadFrequently:true});g.drawImage(v,(w-cw)/2,(h-ch)/2,cw,ch,0,0,bcCv.width,bcCv.height);
  return g.getImageData(0,0,bcCv.width,bcCv.height);
}

// CAMERA
async function bcStart(){
  var b=S.bc;b.err='';b.nf=false;
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){b.err='The camera isn\'t available here. Use "Photo of a barcode" instead.';bcRedraw();return}
  var dec;
  try{
    b.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  }catch(e){b.stream=null;b.err=e&&e.name==='NotAllowedError'?'Camera permission was declined. Allow it in Settings, or use "Photo of a barcode".':'Couldn\'t open the camera.';bcRedraw();return}
  bcRedraw();
  try{dec=await bcDecoder()}catch(e){bcStop();b.err='Couldn\'t load the barcode reader. Check your connection once, after that it works offline.';bcRedraw();return}
  var tick=async function(){
    if(!b.stream)return;
    var v=$('bcv'),code='';
    try{if(v&&v.readyState>=2)code=await dec(v)}catch(e){}
    if(!b.stream)return;
    code=String(code||'').replace(/\D/g,'');
    if(code.length>=8){if(navigator.vibrate)navigator.vibrate(60);bcStop();bcLookup(code);return}
    b.timer=setTimeout(tick,180);
  };
  b.timer=setTimeout(tick,300);
}
/** Turns the camera off (also called when the sheet closes or the tab changes). */
function bcStop(){var b=S.bc;clearTimeout(b.timer);b.timer=0;if(b.stream){b.stream.getTracks().forEach(function(t){t.stop()});b.stream=null}}
document.addEventListener('visibilitychange',function(){if(document.hidden&&S.bc.stream){bcStop();bcRedraw()}});

async function bcPhoto(inp){
  var f=inp.files&&inp.files[0];inp.value='';if(!f)return;
  var b=S.bc;b.err='';b.busy=true;bcRedraw();
  var code='';
  try{
    var dec=await bcDecoder();
    code=await dec(bcDet?await createImageBitmap(f):f);
  }catch(e){}
  b.busy=false;
  code=String(code||'').replace(/\D/g,'');
  if(!code){b.err='No barcode found in that photo. Try closer, sharper and with good light.';bcRedraw();return}
  bcLookup(code);
}
function bcManual(){var c=String(S.bc.manual||'').replace(/\D/g,'');if(c.length<8){S.bc.err='A barcode has 8 to 13 digits.';bcRedraw();return}bcLookup(c)}
function bcPick(code){var p=bcCache()[code];if(p)bcShow(p)}
function bcShow(p){var b=S.bc;b.prod=p;b.err='';b.nf=false;b.busy=false;b.grams=String(p.serving||100);bcRemember(p);bcRedraw()}

// LOOKUP
async function bcLookup(code){
  var b=S.bc,hit=bcCache()[code];
  if(hit){bcShow(hit);return}
  b.busy=true;b.err='';bcRedraw();
  try{
    var res=await fetch('/api/food?barcode='+code,{headers:authHeaders()});
    var d=await res.json().catch(function(){return {}});
    if(res.status===401){authExpired();throw new Error('auth')}
    b.busy=false;
    if(!res.ok){b.err=d.error||'Lookup failed. Try again.'}
    else if(!d.found){b.nf=true;b.err='Barcode '+code+' isn\'t in Open Food Facts yet. Use AI scan and take a photo of the nutrition label instead.'}
    else{bcShow(d.product);return}
  }catch(e){b.busy=false;b.err=navigator.onLine===false?'You\'re offline. Products you scanned before still work.':'Lookup failed. Try again.'}
  bcRedraw();
}

/** Logs the product: 0 = add to today, 1 = save as meal and add to today. */
async function bcUse(mode){
  var b=S.bc,p=b.prod;if(!p)return;var g=num(b.grams);if(!g){$('bcg').focus();return}
  var t=bcCalc(p,g),e={id:uid(),n:(p.name+' ('+g+' g)').slice(0,70),c:t.c,p:t.p,cb:t.cb,f:t.f};if(t.fi)e.fi=t.fi;
  if(mode===1){S.meals.push(e);await save('meals',{list:S.meals},'meal:'+e.id)}
  var d=today(),ne=withCat(Object.assign({},e,{id:uid()}));await setDay(d,dayList(d).concat([ne]),'e:'+ne.id);
  b.prod=null;b.grams='';b.manual='';closeSheet();render();
}
