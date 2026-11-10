# Shifting Sands

Sail a sand ship across a living desert and find the village that moves. A [Game Off 2026](https://itch.io/jam/game-off-2026) entry (theme: **SHIFT**). Controller-first (PS5 DualSense, with rumble), keyboard second.

**Status: M1 in progress (sailing).** See `decisions.md` for what has been decided and measured.

## Controls (current build)
| | DualSense | Keyboard |
|---|---|---|
| Steer | left stick | arrows |
| Gear up / down | R1 / L1 | Right / Left Shift |
| Brake | R2 (analog) | Space |
| Camera (swings back behind the ship after 2 s; the view widens with speed) | right stick | - |
| Zoom | D-pad up / down | `=` / `-`, mouse wheel |
| Show / hide the controls panel (on by default) | Options | C |
| Debug info | Share | I |
| Live tuning panel (`npm run dev` only) | - | T |
| Test rumble (short / long / stop) | Cross / Triangle / Circle | H / R / X |

## Develop
```sh
npm install
npm run assets      # maintainer only: re-copy the Kenney models and Input Prompts glyphs from ~/code/kenney (KENNEY_DIR); both are already committed. The controller drawings are committed by hand (CC BY, see Credits)
npm run dev         # http://localhost:5173
npm test            # vitest (sim is pure TypeScript; see test/architecture.test.ts)
npm run build       # fuzzyworld build (base /shifting-sands/)
npm run build:itch  # dist-itch/: relative base, zip this for itch.io
node tools/spike.mjs  # S0 probe: headless Chromium, prints fps/chunks, writes screenshots/s0-spike.png
```
Headless Chromium needs `CHROME_PATH=<chrome-headless-shell>` if Playwright's own browser is not installed.

## Layout
`src/sim` is pure (no engine, no DOM, tested). LittleJS appears only in `src/main.ts` and, as they are added, `src/render`, `src/input`, `src/ui`, `src/audio`, `src/dev`.

## Credits and licence
**Attribution (required):** the controller line drawings in `public/assets/controller-art/` are "Controller style 1, 3 and 5" by [xUMR](https://opengameart.org/users/xumr) on OpenGameArt, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (sources: [style 1](https://opengameart.org/content/controller-style-1), [style 3](https://opengameart.org/content/controller-style-3), [style 5](https://opengameart.org/content/controller-style-5)); scaled and trimmed, otherwise unchanged (see `public/assets/controller-art/LICENSE.txt`).

Code: MIT (see `LICENSE`), written with Claude Code (Anthropic) under Pavel's direction. 3D models and button glyphs: [Kenney](https://kenney.nl) Pirate Kit and Input Prompts, CC0 (`docs/art-provenance.md`). Engine: [LittleJS](https://github.com/KilledByAPixel/LittleJS) (MIT).
