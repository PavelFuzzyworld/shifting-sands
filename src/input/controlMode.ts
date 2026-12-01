// What the controls mean right now (Pavel, 2026-11-10: "the controls on the map screen and outside of it should be entirely different";
// L1 held = debug mode). Pure: the game turns the physical pad and keys into the logical controls below, `decide` says what they do.
//
//   play  : L stick steer, R2 throttle, L2 brake, R stick camera, D-pad up / down zoom, D-pad left (N) ship lanterns auto / on / off, R1 (Q) the Quests menu, R3 (Y) the spyglass (Q677; the pad's reset camera went away with it, the key R keeps it) (Pavel 2026-11-14: Circle no longer toggles rumble: rumble is stopped in the pause menu by taking its strength to 0 %).
//           Q346 (Pavel 2026-11-16): R1 opens the Quests menu, reset camera moved from R1 to R3, and the pad no longer sets the minimap (D-pad right and R3 used to): range and north up are pause-menu rows; the keys V and Z still do it.
//           Triangle (C) show / hide the controls panel, touchpad map, Options pause, Cross (E / Enter) interact (take a stranded traveller aboard). Square: planned, no function.
//   debug : L1 (or the ` key) held. Cross = freeze / unfreeze time (a press toggle), Triangle = ludicrous speed, D-pad left / right = previous / next scene,
//           Square / Circle = time of day back / forward, D-pad up = the debug storm's tier, D-pad down = a debug storm (Pavel 2026-11-28: were L1 + L2 / L1 + L3; so the D-pad does not zoom with L1 held), Share = (local runs) send a picture to Claude (Q614, src/main.ts; was the debug info text). The debug buttons have no function without L1 (the pause menu's Scene row is the one other way to step scenes).
//   Esc (Pavel, 2026-11-15) is the second pause key and the 'step back' key: play / debug / the docking scene it pauses (like P), in the pause menu it resumes, on the map it closes the map, in the village menu it goes to Undock (like Backspace; P / Options still pause there). It never skips a docking scene (Backspace / Circle do).
//   menu  : the pause menu (Options / P / Esc, map closed): D-pad up / down (Up / Down, W / S) select a row, D-pad left / right (Left / Right, A / D) change its value,
//           Cross (Enter, Space) activates, Circle or Options (P) resumes (Circle first cancels a pending Version confirm; Options / P always resume).
//           Q362 tabs (Game, Sound, Controls, Display, About): R1 / E / Tab = next tab, L1 / Q / Shift+Tab = previous (wrapping), a click or tap on the tab strip opens one.
//           L1 is a plain press = previous tab: "l1 is a debug button during play, not during menus" (Pavel, 2026-11-16), so L1 / ` held mean nothing in the pause menu.
//   cinematic : the docking / leaving scene (Q302): only Options / P (pause) and Circle / Backspace (skip the scene) work; Cross, the sticks, triggers and L1 do nothing.
//   quests: the Quests menu = the ship's book (Q346, five tabs Q384: Quests, News, Inventory, Personnel, Ship; opened by R1 / Q / the touch QUEST button from play or the village / train menu; the world stands still): D-pad up / down (Up / Down, W / S) select, Cross (Enter / Space) chooses (sets the waypoint there, closes the menu),
//           Q384: L1 / R1 (Shift+Tab / Tab or E, D-pad or arrows left / right) switch tabs (R1 no longer closes it); Circle (Backspace, Esc, Q, the touch QUEST button) closes it, Options / P close it and open the pause menu. Nothing else works.
//   title : the main menu (Q373; shown when the game starts, the world stands still behind it): D-pad up / down (Up / Down, W / S) select a row, Cross (Enter / Space) chooses, D-pad left / right (Left / Right, A / D) pick the train on the Ride a train row (Q640), Circle (Backspace, Esc) cancels a pending New game confirm; the mouse hovers / clicks and a touch taps a row.
//           It owns every control (like 'quests'): Options / P, the map, Triangle, R1 and the sticks do nothing until a row is chosen.
//   battle: the targeting panel (Q497; the world stands still while it is open, order title, map, quests, paused, THEN battle, then dock) or the outcome scene. Frame.battle 'aim' = the panel: the left stick / W A S D move over the target labels, the D-pad / arrow keys step the strip (Cannons, Defence, Interact, Back to the helm; Pavel 2026-11-20, Q585, Q637), left / right on a value row (Cannons, Defence, Interact) step its choice round and round, Cross / Enter / Space HELD does the chosen row (Back to the helm is the only way out: Circle / Square no longer close, Q585); 'show' = an action playing out with the world frozen (Q585, Q586): Cross / Circle / Enter / Space / Backspace skip the slow-motion shot (after 0.3 s) and continue past the result; 'scene' = the outcome scene's Skip / next line.
//   dock  : the village LIST while docked (Q583, Pavel 2026-11-21; was the Q471 dial, which superseded the Q302 list menu): up to three rows (up to six since Q591 slice 4) with a description box, like the battle strip: D-pad up / down (Up / Down, W / S) step the focus, Cross (Enter / Space) chooses the focused row (Q679, Pavel 2026-11-24: a PRESS; only the rows that commit are HELD 0.6 s while a ring fills, `VISIT_HOLD` in src/sim/visit.ts; src/sim/holdList.ts);
//           Circle / Backspace / Esc do nothing on any screen (Q591, Pavel 2026-11-22: "Remove everywhere"; the Back row goes up a level (a press since Q679), Set sail is the top screen's last row; supersedes Q583's back inside a category and Q302's Esc-goes-to-Undock);
//           Options / P pause, touchpad / M the map, Triangle / C the controls panel. The Ships screen (under the Harbour master) and the TRAIN MENU are lists of the same kind (Q584, Pavel 2026-11-21: expensive choices are held; Q679: a ship tier is still held, the train menu is a press list with only Repair held; the train menu's last row Undock is its only way off, Circle does nothing there).
//           The sail logo screen is a screen of the village list since Q591 slice 3: Left / Right or Cross step Emblem / Colour at once, Back is a press (held until Q679).
//   talk  : a conversation (Q469, after the docking scene; the village menu waits behind it): Cross (Enter / Space / E, a click, a tap anywhere) finishes the line being typed, then goes to the next line, then the reply, then picks it
//           (Q591 slice 8: with 2..4 replies they are a list: D-pad up / down select, Cross picks at once (Q679: a press; only a `TalkChoice.hold` reply is HELD 0.6 s, a mouse / finger held on it too)); Circle (Backspace) shows the rest of the talk's text at once (never skips lines or the reply); Options / P / Esc pause, the map, music and the ship's book still open.
//   look  : looking around while the boat rides a train (Q630, Pavel 2026-11-22; src/sim/lookAround.ts; Frame.look): Circle / Backspace HELD 0.5 s goes in (in play, riding) and back out, D-pad up / down (Up / Down, W / S) = previous / next view (Pavel 2026-11-23: "the camera buttons should be different, so that we can continue to use dpad right to change music"; D-pad right = music and left = the lanterns work as in play), the right stick / a drag looks, R3 (R) turns back to the view's start,
//           the touch VIEW button goes in and out, with < > for the views. Options / P / Esc, the map and the Logbook still open (look-around resumes in the same view when they close: they are checked first). Cross does NOTHING (no hold to leave the train: go back first), nor steering, zoom or L1.
//   glass : the spyglass (Q677, Pavel 2026-11-24; src/sim/spyglass.ts, Frame.glass; reuses freeze.battle so the world stands still): R3 / Y / the touch GLASS button opens it in play (not with L1: L1 + R3 is the perfect world), the right stick / arrows / W A S D / a drag aim it, D-pad up / down (- / = , the wheel, a pinch) zoom, Circle / Backspace / Esc / R3 / Y close it, Square / F (the touch PHOTO button) take a photo with a camera (Q678), Options / P still pause. It owns the controls: no steering, Cross, L1, the map or the Logbook (check order: after the targeting / photo panel, before the docking scene).
//   map   : its own set: Circle (or Backspace, M, touchpad) closes it. The left stick (W A S D) moves the map CURSOR, the right stick (arrows) pans, Cross (Enter / Space) sets a WAYPOINT at the cursor (or removes the one it is on), Square (Delete) clears it (Q297 highlights), Triangle (L, the touch LEGEND button) cycles the legend off / marks / ground colours (Q299). A mouse click or a touch tap moves the cursor too (src/main.ts; tapping the cursor again sets the waypoint). Nothing from play or debug works there (Options pauses / resumes).

