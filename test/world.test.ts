import { afterEach, describe, expect, it } from 'vitest'
import { BIOMES, BIOME_COUNT, GRID, biomeSeeds, biomeWeightsAt, dominantBiome } from '../src/sim/biomes.ts'
import { buildWorld, getWorld, homeWorld, activeVillages, placeVillages, villageNames, biomeSpot, rimSpot } from '../src/sim/world.ts'
import { islandAt } from '../src/sim/islands.ts'
import { riftColliders } from '../src/sim/rifts.ts'
import { DOCK_SLOTS, HOME, layoutSeed, layoutVillage } from '../src/sim/village.ts'
import { discover, newDiscovery } from '../src/sim/discovery.ts'
import { MAX_HEIGHT, heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { applyRim, rimRise } from '../src/sim/rim.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { SCENES, runScene, sceneByName } from '../src/sim/testScenes.ts'
import { hitPulse } from '../src/input/shipHaptics.ts'
import { TUNING } from '../src/sim/tuning.ts'

afterEach(() => { setPads([]); setTerrainOverride(undefined) })

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const HALF = TUNING.world.size / 2

describe('biomes', () => {
  it('have 14 seeds inside the world, home is dunes', () => {
    for (const seed of SEEDS) {
      const seeds = biomeSeeds(seed)
      expect(seeds).toHaveLength(14)
      for (const s of seeds) { expect(Math.abs(s.x)).toBeLessThan(HALF); expect(Math.abs(s.z)).toBeLessThan(HALF) }
      expect(dominantBiome(seed, HOME.cx, HOME.cz)).toBe('dunes')
    }
  })
  it('weights are in 0..1, sum to 1 and are deterministic', () => {
    for (const seed of [1, 2, 3]) {
      for (let i = 0; i < 300; i++) {
        const x = ((i * 53) % 1700) - 850, z = ((i * 97) % 1700) - 850
        const w = biomeWeightsAt(seed, x, z, [0, 0, 0, 0])
        expect(w).toHaveLength(BIOME_COUNT)
        expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4)
        for (const v of w) { expect(v).toBeGreaterThanOrEqual(-1e-6); expect(v).toBeLessThanOrEqual(1 + 1e-6) }
        expect(biomeWeightsAt(seed, x, z, [0, 0, 0, 0])).toEqual(w)
      }
    }
    expect(biomeSeeds(1)).toEqual(biomeSeeds(1))
    expect(biomeSeeds(1)).not.toEqual(biomeSeeds(2))
  })
  it('every biome is found within the world (nearly full weight somewhere), for every seed', () => {
    for (const seed of SEEDS) {
      const best = [0, 0, 0, 0]
      const w = [0, 0, 0, 0]
      for (let x = -HALF + 100; x <= HALF - 100; x += 24)
        for (let z = -HALF + 100; z <= HALF - 100; z += 24) {
          biomeWeightsAt(seed, x, z, w)
          for (let k = 0; k < 4; k++) best[k] = Math.max(best[k]!, w[k]!)
        }
      BIOMES.forEach((b, k) => expect(best[k], `seed ${seed} ${b}`).toBeGreaterThan(0.95))
    }
  })
  it('blend across edges: weights vary smoothly (no jump bigger than 0.35 per 8 m step)', () => {
    const a = [0, 0, 0, 0], b = [0, 0, 0, 0]
    for (let x = -700; x < 700; x += 8) {
      biomeWeightsAt(2, x, 100, a); biomeWeightsAt(2, x + 8, 100, b)
      for (let k = 0; k < 4; k++) expect(Math.abs(a[k]! - b[k]!)).toBeLessThan(0.35)
    }
    expect(GRID).toBe(192)
  })
  it('the biome heights differ in character: flats low, badlands tall terraces, green rolling', () => {
    const stats = (b: string) => {
      const hs: number[] = []
      const w = [0, 0, 0, 0]
      for (let x = -600; x <= 600; x += 8) for (let z = -600; z <= 600; z += 8) { biomeWeightsAt(1, x, z, w); if (w[BIOMES.indexOf(b as never)]! > 0.97 && !islandAt(1, x, z)) hs.push(heightAt(1, x, z)) }
      hs.sort((p, q) => p - q)
      return { n: hs.length, min: hs[0]!, max: hs[hs.length - 1]! }
    }
    expect(stats('flats').max).toBeLessThan(3)
    expect(stats('badlands').max).toBeGreaterThan(12)
    expect(stats('green').max).toBeGreaterThan(5)
    expect(stats('dunes').max).toBeGreaterThan(8)
    for (const b of BIOMES) expect(stats(b).n, b).toBeGreaterThan(50)
  })
  it("`biome: 'dunes'` ignores the biomes and the rim", () => {
    setTerrainOverride({ biome: 'dunes' })
    const dunes = heightAt(1, 700, 0), far = heightAt(1, 1200, 0)
    setTerrainOverride(undefined)
    expect(heightAt(1, 1200, 0)).toBeGreaterThan(far + 5) // the rim
    expect(dunes).toBeLessThan(13)
  })
})

