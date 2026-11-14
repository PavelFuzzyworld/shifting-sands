import { afterEach, describe, expect, it } from 'vitest'
import { ENGINE_LIGHT_SLOTS, LIGHT_SLOTS_LIGHTHOUSE, LIGHT_SLOTS_NPC, LIGHT_SLOTS_SHIP, LIGHT_SLOTS_VILLAGE } from '../src/sim/lanternLights.ts'
import { newExplored, reveal } from '../src/sim/explored.ts'
import { getIslands, islandProps } from '../src/sim/islands.ts'
import { LIGHTHOUSE_PIECES, beamAngle, beamOn, exploredLighthouses, facingFlash, getLighthouses, lampPos, lighthouseOnOutcrop, nearTower, lighthouseProps, lighthousePropsInTile, nearestLitLighthouse, outcropTowerSite, outcropTowers, placeLighthouses, resetLighthouseCache, spireTop, towerHalf, towerHeight, underTower, type Lighthouse } from '../src/sim/lighthouses.ts'
import { walkGraphOf } from '../src/sim/inhabitants.ts'
import { MODEL_FOOTPRINTS, MODEL_TRIS } from '../src/sim/modelFootprints.ts'
import { getOutcrops, outcropGround, outcropProps } from '../src/sim/outcrops.ts'
import { layoutTile, PROP_MODELS } from '../src/sim/props.ts'
import { sceneByName } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { getWorld, lighthouseSpot } from '../src/sim/world.ts'

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const K = TUNING.lighthouses
afterEach(() => { K.count = 2; K.sink = 0.15; resetLighthouseCache() })

describe('lighthouses: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeLighthouses(1)).toEqual(placeLighthouses(1))
    expect(placeLighthouses(1)).not.toEqual(placeLighthouses(2))
    expect(getLighthouses(1)).toBe(getLighthouses(1)) // cached
  })
  it('every seed 1-8 has 1 to count lighthouses, at least minApart metres apart, spires before outcrops', () => {
    for (const s of SEEDS) {
      const list = getLighthouses(s)
      expect(list.length, `seed ${s}`).toBeGreaterThanOrEqual(1)
      expect(list.length, `seed ${s}`).toBeLessThanOrEqual(K.count)
      list.forEach((a, i) => {
        expect(a.id).toBe(i); expect(a.lit).toBe(true)
        for (const b of list.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z), `seed ${s}`).toBeGreaterThanOrEqual(K.minApart)
      })
      const sources = list.map((l) => l.source)
      expect(sources, `seed ${s}`).toEqual([...sources].sort((a, b) => (a === 'spire' ? 0 : 1) - (b === 'spire' ? 0 : 1)))
    }
  })
  it('stands on the main spire of a spires island, or on an outcrop plateau', () => {
    for (const s of SEEDS) for (const l of getLighthouses(s)) {
      if (l.source === 'spire') {
        const isl = getIslands(s)[l.ref]!
        expect(isl.kind).toBe('spires')
        const main = islandProps(isl).find((p) => p.main)!
        expect(Math.hypot(main.x - l.x, main.z - l.z)).toBeLessThan(1e-9)
        expect(Math.hypot(isl.x - l.x, isl.z - l.z)).toBeLessThan(isl.radius) // on the plateau
      } else {
        const o = getOutcrops(s)[l.ref]!
        expect(outcropTowerSite(o)).toEqual({ x: l.x, z: l.z })
        expect(l.baseY).toBeCloseTo(outcropGround(o, l.x, l.z), 9)
        // the whole footprint (and its walking band) is flat plateau: no ramp, no edge
        const c = Math.cos(l.yaw), sn = Math.sin(l.yaw), h = towerHalf() + 0.4
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]] as const) expect(outcropGround(o, l.x + (a * c + b * sn) * h, l.z + (-a * sn + b * c) * h), `seed ${s}`).toBeCloseTo(l.baseY, 9) // model +X is (cos yaw, -sin yaw), +Z is (sin yaw, cos yaw)
        expect(lighthouseOnOutcrop(s, o.index)).toBe(l)
      }
    }
  })
  it('count 0 gives none, count 1 keeps the first', () => {
    K.count = 0; resetLighthouseCache()
    expect(getLighthouses(1)).toEqual([])
    K.count = 1; resetLighthouseCache()
    expect(getLighthouses(1).length).toBe(1)
  })
  it('the tower base stands within 1 m of the spire top less the sink (the real prop of layoutTile)', () => {
    let n = 0
    for (const s of SEEDS) {
      const centres = placeVillages(s), T = TUNING.props.tile
      for (const l of getLighthouses(s).filter((q) => q.source === 'spire')) {
        const t = layoutTile(s, Math.floor(l.x / T), Math.floor(l.z / T), centres)
        const spire = t.props.find((p) => p.kind === 'kitRock' && p.x === l.x && p.z === l.z)!
        expect(spire, `seed ${s}`).toBeDefined()
        const top = spire.y + MODEL_FOOTPRINTS[spire.model]!.max[1] * (spire.scale ?? 1)
        expect(spireTop(s, { model: spire.model, kind: 'kitRock', x: l.x, z: l.z, yaw: 0, scale: spire.scale })).toBeCloseTo(top, 6)
        expect(Math.abs(l.baseY - (top - K.sink * towerHeight())), `seed ${s}`).toBeLessThan(1)
        const base = t.props.find((p) => p.model === 'tower-base')!
        expect(base.y).toBe(l.baseY)
        n++
      }
    }
    expect(n).toBeGreaterThan(3)
  })
})

