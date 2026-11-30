// The fallen lighthouse's repair job (Q769, Pavel 2026-11-29): the builder (src/sim/characters.ts `builderOf`, Otto) is met on a Mayor's screen, comes aboard and, with the lumber piled at the site, raises the tower again.
// Slice 3 (this file): the lumber pile and its save, the work spot beside the fallen pieces, what the one Interact button means there (`repairOffer`), and the rebuild cinematic (the lamp room and the roof lifted from the sand back onto the tower; like src/sim/dockBuild.ts).
// Pure: no engine, no DOM; src/main.ts runs it and poses the pieces (src/render/propSets.ts `place`).
import { getIslands, islandKeepOut } from './islands.ts'
import { fallenCircles, fallenPiecePose, fallenSpots, nearTower, towerPiecePose, type Lighthouse, type PiecePose } from './lighthouses.ts'
import { forestNear } from './forests.ts'
import { riftNear } from './rifts.ts'
import { heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'

/** Is the repair job open to the player now? Always (Pavel 2026-11-29: "let's remove the lighthouse gate: they lighthouses can be fixed whenever"; the Q768 gate is dropped): the builder can be asked at once. Every row of the job (the Mayor's, the Quests tab's, the work spot's offer) reads this, so the gate is one line here. */
export const repairJobOpen = (): boolean => true

// ---- the lumber pile at the site (its own small save, per seed) ----

export const repairPileKey = (seed: number): string => `shifting-sands:lighthouseRepair:v1:seed${seed}`
export const encodeRepairPile = (pile: number): string => JSON.stringify({ v: 1, pile: clampPile(pile) })
const clampPile = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(TUNING.lighthouses.repairLumber, Math.floor(n))) : 0)
/** The loads piled at the site: 0 for anything missing, unreadable or of another version; clamped to 0..repairLumber. */
export function decodeRepairPile(text: string | null | undefined): number {
  if (!text) return 0
  try {
    const o = JSON.parse(text) as { v?: unknown; pile?: unknown }
    return o && o.v === 1 && typeof o.pile === 'number' ? clampPile(o.pile) : 0
  } catch { return 0 }
}

/** Q768 review: is every lighthouse of the world lit by SAVED stages (the builder's stage 3 for a broken tower, the operator's stage 3 for a whole one; a world without one of them needs only the other; no lighthouse at all: never)? The dev light (`nightWatchLit`) is not a saved stage. */
export const allLitBySavedStages = (hasBroken: boolean, hasWhole: boolean, builderStage: number, operatorStage: number): boolean => (hasBroken || hasWhole) && (!hasBroken || builderStage === 3) && (!hasWhole || operatorStage === 3)

// ---- the work spot ----

/** The mean of the fallen pieces (where the job is), or the tower's own place when it has none. */
export function fallenCentre(l: Lighthouse): { x: number; z: number } {
  const p = l.fallen ?? []
  return p.length ? { x: p.reduce((a, q) => a + q.x, 0) / p.length, z: p.reduce((a, q) => a + q.z, 0) / p.length } : { x: l.x, z: l.z }
}

/** Where the ship stops to unload lumber and watch the rebuild: open sand beside the fallen pieces, on the side away from the rock (out from the tower through the pieces), outside every fallen collision circle (and the tower's own) with room for the hull,
 *  on ground about as high as the pieces lie, clear of rifts, forests and other islands. The nearest candidate to the pieces that passes; `clear` (optional) lets the caller add the streamed colliders. */
export function repairSpot(seed: number, l: Lighthouse, clear: (x: number, z: number) => boolean = () => true): { x: number; z: number } {
  const m = fallenCentre(l), circles = fallenCircles(l), islands = getIslands(seed)
  let dx = m.x - l.x, dz = m.z - l.z
  const d = Math.hypot(dx, dz)
  if (d < 1e-6) { dx = 1; dz = 0 } else { dx /= d; dz /= d }
  const gy = heightAtRest(seed, m.x, m.z)
  const ok = (x: number, z: number): boolean => {
    if (circles.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 7)) return false
    if (nearTower(l, x, z, 8)) return false
    if (Math.abs(heightAtRest(seed, x, z) - gy) > 2.5 || riftNear(seed, x, z, 10) || forestNear(seed, x, z, 8)) return false
    if (islands.some((i) => !(l.source !== 'outcrop' && i.index === l.ref) && Math.hypot(i.x - x, i.z - z) < islandKeepOut(i) + 8)) return false
    return clear(x, z)
  }
  const tx = -dz, tz = dx
  for (const out of [10, 14, 18, 24, 30, 38]) for (const side of [0, 1, -1, 2, -2]) {
    const x = m.x + dx * out + tx * side * 8, z = m.z + dz * out + tz * side * 8
    if (ok(x, z)) return { x, z }
  }
  return { x: m.x + dx * 24, z: m.z + dz * 24 } // (no clear place found: the sweep test pins that this never happens on seeds 1..12)
}

