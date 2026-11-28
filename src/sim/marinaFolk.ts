// The people of the houseboat villages (Q238 slice 3; internal id "marina"): ONE person per houseboat (the first of each village's is the KEEPER whose portrait the quay's menu shows, src/sim/speakers.ts `marinaKeeper`; one or two
// of the others are FISHERS). Like the villagers (agents.ts, Q293, "the world is not clock-driven") and the rock villages' people (inhabitants.ts) each is a simulated AGENT: a goal (idle, stroll, sit, fish) at a node of the village's
// WALK GRAPH, a walk along the graph at TUNING.villagers.walkSpeed, then the next goal from the role's weighted list, drawn with the agent's own xorshift32 state. Nothing here reads the clock's hours. The one thing that comes from
// the world is DARKNESS, as for the villagers (TUNING.agents): tiredness rises while awake (faster at night), a person walks home to the DOOR of her own houseboat when tired enough and it is dark enough, goes in (a short walk into
// the hull, then she is not drawn: she is inside, asleep) and comes out again when rested and it is light enough.
//
// The walk graph is the village's decks: the T-quay (its keeper's post and its fishing places at the water's edge), the walkway (a lane clear of the crates), the walkway's far end and, for every houseboat, the gangplank to its door.
// An edge joins two nodes when a straight walk lies on deck all along (every 0.25 m; `standable`: the quay's, the walkway's or a gangplank's planks, clear of the crates, the flag and the torches). The height is the deck's
// (`deckAt`, the same platform heights the props are built with).
//
// Stepping is the agents' (agents.ts): FIXED ticks of TUNING.agents.tick seconds, the clock `now` adds to a remainder `acc`; a clock that goes back only moves `lastT`; a jump forward of up to catchUpMax is stepped through; a bigger
// gap (an absence) settles the village afresh (deterministic, asleep inside when it is dark); frozen time (the same `now`) runs no ticks. Saved with the agents (agents.ts: an optional `marinas` list in the same version-2 save,
// append-only, like `outcrops` and `forests`, so older saves still decode). Pure: no engine, no DOM.
import { CIVILIANS, actionClip, type CrewClip } from './crew.ts'
import { crateSpots, deckAt, getMarinas, marinaVi, STEP, toWorld, type Marina } from './marinas.ts'
import { pathOf, type WalkPath } from './inhabitants.ts'
import { stream } from './rng.ts'
import { marinaKeeper } from './speakers.ts'
import { TUNING } from './tuning.ts'
import { faceOf } from './villageSpots.ts'
import type { VillagerPose } from './villagers.ts'

export type FolkGoal = 'idle' | 'stroll' | 'sit' | 'fish' | 'sleep' | 'shelter'
/** The goals in the order their index is saved (append new ones at the end). */
const GOALS: readonly FolkGoal[] = ['idle', 'stroll', 'sit', 'fish', 'sleep', 'shelter'] // (Q558 S4: shelter, inside her houseboat from a dust storm)
export type FolkRole = 'keeper' | 'fisher' | 'resident'
/** What a node is: a houseboat's door (the foot of its gangplank), the keeper's post and the fishing places on the quay, the quay's other places, the walkway's and its far end. */
export type NodeKind = 'door' | 'post' | 'fishing' | 'quay' | 'walk' | 'end'

export interface MarinaPerson {
  marina: number
  /** The houseboat she lives in (an index of `Marina.houses`): her door is `ctx.graph.doors[house]`. */
  house: number
  /** `m${vi}:keeper` / `m${vi}:${house}`: the character pool key and the seed of the agent (the keeper's is `marinaKeeper`'s, so the menu's portrait and the person on the quay are one). */
  key: string
  model: string
  role: FolkRole
}

export interface WalkNode { id: number; x: number; y: number; z: number; face: number; kind: NodeKind; /** Local frame (the marina's): where the node is and the direction it faces. */ u: number; v: number; fu: number; fv: number }
export interface WalkGraph {
  nodes: WalkNode[]
  /** adj[i] = [neighbour, length] pairs. */
  adj: [number, number][][]
  /** The node id of each houseboat's door. */
  doors: number[]
}

