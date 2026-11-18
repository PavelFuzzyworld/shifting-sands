// The map legend (Q299, 2026-11-15): what every mark and ground colour on the world map and the minimap means. PURE data and layout (no engine, no DOM; the drawing is src/ui/map.ts
// and src/ui/mapSymbols.ts). ONE source of truth so the legend and the maps cannot drift: the ground colours are REFERENCES to the exports of src/sim/mapView.ts (never copied numbers),
// the mark colours (MARK_RGB) are what both maps draw with, and test/mapLegend.test.ts reads MapArgs / MinimapArgs and fails when a new field has no legend entry.
import { BIOMES } from './biomes.ts'
import { LEGEND_TEXT } from '../content/legend.ts'
import { BIOME_RGB, FOG_RGB, FOREST_RGB, ISLAND_RGB, OUTCROP_RGB, RIFT_RGB, ROCK_RGB, type Rgb } from './mapView.ts'

/** The legend screen: hidden, the marks page, or the ground colours page. */
export type LegendPage = 'off' | 'marks' | 'ground'
export const DEFAULT_LEGEND_PAGE: LegendPage = 'marks'
/** The saved choice: a page, or 'auto' = no choice made yet (Pavel, 2026-11-15): hidden on a touch device (on a phone the marks page covers most of the small map and swallows taps; one tap on LEGEND shows it), the marks page on desktop and pad. */
export type LegendSetting = LegendPage | 'auto'
export const DEFAULT_LEGEND_SETTING: LegendSetting = 'auto'
/** An old save has none, a garbage value is wrong: both give 'auto'. */
export const parseLegendSetting = (v: unknown): LegendSetting => (v === 'off' || v === 'marks' || v === 'ground' ? v : 'auto')
/** The page to show now: a saved choice as it is, 'auto' by the active device. */
export const resolveLegend = (s: LegendSetting, touch: boolean): LegendPage => (s === 'auto' ? (touch ? 'off' : 'marks') : s)
/** off -> marks -> ground -> off (Triangle / L / the touch LEGEND button on the map screen). */
export const nextLegendPage = (p: LegendPage): LegendPage => (p === 'off' ? 'marks' : p === 'marks' ? 'ground' : 'off')
/** An old save has none, a garbage value is wrong: both give the default 'marks'. */
export const parseLegendPage = (v: unknown): LegendPage => (v === 'off' || v === 'marks' || v === 'ground' ? v : DEFAULT_LEGEND_PAGE)

export type MarkKind =
  | 'ship' | 'village' | 'villageCount' | 'aboard' | 'stranded' | 'route' | 'trader' | 'pirate' | 'pirateRoute' | 'trainPassenger' | 'trainCargo' | 'railPlan'
  | 'outcrop' | 'lighthouse' | 'forestPost' | 'herd' | 'cat' | 'ghost' | 'waypoint' | 'cursor' | 'wind' | 'north' | 'edge' | 'scale' | 'marina'
export type GroundKind =
  | 'fog' | 'dunes' | 'flats' | 'badlands' | 'green' | 'rim' | 'rift' | 'outcropGround' | 'forest'
  | 'islandGreen' | 'islandWooded' | 'islandRock' | 'islandSpires' | 'islandMesa'

/** The colours of the marks (0..1), taken from what the maps drew before the legend: both maps use these. */
export const MARK_RGB = {
  ship: [1, 0.9, 0.25], villageWall: [1, 1, 1], villageRoof: [0.9, 0.25, 0.2], stranded: [1, 0.48, 0.1],
  outcropBase: [0.85, 0.54, 0.42], outcropTop: [0.94, 0.7, 0.58], lighthouseTower: [0.95, 0.92, 0.84], lighthouseLamp: [1, 0.83, 0.29],
  forestPole: [0.74, 0.55, 0.3], forestFlag: [0.5, 0.82, 0.44], trainPassenger: [0.85, 0.78, 0.6], trainCargo: [0.4, 0.28, 0.18], railDot: [0.25, 0.16, 0.09],
  waypoint: [0.25, 1, 0.8], trader: [1, 0.7, 0.28], herd: [0.79, 0.64, 0.42], cat: [0.89, 0.33, 0.17], wind: [0.35, 0.65, 1], pirate: [0.92, 0.2, 0.17],
} as const satisfies Record<string, Rgb>

