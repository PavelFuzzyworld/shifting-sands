// The one table of controls, for the on-screen overlay (and later the pause menu and tutorial).
// Face buttons are named by position (south = Cross / A / B, east = Circle / B / A, west = Square / X / Y, north = Triangle / Y / X),
// so the same table serves every pad family. Pure data: no engine, no DOM. `works: false` means planned (shown dimmed, "soon"). Three sets: play (the default), debug (L1 held: what the buttons do then) and the map screen. The logic that decides which applies is src/input/controlMode.ts.

import type { Actions } from './controlMode.ts'
import { TRAVEL_TEXT } from '../content/menu.ts'

import type { PadSlot } from '../sim/inlineGlyphs.ts'
export type { PadSlot }

/** The name printed on a button of each pad family (Pavel, 2026-11-16: "the lines aren't enough to communicate which key does what": the controls panel names the button in front of each label). */
const PAD_NAMES: Record<'playstation' | 'xbox' | 'nintendo', Record<PadSlot, string>> = {
  playstation: { l1: 'L1', l2: 'L2', r1: 'R1', r2: 'R2', lstick: 'Left stick', rstick: 'Right stick', dpad: 'D-pad', south: 'Cross', east: 'Circle', west: 'Square', north: 'Triangle', share: 'Share', options: 'Options' },
  xbox: { l1: 'LB', l2: 'LT', r1: 'RB', r2: 'RT', lstick: 'Left stick', rstick: 'Right stick', dpad: 'D-pad', south: 'A', east: 'B', west: 'X', north: 'Y', share: 'View', options: 'Menu' },
  nintendo: { l1: 'L', l2: 'ZL', r1: 'R', r2: 'ZR', lstick: 'Left stick', rstick: 'Right stick', dpad: 'D-pad', south: 'B', east: 'A', west: 'Y', north: 'X', share: 'Minus', options: 'Plus' },
}
/** The name of the right stick's click (R3) on each pad family (the spyglass's button). */
export const padStickClickName = (family: 'playstation' | 'xbox' | 'nintendo'): string => (family === 'xbox' ? 'RS' : family === 'nintendo' ? 'R stick' : 'R3')
export const padButtonName = (slot: PadSlot, family: 'playstation' | 'xbox' | 'nintendo'): string => PAD_NAMES[family][slot]

export interface PadControl {
  slot: PadSlot
  label: string
  works: boolean
}

export interface KeyControl {
  /** Glyph ids (see src/ui/glyphs.ts) drawn left to right before the label. */
  glyphs: string[]
  label: string
  works: boolean
}

/** Play mode: every slot once. */
/** Debug mode (L1 / ` held) exists only in local runs (the dev server; vitest counts as one): the published game's panel does not offer it (Pavel, 2026-11-18, 0.2.1). */
const DEBUG_LOCAL = !!import.meta.env?.DEV
export const PAD_CONTROLS: readonly PadControl[] = [
  { slot: 'l2', label: 'Brake / slow down (analog)', works: true },
  { slot: 'l1', label: DEBUG_LOCAL ? 'Tap: show / hide this panel; hold: debug mode' : 'Tap: show / hide this panel', works: true },
  { slot: 'share', label: DEBUG_LOCAL ? 'World map (also the touchpad press; hold Cross on a village with a dock there: travel); with L1: send a picture to Claude' : 'World map (also the touchpad press; hold Cross on a village with a dock there: travel)', works: true }, // (Q609 / Q614: the send is local runs only, on every screen)
  { slot: 'dpad', label: 'Zoom (up / down), lanterns (left), next music (right; hold: music off, press again: on); riding a train and looking around: up / down = previous / next view (zoom is off), left and right stay the lanterns and the music', works: true },
  { slot: 'lstick', label: 'Steer (Q644: held left / right while the hold to leave a train you ride completes: the boat leaves to that side)', works: true },
  { slot: 'r2', label: 'Throttle / speed up (analog)', works: true },
  { slot: 'r1', label: 'Logbook: quests, log, almanac, photos (Cross on a photo: see it big, Cross on Back returns, hold Cross on Delete this photo to delete it), inventory, crew (Cross on the Captain: your skills, hold Cross on one to add a point; Cross on a hired hand: hold Let them go), purse, ship, villages (hold Cross: fast travel; Square: waypoint on the village)', works: true },
  { slot: 'options', label: 'Pause menu (its Controls tab: rumble 0 % = off)', works: true },
  { slot: 'north', label: 'Minimap: near / mid / far / off', works: true },
  { slot: 'east', label: 'Riding a train: hold 0.5 s to look around (hold again to go back); not used while sailing (closes the pause menu and the spyglass)', works: true },
  { slot: 'west', label: 'Aim at a pirate: freezes time (only with one in sight within 120 m, or in a fight); horn / flare (planned)', works: true },
  { slot: 'south', label: 'Interact, hold: 1 s take aboard / bring home / salvage / dig; 2 s dock / get in line / train (a busy train: catch up) / shout / leave a train you ride; Race: Mayor > Race (hold Cross); pass every mark; hold Cross 1.2 s to quit', works: true },
  { slot: 'rstick', label: 'Look around; R3: spyglass (time stands still: aim with the right stick, D-pad up / down zoom, Circle or R3 closes); looking around on a train: turn the view (R3: the spyglass from the boat and tug views, back to the view\'s start in trackside; Q697)', works: true },
]

