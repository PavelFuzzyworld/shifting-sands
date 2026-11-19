// Forest regions (Q289 slices A and B): placement, the outline, the ring of solid circles, the clearance hooks, the props and their budget, modelled on test/outcrops.test.ts.
import { afterEach, describe, expect, it } from 'vitest'
import { biomeWeightsAt } from '../src/sim/biomes.ts'
import { addColliders, buildHash, freeFraction, layered } from '../src/sim/collision.ts'
import { edgeRadius, forestAt, forestDepth, forestDistance, forestNear, forestProps, forestPropsInTile, forestTint, forestWeight, getForests, insideForest, placeForests, resetForestCache, setForestInteriorKeep, SIDES, type Forest } from '../src/sim/forests.ts'
import { getIslands, islandKeepOut } from '../src/sim/islands.ts'
import { MODEL_FOOTPRINTS, MODEL_TRIS } from '../src/sim/modelFootprints.ts'
import { getOutcrops } from '../src/sim/outcrops.ts'
import { FOREST_MODELS } from '../src/sim/kenneyPacks.ts'
import { newPropStream, layoutTile, updatePropStream } from '../src/sim/props.ts'
import { riftNear } from '../src/sim/rifts.ts'
import { getRoutes, inLane, isOpen, laneSegments } from '../src/sim/routes.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { sceneByName } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { forestSpot, getWorld } from '../src/sim/world.ts'
import { SOAK, tier, ciTime } from './soak.ts'

const BASE_SEED = 1
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const K = TUNING.forests
afterEach(() => { K.count = 3; K.interiorKeep = 1; resetForestCache() })