describe('villages', () => {
  it('there are 5-6, home first at (0, 300), spaced >= 350 m, inside the rim margin, deterministic', () => {
    for (const seed of SEEDS) {
      const w = buildWorld(seed)
      expect(w.villages.length).toBeGreaterThanOrEqual(5)
      expect(w.villages.length).toBeLessThanOrEqual(6)
      expect([w.villages[0]!.village.cx, w.villages[0]!.village.cz]).toEqual([0, 300])
      for (const [i, a] of w.villages.entries()) {
        expect(Math.max(Math.abs(a.village.cx), Math.abs(a.village.cz))).toBeLessThanOrEqual(HALF - TUNING.world.villageMargin)
        for (const b of w.villages.slice(i + 1)) expect(Math.hypot(a.village.cx - b.village.cx, a.village.cz - b.village.cz), `seed ${seed}`).toBeGreaterThanOrEqual(TUNING.world.villageSpacing)
      }
      expect(new Set(w.villages.map((v) => v.name)).size).toBe(w.villages.length)
      expect(buildWorld(seed).villages.map((v) => [v.name, v.village.cx, v.village.cz])).toEqual(w.villages.map((v) => [v.name, v.village.cx, v.village.cz]))
    }
  })
  it('the home village is the slice-1 village, and the other harbors face the centre (open ground)', () => {
    const w = buildWorld(1)
    expect(w.villages[0]!.village).toEqual(layoutVillage(layoutSeed(1, 0), HOME.cx, HOME.cz, HOME.harbor, DOCK_SLOTS, placeVillages(1)[0]!.spec)) // (Q821: the home village is a medium: its spec from placeVillages; `homeVillage` is still the legacy small one the layout tests use)
    expect(w.villages[0]!.village.size).toBe('M'); expect(w.villages[0]!.village.docks).toHaveLength(2)
    expect(homeWorld(1).villages).toHaveLength(1)
    for (const v of w.villages.slice(1)) {
      const toCentre = [-v.village.cx, -v.village.cz], d = Math.hypot(toCentre[0]!, toCentre[1]!)
      expect((v.village.harbor[0] * toCentre[0]! + v.village.harbor[1] * toCentre[1]!) / d).toBeGreaterThan(0.8)
    }
  })
  it('no solid things overlap, across villages too (wall pieces may overlap each other)', () => {
    for (const seed of [1, 2, 3, 4]) {
      const cs = buildWorld(seed).colliders.filter((c) => c.kind !== 'wall' && c.kind !== 'rift') // (a rift's circles overlap on purpose: a chain)
      for (let i = 0; i < cs.length; i++)
        for (let j = i + 1; j < cs.length; j++)
          expect(Math.hypot(cs[i]!.x - cs[j]!.x, cs[i]!.z - cs[j]!.z)).toBeGreaterThanOrEqual(cs[i]!.r + cs[j]!.r - 0.01)
    }
  })
  it('every village has its own flat pad and its colliders are in the one hash', () => {
    const w = buildWorld(1)
    expect(w.pads).toHaveLength(w.villages.length)
    expect(w.hash.all).toHaveLength(w.villages.reduce((n, v) => n + v.village.colliders.length, 0) + riftColliders(1).length)
    setPads(w.pads)
    for (const v of w.villages) expect(heightAt(1, v.village.cx + 10, v.village.cz - 7)).toBeCloseTo(TUNING.village.baseHeight, 9)
  })
  it('never stand on or beside badlands: the pad is not in a pit (slope within 30-75 m of a centre stays sailable), for seeds 1-8; every seed still gets 5-6', () => {
    for (const seed of SEEDS) {
      const w = buildWorld(seed)
      expect(w.villages.length, `seed ${seed}`).toBeGreaterThanOrEqual(5)
      expect(w.villages.length).toBeLessThanOrEqual(6)
      setPads(w.pads)
      let max = 0
      for (const v of w.villages) {
        expect(v.biome).not.toBe('badlands')
        for (let r = 30; r <= 75; r += 3)
          for (let a = 0; a < 24; a++) {
            const x = v.village.cx + Math.cos(a * Math.PI / 12) * r, z = v.village.cz + Math.sin(a * Math.PI / 12) * r
            max = Math.max(max, Math.hypot((heightAt(seed, x + 1, z) - heightAt(seed, x - 1, z)) / 2, (heightAt(seed, x, z + 1) - heightAt(seed, x, z - 1)) / 2))
          }
      }
      setPads([])
      expect(max, `seed ${seed}`).toBeLessThanOrEqual(0.46)
    }
  })
  it('names are deterministic and distinct', () => {
    expect(villageNames(1, 6)).toEqual(villageNames(1, 6))
    expect(new Set(villageNames(3, 6)).size).toBe(6)
    expect(placeVillages(1)).toEqual(placeVillages(1))
  })
})

