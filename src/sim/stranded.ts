// Stranded travellers (Q274 slice 3): a few people waiting at small camps in the open desert. Where they are comes from the seed alone (never the clock): sequential candidates from the
// 'stranded' stream, kept when they are open ground (routes.ts isOpen), clear of villages, the home dock, each other and the trade lanes, and nearly flat. The player stops close and takes one
// aboard; they walk to the hull and then stand on the deck as part of the player's crew (`joinedCrew`). Rescued site ids are saved per seed (src/mapStore.ts). Pure: no engine, no DOM,
// and it must not import props.ts (props.ts imports this for the camps' props and clearings).
import { CIVILIANS, unit, type CrewClip, type CrewMember } from './crew.ts'
import type { CrewPose } from './hulls.ts'
import { getRoutes, inLane, isOpen, laneSegments } from './routes.ts'
import { stream } from './rng.ts'
import type { ShipPose } from './traffic.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { getWorld } from './world.ts'

export interface CampProp { model: string; x: number; z: number; yaw: number; scale: number }
export interface StrandedSite { id: number; x: number; y: number; z: number; face: number; model: string; camp: readonly CampProp[] }

/** Camp model scales (the village dressing's, judged by eye): campfire stones, pennant, the small row boat lying on the sand. */
const S = { fire: 3, pennant: 1.5, boat: 1 } as const
const FOOTPRINT_PENNANT = { minX: -0.199, maxX: 1.562, minZ: -0.199, maxZ: 0.199 } // MODEL_FOOTPRINTS['flag-pennant'] (copied: this module stays free of props.ts and the catalog)
const FLAT_RADIUS = 3
const FLAT_SPREAD = 0.6
const TRIES = 400

/** The camp: a fire 1.6 m in front of the person, a pennant 2.5 m to one side (the catalog centres a model's box on x and z, but the pole is at the origin: shifted so the POLE stands on the point, as villageDressing.ts does), a boat 4 m behind. */
function campOf(x: number, z: number, face: number, r: () => number): CampProp[] {
  const fx = Math.sin(face), fz = Math.cos(face), rx = Math.cos(face), rz = -Math.sin(face)
  const side = r() < 0.5 ? 1 : -1
  const yaw = r() * Math.PI * 2
  const cx = (FOOTPRINT_PENNANT.minX + FOOTPRINT_PENNANT.maxX) / 2 * S.pennant, cz = (FOOTPRINT_PENNANT.minZ + FOOTPRINT_PENNANT.maxZ) / 2 * S.pennant
  const px = x + rx * 2.5 * side, pz = z + rz * 2.5 * side
  return [
    { model: 'nature-campfire_stones', x: x + fx * 1.6, z: z + fz * 1.6, yaw: r() * Math.PI * 2, scale: S.fire },
    { model: 'flag-pennant', x: px + cx * Math.cos(yaw) + cz * Math.sin(yaw), z: pz - cx * Math.sin(yaw) + cz * Math.cos(yaw), yaw, scale: S.pennant },
    { model: 'boat-row-small', x: x - fx * 4, z: z - fz * 4, yaw: face + Math.PI / 2 + (r() - 0.5) * 0.4, scale: S.boat },
  ]
}

const cache = new Map<number, { key: string; sites: readonly StrandedSite[] }>()

/** The seed's stranded sites, in order (lowering `count` keeps the first sites). Cached per seed and tuning. */
export function strandedSites(seed: number): readonly StrandedSite[] {
  const T = TUNING.stranded, key = JSON.stringify([T, TUNING.world.size])
  const hit = cache.get(seed)
  if (hit && hit.key === key) return hit.sites
  const rng = stream(seed, 'stranded'), half = TUNING.world.size / 2
  const world = getWorld(seed)
  const segs = laneSegments(getRoutes(seed), -half, -half, half, half, 0)
  const home = world.villages[0]!.village.dock
  const sites: StrandedSite[] = []
  for (let k = 0; k < TRIES && sites.length < T.count; k++) {
    const x = (rng() * 2 - 1) * half, z = (rng() * 2 - 1) * half, face = rng() * Math.PI * 2, pick = Math.floor(rng() * 4294967296)
    if (!isOpen(seed, x, z)) continue
    if (world.villages.some((v) => Math.hypot(v.village.cx - x, v.village.cz - z) < T.villageClear)) continue
    if (Math.hypot(home.x - x, home.z - z) < T.homeClear) continue
    if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < T.spacing)) continue
    if (inLane(segs, x, z, T.laneClear)) continue
    const y = heightAt(seed, x, z)
    let lo = y, hi = y
    for (let i = 0; i < 8; i++) {
      const h = heightAt(seed, x + Math.cos(i * Math.PI / 4) * FLAT_RADIUS, z + Math.sin(i * Math.PI / 4) * FLAT_RADIUS)
      lo = Math.min(lo, h); hi = Math.max(hi, h)
    }
    if (hi - lo > FLAT_SPREAD) continue
    sites.push({ id: sites.length, x, y, z, face, model: CIVILIANS[pick % CIVILIANS.length]!, camp: campOf(x, z, face, rng) })
  }
  cache.set(seed, { key, sites })
  return sites
}

