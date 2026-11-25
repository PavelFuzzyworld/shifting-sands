// Q681 slice 4 (the dunes move): the sand time is saved with the run, a chunk's cached parts give the true ground at any sand
// time (the re-mesh), the light props are laid out the same whatever the sand time (the view lifts them), a rock coming out of
// the sand under a hull does not shove it, and a stopped ship on a drifting lee face does not creep.
import { describe, expect, it } from 'vitest'
import { buildHash, ignoreBuried, resolveShip, type Collider } from '../src/sim/collision.ts'
import { layoutTile } from '../src/sim/props.ts'
import { decodeRun, encodeRun } from '../src/sim/runState.ts'
import { chunkSand, sandHeightsInto, slopePen } from '../src/sim/sandMesh.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { gradientAt } from '../src/sim/shipPhysics.ts'
import { heightAt, heightAtTime, heightParts, sandTime, setPads, setSandTime, withSandTime } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const SEED = 1
const PERIOD_T = TUNING.terrain.duneWavelength / TUNING.sand.driftPerDay * TUNING.day.length

/** The corner of a 96 m chunk on fully drifting dunes. */
const CHUNK0 = ((): { x: number; z: number } => {
  for (let cx = -15; cx <= 15; cx++) for (let cz = -15; cz <= 15; cz++) {
    const p = heightParts(SEED, cx * 96 + 48, cz * 96 + 48)
    if (p.gainStill === 0 && p.gainMove * TUNING.terrain.duneHeight > 5) return { x: cx * 96, z: cz * 96 }
  }
  throw new Error('no drifting chunk')
})()

describe('Q681 slice 4: the dunes move', () => {
  it('the run save keeps the sand time (absent, 0 or garbage = the dunes as made)', () => {
    const s = newShip(10, 20, 0.5)
    expect(decodeRun(encodeRun(s, 300, undefined, undefined, undefined, 1234.5678), 1e4)!.sand).toBe(1234.568)
    expect(decodeRun(encodeRun(s, 300), 1e4)!.sand).toBeUndefined()
    expect(JSON.parse(encodeRun(s, 300, undefined, undefined, undefined, 0)).sand).toBeUndefined() // (0 is not written: the stable copy's saves look as before)
    const o = JSON.parse(encodeRun(s, 300)) as Record<string, unknown>
    for (const bad of [-5, 'x', null]) expect(decodeRun(JSON.stringify({ ...o, sand: bad }), 1e4)!.sand).toBeUndefined()
  })

  it('a chunk\'s cached parts give the true ground at any sand time (the re-mesh); a chunk on a village pad does not drift', () => {
    const N = 49, step = 2, m = N + 1, sand = chunkSand(SEED, CHUNK0.x, CHUNK0.z, N, step), h = new Float64Array(m * m)
    expect(sand.drifts).toBe(true)
    for (const t of [0, 137, PERIOD_T * 0.5, PERIOD_T * 1.37]) {
      sandHeightsInto(sand, t, h)
      for (let r = 0; r < m; r += 7) for (let c = 0; c < m; c += 5) expect(h[r * m + c]).toBeCloseTo(heightAtTime(SEED, CHUNK0.x + c * step, CHUNK0.z + r * step, t), 9)
      const x = CHUNK0.x + 3 * step, z = CHUNK0.z + 4 * step, y = heightAtTime(SEED, x, z, t)
      expect(slopePen(h, N, 4, 3)).toBeCloseTo(Math.min(0.2, (Math.abs(heightAtTime(SEED, x + 2, z, t) - y) + Math.abs(heightAtTime(SEED, x, z + 2, t) - y)) * 0.15), 9)
    }
    const w = getWorld(SEED), v = w.villages[0]!.village
    setPads(w.pads)
    try { expect(chunkSand(SEED, v.cx - 24, v.cz - 24, 13, 4).drifts).toBe(false) } finally { setPads([]) }
  })

  it('a tile\'s props (light ones included) are laid out the same whatever the sand time', () => {
    const w = getWorld(SEED), centres = w.villages.map((v) => v.village)
    setPads(w.pads)
    try {
      const tx = Math.floor((CHUNK0.x + 48) / TUNING.props.tile), tz = Math.floor((CHUNK0.z + 48) / TUNING.props.tile)
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [-1, 0]]) {
        const rest = layoutTile(SEED, tx + dx!, tz + dz!, centres)
        expect(withSandTime(PERIOD_T * 0.41, () => layoutTile(SEED, tx + dx!, tz + dz!, centres)).props).toEqual(rest.props)
      }
    } finally { setPads([]) }
  })

  it('a rock coming out of the sand under a stationary hull does not push it; once the hull is clear it is solid again', () => {
    const rock: Collider = { x: 0, z: 0, r: 3, kind: 'rock', top: 2 }, hash = buildHash([rock])
    const s = newShip(0, 2, 0)
    let ground = 5 // (the sand over the rock's top)
    resolveShip(hash, s, 1 / 60, () => ground)
    expect(s.x).toBe(0); expect(s.z).toBe(2)
    ground = 0 // (a trough uncovers it, the hull still on it)
    for (let i = 0; i < 30; i++) resolveShip(hash, s, 1 / 60, () => ground)
    expect(s.x).toBe(0); expect(s.z).toBe(2)
    s.z = 40 // (sails clear)
    resolveShip(hash, s, 1 / 60, () => ground)
    expect(s.overBuried?.size ?? 0).toBe(0)
    s.z = 2 // (and comes back: the rock is solid)
    resolveShip(hash, s, 1 / 60, () => ground)
    expect(Math.hypot(s.x, s.z)).toBeGreaterThan(3)
    const mem = {} // (the NPCs' filter: the same memory)
    expect(ignoreBuried(mem, rock, true, true)).toBe(true)
    expect(ignoreBuried(mem, rock, false, true)).toBe(true)
    expect(ignoreBuried(mem, rock, false, false)).toBe(false)
    expect(ignoreBuried(mem, rock, false, true)).toBe(false)
  })

  it('a stopped ship on a drifting lee face does not creep while the dunes move under it (600 s of world time)', () => {
    let best = { x: 0, z: 0, g: 0 }
    for (let x = CHUNK0.x; x < CHUNK0.x + 96; x += 3) for (let z = CHUNK0.z; z < CHUNK0.z + 96; z += 3) {
      const g = Math.hypot(...gradientAt(SEED, x, z))
      if (g > best.g) best = { x, z, g }
    }
    const was = sandTime()
    try {
      const s = newShip(best.x, best.z, 0.3)
      for (let i = 0; i < 600 * 60; i++) {
        setSandTime(i / 60)
        stepShip(s, { steer: 0, gearDelta: 0, brake: 0, throttle: 0 }, { dx: 0, dz: 0, speed: 0 }, SEED, 1 / 60)
      }
      expect(Math.hypot(s.x - best.x, s.z - best.z)).toBeLessThanOrEqual(0.5)
      expect(Number.isFinite(heightAt(SEED, s.x, s.z))).toBe(true)
    } finally { setSandTime(was) }
  }, 120_000)
})
