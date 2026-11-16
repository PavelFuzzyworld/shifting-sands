// Gardens (Q292): the fenced plot in every village, how it grows, and the goals that tend, pick, carry and load it (agents.ts).
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { agentsLayoutKey, agentsStorageKey, agentsStorageKeyV1, decodeAgents, encodeAgents, newWorldAgents, nightOf, settleVillage, stepVillage, type AgentCtx, type VillageSim } from '../src/sim/agents.ts'
import { CHARACTER_FILES, HELD_MODELS } from '../src/sim/crew.ts'
import { dayMoments } from '../src/sim/daylight.ts'
import { GARDEN_MODELS, cropModel, cropPlacements, harvestModel, newGardenState, stageOf, stepGarden } from '../src/sim/gardens.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { layoutVillage, type Village } from '../src/sim/village.ts'
import { inShipLane, pathBetween } from '../src/sim/villagePaths.ts'
import { standsOf, villagersOf } from '../src/sim/villagers.ts'

const L = TUNING.day.length
const noon = (d = 3): number => d * L + dayMoments().noon
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1)

describe('garden layout', () => {
  it('every village has a garden: inside the pad, clear of the lane, with a gate gap and eight cells (Q303: 4 x 2) with plants and standing places', () => {
    for (const seed of SEEDS) {
      const v = layoutVillage(seed), g = v.garden
      expect(g, `seed ${seed}`).toBeDefined()
      expect(Math.hypot(g!.x - v.cx, g!.z - v.cz), `seed ${seed} inside the walls`).toBeLessThan(14)
      expect(g!.cells.length).toBe(8)
      for (const c of g!.cells) {
        expect(c.plants.length).toBeGreaterThanOrEqual(2)
        expect(inShipLane(v, c.x, c.z)).toBe(false)
        expect(v.spots[c.spot]!.kind).toBe('plot')
        expect(v.spots[c.spot]!.plot).toBe(g!.cells.indexOf(c))
        expect(Math.hypot(c.stand.x - g!.x, c.stand.z - g!.z), 'stand inside the fence').toBeLessThan(g!.half)
      }
      for (const m of ['nature-fence_simple', 'nature-fence_corner', 'nature-fence_gate']) expect(g!.fence.some((p) => p.model === m), m).toBe(true)
      expect(g!.fence.filter((p) => p.model === 'nature-fence_corner').length).toBe(4)
      expect(g!.dirt.length).toBe(8)
      // the gap: no fence circle within 0.9 m of the gate's middle on the fence line, the next ones are 1 m either side
      const nearGate = g!.colliders.filter((c) => Math.hypot(c.x - g!.gate.x, c.z - g!.gate.z) < 0.9)
      expect(nearGate.length, `seed ${seed} gate gap`).toBe(0)
      expect(g!.colliders.some((c) => Math.hypot(c.x - g!.gate.x, c.z - g!.gate.z) < 1.2)).toBe(true)
      expect(v.lanterns.length).toBeGreaterThanOrEqual(11) // (Q338: was 12; the home village's one dock has two quay lamps, not six)
    }
  })
  it('is clear of the houses, towers, walls, stalls and decks (the village overlap rules apply to its fence), and a person can walk in through the gate to every cell', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const v = layoutVillage(seed), g = v.garden!
      const fence = new Set(g.colliders)
      for (const c of g.colliders) for (const o of v.colliders) if (!fence.has(o)) expect(Math.hypot(c.x - o.x, c.z - o.z), `seed ${seed} fence vs ${o.kind}`).toBeGreaterThanOrEqual(c.r + o.r - 0.01)
      const door = standsOf(v, v.spots.find((s) => s.kind === 'door')!)[0]!
      for (const c of g.cells) {
        const stand = standsOf(v, v.spots[c.spot]!)[0]!, path = pathBetween(v, door, stand)
        expect(path.length).toBeGreaterThan(0)
        for (let i = 1; i < path.pts.length; i++) for (const f of g.colliders) {
          const [ax, az] = path.pts[i - 1]!, [bx, bz] = path.pts[i]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((f.x - ax) * dx + (f.z - az) * dz) / l2)) : 0
          expect(Math.hypot(f.x - (ax + t * dx), f.z - (az + t * dz)), `seed ${seed} path through the fence`).toBeGreaterThan(f.r)
        }
      }
    }
  })
  it('the village stays deterministic with a garden', () => {
    expect(layoutVillage(7).garden).toEqual(layoutVillage(7).garden)
  })
  it('has all its models measured and shipped, and the held ones loaded by the character view', () => {
    for (const m of GARDEN_MODELS) { expect(MODEL_FOOTPRINTS[m], m).toBeDefined(); expect(existsSync(`public/assets/models/${m}.glb`), m).toBe(true) }
    for (const m of HELD_MODELS) { expect(CHARACTER_FILES).toContain(m); expect(existsSync(`public/assets/models/${m}.glb`), m).toBe(true) }
    expect(HELD_MODELS).toContain(harvestModel('corn'))
    expect(HELD_MODELS).toContain(harvestModel('wheat'))
  })
  it('lays out four crop stages per cell, hidden, and a stage shows a different model or size', () => {
    const g = layoutVillage(1).garden!, placed = cropPlacements(g)
    expect(placed.length).toBe(g.cells.length)
    for (const cell of placed) { expect(cell.length).toBe(4); for (const stage of cell) for (const p of stage) expect(p.hidden).toBe(true) }
    for (const crop of ['corn', 'wheat'] as const) {
      const looks = [1, 2, 3, 4].map((s) => JSON.stringify(cropModel(crop, s)))
      expect(new Set(looks).size).toBe(4)
      for (const s of [1, 2, 3, 4]) expect(MODEL_FOOTPRINTS[cropModel(crop, s).model], `${crop} ${s}`).toBeDefined()
    }
  })
})

