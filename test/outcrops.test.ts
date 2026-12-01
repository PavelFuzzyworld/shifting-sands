import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { biomeWeightsAt } from '../src/sim/biomes.ts'
import { addColliders, buildHash, freeFraction, layered } from '../src/sim/collision.ts'
import { getIslands, islandKeepOut } from '../src/sim/islands.ts'
import { MODEL_FOOTPRINTS, MODEL_TRIS } from '../src/sim/modelFootprints.ts'
import { applyOutcrops, getOutcrops, outcropGround, outcropNear, outcropProps, outcropPropsInTile, outcropWeight, placeOutcrops, resetOutcropCache, type Outcrop } from '../src/sim/outcrops.ts'
import { newPropStream, PACK_PROP_MODELS, layoutTile, updatePropStream } from '../src/sim/props.ts'
import { riftNear } from '../src/sim/rifts.ts'
import { getRoutes, inLane, isOpen, laneSegments } from '../src/sim/routes.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { sceneByName } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { getWorld, outcropSpot } from '../src/sim/world.ts'
import { SOAK, tier, ciTime } from './soak.ts'

const BASE_SEED = 1
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const K = TUNING.outcrops
afterEach(() => { K.count = 3; resetOutcropCache() })

const WORST = { models: 26, tris: 28937, inst: 184, own: 130 } // measured; set below (25 -> 26 models, tris 29475 -> 28937, inst 188 -> 184 in the CI soak of fa678c5 2026-12-01, the same on the Mac: the taller lighthouses of 3df6be4; before: models 26 -> 25 in the CI soak of 689506f 2026-11-30: the lighthouses start dark (Q785), so a tower on a rock village's top has no lamp fire (nature-campfire_stones), and the broken tower's pieces moved; before: tris 32461 -> 29475, inst 194 -> 188 when the race courses (Q239) cleared their corridors, measured in the CI image 2026-11-27; the soak runs only there, Linux x64)
const reach = (o: Outcrop): number => Math.hypot(o.w, o.d) * o.cell / 2 + K.apron + K.blend

