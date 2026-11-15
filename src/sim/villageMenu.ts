// The village menu shown while the ship lies at a dock (Q302): what a village offers, as plain data. Pure: no engine, no DOM. A minimal first version
// (Q296 replaces the screen and these rows with the real village interaction); src/ui/villageMenu.ts draws it, src/sim/dockFlow.ts drives the selection.
export type VillageRowId = 'home' | 'trade' | 'talk' | 'undock'
export interface VillageRow { id: VillageRowId; label: string; enabled: boolean; note?: string }
export interface VillageInfo {
  name: string
  /** The dock (0-based) and how many docks the village has built. */
  slot: number
  slots: number
  people: number
  /** How many of this village's people were lost, and how many are home again. */
  lost: number
  home: number
  trading: boolean
  /** The goods in the village's store and the ones shipped (Q292); undefined when the village has no garden. */
  goods?: number
  shipped?: number
  /** How many travellers of this village are aboard the player's ship now. */
  aboardHere: number
  /** A traveller is walking ashore now. */
  landing: boolean
}

/** The menu rows, top to bottom. */
export function villageRows(i: VillageInfo): VillageRow[] {
  const home: VillageRow = i.landing ? { id: 'home', label: 'Bringing them home...', enabled: false } : i.aboardHere > 0 ? { id: 'home', label: `Bring travellers home (${i.aboardHere})`, enabled: true } : { id: 'home', label: 'Bring travellers home', enabled: false, note: 'nobody aboard' }
  return [
    home,
    { id: 'trade', label: 'Trade', enabled: false, note: 'soon' },
    { id: 'talk', label: 'Talk', enabled: false, note: 'soon' },
    i.landing ? { id: 'undock', label: 'Undock', enabled: false, note: 'wait for them to land' } : { id: 'undock', label: 'Undock', enabled: true },
  ]
}

export function statusLines(i: VillageInfo): string[] {
  const out = [`Dock ${i.slot + 1} of ${i.slots}`, `People: ${i.people}`, i.lost === 0 ? 'Nobody from here is lost' : `Home again: ${i.home} of ${i.lost} lost`, i.trading ? 'Trading' : 'No trade until everyone is home']
  if (i.goods !== undefined) out.push(`Goods in store: ${i.goods} (shipped ${i.shipped ?? 0})`)
  return out
}

/** The first enabled row (the one selected when the menu opens): 'home' when someone of this village is aboard, otherwise 'undock'. */
export const firstEnabled = (rows: readonly VillageRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
/** Moves the selection `dir` (-1 up, +1 down) over the enabled rows, wrapping. */
export function moveSel(rows: readonly VillageRow[], sel: number, dir: -1 | 1): number {
  for (let k = 1; k <= rows.length; k++) { const j = (sel + dir * k + rows.length * 2) % rows.length; if (rows[j]!.enabled) return j }
  return sel
}

export interface MenuLayout { x: number; y: number; w: number; h: number; rowH: number; top: number; header: number }
/** A panel centred across the screen, 520 px wide (touch: 70 % of the width, centred down too; desktop: at the top, the controls panel takes the bottom), a header (title and status lines; touch: title and one line) and `rows` rows of 48 px (touch 56 * scale). `top` is the y of the first row. */
export function villageMenuLayout(w: number, h: number, rows: number, touch: boolean, scale = 1): MenuLayout {
  const pw = touch ? 0.7 * w : 520, rowH = (touch ? 56 : 48) * scale, header = (touch ? 64 : 160) * scale, foot = touch ? 8 * scale : 44
  const ph = header + rows * rowH + foot, x = (w - pw) / 2, y = touch ? Math.max(0, (h - ph) / 2) : 14 // (a desktop panel sits at the top: the controls panel takes the bottom)
  return { x, y, w: pw, h: ph, rowH, top: y + header, header }
}

/** The row at (x, y), or -1. */
export function villageMenuPick(lay: MenuLayout, x: number, y: number, rows: number): number {
  if (x < lay.x || x > lay.x + lay.w || y < lay.top || y >= lay.top + rows * lay.rowH) return -1
  return Math.floor((y - lay.top) / lay.rowH)
}
