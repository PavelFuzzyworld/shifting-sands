// The world map's mark drawers (Q299: moved out of src/ui/map.ts so the legend draws the very same symbols). Screen-space LittleJS draw calls. Every function takes the mark's centre (screen px)
// and a trailing scale `k` (1 on the map, smaller in the legend). The pictures (house, person, rock village, lighthouse, forest post, ship, waypoint, cursor, north,
// warning) are Kenney icons (Q433, src/ui/icons.ts); dots, dashes, the train's bar, swatches and the ghost's glow stay plain geometry. Colours come from MARK_RGB (src/sim/mapLegend.ts), built once here.
import { Color, drawEllipse, drawLine, drawRect, drawTextScreen, mainContext, vec2 } from 'littlejsengine'
import { MARK_RGB, rgbHex, stormMarkStyle, type MarkKind } from '../sim/mapLegend.ts'
import { BIOME_RGB, type Rgb } from '../sim/mapView.ts'
import { animalDot, ghostGlow, marinaMark, tradeArrow, windArrow } from './minimap.ts'
import { angleTo, drawIcon } from './icons.ts'

const col = (c: Rgb, a = 1): Color => new Color(c[0], c[1], c[2], a)
const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0)
const PALE = col(BIOME_RGB[1]!) // the dots are dark: drawn on a pale ground patch so they show on the dark panel
/** Q449: the world map is drawn on parchment: its edge line and scale bar are dark ink (the legend shows them so). */
const MAP_INK = new Color(0.3, 0.18, 0.08)
const C = {
  wall: col(MARK_RGB.villageWall), stranded: col(MARK_RGB.stranded),
  outBase: col(MARK_RGB.outcropBase), lamp: col(MARK_RGB.lighthouseLamp), find: col(MARK_RGB.find), statue: col(MARK_RGB.statue), baseTower: col(MARK_RGB.pirateBaseTower), baseFlag: col(MARK_RGB.pirateBaseFlag), baseRuin: col(MARK_RGB.pirateBaseRuin),
  flag: col(MARK_RGB.forestFlag), passenger: col(MARK_RGB.trainPassenger), cargo: col(MARK_RGB.trainCargo), railDot: col(MARK_RGB.railDot, 0.7),
  ship: col(MARK_RGB.ship), waypoint: col(MARK_RGB.waypoint), race: col(MARK_RGB.raceCourse), raceFaint: col(MARK_RGB.raceCourse, 0.5), raceEdge: new Color(0.16, 0.1, 0.04, 0.85), raceEdgeFaint: new Color(0.16, 0.1, 0.04, 0.35), raceFill: new Color(0.16, 0.1, 0.04, 1), route: new Color(1, 1, 1, 0.7), warn: new Color(MARK_RGB.pirate[0], MARK_RGB.pirate[1], MARK_RGB.pirate[2], 0.34), warnMark: col(MARK_RGB.pirate), edge: new Color(1, 1, 1, 0.55), clear: new Color(0, 0, 0, 0),
}
const R = (x: number, y: number, w: number, h: number, c: Color, k: number, cx: number, cy: number, ang = 0): void => { drawRect(vec2(cx + x * k, cy + y * k), vec2(w * k, h * k), c, ang, false, true) }
const E = (x: number, y: number, d: number, c: Color, k: number, cx: number, cy: number): void => { drawEllipse(vec2(cx + x * k, cy + y * k), vec2(d * k, d * k), c, 0, 0, undefined, false, true) }

