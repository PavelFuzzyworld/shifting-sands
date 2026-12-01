// Shared steering helpers for the NPC vessels (Q316): keep-out discs round the villages and a route round them, an arc chooser that picks the turn rate whose swept hull stays clear of every solid
// (and of moving threats), a push-out safety net, and the runners' lane out of the harbour. Pure and flat (no engine, no allocation in the per-tick paths beyond the small candidate loop).
// Phase 1 (the runners): src/sim/trains.ts. The traders (src/sim/traffic.ts) and the skiffs (src/sim/skiffs.ts) keep their own steering for now (decisions.md: Q316 phases 3 and 4).
import type { Collider } from './collision.ts'
import { lineOpen } from './skiffs.ts'
import type { Village } from './village.ts'
import type { World } from './world.ts'

export interface Disc { x: number; z: number; r: number }
/** A solid circle, optionally moving (m/s): a threat to be steered round. */
export interface Solid { x: number; z: number; r: number; vx?: number; vz?: number }
export interface HullCircle { off: number; r: number }

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

// ---------- keep-out discs and routes ----------

/** The disc round everything solid a village has (walls, towers, houses, piers, docks): the farthest collider edge from its centre, + `margin` m. */
export function keepOut(village: Pick<Village, 'cx' | 'cz' | 'colliders'>, margin = 0): Disc {
  let r = 0
  for (const c of village.colliders) r = Math.max(r, Math.hypot(c.x - village.cx, c.z - village.cz) + c.r)
  return { x: village.cx, z: village.cz, r: r + margin }
}

const keepOutCache = new WeakMap<World, Map<number, Disc[]>>()
/** The villages' keep-out discs (+ `margin` m; cached per world and margin: a village's colliders change only when its docks are upgraded, and the disc is generous). */
export function villageKeepOuts(world: World, margin = 0): Disc[] {
  let m = keepOutCache.get(world)
  if (!m) { m = new Map(); keepOutCache.set(world, m) }
  let d = m.get(margin)
  if (!d) { d = world.villages.map((v) => keepOut(v.village, margin)); m.set(margin, d) }
  return d
}

/** The shortest distance from (cx, cz) to the segment a-b, and the closest point. */
function closest(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): { d: number; px: number; pz: number } {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / l2))
  const px = ax + dx * t, pz = az + dz * t
  return { d: Math.hypot(px - cx, pz - cz), px, pz }
}

/** The way points (after a, ending at b) of a route from a to b that goes round every disc the straight line would cut: round the first such disc via a point 1.25 r out on the side the line passes, then each half the same way (at most `depth` levels). A disc that contains a or b is not routed round (its owner is leaving or arriving). */
export function routeVia(ax: number, az: number, bx: number, bz: number, discs: readonly Disc[], depth = 3): [number, number][] {
  if (depth > 0) {
    let best: Disc | undefined, bestD = Infinity, bpx = 0, bpz = 0
    for (const c of discs) {
      if (Math.hypot(c.x - ax, c.z - az) < c.r || Math.hypot(c.x - bx, c.z - bz) < c.r) continue
      const q = closest(ax, az, bx, bz, c.x, c.z)
      if (q.d < c.r && Math.hypot(q.px - ax, q.pz - az) < bestD) { best = c; bestD = Math.hypot(q.px - ax, q.pz - az); bpx = q.px; bpz = q.pz }
    }
    if (best) {
      let ux = bpx - best.x, uz = bpz - best.z
      const l = Math.hypot(ux, uz)
      if (l < 1e-6) { const dx = bx - ax, dz = bz - az, dl = Math.hypot(dx, dz) || 1; ux = -dz / dl; uz = dx / dl } else { ux /= l; uz /= l }
      const wx = best.x + ux * best.r * 1.25, wz = best.z + uz * best.r * 1.25
      return [...routeVia(ax, az, wx, wz, discs, depth - 1), ...routeVia(wx, wz, bx, bz, discs, depth - 1)]
    }
  }
  return [[bx, bz]]
}

/** The length of the polyline from (ax, az) through `pts`. */
export function pathLength(ax: number, az: number, pts: readonly (readonly [number, number])[]): number {
  let n = 0, x = ax, z = az
  for (const [px, pz] of pts) { n += Math.hypot(px - x, pz - z); x = px; z = pz }
  return n
}

/** Does the straight segment a-b cut a disc (other than one that contains an end)? */
export function segmentCuts(ax: number, az: number, bx: number, bz: number, discs: readonly Disc[]): boolean {
  for (const c of discs) if (Math.hypot(c.x - ax, c.z - az) >= c.r && Math.hypot(c.x - bx, c.z - bz) >= c.r && closest(ax, az, bx, bz, c.x, c.z).d < c.r) return true
  return false
}

