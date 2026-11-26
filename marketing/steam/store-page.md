# Shifting Sands: Steam "Coming soon" page kit (Q385)

DRAFT copy and placeholder images, made 2026-11-17. Pavel rewrites the words before they go public (Q304 rule); the capsules are screenshots
with the name over them, to be replaced by real key art later. Regenerate the images with
`npm run steam:shots` (or one image: `npm run steam:shots -- 03-standoff`; writes `screenshots/`, `art/`, `capsules/` here). The shots are described in `marketing/shots.json` (Q430), shared with the itch page.

## 1. What only Pavel can do (start TODAY: the paperwork is the slow part)

1. Sign in at https://partner.steamgames.com and finish the Steamworks registration: legal name and address, bank account, tax interview
   (W-9 as a US person), identity verification. Valve's own page says this can take 15-30 days; third-party guides report 2-7 business days.
   Unknown until it is done, so this is step 1.
2. Pay the Steam Direct fee: $100 per app (recouped after $1,000 adjusted gross revenue). This creates the app id and the store page draft.
   (If a Steamworks account already exists from Explodorama, Q30, skip to this step.)
3. Fill in the store page (texts below, images in this folder), the Content Survey (with the AI disclosure below), and click
   "Submit for review". Valve reviews the page: plan on 3-7 business days. When it passes, Pavel presses "Publish as Coming Soon".
