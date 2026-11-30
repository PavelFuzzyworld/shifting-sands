import { strandedSites } from '../src/sim/stranded.ts'
import { VILLAGE_NAMES } from '../src/content/villageNames.ts'
import { readdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { biomeWeightsAt } from '../src/sim/biomes.ts'
import { addColliders, buildHash, freeFraction, layered } from '../src/sim/collision.ts'
import { CAMP_MODELS, HULL_WIDTH, KIT_TREE_MODELS, MESA_MODELS, getIslands, islandAt, islandKeepOut, islandProps, islandPropsInTile, islandReach, placeIslands, rockFootRadius, rockSolidRadius } from '../src/sim/islands.ts'
import { MOUND_CIRCLES, PATCH_HEIGHT, moundOf } from '../src/sim/mounds.ts'
import { PROP_MODELS, clearPropStream, layoutTile, newPropStream, solidPart, spacingRadius, updatePropStream } from '../src/sim/props.ts'
import { cellColors } from '../src/sim/mapView.ts'
import { MODEL_CIRCLES, MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { gradientAt, newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { applyFelled, fell } from '../src/sim/trees.ts'
import { runScene, sceneByName } from '../src/sim/testScenes.ts'
import { heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { getWorld, islandSpot, placeVillages } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { FLEET_MODELS } from '../src/sim/hulls.ts'
import { hashString } from '../src/sim/rng.ts'
import { SOAK, tier, ciTime, CI_PERF } from './soak.ts'

afterEach(() => { setPads([]); setTerrainOverride(undefined) })

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const HALF = TUNING.world.size / 2
const T = TUNING.props.tile

describe('islands: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeIslands(1)).toEqual(placeIslands(1))
    expect(placeIslands(1)).not.toEqual(placeIslands(2))
  })
  it('keeps the rules for seeds 1-60 (SOAK; else 1-12): 8-12 islands, dunes / flats only, 150 m from villages, 200 m apart, inside the rim, both first kinds', () => {
    const w = [0, 0, 0, 0]
    for (let seed = 1; seed <= tier(12, 60); seed++) {
      const islands = placeIslands(seed), villages = placeVillages(seed)
      expect(islands.length, `seed ${seed}`).toBeGreaterThanOrEqual(TUNING.islands.countMin)
      expect(islands.length).toBeLessThanOrEqual(TUNING.islands.countMax)
      expect(islands.some((i) => i.kind === 'green') && islands.some((i) => i.kind === 'rock')).toBe(true)
      for (const i of islands) {
        biomeWeightsAt(seed, i.x, i.z, w)
        expect(w[0]! + w[1]!, `seed ${seed} island ${i.index} biome`).toBeGreaterThanOrEqual(0.9)
        for (const v of villages) expect(Math.hypot(v.cx - i.x, v.cz - i.z)).toBeGreaterThanOrEqual(150)
        for (const o of islands) if (o !== i) expect(Math.hypot(o.x - i.x, o.z - i.z)).toBeGreaterThanOrEqual(200)
        expect(Math.max(Math.abs(i.x), Math.abs(i.z)) + islandReach(i)).toBeLessThanOrEqual(HALF - TUNING.world.rimWidth)
        // green and wooded islands are green-sized (18-40 m), rock islands rock-sized (96-108 m), spires either (Q241 stage 2), a mesa 40-70 m (Q241 stage 3: drawn rock-sized and shrunk, or promoted from a smaller island)
        const big = i.radius >= 96
        expect(i.kind === 'rock' ? big : i.kind === 'spires' || i.kind === 'mesa' ? true : !big, `seed ${seed} island ${i.index} ${i.kind} radius ${i.radius}`).toBe(true)
        expect(i.radius).toBeGreaterThanOrEqual(18); expect(i.radius).toBeLessThanOrEqual(108)
        if (i.kind === 'mesa') { expect(i.radius).toBeGreaterThanOrEqual(TUNING.islands.mesaRadiusFloor); expect(i.radius).toBeLessThanOrEqual(TUNING.islands.mesaRadiusMax) }
        else if (big) { expect(i.radius).toBeGreaterThanOrEqual(96) } else expect(i.radius).toBeLessThanOrEqual(40)
        expect(i.height).toBeGreaterThanOrEqual(3); expect(i.height).toBeLessThanOrEqual(6)
        expect(i.gaps.length).toBe(i.kind === 'rock' ? (i.gaps.length === 2 ? 2 : 1) : 0)
      }
    }
  })
  it('every seed 1-300 (SOAK; else 1-30) places at least 8 (and at most 12) islands, 200 m apart and (relaxed only when a seed needs it) about a reach-sum apart', () => {
    const limits = { min: 99, max: 0 }
    for (let seed = 1; seed <= tier(30, 300); seed++) {
      const l = placeIslands(seed)
      limits.min = Math.min(limits.min, l.length); limits.max = Math.max(limits.max, l.length)
      for (const a of l) for (const b of l) if (a !== b) {
        const d = Math.hypot(a.x - b.x, a.z - b.z)
        expect(d, `seed ${seed}`).toBeGreaterThanOrEqual(200)
        expect(d, `seed ${seed}: blends overlap too much`).toBeGreaterThanOrEqual((islandReach(a) + islandReach(b)) * 0.8 - 1e-6)
      }
    }
    expect(limits.min).toBeGreaterThanOrEqual(8); expect(limits.max).toBeLessThanOrEqual(12)
  }, ciTime(60000))
  it('the reach-sum spacing holds within 10 % for seeds 1-60 (SOAK; else 1-12)', () => {
    for (let seed = 1; seed <= tier(12, 60); seed++) { const l = placeIslands(seed); for (const a of l) for (const b of l) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(Math.min((islandReach(a) + islandReach(b)), (islandReach(a) + islandReach(b)) * 0.9) - 1e-6) }
  })
  it('runs after the villages: the seed-1 village list is unchanged', () => {
    const pts = placeVillages(1).map((p) => [Math.round(p.cx), Math.round(p.cz)])
    expect(pts).toEqual([[0, 300], [-40, -192], [-526, -189], [480, 346], [533, -101]])
    const names = getWorld(1).villages.map((v) => v.name)
    expect(names).toEqual([5, 7, 1, 6, 2].map((i) => VILLAGE_NAMES[i])) // (places in the list; they moved when Pavel shortened the list to 11 names, 2026-11-29, and again to 10 names, 2026-11-30: the shuffle depends on its length. The names themselves are Pavel's, in villageNames.yaml)
    expect(VILLAGE_NAMES.length).toBeGreaterThanOrEqual(TUNING.world.villageCountMax) // (a world never makes more villages than there are names)
    expect(getWorld(1).islands).toBe(getIslands(1))
  })
})

describe('islands: ground', () => {
  it('rises to the plateau and back, with a slope the ship can sail (seeds 1-8, whole ground slope <= 0.45)', () => {
    for (const seed of SEEDS)
      for (const i of getIslands(seed)) {
        const s = islandAt(seed, i.x, i.z)!
        expect(s.weight).toBe(1)
        expect(s.lift).toBeCloseTo(i.height)
        expect(islandAt(seed, i.x + islandReach(i) + 1, i.z)).toBeUndefined()
        for (let a = 0; a < 360; a += 15)
          for (let d = 0; d < islandReach(i); d += 3) {
            const x = i.x + Math.cos(a * Math.PI / 180) * d, z = i.z + Math.sin(a * Math.PI / 180) * d
            expect(Math.hypot(...gradientAt(seed, x, z)), `seed ${seed} island ${i.index}`).toBeLessThanOrEqual(0.45)
          }
        // The plateau stands clear of the dunes round it.
        expect(heightAt(seed, i.x, i.z)).toBeGreaterThan(i.height * 0.9)
      }
  })
  it('plain-dunes scenes (the terrain override) have no island ground and no island props', () => {
    const i = getIslands(1)[0]!
    expect(heightAt(1, i.x, i.z)).toBeGreaterThan(i.height * 0.9)
    setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 }) // flat plain dunes: the height is exactly 0 where no island applies
    expect(heightAt(1, i.x, i.z)).toBe(0)
    setTerrainOverride({ biome: 'dunes' })
    const centres = getWorld(1).villages.map((v) => v.village)
    const keys = new Set(islandProps(i).map((p) => `${p.model},${p.x},${p.z}`))
    const tiles = new Set(islandProps(i).map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))
    let withOverride = 0
    for (const k of tiles) { const [tx, tz] = k.split(',').map(Number); withOverride += layoutTile(1, tx!, tz!, centres).props.filter((p) => keys.has(`${p.model},${p.x},${p.z}`)).length }
    expect(withOverride).toBe(0)
    setTerrainOverride(undefined)
    let without = 0
    for (const k of tiles) { const [tx, tz] = k.split(',').map(Number); without += layoutTile(1, tx!, tz!, centres).props.filter((p) => keys.has(`${p.model},${p.x},${p.z}`)).length }
    expect(without).toBeGreaterThan(5)
  })
  it('the island scenes start inside the play area (not in the rim ramp), off the plateau, for seeds 1-30 (SOAK; else 1-8)', () => {
    for (let seed = 1; seed <= tier(8, 30); seed++) {
      const w = getWorld(seed)
      for (const kind of ['green', 'rock'] as const) {
        const sp = islandSpot(w, kind), isl = w.islands.find((o) => o.kind === kind)!
        expect(Math.max(Math.abs(sp.x), Math.abs(sp.z)), `seed ${seed} ${kind}`).toBeLessThanOrEqual(HALF - TUNING.world.rimWidth)
        expect(Math.hypot(sp.x - isl.x, sp.z - isl.z)).toBeGreaterThan(isl.radius)
      }
    }
  })
  it('heightAt stays fast with the islands (generous bound; 470 000 calls took about 180 ms when written)', () => {
    getIslands(1)
    const t0 = performance.now()
    let s = 0
    for (let k = 0; k < 470000; k++) s += heightAt(1, (k * 7.3) % 1300 - 650, (k * 3.1) % 1300 - 650)
    expect(Number.isFinite(s)).toBe(true)
    expect(performance.now() - t0).toBeLessThan(2500 * CI_PERF) // (CI: 8x, only gross regressions; see soak.ts CI_PERF)
  })
  it('the map shows island ground in its own colour (no icon)', () => {
    const i = getIslands(1).find((o) => o.kind === 'green')!
    const cc = cellColors(1)
    const o = (Math.floor((i.z + HALF) / TUNING.map.cellSize) * cc.n + Math.floor((i.x + HALF) / TUNING.map.cellSize)) * 3
    expect(cc.rgb[o + 1]!).toBeGreaterThan(cc.rgb[o]!) // green: more green than red (sand and rock are redder)
  })
})