/** While the Quests menu (the ship's book, Q384: tabs Quests, Log, Almanac, Photos, Inventory, Personnel, Purse, Ship, Villages) is open (Q346): it owns the D-pad and the face buttons; the world stands still. */
const QUESTS_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Logbook: select (up / down; hold to repeat; a long Log or Almanac scrolls), previous / next tab (left / right)', works: true },
  south: { slot: 'south', label: 'Logbook: choose (a quest: waypoint there, again: remove it; Log: open / close a fight; Almanac: open an entry / More; Photos: open a photo, then Back to the photos, or HOLD on Delete this photo to delete it; Inventory: HOLD on the lumber row to toss one load, on a supplies row to toss the lot; Villages: HOLD on a village with a dock to travel there, free; on one without, Cross puts the waypoint on it)', works: true },
  east: { slot: 'east', label: 'Logbook: close (an open Almanac entry or photo: back to the list)', works: true },
  r1: { slot: 'r1', label: 'Logbook: next tab (Quests, Log, Almanac, Photos, Inventory, Personnel, Purse, Ship, Villages)', works: true },
  options: { slot: 'options', label: 'Logbook: close and open the pause menu', works: true },
  lstick: { slot: 'lstick', label: 'Logbook open: steering is off', works: true },
  rstick: { slot: 'rstick', label: 'Logbook open: camera is off', works: true },
  r2: { slot: 'r2', label: 'Logbook open: throttle is off', works: true },
  l2: { slot: 'l2', label: 'Logbook open: brake is off', works: true },
  l1: { slot: 'l1', label: 'Logbook: previous tab', works: true },
  share: { slot: 'share', label: 'Logbook open: not used', works: true },
  north: { slot: 'north', label: 'Logbook open: not used', works: true },
  west: { slot: 'west', label: 'Logbook: on Villages, put the waypoint on the selected village (again: remove it; the Logbook closes)', works: true },
}
export const PAD_QUESTS_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => QUESTS_ROWS[c.slot] ?? c)

/** Q630: looking around while the boat rides a train (src/sim/lookAround.ts): the views, the turn and the way back; the menus still open and look-around resumes in the same view when they close; Cross does nothing (go back first to leave the train). */
const LOOK_ROWS: Partial<Record<PadSlot, PadControl>> = {
  east: { slot: 'east', label: 'Look around: hold 0.5 s to go back', works: true },
  dpad: { slot: 'dpad', label: 'Look around: previous / next view (up / down; left = lanterns and right = music keep working; Pavel 2026-11-23): from your boat, from the tug, trackside (a camera beside the track that follows the train)', works: true },
  rstick: { slot: 'rstick', label: 'Look around: turn the view (R3: the spyglass from the boat and tug views; trackside: back to the view\'s start)', works: true },
  options: { slot: 'options', label: 'Pause menu (look-around resumes in the same view after)', works: true },
  r1: { slot: 'r1', label: 'Logbook (look-around resumes after)', works: true },
  share: { slot: 'share', label: 'World map (also the touchpad press; look-around resumes after)', works: true },
  south: { slot: 'south', label: 'Look around: not used (go back first to leave the train)', works: true },
  lstick: { slot: 'lstick', label: 'Look around: steering is off', works: true },
  r2: { slot: 'r2', label: 'Look around: throttle is off', works: true },
  l2: { slot: 'l2', label: 'Look around: brake is off', works: true },
  l1: { slot: 'l1', label: 'Look around: not used', works: true },
  north: { slot: 'north', label: 'Look around: not used', works: true },
  west: { slot: 'west', label: 'Look around: not used', works: true },
}
export const PAD_LOOK_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => LOOK_ROWS[c.slot] ?? c)
/** The targeting panel (Q497; replaces the Standoff's bottom bar): it owns the D-pad, the left stick, the shoulder buttons and the face buttons; the world stands still; FIRE / DO is a HOLD of Cross (a ring fills on the chosen row). */
const BATTLE_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Targeting: choose the action: up / down step Cannons, Defence, Interact, Back to the helm (the last row; greyed ones are skipped); left / right on Cannons, Defence and Interact change their choice (round shot / chain shot; Brace / Patch; Hail / Yield; round and round); the same steps the rows of the Yield question and the outcome panel', works: true },
  lstick: { slot: 'lstick', label: 'Targeting: move between the target labels on the pirate ship (a push = one step)', works: true },
  l1: { slot: 'l1', label: 'Targeting: not used', works: true },
  r1: { slot: 'r1', label: 'Targeting: not used', works: true },
  south: { slot: 'south', label: 'Targeting: HOLD to do the chosen row (the ring on it fills while you hold): an action, Back to the helm (the only way out of the panel), the Yield / Fight on rows of the Yield question, the Take their cargo / Let them go / Continue; after your action: skip the slow-motion shot / continue past the result', works: true },
  east: { slot: 'east', label: 'Targeting: not used in the panel (after your action: skip the slow-motion shot / continue past the result; the scene after a fight: skip it)', works: true },
  west: { slot: 'west', label: 'Targeting: not used (leave with the Back to the helm row)', works: true },
  north: { slot: 'north', label: 'Targeting: not used', works: true },
  options: { slot: 'options', label: 'Pause menu', works: true },
  rstick: { slot: 'rstick', label: 'Targeting: turn the camera round the ships', works: true },
  r2: { slot: 'r2', label: 'Targeting: throttle is off (the world is frozen)', works: true },
  l2: { slot: 'l2', label: 'Targeting: brake is off', works: true },
  share: { slot: 'share', label: 'Targeting: not used', works: true },
}
export const PAD_BATTLE_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => BATTLE_ROWS[c.slot] ?? c)
/** Q677: the spyglass (src/sim/spyglass.ts): it owns the right stick, the D-pad and Circle; the world stands still. */
const GLASS_ROWS: Partial<Record<PadSlot, PadControl>> = {
  rstick: { slot: 'rstick', label: 'Spyglass: aim (R3 closes it)', works: true },
  dpad: { slot: 'dpad', label: 'Spyglass: zoom in / out (up / down; on the retake choice, left / right pick a button)', works: true },
  east: { slot: 'east', label: 'Spyglass: close (on the retake choice: keep the old photo)', works: true },
  options: { slot: 'options', label: 'Pause menu (the spyglass stays up after)', works: true },
  lstick: { slot: 'lstick', label: 'Spyglass: steering is off (time stands still)', works: true },
  r2: { slot: 'r2', label: 'Spyglass: throttle is off (time stands still)', works: true },
  l2: { slot: 'l2', label: 'Spyglass: brake is off (time stands still)', works: true },
  l1: { slot: 'l1', label: 'Spyglass: not used', works: true },
  r1: { slot: 'r1', label: 'Spyglass: not used', works: true },
  south: { slot: 'south', label: 'Spyglass: not used; on the retake choice (a second photo of the same subject) it chooses Keep the new one / Keep the old one: one press', works: true },
  west: { slot: 'west', label: 'Spyglass: not used', works: true },
  north: { slot: 'north', label: 'Spyglass: not used', works: true },
  share: { slot: 'share', label: 'Spyglass: not used', works: true },
}
/** The spyglass's pad rows (Q678): Square takes a photo ONLY with a camera (Harold's gift, Q660 S2); without one it is 'not used' like the other idle slots. */
export const padGlassControls = (camera: boolean): readonly PadControl[] => PAD_CONTROLS.map((c) => (c.slot === 'west' && camera ? { slot: 'west', label: 'Spyglass: take a photo of what is centred (a second photo of the same subject asks which to keep; a full roll of 30 free photos refuses)', works: true } : GLASS_ROWS[c.slot] ?? c))
export const PAD_GLASS_CONTROLS: readonly PadControl[] = padGlassControls(false)
/** The pad glyph footer of the spyglass: the photo button only with a camera. */
export const glassFooterItems = (camera: boolean): [PadSlot, string][] => [['rstick', 'aim'], ['dpad', 'zoom'], ...(camera ? [['west', 'photo'] as [PadSlot, string]] : []), ['east', 'close']]
/** The keyboard control list; with a camera the spyglass row names the photo key (Q678). */
export const keyControls = (camera: boolean): readonly KeyControl[] => (camera ? KEY_CONTROLS.map((k) => (k.glyphs.includes('key_y') ? { ...k, label: `${k.label}; F takes a photo (you have a camera)` } : k)) : KEY_CONTROLS)
/** The spyglass's hint line on the keyboard (a pad shows glyphs, touch has its Back button and drags). */
export const KEY_GLASS_CONTROLS: readonly (MapControl & { camera?: boolean })[] = [
  { keys: 'arrows / W A S D / drag', label: 'aim' },
  { keys: '- / = / wheel', label: 'zoom' },
  { keys: 'F', label: 'photo', camera: true },
  { keys: 'Y / Esc / Backspace', label: 'close' },
  { keys: 'P', label: 'pause' },
]
/** The spyglass's key footer; the photo hint only with a camera (Q678: no Square or Photo anything without one). */
export const glassFooter = (camera = false): string => KEY_GLASS_CONTROLS.filter((c) => camera || !c.camera).map((c) => `${c.keys}: ${c.label}`).join('   ')
/** The targeting panel's hint line on the keyboard (touch: tap a label or an entry, press and hold a row to do it). */
export const KEY_BATTLE_CONTROLS: readonly MapControl[] = [
  { keys: 'W A S D', label: 'target label' },
  { keys: 'Up / Down', label: 'action' },
  { keys: 'Left / Right', label: 'change the choice' },
  { keys: 'Hold Enter / Space', label: 'do it' },
  { keys: 'Mouse', label: 'click a label or row, hold a row to do it' },
  { keys: 'P', label: 'pause' },
]
export const battleFooter = (): string => KEY_BATTLE_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')
/** The footer of the Yield question and the outcome panel (Q585): hold rows, no labels to aim at. */
export const KEY_BATTLE_LIST_CONTROLS: readonly MapControl[] = [
  { keys: 'Up / Down', label: 'choose' },
  { keys: 'Hold Enter / Space', label: 'do it' },
  { keys: 'Mouse', label: 'click a row, hold it to do it' },
  { keys: 'P', label: 'pause' },
]
export const battleListFooter = (): string => KEY_BATTLE_LIST_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')

