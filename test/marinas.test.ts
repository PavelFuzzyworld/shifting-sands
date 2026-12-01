import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { biomeWeightsAt } from '../src/sim/biomes.ts'
import { layered, resolveShip } from '../src/sim/collision.ts'
import { edithSite } from '../src/sim/edith.ts'
import { scatterFinds } from '../src/sim/finds.ts'
import { getIslands, islandKeepOut } from '../src/sim/islands.ts'
import { LEGEND, legendRows, MARK_RGB } from '../src/sim/mapLegend.ts'
import { describeAt } from '../src/sim/mapDescribe.ts'
import { getMarinas, HOUSE_MODELS, MARINA_MODELS, marinaAt, marinaDist, marinaNear, marinaProps, marinaPropsInTile, marinaSpot, placeMarinas, resetMarinaCache, toWorld, withoutMarinas, type Marina } from '../src/sim/marinas.ts'
import { MODEL_FOOTPRINTS, MODEL_TRIS } from '../src/sim/modelFootprints.ts'
import { outcropNear } from '../src/sim/outcrops.ts'
import { forestNear } from '../src/sim/forests.ts'
import { getPastures } from '../src/sim/pastures.ts'
import { inCutOff } from '../src/sim/pirateLine.ts'
import { isClear, layoutTile, newPropStream, PACK_PROP_MODELS, PROP_MODELS, updatePropStream } from '../src/sim/props.ts'
import { riftNear } from '../src/sim/rifts.ts'
import { hashString } from '../src/sim/rng.ts'
import { berthStarts, FILL_CELL, floodGrid, getRoutes, inLane, isOpen, isOpenBoat, laneSegments, reachedAt, worldSeedFor } from '../src/sim/routes.ts'
import { isOpenBoatSteer, isOpenSteer } from '../src/sim/openSteer.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { heightAt, heightAtRest, withSandTime } from '../src/sim/terrain.ts'
import { sceneByName } from '../src/sim/testScenes.ts'
import { blockedAt, makeTrainCtx, solidsAround } from '../src/sim/trainWorld.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { getWorld } from '../src/sim/world.ts'
import { MARINA_NAMES } from '../src/content/marinas.ts'
import { SOAK, ciTime, tier } from './soak.ts'

const K = TUNING.marinas
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
afterEach(() => { Object.assign(K, { count: 2 }); resetMarinaCache() })

const q = (v: unknown): string => JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x))

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// NOTHING ELSE MOVES (Q238: the marinas are placed LAST). These values were recorded BEFORE the marinas existed (strandedSites, getPastures, scatterFinds, edithSite for seeds 1-4; the route lanes and the
// seed the game really builds for 11 base seeds): they must never change. (Each hash is hashString of the list's JSON with every number rounded to 3 decimals.)
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
const PINS: Record<number, { stranded: [number, number]; pastures: [number, number]; finds: [number, number]; edith: [number, number] }> = {
  1: { stranded: [8, 2202875051], pastures: [21, 3637735868], finds: [18, 1275355923], edith: [320, -40] }, // (Q830: seed 1's stranded hash re-recorded: three camps moved out of the pirate zone; its pastures were re-recorded too: the camps moved, so one pasture changed; its finds and Edith did not move)
  2: { stranded: [8, 4159402723], pastures: [24, 2706312990], finds: [18, 1596941538], edith: [380, -620] },
  3: { stranded: [8, 3632747315], pastures: [24, 4241080531], finds: [18, 1233015752], edith: [620, 480] }, // (Q821: seed 3's scatter finds re-recorded: the home village is a medium; the camps, pastures and Edith of seeds 1-4 did not move)
  4: { stranded: [8, 365882875], pastures: [24, 1823139653], finds: [18, 93943254], edith: [-260, -180] },
}
/** base seed -> [the seed the game builds, route count, hash of [kind, from, to, out length, back length] rows]. */
const ROUTE_PINS: Record<number, [number, number, number]> = {
  1: [1, 7, 2281222091], 2: [1000005, 7, 4202357377], 3: [3, 7, 3463669540], 4: [4, 8, 2919045362], 5: [5, 7, 1460400745], 6: [6, 7, 1048535502], 7: [4000019, 7, 4079260499], 8: [3000017, 7, 812178125], // (Q821: re-recorded, the home village is a medium: the world seeds are the same, the legs from and to home moved)
  27: [2000033, 8, 1629804773], 29: [1000032, 7, 2769460984], 43: [2000049, 7, 1770764105],
}

