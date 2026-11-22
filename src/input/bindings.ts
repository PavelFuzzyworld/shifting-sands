// The one table of controls, for the on-screen overlay (and later the pause menu and tutorial).
// Face buttons are named by position (south = Cross / A / B, east = Circle / B / A, west = Square / X / Y, north = Triangle / Y / X),
// so the same table serves every pad family. Pure data: no engine, no DOM. `works: false` means planned (shown dimmed, "soon"). Three sets: play (the default), debug (L1 held: what the buttons do then) and the map screen. The logic that decides which applies is src/input/controlMode.ts.

import type { Actions } from './controlMode.ts'

import type { PadSlot } from '../sim/inlineGlyphs.ts'
export type { PadSlot }

/** The name printed on a button of each pad family (Pavel, 2026-11-16: "the lines aren't enough to communicate which key does what": the controls panel names the button in front of each label). */
const PAD_NAMES: Record<'playstation' | 'xbox' | 'nintendo', Record<PadSlot, string>> = {
  playstation: { l1: 'L1', l2: 'L2', r1: 'R1', r2: 'R2', lstick: 'Left stick', rstick: 'Right stick', dpad: 'D-pad', south: 'Cross', east: 'Circle', west: 'Square', north: 'Triangle', share: 'Share', options: 'Options' },
  xbox: { l1: 'LB', l2: 'LT', r1: 'RB', r2: 'RT', lstick: 'Left stick', rstick: 'Right stick', dpad: 'D-pad', south: 'A', east: 'B', west: 'X', north: 'Y', share: 'View', options: 'Menu' },
  nintendo: { l1: 'L', l2: 'ZL', r1: 'R', r2: 'ZR', lstick: 'Left stick', rstick: 'Right stick', dpad: 'D-pad', south: 'B', east: 'A', west: 'Y', north: 'X', share: 'Minus', options: 'Plus' },
}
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
  { slot: 'share', label: DEBUG_LOCAL ? 'World map (also the touchpad press); with L1: debug info; with L2 + R2 squeezed: send a picture to Claude' : 'World map (also the touchpad press)', works: true }, // (Q609: the send is local runs only, on every screen)
  { slot: 'dpad', label: 'Zoom (up / down), lanterns (left), next music (right; hold: music off, press again: on)', works: true },
  { slot: 'lstick', label: 'Steer', works: true },
  { slot: 'r2', label: 'Throttle / speed up (analog)', works: true },
  { slot: 'r1', label: 'Logbook: quests, log, almanac, inventory, crew, purse, ship', works: true },
  { slot: 'options', label: 'Pause menu (its Controls tab: rumble 0 % = off)', works: true },
  { slot: 'north', label: 'Minimap: near / mid / far / off', works: true },
  { slot: 'east', label: 'Not used while sailing (closes the pause menu)', works: true },
  { slot: 'west', label: 'Aim at a pirate: freezes time (only with one in sight within 120 m, or in a fight); horn / flare (planned)', works: true },
  { slot: 'south', label: 'Interact, hold: 1 s take aboard / bring home / salvage / dig; 2 s dock / get in line / train / shout', works: true },
  { slot: 'rstick', label: 'Look around (R3: reset camera)', works: true },
]

/** While the Quests menu (the ship's book, Q384: tabs Quests, Log, Almanac, Inventory, Personnel, Purse, Ship) is open (Q346): it owns the D-pad and the face buttons; the world stands still. */
const QUESTS_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Logbook: select (up / down), previous / next tab (left / right)', works: true },
  south: { slot: 'south', label: 'Logbook: choose (a quest: waypoint there, again: remove it; Log: turn its pages; Almanac: open an entry / More; Inventory: toss one load of lumber, it asks first: Cross again)', works: true },
  east: { slot: 'east', label: 'Logbook: close (an open Almanac entry: back to the list; a toss question: cancels it)', works: true },
  r1: { slot: 'r1', label: 'Logbook: next tab (Quests, Log, Almanac, Inventory, Personnel, Purse, Ship)', works: true },
  options: { slot: 'options', label: 'Logbook: close and open the pause menu', works: true },
  lstick: { slot: 'lstick', label: 'Logbook open: steering is off', works: true },
  rstick: { slot: 'rstick', label: 'Logbook open: camera is off', works: true },
  r2: { slot: 'r2', label: 'Logbook open: throttle is off', works: true },
  l2: { slot: 'l2', label: 'Logbook open: brake is off', works: true },
  l1: { slot: 'l1', label: 'Logbook: previous tab', works: true },
  share: { slot: 'share', label: 'Logbook open: not used', works: true },
  north: { slot: 'north', label: 'Logbook open: not used', works: true },
  west: { slot: 'west', label: 'Logbook open: not used', works: true },
}
export const PAD_QUESTS_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => QUESTS_ROWS[c.slot] ?? c)

