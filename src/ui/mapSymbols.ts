// The world map's mark drawers (Q299: moved out of src/ui/map.ts so the legend draws the very same symbols). Screen-space LittleJS draw calls. Every function takes the mark's centre (screen px)
// and a trailing scale `k` (1 on the map, smaller in the legend); the geometry at k = 1 is exactly what the map has always drawn. Colours come from MARK_RGB (src/sim/mapLegend.ts), built once here.
import { Color, drawEllipse, drawLine, drawPoly, drawRect, drawTextScreen, mainContext, vec2 } from 'littlejsengine'
import { MARK_RGB, rgbHex, type MarkKind } from '../sim/mapLegend.ts'
import { BIOME_RGB, type Rgb } from '../sim/mapView.ts'
import { animalDot, ghostGlow, tradeArrow, windArrow } from './minimap.ts'

const col = (c: Rgb, a = 1): Color => new Color(c[0], c[1], c[2], a)
const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0)
const PALE = col(BIOME_RGB[1]!) // the dots are dark: drawn on a pale ground patch so they show on the dark panel
const C = {
  roof: col(MARK_RGB.villageRoof), wall: col(MARK_RGB.villageWall), stranded: col(MARK_RGB.stranded),
  outBase: col(MARK_RGB.outcropBase), outTop: col(MARK_RGB.outcropTop), tower: col(MARK_RGB.lighthouseTower), lamp: col(MARK_RGB.lighthouseLamp),
  pole: col(MARK_RGB.forestPole), flag: col(MARK_RGB.forestFlag), passenger: col(MARK_RGB.trainPassenger), cargo: col(MARK_RGB.trainCargo), railDot: col(MARK_RGB.railDot, 0.7),
  ship: col(MARK_RGB.ship), waypoint: col(MARK_RGB.waypoint), route: new Color(1, 1, 1, 0.7), warn: new Color(MARK_RGB.pirate[0], MARK_RGB.pirate[1], MARK_RGB.pirate[2], 0.34), warnMark: col(MARK_RGB.pirate), edge: new Color(1, 1, 1, 0.55), clear: new Color(0, 0, 0, 0),
}
// drawPoly's local y is flipped relative to the screen-space position (y down), as in the wind compass: `P` mirrors y.
const P = (x: number, y: number) => vec2(x, -y)
const R = (x: number, y: number, w: number, h: number, c: Color, k: number, cx: number, cy: number, ang = 0): void => { drawRect(vec2(cx + x * k, cy + y * k), vec2(w * k, h * k), c, ang, false, true) }
const E = (x: number, y: number, d: number, c: Color, k: number, cx: number, cy: number): void => { drawEllipse(vec2(cx + x * k, cy + y * k), vec2(d * k, d * k), c, 0, 0, undefined, false, true) }