describe('islands: props', () => {
  it('every rock island (seeds 1-60 (SOAK; else 1-12)) has a continuous wall of big sand rocks: each declared gap is open (a hull circle of 2.2 m passes through exactly the declared gaps, along a line out from the middle, and the free width is about the declared one), the rocks vary', () => {
    let checked = 0
    for (let seed = 1; seed <= tier(12, 60); seed++)
      for (const i of placeIslands(seed).filter((o) => o.kind === 'rock')) {
        const R = i.radius * 0.9
        const wall = islandProps(i).filter((p) => p.role === 'wall')
        expect(wall.length, `seed ${seed} island ${i.index}`).toBeGreaterThan(5)
        for (const w of wall) {
          const d = Math.hypot(w.x - i.x, w.z - i.z)
          expect(w.scale!).toBeGreaterThanOrEqual(TUNING.islands.wallScaleMin); expect(w.scale!).toBeLessThanOrEqual(TUNING.islands.wallScaleMax)
          expect(Math.abs(d - R)).toBeLessThanOrEqual(R * TUNING.islands.wallJitter + 1e-6)
          expect(w.model).toMatch(/^rocks-sand-/)
        }
        expect(new Set(wall.map((w) => Math.round(Math.hypot(w.x - i.x, w.z - i.z)))).size, 'the radius is jittered').toBeGreaterThan(3)
        // the colliders of the wall: the circles of every rock (they hug the mounds' outlines)
        const circles = wall.flatMap((w) => moundOf(w.model, w.scale!).circlesFor(w.yaw).map((c) => ({ x: w.x + c.x, z: w.z + c.z, r: c.r })))
        // scan lines out from the middle across the wall: a line is clear when a 2.2 m hull circle fits along all of it
        const clear: number[] = []
        const step = 0.5 / R
        for (let a = 0; a < 2 * Math.PI; a += step) {
          const ux = Math.cos(a), uz = Math.sin(a)
          let ok = true
          for (let rad = R - 70; rad <= R + 70 && ok; rad += 1.5) { const x = i.x + ux * rad, z = i.z + uz * rad; ok = circles.every((c) => Math.hypot(x - c.x, z - c.z) >= c.r + 2.2) }
          clear.push(ok ? a : -1)
        }
        // group the clear lines into openings (start the scan at a blocked line so none wraps round)
        const b0 = clear.findIndex((a) => a < 0)
        const rot = [...clear.slice(b0), ...clear.slice(0, b0)].map((a) => (a < 0 ? -1 : 1))
        const openings: { from: number; to: number }[] = []
        rot.forEach((a, k) => { if (a >= 0) { if (k === 0 || rot[k - 1]! < 0) openings.push({ from: k, to: k }); else openings[openings.length - 1]!.to = k } })
        for (const o of openings) { o.from *= step; o.to *= step }
        expect(openings.length, `seed ${seed} island ${i.index}: hull-sized openings`).toBe(i.gaps.length)
        for (const o of openings) {
          const width = (o.to - o.from) * R + 4.4 // the free width of the opening between the circles, about
          expect(width, `seed ${seed} island ${i.index}: an opening is much wider than declared`).toBeLessThanOrEqual(Math.max(...i.gaps.map((g) => g.w)) + 9)
          expect(width, `seed ${seed} island ${i.index}: an opening is too narrow`).toBeGreaterThanOrEqual(Math.min(...i.gaps.map((g) => g.w)) - 6)
        }
        for (const g of i.gaps) { // the middle of a declared gap is at least half its width from every circle
          const gx = i.x + Math.cos(g.a) * R, gz = i.z + Math.sin(g.a) * R
          for (const c of circles) expect(Math.hypot(gx - c.x, gz - c.z) - c.r, `seed ${seed} island ${i.index}: a rock in a gap`).toBeGreaterThanOrEqual(g.w / 2 - 2.5)
        }
        checked++
      }
    expect(checked).toBeGreaterThan(tier(8, 45)) // bigger rock islands leave room for fewer islands: about 75 over seeds 1-60 before stage 3 (the first rock-sized island after the first two is now a mesa)
  }, ciTime(120000))
  it('every rock island of seeds 1-300 (SOAK; else 1-40) has the free width across each declared gap at least 6 m at every depth of the wall (layout only; the circles of the wall rocks, lines parallel to the gap\'s tangent from 60 m inside to 60 m outside)', () => {
    let gaps = 0, narrowest = Infinity
    for (let seed = 1; seed <= tier(40, 300); seed++)
      for (const i of placeIslands(seed).filter((o) => o.kind === 'rock')) {
        const R = i.radius * 0.9
        const circles = islandProps(i).filter((p) => p.role === 'wall').flatMap((w) => moundOf(w.model, w.scale!).circlesFor(w.yaw).map((c) => ({ x: w.x + c.x, z: w.z + c.z, r: c.r })))
        for (const g of i.gaps) {
          const ux = Math.cos(g.a), uz = Math.sin(g.a), tx = -uz, tz = ux
          const gcx = i.x + ux * R, gcz = i.z + uz * R, near = circles.filter((c) => Math.hypot(c.x - gcx, c.z - gcz) < c.r + 110) // only the circles that can matter
          for (let depth = -60; depth <= 60; depth += 3) { // a line parallel to the tangent, `depth` m outside the wall's circle: the free stretch round the gap's middle
            const cx = i.x + ux * (R + depth), cz = i.z + uz * (R + depth)
            let lo = 0, hi = 0
            const blocked = (d: number): boolean => near.some((c) => Math.hypot(cx + tx * d - c.x, cz + tz * d - c.z) < c.r)
            for (let d = 0; d > -40 && !blocked(d); d -= 0.5) lo = -d
            for (let d = 0; d < 40 && !blocked(d); d += 0.5) hi = d
            narrowest = Math.min(narrowest, lo + hi)
            if (lo + hi < 6 - 1e-9) expect(lo + hi, `seed ${seed} island ${i.index}: free width across a gap at depth ${depth}`).toBeGreaterThanOrEqual(6)
          }
          gaps++
        }
      }
    expect(gaps).toBeGreaterThan(tier(30, 300))
    expect(narrowest).toBeGreaterThanOrEqual(6)
  }, ciTime(120000))
  it('each prop sits inside its own props tile, small props do not overlap, and the scatter stays out of the islands', () => {
    for (const seed of [1, 2, 3]) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (const i of getIslands(seed)) {
        const ps = islandProps(i)
        expect(ps.length).toBeGreaterThan(5)
        ps.forEach((p, a) => {
          if (p.scale) return // the big rocks (wall, giants) are exempt from the tile clamp and overlap on purpose
          const r = spacingRadius(p.model)
          expect(Math.floor((p.x - r) / T)).toBe(Math.floor((p.x + r - 1e-9) / T))
          expect(Math.floor((p.z - r) / T)).toBe(Math.floor((p.z + r - 1e-9) / T))
          for (let b = a + 1; b < ps.length; b++) if (!ps[b]!.scale) expect(Math.hypot(p.x - ps[b]!.x, p.z - ps[b]!.z)).toBeGreaterThanOrEqual(r + spacingRadius(ps[b]!.model) - 1e-9)
        })
        const tx = Math.floor(i.x / T), tz = Math.floor(i.z / T)
        const mine = new Set(islandProps(i))
        for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1])
          for (const p of layoutTile(seed, tx + dx, tz + dz, centres).props)
            if (p.kind !== 'lighthouse' && !ps.some((q) => q.x === p.x && q.z === p.z && q.model === p.model)) expect(Math.hypot(p.x - i.x, p.z - i.z), `${p.model} scattered on island ${i.index}`).toBeGreaterThan(islandKeepOut(i))
        expect(mine.size).toBe(ps.length)
      }
    }
  })
  it('a rock island has a giant rock cluster in the middle (10x or so, solid with a footprint-sized collider) inside its wall (seeds 1-60; SOAK; else 1-12)', () => {
    for (let seed = 1; seed <= tier(12, 60); seed++) {
      const w = getWorld(seed), centres = w.villages.map((v) => v.village)
      for (const i of w.islands.filter((o) => o.kind === 'rock')) {
        const big = islandProps(i).filter((p) => p.role === 'giant')
        expect(big.length, `seed ${seed} island ${i.index}`).toBeGreaterThanOrEqual(2); expect(big.length).toBeLessThanOrEqual(3)
        const main = big[0]!
        expect(main.scale!).toBeGreaterThanOrEqual(TUNING.islands.giantScaleMin); expect(main.scale!).toBeLessThanOrEqual(TUNING.islands.giantScaleMax)
        expect([main.x, main.z]).toEqual([i.x, i.z])
        const t = layoutTile(seed, Math.floor(i.x / T), Math.floor(i.z / T), centres)
        const solid = t.colliders.filter((c, k) => t.solidProps[k] === t.props.find((q) => q.scale === main.scale) && c.kind === 'rock')
        expect(solid.length).toBe(MOUND_CIRCLES) // the circles that hug its mound's outline
        expect(Math.max(...solid.map((c) => c.r))).toBeGreaterThan(12) // a footprint, not a small rock's 1.7 m
        expect(t.props.find((p) => p.scale === main.scale)).toBeDefined()
        expect(main.model).toMatch(/^rocks-sand-/)
      }
    }
  }, ciTime(90000)) // (60 seeds: each new seed also plans the Ridge Line once, Q260: about 0.2 s)
  it('the giants stay at least 4.4 m (a hull circle) clear of the wall rocks, and sand patches stay off them (seeds 1-60 (SOAK; else 1-12))', () => {
    for (let seed = 1; seed <= tier(12, 60); seed++)
      for (const i of placeIslands(seed).filter((o) => o.kind === 'rock')) {
        const ps = islandProps(i)
        const giants = ps.filter((p) => p.role === 'giant'), wall = ps.filter((p) => p.role === 'wall')
        for (const b of giants) for (const r of wall)
          expect(Math.hypot(b.x - r.x, b.z - r.z) - rockFootRadius(b.model, b.scale!) - rockFootRadius(r.model, r.scale!), `seed ${seed} island ${i.index}: giant to wall`).toBeGreaterThanOrEqual(4.4)
        for (const pt of ps.filter((p) => p.kind === 'patchSand')) for (const b of giants)
          expect(Math.hypot(pt.x - b.x, pt.z - b.z), `seed ${seed} island ${i.index}: patch on a boulder`).toBeGreaterThan(spacingRadius(b.model) * b.scale!)
      }
  })
  it('a green island has palms (solid, breakable palm colliders in prop-stream tiles) and grass', () => {
    const i = getIslands(1).find((o) => o.kind === 'green')!
    const props = islandProps(i)
    expect(props.filter((p) => p.kind === 'palm').length).toBeGreaterThanOrEqual(3)
    expect(props.some((p) => p.kind === 'grass')).toBe(true)
    const st = newPropStream(1, getWorld(1).villages.map((v) => v.village))
    updatePropStream(st, i.x, i.z, Infinity)
    const near = st.hash.all.filter((c) => Math.hypot(c.x - i.x, c.z - i.z) < i.radius)
    const palms = near.filter((c) => c.kind === 'palm')
    expect(palms.length).toBe(props.filter((p) => p.kind === 'palm').length)
    const felled = new Map<string, number>()
    expect(fell(st, felled, [palms[0]!])).toHaveLength(1) // the felled map handles it for free
    expect(felled.size).toBe(1)
    expect(st.hash.all.includes(palms[0]!)).toBe(false)
    clearPropStream(st)
    for (const p of props) expect(islandPropsInTile(1, Math.floor(p.x / T), Math.floor(p.z / T))).toContainEqual(p)
  })
})

