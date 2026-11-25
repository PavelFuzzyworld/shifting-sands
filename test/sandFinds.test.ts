// Q681 slice 3 (Pavel 2026-11-25): chests and wrecks (finds and pirate wrecks) settle into the drifting dunes: a passing crest
// buries them (not offered, not seen, off the maps, their colliders under the sand) and the next trough uncovers them. Find
// crates ride the live surface and are never buried. Storm finds keep the sand time they were dropped at (finds codec), a
// pirate wreck the sand time it went down (pirates codec).
import { describe, expect, it } from 'vitest'
import { buried } from '../src/sim/collision.ts'
import { decodeFinds, encodeFinds, emptyFinds, findColliders, findLie, findNear, findSink, scatterFinds, uncoverAfterStorm, STORM_FIND_BASE, type Find } from '../src/sim/finds.ts'
import { decodePirates, encodePirates, endEngage, pirateColliders, spawnPirates, stripHulk, wreckLie, wreckNear } from '../src/sim/pirates.ts'
import { heightAtRest, heightAtTime, heightParts, settledGround, withSandTime } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const SEED = 1
const PERIOD_T = TUNING.terrain.duneWavelength / TUNING.sand.driftPerDay * TUNING.day.length

/** A spot on open, fully drifting dunes with a tall sawtooth (found once, deterministic). */
const SPOT = ((): { x: number; z: number } => {
  for (let x = -1500; x <= 1500; x += 37) for (let z = -1500; z <= 1500; z += 41) {
    const p = heightParts(SEED, x, z)
    if (p.gainStill === 0 && p.gainMove * TUNING.terrain.duneHeight > 5) return { x, z }
  }
  throw new Error('no drifting spot')
})()
const at = (kind: Find['kind'], t0?: number): Find => ({ id: STORM_FIND_BASE + 7, kind, source: 'storm', x: SPOT.x, z: SPOT.z, face: 0.4, coins: 10, timber: 1, ...(t0 ? { t0 } : {}) })
const TIMES = Array.from({ length: Math.ceil(2 * PERIOD_T / 5) }, (_, i) => i * 5)