describe('lighthouses: props', () => {
  it('four pieces stacked from the base, no gap, kind lighthouse, an exact y; the piece models are loaded', () => {
    const l = getLighthouses(1)[0]!, ps = lighthouseProps(l)
    expect(ps.map((p) => p.model)).toEqual([...LIGHTHOUSE_PIECES])
    let y = l.baseY
    for (const p of ps) { expect(p.kind).toBe('lighthouse'); expect(p.y).toBeCloseTo(y, 9); expect(p.scale).toBe(K.scale); y += MODEL_FOOTPRINTS[p.model]!.size[1] * K.scale }
    expect(y - l.baseY).toBeCloseTo(towerHeight(), 9)
    for (const m of LIGHTHOUSE_PIECES) expect(PROP_MODELS).toContain(m)
    const lamp = lampPos(l)
    expect(lamp.y).toBeGreaterThan(l.baseY); expect(lamp.y).toBeLessThan(l.baseY + towerHeight())
  })
  it('a spire carries no collider of its own for the tower; an outcrop one circle with a top', () => {
    for (const s of SEEDS) for (const l of getLighthouses(s)) {
      const ps = lighthouseProps(l)
      if (l.source === 'spire') expect(ps.some((p) => p.circles)).toBe(false)
      else { expect(ps[0]!.circles!.length).toBe(1); expect(ps[0]!.top).toBeCloseTo(l.baseY + towerHeight(), 9); expect(ps.filter((p) => p.circles).length).toBe(1) }
    }
  })
  it('lighthousePropsInTile hands each piece to the tile of its middle, and layoutTile draws them', () => {
    const l = getLighthouses(1)[0]!, T = TUNING.props.tile, tx = Math.floor(l.x / T), tz = Math.floor(l.z / T)
    expect(lighthousePropsInTile(1, tx, tz).length).toBe(LIGHTHOUSE_PIECES.length)
    expect(lighthousePropsInTile(1, tx + 1, tz).length).toBe(0)
    const t = layoutTile(1, tx, tz, placeVillages(1))
    expect(t.props.filter((p) => p.kind === 'lighthouse').map((p) => p.model)).toEqual([...LIGHTHOUSE_PIECES])
  })
  it('on an outcrop the people\'s walk graph keeps out of the tower\'s footprint and still has enough nodes for everybody', () => {
    let n = 0
    for (let s = 1; s <= 20; s++) for (const l of getLighthouses(s).filter((q) => q.source === 'outcrop')) {
      const o = getOutcrops(s)[l.ref]!
      for (const nd of walkGraphOf(o).nodes) if (nd.y >= l.baseY - 0.1) expect(nearTower(l, nd.x, nd.z), `seed ${s}`).toBe(false)
      expect(walkGraphOf(o).nodes.length, `seed ${s}`).toBeGreaterThanOrEqual(7)
      n++
    }
    expect(n).toBeGreaterThan(2)
  })
  it('the plateau items under the tower are left out of the tile, the others stay', () => {
    let dropped = 0
    for (let s = 1; s <= 20; s++) for (const l of getLighthouses(s).filter((q) => q.source === 'outcrop')) {
      const o = getOutcrops(s)[l.ref]!, T = TUNING.props.tile, centres = placeVillages(s)
      const all = outcropProps(o), kept = new Set<string>()
      for (const k of new Set(all.map((p) => `${Math.floor(p.x / T)},${Math.floor(p.z / T)}`))) {
        const [tx, tz] = k.split(',').map(Number)
        for (const p of layoutTile(s, tx!, tz!, centres).props) kept.add(`${p.model},${p.x},${p.z},${p.y}`)
      }
      for (const p of all) { const has = kept.has(`${p.model},${p.x},${p.z},${p.y}`); expect(has, `seed ${s} ${p.model}`).toBe(!underTower(outcropTowers(s), p)); if (!has) dropped++ }
    }
    expect(dropped).toBeGreaterThan(0)
  })
  it('every tile with a lighthouse stays in budget (at most 29 distinct models, 150k triangles, 600 instances), seeds 1-20', () => {
    let worstModels = 0, worstTris = 0, worstInst = 0
    for (let s = 1; s <= 20; s++) {
      const centres = placeVillages(s), T = TUNING.props.tile
      for (const l of getLighthouses(s)) {
        const t = layoutTile(s, Math.floor(l.x / T), Math.floor(l.z / T), centres), all = [...t.props, ...t.mounds, ...t.stumps.values()]
        worstModels = Math.max(worstModels, new Set(all.map((p) => p.model)).size)
        worstTris = Math.max(worstTris, all.reduce((q, p) => q + (MODEL_TRIS[p.model] ?? 0), 0))
        worstInst = Math.max(worstInst, all.length)
      }
    }
    expect(worstModels).toBeLessThanOrEqual(29)
    expect(worstTris).toBeLessThanOrEqual(150_000)
    expect(worstInst).toBeLessThanOrEqual(600)
  }, 60_000)
})