/** A discovered village: a little house (`icon` px, already including its size class) centred at (sx, sy). */
export function drawVillageIcon(sx: number, sy: number, icon: number, k = 1): void {
  const i = icon * k
  drawRect(vec2(sx, sy), vec2(i + 4 * k, i + 4 * k), BLACK, 0, false, true)
  drawRect(vec2(sx, sy + k), vec2(i, i * 0.7), C.wall, 0, false, true)
  drawPoly([P(-i * 0.65, -i * 0.35), P(i * 0.65, -i * 0.35), P(0, -i * 0.95)], C.roof, 1, BLACK, vec2(sx, sy), 0, false, true)
}
/** One of a village's people is on the ship: a little person (head and body) centred at (px, py) (the map puts it beside the house). */
export function drawAboardMark(px: number, py: number, k = 1): void {
  R(0, 6, 14, 18, WHITE, k, px, py); R(0, 6, 10, 14, C.stranded, k, px, py)
  E(0, -8, 14, WHITE, k, px, py); E(0, -8, 9, C.stranded, k, px, py)
}
/** A stranded sailor: an orange dot with a white outline. */
export function drawStrandedMark(sx: number, sy: number, k = 1): void { E(0, 0, 20, WHITE, k, sx, sy); E(0, 0, 13, C.stranded, k, sx, sy) }
/** A rock village: two stacked terracotta blocks with a dark outline. */
export function drawOutcropMark(sx: number, sy: number, k = 1): void {
  R(0, 4, 28, 14, BLACK, k, sx, sy); R(0, 4, 24, 10, C.outBase, k, sx, sy)
  R(0, -6, 18, 10, BLACK, k, sx, sy); R(0, -6, 14, 6, C.outTop, k, sx, sy)
}
/** A lighthouse: a pale tower with a dark outline, a yellow lamp and short rays. */
export function drawLighthouseMark(sx: number, sy: number, k = 1): void {
  R(0, 4, 16, 26, BLACK, k, sx, sy); R(0, 4, 11, 22, C.tower, k, sx, sy)
  E(0, -12, 18, BLACK, k, sx, sy); E(0, -12, 12, C.lamp, k, sx, sy)
  R(-16, -12, 8, 3, C.lamp, k, sx, sy); R(16, -12, 8, 3, C.lamp, k, sx, sy)
}
/** A forest post: a green pennant on a pole with a dark outline. */
export function drawForestPostMark(sx: number, sy: number, k = 1): void {
  R(-1, 0, 6, 30, BLACK, k, sx, sy); R(-1, 0, 2.5, 26, C.pole, k, sx, sy)
  drawPoly([vec2(0, 13 * k), vec2(18 * k, 6 * k), vec2(0, -k)], C.flag, 2, BLACK, vec2(sx, sy - 13 * k), 0, false, true)
}
/** A train: a small rectangle along its heading `ang` (radians), the passenger one pale, the cargo one dark. */
export function drawTrainMark(sx: number, sy: number, ang: number, kind: 'passenger' | 'cargo', k = 1): void {
  R(0, 0, 26, 12, BLACK, k, sx, sy, ang); R(0, 0, 21, 8, kind === 'passenger' ? C.passenger : C.cargo, k, sx, sy, ang)
}
/** One dot of a train's broadcast schedule. */
export function drawRailDot(sx: number, sy: number, k = 1): void { E(0, 0, 6, C.railDot, k, sx, sy) }
/** The ship: an arrow along its heading (forward = (-sin, -cos) in x, z; z grows down the screen, so that is the screen direction too). */
export function drawShipArrow(shx: number, shy: number, heading: number, k = 1): void {
  const dx = -Math.sin(heading), dy = -Math.cos(heading), nx = -dy, ny = dx
  const pt = (f: number, side: number) => P((dx * f + nx * side) * k, (dy * f + ny * side) * k)
  drawPoly([pt(15, 0), pt(-10, 9), pt(-5, 0), pt(-10, -9)], C.ship, 2, BLACK, vec2(shx, shy), 0, false, true)
}
/** The waypoint: a cyan diamond on a pole, (wx, wy) is the foot of the pole. */
export function drawWaypointMark(wx: number, wy: number, k = 1): void {
  R(0, -9, 5, 30, BLACK, k, wx, wy); R(0, -9, 2, 26, C.waypoint, k, wx, wy)
  drawPoly([P(0, 11 * k), P(10 * k, 0), P(0, -11 * k), P(-10 * k, 0)], C.waypoint, 2, BLACK, vec2(wx, wy - 26 * k), 0, false, true)
}
/** The map cursor: a crosshair. */
export function drawCursorMark(cx: number, cy: number, k = 1): void {
  drawEllipse(vec2(cx, cy), vec2(34 * k, 34 * k), C.clear, 0, 7, BLACK, false, true)
  drawEllipse(vec2(cx, cy), vec2(34 * k, 34 * k), C.clear, 0, 3, WHITE, false, true)
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    R(dx * 28, dy * 28, dx ? 20 : 7, dy ? 20 : 7, BLACK, k, cx, cy); R(dx * 28, dy * 28, dx ? 18 : 3, dy ? 18 : 3, WHITE, k, cx, cy)
  }
  E(0, 0, 9, BLACK, k, cx, cy); E(0, 0, 5, WHITE, k, cx, cy)
}
/** A piece of a trade route: a dash from (x0, y0) to (x1, y1) (screen px). */
export function drawRouteSample(x0: number, y0: number, x1: number, y1: number, k = 1): void { drawLine(vec2(x0, y0), vec2(x1, y1), 2 * k, C.route, vec2(), 0, false, true) }
/** North: the arrow (and the N above it when `withN`). */
export function drawNorthArrow(x: number, y: number, k = 1, withN = true): void {
  drawPoly([P(0, -18 * k), P(10 * k, 14 * k), P(0, 6 * k), P(-10 * k, 14 * k)], WHITE, 2, BLACK, vec2(x, y), 0, false, true)
  if (withN) drawTextScreen('N', vec2(x, y - 38 * k), 30 * k, WHITE, 3, BLACK, 'center')
}

/** A ground-colour swatch centred at (x, y): the colour with a thin pale outline. */
export function drawGroundSwatch(rgb: Rgb, x: number, y: number, k = 1): void {
  drawRect(vec2(x, y), vec2(26 * k + 2, 18 * k + 2), new Color(1, 1, 1, 0.45), 0, false, true)
  drawRect(vec2(x, y), vec2(26 * k, 18 * k), col(rgb), 0, false, true)
}

/** The canvas-2D minimap marks, drawn scaled about (x, y) on the main context. */
function mini(x: number, y: number, k: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
  const ctx = mainContext
  ctx.save(); ctx.translate(x, y); ctx.scale(k * 1.6, k * 1.6); draw(ctx); ctx.restore() // (the minimap's marks are small: a little bigger in the legend)
}

