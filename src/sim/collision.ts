// Circle colliders in a spatial hash, and the ship's collision response (M2). Pure and deterministic.
// Everything solid (wall pieces, towers, houses, docks, barrels, later rocks) is a circle on the ground plane. The ship's
// hull is three circles along its length. A hit pushes the ship out, takes the speed that went into the obstacle (with a
// little bounce) and sheds a share of the rest (TUNING.collision); the strength of the hit is reported for rumble.
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { TUNING } from './tuning.ts'
import { forward } from './axes.ts'
import type { ShipState } from './shipPhysics.ts'

export type ColliderKind = 'wall' | 'tower' | 'house' | 'dock' | 'prop' | 'rock' | 'palm' | 'ship' | 'rift'

export interface Collider {
  x: number
  z: number
  r: number
  kind: ColliderKind
  /** World height of the top of a big rock (its ground y + its model height x scale): the camera is not pulled in by it when the pole passes above (`freeFraction`). Unset = always counts. */
  top?: number
  /** The circles of one big rock share a group: the ship's hit uses the blend of their normals, so sliding along the rock is smooth across the seams between circles (Q228). */
  /** Pulls the camera in (`freeFraction`) whatever its radius: the mesa's 3 m face circles. Everything else occludes only by radius (`minRadius`): tents, log stacks, the obelisk and small boulders do not. */
  occludes?: boolean
  group?: number
  /** A moving collider (a trade ship's hull circle, Q213): its velocity (m/s). The ship's hit uses its velocity RELATIVE to this one, so a ship ramming a stopped player still pushes it out and counts as a hit. Unset = at rest. */
  vx?: number
  vz?: number
  /** Who owns a moving collider when it matters (Q312): 'train0' / 'train1' for a train car's circles. Unset = nobody in particular. */
  owner?: string
}

export interface ColliderHash {
  readonly cell: number
  readonly cells: Map<number, Collider[]>
  /** Every collider in the hash (kept current by addColliders / removeColliders). */
  readonly all: Collider[]
  /** A second hash searched with this one: the streamed props' hash layered over the villages' (see `layered`). */
  readonly extra?: ColliderHash
}

const key = (ix: number, iz: number): number => (ix + 32768) * 65536 + (iz + 32768)

/** Hashes colliders into square cells of `cell` metres; a collider is listed in every cell its box touches. */
export function buildHash(colliders: readonly Collider[], cell = 8): ColliderHash {
  const h: ColliderHash = { cell, cells: new Map<number, Collider[]>(), all: [] }
  addColliders(h, colliders)
  return h
}

/** Adds colliders to a hash (streamed props come and go with their tiles). */
export function addColliders(h: ColliderHash, colliders: readonly Collider[]): void {
  const { cell, cells } = h
  for (const c of colliders) {
    h.all.push(c)
    const x0 = Math.floor((c.x - c.r) / cell), x1 = Math.floor((c.x + c.r) / cell)
    const z0 = Math.floor((c.z - c.r) / cell), z1 = Math.floor((c.z + c.r) / cell)
    for (let ix = x0; ix <= x1; ix++)
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz)
        const list = cells.get(k)
        if (list) list.push(c)
        else cells.set(k, [c])
      }
  }
}

/** Removes colliders (the same objects that were added) from a hash; empty cells are dropped. */
export function removeColliders(h: ColliderHash, colliders: readonly Collider[]): void {
  const gone = new Set(colliders)
  const { cell, cells } = h
  for (const c of colliders) {
    const x0 = Math.floor((c.x - c.r) / cell), x1 = Math.floor((c.x + c.r) / cell)
    const z0 = Math.floor((c.z - c.r) / cell), z1 = Math.floor((c.z + c.r) / cell)
    for (let ix = x0; ix <= x1; ix++)
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz)
        const list = cells.get(k)
        if (!list) continue
        const rest = list.filter((o) => !gone.has(o))
        if (rest.length) cells.set(k, rest)
        else cells.delete(k)
      }
  }
  let w = 0
  for (const c of h.all) if (!gone.has(c)) h.all[w++] = c
  h.all.length = w
}

