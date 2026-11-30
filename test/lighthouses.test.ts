import { heightAtRest } from '../src/sim/terrain.ts'
import { afterEach, describe, expect, it } from 'vitest'
import { ENGINE_LIGHT_SLOTS, LIGHT_SLOTS_LIGHTHOUSE, LIGHT_SLOTS_NPC, LIGHT_SLOTS_SHIP, LIGHT_SLOTS_VILLAGE } from '../src/sim/lanternLights.ts'
import { newExplored, reveal } from '../src/sim/explored.ts'
import { getIslands, islandProps, MESA_MODELS } from '../src/sim/islands.ts'
import { buildHash } from '../src/sim/collision.ts'
import { fallenPiecePose, isFallen, lighthouseTileKeys, lighthousePropsInTile as propsInTile, setLighthouseRepairs, sightHidden, towerPiecePose, underFallen, LIGHTHOUSE_FIRE, beaconScale, easeVisibility, lampHidden, lighthouseVisibility, LIGHTHOUSE_PIECES, STANDING, mesaTowerSite, mesaTowers, underMesaTower, spireTopRadius, beamAngle, beamOn, exploredLighthouses, facingFlash, getLighthouses, lampPos, lighthouseOnOutcrop, nearTower, fallenCircles, lighthouseProps, lighthousePropsInTile, nearestLitLighthouse, outcropTowerSite, outcropTowers, placeLighthouses, resetLighthouseCache, spireTop, towerHalf, towerHeight, underTower, type Lighthouse } from '../src/sim/lighthouses.ts'
import { walkGraphOf } from '../src/sim/inhabitants.ts'
import { MODEL_FOOTPRINTS, MODEL_TRIS } from '../src/sim/modelFootprints.ts'
import { getOutcrops, outcropGround, outcropProps } from '../src/sim/outcrops.ts'
import { layoutTile, PROP_MODELS } from '../src/sim/props.ts'
import { sceneByName } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { getWorld, lighthouseSpot } from '../src/sim/world.ts'
import { tier, ciTime } from './soak.ts'

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const K = TUNING.lighthouses
afterEach(() => { K.count = 2; K.sink = 0.15; setLighthouseRepairs(1, []); resetLighthouseCache() })