describe('outcrops: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeOutcrops(1)).toEqual(placeOutcrops(1))
    expect(placeOutcrops(1)).not.toEqual(placeOutcrops(2))
  })
  it('every seed 1-8 has 1 to 3 outcrops (the default seed 2 or 3), and the grid, tiers and stairs are sound', () => {
    for (const s of SEEDS) {
      const list = getOutcrops(s)
      expect(list.length, `seed ${s}`).toBeGreaterThanOrEqual(s === BASE_SEED ? 2 : 1) // (the 280 m clear of islands leaves some seeds with 1)
      expect(list.length, `seed ${s}`).toBeLessThanOrEqual(K.count)
      for (const o of list) {
        expect(o.w).toBeGreaterThanOrEqual(K.gridMin); expect(o.w).toBeLessThanOrEqual(K.gridMax)
        expect(o.d).toBeGreaterThanOrEqual(K.gridMin); expect(o.d).toBeLessThanOrEqual(K.gridMax)
        expect(o.tiers).toBeGreaterThanOrEqual(2); expect(o.tiers).toBeLessThanOrEqual(K.tiersMax)
        expect(o.level.length).toBe(o.w * o.d)
        expect(Math.max(...o.level)).toBe(o.tiers)
        expect(o.stairs.length).toBe(o.tiers) // one stairs piece per tier
        o.stairs.forEach((st, k) => expect(o.level[st.j * o.w + st.i], `stair ${k}`).toBe(k + 1))
      }
    }
  })
  it('count 0 gives nothing, and the ground and nearness answer "no outcrop"', () => {
    K.count = 0; resetOutcropCache()
    expect(placeOutcrops(1)).toEqual([])
    expect(getOutcrops(1)).toEqual([])
    expect(outcropNear(1, 0, 0, 500)).toBe(false)
    expect(applyOutcrops(1, 10, 10, 3)).toBe(3)
  })
  it('keeps every clearance on seeds 1-30 (SOAK; else 1-8) (villages, home, islands, rifts, lanes, each other, the rim, the biome and relief rule)', () => {
    const w = [0, 0, 0, 0], V = TUNING.village, W = TUNING.world
    const allowed = K.biomes.map((b) => ['dunes', 'flats', 'badlands', 'green'].indexOf(b))
    for (let seed = 1; seed <= tier(8, 30); seed++) {
      const villages = placeVillages(seed), islands = getIslands(seed), list = getOutcrops(seed), routes = getRoutes(seed)
      for (const o of list) {
        const body = Math.hypot(o.w, o.d) * o.cell / 2 + K.apron + K.blend
        for (const v of villages) expect(Math.hypot(v.cx - o.x, v.cz - o.z), `seed ${seed} village`).toBeGreaterThan(V.padRadius + V.padBlend + K.villageClear + body)
        expect(Math.hypot(W.homeX - o.x, W.homeZ - o.z), `seed ${seed} home`).toBeGreaterThan(K.homeClear + body)
        for (const i of islands) expect(Math.hypot(i.x - o.x, i.z - o.z), `seed ${seed} island`).toBeGreaterThan(islandKeepOut(i) + K.islandClear + body)
        expect(riftNear(seed, o.x, o.z, body + K.riftClear), `seed ${seed} rift`).toBe(false)
        expect(inLane(laneSegments(routes, o.x - body, o.z - body, o.x + body, o.z + body, TUNING.traffic.laneHalf + K.laneClear), o.x, o.z, body + K.laneClear), `seed ${seed} lane`).toBe(false)
        for (const p of list) if (p !== o) expect(Math.hypot(p.x - o.x, p.z - o.z), `seed ${seed} other`).toBeGreaterThan(K.spacing)
        expect(Math.max(Math.abs(o.x), Math.abs(o.z)) + body).toBeLessThanOrEqual(W.size / 2 - W.rimWidth - 40)
        let bio = 0
        biomeWeightsAt(seed, o.x, o.z, w)
        for (const k of allowed) if (k >= 0) bio += w[k]!
        expect(bio, `seed ${seed} biome at the centre`).toBeGreaterThan(0.2)
        expect(Number.isFinite(o.baseY)).toBe(true)
      }
    }
  }, ciTime(180_000))
})