/** `base` with `extra` searched too (neither is changed): the villages' hash plus the streaming props' hash. */
export const layered = (base: ColliderHash | undefined, extra: ColliderHash): ColliderHash => (base ? { ...base, extra } : extra)

/** Several hashes searched as one, first to last (e.g. villages, streamed props, the trade ships near the player); missing ones are skipped. Undefined if there are none. */
export function chained(...hashes: (ColliderHash | undefined)[]): ColliderHash | undefined {
  let out: ColliderHash | undefined
  for (let i = hashes.length - 1; i >= 0; i--) { const h = hashes[i]; if (h) out = out ? layered(h, out) : h }
  return out
}

/** Colliders whose cells touch the circle (x, z, r): candidates, each once; the caller tests the exact overlap. */
export function nearby(h: ColliderHash, x: number, z: number, r: number): Collider[] {
  const out = new Set<Collider>()
  const x0 = Math.floor((x - r) / h.cell), x1 = Math.floor((x + r) / h.cell)
  const z0 = Math.floor((z - r) / h.cell), z1 = Math.floor((z + r) / h.cell)
  for (let ix = x0; ix <= x1; ix++)
    for (let iz = z0; iz <= z1; iz++) for (const c of h.cells.get(key(ix, iz)) ?? []) out.add(c)
  if (h.extra) for (const c of nearby(h.extra, x, z, r)) out.add(c)
  return [...out]
}

/** Is the collider a rock whose top lies below the ground under the hull circle at (x, z) (Pavel 2026-11-13: a high dune hides a rock, and its invisible circle still stopped the ship)? A collider without a `top` always counts. The ground has to clear the top by TUNING.collision.buriedMargin. */
export const buried = (o: Collider, groundOf: ((x: number, z: number) => number) | undefined, x: number, z: number): boolean =>
  groundOf !== undefined && o.top !== undefined && groundOf(x, z) > o.top + TUNING.collision.buriedMargin

/**
 * Q681 slice 4: a collider that comes out of the drifting sand under a hull must not shove it out by up to a rock's radius in one tick. `mem.overBuried` holds the colliders a hull overlapped while they
 * were buried; they stay ignored while it still overlaps them and count again once it is clear (`pruneOverBuried`). True = ignore `o` now. Keyed by place and size (a collider list rebuilt each tick, the
 * pirates' wrecks, keeps its memory).
 */
export interface BuriedMemory { overBuried?: Map<string, Collider> }
const buriedKey = (o: Collider): string => `${o.x},${o.z},${o.r}`
export function ignoreBuried(mem: BuriedMemory, o: Collider, isBuried: boolean, overlapping: boolean): boolean {
  if (isBuried) {
    if (overlapping) { const m = (mem.overBuried ??= new Map()); m.set(buriedKey(o), o); if (m.size > 32) m.delete(m.keys().next().value!) } // (a cap: an NPC's memory is only ever pruned when it meets the collider again)
    return true
  }
  if (!mem.overBuried?.size) return false
  const k = buriedKey(o)
  if (!mem.overBuried.has(k)) return false
  if (overlapping) return true
  mem.overBuried.delete(k)
  return false
}
/** Forgets the remembered colliders no circle (x, z, r) overlaps any more. */
export function pruneOverBuried(mem: BuriedMemory, circles: readonly (readonly [number, number])[], r: number): void {
  if (!mem.overBuried?.size) return
  for (const [k, o] of mem.overBuried) if (!circles.some(([x, z]) => Math.hypot(x - o.x, z - o.z) < r + o.r)) mem.overBuried.delete(k)
}
export const isOverBuried = (mem: BuriedMemory, o: Collider): boolean => !!mem.overBuried?.size && mem.overBuried.has(buriedKey(o))

