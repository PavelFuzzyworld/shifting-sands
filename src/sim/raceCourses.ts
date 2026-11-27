// Race courses (Q239; Pavel 2026-11-26): one fixed course of gates and flag buoys beside each village, standing in the world for good (permanent landmarks; the race itself lives in race.ts). A course is a closed loop: the START gate and the FINISH gate
// stand side by side on the loop's leg nearest the village (the finish `startFinishGap` m BEFORE the start, so the first leg never crosses the finish line), a ship crosses the start gate, takes every mark in order round the loop and crosses the finish gate. A mark is two flag
// buoys `markHalf` m either side of its centre with a standing arrow `arrowBefore` m before it; the start and finish are Kenney gates (posts solid, the opening clear). Placed LAST (after the villages, islands, rifts, routes, outcrops, forests, camps, pastures,
// finds, Edith and the houseboat villages), clear of all of them, so no list moves; one random stream per village (`race:<vi>`), so one village failing never moves another's course. Like the marinas (marinas.ts) the pieces carry their exact height and their
// own circles and are streamed through `layoutTile` (`coursePropsInTile`); the ground is NOT changed and the pieces ride the live sand (kind 'race' is not a rigid kind). Pure: no engine, no DOM.
//
// Frame: a heading is `atan2(dx, dz)` like the rest of the sim, (sin h, cos h) the direction a ship passes a mark, (cos h, -sin h) the way along its line ("perp"). Placement happens LAST so `isOpen` (routes.ts) does not know the courses; the scatter keeps
// solid props out of the corridors through props.ts. Module-cycle rule: routes.ts, finds.ts and world.ts must not import this module or marinas.ts (the placement reads the pastures, which read the props).
import { edithSite } from './edith.ts'
import { scatterFinds } from './finds.ts'
import type { IslandProp } from './islands.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { getPastures } from './pastures.ts'
import { berthStarts, floodGrid, FILL_CELL, getRoutes, inLane, isOpen, isOpenBoat, laneSegments, reachedAt } from './routes.ts'
import { inCutOff } from './pirateLine.ts'
import { marinaNear } from './marinas.ts'
import { isOpenBoatSteer } from './openSteer.ts'
import { RACE_MODELS } from './kenneyPacks.ts'
import { hashString, stream } from './rng.ts'
import { strandedSites } from './stranded.ts'
import { heightAtRest, plainDunes } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'
import { villageNames } from './world.ts'
import { courseName } from '../content/races.ts'

export type RaceMarkKind = 'start' | 'mark' | 'finish'
/** One gate or mark: its centre, the heading a ship must cross it with (rad, `atan2(dx, dz)`), its half opening (m) and its kind. */
export interface RaceMark { x: number; z: number; heading: number; half: number; kind: RaceMarkKind }
/** A village's course: `marks` = start, mark 1..k, finish (so `marks.length - 2` marks), `length` = the sailed length from the start gate to the finish gate (m), `turn` = the corners' total turn (rad), `relaxed` = the pass that placed it (0 = strict, n = `TUNING.races.relax[n - 1]`). */
export interface RaceCourse { vi: number; marks: RaceMark[]; length: number; turn: number; relaxed: number; name: string }

export { RACE_MODELS }

/** Runs of placement must not look the placement up again (`coursePropsInTile` returns nothing and caches nothing while the courses are placed; the placement reads the pastures, which read the props' colliders). */
let placing = false
/** Runs `fn` with the courses switched off (no course props, no cleared corridors): the pastures were placed before the courses existed and read the props course-free, whichever is asked first. */
export function withoutCourses<T>(fn: () => T): T {
  const was = placing
  placing = true
  try { return fn() } finally { placing = was }
}

/** The perpendicular of a heading: the way along a mark's line, (cos h, -sin h). */
export const markPerp = (heading: number): [number, number] => [Math.cos(heading), -Math.sin(heading)]
/** The direction a ship crosses a mark: (sin h, cos h). */
export const markDir = (heading: number): [number, number] => [Math.sin(heading), Math.cos(heading)]

/** The course's polyline: the centres of its marks in order. */
export const coursePoints = (c: Pick<RaceCourse, 'marks'>): [number, number][] => c.marks.map((m) => [m.x, m.z])

/** Metres from (x, z) to the segment (ax, az)-(bx, bz). */
export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
  return Math.hypot(ax + dx * t - x, az + dz * t - z)
}

