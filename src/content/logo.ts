// PLACEHOLDER TEXT (Q304): the sail logo (Q366): the dock menu's row, the logo screen's rows and status lines, and the names of the icons and colours (by the
// ids in src/sim/logos.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words. `{icon}` and `{colour}` are filled by `logoText`.
export type LogoTextId = 'row' | 'title' | 'icon' | 'colour' | 'descIcon' | 'descColour' | 'status' | 'statusIcon' | 'statusColour' | 'statusRule'

export const LOGO_TEXT: Record<LogoTextId, string> = {
  row: 'Change your sail logo',
  title: 'Your sail logo',
  icon: 'Emblem: {icon}',
  colour: 'Colour: {colour}',
  descIcon: 'Step to another emblem, one that no village flies.',
  descColour: 'Step to another colour, one that no village flies.',
  status: 'Your logo flies on your sails',
  statusIcon: 'Emblem: {icon}',
  statusColour: 'Colour: {colour}',
  statusRule: 'Village emblems and colours are taken',
}

export const ICON_NAMES: Record<string, string> = {
  crown_a: 'Crown', shield: 'Shield', sword: 'Sword', bow: 'Bow', campfire: 'Campfire', flag_triangle: 'Pennant', structure_tower: 'Tower', structure_church: 'Chapel',
  resource_wheat: 'Wheat', resource_apple: 'Apple', resource_lumber: 'Logs', suit_hearts: 'Heart', suit_spades: 'Spade', suit_clubs: 'Club', suit_diamonds: 'Diamond',
  chess_knight: 'Knight', hourglass: 'Hourglass', pouch: 'Pouch', flask_full: 'Flask', book_open: 'Book', star: 'Star', gear: 'Gear', trophy: 'Cup', target: 'Target', musicOn: 'Note',
}

export const COLOUR_NAMES: Record<string, string> = {
  crimson: 'Crimson', orange: 'Orange', gold: 'Gold', olive: 'Olive', green: 'Green', teal: 'Teal', sky: 'Sky blue', navy: 'Navy', purple: 'Purple', rose: 'Rose', brown: 'Brown', black: 'Black',
}

export function logoText(id: LogoTextId, v: { icon?: string; colour?: string } = {}): string {
  return LOGO_TEXT[id].replace('{icon}', ICON_NAMES[v.icon ?? ''] ?? v.icon ?? '').replace('{colour}', COLOUR_NAMES[v.colour ?? ''] ?? v.colour ?? '')
}