/** The player's hull circles (offsets along the heading, radius): the sand ship's three (TUNING.collision), the dinghy's one (Q374, TUNING.dinghy) or the sailboat's two (Q403, TUNING.sailboat). */
export const hullOf = (s: { dinghy?: boolean; sailboat?: boolean; tier?: 'shipSmall' | 'shipLarge' }): { radius: number; offs: readonly number[] } => {
  if (s.dinghy) return { radius: TUNING.dinghy.radius, offs: [0] }
  if (s.sailboat) return { radius: TUNING.sailboat.radius, offs: TUNING.sailboat.circles }
  const k = s.tier ? MODEL_FOOTPRINTS[TUNING.tiers[s.tier].model]!.size[2]! / MODEL_FOOTPRINTS['ship-medium']!.size[2]! : 1 // (Q497: the small and large ships' circles are the medium one's, stretched to their length)
  return { radius: TUNING.collision.hullRadius, offs: [TUNING.collision.hullSpacing * k, 0, -TUNING.collision.hullSpacing * k] }
}

/** Q497: the ship tier the player sails (set by main.ts when the vessel changes): the docking planners (autodock.ts hullAt, which the train lock uses too) have poses without a vessel, so they ask for the player's stretched circles here. */
let playerTier: 'shipSmall' | 'shipLarge' | undefined
export const setPlayerTier = (t: 'shipSmall' | 'shipLarge' | undefined): void => { playerTier = t }
/** The offsets of the player's sand-ship hull circles along its heading (bow, middle, stern), stretched for the small and large ships. */
export const playerShipOffs = (): readonly number[] => hullOf({ tier: playerTier }).offs

/** The centres of the ship's hull circles in the world (bow, middle, stern; the dinghy: its one). */
export function hullCentres(s: ShipState): [number, number][] {
  const { offs } = hullOf(s)
  const [fx, fz] = forward(s.heading)
  return offs.map((o): [number, number] => [s.x + fx * o, s.z + fz * o])
}

/**
 * Pushes the ship out of everything it overlaps and applies the hit to its velocity. Returns the impact speed (m/s into the
 * obstacle, 0 when nothing was hit or the ship was already moving away). A palm hit at TUNING.trees.breakSpeed or more is not an
 * obstacle: it is listed in `s.broken` (reset every call) for the caller to fell, and adds a share of the speed to `s.shed`.
 */
