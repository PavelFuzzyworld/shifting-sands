// Simulated village agents (Q293, Pavel: "the world is not clock-driven"): every villager is an AGENT with a little state, not a function of the clock. An agent has a GOAL (sleep, work,
// sit, ...) at a standing place (a `Spot` from villagers.ts `standsOf`, named by its id), walks there along `pathBetween` at TUNING.villagers.walkSpeed and does the goal for a while; then
// it picks the next goal from its role's weighted list (ROLE_GOALS), using its own random state. The one thing that does come from the world is DARKNESS: tiredness rises while awake
// (faster at night) and falls asleep; a person goes to bed when tired enough and it is dark enough, and wakes when rested and it is light enough (TUNING.agents). Nothing here reads the
// clock's hours.
//
// Stepping: a village is advanced in FIXED ticks of TUNING.agents.tick seconds. `stepVillage(s, ctx, now)` takes the clock `now` (the counting game clock, `ghostClock()` in main.ts), adds
// the time since the last call to a remainder `acc` and runs whole ticks, so the result does not depend on the frame rate. A clock that goes BACK (a scrub) just moves `lastT` (no
// rewind); a jump forward of up to catchUpMax seconds is stepped through like any other time; a bigger gap (an absence, a long scrub) settles the village afresh (`settleVillage`:
// deterministic, asleep at home if it is dark, else everybody doing a goal at a place). Frozen time (the same `now`) runs no ticks.
//
// Saved with the ghost's state (`WorldAgents`, mapStore.ts), encoded as JSON (the rock villages' inhabitants, Q286 slice C, are an optional part of it: src/sim/inhabitants.ts); a different layout (the number of base people per village; those who came home, Q280, do not count) or version is dropped and the villages settle again.
// Beds (Q291) and gardens (Q292) add goals and spots (the goal order in the save is append-only: see GOALS). The garden (src/sim/gardens.ts) is part of the village's simulation state: its crops grow with the sunlit clock,
// the villagers tend them (tend), pick the ripe ones (harvest), carry them to the cargo spot (carry), and when a trade ship lies at the berth the docker loads them (load: cargo spot -> pier end, shipped + 1).
// Pure: no engine, no DOM.
import { actionClip, type CrewClip } from './crew.ts'
import { harvestModel, newGardenState, stepGarden, type GardenState } from './gardens.ts'
import { daylightAt } from './daylight.ts'
import { type GhostState, newGhostState } from './ghost.ts'
import { decodeOutcropSims, encodeOutcropSims, type OutcropSim } from './inhabitants.ts'
import { decodeForestSims, encodeForestSims, type ForestSim } from './forestFolk.ts'
import { decodeMarinaSims, encodeMarinaSims, type MarinaSim } from './marinaFolk.ts'
import { decodeAnimals, encodeAnimals, type AnimalSim } from './animals.ts'
import { decodePets, encodePets, type PetSim } from './pets.ts'
import { hashString } from './rng.ts'
import { TUNING } from './tuning.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import type { Bed, Village } from './village.ts'
import { pathBetween } from './villagePaths.ts'
import { FALLBACK, groundAt, ofKind, poolOf, standsOf, type Role, type Villager, type VillagerPose } from './villagers.ts'
import { faceOf, type Spot, type SpotKind } from './villageSpots.ts'

export type Goal = 'sleep' | 'idle' | 'work' | 'trade' | 'sit' | 'fish' | 'stroll' | 'wait' | 'tend' | 'harvest' | 'carry' | 'load' | 'greet' | 'shelter'
/** The goals in the order their index is saved (append new ones at the end). */
const GOALS: readonly Goal[] = ['sleep', 'idle', 'work', 'trade', 'sit', 'fish', 'stroll', 'wait', 'tend', 'harvest', 'carry', 'load', 'greet', 'shelter'] // (Q558 S4: shelter, indoors from a dust storm)

export interface Agent {
  goal: Goal
  /** Standing-place ids (villagers.ts `standsOf`): where the agent walked from and where it is going (or stands: from === to). */
  from: number
  to: number
  /** Metres walked along the path from `from` to `to`. */
  along: number
  /** Seconds spent in the goal since arriving there, and how long the goal lasts. */
  t: number
  dur: number
  /** Tiredness 0..1 (see the header). */
  tired: number
  /** The agent's own xorshift32 state (uint32, never 0): saved, so a reload goes on exactly. */
  rng: number
  /** What the agent carries (a model name): a harvested crop on its way to the cargo spot, or the crate the docker loads (Q292). Drawn in the hand. */
  carry?: string
}

export interface VillageSim {
  /** The village's index in the world's list. */
  vi: number
  agents: Agent[]
  /** The clock (s) the agents are simulated up to, and the part of a tick (s) not yet run (`lastT - acc` is the time of the agents' state). */
  lastT: number
  acc: number
  /** The village's garden (Q292), when it has one. */
  garden?: GardenState
}

