// Simulated village agents (Q293): needs, goals, fixed ticks, catch-up, saving; and the old villager invariants (nobody inside a solid, no jumps, benches single-row, heights) carried over.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ROLE_GOALS, agentPose, agentsLayoutKey, decodeAgents, encodeAgents, newWorldAgents, nightOf, settleVillage, standById, stepVillage, type AgentCtx, type VillageSim } from '../src/sim/agents.ts'
import { CREW_CLIPS } from '../src/sim/crew.ts'
import { dayMoments } from '../src/sim/daylight.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { layoutVillage, type Village } from '../src/sim/village.ts'
import { inShipLane, walkBlockers } from '../src/sim/villagePaths.ts'
import { groundAt, villagersOf, type Villager } from '../src/sim/villagers.ts'

const L = TUNING.day.length
const CLIPS = [...CREW_CLIPS, 'walk', 'die']
/** A person out in the open (not inside a house, where she lies on a bed and is skipped by the walking checks): what the walking invariants are about. */
const out = (p: { visible: boolean; house?: number }): boolean => p.visible && p.house === undefined
const DAY = 3
const noon = (d = DAY): number => d * L + dayMoments().noon
const midnight = (d = DAY): number => d * L + dayMoments().midnight

interface World { seed: number; v: Village; people: Villager[]; ctx: AgentCtx }
const world = (seed: number): World => {
  const v = layoutVillage(seed), people = villagersOf(seed, 0, v)
  return { seed, v, people, ctx: { seed, v, people, night: nightOf, alarm: false, berthed: false } }
}
const fresh = (w: World, t: number): VillageSim => settleVillage(w.seed, 0, w.v, w.people, t, nightOf)
/** Steps `s` from its clock to `t1` in frames of `dt` s, calling `each` after every frame. */
function run(s: VillageSim, w: World, t1: number, dt: number, each?: (t: number) => void, ctx: AgentCtx = w.ctx): void {
  const n = Math.round((t1 - s.lastT) / dt)
  let t = s.lastT
  for (let i = 0; i < n; i++) { t += dt; stepVillage(s, ctx, t); each?.(t) }
}
const poses = (s: VillageSim, w: World, t: number) => s.agents.map((a, i) => agentPose(a, w.people[i]!, w.v, t))
const asleep = (s: VillageSim): number => s.agents.filter(a => a.goal === 'sleep' && a.from === a.to).length

describe('agents: needs', () => {
  it('has everybody asleep after a long dark stretch, and nobody asleep once it is light and they are rested', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = world(seed), s = fresh(w, noon())
      expect(asleep(s)).toBe(0)
      run(s, w, midnight() + 40, 0.25)
      expect(asleep(s), `seed ${seed} at midnight`).toBe(w.people.length)
      run(s, w, noon(DAY + 1), 0.25)
      expect(asleep(s), `seed ${seed} at noon`).toBe(0)
    }
  })
  it('settles asleep at home when it is dark, and awake and doing something when it is light', () => {
    const w = world(2)
    const dark = fresh(w, midnight()), light = fresh(w, noon())
    expect(asleep(dark)).toBe(w.people.length)
    for (const q of poses(dark, w, midnight())) expect(q.lying).toBe(true) // in bed (inside a house or on a mat), never invisible by the clock
    expect(asleep(light)).toBe(0)
    for (const q of poses(light, w, noon())) { expect(q.visible).toBe(true); expect(q.lying).toBeFalsy() }
    dark.agents.forEach((a, i) => expect(standById(w.v, a.to)!.kind).toBe(w.v.beds[w.people[i]!.bed]!.house >= 0 ? 'door' : 'mat'))
  })
  it('does not put everybody to bed at the same moment (bedtimes spread over the dusk)', () => {
    const w = world(3), s = fresh(w, noon()), counts = new Set<number>()
    run(s, w, midnight(), 1, () => counts.add(asleep(s)))
    expect(counts.size).toBeGreaterThan(2) // 0, a few, more, ... all
  })
  it('only ever uses goals and clips that exist', () => {
    const w = world(2), s = fresh(w, noon())
    const goals = new Set(Object.values(ROLE_GOALS).flat().map(c => c.goal))
    run(s, w, noon(DAY + 1), 1, t => {
      for (const a of s.agents) expect([...goals, 'sleep', 'wait', 'harvest', 'carry', 'load']).toContain(a.goal)
      for (const q of poses(s, w, t)) { expect(CLIPS).toContain(q.clip.name); expect(Number.isFinite(q.x + q.y + q.z + q.rotY)).toBe(true) }
    })
  })
})

