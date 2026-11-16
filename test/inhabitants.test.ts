// The inhabitants of the rock villages (Q286 slice C): 4-6 per outcrop on a walk graph, simulated agents (not a function of the clock): they stand on solid ground, never inside the dressing, never jump,
// are deterministic and independent of the frame rate, do nothing while time is frozen, and survive a save round trip (an optional part of the agents save: older saves still decode).
import { afterEach, describe, expect, it } from 'vitest'
import { decodeAgents, encodeAgents, newWorldAgents } from '../src/sim/agents.ts'
import { CIVILIANS, KNIGHT } from '../src/sim/crew.ts'
import { cellIndex, newExplored } from '../src/sim/explored.ts'
import { decodeOutcropSims, encodeOutcropSims, exploredOutcrops, inhCtxOf, inhabitantPose, inhabitantsOf, pathOf, settleOutcrop, stepOutcrop, walkGraphOf, type InhCtx, type OutcropSim } from '../src/sim/inhabitants.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { getOutcrops, outcropGround, outcropProps, resetOutcropCache, type Outcrop } from '../src/sim/outcrops.ts'
import { SCENES, sceneByName } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { tier } from './soak.ts'

const SEEDS = tier([1, 2, 3], [1, 2, 3, 4, 5, 6, 7, 8]) // (SOAK: seeds 1-8; else 1-3)
afterEach(() => resetOutcropCache())
const all = (): { seed: number; o: Outcrop; ctx: InhCtx }[] => SEEDS.flatMap((seed) => getOutcrops(seed).map((o) => ({ seed, o, ctx: inhCtxOf(o) })))
const T0 = 1000

const dressingCache = new WeakMap<Outcrop, ReturnType<typeof outcropProps>>()
/** Is (x, z) inside any statue / column / banner / wall of the outcrop (their real footprints, no clearance)? */
function insideDressing(o: Outcrop, x: number, z: number): boolean {
  let props = dressingCache.get(o)
  if (!props) { props = outcropProps(o).filter((p) => /arena\/(statue|column|column-damaged|banner|wall)$/.test(p.model)); dressingCache.set(o, props) }
  for (const p of props) {
    const f = MODEL_FOOTPRINTS[p.model]!, k = p.scale ?? 1, c = Math.cos(p.yaw), s = Math.sin(p.yaw)
    const dx = x - p.x - ((f.min[0] + f.max[0]) / 2) * k * c - ((f.min[2] + f.max[2]) / 2) * k * s, dz = z - p.z + ((f.min[0] + f.max[0]) / 2) * k * s - ((f.min[2] + f.max[2]) / 2) * k * c
    if (Math.abs(dx * c - dz * s) < (f.size[0] / 2) * k && Math.abs(dx * s + dz * c) < (f.size[2] / 2) * k) return true
  }
  return false
}
/** On the footprint's top (a stair cell or a plateau cell at the top tier) or on the strip of apron in front of the stairs: the places a person may be. */
function onWalkable(o: Outcrop, x: number, z: number): boolean {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z
  const u = dx * c + dz * s, v = -dx * s + dz * c
  const i = Math.floor(u / o.cell + o.w / 2), j = Math.floor(v / o.cell + o.d / 2)
  if (i < 0 || j < 0 || i >= o.w || j >= o.d) return Math.abs(outcropGround(o, x, z) - o.baseY) < 1e-9 && Math.hypot(x - walkGraphOf(o).nodes[0]!.x, z - walkGraphOf(o).nodes[0]!.z) < 3.5
  return o.stairs.some((q) => q.i === i && q.j === j) || o.level[j * o.w + i] === o.tiers
}
const run = (s: OutcropSim, ctx: InhCtx, t1: number, dt: number, each?: (t: number) => void): void => {
  const n = Math.round((t1 - s.lastT) / dt)
  let t = s.lastT
  for (let i = 0; i < n; i++) { t += dt; stepOutcrop(s, ctx, t); each?.(t) }
}

