// The inhabitants of the rock villages (Q286 slice C): 4-6 little people on every outcrop (src/sim/outcrops.ts), one of them a knight on guard. Like the villagers (agents.ts, Q293, "the world is not
// clock-driven") each is a simulated AGENT: a goal (idle, look out from a lookout, chat, patrol down to the foot of the stairs) at a node of the outcrop's WALK GRAPH, a walk along the graph at
// TUNING.villagers.walkSpeed, then the next goal from the role's weighted list, drawn with the agent's own xorshift32 state. Nothing here reads the clock, not even its darkness (they stand
// about the same at night: no beds yet).
//
// The walk graph: the outcrop's spots (the door at the foot, the stairs' cells, the plateau's lookouts and plaza cells) plus the plateau's floor-tile cells, each moved to the nearest place that is
// clear of the dressing (statue, columns, banners, low walls: those have no circles, so the people keep clear of them by their own footprints) and a little way from the drop. An edge joins two nodes
// when a straight walk is clear all along (every 0.25 m: on the stairs' strip, on the plateau clear of the dressing and 0.5 m from the drop, or on the apron's strip in front of the stairs; the ground
// never jumps). Nodes the door cannot reach are dropped, so everybody can walk everywhere. A walk follows the shortest way (Dijkstra) through the nodes; the height is `outcropGround` (the stairs'
// ramp), continuous along it.
//
// Stepping is the agents' (agents.ts): FIXED ticks of TUNING.agents.tick seconds, the clock `now` adds to a remainder `acc`; a clock that goes back only moves `lastT`; a jump forward of up to
// catchUpMax is stepped through; a bigger gap (an absence) settles the outcrop afresh (deterministic); frozen time (the same `now`) runs no ticks. Saved with the agents (agents.ts: an optional
// `outcrops` list in the same version-2 save, so older saves still decode). Pure: no engine, no DOM.
import { CIVILIANS, KNIGHT, actionClip, type CrewClip } from './crew.ts'
import { cellIndex, type Explored } from './explored.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { lighthouseOnOutcrop, towerHalf } from './lighthouses.ts'
import { getOutcrops, outcropGround, outcropProps, type Outcrop } from './outcrops.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { faceOf } from './villageSpots.ts'
import type { VillagerPose } from './villagers.ts'

export type InhGoal = 'idle' | 'look' | 'chat' | 'patrol' | 'shelter'
/** The goals in the order their index is saved (append new ones at the end). */
const GOALS: readonly InhGoal[] = ['idle', 'look', 'chat', 'patrol', 'shelter'] // (Q558 S4: shelter, at the door from a dust storm; the guard keeps his post)
export type InhRole = 'guard' | 'resident'
export type NodeKind = 'lookout' | 'plaza' | 'stair' | 'door'

export interface Inhabitant {
  outcrop: number
  index: number
  /** `o${outcrop}:${index}`: the character pool key and the seed of the agent. */
  key: string
  model: string
  role: InhRole
}

export interface WalkNode { id: number; x: number; y: number; z: number; face: number; kind: NodeKind }
export interface WalkGraph {
  nodes: WalkNode[]
  /** adj[i] = [neighbour, length] pairs. */
  adj: [number, number][][]
}
export interface WalkPath { pts: [number, number][]; length: number }

export interface Inh {
  goal: InhGoal
  /** Node ids: where the agent walked from and where it is going (or stands: from === to). */
  from: number
  to: number
  /** Metres walked along the shortest path from `from` to `to`. */
  along: number
  /** Seconds spent in the goal since arriving, and how long it lasts. */
  t: number
  dur: number
  /** The agent's own xorshift32 state (uint32, never 0). */
  rng: number
}
export interface OutcropSim { oi: number; agents: Inh[]; lastT: number; acc: number }

// ---- who lives there ----

/** The people of outcrop `o`: 4-6 (TUNING.inhabitants, never more than the graph has nodes less one), the first a knight (the guard), the rest civilians. Deterministic from the outcrop. */
export function inhabitantsOf(o: Outcrop): Inhabitant[] {
  const K = TUNING.inhabitants, rng = stream(o.propSeed, 'inhabitants')
  const n = Math.min(K.countMin + Math.floor(rng() * (K.countMax - K.countMin + 1)), walkGraphOf(o).nodes.length - 1)
  const out: Inhabitant[] = []
  for (let i = 0; i < n; i++) out.push({ outcrop: o.index, index: i, key: `o${o.index}:${i}`, model: i === 0 ? KNIGHT : CIVILIANS[Math.floor(rng() * CIVILIANS.length)]!, role: i === 0 ? 'guard' : 'resident' })
  return out
}