/** Metres from (x, z) to the nearest point of the course's polyline (start gate to finish gate). */
export function courseDist(c: Pick<RaceCourse, 'marks'>, x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i + 1 < c.marks.length; i++) best = Math.min(best, segDist(x, z, c.marks[i]!.x, c.marks[i]!.z, c.marks[i + 1]!.x, c.marks[i + 1]!.z))
  return best
}

/** Open water for a ship to sail a course through, `slack` m to spare: what ships steer through (`isOpenBoatSteer`), or, with `badlands`, the same where the badlands count as open too (a ship sails over them: Q625's rule; the corridor's scatter is cleared). */
const openFor = (seed: number, x: number, z: number, slack: number, badlands: boolean): boolean => badlands ? isOpen(seed, x, z, -1, -1, slack, true) && !inCutOff(seed, x, z) && !marinaNear(seed, x, z, TUNING.traffic.islandMargin + slack) : isOpenBoatSteer(seed, x, z, -1, -1, slack)

/** The flood's reached cells over open water for boats from the villages' berths (Q625), built once per placement. */
function reachGrid(seed: number, badlands: boolean): ReturnType<typeof floodGrid> {
  return floodGrid((x, z) => (badlands ? isOpen(seed, x, z, -1, -1, 0, true) : isOpenBoat(seed, x, z, -1, -1, 0)), Math.ceil(TUNING.world.size / FILL_CELL), FILL_CELL, berthStarts(seed))
}

export type RaceRelax = (typeof TUNING.races.relax)[number]

/** Everything the placement reads, built once per seed. */
interface PlaceCtx {
  seed: number
  villages: ReturnType<typeof placeVillages>
  routes: ReturnType<typeof getRoutes>
  camps: ReturnType<typeof strandedSites>
  pastures: ReturnType<typeof getPastures>
  finds: ReturnType<typeof scatterFinds>
  edith: ReturnType<typeof edithSite>
  names: string[]
  lim: number
  grids: Map<boolean, ReturnType<typeof reachGrid>>
  memo: Map<string, FreeMemo>
}

/** Test hook: per-filter rejection counts of the last placement (cleared by the caller). */
export const placeStats: Record<string, number> = {}
/** The same by village (`v<vi>`), for tuning. */
export const placeStatsBy: Record<string, Record<string, number>> = {}
let statVi = -1
const rej = (why: string): false => { placeStats[why] = (placeStats[why] ?? 0) + 1; const b = (placeStatsBy[`v${statVi}`] ??= {}); b[why] = (b[why] ?? 0) + 1; return false }

/** Do the segments (a, b) and (c, d) cross (a proper crossing, or touch)? */
function segsCross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const d1x = bx - ax, d1z = bz - az, d2x = dx - cx, d2z = dz - cz, den = d1x * d2z - d1z * d2x
  if (Math.abs(den) < 1e-9) return false
  const t = ((cx - ax) * d2z - (cz - az) * d2x) / den, u = ((cx - ax) * d1z - (cz - az) * d1x) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1
}

/** The course through these centres (start gate, marks, finish gate): headings (a gate faces along its leg, a mark along the bisector of the legs in and out), the sailed length and the corners' total turn. Undefined when a corner turns more than `turnMax` or less than `turnMin`, or a leg is shorter than `legMin`. */
export function courseOfPoints(vi: number, centres: readonly (readonly [number, number])[], K: { legMin: number; turnMax: number; turnMin: number }, relaxed = 0): RaceCourse | undefined {
  const R = TUNING.races, n = centres.length
  const dirs: [number, number][] = [] // dirs[i] = the unit direction of the polyline leg i -> i + 1
  let length = 0
  for (let i = 0; i + 1 < n; i++) {
    const l = Math.hypot(centres[i + 1]![0] - centres[i]![0], centres[i + 1]![1] - centres[i]![1])
    if (l < K.legMin) return undefined
    dirs.push([(centres[i + 1]![0] - centres[i]![0]) / l, (centres[i + 1]![1] - centres[i]![1]) / l])
    length += l
  }
  const marks: RaceMark[] = []
  let turn = 0
  for (let i = 0; i < n; i++) {
    const [x, z] = centres[i]!, kind: RaceMarkKind = i === 0 ? 'start' : i === n - 1 ? 'finish' : 'mark'
    const din = i === 0 ? dirs[0]! : dirs[i - 1]!, dout = i === n - 1 ? dirs[i - 1]! : dirs[i]!
    if (kind === 'mark') {
      const ang = Math.abs(Math.atan2(din[0] * dout[1] - din[1] * dout[0], din[0] * dout[0] + din[1] * dout[1])) // the turn at the mark
      if (ang < K.turnMin || ang > K.turnMax) return undefined
      turn += ang
    }
    marks.push({ x, z, heading: Math.atan2(din[0] + dout[0], din[1] + dout[1]), half: kind === 'mark' ? R.markHalf : R.gateHalf, kind })
  }
  return { vi, marks, length, turn, relaxed, name: '' }
}

