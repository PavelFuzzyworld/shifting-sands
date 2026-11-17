// Sail logos (Q366): every village has a logo, a Kenney icon in a colour, shown on the sails of its boats and beside its name on the map. The player has a logo
// of their own, shown on their sails, which they change at any dock (Pavel, 2026-11-17). The player's logo never uses a village's colour, nor an icon of the
// same kind (group) as a village's, so a sail always tells whose boat it is. (Later: the Shifting Island, the player's real home, flies flags in the player's
// logo, whatever they choose.) Pure: no engine, no DOM. src/render/logos.ts draws them; the icons are in public/assets/logos/ (tools/copy-assets.mjs).
import { stream } from './rng.ts'

export interface LogoIcon {
  /** The file name in public/assets/logos/ (without .png); its name is in src/content/logo.ts (ICON_NAMES). */
  id: string
  /** Icons of one group count as similar: the player cannot pick one from a group a village uses. */
  group: string
}

export const LOGO_ICONS: readonly LogoIcon[] = [
  { id: 'crown_a', group: 'crown' },
  { id: 'shield', group: 'shield' },
  { id: 'sword', group: 'sword' },
  { id: 'bow', group: 'bow' },
  { id: 'campfire', group: 'fire' },
  { id: 'flag_triangle', group: 'flag' },
  { id: 'structure_tower', group: 'building' },
  { id: 'structure_church', group: 'building' },
  { id: 'resource_wheat', group: 'wheat' },
  { id: 'resource_apple', group: 'apple' },
  { id: 'resource_lumber', group: 'lumber' },
  { id: 'suit_hearts', group: 'suit' },
  { id: 'suit_spades', group: 'suit' },
  { id: 'suit_clubs', group: 'suit' },
  { id: 'suit_diamonds', group: 'suit' },
  { id: 'chess_knight', group: 'knight' },
  { id: 'hourglass', group: 'hourglass' },
  { id: 'pouch', group: 'pouch' },
  { id: 'flask_full', group: 'flask' },
  { id: 'book_open', group: 'book' },
  { id: 'star', group: 'star' },
  { id: 'gear', group: 'gear' },
  { id: 'trophy', group: 'trophy' },
  { id: 'target', group: 'target' },
  { id: 'musicOn', group: 'music' },
]

export interface LogoColour {
  /** Its name is in src/content/logo.ts (COLOUR_NAMES). */
  id: string
  /** sRGB 0..1 (the icon is white, so this is the colour it shows in full light). */
  rgb: readonly [number, number, number]
}

export const LOGO_COLOURS: readonly LogoColour[] = [
  { id: 'crimson', rgb: [0.75, 0.13, 0.12] },
  { id: 'orange', rgb: [0.93, 0.45, 0.08] },
  { id: 'gold', rgb: [0.86, 0.66, 0.05] },
  { id: 'olive', rgb: [0.45, 0.56, 0.1] },
  { id: 'green', rgb: [0.1, 0.5, 0.25] },
  { id: 'teal', rgb: [0.03, 0.53, 0.53] },
  { id: 'sky', rgb: [0.15, 0.5, 0.82] },
  { id: 'navy', rgb: [0.12, 0.18, 0.52] },
  { id: 'purple', rgb: [0.45, 0.18, 0.62] },
  { id: 'rose', rgb: [0.82, 0.2, 0.5] },
  { id: 'brown', rgb: [0.45, 0.26, 0.12] },
  { id: 'black', rgb: [0.12, 0.12, 0.14] },
]

/** A logo: indices into LOGO_ICONS and LOGO_COLOURS. */
export interface Logo { icon: number; colour: number }

/** Each village's logo (index = the world's village index), fixed by the seed: no two villages share a colour or an icon group. */
export function villageLogos(seed: number, count: number): Logo[] {
  const rng = stream(seed, 'logos')
  const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!] } return a }
  const groups = shuffle([...new Set(LOGO_ICONS.map((i) => i.group))])
  const colours = shuffle(LOGO_COLOURS.map((_, i) => i))
  const out: Logo[] = []
  for (let v = 0; v < count; v++) {
    const g = groups[v % groups.length]!, inGroup = LOGO_ICONS.flatMap((ic, i) => (ic.group === g ? [i] : []))
    out.push({ icon: inGroup[Math.floor(rng() * inGroup.length)]!, colour: colours[v % colours.length]! })
  }
  return out
}

/** The icons the player may pick: none from a group a village uses. */
export function playerIcons(villages: readonly Logo[]): number[] {
  const taken = new Set(villages.map((l) => LOGO_ICONS[l.icon]!.group))
  return LOGO_ICONS.flatMap((ic, i) => (taken.has(ic.group) ? [] : [i]))
}

/** The colours the player may pick: none a village uses. */
export function playerColours(villages: readonly Logo[]): number[] {
  const taken = new Set(villages.map((l) => l.colour))
  return LOGO_COLOURS.flatMap((_, i) => (taken.has(i) ? [] : [i]))
}

/** The player's logo made valid: a part a village uses (or out of range) becomes the first allowed one. */
export function fixPlayerLogo(l: Logo, villages: readonly Logo[]): Logo {
  const icons = playerIcons(villages), colours = playerColours(villages)
  return { icon: icons.includes(l.icon) ? l.icon : icons[0] ?? 0, colour: colours.includes(l.colour) ? l.colour : colours[0] ?? 0 }
}

/** The player's logo before they choose one: picked by the seed from the allowed icons and colours. */
export function defaultPlayerLogo(seed: number, villages: readonly Logo[]): Logo {
  const rng = stream(seed, 'player-logo'), icons = playerIcons(villages), colours = playerColours(villages)
  return fixPlayerLogo({ icon: icons[Math.floor(rng() * icons.length)] ?? 0, colour: colours[Math.floor(rng() * colours.length)] ?? 0 }, villages)
}

/** The next (dir 1) or previous (dir -1) allowed icon or colour, wrapping round. */
export function cycleLogo(l: Logo, part: 'icon' | 'colour', dir: 1 | -1, villages: readonly Logo[]): Logo {
  const list = part === 'icon' ? playerIcons(villages) : playerColours(villages)
  if (list.length === 0) return l
  const at = list.indexOf(l[part]), next = list[((at < 0 ? 0 : at + dir) % list.length + list.length) % list.length]!
  return { ...l, [part]: next }
}

/** Saved per world (the ids, not the indices, so a reordered list keeps the choice). */
export const playerLogoKey = (seed: number): string => `shifting-sands:logo:v1:seed${seed}`
export const encodePlayerLogo = (l: Logo): string => JSON.stringify([1, LOGO_ICONS[l.icon]?.id, LOGO_COLOURS[l.colour]?.id])
export function decodePlayerLogo(text: string | null | undefined): Logo | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || a[0] !== 1) return undefined
    const icon = LOGO_ICONS.findIndex((i) => i.id === a[1]), colour = LOGO_COLOURS.findIndex((c) => c.id === a[2])
    return icon < 0 || colour < 0 ? undefined : { icon, colour }
  } catch {
    return undefined
  }
}