const WORST = { models: 24, tris: 113334, inst: 523, own: 473 } // measured (seeds 1-20, treeSpacing 8; models 25 -> 24 with the Q303 village classes, the rest unchanged)
const tilesOf = (f: Forest): { tx: number; tz: number }[] => {
  const T = TUNING.props.tile, out: { tx: number; tz: number }[] = []
  for (let tx = Math.floor((f.x - f.rMax - 4) / T); tx <= Math.floor((f.x + f.rMax + 4) / T); tx++) for (let tz = Math.floor((f.z - f.rMax - 4) / T); tz <= Math.floor((f.z + f.rMax + 4) / T); tz++) out.push({ tx, tz })
  return out
}
/** A point `d` m outside the outline at angle `a` along the outward normal of that sector's chord (d < 0: inside). */
const beyond = (f: Forest, a: number, d: number): [number, number] => {
  const r = edgeRadius(f, a), k = Math.floor(((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI / SIDES))
  const x0 = f.x + f.R[k]! * Math.cos(k * 2 * Math.PI / SIDES), z0 = f.z + f.R[k]! * Math.sin(k * 2 * Math.PI / SIDES)
  const j = (k + 1) % SIDES, x1 = f.x + f.R[j]! * Math.cos(j * 2 * Math.PI / SIDES), z1 = f.z + f.R[j]! * Math.sin(j * 2 * Math.PI / SIDES)
  const ex = x1 - x0, ez = z1 - z0, l = Math.hypot(ex, ez), px = f.x + Math.cos(a) * r, pz = f.z + Math.sin(a) * r
  return [px + (ez / l) * d, pz - (ex / l) * d]
}

describe('forests: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeForests(1)).toEqual(placeForests(1))
    expect(placeForests(1)).not.toEqual(placeForests(2))
  })
  it('every seed 1-8 has 1 to 3 forests; the shape, radii and posts are sound', () => {
    for (const s of SEEDS) {
      const list = getForests(s)
      if (s !== 5) expect(list.length, `seed ${s}`).toBeGreaterThanOrEqual(1) // (Q300 re-baseline, 2026-11-15: the bigger villages changed the routes, so the outcrops and forests were drawn afresh: seed 5 has no forest now, only 17 of its 1000 tries got as far as the biome check)
      expect(list.length, `seed ${s}`).toBeLessThanOrEqual(K.count)
      list.forEach((f, i) => {
        expect(f.index).toBe(i); expect(f.R.length).toBe(SIDES); expect(f.rMax).toBe(Math.max(...f.R))
        for (const r of f.R) { expect(r).toBeGreaterThan(K.radiusMin * 0.6); expect(r).toBeLessThan(K.radiusMax * 1.34) }
        expect(f.posts.length).toBeGreaterThanOrEqual(K.postsMin); expect(f.posts.length).toBeLessThanOrEqual(K.postsMax)
      })
    }
  })
  it('count 0 gives nothing, and the lookups answer "no forest"', () => {
    K.count = 0; resetForestCache()
    expect(placeForests(1)).toEqual([])
    expect(getForests(1)).toEqual([])
    expect(forestNear(1, 0, 0, 500)).toBe(false)
    expect(forestAt(1, 0, 0)).toBeUndefined()
    expect(forestPropsInTile(1, 0, 0)).toEqual([])
  })
  it('keeps every clearance on seeds 1-30 (SOAK; else 1-8) (villages, home, islands, rifts, outcrops, lanes, each other, the rim, the biome and relief rule)', () => {
    const w = [0, 0, 0, 0], V = TUNING.village, W = TUNING.world
    for (let seed = 1; seed <= tier(8, 30); seed++) {
      const villages = placeVillages(seed), islands = getIslands(seed), list = getForests(seed), routes = getRoutes(seed), outcrops = getOutcrops(seed)
      for (const f of list) {
        const body = f.rMax + 4
        for (const v of villages) expect(Math.hypot(v.cx - f.x, v.cz - f.z), `seed ${seed} village`).toBeGreaterThan(V.padRadius + V.padBlend + K.villageClear + body)
        expect(Math.hypot(W.homeX - f.x, W.homeZ - f.z), `seed ${seed} home`).toBeGreaterThan(K.homeClear + body)
        for (const i of islands) expect(Math.hypot(i.x - f.x, i.z - f.z), `seed ${seed} island`).toBeGreaterThan(islandKeepOut(i) + K.islandClear + body)
        expect(riftNear(seed, f.x, f.z, body + K.riftClear), `seed ${seed} rift`).toBe(false)
        for (const o of outcrops) expect(Math.hypot(o.x - f.x, o.z - f.z), `seed ${seed} outcrop`).toBeGreaterThan(Math.hypot(o.w, o.d) * o.cell / 2 + body)
        expect(inLane(laneSegments(routes, f.x - body, f.z - body, f.x + body, f.z + body, TUNING.traffic.laneHalf + K.laneClear), f.x, f.z, body + K.laneClear), `seed ${seed} lane`).toBe(false)
        for (const p of list) if (p !== f) expect(Math.hypot(p.x - f.x, p.z - f.z), `seed ${seed} other`).toBeGreaterThan(f.rMax + p.rMax)
        expect(Math.max(Math.abs(f.x), Math.abs(f.z)) + body).toBeLessThanOrEqual(W.size / 2 - W.rimWidth - 40)
        biomeWeightsAt(seed, f.x, f.z, w)
        expect(w[3]! + w[1]!, `seed ${seed} biome at the centre`).toBeGreaterThan(0.1) // (green, or flats in the fallback pass)
      }
    }
  }, ciTime(180_000))
})