/** `outcrops` (Q286 slice C, src/sim/inhabitants.ts): the rock villages' people, by outcrop index; absent in saves from before, which then settle them afresh (the version stays 2: an append-only addition). */
/** `forests` (Q289 slice C, src/sim/forestFolk.ts): the people on the forests' posts, by forest index; absent in older saves, which then settle them afresh (append-only, like `outcrops`). */
/** `marinas` (Q238 slice 3, src/sim/marinaFolk.ts): the people of the houseboat villages, by marina index; absent in older saves, which then settle them afresh (append-only). */
/** `animals` (Q261, src/sim/animals.ts): the herds, the big cats and the pastures' grass; absent in older saves, which then start the animals afresh (append-only). `pets` (Q660 S2, src/sim/pets.ts): the house cats; absent in older saves, which then start them afresh. */
export interface WorldAgents { v: 2; villages: (VillageSim | undefined)[]; ghost: GhostState; outcrops?: (OutcropSim | undefined)[]; forests?: (ForestSim | undefined)[]; marinas?: (MarinaSim | undefined)[]; animals?: AnimalSim; pets?: PetSim }
export const newWorldAgents = (villageCount: number): WorldAgents => ({ v: 2, villages: new Array<VillageSim | undefined>(villageCount).fill(undefined), ghost: newGhostState() })

/** What the agents need of the world at a step. `night(t)` is the darkness (daylight.night) at clock time t; `alarm`: everybody goes to the gate (no UI trigger yet: the hook for Q281); `berthed`: a trade ship lies at the village's berth (the docker then loads the garden's goods onto it, but only while `trading`: the village has all its lost people home again, Q280; absent means true). */
export interface AgentCtx { seed: number; v: Village; people: Villager[]; night: (t: number) => number; alarm: boolean; berthed: boolean; trading?: boolean; /** Q558 S4: a moving dust storm is at the village or reaches it soon (main.ts, TUNING.storms.shelterHorizon): everybody not in bed goes indoors (goal 'shelter') and stays until it has passed. Absent = false: nothing changes. */ shelter?: boolean }
export const nightOf = (t: number): number => daylightAt(t).night

/** What a role does when it has nothing else to do: a weighted pick of goal, the kind of spot it happens at, and how long (s, [min, max]). Replaces the old clock schedules. */
export interface GoalChoice { goal: Goal; spot: SpotKind; w: number; dur: readonly [number, number] }
const g = (goal: Goal, spot: SpotKind, w: number, lo: number, hi: number): GoalChoice => ({ goal, spot, w, dur: [lo, hi] })
export const ROLE_GOALS: Record<Role, readonly GoalChoice[]> = {
  keeper: [g('work', 'stall', 6, 40, 90), g('sit', 'bench', 2, 20, 45), g('idle', 'door', 1, 10, 25)],
  docker: [g('work', 'cargo', 5, 40, 90), g('wait', 'pierEnd', 1, 15, 35), g('idle', 'gate', 1, 10, 25), g('sit', 'bench', 2, 20, 45), g('idle', 'door', 1, 10, 20)],
  fisher: [g('fish', 'pierEnd', 6, 50, 110), g('sit', 'bench', 2, 20, 45), g('idle', 'door', 1, 10, 20), g('tend', 'plot', 1, 20, 40)],
  resident: [g('idle', 'door', 2, 10, 25), g('stroll', 'plaza', 2, 20, 45), g('trade', 'customer', 2, 20, 45), g('sit', 'bench', 2, 20, 45), g('stroll', 'gate', 1, 15, 30), g('tend', 'plot', 3, 25, 45)],
}
/** The goals only a garden offers, added to the role's list when there is something to do: picking a ripe cell (residents and the fisher), loading goods onto a berthed ship (the docker). */
const HARVEST_CHOICE: GoalChoice = g('harvest', 'plot', 5, 0, 0)
const LOAD_CHOICE: GoalChoice = g('load', 'cargo', 9, 0, 0)

/** An alarm goal lasts until the alarm ends. */
const ALARM_DUR = 1e6

function next(a: Agent): number {
  let x = a.rng >>> 0
  x = (x ^ (x << 13)) >>> 0
  x = (x ^ (x >>> 17)) >>> 0
  x = (x ^ (x << 5)) >>> 0
  a.rng = x === 0 ? 1 : x
  return a.rng / 4294967296
}

const standMaps = new WeakMap<Village, Map<number, Spot>>()
/** The standing place with id `id` (villagers.ts: ids >= 1000), or undefined for an id this layout does not have (a stale save). */
export function standById(v: Village, id: number): Spot | undefined {
  let m = standMaps.get(v)
  if (!m) { m = new Map(); for (const s of v.spots) for (const st of standsOf(v, s)) m.set(st.id, st); standMaps.set(v, m) }
  return m.get(id)
}

/** A person's own door place: the doors' people take its places in turn (the first free one when that is taken). */
function doorStand(v: Village, p: Villager, taken: ReadonlySet<number>): Spot {
  const st = standsOf(v, v.spots[p.home]!), doors = Math.max(1, ofKind(v, 'door').length)
  const pref = st[Math.floor(p.index / doors) % st.length]!
  return taken.has(pref.id) ? st.find(s => !taken.has(s.id)) ?? pref : pref
}

