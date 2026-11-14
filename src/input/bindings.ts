// The one table of controls, for the on-screen overlay (and later the pause menu and tutorial).
// Face buttons are named by position (south = Cross / A / B, east = Circle / B / A, west = Square / X / Y, north = Triangle / Y / X),
// so the same table serves every pad family. Pure data: no engine, no DOM. `works: false` means planned (shown dimmed, "soon"). Three sets: play (the default), debug (L1 held: what the buttons do then) and the map screen. The logic that decides which applies is src/input/controlMode.ts.

import type { Actions } from './controlMode.ts'

export type PadSlot = 'l1' | 'l2' | 'r1' | 'r2' | 'lstick' | 'rstick' | 'dpad' | 'south' | 'east' | 'west' | 'north' | 'share' | 'options'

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
export const PAD_CONTROLS: readonly PadControl[] = [
  { slot: 'l2', label: 'Brake / slow down (analog)', works: true },
  { slot: 'l1', label: 'Debug mode (hold)', works: true },
  { slot: 'share', label: 'Debug info (with L1)', works: true },
  { slot: 'dpad', label: 'Zoom (up/down), lanterns (left), minimap (right)', works: true },
  { slot: 'lstick', label: 'Steer (touchpad press: world map)', works: true },
  { slot: 'r2', label: 'Throttle / speed up (analog)', works: true },
  { slot: 'r1', label: 'Reset camera behind the ship', works: true },
  { slot: 'options', label: 'Pause menu (D-pad, Cross; Circle resumes)', works: true },
  { slot: 'north', label: 'Show / hide this panel', works: true },
  { slot: 'east', label: 'Rumble off / on', works: true },
  { slot: 'west', label: 'Horn / flare (planned)', works: false },
  { slot: 'south', label: 'Interact: take aboard / bring home a stranded traveller (stop close)', works: true },
  { slot: 'rstick', label: 'Look around (click: show / hide this panel)', works: true },
]

/** While the pause menu is open these slots mean something else (the controls panel shows this list then). */
const PAUSED_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Pause menu: select (up / down), change (left / right)', works: true },
  south: { slot: 'south', label: 'Pause menu: activate', works: true },
  east: { slot: 'east', label: 'Pause menu: resume (cancels Reset everything)', works: true },
  options: { slot: 'options', label: 'Pause menu: resume', works: true },
}
export const PAD_PAUSED_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => PAUSED_ROWS[c.slot] ?? c)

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
  { slot: 'l1', label: 'Debug mode (you are holding it): collision circles shown', works: true },
  { slot: 'south', label: 'Freeze / unfreeze time (press)', works: true },
  { slot: 'north', label: 'Ludicrous speed (hold)', works: true },
  { slot: 'west', label: 'Time of day back (hold)', works: true },
  { slot: 'east', label: 'Time of day forward (hold)', works: true },
  { slot: 'dpad', label: 'Previous / next scene (left / right); perf test burn 0 / 8 / 16 / 32 ms (up)', works: true },
  { slot: 'share', label: 'Debug info', works: true },
]

/** The pause menu's footer on the keyboard (a pad shows glyphs instead, src/ui/pauseMenu.ts). */
export const KEY_MENU_CONTROLS: readonly MapControl[] = [
  { keys: 'Up / Down (W / S)', label: 'select' },
  { keys: 'Left / Right (A / D)', label: 'change' },
  { keys: 'Enter / Space', label: 'activate' },
  { keys: 'P', label: 'resume' },
]
export const menuFooter = (): string => KEY_MENU_CONTROLS.map((c) => `${c.keys}: ${c.label}`).join('   ')

/** The map screen, as footer hints: `keys` then `label` (generic names, the same for every pad family). */
export interface MapControl { keys: string; label: string }
export const PAD_MAP_CONTROLS: readonly MapControl[] = [
  { keys: 'Circle / touchpad', label: 'close' },
  { keys: 'right stick', label: 'pan' },
  { keys: 'D-pad up / down', label: 'zoom' },
]
export const KEY_MAP_CONTROLS: readonly MapControl[] = [
  { keys: 'M / Backspace', label: 'close' },
  { keys: 'arrows', label: 'pan' },
  { keys: '- / =', label: 'zoom' },
]
/** The map screen's footer in touch mode (no key or pad names). */
export const TOUCH_MAP_FOOTER = 'one finger: pan   two fingers: zoom   X: close'
/** The footer line of the map screen. */
export const mapFooter = (pad: boolean): string => (pad ? PAD_MAP_CONTROLS : KEY_MAP_CONTROLS).map((c) => `${c.keys}: ${c.label}`).join('   ')

export const KEY_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_arrows_horizontal'], label: 'Steer', works: true },
  { glyphs: ['key_arrow_up'], label: 'Throttle / speed up (Up or W)', works: true },
  { glyphs: ['key_arrow_down', 'key_space'], label: 'Brake / slow down (Down, S or Space)', works: true },
  { glyphs: ['key_minus', 'key_equals', 'mouse_scroll'], label: 'Zoom camera', works: true },
  { glyphs: ['mouse_drag'], label: 'Drag with the mouse: orbit the camera', works: true },
  { glyphs: ['key_r'], label: 'Reset camera behind the ship', works: true },
  { glyphs: ['key_tilde'], label: 'Debug mode (hold: the keys change, see Debug)', works: true },
  { glyphs: ['key_p'], label: 'Pause menu (arrows / W S A D, Enter; P resumes)', works: true },
  { glyphs: ['key_m'], label: 'World map (M or Backspace closes it)', works: true },
  { glyphs: ['key_c'], label: 'Show / hide this panel', works: true },
  { glyphs: ['key_x'], label: 'Rumble off / on', works: true },
  { glyphs: ['key_n'], label: 'Ship lanterns: auto / on / off', works: true },
  { glyphs: ['key_v'], label: 'Minimap: near / mid / far / off', works: true },
  { glyphs: ['key_e'], label: 'Take aboard / bring home a traveller (E or Enter)', works: true },
  { glyphs: [], label: 'Look around', works: false },
  { glyphs: [], label: 'Spyglass, horn / flare', works: false },
]