describe('outcrops: ground, nearness, ramps', () => {
  const seed = BASE_SEED
  const o = (): Outcrop => getOutcrops(seed)[0]!
  it('the ground is flat at baseY over the footprint and apron, and eases to the natural ground over `blend` m', () => {
    const c = o()
    expect(heightAt(seed, c.x, c.z)).toBeCloseTo(c.baseY, 6)
    const hw = c.w * c.cell / 2 + K.apron
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw)
    expect(heightAt(seed, c.x + cs * (hw - 0.5), c.z + sn * (hw - 0.5))).toBeCloseTo(c.baseY, 6)
    expect(outcropWeight(seed, c.x, c.z)).toBe(1)
    expect(outcropWeight(seed, c.x + cs * (hw + K.blend + 1), c.z + sn * (hw + K.blend + 1))).toBe(0)
    expect(outcropWeight(seed, c.x + cs * (hw + K.blend / 2), c.z + sn * (hw + K.blend / 2))).toBeGreaterThan(0.2)
  })
  it('outcropNear: true on the footprint, false 1 m beyond the margin', () => {
    const c = o(), cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), hw = c.w * c.cell / 2
    expect(outcropNear(seed, c.x, c.z, 0)).toBe(true)
    expect(outcropNear(seed, c.x + cs * (hw - 0.5), c.z + sn * (hw - 0.5), 0)).toBe(true)
    expect(outcropNear(seed, c.x + cs * (hw + 9), c.z + sn * (hw + 9), 10)).toBe(true)
    expect(outcropNear(seed, c.x + cs * (hw + 11), c.z + sn * (hw + 11), 10)).toBe(false)
  })
  it('isOpen (steering, skiffs, the ghost) is false on and within the margin of an outcrop and true 1 m beyond', () => {
    const c = o(), cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), hw = c.w * c.cell / 2, m = TUNING.traffic.islandMargin
    expect(isOpen(seed, c.x, c.z)).toBe(false)
    expect(isOpen(seed, c.x + cs * (hw + m - 1), c.z + sn * (hw + m - 1))).toBe(false)
    // beyond the margin the outcrop changes nothing: the answer is the one without outcrops
    const beyond = isOpen(seed, c.x + cs * (hw + m + 1), c.z + sn * (hw + m + 1))
    K.count = 0; resetOutcropCache()
    expect(isOpen(seed, c.x + cs * (hw + m + 1), c.z + sn * (hw + m + 1))).toBe(beyond)
  })
  it('outcropGround is continuous along every stair and rises at most `rise` over a cell; foot at baseY, top at the plateau', () => {
    for (const s of SEEDS) for (const c of getOutcrops(s)) {
      const st = c.stairs[0]!, dir = [[1, 0], [0, 1], [-1, 0], [0, -1]][st.dir]!
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw)
      // walk from 6 m before the foot to 6 m onto the plateau, along the stairs' axis
      const u0 = (st.i + 0.5 - c.w / 2) * c.cell, v0 = (st.j + 0.5 - c.d / 2) * c.cell
      let prev = NaN
      for (let t = -c.cell / 2 - 6; t <= c.tiers * c.cell; t += 0.25) {
        const u = u0 + dir[0]! * t, v = v0 + dir[1]! * t, x = c.x + u * cs - v * sn, z = c.z + u * sn + v * cs
        const y = outcropGround(c, x, z)
        if (!Number.isNaN(prev)) expect(Math.abs(y - prev), `seed ${s} t ${t}`).toBeLessThanOrEqual(c.cell === 4 ? K.rise * 0.25 / 1 + 1e-6 : 1)
        prev = y
      }
      expect(prev).toBeCloseTo(c.baseY + c.tiers * K.rise, 6)
      const foot = c.cell / 2 + 3
      const fx = c.x + (u0 - dir[0]! * foot) * cs - (v0 - dir[1]! * foot) * sn, fz = c.z + (u0 - dir[0]! * foot) * sn + (v0 - dir[1]! * foot) * cs
      expect(outcropGround(c, fx, fz)).toBeCloseTo(c.baseY, 6)
    }
  })
  it('every spot stands on solid ground (its y is the outcrop ground there) and the ring and plateau have spots', () => {
    for (const s of SEEDS) for (const c of getOutcrops(s)) {
      expect(c.spots.length).toBeGreaterThanOrEqual(c.tiers + 3)
      c.spots.forEach((sp, k) => { expect(sp.id).toBe(k); expect(sp.y).toBeCloseTo(outcropGround(c, sp.x, sp.z), 6); expect(Number.isFinite(sp.face)).toBe(true) })
      expect(c.spots.filter((sp) => sp.kind === 'stair').length).toBe(c.tiers)
      expect(c.spots.some((sp) => sp.kind === 'door')).toBe(true)
      expect(c.spots.some((sp) => sp.kind === 'lookout' || sp.kind === 'plaza')).toBe(true)
    }
  })
})