/** Where a person walks to go to bed (Q291): the door of the house her bed is in (she then walks in, `agentPose`), or the standing place of her floor mat. */
function sleepStand(v: Village, p: Villager, taken: ReadonlySet<number>): Spot {
  const bed = v.beds[p.bed]
  if (bed && bed.house < 0 && bed.spot !== undefined) return standsOf(v, v.spots[bed.spot]!)[0] ?? doorStand(v, p, taken)
  return doorStand(v, p, taken)
}

/** The place for a person to do something of spot kind `kind`: her stall (a keeper), else the first place of the kind nobody else is going to or standing at, else of the fallback kind (FALLBACK: a bench -> the door), else her door. */
function standFor(v: Village, p: Villager, kind: SpotKind, taken: ReadonlySet<number>): Spot {
  for (let k: SpotKind | undefined = kind; k; k = FALLBACK[k]) {
    if (k === 'door') return doorStand(v, p, taken)
    if (k === 'stall' && p.stall >= 0) return standsOf(v, v.spots[p.stall]!)[0]!
    const free = poolOf(v, k).find(s => !taken.has(s.id))
    if (free) return free
  }
  return doorStand(v, p, taken)
}

/** The places the other agents stand at or walk to. */
function takenBy(agents: readonly Agent[], me: number): Set<number> {
  const t = new Set<number>()
  agents.forEach((a, i) => { if (i !== me) t.add(a.to) })
  return t
}

/** The cells of the garden other agents are tending or picking (or heading to). */
function cellsTaken(agents: readonly Agent[], me: number, v: Village): Set<number> {
  const t = new Set<number>()
  agents.forEach((a, i) => { if (i !== me && (a.goal === 'tend' || a.goal === 'harvest')) { const c = standById(v, a.to)?.plot; if (c !== undefined) t.add(c) } })
  return t
}
/** The garden cell a standing place belongs to, or -1. */
const cellOfStand = (v: Village, id: number): number => standById(v, id)?.plot ?? -1
/** Sends agent `i` to stand at garden cell `cell` for `goal`, lasting `dur` s from arrival. */
function goCell(agents: Agent[], i: number, v: Village, goal: Goal, cell: number, dur: number): void {
  const a = agents[i]!, taken = takenBy(agents, i), spot = v.spots[v.garden!.cells[cell]!.spot]!, st = standsOf(v, spot)
  const apart = (s: Spot): boolean => { for (const id of taken) { const o = standById(v, id); if (o && Math.hypot(o.x - s.x, o.z - s.z) < 0.4) return false } return true } // (two cells' places can lie close: keep people 0.4 m apart)
  a.goal = goal; a.to = (st.find(s => !taken.has(s.id) && apart(s)) ?? st.find(s => !taken.has(s.id)) ?? st[0]!).id; a.along = 0; a.t = 0; a.dur = dur
}

/** Sends agent `i` to `kind`'s place for `goal`, lasting `dur` s from arrival. Only called when the agent stands (from === to). */
function go(agents: Agent[], i: number, people: Villager[], v: Village, goal: Goal, kind: SpotKind, dur: number): void {
  const a = agents[i]!, st = standFor(v, people[i]!, kind, takenBy(agents, i))
  a.goal = goal; a.to = st.id; a.along = 0; a.t = 0; a.dur = dur
}

/**
 * Q347: villagers come out (a homecoming: to the pier end; a shout from a ship: to the gate). Up to `n` agents that stand (not walking), are awake and carry nothing,
 * nearest the place first, walk there and cheer (goal 'greet', the 'emote-yes' clip) for `dur` s after arriving; then they go on with their day. Returns how many came.
 */
export function callOut(s: VillageSim, ctx: Pick<AgentCtx, 'v' | 'people'>, kind: SpotKind, n: number, dur: number): number {
  const place = ofKind(ctx.v, kind)[0]
  if (!place) return 0
  const free = s.agents.map((a, i) => ({ a, i })).filter(({ a }) => a.from === a.to && a.goal !== 'sleep' && a.goal !== 'shelter' && a.goal !== 'greet' && !a.carry)
  n = Math.min(n, standsOf(ctx.v, place).length) // (no more than its standing places: the rest would cheer at their own doors)
  const at = (id: number): number => { const st = standById(ctx.v, id); return st ? Math.hypot(st.x - place.x, st.z - place.z) : Infinity }
  free.sort((p, q) => at(p.a.to) - at(q.a.to))
  let k = 0
  for (const { i } of free.slice(0, n)) { go(s.agents, i, ctx.people, ctx.v, 'greet', kind, dur); k++ }
  return k
}

/** Sends agent `i` to bed (`a.t` then counts the seconds since it got there). */
function goSleep(agents: Agent[], i: number, people: Villager[], v: Village): void {
  const a = agents[i]!, st = sleepStand(v, people[i]!, takenBy(agents, i))
  a.goal = 'sleep'; a.to = st.id; a.along = 0; a.t = 0; a.dur = 1
}