export type BoardState = 'ok' | 'tooFast' | 'far'

/** Can this ship take the traveller aboard now? 'far': the ship's centre is beyond pickupRange; 'tooFast': close but faster than pickupSpeed. */
export function boardState(s: Pick<StrandedSite, 'x' | 'z'>, ship: { x: number; z: number; vx: number; vz: number }): BoardState {
  const T = TUNING.stranded
  if (Math.hypot(ship.x - s.x, ship.z - s.z) > T.pickupRange) return 'far'
  return Math.hypot(ship.vx, ship.vz) > T.pickupSpeed ? 'tooFast' : 'ok'
}

/** The nearest unrescued site within reach (state 'ok' or 'tooFast'), if any. */
export function nearestBoardable<S extends Pick<StrandedSite, 'id' | 'x' | 'z'>>(sites: readonly S[], rescued: ReadonlySet<number>, ship: { x: number; z: number; vx: number; vz: number }): { site: S; state: 'ok' | 'tooFast' } | undefined {
  let best: { site: S; state: 'ok' | 'tooFast' } | undefined, bd = Infinity
  for (const site of sites) {
    if (rescued.has(site.id)) continue
    const st = boardState(site, ship)
    if (st === 'far') continue
    const d = Math.hypot(ship.x - site.x, ship.z - site.z)
    if (d < bd) { bd = d; best = { site, state: st } }
  }
  return best
}

export interface BoardingState { id: number; t: number }
export type BoardEvent = { type: 'started'; id: number } | { type: 'finished'; id: number } | { type: 'cancelled'; id: number }

/** A boarding in progress is cancelled when the ship leaves: faster than pickupSpeed * this, or farther than pickupRange * CANCEL_RANGE from the camp. (Looser than the start rule so a small wobble does not cancel.) */
const CANCEL_SPEED = 1.5
const CANCEL_RANGE = 1.6

/** One tick of the boarding. No boarding: the nearest boardable site is offered (`hint`) and `interact` starts it only when its state is 'ok' and the deck has room (rescued.length < JOIN_SPOTS.length). Boarding: `t` grows by dt; if the ship goes too fast or too far from the site it is CANCELLED (the traveller goes back to the camp); at boardSeconds it FINISHES (the caller appends the id; a site already rescued finishes nothing). Pure: returns the new state, the hint and the events. */
export function stepBoarding(
  state: BoardingState | undefined, interact: boolean, ship: { x: number; z: number; vx: number; vz: number }, dt: number,
  rescued: readonly number[], sites: readonly Pick<StrandedSite, 'id' | 'x' | 'z'>[],
): { state: BoardingState | undefined; hint: 'ok' | 'tooFast' | undefined; events: BoardEvent[] } {
  const T = TUNING.stranded
  if (state) {
    const site = sites.find((s) => s.id === state.id)
    if (!site || rescued.includes(state.id)) return { state: undefined, hint: undefined, events: [] }
    if (Math.hypot(ship.x - site.x, ship.z - site.z) > T.pickupRange * CANCEL_RANGE || Math.hypot(ship.vx, ship.vz) > T.pickupSpeed * CANCEL_SPEED) return { state: undefined, hint: undefined, events: [{ type: 'cancelled', id: state.id }] }
    const t = state.t + dt
    if (t >= T.boardSeconds) return { state: undefined, hint: undefined, events: [{ type: 'finished', id: state.id }] }
    return { state: { id: state.id, t }, hint: undefined, events: [] }
  }
  if (rescued.length >= JOIN_SPOTS.length) return { state: undefined, hint: undefined, events: [] }
  const near = nearestBoardable(sites, new Set(rescued), ship)
  if (near?.state === 'ok' && interact) return { state: { id: near.site.id, t: 0 }, hint: undefined, events: [{ type: 'started', id: near.site.id }] }
  return { state: undefined, hint: near?.state, events: [] }
}

