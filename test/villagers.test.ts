// Villagers (Q274 slice 2, Q293): the roster of each village, its standing places and the ground height. What the people DO is in agents.test.ts (they are simulated agents since Q293).
import { describe, expect, it } from 'vitest'
import { CIVILIANS, WORKER } from '../src/sim/crew.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { layoutVillage } from '../src/sim/village.ts'
import { inShipLane, walkBlockers } from '../src/sim/villagePaths.ts'
import { groundAt, ofKind, poolOf, standsOf, villagersOf } from '../src/sim/villagers.ts'

describe('villagers: the roster', () => {
  it('has houses * perHouse + extra people with unique keys, valid homes and models', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), people = villagersOf(seed, 0, v)
      expect(people.length).toBe(v.houses * TUNING.villagers.perHouse + TUNING.villagers.extra)
      expect(new Set(people.map(p => p.key)).size).toBe(people.length)
      for (const p of people) {
        expect(v.spots[p.home]!.kind).toBe('door')
        expect(p.role === 'docker' ? p.model === WORKER : CIVILIANS.includes(p.model)).toBe(true)
        expect(p.role === 'keeper' ? v.spots[p.stall]!.kind === 'stall' : p.stall === -1).toBe(true)
      }
      expect(people.filter(p => p.role === 'docker').length).toBe(1)
      expect(people.filter(p => p.role === 'fisher').length).toBe(1)
    }
  })
  it('is deterministic: the same people from a fresh layout', () => {
    expect(villagersOf(4, 1, layoutVillage(4))).toEqual(villagersOf(4, 1, layoutVillage(4)))
  })
})

describe('villagers: standing places and the ground', () => {
  it('every standing place is clear of the solid circles and the ship lane, ids are unique, and a bench has at most three seats raised on its log', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), blockers = walkBlockers(v), ids = new Set<number>()
      for (const sp of v.spots) {
        const st = standsOf(v, sp)
        expect(st.length).toBeGreaterThan(0)
        if (sp.kind === 'bench') expect(st.length).toBeLessThanOrEqual(3)
        for (const s of st) {
          expect(ids.has(s.id), `seed ${seed} duplicate stand id ${s.id}`).toBe(false)
          ids.add(s.id)
          if (sp.kind === 'bench') expect(s.y - groundAt(v, s.x, s.z)).toBeGreaterThan(0.4)
        }
      }
      for (const kind of ['plaza', 'cargo', 'pierEnd', 'gate', 'customer'] as const) for (const s of poolOf(v, kind)) {
        expect(inShipLane(v, s.x, s.z)).toBe(false)
        for (const c of blockers) expect(Math.hypot(s.x - c.x, s.z - c.z)).toBeGreaterThanOrEqual(c.r + 0.2 - 1e-6)
      }
      expect(ofKind(v, 'door').length).toBe(v.houses)
    }
  })
  it('the ground is the floor, rises to the pier top over the pier, and never goes below the floor', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), pad = v.spots.find(s => s.kind === 'plaza')!.y + 0.02, end = v.spots.find(s => s.kind === 'pierEnd')!
      expect(groundAt(v, v.spots.find(s => s.kind === 'plaza')!.x, v.spots.find(s => s.kind === 'plaza')!.z)).toBeCloseTo(pad, 6)
      expect(groundAt(v, end.x, end.z)).toBeCloseTo(end.y, 6)
      expect(end.y).toBeGreaterThan(pad + 0.1)
      for (let i = 0; i < 200; i++) expect(groundAt(v, v.cx + Math.sin(i) * 15, v.cz + Math.cos(i * 1.7) * 15)).toBeGreaterThanOrEqual(pad - 1e-9)
    }
  })
})
