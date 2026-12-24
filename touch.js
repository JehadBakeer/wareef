/* One screen-frame wait shared by every script (PERFORMANCE PHASE 01): the guide, the interface, the walkthrough and
   app.js each awaited frames in loops of their own, up to ~630 frame callbacks a second on a plan (measured); now all
   the waiters of a frame share one callback. */
window.SiteFrame = (() => {
  let next = null;
  return () => next || (next = new Promise((done) => requestAnimationFrame((t) => { next = null; done(t); })));
})();
/* The loading ring (2026-12-22, owner: "when the phone is loading something and the screen is frozen show a loading icon
   that fits with the ui"): whatever holds the screen for a file says so here. SiteWait() starts a wait and returns the
   function that ends it; SiteWait.on(promise) waits with a promise; SiteWait.film(video) follows a film that runs dry
   while it plays. The ring (ui.css .wx-wait) comes in only once a wait has lasted a moment. */
window.SiteWait = (() => {
  let waits = 0;
  const tell = () => document.documentElement.classList.toggle('site-waiting', waits > 0);
  const begin = () => {
    let on = true;
    waits += 1;
    tell();
    return () => { if (!on) return; on = false; waits -= 1; tell(); };
  };
  begin.on = (promise) => { const end = begin(); Promise.resolve(promise).then(end, end); return promise; };
  begin.film = (video) => {
    let end = null;
    const over = () => { if (end) end(); end = null; };
    video.addEventListener('waiting', () => { if (!end && !video.paused) end = begin(); });
    ['playing', 'timeupdate', 'pause', 'ended', 'error', 'emptied'].forEach((type) => video.addEventListener(type, over));
    return video;
  };
  return begin;
})();
/* Downloads that follow the connection (2026-12-22, owner: "make the downloads adaptive to the connecton speed").
   SiteNet.slow is judged from the site's own downloads as they come in, and again with each one: under SLOW Mbit/s the
   films still to come are fetched as light copies (same frames and timing), over FAST the full ones again. The pictures
   the visitor stops at (the 360s, the plans) are always the full ones.
   SiteNet.film(src) gives the copy to fetch now for a film of the site; what is already here is never fetched twice. */
window.SiteNet = (() => {
  const SLOW = 7;
  const FAST = 11;
  const BIG = 100e3; /* smaller files say more about the distance than about the line */
  const saver = !!(navigator.connection && navigator.connection.saveData);
  const seen = [];
  const net = { mbps: null, slow: saver };
  /* The upright phone films with a light copy of their own (flights/phone/light/). */
  const TALL = /^flights\/phone\/((?:drop|ground-in|ground-out)-tall\.mp4)$/;
  net.lightOf = (src) => {
    const tall = TALL.exec(src);
    if (tall) return `flights/phone/light/${tall[1]}`;
    if (/^flights\/[^/]+\.mp4$/.test(src)) return src.replace('flights/', 'flights/phone/');
    if (/^moves\/(?!phone\/).+\.mp4$/.test(src)) return src.replace('moves/', 'moves/phone/');
    return null;
  };
  net.film = (src) => (net.slow && src && net.lightOf(src)) || src;
  net.judge = (mbps) => {
    net.mbps = mbps;
    if (saver) return;
    if (mbps < SLOW) net.slow = true; else if (mbps > FAST) net.slow = false;
  };
  /* The line's speed over the last few big files: their bytes over the time any of them was coming in (several come at once). */
  const measure = () => {
    let bytes = 0;
    let time = 0;
    let end = -1;
    [...seen].sort((a, b) => a.from - b.from).forEach((s) => {
      bytes += s.bytes;
      time += Math.max(0, s.to - Math.max(s.from, end));
      end = Math.max(end, s.to);
    });
    if (bytes > 400e3 && time > 0) net.judge((bytes * 8) / time / 1000);
  };
  try {
    new PerformanceObserver((list) => {
      let news = false;
      list.getEntries().forEach((e) => {
        if (e.transferSize < BIG || !(e.responseEnd > e.responseStart) || !e.responseStart) return; /* 0: from the browser's cache */
        seen.push({ bytes: e.transferSize, from: e.responseStart, to: e.responseEnd });
        news = true;
      });
      while (seen.length > 5) seen.shift();
      if (news) measure();
    }).observe({ type: 'resource', buffered: true });
  } catch (error) { /* no measuring here: the opening film's own check still stands */ }
  /* What the visitor asked for goes before what is only fetched ahead (2026-12-23). now(url, promise): a file wanted on
     screen, coming in; meanwhile the files fetched ahead (behind) are stopped and asked for again after it, and long
     downloads wait at clear(). A file fetched ahead that turns out to be wanted now is simply carried on (claimed). */
  const wanted = new Set();
  const ahead = new Map();
  let calm = null;
  let calmed = null;
  net.clear = () => calm || Promise.resolve();
  net.now = (url, promise) => {
    const mine = {};
    wanted.add(mine);
    if (!calm) calm = new Promise((done) => { calmed = done; });
    const job = ahead.get(url);
    if (job) { job.claimed = true; job.go(); }
    ahead.forEach((other) => { if (!other.claimed && other.cut) other.cut.abort(); });
    const over = () => {
      wanted.delete(mine);
      if (wanted.size || !calm) return;
      calm = null;
      calmed();
    };
    promise.then(over, over);
    return promise;
  };
  /* get(signal) fetches the file, at a low priority of its own choosing. */
  net.behind = async (url, get) => {
    const job = { claimed: false, cut: null, go: null };
    const claimed = new Promise((done) => { job.go = done; });
    ahead.set(url, job);
    try {
      for (;;) {
        if (!job.claimed) await Promise.race([net.clear(), claimed]);
        job.cut = new AbortController();
        try { return await get(job.cut.signal); } catch (error) { if (!job.cut.signal.aborted) throw error; }
      }
    } finally { ahead.delete(url); }
  };
  return net;
})();
/* How long the visitor waits, in ms (2026-12-23), for checking the site: read SiteTimes in the browser's console. Nothing
   is sent anywhere. view = the page opened -> Start can be pressed; rest = Start -> the house at rest; house = Start -> the
   house can be turned; rooms = each room chosen -> its panorama on screen. */
