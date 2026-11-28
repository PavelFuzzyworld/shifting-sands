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
| 6 | Cover image | Pavel picks (or makes his own) | 2026-11-28: three 630x500 candidates in `marketing/itch/`: `itch-cover.png` (dusk + title, Claude's pick), `itch-cover-night.png` (night village + title), `itch-cover-plain.png` (dusk, no title); made by `npm run shots -- --store steam art-dusk art-night itch-cover itch-cover-night itch-cover-plain` | Q344 |
| 7 | Screenshots | Claude (spec file + tool) | 2026-11-28 (Pavel: itch recommends 3-5): FIVE, in upload order: 08-dunes-dusk, 04-harbor-noon, 03-standoff, 12-train-ride, 07-lighthouse; `npm run shots -- --store itch` writes them at 1920x1080 into `marketing/itch/screenshots/` (made on demand, not committed), spec `marketing/shots.json`. Left out: shots with dialogue or menu text (placeholder words until Q432), dark or weak ones | Q430 |
| 8 | Gameplay video / trailer | Claude (scripted) | not started | Q345 |
| 9 | Upload (HTML5 zip) | Claude (CI build, code.fw link) | local zip done 2026-11-26: `npm run itch:zip` -> `dist-itch-zip/shifting-sands-<version>-html5.zip` (main 2026-11-28: 582 files, 274 MB unpacked, 263 MB zipped; about 259 MB of it is music, mostly the Q350 area-instrument recordings; inside itch's limits of 1000 files / 500 MB unpacked / 200 MB a file / 1 GB upload); built on GitHub since 2026-11-28 (`.github/workflows/itch.yml`: every push to main -> a 30-day artifact of that commit (Q753), tags -> Release asset, Run workflow -> artifact; both download as the zip itself, ready for itch. Never upload a zip that holds another zip: itch takes each file inside at most 200 MB); since 2026-11-28 the workflow also uploads to itch with butler (channel `html5`, Q756): every push to main through 2026-12-01 (before 2026-12-02 00:00 UTC), version tags after. The first butler upload is a NEW file on the page: Pavel ticks "This file will be played in the browser" on it once and removes the hand-uploaded zip | Q431, Q390 |
| 10 | Genre, tags, custom noun, release status, pricing | Pavel decided 2026-11-28 (section 2) | done | Q429 |

## 2. Form fields

| Field | Value | Notes |
|---|---|---|
| Title | Shifting Sands | |
| Short description / tagline | (Pavel writes) | Shown under the title in listings. |
| Classification | Games | |
| Kind of project | HTML | Played in the browser; the zip from CI (section 6). |
| Release status | **In development** | Pavel, 2026-11-28. |
| Pricing | **No payments** | Pavel, 2026-11-28. Free edition = demo of the full edition (decisions.md "Editions"). |
| Custom noun | **game** (Pavel, 2026-11-28) | The word itch uses instead of "game", e.g. "Download this game". "demo" if the free-edition-as-demo plan also applies on itch. |
| Genre | **Adventure** (Pavel, 2026-11-28) | itch lets you pick one. Steam uses Adventure, Indie, Simulation. Check the exact list on the form. |
| Tags | **sailing, open-world, exploration, desert, 3d, relaxing, pirates, low-poly, atmospheric, controller** (Pavel, 2026-11-28) | itch allows a limited number (check the form's limit); taken from the Steam tag list. |
| AI generation disclosure | Yes, **Code only** (after Q432 + Q433 are done) | Section 4. |
| Inputs / accessibility | Keyboard, mouse, gamepad (DualSense, Xbox, Switch), touchscreen | |
| Embed options | Viewport 1280 x 720; Fullscreen button ON; Mobile friendly ON, orientation Landscape; Automatically start on page load OFF (click to launch); Enable scrollbars OFF; SharedArrayBuffer OFF | Claude's suggestion from Q390 (section 8). Click to launch means nobody downloads a 3D game just by opening the page; whether that click also lets sound start without a second click inside the game is untested (8b item 2). |

## 3. Description: facts for Pavel to write from

The description is player-facing text, so Pavel writes it himself (Q432). These are only the facts it can draw on (the Steam draft in
`marketing/steam/store-page.md` section 2 was written by Claude and cannot be reused as it is):

- A sand ship sails a desert world; dunes, flats, badlands, green regions, forests, rock villages, lighthouses.
- Restore villages and docks: the world starts degraded and the player builds it back up.
- Traders, trains, pirates (Standoff battles, turn by turn), animals, a day/night cycle with storms.
- Find the Shifting Village, which moves.
- Made for a controller; keyboard, mouse and touch also work.
- Free edition built from an MIT-licensed codebase; music is public-domain classical piano; 3D models are Kenney's CC0 packs.

### Pavel's words

This is a [Game Off 2026](https://itch.io/jam/game-off-2026) entry (theme: **SHIFT**): Shifting Sands, a game where you sail a ship across a desert and try to bring balance to a wrecked world, while trying to find your way home.

This game was built for a controller first (tested on PS5 DualSense) uses in-browser generated music that changes as you travel across the multiple regions of the world. You have to find lost villagers, restore battered docks, fight pirates, and establish trade routes.

This game is coded by Claude Code, but all the graphical assets are open source, care of the good folks at [Kenney.nl](https://kenney.nl/), and the music is a dozen public domain pieces played in the browser.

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
| Cover image | 630x500 recommended, 315x250 minimum (itch: "used whenever itch.io wants to link to your project from another part of the site") | `marketing/itch/itch-cover.png` (or a candidate beside it, or Pavel's own) | Q344 |
| Screenshots | 1920x1080, `marketing/itch/screenshots/` (generated, git-ignored; from `marketing/shots.json`: add, drop or reorder shots there) | `npm run shots -- --store itch` | Q430 |
| Gameplay video / trailer | YouTube or Vimeo link | scripted capture + ffmpeg; BACKLOG (Pavel 2026-11-28) | Q345 |
| Upload: HTML5 zip | `npm run itch:zip` (local), or GitHub Actions: the "itch zip" workflow (every push to main builds that commit's zip as a 30-day artifact, Q753; a version tag attaches the zip to the GitHub Release; Run workflow keeps it as a 30-day artifact) | Q431 |
| Background / banner (optional) | | later | |

## 7. Open decisions (Pavel)

1. The final sail-logo set (5b).
(Settled 2026-11-28: genre Adventure, the 10 tags, noun "game", In development, No payments; section 2.)
(Settled 2026-11-18: portraits and procedural visuals / sounds are not AI content; see 5b.)

## 8. The iframe test (Q390)

itch plays an HTML5 game in an `<iframe>` served from a shared origin (`html-classic.itch.zone`), with a permission list
(`allow="autoplay; fullscreen *; ...; gamepad; gyroscope; accelerometer; ..."` and `allowfullscreen`).

### 8a. Local check (Claude, 2026-11-28): passed

`npm run build:itch && node tools/itch-frame-check.mjs` serves `dist-itch/` on one origin inside a page on another, with itch's iframe
attributes (1280 x 720 frame), in Chromium, Firefox and WebKit (Safari's engine), headless; it prints PASS / FAIL per browser and exits 1 on a failure. All three PASS:

| Check | Result |
|---|---|
| Boots inside the cross-origin frame, no errors | yes (2.4-3.7 s to the main menu) |
| Fullscreen allowed in the frame / the request works | yes / yes |
| Gamepad API allowed in the frame | yes (a real test only in Chromium: Firefox and WebKit do not enforce the gamepad permission). Chromium also survives an embed WITHOUT the gamepad permission. |
| Sound: suspended before the first click (browser rule on), running after it | yes |
| Saves survive a reload (coins 77 -> 77) | yes |
| Boots with the frame's storage BLOCKED (simulated by a script that makes localStorage, sessionStorage and indexedDB throw, as Chrome does with third-party cookies off; checked to be in effect) | yes, no errors (the game then just does not remember anything) |
| localStorage use at the start of a new game | 3 keys, about 220 characters, all prefixed `shifting-sands` (a long game saves more: traffic, map, trees; still far below the 5 MB) |

Facts that matter for the page (itch forum, staff + players, 2026): every itch HTML game shares the SAME origin, so localStorage
(about 5 MB per origin) is shared with every other itch game the player has played; a game that fills it breaks saves for all. Our
keys are all prefixed `shifting-sands` (no collisions). In Chrome with third-party cookies blocked, itch games get no storage at all (the
game still runs, see above); Safari and Firefox mostly PARTITION the frame's storage instead (saves work, kept per site), and Safari
may delete it after about 7 days without a visit (a "my save vanished" risk the local test cannot show). itch also offers the `html.itch.zone` domain as an opt-in; it is still one shared origin.

### 8b. On itch itself (Pavel): to do

Upload the zip (`npm run itch:zip`, file in `dist-itch-zip/`) to the draft project as "played in the browser", with the embed options
of section 2, keep the project as a Draft (only you can see it), then check:

1. DualSense in Chrome, Safari and Firefox: steering, buttons, and that rumble works (and stops).
2. Sound starts after the first click or key; music plays. Does itch's "Run game" click already start the sound, or does it need a second click inside the game?
3. The fullscreen button (itch's) and the game's own Fullscreen row both work; Esc leaves fullscreen.
4. Play a minute, reload the page, Resume: the ship, coins and map are as you left them (also in Safari).
5. On a phone (landscape): the touch controls, and that the page is not scrolled or zoomed.
6. How long the first load takes on your connection (the 3D models and the first music piece).

Tell Claude what fails; the results go into decisions.md (the S1 line).

Note: the published builds keep the test hooks (`window.__spike`), so anyone can, for example, give themselves coins from the browser console. Harmless for a free single-player game; it can be closed later if it matters.
