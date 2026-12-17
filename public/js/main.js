/** Application entry point after the passcode gate is cleared.
 * Assigns the AI scan sample module and feature limits to state, loads all persisted
 * data (meals, gym, goals, weight, activity) via loadAll(), then renders the shell
 * unless a sheet is already open.
 */
async function init(){
  S.sample=AISample;S.lim={images:true};
  // 1) draw immediately from the local cache (fixes black screen on launch)
  try { loadCachedAll(); } catch(e){}
  render(); paintSync();
  // 2) refresh from the cloud and redraw
  try { await loadAll(); } catch(e){}
  if(!S.sheet)render(); else if(S.sheet==='profile')renderProfile(false);
}

/** Scroll listener: shrinks/hides the top bar when the user scrolls past 50px.
 * Uses passive listener for performance; toggles the 'on' class on the topbar element.
 */
window.addEventListener('scroll',function(){$('topbar').classList.toggle('on',window.scrollY>50)},{passive:true});

/** Generates the PWA apple-touch-icon dynamically on a canvas.
 * Draws a green gradient circular icon with a white arc accent, then appends a link
 * tag to <head> so iOS can use it when the user adds the app to their home screen.
 * Wrapped in try/catch so canvas failures don't break app startup.
 */
function makeIcon(){try{var c=document.createElement('canvas');c.width=c.height=180;var x=c.getContext('2d'),g=x.createLinearGradient(0,0,180,180);g.addColorStop(0,'#3d8bff');g.addColorStop(1,'#0a66f0');x.fillStyle=g;x.fillRect(0,0,180,180);x.lineWidth=16;x.lineCap='round';x.strokeStyle='rgba(255,255,255,.3)';x.beginPath();x.arc(90,90,44,0,7);x.stroke();x.strokeStyle='#fff';x.beginPath();x.arc(90,90,44,-Math.PI/2,Math.PI*0.9);x.stroke();var l=document.createElement('link');l.rel='apple-touch-icon';l.href=c.toDataURL('image/png');document.head.appendChild(l)}catch(e){}}
makeIcon();

/** Daily refresh: at midnight, reset the current date view and reload data.
 * Runs every 20 seconds to detect day rollover; when the date changes, updates
 * S.view and S.cal, reloads data, and re-renders if no sheet is open.
 */
var last=today();
setInterval(function(){var t=today();if(t!==last){last=t;S.view=t;S.cal=t.slice(0,7);loadAll().then(function(){if(!S.sheet)render()})}},20000);

/** Back to the app: push anything still waiting first, then reload data and check for updates. */
document.addEventListener('visibilitychange',function(){
  if(document.hidden)return;
  var t=today();last=t;
  syncNow();
  loadAll().then(function(){if(!S.sheet)render()});
  checkForAppUpdates();
});

/* ---------------------------------------------------------------------------
 * APP UPDATES + OFFLINE (v1.30)
 * The app files are kept on the phone by a service worker (/sw.js), so the app
 * opens instantly even with no signal. To ship a new version, bump the version in
 * public/macros.html (CURRENT_VERSION in the small inline script, which older app
 * versions also read to detect updates, and the VERSION_TRACKER comment) and in
 * public/version.json.
 * The update check downloads only /version.json (a few bytes, was the whole app).
 * When it changes, the new files are downloaded into the cache first and the page
 * reloads only once they are all in, so a bad connection can't leave a broken mix.
 * ------------------------------------------------------------------------- */
var APP_FILES = ['/macros.html','/css/app.css','/js/core.js','/js/sync.js','/js/render.js','/js/gym.js','/js/sheets.js','/js/barcode.js','/js/calendar.js','/js/auth.js','/js/profile.js','/js/desktop.js','/js/guide.js','/js/main.js','/favicon.png','/apple-touch-icon.png','/img/meals/breakfast.jpg','/img/meals/lunch.jpg','/img/meals/dinner.jpg','/img/meals/snack.jpg'];
var APP_CACHE = 'tracker-shell';
var updating = false;

async function checkForAppUpdates(){
  if (updating) return;
  try {
    var ctl = new AbortController(), tm = setTimeout(function(){ ctl.abort(); }, 8000);
    var res = await fetch('/version.json?_=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    clearTimeout(tm);
    if (!res.ok) return;
    var info = await res.json();
    if (info && info.sw === false) { disableOffline(); return; }   // emergency switch
    var v = info && info.v;
    if (!v || v === CURRENT_VERSION) return;
    // Don't try the same version more than once every 10 minutes (avoids reload loops
    // if the server still hands out old files for a moment after a deploy).
    var tried = {}; try { tried = JSON.parse(localStorage.getItem('mt__upd')) || {}; } catch(e){}
    if (tried.v === v && Date.now() - tried.at < 600000) return;
    try { localStorage.setItem('mt__upd', JSON.stringify({ v: v, at: Date.now() })); } catch(e){}
    updating = true;
    if (window.caches && navigator.serviceWorker && navigator.serviceWorker.controller) {
      // Download every file first; only swap them in when all arrived.
      var got = await Promise.all(APP_FILES.map(function(u){
        return fetch(u, { cache: 'no-store' }).then(function(r){ if (!r.ok) throw new Error(u); return [u, r]; });
      }));
      var c = await caches.open(APP_CACHE);
      await Promise.all(got.map(function(x){ return c.put(x[0], x[1]); }));
    }
    console.log('New version ' + v + ', reloading');
    window.location.reload();
  } catch(e) { updating = false; }
}

/** Turns offline mode off (used only if version.json says {"sw": false}). */
function disableOffline(){
  if (!navigator.serviceWorker) return;
  navigator.serviceWorker.getRegistrations().then(function(rs){ rs.forEach(function(r){ r.unregister(); }); });
  if (window.caches) caches.delete(APP_CACHE);
}

if (navigator.serviceWorker && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('/sw.js').catch(function(){});
}

/** Checks for app updates every 60 seconds. */
setInterval(checkForAppUpdates, 60000);
setTimeout(checkForAppUpdates, 3000);

/** Retry waiting uploads every 30 seconds while anything is unsynced. */
setInterval(function(){ if (Object.keys(Sync.pending).length) syncNow(); else paintSync(); }, 30000);

/** Starts the app (it loads behind the passcode screen) and runs the device/network check. */
passcodeGate();
init();