describe('inhabitants: roster and walk graph', () => {
  it('4 to 6 people per outcrop, the first a knight on guard, the rest civilians, unique keys, the same every time', () => {
    for (const { o, ctx } of all()) {
      expect(ctx.people.length, `outcrop ${o.index}`).toBeGreaterThanOrEqual(4)
      expect(ctx.people.length).toBeLessThanOrEqual(6)
      expect(ctx.people[0]).toMatchObject({ model: KNIGHT, role: 'guard' })
      for (const p of ctx.people.slice(1)) { expect(CIVILIANS).toContain(p.model); expect(p.role).toBe('resident') }
      expect(new Set(ctx.people.map((p) => p.key)).size).toBe(ctx.people.length)
      expect(inhabitantsOf(o)).toEqual(ctx.people)
    }
  })
  it('every node stands on solid ground (y = outcropGround on the stairs, the plateau or the apron strip), clear of the dressing, and every node is reachable with a walk that never jumps', () => {
    for (const { seed, o, ctx } of all()) {
      const g = ctx.graph
      expect(g.nodes.length, `seed ${seed} outcrop ${o.index}`).toBeGreaterThanOrEqual(9)
      expect(g.nodes.filter((n) => n.kind === 'lookout').length).toBeGreaterThanOrEqual(2)
      for (const n of g.nodes) {
        expect(n.y).toBeCloseTo(outcropGround(o, n.x, n.z), 9)
        expect(onWalkable(o, n.x, n.z), `${n.kind} ${n.id}`).toBe(true)
        expect(insideDressing(o, n.x, n.z), `${n.kind} ${n.id} in the dressing`).toBe(false)
      }
      let bad = 0
      for (let a = 0; a < g.nodes.length; a += 3) for (let b = 0; b < g.nodes.length; b++) {
        const p = pathOf(g, a, b)
        if (a !== b) expect(p.length, `${a} -> ${b}`).toBeGreaterThan(0)
        let py: number | undefined
        for (let k = 1; k < p.pts.length; k++) {
          const [x0, z0] = p.pts[k - 1]!, [x1, z1] = p.pts[k]!, n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1)
          for (let q = 0; q <= n; q++) {
            const x = x0 + (x1 - x0) * q / n, z = z0 + (z1 - z0) * q / n, y = outcropGround(o, x, z)
            if (!onWalkable(o, x, z) || insideDressing(o, x, z) || (py !== undefined && Math.abs(y - py) >= 0.1)) bad++
            py = y
          }
        }
      }
      expect(bad, `seed ${seed} outcrop ${o.index}`).toBe(0)
    }
  })
  it('the graph includes the stairs: a walk from the door to a lookout rises by the outcrop\'s whole height', () => {
    for (const { o, ctx } of all()) {
      const g = ctx.graph, look = g.nodes.find((n) => n.kind === 'lookout')!
      expect(g.nodes[0]!.kind).toBe('door')
      expect(look.y - g.nodes[0]!.y).toBeCloseTo(o.tiers * TUNING.outcrops.rise, 6)
      expect(pathOf(g, 0, look.id).length).toBeGreaterThan(o.tiers * o.cell) // up the whole staircase and on
    }
  })
})