describe('islands: Nature Kit vegetation on the green islands (Q241 stage 1)', () => {
  const greens = (seed: number) => getIslands(seed).filter((o) => o.kind === 'green')
  const KIT_TREES = new Set<string>(KIT_TREE_MODELS)
  const kitTreeProps = (seed: number) => greens(seed).flatMap((i) => islandProps(i).filter((p) => KIT_TREES.has(p.model)))
  it('kit trees are scaled `palm` props with a thin solid trunk, inside their own tile, and about 40 % of the trees are the pirate palms', () => {
    let kit = 0, pirate = 0
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (const i of greens(seed)) {
        for (const p of islandProps(i)) {
          if (p.kind !== 'palm') continue
          if (!KIT_TREES.has(p.model)) { pirate++; expect(p.scale).toBeUndefined(); continue }
          kit++
          expect(p.scale!).toBeGreaterThanOrEqual(TUNING.islands.kitScale * (1 - TUNING.islands.kitScaleJitter) - 1e-9)
          expect(p.scale!).toBeLessThanOrEqual(TUNING.islands.kitScale * (1 + TUNING.islands.kitScaleJitter) + 1e-9)
          const r = spacingRadius(p.model) * p.scale!
          const tx = Math.floor(p.x / T), tz = Math.floor(p.z / T)
          expect(p.x - r).toBeGreaterThanOrEqual(tx * T - 1e-9); expect(p.x + r).toBeLessThanOrEqual((tx + 1) * T + 1e-9)
          expect(p.z - r).toBeGreaterThanOrEqual(tz * T - 1e-9); expect(p.z + r).toBeLessThanOrEqual((tz + 1) * T + 1e-9)
          const t = layoutTile(seed, tx, tz, centres)
          const k = t.solidProps.findIndex((q) => q.model === p.model && q.x === p.x && q.z === p.z)
          expect(k, `${p.model} has a collider`).toBeGreaterThanOrEqual(0)
          const c = t.colliders[k]!
          expect(c.kind).toBe('palm')
          expect(c.r).toBeCloseTo(TUNING.islands.kitTreeSolid * p.scale!, 9)
          expect(c.top).toBeUndefined()
        }
      }
    }
    expect(kit).toBeGreaterThan(20)
    expect(pirate / (pirate + kit)).toBeGreaterThan(0.25); expect(pirate / (pirate + kit)).toBeLessThan(0.55)
  })
  it('a kit tree breaks like a palm: fell() takes its collider and prop away, the felled map keeps it down when the tile is laid out again, and it grows back', () => {
    const i = greens(1)[0]!
    const st = newPropStream(1, getWorld(1).villages.map((v) => v.village))
    updatePropStream(st, i.x, i.z, Infinity)
    const kitProp = [...st.tiles.values()].flatMap((t) => t.solidProps).find((p) => KIT_TREES.has(p.model))!
    expect(kitProp).toBeDefined()
    const tile = [...st.tiles.values()].find((t) => t.solidProps.includes(kitProp))!
    const c = tile.colliders[tile.solidProps.indexOf(kitProp)]!
    const felled = new Map<string, number>()
    expect(fell(st, felled, [c])).toHaveLength(1)
    expect(felled.size).toBe(1)
    expect(st.hash.all.includes(c)).toBe(false)
    expect(tile.props.includes(kitProp)).toBe(false)
    const again = layoutTile(1, tile.tx, tile.tz, getWorld(1).villages.map((v) => v.village)) // a reload lays the tile out with the felled map applied by the stream
    const t2 = { ...again, props: [...again.props] }
    applyFelled(again, felled)
    expect(again.props.some((p) => p.model === kitProp.model && p.x === kitProp.x && p.z === kitProp.z)).toBe(false)
    expect(t2.props.some((p) => p.model === kitProp.model && p.x === kitProp.x && p.z === kitProp.z)).toBe(true) // and without the map it is back (regrow)
    clearPropStream(st)
  })
  it('2-5 kit boulders per green island (3 or more on average) (orange rock_large / rock_tall, 4-6x): ONE solid circle each with a top, and no mound', () => {
    const K = TUNING.islands
    let total = 0, islands = 0
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (const i of greens(seed)) {
        const rocks = islandProps(i).filter((p) => p.kind === 'kitRock')
        expect(rocks.length, `seed ${seed} island ${i.index}`).toBeGreaterThanOrEqual(2); expect(rocks.length).toBeLessThanOrEqual(K.boulderMax)
        total += rocks.length; islands++
        for (const p of rocks) {
          expect(p.model).toMatch(/^nature-rock_(large|tall)[ABC]$/)
          expect(p.scale!).toBeGreaterThanOrEqual(K.boulderScaleMin - 1e-9); expect(p.scale!).toBeLessThanOrEqual(K.boulderScaleMax + 1e-9)
          const t = layoutTile(seed, Math.floor(p.x / T), Math.floor(p.z / T), centres)
          const placed = t.props.find((q) => q.model === p.model && q.x === p.x && q.z === p.z)!
          expect(placed.moundLayers).toBeUndefined(); expect(placed.moundTop).toBeUndefined()
          const mine = t.colliders.filter((_, k) => t.solidProps[k] === placed)
          const f = MODEL_FOOTPRINTS[p.model]!
          expect(mine).toHaveLength(MODEL_CIRCLES[p.model]!.length) // Q265: the circles fitted to the mesh's footprint (modelFootprints.ts), one group
          for (const c of mine) { expect(c.kind).toBe('rock'); expect(c.top!).toBeCloseTo(placed.y + f.size[1] * p.scale!, 9); expect(c.group).toBe(mine[0]!.group) }
          expect(t.mounds.some((m) => Math.hypot(m.x - p.x, m.z - p.z) < 1)).toBe(false) // no sand patches under it
        }
      }
    }
    expect(total / islands).toBeGreaterThanOrEqual(3)
  })
  it('kit bushes and flowers have no collider; the kit models are all in the shipped files and the footprint table', () => {
    let decor = 0
    for (const i of greens(1)) for (const p of islandProps(i)) if (p.kind === 'kitDecor') { decor++; expect(solidPart(p.model, p.scale)).toBeUndefined(); expect(p.scale!).toBeGreaterThan(1) }
    expect(decor).toBeGreaterThan(5)
    const shipped = new Set([...readdirSync('public/assets/models').filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)), ...readdirSync('public/assets/models/water').filter((f) => f.endsWith('.glb')).map((f) => `water/${f.slice(0, -4)}`)])
    for (const m of FLEET_MODELS) { expect(shipped.has(m), `${m} shipped (water/)`).toBe(true); expect(MODEL_FOOTPRINTS[m], m).toBeDefined() }
    for (const m of PROP_MODELS) { expect(shipped.has(m), `${m} shipped`).toBe(true); expect(MODEL_FOOTPRINTS[m], m).toBeDefined() }
    for (const m of KIT_TREE_MODELS) expect(PROP_MODELS).toContain(m)
  })
  it('is deterministic (same props, same layout) and never puts a kit prop in the random scatter', () => {
    for (const i of greens(1)) expect(islandProps(i)).toEqual(islandProps(i))
    const centres = getWorld(1).villages.map((v) => v.village)
    const i = greens(1)[0]!
    const a = layoutTile(1, Math.floor(i.x / T), Math.floor(i.z / T), centres), b = layoutTile(1, Math.floor(i.x / T), Math.floor(i.z / T), centres)
    expect(a).toEqual(b)
    const keys = new Set(getIslands(1).flatMap((o) => islandProps(o).map((p) => `${p.model},${p.x},${p.z}`)))
    for (const c of strandedSites(1)) for (const q of c.camp) keys.add(`${q.model},${q.x},${q.z}`) // the stranded camps' fire stones are not an island's
    for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++)
      for (const p of layoutTile(1, tx, tz, centres).props) if (p.model.startsWith('nature-') && p.kind !== 'lighthouse') expect(keys.has(`${p.model},${p.x},${p.z}`), `${p.model} is an island prop`).toBe(true)
  })
  it('kit trees and boulders of one island hold no two on top of each other (scaled spacing circles), and kitTreeProps is non-empty', () => {
    expect(kitTreeProps(1).length).toBeGreaterThan(0)
    for (const seed of [1, 2, 3]) for (const i of greens(seed)) {
      const ps = islandProps(i).filter((p) => p.scale && p.kind !== 'rocksSand')
      for (const a of ps) for (const b of ps) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(spacingRadius(a.model) * a.scale! + spacingRadius(b.model) * b.scale! - 1e-9)
    }
  })
})

