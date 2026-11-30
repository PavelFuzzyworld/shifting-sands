// The full-screen world map (M2 slice 4): biome colours per cell, fog of war (unexplored cells are dark), the rim, discovered
// villages with their names (the home village is known from the start), the ship as an arrow along its heading, north, a scale
// bar. Screen-space LittleJS draw calls; the colours come from the cached cell grid (src/sim/mapView.ts), so a frame is a few
// thousand rect fills at most (only the visible explored cells are drawn). The state and maths live in src/sim.
import type { TileInfo } from 'littlejsengine'
import { Color, drawCircle, drawLine, drawRect, drawTextScreen, drawTile, mainContext, vec2 } from 'littlejsengine'
import { cellColors, exploredFade, scaleOf, worldToMap, type MapView } from '../sim/mapView.ts'
import type { MapLayout, Rect } from '../sim/mapLayout.ts'
import { ghostMarkStrength } from '../sim/minimapView.ts'
import { LEGEND_HEADING } from '../content/legend.ts'
import { stormMarkStyle, wrapLabel, type LegendPage, type LegendPanel } from '../sim/mapLegend.ts'
import { drawAboardMark, drawAnimalMark, drawCursorMark, drawFindMark, drawStatueMark, drawForestPostMark, drawGhostMark, drawGroundSwatch, drawLighthouseMark, drawMarinaMark, drawMarkSymbol, drawNorthArrow, drawOutcropMark, drawPirateBaseMark, drawPirateMark, drawWarnBand, drawWarnMark, drawRaceDash, drawRaceGate, drawRailDot, drawRouteSample, drawShipArrow, drawStrandedMark, drawTraderMark, drawTrainMark, drawVillageIcon, drawWaypointMark, drawWindMark } from './mapSymbols.ts'
import { exploredCount, type Explored } from '../sim/explored.ts'
import { TUNING } from '../sim/tuning.ts'
import { mapIconScale, type SizeClass } from '../sim/villageSpec.ts'
import { KEY_MAP_CONTROLS, PAD_MAP_CONTROLS, TOUCH_MAP_FOOTER, legendNextHint, type MapGlyphControl, type PadSlot } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { dpadGlyphId, padGlyphId } from './glyphs.ts'
import { PAPER, PARCH_INK, drawParchment as drawParchmentRect, drawTitleText, drawUiText, measure, measureTitle } from './kit.ts'
import type { CursorReadout, MapCursor } from '../sim/mapCursor.ts'
import { legendPageText, statsText } from '../content/mapScreen.ts'
import { PAUSE_ROW_TEXT } from '../content/menu.ts'
import type { Waypoint } from '../sim/waypoint.ts'
import type { RaceLineView } from '../sim/raceLine.ts'

/** `rescue` (Q280): how many of the people the village lost are home (`home` of `lost`; the label then reads `Name 1/2`) and whether one of its travellers is aboard the player's ship (`aboard`: a small person mark by the house). */
export interface MapVillage { name: string; cx: number; cz: number; /** Size class (Q300): the house icon grows with it. */ size?: SizeClass; known: boolean; rescue?: { home: number; lost: number; aboard: boolean }; /** Q366: the village's logo (icon tile + tint), drawn on a sail-coloured disc left of the house. */ logo?: { tile: TileInfo; color: Color } }
/** A trade route to dot on the map (only given once both its villages are found): dashes in world metres, [ax, az, bx, bz]. */
export interface MapRoute { dashes: readonly (readonly [number, number, number, number])[] }
export interface MapShip { x: number; z: number; heading: number }

const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0), LOGO_DISC = new Color(0.94, 0.9, 0.82)
const INK = PARCH_INK // Q449: the ink of the parchment (dark brown, like handwriting) and its paper's colour (the text halo)
let fadeFor: { ex: Explored; count: number; a: Uint8Array } | undefined
/** How strongly each explored cell is inked (src/sim/mapView.ts exploredFade), rebuilt only when the explored set changes. */
const fadeOf = (ex: Explored, count: number): Uint8Array => {
  if (!fadeFor || fadeFor.ex !== ex || fadeFor.count !== count) fadeFor = { ex, count, a: exploredFade(ex.bits, ex.n, fadeFor?.ex.n === ex.n ? fadeFor.a : undefined) }
  return fadeFor.a
}