/** Does any mark's line (opening + wing each side) cross a leg that is not one of its own two? (A wing across another leg would make a legitimate round of the mark a "miss".) */
export function wingsClear(c: Pick<RaceCourse, 'marks'>, wing: number): boolean {
  const n = c.marks.length
  for (let i = 0; i < n; i++) {
    const m = c.marks[i]!, [px, pz] = markPerp(m.heading), e = m.half + wing
    for (let l = 0; l + 1 < n; l++) {
      if (l === i || l === i - 1) continue
      const a = c.marks[l]!, b = c.marks[l + 1]!
      if (segsCross(m.x - px * e, m.z - pz * e, m.x + px * e, m.z + pz * e, a.x, a.z, b.x, b.z)) return false
    }
  }
  return true
}

/** A memo of "free water" (open for boats with `cor` m to spare and clear of every trade lane by `cor + laneClear`) on a lattice of `CELL` m, filled as the walk asks: the exact checks of `isOpenBoatSteer` cost too much to repeat thousands of times per village; the chosen course is checked exactly (4 m) afterwards. 1 = free, 2 = closed, 3 = in a lane. */
const CELL = 8
interface FreeMemo { bad: boolean; cor: number; laneClear: number; half: number; n: number; cells: Uint8Array; segs: number[]; buckets: Map<number, number[]> }
const BUCKET = 64 // m: the lane segments near each bucket, so a cell's lane test reads a handful instead of every route
function freeMemo(c: PlaceCtx, cor: number, laneClear: number, bad: boolean): FreeMemo {
  const key = `${cor}|${laneClear}|${bad}`
  let m = c.memo.get(key)
  if (!m) {
    const half = TUNING.world.size / 2, n = Math.ceil(TUNING.world.size / CELL)
    m = { bad, cor, laneClear, half, n, cells: new Uint8Array(n * n), buckets: new Map(), segs: laneSegments(c.routes, -half, -half, half, half, TUNING.traffic.laneHalf + cor + laneClear + 10) }
    c.memo.set(key, m)
  }
  return m
}
/** The lane segments within reach of the bucket (`BUCKET` m square) holding (x, z). */
function laneBucket(m: FreeMemo, x: number, z: number): number[] {
  const bi = Math.floor(x / BUCKET), bj = Math.floor(z / BUCKET), key = bi * 4096 + bj
  let l = m.buckets.get(key)
  if (!l) {
    const pad = TUNING.traffic.laneHalf + m.cor + m.laneClear + 2, x0 = bi * BUCKET - pad, x1 = (bi + 1) * BUCKET + pad, z0 = bj * BUCKET - pad, z1 = (bj + 1) * BUCKET + pad
    l = []
    for (let i = 0; i < m.segs.length; i += 4) {
      const ax = m.segs[i]!, az = m.segs[i + 1]!, bx = m.segs[i + 2]!, bz = m.segs[i + 3]!
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(az, bz) < z0 || Math.min(az, bz) > z1) continue
      l.push(ax, az, bx, bz)
    }
    m.buckets.set(key, l)
  }
  return l
}
function freeAt(c: PlaceCtx, m: FreeMemo, x: number, z: number): number {
  const i = Math.floor((x + m.half) / CELL), j = Math.floor((z + m.half) / CELL)
  if (i < 0 || j < 0 || i >= m.n || j >= m.n) return 2
  let v = m.cells[j * m.n + i]!
  if (!v) {
    const cx = -m.half + (i + 0.5) * CELL, cz = -m.half + (j + 0.5) * CELL
    v = !openFor(c.seed, cx, cz, m.cor, m.bad) ? 2 : m.laneClear >= 0 && m.segs.length && inLane(laneBucket(m, cx, cz), cx, cz, m.cor + m.laneClear) ? 3 : 1
    m.cells[j * m.n + i] = v
  }
  return v
}
/** Is the leg (ax, az)-(bx, bz) free water all along (every cell it crosses, sampled every 4 m)? The middle and the end first: most legs fail there. */
function legOpen(c: PlaceCtx, m: FreeMemo, ax: number, az: number, bx: number, bz: number): boolean | 'lane' {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 4))
  const order = [n, Math.floor(n / 2), Math.floor(n / 4), Math.floor(n * 3 / 4)]
  const seen = new Set(order)
  for (let q = 0; q <= n; q++) if (!seen.has(q)) order.push(q)
  for (const q of order) {
    const v = freeAt(c, m, ax + (bx - ax) * q / n, az + (bz - az) * q / n)
    if (v !== 1) return v === 3 ? 'lane' : false
  }
  return true
}

