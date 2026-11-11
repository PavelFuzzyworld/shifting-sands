// Circle colliders in a spatial hash, and the ship's collision response (M2). Pure and deterministic.
// Everything solid (wall pieces, towers, houses, docks, barrels, later rocks) is a circle on the ground plane. The ship's
// hull is three circles along its length. A hit pushes the ship out, takes the speed that went into the obstacle (with a
// little bounce) and sheds a share of the rest (TUNING.collision); the strength of the hit is reported for rumble.
import { TUNING } from './tuning.ts'
import { forward } from './axes.ts'
import type { ShipState } from './shipPhysics.ts'

export type ColliderKind = 'wall' | 'tower' | 'house' | 'dock' | 'prop' | 'rock' | 'palm'

export interface Collider {
  x: number
  z: number
  r: number
  kind: ColliderKind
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

/** The centres of the ship's hull circles in the world (bow, middle, stern). */
export function hullCentres(s: ShipState): [number, number][] {
  const { hullSpacing } = TUNING.collision
  const [fx, fz] = forward(s.heading)
  return [hullSpacing, 0, -hullSpacing].map((o): [number, number] => [s.x + fx * o, s.z + fz * o])
}

/**
 * Pushes the ship out of everything it overlaps and applies the hit to its velocity. Returns the impact speed (m/s into the
 * obstacle, 0 when nothing was hit or the ship was already moving away). A palm hit at TUNING.trees.breakSpeed or more is not an
 * obstacle: it is listed in `s.broken` (reset every call) for the caller to fell, and adds a share of the speed to `s.shed`.
 */
export function resolveShip(h: ColliderHash, s: ShipState): number {
  const C = TUNING.collision
  let impact = 0
  const [fx, fz] = forward(s.heading)
  const broken: Collider[] = []
  s.broken = broken
  const speed0 = Math.hypot(s.vx, s.vz)
  const breaks = speed0 + (s.shed ?? 0) >= TUNING.trees.breakSpeed // decided once per tick; the speed still pending to be shed counts, so a palm in a burst never turns solid halfway
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const off of [C.hullSpacing, 0, -C.hullSpacing]) {
      const cx = s.x + fx * off, cz = s.z + fz * off
      for (const o of nearby(h, cx, cz, C.hullRadius)) {
        const dx = cx - o.x, dz = cz - o.z
        const d = Math.hypot(dx, dz), reach = C.hullRadius + o.r
        if (d >= reach) continue
        if (o.kind === 'palm' && breaks) { // a fast ship tears the palm down: no push-out, a little speed lost, once per palm
          if (!broken.includes(o)) {
            broken.push(o)
            s.shed = (s.shed ?? 0) + TUNING.trees.slowdown * speed0 // shed over the next fractions of a second (stepShip), not now
          }
          continue
        }
        const nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
        const pen = reach - d
        s.x += nx * pen
        s.z += nz * pen
        moved = true
        const vn = s.vx * nx + s.vz * nz
        if (vn < 0) {
          impact = Math.max(impact, -vn)
          s.vx -= (1 + C.bounce) * vn * nx
          s.vz -= (1 + C.bounce) * vn * nz
          const keep = 1 - C.speedLossOnHit * Math.min(1, -vn / C.fullImpact)
          s.vx *= keep
          s.vz *= keep
        }
        break // the circle moved: re-test it against the rest on the next pass
      }
    }
    if (!moved) break
  }
  return impact
}
