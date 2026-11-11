# Shifting Sands

Sail a sand ship across a living desert and find the village that moves. A [Game Off 2026](https://itch.io/jam/game-off-2026) entry (theme: **SHIFT**). Controller-first (PS5 DualSense, with rumble), keyboard second.

**Status: M2 in progress (the world: villages, biomes, props; slices 1-5 built: villages, biomes, props, the world map, the day / night cycle).** See `decisions.md` for what has been decided and measured.

## Controls (current build)
| | DualSense | Keyboard |
|---|---|---|
| Steer | left stick | arrows (left / right) |
| Throttle (analog: speed = trigger x 28 m/s; let go to coast) | R2 | Up / W |
| Brake / slow down (analog) | L2 | Down / S / Space |
| Camera (swings back behind the ship after 2 s; the view widens with speed) | right stick | - |
| Reset the camera behind the ship | R1 | R |
| Ship lanterns (three, on the centre line: bow, middle, stern): auto (lit at night, fading in at dusk and out at dawn) -> on -> off -> auto; a toast shows the new mode. Saved in the browser; the pause menu has the same row (not with L1 held, where D-pad left steps the scene) | D-pad left | N |
| Zoom | D-pad up / down | `=` / `-`, mouse wheel |
| World map (full screen, pauses the game; fog of war, discovered villages, your ship; closing resumes. Saved in the browser per world seed) | Touchpad press | M |
| Map screen: close (back to play) | Circle or touchpad | Backspace or M |
| Map screen: pan / zoom | Right stick / D-pad up, down | Arrows / `=`, `-` |
| Pause menu: open / resume (nothing moves, rumble stops, the controls panel shows; a hidden tab also pauses) | Options (Circle also resumes) | P |
| Pause menu: select a row / change its value (rumble on / off and strength 0-100 %, invert vertical look, ship lanterns auto / on / off, controls panel shown / hidden, previous / next test scene) | D-pad up, down / left, right | Up, Down (W, S) / Left, Right (A, D) |
| Pause menu: activate (Resume; toggle a value; next scene; Reset map: press twice to confirm, Circle cancels the confirm; Options / P resume) | Cross | Enter / Space |
| Show / hide the controls panel (on by default) | Triangle or right-stick click (R3) | C |
| Rumble off / on (not on the map or pause screens, where Circle closes / resumes; X still toggles it while paused; the pause menu has the same switch). Rumble, its strength, invert look and the panel setting are saved in the browser | Circle | X |
| Live tuning panel (`npm run dev` only) | - | T |
| Rumble while sailing | automatic: sand hiss, sliding, braking, and a thump when the hull hits something | - |
| **Debug mode: hold** (the buttons below only work while it is held; the panel shows them) | L1 | `` ` `` (backquote) |
| Debug: afterburner (hold): 42 m/s whatever the throttle | L1 + Cross | `` ` `` + `B` |
| Debug: ludicrous speed (hold): 90 m/s | L1 + Triangle | `` ` `` + `L` |
| Debug: previous / next test scene (free sailing is first) | L1 + D-pad left / right | `` ` `` + `[` / `]` |
| Debug: time of day back / forward (hold) | L1 + Square / Circle | `` ` `` + `,` / `.` |
| Debug: info text | L1 + Share | `` ` `` + `I` |

Cross (interact / dock / dig) and Square (horn / flare) are planned and do nothing yet. The gears are removed for now (the throttle replaces them); see `decisions.md`.

## Develop
```sh
npm install
npm run assets      # maintainer only: re-copy the Kenney models and Input Prompts glyphs from ~/code/kenney (KENNEY_DIR); both are already committed. The controller drawings are committed by hand (CC BY, see Credits)
npm run dev         # http://localhost:5173
npm test            # vitest (sim is pure TypeScript; see test/architecture.test.ts)
npm run build       # fuzzyworld build (base /shifting-sands/)
npm run build:itch  # dist-itch/: relative base, zip this for itch.io
node tools/measure-models.mjs  # regenerates src/sim/modelFootprints.ts (sizes and node transforms of every model) after `npm run assets`
node tools/screenshots.mjs  # a PNG per test scene in screenshots/scenes/ (needs CHROME_PATH, see below)
node tools/spike.mjs  # S0 probe: headless Chromium, prints fps/chunks, writes screenshots/s0-spike.png
```
Headless Chromium needs `CHROME_PATH=<chrome-headless-shell>` if Playwright's own browser is not installed.

## The world
Free sailing is a bounded square world, 1536 m across (x and z from -768 to 768), not a looping one. It is four biomes blended into each other: **dunes** (the wind-lined dunes), **flats** (low, pale, gently rolling), **badlands** (red-brown terraced mesas, banded by height) and **green** (soft olive hills). The biomes come from the seed (about 14 jittered Voronoi regions on a coarse grid, blurred at the edges). The edge is a rim: the ground rises 22 m over the last 90 m and stays high, and a ship that gets within 50 m of the edge is pushed back (it loses speed, the pad rumbles, and it can never leave the world). Five or six walled villages stand in it, at least 350 m apart and 150 m inside the edge: the home village at (0, 300) where you start, and the rest placed by the seed, each with a name (arriving within 90 m of one for the first time shows "Arrived at <name>"). A village's models are only built while the ship is within 600 m of it. Each biome has its own props, scattered from the seed and streamed in as you sail (tiles of 192 m, built within 400 m of the ship, released beyond 500 m): sparse sandy rocks and the odd palm in the dunes, pale sand patches and a few rocks on the flats, many dark rocks in the badlands, palms, grass tufts and green patches in the green lands. Rocks are solid (hit one and the pad rumbles); palms are torn down: at 3 m/s or more the ship ploughs through a palm, which vanishes in a burst of leaves and wood (12 % of the speed lost, spread over 0.3 s so the camera does not jerk, and a short crunch on the pad), while below 3 m/s a palm blocks like a rock. A felled palm grows back 480 s of play later (`TUNING.trees.regrowTime`, one in-game day; the clock does not run while paused or on the map), but only once the ship is more than 40 m from its spot. Felled palms and their clocks are saved per world seed in free sailing; Reset map in the pause menu makes them all grow back. Grass and patches are only decoration. Props keep clear of villages and the rim and never overlap; how many of each there are per biome is in `TUNING.props` (and the T panel). The scenes near the origin (`drive-*`, `gear-hill-*`, `drift`, `village-home`) force plain dunes so they stay as they were built.

## Day and night
A day lasts 8 real minutes (`TUNING.day.length` 480 s; dawn 0-53 s, day to 307 s, dusk to 373 s, then night) and free sailing starts at 80 s (a bright morning). The time of day drives (`src/sim/daylight.ts`, applied by `src/render/sky.ts`): the sun, which crosses the sky and casts the shadows (the moon casts them at night), the sky, the fog and the ambient light (warm orange at sunrise and sunset, a purple dusk, a deep blue night with stars and a moon), the village lanterns (glow billboards; each village also has one real point light over its centre, only for the two nearest villages, brightest when the ship is within 60 m of the village and fading to nothing by 200 m, and the ship's three lanterns (see Controls) take 3 more, which leaves 3 of the engine's 8 light slots free; lit from the evening on, off by day) and a clock at the top right (white by day, gold at dawn and dusk, blue at night, with the day number). Sunrise reads 06:00, noon 12:00, sunset 18:00. Hold L1 and Square / Circle (or `` ` `` and `,` / `.`) to run time fast (a whole day in 8 s) while testing. Gusts of wind exist as functions (`gustAt` / `windField` in `src/sim/wind.ts`: fronts sweeping over the world) but have no visual yet (removed 2026-11-10) and, with the wind off for the ship (powered boat), no effect. Test scenes keep a frozen time of day: noon unless they say otherwise (`dawn`, `dusk` and `night-village` below).

## Test scenes
Open `http://localhost:5173/?scene=<name>` to start in a fixed situation and drive from there: `drive-flat`, `drive-dunes`, `gear-hill-low`, `gear-hill-high`, `drift`, `village-home` (the walled home village with its dock, where free sailing also starts: sail into the walls to feel the hit and the rumble), `biome-dunes`, `biome-flats`, `biome-badlands`, `biome-green` (each starts deep inside that biome of the real world, gear 2 straight ahead), `rim` (240 m from the edge of the world, gear 3, heading straight at it: the ground rises, the ship is pushed back with a rumble pulse and slows), `rocks` (the badlands with their solid rocks) `green-props` (the green lands with palms, grass and patches) and `palm-grove` (a straight run through palms that are torn down). Slice 5 adds `dawn`, `noon`, `dusk` (the dunes at those times), `night-village` (the home village at night: stars, moon, glowing lanterns). Free sailing and `rocks`, `green-props`, `palm-grove`, `dawn`, `noon` and `dusk` have props; the other scenes (including `night-village`) do not, so they stay as they were built. Add `&auto` to let the scene's scripted input drive. In the game, **L1 + D-pad left / right** (or `` ` `` + `[` / `]`; not while the map is open) step through free sailing and the scenes without reloading; under `npm run dev` the tuning panel (T) also has a button for each.

## Layout
`src/sim` is pure (no engine, no DOM, tested): physics, terrain and its biomes (`terrain.ts`, `biomes.ts`) and rim (`rim.ts`), the village layout (`village.ts`), the world's villages and which are alive (`world.ts`), discovery (`discovery.ts`), the biome props, their per-tile layout and streaming (`props.ts`), circle collisions (`collision.ts`), the breakable palms (`trees.ts`: felled map, regrow clocks, save format), model sizes (`modelFootprints.ts`, generated). `src/sim/daylight.ts` (time of day -> light, sky, fog, clock) and `wind.ts` (gust fronts) and `shipLanterns.ts` (the ship's lantern mode, fade and mount positions) are pure and tested. `src/render` loads and instances the models (`modelCatalog.ts`, `propSets.ts`) and draws the sky (`sky.ts`: lighting, sun, moon, stars), the debris burst of a felled palm (`debris.ts`), the village lanterns (`lanterns.ts`) and the ship's pair (`shipLanterns.ts`). LittleJS appears only in `src/main.ts` and, as they are added, `src/render`, `src/input`, `src/ui`, `src/audio`, `src/dev`.

## Credits and licence
**Attribution (required):** the controller line drawings in `public/assets/controller-art/` are "Controller style 1, 3 and 5" by [xUMR](https://opengameart.org/users/xumr) on OpenGameArt, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (sources: [style 1](https://opengameart.org/content/controller-style-1), [style 3](https://opengameart.org/content/controller-style-3), [style 5](https://opengameart.org/content/controller-style-5)); scaled and trimmed, otherwise unchanged (see `public/assets/controller-art/LICENSE.txt`).

Code: MIT (see `LICENSE`), written with Claude Code (Anthropic) under Pavel's direction. 3D models and button glyphs: [Kenney](https://kenney.nl) Pirate Kit and Input Prompts, CC0 (`docs/art-provenance.md`). Engine: [LittleJS](https://github.com/KilledByAPixel/LittleJS) (MIT).
