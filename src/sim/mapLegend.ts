// The map legend (Q299, 2026-11-15): what every mark and ground colour on the world map and the minimap means. PURE data and layout (no engine, no DOM; the drawing is src/ui/map.ts
// and src/ui/mapSymbols.ts). ONE source of truth so the legend and the maps cannot drift: the ground colours are REFERENCES to the exports of src/sim/mapView.ts (never copied numbers),
// the mark colours (MARK_RGB) are what both maps draw with, and test/mapLegend.test.ts reads MapArgs / MinimapArgs and fails when a new field has no legend entry.
import { BIOMES } from './biomes.ts'
import { GROUND_SHORT, LEGEND_TEXT } from '../content/legend.ts'
import { BIOME_RGB, FOG_RGB, FOREST_RGB, ISLAND_RGB, OUTCROP_RGB, RIFT_RGB, ROCK_RGB, type Rgb } from './mapView.ts'

/** The legend: hidden or shown (Pavel 2026-11-18: the marks AND the ground colours together, on the parchment's right; Triangle / L / the touch LEGEND button show / hide it). */
export type LegendPage = 'off' | 'on'
export const DEFAULT_LEGEND_PAGE: LegendPage = 'on'
/** The saved choice: shown or hidden, or 'auto' = no choice made yet (Pavel, 2026-11-15): hidden on a touch device (on a phone the legend covers most of the small map and swallows taps; one tap on LEGEND shows it), shown on desktop and pad. */
export type LegendSetting = LegendPage | 'auto'
export const DEFAULT_LEGEND_SETTING: LegendSetting = 'auto'
/** Old saves held 'marks' / 'ground' (a page of the old three-way cycle): both mean shown now; 'off' stays hidden. No value or junk gives 'auto'. */
export const parseLegendSetting = (v: unknown): LegendSetting => (v === 'off' ? 'off' : v === 'on' || v === 'marks' || v === 'ground' ? 'on' : 'auto')
/** Shown or hidden now: a saved choice as it is, 'auto' by the active device. */
export const resolveLegend = (s: LegendSetting, touch: boolean): LegendPage => (s === 'auto' ? (touch ? 'off' : 'on') : s)
/** Triangle / L / the touch LEGEND button on the map screen: show <-> hide. */
export const nextLegendPage = (p: LegendPage): LegendPage => (p === 'off' ? 'on' : 'off')

export type MarkKind =
  | 'ship' | 'village' | 'villageCount' | 'aboard' | 'stranded' | 'route' | 'trader' | 'pirate' | 'pirateBase' | 'pirateRoute' | 'storm' | 'trainPassenger' | 'trainCargo' | 'railPlan'
  | 'outcrop' | 'lighthouse' | 'forestPost' | 'herd' | 'cat' | 'housecat' | 'ghost' | 'waypoint' | 'cursor' | 'wind' | 'north' | 'scale' | 'marina' | 'find' | 'statue' | 'raceCourse'
export type GroundKind =
  | 'fog' | 'dunes' | 'flats' | 'badlands' | 'green' | 'rim' | 'rift' | 'outcropGround' | 'forest'
  | 'islandGreen' | 'islandWooded' | 'islandRock' | 'islandSpires' | 'islandMesa'

/** The colours of the marks (0..1), taken from what the maps drew before the legend: both maps use these. */
export const MARK_RGB = {
  ship: [1, 0.9, 0.25], villageWall: [1, 1, 1], villageRoof: [0.9, 0.25, 0.2], stranded: [1, 0.48, 0.1],
  outcropBase: [0.85, 0.54, 0.42], outcropTop: [0.94, 0.7, 0.58], lighthouseTower: [0.95, 0.92, 0.84], lighthouseLamp: [1, 0.83, 0.29],
  forestPole: [0.74, 0.55, 0.3], forestFlag: [0.5, 0.82, 0.44], trainPassenger: [0.85, 0.78, 0.6], trainCargo: [0.4, 0.28, 0.18], railDot: [0.25, 0.16, 0.09],
  marinaHull: [0.36, 0.66, 0.74], marinaRoof: [0.96, 0.78, 0.52], waypoint: [0.25, 1, 0.8], raceMark: [1, 0.84, 0.3], raceCourse: [1, 0.84, 0.3], trader: [1, 0.7, 0.28], herd: [0.79, 0.64, 0.42], cat: [0.89, 0.33, 0.17], housecat: [1, 0.84, 0.5], wind: [0.35, 0.65, 1], pirate: [0.92, 0.2, 0.17], pirateBaseTower: [0.2, 0.15, 0.13], pirateBaseFlag: [0.9, 0.16, 0.12], pirateBaseRuin: [0.5, 0.45, 0.4], storm: [0.78, 0.6, 0.38], find: [1, 0.82, 0.3], statue: [0.78, 0.8, 0.86],
} as const satisfies Record<string, Rgb>

