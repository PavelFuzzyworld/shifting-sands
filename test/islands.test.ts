import { afterEach, describe, expect, it } from 'vitest'
import { biomeWeightsAt } from '../src/sim/biomes.ts'
import { addColliders, buildHash, freeFraction, layered } from '../src/sim/collision.ts'
import { getIslands, islandAt, islandKeepOut, islandProps, islandPropsInTile, islandReach, placeIslands, rockSolidRadius } from '../src/sim/islands.ts'
import { clearPropStream, layoutTile, newPropStream, spacingRadius, updatePropStream } from '../src/sim/props.ts'
import { cellColors } from '../src/sim/mapView.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { gradientAt, newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { fell } from '../src/sim/trees.ts'
import { runScene, sceneByName } from '../src/sim/testScenes.ts'
import { heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { getWorld, islandSpot, placeVillages } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'

afterEach(() => { setPads([]); setTerrainOverride(undefined) })

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const HALF = TUNING.world.size / 2
const T = TUNING.props.tile

describe('islands: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeIslands(1)).toEqual(placeIslands(1))
    expect(placeIslands(1)).not.toEqual(placeIslands(2))
  })
  it('keeps the rules for seeds 1-60: 8-12 islands, dunes / flats only, 150 m from villages, 200 m apart, inside the rim, both kinds', () => {
    const w = [0, 0, 0, 0]
    for (let seed = 1; seed <= 60; seed++) {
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
        expect(i.radius).toBeGreaterThanOrEqual(i.kind === 'rock' ? 72 : 18); expect(i.radius).toBeLessThanOrEqual(i.kind === 'rock' ? 86 : 40)
        expect(i.height).toBeGreaterThanOrEqual(3); expect(i.height).toBeLessThanOrEqual(6)
        expect(i.gaps.length).toBe(i.kind === 'rock' ? (i.gaps.length === 2 ? 2 : 1) : 0)
      }
    }
  })
  it('every seed 1-300 places at least 8 (and at most 12) islands, 200 m apart and (relaxed only when a seed needs it) about a reach-sum apart', () => {
    const limits = { min: 99, max: 0 }
    for (let seed = 1; seed <= 300; seed++) {
      const l = placeIslands(seed)
      limits.min = Math.min(limits.min, l.length); limits.max = Math.max(limits.max, l.length)
      for (const a of l) for (const b of l) if (a !== b) {
        const d = Math.hypot(a.x - b.x, a.z - b.z)
        expect(d, `seed ${seed}`).toBeGreaterThanOrEqual(200)
        expect(d, `seed ${seed}: blends overlap too much`).toBeGreaterThanOrEqual((islandReach(a) + islandReach(b)) * 0.8 - 1e-6)
      }
    }
    expect(limits.min).toBeGreaterThanOrEqual(8); expect(limits.max).toBeLessThanOrEqual(12)
  }, 60000)
  it('the reach-sum spacing holds within 10 % for seeds 1-60', () => {
    for (let seed = 1; seed <= 60; seed++) { const l = placeIslands(seed); for (const a of l) for (const b of l) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(Math.min((islandReach(a) + islandReach(b)), (islandReach(a) + islandReach(b)) * 0.9) - 1e-6) }
  })
  it('runs after the villages: the seed-1 village list is unchanged', () => {
    const pts = placeVillages(1).map((p) => [Math.round(p.cx), Math.round(p.cz)])
    expect(pts).toEqual([[0, 300], [-40, -192], [-526, -189], [480, 346], [533, -101]])
    expect(getWorld(1).villages.map((v) => v.name)).toEqual(['Ember Quay', 'Saltwick', "Gale's End", 'Hollow Anchor', 'Sunken Keel'])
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
  it('the island scenes start inside the play area (not in the rim ramp), off the plateau, for seeds 1-30', () => {
    for (let seed = 1; seed <= 30; seed++) {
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
    expect(performance.now() - t0).toBeLessThan(2500)
  })
  it('the map shows island ground in its own colour (no icon)', () => {
    const i = getIslands(1).find((o) => o.kind === 'green')!
    const cc = cellColors(1)
    const o = (Math.floor((i.z + HALF) / TUNING.map.cellSize) * cc.n + Math.floor((i.x + HALF) / TUNING.map.cellSize)) * 3
    expect(cc.rgb[o + 1]!).toBeGreaterThan(cc.rgb[o]!) // green: more green than red (sand and rock are redder)
  })
})

describe('islands: props', () => {
  it('every rock island (seeds 1-60) has a continuous wall of big sand rocks: each declared gap is open (>= 6 m between colliders), no other hole the hull could slip through (< 4.4 m), the rocks overlap and vary', () => {
    let checked = 0
    for (let seed = 1; seed <= 60; seed++)
      for (const i of placeIslands(seed).filter((o) => o.kind === 'rock')) {
        const R = i.radius * 0.9
        const wall = islandProps(i).filter((p) => p.role === 'wall')
          .map((p) => ({ a: Math.atan2(p.z - i.z, p.x - i.x), r: rockSolidRadius(p.model, p.scale!), x: p.x, z: p.z, scale: p.scale!, d: Math.hypot(p.x - i.x, p.z - i.z), model: p.model }))
          .sort((p, q) => p.a - q.a)
        expect(wall.length, `seed ${seed} island ${i.index}`).toBeGreaterThan(5)
        for (const w of wall) {
          expect(w.scale).toBeGreaterThanOrEqual(TUNING.islands.wallScaleMin); expect(w.scale).toBeLessThanOrEqual(TUNING.islands.wallScaleMax)
          expect(Math.abs(w.d - R)).toBeLessThanOrEqual(R * TUNING.islands.wallJitter + 1e-6)
          expect(w.model).toMatch(/^rocks-sand-/)
        }
        expect(new Set(wall.map((w) => Math.round(w.d))).size, 'the radius is jittered').toBeGreaterThan(3)
        const holes = wall.map((p, k) => { const q = wall[(k + 1) % wall.length]!; return Math.hypot(q.x - p.x, q.z - p.z) - p.r - q.r })
        const open = holes.filter((h) => h >= 6)
        expect(open.length, `seed ${seed} island ${i.index}: openings ${holes.map((h) => h.toFixed(1))}`).toBe(i.gaps.length)
        for (const [k, h] of holes.entries()) if (h >= 6) expect(h, `seed ${seed} island ${i.index}: opening ${k} is wider than declared`).toBeLessThanOrEqual(Math.max(...i.gaps.map((g) => g.w)) + 8)
        for (const h of holes) if (h < 6) expect(h, `seed ${seed} island ${i.index} hull-sized hole`).toBeLessThan(4.4)
        expect(holes.filter((h) => h < 0).length, 'neighbours overlap heavily').toBeGreaterThan(wall.length / 2)
        for (const g of i.gaps) { // no rock's collider reaches into a declared gap
          for (const w of wall) expect(Math.abs(Math.atan2(Math.sin(w.a - g.a), Math.cos(w.a - g.a))) * R, `seed ${seed} island ${i.index}: a rock in a gap`).toBeGreaterThanOrEqual(g.w / 2 + w.r - 1)
        }
        checked++
      }
    expect(checked).toBeGreaterThan(80)
  })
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
            if (!ps.some((q) => q.x === p.x && q.z === p.z && q.model === p.model)) expect(Math.hypot(p.x - i.x, p.z - i.z), `${p.model} scattered on island ${i.index}`).toBeGreaterThan(islandKeepOut(i))
        expect(mine.size).toBe(ps.length)
      }
    }
  })
  it('a rock island has a giant rock cluster in the middle (10x or so, solid with a footprint-sized collider) inside its wall', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const w = getWorld(seed), centres = w.villages.map((v) => v.village)
      for (const i of w.islands.filter((o) => o.kind === 'rock')) {
        const big = islandProps(i).filter((p) => p.role === 'giant')
        expect(big.length, `seed ${seed} island ${i.index}`).toBeGreaterThanOrEqual(2); expect(big.length).toBeLessThanOrEqual(3)
        const main = big[0]!
        expect(main.scale!).toBeGreaterThanOrEqual(9); expect(main.scale!).toBeLessThanOrEqual(TUNING.islands.giantScaleMax)
        expect([main.x, main.z]).toEqual([i.x, i.z])
        const t = layoutTile(seed, Math.floor(i.x / T), Math.floor(i.z / T), centres)
        const solid = t.colliders.filter((c) => Math.hypot(c.x - i.x, c.z - i.z) < 1 && c.kind === 'rock')
        expect(solid.length).toBe(1)
        expect(solid[0]!.r).toBeGreaterThan(12) // a footprint, not a small rock's 1.7 m
        expect(t.props.find((p) => p.scale === main.scale)).toBeDefined()
        expect(main.model).toMatch(/^rocks-sand-/)
      }
    }
  })
  it('the giants stay at least 4.4 m (a hull circle) clear of the wall rocks, and sand patches stay off them (seeds 1-60)', () => {
    for (let seed = 1; seed <= 60; seed++)
      for (const i of placeIslands(seed).filter((o) => o.kind === 'rock')) {
        const ps = islandProps(i)
        const giants = ps.filter((p) => p.role === 'giant'), wall = ps.filter((p) => p.role === 'wall')
        for (const b of giants) for (const r of wall)
          expect(Math.hypot(b.x - r.x, b.z - r.z) - rockSolidRadius(b.model, b.scale!) - rockSolidRadius(r.model, r.scale!), `seed ${seed} island ${i.index}: giant to wall`).toBeGreaterThanOrEqual(4.4)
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
  it('every big rock (scattered, wall, giants) that layoutTile makes is a collider the camera test sees: radius = rockSolidRadius, with a top', () => {
    let seen = 0
    for (const seed of [1, 2]) {
      const centres = getWorld(seed).villages.map((v) => v.village)
      for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++) {
        const t = layoutTile(seed, tx, tz, centres)
        t.solidProps.forEach((p, k) => {
          if (!p.scale) return
          const c = t.colliders[k]!
          expect(c.r).toBeCloseTo(rockSolidRadius(p.model, p.scale), 9)
          expect(c.top!).toBeCloseTo(p.y + MODEL_FOOTPRINTS[p.model]!.size[1] * p.scale, 9)
          const hash = buildHash([c])
          if (c.r >= TUNING.camera.occlusionMinRadius) { expect(freeFraction(hash, c.x - c.r - 30, c.top! - 1, c.z, c.x, c.top! - 1, c.z, TUNING.camera.occlusionMinRadius, 2)).toBeLessThan(1); seen++ }
        })
      }
    }
    expect(seen).toBeGreaterThan(20)
  })
  it('on every rock island the giants block a camera pole from the middle of the wall (seeds 1-12)', () => {
    for (let seed = 1; seed <= 12; seed++) {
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
          const k = t.solidProps.indexOf(p)
          expect(t.colliders[k]!.r).toBeCloseTo(rockSolidRadius(p.model, p.scale!), 9)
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
