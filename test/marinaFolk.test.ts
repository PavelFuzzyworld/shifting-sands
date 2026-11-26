// The people of the houseboat villages (Q238 slice 3): one per houseboat (the keeper first, fishers among the others), simulated agents (not a function of the clock) that stroll the planks, idle, sit and fish by day,
// walk home to their own door when it is dark and tired and are inside (not drawn) until it is light and they are rested; deterministic, independent of the frame rate, still while time is frozen, and saved with the agents
// (an optional part: older saves still decode). Every place they can stand or walk is on the quay's, the walkway's or a gangplank's planks.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { decodeAgents, encodeAgents, newWorldAgents } from '../src/sim/agents.ts'
import { CIVILIANS } from '../src/sim/crew.ts'
import { decodeMarinaSims, encodeMarinaSims, ENTER_S, folkOf, marinaFolkCtxOf, marinaFolkCtxs, marinaPose, settleMarina, stepMarina, walkGraphOf, type MarinaFolkCtx, type MarinaSim } from '../src/sim/marinaFolk.ts'
import { getMarinas, marinaVi, resetMarinaCache, STEP, toWorld, withoutMarinas } from '../src/sim/marinas.ts'
import { marinaKeeper } from '../src/sim/speakers.ts'
import { heightAtRest } from '../src/sim/terrain.ts'
import { SCENES, sceneByName } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'

const SEEDS = [1, 5, 6, 7, 8, 14]
const T0 = 1000
const DAY = (): number => 0
const NIGHT = (): number => 1
let all: { seed: number; ctx: MarinaFolkCtx }[] = []
beforeAll(() => { all = SEEDS.flatMap((seed) => marinaFolkCtxs(seed).map((ctx) => ({ seed, ctx }))) }, 120_000)
afterEach(() => { TUNING.marinas.count = 2; resetMarinaCache() })

const run = (s: MarinaSim, ctx: MarinaFolkCtx, t1: number, dt: number, night: (t: number) => number, each?: (t: number) => void): void => {
  let t = s.lastT
  const n = Math.round((t1 - t) / dt)
  for (let i = 0; i < n; i++) { t += dt; stepMarina(s, ctx, t, night); each?.(t) }
}
/** The local (u, v) of a world point in the marina's frame. */
const local = (ctx: MarinaFolkCtx, x: number, z: number): [number, number] => {
  const m = ctx.m, c = Math.cos(m.yaw), s = Math.sin(m.yaw), dx = x - m.x, dz = z - m.z
  return [dx * c + dz * s, -dx * s + dz * c]
}
/** Is the local point on the quay's, the walkway's or a gangplank's planks (their full extents: the people keep well inside them)? */
const onPlanks = (ctx: MarinaFolkCtx, u: number, v: number): boolean => {
  const m = ctx.m, e = 1e-6
  if (u >= -1.25 - e && u <= 1.25 + e && Math.abs(v) <= 6.25) return true
  if (u >= 1.25 - e && u <= m.uEnd + e && Math.abs(v) <= 1.25 + e) return true
  return m.houses.some((h) => { const gu = Math.max(STEP, Math.round(h.u / STEP) * STEP); return Math.abs(u - gu) <= 0.95 && v * h.side >= 1.25 - e && v * h.side <= 3.75 + e })
}

describe('marina folk: who lives there', () => {
  it('one person per houseboat (big 6-10, small 2-5), the keeper first, unique keys, at most the characters cap, the same every time', () => {
    expect(all.length).toBeGreaterThanOrEqual(SEEDS.length) // (two on most worlds)
    for (const { seed, ctx } of all) {
      const m = ctx.m, n = m.houses.length
      expect(ctx.people.length, `seed ${seed} ${m.name}`).toBe(n)
      expect(ctx.people.length).toBeLessThanOrEqual(TUNING.characters.maxAlive)
      expect(new Set(ctx.people.map((p) => p.key)).size).toBe(n)
      ctx.people.forEach((p, i) => { expect(p.house).toBe(i); expect(CIVILIANS.includes(p.model)).toBe(true) })
      const k = marinaKeeper(seed, marinaVi(m.index))
      expect(ctx.people[0]).toMatchObject({ role: 'keeper', key: k.key, model: k.model }) // (the menu's keeper is the person on the quay)
      expect(ctx.people.filter((p) => p.role === 'fisher').length).toBe(n >= 6 ? 2 : n >= 3 ? 1 : 0)
      expect(ctx.people.filter((p) => p.role === 'keeper').length).toBe(1)
      expect(folkOf(m)).toEqual(ctx.people)
    }
  })
  it('nothing for a world without houseboat villages', () => {
    expect(withoutMarinas(() => marinaFolkCtxs(1))).toEqual([])
    TUNING.marinas.count = 0; resetMarinaCache()
    expect(marinaFolkCtxs(1)).toEqual([])
  })
})