describe('outcrops: props, colliders, the ship', () => {
  const seed = BASE_SEED
  const tilesOf = (c: Outcrop): { tx: number; tz: number }[] => {
    const T = TUNING.props.tile, r = reach(c), out: { tx: number; tz: number }[] = []
    for (let tx = Math.floor((c.x - r) / T); tx <= Math.floor((c.x + r) / T); tx++) for (let tz = Math.floor((c.z - r) / T); tz <= Math.floor((c.z + r) / T); tz++) out.push({ tx, tz })
    return out
  }
  it('every prop is an arena model with an exact y, lying in its own tile, and its model has a footprint', () => {
    for (const c of getOutcrops(seed)) {
      const ps = outcropProps(c)
      expect(ps.length).toBeGreaterThan(40)
      for (const p of ps) {
        expect(p.kind).toBe('arena'); expect(p.model.startsWith('arena/')).toBe(true); expect(MODEL_FOOTPRINTS[p.model], p.model).toBeDefined()
        expect(p.y).toBeGreaterThanOrEqual(c.baseY - 1e-9)
        expect(PACK_PROP_MODELS).toContain(p.model)
      }
      const total = tilesOf(c).reduce((n, t) => n + outcropPropsInTile(seed, t.tx, t.tz).length, 0)
      expect(total).toBe(ps.length)
    }
  })
  it('has stairs (one per tier), blocks, the dressing (trees, columns, walls, banners, statue, floor tiles) and the ring circles', () => {
    const c = getOutcrops(seed)[0]!, ps = outcropProps(c)
    const n = (m: string): number => ps.filter((p) => p.model === m).length
    expect(n('arena/stairs')).toBe(c.tiers)
    expect(n('arena/block')).toBeGreaterThan(c.w + c.d)
    expect(n('arena/tree')).toBeGreaterThanOrEqual(1)
    expect(n('arena/column') + n('arena/column-damaged')).toBeGreaterThanOrEqual(2)
    expect(n('arena/wall')).toBeGreaterThanOrEqual(4)
    expect(n('arena/statue')).toBe(1)
    expect(n('arena/banner')).toBeGreaterThanOrEqual(1)
    expect(n('arena/floor-detail')).toBeGreaterThanOrEqual(1)
    const circles = ps.flatMap((p) => p.circles ?? [])
    expect(circles.length).toBeGreaterThanOrEqual(2 * (c.w + c.d)) // two per face cell of the ring
    expect(new Set(ps.filter((p) => p.circles).map((p) => p.group)).size).toBe(1) // one group
    for (const q of circles) { expect(q.r).toBe(c.cell / 2); expect(Math.hypot(q.x - c.x, q.z - c.z)).toBeLessThan(Math.hypot(c.w, c.d) * c.cell / 2) }
  })
  it('no scatter prop stands on an outcrop and no camp inside one', () => {
    const centres = placeVillages(seed)
    for (const c of getOutcrops(seed)) for (const { tx, tz } of tilesOf(c)) for (const p of layoutTile(seed, tx, tz, centres).props) {
      if (p.kind === 'arena' || p.kind === 'lighthouse') continue // a lighthouse tower stands on an outcrop by design (Q268)
      expect(outcropNear(seed, p.x, p.z, 0), `${p.model} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBe(false)
    }
    for (const s of SEEDS) for (const site of strandedSites(s)) expect(outcropNear(s, site.x, site.z, 0), `seed ${s} site ${site.id}`).toBe(false)
  })
  it('a ship at 20 m/s into the wall bounces: it stays outside the footprint and feels an impact; a wall circle never pulls the camera in above the top', () => {
    const w = getWorld(seed), c = getOutcrops(seed)[0]!, st = c.stairs[0]!, dir = [[1, 0], [0, 1], [-1, 0], [0, -1]][(st.dir + 1) & 3]!
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), half = ((st.dir + 1) & 1 ? c.d : c.w) * c.cell / 2
    const dx = -(dir[0]! * cs - dir[1]! * sn), dz = -(dir[0]! * sn + dir[1]! * cs) // away from the outcrop on the side opposite the one the stairs are not on
    const sx = c.x + dx * (half + 40), sz = c.z + dz * (half + 40)
    const ps = newPropStream(seed, placeVillages(seed))
    updatePropStream(ps, sx, sz, Infinity)
    updatePropStream(ps, c.x, c.z, Infinity)
    const hash = layered(w.hash, ps.hash)
    const ship = newShip(sx, sz, Math.atan2(dx, dz))
    ship.vx = -dx * 20; ship.vz = -dz * 20
    let hit = 0, minD = Infinity
    for (let k = 0; k < 60 * 6; k++) {
      stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, hash)
      hit = Math.max(hit, ship.impact)
      const [u, v] = [(ship.x - c.x) * cs + (ship.z - c.z) * sn, -(ship.x - c.x) * sn + (ship.z - c.z) * cs]
      minD = Math.min(minD, Math.max(Math.abs(u) - c.w * c.cell / 2, Math.abs(v) - c.d * c.cell / 2))
    }
    expect(hit).toBeGreaterThan(0)
    expect(minD).toBeGreaterThan(0.5) // never over the face
    // the camera: a pole from beside the ship to the far side, below the top, is pulled in; the same pole 30 m above the top is not
    const top = c.baseY + c.tiers * K.rise
    const h2 = buildHash([]); addColliders(h2, outcropProps(c).flatMap((p) => (p.circles ?? []).map((q) => ({ x: q.x, z: q.z, r: q.r, kind: 'rock' as const, top: p.top, group: p.group, occludes: true }))))
    const ax = c.x + dx * (half + 20), az = c.z + dz * (half + 20), bx = c.x - dx * (half + 20), bz = c.z - dz * (half + 20)
    expect(freeFraction(h2, ax, c.baseY + 1, az, bx, c.baseY + 1, bz, 0, 0)).toBeLessThan(1)
    expect(freeFraction(h2, ax, top + 30, az, bx, top + 30, bz, 0, 0)).toBe(1)
  })
  it('the spots of slice C and the scene start: the scene faces the foot of the stairs from outside the footprint', () => {
    const sc = sceneByName('outcrop')!
    expect(sc).toBeDefined(); expect(sc.props).toBe(true); expect(sc.world).toBe(true)
    const p = outcropSpot(getWorld(sc.seed)), c = getOutcrops(sc.seed)[0]!
    expect(outcropNear(sc.seed, p.x, p.z, 20)).toBe(false)
    expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeLessThan(55 + Math.hypot(c.w, c.d) * c.cell / 2 + 1)
  })
})

describe('outcrops: budget and assets', () => {
  it('every shipped Mini Arena / Mini Forest model has a footprint, a triangle count and a file, and PACK_PROP_MODELS lists them', () => {
    for (const m of PACK_PROP_MODELS.filter((n) => n.startsWith('arena/') || n.startsWith('forest/'))) {
      expect(MODEL_FOOTPRINTS[m], m).toBeDefined()
      expect(MODEL_TRIS[m], m).toBeGreaterThan(0)
      expect(existsSync(new URL(`../public/assets/models/${m}.glb`, import.meta.url)), m).toBe(true)
    }
    expect(PACK_PROP_MODELS.filter((n) => n.startsWith('arena/')).length).toBe(14)
    expect(PACK_PROP_MODELS.filter((n) => n.startsWith('forest/')).length).toBe(15)
  })
  it('every tile with outcrop props stays in budget (as the mesa tiles do): at most 29 distinct models, 150k triangles a tile, 600 instances a tile in all (green-biome grass alone reaches 509 in a tile elsewhere), seeds 1-20 (SOAK; else 1-6); the real maxima are pinned (SOAK only)', () => {
    let worstModels = 0, worstTris = 0, worstInst = 0, worstOwn = 0
    for (let seed = 1; seed <= tier(6, 20); seed++) {
      const centres = placeVillages(seed), T = TUNING.props.tile
      for (const c of getOutcrops(seed)) {
        const keys = new Set(outcropProps(c).map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))
        for (const k of keys) {
          const [tx, tz] = k.split(',').map(Number), t = layoutTile(seed, tx!, tz!, centres), all = [...t.props, ...t.mounds, ...t.stumps.values()]
          worstModels = Math.max(worstModels, new Set(all.map((p) => p.model)).size)
          worstTris = Math.max(worstTris, all.reduce((n, p) => n + (MODEL_TRIS[p.model] ?? 0), 0))
          worstInst = Math.max(worstInst, all.length)
          worstOwn = Math.max(worstOwn, outcropPropsInTile(seed, tx!, tz!).length)
        }
      }
    }
    expect(worstModels).toBeLessThanOrEqual(29)
    expect(worstTris).toBeLessThanOrEqual(150_000)
    expect(worstOwn).toBeLessThanOrEqual(200)
    expect(worstOwn).toBeLessThanOrEqual(WORST.own) // the outcrop's own instances in a tile
    expect(worstInst).toBeLessThanOrEqual(600)
    if (SOAK) { const got = { models: worstModels, tris: worstTris, inst: worstInst, own: worstOwn }; expect(got, `measured ${JSON.stringify(got)}`).toEqual(WORST) } // (the exact maxima are a statistic of seeds 1-20)
  }, ciTime(120_000))
})