/** The targeting panel (Q497; replaces the Standoff's bottom bar): it owns the D-pad, the left stick, the shoulder buttons and the face buttons; the world stands still; FIRE / DO is a HOLD of Cross (a ring fills on the chosen row). */
const BATTLE_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Targeting: choose the action: up / down step Cannons, Brace, Patch, Hail, Yield, Back to the helm (the last row; greyed ones are skipped; left / right too on the two-column layout); left / right on Cannons change its ammunition (round shot / chain shot, round and round); the same steps the rows of the Yield question and the outcome panel', works: true },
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
/** The targeting panel's hint line on the keyboard (touch: tap a label or an entry, press and hold a row to do it). */
export const KEY_BATTLE_CONTROLS: readonly MapControl[] = [
  { keys: 'W A S D', label: 'target label' },
  { keys: 'Up / Down', label: 'action' },
  { keys: 'Left / Right', label: 'ammunition' },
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
  { keys: 'Enter', label: 'choose' },
  { keys: 'Esc', label: 'cancel' },
]
export const titleFooter = (): string => KEY_TITLE_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')

/** While the ship docks or leaves (Q302; the panel itself is hidden then, this list is for the README and tests): the controls are off, only Skip and Pause work. */
const CINEMATIC_ROWS: Partial<Record<PadSlot, PadControl>> = {
  east: { slot: 'east', label: 'Skip the docking / coming alongside / leaving scene', works: true },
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
  dpad: { slot: 'dpad', label: 'Village list and train menu: select (up / down; greyed rows are skipped); sail logo screen: select (up / down)', works: true },
  south: { slot: 'south', label: 'Village list and train menu: HOLD to choose the selected row (the ring on it fills); sail logo screen: choose', works: true },
  east: { slot: 'east', label: 'Village list: back up a level (Ships: to the Harbour master; does nothing on the top screen: set sail by holding Cross on its Set sail row); train menu: nothing (hold Cross on Undock to leave); sail logo screen: Done', works: true },
  options: { slot: 'options', label: 'Pause menu', works: true },
  lstick: { slot: 'lstick', label: 'Docked: steering is off (hold Cross on Set sail in the village list to leave; touchpad or Share: world map)', works: true },
  r1: { slot: 'r1', label: 'Logbook (the village or train menu comes back when it closes)', works: true },
}
export const PAD_DOCK_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => DOCK_ROWS[c.slot] ?? c)