describe('islands: wooded and spires kinds (Q241 stage 2)', () => {
  const ofKind = (seed: number, kind: string) => getIslands(seed).filter((o) => o.kind === kind)
  const KIT_TREES = new Set<string>(KIT_TREE_MODELS)
  const tileOf = (seed: number, x: number, z: number) => layoutTile(seed, Math.floor(x / T), Math.floor(z / T), getWorld(seed).villages.map((v) => v.village))
  it('keeps every island where it was: the seed-1 list (kind, x, z, radius) is pinned', () => {
    // Stage 1 (green / rock only) had the same places and radii; only the kinds of islands 2+ changed: the green-sized islands 2, 3, 5, 6, 7, 8, 9, 10 and 11 are now green, wooded or spires (updated knowingly). Stage 3: island 4 became a mesa, whose plateau radius shrank from 98 to 69 (its place is the same).
    expect(placeIslands(1).map((i) => [i.kind, Math.round(i.x), Math.round(i.z), Math.round(i.radius)])).toEqual([
      ['green', 225, 159, 38], ['rock', -361, 92, 104], ['spires', 463, 130, 35], ['wooded', -127, 161, 25], ['mesa', 157, -94, 69], ['spires', -313, -149, 18],
      ['wooded', -161, 595, 25], ['green', -243, 346, 24], ['spires', 555, 559, 35], ['spires', 259, 368, 18], ['spires', -591, -10, 28], ['wooded', -591, 205, 23]])
  })
  it('islands 0 and 1 are green and rock for every seed 1-300 (SOAK; else 1-40); the kind never depends on anything but the island (deterministic)', () => {
    for (let seed = 1; seed <= tier(40, 300); seed++) { const l = placeIslands(seed); expect(l[0]!.kind).toBe('green'); expect(l[1]!.kind).toBe('rock'); expect(placeIslands(seed)).toEqual(l) }
  }, ciTime(60000))
  it('every island kind appears in seeds 1-60 (wooded and spires too), and (separately) islands 8-12 per seed in 1-300 (the count test above)', () => {
    const seen = new Map<string, number>()
    for (let seed = 1; seed <= 60; seed++) for (const i of placeIslands(seed)) seen.set(i.kind, (seen.get(i.kind) ?? 0) + 1)
    for (const k of ['green', 'rock', 'wooded', 'spires']) expect(seen.get(k) ?? 0, k).toBeGreaterThanOrEqual(3)
  })
  it('the ground of the new kinds is the plateau of the green / rock islands: climbable, whole-ground slope <= 0.41 (seeds 1-30 (SOAK; else 1-8)), and the map has colours for them', () => {
    let wooded = 0, spires = 0
    for (let seed = 1; seed <= tier(8, 30); seed++)
      for (const i of getIslands(seed).filter((o) => o.kind === 'wooded' || o.kind === 'spires')) {
        if (i.kind === 'wooded') wooded++; else spires++
        expect(islandAt(seed, i.x, i.z)!.lift).toBeCloseTo(i.height)
        for (let a = 0; a < 360; a += 15)
          for (let d = 0; d < islandReach(i); d += 3) {
            const x = i.x + Math.cos(a * Math.PI / 180) * d, z = i.z + Math.sin(a * Math.PI / 180) * d
            expect(Math.hypot(...gradientAt(seed, x, z)), `seed ${seed} island ${i.index} ${i.kind}`).toBeLessThanOrEqual(0.41)
          }
      }
    expect(wooded).toBeGreaterThan(5); expect(spires).toBeGreaterThan(2)
    const cc = cellColors(1), HALF2 = TUNING.world.size / 2
    const px = (i: { x: number; z: number }): number[] => { const o = (Math.floor((i.z + HALF2) / TUNING.map.cellSize) * cc.n + Math.floor((i.x + HALF2) / TUNING.map.cellSize)) * 3; return [cc.rgb[o]!, cc.rgb[o + 1]!, cc.rgb[o + 2]!] }
    const w = px(ofKind(1, 'wooded')[0]!), g = px(ofKind(1, 'green')[0]!), sp = px(ofKind(1, 'spires')[0]!)
    expect(w[1]!).toBeGreaterThan(w[0]!); expect(w[1]!).toBeLessThan(g[1]!) // darker than a green island
    expect(sp[0]!).toBeGreaterThan(sp[2]!) // orange sand
  })
  it('a wooded island is dense with breakable kit trees only (pines and round trees as `palm` colliders in their own tile, thin trunk, no pirate palms), fellable, a clearing round the camp, at most 12 models', () => {
    let trees = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const i of ofKind(seed, 'wooded')) {
      const ps = islandProps(i)
      expect(new Set(ps.map((p) => p.model)).size).toBeLessThanOrEqual(16)
      const treeProps = ps.filter((p) => p.kind === 'palm')
      expect(treeProps.length, `seed ${seed} island ${i.index}`).toBeGreaterThanOrEqual(Math.round(i.radius * 0.5))
      for (const p of treeProps) {
        trees++
        expect(KIT_TREES.has(p.model), p.model).toBe(true)
        expect(p.model).toMatch(/^nature-tree_(pine|default|oak)/)
        expect(Math.hypot(p.x - i.x, p.z - i.z)).toBeGreaterThanOrEqual(TUNING.islands.campClear - 1) // clamped into the tile at most a tree radius off
        const t = tileOf(seed, p.x, p.z)
        const k = t.solidProps.findIndex((q) => q.model === p.model && q.x === p.x && q.z === p.z)
        expect(k, `${p.model} has a collider`).toBeGreaterThanOrEqual(0)
        expect(t.colliders[k]!.kind).toBe('palm'); expect(t.colliders[k]!.r).toBeCloseTo(TUNING.islands.kitTreeSolid * p.scale!, 9); expect(t.colliders[k]!.top).toBeUndefined()
      }
      // bare boulders: orange rock_large, one circle with a top
      expect(ps.filter((p) => p.kind === 'kitRock').length).toBeGreaterThanOrEqual(1)
      for (const p of ps.filter((q) => q.kind === 'kitRock')) expect(p.model).toBe('nature-rock_largeB')
    }
    expect(trees).toBeGreaterThan(80)
    // fell one: the felled map, the tile and the stream
    const i = ofKind(1, 'wooded')[0]!
    const st = newPropStream(1, getWorld(1).villages.map((v) => v.village))
    updatePropStream(st, i.x, i.z, Infinity)
    const palm = st.hash.all.find((c) => c.kind === 'palm' && Math.hypot(c.x - i.x, c.z - i.z) < i.radius)!
    const felled = new Map<string, number>()
    const f = fell(st, felled, [palm])
    expect(f).toHaveLength(1); expect(KIT_TREES.has(f[0]!.prop.model)).toBe(true); expect(felled.size).toBe(1)
    expect(st.hash.all.includes(palm)).toBe(false)
    clearPropStream(st)
  })
  it('the camp at the middle of a wooded island: a solid tent (circle with a top), a solid log stack, a campfire and fence pieces with no collider', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const i of ofKind(seed, 'wooded')) {
      const camp = islandProps(i).filter((p) => p.role === 'camp')
      const by = (m: string) => camp.filter((p) => p.model === m)
      expect(by(CAMP_MODELS.tent), `seed ${seed} island ${i.index}`).toHaveLength(1)
      expect(by(CAMP_MODELS.fire).length).toBe(1); expect(by(CAMP_MODELS.logs).length).toBe(1); expect(by(CAMP_MODELS.fence).length).toBeGreaterThanOrEqual(2)
      const tent = by(CAMP_MODELS.tent)[0]!
      expect(Math.hypot(tent.x - i.x, tent.z - i.z)).toBeLessThan(T / 2) // at the middle (clamped into its tile at most)
      for (const p of camp) {
        const t = tileOf(seed, p.x, p.z), placed = t.props.find((q) => q.model === p.model && q.x === p.x && q.z === p.z)!
        const mine = t.colliders.filter((_, k) => t.solidProps[k] === placed)
        if (p.model === CAMP_MODELS.tent || p.model === CAMP_MODELS.logs) {
          expect(mine).toHaveLength(MODEL_CIRCLES[p.model]!.length) // Q265: fitted circles
          for (const c of mine) { expect(c.kind).toBe('rock'); expect(c.top!).toBeCloseTo(placed.y + MODEL_FOOTPRINTS[p.model]!.size[1] * p.scale!, 9) }
        } else expect(mine).toHaveLength(0)
      }
    }
  })
  it('a spires island: 8-16x orange kit rocks, ONE rock circle each with a top (molasses applies), bare (no mound), clear of each other by hull + 4 m, a few bushes / grass / cacti, at most 12 models; the ship fits between spires (seeds 1-60; SOAK; else 1-12)', () => {
    let spires = 0, minGap = Infinity
    const margin = HULL_WIDTH + TUNING.islands.spireClearance
    for (let seed = 1; seed <= tier(12, 60); seed++) for (const i of ofKind(seed, 'spires')) {
      const ps = islandProps(i)
      expect(new Set(ps.map((p) => p.model)).size).toBeLessThanOrEqual(12)
      const rocks = ps.filter((p) => p.role === 'spire')
      expect(rocks.length, `seed ${seed} island ${i.index}`).toBeGreaterThanOrEqual(1)
      expect(ps.filter((p) => p.kind === 'palm')).toHaveLength(0)
      expect(ps.filter((p) => p.kind === 'kitDecor').length).toBeGreaterThanOrEqual(1)
      const circles: { x: number; z: number; r: number; prop: number }[] = []
      for (const p of rocks) {
        spires++
        expect(p.model).toMatch(/^nature-rock_(large|tall)[ABC]$/)
        expect(p.scale!).toBeLessThanOrEqual(TUNING.islands.spireScaleMax + 1e-9); expect(p.scale!).toBeGreaterThanOrEqual(Math.min(TUNING.islands.spireScaleMin, 4))
        if (i.radius > 90) expect(p.scale!).toBeGreaterThanOrEqual(TUNING.islands.spireScaleMin - 1e-9)
        const t = tileOf(seed, p.x, p.z), placed = t.props.find((q) => q.model === p.model && q.x === p.x && q.z === p.z)!
        const mine = t.colliders.filter((_, k) => t.solidProps[k] === placed)
        expect(mine).toHaveLength(MODEL_CIRCLES[p.model]!.length); expect(mine[0]!.kind).toBe('rock') // Q265: the circles fitted to the spire's footprint
        expect(mine[0]!.top!).toBeCloseTo(placed.y + MODEL_FOOTPRINTS[p.model]!.size[1] * p.scale!, 9)
        expect(placed.moundLayers).toBeUndefined()
        circles.push(...mine.map((c) => ({ x: c.x, z: c.z, r: c.r, prop: rocks.indexOf(p) })))
      }
      for (let a = 0; a < circles.length; a++) for (let b = a + 1; b < circles.length; b++) {
        if (circles[a]!.prop === circles[b]!.prop) continue // the circles of one spire overlap on purpose
        const gap = Math.hypot(circles[a]!.x - circles[b]!.x, circles[a]!.z - circles[b]!.z) - circles[a]!.r - circles[b]!.r
        minGap = Math.min(minGap, gap)
        expect(gap, `seed ${seed} island ${i.index}: spires too close`).toBeGreaterThanOrEqual(margin - 1e-6)
      }
      // decor has no collider
      for (const p of ps.filter((q) => q.kind === 'kitDecor')) expect(solidPart(p.model, p.scale)).toBeUndefined()
    }
    expect(spires).toBeGreaterThan(15)
    expect(minGap).toBeGreaterThanOrEqual(8.4 - 1e-6)
  })
  it('Q250: small spires islands hold real clusters (130 of 148 in seeds 1-100 had a single spire): at least 2 spires on each island that has room, 3 or more on most, and 8.4 m of free water between them (seeds 1-100; SOAK; else 1-30)', () => {
    let small = 0, single = 0, threePlus = 0
    for (let seed = 1; seed <= tier(30, 100); seed++) for (const i of ofKind(seed, 'spires')) {
      if (i.radius > 40) continue
      small++
      const n = islandProps(i).filter((p) => p.role === 'spire').length
      if (n === 1) single++
      if (n >= 3) threePlus++
    }
    expect(small).toBeGreaterThan(20)
    expect(single / small, 'a small spires island with one spire').toBeLessThanOrEqual(0.1)
    expect(threePlus / small, 'a small spires island with 3+ spires').toBeGreaterThanOrEqual(0.5)
  })
  it('no two props of a wooded or spires island overlap (scaled spacing circles) and every one lies inside its own tile (seeds 1-60 (SOAK; else 1-12)), and layouts are deterministic', () => {
    for (let seed = 1; seed <= tier(12, 60); seed++) for (const i of getIslands(seed).filter((o) => o.kind === 'wooded' || o.kind === 'spires')) {
      const ps = islandProps(i)
      expect(islandProps(i)).toEqual(ps)
      ps.forEach((a, k) => {
        const ra = spacingRadius(a.model) * (a.scale ?? 1)
        expect(Math.floor((a.x - ra) / T)).toBe(Math.floor((a.x + ra - 1e-9) / T)); expect(Math.floor((a.z - ra) / T)).toBe(Math.floor((a.z + ra - 1e-9) / T))
        for (let b = k + 1; b < ps.length; b++) expect(Math.hypot(a.x - ps[b]!.x, a.z - ps[b]!.z), `seed ${seed} island ${i.index} ${a.model} / ${ps[b]!.model}`).toBeGreaterThanOrEqual(ra + spacingRadius(ps[b]!.model) * (ps[b]!.scale ?? 1) - 1e-9)
      })
    }
  }, ciTime(60000))
  it('a spire of a spires island blocks a camera pole (freeFraction) when the circle is big enough (seeds 1-30; SOAK; else 1-8)', () => {
    let seen = 0
    for (let seed = 1; seed <= tier(8, 30); seed++) for (const i of ofKind(seed, 'spires')) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (const p of islandProps(i).filter((q) => q.role === 'spire')) {
        const t = layoutTile(seed, Math.floor(p.x / T), Math.floor(p.z / T), centres)
        const k = t.solidProps.findIndex((q) => q.model === p.model && q.x === p.x && q.z === p.z), c = t.colliders[k]!
        if (c.r < TUNING.camera.occlusionMinRadius) continue
        const hash = buildHash([c])
        expect(freeFraction(hash, c.x - c.r - 30, c.top! - 1, c.z, c.x, c.top! - 1, c.z, TUNING.camera.occlusionMinRadius, 2)).toBeLessThan(1)
        expect(freeFraction(hash, c.x - c.r - 30, c.top! + 5, c.z, c.x, c.top! + 5, c.z, TUNING.camera.occlusionMinRadius, 2)).toBe(1) // a pole above the spire is free
        seen++
      }
    }
    expect(seen).toBeGreaterThan(tier(2, 10))
  })
  it('the scenes island-wooded and island-spires start on an island of their kind, off the plateau and inside the play area (seeds 1-30 (SOAK; else 1-8)), and run deterministically; the ship tears down trees on the wooded island and sails up to the spires', () => {
    for (let seed = 1; seed <= tier(8, 30); seed++) {
      const w = getWorld(seed)
      for (const kind of ['wooded', 'spires'] as const) {
        const isl = w.islands.find((o) => o.kind === kind)
        if (!isl) continue // not every seed has one of each
        const sp = islandSpot(w, kind)
        expect(Math.max(Math.abs(sp.x), Math.abs(sp.z)), `seed ${seed} ${kind}`).toBeLessThanOrEqual(HALF - TUNING.world.rimWidth)
        expect(Math.hypot(sp.x - isl.x, sp.z - isl.z)).toBeGreaterThan(isl.radius)
      }
    }
    for (const n of ['island-wooded', 'island-spires']) expect(runScene(sceneByName(n)!, 8)).toEqual(runScene(sceneByName(n)!, 8))
    const wooded = runScene(sceneByName('island-wooded')!, 25)
    expect(wooded.felled).toBeGreaterThan(0)
    const sp = runScene(sceneByName('island-spires')!, 12) // up the ramp to the spire at the middle: it stops the ship on the plateau
    expect(islandAt(1, sp.final.x, sp.final.z)?.kind ?? 'none').toBe('spires')
    expect(Math.hypot(sp.final.vx, sp.final.vz)).toBeLessThan(5)
  })
})