describe('agents: stepping', () => {
  it('is deterministic: the same states from a fresh layout', () => {
    const w1 = world(4), w2 = world(4), a = fresh(w1, noon()), b = fresh(w2, noon())
    expect(a).toEqual(b)
    run(a, w1, noon() + 120, 0.25); run(b, w2, noon() + 120, 0.25)
    expect(a).toEqual(b)
  })
  it('does not depend on the frame rate: 600 frames of 1/60 s equal 300 frames of 1/30 s', () => {
    for (const seed of [1, 5]) {
      const w = world(seed), a = fresh(w, noon()), b = fresh(w, noon())
      run(a, w, noon() + 10, 1 / 60); run(b, w, noon() + 10, 1 / 30)
      expect(a.agents).toEqual(b.agents)
      expect(a.acc).toBeCloseTo(b.acc, 6)
    }
  })
  it('settles afresh over a gap above catchUpMax, and steps through a smaller one exactly as live stepping does', () => {
    const w = world(2), cap = TUNING.agents.catchUpMax
    const a = fresh(w, noon()); stepVillage(a, w.ctx, noon() + cap + 10)
    expect(a.agents).toEqual(fresh(w, noon() + cap + 10).agents)
    expect(a.lastT).toBe(noon() + cap + 10)
    const b = fresh(w, noon()), c = fresh(w, noon())
    stepVillage(b, w.ctx, noon() + 100)
    run(c, w, noon() + 100, 0.25)
    expect(b.agents).toEqual(c.agents)
  })
  it('runs no ticks while the clock does not move (frozen time)', () => {
    const w = world(2), s = fresh(w, noon())
    run(s, w, noon() + 30, 0.1)
    const copy = structuredClone(s)
    for (let i = 0; i < 50; i++) stepVillage(s, w.ctx, s.lastT)
    expect(s).toEqual(copy)
  })
  it('does not rewind when the clock is scrubbed back: the agents stay, the clock follows, and time then runs on from there', () => {
    const w = world(2), s = fresh(w, noon())
    run(s, w, noon() + 60, 0.25)
    const agents = structuredClone(s.agents)
    stepVillage(s, w.ctx, noon() + 20)
    expect(s.agents).toEqual(agents)
    expect(s.lastT).toBe(noon() + 20)
    const ref = structuredClone(s)
    stepVillage(s, w.ctx, noon() + 30); stepVillage(ref, w.ctx, noon() + 30)
    expect(s.agents).toEqual(ref.agents)
    expect(s.agents).not.toEqual(agents)
  })
  it('re-settles a state of another size than the people', () => {
    const w = world(2), s = fresh(w, noon())
    s.agents.pop()
    stepVillage(s, w.ctx, noon() + 1)
    expect(s.agents.length).toBe(w.people.length)
  })
  it('an alarm wakes everybody and sends them to the gate; when it ends they go on with their day', () => {
    const w = world(2), s = fresh(w, midnight())
    expect(asleep(s)).toBe(w.people.length)
    const alarm = { ...w.ctx, alarm: true }
    run(s, w, midnight() + 150, 0.25, undefined, alarm)
    expect(asleep(s)).toBe(0)
    for (const a of s.agents) { expect(a.goal).toBe('wait'); expect(a.from).toBe(a.to) }
    const gate = w.v.spots.find(sp => sp.kind === 'gate')!
    const near = s.agents.filter(a => { const st = standById(w.v, a.to)!; return Math.hypot(st.x - gate.x, st.z - gate.z) < 6 })
    expect(near.length).toBeGreaterThan(w.people.length / 2)
    run(s, w, midnight() + 300, 0.25)
    expect(s.agents.every(a => a.dur < 1e5)).toBe(true)
  })
  it('keeps the plan\'s role goals sane: every role has goals with positive weights and ordered durations', () => {
    for (const list of Object.values(ROLE_GOALS)) { expect(list.length).toBeGreaterThan(0); for (const c of list) { expect(c.w).toBeGreaterThan(0); expect(c.dur[0]).toBeLessThan(c.dur[1]) } }
  })
})

