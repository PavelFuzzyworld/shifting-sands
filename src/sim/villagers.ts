// Villagers (Q274 slice 2): the people of a village and where each one is at any moment. Everything is a pure function of (world seed, village, person, time of day): nobody has state, so a saved
// game, a reload and a test all see the same people. Each role has a daily schedule (clock hours, each boundary shifted by a little per person per day); the active slot says what to do and
// where (a spot of the village, villageSpots.ts); the person walks there from the previous slot's spot along `pathBetween` and then does the slot's activity. Pure: no engine, no DOM.
import { CIVILIANS, WORKER, actionClip, unit, type CrewClip } from './crew.ts'
import { clockHours, dayIndexOf, dayMoments, todOfHour, wrapDay } from './daylight.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { layoutSeed, type Village } from './village.ts'
import { inShipLane, pathBetween, walkBlockers } from './villagePaths.ts'
import { faceOf, type Spot, type SpotKind } from './villageSpots.ts'

export type Role = 'keeper' | 'docker' | 'fisher' | 'resident'
export type ActivityKind = 'sleep' | 'idle' | 'work' | 'trade' | 'sit' | 'wait' | 'fish' | 'stroll'

export interface Activity {
  /** Clock hour (0..24) the slot starts; a slot lasts until the next one starts (the last wraps to the first of the next day). */
  from: number
  kind: ActivityKind
  spot: SpotKind
}

const act = (from: number, kind: ActivityKind, spot: SpotKind): Activity => ({ from, kind, spot })
/** The daily schedules, in order of start hour; the last slot (the night's sleep) carries over midnight into the first of the next day. */
export const SCHEDULES: Record<Role, readonly Activity[]> = {
  keeper: [act(6, 'idle', 'door'), act(7, 'work', 'stall'), act(12, 'sit', 'bench'), act(13, 'work', 'stall'), act(19, 'sit', 'bench'), act(21, 'idle', 'door'), act(21.5, 'sleep', 'door')],
  docker: [act(5.5, 'idle', 'door'), act(6.5, 'work', 'cargo'), act(11, 'wait', 'pierEnd'), act(12, 'work', 'cargo'), act(17, 'idle', 'gate'), act(19, 'sit', 'bench'), act(21, 'sleep', 'door')],
  fisher: [act(5, 'fish', 'pierEnd'), act(11, 'sit', 'bench'), act(13, 'fish', 'pierEnd'), act(18, 'sit', 'bench'), act(20.5, 'sleep', 'door')],
  resident: [act(6.5, 'idle', 'door'), act(8, 'stroll', 'plaza'), act(10, 'trade', 'customer'), act(12, 'sit', 'bench'), act(14, 'stroll', 'gate'), act(16, 'trade', 'customer'), act(18, 'sit', 'bench'), act(21, 'idle', 'door'), act(22, 'sleep', 'door')],
}

export interface Villager {
  /** Which village (index in the world's village list) and which person in it. */
  village: number
  index: number
  /** `v${village}:${index}`: the character pool key, and the seed of the person's timing. */
  key: string
  model: string
  role: Role
  /** Spot id of the person's door. */
  home: number
  /** A keeper's own stall (spot id); -1 for everybody else. */
  stall: number
  /** Per spot kind this person ever uses (or falls back to): [rank among the village's people who use it, how many do]. Gives everybody a different standing place at the same kind of spot. */
  seats: Partial<Record<SpotKind, [number, number]>>
}

export interface VillagerPose {
  key: string
  model: string
  x: number
  y: number
  z: number
  rotY: number
  clip: CrewClip
  /** False while asleep indoors. */
  visible: boolean
}

const spotsByKind = new WeakMap<Spot[], Map<SpotKind, Spot[]>>()
const ofKind = (v: Village, kind: SpotKind): Spot[] => {
  let m = spotsByKind.get(v.spots)
  if (!m) { m = new Map(); spotsByKind.set(v.spots, m) }
  let l = m.get(kind)
  if (!l) { l = v.spots.filter(s => s.kind === kind); m.set(kind, l) }
  return l
}

