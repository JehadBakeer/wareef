/* Wareef A28 — Gaussian splat exterior orbit renderer (PlayCanvas engine, WebGL2).
   One fixed path: the approved orbit camera of live3d.js orbitCamera(t) (CENTRE, HERO, reach 44 m, rise 10.5 m, vertical
   fov 30 deg, 16:9, the centring slide setViewOffset from the 72-entry centre table). Progress p in [0,1) wraps: p = film
   frame / 3240 = film time / 54 s, increasing = the film's own direction. No free camera.
   Interface (same as app.js window.SiteOrbitRenderer): initialize, activate, setProgress, progress, play, resize, suspend,
   resume, dispose. Renders only on demand (a progress change, a play rate, a pending splat sort, a resize). */

const TAU = Math.PI * 2;

/* The orbit camera, exactly as live3d.js / work/render-tools/scene.js: position, lookAt(CENTRE) with +Y up, and the view
   offset (film pixels, 1600 x 900) interpolated from the centre table by the turn angle. */
export function orbitPose(cam, p) {
  const f = p * cam.frames;
  const a = cam.start - (f * TAU) / cam.frames;
  const pos = [cam.centre[0] + Math.sin(a) * cam.reach, cam.centre[1] + cam.rise, cam.centre[2] + Math.cos(a) * cam.reach];
  const turn = ((Math.atan2(pos[0] - cam.centre[0], pos[2] - cam.centre[2]) / TAU) + 1) % 1;
  const t = cam.table; const at = turn * t.length; const k = Math.floor(at) % t.length; const u = at - Math.floor(at);
  const A = t[k]; const B = t[(k + 1) % t.length];
  const off = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u];
  return { pos, off };
}

/* The sky behind the splat: the LUT measured from the original film (rig_final.json skyLut), indexed by elevation and
   |azimuth - sun azimuth|, the same lookup as the dome shader of the reference renders. Drawn small on a 2D canvas
   (it is a smooth gradient) and stretched by the browser. */
