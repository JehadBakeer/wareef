/* Prototype 4 (rendered): the live site (Prototype 4 (live), homes/wareef-a28) with its 3D swapped for pictures and films
   made from it (2026-12-04, owner: "the goal for the rendered site is to be exactly like the live site but have it pre
   rendered"). The page, its buttons, texts and Arabic are the live site's; what the live site draws in 3D comes from:
     House      a still picture of the house (no orbit, owner 12-22); the floor pointed at is lit live over it (live3d.js).
     Flights    flights\: the live camera's flight from the orbit into each floor's plan and back out, all from one
                angle, the street side (owner: "make it one angle to make the project as small as possible"). The way
                out flies back to it and hands over to the still.
     Plans      plans\, each the last frame of its flight in, with the rooms' shapes and dots.
     Stops      the walkthrough (walkthrough.js): 360° pictures with a film for each move (first floor so far).
   Between a plan and a stop it is a plain fade (owner: "dont do flights in and out of rooms to floor plan keep those a
   fade in/out"). */
(() => {
  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const stage = $('stage');
  const view = $('view');
  const shapes = $('plan-shapes');
  const markersBox = $('markers');
  const veil = $('veil');
  const tip = $('tip');
  const leader = $('leader');
  const cursor = $('cursor');
  const SVG = 'http://www.w3.org/2000/svg';
  const fromFile = location.protocol === 'file:';
  const DOUBLE_CLICK = 450; // tour.js
  const ORBIT_HURRY = 0.6; // tour.js: the Orbit button's pace
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const frame = window.SiteFrame || (() => new Promise((done) => requestAnimationFrame(done)));
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  /* The new interface (2026-12-17, owner's UI boards PDF: "remove and forget all the ui currently built"): ui.js draws
     every control and leads the visit; this file only plays the films, the orbit and the plans for it. The old controls
     (floor tips, room cards, the Play button, wheel steps) stay off while NEW_UI is on. */
  const NEW_UI = true;
  /* NO ORBIT (owner 12-22: "remove the orbit for good"): the house does not turn. The opening's lift ends on the rest view
     and stays there, a still picture (ui/rest.jpg, ui/rest-phone.jpg; upright phones flights/phone/rest-tall.jpg); floors
     light up under the pointer (a finger: first tap lights, second goes in) and a click goes in. The orbit films, the
     Gaussian splat and everything that turned them are in git history before this change (last in e9f4aa6). orbit.json stays:
     the camera path it describes is what places the floor lights on the still. */
  const loadData = (name) => (fromFile && window.SITE_DATA ? Promise.resolve(window.SITE_DATA[name])
    : fetch(`${name}.json`, { cache: 'no-cache' }).then((r) => r.json()).catch(() => window.SITE_DATA && window.SITE_DATA[name]));
  let orbit = null;
  let plans = null;
  let photos = {};
  let tour = null;
  let flights = null;

  /* Modes as the live site's (tour.js setMode): building (the orbit), floor (a plan), show (a stop), moving (a flight). */
  let mode = 'building';
  let busy = false;
  /* Start walkthrough stays hidden until the opening film has ended and the orbit film has taken over (2026-12-09). */
  let openingOver = false;
  const setMode = (next) => {
    mode = next;
    app.dataset.mode = next;
    $('floor-index').hidden = $('prompt').hidden = $('legal').hidden = true;
    $('start-walk').hidden = next !== 'building' || !openingOver;
    $('unit').hidden = next !== 'floor';
    markersBox.hidden = next !== 'floor';
    if (next !== 'building') setHover(null);
    /* only the scene on screen works (PERFORMANCE PHASE 01): the 3D house rests while a plan or a stop is up */
    if (next === 'building') wakeHouse(); else if (next === 'floor' || next === 'show') restHouse();
    syncOrbitButton();
  };
  /* The Whole house view button hides at the orbit itself (tour.js goToOrbit). */
  const syncOrbitButton = () => $('to-orbit').setAttribute('aria-disabled', String(mode === 'building' && !busy));

  /* The live veil (tour.js fade), for the plain fades. */
  const fadeVeil = (from, to, ms) => veil.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
  const fadeThrough = async (work) => {
    app.classList.add('flying');
    await fadeVeil(0, 1, 260);
    await work();
    await frame();
    await fadeVeil(1, 0, 320);
    veil.getAnimations().forEach((a) => a.cancel());
    app.classList.remove('flying');
  };

  /* ---------- Placing pictures on the stage ---------- */
  const stageBox = () => stage.getBoundingClientRect();
  /* The orbit fills the stage (never cropping more than about a third of its width); a plan fits inside it. */
  const coverPlace = (w, h) => {
    const box = stageBox();
    let scale = Math.max(box.width / w, box.height / h);
    /* Phones fill the screen whatever it crops (2026-12-19, owner picked "fill by cropping" over bars on an upright phone). */
    const phone = window.SiteTouch && SiteTouch.small;
    if (!phone && w * scale * 0.64 > box.width) scale = box.width / (w * 0.64);
    return { x: (box.width - w * scale) / 2, y: (box.height - h * scale) / 2, w: w * scale, h: h * scale };
  };
  const containPlace = (w, h) => {
    const box = stageBox();
    /* Fitted inside, or filling the screen where that crops next to nothing (the plans' rooms reach 2% from their sides). */
    const scale = Math.min(Math.max(box.width / w, box.height / h), Math.min(box.width / w, box.height / h) * 1.03);
    return { x: (box.width - w * scale) / 2, y: (box.height - h * scale) / 2, w: w * scale, h: h * scale };
  };
  const orbitPlace = () => coverPlace(orbit.width, orbit.height);
  /* The plan sized as the live plan is: by the screen's height alone, its picture 1.089 times as tall as the screen and
     centred, the sides cropped on a narrower screen (measured side by side, 2026-12-04, at 1530 x 790 and 1146 x 790:
     the live plan's rooms sit where this puts them, within a few pixels). */
  const PLAN_ZOOM = 1.0894;
  const basePlanPlace = () => {
    const box = stageBox();
    /* Never narrower than the screen (2026-12-07, owner: "why is there side bars"): on a wide screen the plan and its
       films are made wide enough to reach both sides, rather than leaving bars of blurred ground beside them. */
    let scale = Math.max((box.height * PLAN_ZOOM) / plans.height, box.width / plans.width);
    /* A screen standing upright (phones and tablets held upright, 2026-12-13): sized by its width instead, so the house's
       rooms (nearly the picture's whole width) reach across it rather than running off both sides. */
    if (box.height > box.width) scale = box.width / (plans.width * 0.92);
    /* A phone held sideways (2026-12-15, owner's iPhone screenshots: the top bar covered the plan's top rooms): the whole
       plan fits between the top bar and the floor buttons. */
    let top = 0;
    let room = box.height;
    if (window.SiteTouch && SiteTouch.small && box.width > box.height) {
      /* Fitted to the house itself, not the whole picture with its lawns (2026-12-15, owner's screenshots: the plan
         looked small): the rooms' outer edges on every floor sit within HOUSE of the picture. */
      const HOUSE = { x0: 0.018, x1: 0.988, y0: 0.21, y1: 0.84 };
      top = 84;
      room = box.height - top - 46;
      const hw = HOUSE.x1 - HOUSE.x0;
      const hh = HOUSE.y1 - HOUSE.y0;
      scale = Math.min((box.width - 16) / (plans.width * hw), room / (plans.height * hh));
      /* No side bars (2026-12-15, owner: "Remove the side bars"): never narrower than the screen. */
      scale = Math.max(scale, box.width / plans.width);
      const w = plans.width * scale;
      const h = plans.height * scale;
      const cx = (box.width - w) / 2;
      const cy = top + room / 2 - (HOUSE.y0 + hh / 2) * h;
      return { x: cx, y: cy, w, h };
    }
    const w = plans.width * scale;
    const h = plans.height * scale;
    return { x: (box.width - w) / 2, y: top + (room - h) / 2, w, h };
  };
  /* rot: the plan picture turned about its own centre (radians; the new interface's card turns the plan upright on a screen
     held upright, 2026-12-17). */
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t, rot: (a.rot || 0) + ((b.rot || 0) - (a.rot || 0)) * t });
  /* The new interface's plan card (ui.js setPlanView): the plan drawn inside a box of the stage, fitted to the floor's
     rooms (bounds, 0..1 of the picture), zoomed and panned by the visitor, and eased in from the full-screen place the
     flight lands on (mix 0 -> 1). */
  let planView = null;
  const fullPlanPlace = basePlanPlace;
  const cardPlanPlace = () => {
    const v = planView;
    const b = v.bounds || { x0: 0, x1: 1, y0: 0, y1: 1 };
    const bw = (b.x1 - b.x0) * plans.width;
    const bh = (b.y1 - b.y0) * plans.height;
    /* turned a quarter (upright card): the floor's width runs down the card */
    const rot = v.rot || 0;
    const quarter = Math.abs(Math.sin(rot)) > 0.5;
    /* pad: the card's top and bottom strips under the floating tabs and buttons (desktop, 2026-12-17), kept clear of the plan */
    const pt = (v.pad && v.pad.t) || 0;
    const pb = (v.pad && v.pad.b) || 0;
    const fh = Math.max(60, v.box.h - pt - pb);
    const fit = quarter ? Math.min(v.box.w / bh, fh / bw) : Math.min(v.box.w / bw, fh / bh);
    const scale = fit * (v.zoom || 1);
    const w = plans.width * scale;
    const h = plans.height * scale;
    const cx = v.box.x + v.box.w / 2 + (v.panX || 0);
    const cy = v.box.y + pt + fh / 2 + (v.panY || 0);
    /* the floor's middle lands on (cx, cy): the picture's centre sits back from it by the turned offset */
    const dx = ((b.x0 + b.x1) / 2 - 0.5) * w;
    const dy = ((b.y0 + b.y1) / 2 - 0.5) * h;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const mx = cx - (dx * c - dy * sn);
    const my = cy - (dx * sn + dy * c);
    return { x: mx - w / 2, y: my - h / 2, w, h, rot };
  };
  const placedPlan = () => {
    if (!planView || !planView.box) return fullPlanPlace();
    /* The plan stays where the floor film lands (owner 12-18: "it settles then realigns"): the film ends on the card's
       place itself, and only the card's rounded frame eases in around it (mix, drawPlan's clip). */
    return cardPlanPlace();
  };
  const planPlace = placedPlan;

  /* The plan's own blurred ground fills the stage round the plan picture, as the live plan's ground reaches the screen's
     edges whatever its shape. */
  const planFill = Object.assign(document.createElement('div'), { className: 'plan-fill' });
  /* The plan's blurred ground: blurred once into a small picture (about 200 px wide) and shown scaled up, so the
     graphics card does not blur the whole screen again on every frame its fade changes (it was a CSS blur of 28 px). */
  const bakedFills = new Map();
  const bakeFill = (f, img) => {
    if (bakedFills.has(f.level) || !img || !img.naturalWidth) return;
    const w = 200;
    const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
    const scale = w / Math.max(1, stageBox().width || 1530);
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const x = c.getContext('2d');
    x.filter = `blur(${(28 * scale).toFixed(2)}px) brightness(0.92)`;
    const pad = Math.ceil(28 * scale * 2);
    x.drawImage(img, -pad, -pad, w + pad * 2, h + pad * 2);
    /* Encoded off the page's thread (2026-12-10, smoothness: toDataURL here held the page ~130 ms as a plan loaded). */
    bakedFills.set(f.level, null);
    c.toBlob((blob) => { if (blob) bakedFills.set(f.level, URL.createObjectURL(blob)); else bakedFills.delete(f.level); }, 'image/jpeg', 0.9);
  };
  const setPlanFill = (f, opacity) => {
    if (f) {
      const baked = bakedFills.get(f.level);
      planFill.classList.toggle('baked', !!baked);
      planFill.style.backgroundImage = `url("${baked || SiteNet.picture(pictureOf(f))}")`;
    }
    const o = String(opacity);
    if (planFill.style.opacity !== o) planFill.style.opacity = o;
  };

  /* ---------- The house: the 3D house (a Gaussian splat, splat/, docs/SPLAT-ORBIT.md) that turns under the hand, over one
     still picture, the opening film's last frame, which stands there until the 3D house is in, or if it cannot be shown.
     The old orbit films are gone (owner 12-22: "remove the orbit for good", "even the gaussian, I can't look around the
     house": only the films were meant). ---------- */
  const houseStill = $('house-still');
  /* A picture put in an img, tried twice: true once the whole of it is in and decoded. */
  const pictureIn = async (img, file) => {
    img.dataset.file = file;
    for (let n = 0; n < 2; n += 1) {
      const ok = await new Promise((done) => { img.onload = () => done(true); img.onerror = () => done(false); img.src = SiteNet.picture(file); });
      if (ok) { await img.decode().catch(() => {}); return true; }
      img.removeAttribute('src');
      await wait(800);
    }
    return false;
  };
  const frameBox = $('orbit-frame');
  const placeHouse = () => {
    if (!orbit) return;
    const at = orbitPlace();
    Object.assign(frameBox.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
    if (splat) splat.resize();
  };
  const duration = () => orbit.seconds;
  let splat = null;
  let splatShown = null;
  let houseResting = false;
  /* The angle on screen, as seconds along the full turn (duration() is once round). */
  let shownTime = 0;
  const wrapTime = (t) => ((t % duration()) + duration()) % duration();
  /* The short way round from the angle on screen to angle t, in seconds along the turn. */
  const wayTo = (t) => { const by = wrapTime(t - shownTime); return by > duration() / 2 ? by - duration() : by; };
  const wakeHouse = () => { houseResting = false; if (splat) splat.resume(); };
  const restHouse = () => { houseResting = true; if (splat) splat.suspend(); };
  const showAngle = (t) => { if (splat) splat.setProgress(wrapTime(t) / duration()); };
  const stopHouse = () => { if (splat) splat.play(0); };
  /* The house still on angle t; done once that frame is on screen (or after 600 ms). */
  const holdAt = (t) => new Promise((done) => {
    shownTime = wrapTime(t);
    if (!splat) { done(); return; }
    stopHouse();
    if (houseResting) { showAngle(shownTime); done(); return; }
    let finished = false;
    const end = () => { if (finished) return; finished = true; if (splatShown === end) splatShown = null; done(); };
    splatShown = end;
    showAngle(shownTime);
    setTimeout(end, 600);
  });
  /* The turn by hand (owner, 2026-12-05 to 12-11): one stage height of drag is one whole turn; the house follows the hand
     with a little ease and, let go or held still for HAND_STILL_MS, brakes to a stop in about half a second. */
  const FPS = 60;
  const turnFrames = () => Math.round(duration() * FPS);
  const framesPerPixel = () => turnFrames() / Math.max(200, stageBox().height || 790);
  const MAX_STEP_DEG = 5;
  const COAST = 0.12;
  const HAND_STILL_MS = 80;
  const turn = { cur: 0, goal: 0, on: false, braking: true, movedAt: 0 };
  const startTurn = () => {
    if (turn.on) return;
    stopHouse();
    turn.cur = shownTime * FPS;
    turn.goal = turn.cur;
    turn.braking = true;
    turn.on = true;
  };
  /* The slow turn by itself: 1.5 s after a drag or its coast, picking up over 2 s. */
  const RESUME_MS = 1500;
  const EASE_SECONDS = 2;
  let speed = 0;
  let resumeAt = 0;
  let gliding = null;
  /* The rest view's place on the turn (seconds along it). */
  const restTime = () => (flights && flights.opening ? flights.opening.endTime : 0);
  /* The angle the picture on screen shows, for the floor lights and the tip. */
  const viewTime = () => (splat ? shownTime : restTime());

  /* ---------- The floor pointed at: its glow, its tip and the leader line (tour.js setHoverFloor), drawn live ---------- */
  let live = window.Live3D || null; /* set once live3d.js is in (window.Live3DReady, loaded after the first screen) */
  let liveOk = false;
  let hoverLevel = null;
  const detailsOf = (level) => SITE.floors[level] || {};
  const glows = [0, 0, 0];
  const glowTargets = [0, 0, 0];
  function setHover(level) {
    if (hoverLevel === level) return;
    hoverLevel = level;
    glowTargets.fill(0);
    tip.hidden = level === null;
    leader.toggleAttribute('hidden', level === null);
    if (level === null) return;
    /* A soft click as the pointer lands on a floor or room (2026-12-10, owner: "slick cliking noises when hovering the floors or rooms"). */
    if (window.Sound) Sound.play('hover');
    glowTargets[level] = 1;
    const d = detailsOf(level);
    $('tip-number').textContent = d.number;
    $('tip-name').textContent = d.name;
    $('tip-meta').textContent = `${d.beds} bed · ${d.baths} bath · ${d.area} m²`;
    $('tip-status').textContent = d.status;
    placeTip();
    preloadFlight(level);
  }
  /* The tip sits up and to the right of a dot on the floor's front corner, a fine line out to the box's bottom corner. */
  function placeTip() {
    if (hoverLevel === null) return;
    let spot = liveOk ? live.tipOf(hoverLevel, viewTime()) : null;
    if (!spot && orbit.tips && orbit.tips.length) {
      const n = orbit.tips.length;
      const sample = orbit.tips[Math.round((viewTime() / duration()) * n) % n];
      spot = sample && sample[hoverLevel];
    }
    if (!spot) return;
    const at = orbitPlace();
    const box = stageBox();
    const anchorX = at.x + spot[0] * at.w;
    const anchorY = at.y + spot[1] * at.h;
    const tipWidth = tip.offsetWidth;
    const tipHeight = tip.offsetHeight;
    const tipX = clamp(anchorX + 64, 12, box.width - tipWidth - 12);
    const tipY = clamp(anchorY - 64 - tipHeight, 16, box.height - tipHeight - 16);
    tip.style.transform = `translate(${tipX}px, ${tipY}px)`;
    const cornerY = tipY + tipHeight;
    $('leader-line').setAttribute('points', `${anchorX},${anchorY} ${anchorX + (tipX - anchorX) * 0.55},${cornerY} ${tipX},${cornerY}`);
    $('leader-dot').setAttribute('cx', anchorX);
    $('leader-dot').setAttribute('cy', anchorY);
  }
  /* The floor under a point of the screen, in the frame on screen: a raycast at the live site's hit boxes round each floor. */
  const floorAt = (clientX, clientY) => {
    if (!orbit || !liveOk) return null;
    const box = stageBox();
    /* on the upright rest still, its own camera */
    const still = tallRestCam();
    const at = still ? tallRestPlace() : orbitPlace();
    return live.pickOrbit((clientX - box.left - at.x) / at.w, (clientY - box.top - at.y) / at.h, still || viewTime());
  };
  /* The lit floor drawn for the frame on screen (only while one glows or fades). */
  let glowDrawn = false;
  const drawGlow = () => {
    if (!liveOk) return;
    /* Not over another film (2026-12-12, owner: "the masks glitch when the guide highlights them"): during the opening
       drop, and any flight that is not the floor glide, the orbit film is held under the flight, so a glow drawn for the
       orbit's frame landed in the wrong place. It shows once the orbit is on screen again. */
    const on = (mode === 'building' || gliding) && !(busy && !gliding) && glows.some((g) => g > 0);
    if (!on) {
      if (glowDrawn) { live.clear(); glowDrawn = false; }
      return;
    }
    const still = tallRestCam();
    live.drawOrbit(still || viewTime(), glows, still ? tallRestPlace() : orbitPlace());
    glowDrawn = true;
  };

  let pointer = null;
  let drag = null;
  let last = performance.now();
  /* Each frame the 3D house puts on screen: its angle noted, the lit floor and the tip moved with it. */
  let houseFrames = 0;
  const onHouseFrame = (progress) => {
    if (splatShown) splatShown();
    if (!(mode === 'building' || gliding)) return;
    houseFrames += 1;
    shownTime = wrapTime(progress * duration());
    if (pointer && !drag && !busy && openingOver && houseFrames % 4 === 0) setHover(floorAt(pointer.x, pointer.y));
    drawGlow();
    placeTip();
  };
  /* A page out of sight: the slow turn stops, and eases in again on return. */
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !orbit) return;
    if (mode === 'building' && !busy && !gliding) { stopHouse(); speed = 0; resumeAt = performance.now() + RESUME_MS; }
  });
  const stepHouse = (now, dt) => {
    if (gliding) {
      /* The quick turn before a floor's film, eased, then held on its exact angle. */
      const k = Math.min(1, (now - gliding.start) / gliding.ms);
      if (k < 1) { showAngle(gliding.from + gliding.by * smoother(k)); return; }
      const { to, done } = gliding;
      gliding = null;
      holdAt(to).then(done);
      return;
    }
    if (mode !== 'building' || busy || !splat) return;
    const held = !!(drag && drag.moved);
    if (turn.on) {
      const maxStep = (MAX_STEP_DEG / 360) * turnFrames() * Math.max(1, dt * 60);
      const braking = !held || now - turn.movedAt > HAND_STILL_MS;
      if (braking && !turn.braking) {
        const cut = (turn.goal - turn.cur) * (1 - 0.03 / COAST);
        turn.goal -= cut;
        if (drag && drag.from !== null) drag.from -= cut;
      }
      turn.braking = braking;
      const step = clamp((turn.goal - turn.cur) * (1 - Math.pow(braking ? 1 - COAST : 0.97, dt * 60)), -maxStep, maxStep);
      turn.cur += step;
      if (window.Sound && dt > 0) Sound.drift(((Math.abs(step) / turnFrames()) * 360) / dt / 240);
      if (!held && Math.abs(turn.goal - turn.cur) < 0.5) {
        turn.cur = turn.goal;
        turn.on = false;
        resumeAt = now + RESUME_MS;
        holdAt(turn.cur / FPS);
      } else showAngle(turn.cur / FPS);
      speed = 0;
      return;
    }
    /* never under the upright still, nor while the window is not the one in front */
    speed = held || tallRestOn || !openingOver || now < resumeAt || !document.hasFocus() ? 0 : Math.min(1, speed + dt / EASE_SECONDS);
    splat.play(speed / duration());
  };
  const loop = (now) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (orbit) stepHouse(now, dt);
    if (orbit) {
      let moving = false;
      for (let i = 0; i < 3; i += 1) {
        if (glows[i] === glowTargets[i]) continue;
        glows[i] += (glowTargets[i] - glows[i]) * (1 - Math.pow(0.82, dt * 60));
        if (Math.abs(glows[i] - glowTargets[i]) < 0.01) glows[i] = glowTargets[i];
        moving = true;
      }
      if (moving) drawGlow();
    }
    if (mode === 'floor' && liveOk && (live.mistOn() || mistWanted)) mistWanted = live.drawPlan(now);
    if (flightRun) flightRun(now);
    requestAnimationFrame(loop);
  };
  let mistWanted = false;

  let flightUnlocked = false;
  const unlockFilms = () => {
    /* The flight player too (owner 12-18, phone: "the site doesn't play, it shows a still image and voice"): the opening
       is started after a few waits, outside the Start tap, which a phone in Low Power Mode refuses; started and stopped
       once inside the tap, it may play from then on. */
    if (!flightUnlocked && window.SiteTouch && SiteTouch.touch && flightVideo.getAttribute('src') && flightVideo.paused) {
      flightUnlocked = true;
      try { const p = flightVideo.play(); flightVideo.pause(); if (p && p.catch) p.catch(() => {}); } catch (error) { flightUnlocked = false; }
    }
  };
  view.addEventListener('touchend', () => { if (mode === 'building') unlockFilms(); }, { passive: true });
  view.addEventListener('pointerdown', (event) => {
    if (mode !== 'building' || busy) return;
    drag = { x: event.clientX, from: null, moved: false, id: event.pointerId };
    view.setPointerCapture(event.pointerId);
  });
  view.addEventListener('pointermove', (event) => {
    if (mode !== 'building' || !orbit) return;
    if (event.pointerType === 'mouse') pointer = { x: event.clientX, y: event.clientY };
    if (!openingOver) return;
    if (drag && event.pointerId === drag.id) {
      if (!drag.moved && Math.abs(event.clientX - drag.x) > 6) {
        drag.moved = true;
        if (splat) {
          /* from the upright still: the house put on the still's own angle first, so the turn starts from the view on screen */
          tallRestWanted = false;
          if (tallRestOn) { holdAt(tallRestTime()); setTallRest(false, 260); }
          app.classList.add('dragging');
          setHover(null);
        } else window.dispatchEvent(new CustomEvent('site-orbit-wanted'));
      }
      if (drag.moved && splat) {
        startTurn();
        /* From where the turn was going when the hand took hold (mid-coast too). */
        if (drag.from === null) drag.from = turn.goal;
        turn.goal = drag.from + (event.clientX - drag.x) * framesPerPixel();
        turn.movedAt = performance.now();
      }
      return;
    }
    if (pointer && !busy) setHover(floorAt(pointer.x, pointer.y));
  });
  const endDrag = (event) => {
    if (!drag) return;
    const press = drag;
    drag = null;
    app.classList.remove('dragging');
    if (!press.moved && event && event.type === 'pointerup') {
      const level = floorAt(event.clientX, event.clientY);
      /* The new interface (2026-12-17, owner: "in the orbit i cant chose a floor or highlight it"): pointing lights a
         floor as before and a click (a finger: a second tap on the lit floor) takes the interface into its plan (ui.js). */
      if (NEW_UI) {
        if (!openingOver) return;
        const go = (lv) => window.dispatchEvent(new CustomEvent('orbit-floor', { detail: lv }));
        if (event.pointerType !== 'mouse') { if (level !== null && level === hoverLevel) go(level); else setHover(level); }
        else if (level !== null) go(level);
        return;
      }
      /* A finger has no hover (2026-12-14, owner: "the highlight is not usable on phone"): the first tap on a floor
         lights it and shows its box, as pointing at it does with a mouse; a second tap on the lit floor goes in, and a
         tap off the house puts the light out. */
      if (event.pointerType !== 'mouse') {
        if (level !== null && level === hoverLevel) enterFloor(level);
        else setHover(level);
        return;
      }
      if (level !== null) enterFloor(level);
      return;
    }
  };
  view.addEventListener('pointerup', endDrag);
  view.addEventListener('pointercancel', endDrag);
  view.addEventListener('pointerleave', (event) => { pointer = null; if (mode === 'building' && event.pointerType === 'mouse') setHover(null); });

  /* ---------- The flights between the orbit and a plan (flights\) ---------- */
  const flightBox = $('flight-frame');
  const flightVideo = $('flight-video');
  let flightRun = null;
  let entered = null; // the flight a plan was come into by: { level, k }
  const flightsOf = (level) => (flights && flights.levels && flights.levels[level]) || [];
  /* The flight in that starts nearest the orbit's angle now, and how far the film is from it (seconds, either way). */
  const nearestFlight = (level) => {
    const list = flightsOf(level);
    if (!list.length) return null;
    const now = viewTime();
    const D = duration();
    let best = null;
    list.forEach((item) => {
      let by = (((item.startTime - now) % D) + D) % D;
      if (by > D / 2) by -= D;
      if (!best || Math.abs(by) < Math.abs(best.by)) best = { item, by };
    });
    return best;
  };
  /* The films between the orbit and the plans, and between the plans, kept in memory once fetched (owner, 2026-12-05:
     "make the process of loading potential next steps in the meantime"), one at a time after the orbit is up. */
  const filmUrls = new Map();
  const filmJobs = new Map();
  /* which copy of a film is the one held (SiteNet.film) */
  const filmFrom = new Map();
  const keepFilm = (src) => {
    if (!src || filmUrls.has(src)) return Promise.resolve();
    if (!filmJobs.has(src)) filmJobs.set(src, SiteNet.behind(src, (signal) => { const from = SiteNet.film(src); return fetch(from, { signal, priority: 'low' }).then((r) => (r.ok ? r.blob() : null)).then((blob) => ({ blob, from })); }).then(({ blob, from }) => { if (blob) { filmUrls.set(src, URL.createObjectURL(blob)); filmFrom.set(src, from); } }).catch(() => {}).finally(() => filmJobs.delete(src)));
    return filmJobs.get(src);
  };
  /* A quality chosen by hand (the settings): the films held in another one are let go and fetched again in this one. A film
     in use now is left alone until it is over. */
  const renewFilms = async () => {
    await Promise.all(filmJobs.values());
    const opening = flights && flights.opening && flights.opening.file; /* plays once, and may be about to */
    const list = [...filmUrls.keys()].filter((src) => src !== opening && filmFrom.has(src) && filmFrom.get(src) !== SiteNet.film(src));
    for (const src of list) {
      if (filmFrom.get(src) === SiteNet.film(src)) continue;
      while (busy || flightLoading || !flightVideo.paused || !flightBox.hidden) await wait(200);
      if (flightVideo.dataset.src === src) { flightVideo.removeAttribute('src'); flightVideo.load(); delete flightVideo.dataset.src; }
      URL.revokeObjectURL(filmUrls.get(src));
      filmUrls.delete(src);
      filmFrom.delete(src);
    }
    switchVideos.forEach((el, src) => { if (el.from !== SiteNet.film(src) && el.paused && el.style.visibility === 'hidden') { el.remove(); el.removeAttribute('src'); el.load(); switchVideos.delete(src); switchVideo(src); } });
    await keepFilms(list);
    if (mode === 'building' && hoverLevel === null) preloadFlight(0);
  };
  const keepFilms = async (list) => { for (const src of list) { await keepFilm(src); await frame(); } };
  /* A flight is ready once the whole of it can play through without waiting (they are 2 to 3 MB). */
  let flightLoading = null;
  /* The opening film plays once: its copy (up to 9 MB) is let go when the player takes the next film. */
  const letOpeningGo = (src) => {
    const file = flights && flights.opening && flights.opening.file;
    if (!openingOver || !file || src === file || !filmUrls.has(file)) return;
    URL.revokeObjectURL(filmUrls.get(file));
    filmUrls.delete(file);
  };
  SiteWait.film(flightVideo);
  const loadFlight = (src) => {
    const b = flightVideo.buffered;
    if (flightVideo.dataset.src === src && flightVideo.readyState >= 2 && (flightVideo.readyState >= 4 || (b.length && b.end(b.length - 1) >= flightVideo.duration - 0.05))) return Promise.resolve(true);
    if (flightLoading && flightLoading.src === src) return flightLoading.promise;
    /* Another film still on its way into the player gives way. */
    if (flightLoading) flightLoading.drop();
    let drop = null;
    const promise = new Promise((done) => {
      let placed = false;
      let tries = 0;
      let poll = 0;
      const over = (good) => {
        flightVideo.removeEventListener('canplaythrough', ok);
        flightVideo.removeEventListener('error', bad);
        clearInterval(poll);
        if (flightLoading && flightLoading.promise === promise) flightLoading = null;
        done(good);
      };
      /* Only this film's own news counts: the film before it could still report itself ready while this one was being
         fetched, and then was played and cut off, which skipped the move into the floor (2026-12-22, owner's iPhone). */
      const ok = () => { if (placed && flightVideo.readyState >= 3) over(true); };
      const bad = () => { if (!placed) return; if ((tries += 1) > 2) over(false); else put(tries > 1); };
      const put = (direct) => { placed = true; flightVideo.dataset.src = src; flightVideo.src = (!direct && filmUrls.get(src)) || SiteNet.film(src); flightVideo.load(); letOpeningGo(src); };
      let dropped = false;
      drop = () => { dropped = true; over(false); };
      flightVideo.addEventListener('canplaythrough', ok);
      flightVideo.addEventListener('error', bad);
      poll = setInterval(() => { if (placed && flightVideo.readyState >= 4) ok(); }, 100);
      /* already on its way: waited for, not fetched a second time */
      if (filmJobs.has(src)) filmJobs.get(src).then(() => { if (!dropped) put(); }); else put();
    });
    flightLoading = { src, promise, drop };
    if (!filmUrls.has(src)) SiteNet.now(src, promise);
    return promise;
  };
  /* The floor's film put in the player before the click (owner 12-22: "it pauses before moving"): at once on a finger's
     first tap, and once a mouse has rested on the floor for 150 ms. */
  let preloadTimer = 0;
  function preloadFlight(level) {
    clearTimeout(preloadTimer);
    preloadTimer = setTimeout(() => {
      if (busy || mode !== 'building' || !openingOver || !flightBox.hidden) return;
      const near = nearestFlight(level);
      if (near && flightVideo.dataset.src !== inFilm(near.item)) loadFlight(inFilm(near.item));
    }, window.SiteTouch && SiteTouch.touch ? 0 : 150);
  }
  /* The floors' films fetched as soon as the house is on screen, before anything else: the way in to each floor, then the
     ways out; the ground floor's stands ready in the player. */
  const readyFloors = async () => {
    await fetchFloors()[0];
    if (hoverLevel === null) preloadFlight(0);
  };
  /* The 3D house's files (9 MB and its engine), kept in memory for startHouse. They come before the other floors' films
     (2026-12-22, owner: "where did the gausian orbit go"): behind and beside those, on a slow line the house could only be
     turned more than a minute after Start. */
  /* How far it is, for the bar at the rest view (ui.js): 0 to 1, or null once it is not coming. */
  const tellHouse = (k) => { window.SiteHouseProgress = k; window.dispatchEvent(new CustomEvent('site-house-load')); };
  let houseTries = 0;
  let houseJob = null;
  const HOUSE_LIGHT = { src: 'splat/orbit-light.sog', bytes: 5019069 };
  const HOUSE_FULL = { src: 'splat/orbit.sog', bytes: 9187973 };
  let houseFrom = null;
  /* How many pixels the house is drawn with. Only a quality chosen by hand makes it fewer: a slow line says nothing about
     the device, and a slow device is seen to while the house turns (splat-orbit.js adapt). */
  const housePixels = () => (SiteNet.choice !== 'auto' && SiteNet.slow
    ? { 480: 854 * 480, 720: 1280 * 720 }[SiteNet.level]
    : window.SiteTouch && SiteTouch.small ? 3.0e6 : 1920 * 1080);
  /* The house's full copy in place of the light one: when 1080 is chosen, or the line turns out to be fast after all. */
  let sharpJob = null;
  const sharpenHouse = () => {
    if (sharpJob || !splat || houseFrom !== HOUSE_LIGHT || SiteNet.level !== '1080') return;
    sharpJob = (async () => {
      const mine = splat;
      const data = await SiteNet.behind(HOUSE_FULL.src, (signal) => fetch(HOUSE_FULL.src, { signal, priority: 'low' }).then((r) => { if (!r.ok) throw new Error(`${HOUSE_FULL.src} ${r.status}`); return r.arrayBuffer(); }));
      while (splat === mine && (busy || drag || mode !== 'building')) await wait(200);
      if (splat === mine && SiteNet.level === '1080' && await mine.replace(data)) houseFrom = HOUSE_FULL;
    })().catch((error) => console.warn('[house] the full copy did not come, the light one stays:', error)).finally(() => { sharpJob = null; });
  };
  window.addEventListener('site-quality', (event) => {
    if (splat) splat.setMaxPixels(housePixels());
    sharpenHouse();
    if (event.detail.by === 'hand') renewFilms();
  });
  const houseFiles = () => {
    if (houseJob) return houseJob;
    const twice = async (get) => {
      for (let n = 0; ; n += 1) {
        try { return await get(n); } catch (error) { if (n) throw error; await wait(1500); }
      }
    };
    const answer = async (src) => { const res = await fetch(src, { priority: 'low' }); if (!res.ok) throw new Error(`${src} ${res.status}`); return res; };
    /* the house itself, told as it comes in; on a slow line the copy without its shifting reflections (5 MB, not 9) */
    const house = async () => {
      const splat = SiteNet.slow ? HOUSE_LIGHT : HOUSE_FULL;
      houseFrom = splat;
      const pieces = [];
      let got = 0;
      /* Unless the line is fast, asked for in pieces of HOUSE_PIECE: a download only left unread keeps coming in for a while
         and takes the line from the room being opened (2026-12-24, a phone at 480). A server that knows no pieces sends
         the whole. */
      const HOUSE_PIECE = 384 * 1024;
      const inPieces = SiteNet.mbps !== null && SiteNet.mbps < 20;
      for (let total = Infinity; got < total;) {
        await SiteNet.clear(); /* a room or a film the visitor waits for goes first */
        const res = await fetch(splat.src, { priority: 'low', headers: inPieces ? { Range: `bytes=${got}-${got + HOUSE_PIECE - 1}` } : {} });
        if (!res.ok) throw new Error(`${splat.src} ${res.status}`);
        if (res.status === 206) total = Number((res.headers.get('Content-Range') || '').split('/')[1]);
        if (res.status === 206 ? !(total > 0) : got) throw new Error(`${splat.src}: pieces refused`);
        const reader = res.body.getReader();
        for (;;) {
          if (res.status !== 206) await SiteNet.clear();
          const { done, value } = await reader.read();
          if (done) break;
          pieces.push(value);
          got += value.length;
          tellHouse(0.95 * Math.min(1, got / splat.bytes));
        }
        if (res.status !== 206) break;
      }
      return new Blob(pieces).arrayBuffer();
    };
    houseJob = Promise.all([
      /* .js, not .mjs: a small local server may not know .mjs and send it as a plain file, which a browser refuses to run as
         a module (2026-12-22, owner's laptop: the house never came). A module that failed is asked for under a new address. */
      twice((n) => import(`./splat/vendor/playcanvas-2.25.0.min.js${houseTries + n ? `?again=${houseTries}${n}` : ''}`)),
      import('./splat/splat-orbit.js?v=20261224c'),
      twice(async () => (await answer('splat/orbit-camera.json')).json()),
      twice(house),
    ]);
    houseJob.catch(() => tellHouse(null)); /* why: startHouse */
    return houseJob;
  };
  /* What the other films wait for: the house in, or not coming, or a line so slow that they should not wait longer. */
  const afterHouse = () => Promise.race([fetchFloors()[0].then(houseFiles).catch(() => {}), wait(60000)]);
  const started = new Promise((done) => { if (window.SiteStarted) done(); else window.addEventListener('site-start', done, { once: true }); });
  /* The first floor's film, then the house, then the other films, all from Start on (2026-12-23: nothing of them is
     downloaded for someone who never presses it); they come in while the opening plays. */
  const firstLooksOf = (level) => { const f = plans && plans.floors.find((item) => item.level === level); return f && window.Walkthrough && Walkthrough.firstLooks ? Walkthrough.firstLooks(f.rooms.map((r) => r.stop).filter(Boolean)) : null; };
  let floorFetch = null;
  const fetchFloors = () => {
    if (floorFetch) return floorFetch;
    const all = Object.values((flights && flights.levels) || {}).flat();
    if (fromFile || !all.length) return [Promise.resolve()];
    /* and the ground floor rooms' first looks (0.5 MB), so a room opens at once even while the house comes in */
    const first = keepFilm(inFilm(all[0])).then(() => firstLooksOf(0));
    floorFetch = [first, first.then(afterHouse).then(() => started).then(() => { Walkthrough.firstLooks(); return keepFilms([...all.slice(1).map(inFilm), ...all.map(outFilm)]); })];
    return floorFetch;
  };
  window.addEventListener('site-start', () => fetchFloors(), { once: true });
  /* Placed by a transform on the graphics card (no layout each frame). */
  /* A film laid on a place { x, y, w, h, rot }: scaled to it, turned about its centre (the upright plan card). */
  const filmTransform = (at, w, h) => (at.rot
    ? `translate(${at.x + at.w / 2}px, ${at.y + at.h / 2}px) rotate(${at.rot}rad) translate(${-at.w / 2}px, ${-at.h / 2}px) scale(${at.w / w}, ${at.h / h})`
    : `translate(${at.x}px, ${at.y}px) scale(${at.w / w}, ${at.h / h})`);
  /* Upright films (owner 12-20: orbit <-> floor rendered for a phone held upright, made on the laptop): optional per
     flight in flights.json, "inTall" / "outTall" (and "outFastTall"), sized flights.tall { width, height }, used only on
     a phone held upright whose plan card shows the plan turned upright (before the first card, taken as so: the film asked
     for ahead of the tap was the wide one, and the upright one only came at the tap, a pause, 2026-12-22). Their contract: the first frame of an in-film
     (last of an out-film) is the rest/orbit view framed for the tall screen (laid as a cover of the screen), and the
     last frame (first of an out-film) is the floor's plan picture turned a quarter the way the card turns it, filling
     the frame (laid on the card's plan, no turn needed). */
  const useTall = () => !!(flights && flights.tall && window.SiteTouch && SiteTouch.small) && (() => { const b = stageBox(); return b.height > b.width; })()
    && (!planView || Math.abs(Math.sin(planView.rot || 0)) > 0.5);
  /* An upright out-film is a reversed copy of its in-film (made from it, all frames moving): outTallFrames if given, else
     inTallFrames, else the wide in-film's count. */
  const tallMoveFrames = (item) => item.outTallFrames || item.inTallFrames || item.inFrames;
  const inFilm = (item) => (item && useTall() && item.inTall) || (item && item.in);
  const outFilm = (item) => (item && useTall() && item.outTall) || (item && item.out);
  const isTall = (src) => !!(src && flights && flights.tall && /-tall\.mp4$/.test(src));
  /* Films and pictures made larger than what is in view (owner 12-22: "massive so i dont need to crop and it can fit any
     scale"): f = [x, y, w, h], where the whole picture lies, in parts of the place p it is made for. */
  const framed = (p, f) => {
    if (!f) return p;
    const w = p.w * f[2];
    const h = p.h * f[3];
    const dx = (f[0] + f[2] / 2 - 0.5) * p.w;
    const dy = (f[1] + f[3] / 2 - 0.5) * p.h;
    const c = Math.cos(p.rot || 0);
    const s = Math.sin(p.rot || 0);
    return { x: p.x + p.w / 2 + dx * c - dy * s - w / 2, y: p.y + p.h / 2 + dx * s + dy * c - h / 2, w, h, rot: p.rot || 0 };
  };
  const bigItem = (src) => (src && flights ? Object.values(flights.levels || {}).flat().find((item) => item.big && [item.in, item.out, item.outFast, item.inTall, item.outTall].includes(src)) : null);
  /* The upright pictures: slid so the home, not the picture's middle, stands in the middle of the screen. */
  const tallCover = (w, h) => { const p = coverPlace(w, h); if (flights.tall.middle != null) { const box = stageBox(); p.x = clamp(box.width / 2 - flights.tall.middle * p.w, box.width - p.w, 0); } return p; };
  const tallOrbitPlace = () => (bigItem(flightVideo.dataset.src) ? tallCover : coverPlace)(flights.tall.width, flights.tall.height);
  /* tallPlanRect [x, y, w, h] (fractions of the frame, optional per flight): where the turned plan picture sits in the
     film's plan end, if a film is framed otherwise; without it the picture fills the frame (the 12-20 films do, checked
     against plans/floor-<L>.jpg). */
  let tallRect = null;
  const TALL_DISSOLVE_MS = 480;
  const tallPlanPlace = () => {
    const p = planPlace();
    const a = !(Math.abs(Math.sin(p.rot || 0)) > 0.5) ? { x: p.x, y: p.y, w: p.w, h: p.h } : { x: p.x + p.w / 2 - p.h / 2, y: p.y + p.h / 2 - p.w / 2, w: p.h, h: p.w };
    const r = tallRect || [0, 0, 1, 1];
    const w = a.w / r[2];
    const h = a.h / r[3];
    return { x: a.x - r[0] * w, y: a.y - r[1] * h, w, h };
  };
  /* Upright phones rest on the upright films' first frame (flights.tall.rest, owner 12-20: "make the resting angle the
     same as the end point of the transition just for the phone"): a still square on to the front, under the films and
     over the orbit, with the floors lit and picked through its own camera (flights.tall.restCamera). A drag fades it
     away to the orbit, which turns from its own rest angle. */
  const tallScreen = () => !!(flights && flights.tall && flights.tall.rest && flights.tall.restCamera && window.SiteTouch && SiteTouch.small) && (() => { const b = stageBox(); return b.height > b.width; })();
  let tallRestImg = null;
  let tallRestOn = false;
  /* The upright still goes up only once all of it is here and decoded (2026-12-22, owner, slow connection: the top of it
     stood over the other picture of the house, with the floors' lights in the wrong place). Until then the house picture
     under it stays, with its own lights; asked for meanwhile (tallRestWanted), it fades in as soon as it is ready. */
  let tallRestReady = null;
  let tallRestHere = false;
  let tallRestWanted = false;
  const loadTallRest = () => {
    if (tallRestReady) return tallRestReady;
    tallRestImg = Object.assign(document.createElement('img'), { className: 'tall-rest', alt: '', decoding: 'async' });
    tallRestImg.setAttribute('aria-hidden', 'true');
    Object.assign(tallRestImg.style, { position: 'absolute', pointerEvents: 'none', opacity: '0' });
    flightBox.before(tallRestImg);
    tallRestReady = pictureIn(tallRestImg, flights.tall.rest).then((ok) => {
      tallRestHere = ok;
      if (ok) showWantedTallRest(); else { tallRestReady = null; tallRestImg.remove(); tallRestImg = null; }
      return ok;
    });
    return tallRestReady;
  };
  const showWantedTallRest = () => {
    if (!tallRestWanted || tallRestOn || !tallScreen()) return;
    if (busy || mode !== 'building' || !openingOver) { setTimeout(showWantedTallRest, 300); return; }
    turn.on = false;
    holdAt(tallRestTime());
    setTallRest(true, 400);
  };
  const tallRestPlace = () => tallCover(flights.tall.restWidth || 900, flights.tall.restHeight || 1600);
  const tallRestCam = () => (tallRestOn ? { ...flights.tall.restCamera, aspect: (flights.tall.restWidth || 900) / (flights.tall.restHeight || 1600), full: [flights.tall.restWidth || 900, flights.tall.restHeight || 1600] } : null);
  /* the house's angle that matches the upright still (restCamera.orbitTime): the 3D house waits there under it */
  const tallRestTime = () => flights.tall.restCamera.orbitTime || 0;
  const placeTallRest = () => {
    if (!tallRestImg) return;
    const at = tallRestPlace();
    Object.assign(tallRestImg.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
  };
  /* The first floor's and the roof's films stand nearer the house than the still does: the still comes up to the film's size
     as the film fades in over it (near), and goes back from it as the film leaves. */
  const nearTallRest = (near, ms) => {
    const f = flights.tall.older;
    if (!tallRestImg || !f) return;
    const p = tallRestPlace();
    const c = coverPlace(flights.tall.width, flights.tall.height);
    const s = c.w / f[2] / p.w;
    const far = 'translate(0px, 0px) scale(1)';
    const close = `translate(${c.x - f[0] * p.w * s - p.x}px, ${c.y - f[1] * p.h * s - p.y}px) scale(${s})`;
    tallRestImg.style.transformOrigin = '0 0';
    tallRestImg.animate([{ transform: near ? far : close }, { transform: near ? close : far }], { duration: ms, easing: near ? 'ease-in' : 'ease-out' });
  };
  const setTallRest = (on, ms = 0) => {
    on = !!on && tallScreen();
    tallRestWanted = on;
    if (on && !tallRestHere) { loadTallRest(); return; }
    if (on === tallRestOn && (!tallRestImg || tallRestImg.style.opacity === (on ? '1' : '0'))) return;
    tallRestOn = on;
    if (!tallRestImg) return;
    placeTallRest();
    tallRestImg.style.transition = ms ? `opacity ${ms}ms ease` : 'none';
    tallRestImg.style.opacity = on ? '1' : '0';
    glows.fill(0);
    glowTargets.fill(0);
    drawGlow();
  };
  /* The rest view put up as the upright still: the film's still over it (the opening's last frame) faded away. */
  const toTallRest = (ms) => {
    if (!tallScreen()) return;
    setTallRest(true);
    turn.on = false;
    holdAt(tallRestOn || splat ? tallRestTime() : restTime());
    if (!flightBox.hidden) fadeOffFlight(ms);
  };
  let wasTall = null;
  addEventListener('resize', () => { if (tallRestOn && !tallScreen()) setTallRest(false); else placeTallRest();
    /* the phone turned upright at the house (not each time the browser's bars come and go: that would undo a turn) */
    const nowTall = tallScreen();
    const turned = nowTall && wasTall === false;
    wasTall = nowTall;
    if (turned && !tallRestOn && mode === 'building' && openingOver && !busy && tallScreen()) toTallRest(0);
  });
  /* THE FLIGHT'S SLIDE (2026-12-22, owner's iPhone recording: "This jitters abit"): the film's place on the screen was
     written from each frame's callback, and an iPhone skips some of those, so while the film itself showed a new picture
     every frame its place stood still for one frame and then moved two at once. The whole slide is now handed to the
     browser as one animation, which moves it on every screen frame by itself, kept on the film's own clock. */
  let slide = null;
  const endSlide = () => { if (slide) { slide.cancel(); slide = null; } };
  /* The white frame round a landed film: the plan's card, or, where a large film ends short of the card (a squarer window
     than the film), the film's own edge; the card then opens from there over the plan's picture (drawPlan). */
  const filmFrame = (src, at) => {
    const c = planView.box;
    if (!bigItem(src)) return c;
    const quarter = Math.abs(Math.sin(at.rot || 0)) > 0.5;
    const w = quarter ? at.h : at.w;
    const h = quarter ? at.w : at.h;
    const x = Math.max(c.x, at.x + at.w / 2 - w / 2);
    const y = Math.max(c.y, at.y + at.h / 2 - h / 2);
    return { x, y, w: Math.min(c.x + c.w, at.x + at.w / 2 + w / 2) - x, h: Math.min(c.y + c.h, at.y + at.h / 2 + h / 2) - y, r: c.r };
  };
  const slideFlight = (a, b, frames, fps, rate, toPlan) => {
    const tall = isTall(flightVideo.dataset.src);
    const w = tall ? flights.tall.width : flights.width || 1600;
    const h = tall ? flights.tall.height : flights.height || 900;
    const n = Math.max(2, Math.ceil(frames / 2));
    const keys = [];
    for (let i = 0; i <= n; i += 1) {
      const at = mix(a, b, smoother(i / n));
      keys.push({ transform: `translate(${at.x + at.w / 2}px, ${at.y + at.h / 2}px) rotate(${at.rot || 0}rad) translate(${-at.w / 2}px, ${-at.h / 2}px) scale(${at.w / w}, ${at.h / h})` });
    }
    const next = flightVideo.animate(keys, { duration: (frames / fps) * 1000, easing: 'linear', fill: 'both' });
    next.playbackRate = rate;
    if (slide) { next.startTime = slide.startTime; slide.cancel(); }
    slide = next;
    /* Going in, the white frame closes in on the film as it slides, and nothing is laid beside the film (2026-12-24, owner:
       "u just enclose it with the white"); a large upright film is let out of it the same way. */
    if (planView && planView.box && (toPlan || (tall && bigItem(flightVideo.dataset.src)))) {
      const box = stageBox();
      const toCard = toPlan;
      const c = filmFrame(flightVideo.dataset.src, toPlan ? b : a);
      const cuts = [];
      for (let i = 0; i <= n; i += 1) {
        const k = toCard ? smoother(i / n) : 1 - smoother(i / n);
        cuts.push({ clipPath: `inset(${c.y * k}px ${(box.width - c.x - c.w) * k}px ${(box.height - c.y - c.h) * k}px ${c.x * k}px round ${(c.r || 0) * k}px)` });
      }
      const cut = flightBox.animate(cuts, { duration: (frames / fps) * 1000, easing: 'linear', fill: 'both' });
      cut.playbackRate = rate;
      if (next.startTime != null) cut.startTime = next.startTime;
      next.cut = cut;
      const stop = next.cancel.bind(next);
      next.cancel = () => { cut.cancel(); stop(); };
    }
  };
  const placeFlight = (at) => {
    endSlide();
    const tall = isTall(flightVideo.dataset.src);
    const w = tall ? flights.tall.width : flights.width || 1600;
    const h = tall ? flights.tall.height : flights.height || 900;
    Object.assign(flightVideo.style, { left: '0px', top: '0px', width: `${w}px`, height: `${h}px`, transformOrigin: '0 0', transform: filmTransform(at, w, h) });
  };
  /* Plays a flight: its picture slides from where the orbit sits on the screen to where the plan does (or back), as the
     camera flies, placed for each frame as that frame goes up (so the slide and the picture never drift apart). It is
     shown only from its first frame on, and onFirst runs then, so the hand-over never shows a gap or a black frame. */
  let flightToken = 0;
  let flightCut = 0; // the flight Next asked to end at once
  let flightByHand = null; // a film turned frame by frame: { at, since }
  /* No quiet loading (stop pictures readied for a plan) while a flight or floor switch plays (2026-12-10, smoothness). */
  const holdQuiet = (on) => { if (window.Walkthrough) Walkthrough.hold = on; };
  const playFlight = (src, opts) => { holdQuiet(true); return playFlightNow(src, opts).finally(() => holdQuiet(false)); };
  const playFlightNow = (src, { moveFrames = 1, toPlan, rate = 1, onFirst, from: fromAt, to: toAt, onNear, fill = true, dissolve = 0, startAt = 0 }) => new Promise(async (done) => {
    const token = (flightToken += 1);
    const waited = SiteWait(); // until its first picture is up
    const loaded = (await loadFlight(src)) || (token === flightToken && (await loadFlight(src)));
    if (!loaded || token !== flightToken) { waited(); done(false); return; }
    /* startAt: carries on from where the pinch-to-leave peek left the film (peekOut) */
    if (Math.abs(flightVideo.currentTime - startAt) > 0.001) {
      flightVideo.currentTime = startAt;
      await new Promise((ok) => flightVideo.addEventListener('seeked', ok, { once: true }));
    }
    flightVideo.playbackRate = rate;
    const fps = flights.fps || 60;
    /* Where it starts and ends worked out again on every frame (2026-12-17, owner: "the drop now is cropped again"): on a
       phone the screen's size changes as the browser's bars come and go, and a place taken once at the start left the
       film cropped. A place may be given as a function for that. */
    const placeOf = (given, own) => (typeof given === 'function' ? given() : given || own());
    const tall = isTall(src);
    const big = bigItem(src);
    const housePlaceOf = () => framed(orbitPlace(), big && big.restFrame);
    const planPlaceOf = () => framed(planPlace(), big && big.planFrame);
    const from = () => (tall ? (toPlan ? tallOrbitPlace() : tallPlanPlace()) : placeOf(fromAt, toPlan ? housePlaceOf : planPlaceOf));
    const to = () => (tall ? (toPlan ? tallPlanPlace() : tallOrbitPlace()) : placeOf(toAt, toPlan ? planPlaceOf : housePlaceOf));
    placeFlight(from());
    flightBox.style.opacity = '0.004'; // not 0: a phone may not draw a film it takes for unseen
    flightBox.hidden = false;
    let first = true;
    let slideKey = '';
    let over = false;
    let lastFrameAt = performance.now();
    /* The film counts as played only once it has been on screen for most of its length (2026-12-22, owner: "it still skips
       the film sometimes, into and out both"): its clock can run ahead of the first picture a phone draws, or jump to the
       end, and the plan then came up with no move seen. Late to show, it goes back to its start; over too soon, it plays
       again, the second time frame by frame. Next (finishMove) still ends it at once. */
    let seen = 0;
    let seenAt = 0;
    let rewound = false;
    let replays = 0;
    const showFrame = (now, meta, slack) => {
      lastFrameAt = now;
      if (first && !rewound && flightCut !== token && meta.mediaTime > startAt + 0.15 * rate) {
        rewound = true;
        flightVideo.currentTime = startAt;
        return;
      }
      const way = clamp((meta.mediaTime * fps) / moveFrames, 0, 1);
      const t = smoother(way);
      /* made again only if the screen changes size on the way */
      const a = from();
      const b = to();
      const key = [a, b].map((q) => [q.x, q.y, q.w, q.h, (q.rot || 0) * 100].map(Math.round).join()).join();
      if (key !== slideKey) { slideKey = key; slideFlight(a, b, moveFrames, fps, rate, !!toPlan); }
      /* On the film's clock: set exactly while the slide has hardly begun, then left alone unless the film stalls. */
      const shownAt = Math.abs((meta.expectedDisplayTime || 0) - now) < 100 ? meta.expectedDisplayTime : now;
      const startTime = shownAt - (meta.mediaTime * 1000) / rate;
      if (slide && (slide.startTime == null || Math.abs(slide.startTime - startTime) > (slack || (way < 0.15 ? 4 : 40)))) { slide.startTime = startTime; if (slide.cut) slide.cut.startTime = startTime; }
      /* how far the flight has come, for the interface to bring its plan screen in (or take it away) with the film
         (owner 12-20: "i dont like how the ui behaves in the orbit goes to floor and viceverca") */
      window.SiteFlight = { toPlan: !!toPlan, t };
      if (onNear && t > 0.97) { onNear(); onNear = null; }
      if (fill) setPlanFill(null, toPlan ? clamp((t - 0.6) / 0.4, 0, 1) : clamp(1 - t / 0.4, 0, 1));
      if (first) {
        first = false;
        waited();
        flightBox.style.opacity = '1';
        /* dissolve: ms over which the film fades in over the picture under it (the live site's releaseStill). */
        if (dissolve) flightBox.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dissolve, easing: 'linear' });
        if (onFirst) onFirst();
      }
    };
    const onVideoFrame = (now, meta) => {
      if (over || token !== flightToken) return;
      showFrame(now, meta);
      flightVideo.requestVideoFrameCallback(onVideoFrame);
    };
    flightVideo.requestVideoFrameCallback(onVideoFrame);
    const finish = (good) => {
      if (over) return;
      over = true;
      waited();
      flightByHand = null;
      window.SiteFlight = null;
      if (token === flightToken) { flightVideo.onended = null; if (good) placeFlight(to()); }
      done(good && token === flightToken);
    };
    const ended = () => {
      if (over || token !== flightToken) return;
      const length = ((flightVideo.duration - startAt) / rate) * 1000;
      if (flightCut !== token && replays < 2 && seen < length * 0.6) {
        replays += 1;
        seen = 0;
        slideKey = '';
        flightVideo.currentTime = startAt;
        if (replays === 2) { flightVideo.pause(); flightByHand = { at: startAt, since: performance.now() }; } else start();
        return;
      }
      finish(true);
    };
    flightVideo.onended = ended;
    /* The move is never dropped for a hiccup (2026-12-22, owner: "sometimes it breaks and skips the into the floor
       animation"): a film the phone stops or refuses to start is started again, one whose frames it does not report is
       followed by its clock, and one it will not play at all is turned frame by frame. */
    let refusals = 0;
    let askedAt = performance.now();
    const start = () => { askedAt = performance.now(); flightVideo.play().catch(() => { refusals += 1; }); };
    const watch = (now) => {
      if (over) return;
      if (token !== flightToken) { finish(false); return; }
      if (!first) seen += Math.min(now - (seenAt || now), 400);
      seenAt = now;
      if (flightByHand) {
        const at = Math.min(flightByHand.at + ((now - flightByHand.since) / 1000) * rate, flightVideo.duration);
        if (!flightVideo.seeking) {
          if (flightVideo.currentTime >= flightVideo.duration - 0.02) { finish(true); return; }
          showFrame(now, { mediaTime: flightVideo.currentTime, expectedDisplayTime: now }, 60);
          flightVideo.currentTime = at;
        }
      } else if (flightVideo.seeking) { /* on its way back to the start */ }
      else if (flightVideo.ended) ended();
      else if (flightVideo.paused) {
        if (refusals >= 3) flightByHand = { at: flightVideo.currentTime, since: now };
        else if (now - askedAt > 60) start();
      } else if (now - lastFrameAt > 120 && flightVideo.currentTime > startAt + 0.02) {
        showFrame(now, { mediaTime: flightVideo.currentTime, expectedDisplayTime: now }, 100);
        lastFrameAt = now - 120;
      }
      requestAnimationFrame(watch);
    };
    start();
    requestAnimationFrame(watch);
  });
  /* The upright films run 1.5 times as long (owner 12-22: "make the move slower"). */
  const peekSeconds = (src) => (isTall(src) ? 0.9 : 0.6);
  const flightRunning = () => !flightVideo.paused;
  const hideFlight = () => { endSlide(); holdQuiet(false); flightToken += 1; flightBox.hidden = true; flightBox.style.opacity = ''; flightVideo.pause(); flightVideo.onended = null; };

  /* The floor switches play from video elements of their own, one per film, loaded once and kept on their first frame
     (2026-12-07, owner: "it still freezes then shows the destination"): they used to borrow the flights' video, so every
     click first reloaded the switch film into it (and a plan reloads the way-out flight into it as soon as it opens), and
     on a busy PC the plan sat still for that load, and again between the two films of Ground <-> Roof Annex. */
  const switchVideos = new Map();
  const switchVideo = (src) => {
    let el = switchVideos.get(src);
    if (el) return el;
    el = Object.assign(document.createElement('video'), { className: 'flight-video', muted: true, playsInline: true, preload: 'auto', disablePictureInPicture: true });
    el.setAttribute('aria-hidden', 'true');
    el.style.visibility = 'hidden';
    el.ready = new Promise((done) => {
      el.addEventListener('canplaythrough', () => done(true), { once: true });
      el.addEventListener('error', () => done(false), { once: true });
    });
    el.from = SiteNet.film(src);
    el.src = el.from;
    flightBox.append(el);
    SiteWait.film(el);
    switchVideos.set(src, el);
    return el;
  };
  const readySwitches = () => ((flights && flights.switches) || []).forEach((s) => switchVideo(s.file));
  const placeSwitch = (el, at) => {
    const w = flights.width || 1600;
    const h = flights.height || 900;
    Object.assign(el.style, { left: '0px', top: '0px', width: `${w}px`, height: `${h}px`, transformOrigin: '0 0', transform: filmTransform(at, w, h) });
  };
  const restSwitch = (el) => { el.onended = null; el.pause(); el.style.visibility = 'hidden'; if (el.currentTime !== 0) el.currentTime = 0; };
  /* Plays one switch film over the plan; shown from its first frame, when the film before it (prev) is put away. Resolves
     with its element once it has ended (left on its last frame), or null if it could not play. */
  const playSwitch = (film, prev, onFirst) => { holdQuiet(true); return playSwitchNow(film, prev, onFirst).finally(() => holdQuiet(false)); };
  const playSwitchNow = async (film, prev, onFirst) => {
    const el = switchVideo(film.file);
    /* Waited for with the current plan still up, never given up on after a few seconds (2026-12-09, owner: "the site fades
       out then show the new floor": a film not ready within 5 s fell back to the fade through the veil). Some browsers
       never fire canplaythrough on a film they have whole, so its ready state is watched too. */
    const ok = await SiteWait.on(new Promise((done) => {
      const t0 = performance.now();
      el.ready.then((value) => { if (!value) done(false); });
      const look = () => {
        if (el.readyState >= 3) done(true);
        else if (el.error || performance.now() - t0 > 20000) done(false);
        else setTimeout(look, 30);
      };
      look();
    }));
    if (!ok) return null;
    if (el.currentTime !== 0) {
      el.currentTime = 0;
      await new Promise((done) => el.addEventListener('seeked', done, { once: true }));
    }
    placeSwitch(el, planPlace());
    flightVideo.style.visibility = 'hidden';
    flightBox.style.opacity = '1';
    flightBox.hidden = false;
    /* Shown from its first played frame (a film held on its first frame can still show the last frame it played for an
       instant, a flash); the labels go at once, on the click. */
    /* Made visible on its first played frame but uncovered (onFirst clears the plan over it) only on the second: on its
       first frame a film can still show, for an instant, the last frame it played before it was rewound. */
    let seen = 0;
    if (!prev) setMode('moving');
    return new Promise((done) => {
      const onFrame = () => {
        if (seen > 2) return;
        seen += 1;
        if (seen === 1) el.style.visibility = 'visible';
        if (seen === 2) {
          if (prev) restSwitch(prev);
          if (onFirst) onFirst();
        }
        if (!el.ended) el.requestVideoFrameCallback(onFrame);
      };
      el.requestVideoFrameCallback(onFrame);
      el.onended = () => {
        el.onended = null;
        if (seen < 2) { seen = 3; el.style.visibility = 'visible'; if (prev) restSwitch(prev); if (onFirst) onFirst(); }
        done(el);
      };
      /* A play refused once (an interrupted play request) is tried again before giving up. */
      el.play().catch(() => frame().then(() => el.play()).catch(() => done(null)));
    });
  };
  const endSwitch = (el) => {
    holdQuiet(false);
    if (el) restSwitch(el);
    flightBox.hidden = true;
    flightBox.style.opacity = '';
    flightVideo.style.visibility = '';
  };

  /* The quick turn, the short way round, to the angle a floor's film starts from: 0.45 to 0.7 s, eased in and out. */
  const glideMs = (by) => 450 + 250 * Math.min(1, Math.abs(by / duration()) * 2);
  const glideTo = (by) => new Promise((done) => {
    turn.on = false;
    if (!splat || (Math.abs(by) / duration()) * 360 < 0.05) { done(); return; }
    stopHouse();
    gliding = { from: shownTime, to: wrapTime(shownTime + by), by, start: performance.now(), ms: glideMs(by), done };
  });
  /* Upright phones: the turn to the front melts into the front still over its last part (2026-12-22, owner: "the reverse is
     always smoother find out why"): an iPhone draws the turning 3D house only ~20 times a second, which showed most as the
     turn slowed down. The film then starts from the still, which is its own first picture. */
  const glideToFront = async (by) => {
    const ms = glideMs(by);
    const melt = Math.round(ms * 0.4);
    const turned = glideTo(by);
    if (tallRestHere) await Promise.race([tallRestImg.decode().catch(() => {}), wait(ms * 0.6)]);
    await wait(Math.max(0, gliding ? gliding.start + ms * 0.6 - performance.now() : 0));
    setTallRest(true, melt);
    await Promise.all([turned, wait(melt)]);
  };

  /* ---------- Into a floor's plan from the orbit (tour.js enterFloor) ---------- */
  const IN_DISSOLVE_MS = 260;
  /* Where the way-out flights land against the rest still: measured (2026-12-22), the last frame of out-0-00, out-1-00 and
     out-2-00 shows the house 7 px right of and 4 px below where the still has it (film pixels, 1600 x 900, the same size).
     So the flight's picture lands that much the other way, and the two line up. */
  const OUT_LAND_SHIFT = [-7, -4];
  /* the same against the 3D house, which stands where the old orbit film had it (measured 2026-12-09) */
  const OUT_LAND_SHIFT_3D = [1.5, -5.5];
  const OUT_LAND_SHIFT_BIG_3D = [8.5, -1.5]; // a large film stands exactly on the still
  const outLanding = (item) => {
    const at = orbitPlace();
    const s = at.w / (flights.width || 1600);
    const by = item && item.big ? (splat ? OUT_LAND_SHIFT_BIG_3D : [0, 0]) : splat ? OUT_LAND_SHIFT_3D : OUT_LAND_SHIFT;
    return framed({ ...at, x: at.x + by[0] * s, y: at.y + by[1] * s }, item && item.restFrame);
  };
  const fadeView = async (from, to, ms) => {
    const fade = view.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
    await fade.finished.catch(() => {});
    view.style.opacity = String(to);
    fade.cancel();
  };
  async function enterFloor(level) {
    if (busy || mode !== 'building') return;
    const f = plans.floors.find((item) => item.level === level);
    if (!f) return;
    busy = true;
    syncOrbitButton();
    setHover(null);
    drag = null;
    const near = nearestFlight(level);
    /* only the film is waited for; the plan's picture has the length of the film to come in */
    const picture = planImage(f);
    await SiteWait.on(near ? loadFlight(inFilm(near.item)) : picture);
    const tallIn = !!near && isTall(inFilm(near.item));
    if (near) {
      /* the 3D house, if turned, goes quickly round to the angle the film starts from */
      if (tallIn) { if (splat && !tallRestOn) await glideToFront(wayTo(tallRestTime())); }
      else { if (tallRestOn) setTallRest(false); await glideTo(wayTo(near.item.startTime)); }
      /* The lit floor off at once as the flight starts (no live glow drawn under the film). */
      glows.fill(0);
      glowTargets.fill(0);
      drawGlow();
      setPlanFill(f, 0);
      /* The flight's first frame is not the orbit frame it leaves (the live enterFloor drops the orbit's centring slide at
         once and hides that under a 260 ms dissolve from a still of the orbit, releaseStill): so here too the orbit frame
         stays up under the film while the film fades in over it for 260 ms, instead of cutting to the film (2026-12-09,
         the jump going into a floor). */
      tallRect = near.item.tallPlanRect || null;
      const goingTall = tallIn;
      /* Off the still a short blend is enough: a long one laid the moving film over the standing house, a double picture. */
      const dissolve = goingTall && tallRestOn && near.item.big ? 120 : goingTall ? TALL_DISSOLVE_MS : IN_DISSOLVE_MS;
      const ok = await playFlight(inFilm(near.item), {
        moveFrames: isTall(inFilm(near.item)) ? near.item.inTallFrames || near.item.inFrames : near.item.inFrames,
        toPlan: true,
        /* an upright film starts square on to the front (owner 12-20), not on the rest view's angle: a longer dissolve */
        dissolve,
        onFirst: () => {
          setMode('moving');
          window.dispatchEvent(new CustomEvent('site-floor-film')); /* the guide's line starts on this (ui.js goGround) */
          /* the 3D house draws nothing more under the film */
          restHouse();
          if (tallIn && !near.item.big) nearTallRest(true, dissolve + 40);
          window.Sound && Sound.play('in');
          frameBox.style.visibility = 'visible';
          setTimeout(() => { frameBox.style.visibility = ''; setTallRest(false); }, dissolve + 40);
        },
      });
      if (ok) {
        entered = { level, k: near.item, land: planView && planView.box ? filmFrame(flightVideo.dataset.src, tallIn ? tallPlanPlace() : framed(planPlace(), near.item.big && near.item.planFrame)) : null };
        /* The film's last frame melts into the plan picture (they differ in light and colour: a straight cut blinked,
           2026-12-22), as a floor switch's does. */
        view.style.opacity = '0';
        await SiteWait.on(picture);
        openPlan(f);
        await frame();
        await frame();
        await fadeView(0, 1, 260);
        view.style.opacity = '';
        hideFlight();
        busy = false;
        syncOrbitButton();
        readyWayOut(near.item);
        return;
      }
      hideFlight();
    }
    /* No film for this angle (yet): the live veil instead. */
    entered = null;
    /* the upright still of the house put away too: it stayed standing behind the plan (2026-12-22, owner's iPhone) */
    await fadeThrough(async () => { stopHouse(); setTallRest(false); openPlan(f); });
    busy = false;
    syncOrbitButton();
  }

  /* While a plan is open, the way back out is made ready: its flight loaded and on its first frame. */
  const readyWayOut = (item) => {
    if (!item || !item.out) return;
    holdAt(useTall() && item.outTall ? tallRestTime() : item.endTime);
    loadFlight(outFilm(item));
  };
  /* Back at the house. */
  const backAtHouse = () => {
    setMode('building');
    drawGlow();
    speed = 0;
    resumeAt = performance.now() + RESUME_MS;
  };

  /* ---------- Out of a plan to the orbit (tour.js exitFloor): the flight back from the angle it came in by, else from the
     street side, as the live site's arc returns there when it has no angle to go back to ---------- */
  /* The card's rounded clip on the films eased open to the whole stage. */
  const openFlightClip = (ms) => {
    if (isTall(flightVideo.dataset.src) && bigItem(flightVideo.dataset.src)) { flightBox.style.clipPath = ''; if (live && live.canvas) live.canvas.style.clipPath = ''; return; }
    const from = flightBox.style.clipPath;
    if (!from) return;
    const anim = flightBox.animate([{ clipPath: from }, { clipPath: `inset(0px 0px 0px 0px round 0px)` }], { duration: ms, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' });
    if (live && live.canvas) live.canvas.style.clipPath = '';
    anim.onfinish = () => { flightBox.style.clipPath = ''; anim.cancel(); };
  };
  async function exitFloor(rate = 1, startAt = 0, peeked = false) {
    if (busy || mode !== 'floor') return;
    busy = true;
    const level = planFloor.level;
    const list = flightsOf(level);
    const item = entered && entered.level === level ? entered.k : list.find((x) => x.start === 0) || list[0];
    closeRoomCard();
    if (item && item.out) {
      /* Hurried (the Orbit button, 1 / ORBIT_HURRY of the time): its own 60 fps copy, made of the frames a 60 Hz screen
         would show at that pace (tools\make-hurried.py), played at normal speed (2026-12-10, owner: the way out "drops
         frames": the 60 fps film played 1.67 times as fast showed about 3 of every 5 frames, unevenly). */
      const tallOut = useTall() && item.outTall;
      holdAt(tallOut ? tallRestTime() : item.endTime);
      tallRect = item.tallPlanRect || null;
      const hurried = rate > 1.01 && (tallOut ? item.outFastTall : item.outFast) && item.outFastFrames;
      const ok = await playFlight(hurried ? (tallOut ? item.outFastTall : item.outFast) : outFilm(item), {
        /* an upright out-film is its in-film reversed (owner 12-20: "the three out are reverses of the three in"): it moves
           over all its frames, with no hold at the end */
        moveFrames: tallOut && !hurried ? Math.max(1, tallMoveFrames(item)) : Math.max(1, hurried ? ((item.outFrames - 60) * (item.outFastFrames - 1)) / (item.outFrames - 1) : item.outFrames - 60),
        toPlan: false,
        to: outLanding(item),
        /* the house still under the film's last moments, so the few pixels its landing is shifted by show the house */
        onNear: () => { if (!tallOut) frameBox.style.visibility = 'visible'; },
        rate: hurried ? 1 : rate,
        startAt: hurried ? 0 : peeked ? startAt * peekSeconds(outFilm(item)) : startAt,
        onFirst: () => {
          setMode('moving');
          /* The film opens out of the card to the whole screen as it flies (it played inside the card, with the card's
             tabs and buttons round it, until the very end: owner 12-20). The plan is put away a frame after the film's
             first frame is up, so no empty card shows between them. */
          openFlightClip(Math.max(500, Math.min(900, ((hurried ? item.outFastFrames : item.outFrames) / (flights.fps || 60)) * 450)));
          window.dispatchEvent(new CustomEvent('site-floor-leave'));
          /* the plan melts into the film under it instead of cutting to it (2026-12-22) */
          if (liveOk) live.hidePlan();
          fadeView(1, 0, 240).then(() => { if (mode !== 'floor') clearPlan(); view.style.opacity = ''; });
          window.Sound && Sound.play('out', { seconds: hurried ? 0.9 : tallOut ? 2.1 : 1.4 });
        },
      });
      if (ok) {
        planFloor = null;
        entered = null;
        backAtHouse();
        await frame();
        /* an upright film ends square on to the front, the orbit is on the rest view's angle: faded off, longer */
        if (tallOut && tallScreen()) {
          /* The still goes up under the film's last frame and the film leaves only once the still is decoded and drawn: cut
             straight to it, an iPhone showed two empty (black) frames as the house landed (2026-12-22, owner's recording). */
          setTallRest(true);
          if (tallRestHere) await Promise.race([tallRestImg.decode().catch(() => {}), new Promise((ok) => setTimeout(ok, 600))]);
          await frame();
          await frame();
          if (!item.big) nearTallRest(false, 520);
          await fadeOffFlight(item.big ? 200 : 320);
        } else fadeOffFlight(tallOut ? TALL_DISSOLVE_MS : IN_DISSOLVE_MS);
        frameBox.style.visibility = '';
        setPlanFill(null, 0);
        busy = false;
        syncOrbitButton();
        setTimeout(() => { if (hoverLevel === null) preloadFlight(0); }, TALL_DISSOLVE_MS + 100);
        return;
      }
      hideFlight();
    }
    busy = false;
    await fadeThrough(async () => { clearPlan(); planFloor = null; entered = null; setPlanFill(null, 0); backAtHouse(); });
  }

  /* ---------- The opening in two halves for the new interface (owner's PDF, board 2): the descent plays to the street,
     where the camera rests on the front of the house (frame 395, the film's stillest moment) with no controls; the 360°
     tour button plays the rest (the rise to the orbit), which hands over to the orbit film as playOpening does. ---------- */
  const FACADE_TIME = 390 / 60;
  const opening = { held: false, rising: false, done: false };
  /* The opening's last frame gives way to the same picture as a still, once that is decoded; the player is then free for
     the floors' films (it used to hold the opening's frame until a floor was picked). */
  const settleHouse = async (ms) => {
    if (tallScreen()) { toTallRest(ms); if (ms) setTimeout(readyFloors, ms + 50); else readyFloors(); return; }
    await Promise.race([houseStill.decode().catch(() => {}), wait(1500)]);
    await holdAt(restTime());
    resumeAt = performance.now() + RESUME_MS;
    await fadeOffFlight(ms ? 260 : 120);
    readyFloors();
  };
  const fadeOffFlight = (ms = 260) => new Promise((done) => {
    const token = flightToken;
    const fade = flightBox.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
    const end = () => { fade.cancel(); if (token === flightToken) hideFlight(); done(); };
    fade.onfinish = end;
    fade.oncancel = () => done();
  });
  /* The opening fills the whole screen while it comes down to the street (2026-12-19, owner: "the phone version still has
     the brown bars in the landing"): on a screen standing upright the orbit's place keeps most of the house's width and
     leaves bars above and below; the film covers the screen until the rise, then eases into the rest view's place as it
     rises, so the rest view is where it always was. */
  const fullPlace = () => {
    const box = stageBox();
    const w = orbit.width;
    const h = orbit.height;
    const scale = Math.max(box.width / w, box.height / h);
    return { x: (box.width - w * scale) / 2, y: (box.height - h * scale) / 2, w: w * scale, h: h * scale };
  };
  /* The upright opening (owner 12-22: the new drop on the phone) is the middle of the upright still (OPENING_IN_REST). Over
     its last second, as the camera comes to rest, the film and the still under it draw back together to the still's place. */
  const OPENING_IN_REST = [0.1, 0.1, 0.8, 0.8];
  const REST_ROUND_OPENING = [-0.125, -0.125, 1.25, 1.25];
  const placeTallOpening = (k) => {
    const end = flights.opening.frames;
    const at = opening.done ? end : FACADE_TIME * 60 + clamp(opening.progress || 0, 0, 1) * (end - FACADE_TIME * 60);
    const back = opening.rising || opening.done ? smoother(clamp((at - (end - 60)) / 58, 0, 1)) : 0;
    const box = stageBox();
    const near = coverPlace(9, 16);
    const middle = (flights.tall.middle - OPENING_IN_REST[0]) / OPENING_IN_REST[2];
    near.x += (clamp(box.width / 2 - middle * near.w, box.width - near.w, 0) - near.x) * k;
    const rest = tallRestPlace();
    const film = mix(near, framed(rest, OPENING_IN_REST), back);
    placeFlight(film);
    if (!(back > 0) || !tallScreen()) return;
    if (!tallRestOn) setTallRest(true);
    if (!tallRestOn) return;
    const still = framed(film, REST_ROUND_OPENING);
    tallRestImg.style.transformOrigin = '0 0';
    tallRestImg.style.transform = back >= 1 ? '' : `translate(${still.x - rest.x}px, ${still.y - rest.y}px) scale(${still.w / rest.w})`;
  };
  const placeOpening = () => {
    const k = opening.done ? 1 : opening.rising ? smoother(clamp(opening.progress || 0, 0, 1)) : 0;
    if (flights.opening.upright) { placeTallOpening(k); return; }
    placeFlight(k >= 1 ? orbitPlace() : mix(fullPlace(), orbitPlace(), k));
  };
  const seekFlight = (t) => new Promise((done) => {
    if (Math.abs(flightVideo.currentTime - t) < 0.01) { done(); return; }
    flightVideo.addEventListener('seeked', () => done(), { once: true });
    flightVideo.currentTime = t;
    setTimeout(done, 1500);
  });
  /* instant: no descent (reduced motion, a returning visitor, or a phone that refuses to play a film by itself). */
  async function openingToFacade({ instant = false } = {}) {
    const o = flights && flights.opening;
    if (!o) return false;
    busy = true;
    const waited = SiteWait(); // until the opening moves
    const ok = await loadFlight(o.file);
    if (!ok) { waited(); busy = false; return false; }
    holdQuiet(true);
    flightVideo.playbackRate = 1;
    placeOpening();
    if (instant) {
      await seekFlight(FACADE_TIME);
      placeOpening();
      flightBox.hidden = false;
      flightBox.style.opacity = '1';
      opening.held = true;
      waited();
      return true;
    }
    await seekFlight(0);
    /* Skipped (the intro's Skip, 2026-12-19) before the film began. */
    if (opening.done) { waited(); return true; }
    flightBox.style.opacity = '0';
    flightBox.hidden = false;
    return new Promise((finish) => {
      let first = true;
      let over = false;
      let watch = 0;
      const done = (v) => { if (over) return; over = true; waited(); clearInterval(watch); finish(v); };
      const shown = () => { if (!first) return; first = false; waited(); flightBox.style.opacity = '1'; window.dispatchEvent(new CustomEvent('site-opening')); };
      /* Not allowed to play by itself (an iPhone in Low Power Mode), or stuck: straight to the front of the house. */
      const refused = async () => {
        if (over) return;
        /* Skipped meanwhile: the player is the floors' now. This watch ran on after Skip and, seconds later, stopped the
           floor's film and sent it to its end: the move froze or was dropped (2026-12-22, owner's iPhone). */
        if (opening.done) { done(true); return; }
        flightVideo.pause();
        await seekFlight(FACADE_TIME);
        placeOpening();
        flightBox.style.opacity = '1';
        if (!opening.done) opening.held = true;
        done(true);
      };
      const onVideoFrame = (now, meta) => {
        if (over) return;
        if (opening.done) { done(true); return; }
        placeOpening();
        shown();
        if (meta.mediaTime >= FACADE_TIME - 0.5 / 60) { flightVideo.pause(); if (!opening.done) opening.held = true; done(true); return; }
        flightVideo.requestVideoFrameCallback(onVideoFrame);
      };
      flightVideo.requestVideoFrameCallback(onVideoFrame);
      /* A safety net (owner 12-18, iPhone Safari: "freezes after I press Start"): the film's own clock is checked as well,
         in case its frame calls never come; a film that has not moved after 2.5 s counts as refused. */
      const began = performance.now();
      watch = setInterval(() => {
        if (over) return;
        const t = flightVideo.currentTime;
        if (t > 0.05) { placeOpening(); shown(); }
        if (t >= FACADE_TIME - 0.5 / 60) { flightVideo.pause(); if (!opening.done) opening.held = true; done(true); return; }
        if (t < 0.05 && performance.now() - began > 2500) refused();
        else if (performance.now() - began > (FACADE_TIME + 4) * 1000) refused();
      }, 120);
      const p = flightVideo.play();
      if (p && p.catch) p.catch(refused);
    });
  }
  /* The rise from the street to the orbit's view; the orbit film takes over on the frame it ends on. */
  async function openingRise() {
    const o = flights && flights.opening;
    if (!o || !opening.held) return false;
    opening.held = false;
    opening.rising = true;
    await new Promise((finish) => {
      let over = false;
      let watch = 0;
      const end = o.frames / 60;
      const done = () => { if (over) return; over = true; clearInterval(watch); flightVideo.onended = null; finish(); };
      /* Refused or stuck (iPhone Safari, owner 12-18): the rest view's frame put up straight away. */
      const refused = async () => {
        if (over) return;
        flightVideo.pause();
        await seekFlight(Math.max(0, end - 0.5 / 60));
        opening.progress = 1;
        placeOpening();
        done();
      };
      const onVideoFrame = (now, meta) => {
        opening.progress = clamp((meta.mediaTime - FACADE_TIME) / Math.max(0.1, end - FACADE_TIME), 0, 1);
        placeOpening();
        if (!flightVideo.ended && opening.rising && !over) flightVideo.requestVideoFrameCallback(onVideoFrame);
      };
      flightVideo.requestVideoFrameCallback(onVideoFrame);
      flightVideo.onended = done;
      const from = flightVideo.currentTime;
      const began = performance.now();
      watch = setInterval(() => {
        if (over) return;
        const t = flightVideo.currentTime;
        opening.progress = clamp((t - FACADE_TIME) / Math.max(0.1, end - FACADE_TIME), 0, 1);
        placeOpening();
        if (flightVideo.ended || t >= end - 1 / 60) { done(); return; }
        if (t - from < 0.05 && performance.now() - began > 2500) refused();
        else if (performance.now() - began > (end - FACADE_TIME + 4) * 1000) refused();
      }, 120);
      const p = flightVideo.play();
      if (p && p.catch) p.catch(refused);
    });
    opening.rising = false;
    opening.done = true;
    /* The rest view stays on the opening's last frame: the quiet loading (every room, walkthrough.js keepAll) is let
       go here, not at hideFlight, which never comes (owner 12-18: "the transitions still load, they didn't before"). */
    holdQuiet(false);
    await frame();
    await settleHouse(700);
    busy = false;
    openingOver = true;
    syncOrbitButton();
    return true;
  }
  /* Straight to the orbit's view (a returning visitor going on from where they were). */
  async function openingSkip() {
    if (tallRestImg) tallRestImg.style.transform = '';
    const o = flights && flights.opening;
    opening.held = false;
    opening.rising = false;
    opening.done = true;
    /* The rest view stays on the opening's last frame: the quiet loading (every room, walkthrough.js keepAll) is let
       go here, not at hideFlight, which never comes (owner 12-18: "the transitions still load, they didn't before"). */
    holdQuiet(false);
    busy = true;
    flightVideo.pause();
    await settleHouse(0);
    busy = false;
    openingOver = true;
    syncOrbitButton();
  }

  /* ---------- The plans ---------- */
  const pen = view.getContext('2d');
  const planImages = new Map();
  let planFloor = null;
  let planRooms = [];
  /* The ground floor's plan is a picture of its own on a phone, framed for its card. */
  const smallPlan = (f) => !!(f.imageSmall && window.SiteTouch && SiteTouch.small);
  const pictureOf = (f) => (smallPlan(f) ? f.imageSmall : f.image);
  const frameOf = (f) => (smallPlan(f) ? f.frameSmall : f.frame);
  /* The plan's full picture in place of its lighter copy (SiteNet), or the copy of a quality just chosen. */
  const planFrom = new Map();
  const putPlan = (f, img, from) => {
    planImages.set(f.level, Promise.resolve(img));
    planFrom.set(f.level, from);
    if (mode === 'floor' && planFloor === f && !busy) drawPlan();
  };
  const sharpenPlan = (f) => SiteNet.follow(pictureOf(f), () => planFrom.has(f.level), (img, from) => putPlan(f, img, from));
  window.addEventListener('site-quality', (event) => {
    if (event.detail.by !== 'hand' || !plans) return;
    plans.floors.filter((f) => planFrom.has(f.level)).forEach(async (f) => {
      const from = SiteNet.picture(pictureOf(f));
      if (planFrom.get(f.level) !== from) {
        const img = new Image();
        img.src = from;
        await img.decode().catch(() => null);
        if (!img.naturalWidth || SiteNet.picture(pictureOf(f)) !== from) return;
        putPlan(f, img, from);
      }
      sharpenPlan(f);
    });
  });
  const planImage = (f) => {
    if (!planImages.has(f.level)) {
      const img = new Image();
      img.src = SiteNet.picture(pictureOf(f));
      planFrom.set(f.level, img.getAttribute('src'));
      /* Decoded off the page's thread before anything draws it (2026-12-10, smoothness). */
      planImages.set(f.level, new Promise((done) => { img.onload = () => { img.decode().catch(() => {}).then(() => { bakeFill(f, img); done(img); sharpenPlan(f); }); }; img.onerror = () => done(img); }));
    }
    return planImages.get(f.level);
  };
  const sizeView = () => {
    const box = stageBox();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    view.width = Math.round(box.width * ratio);
    view.height = Math.round(box.height * ratio);
  };
  const clearPlan = () => {
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, view.width, view.height);
    shapes.replaceChildren();
    markersBox.replaceChildren();
    planRooms = [];
    if (liveOk) live.hidePlan();
    mistWanted = false;
  };
  const drawPlan = async () => {
    if (mode !== 'floor' || !planFloor) return;
    const img = await planImage(planFloor);
    const at = framed(planPlace(), frameOf(planFloor));
    const ratio = view.width / stageBox().width;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, view.width, view.height);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (planView && planView.box) {
      /* Inside the card: clipped to its rounded box, eased from the film's frame (or the whole stage) as the plan settles. */
      const t = smoother(clamp(planView.mix == null ? 1 : planView.mix, 0, 1));
      const land = entered && entered.land; // come in by a film: its frame is there already
      const b = mix(land || { x: 0, y: 0, w: stageBox().width, h: stageBox().height }, planView.box, t);
      const r = (planView.box.r || 0) * (land ? 1 : t);
      pen.save();
      pen.beginPath();
      if (pen.roundRect) pen.roundRect(b.x, b.y, b.w, b.h, r); else pen.rect(b.x, b.y, b.w, b.h);
      pen.clip();
      if (at.rot) {
        pen.translate(at.x + at.w / 2, at.y + at.h / 2);
        pen.rotate(at.rot);
        pen.drawImage(img, -at.w / 2, -at.h / 2, at.w, at.h);
      } else pen.drawImage(img, at.x, at.y, at.w, at.h);
      pen.restore();
      shapes.style.clipPath = `inset(${b.y}px ${stageBox().width - b.x - b.w}px ${stageBox().height - b.y - b.h}px ${b.x}px round ${r}px)`;
      /* a floor switch film plays inside the card too */
      flightBox.style.clipPath = shapes.style.clipPath;
      if (live && live.canvas) live.canvas.style.clipPath = shapes.style.clipPath;
    } else {
      pen.drawImage(img, at.x, at.y, at.w, at.h);
      shapes.style.clipPath = '';
    }
    placePlan();
    window.dispatchEvent(new CustomEvent('site-plan-drawn'));
  };
  const toStage = ([u, v], at = planPlace()) => {
    const x = at.x + u * at.w;
    const y = at.y + v * at.h;
    if (!at.rot) return [x, y];
    const cx = at.x + at.w / 2;
    const cy = at.y + at.h / 2;
    const c = Math.cos(at.rot);
    const sn = Math.sin(at.rot);
    return [cx + (x - cx) * c - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * c];
  };
  const fromStage = ([x, y], at = planPlace()) => {
    let px = x;
    let py = y;
    if (at.rot) {
      const cx = at.x + at.w / 2;
      const cy = at.y + at.h / 2;
      const c = Math.cos(-at.rot);
      const sn = Math.sin(-at.rot);
      px = cx + (x - cx) * c - (y - cy) * sn;
      py = cy + (x - cx) * sn + (y - cy) * c;
    }
    return [(px - at.x) / at.w, (py - at.y) / at.h];
  };
  const placePlan = () => {
    planRooms.forEach(({ room, shape, marker }) => {
      shape.setAttribute('points', room.outline.map((p) => toStage(p).map((n) => n.toFixed(1)).join(',')).join(' '));
      const [x, y] = toStage(room.button);
      marker.style.transform = `translate(${x - 6}px, ${y - 8}px)`;
    });
    placeRoomCard();
  };
  const tourStopOn = (level) => {
    if (!tour) return null;
    const f = plans.floors.find((item) => item.level === level);
    const onFloor = Object.keys(tour.rooms).filter((key) => f.rooms.some((r) => r.stop === key));
    if (!onFloor.length) return null;
    return onFloor.includes(tour.start) ? tour.start : onFloor[0];
  };
  /* The room pointed at: its shape lights and its dot shows its name (tour.js setHoverRoom, paintRooms). */
  let hoverRoom = null;
  let pickedRoom = null;
  /* The rooms the guide names while he talks over the plan (guide.js), lit like a pointed-at room. */
  let guideLit = [];
  /* The lit room fills with fog (live3d.js: the room's pre-rendered fog film; 0.8 pointed at, 0.95 picked; only the
     strongest room gets fog, one room at a time, 2026-12-19). */
  const paintRooms = () => {
    const want = {};
    planRooms.forEach((entry) => {
      const lit = entry === hoverRoom || guideLit.includes(entry.room.name);
      entry.shape.classList.toggle('hot', lit);
      entry.shape.classList.toggle('picked', entry === pickedRoom);
      entry.marker.classList.toggle('active', lit);
      want[entry.room.name] = entry === pickedRoom ? 0.95 : lit ? 0.8 : 0;
    });
    guideLit.forEach((name) => { if (!(name in want)) want[name] = 0.8; }); /* the guard room has no shape on the plan, only its mist */
    if (liveOk && planFloor && mistFits()) { showMist(); live.setRooms(planFloor.level, want); mistWanted = true; }
    else document.documentElement.classList.remove('wx-mist');
  };
  /* The new interface (2026-12-17, owner: "keep the floor plan fog over rooms when i hover"): the mist over the card's
     plan, clipped to the card. 2026-12-20 owner: "remove the fog and add a highlight that fits the theme and colour": the
     fog is off everywhere (no films fetched or drawn); the room's own shape lights in steel blue instead (ui.css
     .plan-shapes polygon.hot), on phones too. live3d.js keeps the fog player, unused. */
  const ROOM_FOG = false;
  const mistFits = () => ROOM_FOG && (!planView || !planView.box || Math.abs(Math.sin(planPlace().rot || 0)) < 0.01);
  const showMist = () => {
    if (!liveOk || mode !== 'floor' || !planFloor) return;
    document.documentElement.classList.toggle('wx-mist', mistFits());
    if (!mistFits()) { live.hidePlan(); mistWanted = false; return; }
    live.showPlan(planFloor.level, planPlace(), planFloor.rooms);
    live.canvas.style.clipPath = shapes.style.clipPath;
    mistWanted = true;
  };
  /* The room under a point of the screen (the card's pointer, ui.js), lit as the old plan lit it; its stop, or null. */
  const roomAtPoint = (cx, cy) => {
    const box = stageBox();
    const x = cx - box.left;
    const y = cy - box.top;
    return planRooms.find((entry) => {
      const pts = entry.room.outline.map((p) => toStage(p));
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }) || null;
  };
  const setHoverRoom = (entry) => { if (entry && entry !== hoverRoom && window.Sound) Sound.play('hover'); hoverRoom = entry; paintRooms(); if (entry && entry.walkable && planFloor && mode === 'floor') planAhead(planFloor, entry.room.stop); };
  /* On a floor's plan, what it can lead to, loaded quietly once the plan is up: the films to the other floors (kept in
     memory) and the floor's stop pictures (the files; the guide's first stop on it, and a room pointed at,
     also made ready to show). */
  const planAhead = (f, pointed = null) => {
    if (!tour || !window.Walkthrough || !Walkthrough.preload) return;
    const stops = f.rooms.map((r) => r.stop).filter((key) => key && tour.rooms[key]);
    /* The guide's own order (2026-12-24, owner: "after going over the ground floor the outside takes too long to load"):
       the stop he goes to from this plan is fetched at once, the others behind it as he reaches them. They came in the
       plan's order, which has the outside, his first stop, last. */
    const order = (window.SiteGuide && SiteGuide.stops) || [];
    const place = (key) => (order.includes(key) ? order.indexOf(key) : order.length);
    stops.sort((a, b) => place(a) - place(b));
    const first = order.includes(stops[0]) ? stops[0] : tourStopOn(f.level);
    Walkthrough.preload([...new Set(stops)], [...new Set([pointed, first].filter(Boolean))], pointed ? null : first);
  };
  /* The card opens on the click itself, with no wait for a possible second click (2026-12-09); a second click on the same
     room within DOUBLE_CLICK (on the room or on its card) still goes straight in. With a card open, a click on another
     room closes it and opens that room's card in the same click; on the same room it only closes it. */
  let lastPick = null;
  const pickedAgain = (entry) => !!lastPick && lastPick.entry === entry && performance.now() - lastPick.at < DOUBLE_CLICK;
  const pick = (entry) => {
    const closed = cardClosedByPress ? cardClosedTarget : null;
    cardClosedByPress = false;
    if (pickedAgain(entry)) { lastPick = null; closeRoomCard(); goInto(entry); return; }
    if (closed === entry) { lastPick = null; return; }
    lastPick = { entry, at: performance.now() };
    closeRoomCard();
    openRoomCard(entry);
  };
  const spacesOf = (level) => [...(SITE.floors[level].rooms || []), ...(SITE.floors[level].spaces || [])];
  const buildPlan = (f) => {
    shapes.replaceChildren();
    markersBox.replaceChildren();
    hoverRoom = null;
    pickedRoom = null;
    const spaces = spacesOf(f.level);
    /* The live plan has no dot or shape for the guard's rooms or the parking court (checked side by side, 2026-12-04). */
    const NOT_ON_LIVE_PLAN = NEW_UI ? ['Guard Room', 'Guard Bath'] : ['Guard Room', 'Guard Bath', 'Parking Court'];
    planRooms = f.rooms.filter((room) => !NOT_ON_LIVE_PLAN.includes(room.name)).map((room) => {
      const shape = document.createElementNS(SVG, 'polygon');
      const space = spaces.find((s) => s.name === room.name) || {};
      const walkable = !!(room.stop && tour && tour.rooms[room.stop]);
      /* As the live plan: a stop's dot, or a picture dot for a room with no stop. */
      const marker = Object.assign(document.createElement('button'), { type: 'button', className: `marker${room.stop ? '' : ' photo'}` });
      marker.dataset.room = room.index;
      marker.append(document.createElement('i'), Object.assign(document.createElement('span'), { textContent: room.name }));
      marker.setAttribute('aria-label', `${room.name}: click for details, double click ${room.stop ? 'to go in' : 'for pictures'}`);
      const entry = { room, space, shape, marker, walkable };
      [shape, marker].forEach((el) => {
        el.addEventListener('pointerenter', () => setHoverRoom(entry));
        el.addEventListener('pointerleave', () => { if (hoverRoom === entry) setHoverRoom(null); });
        el.addEventListener('click', (event) => { event.stopPropagation(); pick(entry); });
      });
      shapes.append(shape);
      markersBox.append(marker);
      return entry;
    });
    placePlan();
  };
  /* The panel on the right (tour.js fillUnit). */
  const fillUnit = (f) => {
    $('plan-start').hidden = !tourStopOn(f.level);
    $('walk-floor').hidden = true;
    $('unit-floors').replaceChildren(...plans.floors.map((item) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: detailsOf(item.level).name.replace(' Floor', '') });
      button.setAttribute('aria-pressed', String(item.level === f.level));
      button.addEventListener('click', () => switchFloor(item.level));
      return button;
    }));
    const d = detailsOf(f.level);
    $('unit-tag').textContent = `Floor ${d.number} · ${d.status}`;
    $('unit-name').textContent = d.name;
    $('unit-stats').replaceChildren(...[[d.beds, 'Beds'], [d.baths, 'Baths'], [d.area, 'm²']].map(([value, label]) => {
      const row = document.createElement('div');
      row.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }));
      return row;
    }));
    $('unit-price').replaceChildren('Price', Object.assign(document.createElement('b'), { textContent: d.price }));
    $('unit-text').textContent = d.text || '';
    $('unit-rooms').replaceChildren(...(d.rooms || []).map((space) => {
      const item = document.createElement('li');
      const button = Object.assign(document.createElement('button'), { type: 'button' });
      button.append(Object.assign(document.createElement('span'), { textContent: space.name }), Object.assign(document.createElement('span'), { textContent: '→' }));
      const entry = () => planRooms.find((r) => r.room.name === space.name);
      button.addEventListener('click', () => { const e = entry(); if (e) pick(e); });
      button.addEventListener('pointerenter', () => setHoverRoom(entry() || null));
      button.addEventListener('pointerleave', () => setHoverRoom(null));
      item.append(button);
      return item;
    }));
  };
  function openPlan(f) {
    leaveTour();
    closeStill();
    closeRoomCard();
    planFloor = f;
    setMode('floor');
    setPlanFill(f, 1);
    buildPlan(f);
    fillUnit(f);
    drawPlan();
    if (liveOk && (!NEW_UI || mistFits())) live.showPlan(f.level, planPlace(), f.rooms);
    planAhead(f);
    window.dispatchEvent(new CustomEvent('site-plan', { detail: f.level }));
    readySwitches();
    plans.floors.forEach(planImage);
  }
  /* Another floor's plan from the panel's floor buttons: the live site's glide, filmed (owner, 2026-12-07: "we agreed
     on two floor switch animations"). flights\switch-0-1.mp4 and switch-1-2.mp4 are filmed; switch-1-0 and switch-2-1 are
     the same films backwards. Ground to roof plays 0-1 then 1-2, roof to ground 2-1 then 1-0; between them the first
     floor's plan is laid under the film's last frame, so the second starts with no gap. If a film is missing or cannot
     play, the old plan dissolves straight into the new one (never the fade to blank). */
  async function switchFloor(level) {
    if (busy || mode !== 'floor' || planFloor.level === level) return;
    const f = plans.floors.find((item) => item.level === level);
    busy = true;
    const step = level > planFloor.level ? 1 : -1;
    const legs = [];
    for (let at = planFloor.level; at !== level; at += step) {
      legs.push({ film: ((flights && flights.switches) || []).find((s) => s.from === at && s.to === at + step), floor: plans.floors.find((item) => item.level === at + step) });
    }
    /* The plans are not waited for before the film (they are loaded when a plan opens), only before each is laid under it. */
    const images = legs.map((leg) => planImage(leg.floor));
    entered = null;
    let shown = null;
    if (legs.every((leg) => leg.film)) {
      closeRoomCard();
      let ok = true;
      for (let i = 0; i < legs.length; i += 1) {
        /* The plan is cleared off the canvas as the film goes up: the canvas sits over the films, so the film played
           unseen under the old plan and the new plan appeared at its end (owner: "it still freezes then shows the
           destination"). The way out (exitFloor) clears it the same way. */
        const el = await playSwitch(legs[i].film, shown, () => { setMode('moving'); clearPlan(); window.Sound && Sound.play('glide'); });
        if (!el) { ok = false; break; }
        shown = el;
        await SiteWait.on(images[i]);
        /* The film's last frame and the plan picture differ by a pixel or two (the live switch lands a hair off the
           flight's landing the plan picture was taken from), so a straight cut jumped (owner: "there is a glitch at the end
           of every switch"): the last plan is drawn unseen on the canvas over the film's last frame and faded in. */
        if (i === legs.length - 1) view.style.opacity = '0';
        openPlan(legs[i].floor);
        if (i < legs.length - 1) setMode('moving');
      }
      if (ok) {
        await frame();
        await frame();
        await view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
        view.style.opacity = '';
        view.getAnimations().forEach((a) => a.cancel());
        endSwitch(shown);
        busy = false;
        readyWayOut(flightsOf(level).find((x) => x.start === 0) || flightsOf(level)[0]);
        return;
      }
      view.style.opacity = '';
    }
    /* No film (missing or unplayable): the plan on screen dissolves straight into the new one, never out to blank through
       the veil (2026-12-09, owner: "the site fades out then show the new floor"). */
    await SiteWait.on(Promise.all(images));
    const still = view.cloneNode(false);
    still.getContext('2d').drawImage(view, 0, 0);
    Object.assign(still.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', pointerEvents: 'none' });
    still.removeAttribute('id');
    view.after(still);
    openPlan(f);
    endSwitch(shown);
    await frame();
    await still.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
    still.remove();
    busy = false;
    readyWayOut(flightsOf(level).find((x) => x.start === 0) || flightsOf(level)[0]);
  }
  /* Down from a stop to its floor's plan: a plain fade. */
  async function planFromStop(level) {
    const f = plans.floors.find((item) => item.level === level);
    if (!f) return;
    busy = true;
    window.Sound && Sound.play('leave');
    await SiteWait.on(planImage(f));
    entered = null;
    await fadeThrough(async () => openPlan(f));
    busy = false;
    readyWayOut(flightsOf(level).find((x) => x.start === 0) || flightsOf(level)[0]);
  }
  /* Walk through this floor (walk.js startGuide): the stop picked on the plan, else the upper hall on the first floor and
     the living room on the others. */
  $('plan-start').addEventListener('click', () => {
    if (!planFloor) return;
    const picked = pickedRoom && pickedRoom.walkable ? pickedRoom.room.stop : null;
    enterTour(picked || (planFloor.level === 1 ? 'upperhall' : 'living'));
  });

  /* ---------- The room card, floating over its room (tour.js openRoomCard, placeRoomCard) ---------- */
  const card = { el: $('room-card'), target: null };
  const ROOM_CARD_WIDE = { grow: 1.4, minWidth: 420, maxWidth: 0.6, maxHeight: 0.7, edge: 16, top: 76, bottom: 76 };
  /* On a phone (2026-12-13, touch.js) the card is narrower and may use nearly the whole screen's height (app.css lets its
     words scroll); held upright it takes the screen's width. */
  const ROOM_CARD_PHONE = { grow: 1.4, minWidth: 300, maxWidth: 0.62, maxHeight: 0.9, edge: 10, top: 54, bottom: 10 };
  let ROOM_CARD = ROOM_CARD_WIDE;
  const roomCardSize = () => {
    const phone = window.SiteTouch && SiteTouch.small;
    ROOM_CARD = !phone ? ROOM_CARD_WIDE : window.innerHeight > window.innerWidth ? { ...ROOM_CARD_PHONE, minWidth: 9999, maxWidth: 1, top: 64 } : ROOM_CARD_PHONE;
  };
  function openRoomCard(entry) {
    if (mode !== 'floor' || busy) return;
    const { room, space, walkable } = entry;
    card.target = entry;
    $('room-card-tag').textContent = detailsOf(planFloor.level).name;
    $('room-card-name').textContent = room.name;
    let size = '';
    if (space.rect && !space.noSize) {
      const w = space.rect[2] - space.rect[0];
      const d = space.rect[3] - space.rect[1];
      size = `About ${w.toFixed(1)} × ${d.toFixed(1)} m · ${Math.round(w * d)} m²`;
    }
    $('room-card-size').textContent = size;
    $('room-card-note').textContent = space.note || '';
    $('room-card-finish').replaceChildren(...[['Floor', space.floor], ['Walls', space.walls]].filter(([, v]) => typeof v === 'string').flatMap(([label, value]) => [
      Object.assign(document.createElement('dt'), { textContent: label }),
      Object.assign(document.createElement('dd'), { textContent: value }),
    ]));
    $('room-card-go').textContent = walkable ? 'Go inside' : 'See pictures';
    card.el.hidden = false;
    pickedRoom = entry;
    placeRoomCard();
    popRoomCard(card.el);
    window.Sound && Sound.play('card');
    paintRooms();
  }
  /* The card pops up (2026-12-10, owner: "the cards on the floor plan should pop up with an animation"): from the click's
     own frame, 200 ms, from 0.92 with a slight overshoot as it fades in; again on each new room picked (as live). */
  function popRoomCard(el) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.popping) el.popping.cancel();
    el.popping = el.animate([
      { opacity: 0, transform: 'scale(0.92)' },
      { opacity: 1, transform: 'scale(1.015)', offset: 0.7 },
      { opacity: 1, transform: 'scale(1)' },
    ], { duration: 200, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)' });
  }
  function placeRoomCard() {
    if (card.el.hidden || !card.target) return;
    roomCardSize();
    const points = card.target.room.outline.map(toStage);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    const W = window.innerWidth;
    const H = window.innerHeight;
    const width = Math.round(Math.min(Math.max((right - left) * ROOM_CARD.grow, ROOM_CARD.minWidth), W * ROOM_CARD.maxWidth, W - 2 * ROOM_CARD.edge));
    const minHeight = Math.round(Math.min((bottom - top) * ROOM_CARD.grow, H * ROOM_CARD.maxHeight));
    const el = card.el;
    el.style.width = `${width}px`;
    el.style.minHeight = `${minHeight}px`;
    const height = el.offsetHeight;
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    el.style.left = `${Math.round(Math.min(Math.max(cx - width / 2, ROOM_CARD.edge), W - width - ROOM_CARD.edge))}px`;
    el.style.top = `${Math.round(Math.min(Math.max(cy - height / 2, ROOM_CARD.top), Math.max(ROOM_CARD.top, H - height - ROOM_CARD.bottom)))}px`;
  }
  function closeRoomCard() {
    if (card.el.hidden) return;
    window.Sound && Sound.play('card-close');
    fadeRoomCard(card.el);
    card.el.hidden = true;
    card.target = null;
    pickedRoom = null;
    paintRooms();
  }
  /* The card goes at once (2026-12-10, owner: "make the clicking to remove the card faster and more responsive"): a copy
     of it, which takes no clicks, fades and shrinks away over 100 ms from the same frame (as live). */
  function fadeRoomCard(el) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ghost = el.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.pointerEvents = 'none';
    el.after(ghost);
    ghost.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.96)' }], { duration: 100, easing: 'ease-in', fill: 'forwards' }).finished.then(() => ghost.remove(), () => ghost.remove());
  }
  /* A press on the card closes it at once (2026-12-10; it used to wait 450 ms for a possible second click); a second press
     within DOUBLE_CLICK still goes inside, like "Go inside", and is taken by nothing under it (as live). */
  let cardTap = null;
  let swallowClick = false;
  window.addEventListener('pointerdown', (event) => {
    swallowClick = false;
    if (cardTap && performance.now() - cardTap.at < DOUBLE_CLICK && card.el.hidden && mode === 'floor') {
      const t = cardTap.target;
      cardTap = null;
      swallowClick = true;
      event.stopImmediatePropagation();
      goInto(t);
      return;
    }
    cardTap = null;
    if (card.el.hidden || !card.el.contains(event.target) || event.target.closest('button')) return;
    const t = card.target;
    /* The second click of a double click on a room lands on its card, now open at once: still straight in. */
    if (t && pickedAgain(t)) {
      lastPick = null;
      closeRoomCard();
      swallowClick = true;
      goInto(t);
      return;
    }
    closeRoomCard();
    if (t) cardTap = { target: t, at: performance.now() };
  }, true);
  window.addEventListener('click', (event) => {
    if (!swallowClick) return;
    swallowClick = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  $('room-card-go').addEventListener('click', () => { const t = card.target; closeRoomCard(); if (t) goInto(t); });
  /* A click anywhere closes the card, not only on the card (2026-12-06, owner, as the live site); the ×, Esc and a click on the card do too. A click on the plan that closes the card does only that. */
  let cardClosedByPress = false;
  let cardClosedTarget = null;
  window.addEventListener('pointerdown', (event) => {
    cardClosedByPress = false;
    if (card.el.hidden || card.el.contains(event.target)) return;
    cardClosedTarget = card.target;
    closeRoomCard();
    cardClosedByPress = true;
  }, true);
  window.addEventListener('click', () => { setTimeout(() => { cardClosedByPress = false; }, 0); }, true);
  $('room-card-close').addEventListener('click', closeRoomCard);
  /* In: the room's stop, or its pictures where its stop is not made yet. */
  function goInto(entry) {
    if (entry.walkable) enterTour(entry.room.stop);
    else showPictures(entry.room);
  }

  /* ---------- Pictures: a stop's strip (bottom right) and the picture opened full screen ---------- */
  const strip = $('tour-views');
  const stillBox = $('tour-still');
  let stripList = [];
  let showing = -1;
  let inspecting = false;
  const fillStrip = (list) => {
    stripList = list;
    strip.replaceChildren(...list.map((item, i) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', title: 'See this view' });
      button.append(Object.assign(document.createElement('img'), { loading: 'lazy', src: item.file, alt: '' })); /* lazy: the new interface hides this strip, and its pictures were all fetched on every arrival, beside the rooms (2026-12-23) */
      button.addEventListener('click', () => (showing === i ? closeStill() : openStill(i)));
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      return button;
    }));
    strip.hidden = list.length < 1;
  };
  /* Gold sand (owner 12-11: "a golden sand animation when going into images from right to left, into and between images,
     with a sound effect"): the picture comes in from the right behind a wave of gold mist, over the room when
     a picture opens and over the last picture when moving between them, with the card whoosh. */
  const stillImage = $('tour-still-image');
  const stillUnder = Object.assign(document.createElement('img'), { className: 'tour-still-under', alt: '' });
  const sand = Object.assign(document.createElement('canvas'), { className: 'tour-still-sand' });
  stillImage.before(stillUnder);
  stillImage.after(sand);
  stillUnder.style.visibility = 'hidden';
  const SAND_MS = 850;
  let sandId = 0;
  /* Owner 12-11: "make it similar to the fog in the floor plan". The wave is the plan's gold mist (live3d.js roomSwirl: the
     same warped drifting noise, its deep-to-bright gold), drawn over the whole screen at half size. */
  let fog = null;
  const fogGl = () => {
    if (fog !== null) return fog;
    fog = false;
    const gl = sand.getContext('webgl', { premultipliedAlpha: true, alpha: true });
    if (!gl) return fog;
    const shader = (type, text) => { const sh = gl.createShader(type); gl.shaderSource(sh, text); gl.compileShader(sh); return sh; };
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 at; varying vec2 uv; void main() { uv = at * 0.5 + 0.5; gl_Position = vec4(at, 0.0, 1.0); }'));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `precision highp float;
      uniform float time; uniform float lead; uniform float tail; uniform float aspect; uniform float flip; varying vec2 uv;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return v; }
      void main() {
        float t = time;
        vec2 q = vec2(flip > 0.5 ? 1.0 - uv.x : uv.x, uv.y); /* back a picture: the same wave from the left */
        vec3 p = vec3(q.x * aspect * 2.6 + t * 1.1, q.y * 2.6, t * 0.35);
        vec3 warp = vec3(fbm(p + vec3(0.0, 0.0, t * 0.4)), fbm(p + vec3(5.2, 1.3, 2.1) - t * 0.3), 0.0);
        float d = fbm(p + 1.8 * warp);
        float billow = smoothstep(0.3, 0.75, d);
        float wisp = (fbm(vec3(q * vec2(aspect, 1.0) * 5.0, t * 0.9)) - 0.5) * 0.18;
        float x = q.x + wisp;
        float cover = smoothstep(lead - 0.12, lead + 0.06, x) * (1.0 - smoothstep(tail - 0.06, tail + 0.12, x));
        float density = clamp(0.84 + 0.3 * billow, 0.0, 0.97);
        vec3 deep = vec3(0.30, 0.19, 0.07);
        vec3 bright = vec3(0.93, 0.72, 0.42);
        vec3 colour = mix(deep, bright, clamp(0.25 + billow * 0.75, 0.0, 1.0));
        float a = cover * density;
        gl_FragColor = vec4(colour * a, a);
      }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return fog;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, 'at');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    fog = { gl, time: gl.getUniformLocation(prog, 'time'), lead: gl.getUniformLocation(prog, 'lead'), tail: gl.getUniformLocation(prog, 'tail'), aspect: gl.getUniformLocation(prog, 'aspect'), flip: gl.getUniformLocation(prog, 'flip') };
    return fog;
  };
  const sandDone = () => {
    if (fog) { fog.gl.clearColor(0, 0, 0, 0); fog.gl.clear(fog.gl.COLOR_BUFFER_BIT); }
    stillImage.style.clipPath = '';
    stillBox.style.background = '';
    stillUnder.style.visibility = 'hidden';
  };
  /* The gold mist rolls in from the right until it fills nearly the whole screen, then drifts off to the left, the new
     picture standing where it has passed. */
  const sandSweep = (opening, back = false) => {
    const id = ++sandId;
    const w = stillBox.clientWidth;
    const h = stillBox.clientHeight;
    sand.width = Math.max(2, Math.round(w / 2));
    sand.height = Math.max(2, Math.round(h / 2));
    const f = fogGl();
    if (!f) { sandDone(); return; }
    f.gl.viewport(0, 0, sand.width, sand.height);
    stillBox.style.background = opening ? 'transparent' : '';
    stillUnder.style.visibility = opening ? 'hidden' : 'visible';
    stillImage.style.clipPath = back ? `inset(0 ${w}px 0 0)` : `inset(0 0 0 ${w}px)`;
    const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const seed = Math.random() * 50;
    const start = performance.now();
    const step = (now) => {
      if (id !== sandId) return;
      const t = Math.min(1, (now - start) / SAND_MS);
      /* Owner 12-11: "dont cover the whole screen, do less a little": a band about 70% of the screen wide crossing it. */
      const mid = 1.48 - 2.96 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      const lead = mid - 0.35;
      const tail = mid + 0.35;
      const cut = Math.max(0, Math.min(w, (tail - 0.08) * w));
      stillImage.style.clipPath = back ? `inset(0 ${cut}px 0 0)` : `inset(0 0 0 ${cut}px)`;
      f.gl.uniform1f(f.time, seed + (now - start) / 1000);
      f.gl.uniform1f(f.lead, lead);
      f.gl.uniform1f(f.tail, tail);
      f.gl.uniform1f(f.aspect, w / h);
      f.gl.uniform1f(f.flip, back ? 1 : 0);
      f.gl.drawArrays(f.gl.TRIANGLE_STRIP, 0, 4);
      if (t < 1) requestAnimationFrame(step);
      else sandDone();
    };
    requestAnimationFrame(step);
  };
  let stillWait = null;
  /* by: -1 when stepping back a picture (owner 12-11: "reverse the animation when moving to the left image"). */
  function openStill(i, by) {
    const item = stripList[i];
    if (!item) return;
    const opening = stillBox.hidden;
    const back = !opening && (by !== undefined ? by < 0 : i < showing);
    if (!opening) stillUnder.src = stillImage.src;
    SiteNet.show(stillImage, item.file);
    if (stillWait) stillWait();
    stillWait = null;
    if (!stillImage.complete) { stillWait = SiteWait(); stillImage.addEventListener('load', stillWait, { once: true }); stillImage.addEventListener('error', stillWait, { once: true }); }
    $('tour-still-title').textContent = item.title || '';
    $('tour-still-title').hidden = !item.title;
    stillBox.hidden = false;
    sandSweep(opening, back);
    if (window.Sound) Sound.play('card');
    showing = i;
    strip.querySelectorAll('button').forEach((b, k) => b.classList.toggle('is-on', k === i));
  }
  function closeStill() {
    if (stillWait) stillWait();
    stillWait = null;
    sandId += 1;
    sandDone();
    stillBox.hidden = true;
    showing = -1;
    strip.querySelectorAll('button').forEach((b) => b.classList.remove('is-on'));
    if (inspecting) {
      inspecting = false;
      strip.hidden = true;
      app.classList.remove('inspecting');
    }
  }
  /* Escape closes the still first (money-tour.js). The left and right arrow keys step through the pictures, going round at
     either end; with none open, right opens the first and left the last (money-tour.js, 2026-12-04, owner: "the arrows
     should move me through the images not the panorama"). */
  window.addEventListener('keydown', (event) => {
    if (NEW_UI) return;
    if (event.key === 'Escape' && !stillBox.hidden) { event.stopImmediatePropagation(); closeStill(); return; }
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    if (event.altKey || event.ctrlKey || event.metaKey || (event.target.closest && event.target.closest('input, textarea, select, dialog'))) return;
    if (!stripList.length || (stillBox.hidden && strip.hidden)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const by = event.key === 'ArrowRight' ? 1 : -1;
    const from = stillBox.hidden || showing < 0 ? (by > 0 ? -1 : 0) : showing;
    openStill((from + by + stripList.length) % stripList.length, by);
  }, true);
  $('tour-still-back').addEventListener('click', closeStill);
  $('tour-still-image').addEventListener('click', closeStill);
  function showPictures(room) {
    const list = (photos[`${planFloor.level}|${room.name}`] || []).map((file) => ({ file, title: `${detailsOf(planFloor.level).name} · ${room.name}` }));
    if (!list.length) return;
    inspecting = true;
    app.classList.add('inspecting');
    fillStrip(list);
    openStill(0);
  }

  /* ---------- The walkthrough ---------- */
  const W = window.Walkthrough;
  const levelOfStop = (key) => { const f = plans.floors.find((item) => item.rooms.some((r) => r.stop === key)); return f ? f.level : null; };
  async function enterTour(key) { return enterTourAt(key, null); }
  async function enterTourAt(key, end) {
    if (busy) return;
    busy = true;
    syncOrbitButton();
    const fromOrbit = mode === 'building';
    window.Sound && Sound.play('enter');
    await fadeThrough(async () => {
      setHover(null);
      closeRoomCard();
      closeStill();
      clearPlan();
      setPlanFill(null, 0);
      planFloor = null;
      setMode('show');
      if (fromOrbit) entered = null;
      await W.enter(key, end);
    });
    busy = false;
    syncOrbitButton();
  }
  function leaveTour() {
    if (mode !== 'show') return;
    W.leave();
    points.hide();
    strip.hidden = true;
    closeStill();
  }
  window.addEventListener('walk-stop', (event) => {
    const stop = tour && tour.rooms[event.detail];
    fillStrip((stop && stop.pictures) || []);
    points.show((stop && stop.points) || []);
  });
  W.onDraw = (moving) => points.place(moving);
  /* Leave the tour (in the street): back to the house view, with the live veil. */
  W.onLeave = async () => {
    if (busy || mode !== 'show') return;
    busy = true;
    window.Sound && Sound.play('leave');
    await fadeThrough(async () => {
      leaveTour();
      backAtHouse();
    });
    busy = false;
    syncOrbitButton();
  };

  /* The stop's detail dots (tour-points.js). */
  const points = (() => {
    const layer = $('hud-points');
    const svg = $('hud-line');
    const line = $('hud-polyline');
    const box = $('hud-box');
    let dots = [];
    let open = null;
    let closing = 0;
    let reveal = 0;
    const LINE_MS = 180;
    const shut = () => {
      open = null;
      clearTimeout(reveal);
      box.hidden = true;
      box.classList.remove('is-in');
      svg.classList.remove('on');
      line.style.transition = 'none';
      line.style.strokeDasharray = '';
      line.style.strokeDashoffset = '';
      dots.forEach((dot) => dot.el.classList.remove('is-open'));
    };
    const place = (moving = false) => {
      if (layer.hidden) return;
      /* No dot near or over a button (tour-points.js, 2026-11-19, owner: "don't add a dot near or over a button"): the
         ways' labels, the bottom row, the picture strip and the walkthrough button, 28 px round each, and the doorways. */
      const stageRect = stageBox();
      const CLEAR = 28;
      const near = [...document.querySelectorAll('.tour-door:not([hidden]), .tour-doors-bottom > *, .tour-views:not([hidden]), .start-walk:not([hidden])')]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0)
        .map((r) => ({ left: r.left - stageRect.left - CLEAR, right: r.right - stageRect.left + CLEAR, top: r.top - stageRect.top - CLEAR, bottom: r.bottom - stageRect.top + CLEAR }));
      const onButton = (x, y) => near.some((r) => x > r.left && x < r.right && y > r.top && y < r.bottom) || !!W.wayAt(x, y);
      dots.forEach((dot) => {
        const at = !moving && W.toScreen({ yaw: dot.point.yaw, pitch: dot.point.pitch });
        const shown = !!at && Math.abs(at.x) < 0.94 && Math.abs(at.y) < 0.9 && !onButton(at.left, at.top);
        dot.el.hidden = !shown;
        if (shown) { dot.x = at.left; dot.y = at.top; dot.el.style.transform = `translate(${dot.x}px, ${dot.y}px)`; }
        if (!shown && open === dot) shut();
      });
      if (!open) return;
      const rect = stageBox();
      const width = box.offsetWidth;
      const height = box.offsetHeight;
      const reach = 64;
      const right = open.x + reach + width < rect.width - 16;
      const up = open.y - reach - height > 64;
      const cornerX = right ? open.x + reach : open.x - reach;
      const cornerY = up ? open.y - reach : open.y + reach;
      box.style.transform = `translate(${right ? cornerX : cornerX - width}px, ${up ? cornerY - height : cornerY}px)`;
      box.classList.toggle('at-bottom-right', up && !right);
      box.classList.toggle('at-top-left', !up && right);
      box.classList.toggle('at-top-right', !up && !right);
      const elbowX = open.x + (cornerX - open.x) * 0.55;
      line.setAttribute('points', `${open.x},${open.y} ${elbowX},${cornerY} ${cornerX},${cornerY}`);
      svg.classList.add('on');
    };
    const openDot = (dot) => {
      clearTimeout(closing);
      if (open === dot) return;
      shut();
      open = dot;
      dot.el.classList.add('is-open');
      svg.classList.toggle('is-room', dot.point.room);
      box.classList.toggle('is-room', dot.point.room);
      $('hud-title').textContent = dot.point.title;
      $('hud-text').textContent = dot.point.text;
      box.hidden = false;
      place();
      const length = line.getTotalLength();
      line.style.transition = 'none';
      line.style.strokeDasharray = `${length}`;
      line.style.strokeDashoffset = `${length}`;
      line.getBoundingClientRect();
      line.style.transition = `stroke-dashoffset ${LINE_MS}ms cubic-bezier(0.3, 0.7, 0.3, 1)`;
      line.style.strokeDashoffset = '0';
      reveal = setTimeout(() => {
        if (open !== dot) return;
        line.style.transition = 'none';
        line.style.strokeDasharray = '';
        line.style.strokeDashoffset = '';
        box.classList.add('is-in');
      }, LINE_MS - 30);
    };
    const leave = () => { clearTimeout(closing); closing = setTimeout(shut, 450); };
    box.addEventListener('pointerenter', () => clearTimeout(closing));
    box.addEventListener('pointerleave', leave);
    return {
      show(list) {
        shut();
        dots.forEach((dot) => dot.el.remove());
        dots = list.map((point) => {
          const el = Object.assign(document.createElement('button'), { type: 'button', className: `hud-dot${point.room ? ' is-room' : ''}` });
          el.setAttribute('aria-label', point.title);
          const dot = { el, point, x: 0, y: 0 };
          el.addEventListener('pointerenter', () => openDot(dot));
          el.addEventListener('pointerleave', leave);
          el.addEventListener('focus', () => openDot(dot));
          el.addEventListener('blur', leave);
          el.addEventListener('click', () => (open === dot ? shut() : openDot(dot)));
          el.addEventListener('pointerdown', (event) => event.stopPropagation());
          layer.append(el);
          return dot;
        });
        layer.hidden = !dots.length;
        place();
      },
      hide() { shut(); layer.hidden = true; },
      place,
    };
  })();

  /* ---------- The Orbit button and Whole house view (tour.js goToOrbit): from a stop, its plan first (a fade), a brief
     hold, then the flight out; from a plan, the flight out at the button's quicker pace ---------- */
  /* The floor film, floor switch or quick turn under way brought to its end at once (Next pressed during it, 2026-12-22);
     false if none is under way. */
  const finishMove = () => {
    if (gliding) { gliding.ms = 1; return true; }
    if (flightByHand) { flightCut = flightToken; flightByHand.since = -1e6; return true; }
    const film = [flightVideo, ...switchVideos.values()].find((el) => !el.paused && !el.ended && el.duration);
    if (!film || !busy) return false;
    if (film === flightVideo) flightCut = flightToken;
    film.currentTime = film.duration;
    return true;
  };
  async function goToOrbit() {
    if (busy || mode === 'building') return;
    if (mode === 'show') {
      const level = levelOfStop(W.room);
      if (level === null || W.busy) return;
      await planFromStop(level);
      await wait(250);
    }
    if (mode === 'floor') await exitFloor(1 / ORBIT_HURRY);
  }
  $('to-orbit').addEventListener('click', goToOrbit);
  $('nav-orbit').addEventListener('click', goToOrbit);
  $('start-walk').addEventListener('click', () => { if (tour) enterTour(tour.start); });

  /* The floors' films this screen plays (2026-12-23, owner: "do not load the films that are needed on desktop on the phone
     version"): an upright phone has its own upright films, so the wide ones are left out there. */
  const filmsHere = () => [...new Set(Object.values((flights && flights.levels) || {}).flat()
    .flatMap((item) => [inFilm(item), outFilm(item), useTall() && item.outTall ? item.outFastTall : item.outFast]).filter(Boolean))];
  /* The films, plans and memory work the new interface starts once the visitor is in front of the house. */
  let restKept = false;
  /* A phone turned and left that way: the films for the way it is held now (those already here are not fetched again). */
  let turnTimer = 0;
  addEventListener('resize', () => {
    if (!restKept || !(window.SiteTouch && SiteTouch.small)) return;
    clearTimeout(turnTimer);
    turnTimer = setTimeout(() => keepFilms(filmsHere()), 1500);
  });
  const keepRest = () => {
    if (restKept || fromFile || !flights) return;
    restKept = true;
    /* The floor switches are not fetched here as well (PERFORMANCE PHASE 01: they were downloaded twice); their own
       players (readySwitches) load them once. */
    afterHouse()
      .then(() => { readySwitches(); return keepFilms(filmsHere()); })
      .then(() => (window.Walkthrough && Walkthrough.keepAll ? Walkthrough.keepAll() : null))
      .catch(() => {});
  };
  /* What the guided tour (guide.js, 2026-12-11) and the new interface (ui.js, 2026-12-17) drive. */
  window.SiteGuideHooks = {
    enterFloor,
    exitFloor,
    switchFloor,
    get hoverLevel() { return hoverLevel; },
    /* Pinch to leave (2026-12-17, owner: "give an indication that if i keep pinching it will leave the house, just like
       Instagram's pull to refresh ... use the first bit of the animation out of the house"): k 0..1 shows the way-out
       film's first moments, still, following the fingers; leave(k) carries the film on from there. */
    peekOut(k) {
      if (mode !== 'floor' || busy || !planFloor) return;
      const level = planFloor.level;
      const list = flightsOf(level);
      const item = entered && entered.level === level ? entered.k : list.find((x) => x.start === 0) || list[0];
      if (!item || !item.out) return;
      if (!(k > 0.001)) { if (!flightBox.hidden && !flightRunning()) { flightBox.hidden = true; flightBox.style.opacity = ''; } return; }
      loadFlight(outFilm(item)).then((ok) => {
        if (!ok || mode !== 'floor' || busy) return;
        const fps = flights.fps || 60;
        const time = k * peekSeconds(outFilm(item));
        flightVideo.pause();
        if (Math.abs(flightVideo.currentTime - time) > 0.004) flightVideo.currentTime = time;
        const t = smoother(clamp((time * fps) / Math.max(1, isTall(flightVideo.dataset.src) ? tallMoveFrames(item) : item.outFrames - 60), 0, 1));
        placeFlight(isTall(flightVideo.dataset.src) ? mix(tallPlanPlace(), tallOrbitPlace(), t) : mix(framed(planPlace(), item.planFrame), outLanding(item), t));
        flightBox.style.opacity = '1';
        flightBox.hidden = false;
      });
    },
    leaveFrom(k) { return exitFloor(1, clamp(k, 0, 1), true); },
    enterTour: (key, end) => enterTourAt(key, end),
    planFromStop,
    finishMove,
    goToOrbit,
    openStill,
    closeStill,
    unlockFilms,
    get orbitTime() { return viewTime(); },
    keepRest,
    opening: {
      toFacade: openingToFacade,
      rise: openingRise,
      skip: openingSkip,
      get held() { return opening.held; },
      get rising() { return opening.rising; },
      get done() { return opening.done; },
      get progress() { return opening.progress || 0; },
      pause(on) { if (opening.rising) { if (on) flightVideo.pause(); else flightVideo.play().catch(() => {}); } },
    },
    /* The plan inside the interface's card: { box: {x, y, w, h, r}, bounds, zoom, panX, panY, mix } or null. */
    setPlanView(v) {
      planView = v;
      if (!v) { shapes.style.clipPath = ''; flightBox.style.clipPath = ''; if (live && live.canvas) live.canvas.style.clipPath = ''; }
      if (mode === 'floor' && planFloor) { drawPlan(); showMist(); }
    },
    /* The card's pointer (ui.js): lights the room under it with its mist; returns its stop (null off a room). */
    hoverPlanAt(cx, cy) {
      if (mode !== 'floor' || !planFloor) return null;
      const entry = cx == null ? null : roomAtPoint(cx, cy);
      if (entry !== hoverRoom) setHoverRoom(entry);
      return entry && entry.walkable ? entry.room.stop : null;
    },
    /* A room lit by name (ui.js: a pressed room's dot on touch screens), or none. */
    hoverPlanRoom(name) {
      if (mode !== 'floor' || !planFloor) return;
      const entry = name ? planRooms.find((item) => item.room.name === name) || null : null;
      if (entry !== hoverRoom) setHoverRoom(entry);
    },
    get planView() { return planView; },
    /* Plan picture (0..1) to the stage and back, through the plan as it is placed now. */
    planToStage: (p) => toStage(p),
    stageToPlan: (p) => fromStage(p),
    /* The plan's place now: { x, y, w, h, rot } on the stage (rot about the picture's centre). */
    planPlaceNow: () => planPlace(),
    planImageSize: () => (plans ? { w: plans.width, h: plans.height } : { w: 1600, h: 900 }),
    get plans() { return plans; },
    get tour() { return tour; },
    levelOfStop: (key) => levelOfStop(key),
    get mode() { return mode; },
    get busy() { return busy; },
    get planLevel() { return planFloor ? planFloor.level : null; },
    get pictureCount() { return stripList.length; },
    lightRooms(names) { guideLit = names || []; paintRooms(); },
    /* The floors the guide names over the orbit ("two floors and a roof annex"), lit as a pointed-at floor, no tip or click. */
    lightFloors(levels) { if (hoverLevel !== null) return; glowTargets.fill(0); (levels || []).forEach((level) => { glowTargets[level] = 1; }); },
    /* Where a floor's front corner is on screen (the hover tip's dot), for the guide's floor names; null off the orbit. */
    floorSpot(level) {
      if (!orbit || mode !== 'building' || busy) return null;
      let spot = liveOk ? live.tipOf(level, viewTime()) : null;
      if (!spot && orbit.tips && orbit.tips.length) { const n = orbit.tips.length; const sample = orbit.tips[Math.round((viewTime() / duration()) * n) % n]; spot = sample && sample[level]; }
      if (!spot) return null;
      const at = orbitPlace();
      const box = stageBox();
      return { x: box.left + at.x + spot[0] * at.w, y: box.top + at.y + spot[1] * at.h };
    },
  };

  /* ---------- Wheel and keys (tour.js step; owner: wheel up steps in, down steps out, everywhere) ---------- */
  const step = (direction) => {
    if (busy) return;
    if (mode === 'building') {
      if (direction > 0) enterFloor(hoverLevel ?? 0);
    } else if (mode === 'floor') {
      if (direction < 0) { exitFloor(); return; }
      const entry = hoverRoom || pickedRoom || planRooms.find((r) => r.walkable) || planRooms[0];
      if (!entry) return;
      lastPick = null;
      closeRoomCard();
      goInto(entry);
    } else if (mode === 'show' && direction < 0 && !W.busy) {
      const level = levelOfStop(W.room);
      if (level !== null) planFromStop(level);
    }
  };
  let wheelTotal = 0;
  let wheelUntil = 0;
  window.addEventListener('wheel', (event) => {
    if (NEW_UI) return;
    if (event.target.closest && event.target.closest('.room-panel')) return;
    const scroller = event.target.closest && event.target.closest('.unit, dialog');
    if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) return;
    if (!stillBox.hidden) return;
    const now = performance.now();
    if (busy || now < wheelUntil) { wheelTotal = 0; return; }
    wheelTotal += event.deltaY;
    if (Math.abs(wheelTotal) < 36) return;
    const direction = wheelTotal < 0 ? 1 : -1;
    wheelTotal = 0;
    wheelUntil = now + 950;
    step(direction);
  }, { passive: true });
  window.addEventListener('keydown', (event) => {
    if (NEW_UI) return;
    if (event.target.closest && event.target.closest('input, textarea, select, dialog')) return;
    if (event.key === 'Escape') {
      if (!stillBox.hidden) closeStill();
      else if (!card.el.hidden) closeRoomCard();
      else if (!$('answers-panel').hidden) closeAnswers();
      else step(-1);
      return;
    }
    if (mode === 'show') return;
    if (event.key === 'ArrowDown' || event.key === 'PageDown') step(1);
    if (event.key === 'ArrowUp' || event.key === 'PageUp') step(-1);
  });
  const onResize = () => {
    sizeView();
    placeHouse();
    if (mode === 'building') { drawGlow(); placeTip(); } else { drawPlan(); if (mode === 'floor' && liveOk && !NEW_UI) { live.showPlan(planFloor.level, planPlace()); mistWanted = true; } else if (NEW_UI) showMist(); }
    if (opening.held || opening.rising) placeOpening();
  };
  window.addEventListener('resize', onResize);
  /* Phones (2026-12-15, owner's iPhone screenshots: the orbit film filled only the bottom-left of the screen while the
     floor names sat in the right place): a phone browser can change the page's size (its bars sliding, a turn) with no
     resize event, so the stage's size is checked every frame and everything placed again when it changes. */
  /* PERFORMANCE PHASE 01: watched by a ResizeObserver (and the phone's visual viewport) instead of reading the stage's
     box every frame, which forced a layout each frame whenever something had changed on the page. */
  let placedFor = '';
  const keepPlaced = () => {
    const box = stageBox();
    const size = `${Math.round(box.width)}x${Math.round(box.height)}`;
    if (size !== placedFor) {
      const first = !placedFor;
      placedFor = size;
      if (!first) onResize();
    }
  };
  let placeQueued = false;
  const queuePlaced = () => { if (placeQueued) return; placeQueued = true; requestAnimationFrame(() => { placeQueued = false; keepPlaced(); }); };
  if (window.ResizeObserver) new ResizeObserver(queuePlaced).observe(stage);
  else window.addEventListener('resize', queuePlaced);
  if (window.visualViewport) visualViewport.addEventListener('resize', queuePlaced);
  window.addEventListener('orientationchange', queuePlaced);
  queuePlaced();

  /* The live site's ring cursor: it grows over a floor, a room or a button. */
  if (!NEW_UI && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    window.addEventListener('pointermove', (event) => {
      cursor.hidden = false;
      cursor.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
      cursor.classList.toggle('hot', hoverLevel !== null || hoverRoom !== null || !!(event.target.closest && event.target.closest('button')) || !!document.querySelector('#tour:not([hidden]) .tour-way.is-hot'));
    });
  }

  /* ---------- Questions (answers.js) ---------- */
  const answersPanel = $('answers-panel');
  function closeAnswers() {
    answersPanel.hidden = true;
    $('nav-answers').setAttribute('aria-expanded', 'false');
    app.classList.remove('guide-open');
  }
  function openAnswers() {
    answersPanel.hidden = false;
    answersPanel.scrollTop = 0;
    $('nav-answers').setAttribute('aria-expanded', 'true');
    app.classList.add('guide-open');
  }
  $('answers-list').replaceChildren(...ANSWERS.map(({ topic, items }, index) => {
    const answered = items.filter((item) => item.a).length;
    const block = Object.assign(document.createElement('details'), { className: 'answer-topic', open: index === 0 });
    const summary = document.createElement('summary');
    summary.append(Object.assign(document.createElement('b'), { textContent: topic }), Object.assign(document.createElement('small'), { textContent: `${answered} of ${items.length} answered` }));
    const list = document.createElement('dl');
    items.forEach(({ q, a }) => {
      const answer = Object.assign(document.createElement('dd'), { textContent: a || 'Not confirmed yet. Ask the office.' });
      answer.classList.toggle('unanswered', !a);
      list.append(Object.assign(document.createElement('dt'), { textContent: q }), answer);
    });
    block.append(summary, list);
    return block;
  }));
  $('nav-answers').addEventListener('click', () => (answersPanel.hidden ? openAnswers() : closeAnswers()));
  $('answers-close').addEventListener('click', closeAnswers);

  /* ---------- Book a visit (visit.js): reported as received only once this site's server has saved it ---------- */
  const visitForm = $('visit-form');
  const visitResult = $('visit-result');
  const visitCopy = $('visit-copy');
  const VISITS_SAVED = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const bookVisit = () => $('visit').showModal();
  if (!VISITS_SAVED) ['open-tour', 'answers-ask'].forEach((id) => { $(id).hidden = true; });
  $('open-tour').addEventListener('click', bookVisit);
  $('answers-ask').addEventListener('click', bookVisit);
  $('visit-close').addEventListener('click', () => $('visit').close());
  $('visit').addEventListener('close', () => { visitForm.hidden = false; visitResult.hidden = true; });
  visitForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const visit = { name: visitForm.elements.name.value.trim(), phone: visitForm.elements.phone.value.trim(), homes: [SITE.name], at: new Date().toISOString() };
    const send = $('visit-send');
    send.disabled = true;
    send.textContent = 'Sending…';
    let saved = false;
    try {
      const response = await fetch('/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(visit) });
      saved = response.ok;
    } catch { saved = false; }
    send.disabled = false;
    send.textContent = 'Request my visit';
    $('visit-message').textContent = saved ? 'We have your request. The office will call you to confirm your visit.' : 'Your request was not sent. Copy your details and send them to the office.';
    $('visit-summary').textContent = `Name: ${visit.name}\nPhone: ${visit.phone}`;
    visitCopy.hidden = saved;
    visitCopy.textContent = 'Copy my details';
    visitForm.hidden = true;
    visitResult.hidden = false;
    visitResult.focus();
    if (saved) visitForm.reset();
  });
  visitCopy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('visit-summary').textContent); visitCopy.textContent = 'Copied'; }
    catch { getSelection().selectAllChildren($('visit-summary')); }
  });

  /* ---------- Start: the opening film, then the live site's model for the lit floors, with the loading bar showing how much
     of it is in ---------- */
  /* A film too big for the web host (GitHub Pages takes files up to 100 MB) goes up in pieces: <film>.parts holds how
     many, <film>.part1, .part2 ... are its bytes in order. When the whole film is not there, the pieces are fetched
     together and joined back into the same film. */
  /* The opening film, the first big file, is what the line is judged by before anything else is known: if after its first
     moments the rest of it would take longer than OPENING_WAIT, it is left for its light copy (SiteNet). */
  const OPENING_WAIT = 8000;
  const OPENING_LOOK = 1200;
  /* the 720 copy is taken only if it is in within this long, else the 480 one */
  const OPENING_WAIT_720 = 5000;
  /* The full film's first moments come in small pieces, each asked for once the last is in (2026-12-24): a whole film
     stopped halfway went on filling a slow, far line for seconds with what the host had already sent, and the light copy
     waited behind it. Each piece is about LOOK_PIECE_MS of the line; the rest follows in one go once the line is judged. */
  const LOOK_PIECE_MS = 500;
  const LOOK_PIECE = [128 * 1024, 4 * 1024 * 1024];
  const fetchOpening = async (url, onBytes) => {
    const [light, middle] = SiteNet.copies(url);
    for (;;) {
      const from = SiteNet.film(url);
      const cut = new AbortController();
      const judged = from === light || (from !== url && from === middle) || SiteNet.choice !== 'auto';
      /* another quality chosen on the loading page meanwhile */
      const again = () => { if (SiteNet.choice !== 'auto' && SiteNet.film(url) !== from) cut.abort(); };
      window.addEventListener('site-quality', again);
      try {
        const got = judged ? await fetchWhole(from, onBytes, cut.signal) : await fetchLooking(from, onBytes, cut.signal, (left, total, perMs) => {
          if (left / perMs <= OPENING_WAIT) return true;
          /* under the rate the full film needs, so never judged as a fast line */
          const small = middle !== light && (total * 0.42) / perMs < OPENING_WAIT_720;
          SiteNet.judge(Math.min((perMs * 8) / 1000, small ? 6.9 : 2.4));
          return false;
        });
        if (!got) continue;
        filmFrom.set(url, from);
        return got;
      } catch (error) {
        if (!cut.signal.aborted) throw error;
      } finally { window.removeEventListener('site-quality', again); }
    }
  };
  /* The film in pieces until OPENING_LOOK has passed, then the rest; null if goOn(bytes left, bytes in all, bytes per ms)
     says no. A host that keeps the film in parts (fetchWhole) gives it whole. */
  const fetchLooking = async (url, onBytes, signal, goOn) => {
    const pieces = [];
    let have = 0;
    let total = 0;
    let began = 0;
    let looked = false;
    let size = LOOK_PIECE[0];
    do {
      const response = await fetch(url, { signal, headers: { Range: `bytes=${have}-${looked ? '' : have + size - 1}` } });
      if (!response.ok) return fetchWhole(url, onBytes, signal);
      const whole = response.status !== 206;
      total = Number(whole ? response.headers.get('Content-Length') : (response.headers.get('Content-Range') || '').split('/')[1]) || 0;
      if (whole) { pieces.length = 0; have = 0; }
      const from = performance.now();
      const before = have;
      began = began || from;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        pieces.push(value);
        have += value.length;
        onBytes(have, total);
        /* no pieces to be had: judged while it comes, as it was before */
        const ms = performance.now() - from;
        if (whole && !looked && total && ms > OPENING_LOOK) {
          looked = true;
          if (!goOn(total - have, total, have / ms)) { reader.cancel().catch(() => {}); return null; }
        }
      }
      if (whole) break;
      if (have === before) throw new Error(`${url}: an empty piece`);
      const now = performance.now();
      const perMs = (have - before) / Math.max(1, now - from);
      size = Math.round(Math.min(LOOK_PIECE[1], Math.max(LOOK_PIECE[0], perMs * LOOK_PIECE_MS)));
      if (!looked && have < total && now - began > OPENING_LOOK) {
        looked = true;
        if (!goOn(total - have, total, perMs)) return null;
      }
    } while (have < total);
    return URL.createObjectURL(new Blob(pieces, { type: 'video/mp4' }));
  };
  const fetchWhole = async (url, onBytes, signal) => {
    let responses = [await fetch(url, { signal })];
    if (!responses[0].ok) {
      const count = await fetch(`${url}.parts`).then((r) => (r.ok ? r.text() : '0')).then((t) => parseInt(t, 10) || 0);
      if (!count) throw new Error(`${url}: ${responses[0].status}`);
      responses = await Promise.all(Array.from({ length: count }, (_, i) => fetch(`${url}.part${i + 1}`)));
      if (responses.some((r) => !r.ok)) throw new Error(`${url}: a piece is missing`);
    }
    const total = responses.reduce((s, r) => s + (Number(r.headers.get('Content-Length')) || 0), 0);
    const pieces = responses.map(() => []);
    let got = 0;
    await Promise.all(responses.map(async (response, i) => {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        pieces[i].push(value);
        got += value.length;
        onBytes(got, total);
      }
    }));
    return URL.createObjectURL(new Blob(pieces.flat(), { type: 'video/mp4' }));
  };
  (async () => {
    try {
      [orbit, plans, photos, tour, flights] = await Promise.all([loadData('orbit'), loadData('plans'), loadData('photos'), W.ready, loadData('flights')]);
      photos = photos || {};
      frameBox.after(planFill);
      setPlanFill(null, 0);
      sizeView();
      placeHouse();
      wasTall = tallScreen();
      /* PERFORMANCE PHASE 01 (owner 12-19, "Follow the new brief": Start waits only for what the first view needs): the
         start screen's bar is the opening film, then the house's pictures (2026-12-23: no longer the 3D model). */
      /* What is coming in now, in words on the loading page (ui.js TEXT) */
      const tellStage = (stage) => { window.SiteLoadStage = stage; window.dispatchEvent(new CustomEvent('site-load', { detail: window.SiteLoadProgress })); };
      const tellOpening = (got, total) => {
        if (!total) return;
        window.SiteLoadProgress = Math.max(window.SiteLoadProgress || 0, Math.min(1, got / total) * 0.95); /* never back, if the light copy takes over */
        window.dispatchEvent(new CustomEvent('site-load', { detail: window.SiteLoadProgress }));
      };
      /* Phones on a slow connection (2026-12-15, owner: "reduce the loading time so that i can test it on a phone with a
         bad connection"): a phone gets light copies made for its screen: every flight at 854 x 480 in flights/phone/ (6 MB
         instead of 31 MB); the films' frames and timing are the same. */
      if (window.SiteTouch && SiteTouch.small) {
        if (flights) flights = JSON.parse(JSON.stringify(flights).replace(/"flights\/(?!phone\/)/g, '"flights/phone/'));
      }
      /* The opening film first, alone on the connection (owner 12-17: "there should be no change to how fast the site
         loads"): the 3D model only starts once it is in. */
      if (flights && flights.opening && flights.opening.tall && tallScreen()) Object.assign(flights.opening, { file: flights.opening.tall, frames: flights.opening.tallFrames, upright: true });
      const openingFile = flights && flights.opening && flights.opening.file;
      if (openingFile) {
        tellStage('loadFilm');
        const url = await fetchOpening(openingFile, tellOpening).catch(() => null);
        if (url) filmUrls.set(openingFile, url);
        await loadFlight(openingFile);
      }
      /* The house's own pictures are part of the first view: Start waits for the whole of them. */
      const stills = Promise.all([pictureIn(houseStill, window.SiteTouch && SiteTouch.small ? 'ui/house-phone.jpg' : 'ui/house.jpg'), tallScreen() ? loadTallRest() : null]);
      tellStage('loadStill');
      window.SiteFirstView = stills;
      /* The model for the floor lights: small, and asked for once Start can be pressed. */
      const viewUp = new Promise((done) => { if (window.SiteViewUp) done(); else window.addEventListener('site-view', done, { once: true }); });
      const model = viewUp.then(() => window.Live3DReady || Promise.resolve(window.Live3D || null)).then((got) => {
        live = got;
        if (!live) return;
        view.after(live.bandCanvas);
        view.after(live.canvas);
        return live.load().then(() => { liveOk = live.ok(); }).catch(() => { liveOk = false; });
      }).catch(() => { liveOk = false; });
      /* The floors' outlines ready on their own, for the floor lights at the rest view (not tied to the orbit film). */
      window.SiteLiveReady = model.then(async () => { if (liveOk) await live.prepare(); }).catch(() => { liveOk = false; }).then(() => stills);
      /* The floor tip laid out once with each floor's words, unseen: its first layout (the fonts' letters) took a second on
         this laptop, stopping the film the first time a floor was pointed at. */
      tip.style.visibility = 'hidden';
      tip.hidden = false;
      Object.keys(SITE.floors).forEach((level) => {
        const d = detailsOf(level);
        $('tip-number').textContent = d.number;
        $('tip-name').textContent = d.name;
        $('tip-meta').textContent = `${d.beds} bed · ${d.baths} bath · ${d.area} m²`;
        $('tip-status').textContent = d.status;
        void tip.offsetWidth;
      });
      tip.hidden = true;
      tip.style.visibility = '';
      /* The room card shown once, all but invisible, under the loading screen (2026-12-10, smoothness): the first card
         opened on a plan stopped the page for 350-550 ms (its glass, words and glow put together the first time); after
         that it opens in a frame. */
      {
        const el = card.el;
        Object.assign(el.style, { opacity: '0.01', pointerEvents: 'none', left: '0px', top: '0px', width: '420px' });
        $('room-card-tag').textContent = detailsOf(1).name || 'First floor';
        $('room-card-name').textContent = 'Family Living';
        $('room-card-size').textContent = 'About 5.0 × 4.0 m · 20 m²';
        $('room-card-note').textContent = 'A bright room with a view over the courtyard.';
        $('room-card-finish').replaceChildren(...['Floor', 'Porcelain', 'Walls', 'Paint'].map((text, i) => Object.assign(document.createElement(i % 2 ? 'dd' : 'dt'), { textContent: text })));
        el.hidden = false;
        void el.offsetHeight;
        await frame();
        await frame();
        el.hidden = true;
        Object.assign(el.style, { opacity: '', pointerEvents: '' });
      }
      setMode('building');
      requestAnimationFrame(loop);
      /* The new interface leads from here (ui.js): it plays the descent, the 360° tour and the rest through
         window.SiteGuideHooks. The old loading screen and its Play button are gone. */
      $('loading').hidden = true;
      window.SiteReady = true;
      window.dispatchEvent(new CustomEvent('site-ready'));
      /* The plans: the ground floor's at Start, the others once the house is in. */
      started.then(() => planImage(plans.floors.find((f) => f.level === 0))).then(afterHouse).then(() => { plans.floors.forEach(planImage); SiteNet.sharpen(houseStill); if (tallRestImg) SiteNet.sharpen(tallRestImg); });
      const startHouse = async () => {
        let made = null;
        let drawn = false;
        let gone = false;
        /* read in the same turn the frame is drawn in, while the canvas still holds it */
        const probe = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true });
        const housePainted = (canvas) => {
          probe.clearRect(0, 0, 8, 8);
          probe.drawImage(canvas, 0, 0, 8, 8);
          return probe.getImageData(4, 4, 1, 1).data[3] > 200;
        };
        const lost = (why) => {
          console.warn('[house] the 3D house stopped, the still picture instead:', why);
          gone = true;
          tellHouse(null);
          if (!made || splat !== made) return;
          splat = null;
          turn.on = false;
          window.SiteOrbitLive = false;
          made.dispose();
          if (mode === 'building' && tallScreen()) toTallRest(0);
        };
        try {
          const small = !!(window.SiteTouch && SiteTouch.small);
          const [pc, mod, camera, splatData] = await houseFiles();
          /* Drawn at the screen's own resolution, only the part inside the stage; smaller while it moves if the measured
             frame times call for it, down to minScale, and full size again on the first still frame. */
          made = mod.createSplatOrbit({
            pc,
            container: frameBox,
            camera,
            splatUrl: 'splat/orbit.sog',
            splatData,
            clip: () => stageBox(),
            maxPixels: housePixels(),
            motionScale: small ? 0.7 : 1,
            minScale: small ? 0.35 : 0.5,
            adaptive: true,
            slowMs: small ? 40 : 22,
            fastMs: small ? 20 : 18,
            onPresent: (at) => { if (splat === made) onHouseFrame(at); else if (!drawn) drawn = housePainted(made.canvas); },
            onError: lost,
          });
          const layers = [...frameBox.querySelectorAll('canvas')];
          layers.forEach((el) => { el.style.opacity = '0'; });
          if (!(await made.initialize())) { tellHouse(null); made.dispose(); return; }
          await window.SiteLiveReady;
          /* Brought in, unseen, at the house and not under a film, and shown only once the house itself is in its picture:
             its first frames hold the sky alone. */
          made.activate();
          let looks = 0;
          while (!drawn) {
            if (gone) { made.dispose(); return; }
            if (houseResting || (busy && openingOver)) made.suspend();
            else {
              /* a browser that hides what a canvas holds would keep it waiting for ever: shown anyway after some 10 s of drawing */
              if ((looks += 1) > 100) break;
              made.setProgress((tallRestOn ? tallRestTime() : restTime()) / duration());
              made.resume();
            }
            await wait(100);
          }
          splat = made;
          splat.setMaxPixels(housePixels());
          if (houseResting) splat.suspend();
          await holdAt(tallRestOn ? tallRestTime() : restTime());
          resumeAt = performance.now() + RESUME_MS;
          layers.forEach((el) => { el.style.opacity = ''; el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' }); });
          window.SiteOrbitLive = true;
          tellHouse(1);
          window.dispatchEvent(new CustomEvent('site-orbit-live'));
          sharpenHouse();
        } catch (error) {
          console.warn('[house] the 3D house could not be shown, the still picture instead:', error);
          tellHouse(null);
          if (made) { if (splat === made) splat = null; made.dispose(); }
        }
      };
      const house = () => fetchFloors()[0].then(startHouse);
      /* Asked for again from the message that it did not come (ui.js). */
      window.addEventListener('site-house-again', () => {
        if (splat || window.SiteHouseProgress !== null) return;
        houseJob = null;
        houseTries += 1;
        tellHouse(0);
        startHouse();
      });
      if (window.SiteStarted) house(); else window.addEventListener('site-start', house, { once: true });
    } catch (error) {
      $('loading').querySelector('p').textContent = `Could not start: ${error.message}`;
    }
  })();
})();