// ---- the walk graph ----

const CLEAR = 0.35 // m kept from the dressing's footprint
const DROP = 0.5 // m kept from the plateau's drop
const STEP = 0.25 // m between the samples of a straight walk

interface Box { x: number; z: number; c: number; s: number; hx: number; hz: number }
/** The dressing a person cannot walk through: oriented boxes of the statue, columns, banners and walls (model +X is world (cos yaw, -sin yaw), +Z is (sin yaw, cos yaw)). */
function blockersOf(o: Outcrop): Box[] {
  const out: Box[] = []
  for (const p of outcropProps(o)) {
    if (!/arena\/(statue|column|column-damaged|banner|wall)$/.test(p.model)) continue
    const f = MODEL_FOOTPRINTS[p.model]!, k = p.scale ?? 1, c = Math.cos(p.yaw), s = Math.sin(p.yaw)
    const ox = (f.min[0] + f.max[0]) / 2 * k, oz = (f.min[2] + f.max[2]) / 2 * k
    out.push({ x: p.x + ox * c + oz * s, z: p.z - ox * s + oz * c, c, s, hx: f.size[0] / 2 * k + CLEAR, hz: f.size[2] / 2 * k + CLEAR })
  }
  const lh = lighthouseOnOutcrop(o.seed, o.index) // Q268: the tower on the plateau's middle (the pieces carry no arena model name)
  if (lh) out.push({ x: lh.x, z: lh.z, c: Math.cos(lh.yaw), s: Math.sin(lh.yaw), hx: towerHalf() + CLEAR, hz: towerHalf() + CLEAR })
  return out
}

const toLocal = (o: Outcrop, x: number, z: number): [number, number] => {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z
  return [dx * c + dz * s, -dx * s + dz * c]
}
const DIRS: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]

/** Can a person stand at (x, z) on outcrop `o` (the blockers are its dressing)? On a stair cell's strip, on the plateau clear of the dressing and the drop, or on the apron's strip in front of the stairs. */
function standable(o: Outcrop, boxes: readonly Box[], x: number, z: number): boolean {
  const [u, v] = toLocal(o, x, z), cs = o.cell
  const fi = u / cs + o.w / 2, fj = v / cs + o.d / 2, i = Math.floor(fi), j = Math.floor(fj)
  const st0 = o.stairs[0]!, dv = DIRS[st0.dir]!
  const su = (st0.i + 0.5 - o.w / 2) * cs, sv = (st0.j + 0.5 - o.d / 2) * cs // the foot stair cell's centre
  if (i < 0 || j < 0 || i >= o.w || j >= o.d) { // the apron: a strip along the stair axis, from the footprint's edge out to the door
    const lat = Math.abs((u - su) * dv[1] - (v - sv) * dv[0]), out = -((u - su) * dv[0] + (v - sv) * dv[1]) // metres outward from the cell's centre
    return lat <= 1.2 && out >= cs / 2 - 0.01 && out <= cs / 2 + 2.5
  }
  const stair = o.stairs.find((q) => q.i === i && q.j === j)
  if (stair) {
    const sd = DIRS[stair.dir]!, cu = (i + 0.5 - o.w / 2) * cs, cv = (j + 0.5 - o.d / 2) * cs
    return Math.abs((u - cu) * sd[1] - (v - cv) * sd[0]) <= cs / 2 - 0.6
  }
  const T = o.tiers
  if (o.level[j * o.w + i]! < T) return false
  const lvl = (a: number, b: number): number => (a < 0 || b < 0 || a >= o.w || b >= o.d ? 0 : o.level[b * o.w + a]!)
  const isStair = (a: number, b: number): boolean => o.stairs.some((q) => q.i === a && q.j === b)
  const gu = fi - i, gv = fj - j, m = DROP / cs
  if (lvl(i - 1, j) < T && !isStair(i - 1, j) && gu < m) return false
  if (lvl(i + 1, j) < T && !isStair(i + 1, j) && 1 - gu < m) return false
  if (lvl(i, j - 1) < T && !isStair(i, j - 1) && gv < m) return false
  if (lvl(i, j + 1) < T && !isStair(i, j + 1) && 1 - gv < m) return false
  for (const b of boxes) {
    const dx = x - b.x, dz = z - b.z
    if (Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz) return false
  }
  return true
}

