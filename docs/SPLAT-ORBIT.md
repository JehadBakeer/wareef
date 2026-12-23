> 2026-12-22: the orbit films and the `?orbit=` / `localStorage` / `SITE_SPLAT_ORBIT` switches are removed. If the splat cannot be
> shown, the house rests on a still picture. What follows about film fallbacks is history.

# Gaussian splat orbit (PERFORMANCE PHASE 02) — the default since 2026-12-20

The exterior orbit can be drawn as a trained 3D Gaussian splat instead of the orbit films. Everything else is unchanged:
- the opening, the flights in and out of the floors;
- the plans, the stops and panoramas, the walkthrough;
- the floor lights and tips (live3d.js);
- the UI.

The splat is the default on every device with WebGL2 (owner, 2026-12-20). The films stay the fallback.

## Switching it off
- **This visit:** add `?orbit=video` to the URL (`?orbit=splat` forces the splat).
- **This browser:** `localStorage.setItem('wareef-orbit', 'video')`.
- **Site-wide (rollback):** set `window.SITE_SPLAT_ORBIT = false` in a script before `app.js`, or revert the default commit.

## Phones: what is drawn
Only the part of the 16:9 frame inside the stage is drawn (an upright phone sees about a quarter of it), as its own
cropped projection of the same camera, at the screen's resolution (up to 3.0 MP on a phone, 1920 x 1080 on a computer).
While the view moves the buffer may shrink (phone down to 0.35, computer to 0.5) when frame times are slow; the first
still frame is full size again.

The films are used instead when any of these happens:
- WebGL2 is missing;
- `splat/orbit.sog` or the engine fails to load;
- the GPU context is lost later. The splat is removed, the films are fetched and put on the same angle, and the rest still (the films' poster) stands in the frame meanwhile.

On the splat path the orbit films (orbit.mp4, orbit-drag.mp4 / orbit-phone.mp4: 162.7 MB on a computer) are not downloaded. Instead the page downloads:
- `splat/orbit.sog`;
- the engine, `splat/vendor/playcanvas-2.25.0.min.js` (3.0 MB);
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

## Loading (2026-12-22)
- The house's files come right after the first floor's film and before every other film (app.js `houseFiles`), from the
  press on Start (since 2026-12-23; they come in while the opening plays). A bar at the rest view (ui.js `paintHouse`) shows how far they are.
- `splat/orbit-light.sog` is `orbit.sog` without its view-dependent colour (the `shN` files and their entry in meta.json):
  5 MB instead of 9. It is fetched on a slow line (touch.js `SiteNet`). Make it again whenever `orbit.sog` is replaced, and
  put both sizes in `houseFiles`.
- On a slow line films come from `flights/phone/`, `flights/phone/light/` (upright, 720 x 1280) and `moves/phone/`: every
  film replaced in the site needs its copy there replaced too, with the same frames.
- The engine file is named `.js`, not `.mjs`: small local servers send `.mjs` as a plain file, which browsers refuse to run as a
  module (2026-12-22, the owner's laptop). If the house cannot be shown, the rest view says so, with a button to try again.