describe('forests: the outline, nearness, tint', () => {
  const seed = BASE_SEED
  const f = (): Forest => getForests(seed)[0]!
  it('inside at the centre and just within the outline at every angle, outside just beyond it; depth and distance agree', () => {
    for (const s of SEEDS) for (const q of getForests(s)) {
      expect(insideForest(q, q.x, q.z)).toBe(true)
      expect(forestAt(s, q.x, q.z)!.forest).toBe(q)
      for (let a = 0; a < 6.28; a += 0.37) {
        const [ix, iz] = beyond(q, a, -1), [ox, oz] = beyond(q, a, 1)
        expect(insideForest(q, ix, iz), `seed ${s} angle ${a.toFixed(2)} in`).toBe(true)
        expect(insideForest(q, ox, oz), `seed ${s} angle ${a.toFixed(2)} out`).toBe(false)
        expect(forestDepth(q, ix, iz)).toBeGreaterThan(0.3); expect(forestDepth(q, ox, oz)).toBeLessThan(0)
        expect(forestDistance(q, ox, oz)).toBeGreaterThan(0.5); expect(forestDistance(q, ix, iz)).toBe(0)
      }
    }
  })
  it('forestNear: true inside and within the margin, false beyond it', () => {
    const q = f()
    expect(forestNear(seed, q.x, q.z, 0)).toBe(true)
    for (let a = 0; a < 6.28; a += 0.5) {
      const [ix, iz] = beyond(q, a, -2), [nx, nz] = beyond(q, a, 9), [fx, fz] = beyond(q, a, 15)
      expect(forestNear(seed, ix, iz, 0)).toBe(true)
      expect(forestNear(seed, nx, nz, 10)).toBe(true)
      expect(forestNear(seed, fx, fz, 10)).toBe(forestDistance(q, fx, fz) < 10)
      expect(forestNear(seed, beyond(q, a, 1)[0], beyond(q, a, 1)[1], 0)).toBe(forestDistance(q, ...beyond(q, a, 1)) === 0)
    }
    expect(forestNear(seed, q.x + q.rMax + 30, q.z, 20) || forestNear(seed, q.x + q.rMax + 30, q.z, 0)).toBe(false)
  })
  it('isOpen (steering, skiffs, the ghost) is false inside and within the margin of a forest, true beyond it', () => {
    const q = f(), m = TUNING.traffic.islandMargin
    expect(isOpen(seed, q.x, q.z)).toBe(false)
    for (let a = 0; a < 6.28; a += 1.1) {
      const [nx, nz] = beyond(q, a, m - 1)
      expect(isOpen(seed, nx, nz), `angle ${a}`).toBe(false)
    }
    // beyond the margin the forest changes nothing: the answer is the one without forests
    const [bx, bz] = beyond(q, 0.3, m + 1), beyondOpen = isOpen(seed, bx, bz)
    K.count = 0; resetForestCache()
    expect(isOpen(seed, bx, bz)).toBe(beyondOpen)
  })
  it('the tint turns the ground forest green inside (fading in over the first 6 m) and leaves it alone outside; the ground height is untouched', () => {
    const q = f(), c = { r: 0.9, g: 0.7, b: 0.4 }
    forestTint(seed, q.x, q.z, c)
    expect(c.g).toBeGreaterThan(c.r * 0.9 - 0.2); expect(c.r).toBeLessThan(0.3)
    const o = { r: 0.9, g: 0.7, b: 0.4 }, [ox, oz] = beyond(q, 1, 3)
    forestTint(seed, ox, oz, o)
    expect(o).toEqual({ r: 0.9, g: 0.7, b: 0.4 })
    expect(forestWeight(seed, q.x, q.z)).toBe(1); expect(forestWeight(seed, ox, oz)).toBe(0)
    const h = heightAt(seed, q.x, q.z)
    K.count = 0; resetForestCache()
    expect(heightAt(seed, q.x, q.z)).toBe(h)
  })
})