/** Q558 S4: sends agent `i` indoors from a storm: to her bed's door (a house: she then walks in, `agentPose`) or the standing place of her floor mat, like going to bed. `a.t` counts the seconds since she got there; she stays until the storm has passed and then `shelterStay` + 0..`shelterStaySpread` s more. */
function goShelter(agents: Agent[], i: number, people: Villager[], v: Village, gs?: GardenState): void {
  const a = agents[i]!, st = sleepStand(v, people[i]!, takenBy(agents, i)), K = TUNING.storms
  if (a.carry === 'crate' && gs) gs.goods++ // (a docker's crate already off the store goes back on it; a crop in the hand is lost, as in an alarm)
  delete a.carry
  a.goal = 'shelter'; a.to = st.id; a.along = 0; a.t = 0; a.dur = TUNING.beds.enterSeconds + K.shelterStay + next(a) * K.shelterStaySpread
}

/** The weighted pick of the agent's next goal from its role's list (plus the garden's: tend only when there is a garden; harvest when a ripe cell is free; load for the docker while a trade ship lies at the berth and goods wait). */
function pickNext(agents: Agent[], i: number, people: Villager[], v: Village, gs?: GardenState, berthed = false, trading = true): void {
  const a = agents[i]!, p = people[i]!, gd = gs ? v.garden : undefined
  let list: readonly GoalChoice[] = ROLE_GOALS[p.role].filter(c => c.goal !== 'tend' || gd)
  const taken = gd ? cellsTaken(agents, i, v) : undefined
  const store = gs ? gs.goods + agents.filter((o, k) => k !== i && (o.goal === 'harvest' || o.goal === 'carry')).length : 0 // the cargo spot's goods and the crops on their way to it: a full store means nobody picks more
  const ripe = gd && gs && store < TUNING.gardens.goodsMax ? gs.growth.findIndex((gr, c) => gr >= 4 - 1e-9 && !taken!.has(c)) : -1
  if (ripe >= 0 && (p.role === 'resident' || p.role === 'fisher')) list = [...list, HARVEST_CHOICE]
  if (gd && gs && gs.goods > 0 && berthed && trading && p.role === 'docker') list = [...list, LOAD_CHOICE]
  let r = next(a) * list.reduce((n, c) => n + c.w, 0)
  let c = list[list.length - 1]!
  for (const ch of list) { if (r < ch.w) { c = ch; break } r -= ch.w }
  const G = TUNING.gardens, lo = c.dur[0], hi = c.dur[1]
  if (c.goal === 'harvest') goCell(agents, i, v, 'harvest', ripe, G.harvestSeconds)
  else if (c.goal === 'load') go(agents, i, people, v, 'load', 'cargo', G.dropSeconds)
  else if (c.goal === 'tend') { // the least tended cell nobody else is at
    let best = -1
    gs!.tended.forEach((t, k) => { if (!taken!.has(k) && (best < 0 || t < gs!.tended[best]! - 1e-9)) best = k })
    goCell(agents, i, v, 'tend', Math.max(0, best), lo + next(a) * (hi - lo))
  } else go(agents, i, people, v, c.goal, c.spot, lo + next(a) * (hi - lo))
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))

/** A fresh state at clock time `t`: asleep at home when it is dark (night level above nightSleep), else everybody in the middle of a goal at a place. Deterministic from the seed, the village and the people. */
export function settleVillage(seed: number, vi: number, v: Village, people: Villager[], t: number, night: (t: number) => number): VillageSim {
  const A = TUNING.agents, dark = night(t) > A.nightSleep
  const agents: Agent[] = []
  const gs = v.garden ? newGardenState(v.garden, `${seed}:${vi}`) : undefined
  for (const p of people) {
    const a: Agent = { goal: 'idle', from: 0, to: 0, along: 0, t: 0, dur: 1, tired: 0, rng: hashString(`${seed}:${p.key}:agent`) || 1 }
    const taken = new Set(agents.map(o => o.to)), home = dark ? sleepStand(v, p, taken) : doorStand(v, p, taken)
    a.from = a.to = home.id
    agents.push(a)
    if (dark) { a.goal = 'sleep'; a.tired = 0.4 + 0.5 * next(a); a.dur = 1; a.t = TUNING.beds.enterSeconds + 1 } // (already in bed)
    else {
      a.tired = 0.05 + 0.3 * next(a)
      const i = agents.length - 1
      pickNext(agents, i, people, v, gs)
      a.from = a.to; a.along = 0; a.t = next(a) * a.dur * 0.6 // already there, part way through it
    }
  }
  return { vi, agents, lastT: t, acc: 0, ...(gs ? { garden: gs } : {}) }
}

