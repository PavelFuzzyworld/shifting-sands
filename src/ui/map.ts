// The full-screen world map (M2 slice 4): biome colours per cell, fog of war (unexplored cells are dark), the rim, discovered
// villages with their names (the home village is known from the start), the ship as an arrow along its heading, north, a scale
// bar. Screen-space LittleJS draw calls; the colours come from the cached cell grid (src/sim/mapView.ts), so a frame is a few
// thousand rect fills at most (only the visible explored cells are drawn). The state and maths live in src/sim.
import type { TileInfo } from 'littlejsengine'
import { Color, drawCircle, drawLine, drawRect, drawTextScreen, drawTile, mainContext, vec2 } from 'littlejsengine'
import { FOG_RGB, cellColors, scaleOf, worldToMap, type MapView } from '../sim/mapView.ts'
import { ghostMarkStrength } from '../sim/minimapView.ts'
import { legendLayout, legendPanel, legendRows, wrapLabel, type LegendPage, type LegendPanel } from '../sim/mapLegend.ts'
import { drawAboardMark, drawAnimalMark, drawCursorMark, drawForestPostMark, drawGhostMark, drawGroundSwatch, drawLighthouseMark, drawMarkSymbol, drawNorthArrow, drawOutcropMark, drawPirateMark, drawWarnBand, drawWarnMark, drawRailDot, drawRouteSample, drawShipArrow, drawStrandedMark, drawTraderMark, drawTrainMark, drawVillageIcon, drawWaypointMark, drawWindMark } from './mapSymbols.ts'
import { exploredCount, type Explored } from '../sim/explored.ts'
import { TUNING } from '../sim/tuning.ts'
import { mapIconScale, type SizeClass } from '../sim/villageSpec.ts'
import { TOUCH_MAP_FOOTER, mapFooter } from '../input/bindings.ts'
import type { CursorReadout, MapCursor } from '../sim/mapCursor.ts'
import type { Waypoint } from '../sim/waypoint.ts'

/** `rescue` (Q280): how many of the people the village lost are home (`home` of `lost`; the label then reads `Name 1/2`) and whether one of its travellers is aboard the player's ship (`aboard`: a small person mark by the house). */
export interface MapVillage { name: string; cx: number; cz: number; /** Size class (Q300): the house icon grows with it. */ size?: SizeClass; known: boolean; rescue?: { home: number; lost: number; aboard: boolean }; /** Q366: the village's logo (icon tile + tint), drawn on a sail-coloured disc left of the house. */ logo?: { tile: TileInfo; color: Color } }
/** A trade route to dot on the map (only given once both its villages are found): dashes in world metres, [ax, az, bx, bz]. */
export interface MapRoute { dashes: readonly (readonly [number, number, number, number])[] }
export interface MapShip { x: number; z: number; heading: number }

const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0), LOGO_DISC = new Color(0.94, 0.9, 0.82)
const FOG = new Color(FOG_RGB[0], FOG_RGB[1], FOG_RGB[2])