import { TUNING } from '../sim/tuning.ts'

export type Ctl =
  | 'debug'        // held: L1, `
  | 'boost2'        // held: Triangle / L, ludicrous speed (debug only)
  | 'freeze'        // pressed: Cross / B, toggles the time freeze (debug only)
  | 'scrubBack' | 'scrubFwd' // held: Square / `,`, Circle / `.` (debug only)
  | 'sceneBack' | 'sceneFwd' // pressed: D-pad left / right, `[` `]` (debug only)
  | 'mapReveal'    // pressed: touchpad, M (debug only, Q565): the maps fully revealed / as discovered
  | 'vesselDev'    // pressed: R2, V (debug only; Pavel 2026-11-30: "Can you add a debug key to change the current vessel? Just cycle through all the valid ones."): the next vessel (dinghy, sailboat, small / medium / large ship, round). On the pad R2 is also the throttle, so the press pushes the lever briefly (harmless)
  | 'attack'       // pressed: L2, K (debug only; Q790): the attack toggle: your ship cannot be hurt and every shot of yours hits. On the pad L2 is also the analog brake, so the press brakes for as long as it is held (harmless)
  | 'baseDev'      // pressed: R1, J (debug only; Q794 groundwork): toggles the story flag `baseDestroyed` (the pirate base is destroyed). R1 opens the Logbook in play only, so with L1 held it is free
  | 'baseReady'    // pressed: R3, H (debug only; Q772 S3b): "Base ready": the three named ships sunk, the storm lifted, the ship 120 m from the pirate base. R3 opens the spyglass in play only (`glass` is not read with L1 held)
  | 'endingDev'    // pressed: L3, U (debug only; Q772 S5): plays the pirate base's ending now (a standing base collapses, a finished ending plays again). L3 is free since the storm keys moved to the D-pad
  | 'peace'        // pressed: Options, O (debug only, so L1 + Options does not pause): pirates leave you alone on / off (Q441)
  | 'stormTier'    // pressed: D-pad up, I (debug only, Q558 S5; Pavel 2026-11-28: was L2): the tier the storm key makes, Squall / Dust storm / Haboob / Fury (src/main.ts)
  | 'storm'        // held: D-pad down, G (debug only; Pavel 2026-11-28: was L3): a press = a dust storm coming, a hold of TUNING.storms.debugHold s = one on top of you (Q439; src/main.ts times it)
  | 'map'          // pressed: touchpad, M (opens the map; closes it again)
  | 'mapAlt'       // pressed: Share / View (Xbox) / Minus (Nintendo): the world map for pads without a touchpad (Q419, 2026-11-18); with L1 held it sends a picture to Claude in a local run (Q614, src/main.ts)
  | 'mapClose'     // pressed: Circle, Backspace (closes the map; only means something there)
  | 'pause'        // pressed: Options, P
  | 'escape'       // pressed: Esc (Pavel, 2026-11-15): pause in play / debug / the docking scene, resume in the pause menu, close the map, nothing in the village list (Q591: its Back row goes up a level, a press since Q679) and nothing on the sail logo screen (Q591 slice 3; Q584: nothing in the train menu, whose Undock row is the only way off)
  | 'controls'     // pressed: C, the touch "?" button (show / hide the controls panel)
  | 'triangle'     // pressed: Triangle (play mode: nothing of its own; since 2026-11-18 Triangle is the pad's 'minimap' key, it changed the music before)
  | 'musicHold'    // HELD: D-pad right (play mode only): held TUNING.audio.musicHold s = music OFF; a short press = the next piece, or music back ON when it is off (Pavel, 2026-11-18)
  | 'music'        // pressed: D-pad right (play mode only: the next piece of music; Pavel, 2026-11-18. With L1 held D-pad right steps the scene)
  | 'circle'       // pressed: Circle (the pause menu: resume / cancel a pending Version confirm)
  | 'northUp'      // pressed: Z (minimap north up / heading up; play mode only; the pad has the pause-menu row only since Q346)
  | 'waypoint'     // pressed: Cross, Enter, Space, the touch WP button (the map screen only: set a waypoint at the cursor, or remove the one under it)
  | 'legend'        // pressed: Triangle, L, the touch LEGEND button (the map screen only: shows / hides the legend)
  | 'waypointClear' // pressed: Square, Delete / X (the map screen: clear the waypoint; Q716, the Logbook's Villages tab: waypoint on the selected village)
  | 'lanterns'     // pressed: D-pad left, N (the ship's lanterns auto -> on -> off; play mode only: with L1 held D-pad left steps the scene)
  | 'minimap'      // pressed: Triangle, V, a tap on the touch minimap (the minimap's range near -> mid -> far -> off; play mode only; Triangle since 2026-11-18)
  | 'resetCamera'  // pressed: R (play mode only; Q677: the pad's R3 is the spyglass now)
  | 'glass'        // pressed: R3, Y, the touch GLASS button (Q677: opens the spyglass in play, closes it in glass mode)
  | 'glassIn' | 'glassOut' // pressed: D-pad up / down, = / - (the spyglass's zoom steps; Q677)
  | 'lookReset'    // pressed: R3 (look-around only: back to the view's start; Q630. In play R3 is the spyglass, Q677)
  | 'quests'       // pressed: R1, Q, the touch QUEST button (play and dock: open the ship's book; in it: Q and the touch button close it, R1 is next tab, Q384)
  | 'menuUp' | 'menuDown' | 'menuLeft' | 'menuRight' // pressed: D-pad, Up / W, Down / S, Left / A, Right / D (the pause menu, the main menu's Ride a train row)
  | 'tabPrev' | 'tabNext' // pressed: Q / Shift+Tab, E / Tab / R1 (the pause menu's tabs; Q362). L1 is the debug key in play, but in the pause menu it is only 'previous tab' (Pavel, 2026-11-16)
  | 'menuSelect'   // pressed: Cross, Enter, Space (the pause menu only)
  | 'interact'     // pressed: Cross, E, Enter, the touch ABOARD / HOME button (play mode only; in debug Cross freezes time)
  | 'waypointHold' // HELD (touch only, the map screen): the WP button is down (Q655: held with the cursor on a village with a dock, it travels there; the pad / keys' hold is 'doHold')
  | 'interactHold' // HELD: Cross, E, Enter, the touch DOCK button (play mode only): hold near a free dock to dock (Q302)
  | 'aim'          // pressed: Square, F (play mode: opens the targeting panel with a pirate in reach, Q497; in the panel: closes it)
  | 'doHold'       // HELD: Cross, Enter, Space (the targeting panel: FIRE / DO is a hold, Q497; the village list's hold to choose, Q583)
  | 'aimLeft' | 'aimRight' // pressed: the left stick left / right (one step per push, src/main.ts readControls), A / D (the panel's target labels)
  | 'actUp' | 'actDown' | 'actLeft' | 'actRight' // pressed: the D-pad, the arrow keys (the targeting panel: the action strip; Pavel 2026-11-20)
  | 'aimUp' | 'aimDown' // pressed: the left stick up / down (one step per push, added by src/main.ts readControls), W / S (the targeting panel: the target label)
  | 'skip'         // pressed: Circle, Backspace, the touch SKIP button (skips the docking / leaving scene; only means something there)
  | 'lookHold'     // HELD: Circle, Backspace (play mode while riding a train: held TUNING.lookAround.hold s goes into look-around, and out again; Q630)
  | 'lookPrev' | 'lookNext' // pressed: D-pad up / down, Up / Down, W / S (look-around: the previous / next view; Q630; Pavel 2026-11-23: "let's use dpad up/down to change the camera", D-pad right stays the music, left the lanterns)
  | 'lookToggle'   // pressed: the touch VIEW button (goes into look-around while riding, and out again; Q630)