/** The main menu's footer on the keyboard (Q373); the pad's glyph footer is in src/ui/title.ts. */
export const KEY_TITLE_CONTROLS: readonly MapControl[] = [
  { keys: 'Up / Down', label: 'select' },
  { keys: 'Left / Right', label: 'change' }, // (Q640 the train to ride, Q651 the place to resume from)
  { keys: 'Enter', label: 'choose' },
  { keys: 'Esc', label: 'cancel' },
]
export const titleFooter = (change = true): string => KEY_TITLE_CONTROLS.filter((c) => change || c.label !== 'change').map((c) => `${c.keys}: ${c.label}`).join('   ')

/** While the ship docks or leaves (Q302; the panel itself is hidden then, this list is for the README and tests): the controls are off, only Skip and Pause work. */
const CINEMATIC_ROWS: Partial<Record<PadSlot, PadControl>> = {
  east: { slot: 'east', label: 'Skip the docking / coming alongside / catching up with a train / leaving scene', works: true },
  options: { slot: 'options', label: 'Pause menu', works: true },
  dpad: { slot: 'dpad', label: 'Docking: controls are off', works: true },
  south: { slot: 'south', label: 'Docking: controls are off', works: true },
  lstick: { slot: 'lstick', label: 'Docking: steering is off', works: true },
  r2: { slot: 'r2', label: 'Docking: throttle is off', works: true },
  l2: { slot: 'l2', label: 'Docking: brake is off', works: true },
}
export const PAD_CINEMATIC_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => CINEMATIC_ROWS[c.slot] ?? c)