/** The nearest standable point to (x, z) within 2 m (the point itself first), or undefined. */
function nearestStandable(o: Outcrop, boxes: readonly Box[], x: number, z: number): [number, number] | undefined {
  if (standable(o, boxes, x, z)) return [x, z]
  for (let r = 0.3; r <= 2.0 + 1e-9; r += 0.25) for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r
    if (standable(o, boxes, px, pz)) return [px, pz]
  }
  return undefined
}

/** Is the straight walk (x0, z0) -> (x1, z1) clear all along and without a jump in the ground? */
function walkable(o: Outcrop, boxes: readonly Box[], x0: number, z0: number, x1: number, z1: number): boolean {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / STEP))
  let py = outcropGround(o, x0, z0)
  for (let k = 1; k <= n; k++) {
    const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n
    if (!standable(o, boxes, x, z)) return false
    const y = outcropGround(o, x, z)
    if (Math.abs(y - py) > 0.2) return false
    py = y
  }
  return true
}

const graphs = new WeakMap<Outcrop, WalkGraph>()
/** The outcrop's walk graph (built once; see the header). */
export function walkGraphOf(o: Outcrop): WalkGraph {
  const hit = graphs.get(o)
  if (hit) return hit
  const boxes = blockersOf(o), cand: { x: number; z: number; face: number; kind: NodeKind }[] = []
  const put = (x: number, z: number, face: number, kind: NodeKind): void => {
    const p = kind === 'stair' || kind === 'door' ? (standable(o, boxes, x, z) ? [x, z] as [number, number] : undefined) : nearestStandable(o, boxes, x, z)
    if (!p || cand.some((c) => Math.hypot(c.x - p[0], c.z - p[1]) < 1.2)) return
    cand.push({ x: p[0], z: p[1], face, kind })
  }
  const order: Record<NodeKind, number> = { door: 0, stair: 1, lookout: 2, plaza: 3 }
  for (const s of [...o.spots].sort((a, b) => order[a.kind] - order[b.kind] || a.id - b.id)) put(s.x, s.z, s.face, s.kind)
  // the plateau's floor-tile cells: more places to stand, facing the middle
  const T = o.tiers, cs = o.cell, c = Math.cos(o.yaw), s = Math.sin(o.yaw)
  for (let j = T - 1; j <= o.d - T; j++) for (let i = T - 1; i <= o.w - T; i++) {
    if ((i + j) % 2 !== 1 || o.stairs.some((q) => q.i === i && q.j === j)) continue
    const u = (i + 0.5 - o.w / 2) * cs, v = (j + 0.5 - o.d / 2) * cs, x = o.x + u * c - v * s, z = o.z + u * s + v * c
    put(x, z, faceOf(o.x - x, o.z - z), 'plaza')
  }
  // and a 2 m grid over the plateau (a quarter point of every cell: the stairs' top cell and the dressing leave little else to join the spots)
  for (let j = T - 1; j <= o.d - T; j++) for (let i = T - 1; i <= o.w - T; i++) {
    if (o.stairs.some((q) => q.i === i && q.j === j)) continue
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const u = (i + 0.5 - o.w / 2) * cs + a, v = (j + 0.5 - o.d / 2) * cs + b, x = o.x + u * c - v * s, z = o.z + u * s + v * c
      put(x, z, faceOf(o.x - x, o.z - z), 'plaza')
    }
  }
  // edges, then keep what the door reaches
  const n = cand.length, adj0: [number, number][][] = cand.map(() => [])
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const p = cand[a]!, q = cand[b]!
    if (walkable(o, boxes, p.x, p.z, q.x, q.z)) { const d = Math.hypot(q.x - p.x, q.z - p.z); adj0[a]!.push([b, d]); adj0[b]!.push([a, d]) }
  }
  const seen = new Array<boolean>(n).fill(false), stack = [0]
  seen[0] = true
  while (stack.length) { const a = stack.pop()!; for (const [b] of adj0[a]!) if (!seen[b]) { seen[b] = true; stack.push(b) } }
  const remap = new Map<number, number>(), nodes: WalkNode[] = []
  cand.forEach((q, a) => { if (seen[a]) { remap.set(a, nodes.length); nodes.push({ id: nodes.length, x: q.x, y: outcropGround(o, q.x, q.z), z: q.z, face: q.face, kind: q.kind }) } })
  const adj = nodes.map((_, id) => { const a = [...remap.entries()].find(([, v]) => v === id)![0]; return adj0[a]!.map(([b, d]) => [remap.get(b)!, d] as [number, number]) })
  const g: WalkGraph = { nodes, adj }
  graphs.set(o, g)
  return g
}