/** Exact check of a chosen course: every 4 m along it open water for boats with `cor` to spare and clear of the lanes. */
function courseOpenExact(seed: number, routes: PlaceCtx['routes'], course: Pick<RaceCourse, 'marks'>, cor: number, laneClear: number, bad: boolean): boolean {
  const pts = coursePoints(course)
  const bx0 = Math.min(...pts.map((p) => p[0])) - cor - 30, bx1 = Math.max(...pts.map((p) => p[0])) + cor + 30, bz0 = Math.min(...pts.map((p) => p[1])) - cor - 30, bz1 = Math.max(...pts.map((p) => p[1])) + cor + 30
  const segs = laneSegments(routes, bx0, bz0, bx1, bz1, TUNING.traffic.laneHalf + cor + laneClear + 30)
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 4))
    for (let q = 0; q <= n; q++) {
      const x = ax + (bx - ax) * q / n, z = az + (bz - az) * q / n
      if (!openFor(seed, x, z, cor, bad) || (laneClear >= 0 && segs.length && inLane(segs, x, z, cor + laneClear))) return false
    }
  }
  return true
}

/** Does the new leg from pts[i] to (x, z) keep `clear` m from every earlier mark (pts[0..i-1]) and from every earlier leg but the one it follows (checked every 10 m along it)? */
function apart(pts: readonly (readonly [number, number])[], i: number, x: number, z: number, clear: number): boolean {
  const [px, pz] = pts[i]!
  if (pts.some((p, q) => q < i && segDist(p[0], p[1], px, pz, x, z) < clear)) return false
  const n = Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / 10))
  for (let s = 1; s <= n; s++) {
    const qx = px + (x - px) * s / n, qz = pz + (z - pz) * s / n
    for (let q = 0; q + 1 < i; q++) if (segDist(qx, qz, pts[q]![0], pts[q]![1], pts[q + 1]![0], pts[q + 1]![1]) < clear * 0.6) return false
  }
  return true
}