// NOTE: keep every field of MapArgs (and MinimapArgs in minimap.ts) on its own line: test/mapLegend.test.ts reads the field names from the source text and checks each against MAP_ARG_KINDS (src/sim/mapLegend.ts).
export interface MapArgs {
  w: number
  h: number
  view: MapView
  seed: number
  dunesOnly: boolean
  explored: Explored
  villages: readonly MapVillage[]
  /** Trade routes between villages that are both found (dotted white lines). */
  routes?: readonly MapRoute[]
  /** Q376 slice 2: routes where pirates were seen (remembered, saved): a translucent red band and a warning mark. */
  warnRoutes?: readonly MapRoute[]
  /** Stranded sailors waiting to be picked up (orange dots with a white outline). */
  stranded?: readonly { x: number; z: number }[]
  /** The explored rock villages (Q286 slice C): a stepped terracotta mark. */
  outcrops?: readonly { x: number; z: number }[]
  /** The explored lighthouses (Q268): the Kenney tower icon (Q433). */
  lighthouses?: readonly { x: number; z: number }[]
  /** The explored trains' broadcast schedules (Q260): faint brown dots along where they will be. */
  rail?: { dots: readonly (readonly [number, number])[] }
  /** The trains whose fog cell is explored (Q260): a small rectangle along their heading. */
  trains?: readonly { x: number; z: number; dx: number; dz: number; kind: 'passenger' | 'cargo' }[]
  /** The explored forest posts (Q289 slice C): a green pennant. */
  forestPosts?: readonly { x: number; z: number }[]
  /** The herds and big cat groups whose fog cell is explored: the minimap's small dots (both maps show the same marks, 2026-11-15). */
  animals?: readonly { kind: 'herd' | 'cat'; x: number; z: number }[]
  /** Trade ships whose route is known (both villages found): an orange arrow along the heading. */
  traders?: readonly { x: number; z: number; heading: number }[]
  /** Pirate ships in sight now or just lost from sight (Q376 slice 2): red arrows, fading out. */
  pirates?: readonly { x: number; z: number; heading: number; alpha: number }[]
  /** The ghost ship (Q267) while it haunts the night: the minimap's white glow (no rim pointer here: the map shows the whole world). */
  ghost?: { x: number; z: number; alpha: number }
  /** The world wind (m/s vector) when wind is on, else undefined: a small blue arrow left of the north arrow. */
  wind?: { dx: number; dz: number }
  ship: MapShip
  /** The map cursor (a crosshair) and what is under it (lines of text at the left). */
  cursor?: MapCursor
  readout?: CursorReadout
  /** The waypoint (a cyan marker with a pole). */
  waypoint?: Waypoint | null
  padConnected: boolean
  /** Touch mode: the X button's rect (with the legend off the north arrow moves below it; the footer names the gestures). */
  closeRect?: { x: number; y: number; w: number; h: number }
  /** The legend panel (Q299): which page is shown ('off' draws nothing) and which optional rows apply. */
  legend?: { page: LegendPage; /** Which part of a page that is split into parts (src/sim/mapLegend.ts legendLayout). */ part?: number; wind: boolean; trainPlan: boolean; /** Touch: canvas px per CSS px (the panel grows with it). */ scale?: number }
}

