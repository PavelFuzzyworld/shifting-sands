// The minimap (Q212): a round disc with the player's ship at the centre, heading up (or north up). Drawn with plain canvas 2D on LittleJS's mainContext.
// CHEAP on purpose (it runs on phones): no ground-height calls. The ground comes from the world map's cached cell colours (src/sim/mapView.ts cellColors) and the fog from the
// explored bits, each turned into a small canvas (one pixel per cell) only when it changes. A north-up SNAPSHOT canvas (ground + fog smoothed up to the disc's scale, the world's edge, the
// dotted trade routes) is redrawn at most TUNING.minimap.refreshHz times a second and only when something changed (needsSnapshot, src/sim/minimapView.ts).
// Every frame is then: clip to the disc, rotate, ONE drawImage offset by how far the ship moved since the snapshot, then the rim, the upright village houses, N, the arrows and the label.
import { Color, drawTextScreen, mainContext, vec2 } from 'littlejsengine'
import { FOG_RGB as FOG_UNIT, cellColors } from '../sim/mapView.ts'
import { MARK_RGB, rgbHex } from '../sim/mapLegend.ts'
import type { Explored } from '../sim/explored.ts'
import { ghostMarkStrength, insideDisc, needsSnapshot, positionLines, rangeOf, rimPoint, rotationOf, worldToMini, type MinimapMode, type MinimapRect, type SnapshotKey } from '../sim/minimapView.ts'
import { TUNING } from '../sim/tuning.ts'
import { miniIconGrow, type SizeClass } from '../sim/villageSpec.ts'
import type { MapRoute } from './map.ts'

export interface MiniPoint { x: number; z: number; heading: number }
/** The parts that only change when a village is found (asked for only when a snapshot is redrawn). */
export interface MiniData { villages: readonly { cx: number; cz: number; size?: SizeClass }[]; routes: readonly MapRoute[] }
// NOTE: keep every field of MinimapArgs (and MapArgs in map.ts) on its own line: test/mapLegend.test.ts reads the field names from the source text and checks each against MINIMAP_ARG_KINDS (src/sim/mapLegend.ts).
export interface MinimapArgs {
  rect: MinimapRect
  /** Never 'off' (the caller skips the call). */
  mode: Exclude<MinimapMode, 'off'>
  northUp: boolean
  seed: number
  dunesOnly: boolean
  explored: Explored
  /** Bumped by the game whenever new cells were revealed. */
  fogVersion: number
  /** Number of villages found (a change redraws the snapshot). */
  found: number
  ship: MiniPoint
  /** Seconds (any clock that runs in real time). */
  now: number
  data: () => MiniData
  /** Trade ships whose route is known (both villages found). */
  traders: readonly MiniPoint[]
  /** Pirate ships in sight (Q376 slice 2: hunted by sight, not radar), or lost from sight a few seconds ago (`alpha` fades): red arrows. */
  pirates?: readonly { x: number; z: number; heading: number; alpha: number }[]
  /** The world wind (m/s vector) when wind is on, else undefined. */
  wind?: { dx: number; dz: number }
  /** The ghost ship (Q267) while it haunts the night: an eerie white glow, and at the rim a pointer when it is beyond the range (so it can be found). */
  ghost?: { x: number; z: number; alpha: number }
  /** Stranded sailors waiting to be picked up: an orange dot with a white outline, only inside the disc (no rim pointer). */
  stranded?: readonly { x: number; z: number }[]
  /** The found villages one of whose lost travellers is aboard the player's ship (Q280): a small person mark beside the house. */
  homeBound?: readonly { cx: number; cz: number }[]
  /** The explored rock villages (Q286 slice C): a small terracotta stepped mark, only inside the disc. */
  outcrops?: readonly { x: number; z: number }[]
  /** The explored lighthouses (Q268): a small pale tower with a yellow lamp and rays, only inside the disc. */
  lighthouses?: readonly { x: number; z: number }[]
  /** The Ridge Line's explored pieces and termini (Q260): a dark brown line, small dark squares at the stations, only inside the disc. */
  rail?: { dots: readonly (readonly [number, number])[] }
  /** The trains whose fog cell is explored (Q260): a small dark rectangle along the line (the express a little lighter), only inside the disc. */
  trains?: readonly { x: number; z: number; dx: number; dz: number; kind: 'passenger' | 'cargo' }[]
  /** The waypoint (2026-11-14): a cyan diamond with a pole inside the disc; beyond the range a small cyan arrow on the rim pointing at it. */
  waypoint?: { x: number; z: number } | null
  /** The explored forest posts (Q289 slice C): a small green flag, only inside the disc. */
  forestPosts?: readonly { x: number; z: number }[]
  /** The herds (light brown dots) and big cat groups (orange-red dots) whose fog cell has been explored (Q261), only inside the disc; they move; the world map draws the same marks (2026-11-15). */
  animals?: readonly { kind: 'herd' | 'cat'; x: number; z: number }[]
}