describe('marina folk: the walk graph', () => {
  it('is the planks: every node and every point of a walk between any two nodes lies on the quay, the walkway or a gangplank, at the deck height (never in the sand)', () => {
    for (const { seed, ctx } of all) {
      const g = walkGraphOf(ctx.m), m = ctx.m
      expect(g.doors.length).toBe(m.houses.length)
      expect(g.doors.every((d) => d > 0 && d < g.nodes.length && g.nodes[d]!.kind === 'door'), `seed ${seed}: every door is reached`).toBe(true)
      expect(new Set(g.nodes.map((nd) => nd.kind))).toEqual(new Set(['post', 'fishing', 'quay', 'end', 'walk', 'door'])) // (every kind of place a goal asks for)
      let lo = Infinity, hi = -Infinity // the sand under the footprint: a deck stands 0.3 m above the lowest ground of its own platform
      for (let u = -2; u <= m.uEnd + 2; u += 1.25) for (let v = -6.5; v <= 6.5; v += 1.25) { const [x, z] = toWorld(m, u, v), h = heightAtRest(seed, x, z); lo = Math.min(lo, h); hi = Math.max(hi, h) }
      const a = { goal: 'stroll' as const, from: 0, to: 0, along: 0, t: 0, dur: 1, tired: 0, rng: 1 }
      for (const nd of g.nodes) {
        const [u, v] = local(ctx, nd.x, nd.z)
        expect(onPlanks(ctx, u, v), `seed ${seed} node ${nd.id} ${nd.kind}`).toBe(true)
        expect(nd.y).toBeGreaterThanOrEqual(lo + 0.3 - 1e-6); expect(nd.y).toBeLessThanOrEqual(hi + 0.3 + 1e-6)
      }
      for (let from = 0; from < g.nodes.length; from++) for (let to = 0; to < g.nodes.length; to++) {
        if (from === to) continue
        a.from = from; a.to = to
        for (let along = 0; along < 40; along += 0.5) {
          a.along = along
          const q = marinaPose({ ...a, goal: 'stroll' }, ctx.people[0]!, ctx, 0, 0), [u, v] = local(ctx, q.x, q.z)
          expect(onPlanks(ctx, u, v), `seed ${seed} walk ${from}->${to} at ${along} m`).toBe(true)
          expect(q.y).toBeGreaterThanOrEqual(lo + 0.3 - 1e-6); expect(q.y).toBeLessThanOrEqual(hi + 0.3 + 1e-6)
          expect(q.visible).toBe(true)
        }
      }
    }
  })
  it('a door is on its own gangplank, facing its houseboat', () => {
    for (const { ctx } of all) {
      const g = walkGraphOf(ctx.m)
      ctx.m.houses.forEach((h, i) => {
        const d = g.nodes[g.doors[i]!]!
        expect(d.kind).toBe('door')
        expect(Math.sign(d.v)).toBe(h.side)
        expect(Math.abs(d.v)).toBeLessThan(3.0) // (the hull's side stands 3.0 m from the walkway's middle)
        expect(d.fv * h.side).toBe(1)
      })
    }
  })
})

