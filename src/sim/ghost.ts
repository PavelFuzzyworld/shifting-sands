// The ghost ship (Q267, Q293): a pale, see-through ship that haunts the open water every night. It is supernatural, so it is NOT steered and not part of the traffic, has no
// collision and no wake. Since Q293 it is a small piece of STATE (`GhostState`, saved with the villagers' agents) stepped by `stepGhost`, not a function of the clock: when the night
// level reaches TUNING.ghost.nightMin a HAUNT begins (the state's counter `n` numbers them): stream(seed, `ghost:${n}`) picks a start on open water at least TUNING.ghost.villageClear
// metres from every village and a heading, and the ghost drifts along that straight line at TUNING.ghost.speed (the path must pass `isOpen` every 10 m; if no try of 40 gives the whole length
// the best one is used for as long as it stays open and the ghost then lingers at its end: a haunt ALWAYS has a ghost, so it is always around at night, Pavel 2026-11-13). A haunt lasts
// TUNING.ghost.hauntSeconds, then the next one begins elsewhere; day ends the haunt. A player who comes within vanishNear metres drives it away: it is gone for the rest of THAT haunt
// (`banished`) and returns, somewhere else, with the next one. `ghostView` reads the state for the renderer (alpha: the night fade times the distance fade times the haunt's time fade in/out). Pure.
import { dayMoments, daylightAt } from './daylight.ts'
import { stream } from './rng.ts'
import { isOpenBoatSteer as isOpen } from './openSteer.ts' // (Q518: NPC boats also keep out of the pirate line's cut-off region; Q238: and of the houseboat villages)
import { placementAt } from './traffic.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'

export interface Ghost {
  x: number
  z: number
  /** Sim heading (it faces the way it drifts). */
  heading: number
  /** 0..TUNING.ghost.alpha: the night fade times the distance fade times the time fade. */
  alpha: number
  /** Which haunt it is (the state's counter). */
  haunt: number
  /** The ground-following height, pitch and roll (traffic.ts `placementAt`), for the view. */
  y: number
  pitch: number
  roll: number
}

/** A haunt's drift: where it starts, the unit direction, the heading and the length (m, how far it stays on open water, up to speed x hauntSeconds). */
export interface GhostPlan { x0: number; z0: number; dx: number; dz: number; heading: number; length: number }

/** The state of the haunting: `n` counts the haunts so far (the plan of haunt n is `ghostPlan(seed, n)`); while `active`, `s` metres were drifted in `t` seconds of the haunt; `banished`: the player drove it away for the rest of this haunt. */
export interface GhostState { n: number; active: boolean; s: number; t: number; banished: boolean; /** A scene's haunt (noSpawnClear): visible from its first tick, no fade-in (the scene puts the player on its path on purpose). */ still?: boolean }
export const newGhostState = (): GhostState => ({ n: 0, active: false, s: 0, t: 0, banished: false })

/** Seconds from sunset to the next sunrise. */
const nightSeconds = (): number => { const m = dayMoments(); return TUNING.day.length - (m.sunset - m.sunrise) }

const STEP = 10
const TRIES = 40
const plans = new Map<string, GhostPlan>()

/** How far a straight drift from (x0, z0) along (dx, dz) stays on open water, up to `max` metres (in steps of 10 m). */
function openLength(seed: number, x0: number, z0: number, dx: number, dz: number, max: number): number {
  let s = 0
  while (s + STEP <= max && isOpen(seed, x0 + dx * (s + STEP), z0 + dz * (s + STEP))) s += STEP
  return s
}