export function drawWorldMap(a: MapArgs): void {
  const { w, h, view, explored: ex } = a
  // The legend (Q370): a sidebar at the right edge; the map is laid out in the screen LEFT of it (mw wide), so the panel never covers any of it.
  const P = a.legend ? legendPanel(w, h, a.legend.page, a.legend.part ?? 0, a.legend, a.closeRect, a.legend.scale) : undefined, mw = P ? P.mapW : w
  const s = scaleOf(view, mw, h), half = TUNING.world.size / 2
  drawRect(vec2(w / 2, h / 2), vec2(w, h), new Color(0.02, 0.025, 0.035), 0, false, true)
  mainContext.save() // the world and its marks are clipped to the map's own width (left of the legend); restored before the screen's chrome
  if (mw < w) { mainContext.beginPath(); mainContext.rect(0, 0, mw, h); mainContext.clip() }
  // The world: dark (unexplored), then the explored cells in their ground colours, only those that are on screen.
  const [x0, y0] = worldToMap(view, mw, h, -half, -half)
  drawRect(vec2(x0 + half * s, y0 + half * s), vec2(2 * half * s, 2 * half * s), FOG, 0, false, true)
  const cc = cellColors(a.seed, a.dunesOnly, ex.size, ex.cell)
  const px = ex.cell * s
  const i0 = Math.max(0, Math.floor((-x0) / px)), i1 = Math.min(ex.n - 1, Math.floor((mw - x0) / px))
  const j0 = Math.max(0, Math.floor((-y0) / px)), j1 = Math.min(ex.n - 1, Math.floor((h - y0) / px))
  const c = new Color()
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * ex.n + i
      if (!ex.bits[k]) continue
      c.set(cc.rgb[k * 3]!, cc.rgb[k * 3 + 1]!, cc.rgb[k * 3 + 2]!, 1)
      drawRect(vec2(x0 + (i + 0.5) * px, y0 + (j + 0.5) * px), vec2(px + 0.8, px + 0.8), c, 0, false, true)
    }
  // The world's edge.
  const edge = new Color(1, 1, 1, 0.55)
  const corners = [[-half, -half], [half, -half], [half, half], [-half, half]] as const
  corners.forEach(([x, z], k) => {
    const [bx, bz] = corners[(k + 1) % 4]!
    const [ax, ay] = worldToMap(view, mw, h, x, z), [bxs, bys] = worldToMap(view, mw, h, bx, bz)
    drawLine(vec2(ax, ay), vec2(bxs, bys), 3, edge, vec2(), 0, false, true)
  })
  // Trade routes between two found villages: dashes 12 m long, 12 m apart (src/sim/routes.ts legDashes).
  for (const r of a.routes ?? [])
    for (const [ax, az, bx, bz] of r.dashes) {
      const [sx0, sy0] = worldToMap(view, mw, h, ax, az), [sx1, sy1] = worldToMap(view, mw, h, bx, bz)
      if (Math.max(sx0, sx1) < 0 || Math.min(sx0, sx1) > mw || Math.max(sy0, sy1) < 0 || Math.min(sy0, sy1) > h) continue
      drawRouteSample(sx0, sy0, sx1, sy1)
    }
  for (const r of a.warnRoutes ?? []) { // routes where pirates were seen: a red band under the route's dashes, a warning mark in the middle
    for (const [ax, az, bx, bz] of r.dashes) { const [sx0, sy0] = worldToMap(view, mw, h, ax, az), [sx1, sy1] = worldToMap(view, mw, h, bx, bz); if (Math.max(sx0, sx1) < 0 || Math.min(sx0, sx1) > mw || Math.max(sy0, sy1) < 0 || Math.min(sy0, sy1) > h) continue; drawWarnBand(sx0, sy0, sx1, sy1) }
    const d = r.dashes[Math.floor(r.dashes.length / 2)]
    if (d) { const [mx, my] = worldToMap(view, mw, h, (d[0] + d[2]) / 2, (d[1] + d[3]) / 2); if (mx > -20 && my > -20 && mx < mw + 20 && my < h + 20) drawWarnMark(mx, my) }
  }
  // The trains' broadcast schedules (Q260, explored trains only): faint dots every 5 s of the next hours; the trains themselves as small rectangles.
  for (const [x, z] of a.rail?.dots ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, x, z)
    if (sx < -10 || sy < -10 || sx > mw + 10 || sy > h + 10) continue
    drawRailDot(sx, sy)
  }
  for (const t of a.trains ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, t.x, t.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > h + 20) continue
    const ang = Math.atan2(t.dz, t.dx)
    drawTrainMark(sx, sy, ang, t.kind)
  }
  // Discovered villages: a little house and the name. Undiscovered ones are not drawn at all.
  for (const v of a.villages) {
    if (!v.known) continue
    const icon = TUNING.map.iconSize * mapIconScale(v.size)
    const [sx, sy] = worldToMap(view, mw, h, v.cx, v.cz)
    if (sx < -100 || sy < -40 || sx > mw + 100 || sy > h + 40) continue
    drawVillageIcon(sx, sy, icon)
    if (v.logo) { const d = icon * 1.7, lx = sx - icon / 2 - d / 2 - 6; drawCircle(vec2(lx, sy), d, LOGO_DISC, 2, BLACK, false, true); drawTile(vec2(lx, sy), vec2(d * 0.85, d * 0.85), v.logo.tile, v.logo.color, 0, false, undefined, false, true) }
    drawTextScreen(v.rescue && v.rescue.lost > 0 ? `${v.name} ${v.rescue.home}/${v.rescue.lost}` : v.name, vec2(sx, sy + icon + 14), 18, WHITE, 3, BLACK, 'center')
    if (v.rescue?.aboard) drawAboardMark(sx + icon + 10, sy - 2) // one of theirs is on your deck: the Kenney pawn icon beside the house
  }
  // Stranded sailors: an orange dot with a white outline.
  for (const p of a.stranded ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, p.x, p.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > h + 20) continue
    drawStrandedMark(sx, sy)
  }
  // Rock villages (explored): the Kenney castle-wall icon (Q433), terracotta with a dark outline.
  for (const p of a.outcrops ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > mw + 30 || sy > h + 30) continue
    drawOutcropMark(sx, sy)
  }
  // Lighthouses (explored): the Kenney tower icon (Q433), lamp yellow with a dark outline.
  for (const p of a.lighthouses ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > mw + 30 || sy > h + 30) continue
    drawLighthouseMark(sx, sy)
  }
  // Forest posts (explored): the Kenney pennant icon (Q433), green with a dark outline.
  for (const p of a.forestPosts ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > mw + 30 || sy > h + 30) continue
    drawForestPostMark(sx, sy)
  }
  // Moving things, the same marks as the minimap (2026-11-15): herds and big cats, trade ships, the ghost (these are canvas-2D marks, drawn on top of the GL layer; the village names are drawn before them).
  for (const p of a.animals ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, p.x, p.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > h + 20) continue
    drawAnimalMark(sx, sy, p.kind)
  }
  for (const t of a.traders ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, t.x, t.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > h + 20) continue
    drawTraderMark(sx, sy, t.heading)
  }
  for (const t of a.pirates ?? []) {
    const [sx, sy] = worldToMap(view, mw, h, t.x, t.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > h + 20) continue
    drawPirateMark(sx, sy, t.heading, t.alpha)
  }
  const gk = a.ghost ? ghostMarkStrength(a.ghost.alpha) : 0 // fades with the ghost, gone while it is invisible (as on the minimap)
  if (a.ghost && gk > 0) {
    const [sx, sy] = worldToMap(view, mw, h, a.ghost.x, a.ghost.z)
    if (sx > -40 && sy > -40 && sx < mw + 40 && sy < h + 40) drawGhostMark(sx, sy, performance.now() / 1000, gk)
  }
  // The ship: an arrow along its heading (forward = (-sin, -cos) in x, z; z grows down the screen, so that is the screen direction too).
  const [shx, shy] = worldToMap(view, mw, h, a.ship.x, a.ship.z)
  if (shx > -40 && shy > -40 && shx < mw + 40 && shy < h + 40) {
    drawShipArrow(shx, shy, a.ship.heading)
  }
  mainContext.restore()
  // North: an arrow and N at the top right of the map (left of the legend); the scale bar at its bottom right.
  const nxp = mw - 70, nyp = a.closeRect && mw === w ? Math.max(110, a.closeRect.y + a.closeRect.h + 72) : 110
  const bar = 200 * s
  drawNorthArrow(nxp, nyp)
  if (a.wind) drawWindMark(nxp - 56, nyp - 20, a.wind.dx, a.wind.dz) // (only when wind is on)
  drawLine(vec2(mw - 40 - bar, h - 90), vec2(mw - 40, h - 90), 5, WHITE, vec2(), 0, false, true) // bottom right (the cursor readout is at the top left)
  drawTextScreen('200 m', vec2(mw - 40 - bar / 2, h - 70), 18, WHITE, 3, BLACK, 'center')
  const pct = Math.round(100 * exploredCount(ex) / (ex.n * ex.n))
  drawTextScreen('World map', vec2(24, 84), 36, WHITE, 4, BLACK, 'left')
  drawTextScreen(`${pct}% explored`, vec2(24, 120), 20, new Color(1, 1, 1, 0.85), 3, BLACK, 'left')
  drawTextScreen(`villages found ${a.villages.filter((v) => v.known).length} / ${a.villages.length}`, vec2(24, 146), 20, new Color(1, 1, 1, 0.85), 3, BLACK, 'left')
  const foot = (a.closeRect ? TOUCH_MAP_FOOTER : mapFooter(a.padConnected)).split('\n')
  foot.forEach((t, i) => drawTextScreen(t, vec2(w / 2, h - 28 - (foot.length - 1 - i) * 26), 20, new Color(1, 1, 1, 0.85), 3, BLACK, 'center', undefined, undefined, w - 24))
  // The waypoint: the Kenney flag icon in cyan (drawn over the other marks), then the cursor on top of everything.
  if (a.waypoint) {
    const [wx, wy] = worldToMap(view, mw, h, a.waypoint.x, a.waypoint.z)
    if (wx > -30 && wy > -30 && wx < mw + 30 && wy < h + 30) drawWaypointMark(wx, wy)
  }
  if (a.cursor) {
    const [cx, cy] = worldToMap(view, mw, h, a.cursor.x, a.cursor.z)
    drawCursorMark(cx, cy)
  }
  if (a.readout) {
    const lines = [a.readout.coord, a.readout.fromShip, a.readout.village, a.readout.waypoint].filter(Boolean)
    const k = h < 500 ? 0.8 : 1 // a short (phone) screen: smaller, closer lines
    lines.forEach((t, i) => drawTextScreen(t, vec2(24, (h < 500 ? 172 : 182) + i * 26 * k), (i === 0 ? 24 : 20) * k, i === 3 ? new Color(0.45, 1, 0.85) : WHITE, 3, BLACK, 'left'))
  }
  if (P?.L && a.legend) drawLegend(a, P, a.legend)
}

