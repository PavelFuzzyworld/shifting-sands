// The pirates (Q376 slice 2): a few bands, one pirate ship each (pirateSmall / pirateMedium), SIMULATED AGENTS that patrol the middle of a trade-route leg to and fro, notice the player's ship by SIGHT (never by radar: Pavel 2026-11-17),
// stalk it and close in to start a real-time fight (src/sim/fight.ts, src/sim/fightSteer.ts). They are not clock-driven: the state is a plain `Pirates`, saved with the world (`encodePirates`), stepped by a fixed dt from the world pieces in `PirateCtx`.
// Steering is the NPC steering of the traders and the runners (src/sim/vesselSteer.ts: the arc chooser, the push-out): a pirate gives way to the player, the traders, the skiffs, the runners, the other pirates and the train cars, and keeps
// to open water (routes.ts `isOpen`). It is slower than the sand ship (hulls.ts: 5 / 5.5 m/s against 8.5 at the lowest throttle step), so a fight can always be avoided. Pirates shoot only in a fight (Q497: real time, src/sim/fight.ts).
// The sight rule (`canSee`, `updateSight`): a pirate is in sight when it is within `TUNING.pirates.sight` m (dust cuts the range) and the ground does not hide it (a line from the eye over the ground to the mast top). Q558 S2: the sight is not the same both ways: a pirate in a storm sees the player (`spotT`, `spots`: dust at the player only) before the player sees it (`seenT`, `inSight`: dust at the player AND the storm the pirate is in). Only a pirate in sight is
// on the minimap and the world map, and it fades out `seenFade` s after it is lost; the first sight of a band is reported (the News tab), and a route where one was seen is remembered (`warned`, saved).
// Seeds: the spawn comes from stream(seed, 'pirate:...'); the only other inputs are the world pieces, the player and the tick count. States: patrol, stalk, engage (a fight is on: the engaged pirate keeps sailing, steered by the fight, src/sim/fightSteer.ts), fled (keeps away for a while), beaten (a wreck).
import { forward } from './axes.ts'
import { buried, ignoreBuried, nearby, type BuriedMemory, type Collider, type ColliderHash } from './collision.ts'
import { HULLS, type Hull } from './hulls.ts'
import { stream, hashString } from './rng.ts'
import { directionAt, pointAt, type Leg, type Route } from './routes.ts'
import { isOpenSteer as isOpenPlain, isOpenBoatSteer as isOpenBoat } from './openSteer.ts'
import { LINE_BAND_BASE, LINE_GEN, cutOffRegion, hullInRegion, inRegion, isLineBand, lineK, lineShips } from './pirateLine.ts'
import { AFTER_GENERATIONS, NAMED_BASE, afterGen, afterId, afterRoute, afterSlot, isAfterBand, isNamedBand, namedRoute } from './namedIds.ts'
import { nearBase } from './pirateBase.ts'
import { heightAt, sandTime } from './terrain.ts'
import { colTop, heavyLie, type Lie } from './finds.ts'
import { hullColliders, nearestAlong, type ShipPose } from './traffic.ts'
import { TUNING } from './tuning.ts'
import { noteRelocation } from './relocations.ts'
import { chooseArc, headingToward, pushOut, turnTo, type Solid } from './vesselSteer.ts'
import { fightAim } from './fightSteer.ts'

export type PirateHull = 'pirateSmall' | 'pirateMedium' | 'pirateLarge'
export type PirateState = 'patrol' | 'stalk' | 'engage' | 'fled' | 'beaten'
export const PIRATE_STATES: readonly PirateState[] = ['patrol', 'stalk', 'engage', 'fled', 'beaten']
/** The pirate hulls in SAVE order (the saved number is an index: append only). Worlds spawn only the first two (spawn below picks index 0 / 1): pirateLarge (Q497) waits for a player who owns a T4 and appears in the test scenes only. */
const PIRATE_HULLS: readonly PirateHull[] = ['pirateMedium', 'pirateSmall', 'pirateLarge']

export interface Pirate extends ShipPose, BuriedMemory {
  /** The band: the index it was spawned with (never reused; the key of its dice). */
  id: number
  hull: PirateHull
  /** The route (index into the world's routes) whose middle it patrols, and which way along its `out` leg it sails now. A LINE ship (Q518, src/sim/pirateLine.ts: id >= LINE_BAND_BASE) has route -1 - k (no trade route) and its `leg`, its beat of the pirate line. */
  route: number
  /** Q518: a line ship's beat (the leg it patrols instead of a route's `out`). Not saved: rebuilt from the seed. */
  leg?: Leg
  dir: 1 | -1
  /** Metres along the leg (the point of the leg nearest the ship). */
  along: number
  speed: number
  yawRate: number
  state: PirateState
  /** Seconds left of a stalk (it gives up) or of a flight (it keeps away). */
  timer: number
  /** Seconds before it may stalk or start a fight again (after one, or after giving up). */
  hold: number
  /** Fights fought so far (with the band's id: the key of the next fight's dice). */
  fights: number
  /** It still has cargo to give up (a robbed band has none left). */
  cargo: boolean
  /** The band has been seen (its News entry is made) and the seconds since it was last in sight (Infinity: never / not since the world loaded), with where it was then. Not saved. */
  sighted: boolean
  seenT: number
  /** Q558 S2: the seconds since the PIRATE last saw the player (Infinity: never / not since the world loaded). Its sight is cut by the dust at the player only, the player's by the storm the pirate hides in too (`updateSight`). Not saved. */
  spotT: number
  lastX: number
  lastZ: number
  lastHeading: number
  /** A wreck (state 'beaten'): its timber has been salvaged. */
  salvaged: boolean
  /** Q681: a wreck's sand time (s) when it went down: it settles into the drifting dunes from there (`wreckLie`). Saved (older saves: 0). */
  sunkSand: number
  /** Q525: a stripped hulk (state 'beaten' with its cargo and stores TAKEN): nothing left to salvage; a fresh ship takes the band again (non-line: `respawnHulk`, after `TUNING.pirates.hulkRespawn` s in `timer`; a line ship's wreck follows `respawnLine`). */
  hulk: boolean
  /** Stuck detection (seconds without moving on, failed tries). Not saved. */
  stuckT: number
  tries: number
  /** The heading step chosen last time is not kept: the arc chooser is memoryless. The solids round it at the last tick (the push-out reads them). Not saved. */
  near: Collider[]
}

export interface Pirates {
  ships: Pirate[]
  /** The routes (indices) where a pirate has been seen: the world map shades them. Saved. */
  warned: number[]
  tick: number
}