const pathCache = new WeakMap<object, Map<number, WalkPath>>()
/** The shortest walk from node `a` to node `b` (Dijkstra; the graph is small). A zero-length path when a === b or `b` is out of reach. */
export function pathOf(g: { nodes: readonly { x: number; z: number }[]; adj: readonly (readonly [number, number][])[] }, a: number, b: number): WalkPath {
  let m = pathCache.get(g)
  if (!m) { m = new Map(); pathCache.set(g, m) }
  const key = a * 1024 + b, hit = m.get(key)
  if (hit) return hit
  const n = g.nodes.length, dist = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false)
  dist[a] = 0
  for (let k = 0; k < n; k++) {
    let u = -1
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i]! < dist[u]!)) u = i
    if (u < 0 || dist[u] === Infinity) break
    done[u] = true
    for (const [v, d] of g.adj[u]!) if (dist[u]! + d < dist[v]!) { dist[v] = dist[u]! + d; prev[v] = u }
  }
  const pts: [number, number][] = []
  if (dist[b] !== Infinity) for (let u = b; u >= 0; u = prev[u]!) { pts.push([g.nodes[u]!.x, g.nodes[u]!.z]); if (u === a) break }
  pts.reverse()
  const out: WalkPath = dist[b] === Infinity || a === b ? { pts: [[g.nodes[a]!.x, g.nodes[a]!.z]], length: 0 } : { pts, length: dist[b]! }
  m.set(key, out)
  return out
}

// ---- goals ----

interface Choice { goal: InhGoal; kind: NodeKind; w: number; dur: readonly [number, number] }
const gc = (goal: InhGoal, kind: NodeKind, w: number, lo: number, hi: number): Choice => ({ goal, kind, w, dur: [lo, hi] })
export const INH_GOALS: Record<InhRole, readonly Choice[]> = {
  guard: [gc('look', 'lookout', 5, 20, 50), gc('patrol', 'door', 2, 6, 14), gc('idle', 'plaza', 2, 10, 25)],
  resident: [gc('idle', 'plaza', 3, 10, 25), gc('look', 'lookout', 3, 15, 35), gc('chat', 'plaza', 3, 20, 40), gc('idle', 'stair', 1, 8, 15), gc('idle', 'door', 1, 8, 15)],
}

function next(a: Inh): number {
  let x = a.rng >>> 0
  x = (x ^ (x << 13)) >>> 0
  x = (x ^ (x >>> 17)) >>> 0
  x = (x ^ (x << 5)) >>> 0
  a.rng = x === 0 ? 1 : x
  return a.rng / 4294967296
}

const takenBy = (agents: readonly Inh[], me: number): Set<number> => {
  const t = new Set<number>()
  agents.forEach((a, i) => { if (i !== me) t.add(a.to) })
  return t
}

/** Sends agent `i` (standing) to a free node of `kind` (else any free node; else it stays) for `goal`, lasting `dur` s from arrival. */
function go(agents: Inh[], i: number, g: WalkGraph, goal: InhGoal, kind: NodeKind, dur: number): void {
  const a = agents[i]!, taken = takenBy(agents, i)
  let pool = g.nodes.filter((nd) => nd.kind === kind && !taken.has(nd.id))
  if (!pool.length) pool = g.nodes.filter((nd) => !taken.has(nd.id))
  const pick = pool.length ? pool[Math.floor(next(a) * pool.length)]!.id : a.to
  a.goal = goal; a.to = pick; a.along = 0; a.t = 0; a.dur = dur
}

