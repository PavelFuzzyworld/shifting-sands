// The minimap (Q212): a round disc with the player's ship at the centre, heading up (or north up). Drawn with plain canvas 2D on LittleJS's mainContext.
// CHEAP on purpose (it runs on phones): no ground-height calls. The ground comes from the world map's cached cell colours (src/sim/mapView.ts cellColors) and the fog from the
// explored bits, each turned into a small canvas (one pixel per cell) only when it changes. A north-up SNAPSHOT canvas (ground + fog smoothed up to the disc's scale, the
// dotted trade routes) is redrawn at most TUNING.minimap.refreshHz times a second and only when something changed (needsSnapshot, src/sim/minimapView.ts).
// Every frame is then: clip to the disc, rotate, ONE drawImage offset by how far the ship moved since the snapshot, then the rim, the upright village houses, N, the arrows and the label.
import { Color, drawTextScreen, mainCanvasSize, mainContext, vec2 } from 'littlejsengine'
import { FOG_RGB as FOG_UNIT, cellColors } from '../sim/mapView.ts'
import { MARK_RGB, rgbHex, stormMarkStyle } from '../sim/mapLegend.ts'
import type { Explored } from '../sim/explored.ts'
import { ghostMarkStrength, insideDisc, needsSnapshot, positionLine, rangeOf, rimPoint, rotationOf, worldToMini, type MinimapMode, type MinimapRect, type SnapshotKey } from '../sim/minimapView.ts'
import { TUNING } from '../sim/tuning.ts'
import { miniIconGrow, type SizeClass } from '../sim/villageSpec.ts'
import type { MapRoute } from './map.ts'
import type { RaceLineView } from '../sim/raceLine.ts'
import { angleTo, drawIcon, type IconId } from './icons.ts'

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
  /** Q439: dust storms IN SIGHT only (vanish at once): centre, heading, outline as flat world x,z pairs. */
  storms?: readonly { x: number; z: number; dx: number; dz: number; pts: readonly number[]; /** Q741: severity 0..3 (stormMarkStyle) */ sev: number }[]
  /** Q440: the finds in the sand the player has SEEN (and not taken yet). */
  finds?: readonly { x: number; z: number }[]
  /** Q715: Edith's place once Harold has told her story. */
  statue?: { x: number; z: number }
  /** Q772 S1: the pirate base once seen (`down`: destroyed, its ruin). */
  pirateBase?: { x: number; z: number; down: boolean }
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
  /** The explored houseboat villages (Q238): two little hulls with pitched roofs, only inside the disc. */
  marinas?: readonly { x: number; z: number }[]
  /** The explored lighthouses (Q268): a small pale tower with a yellow lamp and rays, only inside the disc. */
  lighthouses?: readonly { x: number; z: number }[]
  /** The Ridge Line's explored pieces and termini (Q260): a dark brown line, small dark squares at the stations, only inside the disc. */
  rail?: { dots: readonly (readonly [number, number])[] }
  /** The trains whose fog cell is explored (Q260): a small dark rectangle along the line (the express a little lighter), only inside the disc. */
  trains?: readonly { x: number; z: number; dx: number; dz: number; kind: 'passenger' | 'cargo' }[]
  /** The waypoint (2026-11-14): a cyan flag (Kenney icon, Q433) inside the disc; beyond the range a small cyan pointer on the rim pointing at it. */
  waypoint?: { x: number; z: number } | null
  /** Q239 (Pavel's play-test 2026-11-26): the race's next gate or mark: a gold flag, or a gold pointer on the rim beyond the range, like the waypoint's. */
  raceMark?: { x: number; z: number }
  /** Q239 slice 2: the course line of YOUR race while it is armed or running (gold dashes through the gates, the next gate ringed), clipped to the disc; src/sim/raceLine.ts. */
  raceCourse?: RaceLineView
  /** The explored forest posts (Q289 slice C): a small green flag, only inside the disc. */
  forestPosts?: readonly { x: number; z: number }[]
  /** The herds (light brown dots) and big cat groups (orange-red dots) whose fog cell has been explored (Q261), only inside the disc; they move; the world map draws the same marks (2026-11-15). */
  animals?: readonly { kind: 'herd' | 'cat' | 'housecat'; x: number; z: number }[]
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
  wall: rgbHex(MARK_RGB.villageWall), railDot: rgbHex(MARK_RGB.railDot, 0.7), passenger: rgbHex(MARK_RGB.trainPassenger), cargo: rgbHex(MARK_RGB.trainCargo),
  trader: rgbHex(MARK_RGB.trader), pirate: rgbHex(MARK_RGB.pirate), find: rgbHex(MARK_RGB.find), statue: rgbHex(MARK_RGB.statue), ship: rgbHex(MARK_RGB.ship), wind: rgbHex(MARK_RGB.wind), waypoint: rgbHex(MARK_RGB.waypoint), raceMark: rgbHex(MARK_RGB.raceMark), raceCourse: rgbHex(MARK_RGB.raceCourse), raceFaint: rgbHex(MARK_RGB.raceCourse, 0.5), stranded: rgbHex(MARK_RGB.stranded),
  outBase: rgbHex(MARK_RGB.outcropBase), lamp: rgbHex(MARK_RGB.lighthouseLamp), marinaHull: rgbHex(MARK_RGB.marinaHull), marinaRoof: rgbHex(MARK_RGB.marinaRoof),
  baseTower: rgbHex(MARK_RGB.pirateBaseTower), baseFlag: rgbHex(MARK_RGB.pirateBaseFlag), baseRuin: rgbHex(MARK_RGB.pirateBaseRuin),
  flag: rgbHex(MARK_RGB.forestFlag), herd: rgbHex(MARK_RGB.herd), cat: rgbHex(MARK_RGB.cat), housecat: rgbHex(MARK_RGB.housecat),
}
/** A Kenney arrow icon (Q433) centred at (x, y) pointing along the screen direction (dirX, dirY), `len` px from the centre to the tip, in `fill` with a dark outline. */
const arrow = (ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, dirY: number, len: number, fill: string, id: IconId = 'pointer'): void =>
  drawIcon(id, x, y, len * (id === 'pointer' ? 4.4 : 2.2), fill, { angle: angleTo(dirX, dirY), outline: 'rgba(0,0,0,0.85)', ctx }) // (the pointer triangle fills only ~40% of its image's height)

