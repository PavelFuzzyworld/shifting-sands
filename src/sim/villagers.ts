// Villagers (Q274 slice 2, Q293): the PEOPLE of a village and the ground they walk on. Who is where and doing what is not computed here: since Q293 each person is a simulated agent
// (agents.ts: needs, a goal, a walk along `pathBetween`), so nothing in this file knows the clock. What stays: the roster (`villagersOf`: roles, models, homes, from the world seed), the
// standing places of a spot (`standsOf`, `poolOf`: where a person may stand, clear of every solid circle) and the ground height under a point (`groundAt`). Pure: no engine, no DOM.
import { CIVILIANS, WORKER, type CrewClip } from './crew.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { layoutSeed, type Village } from './village.ts'
import type { StrandedSite } from './stranded.ts'
import { inShipLane, walkBlockers } from './villagePaths.ts'
import { type Spot, type SpotKind } from './villageSpots.ts'

export type Role = 'keeper' | 'docker' | 'fisher' | 'resident'

export interface Villager {
  /** Which village (index in the world's village list) and which person in it. */
  village: number
  index: number
  /** `v${village}:${index}`: the character pool key, and the seed of the person's agent. */
  key: string
  model: string
  role: Role
  /** Spot id of the person's door. */
  home: number
  /** A keeper's own stall (spot id); -1 for everybody else. */
  stall: number
  /** Where the person sleeps (Q291): index in `Village.beds`. A bed in a house makes that house's door the person's `home`; the docker and the fisher have a floor mat by the camp fire when the village has one. */
  bed: number
}

export interface VillagerPose {
  key: string
  model: string
  x: number
  y: number
  z: number
  rotY: number
  clip: CrewClip
  /** False while the person cannot be seen at all (kept for callers; nobody is invisible by the clock any more). */
  visible: boolean
  /** Lying on a bed or mat (Q291): the `die` clip held on its last frame. */
  lying?: boolean
  /** What the person carries in the hand (Q292): a model name (a harvested crop, a crate), drawn on the right arm. */
  hold?: string
  /** The index of the house the person is INSIDE (walked past the door, or in bed): (drawn like everybody else: the house is an open pavilion, Q291). */
  house?: number
}

const spotsByKind = new WeakMap<Spot[], Map<SpotKind, Spot[]>>()
export const ofKind = (v: Village, kind: SpotKind): Spot[] => {
  let m = spotsByKind.get(v.spots)
  if (!m) { m = new Map(); spotsByKind.set(v.spots, m) }
  let l = m.get(kind)
  if (!l) { l = v.spots.filter(s => s.kind === kind); m.set(kind, l) }
  return l
}

/** The people of village `vi`: houses * perHouse + extra (then, from Q280, the `returned` travellers who came home, appended in the order given); one keeper per stall, one docker, one fisher, residents for the rest. Deterministic from the seed; callers should cache the list. */
export function villagersOf(seed: number, vi: number, v: Village, returned: readonly Pick<StrandedSite, 'id' | 'model'>[] = []): Villager[] {
  const rng = stream(layoutSeed(seed, vi), 'village:people')
  const doors = ofKind(v, 'door'), stalls = ofKind(v, 'stall')
  const count = v.people ?? v.houses * TUNING.villagers.perHouse + TUNING.villagers.extra
  const out: Villager[] = []
  const inHouses = v.beds.filter(b => b.house >= 0), mats = v.beds.filter(b => b.house < 0) // docker and fisher take the mats first, everybody else the beds in the houses, then whatever is left over; nobody shares unless there are fewer places than people
  let nextHouse = 0, nextMat = 0
  for (let i = 0; i < count; i++) {
    const role: Role = i < stalls.length ? 'keeper' : i === stalls.length ? 'docker' : i === stalls.length + 1 ? 'fisher' : 'resident'
    const model = role === 'docker' ? WORKER : CIVILIANS[Math.floor(rng() * CIVILIANS.length)]!
    const wantMat = role === 'docker' || role === 'fisher'
    const bed = (wantMat ? mats[nextMat++] ?? inHouses[nextHouse++] : inHouses[nextHouse++] ?? mats[nextMat++]) ?? v.beds[i % Math.max(1, v.beds.length)]
    const home = bed && bed.house >= 0 ? doors[bed.house]?.id ?? 0 : doors[i % Math.max(1, doors.length)]?.id ?? 0
    out.push({ village: vi, index: i, key: `v${vi}:${i}`, model, role, home, stall: role === 'keeper' ? stalls[i]!.id : -1, bed: bed?.id ?? -1 })
  }
  // Q280: the people who came home join AFTER the base roster (so nobody else changes): residents with the door of the house nearest their turn and one of the reserved floor mats.
  returned.forEach((site, k) => {
    const i = count + k, bed = mats[nextMat++] ?? v.beds[i % Math.max(1, v.beds.length)]
    out.push({ village: vi, index: i, key: `v${vi}:r${site.id}`, model: site.model, role: 'resident', home: doors[i % Math.max(1, doors.length)]?.id ?? 0, stall: -1, bed: bed?.id ?? -1 })
  })
  return out
}

/** The kind a person falls back to when no place of the wanted kind is free (a bench -> her door). */
export const FALLBACK: Partial<Record<SpotKind, SpotKind>> = { stall: 'plaza', customer: 'plaza', bench: 'door' }