export interface Folk {
  goal: FolkGoal
  /** Node ids: where the agent walked from and where it is going (or stands: from === to). */
  from: number
  to: number
  /** Metres walked along the shortest path from `from` to `to`. */
  along: number
  /** Seconds spent in the goal since arriving, and how long it lasts. */
  t: number
  dur: number
  /** Tiredness 0..1 (agents.ts). */
  tired: number
  /** The agent's own xorshift32 state (uint32, never 0). */
  rng: number
}
export interface MarinaSim { mi: number; agents: Folk[]; lastT: number; acc: number }
/** What the folk need of the world at a step. */
export interface MarinaFolkCtx { m: Marina; people: readonly MarinaPerson[]; graph: WalkGraph }

// ---- who lives there ----

/** The people of marina `m`: one per houseboat, the first the keeper, two (a big village; else one, none in a village of fewer than three houseboats) of the next ones fishers. Deterministic from the marina. */
export function folkOf(m: Marina): MarinaPerson[] {
  const rng = stream(m.propSeed, 'folk'), vi = marinaVi(m.index)
  const fishers = m.houses.length >= 6 ? new Set([1, 4]) : m.houses.length >= 3 ? new Set([1]) : new Set<number>()
  return m.houses.map((_, i): MarinaPerson => {
    const model = CIVILIANS[Math.floor(rng() * CIVILIANS.length)]!
    return i === 0
      ? { marina: m.index, house: 0, key: `m${vi}:keeper`, model: marinaKeeper(m.seed, vi).model, role: 'keeper' }
      : { marina: m.index, house: i, key: `m${vi}:${i}`, model, role: fishers.has(i) ? 'fisher' : 'resident' }
  })
}

// ---- the walk graph ----

const STEP_LEN = 0.25 // m between the samples of a straight walk
const LANE = 0.9 // the walkway's walkable half width (the planks are 1.25 each side)
const CLEAR = 1.0 // m kept from a crate's middle (its half sizes 0.5 x 0.65, scale 1.2, turned any way)
const FLAG_CLEAR = 0.7
const NEAR = 7 // an edge is tried between two nodes at most this far apart
/** The deck of the doors' gangplanks: the walkway's platform nearest the houseboat's middle (marinas.ts `marinaProps`). */
const gangU = (h: Marina['houses'][number]): number => Math.max(STEP, Math.round(h.u / STEP) * STEP)

/** Can a person stand at local (u, v)? On the quay's planks (not at the torches), the walkway's, a houseboat's gangplank, and clear of the crates and the flag. */
function standable(m: Marina, gangs: readonly { u: number; side: number }[], u: number, v: number): boolean {
  const onQuay = u >= -0.95 && u <= 1.15 && Math.abs(v) <= 5.0
  const onWalk = u >= 1.15 && u <= m.uEnd - 0.35 && Math.abs(v) <= LANE
  const onGang = gangs.some((g) => Math.abs(u - g.u) <= 0.55 && v * g.side >= 0.8 && v * g.side <= 3.1) && u >= 1.15
  if (!onQuay && !onWalk && !onGang) return false
  if (crateSpots(m).some(([cu, cv]) => Math.hypot(u - cu, v - cv) < CLEAR)) return false
  if (Math.hypot(u - (m.uEnd - 1), v) < FLAG_CLEAR) return false
  return true
}

/** The deck's top at local (u, v): the platform there (the quay's dock platforms, the walkway's, a gangplank), as the props are built. */
function deckHere(m: Marina, gangs: readonly { u: number; side: number }[], u: number, v: number): number {
  if (u <= 1.25) return deckAt(m, 0, Math.max(-5, Math.min(5, Math.round(v / STEP) * STEP)))
  if (Math.abs(v) <= 1.25) return deckAt(m, Math.max(STEP, Math.round(u / STEP) * STEP), 0)
  const g = gangs.reduce((b, q) => (Math.abs(u - q.u) < Math.abs(u - b.u) ? q : b), gangs[0]!)
  return deckAt(m, g.u, Math.sign(v) * STEP)
}