const FOG_RGB = [Math.round(FOG_UNIT[0] * 255), Math.round(FOG_UNIT[1] * 255), Math.round(FOG_UNIT[2] * 255)] as const
const canvas = (): HTMLCanvasElement => document.createElement('canvas')
let groundCv: HTMLCanvasElement | undefined, groundFor: unknown
let fogCv: HTMLCanvasElement | undefined, fogFor: Explored | undefined, fogBuilt = -1
let snapCv: HTMLCanvasElement | undefined, snapKey: SnapshotKey | undefined, snapR = 0, snapPr = 0

/** One pixel per cell, the cell's ground colour (rebuilt only when cellColors made a new grid). */
function groundCanvas(cc: ReturnType<typeof cellColors>): HTMLCanvasElement {
  if (groundCv && groundFor === cc) return groundCv
  groundCv ??= canvas()
  groundCv.width = groundCv.height = cc.n
  const ctx = groundCv.getContext('2d')!, img = ctx.createImageData(cc.n, cc.n)
  for (let i = 0; i < cc.n * cc.n; i++) {
    img.data[i * 4] = cc.rgb[i * 3]! * 255; img.data[i * 4 + 1] = cc.rgb[i * 3 + 1]! * 255; img.data[i * 4 + 2] = cc.rgb[i * 3 + 2]! * 255; img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  groundFor = cc
  return groundCv
}
/** One pixel per cell: opaque fog where unexplored, clear where explored (rebuilt when the game's fog version changes). */
function fogCanvas(ex: Explored, version: number): HTMLCanvasElement {
  if (fogCv && fogFor === ex && fogBuilt === version) return fogCv
  fogCv ??= canvas()
  fogCv.width = fogCv.height = ex.n
  const ctx = fogCv.getContext('2d')!, img = ctx.createImageData(ex.n, ex.n)
  for (let i = 0; i < ex.n * ex.n; i++) {
    img.data[i * 4] = FOG_RGB[0]; img.data[i * 4 + 1] = FOG_RGB[1]; img.data[i * 4 + 2] = FOG_RGB[2]; img.data[i * 4 + 3] = ex.bits[i] ? 0 : 255
  }
  ctx.putImageData(img, 0, 0)
  fogFor = ex; fogBuilt = version
  return fogCv
}

// The mark colours as CSS strings, built once (the same MARK_RGB the world map draws with; Q299).
const CSS = {
  roof: rgbHex(MARK_RGB.villageRoof), wall: rgbHex(MARK_RGB.villageWall), railDot: rgbHex(MARK_RGB.railDot, 0.7), passenger: rgbHex(MARK_RGB.trainPassenger), cargo: rgbHex(MARK_RGB.trainCargo),
  trader: rgbHex(MARK_RGB.trader), pirate: rgbHex(MARK_RGB.pirate), ship: rgbHex(MARK_RGB.ship), wind: rgbHex(MARK_RGB.wind), waypoint: rgbHex(MARK_RGB.waypoint), stranded: rgbHex(MARK_RGB.stranded),
  outBase: rgbHex(MARK_RGB.outcropBase), outTop: rgbHex(MARK_RGB.outcropTop), tower: rgbHex(MARK_RGB.lighthouseTower), lamp: rgbHex(MARK_RGB.lighthouseLamp),
  pole: rgbHex(MARK_RGB.forestPole), flag: rgbHex(MARK_RGB.forestFlag), herd: rgbHex(MARK_RGB.herd), cat: rgbHex(MARK_RGB.cat),
}
const arrow = (ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, dirY: number, len: number, fill: string): void => {
  const nx = -dirY, ny = dirX
  ctx.beginPath()
  ctx.moveTo(x + dirX * len, y + dirY * len)
  ctx.lineTo(x - dirX * len * 0.7 + nx * len * 0.6, y - dirY * len * 0.7 + ny * len * 0.6)
  ctx.lineTo(x - dirX * len * 0.3, y - dirY * len * 0.3)
  ctx.lineTo(x - dirX * len * 0.7 - nx * len * 0.6, y - dirY * len * 0.7 - ny * len * 0.6)
  ctx.closePath()
  ctx.fillStyle = fill; ctx.fill()
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.stroke()
}

let villages: readonly { cx: number; cz: number; size?: SizeClass }[] = [] // from the last snapshot (a found village redraws it)

/** A little house (white walls, red roof, no name) centred at (x, y) screen px: always upright, whatever way the map is turned (Pavel, 2026-11-13). */
const house = (ctx: CanvasRenderingContext2D, x: number, y: number, grow = 0): void => {
  ctx.save()
  ctx.translate(x, y + 2)
  const k = 1 + grow / 9 // (a city's house is a third bigger: Q300)
  ctx.scale(k, k)
  ctx.fillStyle = CSS.wall; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5
  ctx.fillRect(-4.5, -2, 9, 7); ctx.strokeRect(-4.5, -2, 9, 7)
  ctx.beginPath(); ctx.moveTo(-6, -2); ctx.lineTo(0, -8); ctx.lineTo(6, -2); ctx.closePath()
  ctx.fillStyle = CSS.roof; ctx.fill(); ctx.stroke()
  ctx.restore()
}

/** Redraws the north-up snapshot centred on the ship: `side` css px square, `pr` backing pixels per css px, `s` px per metre. */
function drawSnapshot(a: MinimapArgs, side: number, pr: number, range: number): void {
  snapCv ??= canvas()
  const px = Math.round(side * pr)
  if (snapCv.width !== px || snapCv.height !== px) { snapCv.width = px; snapCv.height = px }
  const ctx = snapCv.getContext('2d')!, s = a.rect.r / range, ex = a.explored, half = ex.size / 2
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = `rgb(${FOG_RGB[0]},${FOG_RGB[1]},${FOG_RGB[2]})`
  ctx.fillRect(0, 0, snapCv.width, snapCv.height)
  ctx.setTransform(pr * s, 0, 0, pr * s, pr * (side / 2 - a.ship.x * s), pr * (side / 2 - a.ship.z * s)) // world metres -> snapshot pixels
  ctx.imageSmoothingEnabled = true
  const ext = ex.n * ex.cell
  ctx.drawImage(groundCanvas(cellColors(a.seed, a.dunesOnly, ex.size, ex.cell)), -half, -half, ext, ext)
  ctx.drawImage(fogCanvas(ex, a.fogVersion), -half, -half, ext, ext) // the fog's soft edge comes from the smoothing
  ctx.lineWidth = 2 / s; ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.strokeRect(-half, -half, ex.size, ex.size)
  const reach = range * 1.6, near = (x: number, z: number): boolean => Math.abs(x - a.ship.x) < reach && Math.abs(z - a.ship.z) < reach
  const d = a.data()
  ctx.lineWidth = 1.6 / s; ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.beginPath()
  for (const r of d.routes) for (const [ax, az, bx, bz] of r.dashes) if (near(ax, az) || near(bx, bz)) { ctx.moveTo(ax, az); ctx.lineTo(bx, bz) }
  ctx.stroke()
  villages = d.villages // the houses are drawn every frame, upright (house())
}

export function drawMinimap(a: MinimapArgs): void {
  const { cx, cy, r } = a.rect, range = rangeOf(a.mode)
  const side = Math.ceil(2 * r * 1.6), pr = Math.min(2, window.devicePixelRatio || 1), s = r / range
  const cur: SnapshotKey = { range, fog: a.fogVersion, found: a.found, x: a.ship.x, z: a.ship.z, t: a.now }
  if (!snapKey || snapR !== r || snapPr !== pr || needsSnapshot(snapKey, cur)) {
    drawSnapshot(a, side, pr, range)
    snapKey = cur; snapR = r; snapPr = pr
  }
  const theta = rotationOf(a.ship.heading, a.northUp), ctx = mainContext
  ctx.save()
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip()
  ctx.globalAlpha = TUNING.minimap.opacity
  ctx.translate(cx, cy); ctx.rotate(theta)
  ctx.drawImage(snapCv!, -side / 2 + (snapKey.x - a.ship.x) * s, -side / 2 + (snapKey.z - a.ship.z) * s, side, side)
  ctx.restore()
  // Rim: a dark outline and the white ring.
  ctx.save()
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke()
  ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke()
  for (const v of villages) { // upright houses on the turned map (not shown beyond the disc)
    const [mx, my] = worldToMini(v.cx, v.cz, a.ship.x, a.ship.z, theta, r, range)
    if (Math.hypot(mx, my) < r - 8) house(ctx, cx + mx, cy + my, miniIconGrow(v.size))
  }
  for (const v of a.homeBound ?? []) { // a traveller of theirs is aboard (Q280)
    const [mx, my] = worldToMini(v.cx, v.cz, a.ship.x, a.ship.z, theta, r, range)
    if (Math.hypot(mx, my) < r - 8) aboardMiniMark(ctx, cx + mx + 9, cy + my - 5)
  }
  if (a.rail?.dots.length || a.trains?.length) { // the explored trains' broadcast schedules (Q260) as faint dots, and the trains
    ctx.fillStyle = CSS.railDot
    for (const [x, z] of a.rail?.dots ?? []) {
      const [mx, my] = worldToMini(x, z, a.ship.x, a.ship.z, theta, r, range)
      if (!insideDisc(mx, my, r)) continue
      ctx.beginPath(); ctx.arc(cx + mx, cy + my, 1.4, 0, Math.PI * 2); ctx.fill()
    }
    for (const t of a.trains ?? []) {
      const [mx, my] = worldToMini(t.x, t.z, a.ship.x, a.ship.z, theta, r, range), [qx, qy] = worldToMini(t.x + t.dx * 8, t.z + t.dz * 8, a.ship.x, a.ship.z, theta, r, range)
      if (!insideDisc(mx, my, r)) continue
      ctx.save(); ctx.translate(cx + mx, cy + my); ctx.rotate(Math.atan2(qy - my, qx - mx))
      ctx.fillStyle = t.kind === 'passenger' ? CSS.passenger : CSS.cargo; ctx.strokeStyle = '#1a120a'; ctx.lineWidth = 1
      ctx.fillRect(-5, -2, 10, 4); ctx.strokeRect(-5, -2, 10, 4)
      ctx.restore()
    }
  }
  // Trade ships (known routes) in range, then the player's arrow fixed at the centre.
  for (const t of a.traders) {
    const [mx, my] = worldToMini(t.x, t.z, a.ship.x, a.ship.z, theta, r, range)
    if (Math.hypot(mx, my) > r - 5) continue
    arrow(ctx, cx + mx, cy + my, Math.sin(theta - t.heading), -Math.cos(theta - t.heading), 5.5, CSS.trader)
  }
  for (const t of a.pirates ?? []) {
    const [mx, my] = worldToMini(t.x, t.z, a.ship.x, a.ship.z, theta, r, range)
    if (Math.hypot(mx, my) > r - 5) continue
    ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, t.alpha)); arrow(ctx, cx + mx, cy + my, Math.sin(theta - t.heading), -Math.cos(theta - t.heading), 6, CSS.pirate); ctx.restore()
  }
  for (const p of a.stranded ?? []) {
    const [mx, my] = worldToMini(p.x, p.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) strandedDot(ctx, cx + mx, cy + my)
  }
  for (const p of a.outcrops ?? []) {
    const [mx, my] = worldToMini(p.x, p.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) outcropMark(ctx, cx + mx, cy + my)
  }
  for (const p of a.lighthouses ?? []) {
    const [mx, my] = worldToMini(p.x, p.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) lighthouseMark(ctx, cx + mx, cy + my)
  }
  for (const p of a.forestPosts ?? []) {
    const [mx, my] = worldToMini(p.x, p.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) forestPostMark(ctx, cx + mx, cy + my)
  }
  for (const p of a.animals ?? []) {
    const [mx, my] = worldToMini(p.x, p.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) animalDot(ctx, cx + mx, cy + my, p.kind)
  }
  if (a.waypoint) waypointMark(ctx, cx, cy, r, worldToMini(a.waypoint.x, a.waypoint.z, a.ship.x, a.ship.z, theta, r, range))
  const gk = a.ghost ? ghostMarkStrength(a.ghost.alpha) : 0 // the mark fades with the ghost (and is gone while it is invisible)
  if (a.ghost && gk > 0) ghostMark(ctx, cx, cy, r, worldToMini(a.ghost.x, a.ghost.z, a.ship.x, a.ship.z, theta, r, range), a.now, gk)
  arrow(ctx, cx, cy, Math.sin(theta - a.ship.heading), -Math.cos(theta - a.ship.heading), 8, CSS.ship)
  // Wind (only when it is on): a small blue arrow inside the rim at the bottom left, pointing the way the wind blows.
  if (a.wind) {
    const m = Math.hypot(a.wind.dx, a.wind.dz)
    if (m > 0.01) {
      const wx = a.wind.dx / m, wz = a.wind.dz / m, c = Math.cos(theta), n = Math.sin(theta)
      arrow(ctx, cx - r * 0.62, cy + r * 0.62, wx * c - wz * n, wx * n + wz * c, 6, CSS.wind)
    }
  }
  // N on the rim.
  const [nx, ny] = rimPoint(cx, cy, r, theta)
  ctx.beginPath(); ctx.arc(nx, ny, 9, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(10,12,18,0.8)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke()
  ctx.restore()
  drawTextScreen('N', vec2(nx, ny), 13, new Color(1, 1, 1), 0, new Color(0, 0, 0), 'center')
  drawTextScreen(`${range} m   seed ${a.seed}`, vec2(cx, cy + r - 13), 13, new Color(1, 1, 1, 0.9), 3, new Color(0, 0, 0), 'center')
  drawPosition(a.rect, a.ship.x, a.ship.z, a.seed, true)
}