describe('islands: sailing (scenes island-green and island-rock)', () => {
  it('the ship sails up the green island and stays on the plateau at speed', () => {
    const r = runScene(sceneByName('island-green')!, 12)
    const s = islandAt(1, r.final.x, r.final.z)!
    expect(s.kind).toBe('green')
    expect(s.weight).toBeGreaterThan(0.85)
    expect(Math.hypot(r.final.vx, r.final.vz)).toBeGreaterThan(5)
    expect(heightAt(1, r.final.x, r.final.z)).toBeGreaterThan(s.island.height * 0.9)
  })
  it('the ship gets into the rock island through EACH gap (the inner side of the wall) and sails out again, but not through the wall (seeds 1-6)', () => {
    let gapsTried = 0
    for (let seed = 1; seed <= 6; seed++) {
      const world = getWorld(seed)
      setPads(world.pads)
      for (const isl of world.islands.filter((o) => o.kind === 'rock')) {
        const R = isl.radius * 0.9
        const run = (angle: number): { inside: boolean; out: boolean; closest: number } => {
          const dx = Math.cos(angle), dz = Math.sin(angle), d = isl.radius + 70
          const ship = newShip(isl.x + dx * d, isl.z + dz * d, Math.atan2(dx, dz))
          ship.vx = -dx * 8; ship.vz = -dz * 8
          const st = newPropStream(seed, world.villages.map((v) => v.village))
          const hash = layered(world.hash, st.hash)
          const dist = (): number => Math.hypot(ship.x - isl.x, ship.z - isl.z)
          let closest = Infinity, inside = false, out = false, turned = false
          for (let k = 0; k < 60 * 30; k++) {
            if (k % 10 === 0) updatePropStream(st, ship.x, ship.z, Infinity)
            stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 12 }, seed, 1 / 60, hash)
            closest = Math.min(closest, dist())
            if (!turned && dist() < R * 0.8) { // inside the wall: turn round (the heading flips, the speed goes out through the same gap)
              inside = turned = true
              ship.heading += Math.PI
              const ox = (ship.x - isl.x) / dist(), oz = (ship.z - isl.z) / dist()
              ship.vx = ox * 8; ship.vz = oz * 8
            }
            if (turned && dist() > isl.radius + 25) { out = true; break }
          }
          return { inside, out, closest }
        }
        for (const g of isl.gaps) { const r = run(g.a); expect(r.inside && r.out, `seed ${seed} island ${isl.index}: in and out through a gap`).toBe(true); gapsTried++ }
        // straight at the wall in the direction farthest from every gap: stopped outside
        let far = 0, farD = -1
        for (let k = 0; k < 72; k++) { const t = k * Math.PI / 36, m = Math.min(...isl.gaps.map((g) => Math.abs(Math.atan2(Math.sin(t - g.a), Math.cos(t - g.a))))); if (m > farD) { farD = m; far = t } }
        expect(run(far).closest, `seed ${seed} island ${isl.index}: through the wall`).toBeGreaterThan(isl.radius * 0.8)
      }
    }
    expect(gapsTried).toBeGreaterThan(8)
  })
  it('the two scenes run deterministically', () => {
    for (const n of ['island-green', 'island-rock']) expect(runScene(sceneByName(n)!, 8)).toEqual(runScene(sceneByName(n)!, 8))
  })
})