/** A CSS colour string for canvas 2D (build it once at module level, not per frame). */
export const rgbHex = (c: Rgb, alpha = 1): string => {
  const b = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 255)
  return alpha >= 1 ? `rgb(${b(c[0])},${b(c[1])},${b(c[2])})` : `rgba(${b(c[0])},${b(c[1])},${b(c[2])},${alpha})`
}

export interface LegendEntry {
  id: MarkKind | GroundKind
  page: 'marks' | 'ground'
  label: string
  /** Where the maps draw it. */
  where: 'both' | 'map' | 'minimap'
  /** Only listed while this option is on: `wind` (TUNING.ship.windEnabled), `trainPlan` (TUNING.trains.showPlan). */
  when?: 'wind' | 'trainPlan'
  /** Not drawn by the game yet: listed in the data but never shown (Q238 sets this to false when it draws the icon). */
  planned?: boolean
  /** Ground rows: the swatch colour (a reference to the mapView export). */
  rgb?: Rgb
}

const m = (id: MarkKind, label: string, where: LegendEntry['where'], extra: Partial<LegendEntry> = {}): LegendEntry => ({ id, page: 'marks', label, where, ...extra })
const g = (id: GroundKind, label: string, rgb: Rgb): LegendEntry => ({ id, page: 'ground', label, where: 'both', rgb })

export const LEGEND: readonly LegendEntry[] = [
  m('ship', LEGEND_TEXT.ship, 'both'),
  m('village', LEGEND_TEXT.village, 'both'),
  m('villageCount', LEGEND_TEXT.villageCount, 'map'),
  m('aboard', LEGEND_TEXT.aboard, 'both'),
  m('stranded', LEGEND_TEXT.stranded, 'both'),
  m('route', LEGEND_TEXT.route, 'both'),
  m('trader', LEGEND_TEXT.trader, 'both'),
  m('pirate', LEGEND_TEXT.pirate, 'both'),
  m('pirateRoute', LEGEND_TEXT.pirateRoute, 'map'),
  m('trainPassenger', LEGEND_TEXT.trainPassenger, 'both'),
  m('trainCargo', LEGEND_TEXT.trainCargo, 'both'),
  m('railPlan', LEGEND_TEXT.railPlan, 'both', { when: 'trainPlan' }),
  m('outcrop', LEGEND_TEXT.outcrop, 'both'),
  m('lighthouse', LEGEND_TEXT.lighthouse, 'both'),
  m('forestPost', LEGEND_TEXT.forestPost, 'both'),
  m('herd', LEGEND_TEXT.herd, 'both'),
  m('cat', LEGEND_TEXT.cat, 'both'),
  m('ghost', LEGEND_TEXT.ghost, 'both'),
  m('waypoint', LEGEND_TEXT.waypoint, 'both'),
  m('cursor', LEGEND_TEXT.cursor, 'map'),
  m('wind', LEGEND_TEXT.wind, 'both', { when: 'wind' }),
  m('north', LEGEND_TEXT.north, 'both'),
  m('edge', LEGEND_TEXT.edge, 'both'),
  m('scale', LEGEND_TEXT.scale, 'map'),
  m('marina', LEGEND_TEXT.marina, 'both', { planned: true }), // Q238 sets planned false when it draws the icon
  g('fog', LEGEND_TEXT.fog, FOG_RGB),
  g('dunes', LEGEND_TEXT.dunes, BIOME_RGB[BIOMES.indexOf('dunes')]!),
  g('flats', LEGEND_TEXT.flats, BIOME_RGB[BIOMES.indexOf('flats')]!),
  g('badlands', LEGEND_TEXT.badlands, BIOME_RGB[BIOMES.indexOf('badlands')]!),
  g('green', LEGEND_TEXT.green, BIOME_RGB[BIOMES.indexOf('green')]!),
  g('rim', LEGEND_TEXT.rim, ROCK_RGB),
  g('rift', LEGEND_TEXT.rift, RIFT_RGB),
  g('outcropGround', LEGEND_TEXT.outcropGround, OUTCROP_RGB),
  g('forest', LEGEND_TEXT.forest, FOREST_RGB),
  g('islandGreen', LEGEND_TEXT.islandGreen, ISLAND_RGB.green),
  g('islandWooded', LEGEND_TEXT.islandWooded, ISLAND_RGB.wooded),
  g('islandRock', LEGEND_TEXT.islandRock, ISLAND_RGB.rock),
  g('islandSpires', LEGEND_TEXT.islandSpires, ISLAND_RGB.spires),
  g('islandMesa', LEGEND_TEXT.islandMesa, ISLAND_RGB.mesa),
]