export function resolveShip(h: ColliderHash, s: ShipState, dt = 1 / 60, groundOf?: (x: number, z: number) => number): number {
  const C = TUNING.collision, H = hullOf(s)
  let impact = 0, scrape = 0 // scrape: the fastest speed ALONG a static obstacle this tick (the sliding sound, Q195)
  const [fx, fz] = forward(s.heading)
  const broken: Collider[] = []
  s.broken = broken
  s.rift = undefined
  const speed0 = Math.hypot(s.vx, s.vz)
  if (s.shipCool) s.shipCool = Math.max(0, s.shipCool - dt)
  let shipImpact = 0, shipContact = false
  const breaks = speed0 + (s.shed ?? 0) >= TUNING.trees.breakSpeed // decided once per tick; the speed still pending to be shed counts, so a palm in a burst never turns solid halfway
  let passes = 3
  for (let pass = 0; pass < passes; pass++) {
    let moved = false
    for (const off of H.offs) {
      const cx = s.x + fx * off, cz = s.z + fz * off
      const near = nearby(h, cx, cz, H.radius)
      if (near.some((o) => o.kind === 'ship')) { passes = 8; near.sort((p, q) => +(p.kind === 'ship') - +(q.kind === 'ship')) } // pinned between a ship and something static: more passes, and the ship is resolved last so it wins cleanly (the static one is only overlapped by what does not fit)
      for (const o of near) {
        const dx = cx - o.x, dz = cz - o.z
        const d = Math.hypot(dx, dz), reach = H.radius + o.r
        if (d >= reach) continue
        if (ignoreBuried(s, o, buried(o, groundOf, cx, cz), true)) continue // a dune covers the rock where the hull is (Q681: or covered it when the hull came over it, and the hull is still on it)
        if (o.kind === 'palm' && breaks) { // a fast ship tears the palm down: no push-out, a little speed lost, once per palm
          if (!broken.includes(o)) {
            broken.push(o)
            s.shed = (s.shed ?? 0) + TUNING.trees.slowdown * speed0 // shed over the next fractions of a second (stepShip), not now
          }
          continue
        }
        let nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
        let pen = reach - d
        if (o.group !== undefined) { // one rock's circles: the normal is the penetration-weighted blend of every circle of the group the hull overlaps, the push-out the deepest
          let bx = 0, bz = 0, deep = 0
          for (const q of near) {
            if (q.group !== o.group || buried(q, groundOf, cx, cz) || isOverBuried(s, q)) continue // (Q681: a rock's mound circles have their own, lower tops: one buried under the sand here must not push)
            const qx = cx - q.x, qz = cz - q.z, qd = Math.hypot(qx, qz), qp = H.radius + q.r - qd
            if (qp <= 0 || qd < 1e-6) continue
            bx += qx / qd * qp; bz += qz / qd * qp
            deep = Math.max(deep, qp)
          }
          const bl = Math.hypot(bx, bz)
          if (bl > 1e-9) { nx = bx / bl; nz = bz / bl; pen = deep }
        }
        s.x += nx * pen
        s.z += nz * pen
        moved = true
        const ovx = o.vx ?? 0, ovz = o.vz ?? 0 // a moving collider (a trade ship): the hit is by the velocity relative to it
        const vn = (s.vx - ovx) * nx + (s.vz - ovz) * nz
        if (o.kind !== 'ship') { const tx = (s.vx - ovx) - vn * nx, tz = (s.vz - ovz) - vn * nz; scrape = Math.max(scrape, Math.hypot(tx, tz)) } // before the velocity changes
        if (o.kind === 'ship') { shipContact = true; if (vn < 0) shipImpact = Math.max(shipImpact, -vn) }
        if (o.kind === 'rift' && -vn > TUNING.rifts.swallowMin && speed0 >= TUNING.rifts.swallowSpeed && (!s.rift || -vn > s.rift.vn)) s.rift = { x: cx - nx * H.radius, z: cz - nz * H.radius, nx, nz, vn: -vn } // Q758: fast into a rift's lip: the caller swallows the ship (the bounce below still happens: a swallow it does not take, e.g. a docked ship, behaves as before)
        if (vn < 0) {
          if (o.kind !== 'ship') impact = Math.max(impact, -vn)
          // Sliding (Q229): only the speed INTO the rock is removed. A scrape (impact under slideBelow) is a pure slide: no bounce, nothing lost along the
          // rock; the bounce and the share shed fade in up to full at twice slideBelow, then follow the impact as before.
          const hard = Math.min(1, Math.max(0, (-vn - C.slideBelow) / C.slideBelow))
          s.vx -= (1 + C.bounce * hard) * vn * nx
          s.vz -= (1 + C.bounce * hard) * vn * nz
          const keep = 1 - C.speedLossOnHit * Math.min(1, -vn / C.fullImpact) * hard
          s.vx = ovx + (s.vx - ovx) * keep
          s.vz = ovz + (s.vz - ovz) * keep
        }
        break // the circle moved: re-test it against the rest on the next pass
      }
    }
    if (!moved) break
  }
  if (shipContact) { // pinned between a ship and something static: the ship has the last word, so the hull is never left inside it (the static obstacle is overlapped by what does not fit)
    for (let k = 0; k < 4; k++)
      for (const off of H.offs) {
        const cx = s.x + fx * off, cz = s.z + fz * off
        for (const o of nearby(h, cx, cz, H.radius)) {
          if (o.kind !== 'ship') continue
          const dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz), reach = H.radius + o.r
          if (d >= reach) continue
          const nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
          s.x += nx * (reach - d); s.z += nz * (reach - d)
        }
      }
  }
  // A ship hit is reported once per contact, and the bounces off a wall or rock that follow it (pinned) are part of the same contact: nothing more is reported until shipHitGap seconds after the last contact.
  if (shipContact) {
    impact = s.shipCool ? 0 : Math.max(impact, shipImpact)
    s.shipCool = Math.max(s.shipCool ?? 0, C.shipHitGap)
  } else if (s.shipCool) impact = 0
  s.scrape = scrape
  pruneOverBuried(s, hullCentres(s), H.radius)
  if (C.molassesRange > 0) molasses(h, s, dt, groundOf)
  return impact
}