/** Runs one tick of `dt` seconds for agent `i` (night level `night`). */
function tickAgent(agents: Agent[], i: number, ctx: AgentCtx, dt: number, night: number, gs?: GardenState): void {
  const a = agents[i]!, p = ctx.people[i]!, v = ctx.v, A = TUNING.agents
  if (!standById(v, a.from) || !standById(v, a.to)) { a.from = a.to = doorStand(v, p, takenBy(agents, i)).id; a.goal = 'idle'; a.along = 0; a.t = 0; a.dur = 5; delete a.carry } // a stale save: back home
  const asleep = a.goal === 'sleep' && a.from === a.to
  a.tired = clamp01(a.tired + (asleep ? -A.sleepRate : A.awakeRate * (1 + A.nightBoost * night)) * dt)
  const alarmed = a.goal === 'wait' && a.dur >= ALARM_DUR
  if (a.from !== a.to) { // walking
    const path = pathBetween(v, standById(v, a.from)!, standById(v, a.to)!)
    a.along += TUNING.villagers.walkSpeed * dt
    if (a.along >= path.length) { a.from = a.to; a.along = 0; a.t = 0 }
    return
  }
  if (ctx.alarm) { if (!alarmed) { delete a.carry; go(agents, i, ctx.people, v, 'wait', 'gate', ALARM_DUR) }; return }
  if (alarmed) a.dur = 0 // the alarm is over: on to the next goal
  if (asleep) { a.t = Math.min(a.t + dt, 1e4); if (a.tired < A.wakeAt && night < A.nightWake) { a.tired = next(a) * A.wakeAt; if (ctx.shelter) goShelter(agents, i, ctx.people, v, gs); else pickNext(agents, i, ctx.people, v, gs, ctx.berthed, ctx.trading ?? true) } return } // (each wakes a little differently rested, so the next bedtimes spread out)
  if (ctx.shelter && a.goal !== 'shelter') { goShelter(agents, i, ctx.people, v, gs); return } // (Q558 S4: a storm is here or coming: drop what she is doing and go in; not those in bed)
  a.t += dt
  if (a.goal === 'shelter') { // indoors until the storm has passed; then `a.dur` - enterSeconds more (a few seconds, each her own: the clock is held at enterSeconds while it blows, so the stay counts from the storm's end); then to bed when it is bedtime, else on with the day
    if (ctx.shelter) a.t = Math.min(a.t, TUNING.beds.enterSeconds)
    else if (a.t >= a.dur) { if ((a.tired > A.sleepAt && night > A.nightSleep) || a.tired >= 1) goSleep(agents, i, ctx.people, v); else pickNext(agents, i, ctx.people, v, gs, ctx.berthed, ctx.trading ?? true) }
    return
  }
  if (a.goal === 'tend' && gs) { const c = cellOfStand(v, a.to); if (c >= 0) gs.tended[c] = Math.min(1, (gs.tended[c] ?? 0) + dt / TUNING.gardens.tendSeconds) } // her hands are in the soil
  if (!a.carry && ((a.tired > A.sleepAt && night > A.nightSleep) || a.tired >= 1)) goSleep(agents, i, ctx.people, v)
  else if (a.t >= a.dur) finishGoal(agents, i, ctx, gs)
}

/** A goal's time is up: a harvest takes the crop (the cell starts again) and carries it to the cargo spot; a delivery adds to the goods; a load takes a crate from the goods to the pier end (only while a ship lies at the berth) and a delivery there ships it; anything else picks the next goal. */
function finishGoal(agents: Agent[], i: number, ctx: AgentCtx, gs?: GardenState): void {
  const a = agents[i]!, v = ctx.v, G = TUNING.gardens, gd = v.garden
  if (a.goal === 'harvest' && gs && gd) {
    const c = cellOfStand(v, a.to)
    if (c >= 0 && gs.growth[c]! >= 4 - 1e-9) {
      gs.growth[c] = 0
      a.carry = harvestModel(gd.cells[c]!.crop)
      go(agents, i, ctx.people, v, 'carry', 'cargo', G.dropSeconds)
      return
    }
  } else if (a.goal === 'carry') {
    if (a.carry && gs) gs.goods++
    delete a.carry
  } else if (a.goal === 'load' && gs) {
    if (a.carry) { gs.shipped++; delete a.carry } // the crate is at the pier end: aboard
    else if (ctx.berthed && gs.goods > 0) { gs.goods--; a.carry = 'crate'; go(agents, i, ctx.people, v, 'load', 'pierEnd', G.dropSeconds); return }
  }
  pickNext(agents, i, ctx.people, v, gs, ctx.berthed, ctx.trading ?? true)
}

/** Q280: people who came home are appended to the roster (villagers.ts `villagersOf`: after the base people, in the order they arrived). Each newcomer stands at the pier's end (where the ship put them ashore) with a short idle goal, then goes about their day like anyone; the agents already there are not touched. Their random state comes from their own key. */
function joinAgents(s: VillageSim, ctx: AgentCtx): void {
  const pier = ofKind(ctx.v, 'pierEnd')[0], stand = pier ? standsOf(ctx.v, pier)[0] : undefined
  for (let i = s.agents.length; i < ctx.people.length; i++) {
    const p = ctx.people[i]!, st = stand ?? doorStand(ctx.v, p, new Set(s.agents.map(o => o.to)))
    const a: Agent = { goal: 'idle', from: st.id, to: st.id, along: 0, t: 0, dur: 4, tired: 0.1, rng: hashString(`${ctx.seed}:${p.key}:agent`) || 1 }
    s.agents.push(a)
  }
}

