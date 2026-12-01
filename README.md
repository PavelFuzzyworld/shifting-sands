# Shifting Sands

Sail a sand ship across a living desert, bring its villages back to life, and end the pirates' hold on the south-west.

A [Game Off 2026](https://itch.io/jam/game-off-2026) entry (theme: **SHIFT**): **[rate the jam entry on itch.io](https://itch.io/jam/game-off-2026/rate/5469672)**. Built for a controller first (PS5 DualSense, with rumble), then the keyboard, and it plays on a phone too.

![A sailboat crossing the dunes at dusk](docs/images/dunes-dusk.jpg)

**▶ Play it in the browser: [pavelfuzzyworld.itch.io/shifting-sands](https://pavelfuzzyworld.itch.io/shifting-sands)**

Version **1.0.0** (2026-12-01).

💻 **Source code: [github.com/PavelFuzzyworld/shifting-sands](https://github.com/PavelFuzzyworld/shifting-sands)** (MIT).

📓 **[Developer diary](docs/releases/)**: every release, with pictures of what changed and why. The full list of changes: [CHANGELOG.md](CHANGELOG.md).

## What you do

- 🏠 **A new start.** An opening shows your home village whole and busy before the storm hits. *Storms from the south-west wreck the home village, and the mayor sends you out in a sailboat to find out what happened and help the world heal.*
- ⛵ **Sail the desert.** Dunes, flats, badlands and green lands, islands of rock, houseboat villages, forests, and a day that turns into night every 8 minutes.
- 🧍 **Bring people home.** Stranded travelers wait out in the sand. Take them aboard, carry them to their village, and earn coins.
- 🏘️ **Rebuild the villages.** Carry lumber to build new docks, and watch the trade ships come and go. Talking in a village takes a single press; only choices that commit you (a quest, a purchase, a hire) need a hold.
- 📦 **Ferry supplies.** Buy supplies at the Store in one village and sell them in another that trades, for a profit that grows with the distance and your crew's Trader skill.
- 🧭 **Hire a crew.** Spend points on four skills (Pilot, Fighter, Trader, Engineer) and hire villagers at the Inn, each with their own skills and traits. Pirate crews have skills too.
- 🔭 **Look through the spyglass.** Time stands still while you look; it names what is in the middle. Once Harold lends you his camera, take photos for your Logbook, and the Mayors ask for photographs of ships, herds, cats, the fallen lighthouse, the ghost ship and more, and pay for them. Ten gold trophies are hidden around the world: photograph them too.
- 🗼 **Relight the lighthouses.** Both lighthouses have gone dark and one has fallen apart. Bring lumber and the builder, Otto, to rebuild it, and take the old keeper, Walter, to the other one at night. With both lit, the storm in the south-west eases to a light one and the pirates' line of ships leaves.
- 🚢 **Buy ships.** The Harbor master sells three ships; every ship you buy stays yours, and switching between them at a dock is free.
- 🏴‍☠️ **Face the pirates.** A pirate ship that catches you starts a fight in real time: both ships keep sailing and shooting, and you press Square to pause and aim at its sails, crew, guns or hull (the cannons only reach where they point: lines on the sand show where the odds change). The pirates' line in the south-west attacks only ships that sail right into its storm.
- 🏰 **Take the pirates' base.** Once the storm has eased, three named pirate ships guard the south-west, and behind them the pirates' base, whose cannons fire on anything in reach. Sink the three named ships, then break its walls and it crumbles; then the storm ends, the credits play over a flight around the world, and you sail on in free play.
- 🏁 **Race.** Each village has a race course of gates (they appear when you ask the Mayor to race; the start gate has an arrow pointing at it). The Mayor lets you race it for a Bronze, Silver or Gold medal (the times fit your ship, and a good crew helps), and asks for each medal in turn: accept the request, win the medal, then report back to be paid.
- 🌪️ **Ride out dust storms.** Four kinds, from a short Squall to the rare Fury, a whirlwind that can lift your ship and drop it further on. Ships, people and pirates react to them, and the music changes inside.
- 🗺️ **Explore.** Dig up finds half-buried in the sand, and mark the map with a waypoint.
- 🎵 **Live music.** Public-domain pieces played live in the browser, on instruments that change with the region you sail through; fights have pieces of their own.
- 📖 **Fill the Almanac.** Everything you meet, from big cats to the ghost ship, gets an entry with a picture in your Logbook.

## Screenshots

| | |
|---|---|
| ![The home village at noon, with trade ships at the dock](docs/images/harbor-noon.jpg) | ![A village at night, lit by lanterns](docs/images/village-night.jpg) |
| A busy harbor at noon | Villages light up at night |
| ![The targeting panel of a real-time fight against a pirate ship](docs/images/fight.jpg) | ![The village menu while docked](docs/images/village-menu.jpg) |
| Aiming at a pirate ship: the parchment panel, the part labels, and the cannons' ranges as lines on the sand | Docked: the village menu (a press to choose; held only for choices that commit you) |
| ![The rebuilt lighthouse sweeping its beam at night](docs/images/lighthouse.jpg) | ![The first view of a newly found village](docs/images/village-tour.jpg) |
| The rebuilt lighthouse at night | Finding a new village |
| ![The world map, drawn on parchment, with its legend](docs/images/world-map.jpg) | ![The mayor's opening conversation at the home village](docs/images/new-game.jpg) |
| The world map | After the opening's storm: the mayor sends you out |
| ![The Almanac in the Logbook, open at the big cats entry with its picture](docs/images/almanac.jpg) | ![The game on a phone: the minimap, four buttons, the spyglass button and the throttle lever](docs/images/phone.jpg) |
| The Almanac: an entry for everything you meet | On a phone: a clean screen, help on the ? button |
| ![A dust storm's wall rolling towards the ship](docs/images/storm.jpg) | ![The big houseboat village at night, its windows and torches lit](docs/images/houseboats.jpg) |
| A dust storm coming | A houseboat village at night |
| ![On a race course: the timer running and the next mark lit gold](docs/images/race.jpg) | |
| Racing a village's course | |

The README pictures are made by `npm run readme:images` (eleven from the Steam shots, `npm run steam:shots`, described in `marketing/shots.json`, plus three of its own).

## Controls

The main controls. **[docs/controls.md](docs/controls.md)** has every control, including the menus, the map, the targeting panel and touch.

| Action | DualSense | Keyboard | Phone |
|---|---|---|---|
| Steer | left stick | Left / Right arrows | drag on the left of the screen |
| Throttle | R2 | Up / W | the lever on the right edge (stays where you leave it) |
| Brake | L2 | Down / S / Space | the lever below the notch |
| Look around | right stick | drag with the mouse | drag on a free area |
| Camera back behind the ship | - | R | - |
| Spyglass (time stands still; names what is in the middle) | R3 | Y | Glass button |
| Photo (in the spyglass, once Harold has given you a camera) | Square | F | Photo button |
| Help labels for every control | - | - | ? button |
| Interact (take aboard, dock, dig, ...) | Cross (hold) | E or Enter (hold) | the button that appears |
| World map | touchpad press | M | Map button |
| Logbook (quests, Almanac and more) | R1 | Q | Book button |
| Pause menu | Options | P or Esc | Pause button |
| Zoom | D-pad up / down | `=` / `-`, mouse wheel | pinch |
| Ship lanterns (auto / on / off) | D-pad left | N | pause menu, Display tab |
| Next piece of music | D-pad right | C | - |

## Run it locally

```sh
npm install
npm run dev     # http://localhost:5173
npm test        # the quick test tier, about 80 s
```

More commands, the test tiers, the test scenes (`?scene=<name>`) and the source layout: **[docs/develop.md](docs/develop.md)**.

## How it works

The detailed notes on each part of the game:

| Document | What it covers |
|---|---|
| [docs/controls.md](docs/controls.md) | Every control, with the details behind each one |
| [docs/world.md](docs/world.md) | Villages, rock villages, lighthouses, the pirates' base, Edith, rifts, race courses, people, animals, sound, the minimap, ship effects, day and night, weather, dust storms, finds |
| [docs/traffic.md](docs/traffic.md) | Trade ships, liners, skiffs, the ghost ship, docks and berthing, sail logos, the trains of the Ridge Line |
| [docs/gameplay.md](docs/gameplay.md) | Menus, the opening, the sailboat and coins, the fight and pirates, the named pirate ships, the base fight and the ending, docking and scenes, messages, screen layout |
| [docs/develop.md](docs/develop.md) | Commands, tools, versions and releases, the performance monitor, test scenes, source layout |
| [docs/upgrades.md](docs/upgrades.md) | What coins will buy, and the pacing target |
| [decisions.md](decisions.md) | What has been decided and measured, and why |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each version |
| [docs/art-provenance.md](docs/art-provenance.md) | Where every asset comes from, and its licence |

## Credits and licence
**Attribution (required):** the controller line drawings in `public/assets/controller-art/` are "Controller style 1, 3 and 5" by [xUMR](https://opengameart.org/users/xumr) on OpenGameArt, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (sources: [style 1](https://opengameart.org/content/controller-style-1), [style 3](https://opengameart.org/content/controller-style-3), [style 5](https://opengameart.org/content/controller-style-5)); scaled and trimmed, otherwise unchanged (see `public/assets/controller-art/LICENSE.txt`).

Code: MIT (see `LICENSE`), written with Claude Code (Anthropic) under Pavel's direction. 3D models, button glyphs, menu sprites and the menu click sounds: [Kenney](https://kenney.nl) Pirate Kit, Watercraft Pack (the trade ships and, since Q317, the trains: houseboats, ferries, tugs, cargo ships), Input Prompts, UI Pack - RPG Expansion, UI Pack, New Platformer Pack (the coin icon), Board Game Icons and Game Icons (sail logos and UI icons), Crosshair Pack (the map cursor) and Space Shooter Remastered, Mobile Controls (the touch buttons and steer stick) (the battle's Action bolt), all CC0 (the text is set in Fraunces and the titles in Special Elite since 2026-11-24, see Fonts below; the menus used the device's own font from 2026-11-16 to then) (`docs/art-provenance.md`); the speaker portraits are renders of the CC0 Kenney Mini Characters, made by `tools/bake-portraits.mjs`. Music: Claude Debussy, "Reverie" (public domain), from a public-domain MuseScore transcription, and Ludwig van Beethoven, Piano Sonata No. 17, 2nd movement (public domain), from the [Mutopia Project](https://www.mutopiaproject.org) score by Stelios Samelis (public domain); Dora Pejačević, Gondellied Op. 4 (score by Stjepan Brbot), Franz Schubert, Impromptu D 899 No. 3 (score by Ph. Raynaud), and Beethoven, "Pathétique" Sonata, 2nd movement (score by Chris Sawer), all public domain Mutopia scores; for fights, Felix Mendelssohn, Scherzo Op. 16 No. 2 and Song without Words Op. 19 No. 5 (scores by Andrew C. Norman and Neil Puttock), public domain Mutopia scores played on strings; Mendelssohn, Venetian Boat Song Op. 19 No. 6, score by Ryan Prince, Mutopia Project, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) (rendered to audio); Robert Schumann, Romanze Op. 28 No. 2 (score by Rune Zedeler), Scott Joplin, Solace (score by Magnus Lewis-Smith), Beethoven, Piano Sonata No. 25, 2nd movement (score by Stelios Samelis), Louis Moreau Gottschalk, The Dying Swan, and Schubert, Impromptu D 935 No. 2 (score by Ph. Raynaud), all public domain Mutopia scores; all played with the FreePats [Upright Piano KW](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html#UprightKW) soundfont (CC0); the instruments other than the piano (harp, choir, flute, oboe, and since Q778 strings, violin, cello, pizzicato, guitar, sitar, pan flute, ocarina, kalimba, accordion, clarinet, bassoon, horn, recorder, celesta, music box, vibraphone, marimba and harpsichord; the music changes instrument by area, Q350) come from the [FluidR3_GM](https://packages.debian.org/fluid-soundfont-gm) soundfont, Copyright 2000-2002, 2008 Frank Wen, 2008 Toby Smithe, MIT License. Fonts: the text is set in [Fraunces](https://fonts.google.com/specimen/Fraunces), Copyright 2020 The Fraunces Project Authors ([github.com/undercasetype/Fraunces](https://github.com/undercasetype/Fraunces)), [SIL Open Font License 1.1](https://openfontlicense.org), and the big titles in [Special Elite](https://fonts.google.com/specimen/Special+Elite), Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI), [Apache License 2.0](http://www.apache.org/licenses/LICENSE-2.0) (both via Fontsource; the licences and notices ship as `public/assets/licenses/fraunces.txt` and `special-elite.txt`). Engine: [LittleJS](https://github.com/KilledByAPixel/LittleJS) by Frank Force (MIT; its licence notice ships as `public/assets/licenses/littlejs.txt`; its logo is drawn in the opening's credits). The opening also shows the [Game Off 2026](https://itch.io/jam/game-off-2026) jam's logo (GitHub's artwork; see `docs/art-provenance.md`).

**Licence rule (Q352, `decisions.md`):** Claude is the only paid service. Everything in this repo (the free edition) is public domain / CC0 or under a licence whose only condition is credit (MIT, BSD, Apache-2.0, CC BY; and, for fonts only, the SIL OFL 1.1), credited here, on the pause menu's About tab and in `docs/art-provenance.md`. No ShareAlike / copyleft, NonCommercial or NoDerivatives content. One exception, by Pavel's decision (2026-12-01): the Game Off 2026 jam logo in the opening, which has no licence; it is removed if anyone objects (`docs/art-provenance.md`). Build-only tools (fluidsynth, ffmpeg, music21, wasm-media-encoders) may have any open-source licence. The live music (Q349) is played by [spessasynth_lib](https://github.com/spessasus/spessasynth_lib) (Apache-2.0, licence text in `public/assets/licenses/spessasynth.txt`) from the pieces' MIDI files and the FreePats piano soundfont (CC0) compressed to Ogg Vorbis.

**Editions (Q392, `decisions.md`):** this repo is the free edition: the itch.io jam game and, later, the Steam demo. A paid full edition is built from the same MIT code in a separate private repo that adds licensed content and features (better performance, HD models). Nothing paid, and nothing outside the licence rule above, ever goes in this repo.