let villages: readonly { cx: number; cz: number; size?: SizeClass }[] = [] // from the last snapshot (a found village redraws it)

/** A village: the Kenney house icon (Q433), white with a dark outline, centred at (x, y) screen px: always upright, whatever way the map is turned (Pavel, 2026-11-13). */
const house = (ctx: CanvasRenderingContext2D, x: number, y: number, grow = 0): void => {
  drawIcon('house', x, y - 1, 13 * (1 + grow / 9), CSS.wall, { outline: '#000', ctx }) // (a city's house is a third bigger: Q300)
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
  // (Q562, Pavel 2026-11-21: no white line round the world's edge any more)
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
  if (a.storms?.length) { // dust storms in sight: clipped to the disc; drawn UNDER every mark (Q741: a Fury is mostly solid)
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip()
    for (const st of a.storms) {
      const pts = st.pts, np = pts.length >> 1
      if (np < 3) continue
      ctx.beginPath()
      for (let i = 0; i < np; i++) { const [mx, my] = worldToMini(pts[2 * i]!, pts[2 * i + 1]!, a.ship.x, a.ship.z, theta, r, range); if (i) ctx.lineTo(cx + mx, cy + my); else ctx.moveTo(cx + mx, cy + my) }
      const look = stormMarkStyle(st.sev) // Q741: as on the map: darker by severity, no heading arrow
      ctx.closePath(); ctx.fillStyle = look.fill; ctx.fill()
      ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = look.edge; ctx.stroke(); ctx.setLineDash([])
    }
    ctx.restore()
  }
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
  for (const p of a.marinas ?? []) {
    const [mx, my] = worldToMini(p.x, p.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) marinaMark(ctx, cx + mx, cy + my)
  }
  for (const p of a.finds ?? []) {
    const [mx, my] = worldToMini(p.x, p.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) drawIcon('gem', cx + mx, cy + my, 11, CSS.find, { outline: '#2a2418', ctx })
  }
  if (a.statue) {
    const [mx, my] = worldToMini(a.statue.x, a.statue.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) drawIcon('statue', cx + mx, cy + my, 11, CSS.statue, { outline: '#2a2418', ctx })
  }
  if (a.pirateBase) { // Q772 S1: the pirate base (dark tower, red pennant; its ruin once down), as on the world map
    const [mx, my] = worldToMini(a.pirateBase.x, a.pirateBase.z, a.ship.x, a.ship.z, theta, r, range)
    if (insideDisc(mx, my, r)) {
      if (a.pirateBase.down) drawIcon('castle', cx + mx, cy + my, 14, CSS.baseRuin, { outline: '#2a2418', ctx })
      else { drawIcon('tower', cx + mx, cy + my - 1, 15, CSS.baseTower, { outline: '#fff', ctx }); drawIcon('pennant', cx + mx + 4, cy + my - 7, 9, CSS.baseFlag, { outline: '#2a2418', ctx }) }
    }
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
  if (a.raceCourse) { // Q239 slice 2: your race's course line (clipped to the disc), the next gate ringed
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip(); ctx.lineCap = 'round'
    const P = (x: number, z: number): [number, number] => { const [mx, my] = worldToMini(x, z, a.ship.x, a.ship.z, theta, r, range); return [cx + mx, cy + my] }
    for (const [d, faint] of [[a.raceCourse.done, true], [a.raceCourse.ahead, false]] as const) {
      for (const [w, col] of [[4, faint ? 'rgba(26,18,10,0.35)' : 'rgba(26,18,10,0.8)'], [2, faint ? CSS.raceFaint : CSS.raceCourse]] as const) {
        ctx.beginPath(); ctx.lineWidth = w; ctx.strokeStyle = col
        for (const [ax, az, bx, bz] of d) { const [x0, y0] = P(ax, az), [x1, y1] = P(bx, bz); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1) }
        ctx.stroke()
      }
    }
    for (const g of a.raceCourse.gates) {
      const [x, y] = P(g.x, g.z), rr = g.next ? 6 : 3.2
      if (!insideDisc(x - cx, y - cy, r)) continue
      ctx.beginPath(); ctx.arc(x, y, rr + 1.5, 0, Math.PI * 2); ctx.fillStyle = '#1a120a'; ctx.fill()
      ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fillStyle = g.done ? CSS.raceFaint : CSS.raceCourse; ctx.fill()
      if (g.next) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fillStyle = '#1a120a'; ctx.fill() }
    }
    ctx.restore()
  }
  if (a.waypoint) waypointMark(ctx, cx, cy, r, worldToMini(a.waypoint.x, a.waypoint.z, a.ship.x, a.ship.z, theta, r, range))
  if (a.raceMark) waypointMark(ctx, cx, cy, r, worldToMini(a.raceMark.x, a.raceMark.z, a.ship.x, a.ship.z, theta, r, range), CSS.raceMark)
  const gk = a.ghost ? ghostMarkStrength(a.ghost.alpha) : 0 // the mark fades with the ghost (and is gone while it is invisible)
  if (a.ghost && gk > 0) ghostMark(ctx, cx, cy, r, worldToMini(a.ghost.x, a.ghost.z, a.ship.x, a.ship.z, theta, r, range), a.now, gk)
  arrow(ctx, cx, cy, Math.sin(theta - a.ship.heading), -Math.cos(theta - a.ship.heading), 8, CSS.ship, 'arrow')
  // Wind (only when it is on): a small blue arrow inside the rim at the bottom left, pointing the way the wind blows.
  if (a.wind) {
    const m = Math.hypot(a.wind.dx, a.wind.dz)
    if (m > 0.01) {
      const wx = a.wind.dx / m, wz = a.wind.dz / m, c = Math.cos(theta), n = Math.sin(theta)
      arrow(ctx, cx - r * 0.62, cy + r * 0.62, wx * c - wz * n, wx * n + wz * c, 6, CSS.wind, 'arrow')
    }
  }
  // N on the rim.
  const [nx, ny] = rimPoint(cx, cy, r, theta)
  ctx.beginPath(); ctx.arc(nx, ny, 9, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(10,12,18,0.8)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke()
  ctx.restore()
  drawTextScreen('N', vec2(nx, ny), 13, new Color(1, 1, 1), 0, new Color(0, 0, 0), 'center')
  drawPosition(a.rect, a.ship.x, a.ship.z, true)
}