describe('forests: props, the ring, the ship', () => {
  const seed = BASE_SEED
  it('every prop is a forest model with an exact y, lying in its own tile, and its model has a footprint; the tiles hold exactly the forest\'s props', () => {
    for (const q of getForests(seed)) {
      const ps = forestProps(q)
      expect(ps.length).toBeGreaterThan(200)
      for (const p of ps) {
        expect(p.kind).toBe('forest'); expect(p.model.startsWith('forest/')).toBe(true); expect(MODEL_FOOTPRINTS[p.model], p.model).toBeDefined()
        expect(FOREST_MODELS).toContain(p.model)
        expect(Number.isFinite(p.y)).toBe(true)
        expect(insideForest(q, p.x, p.z) || forestDistance(q, p.x, p.z) < 5, `${p.model} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBe(true)
      }
      expect(tilesOf(q).reduce((n, t) => n + forestPropsInTile(seed, t.tx, t.tz).length, 0)).toBe(ps.length)
    }
  })
  it('the edge ring: a tree every ~4 m, each trunk inside its own circle, the circles reaching 1 m beyond the outline, one group, as high as the canopy; trees inside carry no circle', () => {
    for (const q of getForests(seed)) {
      const ps = forestProps(q), ring = ps.filter((p) => p.circles)
      expect(ring.length).toBeGreaterThan(q.rMax)
      expect(new Set(ring.map((p) => p.group)).size).toBe(1)
      for (const p of ring) {
        expect(p.circles!.length).toBe(1)
        const c = p.circles![0]!
        expect(c.r).toBe(K.circleR)
        expect(Math.hypot(p.x - c.x, p.z - c.z), 'trunk inside its circle').toBeLessThan(c.r)
        expect(forestDepth(q, c.x, c.z)).toBeGreaterThan(2.3); expect(forestDepth(q, c.x, c.z)).toBeLessThan(3.7) // 3 m in (the chords differ a little from the sector's)
        expect(p.top! - heightAt(seed, p.x, p.z)).toBeCloseTo(K.canopy, 0)
      }
      const interior = ps.filter((p) => !p.circles && (p.model === 'forest/tree' || p.model === 'forest/tree-high'))
      expect(interior.length).toBeGreaterThan(ring.length)
    }
  })
  it('no scatter prop stands in a forest and no camp inside one', () => {
    const centres = placeVillages(seed)
    for (const q of getForests(seed)) for (const { tx, tz } of tilesOf(q)) for (const p of layoutTile(seed, tx, tz, centres).props) {
      if (p.kind === 'forest') continue
      expect(forestNear(seed, p.x, p.z, 0), `${p.model} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBe(false)
    }
    for (const s of SEEDS) for (const site of strandedSites(s)) expect(forestNear(s, site.x, site.z, 0), `seed ${s} site ${site.id}`).toBe(false)
  })
  it('a ship at 20 m/s into the edge bounces: it stays outside the outline and feels an impact; the ring pulls the camera in below the canopy and not above it', () => {
    const w = getWorld(seed), q = getForests(seed)[0]!, a = Math.atan2(q.posts[0]!.z - q.z, q.posts[0]!.x - q.x)
    const ex = Math.cos(a), ez = Math.sin(a), r = edgeRadius(q, a)
    const sx = q.x + ex * (r + 40), sz = q.z + ez * (r + 40)
    const ps = newPropStream(seed, placeVillages(seed))
    updatePropStream(ps, sx, sz, Infinity)
    updatePropStream(ps, q.x, q.z, Infinity)
    const hash = layered(w.hash, ps.hash)
    const ship = newShip(sx, sz, Math.atan2(ex, ez))
    ship.vx = -ex * 20; ship.vz = -ez * 20
    let hit = 0, maxDepth = -Infinity
    for (let k = 0; k < 60 * 6; k++) {
      stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, hash)
      hit = Math.max(hit, ship.impact)
      maxDepth = Math.max(maxDepth, forestDepth(q, ship.x, ship.z))
    }
    expect(hit).toBeGreaterThan(0)
    expect(maxDepth).toBeLessThan(-0.5) // never inside the outline (the circles reach 1 m beyond it)
    expect(maxDepth).toBeGreaterThan(-12) // and it did arrive at the edge
    // the camera: a pole from beside the ship to the far side, below the canopy, is pulled in; the same pole 30 m above it is not
    const h2 = buildHash([]); addColliders(h2, forestProps(q).flatMap((p) => (p.circles ?? []).map((c) => ({ x: c.x, z: c.z, r: c.r, kind: 'rock' as const, top: p.top, group: p.group, occludes: true }))))
    const g = heightAt(seed, q.x, q.z), ax = q.x + ex * (r + 20), az = q.z + ez * (r + 20), bx = q.x - ex * (r + 20), bz = q.z - ez * (r + 20)
    expect(freeFraction(h2, ax, g + 2, az, bx, g + 2, bz, 0, 0)).toBeLessThan(1)
    expect(freeFraction(h2, ax, g + 30, az, bx, g + 30, bz, 0, 0)).toBe(1)
  })
  it('thinning: keeping every 2nd interior tree halves them and leaves the ring, the boulders, the undergrowth and the posts alone', () => {
    const q = getForests(seed)[0]!, full = forestProps(q, 1), half = forestProps(q, 2)
    const trees = (l: typeof full): number => l.filter((p) => !p.circles && (p.model === 'forest/tree' || p.model === 'forest/tree-high')).length
    expect(trees(half)).toBeLessThan(trees(full) * 0.6); expect(trees(half)).toBeGreaterThan(trees(full) * 0.4)
    expect(half.filter((p) => p.circles).length).toBe(full.filter((p) => p.circles).length)
    expect(half.filter((p) => p.model.includes('rocks') || p.model.includes('plant') || p.model.includes('grass')).length).toBe(full.filter((p) => p.model.includes('rocks') || p.model.includes('plant') || p.model.includes('grass')).length)
    setForestInteriorKeep(3)
    expect(K.interiorKeep).toBe(3)
    expect(forestProps(q).length).toBeLessThan(full.length)
    setForestInteriorKeep(0)
    expect(K.interiorKeep).toBe(1) // never below 1
  })
  it('the posts: 8-20 m in from the edge, a deck above the ground, their people\'s clearing free of interior trees, every kind has its pieces', () => {
    const kinds = new Set<string>()
    for (const s of SEEDS) for (const q of getForests(s)) {
      const ps = forestProps(q)
      for (const p of q.posts) {
        kinds.add(p.kind)
        const d = forestDepth(q, p.x, p.z)
        expect(d, `seed ${s} post ${p.id}`).toBeGreaterThan(K.postDepthMin - 1.5); expect(d).toBeLessThan(K.postDepthMax + 1.5)
        expect(p.y - heightAt(s, p.x, p.z)).toBeGreaterThan(5); expect(Number.isFinite(p.face)).toBe(true)
        const trees = ps.filter((t) => !t.circles && (t.model === 'forest/tree' || t.model === 'forest/tree-high') && Math.hypot(t.x - p.x, t.z - p.z) < K.clearing - 0.5).length
        expect(trees, `seed ${s} post ${p.id} clearing`).toBe(p.kind === 'lookout' ? 1 : p.kind === 'treehouse' ? 2 : 0) // (only the post's own trees)
        const near = (m: string): number => ps.filter((t) => t.model === m && Math.hypot(t.x - p.x, t.z - p.z) < 8).length
        if (p.kind === 'lookout') { expect(near('forest/building-roof')).toBeGreaterThanOrEqual(1); expect(near('forest/ladder')).toBeGreaterThanOrEqual(3); expect(near('forest/flag')).toBeGreaterThanOrEqual(1) }
        if (p.kind === 'treehouse') { expect(near('forest/bridge')).toBeGreaterThanOrEqual(1); expect(near('forest/building-platform')).toBeGreaterThanOrEqual(2) }
        if (p.kind === 'ledge') expect(near('forest/rocks-high')).toBeGreaterThanOrEqual(3)
      }
    }
    expect([...kinds].sort()).toEqual(['ledge', 'lookout', 'treehouse'])
  })
  it('the scene starts: the forest scenes exist with props and start outside the forest, facing it', () => {
    for (const [name, d] of [['forest', 55], ['forest-life', 32]] as const) {
      const sc = sceneByName(name)!
      expect(sc, name).toBeDefined(); expect(sc.props).toBe(true); expect(sc.world).toBe(true)
      const p = forestSpot(getWorld(sc.seed), d), q = getForests(sc.seed)[0]!
      expect(forestNear(sc.seed, p.x, p.z, d * 0.6 - 1)).toBe(false)
      expect(forestDistance(q, p.x, p.z)).toBeGreaterThan(d - 8); expect(forestDistance(q, p.x, p.z)).toBeLessThan(d + 8)
      const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading) // forward
      expect((q.x - p.x) * fx + (q.z - p.z) * fz).toBeGreaterThan(0) // the forest is ahead
    }
  })
})