window.SiteTimes = (() => {
  const times = { view: null, rest: null, house: null, rooms: [] };
  let start = 0;
  const since = (t) => Math.round(performance.now() - t);
  addEventListener('site-view', () => { times.view = since(0); });
  addEventListener('site-start', () => { start = performance.now(); });
  addEventListener('site-rest', () => { if (times.rest === null) times.rest = since(start); });
  addEventListener('site-orbit-live', () => { if (times.house === null) times.house = since(start); });
  Object.defineProperty(times, 'room', { value: (room, from) => { times.rooms.push({ room, ms: since(from) }); if (times.rooms.length > 50) times.rooms.shift(); } });
  return times;
})();
/* Phones and tablets (2026-12-13, owner: "i want to make a phone version of the site", "make sure it works for ios and
   android with tablets and ipads"). One site for every screen: on a touch screen this file
   - marks the page (html.touch, and html.small on a phone) so the interface can fit itself to a finger,
   - tells app.js (window.SiteTouch): a phone plays the small films only, and keeps less in memory,
   - stops the page zooming or scrolling under a pinch, a double tap or a long press,
   - turns the phone's own back gesture (Android) into the interface's back step (ui.js SiteUIHooks.back: closes a card or
     a sheet, else leaves the plan for the room it came from).
   2026-12-17: the old interface's tap texts, Back button, minimap taps and orbit drag hint left with that interface (owner's
   UI boards PDF: "remove and forget all the ui currently built"). */
(() => {
  /* Phone / tablet layout on a computer (owner 12-18: "at the landing page give me the option to use the phone/tablet
     layout on pc"): device.html shows the site in a phone- or tablet-sized frame with ?device=phone|tablet, and the site
     then takes itself for that device (touch layout, the phone's light films). */
  const forced = (() => { try { return new URLSearchParams(location.search).get('device'); } catch (error) { return null; } })();
  const coarse = matchMedia('(pointer: coarse)').matches;
  const noHover = !matchMedia('(hover: hover)').matches;
  const touch = forced === 'phone' || forced === 'tablet' || (forced !== 'pc' && (coarse || (navigator.maxTouchPoints > 0 && noHover)));
  const shortSide = Math.min(screen.width, screen.height);
  const small = forced === 'phone' || (forced !== 'tablet' && touch && shortSide < 600);
  window.SiteTouch = { touch, small, forced: forced === 'phone' || forced === 'tablet' ? forced : null };
  if (!touch) return;

  const html = document.documentElement;
  html.classList.add('touch');
  if (window.SiteTouch.forced) html.classList.add('framed');
  if (small) html.classList.add('small');
  const meta = document.querySelector('meta[name="viewport"]');
  if (meta) meta.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
  /* iOS Safari ignores user-scalable: its own pinch events are stopped instead. */
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => document.addEventListener(type, (event) => event.preventDefault(), { passive: false }));
  document.addEventListener('dblclick', (event) => event.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', (event) => { if (!event.target.closest('input, textarea')) event.preventDefault(); });

  /* Android's back gesture (and a browser's back button): steps back inside the site while there is somewhere to go back
     to, and leaves the site otherwise. */
  try {
    history.replaceState({ site: 'base' }, '');
    history.pushState({ site: 'in' }, '');
    window.addEventListener('popstate', () => {
      const hooks = window.SiteUIHooks;
      if (hooks && hooks.back && hooks.back()) history.pushState({ site: 'in' }, '');
      else history.back();
    });
  } catch (error) { /* a page opened from a file may refuse history */ }
})();