/** The people of village `vi`: houses * perHouse + extra; one keeper per stall, one docker, one fisher, residents for the rest. Deterministic from the seed; callers should cache the list. */
export function villagersOf(seed: number, vi: number, v: Village): Villager[] {
  const rng = stream(layoutSeed(seed, vi), 'village:people')
  const doors = ofKind(v, 'door'), stalls = ofKind(v, 'stall')
  const count = v.houses * TUNING.villagers.perHouse + TUNING.villagers.extra
  const out: Villager[] = []
  for (let i = 0; i < count; i++) {
    const role: Role = i < stalls.length ? 'keeper' : i === stalls.length ? 'docker' : i === stalls.length + 1 ? 'fisher' : 'resident'
    const model = role === 'docker' ? WORKER : CIVILIANS[Math.floor(rng() * CIVILIANS.length)]!
    out.push({ village: vi, index: i, key: `v${vi}:${i}`, model, role, home: doors[i % Math.max(1, doors.length)]?.id ?? 0, stall: role === 'keeper' ? stalls[i]!.id : -1, seats: {} })
  }
  const users = new Map<SpotKind, Villager[]>() // who may stand at each kind of spot (with the fallbacks)
  for (const p of out) {
    const kinds = new Set<SpotKind>()
    for (const a of SCHEDULES[p.role]) for (let k: SpotKind | undefined = a.spot; k; k = FALLBACK[k]) kinds.add(k)
    for (const k of kinds) { let l = users.get(k); if (!l) users.set(k, l = []); l.push(p) }
  }
  for (const [k, l] of users) l.forEach((p, rank) => { p.seats[k] = [rank, l.length] })
  return out
}

const FALLBACK: Partial<Record<SpotKind, SpotKind>> = { stall: 'plaza', customer: 'plaza', bench: 'door' }