/** The drift of haunt `n`, cached. Always exists (the length may be short where the water is tight). Pure (deterministic from the seed, n and the tuning). */
export function ghostPlan(seed: number, n: number): GhostPlan {
  const cacheKey = `${seed}|${n}|${TUNING.ghost.speed}|${TUNING.ghost.villageClear}|${TUNING.ghost.hauntSeconds}|${TUNING.day.length}`
  const hit = plans.get(cacheKey)
  if (hit) return hit
  const G = TUNING.ghost, W = TUNING.world, rng = stream(seed, `ghost:${n}`), villages = placeVillages(seed)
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

const placeOf = (st: GhostState, seed: number): { x: number; z: number; plan: GhostPlan } => {
  const plan = ghostPlan(seed, st.n), s = Math.max(0, Math.min(plan.length, st.s))
  return { x: plan.x0 + plan.dx * s, z: plan.z0 + plan.dz * s, plan }
}

/** Spawn clearance: a haunt whose first `spawnClear` metres of path pass within `spawnClear` m of the player begins banished, so nothing is ever born in the player's sight (a ghost that pops in ahead of the player was Pavel's bug 2026-11-14). `opts.noSpawnClear`: test scenes that place the player on the path on purpose. */
function beginHaunt(st: GhostState, seed: number, player: { x: number; z: number }, opts?: { noSpawnClear?: boolean }): void {
  const C = TUNING.ghost.spawnClear
  st.still = !!opts?.noSpawnClear || undefined
  if (opts?.noSpawnClear || C <= 0) return
  const plan = ghostPlan(seed, st.n), len = Math.min(plan.length, C)
  const along = Math.max(0, Math.min(len, (player.x - plan.x0) * plan.dx + (player.z - plan.z0) * plan.dz)) // the path point nearest the player
  if (Math.hypot(plan.x0 + plan.dx * along - player.x, plan.z0 + plan.dz * along - player.z) < C) st.banished = true
}

/** The time fade of a haunt `t` seconds old: rises over fadeIn from its start, falls over fadeOut before its end, so a haunt appears and dissolves and never pops. */
export const hauntFade = (t: number): number => { const G = TUNING.ghost; return Math.min(clamp01(t / Math.max(1e-6, G.fadeIn)), clamp01((G.hauntSeconds - t) / Math.max(1e-6, G.fadeOut))) }

/**
 * Runs the haunting `dt` seconds on (the caller passes the world's dt: 0 while the time is frozen, so nothing moves). `now` is the clock (only for the night level), `player` the ship's
 * place. Night (daylight.night >= nightMin) starts a haunt; day ends it and the next night starts the next one; a haunt ends after hauntSeconds. A player within vanishNear metres of the
 * ghost banishes it for the rest of the haunt. Mutates `st`.
 */
export function stepGhost(st: GhostState, seed: number, now: number, dt: number, player: { x: number; z: number }, opts?: { noSpawnClear?: boolean }): void {
  const G = TUNING.ghost, night = daylightAt(now).night
  if (night < G.nightMin) { if (st.active) { st.active = false; st.n++ } return } // day: the haunt ends, the next night brings a new one
  if (!st.active) { st.active = true; st.s = 0; st.t = 0; st.banished = false; beginHaunt(st, seed, player, opts) }
  st.t += dt
  if (st.t >= G.hauntSeconds) { st.n++; st.s = 0; st.t = 0; st.banished = false; beginHaunt(st, seed, player, opts) } // the next haunt, somewhere else
  const plan = ghostPlan(seed, st.n)
  st.s = Math.min(plan.length, G.speed * st.t)
  if (!st.banished) { const p = placeOf(st, seed); if (Math.hypot(p.x - player.x, p.z - player.z) < G.vanishNear) st.banished = true }
}

/** The ghost as seen from `player` at night level `night`, or undefined (not haunting, banished for this haunt, or night below nightMin). Pure read: `stepGhost` does the banishing. */
export function ghostView(st: GhostState, seed: number, night: number, player: { x: number; z: number }): Ghost | undefined {
  const G = TUNING.ghost
  if (!st.active || st.banished || night < G.nightMin) return undefined
  const { x, z, plan } = placeOf(st, seed), d = Math.hypot(x - player.x, z - player.z)
  const alpha = G.alpha * clamp01((night - G.nightMin) / 0.2) * clamp01((d - G.vanishNear) / Math.max(1, G.fadeFar - G.vanishNear)) * (st.still ? 1 : hauntFade(st.t))
  const p = placementAt(seed, { x, z, heading: plan.heading, vx: plan.dx * G.speed, vz: plan.dz * G.speed }, 'ghost')
  return { x, z, heading: plan.heading, alpha, haunt: st.n, y: p.y, pitch: p.pitch, roll: p.roll }
}
