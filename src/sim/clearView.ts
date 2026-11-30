// A clear view of a thing (Pavel 2026-11-30: "if the cliffs are blocking your screenshots, can you update the logic to check for blockers first? ray casting maybe?"). The screenshot tools and scenes
// stood the ship a fixed way out from what they wanted to show and hoped; at the pirate base the terrace's cliff came between the camera and the base. `findClearView` tries stand points all round the
// target (`directions` x `ranges`) and camera pitches, places the orbit camera the way the game does (the pole from the ship's pivot, pointing away from the target, lifted over the ground), and casts a
// ray from that eye to the target and to the ship: a ray is blocked where it dips under the ground (`groundAt` + `margin`) or crosses a big solid (`freeFraction`, the camera occlusion's rule).
// The last `stopShort` m before the target are not tested, and solids within `ignoreNear` m of it (default `stopShort`) do not count: the thing's own walls and towers (the pirate base's circles are
// flagged `occludes` with no top: they would block every ray, however high). The orbit camera looks at the ship; a target too far off that line (a base up on a terrace seen from the sand below)
// gets an `aim`: a point between the two that the camera looks at instead, so both are in the frame (main.ts's dev-only `shotAim`). It returns the best clear view (nearest to the `prefer` direction, then the lowest pitch, then the nearest stand),
// or, when none is clear, the one that sees furthest toward the target (`clear` < 1). Pure: no engine, no DOM; main.ts wires it to `__spike.clearView`. The occluders are what the caller has
// (main.ts: the streamed-in tiles' colliders), so rocks far from the ship's current place may be missing: call it from near the target.
import { buildHash, freeFraction, type Collider, type ColliderHash } from './collision.ts'

export interface Pt { x: number; y: number; z: number }

export interface ClearViewCtx {
  /** The ground's height (m) at (x, z). */
  groundAt: (x: number, z: number) => number
  /** The big solids (rocks, the mesa's faces) that block a ray, as the camera occlusion counts them. */
  occluders?: ColliderHash
  /** Can the ship stand at (x, z)? */
  canStand: (x: number, z: number) => boolean
}

export interface ClearViewOpts {
  target: Pt
  /** Stand distances (m) from the target to try. */
  ranges: readonly number[]
  /** Camera pitches (rad) to try, lowest first. */
  pitches: readonly number[]
  /** The camera pole's length (m). */
  distance: number
  /** The pivot's height over the ground at the stand (m; the camera's pivot offset). */
  pivotUp: number
  /** Half the camera's vertical field of view (rad): the ship and the target must both fit within `frame` of it from the line the camera looks along. */
  fovHalf: number
  /** The share of `fovHalf` the ship or the target may sit off the middle (default 0.8). */
  frame?: number
  /** The preferred direction out of the target (world angle atan2(dz, dx)); unset = any. */
  prefer?: number
  directions?: number
  /** How far (m) over the ground a ray must stay (default 1). */
  margin?: number
  /** The last stretch (m) before the target that is not tested (default 0). */
  stopShort?: number
  /** The camera's clearance over the ground under it (m; the game lifts it by this, default 1.5). */
  groundClearance?: number
  /** The pitch (rad) a clear view is pulled toward (default: the lowest that is clear). */
  pitchPrefer?: number
  /** Turns the pole this far (rad) off the line away from the target, so the ship stands beside the target in the frame instead of in front of it (default 0). */
  side?: number
  /** Solids whose centre lies within this many m of the target do not block (default `stopShort`). */
  ignoreNear?: number
  /** Ray step (m, default 2). */
  step?: number
  /** Big solids: the radius (m) from which a collider blocks, and its margin (the camera occlusion's tuning). */
  minRadius?: number
  occlusionMargin?: number
}

export interface ClearView {
  /** Where the ship stands, and the world angle out of the target it stands at. */
  x: number
  z: number
  angle: number
  /** The camera's world yaw (the engine's: the pole runs along (sin yaw, cos yaw)), pitch and the eye it gives. */
  yaw: number
  pitch: number
  eye: Pt
  /** Where the camera should look when the target does not fit looking at the ship (between the two), else undefined (look at the ship). */
  aim?: Pt
  /** The share of the eye-to-target ray (up to `stopShort` before it) that is free: 1 = clear. */
  clear: number
  /** The eye sees the ship's pivot (no pull-in). */
  seesShip: boolean
}