describe('inhabitants: simulation', () => {
  it('after 5 minutes in 30 fps frames everybody is on solid ground, clear of the dressing, never jumps, never shares a place, and people walk', () => {
    for (const { o, ctx } of all().slice(0, 5)) {
      const s = settleOutcrop(ctx, T0)
      let prev = ctx.people.map((_, i) => inhabitantPose(s.agents[i]!, ctx.people[i]!, ctx, T0, s.acc))
      let walked = 0, bad = 0, jumps = 0, shared = 0
      run(s, ctx, T0 + 300, 1 / 30, (t) => {
        const cur = ctx.people.map((_, i) => inhabitantPose(s.agents[i]!, ctx.people[i]!, ctx, t, s.acc))
        cur.forEach((q, i) => {
          if (Math.abs(q.y - outcropGround(o, q.x, q.z)) > 1e-6 || !onWalkable(o, q.x, q.z) || insideDressing(o, q.x, q.z)) bad++
          if (Math.hypot(q.x - prev[i]!.x, q.z - prev[i]!.z) > TUNING.villagers.walkSpeed / 30 * 1.5 + 0.02 || Math.abs(q.y - prev[i]!.y) > 0.2) jumps++ // (the lead walks a tick ahead: a tick's worth at most when a goal changes)
          if (q.clip.name === 'walk') walked++
        })
        if (new Set(s.agents.map((a) => a.to)).size !== s.agents.length) shared++
        prev = cur
      })
      expect({ bad, jumps, shared }, `outcrop ${o.index}`).toEqual({ bad: 0, jumps: 0, shared: 0 })
      expect(walked, 'somebody walks').toBeGreaterThan(50)
    }
  })
  it('is deterministic, and the frame rate does not matter (whole ticks of TUNING.agents.tick)', () => {
    const ctx = inhCtxOf(getOutcrops(1)[1]!)
    const a = settleOutcrop(ctx, T0), b = settleOutcrop(ctx, T0), c = settleOutcrop(ctx, T0)
    expect(a).toEqual(b)
    run(a, ctx, T0 + 300, 1 / 30); run(b, ctx, T0 + 300, 1 / 30); run(c, ctx, T0 + 300, 0.5)
    expect(a).toEqual(b)
    expect(c.agents).toEqual(a.agents)
    expect(settleOutcrop(inhCtxOf(getOutcrops(1)[2]!), T0).agents).not.toEqual(settleOutcrop(ctx, T0).agents)
  })
  it('frozen time runs no tick: the same clock again changes nothing; a clock that goes back moves nobody', () => {
    const ctx = inhCtxOf(getOutcrops(1)[1]!), s = settleOutcrop(ctx, T0)
    run(s, ctx, T0 + 90, 0.25)
    const snap = JSON.stringify(s)
    for (let i = 0; i < 200; i++) stepOutcrop(s, ctx, T0 + 90)
    expect(JSON.stringify(s)).toBe(snap)
    const agents = JSON.stringify(s.agents)
    stepOutcrop(s, ctx, T0 + 10)
    expect(JSON.stringify(s.agents)).toBe(agents)
  })
  it('things happen over time (goals change, people walk the stairs), and a long absence settles afresh and deterministically', () => {
    const ctx = inhCtxOf(getOutcrops(2)[1]!), s = settleOutcrop(ctx, T0), seen = new Set<string>()
    let maxY = -Infinity, minY = Infinity
    run(s, ctx, T0 + 1800, 0.25, (t) => s.agents.forEach((a, i) => { seen.add(a.goal); const q = inhabitantPose(a, ctx.people[i]!, ctx, t); maxY = Math.max(maxY, q.y); minY = Math.min(minY, q.y) }))
    expect(seen.size).toBeGreaterThanOrEqual(3)
    expect(maxY - minY).toBeGreaterThan(TUNING.outcrops.rise * (getOutcrops(2)[1]!.tiers - 0.5)) // somebody went up (or down) the whole staircase
    const far = T0 + 1800 + TUNING.agents.catchUpMax + 100
    stepOutcrop(s, ctx, far)
    expect(s.agents).toEqual(settleOutcrop(ctx, far).agents)
    expect(s.lastT).toBe(far)
  })
  it('a state that does not fit the people or the graph (a stale save) settles afresh instead of crashing', () => {
    const ctx = inhCtxOf(getOutcrops(1)[1]!), s = settleOutcrop(ctx, T0)
    s.agents[0]!.to = 9999
    stepOutcrop(s, ctx, T0 + 1)
    expect(s.agents.every((a) => a.to < ctx.graph.nodes.length)).toBe(true)
    s.agents.pop()
    stepOutcrop(s, ctx, T0 + 2)
    expect(s.agents.length).toBe(ctx.people.length)
  })
})