// NOTE: keep every field of MapArgs (and MinimapArgs in minimap.ts) on its own line: test/mapLegend.test.ts reads the field names from the source text and checks each against MAP_ARG_KINDS (src/sim/mapLegend.ts).
export interface MapArgs {
  w: number
  h: number
  /** Q449: where the parchment, the map rectangle, the legend and the footer sit (src/sim/mapLayout.ts). */
  layout: MapLayout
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
  /** The explored houseboat villages (Q238): two little hulls with roofs, and the name under each. */
  marinas?: readonly { x: number; z: number; name: string }[]
  /** The explored lighthouses (Q268): the Kenney tower icon (Q433). */
  lighthouses?: readonly { x: number; z: number }[]
  /** The explored trains' broadcast schedules (Q260): faint brown dots along where they will be. */
  rail?: { dots: readonly (readonly [number, number])[] }
  /** The trains whose fog cell is explored (Q260): a small rectangle along their heading. */
  trains?: readonly { x: number; z: number; dx: number; dz: number; kind: 'passenger' | 'cargo' }[]
  /** The explored forest posts (Q289 slice C): a green pennant. */
  forestPosts?: readonly { x: number; z: number }[]
  /** The herds and big cat groups whose fog cell is explored: the minimap's small dots (both maps show the same marks, 2026-11-15). */
  animals?: readonly { kind: 'herd' | 'cat' | 'housecat'; x: number; z: number }[]
  /** Trade ships whose route is known (both villages found): an orange arrow along the heading. */
  traders?: readonly { x: number; z: number; heading: number }[]
  /** Pirate ships in sight now or just lost from sight (Q376 slice 2): red arrows, fading out. */
  pirates?: readonly { x: number; z: number; heading: number; alpha: number }[]
  /** Q439: dust storms IN SIGHT only (the caller drops the rest, they vanish at once): centre, heading, outline as flat world x,z pairs. */
  storms?: readonly { x: number; z: number; dx: number; dz: number; pts: readonly number[]; /** Q741: severity 0..3 (stormMarkStyle) */ sev: number }[]
  /** Q440: the finds in the sand the player has SEEN (and not taken yet): a gold diamond. */
  finds?: readonly { x: number; z: number }[]
  /** Q715: Edith's place once Harold has told her story (stage 4 on): a pale stone pawn. */
  statue?: { x: number; z: number }
  /** Q772 S1: the pirate base once the player has seen it (`down`: destroyed, drawn as its ruin). */
  pirateBase?: { x: number; z: number; down: boolean }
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
  /** Q239 slice 2: the course line of YOUR race while it is armed or running (a gold dashed line through the gates, the next gate ringed; src/sim/raceLine.ts). */
  raceCourse?: RaceLineView
  padConnected: boolean
  /** The pad family whose buttons the footer shows (null = keyboard). */
  family: PadFamily | null
  /** Touch mode: the X button's rect (with the legend off the north arrow moves below it; the footer names the gestures). */
  closeRect?: { x: number; y: number; w: number; h: number }
  /** The legend panel (Q299): whether it is shown ('off' draws nothing) and which optional rows apply. */
  legend?: { page: LegendPage; /** Which part when a phone's legend is split into parts (src/sim/mapLegend.ts legendLayout). */ part?: number; wind: boolean; trainPlan: boolean; /** Touch: canvas px per CSS px (the panel grows with it). */ scale?: number }
}