describe('marina folk: the agents', () => {
  it('settling is deterministic and different per village; by day everybody stands on a node, drawn', () => {
    const { ctx } = all[0]!, a = settleMarina(ctx, T0, DAY), b = settleMarina(ctx, T0, DAY)
    expect(a).toEqual(b)
    expect(a.agents.every((g) => g.goal !== 'sleep')).toBe(true)
    a.agents.forEach((g, i) => { const q = marinaPose(g, ctx.people[i]!, ctx, T0); expect(q.visible).toBe(true); expect(q.clip.loop).toBe(true) })
    const other = all.find((x) => x.ctx.m !== ctx.m && x.ctx.people.length === ctx.people.length)
    if (other) expect(settleMarina(other.ctx, T0, DAY).agents.map((g) => g.rng)).not.toEqual(a.agents.map((g) => g.rng))
  })
  it('by day they walk, idle, sit and fish; the keeper keeps her post and a fisher fishes at the water\'s edge', () => {
    const { ctx } = all.find((x) => x.ctx.m.size === 'big')!, s = settleMarina(ctx, T0, DAY), seen = new Set<string>(), walked = new Set<number>()
    const keeper = ctx.people.findIndex((p) => p.role === 'keeper'), fisher = ctx.people.findIndex((p) => p.role === 'fisher')
    let atPost = 0, fishing = 0
    run(s, ctx, T0 + 4000, 0.25, DAY, () => s.agents.forEach((a, i) => {
      seen.add(a.goal)
      if (a.from !== a.to) walked.add(i)
      if (a.from === a.to && i === keeper && ctx.graph.nodes[a.to]!.kind === 'post') atPost++
      if (a.from === a.to && i === fisher && a.goal === 'fish') { fishing++; expect(ctx.graph.nodes[a.to]!.kind).toBe('fishing') }
    }))
    for (const g of ['idle', 'stroll', 'sit', 'fish']) expect(seen.has(g), g).toBe(true)
    expect(seen.has('sleep')).toBe(false) // (it never gets dark)
    expect(walked.size).toBeGreaterThan(ctx.people.length / 2)
    expect(atPost).toBeGreaterThan(0); expect(fishing).toBeGreaterThan(0)
  })
  it('they are agents, not a function of the clock: dark settles them asleep inside, light settles them about, and the same state at two clocks is the same pose', () => {
    const { ctx } = all[0]!, dark = settleMarina(ctx, T0, NIGHT)
    expect(dark.agents.every((a) => a.goal === 'sleep' && a.from === a.to && a.from === ctx.graph.doors[ctx.people[dark.agents.indexOf(a)]!.house])).toBe(true)
    dark.agents.forEach((a, i) => expect(marinaPose(a, ctx.people[i]!, ctx, T0).visible).toBe(false))
    const day = settleMarina(ctx, T0, DAY)
    day.agents.forEach((a, i) => expect(marinaPose(a, ctx.people[i]!, ctx, T0)).toEqual(marinaPose(a, ctx.people[i]!, ctx, T0)))
  })
  it('dusk sends everybody home to their own door and inside; dawn brings them out again, rested, about their day', () => {
    for (const { ctx } of all.filter((_, i) => i % 3 === 0)) {
      const s = settleMarina(ctx, T0, DAY)
      run(s, ctx, T0 + 100, 0.25, DAY)
      let t = s.lastT
      const dusk = (): number => 1
      let wentIn = 0
      run(s, ctx, t + 700, 0.25, dusk, () => { wentIn = s.agents.filter((a) => a.goal === 'sleep' && a.from === a.to).length })
      expect(wentIn, `${ctx.m.name}: everybody asleep after 700 s of night`).toBe(ctx.people.length)
      s.agents.forEach((a, i) => {
        expect(a.to).toBe(ctx.graph.doors[ctx.people[i]!.house]) // (her own door)
        expect(marinaPose(a, ctx.people[i]!, ctx, 0).visible).toBe(false) // (inside)
      })
      t = s.lastT
      run(s, ctx, t + 600, 0.25, DAY)
      s.agents.forEach((a, i) => { expect(a.goal, ctx.people[i]!.key).not.toBe('sleep'); expect(marinaPose(a, ctx.people[i]!, ctx, 0).visible).toBe(true) })
    }
  })
  it('a person at her door walks into the hull over ENTER_S and is then not drawn', () => {
    const { ctx } = all[0]!, s = settleMarina(ctx, T0, NIGHT), a = { ...s.agents[1]! }, p = ctx.people[1]!, d = ctx.graph.nodes[a.to]!
    a.t = 0
    const q0 = marinaPose(a, p, ctx, 0), [, v0] = local(ctx, q0.x, q0.z)
    expect(q0.visible).toBe(true); expect(v0).toBeCloseTo(d.v, 6)
    a.t = ENTER_S / 2
    const q1 = marinaPose(a, p, ctx, 0), [, v1] = local(ctx, q1.x, q1.z)
    expect(q1.visible).toBe(true); expect(Math.abs(v1)).toBeGreaterThan(Math.abs(v0))
    a.t = ENTER_S
    expect(marinaPose(a, p, ctx, 0).visible).toBe(false)
  })
  it('independent of the frame rate, still while time is frozen, a long absence settles afresh and a clock that goes back does not rewind', () => {
    const { ctx } = all[0]!, a = settleMarina(ctx, T0, DAY), b = settleMarina(ctx, T0, DAY), c = settleMarina(ctx, T0, DAY)
    run(a, ctx, T0 + 300, 0.25, DAY); run(b, ctx, T0 + 300, 1 / 60, DAY)
    expect(a.agents.map((g) => [g.goal, g.from, g.to])).toEqual(b.agents.map((g) => [g.goal, g.from, g.to]))
    const frozen = structuredClone(a)
    for (let i = 0; i < 50; i++) stepMarina(a, ctx, a.lastT, DAY)
    expect(a).toEqual(frozen)
    stepMarina(a, ctx, a.lastT - 50, DAY)
    expect(a.agents).toEqual(frozen.agents)
    stepMarina(c, ctx, T0 + TUNING.agents.catchUpMax + 100, DAY)
    expect(c.agents).toEqual(settleMarina(ctx, T0 + TUNING.agents.catchUpMax + 100, DAY).agents)
  })
})