describe('agents: saving', () => {
  const make = (): { wa: ReturnType<typeof newWorldAgents>; key: string } => {
    const w = world(3), s = fresh(w, noon())
    run(s, w, noon() + 77, 0.25)
    const wa = newWorldAgents(2)
    wa.villages[0] = s
    wa.ghost = { n: 3, active: true, s: 12.5, t: 4.25, banished: false }
    return { wa, key: agentsLayoutKey(3, [w.people]) }
  }
  it('round-trips (exactly, once rounded) and carries the ghost', () => {
    const { wa, key } = make(), text = encodeAgents(wa, key), back = decodeAgents(text, key)!
    expect(back).toBeDefined()
    expect(encodeAgents(back, key)).toBe(text)
    expect(back.villages[1]).toBeUndefined()
    expect(back.ghost).toEqual(wa.ghost)
    expect(back.villages[0]!.agents.length).toBe(wa.villages[0]!.agents.length)
    expect(back.villages[0]!.agents[0]!.rng).toBe(wa.villages[0]!.agents[0]!.rng)
  })
  it('refuses another version, another layout, garbage and nothing', () => {
    const { wa, key } = make(), text = encodeAgents(wa, key)
    expect(decodeAgents(text.replace('"v":2', '"v":1'), key)).toBeUndefined() // (format 1, before the gardens: the villages settle afresh)
    expect(decodeAgents(text, key + 'x')).toBeUndefined()
    expect(decodeAgents('{"v":2', key)).toBeUndefined()
    expect(decodeAgents(null, key)).toBeUndefined()
    expect(decodeAgents(text.replace(/"banished":false/, '"banished":3'), key)).toBeUndefined()
    expect(decodeAgents(text.replace(/"agents":\[\[\d+,/, '"agents":[[99,'), key)).toBeUndefined()
  })
  it('survives a stale save: a state with stand ids this layout does not have goes back home instead of crashing', () => {
    const w = world(2), s = fresh(w, noon())
    s.agents[0]!.to = 99999
    expect(() => run(s, w, noon() + 5, 0.25)).not.toThrow()
    expect(standById(w.v, s.agents[0]!.to)).toBeDefined()
  })
})

describe('homecoming (Q280)', () => {
  const home = [{ id: 4, model: 'character-a' }, { id: 5, model: 'character-b' }]
  it('the layout key counts only the base roster: a homecoming never invalidates the save', () => {
    const v = layoutVillage(3), base = villagersOf(3, 1, v), more = villagersOf(3, 1, v, home)
    expect(more.length).toBe(base.length + 2)
    expect(more.slice(0, base.length)).toEqual(base)
    expect(agentsLayoutKey(3, [more])).toBe(agentsLayoutKey(3, [base]))
    expect(more.slice(base.length).map(p => p.key)).toEqual(['v1:r4', 'v1:r5'])
    expect(agentsLayoutKey(3, [more], [v])).toBe(agentsLayoutKey(3, [base], [v])) // with the spots part too
  })
  it('a changed spot layout changes the key, and a save made under the old one is dropped', () => {
    const v = layoutVillage(3), base = villagersOf(3, 1, v), v2 = { ...v, spots: v.spots.slice(0, -1) }
    const k1 = agentsLayoutKey(3, [base], [v]), k2 = agentsLayoutKey(3, [base], [v2])
    expect(k2).not.toBe(k1)
    const wa = newWorldAgents(2)
    wa.villages[1] = settleVillage(3, 1, v, base, noon(), nightOf)
    const text = encodeAgents(wa, k1)
    expect(decodeAgents(text, k1)).toBeDefined()
    expect(decodeAgents(text, k2)).toBeUndefined()
  })
  it('a newcomer is appended at the pier without disturbing the others, then goes about the day', () => {
    const v = layoutVillage(3), base = villagersOf(3, 1, v), one = villagersOf(3, 1, v, [home[0]!])
    const ctx0: AgentCtx = { seed: 3, v, people: base, night: nightOf, alarm: false, berthed: false }
    const s = settleVillage(3, 1, v, base, noon(), nightOf)
    stepVillage(s, ctx0, noon() + 20)
    const before = JSON.stringify(s.agents)
    const t = s.lastT, ctx1 = { ...ctx0, people: one }
    stepVillage(s, ctx1, t) // no time passes: only the join
    expect(s.agents.length).toBe(base.length + 1)
    expect(JSON.stringify(s.agents.slice(0, base.length))).toBe(before)
    const a = s.agents[base.length]!, pier = standById(v, a.to)!
    expect(a.from).toBe(a.to)
    expect(pier.kind).toBe('pierEnd')
    expect(a.goal).toBe('idle')
    run({ ...s } as VillageSim, { seed: 3, v, people: one, ctx: ctx1 }, t + 120, 0.25, undefined, ctx1)
    expect(s.agents.length).toBe(base.length + 1)
    expect(s.agents[base.length]!.goal).not.toBe('idle')
  })
  it('a save with homecomers round-trips and decodes against the base layout key; a shorter people list settles afresh', () => {
    const v = layoutVillage(3), base = villagersOf(3, 1, v), two = villagersOf(3, 1, v, home)
    const s = settleVillage(3, 1, v, two, noon(), nightOf)
    const key = agentsLayoutKey(3, [two]), wa = newWorldAgents(2)
    wa.villages[1] = s
    const text = encodeAgents(wa, key), back = decodeAgents(text, agentsLayoutKey(3, [base]))!
    expect(back).toBeDefined()
    expect(back.villages[1]!.agents.length).toBe(base.length + 2)
    expect(encodeAgents(back, key)).toBe(text)
    stepVillage(back.villages[1]!, { seed: 3, v, people: base, night: nightOf, alarm: false, berthed: false }, noon() + 5) // rescue save cleared: fewer people
    expect(back.villages[1]!.agents.length).toBe(base.length)
  })
})

describe('agents: no clock', () => {
  it('the sim modules never read the clock\'s hours (Q293: the world is not clock-driven)', () => {
    for (const f of ['agents.ts', 'villagers.ts', 'ghost.ts']) {
      const text = readFileSync(new URL(`../src/sim/${f}`, import.meta.url), 'utf8')
      expect(text, f).not.toMatch(/clockHours|todOfHour|dayIndexOf|SCHEDULES/)
    }
  })
})

describe('agents: the villager invariants (carried over from the clock-driven villagers)', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6]
  /** Every pose of every agent of seeds 1-6 over two days from noon, sampled every 0.5 s. */
  function sweep(each: (w: World, s: VillageSim, t: number, q: ReturnType<typeof poses>) => void): void {
    for (const seed of SEEDS) {
      const w = world(seed), s = fresh(w, noon())
      run(s, w, noon() + 2 * L, 0.5, t => each(w, s, t, poses(s, w, t)))
    }
  }
  it('never stands inside a solid thing (r + 0.2), walking or not, and nobody is in the ship lane', () => {
    const blockers = new Map<number, ReturnType<typeof walkBlockers>>()
    const bad: string[] = []
    sweep((w, _s, _t, q) => {
      const b = blockers.get(w.seed) ?? (blockers.set(w.seed, walkBlockers(w.v)), blockers.get(w.seed)!)
      for (const p of q) if (out(p)) {
        if (inShipLane(w.v, p.x, p.z)) bad.push(`${w.seed} ${p.key} in the ship lane`)
        for (const c of b) if (Math.hypot(p.x - c.x, p.z - c.z) < c.r + 0.2 - 1e-6) bad.push(`${w.seed} ${p.key} ${p.clip.name} inside ${c.kind} r${c.r}`)
      }
    })
    expect(bad.slice(0, 5)).toEqual([])
  })
  it('never jumps: no visible person moves more than walking pace per 0.5 s step', () => {
    const top = TUNING.villagers.walkSpeed * 0.5 + 0.05
    const last = new Map<string, { x: number; z: number }>()
    let steps = 0
    sweep((w, _s, _t, q) => {
      for (const p of q) {
        const k = `${w.seed}:${p.key}`, prev = last.get(k)
        if (out(p)) { if (prev) { steps++; expect(Math.hypot(p.x - prev.x, p.z - prev.z), k).toBeLessThanOrEqual(top) } last.set(k, p) } else last.delete(k)
      }
    })
    expect(steps).toBeGreaterThan(1000)
  })
  it('keeps people apart: no two standing or sitting villagers closer than 0.4 m', () => {
    sweep((_w, _s, _t, q) => {
      const still = q.filter(p => out(p) && !p.lying && p.clip.name !== 'walk')
      for (let i = 0; i < still.length; i++) for (let j = i + 1; j < still.length; j++) expect(Math.hypot(still[i]!.x - still[j]!.x, still[i]!.z - still[j]!.z), `${_w.seed} ${still[i]!.key} ${still[j]!.key} t${_t}`).toBeGreaterThanOrEqual(0.4)
    })
  })
  it('benches are single-row: a sitter is on a log (within 0.7 m of its middle, raised 0.45 m), at most 3 per log, and nobody sits without a seat', () => {
    let sitting = 0
    const logsOf = new Map<number, { x: number; z: number }[]>()
    sweep((w, _s, _t, q) => {
      const logs = logsOf.get(w.seed) ?? (logsOf.set(w.seed, w.v.spots.filter(sp => sp.kind === 'bench').map(sp => ({ x: sp.x + 0.75 * Math.sin(sp.face), z: sp.z + 0.75 * Math.cos(sp.face) }))), logsOf.get(w.seed)!)
      const perLog = new Map<number, number>()
      for (const p of q) {
        if (!out(p) || p.clip.name !== 'sit') continue
        sitting++
        const near = logs.map((g, j) => ({ j, d: Math.hypot(p.x - g.x, p.z - g.z) })).sort((a, b) => a.d - b.d)[0]!
        expect(near.d, `seed ${w.seed} sitter ${p.key} is not on a log`).toBeLessThanOrEqual(0.7 + 1e-6)
        expect(p.y - groundAt(w.v, p.x, p.z)).toBeGreaterThan(0.4)
        expect(p.y - groundAt(w.v, p.x, p.z)).toBeLessThan(0.5)
        perLog.set(near.j, (perLog.get(near.j) ?? 0) + 1)
      }
      for (const [, n] of perLog) expect(n).toBeLessThanOrEqual(3)
    })
    expect(sitting).toBeGreaterThan(0)
  })
  it('follows the ground: the floor, the pier top over the pier, a deck on a deck; never half way up a platform when standing', () => {
    let checked = 0, bad = 0, onPier = 0
    sweep((w, _s, _t, q) => {
      const pad = w.v.spots.find(sp => sp.kind === 'plaza')!.y + 0.02, top = w.v.spots.find(sp => sp.kind === 'pierEnd')!.y
      const levels = [pad, top, ...w.v.decks.map(d => d.y)]
      for (const p of q) {
        if (!out(p) || p.lying) continue
        expect(p.y).toBeGreaterThanOrEqual(pad - 1e-9)
        if (p.clip.name === 'walk' || p.clip.name === 'sit') continue
        checked++
        if (Math.abs(p.y - top) < 0.005) onPier++
        if (!levels.some(l => Math.abs(p.y - l) < 0.005)) bad++
      }
    })
    expect(checked).toBeGreaterThan(1000)
    expect(bad).toBe(0)
    expect(onPier).toBeGreaterThan(0) // somebody does stand on the pier (the fisher, the docker)
  })
  it('walks smoothly between ticks: the pose with a lead of the remaining tick is on the path and ahead of the pose without', () => {
    const w = world(2), s = fresh(w, noon())
    let moved = 0
    run(s, w, noon() + 120, 0.1, t => {
      s.agents.forEach((a, i) => {
        const p0 = agentPose(a, w.people[i]!, w.v, t), p1 = agentPose(a, w.people[i]!, w.v, t, s.acc)
        if (p0.clip.name === 'walk' && p1.clip.name === 'walk') { moved += Math.hypot(p1.x - p0.x, p1.z - p0.z); expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeLessThanOrEqual(TUNING.villagers.walkSpeed * TUNING.agents.tick + 1e-6) }
      })
    })
    expect(moved).toBeGreaterThan(0)
  })
})

