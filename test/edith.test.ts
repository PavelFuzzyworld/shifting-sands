// Q715 slice 1 (Edith, Harold's statue): her place per seed and the slow sand swell that shows her only when its low point meets a normal
// dune trough (src/sim/edith.ts; terrain.ts heightAtTime and src/sim/sandMesh.ts subtract it). At rest nothing changes.
import { describe, expect, it } from 'vitest'
import { haroldVillageIndex } from '../src/sim/cast.ts'
import { dunePeriod, edithDip, edithFindCount, edithReentryCount, edithShown, edithSite, edithSwell, edithWeight, firstPeak, nearEdith, nextPeak, swellPeriod, type EdithSite } from '../src/sim/edith.ts'
import { emptyFinds, scatterFinds, uncoverAfterStorm } from '../src/sim/finds.ts'
import { layoutTile } from '../src/sim/props.ts'
import { getRoutes, inLane, isOpenBoat, laneSegments, worldSeedFor } from '../src/sim/routes.ts'
import { chunkSand, sandHeightsInto } from '../src/sim/sandMesh.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { coverAt, duneProfile, heightAtRest, heightAtTime, heightParts, MAX_HEIGHT, sandPhaseAt, setPads, setTerrainOverride, settledGround } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld, resetWorldCache } from '../src/sim/world.ts'

const E = TUNING.edith
const SEEDS = [...new Set([1, 2, 3, 4, 5, worldSeedFor(1)])]
const siteOf = (seed: number): EdithSite => { setPads(getWorld(seed).pads); const s = edithSite(seed); expect(s, `seed ${seed}`).toBeDefined(); return s! }
/** The ground without the swell (the Q681 formula from the parts). */
const swellFree = (seed: number, x: number, z: number, t: number): number => {
  const p = heightParts(seed, x, z)
  return Math.min(MAX_HEIGHT, p.base + p.gainStill * duneProfile(p.phase0) + p.gainMove * duneProfile(p.phase0 - sandPhaseAt(t)))
}
/** Runs of sand time (1 s steps) where she shows at all, with the most of her shown in each. */
function runs(seed: number, s: EdithSite, from: number, to: number): { a: number; b: number; max: number; long: number }[] {
  const out: { a: number; b: number; max: number; long: number }[] = []
  let cur: { a: number; b: number; max: number; long: number } | undefined
  for (let t = from; t <= to; t++) {
    const sh = edithShown(s, heightAtTime(seed, s.x, s.z, t))
    if (sh > 0) { cur ??= { a: t, b: t, max: 0, long: 0 }; cur.b = t; cur.max = Math.max(cur.max, sh); if (sh >= 0.5) cur.long++ }
    else if (cur) { out.push(cur); cur = undefined }
  }
  if (cur) out.push(cur)
  return out
}