describe('marina folk: saving', () => {
  it('a save round trip goes on exactly like an uninterrupted run, whole through the agents save', () => {
    const ctxs = getMarinas(1).map(marinaFolkCtxOf), sims = ctxs.map((c) => settleMarina(c, T0, DAY))
    sims.forEach((s, i) => run(s, ctxs[i]!, T0 + 200, 0.1, DAY))
    const w = newWorldAgents(2)
    w.marinas = [...sims, undefined].slice(0, ctxs.length + 1)
    const back = decodeAgents(encodeAgents(w, 'k'), 'k')!
    expect(back.marinas).toHaveLength(ctxs.length + 1)
    expect(back.marinas![ctxs.length]).toBeUndefined()
    const direct = sims.map((s) => structuredClone(s))
    ctxs.forEach((c, i) => { run(direct[i]!, c, T0 + 400, 0.1, DAY); run(back.marinas![i]!, c, T0 + 400, 0.1, DAY) })
    ctxs.forEach((_, i) => expect(back.marinas![i]!.agents.map((a) => [a.goal, a.from, a.to, a.rng])).toEqual(direct[i]!.agents.map((a) => [a.goal, a.from, a.to, a.rng])))
  })
  it('an older version-2 save without the marinas decodes (and gets none); an unreadable part only loses the marinas', () => {
    const text = encodeAgents(newWorldAgents(1), 'k')
    expect(JSON.parse(text).marinas).toBeUndefined()
    expect(decodeAgents(text, 'k')!.marinas).toBeUndefined()
    for (const bad of ['x', 5, [{ mi: 0 }], [{ mi: 0, lastT: 1, acc: 0, a: [[99, 0, 1, 0, 1, 1, 0.5, 1]] }], [{ mi: 0, lastT: 1, acc: 0, a: [[0, 0, 1, 0, 1, 1, 0.5, 0]] }], [{ mi: 0, lastT: 1, acc: 0, a: [[0, 0, 1, 0, 1, 1, 1.5, 1]] }], [{ mi: 0, lastT: 1, acc: -1, a: [] }]]) {
      const d = decodeAgents(JSON.stringify({ ...JSON.parse(text), marinas: bad }), 'k')
      expect(d, JSON.stringify(bad)).toBeDefined()
      expect(d!.marinas).toBeUndefined()
    }
    expect(decodeMarinaSims(encodeMarinaSims([undefined]))).toEqual([undefined])
  })
  it('a stale save (another node count) settles afresh instead of walking off the graph', () => {
    const { ctx } = all[0]!, s = settleMarina(ctx, T0, DAY)
    s.agents[0]!.to = 999
    stepMarina(s, ctx, T0 + 1, DAY)
    expect(s.agents.every((a) => a.to < walkGraphOf(ctx.m).nodes.length)).toBe(true)
  })
})

describe('marina folk: the scenes', () => {
  it('the night scene is midnight at the big village of world 1 and the day scene is the same place at noon', () => {
    const n = sceneByName('marina-night')!, d = sceneByName('marina')!
    expect(n.time).toEqual({ at: 'midnight', plus: 0 })
    expect(d.time).toBeUndefined()
    expect(n.start).toBe(d.start); expect(n.seed).toBe(d.seed); expect(n.props).toBe(true)
    expect(SCENES.filter((s) => s.name.startsWith('marina')).map((s) => s.name)).toEqual(['marina', 'marina-dock', 'marina-skiff', 'marina-night'])
  })
})
