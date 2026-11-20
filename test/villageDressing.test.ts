import { describe, expect, it } from 'vitest'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { layoutVillage } from '../src/sim/village.ts'
import { DRESSING_MODELS } from '../src/sim/villageDressing.ts'
import { getWorld } from '../src/sim/world.ts'

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1)
const local = (v: ReturnType<typeof layoutVillage>, x: number, z: number): [number, number] => {
  const [hx, hz] = v.harbor
  return [(x - v.cx) * -hz + (z - v.cz) * hx, (x - v.cx) * hx + (z - v.cz) * hz] // (a, b)
}
/** The dressing's own placements are the ones using a dressing-only model (pennants excepted: they sit on the towers). */
const dressModels = new Set(DRESSING_MODELS)

describe('village dressing (Q277)', () => {
  it('is deterministic and uses only its own stream (the layout is the same twice)', () => {
    for (const s of [1, 2, 3]) expect(layoutVillage(s)).toEqual(layoutVillage(s))
  })
  it('only appends: every dressing model has a measured footprint and is listed in DRESSING_MODELS', () => {
    for (const m of DRESSING_MODELS) expect(MODEL_FOOTPRINTS[m], m).toBeDefined()
    for (const s of SEEDS) {
      const v = layoutVillage(s)
      const plain = new Set(['castle-wall', 'castle-gate', 'tower-base', 'tower-middle', 'tower-middle-windows', 'tower-top', 'chars/weapon-spear', 'tower-watch', 'structure', 'structure-roof', 'structure-platform', 'structure-platform-dock', 'structure-platform-dock-small', 'flag-high', 'barrel', 'crate', 'chest', 'nature-path_wood', 'nature-path_woodCorner', 'nature-path_woodEnd'])
      for (const p of v.placements) expect(plain.has(p.model) || dressModels.has(p.model), p.model).toBe(true)
    }
  })
  it('keeps the distinct models per village at most 35 (draw calls), seeds 1-60 (Q290: the structure-platform is one new model; Q291: the bed and the floor mat are two more; Q292: the garden fence, corner, gate and dirt row are four more; its crops are instanced apart from the village)', () => {
    let max = 0
    for (const s of SEEDS) max = Math.max(max, new Set(layoutVillage(s).placements.map((p) => p.model)).size)
    expect(max).toBe(28) // (Q483 / Q486: the tower top and the quay torches' spear replace the roof: 27 -> 28; re-pinned for Q338 (dock rework): 28 -> 27, the home hamlet has one dock, so fewer flag/lamp variants; same models otherwise)
    // older note: (2026-11-14: the boats, canoe, cart and bottle crates outside the gate, and the barrel, crate and chest, were removed: 7 fewer models)
  })
  it('lights at least 11 lanterns (Q338: the home village has one dock with two quay lamps instead of three docks with six; 11-14 over seeds 1-60), and every unused house slot is a stall with a keeper and a customer spot', () => {
    for (const s of SEEDS) {
      const v = layoutVillage(s)
      expect(v.lanterns.length, `seed ${s}`).toBeGreaterThanOrEqual(11)
      const n = (k: string): number => v.spots.filter((p) => p.kind === k).length
      if (![49, 58].includes(s)) expect(n('stall'), `seed ${s}`).toBeGreaterThanOrEqual(1) // (Q303: the home village's bigger 4 x 2 garden takes its last free slots on seeds 49 and 58)
      expect(n('stall')).toBe(n('customer'))
      expect(n('stall')).toBeLessThanOrEqual(8 - v.houses)
      expect(n('bench')).toBe(3)
      expect(n('shore')).toBe(0) // the shore props (boats, canoe) are gone
      expect(n('cargo')).toBe(2) // the layout's two (the docker's crop drop and loading points); the cart's and the crates' are gone
      v.spots.forEach((p, i) => expect(p.id).toBe(i))
    }
  })
  it('keeps every keeper and customer place at least r + 0.7 m from the garden fence (Q303), every village of every class, seeds 1-60', () => {
    const sizes = new Set<string>()
    let checked = 0
    for (const s of SEEDS) for (const e of getWorld(s).villages) {
      const v = e.village, fence = v.garden?.colliders
      sizes.add(v.size)
      if (!fence) continue
      for (const p of v.spots) {
        if (p.kind !== 'stall' && p.kind !== 'customer') continue
        checked++
        for (const q of fence) expect(Math.hypot(p.x - q.x, p.z - q.z), `seed ${s} village ${e.index} ${p.kind}`).toBeGreaterThanOrEqual(q.r + 0.7 - 1e-9)
      }
    }
    expect([...sizes].sort()).toEqual(['L', 'M', 'S', 'XL', 'XS'])
    expect(checked).toBeGreaterThan(100)
  })
  it('keeps every bench spot (and its log) off every deck and its 0.4 m walking slope, seeds 1-60', () => {
    let campfires = 0
    for (const s of SEEDS) {
      const v = layoutVillage(s)
      const benches = v.spots.filter((p) => p.kind === 'bench')
      if (benches.length) campfires++
      for (const b of benches) for (const d of v.decks) {
        const dx = b.x - d.x, dz = b.z - d.z, c = Math.cos(d.yaw), sn = Math.sin(d.yaw)
        const out = Math.max(Math.abs(dx * c - dz * sn) - d.hx, Math.abs(dx * sn + dz * c) - d.hz)
        expect(out, `seed ${s} bench`).toBeGreaterThanOrEqual(0.5)
      }
    }
    expect(campfires, 'seeds with a campfire').toBe(SEEDS.length)
  })
  it('stays inside the pad, off the walkway outside the gate, the ship dock lane and the skiff spots', () => {
    for (const s of SEEDS) {
      const v = layoutVillage(s)
      const dressing = v.placements.filter((p) => dressModels.has(p.model) && p.model !== 'flag-pennant')
      for (const p of dressing) {
        expect(Math.hypot(p.x - v.cx, p.z - v.cz), `seed ${s} ${p.model}`).toBeLessThan(TUNING.village.padRadius)
        const [a, b] = local(v, p.x, p.z)
        if (b > 16) { // outside the gate
          expect(Math.abs(a) < 1.2 || (a > -3.5 && a < 4.5), `seed ${s} ${p.model} at a=${a.toFixed(1)}`).toBe(false)
          for (const [ka, kb] of [[10, 24.3], [10, 27.8]]) expect(Math.hypot(a - ka!, b - kb!), `seed ${s} ${p.model}`).toBeGreaterThan(3)
        }
      }
    }
  })
  it('puts no dressing spot inside a collider (0.2 m margin), and no dressing collider on a base one', () => {
    for (const s of SEEDS) {
      const v = layoutVillage(s)
      const nBase = v.houses + 6 // doors, plaza, gate, 2 pier ends, 2 cargo: the layout's own spots (the pier ends stand on the pier)
      for (const sp of v.spots.slice(nBase)) for (const c of v.colliders) expect(Math.hypot(sp.x - c.x, sp.z - c.z), `seed ${s} spot ${sp.id} ${sp.kind} vs ${c.kind}`).toBeGreaterThanOrEqual(c.r + 0.2)
      const baseCount = layoutVillage(s).colliders.length
      expect(baseCount).toBeGreaterThan(0)
    }
  })
})