/** Q243: the soft zone round rocks. Per hull circle the rock circle with the smallest gap inside `molassesRange` eases the speed into it away (the deeper, the stronger). */
function molasses(h: ColliderHash, s: ShipState, dt: number, groundOf?: (x: number, z: number) => number): void {
  const C = TUNING.collision, H = hullOf(s)
  const [fx, fz] = forward(s.heading)
  let tBest = 0, nx = 0, nz = 0
  for (const off of H.offs) {
    const cx = s.x + fx * off, cz = s.z + fz * off
    for (const o of nearby(h, cx, cz, H.radius + C.molassesRange)) {
      if (o.kind !== 'rock') continue
      const dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz)
      const gap = d - H.radius - o.r
      if (gap >= C.molassesRange || d < 1e-6 || buried(o, groundOf, cx, cz) || isOverBuried(s, o)) continue
      const t = 1 - Math.max(0, gap) / C.molassesRange
      if (t > tBest) { tBest = t; nx = dx / d; nz = dz / d }
    }
  }
  if (tBest <= 0) return
  const vn = s.vx * nx + s.vz * nz
  const k = tBest * tBest
  if (vn < 0) { const eat = 1 - Math.exp(-C.molassesNormal * k * dt); s.vx -= vn * nx * eat; s.vz -= vn * nz * eat }
  if (vn < 0) { const drag = Math.exp(-C.molassesTangent * k * dt); s.vx *= drag; s.vz *= drag } // only while closing in: sailing along or away from a rock is not slowed (Q229 slide)
}

/**
 * Camera occlusion: how much of the way from the ship (sx, sy, sz) to the wanted camera position (cx, cy, cz) is free of big solids,
 * as a fraction 0..1 (1 = all of it). Only colliders of radius `minRadius` or more, or flagged `occludes` (the mesa's 3 m cube circles), count (the big rocks: scattered ones, the wall and
 * the giants of the rock islands; village walls, towers and palms are small or low enough to look over), each grown by `margin`, and a
 * rock only counts when the pole is BELOW its top (`Collider.top`) where it enters the circle (a camera above a low rock is not pulled in). A ship inside a circle gives 0.
 */
export function freeFraction(h: ColliderHash, sx: number, sy: number, sz: number, cx: number, cy: number, cz: number, minRadius: number, margin: number): number {
  const dx = cx - sx, dz = cz - sz, a = dx * dx + dz * dz
  if (a < 1e-9) return 1
  let best = 1
  // Only the colliders whose cells touch the pole's box (grown by the margin) can matter: not every collider of every live tile (Q473: forests hold hundreds more).
  const seen = new Set<Collider>()
  for (let layer: ColliderHash | undefined = h; layer; layer = layer.extra) {
    const x0 = Math.floor((Math.min(sx, cx) - margin) / layer.cell), x1 = Math.floor((Math.max(sx, cx) + margin) / layer.cell)
    const z0 = Math.floor((Math.min(sz, cz) - margin) / layer.cell), z1 = Math.floor((Math.max(sz, cz) + margin) / layer.cell)
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) for (const o of layer.cells.get(key(ix, iz)) ?? []) seen.add(o)
  }
  for (const o of seen) {
      if (!o.occludes && (o.kind === 'palm' || o.r < minRadius) || o.kind === 'ship' || o.kind === 'rift') continue // (Q473: a forest's edge trees are 'palm' colliders flagged `occludes`) a rift's circles are a hole in the ground, not a wall: they never pull the camera in // Q241 stage 3: the mesa's cube circles are 3 m but flagged `occludes`
      const fx = sx - o.x, fz = sz - o.z, R = o.r + margin
      const b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - R * R
      const disc = b * b - 4 * a * c
      if (disc < 0) continue
      const sq = Math.sqrt(disc), t0 = (-b - sq) / (2 * a), t1 = (-b + sq) / (2 * a)
      if (t1 < 0 || t0 > 1) continue // behind the ship or beyond the camera
      const t = Math.max(0, t0)
      if (o.top !== undefined && sy + (cy - sy) * t > o.top) continue // the pole passes over it
      best = Math.min(best, t)
    }
  return best
}