const graphs = new WeakMap<Marina, WalkGraph>()
/** The marina's walk graph (built once; see the header). */
export function walkGraphOf(m: Marina): WalkGraph {
  const hit = graphs.get(m)
  if (hit) return hit
  const gangs = m.houses.map((h) => ({ u: gangU(h), side: h.side as number }))
  const cand: { u: number; v: number; fu: number; fv: number; kind: NodeKind }[] = []
  const put = (u: number, v: number, fu: number, fv: number, kind: NodeKind): number => {
    if (!standable(m, gangs, u, v)) throw new Error(`marina ${m.index}: node ${kind} (${u}, ${v}) is not on deck`)
    cand.push({ u, v, fu, fv, kind })
    return cand.length - 1
  }
  // the quay: the keeper's post and a fishing place at each end on the water's edge (facing the lane, local -u), two places on the inner side
  put(-0.7, 0, -1, 0, 'post')
  put(-0.7, -4.4, -1, 0, 'fishing'); put(-0.7, 4.4, -1, 0, 'fishing')
  put(0.4, -4.4, -1, 0, 'quay'); put(0.4, 4.4, -1, 0, 'quay'); put(0.3, -2.2, 0, 1, 'quay'); put(0.3, 2.2, 0, -1, 'quay')
  // the walkway: the far end (looking out along it), then a place on every platform, in the lane clear of the crates
  put(m.uEnd - 2, 0.55, 1, 0, 'end')
  const n = Math.round((m.uEnd - STEP / 2) / STEP)
  for (let k = 1; k <= n; k++) {
    const u = k * STEP
    const v = [0, -0.7, 0.7].find((w) => standable(m, gangs, u, w) && !cand.some((c) => Math.hypot(c.u - u, c.v - w) < 1.2))
    if (v !== undefined) put(u, v, 0, 1, 'walk')
  }
  // the houseboats: a door at the foot of each gangplank, facing the hull (the hull's side stands 3.0 m from the walkway's middle)
  const doors = m.houses.map((h, i) => put(gangs[i]!.u, h.side * 2.7, 0, h.side, 'door'))
  const edges: [number, number, number][] = []
  const clear = (a: typeof cand[number], b: typeof cand[number]): boolean => {
    const len = Math.hypot(b.u - a.u, b.v - a.v), k = Math.max(1, Math.ceil(len / STEP_LEN))
    for (let q = 1; q < k; q++) if (!standable(m, gangs, a.u + (b.u - a.u) * q / k, a.v + (b.v - a.v) * q / k)) return false
    return true
  }
  const adj0: [number, number][][] = cand.map(() => [])
  for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++) {
    const d = Math.hypot(cand[a]!.u - cand[b]!.u, cand[a]!.v - cand[b]!.v)
    if (d <= NEAR && clear(cand[a]!, cand[b]!)) { adj0[a]!.push([b, d]); adj0[b]!.push([a, d]); edges.push([a, b, d]) }
  }
  const seen = new Array<boolean>(cand.length).fill(false), stack = [0]
  seen[0] = true
  while (stack.length) { const a = stack.pop()!; for (const [b] of adj0[a]!) if (!seen[b]) { seen[b] = true; stack.push(b) } }
  const remap = new Map<number, number>(), nodes: WalkNode[] = []
  cand.forEach((q, a) => {
    if (!seen[a]) return
    const [x, z] = toWorld(m, q.u, q.v), c = Math.cos(m.yaw), s = Math.sin(m.yaw)
    remap.set(a, nodes.length)
    nodes.push({ id: nodes.length, x, y: deckHere(m, gangs, q.u, q.v), z, face: faceOf(q.fu * c - q.fv * s, q.fu * s + q.fv * c), kind: q.kind, u: q.u, v: q.v, fu: q.fu, fv: q.fv })
  })
  const adj: [number, number][][] = nodes.map(() => [])
  for (const [a, b, d] of edges) { const ra = remap.get(a), rb = remap.get(b); if (ra !== undefined && rb !== undefined) { adj[ra]!.push([rb, d]); adj[rb]!.push([ra, d]) } }
  const g: WalkGraph = { nodes, adj, doors: doors.map((d) => remap.get(d) ?? 0) } // (a door the walk cannot reach falls back to the keeper's post, node 0: never seen on seeds 1-120, test/marinaFolk.test.ts checks it; a -1 would make the village settle afresh every tick)
  graphs.set(m, g)
  return g
}

