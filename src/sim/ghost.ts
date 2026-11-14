// The ghost ship (Q267): a pale, see-through ship that haunts the open water every night. It is supernatural, so it is NOT steered and not part of the
// traffic: its place is a pure function of the seed and the clock (no state), it has no collision and no wake.
// The night is cut into HAUNTS of TUNING.ghost.hauntSeconds each (slot = floor((time - sunset) / hauntSeconds) within a night key = which sunset it follows). Every haunt has
// its own straight drift: stream(seed, 'ghost:<key>:<slot>') picks a start on open water at least TUNING.ghost.villageClear metres from every village and a heading; the
// path must pass `isOpen` every 10 m. If no try of 40 gives the whole length, the best one is used for as long as it stays open (the ghost then lingers at its end): a
// haunt ALWAYS has a ghost, so the ghost is always around at night (Pavel 2026-11-13). It shows from daylight.night >= nightMin, faded in with the night and faded out
// with the distance to the player. A player who comes within vanishNear metres drives it away: it is gone for the rest of THAT haunt and returns, somewhere else, when the
// next haunt begins (the caller keeps the `banished` set of haunt keys; not saved).
import { dayMoments, daylightAt } from './daylight.ts'
import { stream } from './rng.ts'
import { isOpen } from './routes.ts'
import { placementAt } from './traffic.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'

export interface Ghost {
  x: number
  z: number
  /** Sim heading (it faces the way it drifts). */
  heading: number
  /** 0..TUNING.ghost.alpha: the night fade times the distance fade. */
  alpha: number
  /** Which haunt it is (`hauntKey`: night key x 1000 + slot): the key of the banished set. */
  nightKey: number
  /** The ground-following height, pitch and roll (traffic.ts `placementAt`), for the view. */
  y: number
  pitch: number
  roll: number
}

/** A night's drift: where it starts at the first moment of the night (sunset), the unit direction, the heading and the length. */
export interface GhostPlan { x0: number; z0: number; dx: number; dz: number; heading: number; length: number }

/** The key of the night a time belongs to: nights run from one sunset to the next (the dark hours after midnight belong to the night that began the evening before). */
export const nightKeyAt = (timeOfDay: number): number => Math.floor((timeOfDay - dayMoments().sunset) / TUNING.day.length)
/** The time (s, on the clock that keeps counting up) at which night `key` begins (sunset). */
export const nightStart = (key: number): number => dayMoments().sunset + key * TUNING.day.length
/** Seconds from sunset to the next sunrise. */
const nightSeconds = (): number => { const m = dayMoments(); return TUNING.day.length - (m.sunset - m.sunrise) }
/** The night a time belongs to for the ghost: `nightKeyAt`, except that the dusk BEFORE a sunset (the night level is already past nightMin there, about 1 s early with the stock numbers) belongs to the night that is about to begin, not to the one that ended at the last sunrise (whose last haunt would otherwise show as a stray ghost). */
export const ghostNightKeyAt = (timeOfDay: number): number => {
  const m = dayMoments(), key = nightKeyAt(timeOfDay)
  return timeOfDay - nightStart(key) > nightSeconds() + (m.sunset - m.sunrise) / 2 ? key + 1 : key // past the middle of the day: the coming night
}
/** The haunt a time belongs to within its night (0, 1, 2, ...): slot 0 for the dusk before the night begins. */
export const slotAt = (timeOfDay: number): number => Math.max(0, Math.floor((timeOfDay - nightStart(ghostNightKeyAt(timeOfDay))) / TUNING.ghost.hauntSeconds))
/** The time at which haunt `slot` of night `key` begins. */
export const slotStart = (key: number, slot: number): number => nightStart(key) + slot * TUNING.ghost.hauntSeconds
/** The key of one haunt in the `banished` set (slots stay below 1000). */
export const hauntKey = (key: number, slot: number): number => key * 1000 + slot

