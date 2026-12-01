// Stranded travellers (Q274 slice 3): a few people waiting at small camps in the open desert. Where they are comes from the seed alone (never the clock): sequential candidates from the
// 'stranded' stream, kept when they are open ground (routes.ts isOpen), clear of villages, the home dock, each other and the trade lanes, and nearly flat. The player stops close and takes one
// aboard; they walk to the hull and then sit or stand in a seat on the deck (`joinedCrew`; Q608: past the seats they ride in the hold, src/sim/hold.ts). Rescued site ids are saved per seed (src/mapStore.ts). Pure: no engine, no DOM,
// and it must not import props.ts (props.ts imports this for the camps' props and clearings).
import { CIVILIANS, unit, type CrewClip, type CrewMember } from './crew.ts'
import type { CrewPose } from './hulls.ts'
import { getRoutes, inLane, isOpen, laneSegments } from './routes.ts'
import { stream } from './rng.ts'
import type { ShipPose } from './traffic.ts'
import { heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { getWorld } from './world.ts'
import { cutOffRegion, inRegion, regionDepth } from './pirateLine.ts'

export interface CampProp { model: string; x: number; z: number; yaw: number; scale: number }
/** `home` (Q280; Q821): the village the traveller belongs to and must be taken back to: any village, the player's home (0) too when the world's `homeLost` is above 0 (the nearest camps outside the south-west are the home village's: villagers blown out into the dunes by the storm). */
export interface StrandedSite { id: number; x: number; y: number; z: number; face: number; model: string; camp: readonly CampProp[]; home: number }

/** Camp model scales (the village dressing's, judged by eye): campfire stones, pennant, the small row boat lying on the sand. */
const S = { fire: 3, pennant: 1.5, boat: 1 } as const
const FOOTPRINT_PENNANT = { minX: -0.199, maxX: 1.562, minZ: -0.199, maxZ: 0.199 } // MODEL_FOOTPRINTS['flag-pennant'] (copied: this module stays free of props.ts and the catalog)
const FLAT_RADIUS = 3
const FLAT_SPREAD = 0.6
const TRIES = 400
/** Q830: a camp that must move looks for the nearest valid spot on a grid of this step (m) out to this many steps (about 600 m). */
const MOVE_STEP = 12
const MOVE_REACH = 50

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
/**
 * Q821: how many camps hold the HOME village's own people (Pavel 2026-11-30: "stranding a villager or two"). A NEW game has `TUNING.rescue.homeLost` (the story flag `homeLost`, src/sim/story.ts, written when the intro finishes); a world saved before Q821 has 0 = exactly the old assignment (none of the home's), so an old save's
 * homes, trading, hiring and rescued people's identities do not change under it. Set by the game when a world is built (`setHomeLost`); the default is the new game's. It is part of the cache key: only the `home` fields depend on it, never a camp's place.
 */
let homeLostNow: number = TUNING.rescue.homeLost
export const setHomeLost = (n: number): void => { homeLostNow = Math.max(0, Math.floor(n)) }
export const getHomeLost = (): number => homeLostNow

/** The seed's stranded sites, in order (lowering `count` keeps the first sites). Cached per seed and tuning. */
export function strandedSites(seed: number): readonly StrandedSite[] {
  const T = TUNING.stranded, key = JSON.stringify([T, TUNING.world.size, homeLostNow])
  const hit = cache.get(seed)
  if (hit && hit.key === key) return hit.sites
  const rng = stream(seed, 'stranded'), half = TUNING.world.size / 2
  const world = getWorld(seed)
  const segs = laneSegments(getRoutes(seed), -half, -half, half, half, 0)
  const home = world.villages[0]!.village.dock
  const sites: StrandedSite[] = []
  const region = cutOffRegion(seed)
  /** Open, clear of villages / the home dock / lanes, and nearly flat: everything but the spacing to other camps and the pirates' region. */
  const fits = (x: number, z: number): boolean => {
    if (!isOpen(seed, x, z)) return false
    if (world.villages.some((v) => Math.hypot(v.village.cx - x, v.village.cz - z) < T.villageClear)) return false
    if (Math.hypot(home.x - x, home.z - z) < T.homeClear) return false
    if (inLane(segs, x, z, T.laneClear)) return false
    const y = heightAtRest(seed, x, z) // (Q681: placement reads the ground at rest)
    let lo = y, hi = y
    for (let i = 0; i < 8; i++) {
      const h = heightAtRest(seed, x + Math.cos(i * Math.PI / 4) * FLAT_RADIUS, z + Math.sin(i * Math.PI / 4) * FLAT_RADIUS)
      lo = Math.min(lo, h); hi = Math.max(hi, h)
    }
    return hi - lo <= FLAT_SPREAD
  }
  const draw = () => ({ x: (rng() * 2 - 1) * half, z: (rng() * 2 - 1) * half, face: rng() * Math.PI * 2, pick: Math.floor(rng() * 4294967296) })
  for (let k = 0; k < TRIES && sites.length < T.count; k++) {
    const { x, z, face, pick } = draw()
    if (!fits(x, z) || sites.some((s) => Math.hypot(s.x - x, s.z - z) < T.spacing)) continue
    sites.push({ id: sites.length, x, y: heightAtRest(seed, x, z), z, face, model: CIVILIANS[pick % CIVILIANS.length]!, camp: campOf(x, z, face, rng), home: 0 })
  }
  // Homes are assigned on the ORIGINAL places (before Q830 moves any camp), so a camp's village, and with it every saved rescue / trade / reward, is what it always was (Q821 guarantee). A moved camp keeps its `home`, even if it now lies far from that village.
  assignHomes(sites, world.villages.map((v) => v.village), seed, homeLostNow)
  // Q830 (Pavel 2026-11-30: "the home village lost people, and some of them ended up within the pirate zone. please ensure that the pirate zone doesn't contain lost villagers"): no camp may lie in the pirates' cut-off region or within `lineClear` m of its line (rescuing them must never mean crossing or skimming the line, whose ships notice a vessel from 190 m).
  // The search above is untouched, so every camp that was already clear keeps its place AND its id (saved rescues are ids). A camp that is not is moved in place (same id, same person): to the NEAREST spot that passes every rule (a 12 m grid around it, nearest first; the other camps still to be moved do not count for spacing), so it stays in its own part of the world and what is placed after the camps (marinas, courses, finds) is disturbed as little as possible. Deterministic, no new random stream. An old save needs nothing: only ids are saved, so the person is simply somewhere else now, with the same home village (homes were assigned above, on the original places).
  const bad = (x: number, z: number): boolean => !!region && regionDepth(region, x, z) > -T.lineClear
  const pending = new Set(sites.filter((s) => bad(s.x, s.z)))
  for (const m of [...pending]) {
    const spots: { x: number; z: number; d: number }[] = []
    for (let i = -MOVE_REACH; i <= MOVE_REACH; i++) for (let j = -MOVE_REACH; j <= MOVE_REACH; j++) {
      const x = m.x + i * MOVE_STEP, z = m.z + j * MOVE_STEP, d = Math.hypot(i, j)
      if (d <= MOVE_REACH && Math.abs(x) < half && Math.abs(z) < half && !bad(x, z)) spots.push({ x, z, d })
    }
    spots.sort((p, q) => p.d - q.d || p.x - q.x || p.z - q.z)
    const face = rng() * Math.PI * 2
    const spot = spots.find((c) => fits(c.x, c.z) && !sites.some((s) => s !== m && !pending.has(s) && Math.hypot(s.x - c.x, s.z - c.z) < T.spacing))
    if (spot) sites[m.id] = { id: m.id, x: spot.x, y: heightAtRest(seed, spot.x, spot.z), z: spot.z, face, model: m.model, camp: campOf(spot.x, spot.z, face, rng), home: m.home }
    pending.delete(m)
  }
  cache.set(seed, { key, sites })
  return sites
}

/** Q280: gives every site a village to belong to, in a pass of its own AFTER placement (so the sites themselves never move). Q821: first the `homeLost` nearest camps (outside the pirates' south-west) go to the player's home village (0); with `homeLost` 0 nothing does, as before. Then, for the rest: sites in id order, each takes the nearest village other than the player's home (0) that has fewer than min(ceil(count / (villages - 1)), TUNING.rescue.matsReserve) so far (every returned person has a reserved floor mat); only a world too small for that (fewer villages than count / matsReserve) overflows into the least loaded village. A world with only the home village leaves home 0. Mutates `sites`. */
function assignHomes(sites: StrandedSite[], villages: readonly { cx: number; cz: number }[], seed = 0, homeLost = TUNING.rescue.homeLost): void {
  const others = villages.length - 1
  if (others < 1) return
  // Q821 (Pavel 2026-11-30: "stranding a villager or two": the storm blew home villagers out into the desert): the `homeLost` (0 = the old assignment, for saves from before Q821) sites NEAREST the home village (never one in the pirates' south-west region) belong to village 0: a short sail, and its dock works from the start. The rest are placed as before.
  const region = cutOffRegion(seed), mine = new Set<StrandedSite>()
  for (const s of [...sites].sort((p, q) => Math.hypot(p.x - villages[0]!.cx, p.z - villages[0]!.cz) - Math.hypot(q.x - villages[0]!.cx, q.z - villages[0]!.cz))) {
    if (mine.size >= homeLost) break
    if (region && inRegion(region, s.x, s.z)) continue
    s.home = 0; mine.add(s)
  }
  const rest = sites.filter((s) => !mine.has(s))
  const cap = Math.min(Math.ceil(rest.length / others), TUNING.rescue.matsReserve), load = new Array<number>(villages.length).fill(0)
  for (const s of rest) {
    let best = -1, bd = Infinity
    for (let vi = 1; vi < villages.length; vi++) {
      if (load[vi]! >= cap) continue
      const d = Math.hypot(villages[vi]!.cx - s.x, villages[vi]!.cz - s.z)
      if (d < bd) { bd = d; best = vi }
    }
    if (best < 0) for (let vi = 1; vi < villages.length; vi++) if (best < 0 || load[vi]! < load[best]!) best = vi // a small world: everybody still belongs somewhere
    s.home = best
    load[best]!++
  }
}

/** The sites that belong to village `vi` (the people it lost), in id order. */
export const lostOf = (seed: number, vi: number): StrandedSite[] => strandedSites(seed).filter((s) => s.home === vi)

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

/** One tick of the boarding. No boarding: the nearest boardable site is offered (`hint`) and `interact` starts it only when its state is 'ok' and there is room aboard (rescued.length < `room`: Q608, the free seats and what fits in the hold, src/sim/hold.ts roomFor). Boarding: `t` grows by dt; if the ship goes too fast or too far from the site it is CANCELLED (the traveller goes back to the camp); at boardSeconds it FINISHES (the caller appends the id; a site already rescued finishes nothing). Pure: returns the new state, the hint and the events. */
export function stepBoarding(
  state: BoardingState | undefined, interact: boolean, ship: { x: number; z: number; vx: number; vz: number }, dt: number,
  rescued: readonly number[], sites: readonly Pick<StrandedSite, 'id' | 'x' | 'z'>[], room: number = JOIN_SPOTS.length,
): { state: BoardingState | undefined; hint: 'ok' | 'tooFast' | undefined; events: BoardEvent[]; full?: boolean } {
  const T = TUNING.stranded
  if (state) {
    const site = sites.find((s) => s.id === state.id)
    if (!site || rescued.includes(state.id)) return { state: undefined, hint: undefined, events: [] }
    if (Math.hypot(ship.x - site.x, ship.z - site.z) > T.pickupRange * CANCEL_RANGE || Math.hypot(ship.vx, ship.vz) > T.pickupSpeed * CANCEL_SPEED) return { state: undefined, hint: undefined, events: [{ type: 'cancelled', id: state.id }] }
    const t = state.t + dt
    if (t >= T.boardSeconds) return { state: undefined, hint: undefined, events: [{ type: 'finished', id: state.id }] }
    return { state: { id: state.id, t }, hint: undefined, events: [] }
  }
  const set = new Set(rescued), full = rescued.length >= room
  // Q608: no free seat and no hold unit left: nobody is offered (`full: true` when a traveller stands in reach: the HUD says why).
  if (full) return { state: undefined, hint: undefined, events: [], ...(nearestBoardable(sites, set, ship) ? { full: true } : {}) }
  const near = nearestBoardable(sites, set, ship)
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

/** The rescued travellers as figures on the deck: the k-th rescued takes seat spot k with the look of their site, at crew index `base` + k (the vessel's stations are 0..base-1: the captain and the working spots). Q608: travellers past the seats ride in the hold and are not drawn. */
export function joinedCrew(seed: number, rescued: readonly number[], spots: readonly { bow: number; side: number; up: number; yaw: number; pose: CrewPose }[] = JOIN_SPOTS, base = 3): CrewMember[] {
  const sites = strandedSites(seed), out: CrewMember[] = []
  rescued.slice(0, spots.length).forEach((id, k) => {
    const site = sites[id], spot = spots[k]!
    if (site) out.push({ index: base + k, model: site.model, bow: spot.bow, side: spot.side, up: spot.up, yaw: spot.yaw, pose: spot.pose })
  })
  return out
}

/** What is saved of the rescues (Q280): the travellers aboard the player's ship (in the order they came, they take the deck spots) and those already taken home. The two lists never share an id. */
export interface RescueState {
  aboard: number[]
  home: number[]
  /** Q403: for each traveller aboard (same order), the village they came aboard at, or -1 (a camp in the desert). Absent in an older save: every traveller then boarded at a camp. They step off at the first dock that is neither their own village's nor this one (`stepOffAt`). */
  at?: number[]
  /** Q636: the working spots after the captain's (the Mates'): the traveller id at each (one of `aboard`), or -1 empty; absent = all empty. */
  mates?: number[]
  /** Q621: the travellers (ids in `home`) who got home on their own and whose reward the player has not been paid yet: paid at the next docking at their village (src/sim/ownReward.ts). SAVED under its own key (`owedKey`), not in this one; read here only to migrate a save an earlier build of Q621 wrote. Absent = nobody is owed. */
  owed?: number[]
}
export const emptyRescue = (): RescueState => ({ aboard: [], home: [] })

/** The old (v1) key: only the list of everyone aboard. Read for migration and cleared with the v2 one. */
export const rescuedKey = (seed: number): string => `shifting-sands:rescued:v1:seed${seed}`
export const rescueKeyV2 = (seed: number): string => `shifting-sands:rescued:v2:seed${seed}`
export const encodeRescue = (r: RescueState): string => JSON.stringify({ v: 2, aboard: r.aboard, home: r.home, at: r.aboard.map((_, k) => r.at?.[k] ?? -1), ...(r.mates?.some((m) => m >= 0) ? { mates: r.mates } : {}) }) // (Q621: `owed` is no longer written here: a 0.7.0 build rewrites this key without it. It has its own key, src/sim/ownReward.ts; decodeRescue still reads one an earlier build wrote here)

/** Reads a saved rescue state: v2 {aboard, home}, or v1 {rescued} (the old save: everyone was aboard, so they all are). Ids are integers in [0, count) with no repeats across both lists (Q608: so never more aboard than the world's travellers; seats and the hold limit new boardings, not the save); anything missing or malformed gives empty lists. */
export function decodeRescue(text: string | null, count: number): RescueState {
  if (!text) return emptyRescue()
  try {
    const o = JSON.parse(text) as { v?: unknown; rescued?: unknown; aboard?: unknown; home?: unknown; at?: unknown; mates?: unknown; owed?: unknown }
    if (!o) return emptyRescue()
    let aboardIn: unknown, homeIn: unknown = []
    if (o.v === 1 && Array.isArray(o.rescued)) aboardIn = o.rescued
    else if (o.v === 2 && Array.isArray(o.aboard) && Array.isArray(o.home)) { aboardIn = o.aboard; homeIn = o.home }
    else return emptyRescue()
    const seen = new Set<number>(), aboard: number[] = [], home: number[] = [], at: number[] = []
    const ok = (id: unknown): id is number => Number.isInteger(id) && (id as number) >= 0 && (id as number) < count && !seen.has(id as number)
    const atIn = Array.isArray(o.at) ? (o.at as unknown[]) : []
    ;(aboardIn as unknown[]).forEach((id, k) => { if (ok(id)) { seen.add(id); aboard.push(id); const a = atIn[k]; at.push(Number.isInteger(a) && (a as number) >= -1 && (a as number) < 1000 ? (a as number) : -1) } })
    for (const id of homeIn as unknown[]) if (ok(id)) { seen.add(id); home.push(id) }
    const on = new Set(aboard), used = new Set<number>(), mates = (Array.isArray(o.mates) ? (o.mates as unknown[]) : []).slice(0, 16).map((m) => { if (Number.isInteger(m) && on.has(m as number) && !used.has(m as number)) { used.add(m as number); return m as number } return -1 }) // (Q636: only travellers aboard, each at one spot)
    while (mates.length && mates[mates.length - 1]! < 0) mates.pop()
    const owed: number[] = []
    if (Array.isArray(o.owed)) for (const id of o.owed as unknown[]) if (Number.isInteger(id) && home.includes(id as number) && !owed.includes(id as number)) owed.push(id as number) // (Q621: only people who are home, each once; junk is dropped)
    return { aboard, home, ...(owed.length ? { owed } : {}), ...(at.some((a) => a !== -1) ? { at } : {}), ...(mates.length ? { mates } : {}) } // (`at` only when somebody boarded at a village: an older save, or only camp boardings, has none)
  } catch {
    return emptyRescue()
  }
}

/** Villages that the rescue touches (Q280): how many of village `vi`'s lost people are home, how many it lost, and whether it is whole again (trading resumes: a village that lost nobody trades from the start). */
export function villageProgress(seed: number, vi: number, state: Pick<RescueState, 'home'>): { home: number; lost: number; rescue: number; restored: boolean } {
  const lost = lostOf(seed, vi), home = lost.filter((s) => state.home.includes(s.id)).length
  return { home, lost: lost.length, rescue: lost.length ? home / lost.length : 1, restored: home >= lost.length }
}

/** Does village `vi` trade? Yes when the world has no camps at all (scenes without props, dunes: `camps` is empty, nobody is lost, so loading never waits for a rescue that cannot happen) or when it is whole again. */
export const tradesAt = (camps: readonly unknown[], seed: number, vi: number, state: Pick<RescueState, 'home'>): boolean => camps.length === 0 || villageProgress(seed, vi, state).restored

/** The travellers aboard that belong to village `vi`, in the order they came aboard. */
export const aboardFor = <S extends Pick<StrandedSite, 'id' | 'home'>>(sites: readonly S[], aboard: readonly number[], vi: number): S[] =>
  aboard.map((id) => sites.find((s) => s.id === id)).filter((s): s is S => !!s && s.home === vi)

/** Q403 (Pavel 2026-11-17: travellers ride in the cargo and step off at the next dock that is not their home): at the dock of village `vi`, which of the travellers aboard (`aboard`, with `at` = the village each boarded at or -1) step off: those whose own village (`home`) is not this one and who did not come aboard here. They wait at `vi` (src/sim/scatter.ts waiting) until the player takes them aboard again (the village menu's pick-up row) or someone brings them home. */
export const stepOffAt = (sites: readonly Pick<StrandedSite, 'id' | 'home'>[], aboard: readonly number[], at: readonly number[], vi: number): number[] =>
  aboard.filter((id, k) => { const s = sites.find((x) => x.id === id); return !!s && s.home !== vi && (at[k] ?? -1) !== vi })

export type DeliverState = 'ok' | 'tooFast' | 'far'
/** Can the ship put people ashore at this village's dock now? Within TUNING.rescue.deliverRange of the dock, at no more than pickupSpeed. */
export function deliverState(dock: { x: number; z: number }, ship: { x: number; z: number; vx: number; vz: number }): DeliverState {
  if (Math.hypot(ship.x - dock.x, ship.z - dock.z) > TUNING.rescue.deliverRange) return 'far'
  return Math.hypot(ship.vx, ship.vz) > TUNING.stranded.pickupSpeed ? 'tooFast' : 'ok'
}

/** A landing in progress is cancelled when the ship moves off faster than pickupSpeed * CANCEL_SPEED or farther than deliverRange * CANCEL_RANGE from the dock (the person stays aboard). */
export interface LandingState { id: number; t: number }
export interface LandingHint { state: 'ok' | 'tooFast'; count: number }
/** One tick of a landing at village `vi` (the mirror of stepBoarding): offers `Bring home (count)` while someone aboard belongs here and the ship is in reach; Interact starts landing the first of them (only when state 'ok'); `t` grows by dt, cancelled when the ship leaves, finished at TUNING.rescue.landSeconds (the caller moves the id from aboard to home). */
export function stepLanding(
  state: LandingState | undefined, interact: boolean, ship: { x: number; z: number; vx: number; vz: number }, dt: number,
  aboard: readonly number[], sites: readonly Pick<StrandedSite, 'id' | 'home'>[], vi: number, dock: { x: number; z: number },
): { state: LandingState | undefined; hint: LandingHint | undefined; events: BoardEvent[] } {
  const R = TUNING.rescue
  if (state) {
    if (!aboard.includes(state.id)) return { state: undefined, hint: undefined, events: [] }
    if (Math.hypot(ship.x - dock.x, ship.z - dock.z) > R.deliverRange * CANCEL_RANGE || Math.hypot(ship.vx, ship.vz) > TUNING.stranded.pickupSpeed * CANCEL_SPEED) return { state: undefined, hint: undefined, events: [{ type: 'cancelled', id: state.id }] }
    const t = state.t + dt
    if (t >= R.landSeconds) return { state: undefined, hint: undefined, events: [{ type: 'finished', id: state.id }] }
    return { state: { id: state.id, t }, hint: undefined, events: [] }
  }
  const mine = aboardFor(sites, aboard, vi)
  const st = deliverState(dock, ship)
  if (!mine.length || st === 'far') return { state: undefined, hint: undefined, events: [] }
  if (st === 'ok' && interact) return { state: { id: mine[0]!.id, t: 0 }, hint: undefined, events: [{ type: 'started', id: mine[0]!.id }] }
  return { state: undefined, hint: { state: st, count: mine.length }, events: [] }
}

/** The landing walk, `t` seconds in (0..landSeconds): from `from` (beside the hull) to `to` (the pier stand), walking; faces the way it goes. */
export function landingPose(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, t: number): { x: number; y: number; z: number; rotY: number; clip: CrewClip } {
  const u = Math.max(0, Math.min(1, t / TUNING.rescue.landSeconds)), dx = to.x - from.x, dz = to.z - from.z
  return { x: from.x + dx * u, y: from.y + (to.y - from.y) * u, z: from.z + dz * u, rotY: Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : 0, clip: { name: 'walk', loop: true } }
}