/** While a conversation is up (Q469; the docking welcome): Cross is next / finish the line / reply, Circle shows all the text at once (it never skips a line or the reply), Options pauses; everything else is off. */
const TALK_ROWS: Partial<Record<PadSlot, PadControl>> = {
  south: { slot: 'south', label: 'Conversation: finish the line, next line, then reply', works: true },
  east: { slot: 'east', label: 'Conversation: show all the text at once (never skips a line or your reply)', works: true },
  options: { slot: 'options', label: 'Pause menu', works: true },
  dpad: { slot: 'dpad', label: 'Conversation: not used', works: true },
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
  { keys: 'Backspace / Esc', label: 'go to Undock' }, // (Q584: only the sail logo list still uses this press-list footer, and it reads 'done' there: src/ui/villageMenu.ts; the village list and the train menu use visitFooter)
  { keys: 'Mouse', label: 'click' },
  { keys: 'P', label: 'pause' },
]
/** The village LIST's hint line on the keyboard (Q583, was the Q471 dial's): Up / Down select, hold Enter / Space to choose; Backspace / Esc go back (the top screen has Set sail as its last row: holding Enter on it is the only way to set sail). */
export const KEY_VISIT_CONTROLS = (top: boolean): readonly MapControl[] => [
  { keys: 'Up / Down (W / S)', label: 'select' },
  { keys: 'Hold Enter / Space', label: 'choose' },
  ...(top ? [] : [{ keys: 'Backspace / Esc', label: 'back' }]),
  { keys: 'Mouse', label: 'hold a row' },
  { keys: 'P', label: 'pause' },
]
export const visitFooter = (top: boolean): string => KEY_VISIT_CONTROLS(top).map((c) => `${c.keys}: ${c.label}`).join('   ')
/** The Quests menu's footer on the keyboard (Q346). */
export const KEY_QUESTS_CONTROLS: readonly MapControl[] = [
  { keys: 'Up / Down', label: 'select' },
  { keys: 'Left / Right / Tab', label: 'tab' },
  { keys: 'Enter', label: 'choose (toss: twice)' },
  { keys: 'Q / Esc', label: 'close / back / cancel toss' },
]
/** The ship's book's key footer (Q384: it also names the tab keys). */
export const questsFooter = (): string => KEY_QUESTS_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')
export const cinematicFooter = (): string => KEY_CINEMATIC_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')
export const dockFooter = (): string => KEY_DOCK_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')

/** While the performance report panel is open (opened from the pause menu): the pad's face buttons act on it. */
const REPORT_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Report open: not used', works: true },
  south: { slot: 'south', label: 'Report: Email report (if the mail app does not open, tap or click the link)', works: true },
  west: { slot: 'west', label: 'Report: Copy report', works: true },
  east: { slot: 'east', label: 'Report: Close', works: true },
  options: { slot: 'options', label: 'Report open: not used (Circle closes it)', works: true },
}
export const PAD_REPORT_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => REPORT_ROWS[c.slot] ?? c)

/** The report panel's hint line on the keyboard (a pad shows PAD_REPORT_CONTROLS in the controls panel; touch taps the buttons). */
export const KEY_REPORT_CONTROLS: readonly MapControl[] = [
  { keys: 'Enter', label: 'email report' },
  { keys: 'C', label: 'copy report' },
  { keys: 'Backspace / Esc', label: 'close' },
]
/** The pad's hint line in the report panel: face-button names per family (south = Cross / A / B, west = Square / X / Y, east = Circle / B / A). */
export function reportPadFooter(family: 'playstation' | 'xbox' | 'nintendo'): string {
  const n = family === 'playstation' ? ['Cross', 'Square', 'Circle'] : family === 'xbox' ? ['A', 'X', 'B'] : ['B', 'Y', 'A']
  return `${n[0]}: email report   ${n[1]}: copy report   ${n[2]}: close`
}
export const reportFooter = (): string => KEY_REPORT_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')

