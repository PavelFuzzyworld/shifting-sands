// The sail logo (Q304, Q366): the dock menu's row, the logo screen's rows and status lines, and the names of the icons and colours (by the
// ids in src/sim/logos.ts). THE WORDS ARE IN src/content/text/en/logo.yaml (Q776); this file holds the ids and the fill helper. `{icon}` and `{colour}` are filled by `logoText`.
import EN from './text/en.gen.ts'
export type LogoTextId = 'row' | 'title' | 'iconLabel' | 'colourLabel' | 'icon' | 'colour' | 'descIcon' | 'descColour' | 'status' | 'statusIcon' | 'statusColour' | 'statusRule'

export const LOGO_TEXT: Record<LogoTextId, string> = EN.logo.logo

export const ICON_NAMES: Record<string, string> = EN.logo.iconNames

export const COLOUR_NAMES: Record<string, string> = EN.logo.colourNames

export function logoText(id: LogoTextId, v: { icon?: string; colour?: string } = {}): string {
  return LOGO_TEXT[id].replaceAll('{iconLabel}', LOGO_TEXT.iconLabel).replaceAll('{colourLabel}', LOGO_TEXT.colourLabel).replaceAll('{icon}', ICON_NAMES[v.icon ?? ''] ?? v.icon ?? '').replaceAll('{colour}', COLOUR_NAMES[v.colour ?? ''] ?? v.colour ?? '')
}