/** The deck's height at the world point (x, z) of marina `m` (a walker's feet). */
function heightOn(m: Marina, gangs: readonly { u: number; side: number }[], x: number, z: number): number {
  const c = Math.cos(m.yaw), s = Math.sin(m.yaw), dx = x - m.x, dz = z - m.z
  return deckHere(m, gangs, dx * c + dz * s, -dx * s + dz * c)
}
const gangsOf = new WeakMap<Marina, { u: number; side: number }[]>()
const gangList = (m: Marina): { u: number; side: number }[] => { let l = gangsOf.get(m); if (!l) gangsOf.set(m, (l = m.houses.map((h) => ({ u: gangU(h), side: h.side as number })))); return l }

// ---- goals ----

interface Choice { goal: FolkGoal; kind: NodeKind; w: number; dur: readonly [number, number] }
const gc = (goal: FolkGoal, kind: NodeKind, w: number, lo: number, hi: number): Choice => ({ goal, kind, w, dur: [lo, hi] })
/** What a role does when it has nothing else to do (the weighted lists, like the villagers'). A person sleeps by the darkness rule, not from this list. */
export const FOLK_GOALS: Record<FolkRole, readonly Choice[]> = {
  keeper: [gc('idle', 'post', 6, 40, 90), gc('stroll', 'walk', 2, 15, 30), gc('idle', 'end', 1, 10, 25), gc('idle', 'door', 1, 10, 20)],
  fisher: [gc('fish', 'fishing', 6, 50, 110), gc('sit', 'quay', 2, 20, 45), gc('idle', 'door', 1, 10, 20), gc('stroll', 'walk', 1, 15, 30)],
  resident: [gc('idle', 'door', 3, 10, 25), gc('stroll', 'walk', 3, 15, 35), gc('idle', 'end', 2, 15, 35), gc('sit', 'quay', 2, 20, 45), gc('idle', 'quay', 1, 10, 25)],
}

function next(a: Folk): number {
  let x = a.rng >>> 0
  x = (x ^ (x << 13)) >>> 0
  x = (x ^ (x >>> 17)) >>> 0
  x = (x ^ (x << 5)) >>> 0
  a.rng = x === 0 ? 1 : x
  return a.rng / 4294967296
}
const hashStr = (s: string): number => {
  let h = 2166136261
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619)
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13
  return h >>> 0
}
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))

const takenBy = (agents: readonly Folk[], me: number): Set<number> => {
  const t = new Set<number>()
  agents.forEach((a, i) => { if (i !== me) t.add(a.to) })
  return t
}

/** Sends agent `i` (standing) to a free node of `kind` (her own door for 'door'; else any free node; else she stays) for `goal`, lasting `dur` s from arrival. */
function go(agents: Folk[], i: number, ctx: MarinaFolkCtx, goal: FolkGoal, kind: NodeKind, dur: number): void {
  const a = agents[i]!, g = ctx.graph, taken = takenBy(agents, i)
  let pick: number
  if (kind === 'door') pick = g.doors[ctx.people[i]!.house] ?? a.to
  else {
    let pool = g.nodes.filter((nd) => nd.kind === kind && !taken.has(nd.id))
    if (!pool.length) { pool = g.nodes.filter((nd) => nd.kind !== 'door' && (nd.kind !== 'post' || ctx.people[i]!.role === 'keeper') && !taken.has(nd.id)); goal = 'idle' } // (no free place of the kind: she stands about somewhere, not fishing or sitting where there is nothing to do it on)
    pick = pool.length ? pool[Math.floor(next(a) * pool.length)]!.id : a.to
  }
  a.goal = goal; a.to = pick; a.along = 0; a.t = 0; a.dur = dur
}