/** A CSS colour string for canvas 2D (build it once at module level, not per frame). */
export const rgbHex = (c: Rgb, alpha = 1): string => {
  const b = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 255)
  return alpha >= 1 ? `rgb(${b(c[0])},${b(c[1])},${b(c[2])})` : `rgba(${b(c[0])},${b(c[1])},${b(c[2])},${alpha})`
}

/** Q741 (Pavel 2026-11-28: "make the storm darker depending on the severity, so a more powerful one looks like a deep brown and isn't very transparent"): a storm's fill and dashed edge on both maps by its severity 0 (Squall) .. 3 (Fury, and the perpetual Q518 storm): the tan of MARK_RGB.storm toward STORM_DEEP_RGB, the fill from nearly see-through to mostly solid. Built once (no strings per frame). */
export const STORM_DEEP_RGB: Rgb = [0.3, 0.16, 0.06]
export const STORM_FILL_ALPHA = [0.18, 0.36, 0.58, 0.8] as const
const stormRgbAt = (k: number): Rgb => [0, 1, 2].map((i) => MARK_RGB.storm[i]! + (STORM_DEEP_RGB[i]! - MARK_RGB.storm[i]!) * k) as unknown as Rgb
const STORM_STYLES = STORM_FILL_ALPHA.map((a, i) => ({ fill: rgbHex(stormRgbAt(i / 3), a), edge: rgbHex(stormRgbAt(i / 3)) }))
export const stormMarkStyle = (sev: number): { fill: string; edge: string } => STORM_STYLES[Math.max(0, Math.min(3, Math.round(sev)))]!

export interface LegendEntry {
  id: MarkKind | GroundKind
  page: 'marks' | 'ground'
  label: string
  /** Where the maps draw it. */
  where: 'both' | 'map' | 'minimap'
  /** Only listed while this option is on: `wind` (TUNING.ship.windEnabled), `trainPlan` (TUNING.trains.showPlan). */
  when?: 'wind' | 'trainPlan'
  /** Not drawn by the game yet: listed in the data but never shown (none now: Q238's houseboat village mark is drawn). */
  planned?: boolean
  /** Ground rows: the swatch colour (a reference to the mapView export). */
  rgb?: Rgb
  /** Ground rows: the short name written beside the swatch in the compact block. */
  short?: string
}

const m = (id: MarkKind, label: string, where: LegendEntry['where'], extra: Partial<LegendEntry> = {}): LegendEntry => ({ id, page: 'marks', label, where, ...extra })
const g = (id: GroundKind, label: string, rgb: Rgb): LegendEntry => ({ id, page: 'ground', label, where: 'both', rgb, short: GROUND_SHORT[id] })

