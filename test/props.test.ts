import { afterEach, describe, expect, it } from 'vitest'
import { BIOMES, biomeWeightsAt } from '../src/sim/biomes.ts'
import { addColliders, buildHash, hullCentres, layered, nearby, removeColliders } from '../src/sim/collision.ts'
import { PROP_KINDS, PROP_MODELS, densityAt, isClear, layoutTile, newPropStream, solidPart, spacingRadius, updatePropStream, clearPropStream, type PropKind, type PropTile } from '../src/sim/props.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { forward, newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { SCENES, runScene, sceneByName } from '../src/sim/testScenes.ts'
import { heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { biomeSpot, getWorld } from '../src/sim/world.ts'
import { hitPulse } from '../src/input/shipHaptics.ts'
import { TUNING } from '../src/sim/tuning.ts'

afterEach(() => { setPads([]); setTerrainOverride(undefined) })

const T = TUNING.props.tile
const world = getWorld(1)
const centres = world.villages.map((v) => v.village)
const HALF = TUNING.world.size / 2
const TILES = [-4, -3, -2, -1, 0, 1, 2, 3]
const allTiles = (seed = 1): PropTile[] => TILES.flatMap((tx) => TILES.map((tz) => layoutTile(seed, tx, tz, centres)))

describe('props: layout', () => {
  it('is deterministic for the same seed and tile, and differs between seeds and tiles', () => {
    const a = layoutTile(1, 2, -1, centres), b = layoutTile(1, 2, -1, centres)
    expect(a).toEqual(b)
    expect(a.props.length).toBeGreaterThan(0)
    expect(layoutTile(2, 2, -1, centres).props).not.toEqual(a.props)
    expect(layoutTile(1, 1, -1, centres).props).not.toEqual(a.props)
  })
  it('lays tiles out independently of the order they are asked for', () => {
    const first = layoutTile(1, 0, 0, centres)
    layoutTile(1, 1, 1, centres)
    expect(layoutTile(1, 0, 0, centres)).toEqual(first)
  })
  it('only uses models that have a footprint, and every prop sits inside its own tile', () => {
    for (const m of PROP_MODELS) expect(MODEL_FOOTPRINTS[m], m).toBeDefined()
    for (const t of allTiles()) for (const p of t.props) {
      const r = spacingRadius(p.model)
      expect(p.x - r).toBeGreaterThanOrEqual(t.tx * T - 1e-9)
      expect(p.x + r).toBeLessThanOrEqual((t.tx + 1) * T + 1e-9)
      expect(p.z - r).toBeGreaterThanOrEqual(t.tz * T - 1e-9)
      expect(p.z + r).toBeLessThanOrEqual((t.tz + 1) * T + 1e-9)
    }
  })
  it('no two props overlap, inside a tile or across tile borders (whole world, two seeds)', () => {
    for (const seed of [1, 2]) {
      const c = getWorld(seed).villages.map((v) => v.village)
      const tiles = TILES.flatMap((tx) => TILES.map((tz) => layoutTile(seed, tx, tz, c)))
      const byKey = new Map(tiles.map((t) => [t.key, t]))
      for (const t of tiles)
        for (let dx = -1; dx <= 1; dx++)
          for (let dz = -1; dz <= 1; dz++) {
            const o = byKey.get(`${t.tx + dx},${t.tz + dz}`)
            if (!o) continue
            for (const p of t.props) for (const q of o.props) {
              if (p === q) continue
              expect(Math.hypot(p.x - q.x, p.z - q.z), `${p.model} vs ${q.model}`).toBeGreaterThanOrEqual(spacingRadius(p.model) + spacingRadius(q.model) - 1e-9)
            }
          }
    }
  })
  it('keeps clear of every village (pad and blend) and of the rim ramp', () => {
    setPads(world.pads)
    const keep = TUNING.village.padRadius + TUNING.village.padBlend
    let n = 0
    for (const t of allTiles()) for (const p of t.props) {
      n++
      const r = spacingRadius(p.model)
      for (const v of centres) expect(Math.hypot(v.cx - p.x, v.cz - p.z)).toBeGreaterThanOrEqual(keep + r - 1e-9)
      expect(Math.max(Math.abs(p.x), Math.abs(p.z)) + r).toBeLessThanOrEqual(HALF - TUNING.world.rimWidth + 1e-9)
    }
    expect(n).toBeGreaterThan(500)
    expect(isClear(centres[0]!.cx + 10, centres[0]!.cz, 1, centres)).toBe(false)
    expect(isClear(HALF - 20, 0, 1, centres)).toBe(false)
  })
  it('puts props on the ground (rocks a little into it)', () => {
    setPads(world.pads)
    for (const t of layoutTile(1, 1, 0, centres).props.concat(layoutTile(1, -2, -2, centres).props)) {
      const h = heightAt(1, t.x, t.z)
      if (t.kind === 'rocks' || t.kind === 'rocksSand') expect(t.y).toBeLessThanOrEqual(h - 0.1 + 1e-9)
      else expect(Math.abs(t.y - h)).toBeLessThanOrEqual(0.05 + 1e-9)
    }
  })
  it('only rocks and palm trunks are solid: one collider each, none for grass and patches', () => {
    for (const t of allTiles()) {
      const solid = t.props.filter((p) => solidPart(p.model))
      expect(t.colliders).toHaveLength(solid.length)
      for (const p of t.props) expect(!!solidPart(p.model), p.model).toBe(p.model.startsWith('rocks-') || p.model.startsWith('palm-'))
    }
    expect(solidPart('grass')).toBeUndefined()
    expect(solidPart('patch-sand')).toBeUndefined()
    expect(solidPart('rocks-a')!.r).toBeGreaterThan(1)
  })
})

describe('props: density per biome', () => {
  const counts = (): Record<(typeof BIOMES)[number], Record<PropKind, number>> => {
    const out = Object.fromEntries(BIOMES.map((b) => [b, Object.fromEntries(PROP_KINDS.map((k) => [k, 0]))])) as Record<(typeof BIOMES)[number], Record<PropKind, number>>
    const w = [0, 0, 0, 0]
    for (const t of allTiles()) for (const p of t.props) {
      biomeWeightsAt(1, p.x, p.z, w)
      const b = w.findIndex((v) => v > 0.999)
      if (b >= 0) out[BIOMES[b]!][p.kind]++
    }
    return out
  }
  it('badlands are rocky, green has palms, grass and green patches, flats have sand patches, dunes are sparse', () => {
    const c = counts()
    expect(c.badlands.rocks).toBeGreaterThan(50)
    expect(c.badlands.rocks).toBeGreaterThan(c.dunes.rocksSand) // although the dunes cover more ground
    expect(c.green.palm).toBeGreaterThan(10)
    expect(c.green.grass).toBeGreaterThan(100)
    expect(c.green.patchGrass).toBeGreaterThan(10)
    expect(c.flats.patchSand).toBeGreaterThan(10)
    expect(c.dunes.rocksSand).toBeGreaterThan(0)
    // Kinds configured as 0 for a biome never appear fully inside it.
    expect(c.dunes.rocks + c.dunes.grass + c.dunes.patchSand + c.dunes.patchGrass).toBe(0)
    expect(c.flats.palm + c.flats.rocks + c.flats.grass + c.flats.patchGrass).toBe(0)
    expect(c.badlands.palm + c.badlands.grass + c.badlands.rocksSand + c.badlands.patchSand + c.badlands.patchGrass).toBe(0)
    expect(c.green.rocks + c.green.rocksSand + c.green.patchSand).toBe(0)
    expect(c.dunes.palm).toBeLessThan(c.green.palm) // palms are rare in the dunes
  })
  it('follows the TUNING table: a density of 0 removes the kind, a higher one adds more', () => {
    const spot = biomeSpot(world, 'badlands')
    const tx = Math.floor(spot.x / T), tz = Math.floor(spot.z / T)
    const rocks = (): number => layoutTile(1, tx, tz, centres).props.filter((p) => p.kind === 'rocks').length
    const saved = [...TUNING.props.densityBadlands]
    try {
      const base = rocks()
      expect(base).toBeGreaterThan(5)
      ;(TUNING.props.densityBadlands as number[])[1] = 0
      expect(rocks()).toBe(0)
      ;(TUNING.props.densityBadlands as number[])[1] = 90
      expect(rocks()).toBeGreaterThan(base)
    } finally {
      ;(TUNING.props.densityBadlands as number[]).splice(0, 6, ...saved)
    }
  })
  it('densityAt blends the biomes by weight', () => {
    const spot = biomeSpot(world, 'badlands')
    expect(densityAt(1, spot.x, spot.z, 'rocks')).toBeGreaterThan(30)
    expect(densityAt(1, spot.x, spot.z, 'palm')).toBe(0)
    const g = biomeSpot(world, 'green')
    expect(densityAt(1, g.x, g.z, 'grass')).toBeGreaterThan(80)
  })
})

describe('props: colliders and the hit', () => {
  it('collision hashes take colliders in and out, and layered hashes search both', () => {
    const a = { x: 0, z: 0, r: 2, kind: 'rock' as const }, b = { x: 50, z: 0, r: 2, kind: 'palm' as const }
    const h = buildHash([a])
    const dyn = buildHash([])
    addColliders(dyn, [b])
    const both = layered(h, dyn)
    expect(nearby(both, 0, 0, 3)).toEqual([a])
    expect(nearby(both, 50, 0, 3)).toEqual([b])
    expect(nearby(h, 50, 0, 3)).toEqual([])
    removeColliders(dyn, [b])
    expect(nearby(both, 50, 0, 3)).toEqual([])
    expect(dyn.all).toHaveLength(0)
    expect(dyn.cells.size).toBe(0)
    expect(h.all).toHaveLength(1)
  })
  it('a ship driven into a rock is stopped, pushed out, and the hit pulse fires', () => {
    const st = newPropStream(1, centres)
    const spot = biomeSpot(world, 'badlands')
    updatePropStream(st, spot.x, spot.z, Infinity)
    setPads(world.pads)
    const hash = layered(world.hash, st.hash)
    const rock = [...st.tiles.values()].flatMap((t) => t.colliders).filter((c) => c.kind === 'rock' && Math.hypot(c.x - spot.x, c.z - spot.z) < 120).sort((p, q) => Math.hypot(p.x - spot.x, p.z - spot.z) - Math.hypot(q.x - spot.x, q.z - spot.z))[0]!
    expect(rock).toBeDefined()
    // Heading 0 faces -z: start 30 m south of the rock (a straight line at it), in gear 2, 8 m/s.
    const s = newShip(rock.x, rock.z + 30, 0)
    s.gear = s.fromGear = 2
    s.vz = -8
    const hit = { lastT: -1 }
    let maxImpact = 0, pulse = null as ReturnType<typeof hitPulse>
    for (let i = 0; i < 60 * 12 && !pulse; i++) {
      stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, 1, 1 / 60, hash)
      maxImpact = Math.max(maxImpact, s.impact)
      pulse = hitPulse(s.impact, i / 60, hit, false)
    }
    expect(maxImpact).toBeGreaterThan(TUNING.collision.rumbleMin)
    expect(pulse).not.toBeNull()
    expect(pulse!.strong + pulse!.weak).toBeGreaterThan(0)
    // Pushed out of the rock, and slowed.
    for (const [cx, cz] of hullCentres(s)) expect(Math.hypot(cx - rock.x, cz - rock.z)).toBeGreaterThanOrEqual(TUNING.collision.hullRadius + rock.r - 0.05)
    expect(speedOf(s)).toBeLessThan(8)
  })
  it('streamed tiles add and remove their colliders with the tile', () => {
    const st = newPropStream(1, centres)
    const spot = biomeSpot(world, 'badlands')
    updatePropStream(st, spot.x, spot.z, Infinity)
    expect(st.hash.all.length).toBe([...st.tiles.values()].reduce((n, t) => n + t.colliders.length, 0))
    expect(st.hash.all.length).toBeGreaterThan(20)
    clearPropStream(st)
    expect(st.hash.all).toHaveLength(0)
    expect(st.tiles.size).toBe(0)
  })
})