/** Q275: where the ship is, at the bottom edge of the disc (no range or seed text, Pavel 2026-11-21). With the minimap off (`withDisc` false) the same line
 *  sit in the screen's bottom-left corner instead (Q434, Pavel 2026-11-18: "put the debug info at the bottom of the screen, in the bottom left corner"), so a screenshot
 *  always carries the location. */
export function drawPosition({ cx, cy, r }: MinimapRect, x: number, z: number, withDisc: boolean, safe?: { x: number; y: number; w: number; h: number }): void {
  const pos = positionLine(x, z), white = new Color(1, 1, 1, 0.95), black = new Color(0, 0, 0)
  if (withDisc) { drawTextScreen(pos, vec2(cx, cy + r - 13), 13, white, 3, black, 'center'); return }
  const left = (safe?.x ?? 0) + 12, bottom = (safe ? safe.y + safe.h : mainCanvasSize.y) - 12 // (inside the phone's safe area: clear of a notch)
  drawTextScreen(pos, vec2(left, bottom - 8), 13, white, 3, black, 'left')
}

/** The waypoint's mark: a cyan flag (Kenney icon, Q433) inside the disc, its pole's foot at the spot; beyond it a small cyan pointer on the rim in the waypoint's direction. */
export function waypointMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, [mx, my]: readonly [number, number], color: string = CSS.waypoint): void {
  const d = Math.hypot(mx, my)
  if (d <= r - 8) { drawIcon('flag', cx + mx + 4, cy + my - 7, 15, color, { outline: '#06201a', ctx }); return }
  const ux = mx / d, uy = my / d
  drawIcon('pointer', cx + ux * (r - 9), cy + uy * (r - 9), 13, color, { angle: angleTo(ux, uy), outline: '#06201a', ctx })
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

/** A rock village (Q286 slice C): the Kenney castle-wall icon (Q433), terracotta with a dark outline. */
export function outcropMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  drawIcon('castle', x, y - 1, 14, CSS.outBase, { outline: '#2a1a14', ctx })
}