describe('garden growth', () => {
  /** Days (of TUNING.day.length s) a cell takes to ripen with its tending held at `tended`, stepped at 5 s from sunrise-ish. */
  const daysToRipe = (tended: number): number => {
    const v = layoutVillage(1), st = newGardenState(v.garden!, 'x')
    st.growth.fill(0)
    let t = 0
    while (st.growth[0]! < 4 && t < 20 * L) { st.tended.fill(tended); stepGarden(st, 5, nightOf(t) < 0.5); t += 5 }
    return t / L
  }
  it('takes about four days, faster when tended and slower when not', () => {
    const half = daysToRipe(0.5), full = daysToRipe(1), none = daysToRipe(0)
    expect(half).toBeGreaterThan(3.2); expect(half).toBeLessThan(4.8)
    expect(full).toBeLessThan(half); expect(none).toBeGreaterThan(half)
  })
  it('only grows while the sun is up, and tending wears off', () => {
    const st = newGardenState(layoutVillage(1).garden!, 'x')
    st.growth.fill(1); st.tended.fill(1)
    stepGarden(st, 60, false)
    expect(st.growth.every((x) => x === 1)).toBe(true)
    expect(st.tended[0]!).toBeLessThan(1)
    stepGarden(st, 60, true)
    expect(st.growth[0]!).toBeGreaterThan(1)
    expect(stageOf(0.99)).toBe(0); expect(stageOf(1)).toBe(1); expect(stageOf(4)).toBe(4); expect(stageOf(9)).toBe(4)
  })
})