/** `tries` throws of a walked course from `rng` until one keeps every rule of `K` (the tuning with `relax` laid over it). */
function placeOne(c: PlaceCtx, vi: number, rng: () => number, placed: readonly RaceCourse[], relax: RaceRelax): RaceCourse | undefined {
  const K = { ...TUNING.races, ...relax }, seed = c.seed
  const v = c.villages[vi]!, cor = K.clear, lim = c.lim
  const bad = !!K.badlands, memo = freeMemo(c, cor, K.laneClear, bad)
  statVi = vi
  const near = (course: Pick<RaceCourse, 'marks'>, x: number, z: number): number => courseDist(course, x, z)
  for (let attempt = 0; attempt < K.tries; attempt++) {
    const k = K.marks[0] + Math.floor(rng() * (K.marks[1] - K.marks[0] + 1)), L = K.length[0] + rng() * (K.length[1] - K.length[0]), leg = L / (k + 1)
    const a0 = rng() * Math.PI * 2, d0 = K.startDist[0] + rng() * (Math.max(K.startMax ?? 0, K.startDist[1]) - K.startDist[0]), h0 = rng() * Math.PI * 2
    const sx = v.cx + Math.cos(a0) * d0, sz = v.cz + Math.sin(a0) * d0
    if (Math.max(Math.abs(sx), Math.abs(sz)) > lim) { rej('rim'); continue }
    if (freeAt(c, memo, sx, sz) !== 1) { rej('start'); continue }
    const pts: [number, number][] = [[sx, sz]]
    let heading = h0, ok = true
    for (let i = 0; i <= k && ok; i++) { // k + 1 legs: start -> mark 1 .. mark k -> finish
      let step: [number, number, number] | undefined
      for (let t = 0; t < K.stepTries && !step; t++) {
        const turn = i === 0 ? 0 : (rng() < 0.5 ? -1 : 1) * (K.turnMin + (K.turnMax - K.turnMin) * rng() ** K.turnSkew), len = Math.max(K.legMin, leg * (K.legSpread[0] + rng() * (K.legSpread[1] - K.legSpread[0])))
        const h = heading + turn, [px, pz] = pts[i]!, x = px + Math.sin(h) * len, z = pz + Math.cos(h) * len
        if (Math.max(Math.abs(x), Math.abs(z)) > lim) { rej('rim'); continue }
        const open = legOpen(c, memo, px, pz, x, z)
        if (open !== true) { rej(open === 'lane' ? 'lane' : 'open'); continue }
        // the new leg keeps `selfClear` from every earlier mark that is not at its start, and the new end from every earlier leg but its own
        if (!apart(pts, i, x, z, K.selfClear)) { rej('self'); continue }
        step = [x, z, h]
      }
      if (!step) { ok = false; break }
      pts.push([step[0], step[1]]); heading = step[2]
    }
    if (!ok) continue
    const course = courseOfPoints(vi, pts, K)
    if (!course) { rej('shape'); continue }
    if (course.length < K.lengthMin || course.length > K.lengthMax) { rej('length'); continue }
    if (!wingsClear(course, K.wing)) { rej('wing'); continue }
    // every gate and mark keeps its buoys and posts (up to `lanePost` m from its centre) out of the lanes, whatever the pass (a pass that lets the LEGS cross a lane, `laneClear` < 0, still has them there)
    if (course.marks.some((m) => inLane(laneSegments(c.routes, m.x - 60, m.z - 60, m.x + 60, m.z + 60, 60), m.x, m.z, K.lanePost))) { rej('lane'); continue }
    if (!courseOpenExact(seed, c.routes, course, cor, K.laneClear, bad)) { rej('exact'); continue }
    // the gates' and marks' sides (buoys and posts stand there)
    if (course.marks.some((m) => { const [px, pz] = markPerp(m.heading); return [-1, 1].some((s) => !openFor(seed, m.x + px * s * (m.half + 2), m.z + pz * s * (m.half + 2), 4, bad)) })) { rej('sides'); continue }
    if (c.camps.some((q) => near(course, q.x, q.z) < TUNING.stranded.clearing + cor + K.campClear)) { rej('camp'); continue }
    if (c.finds.some((f) => near(course, f.x, f.z) < cor + K.findClear)) { rej('find'); continue }
    if (c.pastures.some((p) => near(course, p.x, p.z) < p.r + cor + K.pastureClear)) { rej('pasture'); continue }
    if (c.edith && near(course, c.edith.x, c.edith.z) < K.edithClear) { rej('edith'); continue }
    // no other course nearer than courseClear (every mark and the points between)
    if (placed.some((o) => coursePoints(o).some(([x, z]) => near(course, x, z) < K.courseClear) || coursePoints(course).some(([x, z]) => courseDist(o, x, z) < K.courseClear))) { rej('course'); continue }
    // every mark reached by the Q625 flood from the villages' berths (the player can sail there)
    if (!c.grids.has(bad)) c.grids.set(bad, reachGrid(seed, bad))
    const grid = c.grids.get(bad)!
    if (!course.marks.every((m) => reachedAt(grid, m.x, m.z, 1.5 * FILL_CELL))) { rej('flood'); continue }
    return course
  }
  return undefined
}

