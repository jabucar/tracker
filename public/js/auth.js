// AI SCANNER BACKEND
/** Converts a Blob to a data URL (base64) for sending to the scan API. */
function blobToData(b){return new Promise(function(ok,no){var fr=new FileReader();fr.onload=function(){ok(fr.result)};fr.onerror=no;fr.readAsDataURL(b)})}

/** Fallback AI sample implementation. Posts the prompt (+ optional image as data URL)
 * to /api/scan and returns the parsed JSON result. Handles abort and error codes.
 */
var AISample={
  limits:function(){return Promise.resolve({images:true})},
  json:async function(q,o){
    var body={prompt:q};if(o&&o.images)body.image=await blobToData(o.images);
    var res;
    try{res=await fetch('/api/scan',{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body:JSON.stringify(body),signal:o&&o.signal})}
    catch(e){var er=new Error('x');er.code=e&&e.name==='AbortError'?'cancelled':'net';throw er}
    var d=await res.json().catch(function(){return {}});
    if(res.status===401)authExpired();
    if(!res.ok){var er2=new Error(d.error||'x');er2.code=res.status===429?'rate_limited':'err';throw er2}
    return d;
  },
  /** Meal scan: POST /api/scan {mode:'meal'}; the server answers with foods + grams
   * and computes nutrition from its food table (see src/routes/api/scan.ts).
   * blobs: the photos in order; the server numbers them Photo 1, Photo 2, ... */
  meal:async function(text,blobs,signal){
    var body={mode:'meal',text:text||''};blobs=(blobs||[]).filter(Boolean);
    if(blobs.length)body.images=await Promise.all(blobs.map(blobToData));
    var res;
    try{res=await fetch('/api/scan',{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body:JSON.stringify(body),signal:signal})}
    catch(e){var er=new Error('x');er.code=e&&e.name==='AbortError'?'cancelled':'net';throw er}
    var d=await res.json().catch(function(){return {}});
    if(res.status===401)authExpired();
    if(!res.ok){var er2=new Error(d.error||'x');er2.code=res.status===429?'rate_limited':'err';throw er2}
    return d;
  }
};
// PASSCODE GATE
/** The passcode is checked on the server (POST /api/sync?key=unlock, env APP_PASSCODE).
 * A correct code returns a token that is kept in localStorage and sent with every
 * /api/sync and /api/scan request; without it the server answers 401.
 */
var AUTH_KEY = 'tracker_token_v1';
var passcodeInput='';
var passcodeBusy=false;
// The passcode can be 4–8 digits. The server reports the length in GET /api/sync?key=whoami
// (it is remembered here), so the app knows when the code is complete.
var PC_LEN_KEY = 'tracker_pc_len';
function pcLen(){ try { var n = parseInt(localStorage.getItem(PC_LEN_KEY), 10); return n >= 4 && n <= 8 ? n : 4; } catch(e){ return 4 } }

function getToken(){ try { return localStorage.getItem(AUTH_KEY) || '' } catch(e){ return '' } }
/** Adds the auth token header to a headers object. */
function authHeaders(h){ h = h || {}; var t = getToken(); if (t) h['x-tracker-token'] = t; return h; }
/** Called when the server rejects the token (e.g. passcode changed): sign this device out. */
function authExpired(){
  try { localStorage.removeItem(AUTH_KEY); } catch(e){}
  if ($('passcode-screen').style.display !== 'flex') showPasscode('Enter passcode');
}

/** Appends a digit to the passcode buffer and updates the dot indicators.
 * When 4 digits are entered, sends them to the server. On success: stores the token,
 * hides the passcode screen and reloads data. On failure: clears the buffer.
 *
 * @param {string} d - Single digit character
 */