4. Release itself is later: the page must be public as Coming Soon for at least 2 weeks before release, and the release can come at the
   earliest 30 days after the fee was paid (Valve's pages say 21 or 30 days; plan for 30).

Timeline to have the page up by December 1: registration + fee this week (by Nov 21), page submitted as soon as the app exists, review done
by about Nov 28 if the paperwork is quick. The paperwork is the risk; nothing in the game blocks it.

## 1b. Editions (Pavel, 2026-11-17; decisions.md "Editions")

One Steam app, two editions from one codebase:

- **Free edition = the Steam Demo** of this app (and the same game on itch.io, the Game Off 2026 entry). Built from the public MIT repo
  with the CC0 / public-domain / attribution-only assets (and, for the fonts, the SIL Open Font License: Fraunces). A Steam Demo costs no extra fee, lives on this page and sends players to the
  Wishlist button.
- **Full edition = the paid game** on this page. Built from a PRIVATE repo that pulls in the public one and adds the paid and
  proprietary-licensed content and the extra features: better performance, HD models, and later licensed music, paid art, translations, more writers' pirate stories,
  a bigger world, voice acting (none of it promised on the page until it exists).

So this Coming Soon page announces the full edition, and the free edition arrives as its demo.

## 2. Store texts (draft)

**Name:** Shifting Sands

**Short description** (Steam limit: 300 characters):
> Sail a sand ship across a living desert. A storm of sand has buried the world: row your dinghy home, win a sand ship, rebuild the docks
> and lighthouses village by village, face pirates in turn-based standoffs, and find the village that moves.

**About this game** (long description):
> The desert was perfect once. Villages traded along the dunes, lighthouses kept the sand at bay, and somewhere out there a village sailed
> on its own. Then the sand came down.
>
> You wake in a dinghy at dusk, in a storm of dust, with one light ahead: home.
>
> - **Sail the sand.** A ship that rides over dunes, scrapes past rocks and leaves trails that last for days. Day and night, dust storms,
>   lantern light.
> - **A living world.** Villagers sleep, work their gardens and cheer from the walls; trade ships, tugs and trains keep their own routes and
>   their own schedules; herds graze and big cats hunt.
> - **Rebuild it.** Bring lost travellers home, haul timber, build docks, reopen the trade routes and light the lighthouses.
> - **Standoffs.** Pirates on the trade routes: freeze the moment, pick the sails, the guns, the crew or the hull, and trade broadsides
>   turn by turn.
> - **Find the Shifting Village.** It moves. Find out where it goes.
>
> Made for a controller (DualSense, Xbox, Switch pads), also on keyboard and mouse.
>
> **Free and full editions.** The free edition (the demo, also on itch.io) is built from an open, MIT-licensed codebase. The full
> edition builds on that same code and adds more: better performance, HD models, and more to come.

**Release date:** "Coming soon" (no date yet; Pavel, 2026-11-17).

**Genres:** Adventure, Indie, Simulation (Steam's genre list).

**Tags** (pick up to 20; order matters, the top ones are the most prominent): Sailing, Open World, Exploration, Adventure, Desert,
Turn-Based Combat, Pirates, Relaxing, Cozy, Stylized, Low-poly, 3D, Singleplayer, Atmospheric, Day/Night Cycle, Building, Indie,
Controller, Casual, Colorful.

**Languages:** English (interface, no voice).

**Controller support:** Full controller support (the game is played on a DualSense first; Xbox and Switch layouts exist).

**System requirements** (draft; the game is a WebGL browser build today, the Steam build will wrap it):
- Minimum: 64-bit Windows 10 / macOS 12, a dual-core CPU, 4 GB RAM, any GPU with WebGL 2, 500 MB disk.
- Recommended: 8 GB RAM, a discrete or Apple-silicon GPU.
- Desktop wrapper: Electron (Pavel, 2026-11-17: "electron sounds good"; as for Explodorama Q41). Platforms to tick: Windows, macOS, Linux / Steam Deck.

## 3. AI disclosure (Content Survey, draft for Pavel to check)

Valve asks how AI was used, in two kinds: Pre-Generated (made with AI tools during development) and Live-Generated (made while the game runs).
Much of it is shown on the store page.

- **Pre-Generated: yes.** The game's code was written with an AI coding assistant (Claude) under the developer's direction; placeholder
  text (names, dialogue, quest text) was drafted with it and is being rewritten by the developer before release.
- (Full edition: re-check this survey when paid art, music or voices are added; it must describe every edition.)
- **Art and sound: not AI.** The 3D models, icons and UI are Kenney's CC0 asset packs (human-made). The music is public-domain classical
  scores played with a CC0 sampled piano.
- **Live-Generated: no.** Nothing is generated by AI while the game runs.

(Explodorama's note on the same policy: Q38 in `~/QUEUE.md`.)

itch.io asks the same question with four boxes (Graphics, Sounds, Text & Dialog, Code); the plan to tick only Code by Dec 1
(Pavel rewrites all text, code-drawn icons replaced by Kenney icons) is in `marketing/itch/itchio.md`. Update this section to match once done.

## 4. Images in this folder

| Steam slot | Size | File | Notes |
|---|---|---|---|
| Screenshots (at least 5, 16:9) | 1920x1080 | `screenshots/01-new-game.png` ... `08-dunes-dusk.png` | 8 shots; pick 5+ and the order |
| Header capsule | 920x430 | `capsules/header-capsule.png` | |
| Small capsule | 462x174 | `capsules/small-capsule.png` | name must stay readable |
| Main capsule | 1232x706 | `capsules/main-capsule.png` | |
| Vertical capsule | 748x896 | `capsules/vertical-capsule.png` | |
| Library capsule | 600x900 | `capsules/library-capsule.png` | |
| Library header | 920x430 | `capsules/library-header.png` | |
| Library hero | 3840x1240 | `capsules/library-hero.png` | no text (Steam rule) |
| Library logo | 1280x720 | `capsules/library-logo.png` | transparent PNG, the name only |
| Community icon | 184x184 / 32x32 | not made yet | |

Capsule rule (Valve): the game's name/logo must be on the store capsules, no review quotes or award badges, no UI over the art. The
capsule backgrounds are clean renders (`art/`, `?shot=clean`: no HUD). The screenshots show the game as played (HUD included), with the
test-scene caption and toasts hidden (`?shot`).

Sources for the sizes and timings (checked 2026-11-17; confirm in Steamworks before submitting):
https://partner.steamgames.com/doc/store/assets/standard , https://partner.steamgames.com/steamdirect