/**
 * Brings the village up to the clock time `now` (see the header): whole ticks of TUNING.agents.tick seconds, the remainder kept in `s.acc`. A clock that went back only moves `lastT`
 * (nobody un-walks); a gap above catchUpMax, or a state of another size than the people, settles the village afresh at `now`. Mutates and returns `s`.
 */
export function stepVillage(s: VillageSim, ctx: AgentCtx, now: number): VillageSim {
  const A = TUNING.agents
  if (s.agents.length > 0 && s.agents.length < ctx.people.length && now - s.lastT <= A.catchUpMax) joinAgents(s, ctx) // people came home (Q280): the others carry on
  if (s.agents.length !== ctx.people.length || now - s.lastT > A.catchUpMax) {
    const fresh = settleVillage(ctx.seed, s.vi, ctx.v, ctx.people, now, ctx.night)
    if (s.garden && fresh.garden && s.garden.growth.length === fresh.garden.growth.length) { // the garden has a history: it kept growing while nobody watched (in coarse steps)
      for (let t = s.lastT; t < Math.min(now, s.lastT + 40 * 480); t += 15) stepGarden(s.garden, 15, ctx.night(t) < 0.5)
      fresh.garden.growth = s.garden.growth; fresh.garden.tended = s.garden.tended; fresh.garden.goods = s.garden.goods; fresh.garden.shipped = s.garden.shipped
    }
    s.agents = fresh.agents; s.lastT = now; s.acc = 0
    if (fresh.garden) s.garden = fresh.garden; else delete s.garden
    return s
  }
  if (ctx.v.garden && (!s.garden || s.garden.growth.length !== ctx.v.garden.cells.length)) s.garden = newGardenState(ctx.v.garden, `${ctx.seed}:${s.vi}`) // (a save without one, or a stale one)
  else if (!ctx.v.garden) delete s.garden
  if (now < s.lastT) { s.lastT = now; s.acc = 0; return s } // scrubbed back: no rewind, the agents go on from where they are
  let t = s.lastT - s.acc
  s.acc += now - s.lastT
  s.lastT = now
  while (s.acc >= A.tick - 1e-9) {
    s.acc -= A.tick
    t += A.tick
    const night = ctx.night(t)
    if (s.garden) stepGarden(s.garden, A.tick, night < 0.5)
    for (let i = 0; i < s.agents.length; i++) tickAgent(s.agents, i, ctx, A.tick, night, s.garden)
  }
  if (s.acc < 0) s.acc = 0
  return s
}

/**
 * Where agent `a` (person `p`) is and what it does: on its path, or at its place; `clipT` (the clock) drives the action animations. `lead` seconds (the part of a tick not run yet, `VillageSim.acc`)
 * are walked in advance, so the view moves smoothly between the ticks. Pure.
 */
export function agentPose(a: Agent, p: Villager, v: Village, clipT: number, lead = 0): VillagerPose {
  const home = standsOf(v, v.spots[p.home]!)[0]!
  const to = standById(v, a.to) ?? home, from = standById(v, a.from) ?? to
  let goal = a.goal
  const bed = a.goal === 'sleep' && a.from === a.to ? v.beds[p.bed] : undefined
  if (bed) return sleeperPose(a, p, bed, to)
  const sheltered = a.goal === 'shelter' && a.from === a.to ? v.beds[p.bed] : undefined
  if (sheltered && sheltered.house >= 0) return shelterPose(a, p, sheltered, to)
  if (a.from !== a.to && to !== from) {
    const path = pathBetween(v, from, to), dist = a.along + TUNING.villagers.walkSpeed * Math.max(0, lead)
    if (dist < path.length) {
      let left = dist
      for (let n = 1; n < path.pts.length; n++) {
        const q = path.pts[n - 1]!, b = path.pts[n]!, len = Math.hypot(b[0] - q[0], b[1] - q[1])
        if (left <= len && len > 0) {
          const f = left / len, x = q[0] + (b[0] - q[0]) * f, z = q[1] + (b[1] - q[1]) * f
          return { key: p.key, model: p.model, x, z, y: groundAt(v, x, z), rotY: faceOf(b[0] - q[0], b[1] - q[1]), clip: { name: 'walk', loop: true }, visible: true, ...(a.carry ? { hold: a.carry } : {}) }
        }
        left -= len
      }
    }
  } else if (a.from !== a.to) goal = 'idle'
  let clip: CrewClip = { name: 'idle', loop: true }
  if (goal === 'work') clip = actionClip('work', `act:${p.key}`, clipT)
  else if (goal === 'fish') clip = actionClip('fish', `act:${p.key}`, clipT)
  else if (goal === 'trade') clip = actionClip('chat', `act:${p.key}`, clipT)
  else if (goal === 'tend') clip = { name: 'interact-right', loop: true } // (hands in the soil)
  else if (goal === 'harvest') clip = { name: 'pick-up', loop: true }
  else if (goal === 'greet') clip = { name: 'emote-yes', loop: true } // (Q347: cheering a homecoming, or at the gate for a ship that shouts)
  else if (goal === 'sit' && to.kind === 'bench') clip = { name: 'sit', loop: true } // only a person with a log seat sits: one who fell back (no seat left) idles
  return { key: p.key, model: p.model, x: to.x, y: Math.max(groundAt(v, to.x, to.z), to.y), z: to.z, rotY: to.face, clip, visible: true, ...(a.carry ? { hold: a.carry } : {}) }
}

