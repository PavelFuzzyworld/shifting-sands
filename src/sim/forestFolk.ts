// The people of the forests (Q289 slice C): one little person on every post (src/sim/forests.ts: lookout, treehouse; Q784: no ledge is placed any more), standing on its deck. Like the villagers (agents.ts, Q293, "the world is not
// clock-driven") and the rock villages' people (inhabitants.ts) each is a simulated AGENT: a goal (idle, look about, sit) lasting a seeded time, then the next from the post's weighted list, drawn with the
// agent's own xorshift32 state. Nothing here reads the clock. They do not walk (the deck is their place), but they REACT: a ship within TUNING.forests.watchRange m turns them to face it (and stand them up
// from a seat), and when it leaves they go back to their own watch. That reaction is computed from the ship's place at the moment of drawing (`folkPose`), not saved.
//
// Stepping is the agents' (agents.ts): FIXED ticks of TUNING.agents.tick seconds, the clock `now` adds to a remainder `acc`; a clock that goes back only moves `lastT`; a jump forward of up to catchUpMax
// is stepped through; a bigger gap (an absence) settles the forest afresh (deterministic); frozen time (the same `now`) runs no ticks. Saved with the agents (agents.ts: an optional `forests` list in the
// same version-2 save, append-only, so older saves still decode). Pure: no engine, no DOM.
import { CIVILIANS, KNIGHT, type CrewClip } from './crew.ts'
import { cellIndex, type Explored } from './explored.ts'
import { getForests, type Forest, type PostKind } from './forests.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import type { VillagerPose } from './villagers.ts'

export type FolkGoal = 'idle' | 'look' | 'sit'
/** The goals in the order their index is saved (append new ones at the end). */
const GOALS: readonly FolkGoal[] = ['idle', 'look', 'sit']

export interface ForestPerson {
  forest: number
  post: number
  /** `f${forest}:${post}`: the character pool key and the seed of the agent. */
  key: string
  model: string
  kind: PostKind
}

export interface Folk {
  goal: FolkGoal
  /** Seconds in the goal, and how long it lasts. */
  t: number
  dur: number
  /** The turn (rad) from the post's own heading while looking about. */
  look: number
  /** The agent's own xorshift32 state (uint32, never 0). */
  rng: number
}
export interface ForestSim { fi: number; agents: Folk[]; lastT: number; acc: number }
/** What the folk need of the world at a step. */
export interface FolkCtx { f: Forest; people: readonly ForestPerson[] }

/** The people of forest `f`: one per post, a knight on a lookout, civilians elsewhere. Deterministic from the forest. */
export function folkOf(f: Forest): ForestPerson[] {
  const rng = stream(f.propSeed, 'folk')
  return f.posts.map((p) => ({ forest: f.index, post: p.id, key: `f${f.index}:${p.id}`, kind: p.kind, model: p.kind === 'lookout' ? KNIGHT : CIVILIANS[Math.floor(rng() * CIVILIANS.length)]! }))
}
export const folkCtxOf = (f: Forest): FolkCtx => ({ f, people: folkOf(f) })