/** The rows of a page for the current options (planned entries and options that are off are skipped; none for 'off'). */
export function legendRows(page: LegendPage, opts: { wind: boolean; trainPlan: boolean }): LegendEntry[] {
  if (page === 'off') return []
  return LEGEND.filter((e) => e.page === page && !e.planned && (e.when === undefined || (e.when === 'wind' ? opts.wind : opts.trainPlan)))
}

export interface LegendRect { x: number; y: number; w: number; h: number }
/** Where the panel starts (screen y): below the touch X button when there is one, else near the top (the map's title lines are on the left). */
export const legendTop = (closeRect?: LegendRect): number => (closeRect ? closeRect.y + closeRect.h + 12 : 16)

export interface LegendLayout {
  /** The panel: a sidebar at the right edge from `top` down to the footer band. The map is drawn only LEFT of it (Q370). */
  rect: LegendRect
  cols: number
  rowH: number
  colW: number
  /** Width of the symbol column inside a column (the label starts after it). */
  symW: number
  header: number
  /** Height of the hint line under the rows. */
  foot: number
  short: boolean
  /** The touch scale the sizes were multiplied by (1 on a desktop). */
  scale: number
  /** Label text size (px); a label that needs two lines is drawn at 0.84 of it in a taller row. */
  textSize: number
  /** A page that does not fit the panel is split into parts; the legend key steps through them. Each part lists its rows: the index into the page's rows, the column and the y (px from the panel's top) and height of the row. */
  parts: LegendSlot[][]
}
export interface LegendSlot { i: number; col: number; y: number; h: number }
/** Splits a label into at most two lines at the space nearest its middle when it would not fit `avail` px on one line (about 0.52 em per character). */
export function wrapLabel(t: string, size: number, avail: number): string[] {
  if (t.length * size * 0.52 <= avail) return [t]
  const mid = t.length / 2
  let best = -1
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i
  return best < 0 ? [t] : [t.slice(0, best), t.slice(best + 1)]
}
/** Widest share of the screen the legend sidebar may take (the map keeps the rest; Q370). */
export const LEGEND_MAX_SHARE = 0.5
/** The sidebar's size: as few columns as possible (each up to 300 / 240 px wide, at least 250 / 180), taller rows first, then shorter ones, then another column, never wider than LEGEND_MAX_SHARE of the screen;
 *  a label that needs two lines gets a taller row. When even the widest panel does not hold the page, the page is split into parts (columns filled in order).
 *  A short screen (a phone, h < 500 CSS px) gets smaller sizes; `touchScale` (canvas px per CSS px on a touch screen) multiplies every size. */
export function legendLayout(w: number, h: number, labels: readonly string[], top: number, touchScale = 1): LegendLayout {
  const k = touchScale, short = h / k < 500
  const symW = (short ? 30 : 36) * k, header = (short ? 24 : 34) * k, foot = (short ? 16 : 22) * k, pad = 8 * k, ts = (short ? 12 : 16) * k
  const colMin = (short ? 180 : 250) * k, colMax = (short ? 240 : 300) * k
  const bottom = h - (short ? 64 : 110) * Math.min(1, k) // (above the footer lines)
  const avail = bottom - top - header - foot - pad
  const maxCols = Math.max(1, Math.floor((w * LEGEND_MAX_SHARE - 2 * pad) / colMin))
  const rowHs = [(short ? 22 : 28) * k, (short ? 18 : 24) * k]
  const pack = (cols: number, rowH: number): { colW: number; parts: LegendSlot[][] } => {
    const room = (w * LEGEND_MAX_SHARE - 2 * pad) / cols, colW = Math.min(room, Math.max(colMin, Math.min(colMax, room))) // (a narrow screen: narrower columns rather than more than LEGEND_MAX_SHARE)
    const parts: LegendSlot[][] = [[]]
    let col = 0, y = 0
    labels.forEach((t, i) => {
      const hh = wrapLabel(t, ts, colW - symW - 10).length > 1 ? rowH + 0.9 * ts : rowH
      if (y > 0 && y + hh > avail) { col++; y = 0; if (col >= cols) { parts.push([]); col = 0 } }
      parts[parts.length - 1]!.push({ i, col, y, h: hh })
      y += hh
    })
    return { colW, parts }
  }
  let best: { cols: number; rowH: number; colW: number; parts: LegendSlot[][] } | undefined
  search: for (let c = 1; c <= maxCols; c++)
    for (const rh of rowHs) {
      const p = pack(c, rh)
      if (p.parts.length === 1) { best = { cols: c, rowH: rh, ...p }; break search }
    }
  if (!best) { const rh = rowHs[rowHs.length - 1]!; best = { cols: maxCols, rowH: rh, ...pack(maxCols, rh) } }
  const used = Math.max(1, ...best.parts.flat().map((r) => r.col + 1)), width = used * best.colW + 2 * pad
  const tallest = Math.max(0, ...best.parts.flat().map((r) => r.y + r.h))
  return { rect: { x: w - width, y: top, w: width, h: Math.max(header + tallest + foot + pad, bottom - top) }, cols: used, rowH: best.rowH, colW: best.colW, symW, header, foot, short, scale: k, textSize: ts, parts: best.parts }
}