/** Past this part of the way in from the door (it stands 0.25 m outside the house's solid circle) a sleeper is inside the house (`VillagerPose.house`; still drawn). */
const INSIDE_AT = 0.02
/**
 * A sleeper (Q291): she has reached her standing place (a.t = seconds since). With a bed in a house she walks in from the door stand `door` to the bed over TUNING.beds.enterSeconds (through the wall: the house collider is ignored),
 * then lies with the `die` clip held on its last frame, moved by (lieDx, lieDy) in the bed's frame and turned lieRot from its long axis. On a floor mat she is already there and lies down at once.
 */
function sleeperPose(a: Agent, p: Villager, bed: Bed, door: Spot): VillagerPose {
  const B = TUNING.beds, f = bed.house < 0 ? 1 : Math.min(1, a.t / B.enterSeconds)
  if (f < 1) {
    const x = door.x + (bed.x - door.x) * f, z = door.z + (bed.z - door.z) * f, y = door.y + (bed.y - door.y) * f
    return { key: p.key, model: p.model, x, y, z, rotY: faceOf(bed.x - door.x, bed.z - door.z), clip: { name: 'walk', loop: true }, visible: true, ...(f > INSIDE_AT ? { house: bed.house } : {}) }
  }
  const sn = Math.sin(bed.face), cs = Math.cos(bed.face) // the bed's across axis is (cs, -sn), its long axis (sn, cs)
  const x = bed.x + B.lieDx * cs + B.lieDy * sn, z = bed.z - B.lieDx * sn + B.lieDy * cs
  return { key: p.key, model: p.model, x, y: bed.y + bedTop(bed), z, rotY: bed.face + B.lieRot, clip: { name: 'die', loop: false }, visible: true, lying: true, ...(bed.house >= 0 ? { house: bed.house } : {}) }
}
/** Q558 S4: a person sheltering in her house: she has reached the door (a.t = seconds since), walks in to the floor beside her bed over TUNING.beds.enterSeconds and stands there (inside: `house`). On a floor mat she just stands at her place (the default pose). */
function shelterPose(a: Agent, p: Villager, bed: Bed, door: Spot): VillagerPose {
  const f = Math.min(1, a.t / TUNING.beds.enterSeconds)
  const sn = Math.sin(bed.face), cs = Math.cos(bed.face), side = ((MODEL_FOOTPRINTS[bed.model]?.size[0] ?? 0) * TUNING.characters.scale) / 2 + 0.3 // (beside the bed, on its across axis (cs, -sn): clear of the mattress)
  const bx = bed.x + side * cs, bz = bed.z - side * sn
  const x = door.x + (bx - door.x) * f, z = door.z + (bz - door.z) * f, y = door.y + (bed.y - door.y) * f
  return { key: p.key, model: p.model, x, y, z, rotY: f < 1 ? faceOf(bx - door.x, bz - door.z) : bed.face, clip: f < 1 ? { name: 'walk', loop: true } : { name: 'idle', loop: true }, visible: true, ...(f > INSIDE_AT ? { house: bed.house } : {}) }
}
/** How high (m) the sleeper's back rests above the bed's base: the bed model's top at the characters' scale. */
const bedTop = (bed: Bed): number => (MODEL_FOOTPRINTS[bed.model]?.size[1] ?? 0) * TUNING.characters.scale

// ---- saving ----

/** The key of the saved agents: the world seed, the number of people of every village and (when `villages` is given) a short hash of every village's spot kinds in order (a saved agent holds spot ids, so a changed layout, such as the two reserved mats of Q280, must drop the save); another key means another save: the villages settle afresh. */
/** Only the BASE roster counts (Q280: the people who came home have keys `v<vi>:r<site>`), so a homecoming never invalidates the save. */
export const agentsLayoutKey = (seed: number, people: readonly (readonly Villager[])[], villages?: readonly Village[]): string =>
  `${seed}|${people.map(l => l.filter(p => !p.key.includes(':r')).length).join(',')}${villages ? '|' + villages.map(v => hashString(v.spots.map(sp => sp.kind).join(',')).toString(36)).join(',') : ''}`
/** Format 1 (before the gardens) is dropped: its key is only cleared (mapStore.ts), the villages settle afresh. */
export const agentsStorageKeyV1 = (seed: number): string => `shifting-sands:agents:v1:seed${seed}`
export const agentsStorageKey = (seed: number): string => `shifting-sands:agents:v2:seed${seed}`

const r3 = (x: number): number => Math.round(x * 1000) / 1000
const r4 = (x: number): number => Math.round(x * 10000) / 10000

