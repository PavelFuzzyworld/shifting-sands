import { afterEach, describe, expect, it } from 'vitest'
import { BIOMES, biomeWeightsAt } from '../src/sim/biomes.ts'
import { addColliders, buildHash, hullCentres, layered, nearby, removeColliders } from '../src/sim/collision.ts'
import { PROP_KINDS, PROP_MODELS, densityAt, isClear, layoutTile, newPropStream, solidPart, spacingRadius, updatePropStream, clearPropStream, type PropKind, type PropPlacement, type PropTile } from '../src/sim/props.ts'
import { getIslands, islandProps } from '../src/sim/islands.ts'
import { MODEL_CIRCLES, MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { forward, newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { SCENES, runScene, sceneByName } from '../src/sim/testScenes.ts'
import { heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { biomeSpot, getWorld } from '../src/sim/world.ts'
import { hitPulse } from '../src/input/shipHaptics.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { tier } from './soak.ts'
import { strandedSites } from '../src/sim/stranded.ts'

afterEach(() => { setPads([]); setTerrainOverride(undefined) })

const T = TUNING.props.tile
const world = getWorld(1)
const centres = world.villages.map((v) => v.village)
const HALF = TUNING.world.size / 2
const TILES = [-4, -3, -2, -1, 0, 1, 2, 3]
const keyCache = new Map<number, Set<string>[]>()
/** Per island of a seed, the keys (model, x, z) of its props. */
const islandKeySets = (seed: number): Set<string>[] => {
  if (!keyCache.has(seed)) keyCache.set(seed, getIslands(seed).map((i) => new Set(islandProps(i).map((p) => `${p.model},${p.x},${p.z}`))))
  return keyCache.get(seed)!
}
const islandKeys = (seed: number): Set<string> => new Set(islandKeySets(seed).flatMap((k) => [...k]))
const sameIsland = (seed: number, p: { model: string; x: number; z: number }, q: { model: string; x: number; z: number }): boolean =>
  islandKeySets(seed).some((k) => k.has(`${p.model},${p.x},${p.z}`) && k.has(`${q.model},${q.x},${q.z}`))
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
    const ik = islandKeys(1)
    for (const t of allTiles()) for (const p of t.props) {
      if (p.kind === 'forest' || p.kind === 'marina') continue // a forest's props carry their own exact height and may straddle tiles (Q289; forests.test.ts); so do a houseboat village's walkway and houseboats (Q238; marinas.test.ts)
      if (p.scale && ik.has(`${p.model},${p.x},${p.z}`)) continue // an island's big rocks belong to the tile of their centre and may straddle its border
      const r = spacingRadius(p.model) * (p.scale ?? 1)
      expect(p.x - r).toBeGreaterThanOrEqual(t.tx * T - 1e-9)
      expect(p.x + r).toBeLessThanOrEqual((t.tx + 1) * T + 1e-9)
      expect(p.z - r).toBeGreaterThanOrEqual(t.tz * T - 1e-9)
      expect(p.z + r).toBeLessThanOrEqual((t.tz + 1) * T + 1e-9)
    }
  })
  it('no two props overlap, inside a tile or across tile borders (whole world, two seeds; SOAK; else seed 1)', () => {
    for (const seed of tier([1], [1, 2])) {
      const c = getWorld(seed).villages.map((v) => v.village)
      const tiles = TILES.flatMap((tx) => TILES.map((tz) => layoutTile(seed, tx, tz, c)))
      const camps = new Set(strandedSites(seed).flatMap((c) => c.camp.map((q) => `${q.model},${q.x},${q.z}`))) // a camp's props sit close on purpose (fire, pennant, boat), non-solid
      const ik = islandKeys(seed) // built once per seed (it was rebuilt for every pair: too slow once the green islands got their kit props)
      const byKey = new Map(tiles.map((t) => [t.key, t]))
      for (const t of tiles)
        for (let dx = -1; dx <= 1; dx++)
          for (let dz = -1; dz <= 1; dz++) {
            const o = byKey.get(`${t.tx + dx},${t.tz + dz}`)
            if (!o) continue
            for (const p of t.props) for (const q of o.props) {
              if (camps.has(`${p.model},${p.x},${p.z}`) || camps.has(`${q.model},${q.x},${q.z}`)) continue
              if (p.kind === 'arena' || q.kind === 'arena' || p.kind === 'forest' || q.kind === 'forest' || p.kind === 'lighthouse' || q.kind === 'lighthouse' || p.kind === 'marina' || q.kind === 'marina') continue // a rock village's blocks, stairs and dressing sit close on purpose (Q286; outcrops.test.ts); a lighthouse's tower stands on a spire or a plateau on purpose (Q268; lighthouses.test.ts)
              if (p === q || sameIsland(seed, p, q)) continue // both are props of one island: its ring rocks overlap their neighbours by up to 28 % (islands.test.ts)
              if (ik.has(`${p.model},${p.x},${p.z}`) && ik.has(`${q.model},${q.x},${q.z}`)) continue // both are island props: an island's big rocks overlap on purpose (wall, boulders) and may straddle tiles
              expect(Math.hypot(p.x - q.x, p.z - q.z), `${p.model} vs ${q.model}`).toBeGreaterThanOrEqual(spacingRadius(p.model) * (p.scale ?? 1) + spacingRadius(q.model) * (q.scale ?? 1) - 1e-9)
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
      if (t.kind === 'forest') continue // (a forest's trees stand on their own exact height, Q289)
      const h = heightAt(1, t.x, t.z)
      if (t.kind === 'rocks' || t.kind === 'rocksSand') expect(t.y).toBeLessThanOrEqual(h - 0.1 + 1e-9)
      else {
        expect(t.y).toBeLessThanOrEqual(h + 0.05) // palms, grass and patches sink a little into the lowest ground of their foot / footprint
        expect(t.y).toBeGreaterThanOrEqual(h - (t.kind === 'palm' ? 0.6 : 0.5 * MODEL_FOOTPRINTS[t.model]!.size[1] * (t.scale ?? 1)) - 1e-9)
      }
    }
  })
  it('palms and grass sit on the DRAWN ground: within 0.1 m above and 0.5 m below both heightAt and the chunk mesh (2 m grid, interpolated) at the trunk foot, island and scatter alike (seeds 1-6)', () => {
    const mesh = (seed: number, x: number, z: number): number => { // main.ts: chunks of 96 m, 49 samples (2 m), triangles split (i, j+1)-(i+1, j)
      const i = Math.floor(x / 2), j = Math.floor(z / 2), fu = x / 2 - i, fv = z / 2 - j
      const h = (a: number, b: number): number => heightAt(seed, a * 2, b * 2)
      const a = h(i, j), b = h(i, j + 1), c = h(i + 1, j + 1), d = h(i + 1, j)
      return fu + fv <= 1 ? a + fu * (d - a) + fv * (b - a) : c + (1 - fu) * (b - c) + (1 - fv) * (d - c)
    }
    let palms = 0, onIslands = 0, grass = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = getWorld(seed), cs = w.villages.map((v) => v.village)
      setPads(w.pads)
      const keys = islandKeys(seed)
      for (const t of TILES.flatMap((tx) => TILES.map((tz) => layoutTile(seed, tx, tz, cs))))
        for (const p of t.props) {
          if (p.kind === 'grass' || p.kind === 'patchGrass' || p.kind === 'patchSand') expect(p.y, `${p.kind} buried (seed ${seed})`).toBeGreaterThanOrEqual(heightAt(seed, p.x, p.z) - 0.5 * MODEL_FOOTPRINTS[p.model]!.size[1] - 1e-9) // never sunk by more than half its height
          if (p.kind !== 'palm' && p.kind !== 'grass') continue
          const solid = solidPart(p.model)
          const fx = solid ? p.x + solid.ox * Math.cos(p.yaw) : p.x, fz = solid ? p.z - solid.ox * Math.sin(p.yaw) : p.z
          for (const ground of [heightAt(seed, fx, fz), mesh(seed, fx, fz)]) {
            expect(p.y - ground, `${p.kind} seed ${seed}`).toBeLessThanOrEqual(0.1)
            expect(p.y - ground, `${p.kind} seed ${seed}`).toBeGreaterThanOrEqual(-0.5)
          }
          if (p.kind === 'palm') { palms++; if (keys.has(`${p.model},${p.x},${p.z}`)) onIslands++ } else grass++
        }
    }
    expect(palms).toBeGreaterThan(50)
    expect(onIslands).toBeGreaterThan(10)
    expect(grass).toBeGreaterThan(100)
  })
  it('only rocks and palm trunks are solid: one collider each, none for grass and patches', () => {
    for (const t of allTiles()) {
      // Q241 stage 3: a mesa's cubes carry their own face circles (the bottom tier's outer ones: the colliders whose solid prop is a cube), and what stands on a mesa tier (a tent, a pine) has no collider.
      const onTier = (p: PropPlacement): boolean => p.kind === 'kitCliff' || p.kind !== 'rocks' && p.kind !== 'rocksSand' && p.y - heightAt(1, p.x, p.z) > 3 // (a big rock stands on its mound, higher than the ground)
      const solid = t.props.filter((p) => solidPart(p.model) && !onTier(p))
      const cubeCircles = t.solidProps.filter((p) => p.model === 'nature-cliff_block_rock').length
      const arenaCircles = t.solidProps.filter((p) => p.kind === 'arena' || p.kind === 'forest').length // Q286 / Q289: the rock villages' and the forests' ring circles
      const marinaCircles = t.solidProps.filter((p) => p.kind === 'marina').length // Q238: a houseboat village's circles (every hull, every platform)
      const lighthouseCircles = t.solidProps.filter((p) => p.kind === 'lighthouse').length // Q268: a tower on an outcrop has one solid circle (on a mesa or spire the host's own circles cover it)
      expect(lighthouseCircles).toBeLessThanOrEqual(t.props.filter((p) => p.kind === 'lighthouse').length)
      expect(t.colliders).toHaveLength(cubeCircles + arenaCircles + marinaCircles + lighthouseCircles + solid.reduce((n, p) => n + (p.scale && (p.kind === 'rocks' || p.kind === 'rocksSand') ? t.solidProps.filter((q) => q === p).length /* the tight fit's count varies (Pavel 2026-11-14) */ : (p.kind === 'kitRock' || p.kind === 'kitSolid') && MODEL_CIRCLES[p.model] ? MODEL_CIRCLES[p.model]!.length : 1), 0)) // a big rock has MOUND_CIRCLES circles that hug its mound (Q228); a kit boulder / tent the circles fitted to its mesh (Q265)
      for (const p of t.props) expect(!!solidPart(p.model), p.model).toBe(p.model.startsWith('rocks-') || p.model.startsWith('palm-') || p.model.startsWith('nature-tree_') || p.model.startsWith('nature-rock_') || p.model.startsWith('nature-tent_') || p.model.startsWith('nature-log_') || p.model.startsWith('nature-statue_')) // Q241 stage 2: the camp's tent and log stack are solid too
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
    const ik = islandKeys(1)
    for (const t of allTiles()) for (const p of t.props) {
      if (ik.has(`${p.model},${p.x},${p.z}`)) continue // the islands' own props (Q215) are not the biome's scatter
      biomeWeightsAt(1, p.x, p.z, w)
      const b = w.findIndex((v) => v > 0.999)
      if (b >= 0) out[BIOMES[b]!][p.kind]++
    }
    return out
  }
  it('badlands are rocky, green has palms, grass and green patches, flats have sand patches, dunes are sparse', () => {
    const c = counts()
    expect(c.badlands.rocks).toBeGreaterThan(5) // sparse, large rocks (4-10x), each claiming its mound's disc (Q228: was > 8 before the mounds)
    expect(TUNING.props.densityBadlands[1]).toBeGreaterThan(TUNING.props.densityDunes[0]!) // the badlands are the rockiest (counts depend on how much pure ground each biome has)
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
      expect(base).toBeGreaterThan(2)
      ;(TUNING.props.densityBadlands as number[])[1] = 0
      expect(rocks()).toBe(0)
      ;(TUNING.props.densityBadlands as number[])[1] = 30
      expect(rocks()).toBeGreaterThan(base)
    } finally {
      ;(TUNING.props.densityBadlands as number[]).splice(0, 6, ...saved)
    }
  })
  it('densityAt blends the biomes by weight', () => {
    const spot = biomeSpot(world, 'badlands')
    expect(densityAt(1, spot.x, spot.z, 'rocks')).toBeGreaterThan(3)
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
    const rock = [...st.tiles.values()].flatMap((t) => t.colliders).filter((c) => c.kind === 'rock' && !c.occludes && c.r > 3 /* (a tight-fitted rock also has tiny circles in its rim) */ && Math.hypot(c.x - spot.x, c.z - spot.z) < 120).sort((p, q) => Math.hypot(p.x - spot.x, p.z - spot.z) - Math.hypot(q.x - spot.x, q.z - spot.z))[0]!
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
    expect(SCENES.filter((s) => s.props).map((s) => s.name)).toEqual(['rocks', 'green-props', 'palm-grove', 'island-green', 'island-rock', 'island-wooded', 'island-spires', 'island-mesa', 'trade-ship', 'trade-ship-blocked', 'fleet-harbor', 'liner-anchorage', 'skiffs', 'crew-harbor', 'village-life', 'village-night', 'village-docks', 'garden', 'ghost-ship', 'night-fleet', 'stranded', 'rift', 'outcrop', 'outcrop-life', 'marina', 'marina-dock', 'marina-skiff', 'marina-night', 'race-mayor', 'race-start', 'race-run', 'race-missed', 'race-finish', 'photo-mayor', 'photo-show', 'photo-ruins', 'photo-marina', 'photo-rock', 'photo-treehouse', 'trophy-liner', 'trophy-liner-small', 'trophy-rock', 'trophy-island', 'trophy-forest', 'trophy-lighthouse', 'trophy-marina', 'trophy-pay', 'herds-more', 'builder-mayor', 'lighthouse-repair', 'lighthouse-unload', 'operator-mayor', 'nightwatch-light', 'nightwatch-day', 'nightwatch-lit', 'nightwatch-keeper', 'lighthouse-rebuilt', 'lighthouse-rebuilt-lit', 'race-report', 'forest', 'forest-life', 'lighthouse', 'lighthouse-far', 'homecoming', 'homecoming-whole', 'dock-approach', 'dock-approach-busy', 'dock-menu', 'dock-home', 'talk-welcome', 'talk-choices', 'first-sail-tips', 'almanac', 'almanac-notice', 'new-game', 'village-dial', 'village-harbour', 'homecoming-dock', 'timber-palms', 'timber-forest', 'timber-full', 'dawn', 'noon', 'dusk', 'dust-thick', 'dust-half', 'dust-dusk', 'lighthouse-far-dust', 'herd', 'hunt', 'cat-fight', 'housecats', 'sandfish', 'train-runner', 'train-obstacle', 'train-bump', 'train-dock-approach', 'train-dock-busy', 'train-dock-freight', 'train-dock-menu', 'train-undock', 'train-ride', 'runner-behind', 'train-night', 'battle', 'battle-near-win', 'battle-near-loss', 'battle-small', 'battle-large', 'pirate-line', 'storm-light', 'named-pirate', 'base', 'base-night', 'base-fight', 'base-crumbled', 'base-fall', 'base-ruins', 'base-ending-credits', 'base-unbreakable', 'base-sailboat', 'after-base', 'after-base-large', 'battle-named', 'sail-sailboat', 'sail-small', 'sail-medium', 'sail-large', 'battle-approach', 'pirate-sight', 'storm-coming', 'storm-inside', 'storm-fury', 'storm-wall', 'storm-wall-trees', 'storm-after', 'find-chest', 'find-wreck'])
    for (const name of ['drive-flat', 'drive-dunes', 'village-home', 'village-sizes', 'village-condition', 'biome-badlands', 'rim']) expect(sceneByName(name)!.props, name).toBeUndefined()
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

describe('props: stranded camps (Q274)', () => {
  const T = TUNING.props.tile
  const tilesAround = (x: number, z: number, n: number): PropTile[] => {
    const out: PropTile[] = []
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) out.push(layoutTile(1, Math.floor(x / T) + i, Math.floor(z / T) + j, getWorld(1).villages.map((v) => v.village)))
    return out
  }
  it('no rock or palm stands within the clearing of any site (seeds 1-5)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (const s of strandedSites(seed)) {
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const t = layoutTile(seed, Math.floor(s.x / T) + i, Math.floor(s.z / T) + j, centres)
          for (const p of t.props) if (p.kind === 'rocks' || p.kind === 'rocksSand' || p.kind === 'palm') expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeGreaterThanOrEqual(TUNING.stranded.clearing)
        }
      }
    }
  })
  it('each camp prop is in the tile that holds it, and the camp adds no collider', () => {
    const centres = getWorld(1).villages.map((v) => v.village)
    for (const s of strandedSites(1)) for (const c of s.camp) {
      const t = layoutTile(1, Math.floor(c.x / T), Math.floor(c.z / T), centres)
      const p = t.props.find((q) => q.model === c.model && q.x === c.x && q.z === c.z)
      expect(p, c.model).toBeDefined()
      expect(t.solidProps.includes(p!)).toBe(false)
    }
    expect(tilesAround(strandedSites(1)[0]!.x, strandedSites(1)[0]!.z, 0)).toHaveLength(1)
  })
  it('the layout stays deterministic', () => {
    const s = strandedSites(1)[0]!, centres = getWorld(1).villages.map((v) => v.village)
    const a = layoutTile(1, Math.floor(s.x / T), Math.floor(s.z / T), centres), b = layoutTile(1, Math.floor(s.x / T), Math.floor(s.z / T), centres)
    expect(JSON.stringify(a.props)).toBe(JSON.stringify(b.props))
  })
})