function pickNext(agents: Inh[], i: number, g: WalkGraph, role: InhRole): void {
  const a = agents[i]!, list = INH_GOALS[role]
  let r = next(a) * list.reduce((n, ch) => n + ch.w, 0)
  let ch = list[list.length - 1]!
  for (const k of list) { if (r < k.w) { ch = k; break } r -= k.w }
  go(agents, i, g, ch.goal, ch.kind, ch.dur[0] + next(a) * (ch.dur[1] - ch.dur[0]))
}

const hashStr = (s: string): number => {
  let h = 2166136261
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619)
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13
  return h >>> 0
}

/** Q558 S4: a resident goes in from a dust storm: she walks to the free node nearest the outcrop's door (the foot of the stairs) and stays until the storm has passed and `shelterStay` + 0..`shelterStaySpread` s more. The guard (the knight) keeps his post and is never sent (rock villages have no indoors to draw). */
function goShelter(agents: Inh[], i: number, g: WalkGraph): void {
  const a = agents[i]!, taken = takenBy(agents, i), door = g.nodes.find((nd) => nd.kind === 'door') ?? g.nodes[0]!, K = TUNING.storms
  const free = g.nodes.filter((nd) => !taken.has(nd.id)).sort((p, q) => Math.hypot(p.x - door.x, p.z - door.z) - Math.hypot(q.x - door.x, q.z - door.z) || p.id - q.id)
  a.goal = 'shelter'; a.to = (free[0] ?? door).id; a.along = 0; a.t = 0; a.dur = K.shelterStay + next(a) * K.shelterStaySpread
}

/** What the inhabitants need of the world at a step. */
export interface InhCtx { o: Outcrop; people: readonly Inhabitant[]; graph: WalkGraph }
export const inhCtxOf = (o: Outcrop): InhCtx => ({ o, people: inhabitantsOf(o), graph: walkGraphOf(o) })

/** A fresh state at clock time `t`: everybody at a different node in the middle of a goal. Deterministic from the outcrop and the people. */
export function settleOutcrop(ctx: InhCtx, t: number): OutcropSim {
  const agents: Inh[] = []
  ctx.people.forEach((p, i) => {
    const a: Inh = { goal: 'idle', from: 0, to: 0, along: 0, t: 0, dur: 1, rng: hashStr(`${p.key}:inhabitant`) || 1 }
    const taken = new Set(agents.map((q) => q.to)), free = ctx.graph.nodes.filter((nd) => !taken.has(nd.id))
    a.from = a.to = free[Math.floor(next(a) * free.length)]!.id
    agents.push(a)
    pickNext(agents, i, ctx.graph, p.role)
    a.from = a.to; a.along = 0; a.t = next(a) * a.dur * 0.6 // already there, part way through it
  })
  return { oi: ctx.o.index, agents, lastT: t, acc: 0 }
}

function tickInh(agents: Inh[], i: number, ctx: InhCtx, dt: number, shelter: boolean): void {
  const a = agents[i]!, g = ctx.graph
  if (a.from !== a.to) { // walking
    const path = pathOf(g, a.from, a.to)
    a.along += TUNING.villagers.walkSpeed * dt
    if (a.along >= path.length) { a.from = a.to; a.along = 0; a.t = 0 }
    return
  }
  const resident = ctx.people[i]!.role === 'resident'
  if (shelter && resident && a.goal !== 'shelter') { goShelter(agents, i, g); return } // (Q558 S4)
  a.t += dt
  if (a.goal === 'shelter' && shelter) { a.t = 0; return } // (stays until the storm has passed: the stay `dur` counts from its end)
  if (a.t >= a.dur) pickNext(agents, i, g, ctx.people[i]!.role)
}

const valid = (s: OutcropSim, ctx: InhCtx): boolean => s.agents.length === ctx.people.length && s.agents.every((a) => Number.isInteger(a.from) && Number.isInteger(a.to) && a.from >= 0 && a.to >= 0 && a.from < ctx.graph.nodes.length && a.to < ctx.graph.nodes.length)

/** Brings the outcrop up to the clock time `now` (see the header). Mutates and returns `s`. */
export function stepOutcrop(s: OutcropSim, ctx: InhCtx, now: number, shelter = false): OutcropSim {
  const A = TUNING.agents
  if (!valid(s, ctx) || now - s.lastT > A.catchUpMax) {
    const fresh = settleOutcrop(ctx, now)
    s.agents = fresh.agents; s.lastT = now; s.acc = 0
    return s
  }
  if (now < s.lastT) { s.lastT = now; s.acc = 0; return s } // scrubbed back: no rewind
  s.acc += now - s.lastT
  s.lastT = now
  while (s.acc >= A.tick - 1e-9) {
    s.acc -= A.tick
    for (let i = 0; i < s.agents.length; i++) tickInh(s.agents, i, ctx, A.tick, shelter)
  }
  if (s.acc < 0) s.acc = 0
  return s
}