describe('forests: budget and assets', () => {
  it('every tile with forest props stays in budget: at most 29 distinct models, 150k triangles and 600 instances a tile in all, seeds 1-20 (SOAK; else 1-6); the real maxima are pinned (SOAK only)', () => {
    let worstModels = 0, worstTris = 0, worstInst = 0, worstOwn = 0
    for (let seed = 1; seed <= tier(6, 20); seed++) {
      const centres = placeVillages(seed), T = TUNING.props.tile
      for (const q of getForests(seed)) {
        const keys = new Set(forestProps(q).map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))
        for (const k of keys) {
          const [tx, tz] = k.split(',').map(Number), t = layoutTile(seed, tx!, tz!, centres), all = [...t.props, ...t.mounds, ...t.stumps.values()]
          worstModels = Math.max(worstModels, new Set(all.map((p) => p.model)).size)
          worstTris = Math.max(worstTris, all.reduce((n, p) => n + (MODEL_TRIS[p.model] ?? 0), 0))
          worstInst = Math.max(worstInst, all.length)
          worstOwn = Math.max(worstOwn, forestPropsInTile(seed, tx!, tz!).length)
        }
      }
    }
    expect(worstModels).toBeLessThanOrEqual(29)
    expect(worstTris).toBeLessThanOrEqual(150_000)
    expect(worstInst).toBeLessThanOrEqual(600)
    if (SOAK) { expect(worstModels).toBe(WORST.models); expect(worstTris).toBe(WORST.tris); expect(worstInst).toBe(WORST.inst); expect(worstOwn).toBe(WORST.own) } // (the exact maxima are a statistic of seeds 1-20)
  }, ciTime(180_000))
})