/** Q275: where the ship is, at the bottom edge of the disc, above the range label (which carries the seed). With the minimap off (`withDisc` false) the same two lines sit at the same place without the disc, so a screenshot always carries the location. */
export function drawPosition({ cx, cy, r }: MinimapRect, x: number, z: number, seed: number, withDisc: boolean): void {
  const [pos, sd] = positionLines(x, z, seed), white = new Color(1, 1, 1, 0.95), black = new Color(0, 0, 0)
  drawTextScreen(pos, vec2(cx, cy + r - 29), 13, white, 3, black, 'center')
  if (!withDisc) drawTextScreen(sd, vec2(cx, cy + r - 13), 13, white, 3, black, 'center')
}

/** The waypoint's mark: a cyan diamond on a pole inside the disc; beyond it a small cyan arrow on the rim in the waypoint's direction. */
export function waypointMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, [mx, my]: readonly [number, number]): void {
  const d = Math.hypot(mx, my)
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#06201a'; ctx.fillStyle = CSS.waypoint
  if (d <= r - 8) {
    const x = cx + mx, y = cy + my
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 9); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(x, y - 15); ctx.lineTo(x + 5, y - 9.5); ctx.lineTo(x, y - 4); ctx.lineTo(x - 5, y - 9.5); ctx.closePath(); ctx.fill(); ctx.stroke()
    return
  }
  const ux = mx / d, uy = my / d, bx = cx + ux * (r - 9), by = cy + uy * (r - 9), nx = -uy, ny = ux // the arrow's tip points outward, along the direction
  ctx.beginPath(); ctx.moveTo(bx + ux * 7, by + uy * 7); ctx.lineTo(bx - ux * 3 + nx * 6, by - uy * 3 + ny * 6); ctx.lineTo(bx - ux * 3 - nx * 6, by - uy * 3 - ny * 6); ctx.closePath(); ctx.fill(); ctx.stroke()
}