/** The legend panel (Q299; a sidebar since Q370): an opaque column at the right edge with a header (the page, and which of all the legend's steps this is), the part's rows (symbol + label, column by column) and a hint naming the button that turns the page. */
function drawLegend(a: MapArgs, P: LegendPanel, o: NonNullable<MapArgs['legend']>): void {
  const L = P.L!, { rect: r, short } = L, k = (short ? 0.55 : 0.7) * L.scale, now = performance.now() / 1000
  drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(r.w + 2, r.h + 2), new Color(1, 1, 1, 0.5), 0, false, true)
  drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(r.w, r.h), new Color(0.03, 0.04, 0.06), 0, false, true)
  const hs = (short ? 14 : 18) * L.scale, ts = L.textSize
  // Steps of the legend key: the marks' parts, then the ground's parts (the other page's part count comes from its own layout).
  const partsOf = (page: 'marks' | 'ground'): number => (page === o.page ? P.parts : legendLayout(a.w, a.h, legendRows(page, o).map((e) => e.label), r.y, L.scale).parts.length)
  const marks = partsOf('marks'), total = marks + partsOf('ground'), step = (o.page === 'marks' ? 0 : marks) + P.part + 1
  drawTextScreen(`${o.page === 'marks' ? 'Legend: marks' : 'Legend: ground colours'} (${step} of ${total})`, vec2(r.x + 10, r.y + L.header / 2), hs, WHITE, 3, BLACK, 'left', undefined, undefined, r.w - 16)
  const btn = a.closeRect ? 'Legend button' : a.padConnected ? 'Triangle' : 'L'
  drawTextScreen(`${btn}: next page, then hide`, vec2(r.x + 10, r.y + r.h - L.foot / 2 - 2), (short ? 11 : 13) * L.scale, new Color(1, 1, 1, 0.8), 2, BLACK, 'left', undefined, undefined, r.w - 16)
  for (const sl of P.slots) {
    const e = P.rows[sl.i]!, x = r.x + 8 + sl.col * L.colW, y = r.y + L.header + sl.y + sl.h / 2
    if (e.page === 'ground' && e.rgb) drawGroundSwatch(e.rgb, x + L.symW / 2, y, k)
    else drawMarkSymbol(e.id as Parameters<typeof drawMarkSymbol>[0], x + L.symW / 2, y, k, now)
    const lines = wrapLabel(e.label, ts, L.colW - L.symW - 10), sz = lines.length > 1 ? ts * 0.84 : ts
    lines.forEach((t, j) => drawTextScreen(t, vec2(x + L.symW + 4, y + (j - (lines.length - 1) / 2) * sz * 1.05), sz, WHITE, 2, BLACK, 'left', undefined, undefined, L.colW - L.symW - 6))
  }
}