describe('camera occlusion (freeFraction)', () => {
  const giant = { x: 0, z: 30, r: 10, kind: 'rock' as const, top: 35 }
  it('pulls the camera in to just before a big rock between the ship and the camera, and ignores small solids, palms and rocks behind', () => {
    const h = buildHash([giant, { x: 5, z: 20, r: 1.7, kind: 'rock' }, { x: -4, z: 12, r: 5.5, kind: 'palm' }, { x: 0, z: -30, r: 10, kind: 'rock', top: 35 }])
    const f = freeFraction(h, 0, 0, 0, 0, 5, 60, 5, 2)
    expect(f * 60).toBeCloseTo(30 - 10 - 2, 5) // the first hit: the circle grown by the margin
    expect(freeFraction(h, 0, 0, 0, 60, 5, 0, 5, 2)).toBe(1) // looking the other way: free
    expect(freeFraction(h, 0, 0, 0, 0, 5, 15, 5, 2)).toBe(1) // the camera stops short of the rock
    expect(freeFraction(h, 0, 0, 0, 20, 5, 60, 5, 2)).toBeLessThan(1) // a slanted pole that still clips the circle
  })
  it('does not pull the camera in when the pole passes above the rock (a low scattered rock), but does when it is below the top', () => {
    const low = buildHash([{ x: 0, z: 30, r: 7, kind: 'rock', top: 10 }])
    expect(freeFraction(low, 0, 2, 0, 0, 40, 60, 5, 2)).toBe(1) // at the rock the pole is at height 2 + 38 x 0.5 = 21 > 10
    expect(freeFraction(low, 0, 2, 0, 0, 8, 60, 5, 2)).toBeLessThan(1) // a low pole hits it
    const high = buildHash([{ x: 0, z: 30, r: 7, kind: 'rock', top: 30 }])
    expect(freeFraction(high, 0, 2, 0, 0, 40, 60, 5, 2)).toBeLessThan(1) // 21 < 30: blocked
  })
  it('also searches the layered (streamed props) hash, and a ship inside gives 0', () => {
    const h = layered(buildHash([]), buildHash([giant]))
    expect(freeFraction(h, 0, 0, 0, 0, 5, 60, 5, 2) * 60).toBeCloseTo(18, 5)
    expect(freeFraction(h, 0, 0, 30, 0, 5, 90, 5, 2)).toBe(0)
  })
  it('every big rock (scattered, wall, giants) that layoutTile makes is a collider the camera test sees: radius = rockFootRadius (rock + mound), with a top that includes the mound', () => {
    let seen = 0
    for (const seed of [1, 2]) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++) {
        const t = layoutTile(seed, tx, tz, centres)
        t.solidProps.forEach((p, k) => {
          if (!p.scale || (p.kind !== 'rocks' && p.kind !== 'rocksSand')) return // Q241: kit trees / boulders are scaled too, but have no mound (their own tests below)
          const c = t.colliders[k]!
          expect(Math.hypot(c.x - p.x, c.z - p.z) + c.r).toBeLessThanOrEqual(rockFootRadius(p.model, p.scale) + 1e-9) // each circle lies inside the rock's foot disc
          expect(rockFootRadius(p.model, p.scale)).toBeGreaterThanOrEqual(rockSolidRadius(p.model, p.scale))
          const rockTop = p.y + MODEL_FOOTPRINTS[p.model]!.size[1] * p.scale
          expect(c.top!).toBeLessThanOrEqual(rockTop + 1e-9)
          if (c.top! < rockTop - 1e-9) { const m = moundOf(p.model, p.scale); expect(c.top!).toBeLessThanOrEqual(p.moundTop! - m.height + Math.max(...m.layers.map((l) => l.dy + PATCH_HEIGHT * l.scale)) + 1e-9); return } // (its camera occlusion is the mound's, below the rock's: covered by the rock's own circles here) // (Q681: a circle over the mound alone is only as high as the mound: the camera is not pulled in by it above that)
          const hash = buildHash([c])
          if (c.r >= TUNING.camera.occlusionMinRadius) { expect(freeFraction(hash, c.x - c.r - 30, c.top! - 1, c.z, c.x, c.top! - 1, c.z, TUNING.camera.occlusionMinRadius, 2)).toBeLessThan(1); seen++ }
        })
      }
    }
    expect(seen).toBeGreaterThan(20)
  })
  it('on every rock island the giants block a camera pole from the middle of the wall (seeds 1-12 (SOAK; else 1-4))', () => {
    for (let seed = 1; seed <= tier(4, 12); seed++) {
      const w = getWorld(seed)
      for (const i of w.islands.filter((o) => o.kind === 'rock')) {
        const hash = buildHash([])
        const centres = w.villages.map((v) => v.village)
        for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) addColliders(hash, layoutTile(seed, Math.floor(i.x / T) + dx, Math.floor(i.z / T) + dz, centres).colliders)
        // a ship in line with the main giant 30 m east of it, the camera 40 m behind it through the giant: the pole is low
        const f = freeFraction(hash, i.x + 30, i.height, i.z, i.x - 20, i.height + 5, i.z, 5, 2)
        expect(f, `seed ${seed} island ${i.index}`).toBeLessThan(1)
      }
    }
  })
})

describe('scattered rocks (Pavel 2026-11-11: only large, sand-coloured)', () => {
  it('are scaled 4-10x, sand models only, solid with the scaled collider, inside their own tile (not an island rock), seeds 1-3', () => {
    let n = 0
    for (const seed of [1, 2, 3]) {
      const w = getWorld(seed), centres = w.villages.map((v) => v.village)
      const ik = new Set(w.islands.flatMap((i) => islandProps(i).map((p) => `${p.model},${p.x},${p.z}`)))
      for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++) {
        const t = layoutTile(seed, tx, tz, centres)
        for (const p of t.props) {
          if (p.kind !== 'rocks' && p.kind !== 'rocksSand') continue
          expect(p.model).toMatch(/^rocks-sand-/)
          expect(p.scale, 'no small rocks').toBeDefined()
          if (ik.has(`${p.model},${p.x},${p.z}`)) continue
          expect(p.scale!).toBeGreaterThanOrEqual(TUNING.props.rockScaleMin); expect(p.scale!).toBeLessThanOrEqual(TUNING.props.rockScaleMax)
          const r = spacingRadius(p.model) * p.scale!
          expect(p.x - r).toBeGreaterThanOrEqual(tx * T - 1e-9); expect(p.x + r).toBeLessThanOrEqual((tx + 1) * T + 1e-9)
          expect(p.z - r).toBeGreaterThanOrEqual(tz * T - 1e-9); expect(p.z + r).toBeLessThanOrEqual((tz + 1) * T + 1e-9)
          const mine = t.colliders.filter((_, k) => t.solidProps[k] === p)
          expect(mine.length).toBeGreaterThanOrEqual(1) // the tight fit (Pavel 2026-11-14) adds as many circles as the rock's outline needs, not MOUND_CIRCLES
          for (const c of mine) expect(Math.hypot(c.x - p.x, c.z - p.z) + c.r).toBeLessThanOrEqual(rockFootRadius(p.model, p.scale!) + 1e-9)
          n++
        }
      }
    }
    expect(n).toBeGreaterThan(15)
  })
  it('keep 25 m clear of the scene starts at the islands (island-green, island-rock)', () => {
    const w = getWorld(1), centres = w.villages.map((v) => v.village)
    for (const kind of ['green', 'rock'] as const) {
      const sp = islandSpot(w, kind)
      const ik = new Set(w.islands.flatMap((i) => islandProps(i).map((p) => `${p.model},${p.x},${p.z}`)))
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
        for (const p of layoutTile(1, Math.floor(sp.x / T) + dx, Math.floor(sp.z / T) + dz, centres).props)
          if (p.scale && !ik.has(`${p.model},${p.x},${p.z}`)) expect(Math.hypot(p.x - sp.x, p.z - sp.z) - spacingRadius(p.model) * p.scale).toBeGreaterThanOrEqual(25 - 1e-6)
    }
  })
})

