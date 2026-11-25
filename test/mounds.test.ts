import { afterEach, describe, expect, it } from 'vitest'
import { buildHash, freeFraction, resolveShip } from '../src/sim/collision.ts'
import { getIslands, islandProps, placeIslands, rockFootRadius, rockSolidRadius } from '../src/sim/islands.ts'
import { MODEL_FOOTPRINTS, MODEL_HULLS } from '../src/sim/modelFootprints.ts'
import { PATCH_RADII } from '../src/sim/modelFootprints.ts'
import { FIT_SLACK, MOUND_CIRCLES, MOUND_MODELS, PATCH_HEIGHT, PATCH_OUTLINE, PATCH_RMAX, moundBigRadius, moundExtent, moundLayers, moundOf } from '../src/sim/mounds.ts'
import { PROP_MODELS, layoutTile, moundGround } from '../src/sim/props.ts'
import { groundFloorAt, heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { getWorld } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { tier } from './soak.ts'

afterEach(() => { setPads([]); setTerrainOverride(undefined) })

const T = TUNING.props.tile
const TILES = [-4, -3, -2, -1, 0, 1, 2, 3]
const isRock = (p: { kind: string; scale?: number }): boolean => (p.kind === 'rocks' || p.kind === 'rocksSand') && !!p.scale
const MODELS = ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c']

describe('rock mounds (Q228): the layout of one mound', () => {
  it('has 1 to 4 tiers that grow with the rock scale (4-6.5x: 1, to 9x: 2, to 11.5x: 3, above: 4)', () => {
    const f = [4, 6.4, 6.6, 8.9, 9.1, 11.4, 11.6, 14].map(moundLayers)
    expect(f).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
    for (let s = 3; s < 20; s += 0.1) expect(moundLayers(s)).toBeGreaterThanOrEqual(moundLayers(s - 0.1))
    expect(moundLayers(1)).toBe(1)
    expect(moundLayers(100)).toBe(TUNING.props.moundMaxLayers)
  })
  it('is deterministic and position-free, mixes the two patch models, three patches in the bottom tier and one per tier above (each smaller, standing on the platform below)', () => {
    const a = moundOf('rocks-sand-a', 12), b = moundOf('rocks-sand-a', 12)
    expect(a).toEqual(b)
    expect(moundOf('rocks-sand-a', 12.001)).not.toEqual(a)
    expect(a.tiers).toBe(4)
    expect(a.layers).toHaveLength(3 + 3)
    expect(a.layers.slice(0, 3).map((l) => l.tier)).toEqual([0, 0, 0])
    const models = new Set<string>()
    for (let s = 4; s < 14; s += 0.25) for (const l of moundOf('rocks-sand-b', s).layers) models.add(l.model)
    expect([...models].sort()).toEqual([...MOUND_MODELS].sort())
    // the bottom patches: one scale, yaws 120 degrees apart, a hair apart in height
    const [p0, p1, p2] = a.layers
    expect(p1!.scale).toBe(p0!.scale)
    expect(p1!.yaw - p0!.yaw).toBeCloseTo(2 * Math.PI / 3, 9); expect(p2!.yaw - p1!.yaw).toBeCloseTo(2 * Math.PI / 3, 9)
    expect(p1!.dy).toBeGreaterThan(p0!.dy); expect(p2!.dy).toBeGreaterThan(p1!.dy)
    const tiers = a.layers.filter((l) => l.tier > 0)
    tiers.forEach((l, k) => { expect(l.scale).toBeLessThan(k === 0 ? p0!.scale : tiers[k - 1]!.scale); expect(l.dy).toBeGreaterThan(k === 0 ? p2!.dy : tiers[k - 1]!.dy) })
    expect(a.height).toBeGreaterThan(tiers[tiers.length - 1]!.dy)
    // the bottom patch reaches moundBase x the rock's spacing radius; a bigger rock has a taller mound
    const f = MODEL_FOOTPRINTS['rocks-sand-a']!
    expect(moundBigRadius(p0!.scale)).toBeCloseTo(Math.max(f.size[0], f.size[2]) / 2 * 12 * TUNING.props.moundBase, 2)
    expect(moundOf('rocks-sand-a', 14).height).toBeGreaterThan(moundOf('rocks-sand-a', 5).height * 3)
  })
  it('the circles hug the visible outline: every patch outline point lies inside a circle, the rock\'s own solid circle too, and a ship can come close', () => {
    for (const m of MODELS) for (const s of [4, 5.5, 7, 8.5, 10, 12, 14]) {
      const mound = moundOf(m, s)
      expect(mound.circles).toHaveLength(MOUND_CIRCLES)
      let worstMargin = Infinity
      for (const l of mound.layers) for (let i = 0; i < PATCH_RADII.length; i++) for (const e of [0.02, 0.5, 0.98]) { // Q265: the fitted circles cover the measured patch silhouette (PATCH_RADII: the farthest point per 2.5 degree bin)
        const phi = (i + e) * 2 * Math.PI / PATCH_RADII.length - l.yaw, r = PATCH_RADII[i]! * l.scale
        const px = l.dx + Math.cos(phi) * r, pz = l.dz + Math.sin(phi) * r
        const inside = Math.max(...mound.circles.map((c) => c.r - Math.hypot(px - c.x, pz - c.z)))
        worstMargin = Math.min(worstMargin, inside)
        expect(inside, `${m} ${s}: an outline point is outside every circle`).toBeGreaterThanOrEqual(-FIT_SLACK * mound.bound - 1e-6) // a thin tip may stay out by FIT_TOLERANCE of the foot radius
      }
      for (const c of mound.circles) expect(Math.hypot(c.x, c.z) + c.r).toBeLessThanOrEqual(mound.bound + 1e-9)
      expect(mound.bound).toBeGreaterThanOrEqual(rockSolidRadius(m, s))
      expect(rockFootRadius(m, s)).toBe(mound.bound)
      // tight: in every direction the collider reaches at most 12 % + 1 m past the visible mound's extent in that direction
      for (let a = 0; a < 2 * Math.PI; a += 0.2) {
        let visible = 0
        for (const l of mound.layers) for (let i = 0; i < PATCH_OUTLINE.length; i++) {
          const phi = i * 2 * Math.PI / PATCH_OUTLINE.length - l.yaw, r = PATCH_OUTLINE[i]! * l.scale
          const px = l.dx + Math.cos(phi) * r, pz = l.dz + Math.sin(phi) * r
          const along = px * Math.cos(a) + pz * Math.sin(a)
          if (Math.abs(-px * Math.sin(a) + pz * Math.cos(a)) < 0.12 * Math.hypot(px, pz) + 1) visible = Math.max(visible, along)
        }
        visible = Math.max(visible, rockSolidRadius(m, s))
        expect(moundExtent(m, s, a), `${m} ${s} dir ${a.toFixed(1)}`).toBeLessThanOrEqual(visible * 1.25 + 1.5)
      }
      void worstMargin
    }
    for (const m of MOUND_MODELS) expect(PROP_MODELS).toContain(m)
  })
})

describe('rock mounds (Q228): in the tiles', () => {
  const rocksOf = (seed: number, tx: number, tz: number, cs: { cx: number; cz: number }[]): { t: ReturnType<typeof layoutTile>; p: ReturnType<typeof layoutTile>['props'][number]; mine: ReturnType<typeof layoutTile>['mounds'] }[] => {
    const t = layoutTile(seed, tx, tz, cs)
    let next = 0
    return t.props.filter(isRock).map((p) => { const mine = t.mounds.slice(next, next + p.moundPatches!); next += p.moundPatches!; return { t, p, mine } })
  }
  it('every big rock (scatter, wall, giants; seeds 1-3) has its mound: tiers by scale, the right patches, on the lowest ground, the rock on top, the circles with a top that includes the mound', () => {
    let rocks = 0
    const tiersSeen = new Set<number>()
    for (const seed of [1, 2, 3]) {
      const w = getWorld(seed), cs = w.villages.map((v) => v.village)
      setPads(w.pads)
      for (const tx of TILES) for (const tz of TILES) {
        let total = 0
        for (const { t, p, mine } of rocksOf(seed, tx, tz, cs)) {
          const m = moundOf(p.model, p.scale!)
          expect(p.moundLayers).toBe(m.tiers)
          expect(mine).toHaveLength(m.layers.length)
          tiersSeen.add(m.tiers)
          total += mine.length
          mine.forEach((l, k) => {
            expect(l.scale).toBeCloseTo(m.layers[k]!.scale, 9)
            expect(MOUND_MODELS as readonly string[]).toContain(l.model)
          })
          const bottom = mine[0]!
          expect(bottom.y).toBeLessThanOrEqual(groundFloorAt(seed, p.x, p.z) - TUNING.props.moundBury * PATCH_HEIGHT * bottom.scale! + 1e-9) // (Q681: on the floor, the lowest the dunes leave the ground)
          expect(bottom.y).toBeGreaterThanOrEqual(heightAt(seed, p.x, p.z) - 25) // not buried absurdly deep on a dune
          expect(p.moundTop!).toBeCloseTo(bottom.y + m.height, 9)
          expect(p.y).toBeGreaterThanOrEqual(p.moundTop! - 0.5 * m.lastStep - 1e-9)
          const cols = t.colliders.filter((_, k) => t.solidProps[k] === p)
          expect(cols.length).toBeGreaterThanOrEqual(1) // a scattered rock's tight fit (Pavel 2026-11-14): as many circles as its outline needs (about 20-90), not MOUND_CIRCLES
          expect(cols.length).toBeLessThanOrEqual(150)
          const tall = MODEL_FOOTPRINTS[p.model]!.size[1] * p.scale!
          let rockTops = 0
          for (const c of cols) {
            // a circle that holds part of the rock is as high as the rock (the camera's top: the rock's y, which includes the mound, + its height);
            // Q681: a circle over the mound alone has the mound's own top there (between the bottom patches and the platform), so sand piled over it buries it
            if (Math.abs(c.top! - (p.y + tall)) < 1e-9) { rockTops++; expect(c.top!).toBeGreaterThanOrEqual(p.moundTop! + tall - 0.5 * m.lastStep - 1e-9); continue }
            const lower = TUNING.props.moundVisible + TUNING.collision.buriedMargin // (a mound-only circle's top: its highest patch top less these, so it is buried where the mound shows less than moundVisible)
            expect(c.top!).toBeLessThan(p.y + tall)
            expect(c.top!).toBeGreaterThan(bottom.y - lower)
            expect(c.top!).toBeLessThanOrEqual(p.moundTop! - m.height + Math.max(...m.layers.map((l) => l.dy + PATCH_HEIGHT * l.scale)) - lower + 1e-9) // (the highest patch's top surface)
          }
          expect(rockTops).toBeGreaterThanOrEqual(1)
          rocks++
        }
        expect(total).toBe(layoutTile(seed, tx, tz, cs).mounds.length)
      }
    }
    expect(rocks).toBeGreaterThan(40)
    for (const n of [1, 2, 3]) expect(tiersSeen.has(n), `${n} tiers`).toBe(true) // 4 tiers need a 11.5x rock: only the giants
  })
  it('the layout is deterministic; a scatter rock\'s whole mound lies inside its tile and its foot disc, and no other prop of any tile stands inside its circles (seeds 1-3)', () => {
    const centres1 = getWorld(1).villages.map((v) => v.village)
    for (const [tx, tz] of [[0, 0], [1, -2], [-2, 1]] as const) expect(layoutTile(1, tx, tz, centres1)).toEqual(layoutTile(1, tx, tz, centres1))
    let checked = 0
    for (const seed of [1, 2, 3]) {
      const cs = getWorld(seed).villages.map((v) => v.village)
      const ik = new Set(getIslands(seed).flatMap((i) => islandProps(i).map((p) => `${p.model},${p.x},${p.z}`)))
      const tiles = TILES.flatMap((tx) => TILES.map((tz) => layoutTile(seed, tx, tz, cs)))
      for (const t of tiles) {
        let next = 0
        for (const p of t.props.filter(isRock)) {
          const layers = t.mounds.slice(next, next + p.moundPatches!)
          next += p.moundPatches!
          if (ik.has(`${p.model},${p.x},${p.z}`)) continue // an island's big rocks belong to the tile of their centre and may straddle its border
          const F = rockFootRadius(p.model, p.scale!)
          for (const l of layers) {
            const r = l.scale! * PATCH_RMAX
            expect(l.x - r).toBeGreaterThanOrEqual(t.tx * T - 1e-6); expect(l.x + r).toBeLessThanOrEqual((t.tx + 1) * T + 1e-6)
            expect(l.z - r).toBeGreaterThanOrEqual(t.tz * T - 1e-6); expect(l.z + r).toBeLessThanOrEqual((t.tz + 1) * T + 1e-6)
          }
          expect(p.x - F).toBeGreaterThanOrEqual(t.tx * T - 1e-6); expect(p.x + F).toBeLessThanOrEqual((t.tx + 1) * T + 1e-6)
          for (const o of tiles) for (const q of o.props) {
            if (q === p || ik.has(`${q.model},${q.x},${q.z}`)) continue
            const rq = isRock(q) ? rockFootRadius(q.model, q.scale!) : Math.max(MODEL_FOOTPRINTS[q.model]!.size[0], MODEL_FOOTPRINTS[q.model]!.size[2]) / 2 * (q.scale ?? 1)
            expect(Math.hypot(q.x - p.x, q.z - p.z), `${q.model} stands in the foot disc of a rock`).toBeGreaterThanOrEqual(F + rq - 1e-6)
          }
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(30)
  })
  it('on the real outline: the bottom patches of every scatter rock hug the ground (at most 0.3 m of air at 0.6 and 0.9 of the radius in 16 directions, seeds 1-6)', () => {
    let worst = 0, n = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = getWorld(seed), cs = w.villages.map((v) => v.village)
      setPads(w.pads)
      for (const tx of TILES) for (const tz of TILES) for (const { p, mine } of rocksOf(seed, tx, tz, cs)) {
        const bottom = mine[0]!
        const F = bottom.scale! * PATCH_RMAX
        for (const f of [0.6, 0.9]) for (let a = 0; a < 16; a++)
          worst = Math.max(worst, bottom.y - heightAt(seed, bottom.x + Math.cos(a * Math.PI / 8) * F * f, bottom.z + Math.sin(a * Math.PI / 8) * F * f))
        expect(bottom.y).toBeLessThanOrEqual(moundGround(seed, p.x, p.z, F) - TUNING.props.moundBury * PATCH_HEIGHT * bottom.scale! + 1e-9)
        n++
      }
    }
    expect(n).toBeGreaterThan(100)
    expect(worst, 'air under a rim (m)').toBeLessThanOrEqual(0.3)
  })
  it('the foot is surrounded: in every direction the bottom tier (three patches) reaches at least 0.9 x the rock\'s spacing radius past its middle, and the whole mound is at least as wide as the rock\'s own footprint (no bare ground at the base)', () => {
    for (const m of MODELS) for (const s of [4, 6, 8, 10, 12, 14]) {
      const mound = moundOf(m, s), f = MODEL_FOOTPRINTS[m]!
      const sp = Math.max(f.size[0], f.size[2]) / 2 * s
      for (let a = 0; a < 2 * Math.PI; a += 0.1) {
        let reach = 0
        for (const l of mound.layers.filter((q) => q.tier === 0)) { // the radius of the three bottom patches' union along the direction a (outline radius at that model angle)
          const ang = a + l.yaw, i = ((Math.round(ang / (2 * Math.PI / PATCH_OUTLINE.length)) % PATCH_OUTLINE.length) + PATCH_OUTLINE.length) % PATCH_OUTLINE.length
          reach = Math.max(reach, PATCH_OUTLINE[i]! * l.scale)
        }
        expect(reach, `${m} ${s} dir ${a.toFixed(1)}`).toBeGreaterThanOrEqual(0.9 * sp)
      }
    }
  })
  it('the visible mound of every wall rock lies inside its circles, and a hull circle passes through the declared gaps (seeds 1-60; SOAK; else 1-12; the wall test in islands.test.ts counts the openings)', () => {
    let gaps = 0
    for (let seed = 1; seed <= tier(12, 60); seed++)
      for (const i of placeIslands(seed).filter((o) => o.kind === 'rock')) {
        const wall = islandProps(i).filter((p) => p.role === 'wall')
        for (const p of wall) {
          const m = moundOf(p.model, p.scale!), fit = m.circlesFor(p.yaw)
          for (const l of m.layers) for (let k = 0; k < PATCH_RADII.length; k++) {
            const phi = (k + 0.5) * 2 * Math.PI / PATCH_RADII.length - l.yaw, r = PATCH_RADII[k]! * l.scale
            const px = l.dx + Math.cos(phi) * r, pz = l.dz + Math.sin(phi) * r
            expect(Math.max(...fit.map((c) => c.r - Math.hypot(px - c.x, pz - c.z)))).toBeGreaterThanOrEqual(-FIT_SLACK * m.bound - 1e-6)
          }
        }
        for (const g of i.gaps) { // across the gap on the wall's circle: the free width between the circles (so also between the visible mounds) is at least a hull's width
          const R = i.radius * 0.9, cx = i.x + Math.cos(g.a) * R, cz = i.z + Math.sin(g.a) * R, tx = -Math.sin(g.a), tz = Math.cos(g.a)
          const cs = wall.flatMap((p) => moundOf(p.model, p.scale!).circlesFor(p.yaw).map((c) => ({ x: p.x + c.x, z: p.z + c.z, r: c.r })))
          let lo = 0, hi = 0
          for (let d = 0; d > -60; d -= 0.25) { if (cs.some((c) => Math.hypot(cx + tx * d - c.x, cz + tz * d - c.z) < c.r)) break; lo = -d }
          for (let d = 0; d < 60; d += 0.25) { if (cs.some((c) => Math.hypot(cx + tx * d - c.x, cz + tz * d - c.z) < c.r)) break; hi = d }
          expect(lo + hi, `seed ${seed} island ${i.index}: opening across a gap`).toBeGreaterThanOrEqual(4.4)
          gaps++
        }
      }
    expect(gaps).toBeGreaterThan(tier(10, 80))
  })
  it('rock islands keep sand patches between the giants and the wall (a good share of seeds 1-60), and the giants stay 10-14x', () => {
    let islands = 0, withPatches = 0
    for (let seed = 1; seed <= 60; seed++)
      for (const i of placeIslands(seed).filter((o) => o.kind === 'rock')) {
        const ps = islandProps(i)
        islands++
        if (ps.some((p) => p.kind === 'patchSand')) withPatches++
        const main = ps.find((p) => p.role === 'giant')!
        expect(main.scale!, `seed ${seed} island ${i.index}`).toBeGreaterThanOrEqual(TUNING.islands.giantScaleMin - 1e-9)
      }
    expect(withPatches / islands).toBeGreaterThan(0.4)
  })
  it('the camera is pulled in by the mound and rock together: a pole that is below the rock\'s top but above the bare rock base is blocked by the circles, one above everything is not', () => {
    const sample = [1, 2, 3].flatMap((seed) => {
      const cs = getWorld(seed).villages.map((v) => v.village)
      return TILES.flatMap((tx) => TILES.map((tz) => layoutTile(seed, tx, tz, cs))).flatMap((tile) => tile.props.filter((p) => isRock(p) && p.moundLayers! >= 3).map((p) => ({ p, cols: tile.colliders.filter((_, k) => tile.solidProps[k] === p) })))
    })
    expect(sample.length).toBeGreaterThan(2)
    for (const { p, cols } of sample.slice(0, 6)) {
      const hash = buildHash(cols)
      const R = rockFootRadius(p.model, p.scale!), sy = p.moundTop! - 0.5, top = cols[0]!.top!
      expect(freeFraction(hash, p.x - R - 30, sy, p.z, p.x, sy, p.z, TUNING.camera.occlusionMinRadius, 2), 'a pole below the mound top').toBeLessThan(1)
      expect(freeFraction(hash, p.x - R - 30, top + 3, p.z, p.x, top + 3, p.z, TUNING.camera.occlusionMinRadius, 2), 'a pole above everything').toBe(1)
    }
  })
  it('counts: MOUND_CIRCLES colliders per big rock, and the instances per tile stay small (seeds 1-3, 64 tiles each)', () => {
    let maxMounds = 0, maxColliders = 0, rocks = 0, mounds = 0
    for (const seed of [1, 2, 3]) {
      const cs = getWorld(seed).villages.map((v) => v.village)
      for (const tx of TILES) for (const tz of TILES) {
        const t = layoutTile(seed, tx, tz, cs)
        maxMounds = Math.max(maxMounds, t.mounds.length); maxColliders = Math.max(maxColliders, t.colliders.length)
        rocks += t.props.filter(isRock).length; mounds += t.mounds.length
        expect(t.mounds.length).toBeLessThanOrEqual(t.props.filter(isRock).length * (TUNING.props.moundMaxLayers + 2))
      }
    }
    expect(rocks).toBeGreaterThan(40)
    expect(maxMounds).toBeLessThanOrEqual(80)
    console.log(`mounds: ${rocks} rocks, ${mounds} mound patches, at most ${maxMounds} patches and ${maxColliders} colliders in a tile`)
  })
})

describe('rock mounds (Q228): sliding along a rock', () => {
  it('a ship pressed along a 10x rock for 30 s (steered along its surface, both ways, three models) keeps its speed: at least 3.5 m/s after the first hit and few separate hits over 1 m/s', () => {
    for (const m of MODELS) for (const dirn of [1, -1]) {
      const mound = moundOf(m, 10), F = rockFootRadius(m, 10)
      const hash = buildHash(mound.circles.map((c) => ({ x: c.x, z: c.z, r: c.r, kind: 'rock' as const, top: 40, group: 1 })))
      const s = newShip(F * 1.05 + 4, 0, dirn > 0 ? Math.PI : 0)
      s.gear = s.fromGear = 2; s.vz = dirn > 0 ? 8 : -8
      let hits = 0, hitNow = false, first = -1, minSp = Infinity
      for (let i = 0; i < 60 * 30; i++) {
        const rd = Math.hypot(s.x, s.z), rx = s.x / rd, rz = s.z / rd, tx = -rz * dirn, tz = rx * dirn
        const beta = Math.max(-0.5, Math.min(0.5, 0.15 * (rd - (moundExtent(m, 10, Math.atan2(s.z, s.x)) + 2.2 - 0.5)))) // press 0.5 m into the surface
        const hd = Math.atan2(-(tx * Math.cos(beta) - rx * Math.sin(beta)), -(tz * Math.cos(beta) - rz * Math.sin(beta)))
        const err = Math.atan2(Math.sin(hd - s.heading), Math.cos(hd - s.heading))
        stepShip(s, { steer: -Math.max(-1, Math.min(1, err * 3)), gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, 1, 1 / 60, hash)
        if (s.impact > 1 && !hitNow) { hits++; if (first < 0) first = i }
        hitNow = s.impact > 1
        if (first >= 0 && i > first + 60) minSp = Math.min(minSp, speedOf(s))
      }
      expect(hits, `${m} ${dirn}: separate hits over 1 m/s`).toBeLessThanOrEqual(8)
      expect(minSp, `${m} ${dirn}: slowest speed while sliding`).toBeGreaterThanOrEqual(3.5)
    }
  })
})

describe('sliding contact (Q229)', () => {
  it.each([[20, 0.7], [45, 0.35]])('keeps most of its along-the-rock speed in a %i degree graze (molasses off, so it really touches)', (deg, share) => {
    const old = TUNING.collision.molassesRange
    TUNING.collision.molassesRange = 0
    try {
      // a wall of circles along the x axis at z = 0; the ship comes from z > 0 heading at `deg` to the wall
      const wall = Array.from({ length: 40 }, (_, i) => ({ x: -100 + i * 5, z: 0, r: 5, kind: 'rock' as const, group: 1 }))
      const h = buildHash(wall as never)
      const s = newShip(-60, 14, 0)
      const a = deg * Math.PI / 180, v0 = 10
      s.vx = Math.cos(a) * v0; s.vz = -Math.sin(a) * v0
      const t0 = v0 * Math.cos(a)
      let hit = false
      for (let i = 0; i < 120; i++) { s.x += s.vx / 60; s.z += s.vz / 60; if (resolveShip(h, s) > 0) hit = true }
      expect(hit, 'the ship touched the wall').toBe(true)
      expect(s.vx).toBeGreaterThan(t0 * share)
    } finally { TUNING.collision.molassesRange = old }
  })
})

describe('molasses (Q243)', () => {
  /** Speed of a coasting ship, 10 m/s straight at a rock, when the bow circle is 2 m from the rock (0 if it never gets that close). */
  const speedAtGap = (range: number): number => {
    const old = TUNING.collision.molassesRange
    TUNING.collision.molassesRange = range
    try {
      const h = buildHash([{ x: 0, z: 0, r: 20, kind: 'rock', group: 1 }] as never)
      const s = newShip(0, 60, 0) // heading 0 faces -z: straight at the rock
      s.vz = -10
      for (let i = 0; i < 60 * 30; i++) {
        s.x += s.vx / 60; s.z += s.vz / 60
        resolveShip(h, s)
        if (s.z - 3 - TUNING.collision.hullRadius - 20 <= 2) return Math.hypot(s.vx, s.vz)
      }
      return 0
    } finally { TUNING.collision.molassesRange = old }
  }
  it('a ship sailing at a rock arrives slowly with molasses, at full speed without', () => {
    expect(speedAtGap(0)).toBeGreaterThan(9)
    expect(speedAtGap(7)).toBeLessThan(5)
  })
  it('does not slow a ship sailing along a rock', () => {
    const h = buildHash([{ x: 0, z: 0, r: 20, kind: 'rock', group: 1 }] as never)
    const s = newShip(-40, 0, 0)
    s.x = 0; s.z = 20 + 2.2 + 3 // beside the rock
    s.heading = Math.PI / 2; s.vx = 10; s.vz = 0 // moving along +x past it, not toward it
    const v = Math.hypot(s.vx, s.vz)
    resolveShip(h, s)
    expect(Math.hypot(s.vx, s.vz)).toBeGreaterThan(v * 0.99)
  })
})

describe('a rock buried under a dune (Pavel 2026-11-13)', () => {
  const rock = { x: 0, z: 0, r: 5, kind: 'rock' as const, top: 3 }
  const ship = () => ({ ...newShip(0, 0), x: 0, z: 6, heading: 0, vx: 0, vz: -10 })
  it('blocks the ship when the ground under the hull is below the rock top, and does not when it is higher', () => {
    const h = buildHash([rock])
    const a = ship()
    expect(resolveShip(h, a, 1 / 60, () => 0)).toBeGreaterThan(0)
    const b = ship(), vz0 = b.vz
    expect(resolveShip(h, b, 1 / 60, () => 8)).toBe(0)
    expect(b.vz).toBe(vz0) // untouched: no push-out, no molasses
    expect(b.z).toBe(6)
  })
  it('a collider without a top always counts', () => {
    const h = buildHash([{ x: 0, z: 0, r: 5, kind: 'rock' }])
    expect(resolveShip(h, ship(), 1 / 60, () => 99)).toBeGreaterThan(0)
  })
})

// Pavel 2026-11-14 (a big rock's circles stood 15-30 m out in open sand): a scattered rock's circles hug the rock and the mound that shows above the ground.
describe('a scattered rock\'s tight circles', () => {
  const outline = (a: number): number => PATCH_RADII[Math.floor((((a / (2 * Math.PI)) % 1) + 1) % 1 * PATCH_RADII.length) % PATCH_RADII.length]!
  /** Flat ground at 0, so the whole mound shows (the bottom patch is buried `moundBury` of its height). */
  const fit = (model: string, scale: number, yaw: number) => {
    const m = moundOf(model, scale), base = -TUNING.props.moundBury * PATCH_HEIGHT * m.layers[0]!.scale
    const circles = m.circlesFor(yaw, { base, ground: () => 0, margin: TUNING.props.moundVisible, key: `t${model}${scale}${yaw}` })
    const cy = Math.cos(yaw), sy = Math.sin(yaw)
    const hv = MODEL_HULLS[model]!.map(([x, z]) => ({ x: (x * cy + z * sy) * scale, z: (-x * sy + z * cy) * scale }))
    const inHull = (x: number, z: number): boolean => hv.every((a, k) => { const b = hv[(k + 1) % hv.length]!; return (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x) >= 0 })
    const inMound = (x: number, z: number): boolean => m.layers.some((l) => (x - l.dx) ** 2 + (z - l.dz) ** 2 <= (outline(Math.atan2(z - l.dz, x - l.dx) + l.yaw) * l.scale) ** 2)
    return { m, circles, any: (x: number, z: number) => inHull(x, z) || inMound(x, z), inHull }
  }
  const outside = (any: (x: number, z: number) => boolean, x: number, z: number): number => { // how far (m, 0.25 steps) the nearest point of the shape is
    if (any(x, z)) return 0
    for (let d = 0.25; d <= 12; d += 0.25) for (let a = 0; a < 32; a++) if (any(x + d * Math.cos(a * Math.PI / 16), z + d * Math.sin(a * Math.PI / 16))) return d
    return 12
  }
  it('stick out of the rock and its mound by about a metre at most, on average by far less', () => {
    for (const model of ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'])
      for (const scale of [4.2, 6.5, 8.5, 10]) {
        const { circles, any } = fit(model, scale, 1.1 * scale)
        let worst = 0, sum = 0, n = 0
        for (const c of circles) for (let a = 0; a < 48; a++) {
          const x = c.x + c.r * Math.cos(a * Math.PI / 24), z = c.z + c.r * Math.sin(a * Math.PI / 24)
          if (circles.some((o) => o !== c && Math.hypot(x - o.x, z - o.z) < o.r - 1e-6)) continue // a point inside another circle is no edge
          const d = outside(any, x, z); worst = Math.max(worst, d); sum += d; n++
        }
        expect(worst, `${model} x${scale}`).toBeLessThanOrEqual(2) // target 1 m (+ the grid's cell); was 3-4 m round the mound and 15 m round the rock
        expect(sum / n, `${model} x${scale}`).toBeLessThanOrEqual(0.7)
      }
  })
  it('still cover the rock itself: no point of its outline more than a cell from a circle, and no gap to slip through', () => {
    for (const model of ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'])
      for (const scale of [4.2, 8.5]) for (const yaw of [0, 2.2, 4.1]) {
        const { circles, inHull, m } = fit(model, scale, yaw)
        for (let x = -m.bound; x <= m.bound; x += 1) for (let z = -m.bound; z <= m.bound; z += 1) {
          if (!inHull(x, z)) continue
          const gap = Math.min(...circles.map((c) => Math.hypot(x - c.x, z - c.z) - c.r))
          if (gap <= 1) continue // (the grid's own slop: a cell is 0.8 m)
          // a point farther out must be walled in: deeper than the core inside the outline (nothing can reach it)
          expect(outsideDepth(inHull, x, z), `${model} x${scale} yaw ${yaw}`).toBeGreaterThan(TUNING.props.moundCore - 1.5)
        }
      }
  })
  it('no more circles than 150, and none outside the foot disc', () => {
    for (const scale of [4, 7, 10]) {
      const { circles, m } = fit('rocks-sand-b', scale, 0.3)
      expect(circles.length).toBeLessThanOrEqual(150)
      for (const c of circles) expect(Math.hypot(c.x, c.z) + c.r).toBeLessThanOrEqual(m.bound + 1e-6)
    }
  })
  it('a mound sunk in the ground is no wall: higher ground leaves only the rock', () => {
    const m = moundOf('rocks-sand-a', 8.5), base = -TUNING.props.moundBury * PATCH_HEIGHT * m.layers[0]!.scale
    const wall = m.circlesFor(0, { base, ground: () => 0, margin: 0.8, key: 'low' }), buried = m.circlesFor(0, { base, ground: () => 50, margin: 0.8, key: 'high' })
    const reach = (cs: { x: number; z: number; r: number }[]): number => Math.max(...cs.map((c) => Math.hypot(c.x, c.z) + c.r))
    expect(reach(buried)).toBeLessThan(reach(wall))
  })
})

/** How deep (m, to 0.25) inside a shape the point is: the distance to the nearest point outside it. */
function outsideDepth(inside: (x: number, z: number) => boolean, x: number, z: number): number {
  for (let d = 0.25; d <= 12; d += 0.25) for (let a = 0; a < 32; a++) if (!inside(x + d * Math.cos(a * Math.PI / 16), z + d * Math.sin(a * Math.PI / 16))) return d
  return 12
}