// ---- what the one Interact button means at the spot ----

/** 'unload' = hold to put the lumber aboard onto the pile; 'rebuild' = hold to start the rebuild; the rest say why nothing can be done yet. Q770: 'light' = hold to light the Night Watch's lamp (the keeper aboard, at night), 'daytime' = the keeper is aboard but it is day: "Come back at night" (not holdable). */
export type RepairState = 'unload' | 'rebuild' | 'needLumber' | 'needBuilder' | 'tooFast' | 'light' | 'daytime'
export interface RepairOffer { state: RepairState; /** Loads still needed (need - pile). */ need: number; pile: number; aboard: number }

/** The offer at the spot, or undefined (the job is closed or not taken, rebuilt already, or the ship is farther than `TUNING.lighthouses.repairRange` from `spot`). `stage` = the builder's stage (0 not asked, 1 at home, 2 aboard, 3 rebuilt),
 *  `pile` the loads at the site, `aboard` the loads in the hold, `dist` the ship's distance from the spot, `speed` its speed. */
export function repairOffer(i: { stage: number; pile: number; aboard: number; dist: number; speed: number; open?: boolean }): RepairOffer | undefined {
  const K = TUNING.lighthouses
  if (i.open === false || i.stage < 1 || i.stage > 2 || i.dist > K.repairRange) return undefined
  const need = Math.max(0, K.repairLumber - i.pile), base = { need, pile: i.pile, aboard: i.aboard }
  const full = need === 0
  const can: RepairState = full ? (i.stage === 2 ? 'rebuild' : 'needBuilder') : i.aboard > 0 ? 'unload' : 'needLumber'
  const state: RepairState = (can === 'rebuild' || can === 'unload') && i.speed > TUNING.dock.offerSpeed ? 'tooFast' : can // (review 2026-11-29: 'Slow down' only when slowing down would let something happen)
  return { state, ...base }
}
/** How many loads an unload moves: what is aboard, up to what is still needed. */
export const unloadCount = (pile: number, aboard: number): number => Math.max(0, Math.min(aboard, TUNING.lighthouses.repairLumber - pile))

// ---- the rebuild cinematic ----

/** Seconds: the camera's turn before the first piece lifts, one piece's flight, the pause between the pieces, the look at the finished tower; `arc` = the least height (m) a piece rises above the straight line. Total <= TUNING.cine.max. */
export const REPAIR = { lead: 1.4, lift: 2.2, gap: 0.3, hold: 1.6, arc: 6 } as const

export interface RepairScene {
  /** Seconds since the scene started. */
  t: number
  /** Landings whose knock has played. */
  knocked: number
  /** The letterbox, 0..1. */
  bars: number
}
export const newRepairScene = (): RepairScene => ({ t: 0, knocked: 0, bars: 0 })
/** How long the whole scene runs (s). */
export const repairLength = (): number => REPAIR.lead + 2 * REPAIR.lift + REPAIR.gap + REPAIR.hold
/** When piece `k` (0: the lamp room, 1: the roof) starts to lift and when it lands (scene seconds). */
export const liftStart = (k: number): number => REPAIR.lead + k * (REPAIR.lift + REPAIR.gap)
export const liftEnd = (k: number): number => liftStart(k) + REPAIR.lift
/** Piece `k`'s progress at scene time `t`, 0 (lying) .. 1 (landed). */
export const repairU = (t: number, k: number): number => Math.max(0, Math.min(1, (t - liftStart(k)) / REPAIR.lift))

const ease = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))
const turn = (from: number, to: number): number => { let d = (to - from) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; return d }
/** A piece in flight, `u` 0..1 from where it lies (`from`) to where it stands (`to`): eased in and out, along an arc (up to at least `arc` m above the line, and over both ends: the middle of the flight is above the higher one), the tilt turning from lying to upright and the yaw by the shorter way round. u = 0 and 1 are exactly the two poses. */
export function liftPose(u: number, from: PiecePose, to: PiecePose, arc: number = REPAIR.arc): PiecePose {
  if (u <= 0) return { ...from }
  if (u >= 1) return { ...to }
  const e = ease(u), hump = Math.max(arc, Math.abs(to.y - from.y) / 2 + 2)
  return { x: from.x + (to.x - from.x) * e, z: from.z + (to.z - from.z) * e, y: from.y + (to.y - from.y) * e + hump * Math.sin(Math.PI * e), yaw: from.yaw + turn(from.yaw, to.yaw) * e, tilt: from.tilt + (to.tilt - from.tilt) * e }
}