function pickNext(agents: Folk[], i: number, ctx: MarinaFolkCtx): void {
  const a = agents[i]!, list = FOLK_GOALS[ctx.people[i]!.role]
  let r = next(a) * list.reduce((n, ch) => n + ch.w, 0)
  let ch = list[list.length - 1]!
  for (const k of list) { if (r < k.w) { ch = k; break } r -= k.w }
  go(agents, i, ctx, ch.goal, ch.kind, ch.dur[0] + next(a) * (ch.dur[1] - ch.dur[0]))
}

/** A person goes home to bed: she walks to her door (she may be there already). */
function goSleep(agents: Folk[], i: number, ctx: MarinaFolkCtx): void {
  const a = agents[i]!
  a.goal = 'sleep'; a.to = ctx.graph.doors[ctx.people[i]!.house] ?? a.to; a.along = 0; a.t = 0; a.dur = 1
}

/** Q558 S4: a person goes inside from a dust storm: she walks to her door and into the hull like going to bed (`marinaPose`), and stays until the storm has passed and `shelterStay` + 0..`shelterStaySpread` s more. */
function goShelter(agents: Folk[], i: number, ctx: MarinaFolkCtx): void {
  const a = agents[i]!, K = TUNING.storms
  a.goal = 'shelter'; a.to = ctx.graph.doors[ctx.people[i]!.house] ?? a.to; a.along = 0; a.t = 0; a.dur = ENTER_S + K.shelterStay + next(a) * K.shelterStaySpread
}

export const marinaFolkCtxOf = (m: Marina): MarinaFolkCtx => ({ m, people: folkOf(m), graph: walkGraphOf(m) })
/** The contexts of the seed's marinas (empty when there are none or they are not drawn: `getMarinas`). */
export const marinaFolkCtxs = (seed: number): MarinaFolkCtx[] => getMarinas(seed).map(marinaFolkCtxOf)

/** Past this long in the door (s) a sleeper has walked into the hull and is inside (not drawn); she walks in over `ENTER_M` metres. */
export const ENTER_S = 0.8
const ENTER_M = 0.6

/** A fresh state at clock time `t`: asleep inside when it is dark, else everybody at a different node in the middle of a goal. Deterministic from the marina and the people. */
export function settleMarina(ctx: MarinaFolkCtx, t: number, night: (t: number) => number): MarinaSim {
  const dark = night(t) > TUNING.agents.nightSleep, agents: Folk[] = []
  ctx.people.forEach((p, i) => {
    const a: Folk = { goal: 'idle', from: 0, to: 0, along: 0, t: 0, dur: 1, tired: 0, rng: hashStr(`${ctx.m.seed}:${p.key}:folk`) || 1 }
    const door = ctx.graph.doors[p.house] ?? 0
    agents.push(a)
    if (dark) { a.goal = 'sleep'; a.from = a.to = door; a.tired = 0.4 + 0.5 * next(a); a.t = ENTER_S + 1; return }
    const taken = new Set(agents.slice(0, -1).map((q) => q.to)), free = ctx.graph.nodes.filter((nd) => !taken.has(nd.id))
    a.from = a.to = (free.length ? free : ctx.graph.nodes)[Math.floor(next(a) * (free.length || ctx.graph.nodes.length))]!.id
    a.tired = 0.05 + 0.3 * next(a)
    pickNext(agents, i, ctx)
    a.from = a.to; a.along = 0; a.t = next(a) * a.dur * 0.6 // already there, part way through it
  })
  return { mi: ctx.m.index, agents, lastT: t, acc: 0 }
}