export const LEGEND: readonly LegendEntry[] = [
  m('ship', LEGEND_TEXT.ship, 'both'),
  m('village', LEGEND_TEXT.village, 'both'),
  m('villageCount', LEGEND_TEXT.villageCount, 'map'),
  m('aboard', LEGEND_TEXT.aboard, 'both'),
  m('stranded', LEGEND_TEXT.stranded, 'both'),
  m('route', LEGEND_TEXT.route, 'both'),
  m('trader', LEGEND_TEXT.trader, 'both'),
  m('pirate', LEGEND_TEXT.pirate, 'both'),
  m('pirateBase', LEGEND_TEXT.pirateBase, 'both'),
  m('pirateRoute', LEGEND_TEXT.pirateRoute, 'map'),
  m('storm', LEGEND_TEXT.storm, 'both'),
  m('find', LEGEND_TEXT.find, 'both'),
  m('statue', LEGEND_TEXT.statue, 'both'),
  m('trainPassenger', LEGEND_TEXT.trainPassenger, 'both'),
  m('trainCargo', LEGEND_TEXT.trainCargo, 'both'),
  m('railPlan', LEGEND_TEXT.railPlan, 'both', { when: 'trainPlan' }),
  m('outcrop', LEGEND_TEXT.outcrop, 'both'),
  m('lighthouse', LEGEND_TEXT.lighthouse, 'both'),
  m('forestPost', LEGEND_TEXT.forestPost, 'both'),
  m('herd', LEGEND_TEXT.herd, 'both'),
  m('cat', LEGEND_TEXT.cat, 'both'),
  m('housecat', LEGEND_TEXT.housecat, 'both'),
  m('ghost', LEGEND_TEXT.ghost, 'both'),
  m('waypoint', LEGEND_TEXT.waypoint, 'both'),
  m('cursor', LEGEND_TEXT.cursor, 'map'),
  m('wind', LEGEND_TEXT.wind, 'both', { when: 'wind' }),
  m('north', LEGEND_TEXT.north, 'both'),
  m('scale', LEGEND_TEXT.scale, 'map'),
  m('marina', LEGEND_TEXT.marina, 'both'),
  m('raceCourse', LEGEND_TEXT.raceCourse, 'both'),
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

/** The rows of the legend for the current options: the marks, then the ground colours (planned entries and options that are off are skipped; none when hidden). */
export function legendRows(page: LegendPage, opts: { wind: boolean; trainPlan: boolean }): LegendEntry[] {
  if (page === 'off') return []
  return LEGEND.filter((e) => !e.planned && (e.when === undefined || (e.when === 'wind' ? opts.wind : opts.trainPlan)))
}
/** The labels the layout needs: the marks' labels, then the ground colours' short names (rows come marks first). */
export const legendLabels = (rows: readonly LegendEntry[]): { marks: string[]; grounds: string[] } => ({ marks: rows.filter((e) => e.page === 'marks').map((e) => e.label), grounds: rows.filter((e) => e.page === 'ground').map((e) => e.short ?? e.label) })

export interface LegendRect { x: number; y: number; w: number; h: number }
/** Where the panel starts (screen y): below the touch X button when there is one, else near the top (the map's title lines are on the left). */
export const legendTop = (closeRect?: LegendRect): number => (closeRect ? closeRect.y + closeRect.h + 12 : 16)

/** One row of the legend: `i` = index into the rows (marks first, then the ground colours); `x` / `y` px from the panel's content corner (x: from the panel's left + padding, y: below the header); `g` = a cell of the compact ground block (swatch + short name). */
export interface LegendSlot { i: number; col: number; x: number; y: number; w: number; h: number; g?: boolean }
export interface LegendLayout {
  /** The panel: a sidebar at the right edge from `top` down to `bottomAt`. The map is drawn only LEFT of it (Q370). */
  rect: LegendRect
  cols: number
  rowH: number
  colW: number
  /** Width of the symbol column inside a column (the label starts after it); `gSymW` the same for the ground block's swatches. */
  symW: number
  gSymW: number
  header: number
  /** Height of the hint line under the rows (0 when the legend is a single page: no hint needed). */
  foot: number
  short: boolean
  /** The touch scale the sizes were multiplied by (1 on a desktop). */
  scale: number
  /** Label text size (px); a label that needs two lines is drawn at 0.84 of it in a taller row. */
  textSize: number
  /** Where the 'Ground colours' sub-heading of the compact block sits (px below the header); absent when the ground colours are plain rows (a paged phone legend). */
  groundHead?: number
  /** Normally ONE part holding everything. Only when even the smallest sizes at the widest panel do not hold it (a phone) is it split into parts that the legend key steps through. */
  parts: LegendSlot[][]
}
/** Splits a label into at most two lines at the space nearest its middle when it would not fit `avail` px on one line (about 0.52 em per character). */
export function wrapLabel(t: string, size: number, avail: number): string[] {
  if (t.length * size * 0.52 <= avail) return [t]
  const mid = t.length / 2
  let best = -1
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i
  return best < 0 ? [t] : [t.slice(0, best), t.slice(best + 1)]
}
/** Widest share of the screen the legend sidebar may take on a desktop (the map keeps the rest; Q370); a short (touch) screen may give it `LEGEND_MAX_SHARE_SHORT`. */
export const LEGEND_MAX_SHARE = 0.56
export const LEGEND_MAX_SHARE_SHORT = 0.66
/** The sidebar's size (Pavel 2026-11-18: marks AND ground colours at once, no pages). Text sizes are tried from big to small; for each, as few columns as possible (up to LEGEND_MAX_SHARE of the width) with the marks as rows
 *  (a label that needs two lines gets a taller row, columns filled in order and balanced) and the ground colours as a compact block of swatch + short name cells under them. The first size where everything fits on ONE page wins.
 *  Only when none does (a phone) the rows (marks, then ground colours as ordinary rows) are split into parts at the smallest size and widest panel.
 *  `bottomAt`: the panel's lower edge when it is not the screen's footer band (the parchment map, src/sim/mapLayout.ts). A short screen (a phone, h < 500 CSS px) gets smaller sizes; `touchScale` (canvas px per CSS px on a touch screen) multiplies every size. */
export function legendLayout(w: number, h: number, labels: readonly string[], grounds: readonly string[], top: number, touchScale = 1, bottomAt?: number): LegendLayout {
  const k = touchScale, short = h / k < 500
  const pad = 8 * k, header = (short ? 22 : 30) * k
  const bottom = bottomAt ?? h - (short ? 64 : 110) * Math.min(1, k)
  const share = short ? LEGEND_MAX_SHARE_SHORT : LEGEND_MAX_SHARE
  const maxW = w * share, room = maxW - 2 * pad, total = bottom - top - header - pad
  const tiers = (short ? [12, 11, 10] : [22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11]).map((t) => t * k) // (Pavel 2026-11-20: larger on a desktop: up to 22 px where the room allows)
  const maxShort = Math.max(0, ...grounds.map((t) => t.length))
  const sizes = (ts: number) => ({ ts, symW: ts * (short ? 2.5 : 2.25), gSymW: ts * 1.6, rowH: ts * 1.45, gRow: ts * 1.4, colMin: ts * (short ? 15 : 15.6), colMax: ts * (short ? 21 : 21) })
  const pack = (labs: readonly string[], base: number, ts: number, symW: number, rowH: number, cols: number, colW: number, avail: number, lead: number): LegendSlot[][] => {
    const parts: LegendSlot[][] = [[]]
    let col = 0, y = 0
    labs.forEach((t, j) => {
      const hh = wrapLabel(t, ts, colW - symW - 10).length > 1 ? rowH + 0.75 * ts : rowH
      if (y > 0 && y + hh > avail) { col++; y = 0; if (col >= cols) { parts.push([]); col = 0 } }
      parts[parts.length - 1]!.push({ i: base + j, col, x: col * colW, y: y + lead, w: colW, h: hh })
      y += hh
    })
    return parts
  }
  const finish = (parts: LegendSlot[][], cols: number, colW: number, z: ReturnType<typeof sizes>, groundHead: number | undefined, foot: number): LegendLayout => {
    const used = Math.max(1, ...parts.flat().map((r) => (r.g ? 0 : r.col + 1))), width = Math.min(maxW, Math.max(used * colW, parts.flat().some((r) => r.g) ? cols * colW : 0) + 2 * pad)
    const tallest = Math.max(0, ...parts.flat().map((r) => r.y + r.h))
    return { rect: { x: w - width, y: top, w: width, h: Math.max(header + tallest + foot + pad, bottom - top) }, cols: used, rowH: z.rowH, colW, symW: z.symW, gSymW: z.gSymW, header, foot, short, scale: k, textSize: z.ts, groundHead, parts }
  }
  for (const ts of tiers) {
    const z = sizes(ts)
    for (let cols = 1; cols * z.colMin <= room + 0.01; cols++) {
      const colW = Math.min(z.colMax, room / cols), width = cols * colW
      const gW = z.gSymW + maxShort * ts * 0.52 + 10, gcols = Math.floor(width / gW)
      if (grounds.length && gcols < 2) continue
      const gcolW = width / Math.max(1, gcols), grows = Math.ceil(grounds.length / Math.max(1, gcols)), gHead = ts * 1.5, gap = ts * 0.7
      const gH = grounds.length ? gHead + grows * z.gRow : 0
      const availMarks = total - gH - (grounds.length ? gap : 0)
      let parts: LegendSlot[][] | undefined, avail = availMarks
      // Balance the columns: the least height at which the marks still fit on one page.
      const sum = labels.reduce((a, t) => a + (wrapLabel(t, ts, colW - z.symW - 10).length > 1 ? z.rowH + 0.75 * ts : z.rowH), 0)
      for (let a = Math.min(availMarks, sum / cols + z.rowH); a <= availMarks + 0.01; a += 2) { const p = pack(labels, 0, ts, z.symW, z.rowH, cols, colW, a, 0); if (p.length === 1) { parts = p; avail = a; break } }
      if (!parts) continue
      const tallest = Math.max(0, ...parts[0]!.map((r) => r.y + r.h)), gy = tallest + gap
      parts[0]!.push(...grounds.map((_, j) => ({ i: labels.length + j, col: j % gcols, x: (j % gcols) * gcolW, y: gy + gHead + Math.floor(j / gcols) * z.gRow, w: gcolW, h: z.gRow, g: true })))
      void avail
      return finish(parts, cols, colW, z, grounds.length ? gy : undefined, 0)
    }
  }
  // Nothing fits on one page (a phone): a readable size (11 px on a phone), the widest panel, the ground colours as ordinary rows, split into parts.
  const z = sizes((short ? 11 : tiers[tiers.length - 1]!) * (short ? k : 1)), foot = (short ? 16 : 22) * k
  const cols = Math.max(1, Math.floor(room / z.colMin)), colW = Math.min(room / cols, z.colMax)
  return finish(pack([...labels, ...grounds], 0, z.ts, z.symW, z.rowH, cols, colW, total - foot, 0), cols, colW, z, undefined, foot)
}

/** Everything the map screen needs about the legend now: the layout, the rows and the map's own width (the screen left of the panel; the whole width when the legend is hidden). */
export interface LegendPanel { L?: LegendLayout; /** All rows (marks, then ground colours); `slots` places the shown part's rows. */ rows: LegendEntry[]; slots: LegendSlot[]; mapW: number; part: number; parts: number }
export function legendPanel(w: number, h: number, page: LegendPage, part: number, opts: { wind: boolean; trainPlan: boolean }, closeRect?: LegendRect, touchScale = 1): LegendPanel {
  if (page === 'off') return { rows: [], slots: [], mapW: w, part: 0, parts: 0 }
  const all = legendRows(page, opts), lb = legendLabels(all), L = legendLayout(w, h, lb.marks, lb.grounds, legendTop(closeRect), touchScale), p = Math.min(Math.max(0, part), L.parts.length - 1)
  return { L, rows: all, slots: L.parts[p]!, mapW: Math.floor(L.rect.x), part: p, parts: L.parts.length }
}
/** The legend key (Triangle / L / the LEGEND button): a legend split into parts (a phone only) steps to its next part, after the last part (or at once on a one-page legend) it is hidden; hidden -> shown at part 0. */
export const nextLegendStep = (page: LegendPage, part: number, parts: number): { page: LegendPage; part: number } =>
  page !== 'off' && part + 1 < parts ? { page, part: part + 1 } : { page: nextLegendPage(page), part: 0 }

/** The marks' argument fields of the world map (MapArgs) and the minimap (MinimapArgs) and the legend marks each one draws; 'none' = not a mark. test/mapLegend.test.ts reads both interfaces and fails when a field is missing here (so a new mark needs a legend entry). */
export const MAP_ARG_KINDS: Record<string, MarkKind[] | 'none'> = {
  w: 'none', h: 'none', view: 'none', seed: 'none', dunesOnly: 'none', explored: 'none',
  villages: ['village', 'villageCount', 'aboard'], routes: ['route'], stranded: ['stranded'], outcrops: ['outcrop'], marinas: ['marina'], lighthouses: ['lighthouse'],
  rail: ['railPlan'], trains: ['trainPassenger', 'trainCargo'], forestPosts: ['forestPost'], animals: ['herd', 'cat', 'housecat'], traders: ['trader'], pirates: ['pirate'], pirateBase: ['pirateBase'], warnRoutes: ['pirateRoute'], storms: ['storm'], finds: ['find'], statue: ['statue'], ghost: ['ghost'], wind: ['wind'], ship: ['ship', 'north', 'scale'], raceCourse: ['raceCourse'],
  cursor: ['cursor'], readout: 'none', waypoint: ['waypoint'], padConnected: 'none', family: 'none', closeRect: 'none', legend: 'none', layout: 'none',
}
export const MINIMAP_ARG_KINDS: Record<string, MarkKind[] | 'none'> = {
  rect: 'none', mode: 'none', northUp: ['north'], seed: 'none', dunesOnly: 'none', explored: 'none', fogVersion: 'none', found: 'none',
  ship: ['ship'], now: 'none', data: ['village', 'route'], traders: ['trader'], pirates: ['pirate'], pirateBase: ['pirateBase'], storms: ['storm'], finds: ['find'], statue: ['statue'], wind: ['wind'], ghost: ['ghost'], stranded: ['stranded'], homeBound: ['aboard'],
  outcrops: ['outcrop'], marinas: ['marina'], lighthouses: ['lighthouse'], rail: ['railPlan'], trains: ['trainPassenger', 'trainCargo'], waypoint: ['waypoint'], raceMark: ['waypoint'] /* (Q239: the race's next gate: the waypoint's flag in gold, only during a race; not a legend row of its own) */, raceCourse: ['raceCourse'], forestPosts: ['forestPost'], animals: ['herd', 'cat', 'housecat'],
}
