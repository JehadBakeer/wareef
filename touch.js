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
/* The quality (2026-12-22, owner: "make the downloads adaptive to the connecton speed"; 2026-12-24: "add the adaptive
   quality", automatic with a menu: Auto / 480 / 720 / 1080, on the loading page and in the settings).
   SiteNet.level is '480', '720' or '1080'. On Auto it is judged from the site's own downloads as they come in, and again
   with each one (STEPS, Mbit/s); a level chosen by hand holds whatever the line does, and is kept for the next visit.
   SiteNet.film(src) gives the copy to fetch now for a film of the site, SiteNet.panos(image) a room picture's copies.
   On Auto what is already here is never fetched twice, except to be made sharper: a room's lighter picture and the house's
   lighter copy are followed by the full ones (walkthrough.js sharpen, app.js sharpenHouse). 'site-quality' tells of a
   change. docs/QUALITY.md: what each level loads. */
window.SiteNet = (() => {
  const STEPS = { to480: 2.5, from480: 4, to720: 7, from720: 11 };
  const BIG = 100e3; /* smaller files say more about the distance than about the line */
  const LEVELS = ['480', '720', '1080'];
  const saver = !!(navigator.connection && navigator.connection.saveData);
  const seen = [];
  let auto = saver ? '480' : '1080';
  let choice = 'auto';
  try { choice = localStorage.getItem('site-res') || 'auto'; } catch (error) { /* private window */ }
  if (![...LEVELS, 'max'].includes(choice)) choice = 'auto';
  const net = { mbps: null, saver };
  const touch = () => !!(window.SiteTouch && SiteTouch.touch);
  Object.defineProperties(net, {
    /* Max (2026-12-24, owner: "add the max settings"), on computers only: the 1080 files, the rooms drawn larger
       (walkthrough.js sizeCanvas) */
    levels: { get: () => ['auto', ...LEVELS, ...(touch() ? [] : ['max'])] },
    choice: { get: () => (choice === 'max' && touch() ? '1080' : choice) },
    level: { get: () => (choice === 'auto' ? auto : choice === 'max' ? '1080' : choice) },
    /* the line is known to be fast, or nothing was downloaded to judge it by */
    fast: { get: () => net.level === '1080' && (net.mbps === null || net.mbps > STEPS.from720) },
    /* anything under the full quality */
    slow: { get: () => net.level !== '1080' },
  });
  const tell = (was) => { if (net.level !== was) window.dispatchEvent(new CustomEvent('site-quality', { detail: { level: net.level, by: 'line' } })); };
  net.choose = (level) => {
    if (level === choice || !net.levels.includes(level)) return;
    choice = level;
    try { localStorage.setItem('site-res', level); } catch (error) { /* private window */ }
    window.dispatchEvent(new CustomEvent('site-quality', { detail: { level: net.level, by: 'hand' } }));
  };
  /* A film's copies, lightest first; the last is the full one. The upright phone films have copies of their own; the
     upright phone films of the upper floors exist in one size only (540 x 960). */
  net.copies = (src) => {
    const tall = /^flights\/phone\/((?:drop|ground-in|ground-out)-tall\.mp4)$/.exec(src || '');
    if (tall) return [`flights/phone/480/${tall[1]}`, `flights/phone/light/${tall[1]}`, src];
    const wide = /^flights\/([^/]+\.mp4)$/.exec(src || '');
    if (wide) return [`flights/phone/${wide[1]}`, `flights/720/${wide[1]}`, src];
    /* a phone's wide films (held sideways, and the floor switches): the 720 copy is their full one */
    const small = /^flights\/phone\/((?!.*-tall\.)[^/]+\.mp4)$/.exec(src || '');
    if (small) return [src, src, `flights/720/${small[1]}`];
    return [src, src, src];
  };
  net.film = (src) => net.copies(src)[LEVELS.indexOf(net.level)];
  /* A room picture's copies, lightest first: 2048, 4096 and 8192 across (a phone's full one is the 4096). */
  net.panos = (image) => {
    const real = /^photoreal\/([^/]+)$/.exec(image);
    if (real) return [`shots/2048/photoreal/${real[1]}`, image, image];
    const shot = /^shots\/(?:phone\/)?([^/]+\/[^/]+)$/.exec(image);
    if (!shot) return [image, image, image];
    const phone = `shots/phone/${shot[1]}`;
    return [`shots/2048/${shot[1]}`, phone, window.SiteTouch && SiteTouch.small ? phone : image];
  };
  /* A still picture's copies, lightest first (2026-12-24, owner: "span across all assets in the site moves/films 360s and
     images"; made by docs/make-copies.py): the rooms' images, the plan's room photos, the floor plans, the house's
     pictures, the loading page's. */
  net.pictures = (file) => {
    const at = (level) => file.replace('/', `/${level}/`);
    if (/^(pictures\/[^/]+|plans)\/[^/]+\.jpg$/.test(file) || file === 'flights/phone/ground-rest-tall.jpg') return [at('480'), at('720'), file];
    if (/^(photos\/[^/]+\/[^/]+\.jpg|landing\/[^/]+\.webp)$/.test(file)) return [at('480'), file, file];
    if (file === 'ui/house.jpg') return ['ui/house-phone.jpg', 'ui/720/house.jpg', file];
    if (file === 'ui/house-phone.jpg') return [file, file, 'ui/720/house.jpg'];
    return [file, file, file];
  };
  /* The copy to show at once, and the one to end on: on Auto the full one follows (on a very slow line the one after the
     lightest), as for the rooms' 360s. */
  net.picture = (file) => net.pictures(file)[LEVELS.indexOf(net.level)];
  net.pictureEnd = (file) => (net.choice !== 'auto' || saver ? net.picture(file) : net.pictures(file)[net.level === '480' ? 1 : 2]);
  /* Fetched and decoded behind what the visitor waits for, one at a time; done(copy) if it is still wanted by then. */
  let line = Promise.resolve();
  net.follow = (file, wanted, done) => {
    const from = net.picture(file);
    if (net.pictureEnd(file) === from) return;
    line = line.then(async () => {
      await net.clear();
      const end = net.pictureEnd(file);
      if (!wanted() || end === from) return;
      const img = new Image();
      img.fetchPriority = 'low';
      img.src = end;
      await img.decode();
      if (wanted()) done(img, end);
    }).catch(() => {}); /* the lighter one stays */
  };
  /* A picture put in an img: the line's copy now, the full one after it. follow: false = the caller asks for that later. */
  net.show = (img, file, follow = true) => {
    img.dataset.file = file;
    img.src = net.picture(file);
    if (follow) net.sharpen(img);
  };
  net.sharpen = (img) => {
    const { file } = img.dataset;
    if (file) net.follow(file, () => img.isConnected && img.dataset.file === file, (full, end) => { img.src = end; });
  };
  /* a quality chosen by hand: the pictures on the page change to it */
  window.addEventListener('site-quality', (event) => {
    if (event.detail.by !== 'hand') return;
    document.querySelectorAll('img[data-file]').forEach((img) => {
      const { file } = img.dataset;
      const next = new Image();
      next.src = net.picture(file);
      next.decode().then(() => { if (img.dataset.file === file && next.getAttribute('src') === net.picture(file)) { img.src = net.picture(file); net.sharpen(img); } }, () => {});
    });
  });
  net.judge = (mbps) => {
    net.mbps = mbps;
    if (saver) return;
    const was = net.level;
    if (mbps < STEPS.to480) auto = '480';
    else if (mbps < STEPS.to720) auto = auto === '480' && mbps < STEPS.from480 ? '480' : '720';
    else if (mbps > STEPS.from720 || auto === '480') auto = mbps > STEPS.from720 ? '1080' : '720';
    tell(was);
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