/** The ghost ship's mark: a pulsing white glow with a pale core; beyond the disc the same mark sits on the rim in the ghost's direction (dimmer and smaller), so you can steer toward it. */
function ghostMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, [mx, my]: readonly [number, number], now: number, strength: number): void {
  const d = Math.hypot(mx, my), inside = d <= r - 8, k = inside ? 1 : (r - 8) / Math.max(d, 1e-6)
  const x = cx + mx * k, y = cy + my * k, pulse = 0.75 + 0.25 * Math.sin(now * 3.1), size = (inside ? 19 : 15) * (0.9 + 0.2 * pulse) * (0.5 + 0.5 * strength), a = (inside ? 1 : 0.7) * pulse * strength
  const g = ctx.createRadialGradient(x, y, 0, x, y, size)
  g.addColorStop(0, `rgba(255,255,255,${0.95 * a})`)
  g.addColorStop(0.3, `rgba(225,235,255,${0.65 * a})`)
  g.addColorStop(1, 'rgba(200,215,255,0)')
  ctx.fillStyle = g
  ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill()
}

/** A rock village (Q286 slice C): a little two-tier terracotta block with a dark outline. */
export function outcropMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#2a1a14'; ctx.fillStyle = CSS.outBase
  ctx.beginPath(); ctx.rect(x - 6, y - 2, 12, 6); ctx.fill(); ctx.stroke()
  ctx.fillStyle = CSS.outTop
  ctx.beginPath(); ctx.rect(x - 3.5, y - 6, 7, 4); ctx.fill(); ctx.stroke()
}