describe('lighthouses: placement', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(placeLighthouses(1)).toEqual(placeLighthouses(1))
    expect(placeLighthouses(1)).not.toEqual(placeLighthouses(2))
    expect(getLighthouses(1)).toBe(getLighthouses(1)) // cached
  })
  it('every seed 1-8 has 1 to count lighthouses, at least minApart metres apart, the broad tops (mesa, outcrop) before any spire, the biggest room first', () => {
    for (const s of SEEDS) {
      const list = getLighthouses(s)
      expect(list.length, `seed ${s}`).toBeGreaterThanOrEqual(1)
      expect(list.length, `seed ${s}`).toBeLessThanOrEqual(K.count)
      list.forEach((a, i) => {
        expect(a.id).toBe(i); expect(a.lit).toBe(false); expect(a.broken).toBe(i === 0) // (Q785: both dark, the first broken)
        for (const b of list.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z), `seed ${s}`).toBeGreaterThanOrEqual(K.minApart)
      })
      const sources = list.map((l) => l.source)
      expect(sources, `seed ${s}`).toEqual([...sources].sort((a, b) => (a === 'spire' ? 1 : 0) - (b === 'spire' ? 1 : 0)))
    }
  })
  it('stands on a mesa top tier, on an outcrop plateau, or (last resort) on a wide enough spire', () => {
    for (const s of SEEDS) for (const l of getLighthouses(s)) {
      if (l.source === 'spire') {
        const isl = getIslands(s)[l.ref]!
        expect(isl.kind).toBe('spires')
        const main = islandProps(isl).find((p) => p.main)!
        expect(Math.hypot(main.x - l.x, main.z - l.z)).toBeLessThan(1e-9)
        expect(spireTopRadius(main)).toBeGreaterThanOrEqual(towerHalf() + K.rimMargin)
      } else if (l.source === 'mesa') {
        const isl = getIslands(s)[l.ref]!
        expect(isl.kind).toBe('mesa')
        const site = mesaTowerSite(isl)!
        expect(site).toMatchObject({ x: l.x, z: l.z })
        expect(site.room, `seed ${s}`).toBeGreaterThanOrEqual(towerHalf() + K.rimMargin)
        expect(l.baseY).toBeCloseTo(site.baseY, 9)
      } else {
        const o = getOutcrops(s)[l.ref]!
        expect(outcropTowerSite(o)).toMatchObject({ x: l.x, z: l.z })
        expect(l.baseY).toBeCloseTo(outcropGround(o, l.x, l.z), 9)
        // the whole footprint (and its walking band) is flat plateau: no ramp, no edge
        const c = Math.cos(l.yaw), sn = Math.sin(l.yaw), h = towerHalf() + 0.4
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]] as const) expect(outcropGround(o, l.x + (a * c + b * sn) * h, l.z + (-a * sn + b * c) * h), `seed ${s}`).toBeCloseTo(l.baseY, 9) // model +X is (cos yaw, -sin yaw), +Z is (sin yaw, cos yaw)
        expect(lighthouseOnOutcrop(s, o.index)).toBe(l)
      }
    }
  })
  it('no site is a spire while any mesa or outcrop top can take a tower (seeds 1-30; SOAK; else 1-10)', () => {
    let broad = 0
    for (let s = 1; s <= tier(10, 30); s++) {
      const list = getLighthouses(s), any = getIslands(s).some((i) => mesaTowerSite(i)) || getOutcrops(s).some((o) => outcropTowerSite(o))
      if (any) { broad++; expect(list.length, `seed ${s}`).toBeGreaterThanOrEqual(1); expect(list[0]!.source, `seed ${s}`).not.toBe('spire') }
    }
    expect(broad).toBeGreaterThan(tier(6, 20))
  })
  it('a mesa tower stands well inside the top tier (footprint + rimMargin from every rim, clear of the river), on the top cubes\' floor within 1 m (seeds 1-30; SOAK; else 1-10)', () => {
    let n = 0
    for (let s = 1; s <= tier(10, 30); s++) for (const l of getLighthouses(s).filter((q) => q.source === 'mesa')) {
      const isl = getIslands(s)[l.ref]!, cubes = islandProps(isl).filter((p) => p.role === 'cliff' && p.tier !== undefined), N = Math.max(...cubes.map((p) => p.tier!)), top = cubes.filter((p) => p.tier === N), h = towerHalf()
      const axis = ((Math.round(isl.approach / (Math.PI / 2)) % 4) + 4) % 4, fx = [1, 0, -1, 0][axis]!, fz = [0, 1, 0, -1][axis]!, rx = -fz, rz = fx
      const uv = (x: number, z: number): [number, number] => [(x - isl.x) * rx + (z - isl.z) * rz, (x - isl.x) * fx + (z - isl.z) * fz]
      const half = top[0]!.scale! / 2, us = top.map((p) => uv(p.x, p.z)[0]), vs = top.map((p) => uv(p.x, p.z)[1])
      const [u, v] = uv(l.x, l.z)
      expect(u - h, `seed ${s}`).toBeGreaterThanOrEqual(half + K.riverGap - 1e-9) // clear of the river tile (the middle column)
      expect(Math.max(...us) + half - (u + h), `seed ${s}`).toBeGreaterThanOrEqual(K.rimMargin - 1e-9)
      expect(Math.min(...vs) - half, `seed ${s}`).toBeLessThanOrEqual(v - h - K.rimMargin + 1e-9)
      expect(Math.max(...vs) + half, `seed ${s}`).toBeGreaterThanOrEqual(v + h + K.rimMargin - 1e-9)
      expect(Math.abs(l.baseY - (top[0]!.y! + top[0]!.scale!)), `seed ${s}`).toBeLessThan(1)
      expect(l.baseY).toBeCloseTo(isl.height + N * TUNING.islands.cliffScale, 6)
      // the real prop of layoutTile: tower base at the exact top height, no pine left under it
      const T = TUNING.props.tile, t = layoutTile(s, Math.floor(l.x / T), Math.floor(l.z / T), placeVillages(s)), base = t.props.find((p) => p.model === 'tower-base')!
      expect(base.y).toBe(l.baseY)
      expect(t.props.some((p) => p.model === MESA_MODELS.pine && Math.abs(p.y - l.baseY) < 1 && nearTower(l, p.x, p.z, 1.5))).toBe(false)
      n++
    }
    expect(n).toBeGreaterThan(5)
  })
  it('underMesaTower drops only a tier prop standing on the tower\'s own floor', () => {
    const l = getLighthouses(3).find((q) => q.source === 'mesa') ?? getLighthouses(5).find((q) => q.source === 'mesa') ?? getLighthouses(1).find((q) => q.source === 'mesa')!
    expect(l).toBeDefined()
    const pine = { model: MESA_MODELS.pine, kind: 'kitDecor' as const, x: l.x, z: l.z, yaw: 0, role: 'tier' as const, y: l.baseY - 0.3 }
    expect(underMesaTower([l], pine)).toBe(true)
    expect(underMesaTower([l], { ...pine, x: l.x + 20 })).toBe(false)
    expect(underMesaTower([l], { ...pine, y: l.baseY - 6 })).toBe(false)
    expect(underMesaTower([l], { ...pine, role: 'wall' })).toBe(false)
    expect(mesaTowers(l === undefined ? 1 : getLighthouses(1)[0] === l ? 1 : 3).every((q) => q.source === 'mesa')).toBe(true)
  })
  it('count 0 gives none, count 1 keeps the first', () => {
    K.count = 0; resetLighthouseCache()
    expect(getLighthouses(1)).toEqual([])
    K.count = 1; resetLighthouseCache()
    expect(getLighthouses(1).length).toBe(1)
  })
  it('spireTop replays the bare-boulder branch of layoutTile (the last-resort spire site)', () => {
    let n = 0
    for (const s of SEEDS) {
      const centres = placeVillages(s), T = TUNING.props.tile
      for (const isl of getIslands(s).filter((i) => i.kind === 'spires')) {
        const main = islandProps(isl).find((p) => p.main)
        if (!main) continue
        const t = layoutTile(s, Math.floor(main.x / T), Math.floor(main.z / T), centres)
        const spire = t.props.find((p) => p.kind === 'kitRock' && p.x === main.x && p.z === main.z)
        if (!spire) continue
        expect(spireTop(s, { model: spire.model, kind: 'kitRock', x: main.x, z: main.z, yaw: 0, scale: spire.scale })).toBeCloseTo(spire.y + MODEL_FOOTPRINTS[spire.model]!.max[1] * (spire.scale ?? 1), 6)
        n++
      }
    }
    expect(n).toBeGreaterThan(3)
  })
})