export interface Frame {
  mapOpen: boolean
  /** The main menu (title screen) is up (Q373): it owns the controls (mode 'title'), before everything else. Optional, default false. */
  title?: boolean
  /** The Quests menu is open (Q346): it owns the controls (mode 'quests'). Optional, default false. */
  quests?: boolean
  /** The game is paused (Options / P) and the map is closed: Circle resumes. Optional, default false. */
  paused?: boolean
  /** The fight's panel (Q497): 'aim' = the targeting panel, 'show' = an action playing out then its result (Q585), 'scene' = the outcome scene. It owns the controls (mode 'battle') after the pause menu, before the dock. Optional, default none. */
  battle?: 'aim' | 'scene' | 'show'
  /** The auto-dock state (Q302): 'cinematic' while the ship docks or leaves (controls off), 'menu' while it lies at the dock (the village menu). Optional, default none. */
  dock?: 'cinematic' | 'menu'
  /** A conversation is up (Q469; only with dock 'menu'): it owns the controls (mode 'talk'). Optional, default false. */
  talk?: boolean
  /** Q630: look-around is on (the boat rides a train and its camera looks around): in play it owns the controls (mode 'look') after the screens above it (title, map, Logbook, pause, fight, scenes, village). Optional, default false. */
  look?: boolean
  /** Q677: the spyglass is up (the world stands still): it owns the controls (mode 'glass') after the fight panel, before the scenes. Optional, default false. */
  glass?: boolean
  /** Q697 (Pavel 2026-11-24): look-around while riding a train, in the BOAT or the TUG view (not trackside): R3 / Y open the spyglass there (and R3 is no longer the view's reset). */
  lookGlass?: boolean
  held: ReadonlySet<Ctl>
  pressed: ReadonlySet<Ctl>
  /** Analog 0..1: R2 / Up arrow / W, and L2 / Down arrow / S / Space. */
  throttle: number
  brake: number
}

