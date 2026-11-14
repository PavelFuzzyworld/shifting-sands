// The full-screen world map (M2 slice 4): biome colours per cell, fog of war (unexplored cells are dark), the rim, discovered
// villages with their names (the home village is known from the start), the ship as an arrow along its heading, north, a scale
// bar. Screen-space LittleJS draw calls; the colours come from the cached cell grid (src/sim/mapView.ts), so a frame is a few
// thousand rect fills at most (only the visible explored cells are drawn). The state and maths live in src/sim.
import { Color, drawEllipse, drawLine, drawPoly, drawRect, drawTextScreen, vec2 } from 'littlejsengine'
import { cellColors, scaleOf, worldToMap, type MapView } from '../sim/mapView.ts'
import { exploredCount, type Explored } from '../sim/explored.ts'
import { TUNING } from '../sim/tuning.ts'
import { TOUCH_MAP_FOOTER, mapFooter } from '../input/bindings.ts'

/** `rescue` (Q280): how many of the people the village lost are home (`home` of `lost`; the label then reads `Name 1/2`) and whether one of its travellers is aboard the player's ship (`aboard`: a small person mark by the house). */
export interface MapVillage { name: string; cx: number; cz: number; known: boolean; rescue?: { home: number; lost: number; aboard: boolean } }
/** A trade route to dot on the map (only given once both its villages are found): dashes in world metres, [ax, az, bx, bz]. */
export interface MapRoute { dashes: readonly (readonly [number, number, number, number])[] }
export interface MapShip { x: number; z: number; heading: number }

const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0)
const FOG = new Color(0.07, 0.08, 0.1)
// drawPoly's local y is flipped relative to the screen-space position (y down), as in the wind compass: `P` mirrors y.
const P = (x: number, y: number) => vec2(x, -y)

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
  /** Stranded sailors waiting to be picked up (orange dots with a white outline). */
  stranded?: readonly { x: number; z: number }[]
  /** The explored rock villages (Q286 slice C): a stepped terracotta mark. */
  outcrops?: readonly { x: number; z: number }[]
  /** The explored lighthouses (Q268): a pale tower with a yellow lamp and rays. */
  lighthouses?: readonly { x: number; z: number }[]
  /** The explored forest posts (Q289 slice C): a green pennant. */
  forestPosts?: readonly { x: number; z: number }[]
  ship: MapShip
  padConnected: boolean
  /** Touch mode: the X button's rect (the north arrow moves below it and the footer names the gestures). */
  closeRect?: { x: number; y: number; w: number; h: number }
}

