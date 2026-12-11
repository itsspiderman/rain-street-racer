# Rain Street Racer — handoff

A wet-night arcade street racer for the browser, built with Three.js. The player
drives a red coupe three laps round a closed city street against five rivals,
chaining drifts for combo points and spending nitro. Everything you see is drawn in
code: there are no image, model or audio files.

This document is for whoever continues the project. It says what is there, how it
works, and what is still open.

---

## How to run it

There is **no build step**. The game is plain HTML, CSS and native ES modules,
served exactly as they are.

- **Locally:** any static file server from the project root, then open `index.html`.
  Opening the file with `file://` will not work: ES modules and the import map need
  a server.
- **In FreeMilk:** the Run button publishes the files to the private preview link
  and opens it in the in-app browser. The live link is made with Publish in Project
  Details, which only the owner can tap.
- **Installable:** `manifest.json`, `sw.js` and the two icon entries make it a PWA.
  The service worker caches the game's own files so it opens offline; on iOS use
  Share → Add to Home Screen.

### Controls

| Action | Key | Touch |
| --- | --- | --- |
| Steer | ← → or A D | on-screen arrows |
| Throttle / brake | ↑ ↓ or W S | on-screen arrows |
| Handbrake | Space | octagon button |
| Nitro | Shift | lightning button |
| Restart | R | results card |
| Pause / continue | P or Escape | pause button |
| Mute | M | speaker button |
| Start screen: track | ← → | track pills |
| Start screen: rival level | ↑ ↓ | Rivals pills |
| Start screen: mode | T | Mode pills |
| Start screen: weather | W | Weather pills |
| Start screen: day/night | D | Sky pills |
| Start screen: championship | C | trophy button |
| Start screen: race | Enter or Space | Race button |

---

## Folder structure

```
index.html            the page: import map, #stage, #hud, manifest, service worker
manifest.json         PWA manifest: fullscreen, landscape, colours, icons
sw.js                 service worker: caches the game's own files for offline play
HANDOFF.md            this document
handoff.html          a helper page that zips the project in the browser
styles/main.css       all styling: HUD layer, cards, pills, the loading screen
assets/               icon.png, and icon-192.png / icon-512.png (see Known issues)
docs/                 nvidia-milestone-brief.md, notes on handing a task to an LLM
vendor/three/         Three.js r185, minified (three.module + three.core)
vendor/symbols.js     the Lucide symbol set, as data
src/
  main.js             entry point: loading run, renderer, camera, frame loop
  loading.js          the loading screen shown before Three is loaded (plain DOM)
  scene.js            Scene base class + SceneManager (one scene at a time)
  scenes/
    StartScene.js     the title screen: all the choices, bests, championship card
    ProfileScene.js   first-time name screen, then age screen
    RaceScene.js      the race: cars, rivals, HUD, pause, results, podium trigger
    PodiumScene.js    the celebration after the results card
    BootScene.js      an unused smoke-test scene from the template
  player.js           the player's name and age, kept on the device
  records.js          all saved state: bests, points, paint, level, sky, races
  track.js            the three streets, sampled into a polyline; road and barriers
  city.js             buildings, windows, lamps, light pools, puddles, reflections
  car.js              the coupe mesh and its arcade physics
  rival.js            how a rival drives: lines, corners, nitro, mistakes
  input.js            keyboard and on-screen controls, merged into one intention
  drift.js            drift combo scoring and its readouts
  nitro.js            the nitro charge, the burst and its bar
  ghost.js            the best lap recorded and replayed as an outline
  minimap.js          the corner map: the street's line and the cars' dots
  audio.js            engine, tyres, rain, nitro and the mute, all in Web Audio
  music.js            the procedural synthwave soundtrack
  banter.js           the rivals' radio lines
  haptics.js          the felt effects (written by the app's haptics tools)
  icons.js            Lucide symbols as SVG data URIs and CSS variables
  lighting.js         the sky, sun, fog and shadows of the day and the night
  theme.js            reads the CSS colour variables for Three
  fullscreen.js       asks for fullscreen landscape on the first gesture
```

---

## Saved on the device (localStorage)

Nothing leaves the device. No keys, passwords or signing keys are in this project.

- `rain-street-racer.records`
  `{ city: {time, lap, combo, points}, avenue: {...}, lakeside: {...},
     paint: colour, level: id, sky: id, races: [{trackId, place, points, laps}] }`
  Best race time, best lap, best combo and season points per street, the paint,
  the rival level, the day or night sky, and the last five finished races.
- `rain-street-racer.player`
  `{ name, age }` from the first-time screens. `main.js` sends a player who has it
  straight to the title screen, and asks anyone else for it once.

An older save from before a field existed is migrated or ignored rather than crashing
each loader: see `load()` in `records.js` and `getPlayer()` in `player.js`.

---

## Finished features

- Race core: three laps, six cars, arcade handling, drift, handbrake, collisions,
  rival rubber-banding kept gentle, chase camera.
- The wet night city: wet reflective road, puddles, sodium lamps with light pools,
  lit windows, fog, rain with spray.
