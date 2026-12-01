// Q545: pad button pictures INSIDE a line of text (the first-sail tips: "L1 shows the controls" with the L1 button drawn). Each pad slot has a private-use character; the menu
// text drawing (src/ui/kit.ts measure / drawUiText) draws it as the connected pad family's button picture, like the coin icon (src/content/money.ts COIN = ). PURE.
// (the pad slot names live here: src/sim imports nothing from src/input, and src/input/bindings.ts re-exports the type)
export type PadSlot = 'l1' | 'l2' | 'r1' | 'r2' | 'lstick' | 'rstick' | 'dpad' | 'south' | 'east' | 'west' | 'north' | 'share' | 'options'

const SLOTS: readonly PadSlot[] = ['l1', 'l2', 'r1', 'r2', 'lstick', 'rstick', 'dpad', 'south', 'east', 'west', 'north', 'share', 'options']
const BASE = 0xe010
/** The character that stands for `slot`'s button picture. */
export const padGlyphChar = (slot: PadSlot): string => String.fromCharCode(BASE + SLOTS.indexOf(slot))
/** The slot a character stands for, or undefined for any other character. */
export function glyphSlotOf(ch: string): PadSlot | undefined {
  const i = ch.length === 1 ? ch.charCodeAt(0) - BASE : -1
  return i >= 0 && i < SLOTS.length ? SLOTS[i] : undefined
}
/** Text split into plain runs and single icon characters (the coin U+E000, the hull U+E001 (Q692), the lumber U+E002 (Q493) and the pad glyphs U+E010..), in order. */
export const splitIcons = (text: string): string[] => text.split(/([\uE000-\uE002\uE010-\uE01F])/).filter((p) => p !== '')
/** Does the text hold any icon character? */
export const hasIcons = (text: string): boolean => /[\uE000-\uE002\uE010-\uE01F]/.test(text)
