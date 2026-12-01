// Village condition (Q301 structure, built with Q300): 'ultimate' is the identity, the lower tiers remove exactly what their preset says, nothing points at a removed part, and the village still works.
import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/sim/tuning.ts'
import { DOCK_SLOTS, layoutSeed, layoutVillage, type Village } from '../src/sim/village.ts'
import { DOCK_LANE } from '../src/sim/villageSpec.ts'
import { QUAY_W } from '../src/sim/village.ts'
import { homeSpec } from '../src/sim/villagePlacement.ts'
import { applyCondition, batter, conditionFor, DAMAGE_GROUPS, healedShare, isUltimate, peopleOf, TIERS, villageTierFor, type VillageTier } from '../src/sim/villageCondition.ts'
import { pathBetween } from '../src/sim/villagePaths.ts'
import { CLASS_TABLE, makeSpec, type SizeClass } from '../src/sim/villageSpec.ts'
import { sceneByName, SCENES, sceneWorld } from '../src/sim/testScenes.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { buildWorld, getWorld, setDockLevels } from '../src/sim/world.ts'
import { dockFrame } from '../src/sim/autodock.ts'

const HARBOR: readonly [number, number] = [0, 1]
const loc = (v: Village, x: number, z: number): [number, number] => [-(x - v.cx), z - v.cz] // harbor [0, 1]: a = -x, b = z
const villages: { tag: string; v: Village }[] = []
for (const size of ['XS', 'S', 'M', 'L', 'XL'] as const) for (const shape of CLASS_TABLE[size].shapes) villages.push({ tag: `${size} ${shape}`, v: layoutVillage(layoutSeed(3, 1), 0, 0, HARBOR, DOCK_SLOTS, makeSpec(size as SizeClass, shape, { along: false, mirror: false, houseRoll: 0.5 })) })
villages.push({ tag: 'home', v: layoutVillage(3) })
const big = villages.find((x) => x.tag === 'XL oct')!.v

describe('applyCondition: ultimate', () => {
  it('is the identity (the very same object) for the home village, seeds 1-8, and every class and shape', () => {
    for (let s = 1; s <= 8; s++) { const v = layoutVillage(s); expect(applyCondition(v, conditionFor('ultimate', v))).toBe(v) }
    for (const { tag, v } of villages) { const c = conditionFor('ultimate', v); expect(isUltimate(c, v), tag).toBe(true); expect(applyCondition(v, c), tag).toBe(v) }
  })
  it('nothing in the game picks another tier yet', () => { for (let i = 0; i < 6; i++) expect(villageTierFor(1, i)).toBe('ultimate') })
})