/** A houseboat village (Q238): two little hulls side by side, each with a cabin under a pitched roof (the hull teal, the roof sand), a dark outline; clearly not the train's bar. About 16 x 11 units centred at (x, y); `k` scales it (the minimap 0.85, the world map and the legend more). */
export function marinaMark(ctx: CanvasRenderingContext2D, x: number, y: number, k = 0.85): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
  ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(30,24,20,0.9)'
  for (const [dx, dy] of [[-4.2, 2.4], [4.2, -0.6]] as const) {
    ctx.beginPath(); ctx.moveTo(dx - 4.6, dy + 0.4); ctx.lineTo(dx + 4.6, dy + 0.4); ctx.lineTo(dx + 3, dy + 3.6); ctx.lineTo(dx - 3, dy + 3.6); ctx.closePath()
    ctx.fillStyle = CSS.marinaHull; ctx.fill(); ctx.stroke() // the hull
    ctx.beginPath(); ctx.moveTo(dx - 4, dy + 0.4); ctx.lineTo(dx, dy - 3.8); ctx.lineTo(dx + 4, dy + 0.4); ctx.closePath()
    ctx.fillStyle = CSS.marinaRoof; ctx.fill(); ctx.stroke() // the pitched roof over the cabin
  }
  ctx.restore()
}

/** A herd (light brown), a big cat group (orange-red) or a group of house cats (cream, a little smaller) as a small dot with a dark outline (Q261). */
export function animalDot(ctx: CanvasRenderingContext2D, x: number, y: number, kind: 'herd' | 'cat' | 'housecat'): void {
  ctx.beginPath(); ctx.arc(x, y, kind === 'housecat' ? 2.4 : 3, 0, Math.PI * 2)
  ctx.fillStyle = kind === 'herd' ? CSS.herd : kind === 'housecat' ? CSS.housecat : CSS.cat; ctx.fill()
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(30,20,10,0.8)'; ctx.stroke()
}
/** A lighthouse (Q268): the Kenney tower icon (Q433), lamp yellow with a dark outline. */
export function lighthouseMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  drawIcon('tower', x, y - 1, 14, CSS.lamp, { outline: '#2a2418', ctx })
}

/** A forest post (Q289 slice C): the Kenney pennant icon (Q433), light green with a dark outline. */
export function forestPostMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  drawIcon('pennant', x + 1, y - 1, 14, CSS.flag, { outline: '#0f2a12', ctx })
}

/** A stranded sailor: an orange dot with a white outline (distinct from the orange trade arrows). */
export function strandedDot(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2)
  ctx.fillStyle = CSS.stranded; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke()
}

/** A traveller of a found village is aboard (Q280): the Kenney pawn icon (Q433), orange with a white outline, as on the world map. */
export function aboardMiniMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  drawIcon('person', x, y, 9, CSS.stranded, { outline: '#fff', ctx })
}

// The legend draws the very same marks (src/ui/mapSymbols.ts).
export { arrow as tradeArrow }
/** The wind arrow of the minimap (blue), pointing along (dirX, dirY). */
export const windArrow = (ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, dirY: number, len: number): void => arrow(ctx, x, y, dirX, dirY, len, CSS.wind, 'arrow')
/** The ghost ship's glow at (x, y), inside the disc (`strength` 0..1, 1 = the legend's full glow; the world map passes ghostMarkStrength). */
export const ghostGlow = (ctx: CanvasRenderingContext2D, x: number, y: number, now: number, strength = 1): void => ghostMark(ctx, x, y, 1000, [0, 0], now, strength)