export interface PirateCtx {
  seed: number
  routes: readonly Route[]
  /** The player's ship (always avoided); `hunt` = pirates may notice it (false in the dinghy, docked, in a scene or a menu). */
  player?: { x: number; z: number; vx: number; vz: number; /** Q829: the bounding radius (m) of the player's hull (default 0): a LINE ship hunts only while all of it is inside the cut-off region. */ r?: number }
  hunt: boolean
  /** Q518: the LINE ships may notice and stalk the player in any vessel with a hull, armed or not (Q750: not the dinghy; `hunt` says whether the other bands may: they ignore a vessel that cannot fight). Default: as `hunt`. */
  huntLine?: boolean
  /** Q771 (Pavel 2026-11-29: "after the dust storm is gone, there is no line, there are just the three named pirate ships"): the storm has lifted, the pirate LINE is gone: `retireLine` takes its ships out, none is replaced (`respawnLine` is off), none is a region hunter. */
  noLine?: boolean
  /** Q794 (Pavel 2026-11-29): the pirate base is destroyed: every pirate but the after-the-base pair leaves (`retireOthers`: never in view, never replaced), the pair (src/sim/namedPirates.ts `syncAfter`) hunts inside the south-west region only, and a sunk or robbed one comes back (`respawnAfter`). Implies `noLine`. */
  after?: boolean
  /** The static colliders (villages and the streamed props near the player). */
  hash?: ColliderHash
  /** The other vessels near: traders, skiffs, runners (given way to). */
  ships?: readonly (ShipPose & { hull: keyof typeof HULLS })[]
  /** The train cars as moving discs (given way to; they never yield). */
  trains?: readonly { x: number; z: number; vx: number; vz: number; r: number }[]
  /** Q497: the pirate in a real-time fight (state 'engage') steers to bring a broadside to bear on `target` (a better position, never a condition for firing) (src/sim/fightSteer.ts fightAim); `speedMul` = what lost sails and skills leave of its top speed. Without it an engaged pirate stands still. */
  fight?: { pirate: number; target: { x: number; z: number; vx: number; vz: number }; speedMul: number; /** Q657 S4: the pirate's Pilot sharpens its turning (x maxYawRate). */ turnMul?: number }
}

/** Q794: is (x, z) inside the south-west region of world `seed` (false for a seed with none)? */
const inCut = (seed: number, x: number, z: number): boolean => { const r = cutOffRegion(seed); return !!r && inRegion(r, x, z) }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
const T = (): typeof TUNING.pirates => TUNING.pirates
export const pirateHull = (p: { hull: PirateHull }): Hull => HULLS[p.hull]
const legOf = (routes: readonly Route[], p: Pirate): Leg => p.leg ?? routes[p.route]!.out
/** How far (m) from its leg's ends a patrol turns round: the harbours' margin for a route's band, a few metres for a line ship's short beat. */
const LINE_END = 8
const marginOf = (p: Pirate): number => (p.leg ? LINE_END : T().endMargin)

/** The dice seed of band `p`'s next fight (fixed by the world seed, the band and how many it has fought: a reload cannot re-roll it). */
export const battleSeedOf = (seed: number, p: Pick<Pirate, 'id' | 'fights'>): number => hashString(`${seed}:pirate${p.id}:${p.fights}`)

const blank = (id: number, hull: PirateHull, route: number, dir: 1 | -1, along: number, leg: Leg): Pirate => {
  const [x, z] = pointAt(leg, along), [dx, dz] = directionAt(leg, along), h = headingOf(dx * dir, dz * dir)
  return { id, hull, route, dir, along, x, z, heading: h, vx: 0, vz: 0, speed: 0, yawRate: 0, state: 'patrol', timer: 0, hold: 0, fights: 0, cargo: true, sighted: false, seenT: Infinity, spotT: Infinity, lastX: x, lastZ: z, lastHeading: h, salvaged: false, sunkSand: 0, hulk: false, stuckT: 0, tries: 0, near: [] }
}

/** The pirates of a world: up to `TUNING.pirates.bands`, each on a different trade route (when there are enough) long enough to hold a patrol, placed by the seed. A world with no usable route has none. */
export function spawnPirates(seed: number, routes: readonly Route[], withLines = true, withBands = true): Pirates {
  const K = T(), rng = stream(seed, 'pirate:spawn'), usable = routes.filter((r) => r.kind === 'trade' && r.out.length > 2 * K.endMargin + 80).map((r) => r.index)
  for (let i = usable.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [usable[i], usable[j]] = [usable[j]!, usable[i]!] }
  const ships: Pirate[] = []
  for (let i = 0; i < Math.min(withBands ? K.bands : 0, usable.length); i++) { // (Q794: `withBands` false = the pirate base is destroyed, the route bands are gone for good)
    const r = routes[usable[i]!]!, leg = r.out, u = rng(), along = K.endMargin + (leg.length - 2 * K.endMargin) * (0.2 + 0.6 * rng()), dir: 1 | -1 = rng() < 0.5 ? 1 : -1
    ships.push(blank(i, PIRATE_HULLS[u < 0.5 ? 0 : 1]!, r.index, dir, along, leg))
  }
  return withLines ? withLine({ ships, warned: [], tick: 0 }, seed) : { ships, warned: [], tick: 0 } // (Q771: `withLines` false = the line is gone for good, the storm has lifted)
}

/** Q518: the line ships (src/sim/pirateLine.ts) the world has and `st` lacks, added once (a beat that has a ship, even a wreck, is never added again here: a wreck is replaced by `respawnLine`, after `TUNING.pirates.lineRespawn` s). Returns `st`. */
export function withLine(st: Pirates, seed: number): Pirates {
  for (const l of lineShips(seed)) {
    const id = LINE_BAND_BASE + l.k
    if (st.ships.some((p) => p.id >= LINE_BAND_BASE && lineK(p.id) === l.k)) continue // (any generation: a wreck waiting to be replaced counts, `respawnLine` does that)
    const p = blank(id, 'pirateLarge', -1 - l.k, l.k % 2 === 0 ? 1 : -1, l.leg.length / 2, l.leg)
    p.leg = l.leg
    st.ships.push(p)
  }
  return st
}

/** Q771: named ship `k` (Romulus, Little Horn, Ursula; src/sim/namedPirates.ts) on its haunt's beat `leg`, at `along` m going `dir` (default: the middle, out). A pirateLarge like a line ship, with its own `leg` (the beat), no trade route (`route` is -100 - k), and no line behaviour (every line rule asks `isLineBand`, not `leg`). */
export function namedShip(k: number, leg: Leg, along = leg.length / 2, dir: 1 | -1 = 1): Pirate {
  const p = blank(NAMED_BASE + k, 'pirateLarge', namedRoute(k), dir, along, leg)
  p.leg = leg
  return p
}

/** Q794: the route bands (ids 0 .. bands - 1) the world has and `st` lacks, added where `spawnPirates` places them (the dev toggle 'pirate base destroyed' off: they come back; a band that is a wreck in `st` is not added again). Returns `st`. */
export function withBands(st: Pirates, seed: number, routes: readonly Route[]): Pirates {
  for (const b of spawnPirates(seed, routes, false).ships) if (!st.ships.some((p) => p.id === b.id)) st.ships.push(b)
  return st
}

/** Q794: after-the-base ship of band id `id` (src/sim/namedIds.ts: slot 0 small, slot 1 large) on its haunt's beat `leg`, at `along` m going `dir` (default: the middle, out). Its own `leg`, no trade route (`route` -200 - slot), no line behaviour. */
export function afterShip(id: number, leg: Leg, along = leg.length / 2, dir: 1 | -1 = 1): Pirate {
  const slot = afterSlot(id), p = blank(id, slot === 0 ? 'pirateSmall' : 'pirateLarge', afterRoute(slot), dir, along, leg)
  p.leg = leg
  return p
}