describe('applyCondition: the lower tiers', () => {
  it('the presets scale with the village and get richer tier by tier', () => {
    for (const { tag, v } of villages) {
      const cs = TIERS.map((t) => conditionFor(t, v))
      for (let i = 1; i < cs.length; i++) {
        const a = cs[i - 1]!, b = cs[i]!
        expect(b.docks, tag).toBeGreaterThanOrEqual(a.docks); expect(b.breaches, tag).toBeLessThanOrEqual(a.breaches); expect(b.innerTowers, tag).toBeGreaterThanOrEqual(a.innerTowers)
        expect(b.housesRoofed, tag).toBeGreaterThanOrEqual(a.housesRoofed); expect(b.gardenCells, tag).toBeGreaterThanOrEqual(a.gardenCells); expect(b.stalls, tag).toBeGreaterThanOrEqual(a.stalls); expect(b.peopleShare, tag).toBeGreaterThanOrEqual(a.peopleShare)
      }
      expect(cs[0]!.docks).toBe(0); expect(cs[3]!.docks).toBe(v.dockMax) // (Q338: the ultimate village has every dock its size class allows)
    }
  })

  it('counts match the preset: docks, roofs, beds, garden cells, stalls, people, lights; spots renumbered; nothing points at a removed part', () => {
    for (const { tag, v } of villages) for (const tier of ['ruined', 'degraded', 'restored'] as VillageTier[]) {
      const c = conditionFor(tier, v), w = applyCondition(v, c), t = `${tag} ${tier}`
      expect(w, t).not.toBe(v)
      expect(w.dockLevel, t).toBe(c.docks); expect(w.docks.length, t).toBe(c.docks)
      // Q338: a dock is 5 pier tiles + 5 quay tiles (+ 2 from its gate, 2026-11-20); a removed one leaves nothing (no partly built look: that is for sites never built), a kept one is whole.
      expect(w.placements.filter((p) => p.model === 'structure-platform-dock').length, `${t} dock tiles`).toBe(12 * c.docks) // (2 from the gate, 5 pier, 5 quay)
      expect(w.placements.filter((p) => /^nature-log/.test(p.model)).length, `${t} no site logs`).toBe(v.placements.filter((p) => /^nature-log/.test(p.model)).length)
      expect(w.sites.filter((q) => q.built).length, `${t} built sites`).toBe(c.docks)
      expect(w.placements.filter((p) => p.model === 'structure-roof').length, t).toBe(c.housesRoofed)
      expect(w.beds.filter((b) => b.house >= 0).every((b) => b.house < c.housesRoofed), t).toBe(true)
      expect(w.garden ? w.garden.cells.length : 0, t).toBe(v.garden ? c.gardenCells : 0)
      expect(w.spots.filter((s) => s.kind === 'plot').length, t).toBe(c.gardenCells)
      expect(w.spots.filter((s) => s.kind === 'stall').length, t).toBe(c.stalls)
      expect(w.spots.filter((s) => s.kind === 'customer').length, t).toBe(c.stalls)
      expect(w.placements.filter((p) => p.model === 'nature-tent_detailedOpen').length, t).toBe(c.stalls)
      expect(w.lanterns.length > 0, t).toBe(c.lights)
      expect(w.placements.some((p) => p.model === 'flag-pennant'), t).toBe(c.cornerRoofs)
      expect(w.people, t).toBe(peopleOf(v, c)); expect(w.people!).toBeGreaterThanOrEqual(2)
      expect(w.people!, t).toBe(Math.max(2, Math.round(c.peopleShare * (v.houses * TUNING.villagers.perHouse + TUNING.villagers.extra))))
      w.spots.forEach((s, i) => expect(s.id, t).toBe(i))
      w.beds.forEach((b, i) => { expect(b.id, t).toBe(i); if (b.spot !== undefined) expect(w.spots[b.spot]!.kind, t).toBe('mat') })
      w.garden?.cells.forEach((cell) => expect(w.spots[cell.spot]!.kind, t).toBe('plot'))
      expect(villagersOf(3, 1, w).length, `${t} people`).toBe(w.people)
    }
  })

  it('inner towers beyond the standing ones are stumps (base and one middle piece, no lantern); corner towers lose their roofs', () => {
    const w = applyCondition(big, conditionFor('ruined', big))
    for (const [a, b] of big.spec.towers) {
      const here = w.placements.filter((p) => p.model.startsWith('tower-') && Math.hypot(loc(w, p.x, p.z)[0] - a, loc(w, p.x, p.z)[1] - b) < 0.01).map((p) => p.model)
      expect(here).toEqual(['tower-base', 'tower-middle'])
    }
    expect(w.placements.filter((p) => p.model === 'tower-top' || p.model === 'tower-roof').length).toBe(0) // (Q483: the top goes, with its firepit, fire and guard post, and the highest middle piece)
    expect(w.placements.filter((p) => p.model === 'nature-campfire_stones' && big.spec.corners.concat(big.spec.towers).some(([a, b]) => Math.hypot(loc(w, p.x, p.z)[0] - a, loc(w, p.x, p.z)[1] - b) < 0.01)).length).toBe(0)
    expect(w.guards.length).toBe(0)
    for (const [a, b] of big.spec.corners) expect(w.placements.filter((p) => p.model.startsWith('tower-') && Math.hypot(loc(w, p.x, p.z)[0] - a, loc(w, p.x, p.z)[1] - b) < 0.01).length).toBe(3) // (base and two middles)
    const full = applyCondition(big, conditionFor('restored', big))
    expect(full.placements.filter((p) => p.model === 'tower-watch').length).toBe(big.spec.towers.length)
    expect(full.placements.filter((p) => p.model === 'tower-top').length).toBe(big.spec.corners.length)
    expect(full.guards.length).toBe(big.spec.corners.length)
  })

  it('Q486: a degraded or restored village keeps every gate\'s wall torches (a ruined one is dark) (a side gate\'s stand 2.6 m from its pier line, but belong to the gate, not the dock); the quay spears and their fires go with the broken docks, a stall\'s with the stall', () => {
    for (const { tag, v } of villages) for (const tier of ['ruined', 'degraded', 'restored'] as const) {
      const w = applyCondition(v, conditionFor(tier, v)), t = `${tag} ${tier}`
      expect(w.lanterns.filter((l) => l.stick).length, t).toBe(tier === 'ruined' ? 0 : v.lanterns.filter((l) => l.stick).length) // (a ruined village has no lights at all: `lights: false`)
      const docks = Math.min(conditionFor(tier, v).docks, v.docks.length)
      expect(w.placements.filter((p) => p.model === 'chars/weapon-spear' && p.dock !== undefined).length, t).toBe(2 * docks)
      for (const l of w.lanterns.filter((q) => !q.stick && q.y > 0)) expect(w.placements.some((p) => (p.model === 'chars/weapon-spear' || p.model === 'nature-campfire_stones') && Math.hypot(p.x - l.x, p.z - l.z) < 0.5), `${t}: a fire with no holder`).toBe(true)
    }
  })

  it('a breach takes out at least two adjacent wall pieces and puts rubble in the gap: the ship is stopped, a person walks through', () => {
    for (const { tag, v } of villages) {
      const c = conditionFor('ruined', v), w = applyCondition(v, c)
      const wallsBefore = v.colliders.filter((k) => k.kind === 'wall').length, wallsAfter = w.colliders.filter((k) => k.kind === 'wall').length
      expect(wallsBefore - wallsAfter, tag).toBeGreaterThanOrEqual(2 * c.breaches)
      expect(v.placements.filter((p) => p.model === 'castle-wall').length - w.placements.filter((p) => p.model === 'castle-wall').length, tag).toBe(wallsBefore - wallsAfter)
      const rocks = w.colliders.filter((k) => k.kind === 'rock')
      expect(rocks.length, tag).toBe(2 * c.breaches)
      for (const k of rocks) expect(k.r).toBeGreaterThanOrEqual(1.0)
      // each pair: the hull (4.8 m wide) does not fit between the two, a walker (0.35 m clearance) does
      for (let i = 0; i < rocks.length; i += 2) {
        const gap = Math.hypot(rocks[i]!.x - rocks[i + 1]!.x, rocks[i]!.z - rocks[i + 1]!.z) - rocks[i]!.r - rocks[i + 1]!.r
        expect(gap, tag).toBeLessThan(2 * TUNING.collision.hullRadius)
        expect(gap, tag).toBeGreaterThan(2 * TUNING.villagers.clearance)
      }
      expect(w.placements.filter((p) => p.model.startsWith('nature-rock_large') || p.model === 'nature-stone_largeB').length, tag).toBe(3 * c.breaches)
    }
  })

  it('a breach never lands in a side dock\'s gate (review 2026-11-20): its rubble stays clear of the 4 m opening', () => {
    for (const { tag, v } of villages) for (const tier of ['ruined', 'degraded'] as VillageTier[]) {
      const w = applyCondition(v, conditionFor(tier, v))
      for (const st of v.sites.filter((q) => q.slot > 0)) for (const k of w.colliders.filter((c) => c.kind === 'rock')) expect(Math.hypot(k.x - st.root.x, k.z - st.root.z) - k.r, `${tag} ${tier} slot ${st.slot}`).toBeGreaterThan(2)
    }
  })
  it('a ruined village still works: every remaining spot is reachable from the gate by a real path, docks 0 leaves no pier, no dock collider and no berth in `docks`', () => {
    for (const { tag, v } of villages) {
      const w = applyCondition(v, conditionFor('ruined', v)), gate = w.spots.find((s) => s.kind === 'gate')!
      expect(w.docks, tag).toEqual([]); expect(w.colliders.filter((k) => k.kind === 'dock').length, tag).toBe(0)
      expect(w.dock, tag).toEqual(v.dock) // slot 0's moor point stays defined
      for (const t of w.spots) {
        const p = pathBetween(w, gate, t)
        expect(p.length, `${tag} gate -> ${t.kind}`).toBeLessThan(Math.hypot(gate.x - t.x, gate.z - t.z) * 3 + 20)
      }
    }
  })
})