export function drawWorldMap(a: MapArgs): void {
  const { view, explored: ex, layout: lay } = a
  // Q449: the map is a rectangle on the parchment (its own coordinates start at the rectangle's corner: the canvas is translated there and clipped to it, so nothing is drawn outside).
  const P = lay.legend, mw = lay.map.w, mh = lay.map.h
  const s = scaleOf(view, mw, mh), half = TUNING.world.size / 2
  const count = exploredCount(ex), pct = Math.round(100 * count / (ex.n * ex.n))
  drawRect(vec2(a.w / 2, a.h / 2), vec2(a.w, a.h), new Color(0, 0, 0, 0.55), 0, false, true) // (the paused world dimmed behind the parchment)
  drawParchment(lay)
  mainContext.save()
  mainContext.translate(lay.map.x, lay.map.y)
  mainContext.beginPath(); mainContext.rect(0, 0, mw, mh); mainContext.clip()
  // The world (Q449): unexplored cells are not drawn at all (the parchment shows through); the explored cells are inked in their ground colours, fading out at the edge of the explored part. Only the visible ones.
  const [x0, y0] = worldToMap(view, mw, mh, -half, -half)
  const cc = cellColors(a.seed, a.dunesOnly, ex.size, ex.cell), fade = fadeOf(ex, count)
  const px = ex.cell * s
  const i0 = Math.max(0, Math.floor((-x0) / px)), i1 = Math.min(ex.n - 1, Math.floor((mw - x0) / px))
  const j0 = Math.max(0, Math.floor((-y0) / px)), j1 = Math.min(ex.n - 1, Math.floor((mh - y0) / px))
  const c = new Color()
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * ex.n + i
      if (!ex.bits[k]) continue
      c.set(cc.rgb[k * 3]!, cc.rgb[k * 3 + 1]!, cc.rgb[k * 3 + 2]!, fade[k]! / 255)
      drawRect(vec2(x0 + (i + 0.5) * px, y0 + (j + 0.5) * px), vec2(px + 0.8, px + 0.8), c, 0, false, true)
    }
  // (No line round the world's edge any more: Pavel, 2026-11-18, "remove the brown borders around the map"; the parchment fades out where nothing is drawn, and the rim's cliffs are inked as ground.)
  for (const st of a.storms ?? []) { // dust storms in sight: filled outline (tan to deep brown by severity, Q741), dashed edge; drawn UNDER every mark (a Fury is mostly solid)
    const pts = st.pts, n = pts.length >> 1
    if (n < 3) continue
    const c = mainContext
    c.beginPath()
    for (let i = 0; i < n; i++) { const [px, py] = worldToMap(view, mw, mh, pts[2 * i]!, pts[2 * i + 1]!); if (i) c.lineTo(px, py); else c.moveTo(px, py) }
    c.closePath()
    const look = stormMarkStyle(st.sev) // Q741: darker and less see-through the stronger it is; no heading arrow in the middle any more (Pavel: "remove the triangle in the center of the storm")
    c.fillStyle = look.fill; c.fill()
    c.setLineDash([8, 6]); c.lineWidth = 2; c.strokeStyle = look.edge; c.stroke(); c.setLineDash([])
  }
  // Trade routes between two found villages: dashes 12 m long, 12 m apart (src/sim/routes.ts legDashes).
  for (const r of a.routes ?? [])
    for (const [ax, az, bx, bz] of r.dashes) {
      const [sx0, sy0] = worldToMap(view, mw, mh, ax, az), [sx1, sy1] = worldToMap(view, mw, mh, bx, bz)
      if (Math.max(sx0, sx1) < 0 || Math.min(sx0, sx1) > mw || Math.max(sy0, sy1) < 0 || Math.min(sy0, sy1) > mh) continue
      drawRouteSample(sx0, sy0, sx1, sy1)
    }
  for (const r of a.warnRoutes ?? []) { // routes where pirates were seen: a red band under the route's dashes, a warning mark in the middle
    for (const [ax, az, bx, bz] of r.dashes) { const [sx0, sy0] = worldToMap(view, mw, mh, ax, az), [sx1, sy1] = worldToMap(view, mw, mh, bx, bz); if (Math.max(sx0, sx1) < 0 || Math.min(sx0, sx1) > mw || Math.max(sy0, sy1) < 0 || Math.min(sy0, sy1) > mh) continue; drawWarnBand(sx0, sy0, sx1, sy1) }
    const d = r.dashes[Math.floor(r.dashes.length / 2)]
    if (d) { const [mx, my] = worldToMap(view, mw, mh, (d[0] + d[2]) / 2, (d[1] + d[3]) / 2); if (mx > -20 && my > -20 && mx < mw + 20 && my < mh + 20) drawWarnMark(mx, my) }
  }
  // The trains' broadcast schedules (Q260, explored trains only): faint dots every 5 s of the next hours; the trains themselves as small rectangles.
  for (const [x, z] of a.rail?.dots ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, x, z)
    if (sx < -10 || sy < -10 || sx > mw + 10 || sy > mh + 10) continue
    drawRailDot(sx, sy)
  }
  for (const t of a.trains ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, t.x, t.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > mh + 20) continue
    const ang = Math.atan2(t.dz, t.dx)
    drawTrainMark(sx, sy, ang, t.kind)
  }
  // Discovered villages: a little house and the name. Undiscovered ones are not drawn at all.
  for (const v of a.villages) {
    if (!v.known) continue
    const icon = TUNING.map.iconSize * mapIconScale(v.size)
    const [sx, sy] = worldToMap(view, mw, mh, v.cx, v.cz)
    if (sx < -100 || sy < -40 || sx > mw + 100 || sy > mh + 40) continue
    drawVillageIcon(sx, sy, icon)
    if (v.logo) { const d = icon * 1.7, lx = sx - icon / 2 - d / 2 - 6; drawCircle(vec2(lx, sy), d, LOGO_DISC, 2, BLACK, false, true); drawTile(vec2(lx, sy), vec2(d * 0.85, d * 0.85), v.logo.tile, v.logo.color, 0, false, undefined, false, true) }
    mapText(v.rescue && v.rescue.lost > 0 ? `${v.name} ${v.rescue.home}/${v.rescue.lost}` : v.name, sx, sy + icon + 14, 18, WHITE, 'center', 3, BLACK)
    if (v.rescue?.aboard) drawAboardMark(sx + icon + 10, sy - 2) // one of theirs is on your deck: the Kenney pawn icon beside the house
  }
  // Stranded sailors: an orange dot with a white outline.
  for (const p of a.stranded ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, p.x, p.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > mh + 20) continue
    drawStrandedMark(sx, sy)
  }
  // Rock villages (explored): the Kenney castle-wall icon (Q433), terracotta with a dark outline.
  for (const p of a.outcrops ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > mw + 30 || sy > mh + 30) continue
    drawOutcropMark(sx, sy)
  }
  for (const p of a.marinas ?? []) { // Q238: the houseboat villages (explored), named
    const [sx, sy] = worldToMap(view, mw, mh, p.x, p.z)
    if (sx < -60 || sy < -40 || sx > mw + 60 || sy > mh + 40) continue
    drawMarinaMark(sx, sy)
    mapText(p.name, sx, sy + 30, 16, WHITE, 'center', 3, BLACK)
  }
  for (const p of a.finds ?? []) { // Q440: seen finds
    const [sx, sy] = worldToMap(view, mw, mh, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > mw + 30 || sy > mh + 30) continue
    drawFindMark(sx, sy)
  }
  if (a.statue) { // Q715: Edith's place
    const [sx, sy] = worldToMap(view, mw, mh, a.statue.x, a.statue.z)
    if (sx >= -30 && sy >= -30 && sx <= mw + 30 && sy <= mh + 30) drawStatueMark(sx, sy)
  }
  if (a.pirateBase) { // Q772 S1: the pirate base (dark tower, red pennant; its ruin once it is down)
    const [sx, sy] = worldToMap(view, mw, mh, a.pirateBase.x, a.pirateBase.z)
    if (sx >= -30 && sy >= -30 && sx <= mw + 30 && sy <= mh + 30) drawPirateBaseMark(sx, sy, a.pirateBase.down)
  }
  // Lighthouses (explored): the Kenney tower icon (Q433), lamp yellow with a dark outline.
  for (const p of a.lighthouses ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > mw + 30 || sy > mh + 30) continue
    drawLighthouseMark(sx, sy)
  }
  // Forest posts (explored): the Kenney pennant icon (Q433), green with a dark outline.
  for (const p of a.forestPosts ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > mw + 30 || sy > mh + 30) continue
    drawForestPostMark(sx, sy)
  }
  // Moving things, the same marks as the minimap (2026-11-15): herds and big cats, trade ships, the ghost (these are canvas-2D marks, drawn on top of the GL layer; the village names are drawn before them).
  for (const p of a.animals ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, p.x, p.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > mh + 20) continue
    drawAnimalMark(sx, sy, p.kind)
  }
  for (const t of a.traders ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, t.x, t.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > mh + 20) continue
    drawTraderMark(sx, sy, t.heading)
  }
  for (const t of a.pirates ?? []) {
    const [sx, sy] = worldToMap(view, mw, mh, t.x, t.z)
    if (sx < -20 || sy < -20 || sx > mw + 20 || sy > mh + 20) continue
    drawPirateMark(sx, sy, t.heading, t.alpha)
  }
  const gk = a.ghost ? ghostMarkStrength(a.ghost.alpha) : 0 // fades with the ghost, gone while it is invisible (as on the minimap)
  if (a.ghost && gk > 0) {
    const [sx, sy] = worldToMap(view, mw, mh, a.ghost.x, a.ghost.z)
    if (sx > -40 && sy > -40 && sx < mw + 40 && sy < mh + 40) drawGhostMark(sx, sy, performance.now() / 1000, gk)
  }
  // The ship: an arrow along its heading (forward = (-sin, -cos) in x, z; z grows down the screen, so that is the screen direction too).
  const [shx, shy] = worldToMap(view, mw, mh, a.ship.x, a.ship.z)
  if (shx > -40 && shy > -40 && shx < mw + 40 && shy < mh + 40) {
    drawShipArrow(shx, shy, a.ship.heading)
  }
  // North: an arrow and N at the top right of the map, the scale bar at its bottom right (both inside the map rectangle).
  const nxp = mw - 44, nyp = 52, bar = 200 * s
  drawNorthArrow(nxp, nyp)
  if (a.wind) drawWindMark(nxp - 56, nyp - 20, a.wind.dx, a.wind.dz) // (only when wind is on)
  if (bar < mw - 130) {
    drawLine(vec2(mw - 30 - bar, mh - 38), vec2(mw - 30, mh - 38), 6, INK, vec2(), 0, false, true)
    mapText('200 m', mw - 30 - bar / 2, mh - 18, 18, INK, 'center', 4, PAPER)
  }
  if (a.raceCourse) { // Q239 slice 2: your race's course: faint legs sailed, bold legs ahead, a mark at every gate, the next one ringed
    const P = (x: number, z: number): [number, number] => worldToMap(view, mw, mh, x, z), vis = (x: number, y: number): boolean => x > -30 && y > -30 && x < mw + 30 && y < mh + 30
    for (const [d, faint] of [[a.raceCourse.done, true], [a.raceCourse.ahead, false]] as const)
      for (const [ax, az, bx, bz] of d) { const [x0, y0] = P(ax, az), [x1, y1] = P(bx, bz); if (vis(x0, y0) || vis(x1, y1)) drawRaceDash(x0, y0, x1, y1, faint) }
    for (const g of a.raceCourse.gates) { const [x, y] = P(g.x, g.z); if (vis(x, y)) drawRaceGate(x, y, g.kind, g.next, g.done) }
  }
  // The waypoint: the Kenney flag icon in cyan (drawn over the other marks), then the cursor on top of everything.
  if (a.waypoint) {
    const [wx, wy] = worldToMap(view, mw, mh, a.waypoint.x, a.waypoint.z)
    if (wx > -30 && wy > -30 && wx < mw + 30 && wy < mh + 30) drawWaypointMark(wx, wy)
  }
  if (a.cursor) {
    const [cx, cy] = worldToMap(view, mw, mh, a.cursor.x, a.cursor.z)
    drawCursorMark(cx, cy)
    if (a.readout?.travel && a.readout.travel.share > 0) drawHoldRing(cx, cy, a.readout.travel.share) // Q655: fast travel: the hold on a village with a dock fills this ring
  }
  const lines = a.readout ? [a.readout.coord, a.readout.fromShip, a.readout.travel?.text ?? a.readout.village, a.readout.waypoint].filter(Boolean) : []
  if (lay.touch) lines.forEach((t, i) => mapText(t, 8, 14 + i * 18, i === 0 ? 17 : 14, i === 3 ? new Color(0.45, 1, 0.85) : WHITE, 'left', 3, BLACK)) // (touch: the readout over the map's corner, there is no room for a strip)
  mainContext.restore()
  // The parchment's writing, all dark ink: the title and stats, the readout strip, the controls, the legend.
  const found = a.villages.filter((v) => v.known).length
  if (lay.touch) {
    const t = lay.title, stats = [statsText('explored', { pct, found, n: a.villages.length }), statsText('villages', { pct, found, n: a.villages.length })]
    const tall = t.h >= 66 ? 3 : 2, shown = tall === 3 ? stats : [statsText('short', { pct, found, n: a.villages.length })], lh = Math.min(18, t.h / (shown.length + 1.6))
    drawFit(PAUSE_ROW_TEXT.worldMap, t.x + 2, t.y + lh * 0.8, lh * 1.3, t.w - 4, INK, true)
    shown.forEach((x, i) => drawFit(x, t.x + 2, t.y + lh * (2.05 + i * 1.05), lh * 0.78, t.w - 4, INK, false))
  } else {
    const t = lay.title, ts = 32 * Math.min(1, lay.s + 0.15), my = t.y + t.h / 2
    drawTitleText(PAUSE_ROW_TEXT.worldMap, t.x + 4, my, ts, INK, 'left', 0)
    const sx = t.x + 4 + measureTitle(PAUSE_ROW_TEXT.worldMap, ts) + 36 * lay.s
    drawFit(statsText('wide', { pct, found, n: a.villages.length }), sx, my, 17 * lay.s + 2, t.x + t.w - sx, INK, false)
    const r = lay.readout!
    const l1 = [a.readout?.coord, a.readout?.fromShip].filter(Boolean).join('    '), l2 = [a.readout?.travel?.text ?? a.readout?.village, a.readout?.waypoint].filter(Boolean).join('    ')
    drawFit(l1, r.x + 4, r.y + r.h * 0.3, 19 * lay.s + 1, r.w - 8, INK, false)
    if (l2) drawFit(l2, r.x + 4, r.y + r.h * 0.74, 16 * lay.s + 1, r.w - 8, INK, false)
  }
  if (lay.touch) TOUCH_MAP_FOOTER.split('\n').forEach((t, i) => drawTextScreen(t, vec2(lay.footer.x + lay.footer.w / 2, lay.footer.y + lay.footer.h * (i ? 0.76 : 0.26)), 13, INK, 0, PAPER, 'center', undefined, undefined, lay.footer.w))
  else drawMapFooter(a, lay.footer)
  // Hand-ruled lines: above the footer, and between the map and the legend.
  const ruleC = new Color(INK.r, INK.g, INK.b, 0.45)
  drawLine(vec2(lay.footer.x, lay.footer.y - 4), vec2(lay.footer.x + lay.footer.w, lay.footer.y - 4), 2, ruleC, vec2(), 0, false, true)
  if (P.L) drawLegend(a, P)
}