function tickFolk(agents: Folk[], i: number, ctx: MarinaFolkCtx, dt: number, night: number, shelter: boolean): void {
  const a = agents[i]!, g = ctx.graph, A = TUNING.agents
  const asleep = a.goal === 'sleep' && a.from === a.to
  a.tired = clamp01(a.tired + (asleep ? -A.sleepRate : A.awakeRate * (1 + A.nightBoost * night)) * dt)
  if (asleep) {
    a.t = Math.min(a.t + dt, 1e4)
    if (a.tired < A.wakeAt && night < A.nightWake) { a.tired = next(a) * A.wakeAt; if (shelter) goShelter(agents, i, ctx); else pickNext(agents, i, ctx) } // (she comes out at her door and goes about her day; each wakes a little differently)
    return
  }
  if (a.from !== a.to) { // walking
    const path = pathOf(g, a.from, a.to)
    a.along += TUNING.villagers.walkSpeed * dt
    if (a.along >= path.length) { a.from = a.to; a.along = 0; a.t = 0 }
    return
  }
  if (shelter && a.goal !== 'shelter') { goShelter(agents, i, ctx); return } // (Q558 S4: a storm is here or coming: she goes in)
  if (a.goal === 'shelter') { // inside until the storm has passed; the clock is held at ENTER_S while it blows, so the stay counts from the storm's end (each her own); then to bed when it is bedtime (she is at her door already: the goal just changes, no second walk in), else on with the day
    a.t += dt
    if (shelter) a.t = Math.min(a.t, ENTER_S)
    else if (a.t >= a.dur) { if (a.tired > A.sleepAt && night > A.nightSleep) { a.goal = 'sleep'; a.dur = 1 } else pickNext(agents, i, ctx) }
    return
  }
  if (a.goal !== 'sleep' && a.tired > A.sleepAt && night > A.nightSleep) { goSleep(agents, i, ctx); return } // (only the dark sends her home: unlike a villager she does not nap by day when exhausted)
  a.t += dt
  if (a.t >= a.dur) pickNext(agents, i, ctx)
}

const valid = (s: MarinaSim, ctx: MarinaFolkCtx): boolean => s.mi === ctx.m.index && s.agents.length === ctx.people.length && s.agents.every((a) => Number.isInteger(a.from) && Number.isInteger(a.to) && a.from >= 0 && a.to >= 0 && a.from < ctx.graph.nodes.length && a.to < ctx.graph.nodes.length)

/** Brings the village's people up to the clock time `now` (see the header); `night(t)` is the darkness at clock time t. Mutates and returns `s`. */
export function stepMarina(s: MarinaSim, ctx: MarinaFolkCtx, now: number, night: (t: number) => number, shelter = false): MarinaSim {
  const A = TUNING.agents
  if (!valid(s, ctx) || now - s.lastT > A.catchUpMax) {
    const fresh = settleMarina(ctx, now, night)
    s.agents = fresh.agents; s.lastT = now; s.acc = 0
    return s
  }
  if (now < s.lastT) { s.lastT = now; s.acc = 0; return s } // scrubbed back: no rewind
  let t = s.lastT - s.acc
  s.acc += now - s.lastT
  s.lastT = now
  while (s.acc >= A.tick - 1e-9) {
    s.acc -= A.tick
    t += A.tick
    const dark = night(t)
    for (let i = 0; i < s.agents.length; i++) tickFolk(s.agents, i, ctx, A.tick, dark, shelter)
  }
  if (s.acc < 0) s.acc = 0
  return s
}