describe('beds (Q291)', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1)
  it('every house has two beds standing inside its footprint at deck height, and no roof is ever hidden (every house has its roof placement)', () => {
    for (const seed of seeds) {
      const v = layoutVillage(seed)
      const roofs = v.placements.filter(p => p.model === 'structure-roof') // house order
      expect(roofs.length, `seed ${seed}`).toBe(v.houses)
      const inHouse = v.beds.filter(b => b.house >= 0)
      expect(inHouse.length).toBe(2 * v.houses)
      for (const b of inHouse) {
        const r = roofs[b.house]!, dx = b.x - r.x, dz = b.z - r.z, c = Math.cos(r.yaw), s = Math.sin(r.yaw)
        const mx = dx * c - dz * s, mz = dx * s + dz * c // in the house's own axes (+X is (cos, -sin), +Z is (sin, cos))
        expect(Math.abs(mx) + 0.335, `seed ${seed} bed ${b.id}`).toBeLessThanOrEqual(1.25) // the bed is 0.67 m wide, 1.5 m long, the house 2.5 m square
        expect(Math.abs(mz) + 0.75).toBeLessThanOrEqual(1.25)
        const deck = v.decks.find(d => Math.hypot(d.x - r.x, d.z - r.z) < 0.5)!
        expect(b.y).toBeCloseTo(deck.y, 6)
      }
    }
  })
  it('everybody has a bed or mat of their own (the houses take two each, the docker and the fisher the mats) and the door of a house bed is that person\'s home', () => {
    for (const seed of seeds) {
      const v = layoutVillage(seed), people = villagersOf(seed, 0, v)
      const beds = people.map(p => p.bed)
      expect(new Set(beds).size, `seed ${seed}`).toBe(people.length)
      expect(beds.every(b => b >= 0 && b < v.beds.length)).toBe(true)
      for (const p of people) {
        const b = v.beds[p.bed]!
        if (b.house >= 0) expect(v.spots[p.home]!.house).toBe(b.house)
        else expect(p.role === 'docker' || p.role === 'fisher').toBe(true)
      }
    }
  })
  it('the floor mats are clear of every collider, log bench and deck, off the walkway column, and inside the pad', () => {
    let mats = 0
    for (const seed of seeds) {
      const v = layoutVillage(seed)
      for (const m of v.beds.filter(b => b.house < 0)) {
        mats++
        for (const c of v.colliders) expect(Math.hypot(m.x - c.x, m.z - c.z), `seed ${seed} mat ${m.id} vs ${c.kind}`).toBeGreaterThanOrEqual(c.r + 0.8)
        for (const sp of v.spots.filter(s => s.kind === 'bench')) expect(Math.hypot(m.x - (sp.x + 0.75 * Math.sin(sp.face)), m.z - (sp.z + 0.75 * Math.cos(sp.face)))).toBeGreaterThanOrEqual(0.9 + 0.8)
        expect(m.spot).toBeDefined()
        expect(v.spots[m.spot!]!.kind).toBe('mat')
        expect(Math.hypot(m.x - v.cx, m.z - v.cz)).toBeLessThan(TUNING.village.padRadius)
      }
    }
    expect(mats).toBeGreaterThan(seeds.length) // about two per village
  })
  it('after a dark stretch every sleeper lies on their bed with the die clip held, in the house or on the mat', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = world(seed), s = fresh(w, noon())
      run(s, w, midnight() + 40, 0.25)
      expect(asleep(s)).toBe(w.people.length)
      for (const [i, q] of poses(s, w, midnight() + 40).entries()) {
        const b = w.v.beds[w.people[i]!.bed]!
        expect(q.lying).toBe(true)
        expect(q.clip).toEqual({ name: 'die', loop: false })
        expect(q.house).toBe(b.house >= 0 ? b.house : undefined)
        expect(Math.hypot(q.x - b.x, q.z - b.z)).toBeLessThan(0.01)
        expect(q.y).toBeGreaterThan(b.y)
      }
    }
  })
  it('a sleeper walks in from the door to the bed over enterSeconds, hidden from the first step inside', () => {
    const w = world(2), s = fresh(w, noon())
    const i = w.people.findIndex(p => w.v.beds[p.bed]!.house >= 0)
    let t = noon(), entered = false
    for (let n = 0; n < 4000 && !entered; n++) {
      t += 0.25; stepVillage(s, w.ctx, t)
      const a = s.agents[i]!
      if (a.goal === 'sleep' && a.from === a.to && a.t < TUNING.beds.enterSeconds) entered = true
    }
    // (the state itself is what the loop looked for: the person lies down only after enterSeconds)
    expect(entered).toBe(true)
    const a = s.agents[i]!, p = w.people[i]!, b = w.v.beds[p.bed]!
    const door = standById(w.v, a.to)!
    const q0 = agentPose({ ...a, t: 0 }, p, w.v, t), q1 = agentPose({ ...a, t: TUNING.beds.enterSeconds / 2 }, p, w.v, t), q2 = agentPose({ ...a, t: TUNING.beds.enterSeconds }, p, w.v, t)
    expect([q0.x, q0.z]).toEqual([door.x, door.z])
    expect(q0.house).toBeUndefined() // at the door: still outside
    expect(q1.clip.name).toBe('walk'); expect(q1.house).toBe(b.house)
    expect(q1.lying).toBeUndefined()
    expect(q2.lying).toBe(true)
    expect(Math.hypot(q1.x - (door.x + b.x) / 2, q1.z - (door.z + b.z) / 2)).toBeLessThan(0.01)
  })
  it('settling in the dark puts everybody straight in bed', () => {
    const w = world(5), s = fresh(w, midnight())
    for (const q of poses(s, w, midnight())) expect(q.lying).toBe(true)
  })
  it('a save with everybody asleep round-trips (sleepers keep their goal)', () => {
    const w = world(2), s = fresh(w, midnight())
    const wa = newWorldAgents(1)
    wa.villages[0] = s
    const key = agentsLayoutKey(w.seed, [w.people])
    const back = decodeAgents(encodeAgents(wa, key), key)!
    expect(back.villages[0]!.agents.map(a => a.goal)).toEqual(s.agents.map(a => a.goal))
  })
})