/** Q655: the ring round the cursor that fills (0..1, clockwise from the top) while a village with a dock is held for fast travel (drawn in the map's own coordinates). */
function drawHoldRing(cx: number, cy: number, share: number): void {
  const c = mainContext, r = 34
  c.save(); c.lineCap = 'round'
  c.lineWidth = 9; c.strokeStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke()
  c.lineWidth = 6; c.strokeStyle = '#ffd34d'; c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, Math.min(1, share))); c.stroke()
  c.restore()
}

/** Fits one line of text into `room` px (the size shrinks when it would be wider); `title` = the book's Future font, else the plain one. */
function drawFit(t: string, x: number, y: number, size: number, room: number, color: Color, title: boolean): void {
  if (!t || room <= 0) return
  if (title) drawTitleText(t, x, y, Math.min(size, size * room / Math.max(1, measureTitle(t, size))), color, 'left', 0) // (Q682: the headings are Special Elite)
  else mapText(t, x, y, size, color, 'left', 0, PAPER, room)
}
/** A map label or readout in the body font, shrunk to fit `room` px when given (the old drawTextScreen squeezed it with maxWidth instead). */
function mapText(t: string, x: number, y: number, size: number, color: Color, align: 'left' | 'center' | 'right', outline: number, outlineColor: Color, room = Infinity): void {
  const w = measure(t, size)
  drawUiText(t, x, y, w > room ? size * room / w * 0.97 : size, color, align, outline, outlineColor)
}