/** While the ship lies at a dock (Q302): the village menu owns the D-pad and the face buttons. */
const DOCK_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Village list and train menu: select (up / down, hold to repeat; greyed rows are skipped; a long list scrolls); sail logo screen: up / down select, left / right change Emblem / Colour; Store screen: left / right on Buy supplies change how many', works: true },
  south: { slot: 'south', label: 'Village list and train menu: HOLD to choose the selected row (the ring on it fills; on the Inn Hire crew screen it hires the villager on the row; on the Store screen it buys, sells or sells back); sail logo screen: Cross steps Emblem / Colour forward at once, HOLD it on Back to return', works: true },
  east: { slot: 'east', label: 'Village list and train menu: nothing (hold Cross on Back to go up a level, on Set sail / Undock to leave; the sail logo screen too)', works: true },
  options: { slot: 'options', label: 'Pause menu', works: true },
  lstick: { slot: 'lstick', label: 'Docked: steering is off (hold Cross on Set sail in the village list to leave; touchpad or Share: world map)', works: true },
  r1: { slot: 'r1', label: 'Logbook (the village or train menu comes back when it closes)', works: true },
}
export const PAD_DOCK_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => DOCK_ROWS[c.slot] ?? c)

/** While a conversation is up (Q469; the docking welcome): Cross is next / finish the line / reply, Circle shows all the text at once (it never skips a line or the reply), Options pauses; everything else is off. Q591 slice 8: several replies are a hold list (D-pad selects, Cross held chooses). */
const TALK_ROWS: Partial<Record<PadSlot, PadControl>> = {
  south: { slot: 'south', label: 'Conversation: finish the line, next line, then reply (several replies: HOLD it on the selected one while the ring fills)', works: true },
  east: { slot: 'east', label: 'Conversation: show all the text at once (never skips a line or your reply)', works: true },
  options: { slot: 'options', label: 'Pause menu', works: true },
  dpad: { slot: 'dpad', label: 'Conversation: select a reply (up / down; when there are several)', works: true },
  lstick: { slot: 'lstick', label: 'Conversation: steering is off', works: true },
  r1: { slot: 'r1', label: 'Logbook (the conversation comes back when it closes)', works: true },
}
export const PAD_TALK_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => TALK_ROWS[c.slot] ?? c)
/** The conversation's hint line on the keyboard (a pad shows glyphs, touch taps and has its SKIP button). */
export const KEY_TALK_CONTROLS: readonly MapControl[] = [
  { keys: 'Enter / Space / E', label: 'next' },
  { keys: 'Backspace', label: 'show all' },
  { keys: 'Mouse', label: 'click' },
  { keys: 'P / Esc', label: 'pause' },
]
/** The keyboard footer of a conversation; `showAll` false leaves out the Backspace: show all hint (Q488: only shown while it would change something). */
export const talkFooter = (showAll = true): string => KEY_TALK_CONTROLS.filter((c) => showAll || c.keys !== 'Backspace').map((c) => `${c.keys}: ${c.label}`).join('   ')

/** The docking scene's and the village menu's hint lines on the keyboard (a pad shows the lists above; touch has its SKIP button and taps). */
export const KEY_CINEMATIC_CONTROLS: readonly MapControl[] = [
  { keys: 'Backspace', label: 'skip the scene' },
  { keys: 'P / Esc', label: 'pause' },
]
export const KEY_DOCK_CONTROLS: readonly MapControl[] = [
  { keys: 'Up / Down (W / S)', label: 'select' },
  { keys: 'Enter / Space', label: 'choose' },
  { keys: 'Backspace / Esc', label: 'go to Undock' }, // (the default press-list footer of a hub menu; since Q591 no village or train screen uses it: they use listKeyFooter / menuFooter)
  { keys: 'Mouse', label: 'click' },
  { keys: 'P', label: 'pause' },
]
/** Q591: a menu's hint line on the keyboard, made from how it chooses (src/sim/menuList.ts MenuSpec): Up / Down select, (hold) Enter / Space to choose, Backspace / Esc back only in a menu where Circle goes back
 *  (no in-game menu since Pavel 2026-11-22: their held Back row goes back), the mouse, P pause. Was the village list's KEY_VISIT_CONTROLS (Q583). */
export const KEY_LIST_CONTROLS = (m: { choose: 'hold' | 'press'; circle: 'back' | 'none'; values?: boolean }): readonly MapControl[] => [
  { keys: 'Up / Down (W / S)', label: 'select' },
  ...(m.values ? [{ keys: 'Left / Right (A / D)', label: 'change' }] : []),
  { keys: m.choose === 'hold' ? 'Hold Enter / Space' : 'Enter / Space', label: 'choose' },
  ...(m.circle === 'back' ? [{ keys: 'Backspace / Esc', label: 'back' }] : []),
  { keys: 'Mouse', label: m.choose === 'hold' ? 'hold a row' : 'click' },
  { keys: 'P', label: 'pause' },
]
export const listKeyFooter = (m: { choose: 'hold' | 'press'; circle: 'back' | 'none'; values?: boolean }): string => KEY_LIST_CONTROLS(m).map((c) => `${c.keys}: ${c.label}`).join('   ')
/** The Quests menu's footer on the keyboard (Q346). */
export const KEY_QUESTS_CONTROLS: readonly MapControl[] = [
  { keys: 'Up / Down', label: 'select' },
  { keys: 'Left / Right / Tab', label: 'tab' },
  { keys: 'Enter', label: 'choose' }, // (Q694, 2026-11-24: the long list of held rows ran the desktop footer to three lines, over the panel's border; the held rows say 'hold to ...' in their notes, and on a held lumber / supplies / skill / respec / Let them go / Villages row the footer names the hold itself)
  { keys: 'Q / Esc', label: 'close / back' },
]
/** The ship's book's key footer (Q384: it also names the tab keys). */
/** (Q655: on the Villages tab Enter is a hold to travel. Q657: on a skill row of 'Your skills' (the Crew tab) it is a hold to add a point; Q657 S3: on 'Let them go' it is a hold to send a hired hand home. `hold` = the label of that hold.) */
/** `sideBySide` (Pavel 2026-11-25): an opened photo or Almanac entry with two buttons side by side: the arrows all select there, only Tab switches tabs. */
export const questsFooter = (villages = false, hold?: string, sideBySide = false): string => KEY_QUESTS_CONTROLS.flatMap((c) => [`${sideBySide && c.keys === 'Up / Down' ? 'Arrows' : sideBySide && c.keys === 'Left / Right / Tab' ? 'Tab' : c.keys}: ${villages && c.keys === 'Enter' ? TRAVEL_TEXT.hold : hold && c.keys === 'Enter' ? `hold: ${hold}` : c.label}`, ...(villages && c.keys === 'Enter' ? [`X: ${TRAVEL_TEXT.mark}`] : [])]).join('   ') // (Q716: the Villages tab's X / Delete = waypoint, after Enter)
/** Q674: the keyboard footer of the spyglass's retake panel (`back` = the word for Esc / Backspace). */
export const retakeFooter = (back: string): string => `Left / Right: select   Enter: choose   Esc: ${back}`
export const cinematicFooter = (): string => KEY_CINEMATIC_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')
export const dockFooter = (): string => KEY_DOCK_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')

