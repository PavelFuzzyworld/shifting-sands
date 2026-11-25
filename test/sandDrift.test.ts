// Q681 slice 1: the shifting dunes' height function. The sawtooth drifts downwind with the sand time; still zones keep their
// rest shape; the floor, the settled ground of a heavy item and its sand cover follow from the parts.
import { describe, expect, it } from 'vitest'
import {
  MAX_HEIGHT, coverAt, duneProfile, groundFloorAt, heightAt, heightAtRest, heightAtTime, heightParts, profileMin, sandDriftAt,
  sandPhaseAt, sandTime, setPads, setTerrainOverride, settledGround, withSandTime,
} from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { getIslands } from '../src/sim/islands.ts'
import { getRifts } from '../src/sim/rifts.ts'
import { getOutcrops } from '../src/sim/outcrops.ts'
import { getForests } from '../src/sim/forests.ts'
import { getLighthouses } from '../src/sim/lighthouses.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { biomeWeightsAt } from '../src/sim/biomes.ts'
import { mulberry32 } from '../src/sim/rng.ts'
import { edithSwell, nearEdith } from '../src/sim/edith.ts'

const SEED = 5
const DAY = TUNING.day.length
const PERIOD_T = TUNING.terrain.duneWavelength / TUNING.sand.driftPerDay * DAY // sand time for one wavelength of drift (2 days)

/** Points on open dune ground (dune weight about 1, nothing else near, outside Edith's swell: Q715, test/edith.test.ts), for the seed. */
function dunePoints(n: number): [number, number][] {
  const rng = mulberry32(17), out: [number, number][] = [], w = [0, 0, 0, 0]
  for (let k = 0; out.length < n && k < 20000; k++) {
    const x = (rng() * 2 - 1) * 650, z = (rng() * 2 - 1) * 650
    biomeWeightsAt(SEED, x, z, w)
    const p = heightParts(SEED, x, z)
    if (w[0]! > 0.999 && p.gainStill === 0 && p.gainMove > 0.999 && !nearEdith(SEED, x, z)) out.push([x, z])
  }
  return out
}

