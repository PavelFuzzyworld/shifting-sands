// Kenney Input Prompts glyphs (CC0), by pad family. Loaded as engine textures (one image each, 64x64) plus the
// controller line drawings (CC BY 4.0, see src/input/padLayouts.ts). A glyph id is `${family}:${slot}`, a keyboard
// glyph is its own id, a drawing is `art:${family}`. The texture index of an id is its position in GLYPH_IDS.
import type { PadSlot } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'

const FILES: Record<PadFamily, Record<PadSlot, string>> = {
  playstation: {
    l1: 'playstation_trigger_l1.png', l2: 'playstation_trigger_l2.png', r1: 'playstation_trigger_r1.png', r2: 'playstation_trigger_r2.png',
    lstick: 'playstation_stick_l_horizontal.png', rstick: 'playstation_stick_r.png', dpad: 'playstation_dpad.png',
    south: 'playstation_button_color_cross.png', east: 'playstation_button_color_circle.png',
    west: 'playstation_button_color_square.png', north: 'playstation_button_color_triangle.png',
    share: 'playstation5_button_create.png', options: 'playstation5_button_options.png',
  },
  xbox: {
    l1: 'xbox_lb.png', l2: 'xbox_lt.png', r1: 'xbox_rb.png', r2: 'xbox_rt.png',
    lstick: 'xbox_stick_l_horizontal.png', rstick: 'xbox_stick_r.png', dpad: 'xbox_dpad.png',
    south: 'xbox_button_color_a.png', east: 'xbox_button_color_b.png', west: 'xbox_button_color_x.png', north: 'xbox_button_color_y.png',
    share: 'xbox_button_view.png', options: 'xbox_button_menu.png',
  },
  nintendo: {
    l1: 'switch_button_l.png', l2: 'switch_button_zl.png', r1: 'switch_button_r.png', r2: 'switch_button_zr.png',
    lstick: 'switch_stick_l_horizontal.png', rstick: 'switch_stick_r.png', dpad: 'switch_dpad.png',
    // Nintendo's letters sit in other places: bottom B, right A, left Y, top X.
    south: 'switch_button_b.png', east: 'switch_button_a.png', west: 'switch_button_y.png', north: 'switch_button_x.png',
    share: 'switch_button_minus.png', options: 'switch_button_plus.png',
  },
}

const KEYS: Record<string, string> = {
  key_arrows_horizontal: 'keyboard_arrows_horizontal.png', key_shift: 'keyboard_shift.png', key_space: 'keyboard_space.png',
  key_minus: 'keyboard_minus.png', key_equals: 'keyboard_equals.png', mouse_scroll: 'mouse_scroll_vertical.png', mouse_drag: 'mouse_left.png', mouse_click: 'mouse_left.png',
  key_bracket_open: 'keyboard_bracket_open.png', key_bracket_close: 'keyboard_bracket_close.png',
  key_i: 'keyboard_i.png', key_c: 'keyboard_c.png', key_b: 'keyboard_b.png', key_l: 'keyboard_l.png', key_x: 'keyboard_x.png', key_z: 'keyboard_z.png', key_n: 'keyboard_n.png', key_m: 'keyboard_m.png', key_v: 'keyboard_v.png', key_comma: 'keyboard_comma.png', key_arrow_up: 'keyboard_arrows_up.png', key_arrow_down: 'keyboard_arrows_down.png', key_tilde: 'keyboard_tilde.png', key_r: 'keyboard_r.png', key_period: 'keyboard_period.png', key_p: 'keyboard_p.png', key_e: 'keyboard_e.png', key_f: 'keyboard_f.png', key_q: 'keyboard_q.png', key_y: 'keyboard_y.png',
  key_esc: 'keyboard_escape.png', key_backspace: 'keyboard_backspace.png', key_enter: 'keyboard_enter.png', key_delete: 'keyboard_delete.png', key_w: 'keyboard_w.png', key_a: 'keyboard_a.png', key_s: 'keyboard_s.png', key_d: 'keyboard_d.png', key_arrows: 'keyboard_arrows.png',
}

/** The controller drawings, in public/assets/controller-art/. */
const ART: Record<PadFamily, string> = {
  playstation: 'padart-playstation.png', xbox: 'padart-xbox.png', nintendo: 'padart-nintendo.png',
}

const FAMILIES: PadFamily[] = ['playstation', 'xbox', 'nintendo']
const DPAD_PREFIX: Record<PadFamily, string> = { playstation: 'playstation', xbox: 'xbox', nintendo: 'switch' }
export type DpadDir = 'up' | 'down' | 'left' | 'right'
/** The d-pad picture with one arm lit red (the plain one, `${family}:dpad`, is all white). */
export const dpadGlyphId = (family: PadFamily, dir: DpadDir): string => `${family}:dpad_${dir}`
/** Q701 (Pavel 2026-11-24: an icon, not the text 'R3'): the right stick PRESSED (R3 / RS / R stick click), `${family}:rstickPress`. */
const STICK_PRESS: Record<PadFamily, string> = { playstation: 'playstation_stick_r_press.png', xbox: 'xbox_stick_r_press.png', nintendo: 'switch_stick_r_press.png' }
export const rstickPressGlyphId = (family: PadFamily): string => `${family}:rstickPress`
const ENTRIES: [string, string][] = [
  ...FAMILIES.map((f): [string, string] => [`${f}:rstickPress`, `ui/${STICK_PRESS[f]}`]),
  ...FAMILIES.flatMap((f) => Object.entries(FILES[f]).map(([slot, file]): [string, string] => [`${f}:${slot}`, `ui/${file}`])),
  ...FAMILIES.flatMap((f) => (['up', 'down', 'left', 'right'] as const).map((d): [string, string] => [`${f}:dpad_${d}`, `ui/${DPAD_PREFIX[f]}_dpad_${d}.png`])),
  ...Object.entries(KEYS).map(([id, file]): [string, string] => [id, `ui/${file}`]),
  ...FAMILIES.map((f): [string, string] => [`art:${f}`, `controller-art/${ART[f]}`]),
]
export const GLYPH_IDS = ENTRIES.map(([id]) => id)
/** Image URLs for engineInit, in GLYPH_IDS order. */
export const glyphUrls = (base: string): string[] => ENTRIES.map(([, path]) => `${base}assets/${path}`)
export const glyphTexture = (id: string): number => GLYPH_IDS.indexOf(id)
export const padGlyphId = (family: PadFamily, slot: PadSlot): string => `${family}:${slot}`