describe('lazy village models: which villages are alive', () => {
  const centres = [{ cx: 0, cz: 0 }, { cx: 1000, cz: 0 }]
  it('loads within 600 m, keeps within 700 m, releases beyond', () => {
    let alive = activeVillages(new Set(), 0, 0, centres)
    expect([...alive]).toEqual([0])
    alive = activeVillages(alive, 650, 0, centres) // 650 from #0 (kept), 350 from #1 (loaded)
    expect([...alive].sort()).toEqual([0, 1])
    alive = activeVillages(alive, 800, 0, centres) // 800 from #0: released
    expect([...alive]).toEqual([1])
    expect([...activeVillages(new Set(), 650, 0, centres)]).toEqual([1]) // not alive before: needs < 600
  })
})

describe('discovery', () => {
  it('fires once per village', () => {
    const w = buildWorld(1)
    const centres = w.villages.map((v) => v.village)
    const d = newDiscovery([0])
    expect(discover(d, centres, centres[0]!.cx, centres[0]!.cz)).toEqual([]) // home already known
    const t = centres[2]!
    expect(discover(d, centres, t.cx + 200, t.cz)).toEqual([])
    expect(discover(d, centres, t.cx + 50, t.cz)).toEqual([2])
    expect(discover(d, centres, t.cx, t.cz)).toEqual([])
    expect(d.found).toEqual([0, 2])
  })
})