/** Debug mode (the ` key held): none of these work without it. */
export const KEY_DEBUG_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_b'], label: 'Freeze / unfreeze time (press)', works: true },
  { glyphs: ['key_l'], label: 'Ludicrous speed (hold)', works: true },
  { glyphs: ['key_bracket_open', 'key_bracket_close'], label: 'Previous / next test scene', works: true },
  { glyphs: ['key_comma', 'key_period'], label: 'Time of day back / forward (hold)', works: true },
  { glyphs: ['key_i'], label: 'Debug info', works: true },
  { glyphs: [], label: 'U: performance test burn 0 / 8 / 16 / 32 ms a frame (cycles)', works: true },
]

/** Where a touch callout points (src/input/touchCallouts.ts places it next to that widget). */
export type TouchTarget = 'steer' | 'look' | 'pinch' | 'lever' | 'pause' | 'map' | 'resetCamera' | 'lanterns' | 'rumble' | 'help' | 'minimap' | 'interact'
/** The touch route of every game action (Q251; every `Actions` field has a row, a test pins that) plus the touch-only settings (tilt, fullscreen). `short` = the callout text. */
export interface TouchControl { action: keyof Actions | 'tilt' | 'fullscreen'; gesture: string; label: string; short: string; target?: TouchTarget; works: boolean }
export const TOUCH_CONTROLS: readonly TouchControl[] = [
  { action: 'mode', gesture: 'automatic', label: 'Play, debug, map and pause screens follow what is open (debug mode: planned, stage 3)', short: '', works: true },
  { action: 'throttle', gesture: 'lever, right edge, above the notch', label: 'Throttle: slide the lever up; it STAYS where you leave it (slide down to the notch for 0)', short: 'Throttle: slide up, it stays', target: 'lever', works: true },
  { action: 'brake', gesture: 'lever, below the notch', label: 'Brake: slide the lever below the notch; it springs back to 0 when you let go', short: 'Brake: below the line', target: 'lever', works: true },
  { action: 'togglePause', gesture: 'Pause button, top left', label: 'Pause menu (tap a row; left / right half of a value row changes it; the dimmed area above or below the rows resumes)', short: 'Pause menu', target: 'pause', works: true },
  { action: 'openMap', gesture: 'Map button, top right', label: 'World map (one finger pans, two fingers zoom)', short: 'Map', target: 'map', works: true },
  { action: 'closeMap', gesture: 'X button, top right (on the map)', label: 'Close the map', short: '', works: true },
  { action: 'resetCamera', gesture: 'Reset button, top right row', label: 'Reset camera behind the ship', short: 'Camera', target: 'resetCamera', works: true },
  { action: 'cycleLanterns', gesture: 'Lanterns button, top right row', label: 'Ship lanterns auto / on / off (the button shows the mode)', short: 'Lanterns', target: 'lanterns', works: true },
  { action: 'cycleMinimap', gesture: 'tap the minimap, top left', label: 'Minimap range near / mid / far (the pause menu rows Minimap and Minimap north up switch it off and turn it)', short: 'Minimap range', target: 'minimap', works: true },
  { action: 'interact', gesture: 'ABOARD / HOME button above the lever (only while someone is in reach)', label: 'Take a stranded traveller aboard, or bring one home at their village pier (stop close first; the button reads HOME there)', short: 'Aboard / home', target: 'interact', works: true },
  { action: 'toggleRumble', gesture: 'Rumble button, top right row', label: 'Rumble and phone vibration off / on', short: 'Vibrate', target: 'rumble', works: true },
  { action: 'toggleControls', gesture: '"?" button, top right row', label: 'Show / hide this help', short: 'Help', target: 'help', works: true },
  { action: 'toggleInfo', gesture: 'debug toggle (planned: stage 3)', label: 'Debug info', short: '', works: false },
  { action: 'stepScene', gesture: 'debug toggle (planned: stage 3; the pause menu Scene row works now)', label: 'Previous / next test scene', short: '', works: false },
  { action: 'cycleBurn', gesture: 'debug toggle (planned: stage 3)', label: 'Performance test burn 0 / 8 / 16 / 32 ms a frame', short: '', works: false },
  { action: 'scrub', gesture: 'debug toggle (planned: stage 3)', label: 'Time of day back / forward', short: '', works: false },
  { action: 'toggleFreeze', gesture: 'debug toggle (planned: stage 3)', label: 'Freeze / unfreeze time', short: '', works: false },
  { action: 'boost', gesture: 'debug toggle (planned: stage 3)', label: 'Ludicrous speed', short: '', works: false },
  { action: 'menu', gesture: 'tap', label: 'Pause menu: tap = select + activate', short: '', works: true },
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
