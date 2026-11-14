// The people on the forests' posts (Q289 slice C): one per post, simulated agents (not a function of the clock) that idle, look about and sit, turn to face a ship within 60 m (reactive, not saved),
// are deterministic and independent of the frame rate, do nothing while time is frozen, and survive a save round trip (an optional part of the agents save: older saves still decode).
import { afterEach, describe, expect, it } from 'vitest'
import { decodeAgents, encodeAgents, newWorldAgents } from '../src/sim/agents.ts'
import { CIVILIANS, KNIGHT } from '../src/sim/crew.ts'
import { cellIndex, newExplored } from '../src/sim/explored.ts'
import { decodeForestSims, encodeForestSims, exploredForestPosts, folkCtxOf, folkOf, folkPose, settleForest, stepForest, type FolkCtx, type ForestSim } from '../src/sim/forestFolk.ts'
import { getForests, resetForestCache } from '../src/sim/forests.ts'
import { SCENES, sceneByName } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
afterEach(() => resetForestCache())
const all = (): { seed: number; ctx: FolkCtx }[] => SEEDS.flatMap((seed) => getForests(seed).map((f) => ({ seed, ctx: folkCtxOf(f) })))
const T0 = 1000
const run = (s: ForestSim, ctx: FolkCtx, t1: number, dt: number, each?: (t: number) => void): void => {
  let t = s.lastT
  const n = Math.round((t1 - t) / dt)
  for (let i = 0; i < n; i++) { t += dt; stepForest(s, ctx, t); each?.(t) }
}

describe('forest folk: who stands where', () => {
  it('one person per post, a knight on a lookout and a civilian elsewhere, unique keys, the same every time', () => {
    for (const { seed, ctx } of all()) {
      expect(ctx.people.length, `seed ${seed}`).toBe(ctx.f.posts.length)
      expect(new Set(ctx.people.map((p) => p.key)).size).toBe(ctx.people.length)
      ctx.people.forEach((p, i) => {
        expect(p.post).toBe(i)
        expect(p.kind).toBe(ctx.f.posts[i]!.kind)
        expect(p.kind === 'lookout' ? p.model === KNIGHT : CIVILIANS.includes(p.model)).toBe(true)
      })
      expect(folkOf(ctx.f)).toEqual(ctx.people)
    }
  })
  it('they stand on their deck and never move, whatever they do', () => {
    for (const { ctx } of all()) {
      const s = settleForest(ctx, T0)
      run(s, ctx, T0 + 120, 0.25, () => s.agents.forEach((a, i) => {
        const q = folkPose(a, ctx.people[i]!, ctx, { x: 1e5, z: 1e5 }), p = ctx.f.posts[i]!
        expect([q.x, q.y, q.z]).toEqual([p.x, p.y, p.z])
      }))
    }
  })
})

describe('forest folk: the agents', () => {
  it('settling is deterministic and different per forest; every goal comes up in a long run and the looks stay within 1.3 rad', () => {
    const ctx = folkCtxOf(getForests(1)[0]!), a = settleForest(ctx, T0), b = settleForest(ctx, T0)
    expect(a).toEqual(b)
    const seen = new Set<string>()
    run(a, ctx, T0 + 3000, 0.25, () => a.agents.forEach((g) => { seen.add(g.goal); expect(Math.abs(g.look)).toBeLessThanOrEqual(1.3 + 1e-9) }))
    expect(seen.has('idle')).toBe(true); expect(seen.has('look')).toBe(true); expect(seen.has('sit')).toBe(true)
    const other = all().find((x) => x.ctx.f !== ctx.f)!
    expect(settleForest(other.ctx, T0).agents.map((g) => g.rng)).not.toEqual(a.agents.map((g) => g.rng).slice(0, other.ctx.people.length))
  })
  it('a lookout never sits', () => {
    for (const { ctx } of all()) {
      ctx.people.forEach((p, i) => {
        if (p.kind !== 'lookout') return
        const s = settleForest(ctx, T0)
        run(s, ctx, T0 + 2000, 0.25, () => expect(s.agents[i]!.goal).not.toBe('sit'))
      })
    }
  })
  it('the frame rate does not matter: 0.05 s steps and 0.5 s steps reach the same state; frozen time runs no ticks; a clock going back does not rewind', () => {
    const ctx = folkCtxOf(getForests(1)[0]!), a = settleForest(ctx, T0), b = settleForest(ctx, T0)
    run(a, ctx, T0 + 300, 0.05); run(b, ctx, T0 + 300, 0.5)
    expect(a.agents.map((g) => g.goal)).toEqual(b.agents.map((g) => g.goal))
    const s = settleForest(ctx, T0), before = structuredClone(s.agents)
    for (let i = 0; i < 200; i++) stepForest(s, ctx, T0)
    expect(s.agents).toEqual(before)
    run(s, ctx, T0 + 50, 0.25)
    const mid = structuredClone(s.agents)
    stepForest(s, ctx, T0 + 10)
    expect(s.agents).toEqual(mid)
  })
  it('an absence longer than catchUpMax settles afresh (deterministically); a shorter one is stepped through', () => {
    const ctx = folkCtxOf(getForests(1)[0]!), s = settleForest(ctx, T0), far = T0 + TUNING.agents.catchUpMax + 100
    stepForest(s, ctx, far)
    expect(s.agents).toEqual(settleForest(ctx, far).agents)
    const q = settleForest(ctx, T0)
    stepForest(q, ctx, T0 + 60)
    expect(q.lastT).toBe(T0 + 60)
  })
})