export interface Actions {
  mode: 'play' | 'debug' | 'map' | 'menu' | 'cinematic' | 'dock' | 'quests' | 'title' | 'battle' | 'talk' | 'look' | 'glass'
  /** The main menu's input (only filled in 'title' mode; Q373): `back` = Circle / Backspace / Esc (cancels a pending New game confirm), `hold` = Cross / Enter / Space held (Q591 slice 7). */
  title: { move: -1 | 0 | 1; select: boolean; back: boolean; /** Q640: Left / Right (D-pad, arrow keys, A / D) on the Ride a train row: which train. */ adjust?: -1 | 0 | 1; /** Q591 slice 7: Cross / Enter / Space held (the shared core chooses a press row as it goes down). */ hold?: boolean }
  /** Open the Quests menu (R1 / Q / the touch QUEST button; play and dock modes, not with L1). Q346. */
  openQuests: boolean
  /** The ship's book's input (the Quests menu, only filled in 'quests' mode): `back` closes it (Circle, Backspace, Esc, Q, the touch QUEST button; NOT R1: Q384), `tab` = -1 / +1 previous / next tab (L1 / R1, Shift+Tab / Tab or E, D-pad or arrows left / right), `pause` closes it and opens the pause menu (Options, P). */
  quests: { move: -1 | 0 | 1; select: boolean; back: boolean; pause: boolean; tab: -1 | 0 | 1; /** Pavel 2026-11-25: Left / Right alone (the D-pad, the arrows), and the bumpers alone (L1 / R1, Tab): on a page with two buttons side by side (an opened photo or Almanac entry) Left / Right move between the buttons and only the bumpers switch tabs. */ side?: -1 | 0 | 1; bumper?: -1 | 0 | 1; /** Q591 slice 7: Cross / Enter / Space held (the book's rows are chosen as Cross goes down; the Inventory's lumber row is HELD to toss one load). */ hold?: boolean; /** Q716: Square / X / Delete pressed (the Villages tab: waypoint on the selected village, again: remove it). */ mark?: boolean }
  /** Minimap north up / heading up (Z; play mode only; the pad uses the pause-menu row). The old Circle / X rumble switch is gone: rumble stops at 0 % strength in the pause menu. */
  toggleNorthUp: boolean
  /** Map screen: set a waypoint at the cursor, or remove the one it is on (Cross / Enter / Space / the touch WP button). */
  placeWaypoint: boolean
  /** Map screen: clear the waypoint (Square / Delete). */
  clearWaypoint: boolean
  /** Map screen: show / hide the legend (Triangle / L / the touch LEGEND button; Q299). */
  cycleLegend: boolean
  /** Cycle the ship's lanterns auto -> on -> off (D-pad left / N; play mode only). */
  cycleLanterns: boolean
  /** The next piece of music (D-pad right; play mode only, not with L1: that steps the scene). The keyboard's C does it through toggleControls (src/main.ts). Pavel, 2026-11-18: moved off Triangle. */
  nextMusic: boolean
  /** D-pad right held (play mode only): src/main.ts times it: a hold turns the music off, a short press is the next piece / music on (Pavel, 2026-11-18). */
  musicHeld: boolean
  /** Music off / on (the speaker button: a touch tap or a mouse click; play, debug and the village menu). Pavel, 2026-11-18: "a very visible/easy to use ui button to mute the music". */
  /** Cycle the minimap near -> mid -> far -> off (Triangle / V; play mode only; the touch tap on the minimap steps near -> mid -> far). */
  cycleMinimap: boolean
  openMap: boolean
  /** Q565: L1 + touchpad / ` + M: the maps fully revealed / as discovered (debug only; also on the map screen). */
  toggleMapReveal: boolean
  closeMap: boolean
  togglePause: boolean
  toggleControls: boolean
  resetCamera: boolean
  /** Take a stranded traveller aboard (Cross / E / Enter / the touch ABOARD button; play mode only; the game decides whether anyone is in reach). */
  interact: boolean
  /** Interact held (Cross / E / Enter / the touch DOCK button; play mode only, not with L1): hold near a free dock of a found village to dock (Q302). */
  dockHold: boolean
  /** Skip the docking / leaving scene (Circle / Backspace / the touch SKIP button; only in the scene). */
  skipCinematic: boolean
  /** Q677: open the spyglass (R3 / Y / the touch GLASS button; play mode, not with L1; the game decides whether it may). */
  openGlass: boolean
  /** Q677: the spyglass's input (only filled in 'glass' mode): `close` = R3 / Y / Circle / Backspace / Esc / the touch Back button, `photo` = Square / F / the touch PHOTO button (Q678), `zoom` = D-pad up / down (- / =): -1 out, +1 in. */
  glass: { close: boolean; zoom: -1 | 0 | 1; /** Q678: Square / F / the touch PHOTO button: take a photo of what is centred (the game checks a camera is aboard). */ photo: boolean; /** Q674: the retake choice's input (the spyglass shows two rows after a second photo of a subject): `move` = D-pad / arrows / W S, `hold` = Cross / Enter / Space (the rows are chosen as it goes down). */ choice: { move: -1 | 0 | 1; hold: boolean } }
  /** Q630: look around while riding a train. `hold` = Circle / Backspace held (play and look mode; src/main.ts times it, and only counts it while the boat rides), `toggle` = the touch VIEW button (a press), `step` = -1 / +1 previous / next view (D-pad left / right), `reset` = R3 / R (look mode only). */
  look: { hold: boolean; step: -1 | 0 | 1; reset: boolean; toggle: boolean }
  /** The conversation's input (only filled in 'talk' mode; Q469): `confirm` = Cross / Enter / Space / E / a click or tap, `skip` = Circle / Backspace / the touch SKIP button (show the rest of the talk's text at once). */
  talk: { confirm: boolean; skip: boolean; /** Q591 slice 8: at a reply with 2..4 choices (a list): up / down step the focus, Cross / Enter / Space chooses (Q679: a press; held only for a `hold` reply). */ move?: -1 | 0 | 1; hold?: boolean }
  /** The village screen's input (only filled in 'dock' mode): `move` (up / down) and `hold` (Cross / Enter / Space held) for the village list (Q583; Circle / Backspace / Esc do nothing there since Q591, Pavel 2026-11-22: the held Back row goes up a level); the train menu is a hold list too (Q584, `move` + `hold`; Circle does nothing there); the sail logo screen is one of the village list's (Q591 slice 3: `adjust` = Left / Right on its value rows). Q591 slice 3 removed `select` and `back` (no village or train screen chooses by a press or backs out with Circle any more). */
  dockMenu: { move: -1 | 0 | 1; /** Q380: left / right on a row with a value (the logo's Emblem and Colour): -1 / +1. */ adjust?: -1 | 0 | 1
    /** Q583: Cross / Enter / Space is held now (the village list and, Q584, the train menu: held 0.6 s it chooses the focused row; since Q591 the sail logo screen too). */ hold?: boolean }
  /** Q439 debug: the dust storm key (L1 + D-pad down, ` + G) is held; src/main.ts times a press (one coming) against a hold (one on top of you). */
  debugStorm: boolean
  /** Q558 S5 debug: D-pad up / I (Pavel 2026-11-28: was L2) cycles the tier the storm key makes (Squall, Dust storm, Haboob, Fury). */
  cycleStormTier: boolean
  /** Q441 debug: pirates leave the player alone on / off (L1 + Options, ` + O). */
  togglePirates: boolean
  /** Q790 debug: L1 + L2 / ` + K toggles the attack mode (an indestructible ship, every shot a hit; src/main.ts `debugAttack`). */
  toggleAttack: boolean
  /** Debug: L1 + R2 / ` + V switches to the next vessel in VESSELS (src/main.ts `devCycleVessel`). */
  cycleVessel: boolean
  /** Q794 groundwork debug: L1 + R1 / ` + J toggles the story flag `baseDestroyed` (src/main.ts `devToggleBase`). */
  toggleBase: boolean
  /** Q772 S3b debug: L1 + R3 / ` + H puts the ship 120 m from the pirate base with its walls breakable (src/main.ts `devBaseReady`). */
  baseReady: boolean
  playEnding: boolean
  /** -1 previous scene, +1 next scene, 0 none. */
  stepScene: -1 | 0 | 1
  /** -1 time back, +1 forward, 0 none (both held = 0). */
  scrub: -1 | 0 | 1
  /** Toggle the debug time freeze (Cross / B, debug mode only). */
  toggleFreeze: boolean
  /** 0 none, 2 ludicrous speed (1, the old afterburner, is gone). */
  boost: 0 | 2
  throttle: number
  brake: number
  /** The pause menu's input (only filled in 'menu' mode). `back` = Circle / Options / P / Esc; `circle` = Circle alone; `escape` = Esc alone (Circle and Esc step back from a pending Version confirm; Options and P always resume). */
  menu: { move: -1 | 0 | 1; adjust: -1 | 0 | 1; tab: -1 | 0 | 1; select: boolean; back: boolean; circle: boolean; escape: boolean }
  /** The targeting panel's input (only filled in 'battle' mode; Q497). `target` = the left stick / W A S D (the labels), `act` = the D-pad / arrow keys (the action strip), `select` = Cross / Enter, `hold` = Cross / Enter / Space held (do: every row), `skip` = Circle / Backspace in the outcome scene and in an action's show. Q585: Circle / Square / F / Backspace do nothing in the panel (Back to the helm is a row). */
  battle: { target: 'up' | 'down' | 'left' | 'right' | undefined; act: 'up' | 'down' | 'left' | 'right' | undefined; select: boolean; hold: boolean; skip: boolean }
  /** Q497: Square / F in play mode: open the targeting panel (the game decides whether a pirate is in reach). */
  openAim: boolean
}

