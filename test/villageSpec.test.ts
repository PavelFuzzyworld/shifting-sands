import { describe, expect, it } from 'vitest'
import { classCycle } from '../src/sim/villagePlacement.ts'
import { getWorld } from '../src/sim/world.ts'
import { CLASS_TABLE, edgeDistance, insideInset, LEGACY_SPEC, makeSpec, mapIconScale, miniIconGrow, polygonArea, type SizeClass } from '../src/sim/villageSpec.ts'

const HOME_AREA = 28 * 28
const AREA: Record<SizeClass, number> = { XS: 0.72, S: 1.0, M: 1.35, L: 1.65, XL: 2.0 }

const all: { size: SizeClass; shape: string; along: boolean; mirror: boolean; spec: ReturnType<typeof makeSpec> }[] = []
for (const size of ['XS', 'S', 'M', 'L', 'XL'] as const)
  for (const shape of CLASS_TABLE[size].shapes)
    for (const along of shape === 'rect' ? [false, true] : [false])
      for (const mirror of shape === 'ell' ? [false, true] : [false])
        for (const roll of [0, 0.5, 0.99]) all.push({ size, shape, along, mirror, spec: makeSpec(size, shape, { along, mirror, houseRoll: roll }) })

describe('LEGACY_SPEC (the home village)', () => {
  it('is today\'s 28 m square exactly', () => {
    expect(LEGACY_SPEC.legacy).toBe(true)
    expect(LEGACY_SPEC.poly).toEqual([[-14, -14], [14, -14], [14, 14], [-14, 14]])
    expect(LEGACY_SPEC.front).toBe(14)
    expect(LEGACY_SPEC.towers).toEqual([[0, 0]])
    expect(LEGACY_SPEC.plaza).toEqual([0, 4])
    expect(LEGACY_SPEC.walkEnd).toBe(0)
    expect(LEGACY_SPEC.slots).toEqual([[-8, -8], [8, -8], [-8, 8], [8, 8], [-8, 0], [8, 0], [0, -8], [-4.5, 5]])
    expect(LEGACY_SPEC.garden).toEqual({ cols: 4, rows: 2 }) // (Q303: was 3 x 2)
    expect(LEGACY_SPEC.padExtra).toBe(0)
    expect(LEGACY_SPEC.bounds).toEqual({ aMin: -20, aMax: 20, bMin: -16, bMax: 32 })
  })
  it('the generic rules give the legacy pad (0 extra) and bounds for the plain 28 m square', () => {
    const s = makeSpec('S', 'square', { along: false, mirror: false, houseRoll: 0 })
    expect(s.padExtra).toBe(0)
    expect(s.bounds).toEqual(LEGACY_SPEC.bounds)
    expect(s.front).toBe(14)
  })
})