/** Where agent `a` (person `p`) is and what it does; `lead` seconds (the part of a tick not run yet) are walked in advance. Pure. */
export function inhabitantPose(a: Inh, p: Inhabitant, ctx: InhCtx, clipT: number, lead = 0): VillagerPose {
  const g = ctx.graph, o = ctx.o
  const to = g.nodes[a.to] ?? g.nodes[0]!, from = g.nodes[a.from] ?? to
  if (a.from !== a.to) {
    const path = pathOf(g, from.id, to.id), dist = a.along + TUNING.villagers.walkSpeed * Math.max(0, lead)
    if (dist < path.length) {
      let left = dist
      for (let n = 1; n < path.pts.length; n++) {
        const q = path.pts[n - 1]!, b = path.pts[n]!, len = Math.hypot(b[0] - q[0], b[1] - q[1])
        if (left <= len && len > 0) {
          const f = left / len, x = q[0] + (b[0] - q[0]) * f, z = q[1] + (b[1] - q[1]) * f
          return { key: p.key, model: p.model, x, z, y: outcropGround(o, x, z), rotY: faceOf(b[0] - q[0], b[1] - q[1]), clip: { name: 'walk', loop: true }, visible: true }
        }
        left -= len
      }
    }
  }
  const clip: CrewClip = a.goal === 'chat' ? actionClip('chat', `act:${p.key}`, clipT) : { name: 'idle', loop: true }
  return { key: p.key, model: p.model, x: to.x, y: to.y, z: to.z, rotY: to.face, clip, visible: true }
}

// ---- saving (a part of the agents save, agents.ts) ----

const r3 = (x: number): number => Math.round(x * 1000) / 1000
const r4 = (x: number): number => Math.round(x * 10000) / 10000
export const encodeOutcropSims = (list: readonly (OutcropSim | undefined)[]): unknown[] =>
  list.map((s) => (s ? { oi: s.oi, lastT: r3(s.lastT), acc: r4(s.acc), a: s.agents.map((a) => [GOALS.indexOf(a.goal), a.from, a.to, r3(a.along), r3(a.t), r3(a.dur), a.rng]) } : null))

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
/** The saved outcrops, or undefined for anything out of shape (the outcrops then settle afresh; the rest of the agents save is not affected). A stale node id or count is caught when stepping. */
export function decodeOutcropSims(raw: unknown): (OutcropSim | undefined)[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: (OutcropSim | undefined)[] = []
  for (const e of raw as unknown[]) {
    if (e === null) { out.push(undefined); continue }
    const d = e as { oi?: unknown; lastT?: unknown; acc?: unknown; a?: unknown }
    if (!d || !num(d.oi) || !Number.isInteger(d.oi) || d.oi < 0 || !num(d.lastT) || !num(d.acc) || d.acc < 0 || !Array.isArray(d.a)) return undefined
    const agents: Inh[] = []
    for (const row of d.a as unknown[]) {
      if (!Array.isArray(row) || row.length !== 7) return undefined
      const [gi, from, to, along, t, dur, rng] = row as unknown[]
      if (!num(gi) || !Number.isInteger(gi) || !GOALS[gi] || !num(from) || !num(to) || !num(along) || !num(t) || !num(dur) || !num(rng) || rng <= 0 || rng > 4294967295 || along < 0 || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from > 100000 || to > 100000) return undefined
      agents.push({ goal: GOALS[gi]!, from, to, along, t, dur, rng })
    }
    out.push({ oi: d.oi, agents, lastT: d.lastT, acc: d.acc })
  }
  return out
}

// ---- the map ----

/** The rock villages whose fog cell has been explored: the minimap and the world map mark them (a place with people on it, found by sailing past). */
export function exploredOutcrops(seed: number, ex: Explored): { x: number; z: number }[] {
  return getOutcrops(seed).filter((o) => ex.bits[cellIndex(ex, o.x, o.z)] === 1).map((o) => ({ x: o.x, z: o.z }))
}