/** 0..1; NaN (a pad that reports nothing) counts as 0. */
/** Q627 (Pavel 2026-11-23: "holding D-pad / arrow keys up / down REPEATS the step in EVERY menu: after 0.35 s, every 0.07 s"): the hold-to-repeat timer of a menu's up / down. `dir` = the direction held (-1 up, 1 down), `wait` = seconds to the next repeat. */
export interface MenuRepeat { dir: -1 | 0 | 1; wait: number; /** The direction was already held when the menu took over (the sailing throttle / brake keys are the same keys): it never repeats until released. */ stale: boolean }
export const newMenuRepeat = (): MenuRepeat => ({ dir: 0, wait: 0, stale: false })
/** One tick of `dt` seconds with `held` = the direction held now (0: none or both) and `fresh` = it went down THIS tick (a real press in the menu). Returns true on the ticks the step repeats: the first press is the normal press (not this), a repeat comes `delay` s after it, then every `every` s; a release or a change of direction starts over; a direction held without a fresh press (held from before the menu opened) never repeats. */
export function menuRepeat(s: MenuRepeat, held: -1 | 0 | 1, dt: number, fresh = false, delay = TUNING.menuRepeat.delay, every = TUNING.menuRepeat.every): boolean {
  if (held === 0) { s.dir = 0; s.wait = 0; s.stale = false; return false }
  if (held !== s.dir || fresh) { s.dir = held; s.wait = delay; s.stale = !fresh; return false }
  if (s.stale) return false
  s.wait -= dt
  if (s.wait > 0) return false
  s.wait = Math.max(every * 0.5, s.wait + every) // (at most one step a tick, and a long frame does not queue a burst)
  return true
}
export const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