/** Debug mode (L1 held): only the slots that mean something then; none of these work without L1. */
export const PAD_DEBUG_CONTROLS: readonly PadControl[] = [
  { slot: 'l1', label: 'Debug mode (held): this panel, collision circles; + touchpad: maps fully revealed / as discovered (also on the map)', works: true }, // (Q565)
  { slot: 'south', label: 'Freeze / unfreeze time (press)', works: true },
  { slot: 'north', label: 'Ludicrous speed (hold)', works: true },
  { slot: 'west', label: 'Time of day back (hold)', works: true },
  { slot: 'east', label: 'Time of day forward (hold; drifts the dunes too)', works: true },
  { slot: 'dpad', label: 'Scene (left / right), perf burn (up), dust (down)', works: true },
  { slot: 'share', label: 'Send a picture to Claude', works: true }, // (Q614: was the debug info text)
  { slot: 'r1', label: 'Build the next dock nearby', works: true },
  { slot: 'rstick', label: 'Perfect world on / off (R3)', works: true },
  { slot: 'lstick', label: 'Storm: press L3 = one coming, hold 1 s = on top of you', works: true },
  { slot: 'l2', label: 'Storm tier for L3: Squall / Dust storm / Haboob / Fury (press; brakes too)', works: true }, // (Q558 S5)
  { slot: 'options', label: 'Pirates leave you alone on / off', works: true },
]

/** The pause menu's footer on the keyboard (a pad shows glyphs instead, src/ui/pauseMenu.ts). */
export const KEY_MENU_CONTROLS: readonly MapControl[] = [
  { keys: 'Q / E (Tab)', label: 'tab' },
  { keys: 'Up / Down (W / S)', label: 'select' },
  { keys: 'Left / Right (A / D)', label: 'change' },
  { keys: 'Enter / Space', label: 'activate' },
  { keys: 'Mouse', label: 'click' },
  { keys: 'P / Esc', label: 'resume (Esc first cancels a Reset)' },
]
export const menuFooter = (): string => KEY_MENU_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')

/** The map screen, as footer hints: `keys` then `label` (generic names, the same for every pad family). `glyphs` = the pictures the map's footer shows before the label (Q447, like the ship's book): pad slots (`dpad_up` / `dpad_down` = the d-pad with that arm lit) or keyboard glyph ids (src/ui/glyphs.ts). */
export interface MapControl { keys: string; label: string }
export interface MapGlyphControl extends MapControl { glyphs: readonly string[] }
export const PAD_MAP_CONTROLS: readonly MapGlyphControl[] = [
  { keys: 'Circle / touchpad / Share', label: 'close', glyphs: ['east', 'share'] },
  { keys: 'left stick', label: 'move cursor', glyphs: ['lstick'] },
  { keys: 'right stick', label: 'pan', glyphs: ['rstick'] },
  { keys: 'D-pad up / down', label: 'zoom', glyphs: ['dpad_up', 'dpad_down'] },
  { keys: 'Cross', label: 'waypoint here (again: remove); hold on a village: travel', glyphs: ['south'] },
  { keys: 'Square', label: 'clear waypoint', glyphs: ['west'] },
  { keys: 'Triangle', label: 'legend (show / hide)', glyphs: ['north'] },
]
export const KEY_MAP_CONTROLS: readonly MapGlyphControl[] = [
  { keys: 'M / Esc / Backspace', label: 'close', glyphs: ['key_m', 'key_esc', 'key_backspace'] },
  { keys: 'W A S D', label: 'move cursor (or click)', glyphs: ['key_w', 'key_a', 'key_s', 'key_d'] },
  { keys: 'arrows', label: 'pan', glyphs: ['key_arrows'] },
  { keys: '- / =', label: 'zoom', glyphs: ['key_minus', 'key_equals'] },
  { keys: 'Enter / Space', label: 'waypoint here (again: remove); hold on a village: travel', glyphs: ['key_enter', 'key_space'] },
  { keys: 'Delete / X', label: 'clear waypoint', glyphs: ['key_delete', 'key_x'] },
  { keys: 'L', label: 'legend (show / hide)', glyphs: ['key_l'] },
]
/** The map screen's footer in touch mode (no key or pad names). */
export const TOUCH_MAP_FOOTER = 'one finger: pan   two fingers: zoom   X: close   Legend: show / hide what the marks mean\ntap: move cursor   WP button (or tap the cursor again): waypoint, again to remove   hold WP or a finger on a village with a dock: travel'
/** The footer of the map screen (lines joined by a newline: the hints are many, so they are split over two lines). */
export const mapFooter = (pad: boolean): string => {
  const parts = (pad ? PAD_MAP_CONTROLS : KEY_MAP_CONTROLS).map((c) => `${c.keys}: ${c.label}`), half = Math.ceil(parts.length / 2)
  return `${parts.slice(0, half).join('   ')}\n${parts.slice(half).join('   ')}`
}