/** Where agent `a` (person `p`) is and what she does; `clipT` (the clock) drives the action animations, `lead` seconds (the part of a tick not run yet) are walked in advance. Asleep she is inside the hull and `visible` is false. Pure. */
export function marinaPose(a: Folk, p: MarinaPerson, ctx: MarinaFolkCtx, clipT: number, lead = 0): VillagerPose {
  const g = ctx.graph, m = ctx.m, to = g.nodes[a.to] ?? g.nodes[0]!, from = g.nodes[a.from] ?? to
  if (a.from !== a.to) {
    const path: WalkPath = pathOf(g, from.id, to.id), dist = a.along + TUNING.villagers.walkSpeed * Math.max(0, lead)
    if (dist < path.length) {
      let left = dist
      for (let n = 1; n < path.pts.length; n++) {
        const q = path.pts[n - 1]!, b = path.pts[n]!, len = Math.hypot(b[0] - q[0], b[1] - q[1])
        if (left <= len && len > 0) {
          const f = left / len, x = q[0] + (b[0] - q[0]) * f, z = q[1] + (b[1] - q[1]) * f
          return { key: p.key, model: p.model, x, y: heightOn(m, gangList(m), x, z), z, rotY: faceOf(b[0] - q[0], b[1] - q[1]), clip: { name: 'walk', loop: true }, visible: true }
        }
        left -= len
      }
    }
  }
  if (a.goal === 'sleep' || a.goal === 'shelter') { // at her door: she walks into the hull (the house's side is local +v or -v), then is inside
    const f = Math.min(1, Math.max(0, a.t) / ENTER_S), side = m.houses[p.house]?.side ?? 1
    if (f >= 1) return { key: p.key, model: p.model, x: to.x, y: to.y, z: to.z, rotY: to.face, clip: { name: 'idle', loop: true }, visible: false }
    const [x, z] = toWorld(m, to.u, to.v + side * ENTER_M * f)
    return { key: p.key, model: p.model, x, y: to.y, z, rotY: to.face, clip: { name: 'walk', loop: true }, visible: true }
  }
  const clip: CrewClip = a.goal === 'fish' ? actionClip('fish', `act:${p.key}`, clipT) : a.goal === 'sit' ? { name: 'sit', loop: true } : { name: 'idle', loop: true }
  return { key: p.key, model: p.model, x: to.x, y: to.y, z: to.z, rotY: to.face, clip, visible: true }
}

// ---- saving (a part of the agents save, agents.ts) ----

const r3 = (x: number): number => Math.round(x * 1000) / 1000
const r4 = (x: number): number => Math.round(x * 10000) / 10000
export const encodeMarinaSims = (list: readonly (MarinaSim | undefined)[]): unknown[] =>
  list.map((s) => (s ? { mi: s.mi, lastT: r3(s.lastT), acc: r4(s.acc), a: s.agents.map((a) => [GOALS.indexOf(a.goal), a.from, a.to, r3(a.along), r3(a.t), r3(a.dur), r4(a.tired), a.rng]) } : null))

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
/** The saved marinas' people, or undefined for anything out of shape (they then settle afresh; the rest of the agents save is not affected). A stale node id or count is caught when stepping. */
export function decodeMarinaSims(raw: unknown): (MarinaSim | undefined)[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: (MarinaSim | undefined)[] = []
  for (const e of raw as unknown[]) {
    if (e === null) { out.push(undefined); continue }
    const d = e as { mi?: unknown; lastT?: unknown; acc?: unknown; a?: unknown }
    if (!d || !num(d.mi) || !Number.isInteger(d.mi) || d.mi < 0 || !num(d.lastT) || !num(d.acc) || d.acc < 0 || !Array.isArray(d.a)) return undefined
    const agents: Folk[] = []
    for (const row of d.a as unknown[]) {
      if (!Array.isArray(row) || row.length !== 8) return undefined
      const [gi, from, to, along, t, dur, tired, rng] = row as unknown[]
      if (!num(gi) || !Number.isInteger(gi) || !GOALS[gi] || !num(from) || !num(to) || !num(along) || !num(t) || !num(dur) || !num(tired) || !num(rng) || rng <= 0 || rng > 4294967295 || along < 0 || t < 0 || dur <= 0 || dur > 3600 || t > 3600 || tired < 0 || tired > 1 || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0) return undefined
      agents.push({ goal: GOALS[gi]!, from, to, along, t, dur, tired, rng })
    }
    out.push({ mi: d.mi, agents, lastT: d.lastT, acc: d.acc })
  }
  return out
}
