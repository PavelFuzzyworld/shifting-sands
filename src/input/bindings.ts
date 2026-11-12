// The one table of controls, for the on-screen overlay (and later the pause menu and tutorial).
// Face buttons are named by position (south = Cross / A / B, east = Circle / B / A, west = Square / X / Y, north = Triangle / Y / X),
// so the same table serves every pad family. Pure data: no engine, no DOM. `works: false` means planned (shown dimmed, "soon"). Three sets: play (the default), debug (L1 held: what the buttons do then) and the map screen. The logic that decides which applies is src/input/controlMode.ts.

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
  { slot: 'dpad', label: 'Zoom (up / down), ship lanterns (left); pause menu: move', works: true },
  { slot: 'lstick', label: 'Steer (touchpad press: world map)', works: true },
  { slot: 'r2', label: 'Throttle / speed up (analog)', works: true },
  { slot: 'r1', label: 'Reset camera behind the ship', works: true },
  { slot: 'options', label: 'Pause menu (D-pad, Cross; Circle resumes)', works: true },
  { slot: 'north', label: 'Show / hide this panel', works: true },
  { slot: 'east', label: 'Rumble off / on', works: true },
  { slot: 'west', label: 'Horn / flare (planned)', works: false },
  { slot: 'south', label: 'Interact / dock / dig (planned)', works: false },
  { slot: 'rstick', label: 'Look around (click: show / hide this panel)', works: true },
]

/** While the pause menu is open these slots mean something else (the controls panel shows this list then). */
const PAUSED_ROWS: Partial<Record<PadSlot, PadControl>> = {
  dpad: { slot: 'dpad', label: 'Pause menu: select (up / down), change (left / right)', works: true },
  south: { slot: 'south', label: 'Pause menu: activate', works: true },
  east: { slot: 'east', label: 'Pause menu: resume (cancels Reset map)', works: true },
  options: { slot: 'options', label: 'Pause menu: resume', works: true },
}
export const PAD_PAUSED_CONTROLS: readonly PadControl[] = PAD_CONTROLS.map((c) => PAUSED_ROWS[c.slot] ?? c)

/** Debug mode (L1 held): only the slots that mean something then; none of these work without L1. */
export const PAD_DEBUG_CONTROLS: readonly PadControl[] = [
  { slot: 'l1', label: 'Debug mode (you are holding it): collision circles shown', works: true },
  { slot: 'south', label: 'Afterburner (hold)', works: true },
  { slot: 'north', label: 'Ludicrous speed (hold)', works: true },
  { slot: 'west', label: 'Time of day back (hold)', works: true },
  { slot: 'east', label: 'Time of day forward (hold)', works: true },
  { slot: 'dpad', label: 'Previous / next scene (left / right)', works: true },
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
/** The footer line of the map screen. */
export const mapFooter = (pad: boolean): string => (pad ? PAD_MAP_CONTROLS : KEY_MAP_CONTROLS).map((c) => `${c.keys}: ${c.label}`).join('   ')

export const KEY_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_arrows_horizontal'], label: 'Steer', works: true },
  { glyphs: ['key_arrow_up'], label: 'Throttle / speed up (Up or W)', works: true },
  { glyphs: ['key_arrow_down', 'key_space'], label: 'Brake / slow down (Down, S or Space)', works: true },
  { glyphs: ['key_minus', 'key_equals', 'mouse_scroll'], label: 'Zoom camera', works: true },
  { glyphs: ['key_r'], label: 'Reset camera behind the ship', works: true },
  { glyphs: ['key_tilde'], label: 'Debug mode (hold: the keys change, see Debug)', works: true },
  { glyphs: ['key_p'], label: 'Pause menu (arrows / W S A D, Enter; P resumes)', works: true },
  { glyphs: ['key_m'], label: 'World map (M or Backspace closes it)', works: true },
  { glyphs: ['key_c'], label: 'Show / hide this panel', works: true },
  { glyphs: ['key_x'], label: 'Rumble off / on', works: true },
  { glyphs: ['key_n'], label: 'Ship lanterns: auto / on / off', works: true },
  { glyphs: [], label: 'Look around', works: false },
  { glyphs: [], label: 'Spyglass, horn / flare', works: false },
]

/** Debug mode (the ` key held): none of these work without it. */
export const KEY_DEBUG_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_b'], label: 'Afterburner (hold)', works: true },
  { glyphs: ['key_l'], label: 'Ludicrous speed (hold)', works: true },
  { glyphs: ['key_bracket_open', 'key_bracket_close'], label: 'Previous / next test scene', works: true },
  { glyphs: ['key_comma', 'key_period'], label: 'Time of day back / forward (hold)', works: true },
  { glyphs: ['key_i'], label: 'Debug info', works: true },
]