- Drift combo scoring with live score, multiplier and pop-ups; best combo on results.
- Nitro: charged by drifting and speed, spent in bursts, flame and camera pull-back.
- Countdown 3-2-1-GO, results card filling in as cars finish.
- Engine, tyre, rain and nitro sound plus a synthwave soundtrack, all procedural;
  mute on M or the button.
- Title screen with the bests, track choice, rival level, race mode, weather, and sky.
- Three streets: Old City Loop, Grand Avenue, Lakeside Loop, each with its own bests.
- Best time, best lap, best combo and season points saved per street; cleared by the
  trash control, which leaves the season points.
- Ghost car of the street's quickest lap, in the player's own paint.
- Mini-map of the street's line with the player's dot and rivals'.
- Podium celebration after the results card for a top-three finish.
- Car paint colours, kept with the records.
- Haptics: a slide tick that follows the drift angle, a knock on contact, a burst swell.
- Perfect start off the line, shown on the GO itself.
- Time trial: solo against the ghost, no rivals, no finishing order.
- Day and night skies: blue sky, sun, real shadows and light road by day; the lamps,
  window glow, reflections and head lamps are night-only.
- Pause card: continue, restart, sound and music switches, exit with confirmation;
  the results card has restart, main menu and exit.
- Loading screen with a bar, a small car riding its front edge, and real load steps.
- First-time name and age screens, editable in the pause options.
- Championship card: the street's season points and its last five races.

---

## Known issues

1. **Icons are not the sizes the manifest needs.** `assets/icon-192.png` and
   `assets/icon-512.png` are both copies of the 1024×1024 artwork, not resized
   exports. `manifest.json` declares `1024x1024` for both so it is at least honest;
   replace the files with real 192 and 512 exports and set the sizes back.
2. **No live link yet.** Only the preview link has been published. Publish in
   Project Details makes the live one.
3. **Fullscreen and landscape on iOS.** iOS does not offer page fullscreen and
   generally ignores the landscape lock, so `src/fullscreen.js` quietly does nothing
   there. Android and desktop Chrome behave.
4. **Haptics do not play in the preview.** iOS has no web haptics API; the effects
   reach the Taptic Engine only inside the FreeMilk app.
5. **The ghost lives in memory only.** A street's ghost line is kept for as long as
   the page is open; after a reload the best lap time is still saved but the ghost
   must be driven again. `ghost.js` keeps its samples in a Map for this reason.
6. **Day mode shadows are one 2048 map round the car** (`SHADOW_REACH` 70 m in
   `lighting.js`). Cars cast shadows with real shadow maps; the far edges of a big
   track get none.
7. **The loading bar's step for Three** counts the bytes of
   `vendor/three/three.module.min.js` only; `three.core.min.js` is loaded by the
   import but not measured, and the step still ends when the import resolves.

---

## Pending work

The project's roadmap holds three open tickets, which is the best next work:

- Keep a running drift score per street: each finished race adds its drift score and
  best combo to that street's saved score, shown on the title screen and results.
- A daily challenge: one street, one level and one target, the same all day, with the
  last seven days marked under it.
- A replay of the last few seconds at the line, from the chase camera, skipped by a tap,
  and not shown in a time trial.

Other natural work, not ticketed: real 192/512 icons, a live deployment, and a
second look at the day mode's reflections and lamp post shadows.

---

## Conventions for the next AI

- **Zero build.** Plain HTML, CSS and native ES modules. No bundler, no npm, no build
  step, no TypeScript, no JSX. A new file only runs if something imports it.
- **Three.js** is vendored and reached only as `import * as THREE from 'three'`; the
  import map in `index.html` maps it. Nothing is vendored under `three/addons/`, so
  never import from there. Never edit `vendor/`.
- **The HUD is DOM.** Three has no text and no hit-testing, so every readout, button
  and card is a DOM element from `src/hud.js` or built in the scene and styled in
  `styles/main.css`. `#hud` itself takes no taps; its children do.
- **One scene at a time.** `this.game.start(SomeScene)` switches; the manager disposes
  the old scene graph. Anything a scene allocated outside it (DOM, listeners, timers,
  PMREM targets) is released in its `dispose()`.
- **Rates are per second.** Every rate in `update(dt)` is multiplied by `dt`. There is
  one `setAnimationLoop` in `main.js`; never call `requestAnimationFrame` or
  `setInterval`.
- **Draw budget.** No postprocessing, one ambient plus one directional light, shadows
  only in the day. Prefer instancing and merged geometry; the city is one merged mesh
  plus instanced windows, lamp heads, pools and puddles.
- **Allocation.** Nothing is allocated per frame in a hot loop: vectors, boxes and hit
  records are reused.
- **Every action has a key and an on-screen control**, and both set the same state.
- **Persistence** goes through `records.js` (game data) and `player.js` (the person).
  Both read their stored values defensively and default rather than crash.
- **Verification is by hand.** There is no compiler here: check that every import path
  exists and ends in `.js`, every imported name is exported, and the scene has a light,
  a camera outside the geometry, and every object actually added to the scene graph.