describe('the village-condition scene', () => {
  it('exists, is reachable in the scene list (pad: the pause menu cycles SCENES), and has the four tiers side by side', () => {
    expect(SCENES.map((s) => s.name)).toContain('village-condition')
    const sc = sceneByName('village-condition')!, w = sceneWorld(sc)!
    expect(w.villages.length).toBe(4)
    expect(w.villages.map((x) => x.village.dockLevel)).toEqual(TIERS.map((t) => conditionFor(t, w.villages[3]!.village).docks))
    expect(w.villages[3]!.village.people).toBeUndefined() // ultimate: the full village
    expect(w.villages[0]!.village.people!).toBeLessThan(w.villages[2]!.village.people!)
  })
})

describe('batter: the home village after the storm (Q773)', () => {
  const home = (s: number): Village => layoutVillage(s)
  it('is deterministic per seed and leaves the village working: the same docks, spots and people, no collider near the dock lane', () => {
    for (let s = 1; s <= 8; s++) {
      const v = home(s), a = batter(v, s), b = batter(v, s)
      expect(JSON.stringify(a.placements)).toBe(JSON.stringify(b.placements))
      expect(a.docks.length).toBe(v.docks.length); expect(a.spots.length).toBe(v.spots.length); expect(a.people).toBe(v.people)
      expect(a.placements.length).toBeGreaterThan(v.placements.length + 10)
      const f = dockFrame(a, 0, 0)!, [ox, oz] = f.out
      // the lane out of the dock: 60 m along the way the ship faces, 8 m either side: nothing new and solid in it
      const added = a.colliders.filter((k) => !v.colliders.includes(k))
      for (const k of added) for (let d = 0; d <= 60; d += 4) expect(Math.hypot(k.x - (f.moor.x + ox * d), k.z - (f.moor.z + oz * d)), `seed ${s}`).toBeGreaterThan(8 + k.r)
    }
  })
  it('adds a fallen tower top, a broken pier tile, a stranded boat and debris; removes one corner top', () => {
    const v = home(1), a = batter(v, 1), models = (x: Village): string[] => x.placements.map((p) => p.model)
    expect(a.placements.filter((p) => p.model === 'tower-top').length).toBe(v.placements.filter((p) => p.model === 'tower-top').length) // one lies on its side instead of standing
    expect(a.placements.some((p) => p.model === 'tower-top' && p.tilt !== undefined)).toBe(true)
    expect(models(a)).toContain('boat-row-small'); expect(models(a)).toContain('barrel'); expect(models(a)).toContain('mast')
    expect(a.placements.filter((p) => p.model === 'structure-platform-dock' && p.tilt !== undefined)).toHaveLength(1)
    expect(a.lanterns.length).toBeLessThan(v.lanterns.length)
  })
  it('only the game\'s own start has it: village 0 built from the dock progression, never the perfect world or the others', () => {
    const perfect = JSON.stringify(buildWorld(1).villages[0]!.village.placements)
    setDockLevels((vi) => (vi === 0 ? 1 : 0), 'q773-test')
    try {
      const real = buildWorld(1)
      expect(JSON.stringify(real.villages[0]!.village.placements)).not.toBe(perfect)
      expect(real.villages[0]!.village.placements.some((p) => p.model === 'boat-row-small')).toBe(true)
      expect(real.villages[1]!.village.placements.some((p) => p.model === 'boat-row-small')).toBe(false)
    } finally { setDockLevels(undefined) }
    expect(JSON.stringify(getWorld(1).villages[0]!.village.placements)).toBe(perfect)
  })
  it('on the world\'s real village 0 (every seed 1-8, built from the dock progression): the lane out of the dock is clear of new solids and the dock still works', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const perfect = buildWorld(seed).villages[0]!.village
      setDockLevels((vi) => (vi === 0 ? 1 : 0), `q773-real-${seed}`)
      try {
        const w = buildWorld(seed).villages[0]!.village, f = dockFrame(w, 0, 0)!, [ox, oz] = f.out
        expect(f, `seed ${seed}`).toBeDefined()
        const base = layoutVillage(layoutSeed(seed, 0), w.cx, w.cz, w.harbor, 1, w.spec)
        const had = new Set(base.colliders.map((k) => `${k.x.toFixed(3)},${k.z.toFixed(3)},${k.r}`)), added = w.colliders.filter((k) => !had.has(`${k.x.toFixed(3)},${k.z.toFixed(3)},${k.r}`)) // (compared by value: each build lays the village out afresh)
        for (const k of added) for (let d = -10; d <= 70; d += 3) expect(Math.hypot(k.x - (f.moor.x + ox * d), k.z - (f.moor.z + oz * d)), `seed ${seed} collider`).toBeGreaterThan(8 + k.r)
        for (const p of w.placements.filter((q) => !base.placements.some((b) => b.model === q.model && b.x === q.x && b.z === q.z))) if (['barrel', 'crate', 'boat-row-small', 'mast'].includes(p.model)) {
          for (let d = 0; d <= 70; d += 3) expect(Math.hypot(p.x - (f.moor.x + ox * d), p.z - (f.moor.z + oz * d)), `seed ${seed} ${p.model} in the lane`).toBeGreaterThan(8)
        }
        expect(w.docks.length).toBe(base.docks.length); expect(w.spots.length).toBe(base.spots.length)
      } finally { setDockLevels(undefined) }
      expect(buildWorld(seed).villages[0]!.village.placements.length).toBe(perfect.placements.length)
    }
  })
  it('the damage clears as the home\'s docks are rebuilt (Q821): all of it at the first dock, none at every dock, the tower standing again; a share in between; pieces never move', () => {
    const spec = homeSpec(1), mk = (level: number): Village => layoutVillage(layoutSeed(1, 0), 0, 300, HARBOR, level, spec)
    const m1 = mk(1), m2 = mk(2)
    expect(spec.size).toBe('M'); expect(m1.dockMax).toBe(2)
    expect(healedShare(m1)).toBe(0); expect(healedShare(m2)).toBe(1)
    const full = batter(m1, 1), none = batter(m2, 1)
    expect(none).toBe(m2) // nothing left to clear: the village untouched, the tower stands
    expect(full.placements.length).toBeGreaterThan(m1.placements.length + 10)
    expect(full.placements.filter((p) => p.tilt !== undefined && p.model === 'tower-top')).toHaveLength(1)
    // a three-dock village heals in steps: the damage only ever loses pieces, and the pieces that stay are where they were
    const big = (level: number): Village => layoutVillage(layoutSeed(1, 0), 0, 300, HARBOR, level, makeSpec('XL', 'oct', { along: false, mirror: false, houseRoll: 0.5 }))
    const a1 = batter(big(1), 1), a2 = batter(big(2), 1), a3 = batter(big(3), 1)
    const key = (p: { model: string; x: number; z: number }): string => `${p.model}|${p.x.toFixed(3)}|${p.z.toFixed(3)}`
    const extra = (v: Village, base: Village): Set<string> => new Set(v.placements.map(key).filter((k) => !base.placements.some((p) => key(p) === k)))
    const e1 = extra(a1, big(1)), e2 = extra(a2, big(2))
    expect(e1.size).toBeGreaterThan(e2.size); expect(e2.size).toBeGreaterThan(0)
    for (const k of e2) expect(e1.has(k), `${k} stays where it was`).toBe(true)
    expect(a3).toEqual(big(3))
    expect(healedShare({ dockLevel: 1, dockMax: 1 })).toBe(0) // (a one-dock village never heals)
    expect(DAMAGE_GROUPS[DAMAGE_GROUPS.length - 1]).toBe('tower') // (the tower is the last to stand again)
  })
  it('the debris keeps off EVERY dock site\'s lane (built or not): a 3-dock village built at one dock stays clean; the site-derived moor is the real moor of a built dock', () => {
    const xl = (level: number): Village => layoutVillage(layoutSeed(1, 0), 0, 300, HARBOR, level, makeSpec('XL', 'oct', { along: false, mirror: false, houseRoll: 0.5 }))
    const built = xl(3), laneOf = (st: NonNullable<Village['sites']>[number]): { x: number; z: number; ox: number; oz: number } => ({ x: st.quay.x + st.out[0] * (DOCK_LANE - QUAY_W), z: st.quay.z + st.out[1] * (DOCK_LANE - QUAY_W), ox: st.along[0], oz: st.along[1] })
    for (const d of built.docks) { const l = laneOf(built.sites![d.slot]!); expect(Math.hypot(l.x - d.x, l.z - d.z), `slot ${d.slot}: the formula's moor`).toBeLessThan(0.7) }
    const one = xl(1), a = batter(one, 1), isNew = (p: { model: string; x: number; z: number }): boolean => !one.placements.some((q) => q.model === p.model && q.x === p.x && q.z === p.z)
    const debris = a.placements.filter((p) => isNew(p) && p.model !== 'tower-top')
    expect(debris.length).toBeGreaterThan(10)
    for (const st of one.sites!) { const l = laneOf(st); for (const p of debris) { const t = Math.max(-75, Math.min(75, (p.x - l.x) * l.ox + (p.z - l.z) * l.oz)); expect(Math.hypot(p.x - (l.x + l.ox * t), p.z - (l.z + l.oz * t)), `slot ${st.slot}: ${p.model} in its lane`).toBeGreaterThanOrEqual(11 - 1e-9) } }
  })
  it('setDockLevels with the home at its second dock gives no debris and the tower standing (Q821)', () => {
    setDockLevels((vi) => (vi === 0 ? 2 : 0), 'q821-home-2')
    try {
      const w = buildWorld(1).villages[0]!.village, base = layoutVillage(layoutSeed(1, 0), w.cx, w.cz, w.harbor, 2, w.spec)
      expect(w.dockLevel).toBe(2); expect(w.placements.length).toBe(base.placements.length)
      expect(w.placements.some((p) => p.tilt !== undefined)).toBe(false)
      expect(w.placements.some((p) => p.model === 'boat-row-small' || p.model === 'mast')).toBe(false)
    } finally { setDockLevels(undefined) }
  })
})