describe('marinas: nothing else moves', () => {
  it('the stranded camps, the pastures, the scatter finds and Edith of seeds 1-4 are exactly what they were before the marinas', () => {
    for (const s of [1, 2, 3, 4]) {
      const p = PINS[s]!
      const st = strandedSites(s).map((a) => [a.id, a.x, a.z, a.face]), pa = getPastures(s).map((a) => [a.index, a.x, a.z, a.r]), fi = scatterFinds(s).map((f) => [f.id, f.kind, f.x, f.z, f.coins]), ed = edithSite(s)
      expect([st.length, hashString(q(st))], `seed ${s} camps`).toEqual(p.stranded)
      expect([pa.length, hashString(q(pa))], `seed ${s} pastures`).toEqual(p.pastures)
      expect([fi.length, hashString(q(fi))], `seed ${s} finds`).toEqual(p.finds)
      expect(ed?.x, `seed ${s} Edith x`).toBeCloseTo(p.edith[0], 3); expect(ed?.z, `seed ${s} Edith z`).toBeCloseTo(p.edith[1], 3)
    }
  })
  it('the lanes (every route leg length) and the seed the game builds are unchanged for base seeds 1-8, 27, 29, 43', () => {
    for (const base of [1, 2, 3, 4, 5, 6, 7, 8, 27, 29, 43]) {
      const [ws, n, h] = ROUTE_PINS[base]!, seed = worldSeedFor(base)
      expect(seed, `base ${base} world seed`).toBe(ws)
      const r = getRoutes(seed).map((a) => [a.kind, a.from, a.to, Math.round(a.out.length), Math.round(a.back.length)])
      expect([r.length, hashString(q(r))], `base ${base} routes`).toEqual([n, h])
    }
  }, ciTime(120_000))
  it('getPastures gives the same answer whether it or the marinas are asked first (placing the marinas reads the pastures, which read the props: no loop, no order)', () => {
    // seed 12: the pastures first (their layoutTile calls reach the marinas, whose placement reads the pastures again); seed 13: the marinas first.
    const first = getPastures(12), m12 = getMarinas(12)
    const m13 = getMarinas(13), second = getPastures(13)
    expect(first.length).toBeGreaterThan(0); expect(second.length).toBeGreaterThan(0)
    for (const [s, pas, ms] of [[12, first, m12], [13, second, m13]] as const) for (const m of ms) for (const p of pas) expect(marinaDist(m, p.x, p.z), `seed ${s}: a pasture inside a marina`).toBeGreaterThan(p.r)
    // and the stream beside a marina still gives every pasture its solids-free ground (their own check ran on marina-free tiles)
    expect(getPastures(12)).toEqual(first); expect(getMarinas(12)).toEqual(m12)
  })
  it('the pastures are the same whether they or the marinas are asked first, for the SAME seeds (fresh modules each way)', async () => {
    const { vi } = await import('vitest')
    const seeds = [3, 12, 13, 17]
    const run = async (marinasFirst: boolean): Promise<string> => {
      vi.resetModules()
      const mar = await import('../src/sim/marinas.ts'), pas = await import('../src/sim/pastures.ts')
      if (marinasFirst) for (const sd of seeds) mar.getMarinas(sd)
      const out = seeds.map((sd) => pas.getPastures(sd).map((a) => [a.index, a.x, a.z, a.r]))
      if (!marinasFirst) for (const sd of seeds) mar.getMarinas(sd)
      return JSON.stringify(out)
    }
    const a = await run(false), b = await run(true)
    expect(b).toBe(a)
  }, ciTime(120_000))
  it('the world is the same: the villages, their count and the world colliders know nothing of the marinas, and the ground over a marina is the plain ground', () => {
    for (const s of SEEDS) {
      const w = getWorld(s), ms = getMarinas(s)
      expect(w.villages.length).toBe(placeVillages(s).length)
      for (const m of ms) {
        for (const c of w.colliders) expect(marinaDist(m, c.x, c.z) > 1, `seed ${s} world collider in ${m.name}`).toBe(true)
        for (const [u, v] of [[0, 0], [m.uEnd / 2, 0], [m.uEnd / 2, 6], [m.uEnd, -5]] as const) { const [x, z] = toWorld(m, u, v); expect(heightAt(s, x, z)).toBe(heightAtRest(s, x, z)) }
      }
    }
  })
})

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
describe('marinas: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeMarinas(1)).toEqual(placeMarinas(1))
    expect(placeMarinas(1)).not.toEqual(placeMarinas(2))
  })
  it('EVERY world has both (Q727): exactly two, the first big (6-10 houseboats) and the second small (2-5), on seeds 1-20 (SOAK: 1-80), whichever pass placed them', () => {
    for (let s = 1; s <= tier(20, 80); s++) {
      const list = getMarinas(s)
      expect(list.map((m) => m.size), `seed ${s}`).toEqual(['big', 'small'])
      expect(list[0]!.houses.length, `seed ${s}`).toBeGreaterThanOrEqual(K.bigMin); expect(list[0]!.houses.length, `seed ${s}`).toBeLessThanOrEqual(K.bigMax)
      expect(list[1]!.houses.length, `seed ${s}`).toBeGreaterThanOrEqual(K.smallMin); expect(list[1]!.houses.length, `seed ${s}`).toBeLessThanOrEqual(K.smallMax)
      list.forEach((m, i) => { expect(m.index).toBe(i); expect(MARINA_NAMES).toContain(m.name); expect(m.seed).toBe(s); expect(m.relaxed).toBeLessThanOrEqual(K.relax.length) })
      expect(new Set(list.map((m) => m.name)).size).toBe(list.length) // one name each
    }
  }, ciTime(120_000))
  it('the strict pass keeps what it found: seeds 1 and 14 keep their pinned marinas, and the strict marinas of the seeds that were missing one stay where slice 1 put them', () => {
    expect(getMarinas(1).map((m) => [m.size, m.houses.length, Math.round(m.x), Math.round(m.z), m.relaxed])).toEqual([['big', 6, -567, -333, 0], ['small', 2, -416, -600, 0]])
    // seeds 9 and 16 had none before Q727; 5, 6, 8 had only a small one, 7 and 18 only one of each size but not both
    expect(getMarinas(9).map((m) => m.relaxed).every((r) => r > 0)).toBe(true)
    expect(getMarinas(16).map((m) => m.relaxed).every((r) => r > 0)).toBe(true)
    expect(getMarinas(5).map((m) => [m.size, Math.round(m.x), Math.round(m.z), m.relaxed])).toEqual([['big', -308, 520, 3], ['small', -530, 605, 0]])
    const strictOf = (s: number): unknown[] => getMarinas(s).filter((m) => m.relaxed === 0).map((m) => [m.size, Math.round(m.x), Math.round(m.z)])
    expect(strictOf(6)).toEqual([['small', -218, 535]]); expect(strictOf(7)).toEqual([['big', -1, -455]]); expect(strictOf(8)).toEqual([['small', 101, -602]]) // (Q821: seed 6 re-recorded)
    expect(strictOf(14)).toEqual([['big', -504, -441], ['small', 532, 268]]); expect(strictOf(18)).toEqual([['big', -296, -512]])
  })
  it('count 0 gives nothing, and the nearness and the steering answer "no marina"', () => {
    K.count = 0; resetMarinaCache()
    expect(placeMarinas(1)).toEqual([])
    expect(getMarinas(1)).toEqual([])
    expect(marinaNear(1, 0, 0, 500)).toBe(false)
    expect(marinaAt(1, 0, 0, 500)).toBeUndefined()
  })
  it('keeps every clearance of the pass that placed it on seeds 1-30 (SOAK; else 1-8, 9, 16, 18): villages, home, islands, rifts, rock villages, forests, lanes, camps, pastures, finds, Edith, each other, the rim and the cut-off; ground within the pass\'s dune weight and relief', () => {
    const w = [0, 0, 0, 0], V = TUNING.village, W = TUNING.world
    for (const seed of tier([1, 2, 3, 5, 6, 7, 8, 9, 16, 18], Array.from({ length: 30 }, (_, i) => i + 1))) {
      const villages = placeVillages(seed), islands = getIslands(seed), list = getMarinas(seed), routes = getRoutes(seed), edith = edithSite(seed)
      const lim = W.size / 2 - W.rimWidth - TUNING.marinas.rimClear
      for (const m of list) {
        const body = m.reach, K = { ...TUNING.marinas, ...(m.relaxed ? TUNING.marinas.relax[m.relaxed - 1] : {}) } // (the values of the pass that placed it)
        for (const v of villages) expect(marinaDist(m, v.cx, v.cz), `seed ${seed} village`).toBeGreaterThanOrEqual(V.padRadius + V.padBlend + K.villageClear)
        expect(marinaDist(m, W.homeX, W.homeZ), `seed ${seed} home`).toBeGreaterThanOrEqual(K.homeClear)
        for (const i of islands) expect(marinaDist(m, i.x, i.z), `seed ${seed} island`).toBeGreaterThanOrEqual(islandKeepOut(i) + K.islandClear)
        expect(riftNear(seed, m.cx, m.cz, body + K.riftClear), `seed ${seed} rift`).toBe(false)
        expect(outcropNear(seed, m.cx, m.cz, body + K.packClear), `seed ${seed} rock village`).toBe(false)
        expect(forestNear(seed, m.cx, m.cz, body + K.packClear), `seed ${seed} forest`).toBe(false)
        expect(inLane(laneSegments(routes, m.cx - body, m.cz - body, m.cx + body, m.cz + body, TUNING.traffic.laneHalf + K.laneClear), m.cx, m.cz, body + K.laneClear), `seed ${seed} lane`).toBe(false)
        for (const c of strandedSites(seed)) expect(marinaDist(m, c.x, c.z), `seed ${seed} camp`).toBeGreaterThanOrEqual(K.campClear)
        for (const p of getPastures(seed)) expect(marinaDist(m, p.x, p.z), `seed ${seed} pasture`).toBeGreaterThanOrEqual(p.r + K.pastureClear)
        for (const f of scatterFinds(seed)) expect(marinaDist(m, f.x, f.z), `seed ${seed} find`).toBeGreaterThanOrEqual(K.findClear)
        if (edith) expect(marinaDist(m, edith.x, edith.z), `seed ${seed} Edith`).toBeGreaterThanOrEqual(K.edithClear)
        for (const o of list) if (o !== m) expect(Math.hypot(o.cx - m.cx, o.cz - m.cz), `seed ${seed} other`).toBeGreaterThanOrEqual(K.spacing)
        for (const [u, v] of [[m.uMin, -m.hv], [m.uMin, m.hv], [m.uMax, -m.hv], [m.uMax, m.hv]] as const) {
          const [x, z] = toWorld(m, u, v)
          expect(Math.max(Math.abs(x), Math.abs(z)), `seed ${seed} rim`).toBeLessThanOrEqual(lim + 1e-9)
          expect(inCutOff(seed, x, z), `seed ${seed} cut-off`).toBe(false)
        }
        // the ground: the dunes' weight is 0 (they never drift here: the gain is exactly 0 under 0.001) and the ground at rest is level over the walkway and the houses
        let lo = Infinity, hi = -Infinity
        for (let u = -3; u <= m.uEnd; u += 3) for (let v = -9; v <= 9; v += 3) {
          const [x, z] = toWorld(m, u, v)
          biomeWeightsAt(seed, x, z, w)
          expect(w[0]!, `seed ${seed} dune weight at ${u},${v}`).toBeLessThanOrEqual(K.duneMax)
          const h = heightAtRest(seed, x, z); lo = Math.min(lo, h); hi = Math.max(hi, h)
        }
        expect(hi - lo, `seed ${seed} relief`).toBeLessThanOrEqual(K.relief + 0.15) // (the placement samples every 4.5 m; this every 3 m)
        // no drift: the ground a day on is the ground at rest
        for (const [u, v] of [[0, 0], [m.uEnd / 2, 0], [m.uEnd, 5]] as const) { const [x, z] = toWorld(m, u, v); expect(Math.abs(withSandTime(480 * 3, () => heightAt(seed, x, z)) - heightAtRest(seed, x, z)), `seed ${seed} drift`).toBeLessThanOrEqual(m.relaxed ? K.duneMax * TUNING.terrain.duneHeight + 1e-9 : 0) }
      }
    }
  }, ciTime(180_000))
})

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
describe('marinas: geometry', () => {
  const seed = 1
  const big = (): Marina => getMarinas(seed)[0]!
  it('the quay is five dock platforms across the walkway end, the walkway is a row of platforms 2.5 m apart to its far end, each houseboat has a gangplank, and every piece lies in its footprint', () => {
    for (const m of getMarinas(seed)) {
      const ps = marinaProps(m)
      const local = (p: { x: number; z: number }): [number, number] => { const dx = p.x - m.x, dz = p.z - m.z; return [dx * Math.cos(m.yaw) + dz * Math.sin(m.yaw), -dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)] }
      const docks = ps.filter((p) => p.model === 'structure-platform-dock').map(local)
      expect(docks.length).toBe(5)
      docks.sort((a, b) => a[1] - b[1]).forEach(([u, v], i) => { expect(u).toBeCloseTo(0, 6); expect(v).toBeCloseTo(-5 + 2.5 * i, 6) })
      const walk = ps.filter((p) => p.model === 'structure-platform').map(local).sort((a, b) => a[0] - b[0])
      walk.forEach(([u, v], i) => { expect(u).toBeCloseTo(2.5 * (i + 1), 6); expect(v).toBeCloseTo(0, 6) })
      expect(walk[walk.length - 1]![0] + 1.25).toBeGreaterThanOrEqual(Math.max(...m.houses.map((h) => h.u + h.length / 2))) // the walkway reaches past the last houseboat
      expect(m.uEnd).toBeCloseTo(walk[walk.length - 1]![0] + 1.25, 6)
      expect(ps.filter((p) => p.model === 'structure-platform-small').length).toBe(m.houses.length)
      expect(ps.filter((p) => HOUSE_MODELS.includes(p.model)).length).toBe(m.houses.length)
      expect(ps.filter((p) => p.model === 'flag-high').length).toBe(1)
      expect(ps.filter((p) => p.model === 'chars/weapon-spear').length).toBe(4)
      expect(ps.filter((p) => p.model === 'water/buoy').length).toBeGreaterThanOrEqual(6)
      for (const p of ps) {
        expect(p.kind).toBe('marina'); expect(MARINA_MODELS).toContain(p.model); expect(MODEL_FOOTPRINTS[p.model], p.model).toBeDefined()
        expect(Number.isFinite(p.y)).toBe(true)
        const [u, v] = local(p)
        expect(marinaDist(m, p.x, p.z), `${p.model} at ${u.toFixed(1)},${v.toFixed(1)}`).toBe(0)
      }
    }
  })
  it('a marina placed by a relaxed pass (seeds 5, 9, 16, 49, 53) keeps its deck a hand above the sand under it, now and as the dunes move: 0.1-0.4 m over the ground at every platform\'s middle, at four sand times', () => {
    for (const s of [5, 9, 16, 49, 53]) for (const m of getMarinas(s)) {
      for (const p of marinaProps(m).filter((q) => q.model === 'structure-platform' || q.model === 'structure-platform-dock')) {
        const deck = p.top! - 1
        for (const t of [0, 1440, 2880, 4320]) {
          const above = deck - withSandTime(t, () => heightAt(s, p.x, p.z))
          expect(above, `seed ${s} ${m.name} deck above the sand at t ${t}`).toBeGreaterThan(0.1); expect(above, `seed ${s} ${m.name} deck above the sand at t ${t}`).toBeLessThan(0.4)
        }
      }
    }
  })
  it('the houseboats alternate sides, keep GAP from the next of their side and lie clear of the walkway, a gangplank joins each to a platform, and they sit level on the sand (keel under the ground, deck above it)', () => {
    for (const m of getMarinas(seed)) {
      m.houses.forEach((h, i) => {
        expect(h.side).toBe(i % 2 ? 1 : -1)
        expect(Math.abs(h.v) - MODEL_FOOTPRINTS[h.model]!.size[0] * K.scale / 2).toBeGreaterThanOrEqual(2.5) // beyond the walkway's edge (1.25) and a gangplank's length
        for (const o of m.houses.slice(i + 1)) if (o.side === h.side) expect(Math.abs(o.u - h.u) - (o.length + h.length) / 2, 'same side overlap').toBeGreaterThanOrEqual(1.5 - 1e-9)
      })
      const hs = marinaProps(m).filter((p) => HOUSE_MODELS.includes(p.model))
      for (const p of hs) {
        // sampled in the hull's own frame: its width along the model's X, its length along Z (the prop yaw's convention)
        const hw = MODEL_FOOTPRINTS[p.model]!.size[0] * K.scale / 2, hl = MODEL_FOOTPRINTS[p.model]!.size[2] * K.scale / 2, c = Math.cos(p.yaw), sn = Math.sin(p.yaw)
        const g = Math.min(...[[0, 0], [hw, 0], [-hw, 0], [0, hl], [0, -hl]].map(([a, b]) => heightAtRest(seed, p.x + a! * c + b! * sn, p.z - a! * sn + b! * c)))
        expect(p.y!, 'keel 0.45 m under the lowest ground of the hull').toBeCloseTo(g - 0.45, 6)
      }
      const decks = marinaProps(m).filter((p) => p.model === 'structure-platform')
      for (const p of decks) { const g = Math.min(...[[0, 0], [1.25, 0], [-1.25, 0], [0, 1.25], [0, -1.25]].map(([a, b]) => heightAtRest(seed, p.x + a!, p.z + b!))); expect(p.y! + 0.7 - g, 'deck above the sand').toBeCloseTo(0.3, 1) } // (DECK_TOP 0.7 over the platform's foot)
    }
  })
  it('the mooring lane lies 5 m out from the quay\'s middle like a village dock\'s (22 m beyond the wall, the quay at 17), runs along the quay with its entry and exit 50 m each way, and heads along +v', () => {
    for (const m of getMarinas(seed)) {
      const [qx, qz] = toWorld(m, 0, 0), h = m.harbor
      expect(Math.hypot(h.x - qx, h.z - qz)).toBeCloseTo(K.laneOff, 6)
      expect(K.laneOff).toBe(22 - 17) // DOCK_LANE - QUAY_W (src/sim/villageSpec.ts, src/sim/village.ts)
      expect(Math.hypot(h.entry.x - h.x, h.entry.z - h.z)).toBeCloseTo(K.lead, 6); expect(Math.hypot(h.exit.x - h.x, h.exit.z - h.z)).toBeCloseTo(K.lead, 6)
      const vx = -Math.sin(m.yaw), vz = Math.cos(m.yaw)
      expect((h.exit.x - h.entry.x) * vx + (h.exit.z - h.entry.z) * vz).toBeCloseTo(2 * K.lead, 6)
      expect([-Math.sin(h.heading), -Math.cos(h.heading)][0]).toBeCloseTo(vx, 6); expect([-Math.sin(h.heading), -Math.cos(h.heading)][1]).toBeCloseTo(vz, 6) // forward(psi) = (-sin psi, -cos psi)
      expect(m.quay.x).toBeCloseTo(qx, 6); expect(m.walkEnd.x).toBeCloseTo(toWorld(m, m.uEnd, 0)[0], 6)
      expect(m.lanterns.length).toBe(4)
      for (const l of m.lanterns) expect(l.y).toBeGreaterThan(heightAtRest(seed, l.x, l.z))
    }
  })
  it('every prop of a marina is in the tile it is filed under, and the tiles together hold them all', () => {
    const T = TUNING.props.tile
    for (const m of getMarinas(seed)) {
      const ps = marinaProps(m), keys = new Set(ps.map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))
      let total = 0
      for (const k of keys) { const [tx, tz] = k.split(',').map(Number); const list = marinaPropsInTile(seed, tx!, tz!); total += list.length; for (const p of list) expect(`${Math.floor(p.x / T)},${Math.floor(p.z / T)}`).toBe(k) }
      expect(total).toBe(ps.length)
    }
    expect(marinaPropsInTile(seed, 1000, 1000)).toEqual([])
    const b = big(), tx = Math.floor(b.x / T), tz = Math.floor(b.z / T)
    expect(marinaPropsInTile(seed, tx, tz).length).toBeGreaterThan(0)
    expect(withoutMarinas(() => marinaPropsInTile(seed, tx, tz))).toEqual([]) // (while the marinas are placed nothing is laid out for them)
    expect(withoutMarinas(() => marinaNear(seed, b.x, b.z, 5))).toBe(false)
  })
  it('the models are shipped (a file, a footprint, a triangle count) and the view loads them with the packs', () => {
    for (const m of MARINA_MODELS) {
      expect(MODEL_FOOTPRINTS[m], m).toBeDefined(); expect(MODEL_TRIS[m], m).toBeGreaterThan(0)
      expect(existsSync(new URL(`../public/assets/models/${m}.glb`, import.meta.url)), m).toBe(true)
      expect(PACK_PROP_MODELS, m).toContain(m)
    }
    expect(HOUSE_MODELS).toEqual(['a', 'b', 'c', 'd'].map((v) => `water/boat-house-${v}`))
    for (const m of MARINA_MODELS.filter((n) => !n.startsWith('water/'))) expect(MODEL_FOOTPRINTS[m]).toBeDefined()
    expect(PROP_MODELS.filter((n) => n.startsWith('water/'))).toEqual([]) // (kept out of the top-level folder's list)
  })
})

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
describe('marinas: solid and steering', () => {
  const seed = 1
  const stream = (x: number, z: number): ReturnType<typeof newPropStream> => { const ps = newPropStream(seed, placeVillages(seed)); updatePropStream(ps, x, z, Infinity); return ps }
  it('a houseboat is solid for the player: a ship at 20 m/s into the side bounces off it (an impact), never gets inside the hull, and the walkway stops it too', () => {
    const w = getWorld(seed), m = getMarinas(seed)[0]!, vx = -Math.sin(m.yaw), vz = Math.cos(m.yaw)
    const h = m.houses.find((q) => q.side === 1)!, [hx, hz] = toWorld(m, h.u, h.v)
    const half = MODEL_FOOTPRINTS[h.model]!.size[0] * K.scale / 2
    const sx = hx + vx * (half + 40), sz = hz + vz * (half + 40) // 40 m off the houseboat's outer side, heading at it
    const ps = stream(sx, sz); updatePropStream(ps, hx, hz, Infinity)
    const hash = layered(w.hash, ps.hash)
    const ship = newShip(sx, sz, Math.atan2(vx, vz))
    ship.vx = -vx * 20; ship.vz = -vz * 20
    let hit = 0, minD = Infinity
    for (let k = 0; k < 60 * 6; k++) {
      stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, { dx: 1, dz: 0, speed: 0 }, seed, 1 / 60, hash)
      hit = Math.max(hit, ship.impact)
      minD = Math.min(minD, Math.abs((ship.x - hx) * vx + (ship.z - hz) * vz) - half) // across the hull, from its middle line
    }
    expect(hit).toBeGreaterThan(0)
    expect(minD).toBeGreaterThan(0.3) // never over the side
  })
  it('resolveShip pushes a hull out of a houseboat and out of the walkway, solidsAround and blockedAt see them (the trains and their runners), and the world colliders do not', () => {
    const m = getMarinas(seed)[0]!, h = m.houses[0]!
    const [hx, hz] = toWorld(m, h.u, h.v), [wx, wz] = toWorld(m, m.uEnd / 2, 0)
    const ps = stream(hx, hz)
    const hash = layered(getWorld(seed).hash, ps.hash)
    for (const [x, z, what] of [[hx, hz, 'houseboat'], [wx, wz, 'walkway']] as const) {
      const s = newShip(x, z, 0)
      const before = Math.hypot(s.x - x, s.z - z)
      resolveShip(hash, s, 1 / 60)
      expect(Math.hypot(s.x - x, s.z - z), `${what}: pushed out`).toBeGreaterThan(before)
    }
    const ctx = makeTrainCtx(getWorld(seed))
    expect(blockedAt(ctx, hx, hz, 2)).toBe(true)
    expect(blockedAt(ctx, wx, wz, 2)).toBe(true)
    expect(solidsAround(ctx, hx, hz, 12).length).toBeGreaterThan(0)
    expect(solidsAround(ctx, hx, hz, 12).some((c) => Math.hypot(c.x - hx, c.z - hz) < 6)).toBe(true)
  })
  it('isOpenSteer / isOpenBoatSteer keep off a marina (its footprint and the islandMargin) while isOpen / isOpenBoat, where things are PLACED, know nothing of it', () => {
    const margin = TUNING.traffic.islandMargin
    for (const m of getMarinas(seed)) {
      const [hx, hz] = toWorld(m, m.houses[0]!.u, m.houses[0]!.v), [qx, qz] = toWorld(m, 0, 0)
      for (const [x, z] of [[hx, hz], [qx, qz], [m.harbor.x, m.harbor.z]] as const) {
        expect(isOpenSteer(seed, x, z), `steer at ${x.toFixed(0)},${z.toFixed(0)}`).toBe(false)
        expect(isOpenBoatSteer(seed, x, z)).toBe(false)
        expect(isOpen(seed, x, z), 'placement open').toBe(true) // (open sand: the camps, finds and pastures were placed on it before the marina)
        expect(isOpenBoat(seed, x, z)).toBe(true)
      }
      // beyond the footprint + margin the steering answer is the placement answer; slack widens the margin (a train's -8 narrows it)
      const [fx, fz] = toWorld(m, m.uEnd / 2, m.hv + margin + 3)
      expect(marinaNear(seed, fx, fz, margin)).toBe(false)
      expect(isOpenSteer(seed, fx, fz)).toBe(isOpen(seed, fx, fz))
      const [nx, nz] = toWorld(m, m.uEnd / 2, m.hv + margin - 2)
      expect(isOpenSteer(seed, nx, nz)).toBe(false)
      expect(isOpenSteer(seed, nx, nz, -1, -1, -8)).toBe(isOpen(seed, nx, nz, -1, -1, -8) && !marinaNear(seed, nx, nz, margin - 8))
    }
  })
  it('scattered props keep out: isClear is false in a marina, and no scatter prop of the tiles round it stands in one', () => {
    const centres = placeVillages(seed), T = TUNING.props.tile
    for (const m of getMarinas(seed)) {
      const [x, z] = toWorld(m, m.uEnd / 2, 0)
      expect(isClear(x, z, 1, centres, getIslands(seed), seed)).toBe(false)
      for (let tx = Math.floor((m.cx - m.reach) / T); tx <= Math.floor((m.cx + m.reach) / T); tx++) for (let tz = Math.floor((m.cz - m.reach) / T); tz <= Math.floor((m.cz + m.reach) / T); tz++)
        for (const p of layoutTile(seed, tx, tz, centres).props) { if (p.kind === 'marina') continue; expect(marinaNear(seed, p.x, p.z, 0), `${p.model} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBe(false) }
    }
  })
})

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
describe('marinas: reachable, and not a village', () => {
  it('the lane is open water for boats 60 m each way and the Q625 flood from the villages\' berths reaches its entry and exit, on seeds 1-20 (SOAK; else 1-8, 9, 16, 18)', () => {
    for (const seed of tier([1, 2, 3, 4, 5, 6, 7, 8, 9, 16, 18], Array.from({ length: 20 }, (_, i) => i + 1))) {
      const list = getMarinas(seed)
      expect(list.length, `seed ${seed}`).toBe(2)
      const grid = floodGrid((x, z) => isOpenBoat(seed, x, z, -1, -1, 0), Math.ceil(TUNING.world.size / FILL_CELL), FILL_CELL, berthStarts(seed))
      for (const m of list) {
        const vx = -Math.sin(m.yaw), vz = Math.cos(m.yaw)
        for (let d = -K.laneCheck; d <= K.laneCheck; d += 10) expect(isOpenBoat(seed, m.harbor.x + vx * d, m.harbor.z + vz * d), `seed ${seed} ${m.name} lane at ${d}`).toBe(true)
        expect(reachedAt(grid, m.harbor.entry.x, m.harbor.entry.z, 1.5 * FILL_CELL), `seed ${seed} entry`).toBe(true)
        expect(reachedAt(grid, m.harbor.exit.x, m.harbor.exit.z, 1.5 * FILL_CELL), `seed ${seed} exit`).toBe(true)
      }
    }
  }, ciTime(180_000))
  it('a marina is not a village: the world holds only its villages, the routes join them alone (no route has a marina end), and the legend and discovery count villages only', () => {
    for (const s of SEEDS) {
      const w = getWorld(s), n = placeVillages(s).length
      expect(w.villages.length).toBe(n)
      for (const r of getRoutes(s)) { expect(r.from).toBeLessThan(n); expect(r.to).toBeLessThan(n) }
      for (const v of w.villages) for (const m of getMarinas(s)) expect(m.name).not.toBe(v.name)
    }
  })
  it('no marina prop is a village placement or a collider of the world (the world\'s hash is built without them)', () => {
    const w = getWorld(1)
    for (const m of getMarinas(1)) for (const v of w.villages) for (const p of v.village.placements) expect(marinaDist(m, p.x, p.z) > 0).toBe(true)
  })
})

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
describe('marinas: the maps, the legend and the scene', () => {
  it('the legend row says "houseboat village", is no longer planned, is on both maps and has a drawn mark colour', () => {
    const row = LEGEND.find((e) => e.id === 'marina')!
    expect(row.planned).toBeFalsy(); expect(row.where).toBe('both'); expect(row.page).toBe('marks')
    expect(row.label.toLowerCase()).toContain('houseboat village')
    expect(row.label.toLowerCase()).not.toContain('marina')
    expect(legendRows('on', { wind: false, trainPlan: false }).map((e) => e.id)).toContain('marina')
    expect(MARK_RGB.marinaHull).toBeDefined(); expect(MARK_RGB.marinaRoof).toBeDefined()
  })
  it('the map cursor names a houseboat village by its name', () => {
    const m = getMarinas(1)[0]!
    const d = describeAt(m.cx, m.cz, { seed: 1, explored: () => true, marinas: [{ x: m.cx, z: m.cz, name: m.name }] })
    expect(d.id).toBe('marina'); expect(d.name).toBe(m.name)
  })
  it('the marina scene starts 55 m off the big houseboat village, outside it, facing its walkway; it is a world scene with props, like every other scene', () => {
    const sc = sceneByName('marina')!
    expect(sc).toBeDefined(); expect(sc.props).toBe(true); expect(sc.world).toBe(true)
    const p = marinaSpot(getWorld(sc.seed)), m = getMarinas(sc.seed)[0]!
    expect(marinaNear(sc.seed, p.x, p.z, 20)).toBe(false)
    expect(marinaDist(m, p.x, p.z)).toBeGreaterThan(30); expect(marinaDist(m, p.x, p.z)).toBeLessThan(60)
    const [mx, mz] = toWorld(m, m.uEnd / 2, 0), fx = -Math.sin(p.heading), fz = -Math.cos(p.heading)
    expect(fx * (mx - p.x) + fz * (mz - p.z)).toBeGreaterThan(0.9 * Math.hypot(mx - p.x, mz - p.z)) // facing the walkway's middle
  })
})

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
describe('marinas: tile budget', () => {
  const WORST = { models: 26, tris: 40180, inst: 194, own: 68 } // measured on seeds 1-20 (Q821: re-measured, the home village is a medium)
  it('every tile with marina props stays in budget: at most 29 distinct models, 150k triangles, 600 instances in all, and shares no tile with an island, rock village, forest or lighthouse; the real maxima are pinned (SOAK only)', () => {
    let worstModels = 0, worstTris = 0, worstInst = 0, worstOwn = 0
    for (let seed = 1; seed <= tier(6, 20); seed++) {
      const centres = placeVillages(seed)
      for (const m of getMarinas(seed)) {
        const T = TUNING.props.tile, keys = new Set(marinaProps(m).map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))
        for (const k of keys) {
          const [tx, tz] = k.split(',').map(Number), t = layoutTile(seed, tx!, tz!, centres), all = [...t.props, ...t.mounds, ...t.stumps.values()]
          worstModels = Math.max(worstModels, new Set(all.map((p) => p.model)).size)
          worstTris = Math.max(worstTris, all.reduce((n, p) => n + (MODEL_TRIS[p.model] ?? 0), 0))
          worstInst = Math.max(worstInst, all.length)
          worstOwn = Math.max(worstOwn, marinaPropsInTile(seed, tx!, tz!).length)
          expect(all.filter((p) => ['arena', 'forest', 'lighthouse'].includes(p.kind)).length, `seed ${seed} tile ${k} shared`).toBe(0)
        }
      }
    }
    expect(worstModels).toBeLessThanOrEqual(29)
    expect(worstTris).toBeLessThanOrEqual(150_000)
    expect(worstInst).toBeLessThanOrEqual(600)
    expect(worstOwn).toBeLessThanOrEqual(200)
    expect(worstOwn).toBeLessThanOrEqual(WORST.own) // the marina's own instances in a tile
    expect(worstInst).toBeLessThanOrEqual(WORST.inst)
    if (SOAK) { expect(worstModels).toBe(WORST.models); expect(worstTris).toBe(WORST.tris); expect(worstInst).toBe(WORST.inst); expect(worstOwn).toBe(WORST.own) }
  }, ciTime(120_000))
})