/** Q505: the id of the large band (pirateLarge). Above any spawned band's index (bands are 0 .. TUNING.pirates.bands - 1), so its dice never collide with theirs. */
export const LARGE_BAND_ID = 1000
/**
 * Q505 (Pavel, 2026-11-20): a large pirate band is out only while the player sails a T4 (`want`). Called every pirate step. With `want` and no large band: one is placed on a usable trade route's
 * patrol, at a point beyond `clear` m from the player (it never appears in sight; when no route has such a point it waits for the next call). Without `want`: a large band leaves, but only while
 * nobody has seen it for `seenFade` s (its minimap mark is gone too; Infinity = never seen since the load) and it is not in a fight; until then it gives up the hunt and keeps away (state 'fled'). A wreck of it goes the same way. Returns what changed.
 */
export function syncLargeBand(st: Pirates, seed: number, routes: readonly Route[], want: boolean, player: { x: number; z: number }, clear = T().sight * 1.5): 'added' | 'removed' | undefined {
  const i = st.ships.findIndex((p) => p.id === LARGE_BAND_ID)
  if (want) {
    if (i >= 0) return undefined
    const K = T(), rng = stream(seed, 'pirate:large'), usable = routes.filter((r) => r.kind === 'trade' && r.out.length > 2 * K.endMargin + 80)
    for (let k = usable.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); [usable[k], usable[j]] = [usable[j]!, usable[k]!] }
    const taken = new Set(st.ships.map((q) => q.route)) // (a route another band patrols comes last: two hulls must not start on top of each other)
    for (const r of [...usable.filter((u) => !taken.has(u.index)), ...usable.filter((u) => taken.has(u.index))]) {
      const leg = r.out, along = K.endMargin + (leg.length - 2 * K.endMargin) * 0.5, [x, z] = pointAt(leg, along)
      if (Math.hypot(x - player.x, z - player.z) <= clear) continue
      st.ships.push(blank(LARGE_BAND_ID, 'pirateLarge', r.index, rng() < 0.5 ? 1 : -1, along, leg))
      return 'added'
    }
    return undefined
  }
  if (i < 0) return undefined
  const p = st.ships[i]!
  if (p.state === 'engage') return undefined
  if (p.seenT >= T().seenFade && st.tick > T().sightEvery) { st.ships.splice(i, 1); return 'removed' } // (after a load every seenT is Infinity until the first sight checks have run: wait for them, like the vanish rule) // (sight is checked every few ticks: a small seenT may still be a ship in view)
  if (p.state === 'patrol' || p.state === 'stalk') { p.state = 'fled'; p.timer = T().fled; p.hold = T().holdOff }
  return undefined
}

/** A pirate of a test scene: on route `route` at `along` m, going `dir`, in `state`, with the hull `hull`. */
export function pirateAt(id: number, routes: readonly Route[], route: number, along: number, hull: PirateHull, state: PirateState = 'patrol', dir: 1 | -1 = 1): Pirate {
  const p = blank(id, hull, route, dir, along, routes[route]!.out)
  p.state = state
  if (state === 'stalk') p.timer = T().stalkMax
  return p
}

// ---------- sight ----------

/** The range (m) a pirate can be seen at (and sees at) in dust `dust` (0..1). */
export const sightRange = (dust: number): number => T().sight * (1 - T().sightDust * clamp(dust, 0, 1))

/** Does the ground leave a clear line from the eye at (ax, az) (height `ay` above the sea level of the world, i.e. absolute y) to the point (bx, bz) at `by`? Sampled every `step` m; the ground may touch the line by `slack` m. */
export function lineOfSight(groundAt: (x: number, z: number) => number, ax: number, az: number, ay: number, bx: number, bz: number, by: number, step = 8, slack = 0.3): boolean {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / step))
  for (let i = 1; i < n; i++) {
    const u = i / n
    if (groundAt(ax + (bx - ax) * u, az + (bz - az) * u) > ay + (by - ay) * u + slack) return false
  }
  return true
}

/** Can the player at `from` see a pirate at `to` (and it the player)? Within the range of the dust and with a clear line over the ground between the eye (above the player's ship) and the mast top. */
export function canSee(groundAt: (x: number, z: number) => number, from: { x: number; z: number }, to: { x: number; z: number }, dust = 0): boolean {
  const K = T(), d = Math.hypot(to.x - from.x, to.z - from.z)
  if (d > sightRange(dust)) return false
  return lineOfSight(groundAt, from.x, from.z, groundAt(from.x, from.z) + K.eye, to.x, to.z, groundAt(to.x, to.z) + K.mast)
}

/** Whether a pirate is in sight right now (a check within the last half second). */
export const inSight = (p: Pirate): boolean => p.seenT < 0.5

/** Q558 S2: does the pirate see the player now (it saw it within the last half second)? Its own sight, or the player's: a pirate the player sees always sees the player. */
export const spots = (p: Pirate): boolean => p.spotT < 0.5 || p.seenT < 0.5

export interface SightResult { /** Bands seen for the first time now (their News entry). */ fresh: Pirate[] }
/** One tick of the sight: every `sightEvery` ticks each pirate (not a wreck) is checked against the player; the seconds since it was seen run on. A band seen for the first time is reported and its route is marked as dangerous. */
export function updateSight(st: Pirates, player: { x: number; z: number } | undefined, groundAt: (x: number, z: number) => number, dust: number, dt: number, stormAt?: (x: number, z: number) => number): SightResult {
  const out: Pirate[] = []
  for (const p of st.ships) {
    if (p.seenT !== Infinity) p.seenT += dt
    if (p.spotT !== Infinity) p.spotT += dt
    if (p.state === 'beaten' || !player || (st.tick + p.id) % T().sightEvery !== 0) continue
    // Q558 S2 (Pavel 2026-11-27: pirates are used to storms): the pirate sees the player through the dust at the PLAYER (weather + the storm there); the player sees the pirate through that dust AND the storm the pirate is in (`stormAt`): a pirate in a storm sees first. Without `stormAt` the two are the same, as before.
    const cover = stormAt ? stormAt(p.x, p.z) : 0
    const spotted = canSee(groundAt, player, p, dust), seen = cover > dust ? canSee(groundAt, player, p, cover) : spotted
    if (spotted) p.spotT = 0
    if (seen) {
      p.seenT = 0; p.lastX = p.x; p.lastZ = p.z; p.lastHeading = p.heading
      if (!p.sighted) { p.sighted = true; out.push(p) }
      if (p.route >= 0 && !st.warned.includes(p.route)) st.warned.push(p.route)
    }
  }
  return { fresh: out }
}