/** How far (m) a standing place keeps from the edge of every solid circle (the villager test keeps 0.2). */
const STAND_CLEAR = 0.25
const STAND_MAX = 16, STAND_BASE = 1000
const GOLDEN = 2.399963
/** The standing places of a spot: its own point first, then a golden-angle ring around it (0.55 m outward, 0.4 m apart at least), then, for benches, seats along the log; only places clear of the solid circles and the ship's lane, and on the pier if the spot is. Their ids (>= 1000) are unique across spots, for the path cache. */
/** Height (m) of a log's top above the ground: a sitter on it is raised by this much (nature-log at scale 3 is about 0.52 m tall). */
const LOG_SEAT = 0.45
const standsCache = new WeakMap<Village, Map<number, Spot[]>>()
function standsOf(v: Village, s: Spot): Spot[] {
  let m = standsCache.get(v)
  if (!m) { m = new Map(); standsCache.set(v, m) }
  const hit = m.get(s.id)
  if (hit) return hit
  const blockers = walkBlockers(v), docks = v.colliders.filter(c => c.kind === 'dock')
  const onPier = docks.some(d => Math.hypot(s.x - d.x, s.z - d.z) < d.r)
  const ok = (x: number, z: number): boolean => !inShipLane(v, x, z) && blockers.every(c => Math.hypot(x - c.x, z - c.z) >= c.r + STAND_CLEAR) && (!onPier || docks.some(d => Math.hypot(x - d.x, z - d.z) <= d.r - 0.3))
  const out: Spot[] = [{ ...s, id: STAND_BASE + s.id * STAND_MAX }]
  const add = (x: number, z: number, lift = 0): void => {
    if (out.length < STAND_MAX && ok(x, z) && out.every(o => Math.hypot(o.x - x, o.z - z) >= 0.4)) out.push({ ...s, id: STAND_BASE + s.id * STAND_MAX + out.length, x, z, y: s.y + lift })
  }
  if (s.kind === 'bench') { // sit along the log (tangent of the facing), then stand a step behind
    const fx = Math.sin(s.face), fz = Math.cos(s.face)
    // The spot lies 0.75 m outside the log's middle (dressing: it faces the fire): the first seats are ON the log (raised by LOG_SEAT), the overflow sits on the ground behind it.
    for (const t of [0, 0.7, -0.7]) add(s.x + fz * t + fx * 0.75, s.z - fx * t + fz * 0.75, LOG_SEAT)
    for (const back of [0, 0.6]) for (const t of back === 0 ? [0.7, -0.7] : [0, 0.7, -0.7]) add(s.x + fz * t - fx * back, s.z - fx * t - fz * back)
  } else {
    for (let n = 1; n < 60 && out.length < 12; n++) { const ang = n * GOLDEN + s.id * 0.7, rad = 0.45 * Math.sqrt(n) + 0.1; add(s.x + Math.sin(ang) * rad, s.z + Math.cos(ang) * rad) }
  }
  m.set(s.id, out)
  return out
}
/** All standing places of a kind of spot, ring by ring (every spot's own point first), the order people are dealt them in. */
const poolsCache = new WeakMap<Village, Map<SpotKind, Spot[]>>()
function poolOf(v: Village, kind: SpotKind): Spot[] {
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

/** Where villager `p` stands for slot `i` of clock day `k`: a standing place of the slot's kind of spot. Nobody shares a place: people are dealt places of a kind by their rank among its users (rotated by day), and a door's people take its places in turn. */
function spotFor(seed: number, v: Village, p: Villager, k: number, i: number): Spot {
  const home = v.spots[p.home]!
  let kind = SCHEDULES[p.role][i]!.spot
  const doorStand = (): Spot => { const st = standsOf(v, home); return st[Math.floor(p.index / Math.max(1, ofKind(v, 'door').length)) % st.length]! }
  if (kind === 'door') return doorStand()
  if (kind === 'stall' && p.stall >= 0) return standsOf(v, v.spots[p.stall]!)[0]!
  let list = ofKind(v, kind)
  while (list.length === 0) {
    const fb: SpotKind | undefined = FALLBACK[kind]
    if (!fb) { const pl = ofKind(v, 'plaza')[0]; return pl ? standsOf(v, pl)[0]! : doorStand() }
    kind = fb
    if (kind === 'door') return doorStand()
    list = ofKind(v, kind)
  }
  const pool = poolOf(v, kind), [rank, of] = p.seats[kind] ?? [p.index, 1]
  const eff = Math.min(pool.length, Math.max(of, 1))
  const rot = Math.floor(unit(`${seed}:${p.village}:${k}:${kind}:rot`) * eff)
  return pool[(rot + rank) % eff]!
}

/** The jittered start hours of the slots of clock day `k`. A boundary moves by at most a quarter of the shorter of its two neighbouring template gaps (and `jitterHours`), so every slot keeps at least half its template length and long walks still fit. */
function startsOf(seed: number, p: Villager, k: number): number[] {
  const j = TUNING.villagers.jitterHours, sched = SCHEDULES[p.role], n = sched.length
  return sched.map((a, i) => {
    const before = i === 0 ? sched[0]!.from + 24 - sched[n - 1]!.from : a.from - sched[i - 1]!.from
    const after = i === n - 1 ? sched[0]!.from + 24 - a.from : sched[i + 1]!.from - a.from
    const amp = Math.min(j, 0.25 * Math.min(before, after))
    return a.from + (unit(`${seed}:${p.key}:${k}:${i}:time`) * 2 - 1) * amp
  })
}

/** The slots of clock day `k` of person `p` with their jittered times (seconds, absolute): what the schedule is for that day. The last slot ends when the next day's first begins. */
export function slotsOf(seed: number, p: Villager, k: number): { i: number; activity: Activity; start: number; end: number }[] {
  const s = startsOf(seed, p, k), next = startsOf(seed, p, k + 1)[0]!
  return SCHEDULES[p.role].map((activity, i) => ({ i, activity, start: todOfHour(k, s[i]!), end: todOfHour(i + 1 < s.length ? k : k + 1, i + 1 < s.length ? s[i + 1]! : next) }))
}

/** Which slot is active at time `tod`: the clock day, the slot, and the seconds it began and ends. */
function slotAt(seed: number, p: Villager, tod: number): { k: number; i: number; start: number; end: number } {
  const m = dayMoments()
  const k = dayIndexOf(tod) + (wrapDay(tod) > m.midnight ? 1 : 0) // after midnight it is already the next clock day
  const h = clockHours(tod)
  const s = startsOf(seed, p, k)
  let i = -1
  for (let n = 0; n < s.length; n++) if (s[n]! <= h) i = n
  const at = (kk: number, ii: number): { k: number; i: number; start: number; end: number } => {
    const st = startsOf(seed, p, kk), last = ii + 1 >= st.length
    return { k: kk, i: ii, start: todOfHour(kk, st[ii]!), end: last ? todOfHour(kk + 1, startsOf(seed, p, kk + 1)[0]!) : todOfHour(kk, st[ii + 1]!) }
  }
  return i >= 0 ? at(k, i) : at(k - 1, SCHEDULES[p.role].length - 1) // before the first slot: still the previous night's sleep
}

/** A walk that would take longer than this share of its slot at walking pace goes faster, up to MAX_BOOST times. */
const FIT = 0.85
export const MAX_BOOST = 2

/** Ground height at (x, z) in village `v`: the floor (pad + 0.02), rising to the pier top over the pier's dock circles (a 0.6 m ramp: starts 0.4 m outside a dock circle, full 0.2 m inside it). */
export function groundAt(v: Village, x: number, z: number): number {
  const pad = (ofKind(v, 'plaza')[0]?.y ?? TUNING.village.baseHeight) + 0.02, top = ofKind(v, 'pierEnd')[0]?.y ?? pad
  let lift = 0
  for (const c of v.colliders) if (c.kind === 'dock') lift = Math.max(lift, Math.min(1, Math.max(0, (c.r + 0.4 - Math.hypot(x - c.x, z - c.z)) / 0.6)))
  return pad + lift * (top - pad)
}

/** Where villager `p` (of village `vi`, laid out as `v`) is at absolute time `tod` (seconds), what it is doing and which way it faces. Pure. */
export function villagerAt(seed: number, _vi: number, v: Village, p: Villager, tod: number): VillagerPose {
  const slot = slotAt(seed, p, tod)
  const sched = SCHEDULES[p.role]
  const spot = spotFor(seed, v, p, slot.k, slot.i)
  const from = slot.i > 0 ? spotFor(seed, v, p, slot.k, slot.i - 1) : spotFor(seed, v, p, slot.k - 1, sched.length - 1)
  const activity = sched[slot.i]!
  if (from.id !== spot.id) {
    const path = pathBetween(v, from, spot), dur = Math.max(1e-6, slot.end - slot.start), ws = TUNING.villagers.walkSpeed
    const speed = path.length / ws <= dur * FIT ? ws : Math.min(ws * MAX_BOOST, path.length / (dur * FIT)) // a walk that does not fit its slot hurries
    const dist = Math.max(0, tod - slot.start) * speed
    if (dist < path.length) {
      let left = dist
      for (let n = 1; n < path.pts.length; n++) {
        const a = path.pts[n - 1]!, b = path.pts[n]!, len = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (left <= len && len > 0) {
          const f = left / len, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f
          return { key: p.key, model: p.model, x, z, y: groundAt(v, x, z), rotY: faceOf(b[0] - a[0], b[1] - a[1]), clip: { name: 'walk', loop: true }, visible: true }
        }
        left -= len
      }
    }
  }
  let clip: CrewClip = { name: 'idle', loop: true }
  if (activity.kind === 'work') clip = actionClip('work', `act:${p.key}`, tod)
  else if (activity.kind === 'fish') clip = actionClip('fish', `act:${p.key}`, tod)
  else if (activity.kind === 'trade') clip = actionClip('chat', `act:${p.key}`, tod)
  else if (activity.kind === 'sit') clip = { name: 'sit', loop: true }
  return { key: p.key, model: p.model, x: spot.x, y: Math.max(groundAt(v, spot.x, spot.z), spot.y), z: spot.z, rotY: spot.face, clip, visible: activity.kind !== 'sleep' }
}