export const KEY_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_arrows_horizontal'], label: 'Steer (Q644: held while leaving a train you ride: the boat leaves to that side)', works: true },
  { glyphs: ['key_arrow_up'], label: 'Throttle / speed up (Up or W)', works: true },
  { glyphs: ['key_arrow_down', 'key_space'], label: 'Brake / slow down (Down, S or Space)', works: true },
  { glyphs: ['key_minus', 'key_equals', 'mouse_scroll'], label: 'Zoom camera', works: true },
  { glyphs: ['mouse_drag'], label: 'Drag with the mouse: orbit the camera', works: true },
  { glyphs: ['key_r'], label: 'Reset camera behind the ship', works: true },
  { glyphs: ['key_tilde'], label: DEBUG_LOCAL ? 'Tap: show / hide this list; hold: debug mode (not in the pause menu)' : 'Tap: show / hide this list', works: true },
  { glyphs: ['key_p'], label: 'Pause menu, also Esc (Q / E: tabs; Controls tab: rumble 0 % = off)', works: true },
  { glyphs: ['key_m'], label: 'World map (W A S D cursor, L legend, hold Enter on a village with a dock: travel)', works: true },
  { glyphs: ['key_c'], label: 'Change music (the next piece)', works: true },
  { glyphs: ['mouse_click'], label: 'Click the speaker (top right, left of the clock): music off / on', works: true },
  { glyphs: ['key_z'], label: 'Minimap north up / heading up', works: true },
  { glyphs: ['key_n'], label: 'Ship lanterns: auto / on / off', works: true },
  { glyphs: ['key_v'], label: 'Minimap: near / mid / far / off', works: true },
  { glyphs: ['key_q'], label: 'Logbook: quests, log, almanac, photos (Enter on a photo: see it big, Enter on Back returns, hold Enter on Delete this photo to delete it), inventory, crew (Enter on the Captain: your skills, hold Enter on one to add a point; Enter on a hired hand: hold Let them go), purse, ship, villages (hold Enter: fast travel; X / Delete: waypoint on the village)', works: true },
  { glyphs: ['key_e'], label: 'Interact (also Enter), hold: 1 s take aboard / bring home / salvage / dig; 2 s dock / get in line / train (a busy train: catch up) / shout; Race: Mayor > Race (hold Enter); pass every mark; hold Enter 1.2 s to quit', works: true },
  { glyphs: ['key_backspace'], label: 'Riding a train: hold Backspace to look around, hold again to go back (Up / Down or W / S: the views, mouse drag or R: turn, Y: the spyglass from the boat and tug views, P: pause; N lanterns and C music work as in play; look-around resumes after)', works: true },
  { glyphs: ['key_f'], label: 'Aim at a pirate (freezes time; with one in sight within 120 m, or in a fight)', works: true },
  { glyphs: ['key_y'], label: 'Spyglass (time stands still): arrows / W A S D or mouse drag aim, - / = or wheel zoom, Y / Esc / Backspace close (on the retake choice: Left / Right pick, Enter chooses Keep the new / old one, Esc keeps the old one)', works: true }, // (keyControls adds the photo key with a camera)
  { glyphs: [], label: 'Horn / flare (planned)', works: false },
  ...(DEBUG_LOCAL ? [{ glyphs: [], label: 'F8: send a picture + the game state to Claude, with a note (local runs, every screen)', works: true }] : []), // (Q609)
]

/** Debug mode (the ` key held): none of these work without it. */
export const KEY_DEBUG_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_b'], label: 'Freeze / unfreeze time (press)', works: true },
  { glyphs: ['key_l'], label: 'Ludicrous speed (hold)', works: true },
  { glyphs: ['key_bracket_open', 'key_bracket_close'], label: 'Previous / next test scene', works: true },
  { glyphs: ['key_comma', 'key_period'], label: 'Time of day back / forward (hold; forward drifts the dunes too)', works: true },
  { glyphs: [], label: 'U: perf test burn (cycles)', works: true },
  { glyphs: [], label: 'H: dust live / clear / half / thick (cycles)', works: true },
  { glyphs: [], label: 'K: build the next dock nearby', works: true },
  { glyphs: [], label: 'J: perfect world on / off', works: true },
  { glyphs: [], label: 'O: pirates leave you alone on / off', works: true },
  { glyphs: [], label: 'G: storm (press: coming; hold 1 s: on top of you)', works: true },
  { glyphs: [], label: 'I: storm tier for G: Squall / Dust storm / Haboob / Fury (cycles)', works: true }, // (Q558 S5)
  { glyphs: [], label: 'M: maps fully revealed / as discovered (also on the map)', works: true }, // Q565
]