/** Debug mode (L1 held): only the slots that mean something then; none of these work without L1. */
export const PAD_DEBUG_CONTROLS: readonly PadControl[] = [
  { slot: 'l1', label: 'Debug mode (held): this panel, collision circles; + touchpad: maps fully revealed / as discovered (also on the map)', works: true }, // (Q565)
  { slot: 'south', label: 'Freeze / unfreeze time (press)', works: true },
  { slot: 'north', label: 'Ludicrous speed (hold)', works: true },
  { slot: 'west', label: 'Time of day back (hold)', works: true },
  { slot: 'east', label: 'Time of day forward (hold)', works: true },
  { slot: 'dpad', label: 'Scene (left / right), perf burn (up), dust (down)', works: true },
  { slot: 'share', label: 'Debug info', works: true },
  { slot: 'r1', label: 'Build the next dock nearby', works: true },
  { slot: 'rstick', label: 'Perfect world on / off (R3)', works: true },
  { slot: 'lstick', label: 'Dust storm: press L3 = one coming, hold 1 s = on top of you', works: true },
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
  { keys: 'Cross', label: 'waypoint here (again: remove)', glyphs: ['south'] },
  { keys: 'Square', label: 'clear waypoint', glyphs: ['west'] },
  { keys: 'Triangle', label: 'legend (show / hide)', glyphs: ['north'] },
]
export const KEY_MAP_CONTROLS: readonly MapGlyphControl[] = [
  { keys: 'M / Esc / Backspace', label: 'close', glyphs: ['key_m', 'key_esc', 'key_backspace'] },
  { keys: 'W A S D', label: 'move cursor (or click)', glyphs: ['key_w', 'key_a', 'key_s', 'key_d'] },
  { keys: 'arrows', label: 'pan', glyphs: ['key_arrows'] },
  { keys: '- / =', label: 'zoom', glyphs: ['key_minus', 'key_equals'] },
  { keys: 'Enter / Space', label: 'waypoint here (again: remove)', glyphs: ['key_enter', 'key_space'] },
  { keys: 'Delete / X', label: 'clear waypoint', glyphs: ['key_delete', 'key_x'] },
  { keys: 'L', label: 'legend (show / hide)', glyphs: ['key_l'] },
]
/** The map screen's footer in touch mode (no key or pad names). */
export const TOUCH_MAP_FOOTER = 'one finger: pan   two fingers: zoom   X: close   Legend: show / hide what the marks mean\ntap: move cursor   WP button (or tap the cursor again): waypoint here, again to remove   WP button on the waypoint: remove'
/** The footer of the map screen (lines joined by a newline: the hints are many, so they are split over two lines). */
export const mapFooter = (pad: boolean): string => {
  const parts = (pad ? PAD_MAP_CONTROLS : KEY_MAP_CONTROLS).map((c) => `${c.keys}: ${c.label}`), half = Math.ceil(parts.length / 2)
  return `${parts.slice(0, half).join('   ')}\n${parts.slice(half).join('   ')}`
}

export const KEY_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_arrows_horizontal'], label: 'Steer', works: true },
  { glyphs: ['key_arrow_up'], label: 'Throttle / speed up (Up or W)', works: true },
  { glyphs: ['key_arrow_down', 'key_space'], label: 'Brake / slow down (Down, S or Space)', works: true },
  { glyphs: ['key_minus', 'key_equals', 'mouse_scroll'], label: 'Zoom camera', works: true },
  { glyphs: ['mouse_drag'], label: 'Drag with the mouse: orbit the camera', works: true },
  { glyphs: ['key_r'], label: 'Reset camera behind the ship', works: true },
  { glyphs: ['key_tilde'], label: DEBUG_LOCAL ? 'Tap: show / hide this list; hold: debug mode (not in the pause menu)' : 'Tap: show / hide this list', works: true },
  { glyphs: ['key_p'], label: 'Pause menu, also Esc (Q / E: tabs; Controls tab: rumble 0 % = off)', works: true },
  { glyphs: ['key_m'], label: 'World map (W A S D cursor, L legend)', works: true },
  { glyphs: ['key_c'], label: 'Change music (the next piece)', works: true },
  { glyphs: ['mouse_click'], label: 'Click the speaker (top right, left of the clock): music off / on', works: true },
  { glyphs: ['key_z'], label: 'Minimap north up / heading up', works: true },
  { glyphs: ['key_n'], label: 'Ship lanterns: auto / on / off', works: true },
  { glyphs: ['key_v'], label: 'Minimap: near / mid / far / off', works: true },
  { glyphs: ['key_q'], label: 'Logbook: quests, log, almanac, inventory, crew, purse, ship', works: true },
  { glyphs: ['key_e'], label: 'Interact (also Enter), hold: 1 s take aboard / bring home / salvage / dig; 2 s dock / get in line / train / shout', works: true },
  { glyphs: [], label: 'Look around', works: false },
  { glyphs: ['key_f'], label: 'Aim at a pirate (freezes time; with one in sight within 120 m, or in a fight)', works: true },
  { glyphs: [], label: 'Spyglass, horn / flare (planned)', works: false },
  ...(DEBUG_LOCAL ? [{ glyphs: [], label: 'F8: send a picture + the game state to Claude, with a note (local runs, every screen)', works: true }] : []), // (Q609)
]

