# Shifting Sands

Sail a sand ship across a living desert and find the village that moves. A [Game Off 2026](https://itch.io/jam/game-off-2026) entry (theme: **SHIFT**). Controller-first (PS5 DualSense, with rumble), keyboard second.

**Status: M2 in progress (the world: villages, biomes, props; slices 1-3 built).** See `decisions.md` for what has been decided and measured.

## Controls (current build)
| | DualSense | Keyboard |
|---|---|---|
| Steer | left stick | arrows |
| Gear up / down | R1 / L1 | Right / Left Shift |
| Brake | R2 (analog) | Space |
| Camera (swings back behind the ship after 2 s; the view widens with speed) | right stick | - |
| Zoom | D-pad up / down | `=` / `-`, mouse wheel |
| Previous / next test scene (free sailing is first) | D-pad left / right | `[` / `]` |
| World map (full screen, pauses the game; fog of war, discovered villages, your ship; closing resumes. Saved in the browser per world seed) | Touchpad press or L3 (stick click) | M |
| Map: pan / zoom | Right stick / D-pad up, down | Arrows / `=`, `-` |
| Pause / resume (nothing moves, rumble stops, the controls panel shows; a hidden tab also pauses) | Options | P |
| Show / hide the controls panel (on by default) | Right-stick click (R3) | C |
| Debug info | Share | I |
| Live tuning panel (`npm run dev` only) | - | T |
| Rumble while sailing | automatic: sand hiss, sliding, braking, and a thump when the hull hits something | - |
| Afterburner (hold): 42 m/s whatever the gear | Cross | B |
| Ludicrous speed (hold): 90 m/s whatever the gear | Triangle | L |
| Rumble off / on | Circle | X |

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
Free sailing is a bounded square world, 1536 m across (x and z from -768 to 768), not a looping one. It is four biomes blended into each other: **dunes** (the wind-lined dunes), **flats** (low, pale, gently rolling), **badlands** (red-brown terraced mesas, banded by height) and **green** (soft olive hills). The biomes come from the seed (about 14 jittered Voronoi regions on a coarse grid, blurred at the edges). The edge is a rim: the ground rises 22 m over the last 90 m and stays high, and a ship that gets within 50 m of the edge is pushed back (it loses speed, the pad rumbles, and it can never leave the world). Five or six walled villages stand in it, at least 350 m apart and 150 m inside the edge: the home village at (0, 300) where you start, and the rest placed by the seed, each with a name (arriving within 90 m of one for the first time shows "Arrived at <name>"). A village's models are only built while the ship is within 600 m of it. Each biome has its own props, scattered from the seed and streamed in as you sail (tiles of 192 m, built within 400 m of the ship, released beyond 500 m): sparse sandy rocks and the odd palm in the dunes, pale sand patches and a few rocks on the flats, many dark rocks in the badlands, palms, grass tufts and green patches in the green lands. Rocks and palm trunks are solid (hit one and the pad rumbles); grass and patches are only decoration. Props keep clear of villages and the rim and never overlap; how many of each there are per biome is in `TUNING.props` (and the T panel). The scenes near the origin (`drive-*`, `gear-hill-*`, `drift`, `village-home`) force plain dunes so they stay as they were built.

## Test scenes
Open `http://localhost:5173/?scene=<name>` to start in a fixed situation and drive from there: `drive-flat`, `drive-dunes`, `gear-hill-low`, `gear-hill-high`, `drift`, `village-home` (the walled home village with its dock, where free sailing also starts: sail into the walls to feel the hit and the rumble), `biome-dunes`, `biome-flats`, `biome-badlands`, `biome-green` (each starts deep inside that biome of the real world, gear 2 straight ahead), `rim` (240 m from the edge of the world, gear 3, heading straight at it: the ground rises, the ship is pushed back with a rumble pulse and slows), `rocks` (the badlands with their solid rocks) and `green-props` (the green lands with palms, grass and patches). Free sailing and those last two have props; the other scenes do not, so they stay as they were built. `map-open` (the world map, opened, with a small explored trail). Add `&auto` to let the scene's scripted input drive. In the game, **D-pad left / right** (or `[` / `]`; not while the map is open) step through free sailing and the scenes without reloading; under `npm run dev` the tuning panel (T) also has a button for each.

## Layout
`src/sim` is pure (no engine, no DOM, tested): physics, terrain and its biomes (`terrain.ts`, `biomes.ts`) and rim (`rim.ts`), the village layout (`village.ts`), the world's villages and which are alive (`world.ts`), discovery (`discovery.ts`), the biome props, their per-tile layout and streaming (`props.ts`), circle collisions (`collision.ts`), model sizes (`modelFootprints.ts`, generated). `src/render` loads and instances the models (`modelCatalog.ts`, `propSets.ts`). LittleJS appears only in `src/main.ts` and, as they are added, `src/render`, `src/input`, `src/ui`, `src/audio`, `src/dev`.

## Credits and licence
**Attribution (required):** the controller line drawings in `public/assets/controller-art/` are "Controller style 1, 3 and 5" by [xUMR](https://opengameart.org/users/xumr) on OpenGameArt, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (sources: [style 1](https://opengameart.org/content/controller-style-1), [style 3](https://opengameart.org/content/controller-style-3), [style 5](https://opengameart.org/content/controller-style-5)); scaled and trimmed, otherwise unchanged (see `public/assets/controller-art/LICENSE.txt`).

Code: MIT (see `LICENSE`), written with Claude Code (Anthropic) under Pavel's direction. 3D models and button glyphs: [Kenney](https://kenney.nl) Pirate Kit and Input Prompts, CC0 (`docs/art-provenance.md`). Engine: [LittleJS](https://github.com/KilledByAPixel/LittleJS) (MIT).