/** The marks for the minimap and the world map: each pirate in sight or lost from sight less than `seenFade` s ago, at the place it was last seen, with a strength 1 -> 0 over those seconds. */
export function pirateMarks(st: Pirates): { x: number; z: number; heading: number; alpha: number }[] {
  const fade = T().seenFade, out: { x: number; z: number; heading: number; alpha: number }[] = []
  for (const p of st.ships) {
    if (p.state === 'beaten' || p.seenT === Infinity || p.seenT >= fade) continue
    const live = p.seenT < 0.5
    out.push({ x: live ? p.x : p.lastX, z: live ? p.z : p.lastZ, heading: live ? p.heading : p.lastHeading, alpha: live ? 1 : clamp(1 - (p.seenT - 0.5) / (fade - 0.5), 0, 1) })
  }
  return out
}

// ---------- a fight's ends, for the agents ----------

/** A fight starts with `p`: state 'engage' and the next fight is counted. */
export function beginEngage(p: Pirate): void { p.state = 'engage'; p.fights++; p.stuckT = 0 } // (Q497: it keeps sailing: the fight is real time)
/** The fight is over. `how`: 'sunk' (a wreck stays), 'robbed' (cargo taken: the band flees, now with nothing), 'spared' / 'drawn' (it flees), 'won' (the player lost: it goes on patrolling). */
export function endEngage(p: Pirate, how: 'sunk' | 'robbed' | 'spared' | 'drawn' | 'won' | 'escaped'): void {
  const K = T()
  p.stuckT = 0
  if (how === 'escaped') { p.state = 'patrol'; p.hold = K.escapedHold; return } // (Q497: the player sailed away: it keeps its speed and hunts again after `escapedHold` s)
  p.speed = 0; p.vx = p.vz = 0; p.yawRate = 0
  if (isNamedBand(p.id)) { // Q771 (Pavel 2026-11-29: sinking only): a named ship never surrenders and is never let go, so only 'sunk' ends it (a wreck for good: nothing replaces it); any other end, which the fight rules cannot give, leaves it hunting
    if (how === 'sunk') { p.state = 'beaten'; p.salvaged = false; p.sunkSand = sandTime(); p.timer = 0 } else { p.state = 'patrol'; p.hold = K.holdOff }
    return
  }
  if (how === 'sunk' && isAfterBand(p.id)) { p.state = 'beaten'; p.salvaged = false; p.sunkSand = sandTime(); p.timer = K.hulkRespawn; return } // (Q794: the wreck stays; its timer counts down to the next ship of the slot, `respawnAfter`)
  if (how === 'sunk' || (isLineBand(p.id) && (how === 'robbed' || how === 'spared'))) { p.state = 'beaten'; p.salvaged = false; p.sunkSand = sandTime(); p.timer = isLineBand(p.id) ? K.lineRespawn : 0; return } // (Q518: a line ship that strikes its colours is a wreck like a sunk one; its `timer` counts down to the fresh ship that takes its beat, `respawnLine`)
  if (isLineBand(p.id) && how === 'drawn') { p.state = 'patrol'; p.hold = K.holdOff; return } // (a line ship keeps its beat: it never runs off the line)
  if (how === 'robbed') p.cargo = false
  if (how === 'won') { p.state = 'patrol'; p.hold = K.holdOff; return }
  p.state = 'fled'; p.timer = K.fled; p.hold = K.holdOff
}
/**
 * Q525 (Pavel 2026-11-20: "if the player's ship is damaged, there needs to be a way to heal from the conquered pirate"; "stripped hulk sounds good"): the surrendered ship's cargo AND stores were taken (call after `endEngage(p, 'robbed')`): it lies as a wreck with nothing left to salvage.
 * A band of a trade route waits `TUNING.pirates.hulkRespawn` s of live time (its `timer`) for a fresh ship (`respawnHulk`); a line ship keeps the wreck's own `lineRespawn` timer (`endEngage` set it).
 */
export function stripHulk(p: Pirate): void {
  if (p.state !== 'beaten') p.sunkSand = sandTime()
  p.state = 'beaten'; p.hulk = true; p.salvaged = true; p.cargo = false
  if (!p.leg || isAfterBand(p.id)) p.timer = T().hulkRespawn // (Q794: a robbed after-the-base ship's hulk waits like a sunk one: `respawnAfter` puts the next one on its beat)
}
/** Q525: the hull `hull` (of `max`) after `points` of repair, never above full; `healed` = the points that really went in (0 for a vessel with no hull, `max` 0: the sailboat). */
export function repairedHull(hull: number, max: number, points: number): { hull: number; healed: number } {
  if (!(max > 0) || points <= 0) return { hull, healed: 0 }
  const now = Math.min(max, hull + points)
  return { hull: now, healed: Math.max(0, now - hull) }
}
/** The wreck's timber is taken (once): true when there was some. */
export function salvageWreck(p: Pirate): boolean { if (p.state !== 'beaten' || p.salvaged) return false; p.salvaged = true; return true }
/** The wreck the player can salvage: the nearest unsalvaged one within `range` m; with `seed`, only an exposed one (Q681: not under the sand). */
export function wreckNear(st: Pirates, x: number, z: number, range: number, seed?: number): Pirate | undefined {
  let best: Pirate | undefined, bd = range
  for (const p of st.ships) if (p.state === 'beaten' && !p.salvaged && (seed === undefined || wreckLie(seed, p).exposed)) { const d = Math.hypot(p.x - x, p.z - z); if (d <= bd) { best = p; bd = d } }
  return best
}

// ---------- stepping ----------

const SLACK = -6

/** The solids a pirate steers round: the player, the other vessels, the other pirates, the train cars and the static colliders near. */
function solidsFor(p: Pirate, st: Pirates, ctx: PirateCtx, reach: number): Solid[] {
  const out: Solid[] = []
  const near = (o: { x: number; z: number }, extra: number): boolean => Math.hypot(o.x - p.x, o.z - p.z) < reach + extra
  const pl = ctx.player
  if (pl && near(pl, 6)) out.push({ x: pl.x, z: pl.z, r: 5, vx: pl.vx, vz: pl.vz })
  for (const o of st.ships) if (o !== p && near(o, 8)) for (const c of hullColliders(o, o.hull)) out.push({ x: c.x, z: c.z, r: c.r, vx: o.vx, vz: o.vz })
  for (const o of ctx.ships ?? []) if (near(o, 12)) for (const c of hullColliders(o, o.hull)) out.push({ x: c.x, z: c.z, r: c.r, vx: o.vx, vz: o.vz })
  for (const d of ctx.trains ?? []) if (Math.hypot(d.x - p.x, d.z - p.z) < reach + d.r + Math.hypot(d.vx, d.vz) * 4.5) out.push({ ...d, r: d.r + TUNING.traffic.trainClearance })
  for (const w of st.ships) if (w.state === 'beaten' && near(w, 8)) out.push({ x: w.x, z: w.z, r: WRECK_R })
  return out
}
/** The wreck's solid circle (m). */
export const WRECK_R = 3.6
/** Q681: how a pirate wreck lies in the drifting dunes (finds.ts heavyLie): its model (ship-wreck.glb, unscaled, 9.96 m with the mast) sits WRECK_SINK m into the ground it settled on; its hull (WRECK_DECK m) is the solid part. */
const WRECK_SINK = 0.5, WRECK_H = 9.964, WRECK_DECK = 3
export const wreckLie = (seed: number, p: Pirate, t = sandTime()): Lie => heavyLie(seed, p.x, p.z, p.sunkSand, WRECK_SINK, WRECK_H, WRECK_DECK, t)