/** A herd or big cat group: the minimap's small dot (the world map draws the very same one). */
export function drawAnimalMark(sx: number, sy: number, kind: 'herd' | 'cat', k = 1): void { mini(sx, sy, k, (c) => animalDot(c, 0, 0, kind)) }
/** A trade ship: the orange arrow along its heading (north up: forward = (-sin, -cos)). */
export function drawTraderMark(sx: number, sy: number, heading: number, k = 1): void { mini(sx, sy, k, (c) => tradeArrow(c, 0, 0, -Math.sin(heading), -Math.cos(heading), 5.5, rgbHex(MARK_RGB.trader))) }
/** A pirate ship in sight: a red arrow along its heading, `alpha` 0..1 (it fades out after it is lost from sight). */
export function drawPirateMark(sx: number, sy: number, heading: number, alpha = 1, k = 1): void { mini(sx, sy, k, (c) => { c.globalAlpha = Math.max(0, Math.min(1, alpha)); tradeArrow(c, 0, 0, -Math.sin(heading), -Math.cos(heading), 6, rgbHex(MARK_RGB.pirate)) }) }
/** A route where pirates were seen (the world map): a wide translucent red band under the dashes, and a red triangle with an exclamation mark where it is drawn once (the legend's sample). */
export function drawWarnBand(x0: number, y0: number, x1: number, y1: number, k = 1): void { drawLine(vec2(x0, y0), vec2(x1, y1), 9 * k, C.warn, vec2(), 0, false, true) }
export function drawWarnMark(sx: number, sy: number, k = 1): void { drawPoly([P(0, 11 * k), P(10 * k, -7 * k), P(-10 * k, -7 * k)], C.warnMark, 1.5, BLACK, vec2(sx, sy), 0, false, true); drawTextScreen('!', vec2(sx, sy + 1 * k), 13 * k, WHITE, 2, BLACK, 'center') }
/** The ghost ship's pulsing white glow; `strength` 0..1 (ghostMarkStrength), `now` in seconds. */
export function drawGhostMark(sx: number, sy: number, now: number, strength = 1, k = 1): void { mini(sx, sy, k, (c) => ghostGlow(c, 0, 0, now, strength)) }
/** The wind: a small blue arrow along (dx, dz) (north up, so the world vector is the screen direction). */
export function drawWindMark(sx: number, sy: number, dx: number, dz: number, k = 1): void {
  const m = Math.hypot(dx, dz)
  if (m > 0.01) mini(sx, sy, k, (c) => windArrow(c, 0, 0, dx / m, dz / m, 6))
}

/** One legend symbol centred at (x, y); `now` (seconds) animates the ghost. Exhaustive: a new MarkKind fails to compile until it has a symbol. */
export function drawMarkSymbol(kind: MarkKind, x: number, y: number, k: number, now: number): void {
  switch (kind) {
    case 'ship': drawShipArrow(x, y, Math.PI / 2, k); break // heading east: the arrow points right
    case 'village': drawVillageIcon(x, y, 20, k); break
    case 'villageCount': drawTextScreen('1/2', vec2(x, y), 18 * k * 1.15, WHITE, 3, BLACK, 'center'); break
    case 'aboard': drawAboardMark(x, y - 2 * k, k); break
    case 'stranded': drawStrandedMark(x, y, k); break
    case 'route': drawRouteSample(x - 14 * k, y, x - 3 * k, y, k); drawRouteSample(x + 3 * k, y, x + 14 * k, y, k); break
    case 'trader': drawTraderMark(x, y, -Math.PI / 2, k); break
    case 'pirate': drawPirateMark(x, y, -Math.PI / 2, 1, k); break
    case 'pirateRoute': drawWarnBand(x - 14 * k, y, x + 14 * k, y, k); drawRouteSample(x - 14 * k, y, x - 3 * k, y, k); drawRouteSample(x + 3 * k, y, x + 14 * k, y, k); drawWarnMark(x, y - 1 * k, k * 0.8); break
    case 'trainPassenger': drawTrainMark(x, y, 0, 'passenger', k); break
    case 'trainCargo': drawTrainMark(x, y, 0, 'cargo', k); break
    case 'railPlan': drawRect(vec2(x, y), vec2(40 * k, 18 * k), PALE, 0, false, true); for (const dx of [-12, 0, 12]) drawRailDot(x + dx * k, y, k); break
    case 'outcrop': drawOutcropMark(x, y, k); break
    case 'lighthouse': drawLighthouseMark(x, y + 2 * k, k); break
    case 'forestPost': drawForestPostMark(x, y + 2 * k, k); break
    case 'herd': drawAnimalMark(x, y, 'herd', k); break
    case 'cat': drawAnimalMark(x, y, 'cat', k); break
    case 'ghost': drawGhostMark(x, y, now, 1, k); break
    case 'waypoint': drawWaypointMark(x, y + 12 * k, k); break
    case 'cursor': drawCursorMark(x, y, k * 0.75); break
    case 'wind': mini(x, y, k, (c) => windArrow(c, 0, 0, 1, 0, 6)); break
    case 'north': drawNorthArrow(x, y, k * 0.9, false); break
    case 'edge': drawLine(vec2(x - 14 * k, y), vec2(x + 14 * k, y), 3, C.edge, vec2(), 0, false, true); break
    case 'scale': drawLine(vec2(x - 14 * k, y), vec2(x + 14 * k, y), 5 * k, WHITE, vec2(), 0, false, true); break
    case 'marina': break // Q238 draws the icon when houseboats exist (the legend row is hidden until then)
    default: { const never: never = kind; void never }
  }
}