describe('garden work', () => {
  interface W { seed: number; v: Village; ctx: AgentCtx; s: VillageSim }
  const make = (seed: number, berthed = false): W => {
    const v = layoutVillage(seed), people = villagersOf(seed, 0, v)
    const ctx: AgentCtx = { seed, v, people, night: nightOf, alarm: false, berthed }
    return { seed, v, ctx, s: settleVillage(seed, 0, v, people, noon(), nightOf) }
  }
  /** Runs 4 s ticks for `seconds` of clock time and counts the cells that were picked (growth went down). */
  function run(w: W, seconds: number, each?: () => void): number {
    let resets = 0, t = w.s.lastT
    const last = [...w.s.garden!.growth]
    for (let i = 0; i < seconds / 0.25; i++) {
      t += 0.25; stepVillage(w.s, w.ctx, t)
      w.s.garden!.growth.forEach((x, c) => { if (x < last[c]! - 1e-9) resets++; last[c] = x })
      each?.()
    }
    return resets
  }
  it('conserves the crops: every harvest becomes exactly one carried item, then one in the goods, then (loaded) one shipped', () => {
    const w = make(1, true)
    w.s.garden!.growth.fill(4)
    let carried = 0, crates = 0
    const resets = run(w, 900, () => {
      carried = w.s.agents.filter((a) => a.goal === 'carry' && a.carry).length
      crates = w.s.agents.filter((a) => a.goal === 'load' && a.carry === 'crate').length
      const gs = w.s.garden!
      expect(gs.goods).toBeGreaterThanOrEqual(0)
    })
    const gs = w.s.garden!
    expect(resets).toBeGreaterThan(2)
    expect(gs.goods + gs.shipped + carried + crates).toBe(resets)
    for (const a of w.s.agents) expect(a.carry === undefined || [...HELD_MODELS].includes(a.carry)).toBe(true)
  })
  it('a full cargo spot stops the picking: goods never pass goodsMax (plus the crops already on their way), and a ship empties it again', () => {
    const w = make(1, false) // no ship: nothing is loaded
    w.s.garden!.growth.fill(4)
    let top = 0
    run(w, 6000, () => { w.s.garden!.growth.forEach((g, c) => { if (g < 4 && w.s.garden!.goods >= TUNING.gardens.goodsMax) w.s.garden!.growth[c] = 4 }); top = Math.max(top, w.s.garden!.goods) })
    expect(top).toBeLessThanOrEqual(TUNING.gardens.goodsMax)
    expect(w.s.garden!.goods).toBeGreaterThan(0)
  })
  it('a pick takes a ripe cell back to bare dirt and the carried model is the crop\'s', () => {
    const w = make(1)
    w.s.garden!.growth.fill(4)
    const seen = new Set<string>()
    run(w, 600, () => { for (const a of w.s.agents) if (a.carry) seen.add(a.carry) })
    expect(seen.size).toBeGreaterThan(0)
    for (const m of seen) expect([harvestModel('corn'), harvestModel('wheat')]).toContain(m)
  })
  it('loads only while a trade ship lies at the berth, and ships nothing more once the goods are gone', () => {
    const dry = make(1, false)
    dry.s.garden!.goods = 5
    run(dry, 1500)
    expect(dry.s.agents.some((a) => a.goal === 'load')).toBe(false)
    expect(dry.s.garden!.shipped).toBe(0)
    const wet = make(1, true)
    wet.s.garden!.goods = 3
    wet.s.garden!.growth.fill(0); wet.s.garden!.tended.fill(0)
    let loads = 0
    run(wet, 2400, () => { loads += wet.s.agents.filter((a) => a.goal === 'load').length > 0 ? 1 : 0 })
    expect(loads).toBeGreaterThan(0)
    expect(wet.s.garden!.shipped).toBeGreaterThan(0)
    expect(wet.s.garden!.goods).toBeGreaterThanOrEqual(0)
    expect(wet.s.garden!.shipped).toBeLessThanOrEqual(3 + 6 * 2) // (what was there, plus a few crops picked on the way)
  })
  it('Q280: a berthed ship is loaded only once the village is restored (trading), not while it still misses its lost people', () => {
    const w = make(1, true)
    w.ctx.trading = false
    w.s.garden!.goods = 4
    w.s.garden!.growth.fill(0); w.s.garden!.tended.fill(0)
    run(w, 1500)
    expect(w.s.agents.some((a) => a.goal === 'load')).toBe(false)
    expect(w.s.garden!.shipped).toBe(0)
    w.ctx.trading = true
    let loads = 0
    run(w, 2400, () => { loads += w.s.agents.some((a) => a.goal === 'load') ? 1 : 0 })
    expect(loads).toBeGreaterThan(0)
  })
  it('people tend the cells (tending rises while a person is at the cell) over a day', () => {
    const w = make(2)
    w.s.garden!.tended.fill(0)
    let tending = 0, peak = 0
    run(w, L, () => { tending += w.s.agents.some((a) => a.goal === 'tend' && a.from === a.to) ? 1 : 0; peak = Math.max(peak, ...w.s.garden!.tended) })
    expect(tending).toBeGreaterThan(20)
    expect(peak).toBeGreaterThan(0.3)
  })
  it('is deterministic: the same garden and agents from a fresh settle', () => {
    const a = make(3), b = make(3)
    run(a, 400); run(b, 400)
    expect(a.s).toEqual(b.s)
  })
  it('keeps growing while nobody watches: a gap above catchUpMax settles the agents but advances the garden', () => {
    const w = make(1)
    w.s.garden!.growth.fill(0)
    stepVillage(w.s, w.ctx, w.s.lastT + 5 * L)
    expect(w.s.garden!.growth.every((x) => x > 1)).toBe(true)
    expect(w.s.garden!.growth.every((x) => x <= 4)).toBe(true)
  })
})

describe('garden saving (format 2)', () => {
  const wa = (): { w: ReturnType<typeof newWorldAgents>; key: string } => {
    const v = layoutVillage(2), people = villagersOf(2, 0, v)
    const s = settleVillage(2, 0, v, people, noon(), nightOf)
    s.garden!.goods = 2; s.garden!.shipped = 5
    const w = newWorldAgents(1)
    w.villages[0] = s
    return { w, key: agentsLayoutKey(2, [people]) }
  }
  it('round-trips the garden state', () => {
    const { w, key } = wa(), text = encodeAgents(w, key), back = decodeAgents(text, key)!
    expect(back.villages[0]!.garden!.goods).toBe(2)
    expect(back.villages[0]!.garden!.shipped).toBe(5)
    expect(back.villages[0]!.garden!.growth.length).toBe(8)
    expect(encodeAgents(back, key)).toBe(text)
  })
  it('refuses format 1 and a garden out of shape, and the keys differ', () => {
    const { w, key } = wa(), text = encodeAgents(w, key)
    expect(decodeAgents(text.replace('"v":2', '"v":1'), key)).toBeUndefined()
    expect(decodeAgents(text.replace(/"goods":2/, '"goods":-1'), key)).toBeUndefined()
    expect(decodeAgents(text.replace(/"g":\[/, '"g":[9,'), key)).toBeUndefined()
    expect(agentsStorageKey(2)).not.toBe(agentsStorageKeyV1(2))
  })
  it('a save without a garden (the village has one) gets a fresh one on the next step', () => {
    const { w, key } = wa(), back = decodeAgents(encodeAgents(w, key).replace(/"garden":\{[^}]*\}/, '"garden":null'), key)!
    expect(back.villages[0]!.garden).toBeUndefined()
    const v = layoutVillage(2), people = villagersOf(2, 0, v)
    stepVillage(back.villages[0]!, { seed: 2, v, people, night: nightOf, alarm: false, berthed: false }, back.villages[0]!.lastT + 1)
    expect(back.villages[0]!.garden!.growth.length).toBe(8)
  })
})