/** An analog trigger value with a dead zone: below `dz` it is 0 (a resting trigger can report 0.03), above it rescaled so full pull is still 1. */
export function triggerValue(v: number, dz = 0.05): number {
  const x = clamp01(v)
  return x <= dz ? 0 : (x - dz) / (1 - dz)
}

/** The physical Standard Gamepad buttons (the one place the indices live; pinned by a test). */
export const PAD_BUTTON = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9, l3: 10, r3: 11, dpadUp: 12, dpadDown: 13, dpadLeft: 14, dpadRight: 15, touchpad: 17 } as const

/** Which physical controls make which logical control (src/main.ts reads the pad and keys with this). `pad` = Standard Gamepad button names, `keys` = KeyboardEvent.code. */
export const PHYSICAL: { held: Partial<Record<Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }>>; pressed: Partial<Record<Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }>> } = {
  held: {
    debug: { pad: 'l1', keys: ['Backquote'] },
    musicHold: { pad: 'dpadRight', keys: [] },
    boost2: { pad: 'triangle', keys: ['KeyL'] },
    interactHold: { pad: 'cross', keys: ['KeyE', 'Enter'] },
    doHold: { pad: 'cross', keys: ['Enter', 'Space'] },
    scrubBack: { pad: 'square', keys: ['Comma'] },
    scrubFwd: { pad: 'circle', keys: ['Period'] },
    storm: { pad: 'dpadDown', keys: ['KeyG'] }, // (with L1 held; Pavel 2026-11-28: was L1 + L3)
    lookHold: { pad: 'circle', keys: ['Backspace'] }, // (Q630: Circle is unused in play: held while riding a train it is look-around)
  },
  pressed: {
    sceneBack: { pad: 'dpadLeft', keys: ['BracketLeft'] },
    sceneFwd: { pad: 'dpadRight', keys: ['BracketRight'] },
    freeze: { pad: 'cross', keys: ['KeyB'] },
    stormTier: { pad: 'dpadUp', keys: ['KeyI'] }, // (with L1 held; Pavel 2026-11-28: was L1 + L2)
    peace: { pad: 'options', keys: ['KeyO'] },
    vesselDev: { pad: 'r2', keys: ['KeyV'] }, // (with L1 held; R2 is the throttle too, V is the minimap only without `)
    attack: { pad: 'l2', keys: ['KeyK'] }, // (with L1 held, Q790; L2 is also the brake, so the press brakes briefly)
    baseReady: { pad: 'r3', keys: ['KeyH'] }, // (with L1 held, Q772 S3b; R3 is the spyglass only without L1 and the look-around reset only on a train)
    endingDev: { pad: 'l3', keys: ['KeyU'] }, // (with L1 held, Q772 S5; L3 is nothing else now)
    baseDev: { pad: 'r1', keys: ['KeyJ'] }, // (with L1 held, Q794 groundwork; R1 opens the Logbook only in play, and J is unused)
    glass: { pad: 'r3', keys: ['KeyY'] },
    glassIn: { pad: 'dpadUp', keys: ['Equal'] },
    glassOut: { pad: 'dpadDown', keys: ['Minus'] },
    lookReset: { pad: 'r3', keys: [] },
    mapReveal: { pad: 'touchpad', keys: ['KeyM'] }, // (Q565: with L1 / ` held)
    map: { pad: 'touchpad', keys: ['KeyM'] },
    mapAlt: { pad: 'share', keys: [] }, // (Q419: Xbox and Nintendo pads have no touchpad button)
    mapClose: { pad: 'circle', keys: ['Backspace'] }, // (Esc closes the map too, as the 'escape' control; F2 is the LittleJS debug overlay)
    pause: { pad: 'options', keys: ['KeyP'] },
    escape: { keys: ['Escape'] }, // (the LittleJS debug overlay was moved to F2 in src/main.ts)
    controls: { keys: ['KeyC'] },
    triangle: { pad: 'triangle', keys: [] },
    circle: { pad: 'circle', keys: [] },
    northUp: { keys: ['KeyZ'] },
    waypoint: { pad: 'cross', keys: ['Enter', 'Space'] },
    waypointClear: { pad: 'square', keys: ['Delete', 'KeyX'] },
    legend: { pad: 'triangle', keys: ['KeyL'] },
    lanterns: { pad: 'dpadLeft', keys: ['KeyN'] },
    music: { pad: 'dpadRight', keys: [] }, // (the keyboard's C reaches the music through 'controls', src/main.ts)
    minimap: { pad: 'triangle', keys: ['KeyV'] }, // (Pavel, 2026-11-18: Triangle, in play only; on the map Triangle is the legend, with L1 held it is ludicrous speed)
    resetCamera: { keys: ['KeyR'] }, // (Q677: the pad's R3 opens the spyglass)
    quests: { pad: 'r1', keys: ['KeyQ'] },
    interact: { pad: 'cross', keys: ['KeyE', 'Enter'] },
    skip: { pad: 'circle', keys: ['Backspace'] },
    aim: { pad: 'square', keys: ['KeyF'] },
    aimUp: { keys: ['KeyW'] }, // (+ the left stick, src/main.ts: the panel's target labels)
    aimDown: { keys: ['KeyS'] },
    aimLeft: { keys: ['KeyA'] },
    aimRight: { keys: ['KeyD'] },
    actUp: { pad: 'dpadUp', keys: ['ArrowUp'] }, // (the panel's action strip: the D-pad / arrows)
    actDown: { pad: 'dpadDown', keys: ['ArrowDown'] },
    actLeft: { pad: 'dpadLeft', keys: ['ArrowLeft'] },
    actRight: { pad: 'dpadRight', keys: ['ArrowRight'] },
    menuUp: { pad: 'dpadUp', keys: ['ArrowUp', 'KeyW'] },
    menuDown: { pad: 'dpadDown', keys: ['ArrowDown', 'KeyS'] },
    menuLeft: { pad: 'dpadLeft', keys: ['ArrowLeft', 'KeyA'] },
    menuRight: { pad: 'dpadRight', keys: ['ArrowRight', 'KeyD'] },
    menuSelect: { pad: 'cross', keys: ['Enter', 'Space'] },
    tabPrev: { pad: 'l1', keys: ['KeyQ'] }, // (Shift+Tab is added by src/main.ts readControls)
    tabNext: { pad: 'r1', keys: ['KeyE', 'Tab'] },
    lookPrev: { pad: 'dpadUp', keys: ['ArrowUp', 'KeyW'] }, // (Q630: look-around's views)
    lookNext: { pad: 'dpadDown', keys: ['ArrowDown', 'KeyS'] },
  },
}