/** Q449: the parchment (moved to src/ui/kit.ts for the targeting panel, Q497). */
const drawParchment = (l: MapLayout): void => drawParchmentRect(l.parch, l.s, l.touch)

/** The legend (Q299; written on the parchment's right since Q449; marks AND ground colours together since 2026-11-18): no panel, dark ink straight on the paper: a heading, the marks (symbol + label, column by column) and under them the ground colours as a compact block of swatch + short name cells.
 *  Only a phone that cannot hold it all splits it into parts: then a header says which part and a hint line names the button that steps on. */
function drawLegend(a: MapArgs, P: LegendPanel): void {
  const L = P.L!, { rect: r, short } = L, ts = L.textSize, k = 0.7 * ts / 16, now = performance.now() / 1000
  const rule = new Color(INK.r, INK.g, INK.b, 0.45)
  drawLine(vec2(r.x - 5 * L.scale, r.y), vec2(r.x - 5 * L.scale, r.y + r.h), 2, rule, vec2(), 0, false, true) // (a ruled line between the map and the writing)
  const hs = short ? 14 * L.scale : Math.max(18 * L.scale, ts * 1.15) // (the heading keeps above the labels as they grow, Pavel 2026-11-20)
  drawFit(P.parts > 1 ? legendPageText(LEGEND_HEADING.title, P.part + 1, P.parts) : LEGEND_HEADING.title, r.x + 10, r.y + L.header / 2, hs, r.w - 16, INK, true)
  if (P.parts > 1) {
    drawTextScreen(legendNextHint(!!a.closeRect, a.family ?? !!a.padConnected), vec2(r.x + 10, r.y + r.h - L.foot / 2 - 2), (short ? 11 : 13) * L.scale, new Color(INK.r, INK.g, INK.b, 0.8), 0, PAPER, 'left', undefined, undefined, r.w - 16)
  }
  const x0 = r.x + 8, y0 = r.y + L.header
  if (L.groundHead !== undefined) drawFit(LEGEND_HEADING.ground, x0 + 2, y0 + L.groundHead + ts * 0.7, ts * 1.05, r.w - 16, INK, true)
  for (const sl of P.slots) {
    const e = P.rows[sl.i]!, sym = sl.g ? L.gSymW : L.symW, x = x0 + sl.x, y = y0 + sl.y + sl.h / 2, label = sl.g ? (e.short ?? e.label) : e.page === 'ground' ? (e.short ?? e.label) : e.label
    if (e.page === 'ground' && e.rgb) drawGroundSwatch(e.rgb, x + sym / 2, y, sl.g ? k * 0.8 : k)
    else drawMarkSymbol(e.id as Parameters<typeof drawMarkSymbol>[0], x + sym / 2, y, k, now)
    const lines = wrapLabel(label, ts, sl.w - sym - 10), sz = lines.length > 1 ? ts * 0.84 : ts
    lines.forEach((t, j) => mapText(t, x + sym + 4, y + (j - (lines.length - 1) / 2) * sz * 1.05, sz, INK, 'left', 0, PAPER, sl.w - sym - 6))
  }
}