export function encodeAgents(w: WorldAgents, layoutKey: string): string {
  const gs = w.ghost
  return JSON.stringify({
    v: 2, key: layoutKey,
    villages: w.villages.map(s => s ? { vi: s.vi, lastT: r3(s.lastT), acc: r4(s.acc), garden: s.garden ? { g: s.garden.growth.map(r3), t: s.garden.tended.map(r3), goods: s.garden.goods, shipped: s.garden.shipped } : null, agents: s.agents.map(a => [GOALS.indexOf(a.goal), a.from, a.to, r3(a.along), r3(a.t), r3(a.dur), r4(a.tired), a.rng, a.carry ?? null]) } : null),
    ghost: { n: gs.n, active: gs.active, s: r3(gs.s), t: r3(gs.t), banished: gs.banished },
    ...(w.outcrops ? { outcrops: encodeOutcropSims(w.outcrops) } : {}),
    ...(w.forests ? { forests: encodeForestSims(w.forests) } : {}),
    ...(w.marinas ? { marinas: encodeMarinaSims(w.marinas) } : {}),
    ...(w.animals ? { animals: encodeAnimals(w.animals) } : {}),
    ...(w.pets ? { pets: encodePets(w.pets) } : {}),
  })
}

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/** The saved agents, or undefined for nothing / unreadable / another version / another layout / any value out of shape (the villages then settle afresh). */
export function decodeAgents(text: string | null, layoutKey: string): WorldAgents | undefined {
  if (!text) return undefined
  try {
    const d = JSON.parse(text) as { v?: unknown; key?: unknown; villages?: unknown; ghost?: unknown; outcrops?: unknown; forests?: unknown; marinas?: unknown; animals?: unknown; pets?: unknown }
    if (d.v !== 2 || d.key !== layoutKey || !Array.isArray(d.villages)) return undefined
    const gh = d.ghost as Record<string, unknown> | null
    if (!gh || !num(gh.n) || typeof gh.active !== 'boolean' || !num(gh.s) || !num(gh.t) || typeof gh.banished !== 'boolean' || gh.n < 0) return undefined
    const villages: (VillageSim | undefined)[] = []
    for (const e of d.villages as unknown[]) {
      if (e === null) { villages.push(undefined); continue }
      const o = e as { vi?: unknown; lastT?: unknown; acc?: unknown; agents?: unknown; garden?: unknown }
      if (!o || !num(o.vi) || !num(o.lastT) || !num(o.acc) || o.acc < 0 || !Array.isArray(o.agents)) return undefined
      let garden: GardenState | undefined
      if (o.garden !== null) {
        const q = o.garden as { g?: unknown; t?: unknown; goods?: unknown; shipped?: unknown } | undefined
        if (!q || !Array.isArray(q.g) || !Array.isArray(q.t) || q.g.length !== q.t.length || !num(q.goods) || !num(q.shipped) || q.goods < 0 || q.shipped < 0) return undefined
        if (!q.g.every(x => num(x) && x >= 0 && x <= 4) || !q.t.every(x => num(x) && x >= 0 && x <= 1)) return undefined
        garden = { growth: q.g as number[], tended: q.t as number[], goods: q.goods, shipped: q.shipped }
      }
      const agents: Agent[] = []
      for (const row of o.agents as unknown[]) {
        if (!Array.isArray(row) || row.length !== 9) return undefined
        const [gi, from, to, along, t, dur, tired, rng, carry] = row as unknown[]
        if (!num(gi) || !GOALS[gi] || !num(from) || !num(to) || !num(along) || !num(t) || !num(dur) || !num(tired) || !num(rng) || rng <= 0 || rng > 4294967295 || tired < 0 || tired > 1 || along < 0) return undefined
        if (carry !== null && typeof carry !== 'string') return undefined
        const a: Agent = { goal: GOALS[gi]!, from, to, along, t, dur, tired, rng }
        if (carry) a.carry = carry
        agents.push(a)
      }
      villages.push({ vi: o.vi, lastT: o.lastT, acc: o.acc, agents, ...(garden ? { garden } : {}) })
    }
    const outcrops = decodeOutcropSims(d.outcrops) // (a missing or unreadable part only resets the rock villages' people)
    const forests = decodeForestSims(d.forests) // (likewise: only the forests' people)
    const marinas = decodeMarinaSims(d.marinas) // (likewise: only the houseboat villages' people)
    const animals = d.animals === undefined ? undefined : decodeAnimals(d.animals) // (likewise: only the animals start afresh)
    const pets = d.pets === undefined ? undefined : decodePets(d.pets) // (likewise: only the house cats start afresh)
    return { v: 2, villages, ghost: { n: gh.n, active: gh.active, s: gh.s, t: gh.t, banished: gh.banished }, ...(outcrops ? { outcrops } : {}), ...(forests ? { forests } : {}), ...(marinas ? { marinas } : {}), ...(animals ? { animals } : {}), ...(pets ? { pets } : {}) }
  } catch {
    return undefined
  }
}
