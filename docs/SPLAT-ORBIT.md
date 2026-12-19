# Gaussian splat orbit (PERFORMANCE PHASE 02) — behind a flag

The exterior orbit can be drawn as a trained 3D Gaussian splat instead of the orbit films. Everything else is unchanged:
- the opening, the flights in and out of the floors;
- the plans, the stops and panoramas, the walkthrough;
- the floor lights and tips (live3d.js);
- the UI.

The splat is off unless asked for. The films stay the fallback.

## Switching it on
- **This visit:** add `?orbit=splat` to the URL. `?orbit=video` forces the films.
- **This browser:** `localStorage.setItem('wareef-orbit', 'splat')`.
- **Site-wide:** set `window.SITE_SPLAT_ORBIT = true` in a script before `app.js`. This only takes effect once it is verified on the owner's devices.

The films are used instead when any of these happens:
- WebGL2 is missing;
- `splat/orbit.sog` or the engine fails to load;
- the GPU context is lost later. The splat is removed, the films are fetched and put on the same angle, and the rest still (the films' poster) stands in the frame meanwhile.

On the splat path the orbit films (orbit.mp4, orbit-drag.mp4 / orbit-phone.mp4: 162.7 MB on a computer) are not downloaded. Instead the page downloads:
- `splat/orbit.sog`;
- the engine, `splat/vendor/playcanvas-2.25.0.min.mjs` (3.0 MB);
- `splat/splat-orbit.js` and `splat/orbit-camera.json`.

## How it fits
- `splat/splat-orbit.js` implements the renderer interface of docs/ORBIT-RENDERER.md: initialize, activate, setProgress, progress, play, resize, suspend, resume, dispose.
- `app.js` keeps its turn logic (hand, easing, coast, scrub, guided 360, glides before a floor's flight, rest view). Where it moved the film, it now moves the splat when one is in use:
  - `holdAt` resolves when the splat's frame is on screen;
  - `seekScrub` sets the angle directly;
  - `drive` sets the turn rate;
  - `pauseFilms` stops the turn;
  - `placeVideo` resizes.
- Each presented splat frame does what each film frame did (`onSplatFrame`): it updates the shown time, the scrub handle, the hover, the floor glow and the tip.
- **Camera.** The splat's camera is the same `orbitCamera(t)` as live3d.js: centre, reach 44 m, rise 10.5 m, fov 30°, and the centre-table view offset applied as the projection offset. Floor picking and the glow (live3d.js `pickOrbit` / `drawOrbit` at the shown time) therefore line up with the picture as they did with the film.
- **Layout.** The canvases sit inside `#orbit-frame`, the film's place from `orbitPlace()`, above the empty film elements (app.css).
- **Rendering.** Only on demand: frames while the angle changes, while turning, or while a splat sort is pending. None while still. The splat is suspended while a plan, a stop or the page is up (`setMode`), as the films were paused.
- **Sky.** Drawn behind the splat from the lookup measured on the original film.

## Known differences from the films
- **Lighting.** The splat was trained on 1920×1080 renders of `models/house.glb` + `models/env.glb`, assembled as in live3d.js. The live site's own lighting code is not in this repository, so those renders use a lighting rig fitted to the original film: sun, ambient, tone curve, fog, sky, planting colours and window glow. They are close to the film but not identical. The leftover difference is mostly shadow edges and the warm glow, so a floor flight's first frame differs slightly from the splat frame under it. The 260 ms dissolve covers this.
- **Distant palms.** These use the repository's proxy (the live site's frond geometry is not in the repository).

The measured fidelity and performance are in the delivery's `evaluation/`.