/** Where a touch callout points (src/input/touchCallouts.ts places it next to that widget). */
export type TouchTarget = 'steer' | 'look' | 'pinch' | 'lever' | 'pause' | 'map' | 'quests' | 'help' | 'minimap' | 'interact' | 'aim' | 'view' | 'glass'
/** The touch route of every game action (Q251; every `Actions` field has a row, a test pins that) plus the touch-only settings (tilt, fullscreen). `short` = the callout text. */
export interface TouchControl { action: keyof Actions | 'tilt' | 'fullscreen'; gesture: string; label: string; short: string; target?: TouchTarget; works: boolean }
export const TOUCH_CONTROLS: readonly TouchControl[] = [
  { action: 'mode', gesture: 'automatic', label: 'Play, debug, map and pause screens follow what is open (debug mode: planned, stage 3)', short: '', works: true },
  { action: 'throttle', gesture: 'lever, right edge, above the notch', label: 'Throttle: slide the lever up; it STAYS where you leave it (slide down to the notch for 0)', short: 'Throttle: slide up, it stays', target: 'lever', works: true },
  { action: 'brake', gesture: 'lever, below the notch', label: 'Brake: slide the lever below the notch; it springs back to 0 when you let go', short: 'Brake: below the line', target: 'lever', works: true },
  { action: 'togglePause', gesture: 'Pause button, top left', label: 'Pause menu: sound, rumble (Rumble row: tap its left arrow down to Off) and settings in five tabs (Game, Sound, Controls, Display, About; the controller picture is the Controls tab on a desktop, touch has the ? callouts instead: tap a tab on the strip at the top; then tap a row; the left / right arrow of a value row changes it; the dimmed area above or below the rows resumes; Game tab, once a village with a dock is found: Travel to < village >, the arrows pick the village, a tap anywhere else on the row travels there, Q655)', short: 'Pause menu', target: 'pause', works: true },
  { action: 'openMap', gesture: 'Map button, top right', label: 'World map (one finger pans, two fingers zoom, a tap moves the cursor; the WP button sets a waypoint there)', short: 'Map', target: 'map', works: true },
  { action: 'openQuests', gesture: 'Logbook button, top right row', label: 'Logbook: quests (lumber jobs, lost travellers), log, almanac (what you have come across), inventory, crew (tap the Captain for your skills, a hired hand to let them go: hold), purse, ship, villages (hold a village to travel there, tap one for the waypoint); the world stands still while it is open', short: 'Logbook', target: 'quests', works: true },
  { action: 'quests', gesture: 'tap a tab or a row of the Logbook (the lumber row, a supplies row, a skill: hold)', label: 'Logbook: tap a tab to open it; on Quests tap a quest = waypoint there (again: remove it); on a long Log or Almanac tap the up / down arrows at the right of the rows to scroll a page; on the Almanac tap an entry to read it (More turns its pages, Back returns); on Inventory hold a finger on the lumber row to toss one load, or on a supplies row to toss the whole lot (its ring fills); on Crew tap the Captain for your skills and hold a finger on a skill to add a point (its ring fills), tap Back to return; on Villages hold a finger on a village to travel there, a short tap puts the waypoint on it (again: removes it); the LOGBOOK button closes it (no row does, Q696)', short: '', works: true },
  { action: 'title', gesture: 'touch a row of the main menu (shown when the game starts)', label: 'Main menu: touch a row = select + choose (New game for a returning player: touch it twice; another row cancels; Ride a train, once a train has been seen: touch the left / right arrow to pick the train, anywhere else on the row to ride it)', short: '', works: true },
  { action: 'battle', gesture: 'tap a part\'s label or a row of the strip, press and HOLD a row (the actions, Back to the helm, the Yield question, the outcome); after your action a tap skips the slow-motion shot / continues past the result; after a fight: tap = the next line, SKIP = skip the scene', label: 'Targeting: tap a label to aim at that part, tap a row (Cannons, Defence, Interact, Back to the helm) to choose it, tap an arrow on a row to switch its choice (Cannons: round shot / chain shot; Defence: Brace / Patch; Interact: Hail / Yield; round and round), and press and HOLD a row until its ring is full to do it (Interact with Yield chosen asks first, in two rows: Yield / Fight on; the rows of the outcome panel are held too); Back to the helm, the last row, is the only way out of the panel and the world resumes (buttons at least 44 px); after your action a frozen slow-motion shot shows it and a tap skips it / continues past the result; after a fight (the outcome scene) a tap is the next line and SKIP ends the scene', short: '', works: true },
  { action: 'openAim', gesture: 'AIM button left of the Interact button (only while a pirate is in reach)', label: 'Aim at a pirate: the world freezes; pick a weapon and a part on the parchment. (Photos are taken in the spyglass.)', short: 'Aim', target: 'aim', works: true },
  { action: 'openGlass', gesture: 'GLASS button left of the AIM button (play mode); riding a train, looking from the boat or the tug: GLASS at the bottom right (Q703)', label: 'Spyglass: the world stands still; it shows the name of what is in the middle, and a pirate ship\'s crew', short: 'Spyglass', target: 'glass', works: true },
  { action: 'glass', gesture: 'drag to aim, two fingers pinch to zoom, the PHOTO button (only with a camera) takes a photo (a retake: tap a row to choose), the Back button closes it', label: 'Spyglass: drag to turn it, pinch to zoom in and out, Photo (once Harold has given you a camera) photographs what is centred (a second photo of the same subject shows the old and the new side by side: tap Keep the new one or Keep the old one; Back keeps the old one), Back closes it', short: '', works: true },
  { action: 'closeMap', gesture: 'X button, top right (on the map)', label: 'Close the map', short: '', works: true },
  { action: 'resetCamera', gesture: 'no button on touch (key R; the pad has none since Q677)', label: 'Reset camera behind the ship (no touch button: it did nothing a drag does not)', short: '', works: true },
  { action: 'cycleLanterns', gesture: 'Pause menu, Display tab, Ship lanterns row', label: 'Ship lanterns auto / on / off (the pause menu\'s Display tab; there is no button on the play screen)', short: '', works: true },
  { action: 'cycleMinimap', gesture: 'tap the minimap, top left', label: 'Minimap range near / mid / far (the pause menu rows Minimap and Minimap north up switch it off and turn it)', short: 'Minimap range', target: 'minimap', works: true },
  { action: 'interact', gesture: 'Aboard / Home / Salvage button above the lever (only while someone or something is in reach)', label: 'Take a stranded traveller aboard (Aboard), bring one home at their village pier where no dock is free (Home; stop close first), or salvage a sunk pirate ship\'s wreck for lumber (Salvage); in a race the button reads QUIT: hold it to quit the race', short: 'Aboard / dock / train / home / shout / salvage', target: 'interact', works: true },
  { action: 'dockHold', gesture: 'Hold the Dock / Line / Train / Catch / Shout button above the lever (Dock: only near a free dock of a found village, slow; Shout: near a village with no dock, slow; Line: the dock is in use, hold to get in line; Train: only beside a car of a train, matching its speed and heading; Catch: shown instead of Train when the train is busy, hold to catch up with it)', label: 'Docking, shouting or coming alongside: hold the button about 2 s, the ring fills, then the ship docks (heaves to and shouts, or comes alongside the train) itself', short: '', target: 'interact', works: true },
  { action: 'look', gesture: 'VIEW button above the lever while riding a train; then < > step the views, a drag turns, VIEW again goes back', label: 'Look around while riding a train: tap VIEW (above the lever, left of LEAVE), then the < and > buttons step the views (from your boat, from the tug, trackside), drag to turn the view, VIEW again goes back (the pause menu, the map and the Logbook keep your place)', short: 'View: look around', target: 'view', works: true },
  { action: 'skipCinematic', gesture: 'Skip button, top right, while docking or leaving', label: 'Skip the docking / coming alongside / catching up with a train / leaving scene', short: '', target: 'map', works: true },
  { action: 'talk', gesture: 'tap the conversation (next line, then your reply); the SKIP button shows all the text at once', label: 'Conversation: a tap finishes the line being typed, then goes to the next line, then picks your reply; Skip shows the rest of the text at once (it never skips your reply)', short: '', works: true },
  { action: 'dockMenu', gesture: 'press and HOLD a row of the village list until its ring fills (let go early to cancel)', label: 'Village list and train menu: press and HOLD a row until its ring fills (let go early to cancel; on the Inn Hire crew screen a row hires that villager, on the Store screen it buys or sells); sail logo screen: tap an arrow of Emblem / Colour to step it that way, the rest of the row steps it forward, press and hold Back to return; Store screen: tap an arrow of Buy supplies to change how many, press and hold the rest of the row to buy; a long list shows up / down arrows at its right: tap one to scroll a page; the village list has no Back button (Q591: press and hold its Back row to go up a level, Set sail to leave)', short: '', works: true },
  { action: 'toggleNorthUp', gesture: 'pause menu row Minimap north up', label: 'Minimap north up / heading up (key Z; the pad uses this pause-menu row)', short: '', works: true },
  { action: 'placeWaypoint', gesture: 'WP button on the map (below the X), or tap the cursor again', label: 'Map: set a waypoint at the cursor (a tap moves the cursor); on the waypoint it removes it. HOLD the WP button (cursor on a village with a dock), or a finger on such a village: fast travel there (Q655)', short: '', works: true },
  { action: 'cycleLegend', gesture: 'Legend button on the map (left of WP)', label: 'Map legend: show / hide (a phone that cannot hold it all steps through its parts first)', short: '', works: true },
  { action: 'clearWaypoint', gesture: 'WP button while the cursor is on the waypoint', label: 'Map: clear the waypoint', short: '', works: true },
  { action: 'musicHeld', gesture: 'pad: hold D-pad right (a tap = the next piece)', label: 'Music off / on (hold D-pad right; the pause menu\'s Music row also sets it)', short: '', works: true },
  { action: 'nextMusic', gesture: 'no button yet (planned: stage 3; the pad has D-pad right, the keyboard C)', label: 'The next piece of music (the playlist moves on by itself at the end of each piece)', short: '', works: false },
  { action: 'toggleControls', gesture: '"?" button, top right row', label: 'Show / hide this help', short: 'Help', target: 'help', works: true },
  { action: 'stepScene', gesture: 'debug toggle (planned: stage 3; the pause menu Scene row works now)', label: 'Previous / next test scene', short: '', works: false },
  { action: 'cycleBurn', gesture: 'debug toggle (planned: stage 3)', label: 'Performance test burn 0 / 8 / 16 / 32 ms a frame', short: '', works: false },
  { action: 'cycleDust', gesture: 'debug toggle (planned: stage 3)', label: 'Dust live / 0 / 0.5 / 1', short: '', works: false },
  { action: 'scrub', gesture: 'debug toggle (planned: stage 3)', label: 'Time of day back / forward', short: '', works: false },
  { action: 'toggleFreeze', gesture: 'debug toggle (planned: stage 3)', label: 'Freeze / unfreeze time', short: '', works: false },
  { action: 'boost', gesture: 'debug toggle (planned: stage 3)', label: 'Ludicrous speed', short: '', works: false },
  { action: 'buildDock', gesture: 'debug toggle (planned: stage 3)', label: 'Build the next dock of the nearest village (dev)', short: '', works: false },
  { action: 'togglePerfectDocks', gesture: 'debug toggle (planned: stage 3)', label: 'Perfect world (every dock built) on / off (dev)', short: '', works: false },
  { action: 'toggleMapReveal', gesture: 'debug toggle (planned: stage 3)', label: 'Maps fully revealed / as discovered (dev, Q565)', short: '', works: false },
  { action: 'debugStorm', gesture: 'debug toggle (planned: stage 3)', label: 'Storm: coming / on top of you (dev)', short: '', works: false },
  { action: 'cycleStormTier', gesture: 'debug toggle (planned: stage 3)', label: 'Storm tier for the storm key: Squall / Dust storm / Haboob / Fury (dev, Q558 S5)', short: '', works: false },
  { action: 'togglePirates', gesture: 'debug toggle (planned: stage 3)', label: 'Pirates leave you alone on / off (dev)', short: '', works: false },
  { action: 'menu', gesture: 'tap', label: 'Pause menu: tap a tab = open it; tap a row = select + activate', short: '', works: true },
  { action: 'tilt', gesture: 'pause menu row Tilt steering (off by default)', label: 'Steer by tilting the phone like a wheel; the neutral pose is where you hold it when you switch it on and each time you resume', short: '', works: true },
  { action: 'fullscreen', gesture: 'pause menu row Fullscreen (the first tap also asks for it)', label: 'Fullscreen, landscape', short: '', works: true },
]
/** Touch gestures that are not game actions (camera and steering are read directly, like the pad's sticks). */
export const TOUCH_GESTURES: readonly { gesture: string; label: string; short: string; target: TouchTarget }[] = [
  { gesture: 'left 40 % of the screen: drag', label: 'Steer (a floating stick appears where your finger lands; left / right; Q644: held to a side while LEAVE fills, the boat leaves a train you ride to that side)', short: 'Drag here to steer', target: 'steer' },
  { gesture: 'free area: drag', label: 'Turn the camera', short: 'Drag anywhere else: camera', target: 'look' },
  { gesture: 'two fingers on free areas: pinch', label: 'Zoom the camera', short: 'Two fingers: zoom', target: 'pinch' },
]