describe('lighthouses: the beam, the light and the marks', () => {
  const l: Lighthouse = { id: 0, yaw: 0, x: 100, z: -50, baseY: 10, source: 'spire', ref: 0, phase: 0.5, lit: true }
  it('the beam turns revPerSec turns a second, steadily', () => {
    expect(beamAngle(l, 0)).toBe(0.5)
    expect(beamAngle(l, 1 / K.revPerSec) - beamAngle(l, 0)).toBeCloseTo(Math.PI * 2, 9)
    expect(beamAngle(l, 3) - beamAngle(l, 2)).toBeCloseTo(beamAngle(l, 9) - beamAngle(l, 8), 9)
  })
  it('the lamp is on above nightOn and dark by day', () => {
    expect(beamOn(0)).toBe(false); expect(beamOn(K.nightOn)).toBe(false); expect(beamOn(K.nightOn + 0.01)).toBe(true); expect(beamOn(1)).toBe(true)
  })
  it('the flash is 1 when the beam points at the camera, falls to 0 across and behind', () => {
    const toCam = Math.atan2(200 - l.z, 400 - l.x)
    expect(facingFlash(l, toCam, 400, 200)).toBeCloseTo(1, 9)
    expect(facingFlash(l, toCam + 0.3, 400, 200)).toBeLessThan(facingFlash(l, toCam + 0.1, 400, 200))
    expect(facingFlash(l, toCam + Math.PI / 2, 400, 200)).toBeCloseTo(0, 9)
    expect(facingFlash(l, toCam + Math.PI, 400, 200)).toBe(0)
    for (let a = -7; a < 7; a += 0.37) { const f = facingFlash(l, a, 400, 200); expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThanOrEqual(1) }
  })
  it('the nearest lit lighthouse within range, ignoring the dark ones', () => {
    const a: Lighthouse = { ...l, id: 1, x: 0, z: 0 }, b: Lighthouse = { ...l, id: 2, x: 300, z: 0 }
    expect(nearestLitLighthouse([b, a], 10, 0)).toBe(a)
    expect(nearestLitLighthouse([b, a], 290, 0)).toBe(b)
    expect(nearestLitLighthouse([b, { ...a, lit: false }], 10, 0)).toBe(b)
    expect(nearestLitLighthouse([a, b], 10, 0, 5)).toBeUndefined()
    expect(nearestLitLighthouse([], 0, 0)).toBeUndefined()
  })
  it('the lighthouse light is one slot: 2 + 3 + 1 + 1 = 7 of the engine\'s 8, one left for pirates', () => {
    expect(LIGHT_SLOTS_LIGHTHOUSE).toBe(1)
    const used = LIGHT_SLOTS_VILLAGE + LIGHT_SLOTS_SHIP + LIGHT_SLOTS_NPC + LIGHT_SLOTS_LIGHTHOUSE
    expect(used).toBe(7)
    expect(used).toBeLessThanOrEqual(ENGINE_LIGHT_SLOTS)
    expect(ENGINE_LIGHT_SLOTS - used).toBeGreaterThanOrEqual(1)
  })
  it('a lighthouse is found when its fog cell is explored', () => {
    const l1 = getLighthouses(1)[0]!, ex = newExplored()
    expect(exploredLighthouses(1, ex)).toEqual([])
    reveal(ex, l1.x, l1.z, 30)
    expect(exploredLighthouses(1, ex)).toEqual([{ x: l1.x, z: l1.z }])
  })
})

describe('lighthouses: scenes', () => {
  it('the lighthouse scenes start at night facing the lighthouse, 140 m and 900 m off', () => {
    const w = getWorld(1), l = getLighthouses(1)[0]!
    for (const [name, d] of [['lighthouse', 140], ['lighthouse-far', 900]] as const) {
      const sc = sceneByName(name)!
      expect(sc.props).toBe(true); expect(sc.world).toBe(true); expect(sc.time?.at).toBe('midnight')
      const p = lighthouseSpot(w, d)
      expect(Math.hypot(p.x - l.x, p.z - l.z)).toBeGreaterThanOrEqual(d - 1e-6)
      // forward(psi) = (-sin psi, -cos psi) points at the lighthouse
      const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading), dx = l.x - p.x, dz = l.z - p.z, len = Math.hypot(dx, dz)
      expect((fx * dx + fz * dz) / len).toBeCloseTo(1, 6)
    }
  })
})