function skySampler(sky) {
  const { w, h, data, elev } = sky.lut;
  return (dx, dy, dz) => {
    const el = Math.asin(Math.max(-1, Math.min(1, dy)));
    let az = Math.atan2(dx, dz) - sky.sunAz;
    az = ((az + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const u = Math.abs(az) / Math.PI; const v = Math.max(0, Math.min(1, (el - elev[0]) / (elev[1] - elev[0])));
    const x = Math.max(0, Math.min(w - 1, u * w - 0.5)); const y = Math.max(0, Math.min(h - 1, v * h - 0.5));
    const x0 = Math.floor(x); const y0 = Math.floor(y); const x1 = Math.min(w - 1, x0 + 1); const y1 = Math.min(h - 1, y0 + 1);
    const fx = x - x0; const fy = y - y0; const out = [0, 0, 0];
    for (let c = 0; c < 3; c += 1) {
      const a00 = data[(y0 * w + x0) * 4 + c]; const a10 = data[(y0 * w + x1) * 4 + c]; const a01 = data[(y1 * w + x0) * 4 + c]; const a11 = data[(y1 * w + x1) * 4 + c];
      out[c] = (a00 * (1 - fx) + a10 * fx) * (1 - fy) + (a01 * (1 - fx) + a11 * fx) * fy;
    }
    return out;
  };
}

/* Fill an RGBA buffer (W x H, top row first) with the sky for camera pose (pos, lookAt centre, view offset). */
export function paintSky(cam, sky, p, W, H, out) {
  const sample = skySampler(sky);
  const { pos, off } = orbitPose(cam, p);
  const z = [pos[0] - cam.centre[0], pos[1] - cam.centre[1], pos[2] - cam.centre[2]]; const zl = Math.hypot(...z); z.forEach((v, i) => { z[i] = v / zl; });
  let x = [z[2], 0, -z[0]]; const xl = Math.hypot(...x); x = x.map((v) => v / xl); // up x z with up = +Y
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const f = (H / 2) / Math.tan((cam.fov * Math.PI) / 360); const cx = W / 2 - off[0] * (W / cam.film[0]); const cy = H / 2 - off[1] * (H / cam.film[1]);
  for (let j = 0; j < H; j += 1) {
    for (let i = 0; i < W; i += 1) {
      const xc = (i + 0.5 - cx) / f; const yc = -(j + 0.5 - cy) / f; // camera looks along -z
      let d = [x[0] * xc + y[0] * yc - z[0], x[1] * xc + y[1] * yc - z[1], x[2] * xc + y[2] * yc - z[2]];
      const dl = Math.hypot(...d); d = d.map((v) => v / dl);
      const c = sample(d[0], d[1], d[2]); const o = (j * W + i) * 4;
      out[o] = Math.round(Math.max(0, Math.min(1, c[0])) * 255); out[o + 1] = Math.round(Math.max(0, Math.min(1, c[1])) * 255); out[o + 2] = Math.round(Math.max(0, Math.min(1, c[2])) * 255); out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * @param {object} o
 * @param {object} o.pc            the PlayCanvas engine module (vendor/playcanvas-2.25.0.min.js, 2.25.0)
 * @param {HTMLElement} o.container a 16:9 box (the film's place); the renderer fills it
 * @param {object} o.camera        orbit-camera.json (constants, centre table, sky LUT)
 * @param {string} o.splatUrl      the compressed splat (.sog)
 * @param {ArrayBuffer} [o.splatData] the same file already fetched (nothing is downloaded then)
 * @param {number} [o.maxPixels]   drawing-buffer cap in pixels (default 1920 x 1080); below it the buffer is the visible
 *                                 part of the frame at the screen's own resolution
 * @param {function} [o.clip]      returns the rect (client px) the frame is seen through (the stage); only the part of the
 *                                 16:9 frame inside it is drawn, with the same camera (an equivalent cropped projection)
 * @param {boolean} [o.adaptive]   lower the drawing buffer when frames are slow (phones)
 * @param {function} [o.onPresent] called with the progress of every frame put on screen
 * @param {function} [o.onError]   called once on load failure or context loss (the caller shows its fallback)
 */
export function createSplatOrbit(o) {
  const { pc, container, camera: cam } = o;
  let maxPixels = o.maxPixels || 1920 * 1080;
  /* The drawing buffer is the visible part of the frame at native resolution (up to maxPixels) whenever the view stands
     still; while it moves (drag, glide, slow turn) it may be drawn smaller, by `scale`, if the measured frame times call for
     it, and it is back to full size on the first still frame (MOTION_MS after the last move). */
  let scale = o.motionScale || 1; // adaptive scale used while moving
  let drawScale = 1; // the scale of the buffer now
  let lastMoveAt = -1e9; let shownP = null;
  const MOTION_MS = 120;
  /* The visible part of the frame: crop = the window into the full 16:9 frame in its NDC (x0..x1 left to right, y1..y0
     top to bottom); css = where the canvas sits in the container. */
  let crop = { cx: 0, cy: 0, sx: 1, sy: 1 }; let css = null;
  let p = 0; let presented = 0; let rate = 0; let suspended = true; let disposed = false; let ready = false;
  let raf = 0; let last = 0; let want = 0; let skyKey = ''; let rendering = false;
  const frameTimes = []; let lastP90 = null;
  const sky = document.createElement('canvas'); sky.className = 'splat-sky';
  const canvas = document.createElement('canvas'); canvas.className = 'splat-canvas';
  for (const el of [sky, canvas]) Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', display: 'block' });
  sky.width = 192; sky.height = 108;
  const skyCtx = sky.getContext('2d'); const skyImg = skyCtx.createImageData(sky.width, sky.height);
  container.append(sky, canvas);
  let app = null; let camEntity = null; let splat = null; let asset = null; let failed = false;
  const fail = (why) => { if (failed || disposed) return; failed = true; stopLoop(); if (o.onError) o.onError(why); };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('context-lost'); });

  const measure = () => {
    const R = container.getBoundingClientRect();
    if (!(R.width > 0 && R.height > 0)) return null;
    const V0 = o.clip ? o.clip() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    const x0 = Math.max(R.left, V0.left); const x1 = Math.min(R.right, V0.right);
    const y0 = Math.max(R.top, V0.top); const y1 = Math.min(R.bottom, V0.bottom);
    if (!(x1 - x0 >= 1 && y1 - y0 >= 1)) return null;
    return { R, x0, x1, y0, y1 };
  };
  const bufferSize = (sc) => {
    const m = measure();
    if (!m) return [320, 180];
    const dpr = window.devicePixelRatio || 1;
    const cw = (m.x1 - m.x0) * dpr; const ch = (m.y1 - m.y0) * dpr;
    const k = Math.min(1, Math.sqrt(maxPixels / (cw * ch))) * sc;
    return [Math.max(16, Math.round(cw * k)), Math.max(16, Math.round(ch * k))];
  };
  const applySize = (sc = drawScale) => {
    const m = measure();
    if (m) {
      const { R } = m;
      const nx0 = ((m.x0 - R.left) / R.width) * 2 - 1; const nx1 = ((m.x1 - R.left) / R.width) * 2 - 1;
      const ny0 = 1 - ((m.y0 - R.top) / R.height) * 2; const ny1 = 1 - ((m.y1 - R.top) / R.height) * 2;
      crop = { cx: (nx0 + nx1) / 2, cy: (ny0 + ny1) / 2, sx: (nx1 - nx0) / 2, sy: (ny0 - ny1) / 2 };
      const box = { left: `${m.x0 - R.left}px`, top: `${m.y0 - R.top}px`, width: `${m.x1 - m.x0}px`, height: `${m.y1 - m.y0}px` };
      const key = JSON.stringify(box);
      if (key !== css) { css = key; Object.assign(canvas.style, box); }
    }
    drawScale = sc;
    if (!app) return;
    const [w, h] = bufferSize(sc);
    if (canvas.width !== w || canvas.height !== h) { app.setCanvasResolution(pc.RESOLUTION_FIXED, w, h); app.renderNextFrame = true; }
  };
  const place = (q) => {
    const { pos, off } = orbitPose(cam, q);
    camEntity.setPosition(pos[0], pos[1], pos[2]);
    camEntity.lookAt(cam.centre[0], cam.centre[1], cam.centre[2], 0, 1, 0);
    // three.js setViewOffset(1600,900,dx,dy,1600,900) == projection m[8] = 2dx/1600, m[9] = -2dy/900 (PlayCanvas projectionOffset)
    const ox = (2 * off[0]) / cam.film[0]; const oy = (-2 * off[1]) / cam.film[1];
    /* Only the visible window of the 16:9 frame, as its own projection: NDC' = (NDC - c) / s, i.e. the same camera with
       tan(fov'/2) = tan(fov/2) * sy, aspect' = 16/9 * sx / sy and offset' = (offset + c) / s. Pixel for pixel the same
       picture as the full frame cropped, at the buffer's own resolution. */
    const c = camEntity.camera;
    const fov = (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * crop.sy) * 180) / Math.PI;
    const aspect = ((16 / 9) * crop.sx) / crop.sy;
    if (c.fov !== fov) c.fov = fov;
    if (c.aspectRatio !== aspect) c.aspectRatio = aspect;
    c.camera.projectionOffset = new pc.Vec2((ox + crop.cx) / crop.sx, (oy + crop.cy) / crop.sy);
    const key = q.toFixed(5);
    if (key !== skyKey) { skyKey = key; paintSky(cam, o.sky || cam.sky, q, sky.width, sky.height, skyImg.data); skyCtx.putImageData(skyImg, 0, 0); }
  };
  /* The engine is ticked only from here (its own frame loop is switched off): a frame when the angle changes, while the
     turn plays, and while a splat sort is pending (the engine's frame:request); none at all while still or suspended. */
  const request = () => { if (app && !suspended) { app.renderNextFrame = true; want = Math.max(want, 3); startLoop(); } };
  const tick = (now) => {
    raf = 0;
    if (suspended || disposed || failed || !app) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
    if (rate !== 0) { p = (((p + rate * dt) % 1) + 1) % 1; place(p); app.renderNextFrame = true; want = Math.max(want, 2); }
    if (shownP !== p) { shownP = p; lastMoveAt = now; }
    const moving = rate !== 0 || now - lastMoveAt < MOTION_MS;
    const sc = moving ? scale : 1;
    if (sc !== drawScale) applySize(sc);
    app.tick(now);
    want -= 1;
    /* Kept going until the first still frame is drawn at full size. */
    if (want > 0 || rate !== 0 || app.renderNextFrame || drawScale !== 1) startLoop(); else last = 0;
  };
  function startLoop() { if (!raf && !suspended && !disposed) raf = requestAnimationFrame(tick); }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; }

  const loadAsset = async (data) => {
    const a = new pc.Asset('orbit-splat', 'gsplat', { url: o.splatUrl, ...(data ? { filename: 'orbit.sog', contents: data } : {}) });
    app.assets.add(a);
    await new Promise((done, bad) => { a.ready(done); a.once('error', (e) => bad(new Error(String(e)))); app.assets.load(a); });
    if (a.file) a.file.contents = null; // the packed bytes are not needed once it is up
    return a;
  };

  const r = {
    kind: 'splat',
    /** loads the engine state and the splat; resolves true when any angle can be shown */
    async initialize() {
      try {
        if (!document.createElement('canvas').getContext('webgl2')) throw new Error('webgl2 unavailable');
        const device = await pc.createGraphicsDevice(canvas, { deviceTypes: ['webgl2'], alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: !!o.preserveDrawingBuffer, powerPreference: 'high-performance' });
        const createOptions = new pc.AppOptions();
        createOptions.graphicsDevice = device;
        createOptions.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.GSplatComponentSystem];
        createOptions.resourceHandlers = [pc.TextureHandler, pc.GSplatHandler];
        app = new pc.AppBase(canvas);
        app.init(createOptions);
        app.autoRender = false;
        app.setCanvasFillMode(pc.FILLMODE_NONE);
        applySize();
        camEntity = new pc.Entity('orbit-camera');
        // GAMMA_SRGB + TONEMAP_NONE: the gsplat shader writes the trained (display-referred) colours unchanged
        camEntity.addComponent('camera', { fov: cam.fov, horizontalFov: false, nearClip: 0.5, farClip: 4000, clearColor: new pc.Color(0, 0, 0, 0), aspectRatioMode: pc.ASPECT_MANUAL, aspectRatio: 16 / 9, toneMapping: pc.TONEMAP_NONE, gammaCorrection: pc.GAMMA_SRGB });
        app.root.addChild(camEntity);
        asset = await loadAsset(o.splatData);
        if (disposed) return false;
        splat = new pc.Entity('orbit-splat');
        splat.addComponent('gsplat', { asset });
        app.root.addChild(splat);
        app.systems.gsplat.on('frame:request', () => { if (!suspended) { app.renderNextFrame = true; want = Math.max(want, 2); startLoop(); } });
        app.on('framerender', () => { rendering = app.autoRender || app.renderNextFrame; });
        app.on('frameend', () => {
          if (!rendering) return;
          rendering = false;
          presented = p;
          if (o.adaptive) adapt();
          if (o.onPresent) o.onPresent(presented);
        });
        app.requestAnimationFrame = () => { app.frameRequestId = null; };
        app.start();
        place(p);
        ready = true;
        return true;
      } catch (e) {
        fail(e && e.message ? e.message : String(e));
        return false;
      }
    },
    activate() { suspended = false; applySize(); place(p); request(); },
    /** shows the angle at progress q (0..1, wraps) */
    setProgress(q) { if (!ready) { p = ((q % 1) + 1) % 1; return; } p = ((q % 1) + 1) % 1; place(p); request(); },
    /** the angle of the frame last put on screen */
    get progress() { return presented; },
    /** the slow turn, in turns per second (0 = still) */
    play(turnsPerSecond) { rate = suspended ? 0 : (turnsPerSecond || 0); if (rate) startLoop(); },
    /** another cap on the drawing buffer (the quality) */
    setMaxPixels(n) { if (n === maxPixels) return; maxPixels = n; r.resize(); },
    /** another copy of the same house in place of the one shown (ArrayBuffer of a .sog); the old one stays if it fails */
    async replace(data) {
      if (!ready || disposed || failed) return false;
      const next = await loadAsset(data);
      if (disposed || failed) return false;
      const old = asset;
      asset = next;
      splat.gsplat.asset = next;
      app.assets.remove(old); old.unload();
      if (!suspended) request();
      return true;
    },
    resize() { applySize(); if (ready) { place(p); request(); } },
    /** draw the current angle again (measuring) */
    redraw() { if (ready) request(); },
    suspend() { suspended = true; rate = 0; stopLoop(); },
    resume() { if (failed || disposed) return; suspended = false; if (ready) { place(p); request(); } },
    dispose() {
      disposed = true; suspended = true; stopLoop();
      try { if (splat) splat.destroy(); if (asset) { app.assets.remove(asset); asset.unload(); } if (app) app.destroy(); } catch (e) { /* already gone */ }
      app = null; splat = null; asset = null; sky.remove(); canvas.remove();
    },
    /** measuring only */
    stats() { return { width: canvas.width, height: canvas.height, cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight, dpr: window.devicePixelRatio || 1, scale, drawScale, p90: lastP90 && +lastP90.toFixed(1), ready, suspended, rate, progress: presented, numSplats: asset && asset.resource ? (asset.resource.numSplats || (asset.resource.gsplatData && asset.resource.gsplatData.numSplats) || null) : null }; },
    canvas,
    skyCanvas: sky,
    get app() { return app; },
  };
  /* Adaptive drawing buffer, measured on every run of frames put up back to back (a drag, a glide, the slow turn), not only
     the slow turn: the p90 of the gaps between presented frames over the last 30. Slower than the target (o.slowMs) the
     buffer steps down by 15 % (to half at most); comfortably faster (o.fastMs) it steps back up toward the cap. A gap over
     150 ms is the view standing still, not a slow frame, and starts the count again. */
  const slowMs = o.slowMs || 22; const fastMs = o.fastMs || 18; const minScale = o.minScale || 0.5;
  /* No pumping: a step up that has to be taken back within 3 s makes the lower size the ceiling from then on. */
  let ceiling = 1; let upAt = 0;
  function adapt() {
    const now = performance.now();
    if (rate === 0 && now - lastMoveAt >= MOTION_MS) { frameTimes.length = 0; return; } // only frames while moving count
    if (frameTimes.length && now - frameTimes[frameTimes.length - 1] > 150) frameTimes.length = 0;
    frameTimes.push(now); while (frameTimes.length > 31) frameTimes.shift();
    if (frameTimes.length < 31) return;
    const gaps = frameTimes.slice(1).map((t, i) => t - frameTimes[i]).sort((a, b) => a - b);
    const p90 = gaps[Math.floor(gaps.length * 0.9)];
    lastP90 = p90;
    if (p90 > slowMs && scale > minScale) {
      if (now - upAt < 3000) ceiling = Math.max(minScale, scale * 0.85);
      scale = Math.max(minScale, scale * 0.85); frameTimes.length = 0;
    } else if (p90 < fastMs && scale < ceiling - 1e-6) { scale = Math.min(ceiling, scale / 0.85); upAt = now; frameTimes.length = 0; }
  }
  return r;
}