/** The share (0..1) of the way from `a` to `b` that is free: the ray stays `margin` m over the ground and crosses no big solid. The last `stopShort` m are not tested. */
export function sightFree(ctx: Pick<ClearViewCtx, 'groundAt' | 'occluders'>, a: Pt, b: Pt, o: { margin?: number; stopShort?: number; step?: number; minRadius?: number; occlusionMargin?: number } = {}): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  if (len < 1e-6) return 1
  const end = Math.max(0, 1 - (o.stopShort ?? 0) / len), step = (o.step ?? 2) / len, margin = o.margin ?? 1
  let free = end
  for (let t = step; t < end; t += step) {
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t
    if (y < ctx.groundAt(x, z) + margin) { free = t - step; break }
  }
  if (ctx.occluders) {
    const f = freeFraction(ctx.occluders, a.x, a.y, a.z, b.x, b.y, b.z, o.minRadius ?? 5, o.occlusionMargin ?? 2)
    if (f < end) free = Math.min(free, f)
  }
  return end > 0 ? Math.max(0, free / end) : 1
}

const angleGap = (a: number, b: number): number => Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI)

/** The best view of `o.target` (see the file's head), or undefined when the ship can stand nowhere tried. */
export function findClearView(ctx: ClearViewCtx, o: ClearViewOpts): ClearView | undefined {
  const n = o.directions ?? 48, T = o.target, clearance = o.groundClearance ?? 1.5, frame = (o.frame ?? 0.8) * o.fovHalf
  const rayOpts = { margin: o.margin, step: o.step, minRadius: o.minRadius, occlusionMargin: o.occlusionMargin }
  let best: ClearView | undefined, bestScore = Infinity, partial: ClearView | undefined
  const near = o.ignoreNear ?? o.stopShort ?? 0
  if (ctx.occluders && near > 0) { // the occluders less the target's own (a fresh hash: the live one is left alone)
    const keep: Collider[] = []
    for (let h: ColliderHash | undefined = ctx.occluders; h; h = h.extra) for (const c of h.all) if (Math.hypot(c.x - T.x, c.z - T.z) > near) keep.push(c)
    ctx = { ...ctx, occluders: buildHash(keep) }
  }
  for (let i = 0; i < n; i++) {
    const angle = i / n * 2 * Math.PI, ca = Math.cos(angle), sa = Math.sin(angle)
    const gap = o.prefer === undefined ? 0 : angleGap(angle, o.prefer)
    for (const r of o.ranges) {
      const x = T.x + ca * r, z = T.z + sa * r
      if (!ctx.canStand(x, z)) continue
      const pivot = { x, y: ctx.groundAt(x, z) + o.pivotUp, z }
      const yaw = Math.atan2(ca, sa) + (o.side ?? 0) // the pole points away from the target: (sin yaw, cos yaw) = (cos angle, sin angle), turned by `side`
      for (const pitch of o.pitches) {
        const c = Math.cos(pitch)
        const eye = { x: pivot.x + Math.sin(yaw) * c * o.distance, y: pivot.y + Math.sin(pitch) * o.distance, z: pivot.z + Math.cos(yaw) * c * o.distance }
        eye.y = Math.max(eye.y, ctx.groundAt(eye.x, eye.z) + clearance)
        // the camera looks at the pivot; a target off that line by more than the frame gets an aim halfway (in angle) between them, and the two must then fit within the frame either side
        const lu = Math.hypot(pivot.x - eye.x, pivot.y - eye.y, pivot.z - eye.z) || 1, lv = Math.hypot(T.x - eye.x, T.y - eye.y, T.z - eye.z) || 1
        const ux = (pivot.x - eye.x) / lu, uy = (pivot.y - eye.y) / lu, uz = (pivot.z - eye.z) / lu, vx = (T.x - eye.x) / lv, vy = (T.y - eye.y) / lv, vz = (T.z - eye.z) / lv
        const off = Math.acos(Math.max(-1, Math.min(1, ux * vx + uy * vy + uz * vz)))
        const fits = off <= 2 * frame
        const aim = fits && off > frame ? { x: eye.x + (ux + vx) * lu, y: eye.y + (uy + vy) * lu, z: eye.z + (uz + vz) * lu } : undefined
        const clear = sightFree(ctx, eye, T, { ...rayOpts, stopShort: o.stopShort })
        const seesShip = sightFree(ctx, eye, pivot, { ...rayOpts, margin: Math.min(o.margin ?? 1, 0.3), stopShort: 2 }) >= 1 // (the pivot sits only pivotUp over the ground, and a ray to it skims the dunes: a lower bar)
        const view: ClearView = { x, z, angle, yaw, pitch, eye, aim, clear: fits ? clear : 0, seesShip } // (a view that cannot frame both is only a last resort: clear 0)
        if (fits && clear >= 1 && seesShip) {
          const score = gap + 0.5 * (o.pitchPrefer === undefined ? pitch : Math.abs(pitch - o.pitchPrefer)) + 0.002 * r + (aim ? 0.3 : 0) // (looking at the ship, the way the game does, when it can)
          if (score < bestScore) { best = view; bestScore = score }
          if (o.pitchPrefer === undefined) break // a higher pitch at this stand only scores worse
        }
        if (!partial || view.clear > partial.clear || (view.clear === partial.clear && seesShip && !partial.seesShip)) partial = view
      }
    }
  }
  return best ?? partial
}
