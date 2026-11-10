# Decisions

## 2026-11-09 — S0 spike results (LittleJS 3D feasibility, PLAN §2), headless Chromium + swiftshader
| # | Question | Answer |
|---|---|---|
| 7 | Headless screenshots of 3D? | **Yes.** `tools/spike.mjs` renders WebGL2 via `--use-gl=angle --use-angle=swiftshader`; `screenshots/s0-spike.png`. fps there (~10) is software rendering, not meaningful. |
| 1 | Chunked terrain | **Works** (HeightMap per 96 m chunk, 49×49 samples, created/destroyed around the ship; 56 live chunks). Real GPU frame time **not measured yet**: Pavel opens `npm run dev` and reads the on-screen fps. |
| 2 | Per-vertex colours + fog + sun shadow together | **Yes** (visible in the screenshot). Custom `mainVertex` shader (tornado) and ripple shader: not yet tried. |
| 3 | Kenney glTF | **Yes**, `ship-medium.glb` renders with the shared colormap **once `Textures/colormap.png` sits beside the .glb** (the files reference it by relative URI; `copy-assets.mjs` copies it). Origin/scale normalisation and instancing: still to do. |
| 4 | Shadows follow the ship | Shadow map works (`shadowRange` 70). Following via `shadowCenter` and shimmer: not yet checked. |
| 5 | Post-processing on 3D | Bloom works. DoF/tilt-shift/outline: not yet tried. |
| 6 | DualSense stick + rumble | Code in place (`gamepadStick`, `gamepadVibrate`); **needs Pavel's DualSense**. |
Also: production bundle is ~224 kB (82 kB gzip) with the 3D plugin; `build:itch` gives a relative-base `dist-itch/`.
Pending: S1, the itch iframe test.

## 2026-11-09 — M1 first slice (sailing)
- Gear 4 (the kite gear) is available from the start for now; the upgrade gate comes with shops (M6).
- Wind ignores position for now (`windAt(seed, x, z, t)` takes it for later gust fronts); it is a slowly rotating direction, 6-14 m/s with gusts.
- A downshift keeps momentum: speed above the new gear's top is shed at `maxDecel`, not cut instantly.
- Debug text is hidden by default (I / Share). Share is TEMPORARY: PLAN gives it to the quick map later; move the toggle then.
- Test rumble moved from Space to H because Space is the brake.
- The Kenney ship faces +Z, so the view negates the sim's nose-up pitch (positive X rotation tips the bow down).
- Controls panel: always on screen at the bottom, C / Options hides it (PLAN gives Options to the pause menu; the toggle moves into that menu later). At Pavel's request (2026-11-09) it uses the controller line drawings from Explodorama, which are CC BY 4.0 by xUMR (not CC0): they are copied as-is, credited in the README and `docs/art-provenance.md`, and must be credited on the itch page too. This reverses the earlier "do not reuse" note in PLAN §4. Button glyphs are Kenney Input Prompts (CC0), by pad family (PlayStation / Xbox / Switch from `Gamepad.id`; unknown pads get the Xbox set). Positions of the left stick, Share/View/Minus and L2/R2 (not drawn on the pictures) were measured by eye.
- Stuck rumble (reported 2026-11-09, DualSense, Chrome/macOS): the cause is not confirmed (no way to read the motor state from a page). Mitigation: haptics watchdog (see CHANGELOG): all rumble goes through `src/input/haptics.ts`, which silences the pads every 2 s while nothing should rumble. If it still happens, the debug text shows whether the game believed a rumble was active; ask the reporter for that line.
- One deployed version only (Pavel, 2026-11-09): `npm run deploy` = `fw deploy` (builds `main` as pushed) to apps.fuzzyworld.net/shifting-sands/. The `-next` copy and its script were removed. Push before deploying: `fw deploy` builds from the remote, not the working copy.
- Tuning panel: LittleJS's own Tweakables plugin (HTML sliders, saves values in localStorage, Copy exports code). Mouse-operated, shown with T, available only under `npm run dev` (the production LittleJS build strips the plugin, so players never see it and the published copy cannot show it). Per-gear arrays get one slider per element via a small facade; Copy writes them as `ship_gearPower_1: 1.7,` (group_field_index). The panel's saved values override the code until the code value itself changes, so after pasting tuned numbers into `tuning.ts` the saved ones vanish by themselves.
- Gear shifting is heavy on purpose (Pavel, 2026-11-09: "slow, sluggish"): 2 s per shift, one at a time, drive dips mid-shift, low acceleration. Before this, speed reached its target in about a second, so shifts felt like flipping a speed switch (measured: `accel` and `vMax` had no visible effect). Numbers are first guesses: tune with the T panel.
- Dunes made taller and narrower (Pavel, 2026-11-09: the waves were too far apart and changed too slowly): 56 m crests, 7.5 m high, 40% steep lee; max slope stays under the 0.45 test limit (about 0.38). `heightAt` clamps to MAX_HEIGHT (12) so the sliders cannot break the heightmap.
- `heightAt` reads `TUNING.terrain`, so terrain is deterministic only for fixed tuning values (fine: they are constants outside the dev panel). After changing a terrain slider the physics uses the new ground at once but the drawn chunks keep the old shape until "Rebuild terrain" is pressed, so the ship floats or sinks meanwhile.