/** How far (m) a standing place keeps from the edge of every solid circle (the villager test keeps 0.2). */
const STAND_CLEAR = 0.25
const STAND_MAX = 16, STAND_BASE = 1000
const GOLDEN = 2.399963
/** Height (m) of a log's top above the ground: a sitter on it is raised by this much (nature-log at scale 3 is about 0.52 m tall). */
const LOG_SEAT = 0.45
const standsCache = new WeakMap<Village, Map<number, Spot[]>>()
/** The standing places of a spot, each with an id (>= 1000, unique across spots, for the path cache). A bench has only its seats ON its log (three: the middle and 0.7 m either side along the log), never a second row behind it: a bench spot lies 0.75 m outside the log's middle (dressing: it faces the fire), so the seats are at the log's middle, raised by LOG_SEAT. Any other spot has its own point first, then a golden-angle ring around it (0.55 m outward, 0.4 m apart at least). Only places clear of the solid circles and the ship's lane are kept, and on the pier if the spot is. */
export function standsOf(v: Village, s: Spot): Spot[] {
  let m = standsCache.get(v)
  if (!m) { m = new Map(); standsCache.set(v, m) }
  const hit = m.get(s.id)
  if (hit) return hit
  const blockers = walkBlockers(v), docks = v.colliders.filter(c => c.kind === 'dock')
  const onPier = docks.some(d => Math.hypot(s.x - d.x, s.z - d.z) < d.r)
  const ok = (x: number, z: number): boolean => !inShipLane(v, x, z) && blockers.every(c => Math.hypot(x - c.x, z - c.z) >= c.r + STAND_CLEAR) && (!onPier || docks.some(d => Math.hypot(x - d.x, z - d.z) <= d.r - 0.3))
  const pad = (ofKind(v, 'plaza')[0]?.y ?? TUNING.village.baseHeight) + 0.02
  const levels = [pad, ofKind(v, 'pierEnd')[0]?.y ?? pad, ...v.decks.map(d => d.y)] // the heights something physical exists at: a platform is a deck on legs, not a ramp
  const solidGround = (x: number, z: number): boolean => { const g = groundAt(v, x, z); return levels.some(l => Math.abs(g - l) < 0.005) }
  const out: Spot[] = []
  const add = (x: number, z: number, lift = 0): void => {
    // Q290: a place stands on the ground where it is (a door's ring may be off its deck), so its height is the ground's there; a place on the walking ramp's slope (half way up a deck's side, where nothing exists) is dropped: fully on a deck or fully on the pad, plus any lift; benches keep their spot's height (the log's seat).
    if (out.length < STAND_MAX && ok(x, z) && (s.kind === 'bench' || solidGround(x, z)) && out.every(o => Math.hypot(o.x - x, o.z - z) >= 0.4)) out.push({ ...s, id: STAND_BASE + s.id * STAND_MAX + out.length, x, z, y: (s.kind === 'bench' ? s.y : groundAt(v, x, z)) + lift })
  }
  if (s.kind === 'bench') { // the seats along the log (tangent of the facing), and nothing behind it
    const fx = Math.sin(s.face), fz = Math.cos(s.face)
    for (const t of [0, 0.7, -0.7]) add(s.x + fz * t + fx * 0.75, s.z - fx * t + fz * 0.75, LOG_SEAT)
  } else {
    const own = solidGround(s.x, s.z) // the spot's own point, unless it lies on a deck's slope (the ring's places then stand in its stead)
    if (own) out.push({ ...s, id: STAND_BASE + s.id * STAND_MAX })
    for (let n = 1; n < 60 && out.length < 12; n++) { const ang = n * GOLDEN + s.id * 0.7, rad = 0.45 * Math.sqrt(n) + 0.1; add(s.x + Math.sin(ang) * rad, s.z + Math.cos(ang) * rad) }
    if (!out.length) out.push({ ...s, id: STAND_BASE + s.id * STAND_MAX }) // nowhere solid within reach: the spot itself
  }
  m.set(s.id, out)
  return out
}
/** All standing places of a kind of spot, ring by ring (every spot's own point first), the order people take them in. */
const poolsCache = new WeakMap<Village, Map<SpotKind, Spot[]>>()
export function poolOf(v: Village, kind: SpotKind): Spot[] {
  let m = poolsCache.get(v)
  if (!m) { m = new Map(); poolsCache.set(v, m) }
  let l = m.get(kind)
  if (!l) {
    const stands = ofKind(v, kind).map(s => standsOf(v, s))
    l = []
    for (let n = 0; n < STAND_MAX; n++) for (const st of stands) if (st[n]) l.push(st[n]!)
    m.set(kind, l)
  }
  return l
}

/** Ground height at (x, z) in village `v`: the floor (pad + 0.02), rising to the pier top over the pier's dock circles (a 0.6 m ramp: starts 0.4 m outside a dock circle, full 0.2 m inside it), and onto a structure's deck the same way (Q290: the ramp is measured from the platform's square edge, in its own axes). */
export function groundAt(v: Village, x: number, z: number): number {
  const pad = (ofKind(v, 'plaza')[0]?.y ?? TUNING.village.baseHeight) + 0.02, top = ofKind(v, 'pierEnd')[0]?.y ?? pad
  let lift = 0
  for (const c of v.colliders) if (c.kind === 'dock') lift = Math.max(lift, Math.min(1, Math.max(0, (c.r + 0.4 - Math.hypot(x - c.x, z - c.z)) / 0.6)))
  let y = pad + lift * (top - pad)
  for (const d of v.decks) {
    const dx = x - d.x, dz = z - d.z, c = Math.cos(d.yaw), s = Math.sin(d.yaw)
    // The platform's axes are the model's: +X is (cos yaw, -sin yaw), +Z is (sin yaw, cos yaw).
    const out = Math.max(Math.abs(dx * c - dz * s) - d.hx, Math.abs(dx * s + dz * c) - d.hz) // distance outside the square (negative inside)
    const k = Math.min(1, Math.max(0, (0.4 - out) / 0.6))
    if (k > 0) y = Math.max(y, pad + k * (d.y - pad))
  }
  return y
}