describe('Q681 shifting dunes: the height function', () => {
  it('drift: 28 m per in-game day, along the phase', () => {
    expect(sandDriftAt(DAY)).toBeCloseTo(28, 9)
    expect(sandDriftAt(1)).toBeCloseTo(28 / 480, 12) // 5.8 cm per real second
    expect(sandPhaseAt(DAY)).toBeCloseTo(0.5, 12)
  })

  it('heightAt reads the sand time; withSandTime restores it', () => {
    const [x, z] = dunePoints(1)[0]!
    expect(sandTime()).toBe(0)
    const h = withSandTime(300, () => { expect(sandTime()).toBe(300); return heightAt(SEED, x, z) })
    expect(sandTime()).toBe(0)
    expect(h).toBe(heightAtTime(SEED, x, z, 300))
    expect(heightAt(SEED, x, z)).toBe(heightAtRest(SEED, x, z))
    expect(() => withSandTime(50, () => { throw new Error('x') })).toThrow()
    expect(sandTime()).toBe(0)
  })

  it('the height is the parts formula, everywhere and at any time', () => {
    setPads(getWorld(SEED).pads)
    try {
      const rng = mulberry32(3)
      for (let i = 0; i < 400; i++) {
        const x = (rng() * 2 - 1) * 800, z = (rng() * 2 - 1) * 800, t = rng() * 3 * DAY
        const p = heightParts(SEED, x, z)
        const want = Math.min(MAX_HEIGHT, p.base + p.gainStill * duneProfile(p.phase0) + p.gainMove * duneProfile(p.phase0 - sandPhaseAt(t)) - edithSwell(SEED, x, z, t)) // (Q715: less Edith's swell, inside her bowl)
        expect(heightAtTime(SEED, x, z, t)).toBeCloseTo(want, 9)
        const rest = Math.min(MAX_HEIGHT, p.base + (p.gainStill + p.gainMove) * duneProfile(p.phase0))
        expect(heightAtRest(SEED, x, z)).toBeCloseTo(rest, 9)
      }
    } finally { setPads([]) }
  })

  it('crests move downwind (+v) by the drift', () => {
    setTerrainOverride({ biome: 'dunes', duneRound: 0 }) // (sharp crests: a rounded top is flat over a few metres, so the swell under it moves its highest point about; the phase drifts the same either way)
    try {
      const a = 0.5, s = Math.sin(a), c = Math.cos(a), u = 37
      const crestNear = (t: number, v0: number): number => { // the highest point on the line u = const, v in v0 +- 20 m
        let best = -Infinity, at = v0
        for (let v = v0 - 20; v <= v0 + 20; v += 0.02) {
          const h = heightAtTime(SEED, u * c - v * s, u * s + v * c, t)
          if (h > best) { best = h; at = v }
        }
        return at
      }
      const v0 = crestNear(0, 100), t = DAY / 8 // 3.5 m of drift
      const moved = crestNear(t, v0 + sandDriftAt(t)) - v0
      expect(moved).toBeGreaterThan(sandDriftAt(t) * 0.85)
      expect(moved).toBeLessThan(sandDriftAt(t) * 1.15)
    } finally { setTerrainOverride(undefined) }
  })

  it('the rounded profile (duneRound): 0 at whole phases and never below, one crest per period, no face steeper than the sharp profile\'s', () => {
    const T = TUNING.terrain, H = T.duneHeight, ws = T.windwardShare, steep = H / (1 - ws) // (the sharp lee slope, per unit phase)
    expect(T.duneRound).toBeGreaterThan(0)
    for (const n of [-3, 0, 1, 7, 1e5]) expect(duneProfile(n)).toBeLessThan(1e-9)
    let ups = 0, prev = duneProfile(0), rising = true, top = 0
    for (let i = 1; i <= 20000; i++) {
      const f = i / 20000, d = duneProfile(f)
      expect(d).toBeGreaterThanOrEqual(-1e-12)
      expect(Math.abs(d - prev) * 20000).toBeLessThanOrEqual(steep * (1 + 1e-6))
      if (rising && d < prev - 1e-12) { rising = false; ups++ } else if (!rising && d > prev + 1e-12) { rising = true; ups++ }
      top = Math.max(top, d); prev = d
    }
    expect(ups).toBe(1) // (up to the crest, then down: one turn)
    expect(top).toBeLessThan(H) // (lower than the sharp crest, never stretched)
  })

  it('one wavelength of drift brings the dunes back to their rest shape', () => {
    for (const [x, z] of dunePoints(60)) expect(Math.abs(heightAtTime(SEED, x, z, PERIOD_T) - heightAtRest(SEED, x, z))).toBeLessThan(1e-9)
  })

  it('the dunes do move on open ground', () => {
    let moved = 0
    for (const [x, z] of dunePoints(60)) if (Math.abs(heightAtTime(SEED, x, z, DAY / 2) - heightAtRest(SEED, x, z)) > 0.5) moved++
    expect(moved).toBeGreaterThan(30)
  })

  it('still zones keep their rest shape: village pads, islands, rifts, stranded camps', () => {
    const world = getWorld(SEED), V = TUNING.village, rng = mulberry32(8)
    setPads(world.pads)
    try {
      const spots: [number, number, string][] = []
      for (const p of world.pads) {
        const r = V.padRadius + (p.extra ?? 0) + V.padBlend
        for (let k = 0; k < 8; k++) { const a = rng() * Math.PI * 2, d = rng() * r; spots.push([p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 'pad']) }
      }
      for (const i of getIslands(SEED)) for (let k = 0; k < 6; k++) { const a = rng() * Math.PI * 2, d = rng() * (i.radius + 0.5 * i.blend); spots.push([i.x + Math.cos(a) * d, i.z + Math.sin(a) * d, 'island']) } // (half way down the ramp the island weight is still above 0.25: fully still)
      for (const o of getOutcrops(SEED)) for (let k = 0; k < 6; k++) { const a = rng() * Math.PI * 2, d = rng() * Math.min(o.w, o.d) * o.cell / 2; spots.push([o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, 'outcrop']) }
      for (const r of getRifts(SEED)) for (let k = 0; k < r.x.length; k += 5) spots.push([r.x[k]!, r.z[k]!, 'rift'])
      for (const c of strandedSites(SEED)) for (let k = 0; k < 4; k++) { const a = rng() * Math.PI * 2, d = rng() * TUNING.sand.campStill; spots.push([c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, 'camp']) }
      for (const k of ['pad', 'island', 'rift', 'camp', 'outcrop']) expect(spots.filter((s) => s[2] === k).length, k).toBeGreaterThan(0)
      for (const [x, z, what] of spots)
        for (const t of [DAY / 4, DAY / 2, DAY * 1.3]) expect(Math.abs(heightAtTime(SEED, x, z, t) - heightAtRest(SEED, x, z)), `${what} at ${x.toFixed(1)}, ${z.toFixed(1)}, t ${t}`).toBeLessThan(1e-9)
    } finally { setPads([]) }
  })

  it('the ground stays between the floor and the floor plus a full dune', () => {
    setPads(getWorld(SEED).pads)
    try {
      const rng = mulberry32(4)
      for (let i = 0; i < 400; i++) {
        const x = (rng() * 2 - 1) * 800, z = (rng() * 2 - 1) * 800, t = rng() * 3 * DAY
        const f = groundFloorAt(SEED, x, z), h = heightAtTime(SEED, x, z, t), p = heightParts(SEED, x, z)
        expect(h).toBeGreaterThanOrEqual(f - 1e-9)
        expect(h).toBeLessThanOrEqual(f + p.gainMove * TUNING.terrain.duneHeight + 1e-9)
      }
    } finally { setPads([]) }
  })

  it('the floor is reached: somewhere in a period the ground is at the floor', () => {
    for (const [x, z] of dunePoints(10)) {
      let lo = Infinity
      for (let t = 0; t <= PERIOD_T; t += PERIOD_T / 400) lo = Math.min(lo, heightAtTime(SEED, x, z, t))
      expect(lo - groundFloorAt(SEED, x, z)).toBeLessThan(0.05)
    }
  })

  it('profileMin matches a brute-force scan', () => {
    const rng = mulberry32(6)
    for (let i = 0; i < 300; i++) {
      const a = rng() * 4 - 2, b = a - rng() * (i % 3 === 0 ? 1.5 : 0.4)
      let lo = Infinity
      for (let k = 0; k <= 2000; k++) lo = Math.min(lo, duneProfile(a + (b - a) * k / 2000))
      expect(profileMin(a, b)).toBeCloseTo(lo, 2)
      expect(profileMin(a, b)).toBeLessThanOrEqual(lo + 1e-12)
    }
    expect(profileMin(0.3, 0.3)).toBeCloseTo(duneProfile(0.3), 12)
  })

  it('a heavy item sinks to the lowest surface since it was dropped; sand piled over it is its cover', () => {
    for (const [x, z] of dunePoints(30)) {
      const t0 = 100
      expect(settledGround(SEED, x, z, t0, t0)).toBeCloseTo(heightAtTime(SEED, x, z, t0), 9)
      let prev = Infinity
      for (let t = t0; t <= t0 + PERIOD_T * 1.2; t += 40) {
        const g = settledGround(SEED, x, z, t0, t), h = heightAtTime(SEED, x, z, t)
        expect(g).toBeLessThanOrEqual(prev + 1e-9) // it only ever sinks
        expect(g).toBeLessThanOrEqual(h + 1e-9) // never above the surface
        expect(coverAt(SEED, x, z, t0, t)).toBeCloseTo(h - g, 9)
        prev = g
      }
      // after a full period a trough has passed: it lies on the floor
      expect(settledGround(SEED, x, z, t0, t0 + PERIOD_T)).toBeCloseTo(groundFloorAt(SEED, x, z), 9)
    }
  })

  it('outside drifting ground, floor = settled = rest (a village pad)', () => {
    const p = getWorld(SEED).pads[0]!
    setPads([p])
    try {
      expect(groundFloorAt(SEED, p.x, p.z)).toBeCloseTo(heightAtRest(SEED, p.x, p.z), 12)
      expect(settledGround(SEED, p.x, p.z, 0, DAY)).toBeCloseTo(heightAtRest(SEED, p.x, p.z), 12)
      expect(coverAt(SEED, p.x, p.z, 0, DAY)).toBe(0)
    } finally { setPads([]) }
  })

  it('forests and lighthouses never stand on drifting ground (their posts and towers sit on the live height)', () => {
    for (const seed of [1, 5, 42]) {
      setPads(getWorld(seed).pads)
      try {
        for (const f of getForests(seed)) expect(heightParts(seed, f.x, f.z).gainMove, `seed ${seed} forest`).toBeLessThan(1e-6)
        for (const l of getLighthouses(seed)) expect(heightParts(seed, l.x, l.z).gainMove, `seed ${seed} lighthouse`).toBeLessThan(1e-6)
      } finally { setPads([]) }
    }
  })

  it('the still ramp fits inside the rifts\' bin reach (48 m past the lip)', () => {
    expect(TUNING.sand.stillRamp).toBeLessThanOrEqual(48)
  })
})