/** A herd (light brown) or a big cat group (orange-red) as a small dot with a dark outline (Q261). */
export function animalDot(ctx: CanvasRenderingContext2D, x: number, y: number, kind: 'herd' | 'cat'): void {
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2)
  ctx.fillStyle = kind === 'herd' ? CSS.herd : CSS.cat; ctx.fill()
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(30,20,10,0.8)'; ctx.stroke()
}
/** A lighthouse (Q268): a little pale tapering tower with a dark outline, a yellow lamp on top and two short rays. */
export function lighthouseMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#2a2418'; ctx.fillStyle = CSS.tower
  ctx.beginPath(); ctx.moveTo(x - 4, y + 6); ctx.lineTo(x - 2.2, y - 3); ctx.lineTo(x + 2.2, y - 3); ctx.lineTo(x + 4, y + 6); ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.fillStyle = CSS.lamp
  ctx.beginPath(); ctx.arc(x, y - 5.5, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  ctx.strokeStyle = CSS.lamp; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.moveTo(x - 5, y - 5.5); ctx.lineTo(x - 8, y - 5.5); ctx.moveTo(x + 5, y - 5.5); ctx.lineTo(x + 8, y - 5.5); ctx.stroke()
}

/** A forest post (Q289 slice C): a little pennant on a pole, light green with a dark outline. */
export function forestPostMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#0f2a12'; ctx.fillStyle = CSS.flag
  ctx.beginPath(); ctx.moveTo(x - 1, y + 6); ctx.lineTo(x - 1, y - 7); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(x - 1, y - 7); ctx.lineTo(x + 7, y - 4); ctx.lineTo(x - 1, y - 1); ctx.closePath(); ctx.fill(); ctx.stroke()
}

/** A stranded sailor: an orange dot with a white outline (distinct from the orange trade arrows). */
export function strandedDot(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2)
  ctx.fillStyle = CSS.stranded; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke()
}

/** A traveller of a found village is aboard (Q280): a small orange person (body and head, white outline), as on the world map. */
export function aboardMiniMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = CSS.stranded; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.rect(x - 2.5, y - 1, 5, 6); ctx.fill(); ctx.stroke()
  ctx.beginPath(); ctx.arc(x, y - 4, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
}

// The legend draws the very same marks (src/ui/mapSymbols.ts).
export { arrow as tradeArrow }
/** The wind arrow of the minimap (blue), pointing along (dirX, dirY). */
export const windArrow = (ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, dirY: number, len: number): void => arrow(ctx, x, y, dirX, dirY, len, CSS.wind)
/** The ghost ship's glow at (x, y), inside the disc (`strength` 0..1, 1 = the legend's full glow; the world map passes ghostMarkStrength). */
export const ghostGlow = (ctx: CanvasRenderingContext2D, x: number, y: number, now: number, strength = 1): void => ghostMark(ctx, x, y, 1000, [0, 0], now, strength)