describe('props: streaming', () => {
  const dist = (t: PropTile, x: number, z: number): number => Math.hypot(Math.max(t.tx * T - x, 0, x - (t.tx + 1) * T), Math.max(t.tz * T - z, 0, z - (t.tz + 1) * T))
  it('builds the tiles within loadRange nearest first, at most `budget` per update', () => {
    const st = newPropStream(1, centres)
    const P = TUNING.props
    const first = updatePropStream(st, 100, 100, 2)
    expect(first.built).toHaveLength(2)
    expect(first.released).toHaveLength(0)
    for (const t of first.built) expect(dist(t, 100, 100)).toBeLessThan(P.loadRange)
    expect(first.built[0]!.tx * T <= 100 && 100 < (first.built[0]!.tx + 1) * T).toBe(true) // the tile under the ship comes first
    let guard = 0
    while (updatePropStream(st, 100, 100, 2).built.length && guard++ < 100);
    expect(st.tiles.size).toBeGreaterThan(10)
    for (const t of st.tiles.values()) expect(dist(t, 100, 100)).toBeLessThan(P.loadRange)
    // Nothing inside the range is missing.
    for (const tx of TILES) for (const tz of TILES) {
      const t = layoutTile(1, tx, tz, centres)
      if (dist(t, 100, 100) < P.loadRange) expect(st.tiles.has(t.key), t.key).toBe(true)
    }
  })
  it('releases tiles beyond releaseRange as the ship moves away, and keeps those in the hysteresis band', () => {
    const st = newPropStream(1, centres)
    const P = TUNING.props
    updatePropStream(st, -500, -500, Infinity)
    const before = st.tiles.size
    expect(before).toBeGreaterThan(5)
    // A small move: still inside releaseRange of the old tiles: nothing released.
    expect(updatePropStream(st, -480, -500, 0).released).toHaveLength(0)
    const r = updatePropStream(st, 400, 400, 0)
    expect(r.released.length).toBe(before)
    expect(st.tiles.size).toBe(0)
    expect(st.hash.all).toHaveLength(0)
    updatePropStream(st, 400, 400, Infinity)
    for (const t of st.tiles.values()) expect(dist(t, 400, 400)).toBeLessThan(P.loadRange)
    const near = updatePropStream(st, 400 + P.releaseRange - P.loadRange - 20, 400, 0)
    expect(near.released).toHaveLength(0)
  })
  it('builds no tiles outside the world', () => {
    const st = newPropStream(1, centres)
    updatePropStream(st, HALF + 600, 0, Infinity)
    expect(st.tiles.size).toBe(0)
    updatePropStream(st, HALF - 100, 0, Infinity)
    for (const t of st.tiles.values()) expect(t.tx * T).toBeLessThan(HALF - TUNING.world.rimWidth)
  })
})

describe('props: scenes', () => {
  it('only the new scenes have props; the older scenes are untouched', () => {
    expect(SCENES.filter((s) => s.props).map((s) => s.name)).toEqual(['rocks', 'green-props', 'palm-grove', 'dawn', 'noon', 'dusk'])
    for (const name of ['drive-flat', 'drive-dunes', 'village-home', 'biome-badlands', 'rim']) expect(sceneByName(name)!.props, name).toBeUndefined()
  })
  it('the rocks scene runs deterministically', () => {
    const sc = sceneByName('rocks')!
    const a = runScene(sc), b = runScene(sc)
    expect(a).toEqual(b)
    expect(Number.isFinite(a.final.x)).toBe(true)
  })
  it('the green-props scene runs', () => {
    const r = runScene(sceneByName('green-props')!)
    expect(Number.isFinite(r.final.x)).toBe(true)
    expect(r.maxSpeed).toBeGreaterThan(2)
  })
  it('forward() matches the heading convention used above', () => {
    expect(forward(0)[1]).toBeLessThan(0)
  })
})