/** What an unrescued traveller does: sits by the fire at night (night > 0.5), waves and jumps for a ship within greetRange (facing it), otherwise stands idle facing their camp's way. */
export function strandedClip(s: Pick<StrandedSite, 'x' | 'z' | 'face'>, ship: { x: number; z: number }, t: number, night: number): { clip: CrewClip; rotY: number } {
  if (night > 0.5) return { clip: { name: 'sit', loop: true }, rotY: s.face }
  const dx = ship.x - s.x, dz = ship.z - s.z
  if (Math.hypot(dx, dz) <= TUNING.stranded.greetRange) {
    const phase = Math.floor((t + unit(`stranded:${s.x.toFixed(1)}:${s.z.toFixed(1)}`) * 2.7) / 1.35)
    return { clip: { name: phase % 2 === 0 ? 'jump' : 'emote-yes', loop: true }, rotY: Math.atan2(dx, dz) }
  }
  return { clip: { name: 'idle', loop: true }, rotY: s.face }
}

/** Metres from the ship's centre line to the point beside the hull where a boarding traveller ends up. */
const BESIDE = 2.6

/** The boarding walk, `t` seconds in (0..boardSeconds): from the camp to the nearest point beside the hull (the ship may move: asked afresh each frame), walking. */
export function boardingPose(s: Pick<StrandedSite, 'x' | 'y' | 'z' | 'face'>, ship: ShipPose, t: number): { x: number; y: number; z: number; rotY: number; clip: CrewClip } {
  const u = Math.max(0, Math.min(1, t / TUNING.stranded.boardSeconds))
  const px = Math.cos(ship.heading), pz = -Math.sin(ship.heading) // across the ship
  const sign = (s.x - ship.x) * px + (s.z - ship.z) * pz >= 0 ? 1 : -1
  const ex = ship.x + px * BESIDE * sign, ez = ship.z + pz * BESIDE * sign
  const x = s.x + (ex - s.x) * u, z = s.z + (ez - s.z) * u
  const dx = ex - s.x, dz = ez - s.z
  return { x, y: s.y, z, rotY: Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : s.face, clip: { name: 'walk', loop: true } }
}

/** Where the rescued stand on the player's deck, in the order they come aboard (ship-medium, ship-local metres; main deck 2.3 up, bow deck 2.6, stern castle 3.5; the bow pair face outward). Heights are by eye. */
export const JOIN_SPOTS: readonly { bow: number; side: number; up: number; yaw: number; pose: CrewPose }[] = [
  { bow: -1.6, side: 1.3, up: 2.3, yaw: 0, pose: 'work' },
  { bow: -1.6, side: -1.3, up: 2.3, yaw: 0, pose: 'chat' },
  { bow: -0.4, side: 1.3, up: 2.3, yaw: 0, pose: 'sit' },
  { bow: -0.4, side: -1.3, up: 2.3, yaw: 0, pose: 'chat' },
  { bow: 3.0, side: 0.6, up: 2.6, yaw: -0.6, pose: 'chat' },
  { bow: 3.0, side: -0.6, up: 2.6, yaw: 0.6, pose: 'idle' },
  { bow: -3.3, side: 1.3, up: 3.5, yaw: 0, pose: 'chat' },
  { bow: -3.3, side: -1.3, up: 3.5, yaw: 0, pose: 'idle' },
]

/** The rescued travellers as crew members: the k-th rescued takes JOIN_SPOTS[k] with the look of their site, at crew index 3 + k (the player's own three are 0..2). */
export function joinedCrew(seed: number, rescued: readonly number[]): CrewMember[] {
  const sites = strandedSites(seed), out: CrewMember[] = []
  rescued.slice(0, JOIN_SPOTS.length).forEach((id, k) => {
    const site = sites[id], spot = JOIN_SPOTS[k]!
    if (site) out.push({ index: 3 + k, model: site.model, bow: spot.bow, side: spot.side, up: spot.up, yaw: spot.yaw, pose: spot.pose })
  })
  return out
}

export const rescuedKey = (seed: number): string => `shifting-sands:rescued:v1:seed${seed}`
export const encodeRescued = (list: readonly number[]): string => JSON.stringify({ v: 1, rescued: list })

/** Reads a saved list: integers in [0, count), no repeats, at most JOIN_SPOTS.length; anything missing or malformed gives []. */
export function decodeRescued(text: string | null, count: number): number[] {
  if (!text) return []
  try {
    const o = JSON.parse(text) as { v?: unknown; rescued?: unknown }
    if (!o || o.v !== 1 || !Array.isArray(o.rescued)) return []
    const out: number[] = []
    for (const id of o.rescued) if (Number.isInteger(id) && id >= 0 && id < count && !out.includes(id as number) && out.length < JOIN_SPOTS.length) out.push(id as number)
    return out
  } catch {
    return []
  }
}