export function decide(f: Frame): Actions {
  const off: Actions = { mode: 'play', toggleMapReveal: false, openQuests: false, quests: { move: 0, select: false, back: false, pause: false, tab: 0 }, title: { move: 0, select: false, back: false }, toggleNorthUp: false, placeWaypoint: false, clearWaypoint: false, cycleLegend: false, cycleLanterns: false, nextMusic: false, musicHeld: false, cycleMinimap: false, openMap: false, closeMap: false, togglePause: f.pressed.has('pause'), toggleControls: false, resetCamera: false, interact: false, dockHold: false, skipCinematic: false, dockMenu: { move: 0 }, debugStorm: false, cycleStormTier: false, togglePirates: false, toggleAttack: false, cycleVessel: false, toggleBase: false, baseReady: false, playEnding: false, toggleFreeze: false, stepScene: 0, scrub: 0, boost: 0, throttle: 0, brake: 0, menu: { move: 0, adjust: 0, tab: 0, select: false, back: false, circle: false, escape: false }, battle: { target: undefined, act: undefined, select: false, hold: false, skip: false }, openAim: false, talk: { confirm: false, skip: false }, look: { hold: false, step: 0, reset: false, toggle: false }, openGlass: false, glass: { close: false, zoom: 0, photo: false, choice: { move: 0, hold: false } } }
  if (f.title) { const q = (c: Ctl): boolean => f.pressed.has(c); return { ...off, mode: 'title', togglePause: false, title: { move: ((q('menuDown') ? 1 : 0) - (q('menuUp') ? 1 : 0)) as -1 | 0 | 1, select: q('menuSelect'), hold: f.held.has('doHold'), adjust: ((q('menuRight') ? 1 : 0) - (q('menuLeft') ? 1 : 0)) as -1 | 0 | 1, back: q('circle') || q('mapClose') || q('escape') } } } // the main menu (Q373): its own controls, nothing else (not even Options / P or L1)
  if (f.mapOpen) return { ...off, mode: 'map', toggleMapReveal: f.held.has('debug') && f.pressed.has('mapReveal'), closeMap: f.pressed.has('mapClose') || (f.pressed.has('map') && !f.held.has('debug')) || f.pressed.has('mapAlt') || f.pressed.has('escape'), placeWaypoint: f.pressed.has('waypoint'), clearWaypoint: f.pressed.has('waypointClear'), cycleLegend: f.pressed.has('legend') } // the map's own controls: nothing else
  if (f.quests) { // the ship's book (Q346, tabs Q384): its own controls, nothing else (not even L1)
    const q = (c: Ctl): number => (f.pressed.has(c) ? 1 : 0)
    const closeQ = q('quests') && !q('tabNext') // the Q key and the touch QUEST button close it; the pad's R1 is 'quests' AND 'tabNext' (it is next tab here), so it does not
    const tab = ((q('tabNext') || q('menuRight') ? 1 : 0) - ((q('tabPrev') && !closeQ) || q('menuLeft') ? 1 : 0)) as -1 | 0 | 1
    const side = (q('menuRight') - q('menuLeft')) as -1 | 0 | 1, bumper = (q('tabNext') - (q('tabPrev') && !closeQ ? 1 : 0)) as -1 | 0 | 1
    return { ...off, mode: 'quests', togglePause: false, quests: { move: (q('menuDown') - q('menuUp')) as -1 | 0 | 1, select: !!q('menuSelect'), hold: f.held.has('doHold'), back: !!(q('circle') || q('mapClose') || q('escape') || closeQ), pause: !!q('pause'), tab, side, bumper, mark: !!q('waypointClear') } }
  }
  const debug = f.held.has('debug')
  if (f.paused) { // the pause menu: Circle cancels out of it; the debug button (L1 / `) means nothing here (L1 is previous tab)
    const p = (c: Ctl): number => (f.pressed.has(c) ? 1 : 0)
    const back = f.pressed.has('pause') || f.pressed.has('circle') || f.pressed.has('escape')
    return { ...off, mode: 'menu', togglePause: back, toggleControls: false, menu: { move: (p('menuDown') - p('menuUp')) as -1 | 0 | 1, adjust: (p('menuRight') - p('menuLeft')) as -1 | 0 | 1, tab: (p('tabNext') - p('tabPrev')) as -1 | 0 | 1, select: f.pressed.has('menuSelect'), back, circle: f.pressed.has('circle'), escape: f.pressed.has('escape') } }
  }
  const h = (c: Ctl): boolean => f.held.has(c), p = (c: Ctl): boolean => f.pressed.has(c)
  if (f.battle === 'scene' || f.battle === 'show') return { ...off, mode: 'battle', battle: { ...off.battle, skip: p('skip') || p('mapClose'), select: p('menuSelect') || p('interact') }, togglePause: p('pause') || p('escape') } // Q395 / Q585 ('show' = an action's show: the result text continues with Cross / Enter / E / Space or Circle / Backspace): the scene after a Standoff (src/sim/outcomeScene.ts): Cross / Enter / E / Space = the next line, Circle / Backspace = skip it all, Pause
  if (f.battle === 'aim') { // Q497, the targeting panel: its own controls, nothing else (not even L1). The left stick / W A S D move over the labels; the D-pad / arrow keys step the strip; L1 / R1 are unused; left / right on Cannons the ammunition; Cross (Enter / Space) held = DO (every row, Back to the helm too); Circle / Backspace / Square / F do nothing (Q585).
    const dirs = (u: Ctl, d: Ctl, l: Ctl, r: Ctl) => (p(u) ? 'up' : p(d) ? 'down' : p(l) ? 'left' : p(r) ? 'right' : undefined) as 'up' | 'down' | 'left' | 'right' | undefined
    return { ...off, mode: 'battle', togglePause: p('pause') || p('escape'), battle: { target: dirs('aimUp', 'aimDown', 'aimLeft', 'aimRight'), act: dirs('actUp', 'actDown', 'actLeft', 'actRight'), select: p('menuSelect'), hold: h('doHold'), skip: false } }
  }
  if (f.glass) return { ...off, mode: 'glass', togglePause: p('pause'), glass: { close: p('glass') || p('mapClose') || p('escape'), zoom: ((p('glassIn') ? 1 : 0) - (p('glassOut') ? 1 : 0)) as -1 | 0 | 1, photo: p('aim'), choice: { move: ((p('menuRight') ? 1 : 0) - (p('menuLeft') ? 1 : 0)) as -1 | 0 | 1, hold: h('doHold') || p('menuSelect') } } } // Q677: the spyglass: aim, zoom, close; Options / P pause (Esc closes it)
  if (f.dock === 'cinematic') return { ...off, mode: 'cinematic', skipCinematic: p('skip'), togglePause: p('pause') || p('escape') } // the docking / leaving scene: Pause and Skip only (togglePause is already in `off`)
  if (f.dock === 'menu' && f.talk) return { ...off, mode: 'talk', openMap: p('map') || (!debug && p('mapAlt')), openQuests: !debug && p('quests'), togglePause: p('pause') || p('escape'), toggleControls: p('controls'), talk: { confirm: p('menuSelect') || p('interact'), skip: p('circle') || p('mapClose') || p('skip'), move: ((p('menuDown') ? 1 : 0) - (p('menuUp') ? 1 : 0)) as -1 | 0 | 1, hold: h('doHold') } } // a conversation (Q469; Q591 slice 8: move / hold run its 2..4-reply hold list)
  if (f.dock === 'menu') return { ...off, mode: 'dock', openMap: p('map') || (!debug && p('mapAlt')), openQuests: !debug && p('quests'), dockMenu: { hold: h('doHold'), move: ((p('menuDown') ? 1 : 0) - (p('menuUp') ? 1 : 0)) as -1 | 0 | 1, adjust: ((p('menuRight') ? 1 : 0) - (p('menuLeft') ? 1 : 0)) as -1 | 0 | 1 } }
  if (f.look) return { ...off, mode: 'look', cycleLanterns: p('lanterns'), nextMusic: p('music'), musicHeld: h('musicHold'), togglePause: p('pause') || p('escape'), openMap: p('map') || p('mapAlt'), openQuests: p('quests'), toggleControls: p('controls'), look: { hold: h('lookHold'), step: ((p('lookNext') ? 1 : 0) - (p('lookPrev') ? 1 : 0)) as -1 | 0 | 1, reset: p('resetCamera') || (!f.lookGlass && p('lookReset')), toggle: p('lookToggle') }, openGlass: !!f.lookGlass && p('glass') } // Q630: look around while riding a train: the views, the turn, the way back; the menus still open; nothing else (no Cross, steering, zoom, L1; the lanterns and music work as in play)
  return {
    mode: debug ? 'debug' : 'play',
    openQuests: !debug && p('quests'),
    quests: off.quests,
    title: off.title,
    toggleNorthUp: !debug && p('northUp'),
    placeWaypoint: false,
    clearWaypoint: false,
    cycleLegend: false,
    cycleLanterns: !debug && p('lanterns'),
    nextMusic: !debug && p('music'),
    musicHeld: !debug && h('musicHold'),
   
    cycleMinimap: !debug && p('minimap'),
    openMap: !debug && p('map') || (!debug && p('mapAlt')), // (Q565: with L1 held the touchpad toggles the reveal instead)
    closeMap: false,
    togglePause: (!debug && p('pause')) || p('escape'), // (L1 + Options is the pirates' debug switch, Q441; Esc still pauses)
    toggleControls: p('controls'), // (Triangle: unbound in play since 2026-11-18, the music moved to D-pad right)
    resetCamera: !debug && p('resetCamera'),
    interact: !debug && p('interact'),
    dockHold: !debug && h('interactHold'),
    skipCinematic: false,
    dockMenu: off.dockMenu,
    debugStorm: debug && h('storm'),
    cycleStormTier: debug && p('stormTier'),
    togglePirates: debug && p('peace'),
    toggleAttack: debug && p('attack'),
    cycleVessel: debug && p('vesselDev'),
    toggleBase: debug && p('baseDev'),
    baseReady: debug && p('baseReady'),
    playEnding: debug && p('endingDev'),
    toggleMapReveal: debug && p('mapReveal'),
    toggleFreeze: debug && p('freeze'),
    stepScene: debug ? ((p('sceneFwd') ? 1 : 0) - (p('sceneBack') ? 1 : 0)) as -1 | 0 | 1 : 0,
    scrub: debug ? ((h('scrubFwd') ? 1 : 0) - (h('scrubBack') ? 1 : 0)) as -1 | 0 | 1 : 0,
    boost: debug && h('boost2') ? 2 : 0,
    throttle: clamp01(f.throttle),
    brake: clamp01(f.brake),
    menu: off.menu,
    battle: off.battle,
    openAim: !debug && p('aim'),
    openGlass: !debug && p('glass'),
    glass: off.glass,
    talk: off.talk,
    look: { hold: !debug && h('lookHold'), step: 0, reset: false, toggle: !debug && p('lookToggle') },
  }
}