const STEP = 10
const TRIES = 40
const plans = new Map<string, GhostPlan>()

/** How far a straight drift from (x0, z0) along (dx, dz) stays on open water, up to `max` metres (in steps of 10 m). */
function openLength(seed: number, x0: number, z0: number, dx: number, dz: number, max: number): number {
  let s = 0
  while (s + STEP <= max && isOpen(seed, x0 + dx * (s + STEP), z0 + dz * (s + STEP))) s += STEP
  return s
}

/** The drift of haunt `slot` of night `key`, cached. Always exists (the length may be short where the water is tight). Pure (deterministic from the seed, the key, the slot and the tuning). */
export function ghostPlan(seed: number, key: number, slot = 0): GhostPlan {
  const cacheKey = `${seed}|${key}|${slot}|${TUNING.ghost.speed}|${TUNING.ghost.villageClear}|${TUNING.ghost.hauntSeconds}|${TUNING.day.length}`
  const hit = plans.get(cacheKey)
  if (hit) return hit
  const G = TUNING.ghost, W = TUNING.world, rng = stream(seed, `ghost:${key}:${slot}`), villages = placeVillages(seed)
  const lim = W.size / 2 - W.rimWidth - 40, want = Math.min(G.speed * G.hauntSeconds, G.speed * nightSeconds())
  let best: GhostPlan | undefined
  for (let tries = 0; tries < TRIES; tries++) {
    const x0 = (rng() * 2 - 1) * lim, z0 = (rng() * 2 - 1) * lim, a = rng() * Math.PI * 2
    if (villages.some((v) => Math.hypot(v.cx - x0, v.cz - z0) < G.villageClear) || !isOpen(seed, x0, z0)) continue
    const dx = Math.cos(a), dz = Math.sin(a), length = openLength(seed, x0, z0, dx, dz, want)
    if (!best || length > best.length) best = { x0, z0, dx, dz, heading: Math.atan2(-dx, -dz), length }
    if (length >= want) break
  }
  // (no start found at all in 40 tries is not a case of any world seen: fall back to the world's middle, which is open water on no seed's village but costs nothing)
  const plan = best ?? { x0: 0, z0: 0, dx: 1, dz: 0, heading: Math.atan2(-1, 0), length: 0 }
  if (plans.size > 64) plans.clear()
  plans.set(cacheKey, plan)
  return plan
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/**
 * The ghost at `timeOfDay` as seen from `player`, or undefined (daytime, banished for this haunt, or inside the vanish range). Mutates `banished`: a player within
 * TUNING.ghost.vanishNear metres adds the haunt's key to it, and the ghost stays gone until the next haunt, which places it elsewhere.
 */
export function ghostAt(seed: number, timeOfDay: number, player: { x: number; z: number }, banished: Set<number>): Ghost | undefined {
  const G = TUNING.ghost, night = daylightAt(timeOfDay).night
  if (night < G.nightMin) return undefined
  const key = ghostNightKeyAt(timeOfDay), slot = slotAt(timeOfDay), hk = hauntKey(key, slot)
  if (banished.has(hk)) return undefined
  const plan = ghostPlan(seed, key, slot)
  const s = Math.max(0, Math.min(plan.length, G.speed * (timeOfDay - slotStart(key, slot))))
  const x = plan.x0 + plan.dx * s, z = plan.z0 + plan.dz * s, d = Math.hypot(x - player.x, z - player.z)
  if (d < G.vanishNear) { banished.add(hk); return undefined }
  const alpha = G.alpha * clamp01((night - G.nightMin) / 0.2) * clamp01((d - G.vanishNear) / Math.max(1, G.fadeFar - G.vanishNear))
  const p = placementAt(seed, { x, z, heading: plan.heading, vx: plan.dx * G.speed, vz: plan.dz * G.speed }, 'ghost')
  return { x, z, heading: plan.heading, alpha, nightKey: hk, y: p.y, pitch: p.pitch, roll: p.roll }
}