describe('forest folk: the reaction to the ship', () => {
  it('within the watch range they face the ship (standing even from a seat); beyond it they return to their own watch', () => {
    const ctx = all().find((x) => x.ctx.people.some((p) => p.kind !== 'lookout'))!.ctx, i = ctx.people.findIndex((p) => p.kind !== 'lookout'), p = ctx.f.posts[i]!
    const s = settleForest(ctx, T0), a = s.agents[i]!
    a.goal = 'sit'; a.look = 0
    const R = TUNING.forests.watchRange
    const near = folkPose(a, ctx.people[i]!, ctx, { x: p.x + R - 1, z: p.z }), far = folkPose(a, ctx.people[i]!, ctx, { x: p.x + R + 1, z: p.z })
    expect(near.rotY).toBeCloseTo(Math.atan2(1, 0) * 1, 6); expect(near.clip.name).toBe('idle')
    expect(far.rotY).toBeCloseTo(p.face, 9); expect(far.clip.name).toBe('sit')
    const aside = folkPose(a, ctx.people[i]!, ctx, { x: p.x, z: p.z - 20 })
    expect(aside.rotY).toBeCloseTo(Math.atan2(0, -20), 6)
    a.goal = 'look'; a.look = 0.9
    expect(folkPose(a, ctx.people[i]!, ctx, { x: 1e5, z: 1e5 }).rotY).toBeCloseTo(p.face + 0.9, 9)
  })
  it('the reaction is not saved and not clock-driven: the same state and ship give the same pose at any clock', () => {
    const ctx = folkCtxOf(getForests(1)[0]!), s = settleForest(ctx, T0), ship = { x: ctx.f.posts[0]!.x + 30, z: ctx.f.posts[0]!.z }
    expect(folkPose(s.agents[0]!, ctx.people[0]!, ctx, ship)).toEqual(folkPose(s.agents[0]!, ctx.people[0]!, ctx, ship))
    expect(JSON.stringify(encodeForestSims([s]))).not.toContain('rotY')
  })
})

describe('forest folk: saving', () => {
  it('a save round trip goes on exactly like an uninterrupted run, whole through the agents save', () => {
    const ctxs = getForests(1).map(folkCtxOf), sims = ctxs.map((c) => settleForest(c, T0))
    sims.forEach((s, i) => run(s, ctxs[i]!, T0 + 200, 0.1))
    const w = newWorldAgents(2)
    w.forests = [...sims, undefined].slice(0, ctxs.length + 1)
    const back = decodeAgents(encodeAgents(w, 'k'), 'k')!
    expect(back.forests).toHaveLength(ctxs.length + 1)
    expect(back.forests![ctxs.length]).toBeUndefined()
    const direct = sims.map((s) => structuredClone(s))
    ctxs.forEach((c, i) => { run(direct[i]!, c, T0 + 400, 0.1); run(back.forests![i]!, c, T0 + 400, 0.1) })
    ctxs.forEach((_, i) => expect(back.forests![i]!.agents.map((a) => a.goal)).toEqual(direct[i]!.agents.map((a) => a.goal)))
  })
  it('an older version-2 save without the forests decodes (and gets none), and an unreadable forests part only loses the forests', () => {
    const text = encodeAgents(newWorldAgents(1), 'k')
    expect(JSON.parse(text).forests).toBeUndefined()
    expect(decodeAgents(text, 'k')).toMatchObject({ v: 2, villages: [undefined] })
    expect(decodeAgents(text, 'k')!.forests).toBeUndefined()
    for (const bad of ['x', 5, [{ fi: 0 }], [{ fi: 0, lastT: 1, acc: 0, a: [[99, 0, 1, 0, 1]] }], [{ fi: 0, lastT: 1, acc: 0, a: [[0, 0, 1, 0, 0]] }], [{ fi: 0, lastT: 1, acc: -1, a: [] }]]) {
      const d = decodeAgents(JSON.stringify({ ...JSON.parse(text), forests: bad }), 'k')
      expect(d, JSON.stringify(bad)).toBeDefined()
      expect(d!.forests).toBeUndefined()
    }
    expect(decodeForestSims(encodeForestSims([undefined]))).toEqual([undefined])
    expect(decodeForestSims([{ fi: 1.5, lastT: 1, acc: 0, a: [] }])).toBeUndefined()
    expect(decodeForestSims([{ fi: 0, lastT: 1, acc: 0, a: [[0.5, 0, 1, 0, 1]] }])).toBeUndefined()
  })
  it('a save with both the outcrops and the forests carries both', () => {
    const w = newWorldAgents(1)
    w.outcrops = [undefined]; w.forests = [undefined]
    const back = decodeAgents(encodeAgents(w, 'k'), 'k')!
    expect(back.outcrops).toEqual([undefined]); expect(back.forests).toEqual([undefined])
  })
})

describe('forest folk: map marks and scenes', () => {
  it('only the posts of an explored cell are marked', () => {
    const f = getForests(1)[0]!, ex = newExplored()
    expect(exploredForestPosts(1, ex)).toEqual([])
    const p = f.posts[0]!
    ex.bits[cellIndex(ex, p.x, p.z)] = 1
    const marks = exploredForestPosts(1, ex)
    expect(marks).toContainEqual({ x: p.x, z: p.z })
    expect(marks.length).toBeLessThanOrEqual(f.posts.length)
  })
  it('the forest scenes exist once each, with props, in a world', () => {
    for (const name of ['forest', 'forest-life']) {
      expect(SCENES.filter((q) => q.name === name)).toHaveLength(1)
      expect(sceneByName(name)).toMatchObject({ world: true, props: true })
    }
    expect(sceneByName('forest')!.start).toBe('forest'); expect(sceneByName('forest-life')!.start).toBe('forest-near')
  })
})