function staticsNear(p: Pirate, ctx: PirateCtx, reach: number): Collider[] {
  const own = HULLS[p.hull].circles.reduce((m, c) => Math.max(m, Math.abs(c.off) + c.r), 0) // (Q681: a rock coming out of the sand under the hull stays ignored until the hull is clear of it)
  return ctx.hash ? nearby(ctx.hash, p.x, p.z, reach).filter((c) => c.kind !== 'ship' && !ignoreBuried(p, c, buried(c, (x, z) => heightAt(ctx.seed, x, z), c.x, c.z), Math.hypot(c.x - p.x, c.z - p.z) < c.r + own)) : []
}

function stepOne(p: Pirate, st: Pirates, ctx: PirateCtx, dt: number, regionHunter = false, lineIn = false): void {
  const K = T(), h = pirateHull(p), routes = ctx.routes, r = routes[p.route], leg = legOf(routes, p), pl = ctx.player, may = isNamedBand(p.id) ? !!pl && nearBase(ctx.seed, pl.x, pl.z) && (ctx.hunt || !!ctx.huntLine) : isAfterBand(p.id) ? !!pl && inCut(ctx.seed, pl.x, pl.z) && (ctx.hunt || !!ctx.huntLine) : isLineBand(p.id) ? lineIn && (ctx.hunt || !!ctx.huntLine) : ctx.hunt, end = marginOf(p)
  const dPl = pl ? Math.hypot(pl.x - p.x, pl.z - p.z) : Infinity
  const full = dPl <= K.full
  p.hold = Math.max(0, p.hold - dt)
  // state changes
  if (regionHunter && may && pl && (p.state === 'stalk' || (p.state === 'patrol' && p.hold <= 0))) { p.state = 'stalk'; p.timer = K.stalkMax } // (Q518: the nearest line ship hunts a vessel inside the cut-off region, unseen and at any range; the stalk below ends it once the vessel is out)
  else if (p.state === 'patrol' && may && pl && p.hold <= 0 && spots(p) && dPl < K.detect) { p.state = 'stalk'; p.timer = K.stalkMax }
  else if (p.state === 'stalk') {
    p.timer -= dt
    if (!may || !pl || dPl > K.lose || p.timer <= 0) { p.state = 'patrol'; p.hold = Math.max(p.hold, 12) }
  } else if (p.state === 'fled') { // Q398 (Pavel, 2026-11-17: "if a pirate ship was just beaten and their cargo taken, it should not be possible to engage the same ship in battle again. maybe teleport them away"): it runs until nobody sees it, then it is gone: moved to the far end of its leg, where it lies low for `regroup` s
    p.timer -= dt
    if (p.seenT >= K.vanish && st.tick > K.sightEvery && dPl > K.vanishDist && !(ctx.noLine && isLineBand(p.id)) && !(ctx.after && !isAfterBand(p.id))) { vanish(p, leg, pl); return } // (a retiring line ship is taken out by `retireLine`, not moved) // (review: seenT is not saved, so right after a load (tick 0) it says nothing until the sight check has looked once)
  }
  // where it is heading
  let ax: number, az: number, cap = K.patrolSpeed
  if (p.state === 'engage' && ctx.fight?.pirate === p.id) { const a = fightAim(p, ctx.fight.target, h.speed * ctx.fight.speedMul); ax = a.ax; az = a.az; cap = a.cap }
  else if (p.state === 'stalk' && pl) { ax = pl.x + pl.vx * 1.2; az = pl.z + pl.vz * 1.2; cap = h.speed }
  else if (p.state === 'fled' && pl) {
    const dx = p.x - pl.x, dz = p.z - pl.z, l = Math.hypot(dx, dz) || 1; ax = p.x + dx / l * 150; az = p.z + dz / l * 150; cap = h.speed
    if (isAfterBand(p.id) && !inCut(ctx.seed, ax, az)) { p.along = nearestAlong(leg, p.x, p.z, p.along); [ax, az] = pointAt(leg, p.along < leg.length / 2 ? leg.length : 0) } // (Q794: the pair never runs out of the south-west region: it flees along its own beat)
  }
  else {
    p.along = nearestAlong(leg, p.x, p.z, p.along)
    if (p.dir > 0 && p.along >= leg.length - end) p.dir = -1
    else if (p.dir < 0 && p.along <= end) p.dir = 1
    ;[ax, az] = pointAt(leg, clamp(p.along + p.dir * K.look, end * 0.5, leg.length - end * 0.5))
  }
  const want = turnTo(p.heading, headingToward(ax - p.x, az - p.z))
  const maxYaw = h.maxYawRate * (p.state === 'engage' && ctx.fight?.pirate === p.id ? ctx.fight.turnMul ?? 1 : 1)
  let omega = clamp(want / Math.max(dt, 1e-3), -maxYaw, maxYaw), speed = cap
  if (full) {
    const sweep = Math.max(3, Math.min(cap, p.speed + K.accel * 0.5)), reach = sweep * K.looks[K.looks.length - 1]! + 10
    p.near = staticsNear(p, ctx, reach + 8)
    const solids = [...p.near, ...solidsFor(p, st, ctx, reach)]
    const isOpen = p.leg ? isOpenPlain : isOpenBoat // (Q518: a line ship may follow a vessel deep into the cut-off region: only the other NPC boats keep out)
    const open = isOpen(ctx.seed, p.x, p.z, r?.from ?? -1, r?.to ?? -1, SLACK)
    const arc = chooseArc({ x: p.x, z: p.z, heading: p.heading, speed: sweep, maxYaw, aimX: ax, aimZ: az, circles: h.circles, solids, margin: K.margin, looks: K.looks, prefer: clamp(want * 2.5, -maxYaw, maxYaw), blocked: (x, z) => open && !isOpen(ctx.seed, x, z, r?.from ?? -1, r?.to ?? -1, SLACK) })
    omega = arc.omega
    if (arc.hitT !== Infinity) speed = cap * clamp((arc.hitT - 0.4) / 2, 0.1, 1)
  }
  speed *= clamp(1.6 - Math.abs(want), 0.25, 1) // a ship that has to turn round first crawls
  p.yawRate += clamp(omega - p.yawRate, -2 * dt, 2 * dt)
  p.heading = wrap(p.heading + p.yawRate * dt)
  p.speed = speed > p.speed ? Math.min(speed, p.speed + K.accel * dt) : Math.max(speed, p.speed - K.brake * dt)
  const [fx, fz] = forward(p.heading)
  p.vx = fx * p.speed; p.vz = fz * p.speed
  p.x += p.vx * dt; p.z += p.vz * dt
  if (full && p.near.length) {
    const q = { x: p.x, z: p.z, heading: p.heading, v: p.speed }
    pushOut(q, h.circles, p.near)
    p.x = q.x; p.z = q.z; p.speed = q.v; p.vx = fx * q.v; p.vz = fz * q.v
  }
  // stuck: no progress for a while -> a stalker gives up, a patroller turns round; jammed for good out of sight it skips the jam
  if (p.speed > 0.8) p.stuckT = Math.max(0, p.stuckT - dt * 0.5)
  else p.stuckT += dt
  if (p.stuckT > 8) {
    p.stuckT = 0; p.tries++
    if (p.state === 'stalk') { p.state = 'patrol'; p.hold = Math.max(p.hold, 15) } else p.dir = p.dir > 0 ? -1 : 1 // (an engaged pirate only flips its patrol direction: the fight ends by sinking, surrender or escape)
    if (p.tries >= 4 && dPl > 350 && p.state !== 'engage') { // jammed for good where nobody sees it: back to the middle of its leg
      const s = leg.length / 2, [px, pz] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
      p.x = px; p.z = pz; p.along = s; p.heading = headingOf(dx * p.dir, dz * p.dir); p.speed = 0; p.yawRate = 0; p.tries = 0; p.state = 'patrol'
      noteRelocation(p)
    }
  }
}

