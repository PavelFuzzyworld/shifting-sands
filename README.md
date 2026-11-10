# Shifting Sands

Sail a sand ship across a living desert and find the village that moves. A [Game Off 2026](https://itch.io/jam/game-off-2026) entry (theme: **SHIFT**). Controller-first (PS5 DualSense, with rumble), keyboard second.

**Status: M1 in progress (sailing).** See `decisions.md` for what has been decided and measured.

## Controls (current build)
| | DualSense | Keyboard |
|---|---|---|
| Steer | left stick | arrows |
| Gear up / down | R1 / L1 | Right / Left Shift |
| Brake | R2 (analog) | Space |
| Camera | right stick | - |
| Zoom | D-pad up / down | `=` / `-`, mouse wheel |
| Debug info | Share | I |
| Test rumble (short / long / stop) | Cross / Triangle / Circle | H / R / X |

## Develop
```sh
npm install
npm run assets      # maintainer only: re-copy the Kenney models from ~/code/kenney (KENNEY_DIR); the models are already committed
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
Code: MIT (see `LICENSE`), written with Claude Code (Anthropic) under Pavel's direction. 3D models: [Kenney](https://kenney.nl) Pirate Kit, CC0 (`docs/art-provenance.md`). Engine: [LittleJS](https://github.com/KilledByAPixel/LittleJS) (MIT).