/** Advances the scene by `dt`: the landings that happened (a knock each), and whether it has ended (`skip` ends it at once, with no knock). */
export function stepRepairScene(s: RepairScene, dt: number, skip: boolean): { knocks: number; done: boolean } {
  s.t = skip ? repairLength() : s.t + dt
  let knocks = 0
  while (s.knocked < 2 && liftEnd(s.knocked) <= s.t) { s.knocked++; knocks++ }
  return { knocks: skip ? 0 : knocks, done: s.t >= repairLength() }
}
/** What the caption says: the builder's work while the pieces go up, then that the tower stands and its lamp is lit (Pavel 2026-11-29). */
export const repairCaptionStage = (s: RepairScene): 'work' | 'done' => (s.t >= liftEnd(1) ? 'done' : 'work')

/** Where piece `k` is drawn at scene time `t` (the fallen and the standing poses from src/sim/lighthouses.ts), or undefined when `l` has no such piece. */
export function repairPiecePose(l: Lighthouse, k: number, t: number): PiecePose | undefined {
  const from = fallenPiecePose(l, k), to = towerPiecePose(l, k)
  return from && to ? liftPose(repairU(t, k), from, to) : undefined
}

// ---- Q770: the Night Watch's lamp (the retired keeper, src/sim/characters.ts `operatorOf`, lights it at night) ----

/** Where the ship stops to bring the keeper to the Night Watch (a WHOLE tower): the same sand-beside-the-pieces rule as `repairSpot`, run for the spot where the tower's pieces WOULD lie (`fallenSpots`: just past the rock's foot, on the side away from the rock), so it is reachable by ship like the builder's site. */
export const nightWatchSpot = (seed: number, l: Lighthouse, clear?: (x: number, z: number) => boolean): { x: number; z: number } => repairSpot(seed, { ...l, fallen: fallenSpots(seed, l) }, clear)
/** The middle of the foot spots (where the camera looks along, and what the work spot is measured from). */
export const nightWatchFoot = (seed: number, l: Lighthouse): { x: number; z: number } => fallenCentre({ ...l, fallen: fallenSpots(seed, l) })

/** The offer at the Night Watch, or undefined (the keeper is not aboard (stage 2), or the ship is farther than `TUNING.lighthouses.repairRange` from `spot`). By DAY it says to come back at night (not holdable, whatever the speed); at night: 'light' (hold) or 'tooFast' (slow down first).
 *  `stage` = the operator's stage, `night` = the lamp's own notion of night (`beamOn(daylight.night)`), `dist` the ship's distance from the spot. */
export function lampOffer(i: { stage: number; night: boolean; dist: number; speed: number }): RepairOffer | undefined {
  if (i.stage !== 2 || i.dist > TUNING.lighthouses.repairRange) return undefined
  const state: RepairState = !i.night ? 'daytime' : i.speed > TUNING.dock.offerSpeed ? 'tooFast' : 'light'
  return { state, need: 0, pile: 0, aboard: 0 }
}

/** Seconds of the lighting scene: the camera's turn to the tower, the keeper's climb (the lamp is still dark), when the lamp catches, and the look at the lit tower. Total <= TUNING.cine.max. */
export const LAMP = { lead: 1.2, climb: 1.8, hold: 2.0 } as const
export interface LampScene { t: number; /** The letterbox, 0..1. */ bars: number; /** The lamp has caught (the fire and the beam are on). */ lit: boolean }
export const newLampScene = (): LampScene => ({ t: 0, bars: 0, lit: false })
/** How long the scene runs (s). */
export const lampLength = (): number => LAMP.lead + LAMP.climb + LAMP.hold
/** When the lamp catches (scene seconds). */
export const lampLitAt = (): number => LAMP.lead + LAMP.climb
/** Advances the scene by `dt`: whether the lamp caught THIS tick (`caught`: a sound), and whether it ended (`skip` ends it at once; the lamp is lit then without a catch). */
export function stepLampScene(s: LampScene, dt: number, skip: boolean): { caught: boolean; done: boolean } {
  s.t = skip ? lampLength() : s.t + dt
  const caught = !s.lit && s.t >= lampLitAt()
  if (caught) s.lit = true
  return { caught: caught && !skip, done: s.t >= lampLength() }
}
/** What the caption says: the keeper's climb, then that the Night Watch shines. */
export const lampCaptionStage = (s: LampScene): 'climb' | 'lit' => (s.lit ? 'lit' : 'climb')