/** A discovered village: the Kenney house icon (Q433; `icon` px, already including its size class), white with a dark outline, centred at (sx, sy). */
export function drawVillageIcon(sx: number, sy: number, icon: number, k = 1): void {
  drawIcon('house', sx, sy, (icon + 6) * k, C.wall, { outline: '#000' })
}
/** One of a village's people is on the ship: the Kenney pawn icon (Q433), orange with a white outline, centred at (px, py) (the map puts it beside the house). */
export function drawAboardMark(px: number, py: number, k = 1): void {
  drawIcon('person', px, py, 20 * k, C.stranded, { outline: '#fff' })
}
/** A stranded sailor: an orange dot with a white outline. */
export function drawStrandedMark(sx: number, sy: number, k = 1): void { E(0, 0, 20, WHITE, k, sx, sy); E(0, 0, 13, C.stranded, k, sx, sy) }
/** A rock village: the Kenney castle-wall icon (Q433), terracotta with a dark outline. */
export function drawOutcropMark(sx: number, sy: number, k = 1): void {
  drawIcon('castle', sx, sy, 28 * k, C.outBase, { outline: '#000' })
}
/** A houseboat village (Q238): the minimap's two little hulls with roofs (src/ui/minimap.ts `marinaMark`), drawn larger. */
export function drawMarinaMark(sx: number, sy: number, k = 1): void { marinaMark(mainContext, sx, sy, 1.75 * k) }
/** A lighthouse: the Kenney tower icon (Q433), lamp yellow with a dark outline. */
export function drawLighthouseMark(sx: number, sy: number, k = 1): void {
  drawIcon('tower', sx, sy, 28 * k, C.lamp, { outline: '#000' })
}
/** A forest post: the Kenney pennant icon (Q433), green with a dark outline. */
export function drawForestPostMark(sx: number, sy: number, k = 1): void {
  drawIcon('pennant', sx + 2 * k, sy, 28 * k, C.flag, { outline: '#000' })
}
/** A train: a small rectangle along its heading `ang` (radians), the passenger one pale, the cargo one dark. */
export function drawTrainMark(sx: number, sy: number, ang: number, kind: 'passenger' | 'cargo', k = 1): void {
  R(0, 0, 26, 12, BLACK, k, sx, sy, ang); R(0, 0, 21, 8, kind === 'passenger' ? C.passenger : C.cargo, k, sx, sy, ang)
}
/** One dot of a train's broadcast schedule. */
export function drawRailDot(sx: number, sy: number, k = 1): void { E(0, 0, 6, C.railDot, k, sx, sy) }
/** The ship: the Kenney arrow icon (Q433) along its heading (forward = (-sin, -cos) in x, z; z grows down the screen, so that is the screen direction too). */
export function drawShipArrow(shx: number, shy: number, heading: number, k = 1): void {
  drawIcon('arrow', shx, shy, 28 * k, C.ship, { angle: angleTo(-Math.sin(heading), -Math.cos(heading)), outline: '#000' })
}
/** The waypoint: the Kenney flag icon (Q433), cyan; (wx, wy) is the foot of its pole (the pole is at the icon's left). */
export function drawWaypointMark(wx: number, wy: number, k = 1): void {
  drawIcon('flag', wx + 9 * k, wy - 15 * k, 32 * k, C.waypoint, { outline: '#000' })
}
/** The map cursor: the Kenney crosshair icon (Q433), white with a dark outline. */
export function drawCursorMark(cx: number, cy: number, k = 1): void {
  drawIcon('crosshair', cx, cy, 64 * k, WHITE, { outline: '#000' })
}
/** A piece of a trade route: a dash from (x0, y0) to (x1, y1) (screen px). */
export function drawRouteSample(x0: number, y0: number, x1: number, y1: number, k = 1): void { drawLine(vec2(x0, y0), vec2(x1, y1), 2 * k, C.route, vec2(), 0, false, true) }
/** Q239 slice 2: a piece of your race's course line (screen px): gold with a dark edge so it reads on the parchment; `faint` = a leg already sailed. */
export function drawRaceDash(x0: number, y0: number, x1: number, y1: number, faint = false, k = 1): void {
  drawLine(vec2(x0, y0), vec2(x1, y1), 5.5 * k, faint ? C.raceEdgeFaint : C.raceEdge, vec2(), 0, false, true)
  drawLine(vec2(x0, y0), vec2(x1, y1), 3 * k, faint ? C.raceFaint : C.race, vec2(), 0, false, true)
}
/** Q239 slice 2: a gate of your course: a small gold dot (the finish a chequered-looking square, a passed one faint), the NEXT one a big ring. */
export function drawRaceGate(x: number, y: number, kind: 'start' | 'mark' | 'finish', next: boolean, done = false, k = 1): void {
  const c = done ? C.raceFaint : C.race
  if (next) { E(0, 0, 26, BLACK, k, x, y); E(0, 0, 21, c, k, x, y); E(0, 0, 11, BLACK, k, x, y); E(0, 0, 7, C.raceFill, k, x, y); return }
  if (kind === 'finish') { R(0, 0, 14, 14, BLACK, k, x, y, Math.PI / 4); R(0, 0, 10, 10, c, k, x, y, Math.PI / 4); return }
  E(0, 0, 14, BLACK, k, x, y); E(0, 0, 10, c, k, x, y)
}
/** North: the Kenney compass-arrow icon with its N (Q433). `withN` is kept for the callers: the N is part of the icon either way. */
export function drawNorthArrow(x: number, y: number, k = 1, _withN = true): void {
  drawIcon('north', x, y - 8 * k, 44 * k, WHITE, { outline: '#000' })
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
export function drawAnimalMark(sx: number, sy: number, kind: 'herd' | 'cat' | 'housecat', k = 1): void { mini(sx, sy, k, (c) => animalDot(c, 0, 0, kind)) }
/** A trade ship: the orange arrow along its heading (north up: forward = (-sin, -cos)). */
export function drawTraderMark(sx: number, sy: number, heading: number, k = 1): void { mini(sx, sy, k, (c) => tradeArrow(c, 0, 0, -Math.sin(heading), -Math.cos(heading), 5.5, rgbHex(MARK_RGB.trader))) }
/** A pirate ship in sight: a red arrow along its heading, `alpha` 0..1 (it fades out after it is lost from sight). */
export function drawPirateMark(sx: number, sy: number, heading: number, alpha = 1, k = 1): void { mini(sx, sy, k, (c) => { c.globalAlpha = Math.max(0, Math.min(1, alpha)); tradeArrow(c, 0, 0, -Math.sin(heading), -Math.cos(heading), 6, rgbHex(MARK_RGB.pirate)) }) }
/** A route where pirates were seen (the world map): a wide translucent red band under the dashes, and a red triangle with an exclamation mark where it is drawn once (the legend's sample). */
export function drawWarnBand(x0: number, y0: number, x1: number, y1: number, k = 1): void { drawLine(vec2(x0, y0), vec2(x1, y1), 9 * k, C.warn, vec2(), 0, false, true) }
export function drawWarnMark(sx: number, sy: number, k = 1): void { drawIcon('warning', sx, sy, 24 * k, C.warnMark, { outline: '#000' }) } // (Q433: the Kenney warning icon)
/** A find in the sand, once seen (Q440): the Kenney diamond icon in gold with a dark outline. */
export function drawFindMark(sx: number, sy: number, k = 1): void { drawIcon('gem', sx, sy, 22 * k, C.find, { outline: '#000' }) }
/** Edith's place (Q715), once Harold has told her story: the Kenney chess queen icon (Q724: her own, not the stranded traveller's pawn) in pale stone with a dark outline. */
export function drawStatueMark(sx: number, sy: number, k = 1): void { drawIcon('statue', sx, sy, 22 * k, C.statue, { outline: '#000' }) }
/** Q772 S1: the pirate base, once seen: the Kenney tower icon in dark stone with a red pennant on its top and a dark outline; once the base is destroyed, the Kenney castle-wall icon in grey (its ruin). */
export function drawPirateBaseMark(sx: number, sy: number, down = false, k = 1): void {
  if (down) { drawIcon('castle', sx, sy, 28 * k, C.baseRuin, { outline: '#000' }); return }
  drawIcon('tower', sx, sy + 1 * k, 30 * k, C.baseTower, { outline: '#000' })
  drawIcon('pennant', sx + 7 * k, sy - 12 * k, 17 * k, C.baseFlag, { outline: '#000' })
}
/** A dust storm. Q741: with `sev` (0 Squall .. 3 Fury) one blob in that storm's colour (the compass strip uses a middle tone); without it the legend sample, two overlapping blobs, a light Squall and a deep-brown Fury (a stronger storm is drawn darker and less see-through). No heading arrow. */
export function drawStormSymbol(sx: number, sy: number, k = 1, sev?: number): void {
  mini(sx, sy, k, (c) => {
    for (const [x, v] of sev === undefined ? ([[-4, 0], [4, 3]] as const) : ([[0, sev]] as const)) {
      const look = stormMarkStyle(v)
      c.beginPath(); c.ellipse(x, 0, 7, 6, 0, 0, Math.PI * 2)
      c.fillStyle = look.fill; c.fill()
      c.setLineDash([3, 2]); c.lineWidth = 2; c.strokeStyle = look.edge; c.stroke(); c.setLineDash([])
    }
  })
}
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
    case 'ship': drawShipArrow(x, y, -Math.PI / 2, k); break // the arrow points right (forward = (-sin, -cos): heading -pi/2 is +x on the screen)
    case 'village': drawVillageIcon(x, y, 20, k); break
    case 'villageCount': drawTextScreen('1/2', vec2(x, y), 18 * k * 1.15, WHITE, 3, BLACK, 'center'); break
    case 'aboard': drawAboardMark(x, y - 2 * k, k); break
    case 'stranded': drawStrandedMark(x, y, k); break
    case 'route': drawRouteSample(x - 14 * k, y, x - 3 * k, y, k); drawRouteSample(x + 3 * k, y, x + 14 * k, y, k); break
    case 'trader': drawTraderMark(x, y, -Math.PI / 2, k); break
    case 'pirate': drawPirateMark(x, y, -Math.PI / 2, 1, k); break
    case 'pirateRoute': drawWarnBand(x - 14 * k, y, x + 14 * k, y, k); drawRouteSample(x - 14 * k, y, x - 3 * k, y, k); drawRouteSample(x + 3 * k, y, x + 14 * k, y, k); drawWarnMark(x, y - 1 * k, k * 0.8); break
    case 'storm': drawStormSymbol(x, y, k); break
    case 'find': drawFindMark(x, y, k); break
    case 'statue': drawStatueMark(x, y, k); break
    case 'pirateBase': drawPirateBaseMark(x, y + 2 * k, false, k); break
    case 'trainPassenger': drawTrainMark(x, y, 0, 'passenger', k); break
    case 'trainCargo': drawTrainMark(x, y, 0, 'cargo', k); break
    case 'railPlan': drawRect(vec2(x, y), vec2(40 * k, 18 * k), PALE, 0, false, true); for (const dx of [-12, 0, 12]) drawRailDot(x + dx * k, y, k); break
    case 'outcrop': drawOutcropMark(x, y, k); break
    case 'lighthouse': drawLighthouseMark(x, y + 2 * k, k); break
    case 'forestPost': drawForestPostMark(x, y + 2 * k, k); break
    case 'herd': drawAnimalMark(x, y, 'herd', k); break
    case 'cat': drawAnimalMark(x, y, 'cat', k); break
    case 'housecat': drawAnimalMark(x, y, 'housecat', k); break
    case 'ghost': drawGhostMark(x, y, now, 1, k); break
    case 'waypoint': drawWaypointMark(x, y + 12 * k, k); break
    case 'cursor': drawCursorMark(x, y, k * 0.45); break // (Pavel 2026-11-20: the cursor and North overlapped their neighbours: each symbol fits its row, about 1.26 x the text size)
    case 'wind': mini(x, y, k, (c) => windArrow(c, 0, 0, 1, 0, 6)); break
    case 'north': drawNorthArrow(x, y + 8 * k * 0.65, k * 0.65, false); break // (centred in its row: the arrow is drawn 8 k above its point)
    case 'scale': drawLine(vec2(x - 14 * k, y), vec2(x + 14 * k, y), 5 * k, MAP_INK, vec2(), 0, false, true); break
    case 'marina': drawMarinaMark(x, y, k); break
    case 'raceCourse': drawRaceDash(x - 14 * k, y, x - 3 * k, y, false, k); drawRaceDash(x + 3 * k, y, x + 14 * k, y, false, k); drawRaceGate(x, y, 'mark', false, false, k * 0.8); break
    default: { const never: never = kind; void never }
  }
}