async function passkeyPress(d){
  if(passcodeBusy || passcodeInput.length>=pcLen()) return;
  passcodeInput+=d;
  updatePasscodeDots();
  if(passcodeInput.length<pcLen()) return;
  passcodeBusy=true;
  var res=null, j={};
  try {
    res = await fetch('/api/sync?key=unlock', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode: passcodeInput }) });
    j = await res.json().catch(function(){ return {} });
  } catch(e){}
  passcodeBusy=false;
  if(res && res.ok && j.token){
    try { localStorage.setItem(AUTH_KEY, j.token); } catch(e){}
    document.getElementById('passcode-screen').style.display='none';
    passcodeInput='';
    updatePasscodeDots();
    trustCurrentDevice();
    // Redraw after the overlay is gone so iOS repaints the app (fixes black screen after unlock)
    if(!S.sheet) render();
    requestAnimationFrame(function(){ window.scrollTo(0,0); });
    // Data requests made before unlocking were refused, so load everything again
    loadAll().then(function(){ if(!S.sheet) render(); else if(S.sheet==='profile') renderProfile(false); }).catch(function(){});
  } else {
    $('passcode-reason').textContent = !res ? 'No connection' : res.status === 429 ? 'Too many attempts, try later' : 'Wrong passcode';
    setTimeout(function(){ passcodeInput=''; updatePasscodeDots(); }, 300);
  }
}
/** Removes the last digit from the passcode buffer and refreshes the dot indicators.
 * Used when the user presses backspace/delete on the passcode screen.
 */
function passkeyDelete(){
  passcodeInput=passcodeInput.slice(0,-1);
  updatePasscodeDots();
}

// TRUSTED DEVICES / NETWORKS
// The passcode is only asked on a new device (nothing in localStorage) or when the
// device connects from a network it has not unlocked from before. The network id comes
// from GET /api/sync?key=whoami (IPv4 = full address, IPv6 = /64 prefix, because iPhones
// rotate their IPv6 address). If the network check fails (offline), a trusted device opens.
var TRUST_KEY = 'tracker_trusted_v1';
var pendingNet = null;

function getTrust(){ try { return JSON.parse(localStorage.getItem(TRUST_KEY)) || null } catch(e){ return null } }

/** Returns the current network id from the server, or null if it can't be determined. */
async function getNetworkId(){
  try {
    var ctl = new AbortController(); var t = setTimeout(function(){ ctl.abort() }, 4000);
    var r = await fetch('/api/sync?key=whoami&_=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    var j = await r.json();
    if (j && j.len >= 4 && j.len <= 8) { try { localStorage.setItem(PC_LEN_KEY, String(j.len)); } catch(e){} updatePasscodeDots(); }
    return (j && j.net) ? String(j.net) : null;
  } catch(e){ return null }
}

function showPasscode(reason){
  $('passcode-reason').textContent = reason;
  $('passcode-screen').style.display = 'flex';
  updatePasscodeDots();
  getNetworkId();   // refreshes the passcode length in case it was changed
}

/** Decides on startup whether the passcode screen is needed. */
async function passcodeGate(){
  var t = getTrust();
  if (!getToken()) { showPasscode(t && t.device ? 'Enter passcode' : 'New device'); pendingNet = await getNetworkId(); return; }
  if (!t || !t.device) { showPasscode('New device'); pendingNet = await getNetworkId(); return; }
  var net = await getNetworkId();
  if (net === null) return;                       // offline / check failed → trusted device opens
  if ((t.nets || []).indexOf(net) >= 0) return;   // known network
  pendingNet = net;
  showPasscode('New network');
}

/** After a correct passcode: remember this device and the current network. */
async function trustCurrentDevice(){
  var t = getTrust() || {};
  if (!t.device) t.device = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  t.nets = t.nets || [];
  var net = pendingNet || await getNetworkId();
  if (net && t.nets.indexOf(net) < 0) t.nets.push(net);
  if (t.nets.length > 30) t.nets = t.nets.slice(-30);
  try { localStorage.setItem(TRUST_KEY, JSON.stringify(t)); } catch(e){}
  pendingNet = null;
}

/** Updates the visual dot indicators for the passcode entry.
 * Shows filled dots for entered digits and dimmed dots for remaining positions.
 */
function updatePasscodeDots(){
  var box=document.getElementById('passcode-dots'), n=pcLen();
  if(box.children.length!==n){ var h=''; for(var i=0;i<n;i++) h+='<div style="width:14px;height:14px;border-radius:50%;background:var(--pill2)"></div>'; box.innerHTML=h; }
  var dots=box.querySelectorAll('div');
  dots.forEach(function(dot,i){ dot.style.background = i<passcodeInput.length ? 'var(--fg)' : 'var(--pill2)'; });
}