describe('Q715 Edith: her place', () => {
  it('every seed has her, a fair sail from Harold\'s village, off the lanes, away from villages, the home dock, finds and camps, on open, fully drifting dunes', () => {
    for (const seed of SEEDS) {
      const s = siteOf(seed), w = getWorld(seed), h = w.villages[haroldVillageIndex(w.villages)]!.village, half = TUNING.world.size / 2
      const d = Math.hypot(s.x - h.cx, s.z - h.cz)
      expect(d, `seed ${seed}`).toBeGreaterThanOrEqual(E.minDist)
      expect(d, `seed ${seed}`).toBeLessThanOrEqual(E.maxDist)
      expect(isOpenBoat(seed, s.x, s.z)).toBe(true)
      for (const v of w.villages) expect(Math.hypot(v.village.cx - s.x, v.village.cz - s.z)).toBeGreaterThanOrEqual(E.villageClear[E.villageClear.length - 1]!)
      expect(inLane(laneSegments(getRoutes(seed), -half, -half, half, half, 0), s.x, s.z, E.laneClear[E.laneClear.length - 1]!)).toBe(false)
      expect(Math.hypot(w.villages[0]!.village.dock.x - s.x, w.villages[0]!.village.dock.z - s.z)).toBeGreaterThanOrEqual(TUNING.finds.homeClear)
      for (const f of scatterFinds(seed)) expect(Math.hypot(f.x - s.x, f.z - s.z)).toBeGreaterThanOrEqual(E.findClear)
      for (const c of strandedSites(seed)) expect(Math.hypot(c.x - s.x, c.z - s.z)).toBeGreaterThanOrEqual(E.reach + TUNING.sand.campStill + TUNING.sand.stillRamp)
      for (const r of [0, E.inner, E.reach]) for (let i = 0; i < 8; i++) {
        const p = heightParts(seed, s.x + Math.cos(i * Math.PI / 4) * r, s.z + Math.sin(i * Math.PI / 4) * r)
        expect(p.gainStill).toBeLessThan(1e-6)
        expect(p.gainMove).toBeGreaterThanOrEqual(E.fullDrift)
      }
      // her head under the lowest the normal dunes ever leave there
      expect(s.top).toBeCloseTo(heightParts(seed, s.x, s.z).base - E.under, 6)
      expect(s.base).toBeCloseTo(s.top - E.height, 6)
    }
  })

  it('nothing laid out in her bowl: no prop where the swell takes more than propSwell from under it', () => {
    for (const seed of SEEDS) {
      const s = siteOf(seed), centres = getWorld(seed).villages.map((v) => v.village), T = TUNING.props.tile
      for (let tx = Math.floor((s.x - E.reach) / T); tx <= Math.floor((s.x + E.reach) / T); tx++) for (let tz = Math.floor((s.z - E.reach) / T); tz <= Math.floor((s.z + E.reach) / T); tz++) {
        const t = layoutTile(seed, tx, tz, centres)
        for (const p of [...t.props, ...t.mounds]) expect(E.depth * edithWeight(Math.hypot(p.x - s.x, p.z - s.z))).toBeLessThanOrEqual(E.propSwell)
        for (const c of t.colliders) expect(E.depth * edithWeight(Math.max(0, Math.hypot(c.x - s.x, c.z - s.z) - c.r))).toBeLessThanOrEqual(E.propSwell)
      }
    }
  })

  it('is found once per seed, and no height read ever came back into the search', () => {
    siteOf(1); const s = edithSite(1, true)!, n = edithFindCount() // (fresh: an earlier test's getWorld for another seed rebuilt world 1, which a lookup notices)
    for (let i = 0; i < 3000; i++) heightAtTime(1, s.x + (i % 50), s.z, 1000 + i)
    expect(edithSite(1)).toBe(s)
    expect(edithFindCount()).toBe(n)
    expect(edithReentryCount()).toBe(0)
  })

  it('is found again after the world is rebuilt (a fresh lookup), at the same place: it depends on the seed and the tuning only', () => {
    const s = siteOf(3), n = edithFindCount()
    resetWorldCache()
    const again = edithSite(3, true)
    expect(edithFindCount()).toBe(n + 1)
    expect(again).toEqual(s)
    setPads([])
    resetWorldCache()
    expect(edithSite(3, true)).toEqual(s) // (with no village pads in force)
  })

  it('storm finds are never dropped in her bowl', () => {
    const seed = 1, s = siteOf(seed), st = emptyFinds()
    for (let id = 0; id < 40; id++) uncoverAfterStorm(seed, st, { id, bornX: s.x - 400, bornZ: s.z + (id - 20) * 3, x: s.x + 400, z: s.z - (id - 20) * 3, radius: 60 })
    expect(st.storm.length).toBeGreaterThan(0)
    for (const f of st.storm) expect(nearEdith(seed, f.x, f.z)).toBe(false)
  })
})