/** Q398: a band that fled a fight and is out of sight is moved to the end of its leg farthest from the player (a declared relocation: nobody sees it), patrolling again but not hunting for `regroup` s. */
function vanish(p: Pirate, leg: Leg, pl: { x: number; z: number } | undefined): void {
  const K = T(), m = marginOf(p), a = Math.min(m, leg.length / 2), b = Math.max(leg.length - m, leg.length / 2)
  const [ax, az] = pointAt(leg, a), [bx, bz] = pointAt(leg, b)
  const far = !pl || Math.hypot(ax - pl.x, az - pl.z) > Math.hypot(bx - pl.x, bz - pl.z) ? a : b
  p.dir = far === a ? 1 : -1
  const [x, z] = pointAt(leg, far), [dx, dz] = directionAt(leg, far)
  p.x = x; p.z = z; p.along = far; p.heading = headingOf(dx * p.dir, dz * p.dir); p.speed = 0; p.vx = p.vz = 0; p.yawRate = 0; p.stuckT = 0; p.tries = 0
  p.state = 'patrol'; p.timer = 0; p.hold = Math.max(p.hold, K.regroup)
  noteRelocation(p)
}

/** Advances every pirate by `dt` (1/60 s). A wreck (`beaten`) and an engaged pirate that nobody steers stand still; the pirate of the fight in progress (`ctx.fight`) keeps sailing. */
export function stepPirates(st: Pirates, ctx: PirateCtx, dt: number): void {
  if (ctx.after) retireOthers(st, ctx.player, TUNING.named.appearClear * T().sight) // (Q794: every pirate but the pair leaves, never inside the fog range of the player, like the named ships' own appearing)
  else if (ctx.noLine) retireLine(st, ctx.player, TUNING.named.appearClear * T().sight)
  const hunter = regionHunter(st, ctx), rg = cutOffRegion(ctx.seed), lineIn = !ctx.noLine && !!rg && !!ctx.player && hullInRegion(rg, ctx.player.x, ctx.player.z, ctx.player.r ?? 0) // (Q829: the line ships hunt only a vessel wholly inside the region)
  for (const p of st.ships) {
    if (p.state === 'beaten' || (p.state === 'engage' && ctx.fight?.pirate !== p.id)) { p.vx = p.vz = 0; p.speed = 0; continue } // (a wreck, or an engaged pirate nobody steers: stands still)
    stepOne(p, st, ctx, dt, p === hunter, lineIn)
  }
  if (!ctx.noLine && !ctx.after) respawnLine(st, ctx, dt)
  if (ctx.after) respawnAfter(st, ctx, dt)
  respawnHulk(st, ctx, dt, T().sight * 1.5, !!ctx.after)
  st.tick++
}

/**
 * Q771 (Pavel 2026-11-29: once the storm is gone "there is no line"): the line's ships leave, never in view (the large band's rule, `syncLargeBand`): a living one that is not in a fight gives up the hunt and runs ('fled'), and is taken out once nobody has seen it for `seenFade` s
 * (after a load every `seenT` is Infinity until the first sight checks have run: wait for them), and only while the player is farther than `clear` m (the named ships' appear distance, 1.5 x sight) so that it never vanishes inside the fog range. Wrecks of the line stay. Returns how many were taken out.
 */
export function retireLine(st: Pirates, player?: { x: number; z: number }, clear = 0): number { return retire(st, isLineBand, player, clear) }
/**
 * Q794 (Pavel 2026-11-29: after the base "south-west region is the only one with a small and a large pirate ship, everywhere else is perfectly safe"): the same leaving as `retireLine` for EVERY pirate that is not an after-the-base ship: the route bands, the large band, the line, a named ship still alive.
 * None is replaced (`respawnHulk` is off, the large band is not wanted, the line and the named ships are not synced). A wreck stays. A named ship that leaves here is not sunk (no bounty, no Quests row). Returns how many were taken out.
 */
export const retireOthers = (st: Pirates, player?: { x: number; z: number }, clear = 0): number => retire(st, (id) => !isAfterBand(id), player, clear)
function retire(st: Pirates, which: (id: number) => boolean, player: { x: number; z: number } | undefined, clear: number): number {
  let n = 0
  for (const p of [...st.ships]) {
    if (!which(p.id) || p.state === 'beaten' || p.state === 'engage') continue
    if (p.seenT >= T().seenFade && st.tick > T().sightEvery && !(player && Math.hypot(p.x - player.x, p.z - player.z) <= clear)) { st.ships.splice(st.ships.indexOf(p), 1); n++; continue }
    if (p.state === 'patrol' || p.state === 'stalk') { p.state = 'fled'; p.timer = T().fled; p.hold = T().holdOff }
  }
  return n
}

/**
 * Q518 (Pavel, 2026-11-20: "if an unarmed player boat goes into the zone, it will be attacked"): while the player's vessel is INSIDE the cut-off region (any vessel with a hull; Q829: the WHOLE hull, `player.r`, inside, not grazing the line; `ctx.huntLine` says the pirates may hunt at all), the nearest line ship that is stalking or free to
 * (patrol, not on hold) is its hunter: it needs no sight and no range. Undefined outside the region, with no line, or when every line ship is a wreck, in a fight or on hold.
 */
export function regionHunter(st: Pirates, ctx: Pick<PirateCtx, 'seed' | 'player' | 'huntLine' | 'hunt' | 'noLine'>): Pirate | undefined {
  const r = cutOffRegion(ctx.seed), pl = ctx.player
  if (ctx.noLine || !r || !pl || !(ctx.hunt || ctx.huntLine) || !hullInRegion(r, pl.x, pl.z, pl.r ?? 0)) return undefined
  let best: Pirate | undefined, bd = Infinity
  for (const p of st.ships) {
    if (!isLineBand(p.id) || (p.state !== 'stalk' && !(p.state === 'patrol' && p.hold <= 0))) continue
    const d = Math.hypot(p.x - pl.x, p.z - pl.z)
    if (d < bd) { best = p; bd = d }
  }
  return best
}