/** Everything the map screen needs about the legend now: the layout, the rows of the shown part and the map's own width (the screen left of the panel; the whole width when the legend is off). */
export interface LegendPanel { L?: LegendLayout; /** All rows of the page; `slots` places the shown part's rows. */ rows: LegendEntry[]; slots: LegendSlot[]; mapW: number; part: number; parts: number }
export function legendPanel(w: number, h: number, page: LegendPage, part: number, opts: { wind: boolean; trainPlan: boolean }, closeRect?: LegendRect, touchScale = 1): LegendPanel {
  if (page === 'off') return { rows: [], slots: [], mapW: w, part: 0, parts: 0 }
  const all = legendRows(page, opts), L = legendLayout(w, h, all.map((e) => e.label), legendTop(closeRect), touchScale), p = Math.min(Math.max(0, part), L.parts.length - 1)
  return { L, rows: all, slots: L.parts[p]!, mapW: Math.floor(L.rect.x), part: p, parts: L.parts.length }
}
/** The legend key (Triangle / L / the LEGEND button): the next part of the page, after its last part the next page (part 0). */
export const nextLegendStep = (page: LegendPage, part: number, parts: number): { page: LegendPage; part: number } =>
  page !== 'off' && part + 1 < parts ? { page, part: part + 1 } : { page: nextLegendPage(page), part: 0 }

/** The marks' argument fields of the world map (MapArgs) and the minimap (MinimapArgs) and the legend marks each one draws; 'none' = not a mark. test/mapLegend.test.ts reads both interfaces and fails when a field is missing here (so a new mark needs a legend entry). */
export const MAP_ARG_KINDS: Record<string, MarkKind[] | 'none'> = {
  w: 'none', h: 'none', view: 'none', seed: 'none', dunesOnly: 'none', explored: 'none',
  villages: ['village', 'villageCount', 'aboard'], routes: ['route'], stranded: ['stranded'], outcrops: ['outcrop'], lighthouses: ['lighthouse'],
  rail: ['railPlan'], trains: ['trainPassenger', 'trainCargo'], forestPosts: ['forestPost'], animals: ['herd', 'cat'], traders: ['trader'], pirates: ['pirate'], warnRoutes: ['pirateRoute'], ghost: ['ghost'], wind: ['wind'], ship: ['ship', 'north', 'edge', 'scale'],
  cursor: ['cursor'], readout: 'none', waypoint: ['waypoint'], padConnected: 'none', closeRect: 'none', legend: 'none',
}
export const MINIMAP_ARG_KINDS: Record<string, MarkKind[] | 'none'> = {
  rect: 'none', mode: 'none', northUp: ['north'], seed: 'none', dunesOnly: 'none', explored: 'none', fogVersion: 'none', found: 'none',
  ship: ['ship'], now: 'none', data: ['village', 'route', 'edge'], traders: ['trader'], pirates: ['pirate'], wind: ['wind'], ghost: ['ghost'], stranded: ['stranded'], homeBound: ['aboard'],
  outcrops: ['outcrop'], lighthouses: ['lighthouse'], rail: ['railPlan'], trains: ['trainPassenger', 'trainCargo'], waypoint: ['waypoint'], forestPosts: ['forestPost'], animals: ['herd', 'cat'],
}