export function drawWorldMap(a: MapArgs): void {
  const { w, h, view, explored: ex } = a
  const s = scaleOf(view, w, h), half = TUNING.world.size / 2
  drawRect(vec2(w / 2, h / 2), vec2(w, h), new Color(0.02, 0.025, 0.035), 0, false, true)
  // The world: dark (unexplored), then the explored cells in their ground colours, only those that are on screen.
  const [x0, y0] = worldToMap(view, w, h, -half, -half)
  drawRect(vec2(x0 + half * s, y0 + half * s), vec2(2 * half * s, 2 * half * s), FOG, 0, false, true)
  const cc = cellColors(a.seed, a.dunesOnly, ex.size, ex.cell)
  const px = ex.cell * s
  const i0 = Math.max(0, Math.floor((-x0) / px)), i1 = Math.min(ex.n - 1, Math.floor((w - x0) / px))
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
    const [ax, ay] = worldToMap(view, w, h, x, z), [bxs, bys] = worldToMap(view, w, h, bx, bz)
    drawLine(vec2(ax, ay), vec2(bxs, bys), 3, edge, vec2(), 0, false, true)
  })
  // Trade routes between two found villages: dashes 12 m long, 12 m apart (src/sim/routes.ts legDashes).
  const dash = new Color(1, 1, 1, 0.7)
  for (const r of a.routes ?? [])
    for (const [ax, az, bx, bz] of r.dashes) {
      const [sx0, sy0] = worldToMap(view, w, h, ax, az), [sx1, sy1] = worldToMap(view, w, h, bx, bz)
      if (Math.max(sx0, sx1) < 0 || Math.min(sx0, sx1) > w || Math.max(sy0, sy1) < 0 || Math.min(sy0, sy1) > h) continue
      drawLine(vec2(sx0, sy0), vec2(sx1, sy1), 2, dash, vec2(), 0, false, true)
    }
  // Discovered villages: a little house and the name. Undiscovered ones are not drawn at all.
  const icon = TUNING.map.iconSize
  for (const v of a.villages) {
    if (!v.known) continue
    const [sx, sy] = worldToMap(view, w, h, v.cx, v.cz)
    if (sx < -100 || sy < -40 || sx > w + 100 || sy > h + 40) continue
    drawRect(vec2(sx, sy), vec2(icon + 4, icon + 4), BLACK, 0, false, true)
    drawRect(vec2(sx, sy + 1), vec2(icon, icon * 0.7), WHITE, 0, false, true)
    drawPoly([P(-icon * 0.65, -icon * 0.35), P(icon * 0.65, -icon * 0.35), P(0, -icon * 0.95)], new Color(0.9, 0.25, 0.2), 1, BLACK, vec2(sx, sy), 0, false, true)
    drawTextScreen(v.rescue && v.rescue.lost > 0 ? `${v.name} ${v.rescue.home}/${v.rescue.lost}` : v.name, vec2(sx, sy + icon + 14), 18, WHITE, 3, BLACK, 'center')
    if (v.rescue?.aboard) { // one of theirs is on your deck: a little person (head and body) beside the house
      const px = sx + icon + 10, py = sy - 2
      drawRect(vec2(px, py + 6), vec2(14, 18), WHITE, 0, false, true)
      drawRect(vec2(px, py + 6), vec2(10, 14), new Color(1, 0.48, 0.1), 0, false, true)
      drawEllipse(vec2(px, py - 8), vec2(14, 14), WHITE, 0, 0, undefined, false, true)
      drawEllipse(vec2(px, py - 8), vec2(9, 9), new Color(1, 0.48, 0.1), 0, 0, undefined, false, true)
    }
  }
  // Stranded sailors: an orange dot with a white outline.
  for (const p of a.stranded ?? []) {
    const [sx, sy] = worldToMap(view, w, h, p.x, p.z)
    if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue
    drawEllipse(vec2(sx, sy), vec2(20, 20), WHITE, 0, 0, undefined, false, true)
    drawEllipse(vec2(sx, sy), vec2(13, 13), new Color(1, 0.48, 0.1), 0, 0, undefined, false, true)
  }
  // Rock villages (explored): two stacked terracotta blocks with a dark outline.
  for (const p of a.outcrops ?? []) {
    const [sx, sy] = worldToMap(view, w, h, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > w + 30 || sy > h + 30) continue
    drawRect(vec2(sx, sy + 4), vec2(28, 14), BLACK, 0, false, true)
    drawRect(vec2(sx, sy + 4), vec2(24, 10), new Color(0.85, 0.54, 0.42), 0, false, true)
    drawRect(vec2(sx, sy - 6), vec2(18, 10), BLACK, 0, false, true)
    drawRect(vec2(sx, sy - 6), vec2(14, 6), new Color(0.94, 0.7, 0.58), 0, false, true)
  }
  // Lighthouses (explored): a pale tower with a dark outline, a yellow lamp and short rays.
  for (const p of a.lighthouses ?? []) {
    const [sx, sy] = worldToMap(view, w, h, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > w + 30 || sy > h + 30) continue
    drawRect(vec2(sx, sy + 4), vec2(16, 26), BLACK, 0, false, true)
    drawRect(vec2(sx, sy + 4), vec2(11, 22), new Color(0.95, 0.92, 0.84), 0, false, true)
    drawEllipse(vec2(sx, sy - 12), vec2(18, 18), BLACK, 0, 0, undefined, false, true)
    drawEllipse(vec2(sx, sy - 12), vec2(12, 12), new Color(1, 0.83, 0.29), 0, 0, undefined, false, true)
    drawRect(vec2(sx - 16, sy - 12), vec2(8, 3), new Color(1, 0.83, 0.29), 0, false, true)
    drawRect(vec2(sx + 16, sy - 12), vec2(8, 3), new Color(1, 0.83, 0.29), 0, false, true)
  }
  // Forest posts (explored): a green pennant on a pole with a dark outline.
  for (const p of a.forestPosts ?? []) {
    const [sx, sy] = worldToMap(view, w, h, p.x, p.z)
    if (sx < -30 || sy < -30 || sx > w + 30 || sy > h + 30) continue
    drawRect(vec2(sx - 1, sy), vec2(6, 30), BLACK, 0, false, true)
    drawRect(vec2(sx - 1, sy), vec2(2.5, 26), new Color(0.74, 0.55, 0.3), 0, false, true)
    drawPoly([vec2(0, 13), vec2(18, 6), vec2(0, -1)], new Color(0.5, 0.82, 0.44), 2, BLACK, vec2(sx, sy - 13), 0, false, true)
  }
  // The ship: an arrow along its heading (forward = (-sin, -cos) in x, z; z grows down the screen, so that is the screen direction too).
  const [shx, shy] = worldToMap(view, w, h, a.ship.x, a.ship.z)
  if (shx > -40 && shy > -40 && shx < w + 40 && shy < h + 40) {
    const dx = -Math.sin(a.ship.heading), dy = -Math.cos(a.ship.heading), nx = -dy, ny = dx
    const pt = (f: number, side: number) => P(dx * f + nx * side, dy * f + ny * side)
    drawPoly([pt(15, 0), pt(-10, 9), pt(-5, 0), pt(-10, -9)], new Color(1, 0.9, 0.25), 2, BLACK, vec2(shx, shy), 0, false, true)
  }
  // North: an arrow and N at the top right; and a scale bar bottom left.
  const nxp = w - 70, nyp = a.closeRect ? Math.max(110, a.closeRect.y + a.closeRect.h + 72) : 110
  drawPoly([P(0, -18), P(10, 14), P(0, 6), P(-10, 14)], WHITE, 2, BLACK, vec2(nxp, nyp), 0, false, true)
  drawTextScreen('N', vec2(nxp, nyp - 38), 30, WHITE, 3, BLACK, 'center')
  const bar = 200 * s
  drawLine(vec2(40, h - 90), vec2(40 + bar, h - 90), 5, WHITE, vec2(), 0, false, true)
  drawTextScreen('200 m', vec2(40 + bar / 2, h - 66), 18, WHITE, 3, BLACK, 'center')
  const pct = Math.round(100 * exploredCount(ex) / (ex.n * ex.n))
  drawTextScreen('WORLD MAP', vec2(24, 84), 36, WHITE, 4, BLACK, 'left')
  drawTextScreen(`${pct}% explored`, vec2(24, 120), 20, new Color(1, 1, 1, 0.85), 3, BLACK, 'left')
  drawTextScreen(`villages found ${a.villages.filter((v) => v.known).length} / ${a.villages.length}`, vec2(24, 146), 20, new Color(1, 1, 1, 0.85), 3, BLACK, 'left')
  drawTextScreen(a.closeRect ? TOUCH_MAP_FOOTER : mapFooter(a.padConnected), vec2(w / 2, h - 28), 20, new Color(1, 1, 1, 0.85), 3, BLACK, 'center')
}
