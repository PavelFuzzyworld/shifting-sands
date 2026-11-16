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
  | 'ship' | 'village' | 'villageCount' | 'aboard' | 'stranded' | 'route' | 'trader' | 'trainPassenger' | 'trainCargo' | 'railPlan'
  | 'outcrop' | 'lighthouse' | 'forestPost' | 'herd' | 'cat' | 'ghost' | 'waypoint' | 'cursor' | 'wind' | 'north' | 'edge' | 'scale' | 'marina'
export type GroundKind =
  | 'fog' | 'dunes' | 'flats' | 'badlands' | 'green' | 'rim' | 'rift' | 'outcropGround' | 'forest'
  | 'islandGreen' | 'islandWooded' | 'islandRock' | 'islandSpires' | 'islandMesa'

/** The colours of the marks (0..1), taken from what the maps drew before the legend: both maps use these. */
export const MARK_RGB = {
  ship: [1, 0.9, 0.25], villageWall: [1, 1, 1], villageRoof: [0.9, 0.25, 0.2], stranded: [1, 0.48, 0.1],
  outcropBase: [0.85, 0.54, 0.42], outcropTop: [0.94, 0.7, 0.58], lighthouseTower: [0.95, 0.92, 0.84], lighthouseLamp: [1, 0.83, 0.29],
  forestPole: [0.74, 0.55, 0.3], forestFlag: [0.5, 0.82, 0.44], trainPassenger: [0.85, 0.78, 0.6], trainCargo: [0.4, 0.28, 0.18], railDot: [0.25, 0.16, 0.09],
  waypoint: [0.25, 1, 0.8], trader: [1, 0.7, 0.28], herd: [0.79, 0.64, 0.42], cat: [0.89, 0.33, 0.17], wind: [0.35, 0.65, 1],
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
/** Where the panel starts (screen y): below the touch X button when there is one, else under the map's title lines. */
export const legendTop = (closeRect?: LegendRect): number => (closeRect ? closeRect.y + closeRect.h + 12 : 140)

export interface LegendLayout {
  rect: LegendRect
  cols: number
  rows: number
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
}
/** The panel's size and place: top right, columns grow leftwards; rows run down each column. A short screen (a phone, h < 500) gets smaller rows; if the panel would pass the left edge the rows shrink once more. `touchScale` (canvas px per CSS px on a touch screen) multiplies every size; a screen is short when its height in CSS px is under 500. A column is as wide as the room allows (up to 340 / 260 px). */
export function legendLayout(w: number, h: number, n: number, top: number, touchScale = 1): LegendLayout {
  const k = touchScale, short = h / k < 500
  const build = (rowH: number): LegendLayout => {
    const colMax = (short ? 260 : 340) * k, symW = (short ? 30 : 36) * k, header = (short ? 24 : 34) * k, foot = (short ? 16 : 22) * k, pad = 8 * k
    const bottom = h - (short ? 64 : 110)
    const rows = Math.max(1, Math.min(n, Math.floor((bottom - top - header - foot - pad) / rowH)))
    const cols = Math.max(1, Math.ceil(n / rows)), rowsBal = Math.max(1, Math.ceil(n / cols))
    const colW = Math.min(colMax, (w - 32 * k - 2 * pad) / cols)
    const width = Math.max(cols * colW, (short ? 270 : 320) * k) + 2 * pad
    const height = header + rowsBal * rowH + foot + pad
    return { rect: { x: w - 16 - width, y: top, w: width, h: height }, cols, rows: rowsBal, rowH, colW, symW, header, foot, short, scale: k }
  }
  let L = build((short ? 22 : 28) * k)
  if (L.rect.x < 16) L = build(18 * k)
  return L
}

/** The marks' argument fields of the world map (MapArgs) and the minimap (MinimapArgs) and the legend marks each one draws; 'none' = not a mark. test/mapLegend.test.ts reads both interfaces and fails when a field is missing here (so a new mark needs a legend entry). */
export const MAP_ARG_KINDS: Record<string, MarkKind[] | 'none'> = {
  w: 'none', h: 'none', view: 'none', seed: 'none', dunesOnly: 'none', explored: 'none',
  villages: ['village', 'villageCount', 'aboard'], routes: ['route'], stranded: ['stranded'], outcrops: ['outcrop'], lighthouses: ['lighthouse'],
  rail: ['railPlan'], trains: ['trainPassenger', 'trainCargo'], forestPosts: ['forestPost'], animals: ['herd', 'cat'], traders: ['trader'], ghost: ['ghost'], wind: ['wind'], ship: ['ship', 'north', 'edge', 'scale'],
  cursor: ['cursor'], readout: 'none', waypoint: ['waypoint'], padConnected: 'none', closeRect: 'none', legend: 'none',
}
export const MINIMAP_ARG_KINDS: Record<string, MarkKind[] | 'none'> = {
  rect: 'none', mode: 'none', northUp: ['north'], seed: 'none', dunesOnly: 'none', explored: 'none', fogVersion: 'none', found: 'none',
  ship: ['ship'], now: 'none', data: ['village', 'route', 'edge'], traders: ['trader'], wind: ['wind'], ghost: ['ghost'], stranded: ['stranded'], homeBound: ['aboard'],
  outcrops: ['outcrop'], lighthouses: ['lighthouse'], rail: ['railPlan'], trains: ['trainPassenger', 'trainCargo'], waypoint: ['waypoint'], forestPosts: ['forestPost'], animals: ['herd', 'cat'],
}
