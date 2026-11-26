# Shifting Sands on itch.io

Everything the itch.io project page needs, in one place: the form fields, the AI disclosure, the images and uploads, and the list of
things Pavel must replace by **December 1, 2026** so the AI answer can be "Code" only.

Queue items: Q429 (page fields), Q432 (rewrite all text by Dec 1), Q433 (replace code-drawn icons and pick the sail logos), Q344
(itch artifacts), Q345 (trailer), Q390 (itch iframe test), Q430 (screenshot spec file), Q431 (uploads from CI).
Steam's version of the same data: `marketing/steam/store-page.md`.

## 1. Checklist

| # | Item | Who | Status | Queue |
|---|---|---|---|---|
| 1 | itch account + draft project | Pavel | in progress (2026-11-18) | Q429 |
| 2 | Rewrite every player-facing text | Pavel | not started | Q432 |
| 3 | Replace code-drawn icons; pick the sail logos | Claude (Kenney icons) + Pavel picks | icons replaced 2026-11-18 (uncommitted, awaiting Pavel's look); sail-logo pick open | Q433 |
| 4 | Description | Pavel writes (facts in section 3) | not started | Q429 |
| 5 | AI statement | Pavel writes (draft in section 4) | not started | Q429 |
| 6 | Cover image | Pavel (photo editor) | not started | Q344 |
| 7 | Screenshots | Claude (spec file + tool) | done 2026-11-26: `npm run shots -- --store itch` writes 8 at 1920x1080 into `marketing/itch/screenshots/` (made on demand, not committed: today they equal the Steam set), spec `marketing/shots.json` | Q430 |
| 8 | Gameplay video / trailer | Claude (scripted) | not started | Q345 |
| 9 | Upload (HTML5 zip) | Claude (CI build, code.fw link) | local zip done 2026-11-26: `npm run itch:zip` -> `dist-itch-zip/shifting-sands-<version>-html5.zip` (0.8.0: 513 files, 102 MB, 93 MB zipped); CI-built download waits on fw CI artifacts (fuzzyworld-tools) | Q431, Q390 |
| 10 | Genre, tags, custom noun | Pavel decides (suggestions in section 2) | open | Q429 |

## 2. Form fields

| Field | Value | Notes |
|---|---|---|
| Title | Shifting Sands | |
| Short description / tagline | (Pavel writes) | Shown under the title in listings. |
| Classification | Games | |
| Kind of project | HTML | Played in the browser; the zip from CI (section 6). |
| Release status | (Pavel decides) | "In development" fits the jam build. |
| Pricing | Free (or "No payments") | Free edition = demo of the full edition (decisions.md "Editions"). |
| Custom noun | suggestion: leave "game" | The word itch uses instead of "game", e.g. "Download this game". "demo" if the free-edition-as-demo plan also applies on itch. |
| Genre | suggestion: Adventure | itch lets you pick one. Steam uses Adventure, Indie, Simulation. Check the exact list on the form. |
| Tags | suggestion: sailing, open-world, exploration, desert, 3d, relaxing, pirates, low-poly, atmospheric, controller | itch allows a limited number (check the form's limit); taken from the Steam tag list. |
| AI generation disclosure | Yes, **Code only** (after Q432 + Q433 are done) | Section 4. |
| Inputs / accessibility | Keyboard, mouse, gamepad (DualSense, Xbox, Switch), touchscreen | |
| Embed size / fullscreen button | (decide with Q390) | The itch iframe test checks size, fullscreen, gamepad and rumble. |

## 3. Description: facts for Pavel to write from

The description is player-facing text, so Pavel writes it himself (Q432). These are only the facts it can draw on (the Steam draft in
`marketing/steam/store-page.md` section 2 was written by Claude and cannot be reused as it is):

- A sand ship sails a desert world; dunes, flats, badlands, green regions, forests, rock villages, lighthouses.
- Restore villages and docks: the world starts degraded and the player builds it back up.
- Traders, trains, pirates (Standoff battles, turn by turn), animals, a day/night cycle with storms.
- Find the Shifting Village, which moves.
- Made for a controller; keyboard, mouse and touch also work.
- Free edition built from an MIT-licensed codebase; music is public-domain classical piano; 3D models are Kenney's CC0 packs.

## 4. AI disclosure

itch's form (seen 2026-11-18): "What kind of AI generated content is used?" with four boxes, **Graphics**, **Sounds**,
**Text & Dialog**, **Code**, and an optional public "Statement of AI usage".

**Target answer:** tick **Code** only. Graphics, Sounds and Text & Dialog stay unticked, which is honest only once sections 5a and 5b are done.

What counts as what (Pavel's rulings, 2026-11-18):
- **Code:** written with Claude under Pavel's direction. Ticked.
- **Screenshots, store images, trailer:** NOT AI-generated content. They are captures of the game, made by tools that happen to be written with AI.
- **Graphics:** Kenney CC0 models, UI and icons (human-made). Code-drawn icons and the sail logos are on the must-replace list (5b).
- **Sounds:** Kenney CC0 menu clips; music = public-domain scores played with a CC0 piano soundfont.
- **Text & Dialog:** rewritten by Pavel (5a).

**Statement of AI usage** (DRAFT by Claude; Pavel rewrites it in his own words, since it is public text):

> The code was written with an AI coding assistant (Claude), directed and tested by me. The art (Kenney's CC0 packs), the music
> (public-domain piano pieces) and all the text are not AI-generated.

## 5. Must replace by December 1

### 5a. Text (Pavel writes; Q432)

- Everything in `src/content/` (20 files: names, dialogue, quests, book, map legend, About, menus, logo names, ...). Each file is
  marked PLACEHOLDER; the check in Q432 finds what is left.
- Player-visible strings still outside `src/content/` (menu rows, controls help, messages): Claude moves them into `src/content/`
  first, then they join the list above.
- The itch description, tagline and AI statement (sections 3, 4).
- After the rewrite: any new player-facing text is written by Pavel, or it is marked placeholder and blocks the release.

### 5b. Icons and sail logos (Q433)

Replace with icons picked from Kenney packs (`~/code/kenney/kenney_game-icons`, `kenney_board-game-icons`, `kenney_ui-pack*`, ...).
Claude replaces what has a good Kenney match; Pavel picks where there is a choice.

| What | Where it is today | Today's source |
|---|---|---|
| App / browser icons (192, 512 px) | `public/icon-192.png`, `public/icon-512.png` | A plain sand-coloured square written by `tools/make-icons.mjs` |
| Map and minimap symbols (~22): village, ship arrow, aboard, stranded, rock village, lighthouse, forest post, train, rail dot, waypoint, cursor, north arrow, trader, pirate, warning, ghost, wind, animals | `src/ui/mapSymbols.ts` | Drawn in code (vector shapes) |
| Battle stat icons: morale flag, hull, sails, guns, crew | `src/ui/battle.ts` `icon()` | Drawn in code |
| Music button speaker (on / muted) | `src/ui/touchOverlay.ts` `drawSpeaker()` | Drawn in code |
| Sail logos (25 emblems) | `public/assets/logos/`, `src/sim/logos.ts` | Already Kenney (board-game-icons 20, game-icons 5); the game adds a dark rim and the tint. Pavel picks the final set. |
| Loading screen's little sail boat | `src/ui/loading.ts` | Drawn in code |
| Battle Action bolts (top bar pips, button costs) | `src/ui/battle.ts` `actionIcon()` | Drawn in code |

**Done 2026-11-18 (Q433, uncommitted):** every row above except the sail logos now uses a Kenney icon (`src/ui/icons.ts`, files in
`public/assets/ui-icons/`): house = structure_house, aboard = pawn, rock village = structure_wall, lighthouse = structure_tower, forest
post and loading sail = flag_triangle, waypoint and battle sails = flag_square, north = direction_n, ship and wind = arrowUp, trade
ships / pirates / rim pointers = up, pirate warning = warning, cursor = crosshair036 (Crosshair Pack), morale = award, hull = shield,
guns = exploding, crew = pawns, Action = bolt_gold (Space Shooter Remastered), Pause = pause, music = audioOn / audioOff, app icon =
flag_triangle on sand (`tools/make-icons.mjs`). Kept as plain geometry (not pictures): dots (stranded, animals, rail), route dashes,
the pirate-route band, train bars, ground swatches, the ghost's glow, the minimap rim and its N disc, the HUD wind compass (ring,
triangle, arrow whose length is the wind speed), the touch stick and lever. Pavel can swap any icon by changing `ICON_FILES`.

Not replaced (counted as code or as Kenney art):
- Speaker portraits (`public/assets/portraits/`): Kenney character models rendered by `tools/bake-portraits.mjs`. **Not AI graphics**
  (Pavel, 2026-11-18: "those are image of models setup along specific rules by the tool, and the tool is not AI, the tool was just
  written by AI").
- Procedural world visuals (terrain, sky, tornado, sand, fog, particles) and procedural sounds (wind, engine, scrape, trains) are made
  by the game's code while it runs, along fixed rules. By the same principle they count as Code, not Graphics / Sounds (Claude's
  reading of the portrait ruling; Pavel has not objected).

**The principle (Pavel, 2026-11-18):** output of a rule-following tool or of the game's code is not AI-generated content, even when
an AI wrote that tool or code. Only content an AI itself produced (text, drawn icons) counts.

## 6. Images, video, uploads

| itch slot | Size | Source | Queue |
|---|---|---|---|
| Cover image | 630x500 recommended (315x250 minimum; check the form) | Pavel, photo editor | Q344 |
| Screenshots | 1920x1080, `marketing/itch/screenshots/` (generated, git-ignored; from `marketing/shots.json`: add, drop or reorder shots there) | `npm run shots -- --store itch` | Q430 |
| Gameplay video / trailer | YouTube or Vimeo link | scripted capture + ffmpeg | Q345 |
| Upload: HTML5 zip | `npm run itch:zip` (today, local); later the CI build job, linked from code.fuzzyworld.net | Q431 |
| Background / banner (optional) | | later | |

## 7. Open decisions (Pavel)

1. Genre, tags, custom noun (section 2).
2. Release status and pricing (section 2).
3. The final sail-logo set (5b).
(Settled 2026-11-18: portraits and procedural visuals / sounds are not AI content; see 5b.)
