// The one table of controls, for the on-screen overlay (and later the pause menu and tutorial).
// Face buttons are named by position (south = Cross / A / B, east = Circle / B / A, west = Square / X / Y, north = Triangle / Y / X),
// so the same table serves every pad family. Pure data: no engine, no DOM. `works: false` means planned (shown dimmed, "soon").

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

export const PAD_CONTROLS: readonly PadControl[] = [
  { slot: 'l2', label: 'Spyglass', works: false },
  { slot: 'l1', label: 'Gear down', works: true },
  { slot: 'share', label: 'Debug info', works: true },
  { slot: 'dpad', label: 'Zoom (up/down, also in the map), scenes (left/right)', works: true },
  { slot: 'lstick', label: 'Steer (click, or touchpad press: world map)', works: true },
  { slot: 'r2', label: 'Brake', works: true },
  { slot: 'r1', label: 'Gear up', works: true },
  { slot: 'options', label: 'Pause / resume', works: true },
  { slot: 'north', label: 'Ludicrous speed (hold)', works: true },
  { slot: 'east', label: 'Rumble off / on', works: true },
  { slot: 'west', label: 'Horn / flare', works: false },
  { slot: 'south', label: 'Afterburner (hold)', works: true },
  { slot: 'rstick', label: 'Look around (click: controls; pans the map)', works: true },
]

export const KEY_CONTROLS: readonly KeyControl[] = [
  { glyphs: ['key_arrows_horizontal'], label: 'Steer', works: true },
  { glyphs: ['key_shift', 'key_shift'], label: 'Gear down (left Shift) / up (right Shift)', works: true },
  { glyphs: ['key_space'], label: 'Brake', works: true },
  { glyphs: ['key_minus', 'key_equals', 'mouse_scroll'], label: 'Zoom camera (or the map)', works: true },
  { glyphs: ['key_bracket_open', 'key_bracket_close'], label: 'Previous / next test scene', works: true },
  { glyphs: ['key_i'], label: 'Debug info', works: true },
  { glyphs: ['key_p'], label: 'Pause / resume', works: true },
  { glyphs: ['key_m'], label: 'World map (arrows pan, - / = zoom)', works: true },
  { glyphs: ['key_c'], label: 'Show / hide controls', works: true },
  { glyphs: ['key_b'], label: 'Afterburner (hold)', works: true },
  { glyphs: ['key_l'], label: 'Ludicrous speed (hold)', works: true },
  { glyphs: ['key_x'], label: 'Rumble off / on', works: true },
  { glyphs: [], label: 'Look around', works: false },
  { glyphs: [], label: 'Spyglass, horn / flare', works: false },
]