describe('class x shape specs', () => {
  it('every polygon is closed, counter-clockwise, with the gate edge on top', () => {
    for (const { spec } of all) {
      const poly = spec.poly
      let signed = 0
      poly.forEach(([a, b], i) => { const [c, d] = poly[(i + 1) % poly.length]!; signed += a * d - c * b })
      expect(signed, `${spec.size} ${spec.shape}`).toBeGreaterThan(0) // counter-clockwise
      const top = poly.filter((p) => Math.abs(p[1] - spec.front) < 1e-9)
      expect(top.length, `${spec.size} ${spec.shape} gate edge`).toBe(2)
      const lo = Math.min(top[0]![0], top[1]![0]), hi = Math.max(top[0]![0], top[1]![0])
      expect(lo).toBeLessThanOrEqual(-6) // the gate (|a| < 3) with at least 3 m of wall either side
      expect(hi).toBeGreaterThanOrEqual(6)
      if (spec.shape === 'ell') expect(hi - lo).toBeGreaterThanOrEqual(36)
    }
  })
  it('the area is the class area of the plan (+-8 %), larger classes are larger', () => {
    for (const { spec } of all) expect(polygonArea(spec.poly) / HOME_AREA, `${spec.size} ${spec.shape}`).toBeCloseTo(AREA[spec.size], 0)
    for (const { spec } of all) expect(Math.abs(polygonArea(spec.poly) / HOME_AREA / AREA[spec.size] - 1), `${spec.size} ${spec.shape}`).toBeLessThan(0.08)
  })
  it('has room: slots for the houses and 2 more for the market, and a reserved garden site from M up; every slot well inside the walls and clear of towers and plaza', () => {
    for (const { spec } of all) {
      const tag = `${spec.size} ${spec.shape}`
      expect(spec.slots.length, tag).toBeGreaterThanOrEqual(spec.houses + 2)
      expect(spec.houses, tag).toBeGreaterThanOrEqual(Math.min(4, CLASS_TABLE[spec.size].minHouses))
      expect(spec.houses, tag).toBeLessThanOrEqual(CLASS_TABLE[spec.size].maxHouses)
      if (spec.size !== 'S' && spec.size !== 'XS') { expect(spec.gardenAt, tag).toBeDefined(); expect(insideInset(spec.poly, spec.gardenAt![0], spec.gardenAt![1], 5.3), `${tag} garden site`).toBe(true) }
      for (const [a, b] of spec.slots) {
        expect(insideInset(spec.poly, a, b, 5.3), `${tag} slot ${a},${b}`).toBe(true)
        for (const [ta, tb] of spec.towers) expect(Math.hypot(a - ta, b - tb), `${tag} slot ${a},${b} tower`).toBeGreaterThanOrEqual(5.5)
        expect(Math.hypot(a - spec.plaza[0], b - spec.plaza[1]), `${tag} slot ${a},${b} plaza`).toBeGreaterThanOrEqual(4.5)
        expect(Math.abs(a), `${tag} slot ${a},${b} walkway`).toBeGreaterThanOrEqual(3)
      }
    }
  })
  it('the inner towers and the plaza are inside, towers by their rules', () => {
    for (const { spec } of all) {
      for (const [a, b] of [...spec.towers, spec.plaza]) expect(insideInset(spec.poly, a, b, 4), `${spec.size} ${spec.shape}`).toBe(true)
      const two = spec.size === 'XL' || (spec.size === 'L' && (spec.shape === 'rect' || spec.shape === 'ell'))
      expect(spec.towers.length, `${spec.size} ${spec.shape}`).toBe(two ? 2 : 1)
    }
  })
  it('the pad covers the berth (front + 22) and the corner towers (+ 8); the path grid covers the walls', () => {
    for (const { spec } of all) {
      const pad = 36 + spec.padExtra
      expect(pad, `${spec.size} ${spec.shape}`).toBeGreaterThanOrEqual(spec.front + 22)
      for (const [a, b] of spec.poly) expect(Math.hypot(a, b) + 8, `${spec.size} ${spec.shape}`).toBeLessThanOrEqual(pad)
      for (const [a, b] of spec.poly) {
        expect(a).toBeGreaterThan(spec.bounds.aMin + 5.9); expect(a).toBeLessThan(spec.bounds.aMax - 5.9)
        expect(b).toBeGreaterThan(spec.bounds.bMin + 1.9); expect(b).toBeLessThan(spec.bounds.bMax)
      }
    }
  })
  it('wall edges: right-angle shapes have even-metre edges (pieces on the 2 m pitch), hexagons and octagons edges <= 2 m x n', () => {
    for (const { spec } of all) {
      spec.poly.forEach(([a, b], i) => {
        const [c, d] = spec.poly[(i + 1) % spec.poly.length]!, len = Math.hypot(c - a, d - b)
        if (spec.shape === 'hex' || spec.shape === 'oct') expect(len).toBeGreaterThan(10)
        else expect(len % 2, `${spec.size} ${spec.shape}`).toBeCloseTo(0, 9)
      })
    }
  })
  it('is deterministic, and the draws only change what they are for', () => {
    const a = makeSpec('XL', 'ell', { along: false, mirror: true, houseRoll: 0.3 }), b = makeSpec('XL', 'ell', { along: false, mirror: true, houseRoll: 0.3 })
    expect(a).toEqual(b)
    const l = makeSpec('XL', 'ell', { along: false, mirror: false, houseRoll: 0.3 })
    expect(l.poly.map(([x, y]) => [-x, y]).sort().toString()).toBe(a.poly.map(([x, y]) => [x, y]).sort().toString()) // the mirrored L is the L reflected across b
    expect(edgeDistance(a.poly, 0, 0)).toBeGreaterThan(5)
  })
})

describe('map icons by class (Q300 slice 4)', () => {
  it('grow with the size class: map x1 / 1.15 / 1.3 / 1.5, minimap +0 / 1 / 2 / 3 px; an unknown size is a hamlet', () => {
    expect(['XS', 'S', 'M', 'L', 'XL'].map((c) => mapIconScale(c as SizeClass))).toEqual([0.85, 1, 1.15, 1.3, 1.5])
    expect(['XS', 'S', 'M', 'L', 'XL'].map((c) => miniIconGrow(c as SizeClass))).toEqual([0, 0, 1, 2, 3])
    expect(mapIconScale(undefined)).toBe(1)
    expect(miniIconGrow(undefined)).toBe(0)
  })
})

describe('classCycle (Q303: one village of each size before any repeat)', () => {
  it('four others are XS, M, L and XL once each (the home is the S), in a seeded order; deterministic per seed; the order varies across seeds', () => {
    const orders = new Set<string>()
    for (let seed = 1; seed <= 60; seed++) {
      const c = classCycle(seed, 4)
      expect([...c].sort()).toEqual(['L', 'M', 'XL', 'XS'])
      expect(classCycle(seed, 4)).toEqual(c)
      orders.add(c.join())
    }
    expect(orders.size).toBeGreaterThan(5)
  })
  it('more than four: the extra ones are the next round (every class once per round of five); fewer: a prefix', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const c = classCycle(seed, 9)
      expect(c).toHaveLength(9)
      expect([...c.slice(4)].sort()).toEqual(['L', 'M', 'S', 'XL', 'XS'])
      expect(classCycle(seed, 2)).toEqual(c.slice(0, 2))
    }
  })
  it('the world: the home village is an M (Q821; it was the S) and five villages show XS, M, L and XL (a class may step down beside the badlands, so the count is checked over many seeds)', () => {
    let five = 0, all = 0
    for (let seed = 1; seed <= 30; seed++) {
      const vs = getWorld(seed).villages
      expect(vs[0]!.village.size, `seed ${seed}`).toBe('M')
      if (vs.length !== 5) continue
      five++
      if (['XS', 'M', 'L', 'XL'].every((c) => vs.some((e) => e.village.size === c))) all++
    }
    expect(five).toBeGreaterThan(0)
    expect(all, 'five-village worlds with every size').toBeGreaterThan(0)
  })
})