describe('Q681 slice 3: heavy items in the drifting sand', () => {
  it('at sand time 0 every scatter find lies exactly as before (on the ground at rest, uncovered)', () => {
    const list = scatterFinds(SEED)
    expect(list.length).toBeGreaterThan(5)
    for (const f of list) {
      const l = findLie(SEED, f, 0)
      expect(l.cover).toBeCloseTo(0, 9)
      expect(l.exposed).toBe(true)
      expect(l.hidden).toBe(false)
      expect(l.base).toBeCloseTo(heightAtRest(SEED, f.x, f.z) - findSink(f.kind), 9)
    }
  })

  it('a chest settles (never rises), a crest buries it and a trough uncovers it again', () => {
    const f = at('chest')
    let last = Infinity, hiddenAt = -1, againAt = -1
    for (const t of TIMES) {
      const l = findLie(SEED, f, t)
      expect(l.cover).toBeGreaterThanOrEqual(0)
      expect(l.base).toBeLessThanOrEqual(last + 1e-9)
      last = l.base
      expect(l.exposed).toBe(l.cover < TUNING.sand.exposeCover)
      if (l.hidden && hiddenAt < 0) hiddenAt = t
      if (hiddenAt >= 0 && l.exposed && againAt < 0) againAt = t
    }
    expect(hiddenAt).toBeGreaterThan(0)
    expect(againAt).toBeGreaterThan(hiddenAt)
    expect(findLie(SEED, f, hiddenAt).exposed).toBe(false)
  })

  it('a wreck is buried and uncovered like a chest; a crate rides the live surface and is never buried', () => {
    const w = at('wreck'), c = at('crate')
    const covers = TIMES.map((t) => findLie(SEED, w, t).cover)
    expect(Math.max(...covers)).toBeGreaterThan(TUNING.sand.exposeCover)
    for (const t of TIMES) {
      const l = findLie(SEED, c, t)
      expect(l.exposed).toBe(true)
      expect(l.hidden).toBe(false)
      expect(l.base).toBeCloseTo(heightAtTime(SEED, SPOT.x, SPOT.z, t) - findSink('crate'), 9)
    }
  })

  it('a storm find dropped at a crest lies on top of it, uncovered (and the storm stamps its drop time)', () => {
    const crest = TIMES.reduce((b, t) => (heightAtTime(SEED, SPOT.x, SPOT.z, t) > heightAtTime(SEED, SPOT.x, SPOT.z, b) ? t : b), 0)
    const l = findLie(SEED, at('chest', crest), crest)
    expect(l.cover).toBeCloseTo(0, 9)
    expect(l.base).toBeCloseTo(settledGround(SEED, SPOT.x, SPOT.z, crest, crest) - findSink('chest'), 9)
    expect(findLie(SEED, at('chest', 0), crest).exposed).toBe(false) // (one dropped at 0 lies under that crest)
    const st = emptyFinds(), w = getWorld(SEED), v = w.villages[0]!.village
    const got = withSandTime(1234.5, () => { const out: Find[] = []; for (let id = 1; id < 40 && !out.length; id++) out.push(...uncoverAfterStorm(SEED, st, { id, bornX: v.cx + 400, bornZ: v.cz + 400, x: v.cx + 900, z: v.cz + 900, radius: 200 })); return out })
    expect(got.length).toBeGreaterThan(0)
    for (const f of got) expect(f.t0).toBe(1234.5)
  })

  it('colliders carry the top of how the find lies: buried under a crest, solid when uncovered', () => {
    const f = at('chest'), hidden = TIMES.find((t) => { const l = findLie(SEED, f, t); return heightAtTime(SEED, f.x, f.z, t) > l.top + TUNING.collision.buriedMargin + 0.5 })!
    const live = (t: number) => (x: number, z: number): number => heightAtTime(SEED, x, z, t)
    const [c0] = withSandTime(0, () => findColliders([f], 0, 0, Infinity, SEED))
    expect(c0!.top).toBeUndefined() // (exposed: always solid, whatever the ground under the hull)
    expect(buried(c0!, () => 1e4, f.x, f.z)).toBe(false)
    const [c1] = withSandTime(hidden, () => findColliders([f], 0, 0, Infinity, SEED))
    expect(c1!.top).toBeCloseTo(findLie(SEED, f, hidden).top, 9)
    expect(buried(c1!, live(hidden), f.x, f.z)).toBe(true)
    expect(findColliders([f], 0, 0, Infinity)[0]!.top).toBeUndefined() // (no seed: as before)
  })

  it('at sand time 0 no find or pirate wreck collider has a top: all as solid as before the drift (seeds 1-3)', () => {
    for (const seed of [1, 2, 3]) {
      const w = getWorld(seed), list = scatterFinds(seed)
      for (const c of withSandTime(0, () => findColliders(list, 0, 0, Infinity, seed))) expect(c.top).toBeUndefined()
      const st = spawnPirates(seed, w.routes)
      for (const p of st.ships) withSandTime(0, () => endEngage(p, 'sunk'))
      for (const c of withSandTime(0, () => pirateColliders(st, 0, 0, true, Infinity, seed))) expect(c.top).toBeUndefined()
    }
  })

  it('findNear skips what the filter rejects (the buried ones)', () => {
    const f = at('chest')
    expect(findNear([f], f.x, f.z)?.find).toBe(f)
    expect(findNear([f], f.x, f.z, () => false)).toBeUndefined()
  })

  it('the finds codec keeps a storm find\'s drop time; old 7-number rows load as dropped at 0', () => {
    const st = emptyFinds()
    st.storm.push(at('wreck', 812.34), { ...at('chest'), id: STORM_FIND_BASE + 8 })
    const back = decodeFinds(encodeFinds(st))
    expect(back.storm[0]!.t0).toBe(812.3)
    expect(back.storm[1]!.t0).toBeUndefined()
    const old = JSON.stringify({ v: 1, taken: [], uncovered: [], seen: [], storm: [[STORM_FIND_BASE + 1, 0, 10, 20, 0.5, 5, 0]] })
    expect(decodeFinds(old).storm).toHaveLength(1)
    expect(decodeFinds(old).storm[0]!.t0).toBeUndefined()
    const bad = JSON.stringify({ v: 1, taken: [], uncovered: [], seen: [], storm: [[STORM_FIND_BASE + 1, 0, 10, 20, 0.5, 5, 0, 1, 2]] })
    expect(decodeFinds(bad).storm).toHaveLength(0)
  })

  it('a pirate wreck keeps the sand time it went down (saved), settles from there and is not salvaged while buried', () => {
    const w = getWorld(SEED), st = spawnPirates(SEED, w.routes), p = st.ships[0]!
    p.x = SPOT.x; p.z = SPOT.z
    withSandTime(0, () => endEngage(p, 'sunk'))
    expect(p.state).toBe('beaten')
    expect(p.sunkSand).toBe(0)
    const hidden = TIMES.find((t) => !wreckLie(SEED, p, t).exposed)!
    expect(hidden).toBeGreaterThan(0)
    expect(withSandTime(0, () => wreckNear(st, p.x, p.z, 18, SEED))).toBe(p)
    expect(withSandTime(hidden, () => wreckNear(st, p.x, p.z, 18, SEED))).toBeUndefined()
    expect(withSandTime(hidden, () => wreckNear(st, p.x, p.z, 18))).toBe(p) // (no seed: as before)
    const col = withSandTime(hidden, () => pirateColliders(st, p.x, p.z, true, undefined, SEED)).find((c) => c.x === p.x && c.z === p.z)!
    expect(col.top).toBeCloseTo(wreckLie(SEED, p, hidden).top, 9)
    expect((JSON.parse(encodePirates(st)) as unknown[][]).slice(2).every((r) => r.length === 16)).toBe(true) // (all sunk at sand 0: rows the stable copy, 0.7.0, still reads)
    const q = st.ships[1]!
    withSandTime(321.25, () => { endEngage(q, 'robbed'); stripHulk(q) })
    expect(q.sunkSand).toBe(321.25)
    const back = decodePirates(encodePirates(st), w.routes, 1e5, SEED)!
    expect(back.ships[1]!.sunkSand).toBeCloseTo(321.3, 9)
    const old = JSON.parse(encodePirates(st)) as unknown[][]
    for (const row of old.slice(2)) row.pop() // (a save from before slice 3: 16 numbers)
    expect(decodePirates(JSON.stringify(old), w.routes, 1e5, SEED)!.ships[1]!.sunkSand).toBe(0)
  })
})