/** Places the courses: village by village (the strict pass from the stream `race:<vi>`), then, for each village still missing one, the relaxed passes `TUNING.races.relax` one after the other from a stream of their own (`race-relaxed:<vi>`). One course per village at most; a village with none has no race. */
export function placeCourses(seed: number): RaceCourse[] {
  const K = TUNING.races, W = TUNING.world
  const wasPlacing = placing
  placing = true
  const out: RaceCourse[] = []
  try {
    const villages = placeVillages(seed)
    const c: PlaceCtx = { seed, villages, routes: getRoutes(seed), camps: strandedSites(seed), pastures: getPastures(seed), finds: scatterFinds(seed), edith: edithSite(seed), names: villageNames(seed, villages.length), lim: W.size / 2 - W.rimWidth - 20, memo: new Map(), grids: new Map() }
    villages.forEach((_, vi) => {
      let course = placeOne(c, vi, stream(seed, `race:${vi}`), out, {})
      for (let r = 0; !course && r < K.relax.length; r++) {
        course = placeOne(c, vi, stream(seed, `race-relaxed:${vi}:${r}`), out, K.relax[r]!)
        if (course) course.relaxed = r + 1
      }
      if (course) { course.name = courseName(c.names[vi]!); out.push(course) }
    })
  } finally { placing = wasPlacing }
  return out
}

interface CourseSet { key: string; list: RaceCourse[] }
let cache: { seed: number; set: CourseSet } | undefined
let checks = 0
const keyOf = (seed: number): string => JSON.stringify([seed, TUNING.races, TUNING.marinas, TUNING.world.size, TUNING.world.rimWidth, TUNING.world.homeX, TUNING.world.homeZ, TUNING.village, TUNING.islands, TUNING.rifts, TUNING.outcrops, TUNING.forests, TUNING.biome, TUNING.terrain, TUNING.traffic.laneHalf, TUNING.traffic.islandMargin, TUNING.props.tile, TUNING.stranded, TUNING.finds, TUNING.animals.pastures])
function setFor(seed: number): CourseSet {
  // The key is a JSON.stringify: checked once in a while (a tuning change), not on every call.
  if (!cache || cache.seed !== seed || (++checks & 1023) === 0) {
    const key = keyOf(seed)
    if (!cache || cache.seed !== seed || cache.set.key !== key) { cache = undefined; tileCache.clear(); cache = { seed, set: { key, list: placeCourses(seed) } } }
  }
  return cache!.set
}
/** Forget the placement (after changing TUNING values it depends on; the cache also checks its key now and then). */
export const resetCourseCache = (): void => { cache = undefined; tileCache.clear() }

/** The seed's courses, village order (built once). While they are being placed: none. */
export const getCourses = (seed: number): readonly RaceCourse[] => (placing || plainDunes() ? [] : setFor(seed).list)

/** The course of village `vi`, or undefined (the village has none; a houseboat village's place id is never a village index). */
export const courseOf = (seed: number, vi: number): RaceCourse | undefined => getCourses(seed).find((c) => c.vi === vi)

/** The course's legs as flat segments [ax, az, bx, bz, ...] (the format of routes.ts `laneSegments`) that touch the box (x0, z0)-(x1, z1) grown by `pad`. */
export function courseSegments(seed: number, x0: number, z0: number, x1: number, z1: number, pad: number): number[] {
  const out: number[] = []
  for (const c of getCourses(seed))
    for (let i = 0; i + 1 < c.marks.length; i++) {
      const a = c.marks[i]!, b = c.marks[i + 1]!
      if (Math.max(a.x, b.x) < x0 - pad || Math.min(a.x, b.x) > x1 + pad || Math.max(a.z, b.z) < z0 - pad || Math.min(a.z, b.z) > z1 + pad) continue
      out.push(a.x, a.z, b.x, b.z)
    }
  return out
}

/** Is a prop of radius `r` at (x, z) within `corridor` + r of one of the segments (from `courseSegments`)? */
export function inCourse(segs: readonly number[], x: number, z: number, r: number): boolean {
  const reach = TUNING.races.corridor + r
  for (let i = 0; i < segs.length; i += 4) if (segDist(x, z, segs[i]!, segs[i + 1]!, segs[i + 2]!, segs[i + 3]!) < reach) return true
  return false
}

/** Is (x, z) within `margin` m of any course's marks or gates (the pieces that stand: scattered grass and patches keep off them)? */
export function courseNear(seed: number, x: number, z: number, margin = 0): boolean {
  if (placing || plainDunes()) return false
  const R = TUNING.races, reach = Math.max(R.gateHalf, R.markHalf) + 3 * R.buoyScale + margin
  for (const c of setFor(seed).list) for (const m of c.marks) if (Math.hypot(m.x - x, m.z - z) <= reach) return true
  return false
}

