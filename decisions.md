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