/** Is every leg of the polyline (a, ...pts) open water (villages `va`, `vb` own their areas)? */
export function segmentsOpen(seed: number, ax: number, az: number, pts: readonly (readonly [number, number])[], va: number, vb: number): boolean {
  let x = ax, z = az
  for (const [px, pz] of pts) { if (!lineOpen(seed, x, z, px, pz, va, vb)) return false; x = px; z = pz }
  return true
}

// ---------- the lane out of the harbour ----------

/** The lane entry: `len` m out along the harbour axis from the pier spot (village harbour vector `harbor`, pointing out through the gate). */
export const laneEntry = (dock: { x: number; z: number }, harbor: readonly [number, number], len: number): { x: number; z: number } => ({ x: dock.x + harbor[0] * len, z: dock.z + harbor[1] * len })
/** Where (x, z) is relative to the lane: `out` m along the harbour axis from the pier spot, `across` m to the side. */
export function onLane(x: number, z: number, dock: { x: number; z: number }, harbor: readonly [number, number]): { out: number; across: number } {
  const dx = x - dock.x, dz = z - dock.z
  return { out: dx * harbor[0] + dz * harbor[1], across: dx * -harbor[1] + dz * harbor[0] }
}

// ---------- the arc chooser ----------

export interface ArcQuery {
  x: number
  z: number
  /** Sim heading (forward = (-sin, -cos)). */
  heading: number
  /** The speed the arcs are swept at (m/s). */
  speed: number
  /** The most the vessel can turn (rad/s); candidates are -1, -2/3, -1/3, 0, 1/3, 2/3, 1 of it. */
  maxYaw: number
  aimX: number
  aimZ: number
  circles: readonly HullCircle[]
  solids: readonly Solid[]
  /** Extra room kept round every solid (m). */
  margin: number
  /** Look times (s), ascending. */
  looks: readonly number[]
  /** An extra candidate turn rate (rad/s), e.g. the proportional turn toward the aim: a pursuit that has to end within a few metres of a moving target needs finer turns than the seven. */
  prefer?: number
  /** An extra test of a point of the path (the open-water grid), checked only for arcs: true = blocked. */
  blocked?: (x: number, z: number) => boolean
}
export interface Arc {
  /** The chosen turn rate (rad/s). */
  omega: number
  /** The time (s) at which the chosen arc first hits something, Infinity when it is clear for all the looks. */
  hitT: number
}

const OMEGAS = [0, -1 / 3, 1 / 3, -2 / 3, 2 / 3, -1, 1] as const

const ARC: [number, number, number] = [0, 0, 0]
/** Where an arc of curvature k from (x, z, h) is after `s` m: x, z, heading (written into the one module tuple `ARC`: no allocation per sample). */
function arcAt(x: number, z: number, h: number, k: number, s: number): [number, number, number] {
  if (Math.abs(k) < 1e-9) { ARC[0] = x - Math.sin(h) * s; ARC[1] = z - Math.cos(h) * s; ARC[2] = h; return ARC }
  ARC[0] = x + (Math.cos(h + k * s) - Math.cos(h)) / k; ARC[1] = z - (Math.sin(h + k * s) - Math.sin(h)) / k; ARC[2] = h + k * s
  return ARC
}

/** Picks the turn rate whose arc stays clear of every solid for the longest and ends nearest the aim: each candidate is swept along `looks` (hull circles against the solids + margin, the moving ones moved on, `blocked` on the middle). Samples farther than the aim are ignored (a vessel coming in to a pier is not stopped by the pier). */
export function chooseArc(q: ArcQuery): Arc {
  const looks = q.looks, last = looks[looks.length - 1]!, toAim = Math.hypot(q.aimX - q.x, q.aimZ - q.z)
  let best = 0, bestCost = Infinity, bestHit = Infinity
  const nf = OMEGAS.length + (q.prefer === undefined ? 0 : 1)
  for (let fi = 0; fi < nf; fi++) {
    const f = fi < OMEGAS.length ? OMEGAS[fi]! : Math.max(-1, Math.min(1, q.prefer! / q.maxYaw))
    const omega = f * q.maxYaw, k = omega / q.speed
    let hit = Infinity, ex = q.x, ez = q.z
    for (const T of looks) {
      const s = q.speed * T
      if (s > toAim + 2 && hit === Infinity && T > looks[0]!) break // (beyond the aim: not asked of this arc)
      const [x, z, h] = arcAt(q.x, q.z, q.heading, k, s)
      let bad = !!q.blocked && q.blocked(x, z)
      if (!bad) {
        const fx = -Math.sin(h), fz = -Math.cos(h)
        for (const oc of q.circles) {
          const cx = x + fx * oc.off, cz = z + fz * oc.off
          for (const c of q.solids) {
            const sx = c.x + (c.vx ?? 0) * T, sz = c.z + (c.vz ?? 0) * T, reach = c.r + oc.r + q.margin
            if ((cx - sx) * (cx - sx) + (cz - sz) * (cz - sz) < reach * reach) { bad = true; break }
          }
          if (bad) break
        }
      }
      if (bad) { hit = T; break }
      ex = x; ez = z
    }
    const freeT = hit === Infinity ? last : hit
    const cost = Math.hypot(q.aimX - ex, q.aimZ - ez) + (last - freeT) * q.speed * 3 + Math.abs(f) * 2 + (f < 0 ? 0.3 : 0)
    if (cost < bestCost - 1e-9) { bestCost = cost; best = omega; bestHit = hit }
  }
  return { omega: best, hitT: bestHit }
}