describe('lighthouses: props', () => {
  it('four pieces stacked from the base, no gap, kind lighthouse, an exact y; the piece models are loaded', () => {
    const l = { ...getLighthouses(1)[0]!, lit: true, broken: false }, ps = lighthouseProps(l) // (a whole, lit tower: the repaired state)
    expect(ps.map((p) => p.model)).toEqual([...LIGHTHOUSE_PIECES, LIGHTHOUSE_FIRE]) // (Q484: the lamp room's firepit follows the pieces)
    expect(lighthouseProps({ ...l, lit: false }).map((p) => p.model)).toEqual([...LIGHTHOUSE_PIECES]) // (Q785: a dark lamp room has no fire)
    let y = l.baseY
    for (const p of ps.slice(0, LIGHTHOUSE_PIECES.length)) { expect(p.kind).toBe('lighthouse'); expect(p.y).toBeCloseTo(y, 9); expect(p.scale).toBe(K.scale); y += MODEL_FOOTPRINTS[p.model]!.size[1] * K.scale }
    expect(y - l.baseY).toBeCloseTo(towerHeight(), 9)
    for (const m of LIGHTHOUSE_PIECES) expect(PROP_MODELS).toContain(m)
    const lamp = lampPos(l)
    expect(lamp.y).toBeGreaterThan(l.baseY); expect(lamp.y).toBeLessThan(l.baseY + towerHeight())
  })
  it('a spire or a mesa carries no collider of its own for the tower; an outcrop one circle with a top', () => {
    for (const s of SEEDS) for (const l0 of getLighthouses(s)) {
      const l = { ...l0, broken: false }, ps = lighthouseProps(l)
      if (l.source !== 'outcrop') expect(ps.some((p) => p.circles)).toBe(false)
      else { expect(ps[0]!.circles!.length).toBe(1); expect(ps[0]!.top).toBeCloseTo(l.baseY + towerHeight(), 9); expect(ps.filter((p) => p.circles).length).toBe(1) }
    }
  })
  it('lighthousePropsInTile hands each piece to the tile of its middle, and layoutTile draws them', () => {
    const l = getLighthouses(1)[1]!, T = TUNING.props.tile, tx = Math.floor(l.x / T), tz = Math.floor(l.z / T) // (the second: whole, dark since Q785)
    expect(lighthousePropsInTile(1, tx, tz).length).toBe(LIGHTHOUSE_PIECES.length)
    expect(lighthousePropsInTile(1, tx + 1, tz).length).toBe(0)
    const t = layoutTile(1, tx, tz, placeVillages(1))
    expect(t.props.filter((p) => p.kind === 'lighthouse').map((p) => p.model)).toEqual([...LIGHTHOUSE_PIECES])
  })
  it('Q785 (Pavel 2026-11-28: "turn off both lighthouses, break one into multiple pieces"): the broken one keeps its base and middle standing; the lamp room and the roof lie tipped on the sand past the rock\'s foot, solid, each in its tile', () => {
    for (const s of SEEDS) {
      const l = getLighthouses(s)[0]!, ps = lighthouseProps(l), T = TUNING.props.tile
      expect(ps.map((p) => p.model), `seed ${s}`).toEqual([...LIGHTHOUSE_PIECES])
      expect(ps[0]).toMatchObject({ x: l.x, z: l.z, y: l.baseY }); for (const p of ps.slice(1, STANDING)) { expect(p.tilt).toBeUndefined(); expect(p.x).toBe(l.x) } // (Pavel 2026-11-30: the stump keeps the base and the three middles)
      expect(ps.length - STANDING).toBe(2)
      for (const p of ps.slice(STANDING)) {
        expect(p.tilt).toBeCloseTo(Math.PI / 2, 9); expect(p.circles).toHaveLength(1)
        expect(Math.hypot(p.x - l.x, p.z - l.z), `seed ${s} ${p.model}`).toBeGreaterThan(towerHalf() + 2) // (off the top, not on it)
        expect(heightAtRest(s, p.x, p.z), `seed ${s} ${p.model}`).toBeLessThan(l.baseY - 1) // (down on the sand, below the top)
        expect(p.y! - heightAtRest(s, p.x, p.z), `seed ${s} ${p.model}`).toBeGreaterThan(0); expect(p.y! - heightAtRest(s, p.x, p.z)).toBeLessThan(4)
        const t = layoutTile(s, Math.floor(p.x / T), Math.floor(p.z / T), placeVillages(s))
        expect(t.props.find((q) => q.model === p.model && q.kind === 'lighthouse')?.tilt, `seed ${s}`).toBeCloseTo(Math.PI / 2, 9)
      }
    }
  })
  it('Q785 review: nothing else stands where a fallen piece lies (an island oak met the lamp room on seed 1), seeds 1-12', () => {
    const T = TUNING.props.tile
    for (let s = 1; s <= 12; s++) for (const l of getLighthouses(s).filter((q) => q.broken)) for (const c of fallenCircles(l)) {
      const t = layoutTile(s, Math.floor(c.x / T), Math.floor(c.z / T), placeVillages(s))
      for (const p of t.props) if (p.kind !== 'lighthouse') expect(Math.hypot(p.x - c.x, p.z - c.z), `seed ${s} ${p.model}`).toBeGreaterThan(c.r)
    }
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
  it('every tile with a lighthouse stays in budget (at most 29 distinct models, 150k triangles, 600 instances; a mesa tile at most the tower pieces more than without it), seeds 1-20 (SOAK; else 1-8)', () => {
    let worstModels = 0, worstTris = 0, worstInst = 0
    for (let s = 1; s <= tier(8, 20); s++) {
      const centres = placeVillages(s), T = TUNING.props.tile
      for (const l of getLighthouses(s)) {
        const t = layoutTile(s, Math.floor(l.x / T), Math.floor(l.z / T), centres), all = [...t.props, ...t.mounds, ...t.stumps.values()]
        worstModels = Math.max(worstModels, new Set(all.map((p) => p.model)).size)
        worstTris = Math.max(worstTris, all.reduce((q, p) => q + (MODEL_TRIS[p.model] ?? 0), 0))
        if (l.source === 'mesa') { // a mesa's own tile is already heavy (its cubes and walls): the tower adds its pieces and takes away the pines under it, nothing else
          K.count = 0; resetLighthouseCache()
          const b = layoutTile(s, Math.floor(l.x / T), Math.floor(l.z / T), centres)
          K.count = 2; resetLighthouseCache()
          expect(all.length, `seed ${s}`).toBeLessThanOrEqual(b.props.length + b.mounds.length + b.stumps.size + LIGHTHOUSE_PIECES.length + 1)
        } else worstInst = Math.max(worstInst, all.length)
      }
    }
    expect(worstModels).toBeLessThanOrEqual(29)
    expect(worstTris).toBeLessThanOrEqual(150_000)
    expect(worstInst).toBeLessThanOrEqual(600)
  }, ciTime(60_000))
})

describe('lighthouses: the beam, the light and the marks', () => {
  const l: Lighthouse = { id: 0, yaw: 0, x: 100, z: -50, baseY: 10, source: 'spire', ref: 0, phase: 0.5, lit: true, broken: false, repaired: false, room: 10 }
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
  it('the lighthouse light is one slot: 2 + 3 + 1 + 1 = 7 of the engine\'s 8; the 8th is the ridden train\'s headlamp pool (Q641)', async () => {
    const { LIGHT_SLOTS_TRAIN } = await import('../src/sim/lanternLights.ts')
    expect(LIGHT_SLOTS_LIGHTHOUSE).toBe(1)
    const used = LIGHT_SLOTS_VILLAGE + LIGHT_SLOTS_SHIP + LIGHT_SLOTS_NPC + LIGHT_SLOTS_LIGHTHOUSE
    expect(used).toBe(7)
    expect(used + LIGHT_SLOTS_TRAIN).toBe(ENGINE_LIGHT_SLOTS)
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

describe('lighthouses: far beacon visibility (Pavel 2026-11-15: not through rock, not across the world)', () => {
  it('fades with distance (full to fadeStart, nothing at visibleRange), is 0 when hidden, and shortens in dust', () => {
    expect(lighthouseVisibility(K.fadeStart - 1, false)).toBe(1)
    expect(lighthouseVisibility(K.visibleRange, false)).toBe(0)
    expect(lighthouseVisibility(K.visibleRange * 2, false)).toBe(0)
    const mid = lighthouseVisibility((K.fadeStart + K.visibleRange) / 2, false)
    expect(mid).toBeGreaterThan(0.45); expect(mid).toBeLessThan(0.55)
    expect(lighthouseVisibility(100, true)).toBe(0)
    expect(lighthouseVisibility(800, false, 0.7)).toBeLessThan(lighthouseVisibility(800, false, 1))
  })
  it('the glow shrinks with distance (a far one is a small point)', () => {
    expect(beaconScale(K.fadeStart)).toBe(1)
    expect(beaconScale(K.visibleRange)).toBeCloseTo(K.farScale)
    expect(beaconScale(K.visibleRange * 3)).toBeCloseTo(K.farScale)
  })
  it('the visibility eases at a steady rate (no pop) in both directions', () => {
    let v = 0
    for (let i = 0; i < 10; i++) { const n = easeVisibility(v, 1, 1 / 60); expect(n - v).toBeCloseTo(1 / 60 / K.fade); v = n }
    expect(easeVisibility(0.99, 1, 10)).toBe(1)
    expect(easeVisibility(0.01, 0, 10)).toBe(0)
  })
  it('a mesa between the camera and the lamp hides it; a clear high line does not', () => {
    for (const seed of SEEDS) {
      const m = getIslands(seed).find((i) => i.kind === 'mesa')
      if (!m) continue
      const l: Lighthouse = { id: 99, x: m.x + 300, z: m.z, baseY: 8, yaw: 0, source: 'spire', ref: -1, phase: 0, lit: true, broken: false, repaired: false, room: 10 }
      expect(lampHidden(seed, m.x - 300, 3, m.z, l)).toBe(true)
      expect(lampHidden(seed, m.x - 300, 400, m.z, l)).toBe(false)
      return
    }
    throw new Error('no seed 1-8 has a mesa island')
  })
  it('a lighthouse is not hidden by its own mesa, and a tall rock collider hides the lamp only while the line passes below its top', () => {
    const l = getLighthouses(1).find((x) => x.source === 'mesa')
    if (l) expect(lampHidden(1, l.x - 150, lampPos(l).y + 40, l.z, l)).toBe(false)
    const lamp: Lighthouse = { id: 98, x: 4000, z: 4000, baseY: 40, yaw: 0, source: 'spire', ref: -1, phase: 0, lit: true, broken: false, repaired: false, room: 10 } // far from every island and tile
    const lp = lampPos(lamp), cx = lamp.x - 100, cz = lamp.z, hy = lp.y
    const rock = (top: number) => buildHash([{ x: lamp.x - 50, z: lamp.z, r: 8, kind: 'rock', top }])
    expect(lampHidden(1, cx, hy, cz, lamp, rock(hy + 20))).toBe(true)
    expect(lampHidden(1, cx, hy, cz, lamp, rock(hy - 20))).toBe(false)
    expect(lampHidden(1, cx, hy, cz, lamp)).toBe(false)
  })
})

describe('Q632: the beam stands still with the world (the wiring in main.ts)', () => {
  it('the beam and the dust motes take 0 s while the pause menu, the Logbook or the main menu is up', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/const worldShown = !\(pause\.paused \|\| questsOpen \|\| titleUp\)/)
    expect(src).toMatch(/updateLighthouses\([^\n]*worldShown \? worldDt\(freeze, 1 \/ 60\) : 0/)
    expect(src).toMatch(/updateDustMotes\(worldShown \? worldDt\(freeze, 1 \/ 60\) : 0,/)
  })
})

describe('Q769: the repaired state of the broken lighthouse', () => {
  const T = () => TUNING.props.tile
  it('placed unrepaired; setLighthouseRepairs repairs only broken ones, reports a change once, and a rebuild keeps it', () => {
    for (const s of SEEDS) {
      const [a, b] = getLighthouses(s)
      expect(a!.repaired).toBe(false); expect(isFallen(a!)).toBe(true); if (b) expect(isFallen(b)).toBe(false)
      expect(setLighthouseRepairs(s, [0, 1])).toBe(true); expect(setLighthouseRepairs(s, [0, 1])).toBe(false)
      expect(a!.repaired).toBe(true); expect(isFallen(a!)).toBe(false); expect(a!.broken).toBe(true); if (b) expect(b.repaired).toBe(false) // (the whole one cannot be repaired)
      resetLighthouseCache() // (a fresh placement is made unrepaired, then the registry applies again)
      expect(getLighthouses(s)[0]!.repaired).toBe(true)
      expect(setLighthouseRepairs(s, [])).toBe(true); expect(getLighthouses(s)[0]!.repaired).toBe(false)
    }
  })
  it('Q768 S0: a WHOLE tower is lit by its own list (a change is reported once, its fire prop appears); a broken one is not lit by that list, only by being rebuilt', () => {
    for (const s of SEEDS) {
      const list = getLighthouses(s), whole = list.find((l) => !l.broken), broken = list.find((l) => l.broken)!
      expect(list.every((l) => !l.lit)).toBe(true)
      expect(setLighthouseRepairs(s, [], [broken.id])).toBe(false); expect(broken.lit).toBe(false)
      if (!whole) continue
      expect(setLighthouseRepairs(s, [], [whole.id])).toBe(true); expect(setLighthouseRepairs(s, [], [whole.id])).toBe(false)
      expect(whole.lit).toBe(true); expect(whole.repaired).toBe(false); expect(broken.lit).toBe(false)
      expect(lighthouseProps(whole).some((p) => p.model === LIGHTHOUSE_FIRE)).toBe(true)
      resetLighthouseCache(); expect(getLighthouses(s).find((l) => l.id === whole.id)!.lit).toBe(true) // (a rebuild keeps it)
      expect(setLighthouseRepairs(s, [broken.id], [whole.id])).toBe(true); expect(getLighthouses(s).every((l) => l.lit)).toBe(true)
      expect(setLighthouseRepairs(s, [])).toBe(true); expect(getLighthouses(s).some((l) => l.lit)).toBe(false)
    }
  })
  it('another seed does not inherit the registry', () => {
    setLighthouseRepairs(1, [0]); expect(getLighthouses(2)[0]!.repaired).toBe(false)
    setLighthouseRepairs(2, []); expect(getLighthouses(1)[0]!.repaired).toBe(false)
  })
  it('a repaired tower is four standing pieces and LIT (its fire): no tilt, one stack, no fallen colliders; the tile of a fallen spot is empty of lighthouse pieces', () => {
    for (const s of SEEDS) {
      const l = getLighthouses(s)[0]!, fallen = lighthouseProps(l)
      expect(fallen.filter((p) => p.tilt).length).toBe(2)
      setLighthouseRepairs(s, [0])
      const ps = lighthouseProps(l)
      expect(ps.map((p) => p.model)).toEqual([...LIGHTHOUSE_PIECES, LIGHTHOUSE_FIRE]); expect(ps.every((p) => !p.tilt && p.x === l.x && p.z === l.z)).toBe(true) // (Pavel 2026-11-29: the rebuilt tower is lit: its fire on top)
      expect(l.lit).toBe(true); expect(getLighthouses(s).filter((o) => o !== l).every((o) => !o.lit)).toBe(true) // (the other stays dark)
      for (const p of ps.slice(2)) expect(p.circles).toBeUndefined()
      for (const at of l.fallen!) {
        const t = layoutTile(s, Math.floor(at.x / T()), Math.floor(at.z / T()), placeVillages(s))
        expect(t.props.some((p) => p.kind === 'lighthouse' && p.tilt), `seed ${s}`).toBe(false)
        expect(t.colliders.some((c) => fallenCircles(l).some((f) => Math.hypot(c.x - f.x, c.z - f.z) < 0.01 && c.r === f.r)), `seed ${s}`).toBe(false)
      }
      expect(lighthousePropsInTile(s, Math.floor(l.fallen![0]!.x / T()), Math.floor(l.fallen![0]!.z / T())).some((p) => p.tilt)).toBe(false)
    }
  })
  it('the crushed patch stays clear: underFallen still follows `broken`', () => {
    for (const s of SEEDS) {
      const l = getLighthouses(s)[0]!, c = fallenCircles(l)[0]!, p = { model: LIGHTHOUSE_PIECES[0]!, x: c.x, z: c.z, kind: 'palm' } as never
      const before = underFallen(s, p)
      setLighthouseRepairs(s, [0])
      expect(underFallen(s, p), `seed ${s}`).toBe(before)
    }
    const l = getLighthouses(1)[0]!, c = fallenCircles(l)[0]!
    setLighthouseRepairs(1, [0]); expect(underFallen(1, { x: c.x, z: c.z, model: LIGHTHOUSE_PIECES[2]!, kind: 'lighthouse' } as never)).toBe(true)
  })
  it('fallenPiecePose is exactly what brokenProps places; towerPiecePose is the standing stack', () => {
    for (const s of SEEDS) {
      const l = getLighthouses(s)[0]!, ps = lighthouseProps(l)
      for (let k = 0; k < 2; k++) {
        const f = fallenPiecePose(l, k)!, p = ps[STANDING + k]!
        expect(f).toMatchObject({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, tilt: p.tilt })
      }
      expect(fallenPiecePose(l, 2)).toBeUndefined()
      const [top, roof] = [towerPiecePose(l, 0)!, towerPiecePose(l, 1)!]
      setLighthouseRepairs(s, [0])
      const whole = lighthouseProps(l)
      expect(top).toMatchObject({ x: whole[STANDING]!.x, y: whole[STANDING]!.y, z: whole[STANDING]!.z, yaw: whole[STANDING]!.yaw, tilt: 0 }); expect(roof.y).toBeCloseTo(whole[STANDING + 1]!.y!, 9)
      expect(towerPiecePose(l, 2)).toBeUndefined(); expect(fallenPiecePose(l, 0)).toBeDefined()
      setLighthouseRepairs(s, [])
    }
  })
  it('lighthouseTileKeys covers every piece in both states', () => {
    for (const s of SEEDS) {
      const l = getLighthouses(s)[0]!, keys = new Set(lighthouseTileKeys(l)), key = (p: { x: number; z: number }) => `${Math.floor(p.x / T())},${Math.floor(p.z / T())}`
      for (const p of lighthouseProps(l)) expect(keys.has(key(p)), `seed ${s} fallen`).toBe(true)
      setLighthouseRepairs(s, [0])
      for (const p of lighthouseProps(l)) expect(keys.has(key(p)), `seed ${s} repaired`).toBe(true)
      setLighthouseRepairs(s, [])
    }
  })
  it('the stump height hides a point just above it only after the repair', () => {
    const s = 1, l = getLighthouses(s)[0]!
    const stump = l.baseY + LIGHTHOUSE_PIECES.slice(0, STANDING).reduce((a, m) => a + MODEL_FOOTPRINTS[m]!.size[1] * K.scale, 0)
    // an eye 200 m away on the sky-high side looks at a target on the far side of the tower, level with a point 1 m above the stump
    const eye = { x: l.x + 200, z: l.z }, to = { x: l.x - 200, y: stump + 1, z: l.z }
    const look = () => sightHidden(s, eye.x, to.y, eye.z, to, undefined, -1)
    const ground = (() => { for (let i = 1; i < 40; i++) { const x = eye.x + (to.x - eye.x) * i / 40; if (heightAtRest(s, x, l.z) + 0.5 > to.y) return true } return false })()
    if (ground) return // (terrain in the way on this line: not a clean test for the seed)
    expect(look()).toBe(false)
    setLighthouseRepairs(s, [0]); expect(look()).toBe(true)
  })
})

describe('Q769: placement never depends on the repair state', () => {
  afterEach(() => { setLighthouseRepairs(38, []) })
  it('the props as placed (the marina check) are the same before and after a repair (seed 38: a fallen-piece tile with nothing else on it)', () => {
    const list = getLighthouses(38), broken = list.find((l) => l.broken)!
    const keys = lighthouseTileKeys(broken), count = (): number[] => keys.map((k) => { const [x, z] = k.split(',').map(Number); return propsInTile(38, x!, z!, true).length })
    const before = count()
    expect(before.every((n) => n > 0)).toBe(true)
    setLighthouseRepairs(38, [broken.id])
    expect(isFallen(broken)).toBe(false)
    expect(count()).toEqual(before)
    expect(keys.some((k) => { const [x, z] = k.split(',').map(Number); return propsInTile(38, x!, z!).length === 0 })).toBe(true) // (the live props of a fallen spot's tile are gone)
  })
  it('a registry set before the placement is built is applied by the build (and costs no placement)', () => {
    resetLighthouseCache()
    expect(setLighthouseRepairs(38, [0])).toBe(false)
    const l = getLighthouses(38).find((x) => x.broken)!
    expect(l.repaired).toBe(l.id === 0)
  })
})