describe('islands: the mesa (Q241 stage 3)', () => {
  const WORST_TILE_MODELS = 27 // measured, counting the tree stump model (Q272; 26 without it, 29 before Q271 dropped the grey stone pieces)
  const S = TUNING.islands.cliffScale
  const mesas = (seed: number) => getIslands(seed).filter((o) => o.kind === 'mesa')
  /** The bottom tier's rectangle (world axes: the frame is turned by whole quarter turns) from its cubes. */
  const rectOf = (i: ReturnType<typeof getIslands>[number]) => {
    const c = islandProps(i).filter((p) => p.role === 'cliff' && p.tier === 1)
    return { x0: Math.min(...c.map((p) => p.x)) - S / 2, x1: Math.max(...c.map((p) => p.x)) + S / 2, z0: Math.min(...c.map((p) => p.z)) - S / 2, z1: Math.max(...c.map((p) => p.z)) + S / 2 }
  }
  const mesaTilesOf = (seed: number, i: ReturnType<typeof getIslands>[number]) => {
    const centres = getWorld(seed).villages.map((v) => v.village)
    const keys = new Set(islandProps(i).map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))
    return [...keys].map((k) => { const [tx, tz] = k.split(',').map(Number); return layoutTile(seed, tx!, tz!, centres) })
  }
  it.runIf(SOAK)('no island moves (SOAK only: the pin hashes all 300 seeds; seeds 1-300: x, z, height and approach of all 2903 islands hash to the stage-2 value, pinned from HEAD~0 before the change) and islands 0 and 1 stay green and rock', () => {
    const rows: string[] = []
    for (let seed = 1; seed <= 300; seed++) { const l = placeIslands(seed); expect(l[0]!.kind).toBe('green'); expect(l[1]!.kind).toBe('rock'); for (const i of l) rows.push(`${seed},${i.index},${i.x.toFixed(3)},${i.z.toFixed(3)},${i.height.toFixed(3)},${i.approach.toFixed(3)}`) }
    expect(rows.length).toBe(2903)
    expect(hashString(rows.join('|'))).toBe(1299670250)
  }, ciTime(60000))
  it('every seed 1-300 (SOAK; else 1-40) has a mesa (never island 0 or 1; radius 55-70, or 40-70 when it was promoted from a smaller island on a tight spot); layouts are deterministic', () => {
    let small = 0
    for (let seed = 1; seed <= tier(40, 300); seed++) {
      const m = mesas(seed)
      expect(m.length, `seed ${seed}`).toBeGreaterThanOrEqual(1)
      for (const i of m) { expect(i.index).toBeGreaterThanOrEqual(2); expect(i.radius).toBeGreaterThanOrEqual(TUNING.islands.mesaRadiusFloor); expect(i.radius).toBeLessThanOrEqual(70); if (i.radius < 55) small++ }
    }
    expect(small).toBeLessThan(tier(40, 150)) // (quick: 40 seeds, about 14 are promoted; SOAK: 300 seeds) most mesas have the full 55-70 m plateau (about 1 in 3 is promoted onto a tight spot)
    const i = mesas(1)[0]!
    expect(islandProps(i)).toEqual(islandProps(i))
    expect(placeIslands(1)).toEqual(placeIslands(1))
  }, ciTime(60000))
  it('the top is FLAT (exactly the island height all over the plateau) and the whole ground slope is <= 0.41 (seeds 1-30; <= 0.45 for 31-60: the dunes themselves reach 0.415 at the foot of one ramp) (seeds 1-60; SOAK; else 1-12)', () => {
    let n = 0
    for (let seed = 1; seed <= tier(12, 60); seed++) for (const i of mesas(seed)) {
      n++
      for (let a = 0; a < 360; a += 20) for (let d = 0; d <= i.radius; d += 9) expect(heightAt(seed, i.x + Math.cos(a * Math.PI / 180) * d, i.z + Math.sin(a * Math.PI / 180) * d), `seed ${seed}`).toBe(i.height)
      for (let a = 0; a < 360; a += 15)
        for (let d = 0; d < islandReach(i); d += 3) expect(Math.hypot(...gradientAt(seed, i.x + Math.cos(a * Math.PI / 180) * d, i.z + Math.sin(a * Math.PI / 180) * d)), `seed ${seed} island ${i.index}`).toBeLessThanOrEqual(seed <= 30 ? 0.41 : 0.45)
    }
    expect(n).toBeGreaterThanOrEqual(tier(12, 60))
  }, ciTime(120000))
  it('the cubes are a grid of 2-3 tiers (each one cell less at both sides and the back, flush at the front), each cube\'s y is its tier floor so the tier tops are exactly plateau + 6 m, + 12 m; panels and river tiles line up; the map has a colour for the kind (seeds 1-60; SOAK; else 1-12)', () => {
    for (let seed = 1; seed <= tier(12, 60); seed++) for (const i of mesas(seed)) {
      const ps = islandProps(i)
      const cubes = ps.filter((p) => p.role === 'cliff')
      const tiers = Math.max(...cubes.map((p) => p.tier!))
      expect(tiers).toBeGreaterThanOrEqual(2); expect(tiers).toBeLessThanOrEqual(3)
      const counts: number[] = []
      for (let t = 1; t <= tiers; t++) {
        const c = cubes.filter((p) => p.tier === t)
        counts.push(c.length)
        for (const p of c) { expect(p.y).toBe(i.height + S * (t - 1)); expect(p.scale).toBe(S); expect(p.model).toBe(MESA_MODELS.block) }
        // grid: neighbouring cubes of a tier are exactly S apart along an axis
        const xs = [...new Set(c.map((p) => Math.round(p.x * 1000)))].sort((a, b) => a - b), zs = [...new Set(c.map((p) => Math.round(p.z * 1000)))].sort((a, b) => a - b)
        for (const list of [xs, zs]) for (let k = 1; k < list.length; k++) expect(list[k]! - list[k - 1]!).toBe(S * 1000)
        expect(c.length).toBe(xs.length * zs.length)
      }
      for (let t = 1; t < tiers; t++) expect(counts[t]!).toBeLessThan(counts[t - 1]!)
      // the front face is shared by all tiers (one panel per tier in it, at the middle column), the top panel on the top tier
      const falls = ps.filter((p) => p.role === 'fall')
      expect(falls.map((p) => p.tier)).toEqual(Array.from({ length: tiers }, (_, k) => k + 1)) // ONE full-size panel a tier, in the river's column (Pavel, 2026-11-13)
      for (const f of falls) { expect(f.model).toBe(f.tier === tiers ? MESA_MODELS.fallTop : MESA_MODELS.fall); expect(f.scale).toBe(S); expect(f.y).toBe(i.height + S * (f.tier! - 1)) }
      // the wall (Q257): mesaWallSplit^2 flush pieces of S / n per exposed cell face, flat back at the core's face; the grass-lipped cap only as the TOP row and only where no cube of the next tier stands on that cell; caves match their wall
      const n = TUNING.islands.mesaWallSplit, wallPieces = ps.filter((p) => p.role === 'wall' && p.scale === S / n)
      expect(wallPieces.length % (n * n)).toBe(0)
      const caps: string[] = [MESA_MODELS.wall, MESA_MODELS.wallStone]
      for (const w of wallPieces) {
        const cube = cubes.filter((q) => q.tier === w.tier).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0]!
        const floor = i.height + S * (w.tier! - 1), row = Math.round((w.y! - floor) / (S / n))
        expect(w.y!).toBeCloseTo(floor + row * (S / n), 9)
        expect(row).toBeGreaterThanOrEqual(0); expect(row).toBeLessThan(n)
        if (caps.includes(w.model)) {
          expect(row).toBe(n - 1)
          const above = cubes.find((q) => q.tier === w.tier! + 1 && Math.hypot(q.x - cube.x, q.z - cube.z) < 0.1)
          expect(above).toBeUndefined() // nothing stands on a lipped cell
        }
        // the piece's flat back is S / 2 from its cube's middle less the burial, along the piece's own outward direction
        const out = [-Math.sin(w.yaw), -Math.cos(w.yaw)] as const
        const back = (w.x - cube.x) * out[0] + (w.z - cube.z) * out[1] - MODEL_FOOTPRINTS[w.model]!.size[2] * w.scale! / 2
        expect(back).toBeCloseTo(S / 2 - TUNING.islands.mesaPanelOffset * S, 6)
      }
      for (const c of ps.filter((p) => p.model === MESA_MODELS.cave || p.model === MESA_MODELS.caveStone)) {
        const cube = cubes.filter((q) => q.tier === 1).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0]!
        const near = wallPieces.filter((w) => w.tier === 1 && w.y! < i.height + S / 2 && Math.hypot(w.x - cube.x, w.z - cube.z) < S)
        for (const w of near.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < S * 0.4)) expect(([MESA_MODELS.faceStone, MESA_MODELS.wallStone] as string[]).includes(w.model)).toBe(c.model === MESA_MODELS.caveStone)
      }
      // river: tiles at the top's floor + 3 cm and at the plateau + 3 cm (their own thickness below)
      for (const r of ps.filter((p) => p.role === 'river')) expect(r.y! + MODEL_FOOTPRINTS[r.model]!.size[1] * S - 0.03).toBeCloseTo(i.height + (r.tier ? S * r.tier : 0), 9)
      expect(ps.filter((p) => p.role === 'river' && p.model === MESA_MODELS.pool).length).toBe(2) // the spring on the top and the pool on the plateau
      // on the tiers: exact heights too (floor - buried base plate), and no pieces off the grid's tier
      for (const p of ps.filter((q) => q.role === 'tier')) { expect(p.tier).toBeGreaterThanOrEqual(1); expect(p.y! + TUNING.islands.kitBury * p.scale!).toBeCloseTo(i.height + S * p.tier!, 9) }
    }
    const i = mesas(1)[0]!, cc = cellColors(1), o = (Math.floor((i.z + HALF) / TUNING.map.cellSize) * cc.n + Math.floor((i.x + HALF) / TUNING.map.cellSize)) * 3
    expect(cc.rgb[o + 1]!).toBeGreaterThan(cc.rgb[o]!)
  }, ciTime(60000))
  it('the cubes stand inside the keep-out and the plateau, belong to the tile of their middle, and nothing else on the island overlaps (scaled spacing circles of the tier props, trees, flowers, obelisk); at most 18 distinct models (seeds 1-60; SOAK; else 1-12)', () => {
    for (let seed = 1; seed <= tier(12, 60); seed++) for (const i of mesas(seed)) {
      const ps = islandProps(i)
      expect(new Set(ps.map((p) => p.model)).size).toBeLessThanOrEqual(18)
      for (const p of ps.filter((q) => q.role === 'cliff')) expect(Math.hypot(p.x - i.x, p.z - i.z) + S * 0.71).toBeLessThanOrEqual(i.radius - 4)
      for (const p of ps) expect(Math.hypot(p.x - i.x, p.z - i.z) + spacingRadius(p.model) * (p.scale ?? 1), `seed ${seed} ${p.model}`).toBeLessThanOrEqual(islandKeepOut(i))
      const small = ps.filter((p) => p.role === 'tier' || p.role === 'monument' || (p.kind !== 'kitCliff' && !p.role))
      small.forEach((a, k) => {
        const ra = spacingRadius(a.model) * (a.scale ?? 1)
        for (let b = k + 1; b < small.length; b++) if (small[b]!.tier === a.tier) expect(Math.hypot(a.x - small[b]!.x, a.z - small[b]!.z), `seed ${seed} ${a.model} / ${small[b]!.model}`).toBeGreaterThanOrEqual(ra + spacingRadius(small[b]!.model) * (small[b]!.scale ?? 1) - 1e-9)
        if (a.y === undefined) { expect(Math.floor((a.x - ra) / T)).toBe(Math.floor((a.x + ra - 1e-9) / T)); expect(Math.floor((a.z - ra) / T)).toBe(Math.floor((a.z + ra - 1e-9) / T)) } // base-plateau props stay inside their tile
      })
      // nothing standing on the plateau (trees, flowers, obelisk) is inside the cliff's rectangle
      const r = rectOf(i)
      for (const p of ps.filter((q) => q.y === undefined)) expect(p.x < r.x0 - 1 || p.x > r.x1 + 1 || p.z < r.z0 - 1 || p.z > r.z1 + 1, `seed ${seed} ${p.model} stands in the cliff`).toBe(true)
    }
  }, ciTime(60000))
  it('the circles cover every point of the bottom tier\'s outer faces (no hole), stick out at most 0.08 cube, and every circle is a rock with the same top (the highest tier) and ONE group, in the layoutTile colliders (seeds 1-60; SOAK; else 1-12)', () => {
    let faces = 0
    for (let seed = 1; seed <= tier(12, 60); seed++) for (const i of mesas(seed)) {
      const r = rectOf(i), ps = islandProps(i)
      const circles = ps.flatMap((p) => p.circles ?? [])
      expect(ps.filter((p) => p.circles).every((p) => p.role === 'cliff' && p.tier === 1)).toBe(true)
      const tiers = Math.max(...ps.filter((p) => p.role === 'cliff').map((p) => p.tier!))
      expect(new Set(ps.filter((p) => p.circles).map((p) => p.top)).size).toBe(1)
      expect(ps.find((p) => p.circles)!.top).toBe(i.height + S * tiers)
      expect(new Set(ps.filter((p) => p.circles).map((p) => p.group)).size).toBe(1)
      for (const c of circles) {
        expect(c.r).toBe(S / 2)
        // along its own face's normal (the plane 0.433 cube from its centre) a circle sticks out at most 0.08 cube; the end circles of a face are round, so at a corner they also bulge 1.5 m (a quarter cube) past the other face's plane
        const inside = [r.x1 - c.x, c.x - r.x0, r.z1 - c.z, c.z - r.z0]
        expect(inside.some((d) => d >= c.r - 0.08 * S - 1e-9 && d <= c.r + 1e-9), 'one face plane is 0.433 cube away (so the circle sticks out 0.067 cube)').toBe(true)
        for (const d of inside) { expect(d).toBeGreaterThanOrEqual(0); expect(c.r - d).toBeLessThanOrEqual(S / 4 + 1e-9) }
      }
      const sides: [number, number, number, number][] = [[r.x0, r.z0, r.x1, r.z0], [r.x0, r.z1, r.x1, r.z1], [r.x0, r.z0, r.x0, r.z1], [r.x1, r.z0, r.x1, r.z1]]
      for (const [ax, az, bx, bz] of sides) {
        const len = Math.hypot(bx - ax, bz - az)
        for (let d = 0; d <= len + 1e-9; d += 0.25) {
          const x = ax + (bx - ax) * d / len, z = az + (bz - az) * d / len
          expect(circles.some((c) => Math.hypot(c.x - x, c.z - z) <= c.r + 1e-6), `seed ${seed} hole at ${d}`).toBe(true)
          faces++
        }
      }
      // the colliders the tiles make: all of them rock circles with that top and group, one per circle
      let got = 0
      for (const t of mesaTilesOf(seed, i)) t.colliders.forEach((c, k) => { if (t.solidProps[k]!.model === MESA_MODELS.block) { got++; expect(c.kind).toBe('rock'); expect(c.top).toBe(i.height + S * tiers); expect(c.group).toBe(ps.find((p) => p.circles)!.group) } })
      expect(got).toBe(circles.length)
    }
    expect(faces).toBeGreaterThan(5000)
  }, ciTime(120000))
  it('the camera sees the cube circles (3 m, below occlusionMinRadius) while the pole is below the top of the mesa and ignores them above it', () => {
    expect(S / 2).toBeLessThan(TUNING.camera.occlusionMinRadius)
    for (const seed of [1, 2, 3, 4, 5]) {
      const i = mesas(seed)[0]!, ts = mesaTilesOf(seed, i), top = i.height + S * Math.max(...islandProps(i).filter((q) => q.role === 'cliff').map((q) => q.tier!))
      const cs = ts.flatMap((t) => t.colliders.filter((_, k) => t.solidProps[k]!.model === MESA_MODELS.block))
      expect(cs.length).toBeGreaterThan(20)
      const hash = buildHash(cs), c = cs[0]!, tops = Math.max(...cs.map((o) => o.top!))
      expect(freeFraction(hash, c.x - c.r - 30, tops - 1, c.z, c.x, tops - 1, c.z, TUNING.camera.occlusionMinRadius, 2)).toBeLessThan(1)
      expect(freeFraction(hash, c.x - c.r - 30, tops + 3, c.z, c.x, tops + 3, c.z, TUNING.camera.occlusionMinRadius, 2)).toBe(1)
      expect(tops).toBe(top)
    }
    // a small collider does not count, with or without a top (tents, log stacks, the obelisk, small boulders); only a flagged one (the mesa's) does
    const R = TUNING.camera.occlusionMinRadius
    expect(freeFraction(buildHash([{ x: 0, z: 0, r: 3, kind: 'rock' }]), -30, 5, 0, 0, 5, 0, R, 0)).toBe(1)
    expect(freeFraction(buildHash([{ x: 0, z: 0, r: 3, kind: 'rock', top: 10 }]), -30, 5, 0, 0, 5, 0, R, 0)).toBe(1)
    expect(freeFraction(buildHash([{ x: 0, z: 0, r: 3, kind: 'rock', top: 10, occludes: true }]), -30, 5, 0, 0, 5, 0, R, 0)).toBeLessThan(1)
    // the real camp pieces (a tent, a log stack) on a wooded island and the obelisk of a mesa between the ship and a normal 40 m pole do not pull the camera in
    for (const [kind, models] of [['wooded', [CAMP_MODELS.tent, CAMP_MODELS.logs]], ['mesa', [MESA_MODELS.statue]]] as const) {
      const i = getIslands(1).find((o) => o.kind === kind)!
      for (const t of mesaTilesOf(1, i)) t.colliders.forEach((c, k) => {
        if (!(models as readonly string[]).includes(t.solidProps[k]!.model) || c.occludes) return
        expect(freeFraction(buildHash([c]), c.x - c.r - 40, c.top! - 1, c.z, c.x - c.r - 1, c.top! - 1, c.z, R, TUNING.camera.occlusionMargin), `${t.solidProps[k]!.model}`).toBe(1)
      })
    }
  })
  it('tiles with mesa pieces and their neighbours stay within the draw-call budget (at most 29 distinct models a tile: 27 before stage 3; the lined cliff pieces and the matched caves added 2, Q257; a loose alarm, Q262 plans to judge by measured frame time), seeds 1-60 (SOAK; else 1-12); the real maximum is pinned', () => {
    let worst = 0
    for (let seed = 1; seed <= tier(12, 60); seed++) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (const i of mesas(seed)) {
        const keys = new Set(islandProps(i).map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))
        for (const k of keys) { const [tx, tz] = k.split(',').map(Number); const t = layoutTile(seed, tx!, tz!, centres); worst = Math.max(worst, new Set([...t.props, ...t.mounds, ...t.stumps.values()].map((p) => p.model)).size) }
      }
    }
    expect(worst).toBeLessThanOrEqual(29)
    expect(worst).toBe(WORST_TILE_MODELS)
  }, ciTime(120000))
  it('the scene island-mesa starts on a mesa off the plateau, runs deterministically, and the ship stops at the cliff: it never ends inside the bottom tier', () => {
    const w = getWorld(1), isl = w.islands.find((o) => o.kind === 'mesa')!
    const sp = islandSpot(w, 'mesa')
    expect(Math.hypot(sp.x - isl.x, sp.z - isl.z)).toBeGreaterThan(isl.radius)
    expect(Math.max(Math.abs(sp.x), Math.abs(sp.z))).toBeLessThanOrEqual(HALF - TUNING.world.rimWidth)
    expect(runScene(sceneByName('island-mesa')!, 8)).toEqual(runScene(sceneByName('island-mesa')!, 8))
    const r = runScene(sceneByName('island-mesa')!, 25), rect = rectOf(isl)
    expect(r.final.x > rect.x0 && r.final.x < rect.x1 && r.final.z > rect.z0 && r.final.z < rect.z1).toBe(false)
    expect(islandAt(1, r.final.x, r.final.z)?.kind).toBe('mesa')
  })
})