describe('inhabitants: saving', () => {
  it('a save round trip goes on exactly like an uninterrupted run, whole through the agents save', () => {
    const ctxs = getOutcrops(1).map(inhCtxOf)
    const sims = ctxs.map((c) => settleOutcrop(c, T0))
    sims.forEach((s, i) => run(s, ctxs[i]!, T0 + 200, 0.1))
    const w = newWorldAgents(2)
    w.outcrops = [...sims, undefined].slice(0, ctxs.length + 1)
    const back = decodeAgents(encodeAgents(w, 'k'), 'k')!
    expect(back).toBeDefined()
    expect(back.outcrops).toHaveLength(ctxs.length + 1)
    expect(back.outcrops![ctxs.length]).toBeUndefined()
    const direct = sims.map((s) => structuredClone(s))
    ctxs.forEach((c, i) => { run(direct[i]!, c, T0 + 400, 0.1); run(back.outcrops![i]!, c, T0 + 400, 0.1) })
    ctxs.forEach((_, i) => {
      expect(back.outcrops![i]!.agents.map((a) => a.goal)).toEqual(direct[i]!.agents.map((a) => a.goal)) // (the save rounds times to a millisecond: the goals and places stay the same)
      expect(back.outcrops![i]!.agents.map((a) => [a.from, a.to])).toEqual(direct[i]!.agents.map((a) => [a.from, a.to]))
    })
  })
  it('an older version-2 save without the outcrops decodes (and gets none), and an unreadable outcrops part only loses the outcrops', () => {
    const old = newWorldAgents(1)
    const text = encodeAgents(old, 'k')
    expect(JSON.parse(text).outcrops).toBeUndefined()
    expect(decodeAgents(text, 'k')).toMatchObject({ v: 2, villages: [undefined] })
    expect(decodeAgents(text, 'k')!.outcrops).toBeUndefined()
    for (const bad of ['x', 5, [{ oi: 0 }], [{ oi: 0, lastT: 1, acc: 0, a: [[99, 0, 0, 0, 0, 1, 1]] }], [{ oi: 0, lastT: 1, acc: 0, a: [[0, 0, 0, 0, 0, 1, 0]] }], [{ oi: 0, lastT: 1, acc: -1, a: [] }]]) {
      const d = decodeAgents(JSON.stringify({ ...JSON.parse(text), outcrops: bad }), 'k')
      expect(d, JSON.stringify(bad)).toBeDefined()
      expect(d!.outcrops).toBeUndefined()
    }
    expect(decodeOutcropSims(encodeOutcropSims([undefined]))).toEqual([undefined])
  })
  it('a hand-edited save with a fractional or huge node id or index never throws: it is refused or the outcrop settles afresh', () => {
    for (const row of [[0, 1.5, 0, 0, 0, 1, 1], [0, 0, 2.5, 0, 0, 1, 1], [0, 1e12, 0, 0, 0, 1, 1], [0.5, 0, 0, 0, 0, 1, 1]]) expect(decodeOutcropSims([{ oi: 0, lastT: 1, acc: 0, a: [row] }])).toBeUndefined()
    expect(decodeOutcropSims([{ oi: 1.5, lastT: 1, acc: 0, a: [] }])).toBeUndefined()
    const ctx = inhCtxOf(getOutcrops(1)[1]!), s = settleOutcrop(ctx, T0)
    s.agents[0]!.to = 1.5
    expect(() => { stepOutcrop(s, ctx, T0 + 1); inhabitantPose(s.agents[0]!, ctx.people[0]!, ctx, T0) }).not.toThrow()
    expect(Number.isInteger(s.agents[0]!.to)).toBe(true)
  })
})

describe('inhabitants: map marks and scene', () => {
  it('only an explored outcrop is marked', () => {
    const o = getOutcrops(1)[0]!, ex = newExplored()
    expect(exploredOutcrops(1, ex)).toEqual([])
    ex.bits[cellIndex(ex, o.x, o.z)] = 1
    expect(exploredOutcrops(1, ex)).toEqual([{ x: o.x, z: o.z }])
  })
  it('the outcrop-life scene exists, with props, starting at the outcrop', () => {
    const s = sceneByName('outcrop-life')
    expect(s).toBeDefined()
    expect(SCENES.filter((q) => q.name === 'outcrop-life')).toHaveLength(1)
    expect(s).toMatchObject({ world: true, props: true, start: 'outcrop' })
  })
})