/** How far (m, up to `maxLen`) a hull (`circles`) moving straight from (x, z) along `heading` stays clear of every solid + `margin` (steps of `step` m; 0 when it overlaps at once).
 *  A solid a hull circle already touches (within `margin`) at the start blocks only a move toward it: backing AWAY from a rock it was pushed against is a clear run
 *  (the soak of 2026-12-01: seed 1's village 2 runner, pressed onto a rock island, scored 0 on all 24 headings, so the aim bias kept choosing the way into the rocks for 75 s). */
export function clearRun(x: number, z: number, heading: number, circles: readonly HullCircle[], solids: readonly Solid[], margin: number, maxLen: number, step = 0.5): number {
  const fx = -Math.sin(heading), fz = -Math.cos(heading)
  for (let s = 0; s <= maxLen; s += step) {
    for (const oc of circles) {
      const cx = x + fx * (s + oc.off), cz = z + fz * (s + oc.off)
      for (const c of solids) {
        const reach = c.r + oc.r + margin, d2 = (cx - c.x) * (cx - c.x) + (cz - c.z) * (cz - c.z)
        if (d2 >= reach * reach) continue
        const sx = x + fx * oc.off - c.x, sz = z + fz * oc.off - c.z, d02 = sx * sx + sz * sz
        if (d02 < reach * reach && sx * fx + sz * fz >= 0) continue // (touching at the start and moving away from it: on a straight move the distance then only grows)
        return Math.max(0, s - step)
      }
    }
  }
  return maxLen
}

/** The way out of a wedge (Q316): of 24 headings the one whose straight run is clear the longest (`maxLen` m at most), a little biased toward the aim and away from `avoid` (the heading of the last escape, NaN = none; headings within 1 rad of it are penalised). */
export function escapeHeading(x: number, z: number, circles: readonly HullCircle[], solids: readonly Solid[], margin: number, aimX: number, aimZ: number, avoid: number, maxLen = 24): number {
  const toAim = headingToward(aimX - x, aimZ - z)
  let best = 0, bestScore = -Infinity
  for (let i = 0; i < 24; i++) {
    const h = wrap(i * Math.PI / 12 + 0.01)
    let score = clearRun(x, z, h, circles, solids, margin, maxLen) + 3 * Math.cos(turnTo(h, toAim))
    if (!Number.isNaN(avoid) && Math.abs(turnTo(h, avoid)) < 1) score -= 8
    if (score > bestScore) { bestScore = score; best = h }
  }
  return best
}

// ---------- the safety net ----------

/** Pushes a vessel (hull `circles`, pose p) out of every solid circle it overlaps (a few passes); the speed into it is halved. Returns the biggest push (m, 0 = none). */
export function pushOut(p: { x: number; z: number; heading: number; v: number }, circles: readonly HullCircle[], solids: readonly Collider[] | readonly Solid[], passes = 3): number {
  let worst = 0
  for (let pass = 0; pass < passes; pass++) {
    let moved = false
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading)
    for (const oc of circles) {
      for (const c of solids) { // (every solid in the pass: a hull wedged between two circles is pushed by both, the second push seeing the first)
        const cx = p.x + fx * oc.off, cz = p.z + fz * oc.off, dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz), reach = oc.r + c.r
        if (d >= reach - 1e-6) continue
        const nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
        p.x += nx * (reach - d); p.z += nz * (reach - d)
        worst = Math.max(worst, reach - d)
        if (p.v * (fx * -nx + fz * -nz) > 0) p.v *= 0.5 // (heading into it)
        moved = true
      }
    }
    if (!moved) break
  }
  return worst
}

/** The deepest overlap (m) of the hull with the solids (0 = clear). */
export function maxPenetration(x: number, z: number, heading: number, circles: readonly HullCircle[], solids: readonly Solid[]): number {
  let worst = 0
  const fx = -Math.sin(heading), fz = -Math.cos(heading)
  for (const oc of circles) {
    const cx = x + fx * oc.off, cz = z + fz * oc.off
    for (const c of solids) worst = Math.max(worst, oc.r + c.r - Math.hypot(cx - c.x, cz - c.z))
  }
  return worst
}

/** The heading (sim convention) toward a direction (dx, dz). */
export const headingToward = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
/** The signed turn (rad) from heading `from` to `to`. */
export const turnTo = (from: number, to: number): number => wrap(to - from)