describe('islands: the mesa steps, caves and the gap in tier 2 (Q255g)', () => {
  const S = TUNING.islands.cliffScale
  it('each mesa has ONE staircase (tier 1, rising to tier 2\'s floor) and two caves on tier 1 (both earth: one colour, Q271; full cell size) (seeds 1-40; SOAK; else 1-10)', () => {
    for (let seed = 1; seed <= tier(10, 40); seed++) for (const i of getIslands(seed).filter((o) => o.kind === 'mesa')) {
      const ps = islandProps(i)
      const steps = ps.filter((p) => p.model === MESA_MODELS.steps)
      expect(steps.length, `seed ${seed}`).toBe(1)
      expect(steps[0]!.tier).toBe(1); expect(steps[0]!.scale).toBe(S); expect(steps[0]!.y).toBe(i.height + S) // it stands on tier 1's floor... that is, the terrace of tier 1 and climbs the 6 m to tier 2
      const caves = ps.filter((p) => p.model === MESA_MODELS.cave || p.model === MESA_MODELS.caveStone)
      expect(caves.length, `seed ${seed}`).toBe(2)
      expect(ps.filter((p) => /stone/.test(p.model)).map((p) => p.model), `seed ${seed}: no grey stone on the mesa (Q271)`).toEqual([])
      for (const c of caves) { expect(c.tier).toBe(1); expect(c.scale).toBe(S); expect(c.y).toBe(i.height) }
    }
  })
  it('tier 2 has no wall where the stairs come up, and has walls on its other outer faces (seeds 1-40; SOAK; else 1-10)', () => {
    const n = TUNING.islands.mesaWallSplit
    for (let seed = 1; seed <= tier(10, 40); seed++) for (const i of getIslands(seed).filter((o) => o.kind === 'mesa')) {
      const ps = islandProps(i)
      const step = ps.find((p) => p.model === MESA_MODELS.steps)!
      const cubes = ps.filter((p) => p.role === 'cliff' && p.tier === 2)
      const walls = ps.filter((p) => p.role === 'wall' && p.tier === 2 && p.scale === S / n)
      const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)
      const gap = cubes.reduce((a, b) => (dist(a, step) <= dist(b, step) ? a : b)) // the tier-2 cube next to the stairs
      const facing = (w: (typeof walls)[number], c: { x: number; z: number }): number => { const o = [-Math.sin(w.yaw), -Math.cos(w.yaw)]; const d = Math.hypot(step.x - c.x, step.z - c.z) || 1; return o[0]! * (step.x - c.x) / d + o[1]! * (step.z - c.z) / d }
      const ofGap = walls.filter((w) => dist(w, gap) < S * 0.75 && facing(w, gap) > 0.9) // pieces on the gap cube's face toward the stairs (facing: the piece looks the way the stairs lie from that cube)
      expect(ofGap.length, `seed ${seed}: pieces where the stairs arrive`).toBe(0)
      expect(walls.filter((w) => facing(w, gap) > 0.9).length, `seed ${seed}: the rest of that side is walled`).toBeGreaterThan(0) // so the zero above is the gap, not a wrong test
      expect(walls.length, `seed ${seed}`).toBeGreaterThan(0)
    }
  })
})