describe('the rim', () => {
  const drive = (x: number, z: number, heading: number, gear: number, seconds: number) => {
    const s = newShip(x, z, heading)
    s.gear = s.fromGear = gear
    let maxOut = 0, minSpeedAfter = Infinity, maxImpact = 0, top = 0
    for (let i = 0; i < 60 * seconds; i++) {
      stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 0, dz: 0, speed: 0 }, 1, 1 / 60)
      maxOut = Math.max(maxOut, Math.abs(s.x), Math.abs(s.z))
      maxImpact = Math.max(maxImpact, s.impact)
      top = Math.max(top, speedOf(s))
      if (Math.max(Math.abs(s.x), Math.abs(s.z)) > HALF - TUNING.world.rimPushZone) minSpeedAfter = Math.min(minSpeedAfter, speedOf(s))
    }
    return { s, maxOut, maxImpact, top, minSpeedAfter }
  }
  it('rises toward the edge and stays high beyond it', () => {
    expect(rimRise(0, 0)).toBe(0)
    expect(rimRise(HALF - TUNING.world.rimWidth, 0)).toBe(0)
    expect(rimRise(HALF, 0)).toBeCloseTo(TUNING.world.rimHeight, 6)
    expect(rimRise(HALF + 500, 0)).toBeCloseTo(TUNING.world.rimHeight, 6)
    expect(heightAt(1, 0, HALF + 100)).toBeGreaterThan(TUNING.world.rimHeight)
    expect(heightAt(1, 0, HALF + 100)).toBeLessThanOrEqual(MAX_HEIGHT)
  })
  it('a ship driven at the rim at top speed (all four sides) never leaves the world and loses speed', () => {
    for (const [x, z, heading] of [[0, 0, Math.PI], [0, 0, 0], [0, 0, Math.PI / 2], [0, 0, -Math.PI / 2], [-500, 400, Math.PI]] as const) {
      const r = drive(x, z, heading, 4, 120)
      expect(Math.max(Math.abs(r.s.x), Math.abs(r.s.z))).toBeLessThanOrEqual(HALF - TUNING.world.rimClearance + 1e-6)
      expect(r.maxOut).toBeLessThanOrEqual(HALF - TUNING.world.rimClearance + 1e-6)
      expect(r.top).toBeGreaterThan(20) // it did reach speed
      expect(r.minSpeedAfter).toBeLessThan(r.top * 0.6) // and lost most of it at the edge
    }
  })
  it('reports a hit impact (for the rumble pulse) while pushing back, not far from the edge', () => {
    const r = drive(0, 0, Math.PI, 4, 120)
    expect(r.maxImpact).toBeGreaterThan(TUNING.collision.rumbleMin)
    expect(hitPulse(r.maxImpact, 10, { lastT: -1 }, false)).not.toBeNull()
    const inside = newShip(0, 0, 0)
    expect(applyRim(inside, 1 / 60)).toBe(0)
  })
  it('a plain-dunes scene override has no rim terrain and no push: the ship goes past the edge', () => {
    setTerrainOverride({ biome: 'dunes' })
    const s = newShip(0, HALF - 100, Math.PI)
    s.gear = s.fromGear = 3
    s.vz = 15
    for (let i = 0; i < 60 * 15; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 0, dz: 0, speed: 0 }, 1, 1 / 60)
    expect(s.z).toBeGreaterThan(HALF + 20)
    expect(s.impact).toBe(0)
  })
  it('the corners hold too: diagonal at top speed stays inside', () => {
    const s = newShip(0, 0, Math.PI * 0.75)
    s.gear = s.fromGear = 4
    for (let i = 0; i < 60 * 120; i++) {
      stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 0, dz: 0, speed: 0 }, 1, 1 / 60)
      expect(Math.max(Math.abs(s.x), Math.abs(s.z))).toBeLessThanOrEqual(HALF)
    }
  })
})

describe('biome and rim scenes', () => {
  it('exist, are listed, deterministic, and start inside their biome (rim: facing the edge, clear of villages)', () => {
    for (const [name, biome] of [['biome-dunes', 'dunes'], ['biome-flats', 'flats'], ['biome-badlands', 'badlands'], ['biome-green', 'green']] as const) {
      const sc = sceneByName(name)!
      expect(SCENES).toContain(sc)
      const p = biomeSpot(getWorld(sc.seed), biome)
      expect(biomeWeightsAt(sc.seed, p.x, p.z)[BIOMES.indexOf(biome)], name).toBeGreaterThan(0.9)
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(HALF - 200)
      const r = runScene(sc, 20)
      expect(runScene(sc, 20)).toEqual(r)
      expect(Number.isFinite(r.final.x)).toBe(true)
      expect(r.progress).toBeGreaterThan(50)
    }
    const rim = sceneByName('rim')!
    const p = rimSpot(getWorld(rim.seed))
    for (const v of getWorld(rim.seed).villages) expect(Math.hypot(v.village.cx - p.x, v.village.cz - p.z)).toBeGreaterThan(150)
    const r = runScene(rim, 60)
    expect(Math.abs(r.final.z)).toBeLessThanOrEqual(HALF)
    expect(r.final.z).toBeGreaterThan(HALF - TUNING.world.rimPushZone - 60) // it got to the edge
  })
  it('scene runs leave no pads or override behind', () => {
    const before = [heightAt(1, 0, 300), heightAt(1, 40, 40)]
    runScene(sceneByName('rim')!, 5)
    runScene(sceneByName('drive-dunes')!, 5) // a biome: 'dunes' scene
    runScene(sceneByName('village-home')!, 5)
    expect([heightAt(1, 0, 300), heightAt(1, 40, 40)]).toEqual(before)
  })
})