/**
 * Q518 (Pavel, 2026-11-20: the line is "an unpassable spot on the map"): a beaten line ship's wreck stays, and `TUNING.pirates.lineRespawn` s of live time after it fell (its `timer`) a fresh line ship (the next generation of its band id: `LINE_GEN` more) is placed on the
 * middle of the same beat (beside a wreck there), but only while that spot is farther than `clear` m from the player (it never appears in view) and no other ship sits on it. The timer is saved with the wreck. Returns how many were placed.
 */
export function respawnLine(st: Pirates, ctx: Pick<PirateCtx, 'seed' | 'player'>, dt: number, clear = T().sight * 1.5): number {
  let n = 0
  for (const p of [...st.ships]) {
    if (p.state !== 'beaten' || !p.leg || p.id < LINE_BAND_BASE) continue
    const k = lineK(p.id)
    if (st.ships.some((q) => q.id > p.id && q.id >= LINE_BAND_BASE && lineK(q.id) === k)) continue // (already replaced)
    p.timer = Math.max(0, p.timer - dt)
    if (p.timer > 0) continue
    let along = p.leg.length / 2
    const at = (a: number): [number, number] => pointAt(p.leg!, a), near = (a: number, r: number, wreck: boolean): boolean => st.ships.some((q) => (q.state === 'beaten') === wreck && Math.hypot(q.x - at(a)[0], q.z - at(a)[1]) < r)
    if (near(along, 12, true)) along += 16 // (a wreck lies where the ship was beaten, often the middle: the fresh one starts beside it)
    if (ctx.player && Math.hypot(at(along)[0] - ctx.player.x, at(along)[1] - ctx.player.z) <= clear) continue
    if (near(along, 20, false)) continue // (another ship in the way: wait)
    const q = blank(p.id + LINE_GEN, 'pirateLarge', p.route, p.dir > 0 ? -1 : 1, along, p.leg)
    q.leg = p.leg
    st.ships.push(q); n++
  }
  return n
}

/**
 * Q525: a stripped hulk of a trade-route band (`stripHulk`) counts its `timer` down in live time; at 0, only while the hulk lies farther than `clear` m from the player (the same gate as `respawnLine`: 1.5 x sight), the band is fresh again: the hulk is gone and a new ship with a full hold
 * starts at the far end of its leg from the player, hunting again after `regroup` s. A hulk that stays in view waits. The timer is saved with the hulk. Returns how many came back.
 */
export function respawnHulk(st: Pirates, ctx: Pick<PirateCtx, 'routes' | 'player'>, dt: number, clear = T().sight * 1.5, off = false): number {
  let n = 0
  if (off) return n // (Q794: after the base no band comes back: its hulk stays)
  for (const p of st.ships) {
    if (p.state !== 'beaten' || !p.hulk || p.leg) continue
    p.timer = Math.max(0, p.timer - dt)
    if (p.timer > 0) continue
    if (ctx.player && Math.hypot(p.x - ctx.player.x, p.z - ctx.player.z) <= clear) continue
    const leg = legOf(ctx.routes, p)
    p.hulk = false; p.salvaged = false; p.cargo = true; p.sighted = false; p.seenT = Infinity; p.spotT = Infinity
    vanish(p, leg, ctx.player)
    n++
  }
  return n
}

/** Q794: where on `leg` a new after-the-base ship may be put: the middle, or 16 m on when a wreck lies there; undefined while that spot is within `clear` m of the player or another living ship sits on it (wait). */
export function freeBeatSpot(st: Pirates, leg: Leg, player: { x: number; z: number } | undefined, clear: number): number | undefined {
  let along = leg.length / 2
  const at = (a: number): [number, number] => pointAt(leg, a), near = (a: number, r: number, wreck: boolean): boolean => st.ships.some((q) => (q.state === 'beaten') === wreck && Math.hypot(q.x - at(a)[0], q.z - at(a)[1]) < r)
  if (near(along, 12, true)) along += 16 // (a wreck lies where the ship went down, often the middle: the next one starts beside it)
  if (player && Math.hypot(at(along)[0] - player.x, at(along)[1] - player.z) <= clear) return undefined
  return near(along, 20, false) ? undefined : along
}
/**
 * Q794 (Pavel 2026-11-29: "one small and one large can always be found, if you're blood-thirsty"): a beaten after-the-base ship's wreck stays, and `TUNING.pirates.hulkRespawn` s of live time after it fell (its `timer`, saved with it) the next ship of its slot (the next generation id) takes the middle of the same
 * beat, but only while that spot is farther than `clear` m from the player (it never appears in view) and no other ship sits on it. Returns how many were placed.
 */
export function respawnAfter(st: Pirates, ctx: Pick<PirateCtx, 'player'>, dt: number, clear = T().sight * 1.5): number {
  let n = 0
  for (const p of [...st.ships]) {
    if (p.state !== 'beaten' || !p.leg || !isAfterBand(p.id)) continue
    const slot = afterSlot(p.id), gen = afterGen(p.id)
    if (st.ships.some((q) => isAfterBand(q.id) && afterSlot(q.id) === slot && afterGen(q.id) > gen)) continue // (already replaced)
    p.timer = Math.max(0, p.timer - dt)
    if (p.timer > 0 || gen + 1 >= AFTER_GENERATIONS) continue
    const along = freeBeatSpot(st, p.leg, ctx.player, clear)
    if (along === undefined) continue
    st.ships.push(afterShip(afterId(slot, gen + 1), p.leg, along, p.dir > 0 ? -1 : 1)); n++
  }
  return n
}

/** The pirates' hull circles as colliders for the collision hash (kind 'ship', with their velocity unless `moving` is false: frozen time), and a wreck as one still circle (with `seed`: with the `top` of its hull as it
 *  lies in the sand, Q681, so a ship crosses a buried one); only those within `range` of (px, pz). */
export function pirateColliders(st: Pirates, px: number, pz: number, moving = true, range = TUNING.traffic.collideRange, seed?: number): Collider[] {
  const out: Collider[] = []
  for (const p of st.ships) {
    if (Math.hypot(p.x - px, p.z - pz) >= range) continue
    if (p.state === 'beaten') out.push({ x: p.x, z: p.z, r: WRECK_R, kind: 'rock', ...(seed === undefined ? {} : colTop(wreckLie(seed, p))) })
    else out.push(...hullColliders(p, p.hull, moving))
  }
  return out
}

// ---------- saving ----------

export const piratesKey = (seed: number): string => `shifting-sands:pirates:v1:seed${seed}`
const r2 = (v: number): number => Math.round(v * 100) / 100

