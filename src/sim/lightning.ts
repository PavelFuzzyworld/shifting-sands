// Q558 S5 / Q452 (Pavel, 2026-11-27): lightning in a Fury. Pure: no engine, no DOM; its own seeded xorshift32 (not saved: a reload starts the strikes afresh). While a lightning-tier storm (TUNING.storms.tiers.*.lightning: the Fury) is
// grown to its core, a strike is scheduled every TUNING.fury.gapMin..gapMax s at a random spot in the core (src/sim/storms.ts coreSpot), NEVER aimed at the player. Each shows as a glowing ring on the ground for ringTime s (the
// warning), then the bolt falls: a ship inside the ring's radius is struck. What a strike does to the hull is the caller's (src/main.ts); NPC ships are never touched.
import { TUNING } from './tuning.ts'
import { coreSpot, stormGrowth, type Storms } from './storms.ts'
import { tierSpec } from './stormTiers.ts'

export interface Strike { id: number; x: number; z: number; /** Seconds until the bolt. */ t: number }
export interface Lightning {
  /** The storm the schedule belongs to (0 = none), the xorshift32 state (never 0), seconds to the next ring, the rings waiting for their bolt, and the strikes made (ids). */
  stormId: number
  rng: number
  next: number
  rings: Strike[]
  n: number
}
export interface LightningEvents { warned: Strike[]; struck: Strike[]; /** The ship was inside a bolt's ring. */ hit: boolean }

export const newLightning = (): Lightning => ({ stormId: 0, rng: 1, next: 0, rings: [], n: 0 })

/** The next float 0..1 of the lightning's own random state. */
export function lightningRand(L: Lightning): number {
  let x = L.rng >>> 0
  x ^= x << 13; x >>>= 0
  x ^= x >>> 17
  x ^= x << 5; x >>>= 0
  L.rng = x || 1
  return L.rng / 4294967296
}
const gap = (L: Lightning): number => TUNING.fury.gapMin + (TUNING.fury.gapMax - TUNING.fury.gapMin) * lightningRand(L)
const events: LightningEvents = { warned: [], struck: [], hit: false }

/** Advances the lightning by `dt` s of play time. `ship` = where a bolt may hit (undefined = nothing can be struck: docked, in a fight, ...). The returned object (and its arrays) is reused: read it at once. */
export function stepLightning(L: Lightning, st: Storms, dt: number, ship: { x: number; z: number } | undefined): LightningEvents {
  events.warned.length = 0; events.struck.length = 0; events.hit = false
  if (!(dt > 0)) return events
  const K = TUNING.fury
  // the storm that throws lightning: a lightning tier grown to its core
  let s = undefined as Storms['list'][number] | undefined
  for (const q of st.list) if (tierSpec(q.tier).lightning && stormGrowth(q) * tierSpec(q.tier).peak >= K.core) { s = q; break }
  if (!s) { L.stormId = 0; L.rings.length = 0; return events } // (no such storm: the rings waiting are gone with it)
  if (L.stormId !== s.id) { L.stormId = s.id; L.rng = ((s.id * 2654435761) >>> 0) | 1; for (let i = 0; i < 4; i++) lightningRand(L); L.rings.length = 0; L.next = gap(L) }
  L.next -= dt
  if (L.next <= 0) {
    const p = coreSpot(s, () => lightningRand(L)), r: Strike = { id: ++L.n, x: p.x, z: p.z, t: K.ringTime }
    L.rings.push(r); events.warned.push(r)
    L.next += gap(L)
  }
  for (let i = L.rings.length - 1; i >= 0; i--) {
    const r = L.rings[i]!
    if (r === events.warned[events.warned.length - 1]) continue // (born this tick: its ringTime has not started to run)
    r.t -= dt
    if (r.t > 0) continue
    L.rings.splice(i, 1)
    events.struck.push(r)
    if (ship && Math.hypot(ship.x - r.x, ship.z - r.z) <= K.ringRadius) events.hit = true
  }
  return events
}

/** The hull after a strike or a pick-up: `points` off, never below 1 (a storm never destroys the ship). */
export const stormHull = (hull: number, points: number): number => Math.max(Math.min(hull, 1), hull - points)