describe('Q715 Edith: the swell', () => {
  it('is 0 at rest and at sand time 0: the world as it was made is unchanged', () => {
    for (const seed of SEEDS) {
      const s = siteOf(seed)
      expect(edithDip(s, 0)).toBe(0)
      expect(edithSwell(seed, s.x, s.z, 0)).toBe(0)
      for (const [dx, dz] of [[0, 0], [5, 3], [30, -20]] as const) expect(heightAtTime(seed, s.x + dx, s.z + dz, 0)).toBe(heightAtRest(seed, s.x + dx, s.z + dz))
    }
  })

  it('outside her reach the ground is the plain drifting dunes; inside it the swell comes off them', () => {
    for (const seed of SEEDS) {
      const s = siteOf(seed), t = firstPeak(s)
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8, x = s.x + Math.cos(a) * (E.reach + 1 + i), z = s.z + Math.sin(a) * (E.reach + 1 + i)
        expect(heightAtTime(seed, x, z, t)).toBeCloseTo(swellFree(seed, x, z, t), 9)
      }
      for (const r of [0, 5, E.inner, 25, 40]) {
        const x = s.x + r, z = s.z
        expect(heightAtTime(seed, x, z, t)).toBeCloseTo(swellFree(seed, x, z, t) - E.depth * edithWeight(r), 9)
      }
    }
  })

  it('every swell low point lands on a normal trough at her centre', () => {
    for (const seed of SEEDS) {
      const s = siteOf(seed), ph = heightParts(seed, s.x, s.z).phase0
      for (let k = 0; k < 4; k++) {
        const t = firstPeak(s) + k * swellPeriod(), p = ph - sandPhaseAt(t)
        expect(Math.abs(p - Math.round(p))).toBeLessThan(1e-9)
        expect(edithDip(s, t)).toBeCloseTo(1, 9)
        expect(nextPeak(s, t - 1)).toBeCloseTo(t, 6)
      }
      expect(firstPeak(s)).toBeGreaterThanOrEqual(dunePeriod()) // (after the ramp)
    }
  })

  it('she stands out (half of her or more) once every swell period (after the ramp) for 90-300 s, P apart, with exactly two head peeks between; never floats', () => {
    for (const seed of SEEDS) {
      const s = siteOf(seed), P = swellPeriod(), t0 = firstPeak(s)
      const end = Math.ceil(t0 + 4.5 * P), all = runs(seed, s, 0, end)
      const big = all.filter((r) => r.max >= 0.5 && r.a > dunePeriod() && r.b < end) // (once the ramp is done: the swell is periodic)
      expect(big.length, `seed ${seed}`).toBeGreaterThanOrEqual(3)
      for (const r of big) { expect(r.long).toBeGreaterThanOrEqual(90); expect(r.long).toBeLessThanOrEqual(300) }
      for (let k = 1; k < big.length; k++) {
        expect(Math.abs((big[k]!.a + big[k]!.b) / 2 - (big[k - 1]!.a + big[k - 1]!.b) / 2 - P), `seed ${seed}`).toBeLessThanOrEqual(4)
        const between = all.filter((r) => r.a > big[k - 1]!.b && r.b < big[k]!.a)
        expect(between.length, `seed ${seed} gap ${k}`).toBe(2)
        for (const r of between) { expect(r.max).toBeLessThan(0.5); expect(r.max).toBeGreaterThan(E.peekShow) }
        for (const r of between) { let above = 0; for (let t = r.a; t <= r.b; t++) if (edithShown(s, heightAtTime(seed, s.x, s.z, t)) >= E.peekShow) above++; expect(above, `seed ${seed} peek`).toBeGreaterThanOrEqual(30) } // (Q715 S2: a head peek stays above peekShow long enough for the twice-a-second check to see it)
      }
      for (let t = 0; t < t0 + 2 * P; t += 7) expect(heightAtTime(seed, s.x, s.z, t)).toBeGreaterThanOrEqual(s.base + 1 - 1e-6)
    }
  })

  it('a scene\'s plain dunes have no swell', () => {
    const s = siteOf(1), t = firstPeak(s)
    setTerrainOverride({ biome: 'dunes' })
    try { expect(heightAtTime(1, s.x, s.z, t)).toBeCloseTo(swellFree(1, s.x, s.z, t), 9) } finally { setTerrainOverride(undefined) }
  })

  it('a wreck sunk in the bowl while the swell is high stays uncovered until sand comes back over it (it settles only as deep as the swell has gone since)', () => {
    for (const seed of [1, 2]) {
      const s = siteOf(seed), P = swellPeriod(), mid = firstPeak(s) + P / 2 // (the swell at its least)
      for (const t0 of [mid, mid + 300]) for (const r of [0, 12, 30]) {
        const x = s.x + r, z = s.z
        // dropped now: exactly on the live ground, no cover
        expect(coverAt(seed, x, z, t0, t0)).toBeCloseTo(0, 9)
        // a little later: covered only as much as the normal sand rose there, minus nothing from a swell that only went down
        for (const dt of [5, 30]) expect(coverAt(seed, x, z, t0, t0 + dt)).toBeLessThanOrEqual(Math.max(0, swellFree(seed, x, z, t0 + dt) - Math.min(swellFree(seed, x, z, t0), swellFree(seed, x, z, t0 + dt))) + 1e-6)
      }
    }
  })

  it('a heavy item in the bowl settles as low as the swell ever takes the sand (never above the live ground)', () => {
    const seed = 1, s = siteOf(seed)
    for (let t = 100; t < firstPeak(s) + swellPeriod(); t += 97) for (const r of [0, 15, 30]) {
      expect(settledGround(seed, s.x + r, s.z, 0, t)).toBeLessThanOrEqual(heightAtTime(seed, s.x + r, s.z, t) + 1e-9)
    }
  })

  it('a drawn chunk over her bowl re-meshes to exactly heightAtTime (sandMesh carries the swell)', () => {
    for (const seed of [1, 2]) {
      const s = siteOf(seed), n = 32, step = 2, x0 = s.x - 30, z0 = s.z - 30
      const c = chunkSand(seed, x0, z0, n, step)
      expect(c.drifts).toBe(true)
      expect(c.sw).toBeDefined()
      for (const t of [0, firstPeak(s), firstPeak(s) + 400]) {
        const h = sandHeightsInto(c, t, new Float64Array((n + 1) * (n + 1)))
        for (let r = 0; r <= n; r += 4) for (let k = 0; k <= n; k += 4) expect(h[r * (n + 1) + k]!).toBeCloseTo(heightAtTime(seed, x0 + k * step, z0 + r * step, t), 6)
      }
    }
  })
})