/** The save: [1, warned routes, [id, hull (0 medium, 1 small), route, dir (0 back, 1 out), along, x, z, heading, state index, timer, hold, fights, cargo (0/1), sighted (0/1), salvaged (0/1), hulk (0/1; older saves have 15 numbers: no hulk), sunk sand time (Q681; only when not 0, older saves have 16: 0)] ...]. A fight in progress saves as a patrol: the fight's own save (battle:v2, src/sim/fightSave.ts) says the rest. */
export function encodePirates(st: Pirates): string {
  return JSON.stringify([1, st.warned, ...st.ships.filter((p) => !isNamedBand(p.id) && !isAfterBand(p.id)).map(pirateRow)]) // (Q771: a named ship is saved in its own key, src/sim/namedPirates.ts: older builds cannot read its route; Q794: so are the after-the-base ships)
}
/** One pirate's save row (see `encodePirates`). */
export const pirateRow = (p: Pirate): number[] => ([p.id, PIRATE_HULLS.indexOf(p.hull), p.route, p.dir > 0 ? 1 : 0, r2(p.along), r2(p.x), r2(p.z), r2(p.heading), PIRATE_STATES.indexOf(p.state), r2(p.timer), r2(p.hold), p.fights, p.cargo ? 1 : 0, p.sighted ? 1 : 0, p.salvaged ? 1 : 0, p.hulk ? 1 : 0, ...(p.sunkSand > 0 ? [Math.round(p.sunkSand * 10) / 10] : [])]) // (sunk sand only when not 0: the stable copy, 0.7.0, reads 15 or 16 numbers: the Version row shares the saves)

/** A saved world's pirates for `routes`; undefined for anything missing, malformed or of another layout (a route that is not there, a position outside the world: the caller spawns fresh ones). `limit` = the world's half size. */
export function decodePirates(text: string | null | undefined, routes: readonly Route[], limit: number, seed?: number, withLines = true, withBands = true): Pirates | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || a[0] !== 1 || !Array.isArray(a[1])) return undefined
    const warned = (a[1] as unknown[]).filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < routes.length)
    const ships: Pirate[] = []
    for (const row of a.slice(2)) {
      if (!Array.isArray(row) || (row.length < 15 || row.length > 17) || !row.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
      const [id, hi, route, dir, along, x, z, heading, si, timer, hold, fights, cargo, sighted, salvaged, hulk = 0, sunk = 0] = row as number[]
      if (!withLines && id! >= LINE_BAND_BASE) continue // (Q771: the storm has lifted: a saved line ship, living or a wreck, is dropped, not a reason to refuse the save)
      if (!withBands && id! < LINE_BAND_BASE && PIRATE_STATES[si!] !== 'beaten') continue // (Q794: the pirate base is destroyed: a saved LIVING route band, large band or named ship's row is dropped, not a reason to refuse the save; a wreck stays)
      const line = route! < 0 ? lineShips(seed ?? -1)[-1 - route!] : undefined, hull = PIRATE_HULLS[hi!], state = PIRATE_STATES[si!], rt = line ? { out: line.leg } : routes[route!]
      if (!hull || !state || !rt || !Number.isInteger(id) || id! < 0 || !Number.isInteger(fights) || fights! < 0 || Math.abs(x!) > limit || Math.abs(z!) > limit || along! < 0 || along! > rt.out.length + 1 || timer! < 0 || hold! < 0) return undefined
      if (!!line !== (id! >= LINE_BAND_BASE) || (line && lineK(id!) !== line.k)) return undefined
      const p = blank(id!, hull, route!, dir! > 0 ? 1 : -1, along!, rt.out)
      if (line) p.leg = line.leg
      p.x = x!; p.z = z!; p.heading = heading!; p.state = state === 'engage' ? 'patrol' : state; p.timer = timer!; p.hold = hold!; p.fights = fights!; p.cargo = cargo === 1; p.sighted = sighted === 1; p.salvaged = salvaged === 1; p.hulk = hulk === 1 && state === 'beaten'; p.sunkSand = state === 'beaten' ? Math.max(0, sunk!) : 0
      p.lastX = x!; p.lastZ = z!; p.lastHeading = heading!
      ships.push(p)
    }
    if (new Set(ships.map((s) => s.id)).size !== ships.length) return undefined
    return seed === undefined || !withLines ? { ships, warned, tick: 0 } : withLine({ ships, warned, tick: 0 }, seed)
  } catch { return undefined }
}

/**
 * Q771: a named ship's saved row (`pirateRow`, in src/sim/namedPirates.ts's own save) back into a ship of beat `leg` (named ship `k`); undefined for anything malformed, of another ship or outside the world (`limit` = half its size).
 * Like `decodePirates`' rows: a ship in a fight loads as a patrol (the fight's own save puts it back), a wreck keeps its sunk sand time.
 */
export function namedFromRow(row: unknown, leg: Leg, k: number, limit: number): Pirate | undefined {
  if (!Array.isArray(row) || row.length < 15 || row.length > 17 || !row.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
  const [id, hi, route, dir, along, x, z, , si, timer, hold, fights] = row as number[]
  const state = PIRATE_STATES[si!]
  if (id !== NAMED_BASE + k || route !== namedRoute(k) || PIRATE_HULLS[hi!] !== 'pirateLarge' || !state || !Number.isInteger(fights) || fights! < 0 || Math.abs(x!) > limit || Math.abs(z!) > limit || along! < 0 || along! > leg.length + 1 || timer! < 0 || hold! < 0) return undefined
  const p = namedShip(k, leg, along!, dir! > 0 ? 1 : -1)
  return fillRow(p, row as number[], state)
}
/** Q794: an after-the-base ship's saved row (`pirateRow`, in the named key) back into band `id` (src/sim/namedIds.ts) on its haunt's beat `leg`; undefined for anything malformed or of another ship. */
export function afterFromRow(row: unknown, leg: Leg, id: number, limit: number): Pirate | undefined {
  if (!Array.isArray(row) || row.length < 15 || row.length > 17 || !row.every((n) => typeof n === 'number' && Number.isFinite(n)) || !isAfterBand(id)) return undefined
  const [rid, hi, route, dir, along, x, z, , si, timer, hold, fights] = row as number[]
  const state = PIRATE_STATES[si!]
  if (rid !== id || route !== afterRoute(afterSlot(id)) || PIRATE_HULLS[hi!] !== (afterSlot(id) === 0 ? 'pirateSmall' : 'pirateLarge') || !state || !Number.isInteger(fights) || fights! < 0 || Math.abs(x!) > limit || Math.abs(z!) > limit || along! < 0 || along! > leg.length + 1 || timer! < 0 || hold! < 0) return undefined
  return fillRow(afterShip(id, leg, along!, dir! > 0 ? 1 : -1), row as number[], state)
}
function fillRow(p: Pirate, row: number[], state: PirateState): Pirate {
  const [, , , , , x, z, heading, , timer, hold, fights, cargo, sighted, salvaged, hulk = 0, sunk = 0] = row // (a row of 15 numbers has no hulk, one of 16 no sunk sand)
  p.x = x!; p.z = z!; p.heading = heading!; p.state = state === 'engage' ? 'patrol' : state; p.timer = timer!; p.hold = hold!; p.fights = fights!; p.cargo = cargo === 1; p.sighted = sighted === 1; p.salvaged = salvaged === 1; p.hulk = hulk === 1 && state === 'beaten'
  p.sunkSand = state === 'beaten' ? Math.max(0, sunk!) : 0
  p.lastX = x!; p.lastZ = z!; p.lastHeading = heading!
  return p
}