describe('a hired villager leaves the village (Q657 S3)', () => {
  it('splicing agent i out with the person: the others keep their agent (the same walks), no fresh settle', () => {
    const w = world(4), s = fresh(w, noon()), n = s.agents.length, i = 2
    const before = s.agents.map((a) => ({ goal: a.goal, to: a.to, from: a.from }))
    const people = w.people.filter((_, k) => k !== i)
    s.agents.splice(i, 1)
    stepVillage(s, { ...w.ctx, people }, s.lastT + 0.05) // (less than a tick: nobody moves)
    expect(s.agents.length).toBe(n - 1)
    const want = before.filter((_, k) => k !== i)
    s.agents.forEach((a, k) => expect({ goal: a.goal, to: a.to, from: a.from }, `agent ${k}`).toEqual(want[k]))
    run(s, w, noon() + 20, 0.25, undefined, { ...w.ctx, people })
    expect(s.agents.length).toBe(n - 1)
  })
  it('a let-go (agents emptied, the roster back to full) settles the village afresh; a save with the list emptied does too', () => {
    const w = world(4), s = fresh(w, noon()), n = s.agents.length
    s.agents = []
    stepVillage(s, w.ctx, s.lastT + 0.05)
    expect(s.agents.length).toBe(n)
  })
})
