# Gameplay systems

[Back to the README](../README.md)

Menus, the dinghy start, the sailboat and coins, the Standoff and pirates, scenes and docking, messages, icons and screen layout.

**Contents**

- [Main menu](#main-menu)
- [The dinghy start](#the-dinghy-start)
- [Messages and the coin icon](#messages-and-the-coin-icon)
- [UI icons](#ui-icons)
- [Upgrades](#upgrades)
- [The sailboat, travellers in the cargo, coins](#the-sailboat-travellers-in-the-cargo-coins)
- [The Standoff](#the-standoff)
- [Pirates in the world](#pirates-in-the-world)
- [First-arrival tour](#first-arrival-tour)
- [Start storm](#start-storm)
- [Value rows](#value-rows)
- [Active quest on taking it](#active-quest-on-taking-it)
- [Exit to main menu](#exit-to-main-menu)
- [Store images](#store-images)
- [Free sail - Utopia](#free-sail---utopia)
- [Speaker names](#speaker-names)
- [Auto-dock](#auto-dock)
- [Train lock-on](#train-lock-on)
- [Cinematic length](#cinematic-length)
- [Camera cuts](#camera-cuts)
- [Screen layout](#screen-layout)


### Main menu

(Q373; `src/sim/titleMenu.ts` pure: rows, selection, the "press again" confirm, when it shows, layout; `src/ui/title.ts`; `src/main.ts` `stepTitleMenu`; words in `src/content/menu.ts` TITLE_TEXT; controls: controlMode `title` mode): the title screen over the frozen world, the ship where the save left it, the camera circling it slowly, the big "Shifting Sands" title, the rows in the Kenney UI panel and the version (and channel) small in the bottom right corner. Rows: a new player (no run save for the world seed, `hasSavedWorld` in `src/mapStore.ts`, read before the session can write one) sees **New game**; a returning player **Resume** (selected) and **New game** (press twice: it erases the save like the pause menu's Reset everything, `resetEverything`); a player who finished the story (`storyFinished`: false for now, `?story=done` previews it) also **Free roam** and **Race**, which toast "Coming soon" until they exist.

It shows on page load in free sailing, but not in a test scene (`?scene=`), not under a headless browser (`navigator.webdriver`: the screenshot tools expect to land in play; `?title` forces it, for screenshots, `node tools/screenshots.mjs title`), not with `?notitle`, and not on a reload of a tab that already got past it (sessionStorage) or that restores an open pause menu / map (Q313). While it is up nothing is saved (a first visit closed at the menu stays a first visit). Q374 (the opening cinematic) hooks into `startNewGame`.

### The dinghy start

(Q374 piece 1, Pavel 2026-11-17: "as an earlier piece, just start with the dinghy"; `src/sim/vessel.ts` pure, `TUNING.dinghy`, words in `src/content/vessel.ts`): the player sails a VESSEL, `'dinghy'`, `'sailboat'` (Q403, below) or `'ship'`, saved with the world (`shifting-sands:vessel:v1:seed<N>`; Reset everything clears it). A new game (main menu New game, Reset everything, or a brand-new player) starts in the DINGHY: the Kenney row boat (`row` in the hull table) with one rower (the helmsman's character), top speed 9 m/s (about a third of the ship's 28), one 1.7 m collision circle, one small lantern, no sails and no sail logo, the camera pole 20 m.

It starts at dusk (352 s into the day, just after sunset, so the village's lanterns are lit), 180 m (Q383; was 275) out from the home village on open sand (clear of every collider, with the village's lights in sight over the dunes), facing it. A world saved before the dinghy has no vessel entry (Q403: it now sails the sailboat). The dinghy can dock (auto-dock, Hold Interact) at any village; at the HOME village the village menu's first row is "Take the sailboat" (a placeholder until the story is written; was "Take the sand ship" until Q403): it switches the vessel to the sailboat (saved) at the dock.

The dinghy takes nobody aboard (near a camp it says "Your dinghy is too small to take anyone aboard") and loads no timber (the Load timber row is greyed, "too small"); the sail logo row is hidden. `?vessel=dinghy|sailboat|ship` forces a vessel for tests and screenshots (not saved; scenes sail the ship otherwise). `node tools/screenshots.mjs dinghy` writes screenshots/dinghy-*.png (start, reload, docked with the row, sailboat taken; desktop and touch 800x330). The dinghy is drawn by the fleet view like the skiffs; the sand ship's model is hidden.

### Messages and the coin icon

(Q412-Q414, Pavel 2026-11-17/18; `src/sim/messages.ts`, `notify` in `src/main.ts`): short messages no longer replace each other. In play they form a stack of at most 4 lines: the newest just above the prompt slot in the bottom band, the older ones pushed up toward the centre, dimmer and smaller with age (100 / 75 / 55 / 40 %); a fifth pushes the oldest out. Each stays long enough to read: 1.5 s + 1 s per 14 characters, 3.5 s at least and 9 s at most (`MESSAGES`); the same text said again while it shows stays longer instead of showing twice.

A long message wraps to at most 3 rows and the stack is built from each line's own height. Lines leave from the top: a newer line whose time is up waits until the older ones above it have gone. In a menu, a cinematic or Standoff top bar, the map, the pause menu and the main menu only the newest line shows, at the old toast place. Coins are a gold coin ICON (Kenney New Platformer Pack `hud_coin`, CC0) instead of the word: texts write `{coin}` (`src/content/money.ts` `withCoin`), and `src/ui/kit.ts` draws and measures it inside any menu or message text.

Screenshots: `node tools/q414-shots.mjs` (CHROME_PATH set) writes `screenshots/q414-messages-{desktop,touch}.png`.

### UI icons

(Q433, Pavel 2026-11-18; `src/ui/icons.ts`, files in `public/assets/ui-icons/` copied by `tools/copy-assets.mjs`): every PICTURE in the UI is a Kenney CC0 icon (board-game icons, game icons, crosshair pack, space shooter), tinted in the game and baked once per colour and size with an optional dark outline: the map / minimap / legend marks (village house, aboard pawn, rock-village wall, lighthouse tower, forest-post pennant, ship and wind arrows, trade / pirate pointers, waypoint flag, cursor crosshair, north arrow, pirate warning), the Standoff's stat icons and Action bolts, the Pause and music buttons, the loading screen's pennant and the app icon (`tools/make-icons.mjs`).

Plain geometry (dots, dashes, bars, rings, the ghost's glow) stays drawn in code. Why: the itch.io AI disclosure ticks only Code (`marketing/itch/itchio.md`).

### Upgrades

(design, Q407): everything coins will buy (ships, fittings, one-offs), its rules and the pacing target are in `docs/upgrades.md`; its tables are generated from `src/sim/upgrades.ts` (`npm run docs:upgrades`; `test/upgrades.test.ts` fails while the doc and the code differ). No shipyard in the game yet.

### The sailboat, travellers in the cargo, coins

(Q403 / Q405, Pavel 2026-11-17; `src/sim/vessel.ts` `vesselClass`, `src/sim/purse.ts`, `TUNING.sailboat`, `TUNING.money`; words in `src/content/vessel.ts` and `src/content/money.ts`; details and the numbers in decisions.md "Q403" and "Q405"): the home village's menu row is now **Take the sailboat** (it replaces "Take the sand ship"; a world saved with the sand ship moves to the sailboat, its old crew stay behind). The SAILBOAT is the Kenney `boat-sail-a` at scale 2: 15 m/s, 2 working spots (you and, later, one hand), 4 seats for travellers (two in the cabin, two in the bow), timber 2, one stern lantern, your sail logo on its sail; it has no cannons, so pirates do not notice it and no Standoff starts (the sand ship, 8 seats, 3 working spots, cannons, is the test scenes' and `?vessel=ship`'s). **Travellers ride in the cargo**: a traveller aboard steps off at the next dock that is neither their home village nor the one they boarded at (a toast "<name> stepped off at <village>", a News line); at their own village they stay for Bring travellers home.

The village menu's row **Take travellers aboard (n)** (only while some wait at that village; Up / Down + Cross, a click, a tap) takes them aboard again. **Coins** (no HUD counter): a village pays 40 for each of its people brought home; a village pays 15 for the timber load it builds a dock with (Q410: the hand-over row shows "+15" and the coin icon; there is no other timber sale, which closed a free-timber loop); a pirate's cargo (30) and a wreck (20) pay too (sand ship only). Shown in the book's Inventory (Coins) and Purse tab and in toasts; saved per world (`shifting-sands:purse:v1:seed<N>`), cleared by Reset everything, never saved in Utopia or scenes.

Not built yet: the pirates' hail for the unarmed boat, the village bar and the hired hands (the purse already splits income with them).

### The Standoff

(Q376, Pavel: "use a VATS system to target frozen enemies, highlight areas to attack ... opponents always do actions after the player. so it's turn-based, with VATS targeting, until someone gives up or dies"; placeholder names Standoff / Sighting / Actions (was Orders, Q399) in `src/content/battle.ts`): a turn-based fight with a pirate ship, playable so far in the test scenes `battle`, `battle-near-win` and `battle-near-loss` (noon, flat dunes, your ship stopped, the pirate 28 m to starboard, the Standoff opens on the first tick; the world clock is frozen while it lasts: `freeze.battle`).

Rules (pure, tested): `src/sim/battle.ts` (parts, hit chances, Orders, Fire / Brace / Patch / Hail / Yield, the pirates' plan, dice from the seed), `battleSetup.ts` (poses, part anchors), `battleShow.ts` (timed beats, cannon arc, label spreading), `battleUi.ts` (the selection by pad / keys / mouse / touch), `battleRun.ts` (the played fight: the state the screen shows follows the show beat by beat; skipping keeps the truth), `battleLayout.ts` (the bars, buttons and labels' rectangles; fits 800x330 and 1280x720, touch buttons >= 44 px).

Picture: `src/render/battleView.ts` (the pirate as its own object, cannons on both ships, the aimed part pulses warm with a glow, a lost sail is gone, a silenced gun is dark, a lost sailor is gone, cannon ball along its arc, muzzle flash, smoke, sparks, wood chips, the sand splash of a miss, sinking over 3 s) and `src/ui/battle.ts` (labels over the parts, the top bar with the turn caption and the Actions bolts, both ships' status panels, the action strip, the footer). The Sighting camera looks over your stern at the pirate (`TUNING.battle.cam`).

Slice 2 (below) put it in the world; not built yet: Break away, helm and colours, the quest (slice 3, Q281).

### Pirates in the world

(Q376 slice 2; placeholder words in `src/content/battle.ts`): three bands (`TUNING.pirates.bands`; one ship each, pirateSmall / pirateMedium) patrol the middle of trade-route legs, deterministic from the world seed, saved with the world (`shifting-sands:pirates:v1:seed<N>`, `src/sim/pirates.ts`). They are simulated agents: they steer like the traders and runners (arc chooser, push-out), give way to the player, the traders, the skiffs, the runners, each other and the train cars, keep to open water, and are slower than the sand ship (5 / 5.5 m/s against 8.5 at the lowest throttle step), so a fight can always be avoided. **Hunted by sight, not radar:** a pirate notices the player, and shows on the minimap and the world map, only while it is in sight (within 260 m, less in dust, with a clear line over the ground from the camera's height to its mast); its mark is a red arrow that fades out 8 s after it is lost; routes where a pirate was seen are remembered (saved) and shaded red with a warning mark on the world map; the first sight of a band adds "Pirate sighted near <village>" to the News tab. **Away from the keyboard** (Q441, `src/sim/afk.ts`, `TUNING.afk`): in free sailing, while the ship is nearly still (under 1.5 m/s) and after 30 s without any input (a key, the mouse, a touch, a pad button or a stick pushed past 0.3) pirates stop hunting you (a stalker turns back to its patrol, none starts a Standoff), and after 3 minutes the game pauses itself (an automatic pause, like hiding the tab: not saved as your pause); test scenes ignore it.

A pirate that sees the ship within 190 m stalks it (it gives up beyond 300 m or after 110 s) and at 35 m starts a Standoff; or HOLD Interact within 60 m to engage it yourself. The player always takes the first turn. The dinghy is ignored (pirates keep patrolling past it and no fight can start). The Standoff opens with the ship braking; then both ships stay where they are and turn broadside to each other (Q402; the camera pulls back when they lie far apart). There is no room check any more ("No room to fight here" is gone).

The ends: the pirate sinks (its wreck, the Pirate Kit model, stays: tap it once for 1 timber), it surrenders (Take their cargo: 1 timber, once per band, or Let them go; either way it flees: it can no longer be engaged, and once out of sight with you over 120 m away it vanishes to the far end of its route and lies low for 5 minutes, Q398), a draw (it flees the same way), or you lose (yielding or a sunk hull): the screen fades to black, the pirates take your timber, and you wake docked at the last found village with a dock, hull mended; crew hit in a fight fall overboard and always come back. **A lost fight scatters everyone aboard** (Q395, Pavel: "the crew and travellers stranded, but let's also make it possible for some to have been picked up"; `src/sim/scatter.ts`; replaces the old rule "losing never costs travellers; the crew always comes back"): the three crew AND every rescued traveller aboard each get their own dice (from the world seed, the number of losses and who they are): `TUNING.pirates.scatter.pickedUp` 0.35 = picked up and waiting at a village (a traveller then, 40 % of the time, at their own village, so they simply count as home; else at another found village with a dock; a crew member at a found village with a dock), otherwise STRANDED 120-500 m from the fight on open ground (never in rock, a forest, a village or off the world).

A stranded traveller is a camp again (the same person, a new place: the maps, the minimap marks, Take aboard, the quests Find <village>'s lost / Bring n home all work; no camp props), a stranded crew member a camp of their own (taken aboard like a traveller, they rejoin the CREW and take their old place on the deck). Someone waiting at a village comes aboard on their own when the ship lies at that dock (a toast; a traveller only while the deck has room). The ship's book shows it: Personnel lists a crew member as "missing in the desert" or "waiting at <village>" (and the scattered travellers after the others), the Quests tab adds "Find your crew" and "Pick up <name> at <village>", the News tab "Scattered: n picked up, m lost" and "Crew back aboard at <village>".

While crew are missing their figures are off the deck and the Standoff's player crew stat is the crew aboard (fewer Actions, never under 1; with nobody aboard you still fight). Saved per world seed (`shifting-sands:scatter:v1:seed<N>`, with the rescue), never in Utopia or test scenes. **The outcome scene** (Q395, `src/sim/outcomeScene.ts`, `src/ui/outcome.ts`, words in `src/content/outcome.ts`): after the outcome screen a win ("The pirate ship goes down"), a surrender ("You took their cargo: n timber" / "You let them go") or a draw plays one line; a loss plays three over the black ("Your ship is overrun", "The pirates take your timber", "Your crew and passengers are scattered across the sands"), the world changes, then at the village "You wake in <village>. Your ship was dragged into port, battered" and the summary "n of your people were picked up and are waiting at <villages>; m are lost in the desert".

Only the scene is dramatic: the rules still repair the ship at the village. Your ship's cannons stand on its deck all the time (`src/render/shipGuns.ts`). **Hull health** (Q357, Q359): a persistent stat (`hull` in the run save, an optional field, no version bump), shown in the book's Ship tab, carried into each Standoff, kept as the fight left it, repaired free at any dock (village menu: Repair the hull; the train menu's Repair row). A fight in progress is saved after every action (`shifting-sands:battle:v1:seed<N>`, always at your turn or over; the dice come from the saved counter) so a reload neither escapes it nor re-rolls it.

Nothing is saved in Utopia or in a test scene (they keep their pirates in memory). Test scenes: `battle-approach`, `pirate-sight`. Modules: `src/sim/pirates.ts`, `src/sim/encounter.ts`, wiring in `src/main.ts` (`beginEncounter` / `stepEncounter` / `openWorldBattle` / `resolveBattle` / `wakeUp`), `src/render/wrecks.ts`.

### First-arrival tour

(Q375, `src/sim/arrivalTour.ts`): finding a village in free sailing plays a 7.5 s letterboxed scene: three camera shots of the village (harbour side, a flank, the land side) with its name in big white letters. Skip (Circle / Backspace / SKIP) ends it. Found while a menu, the map or another scene is up, the tour waits until they close. Test scenes show the old 'Arrived at' toast instead. `node tools/screenshots.mjs arrival`.

### Start storm

(Q383): while you sail the dinghy at the start, thick dust clouds cover the world except a clear tunnel from your boat to the home village; they fade once you take the sailboat.

### Value rows

(Q380, Q382): rows with arrows in the village menu (the logo screen's Emblem and Colour, Load X timber) change with Left / Right (D-pad, arrow keys, A / D) or a tap / click on an arrow. Load X timber loads that many (1 by default, up to the room in the hold), one log each in the scene.

### Active quest on taking it

(Q381): taking on a timber job sets the waypoint of its first step and a hint names the Quests button (R1 / Q / QUEST; it opens the ship's book, Q384).

### Exit to main menu

(Q379): the pause menu's Game tab, second row: saves the world and shows the main menu (Resume / New game). From a test scene or Utopia it loads the plain game with the main menu.

### Store images

(Q385): `npm run steam:shots` renders the Steam page's 1920x1080 screenshots and capsule images into `marketing/steam/` (`?shot` hides the test-scene caption and toasts, `?shot=clean` hides every bit of HUD); the draft store texts and the submission checklist are in `marketing/steam/store-page.md`.

### Free sail - Utopia

(Q378, local runs only): under `npm run dev` the main menu has a last row, Free sail - Utopia: free sailing in the perfect world (every dock built) in the sand ship, nothing saved (its dock progress lives in memory only) (`?utopia&vessel=ship&notitle`; load the page without `?utopia` to go back).

### Speaker names

(Q377, `src/sim/speakerTag.ts`): whoever speaks in a scene caption is shown with their village's logo and their name in bold in their job's colour: mayor gold, merchant (storekeeper) green, mechanic orange, conductor sky blue, traveller lavender. The village menu's portrait plate uses the same colour and logo. Each village's mechanic (its docker) announces a new dock.

### Auto-dock

(Q302, forward-only since Q338; `src/sim/autodock.ts`, `dubins.ts`, `dockFlow.ts`, `dockCamera.ts`, `villageMenu.ts`; `src/ui/cinematic.ts`, `villageMenu.ts`): near a free built dock of a FOUND village (within 50 m at 4 m/s or less) the Interact button offers DOCK (the hint "Hold [button] to dock at <village>", the touch button reads DOCK). HOLD it about 2 s (a ring fills; letting go or going too fast cancels; if a trader takes the dock meanwhile, the hold turns into getting in line, below): a cinematic starts (black letterbox bars slide in, a caption in the bottom bar, the HUD hidden; only Pause and Skip work) and the ship takes itself to the dock.

It ALWAYS MOVES FORWARD and may come from either end of the lane: a smooth curve (arcs of 10-16 m radius, Dubins) to a lead-in point on the lane 26-38 m before the quay, from whichever end gives the shorter clear path, then straight on to the stop beside the quay (no stop between the curve and the run). Already on the lane before the quay and facing along it, it just drives on. The path is checked against every rock, palm, wall and pier before it starts (when there is none the HUD says so and shows no "Hold to dock"; where no curve fits, the autopilot first drives straight along the ship's own heading, either way, then docks).

The HUD likewise says why a dock is unusable: "Slow down to dock", "The dock is in use: slow down to get in line" (a trader holds it and the ship is too fast), "Finish boarding or landing first"; pressing Interact then toasts the same reason. All the words live in `src/content/dock.ts`, placeholders until Pavel rewrites them, Q304; other ships (traders, skiffs, trains' cars) are yielded to at run time (the autopilot stops and waits; after 4 s of being blocked the scene jumps to its end, a declared relocation).

The camera works in SHOTS with hard cuts between them (Q436): docking opens for 2 s (`TUNING.cine.cut`) low on the lane's open side ahead of the bow (the ship comes toward the camera), then cuts to the three-quarter view toward the stern, which dollies in and settles on the menu view. Then the VILLAGE MENU (the Kenney UI kit panel with rows, pad glyph footer and touch taps): Bring travellers home (n) / Trade (soon) / Talk (soon) / Undock; the world keeps running, no bars, the map and pause menu work. "Bring travellers home" puts the people of this village aboard ashore one after another (they walk to the quay of the dock you lie at); Undock plays the leaving scene: the ship drives straight on along the lane (about 40 m, less if something is in the way) and control comes back while it is moving; it opens with a high wide shot from the village side, then cuts to a low view ahead of the leaving ship that swings round behind it, so control comes back from the player's own camera.

After that the village offers nothing (no dock prompt, no Shout, no Home) until the ship has been more than 90 m from all its docks and dock sites and comes back (Pavel, 2026-11-18; `TUNING.dock.rearmRange`, `nearVillage` in `src/sim/dockFlow.ts`; Sail on after a Shout does the same; other villages are not affected). The dock is only offered while no trader lies in or heads for it (`blockingBerths`, `berthClaims`); the traders leave it alone while you use it. **Getting in line (Q365, Pavel 2026-11-16):** when the dock is in use and the ship is slow, the hint reads "Dock in use: hold to get in line at <village>" (the touch button reads LINE); hold Interact 2 s as for docking and a letterboxed time-lapse starts ("Waiting in line at <village>"): the ship brakes to a stop, the camera pulls back to look past it at the dock, and the world (traders, trains, villagers, animals, the clock) runs 8x as fast (`TUNING.dock.queueSpeed`; on a slow device the extra ticks stop after 8 ms an update, `queueBudgetMs`) while the player's ship holds the dock: ships still out at the hold point wait for it, ships already inside the hold range (they were in line first) go on and berth, the one lying there leaves.

Getting in line needs a way in like docking ("No clear way to the dock from here" otherwise) and is not offered while a boarding / landing walk runs, nor while the time is frozen (debug). As soon as the dock is free the normal docking scene brings the ship in. Skip runs the world faster still (at least 8x, then up to `queueSkipMs` of ticks an update) until then. The performance monitor ignores these frames. No cost and no time limit for the player (Pavel's no-time-limits rule), but the scene itself is capped (Pavel, 2026-11-17: "if things start to take too long, skip to the last 5 seconds of docking ... removing a stuck ship ... is fine"): after 8 real seconds in line (`TUNING.cine.max`) the game clears the dock (the ship lying there is moved out along its route, ships coming in go back to the hold point; `clearBerths` in `src/sim/traffic.ts`, declared relocations) and the ship docks, showing the docking's last 4.5 s.

Only if even that fails for 240 world seconds (`queueMax`) the player gets the ship back ("The dock is still in use: try again later"). Reloading while docked starts at the moor (DOCK is offered again at once and docks with no legs; then Undock). Scenes: `dock-approach`, `dock-approach-busy`, `dock-menu`, `dock-home`. `Skip` and `Undock` and the hold are all on the pad, keyboard and touch (controls table).

### Train lock-on

(Q312; `src/sim/trainDock.ts` pure state machine, `trainMenu.ts`, `dockCamera.ts` trainCamTarget, `dockFlow.ts` menuStep / stepBars / interactOffer, `timeFreeze.ts` menu flag, `trains.ts` carFrame / futureCarFrame / carDiscs; `src/ui/trainMenu.ts`; the words in `src/content/trains.ts`, placeholders, Q304): beside a moving train you can LOCK ONTO a car. Match it first (speed within 4 m/s of the train's 14, heading within 0.6 rad, 5-25 m to the side of a car's line, at most 20 m ahead of and 10 m behind the car's middle: the hint says what is wrong until you do), then HOLD Interact about 2 s.

The ship then flies itself in the CAR'S FRAME (the car's own turning carries it round): an eased cubic path from where it is (velocity relative to the car included) to rest beside the car at `max(5.4, widest hull of the car and its neighbours + 3.9)` m from its line (6.6 m beside a 2.7 m half-width hull: the ship's 2.4 m half width and 1.5 m clear), 3-8 s of which only the last 4.5 s are shown (`TUNING.cine.last`: a longer approach starts with the ship jumped along the path under a camera cut), letterbox bars and the Skip route as when docking (Circle / Backspace / SKIP).

The camera sits on the OUTER side of the ship so the train fills the view behind it. The path is checked ahead every 0.25 s against the car's predicted future frame and every tick against the static solids, the other ships and the cars; if the car jumps more than 12 m, the train sinks, or the hull would touch something, the lock aborts: the ship is free where it is at the velocity it had and the toast says "The train pulled away" (3 s before the next offer). LOCKED: the train menu, one per train (Q329: Talk / Passengers / Trade or Trade / Cargo / Talk, then Repair / Smuggle, all "soon", and Undock; no car numbers; mouse hover / click, touch taps, pad and keyboard like the village menu; Esc / Circle / Backspace go to Undock) and the WORLD IS FROZEN (train, traffic, villagers, clock, sky; spray and the train's rumble stop; Pavel, 2026-11-15: only the TRAIN menu freezes time, the village menu keeps running).

Undock runs the cinematic 2.5 s along the car's frame out to 13 m (19 m when the train will curve toward the ship's side in the next seconds), the world running again, then hands the ship back at the train's speed with 1.5 m/s outward and the bow turned 0.12 rad away. A reload saves the ship beside the car at the release gap at the train's speed (the flow is not saved). No new physical controls. Scenes `train-dock-approach`, `train-dock-freight`, `train-dock-menu`, `train-undock`; screenshots `node tools/screenshots.mjs train-dock`. Phase 1 only: Talk, Passengers, Trade and Cargo do nothing yet.

### Cinematic length

(`TUNING.cine`, Pavel 2026-11-16/17: "a maximum cinematic time that forces the game forward and shows just the 'last X seconds' of the action"). A manoeuvre scene shows only its last 4.5 s (`cine.last`): docking, undocking (unless a ship lies where it would jump to) and coming alongside a train start with the ship jumped there under a camera cut (a declared relocation). No cinematic runs longer than 8 s (`cine.max`): a docking or undocking still running then is forced to its end like Skip, the action scenes (boarding, homecoming, shout, timber) end (the walks go on), a big dock build shows only its last 8 s (the earlier pieces already stand), and waiting in line clears the dock and docks.

### Camera cuts

(Q436, Pavel 2026-11-18: "when the docking animations are cut short, there is a jump. when cutting an animation short, also perform a camera change, so the cut doesn't look so sudden. also, in general, add more camera changes to the animations"). A cut is a hard camera change: the angle, height and distance change in one frame and the camera is placed at the ship's new place (`cutCamera` in `src/main.ts`, shots in `src/sim/dockCamera.ts` `dockShot`). Every scene that moves the ship at once cuts: the start of a docking / undocking / train approach (shown from its last 5 s), Skip, the 8 s cap and a docking that waited too long for a ship in the way.

Before, these snapped the camera to where the ship was BEFORE the jump in the same frame and then let it glide after it, which was the jump. A cut always lands on a clearly different view (at least 0.6 rad of turn, `CUT_MIN`): a docking skipped in its closing shot, which is close to the menu view, cuts to the menu view's mirror on the bow side (the train menu: the view ahead of the ship). A skipped undocking cuts straight behind the ship. Shots: docking, undocking and the train approach open with a 2 s shot (`TUNING.cine.cut`), then cut to the closing one; the action scenes (boarding, homecoming, shout, timber) and the dock build cut halfway to a second shot (closer, lower, more side-on: `src/sim/vignette.ts` `sceneShot`, `secondShot`) when they last 3 s or more; Skip in an action scene cuts back to the ship (or to the dock view when docked).

Screenshots: `node tools/q436-shots.mjs` (CHROME_PATH set) writes `screenshots/q436-*.png` and logs the camera per frame around each cut.

### Screen layout

(Q328, Pavel's rule 2026-11-15/16). Nothing in the CENTRE of the screen during play; persistent info in the corners; short-lived text on the bottom edge. (Exception, Q414, Pavel 2026-11-18: the message stack starts just above the prompt slot and its older lines rise toward the centre; see Messages and the coin icon.) One pure function places everything (`hudLayout` in `src/sim/hudLayout.ts`, tested at every target size: no overlaps, nothing in the centre rectangle, inside the safe area, the longest real strings fit). **Desktop:** minimap top left (radius 13 % of the height, up to 150 px at 1080 p), waypoint line under it, the scene line (test scenes) right of it; the time of day as WORDS, no clock time (Dawn, Morning, Midday, Afternoon, Dusk, Evening, Night; Pavel 2026-11-16; `timeWords` in `src/sim/clock.ts`, words in `src/content/clock.ts`; the exact time is in the debug text) top right with a status slot reserved under it for money / hull; the speed as a BAR (Q364, Pavel 2026-11-16: styled like the touch throttle lever: dark backing, pale track, yellow fill and thumb from 0 to the top speed 28 m/s; no number; `speedBar` in `src/sim/hudLayout.ts`) bottom right; the interaction prompt ("Hold to dock at ...", or the reason it cannot be used) and the toast in a band at the bottom centre, the prompt above the toast; every HUD font and rectangle scales x k, k = clamp(min(W/1280, H/720), 1, 1.5).

There is no key hint line any more; the controls panel shows only in menus. **Touch:** Pause + minimap top left, then the clock, the status slot, the waypoint line and the scene line in that column; the five buttons top right; the speed bottom right left of the lever; reasons and toasts (long ones wrap to two lines) in the bottom band between the steer zone's edge and the speed readout (the prompt itself is the DOCK / ABOARD button and its ring). Exceptions: while a village / train / Quests menu fills a touch screen the toast goes to the top band between the corner buttons (Q331); during a docking scene it is inside the top letterbox bar; on the map it is at the top; paused: under the pause menu.

With the debug text on (desktop) the minimap moves top right and the clock to the bottom right. `?insets=top,right,bottom,left` (dev server only) shows a phone's notch in a desktop browser; `node tools/screenshots.mjs hud` takes the layout screenshots.