interface Choice { goal: FolkGoal; w: number; dur: readonly [number, number] }
const ch = (goal: FolkGoal, w: number, lo: number, hi: number): Choice => ({ goal, w, dur: [lo, hi] })
/** What a person on each kind of post does: a lookout never sits; the others rest. */
export const FOLK_GOALS: Record<PostKind, readonly Choice[]> = {
  lookout: [ch('look', 5, 8, 22), ch('idle', 3, 6, 14)],
  ledge: [ch('look', 3, 8, 20), ch('idle', 3, 6, 14), ch('sit', 3, 15, 40)],
  treehouse: [ch('look', 3, 8, 20), ch('idle', 3, 6, 14), ch('sit', 4, 15, 40)],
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

function pickNext(a: Folk, kind: PostKind): void {
  const list = FOLK_GOALS[kind]
  let r = next(a) * list.reduce((n, c) => n + c.w, 0)
  let c = list[list.length - 1]!
  for (const k of list) { if (r < k.w) { c = k; break } r -= k.w }
  a.goal = c.goal; a.t = 0; a.dur = c.dur[0] + next(a) * (c.dur[1] - c.dur[0])
  a.look = c.goal === 'look' ? (next(a) * 2 - 1) * 1.3 : 0
}

/** A fresh state at clock time `t`: everybody part way through a goal. Deterministic from the forest and the people. */
export function settleForest(ctx: FolkCtx, t: number): ForestSim {
  const agents = ctx.people.map((p): Folk => {
    const a: Folk = { goal: 'idle', t: 0, dur: 1, look: 0, rng: hashStr(`${p.key}:folk`) || 1 }
    pickNext(a, p.kind)
    a.t = next(a) * a.dur * 0.6
    return a
  })
  return { fi: ctx.f.index, agents, lastT: t, acc: 0 }
}

const valid = (s: ForestSim, ctx: FolkCtx): boolean => s.agents.length === ctx.people.length

/** Brings the forest's people up to the clock time `now` (see the header). Mutates and returns `s`. */
export function stepForest(s: ForestSim, ctx: FolkCtx, now: number): ForestSim {
  const A = TUNING.agents
  if (!valid(s, ctx) || now - s.lastT > A.catchUpMax) {
    const fresh = settleForest(ctx, now)
    s.agents = fresh.agents; s.lastT = now; s.acc = 0
    return s
  }
  if (now < s.lastT) { s.lastT = now; s.acc = 0; return s } // scrubbed back: no rewind
  s.acc += now - s.lastT
  s.lastT = now
  while (s.acc >= A.tick - 1e-9) {
    s.acc -= A.tick
    s.agents.forEach((a, i) => { a.t += A.tick; if (a.t >= a.dur) pickNext(a, ctx.people[i]!.kind) })
  }
  if (s.acc < 0) s.acc = 0
  return s
}

/** Where person `p` is and how they are turned: on the deck, facing the ship within the watch range (standing, even from a seat), else their own watch (the post's heading turned by the look). Pure. */
export function folkPose(a: Folk, p: ForestPerson, ctx: FolkCtx, ship: { x: number; z: number }): VillagerPose {
  const post = ctx.f.posts[p.post]!, dx = ship.x - post.x, dz = ship.z - post.z
  const watching = Math.hypot(dx, dz) <= TUNING.forests.watchRange
  const clip: CrewClip = !watching && a.goal === 'sit' ? { name: 'sit', loop: true } : { name: 'idle', loop: true }
  return { key: p.key, model: p.model, x: post.x, y: post.y, z: post.z, rotY: watching ? Math.atan2(dx, dz) : post.face + a.look, clip, visible: true }
}

// ---- saving (a part of the agents save, agents.ts) ----

const r3 = (x: number): number => Math.round(x * 1000) / 1000
const r4 = (x: number): number => Math.round(x * 10000) / 10000
export const encodeForestSims = (list: readonly (ForestSim | undefined)[]): unknown[] =>
  list.map((s) => (s ? { fi: s.fi, lastT: r3(s.lastT), acc: r4(s.acc), a: s.agents.map((a) => [GOALS.indexOf(a.goal), r3(a.t), r3(a.dur), r3(a.look), a.rng]) } : null))

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
/** The saved forests, or undefined for anything out of shape (the forests' people then settle afresh; the rest of the agents save is not affected). A stale count is caught when stepping. */
export function decodeForestSims(raw: unknown): (ForestSim | undefined)[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: (ForestSim | undefined)[] = []
  for (const e of raw as unknown[]) {
    if (e === null) { out.push(undefined); continue }
    const d = e as { fi?: unknown; lastT?: unknown; acc?: unknown; a?: unknown }
    if (!d || !num(d.fi) || !Number.isInteger(d.fi) || d.fi < 0 || !num(d.lastT) || !num(d.acc) || d.acc < 0 || !Array.isArray(d.a)) return undefined
    const agents: Folk[] = []
    for (const row of d.a as unknown[]) {
      if (!Array.isArray(row) || row.length !== 5) return undefined
      const [gi, t, dur, look, rng] = row as unknown[]
      if (!num(gi) || !Number.isInteger(gi) || !GOALS[gi] || !num(t) || !num(dur) || !num(look) || !num(rng) || rng <= 0 || rng > 4294967295 || t < 0 || dur <= 0) return undefined
      agents.push({ goal: GOALS[gi]!, t, dur, look, rng })
    }
    out.push({ fi: d.fi, agents, lastT: d.lastT, acc: d.acc })
  }
  return out
}

// ---- the map ----

/** The posts of the forests whose fog cell has been explored: the minimap and the world map mark them (a place with a person on it, found by sailing past). */
export function exploredForestPosts(seed: number, ex: Explored): { x: number; z: number }[] {
  return getForests(seed).flatMap((f) => f.posts.filter((p) => ex.bits[cellIndex(ex, p.x, p.z)] === 1).map((p) => ({ x: p.x, z: p.z })))
}