/** Debug mode (the ` key held): none of these work without it. */
export const KEY_DEBUG_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_b'], label: 'Freeze / unfreeze time (press)', works: true },
  { glyphs: ['key_l'], label: 'Ludicrous speed (hold)', works: true },
  { glyphs: ['key_bracket_open', 'key_bracket_close'], label: 'Previous / next test scene', works: true },
  { glyphs: ['key_comma', 'key_period'], label: 'Time of day back / forward (hold)', works: true },
  { glyphs: ['key_i'], label: 'Debug info', works: true },
  { glyphs: [], label: 'U: perf test burn (cycles)', works: true },
  { glyphs: [], label: 'H: dust live / clear / half / thick (cycles)', works: true },
  { glyphs: [], label: 'K: build the next dock nearby', works: true },
  { glyphs: [], label: 'J: perfect world on / off', works: true },
  { glyphs: [], label: 'O: pirates leave you alone on / off', works: true },
  { glyphs: [], label: 'G: dust storm (press: coming; hold 1 s: on top of you)', works: true },
  { glyphs: [], label: 'M: maps fully revealed / as discovered (also on the map)', works: true }, // Q565
]

/** Where a touch callout points (src/input/touchCallouts.ts places it next to that widget). */
export type TouchTarget = 'steer' | 'look' | 'pinch' | 'lever' | 'pause' | 'map' | 'quests' | 'help' | 'minimap' | 'interact' | 'aim'
/** The touch route of every game action (Q251; every `Actions` field has a row, a test pins that) plus the touch-only settings (tilt, fullscreen). `short` = the callout text. */
export interface TouchControl { action: keyof Actions | 'tilt' | 'fullscreen'; gesture: string; label: string; short: string; target?: TouchTarget; works: boolean }
export const TOUCH_CONTROLS: readonly TouchControl[] = [
  { action: 'mode', gesture: 'automatic', label: 'Play, debug, map and pause screens follow what is open (debug mode: planned, stage 3)', short: '', works: true },
  { action: 'throttle', gesture: 'lever, right edge, above the notch', label: 'Throttle: slide the lever up; it STAYS where you leave it (slide down to the notch for 0)', short: 'Throttle: slide up, it stays', target: 'lever', works: true },
  { action: 'brake', gesture: 'lever, below the notch', label: 'Brake: slide the lever below the notch; it springs back to 0 when you let go', short: 'Brake: below the line', target: 'lever', works: true },
  { action: 'togglePause', gesture: 'Pause button, top left', label: 'Pause menu: sound, rumble (Rumble row: tap its left arrow down to Off) and settings in five tabs (Game, Sound, Controls, Display, About; the controller picture is the Controls tab on a desktop, touch has the ? callouts instead: tap a tab on the strip at the top; then tap a row; the left / right arrow of a value row changes it; the dimmed area above or below the rows resumes)', short: 'Pause menu', target: 'pause', works: true },
  { action: 'openMap', gesture: 'Map button, top right', label: 'World map (one finger pans, two fingers zoom, a tap moves the cursor; the WP button sets a waypoint there)', short: 'Map', target: 'map', works: true },
  { action: 'openQuests', gesture: 'Logbook button, top right row', label: 'Logbook: quests (lumber jobs, lost travellers), log, almanac (what you have come across), inventory, personnel, purse, ship; the world stands still while it is open', short: 'Logbook', target: 'quests', works: true },
  { action: 'quests', gesture: 'tap a tab or a row of the Logbook', label: 'Logbook: tap a tab to open it; on Quests tap a quest = waypoint there (again: remove it); on the Almanac tap an entry to read it (More turns its pages, Back returns); on Inventory tap the lumber row to toss one load (tap again to confirm, tap a greyed row to cancel); Close closes it', short: '', works: true },
  { action: 'title', gesture: 'tap a row of the main menu (shown when the game starts)', label: 'Main menu: tap a row = select + choose (New game for a returning player: tap twice; tap another row to cancel)', short: '', works: true },
  { action: 'battle', gesture: 'tap a part\'s label or a row of the strip, press and HOLD a row (the actions, Back to the helm, the Yield question, the outcome); after your action a tap skips the slow-motion shot / continues past the result; after a fight: tap = the next line, SKIP = skip the scene', label: 'Targeting: tap a label to aim at that part, tap a row (Cannons, Brace, Patch, Hail, Yield, Back to the helm) to choose it, tap an arrow on the Cannons row to switch round shot / chain shot (round and round), and press and HOLD a row until its ring is full to do it (Yield asks first, in two rows: Yield / Fight on; the rows of the outcome panel are held too); Back to the helm, the last row, is the only way out of the panel and the world resumes (buttons at least 44 px); after your action a frozen slow-motion shot shows it and a tap skips it / continues past the result; after a fight (the outcome scene) a tap is the next line and SKIP ends the scene', short: '', works: true },
  { action: 'openAim', gesture: 'AIM button left of the Interact button (only while a pirate is in reach)', label: 'Aim at a pirate: the world freezes; pick a weapon and a part on the parchment', short: 'Aim', target: 'aim', works: true },
  { action: 'closeMap', gesture: 'X button, top right (on the map)', label: 'Close the map', short: '', works: true },
  { action: 'resetCamera', gesture: 'no button on touch (pad R3, key R)', label: 'Reset camera behind the ship (no touch button: it did nothing a drag does not)', short: '', works: true },
  { action: 'cycleLanterns', gesture: 'Pause menu, Display tab, Ship lanterns row', label: 'Ship lanterns auto / on / off (the pause menu\'s Display tab; there is no button on the play screen)', short: '', works: true },
  { action: 'cycleMinimap', gesture: 'tap the minimap, top left', label: 'Minimap range near / mid / far (the pause menu rows Minimap and Minimap north up switch it off and turn it)', short: 'Minimap range', target: 'minimap', works: true },
  { action: 'interact', gesture: 'Aboard / Home / Salvage button above the lever (only while someone or something is in reach)', label: 'Take a stranded traveller aboard (Aboard), bring one home at their village pier where no dock is free (Home; stop close first), or salvage a sunk pirate ship\'s wreck for lumber (Salvage)', short: 'Aboard / dock / train / home / shout / salvage', target: 'interact', works: true },
  { action: 'dockHold', gesture: 'Hold the Dock / Line / Train / Shout button above the lever (Dock: only near a free dock of a found village, slow; Shout: near a village with no dock, slow; Line: the dock is in use, hold to get in line; Train: only beside a car of a train, matching its speed and heading)', label: 'Docking, shouting or coming alongside: hold the button about 2 s, the ring fills, then the ship docks (heaves to and shouts, or comes alongside the train) itself', short: '', target: 'interact', works: true },
  { action: 'skipCinematic', gesture: 'Skip button, top right, while docking, waiting in line or leaving', label: 'Skip the docking / waiting in line / coming alongside / leaving scene', short: '', target: 'map', works: true },
  { action: 'talk', gesture: 'tap the conversation (next line, then your reply); the SKIP button shows all the text at once', label: 'Conversation: a tap finishes the line being typed, then goes to the next line, then picks your reply; Skip shows the rest of the text at once (it never skips your reply)', short: '', works: true },
  { action: 'dockMenu', gesture: 'press and HOLD a row of the village list until its ring fills (let go early to cancel)', label: 'Village list and train menu: press and HOLD a row until its ring fills (let go early to cancel); sail logo screen: tap a row = select + choose; a row with arrows: tap its left part = back, right part = on; the round Back button in the top row goes up a level inside a category (the top screen has no such button: Set sail is a row)', short: '', works: true },
  { action: 'toggleNorthUp', gesture: 'pause menu row Minimap north up', label: 'Minimap north up / heading up (key Z; the pad uses this pause-menu row)', short: '', works: true },
  { action: 'placeWaypoint', gesture: 'WP button on the map (below the X), or tap the cursor again', label: 'Map: set a waypoint at the cursor (a tap moves the cursor); on the waypoint it removes it', short: '', works: true },
  { action: 'cycleLegend', gesture: 'Legend button on the map (left of WP)', label: 'Map legend: show / hide (a phone that cannot hold it all steps through its parts first)', short: '', works: true },
  { action: 'clearWaypoint', gesture: 'WP button while the cursor is on the waypoint', label: 'Map: clear the waypoint', short: '', works: true },
  { action: 'musicHeld', gesture: 'pad: hold D-pad right (a tap = the next piece)', label: 'Music off / on (hold D-pad right; the pause menu\'s Music row also sets it)', short: '', works: true },
  { action: 'nextMusic', gesture: 'no button yet (planned: stage 3; the pad has D-pad right, the keyboard C)', label: 'The next piece of music (the playlist moves on by itself at the end of each piece)', short: '', works: false },
  { action: 'toggleControls', gesture: '"?" button, top right row', label: 'Show / hide this help', short: 'Help', target: 'help', works: true },
  { action: 'toggleInfo', gesture: 'debug toggle (planned: stage 3)', label: 'Debug info', short: '', works: false },
  { action: 'stepScene', gesture: 'debug toggle (planned: stage 3; the pause menu Scene row works now)', label: 'Previous / next test scene', short: '', works: false },
  { action: 'cycleBurn', gesture: 'debug toggle (planned: stage 3)', label: 'Performance test burn 0 / 8 / 16 / 32 ms a frame', short: '', works: false },
  { action: 'cycleDust', gesture: 'debug toggle (planned: stage 3)', label: 'Dust live / 0 / 0.5 / 1', short: '', works: false },
  { action: 'scrub', gesture: 'debug toggle (planned: stage 3)', label: 'Time of day back / forward', short: '', works: false },
  { action: 'toggleFreeze', gesture: 'debug toggle (planned: stage 3)', label: 'Freeze / unfreeze time', short: '', works: false },
  { action: 'boost', gesture: 'debug toggle (planned: stage 3)', label: 'Ludicrous speed', short: '', works: false },
  { action: 'buildDock', gesture: 'debug toggle (planned: stage 3)', label: 'Build the next dock of the nearest village (dev)', short: '', works: false },
  { action: 'togglePerfectDocks', gesture: 'debug toggle (planned: stage 3)', label: 'Perfect world (every dock built) on / off (dev)', short: '', works: false },
  { action: 'toggleMapReveal', gesture: 'debug toggle (planned: stage 3)', label: 'Maps fully revealed / as discovered (dev, Q565)', short: '', works: false },
  { action: 'debugStorm', gesture: 'debug toggle (planned: stage 3)', label: 'Dust storm: coming / on top of you (dev)', short: '', works: false },
  { action: 'togglePirates', gesture: 'debug toggle (planned: stage 3)', label: 'Pirates leave you alone on / off (dev)', short: '', works: false },
  { action: 'menu', gesture: 'tap', label: 'Pause menu: tap a tab = open it; tap a row = select + activate', short: '', works: true },
  { action: 'report', gesture: 'tap Email report / Copy report / Close in the report panel (pause menu row Send performance report, shown once a report is ready)', label: 'Performance report: read it, then email it (a real mailto: link, nothing is sent by the game) or copy it', short: '', works: true },
  { action: 'tilt', gesture: 'pause menu row Tilt steering (off by default)', label: 'Steer by tilting the phone like a wheel; the neutral pose is where you hold it when you switch it on and each time you resume', short: '', works: true },
  { action: 'fullscreen', gesture: 'pause menu row Fullscreen (the first tap also asks for it)', label: 'Fullscreen, landscape', short: '', works: true },
]
/** Touch gestures that are not game actions (camera and steering are read directly, like the pad's sticks). */
export const TOUCH_GESTURES: readonly { gesture: string; label: string; short: string; target: TouchTarget }[] = [
  { gesture: 'left 40 % of the screen: drag', label: 'Steer (a floating stick appears where your finger lands; left / right)', short: 'Drag here to steer', target: 'steer' },
  { gesture: 'free area: drag', label: 'Turn the camera', short: 'Drag anywhere else: camera', target: 'look' },
  { gesture: 'two fingers on free areas: pinch', label: 'Zoom the camera', short: 'Two fingers: zoom', target: 'pinch' },
]