/** Q447 / Q449: the map's controls as the ship's book shows its own, written on the parchment's lower part: each control's picture(s) (the connected pad's buttons, coloured face buttons, or the keyboard's keys) and its effect, over two rows, in dark ink. */
function drawMapFooter(a: MapArgs, f: Rect): void {
  const s = a.layout.s
  const list: readonly MapGlyphControl[] = a.family ? PAD_MAP_CONTROLS : KEY_MAP_CONTROLS, id = (g: string): string => a.family ? (g.startsWith('dpad_') ? dpadGlyphId(a.family, g.slice(5) as 'up' | 'down') : padGlyphId(a.family, g as PadSlot)) : g
  const split = Math.ceil(list.length / 2), rows = [list.slice(0, split), list.slice(split)], room = f.w - 20 * s
  rows.forEach((row, ri) => {
    const layout = (k: number) => {
      const gs = 28 * s * k, ts = 15 * s * k, gap = 6 * s * k, space = 26 * s * k
      const ws = row.map((c) => c.glyphs.length * gs + (c.glyphs.length - 1) * 2 * s * k + gap + measure(c.label, ts))
      return { gs, ts, gap, space, ws, total: ws.reduce((x, y) => x + y, 0) + space * (row.length - 1), k }
    }
    let L = layout(1)
    if (L.total > room) L = layout(Math.max(0.5, (room / L.total) * 0.98))
    const y = f.y + f.h * (ri ? 0.74 : 0.28)
    let x = f.x + f.w / 2 - L.total / 2
    row.forEach((c, i) => {
      c.glyphs.forEach((g, j) => {
        const gx = x + L.gs / 2 + j * (L.gs + 2 * s * L.k), q = L.gs * 0.56 // a dark plate under each picture: the white keycaps and buttons read on the paper
        mainContext.save(); mainContext.fillStyle = 'rgba(77,46,20,0.88)'; mainContext.beginPath(); mainContext.roundRect(gx - q, y - q, 2 * q, 2 * q, q * 0.4); mainContext.fill(); mainContext.restore()
        drawGlyph(id(g), gx, y, L.gs, 1)
      })
      const gw = c.glyphs.length * L.gs + (c.glyphs.length - 1) * 2 * s * L.k
      drawUiText(c.label, x + gw + L.gap, y, L.ts, INK, 'left', 0)
      x += L.ws[i]! + L.space
    })
  })
}