/** The world point of a mark's point `e` m along its line (negative = the other side) and `f` m ahead of it. */
const at = (m: RaceMark, e: number, f = 0): [number, number] => { const [px, pz] = markPerp(m.heading), [dx, dz] = markDir(m.heading); return [m.x + px * e + dx * f, m.z + pz * e + dz * f] }

/** Piece yaw turning the model's +Z to the world direction (dx, dz). */
const yawZ = (dx: number, dz: number): number => Math.atan2(dx, dz)
const GATE = 'water/gate', FINISH = 'water/gate-finish', BUOY = 'water/buoy-flag', ARROW = 'water/arrow-standing'
const sizeOf = (model: string): readonly [number, number, number] => MODEL_FOOTPRINTS[model]!.size as unknown as [number, number, number]

/** The lowest ground at rest over the points (a piece never floats). */
const lowest = (seed: number, pts: readonly (readonly [number, number])[]): number => Math.min(...pts.map(([x, z]) => heightAtRest(seed, x, z)))

/** Every prop of one course: a gate at the start and the finish (a solid circle on each post, the opening clear), a flag buoy pair at each mark (a small circle each), a standing arrow `arrowBefore` m before every mark and the finish. Deterministic from the course and the seed. */
export function courseProps(seed: number, course: RaceCourse): IslandProp[] {
  const R = TUNING.races, out: IslandProp[] = []
  const rng = stream(hashString(`race-props,${seed},${course.vi}`), 'props')
  course.marks.forEach((m, i) => {
    const [dx, dz] = markDir(m.heading)
    if (m.kind === 'mark') {
      const group = hashString(`race-mark,${seed},${course.vi},${i}`)
      for (const s of [-1, 1]) {
        const [x, z] = at(m, s * m.half)
        const y = lowest(seed, [[x, z]]) - 0.35
        out.push({ model: BUOY, kind: 'race', x, z, yaw: yawZ(dx, dz), scale: R.buoyScale, y, circles: [{ x, z, r: R.buoyR * R.buoyScale }], top: y + sizeOf(BUOY)[1] * R.buoyScale, group: group + s, occludes: false })
      }
    } else {
      const model = m.kind === 'start' ? GATE : FINISH, k = R.gateScale, post = R.postOff * k, h = sizeOf(model)[1] * k
      const l = at(m, -post), r = at(m, post), y = lowest(seed, [[m.x, m.z], l, r]) - 0.3
      out.push({ model, kind: 'race', x: m.x, z: m.z, yaw: yawZ(dx, dz), scale: k, y, circles: [{ x: l[0], z: l[1], r: R.postR * k }, { x: r[0], z: r[1], r: R.postR * k }], top: y + h, group: hashString(`race-gate,${seed},${course.vi},${i}`), occludes: false })
    }
    if (i > 0) { // a standing arrow before every mark and the finish, beside the line (the buoys' side), pointing the way of the leg
      const prev = course.marks[i - 1]!, lx = m.x - prev.x, lz = m.z - prev.z, ll = Math.hypot(lx, lz) || 1
      const [px, pz] = markPerp(m.heading), side = rng() < 0.5 ? -1 : 1
      const ax = m.x - (lx / ll) * R.arrowBefore + px * side * (m.half + 3), az = m.z - (lz / ll) * R.arrowBefore + pz * side * (m.half + 3)
      out.push({ model: ARROW, kind: 'race', x: ax, z: az, yaw: yawZ(lx / ll, lz / ll), scale: R.arrowScale, y: lowest(seed, [[ax, az]]) - 0.05 })
    }
  })
  return out
}

/** Course props by tile key, built once per seed and tuning. */
const tileCache = new Map<string, Map<string, IslandProp[]>>()
export function coursePropsInTile(seed: number, tx: number, tz: number): readonly IslandProp[] {
  if (placing) return []
  const set = setFor(seed)
  let mp = tileCache.get(set.key)
  if (!mp) {
    tileCache.clear()
    mp = new Map()
    const T = TUNING.props.tile
    for (const c of set.list) for (const p of courseProps(seed, c)) {
      const k = `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`
      const l = mp.get(k)
      if (l) l.push(p)
      else mp.set(k, [p])
    }
    tileCache.set(set.key, mp)
  }
  return mp.get(`${tx},${tz}`) ?? []
}
