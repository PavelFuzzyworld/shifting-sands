import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ANIMAL_STAMP_CAP, TRAIL_CHUNK, TRAIL_RES, advanceTrails, ageChunk, erodeTrails, newTrails, paintAnimalTrails, paintTrails, stampSegment, trailAt, trailBytes, trailErosion, trailSpotOk } from '../src/sim/sandTrails.ts'
import { TUNING } from '../src/sim/tuning.ts'

const F = TUNING.fx
let saved: { c: number; l: number; w: number; s: number; r: number }
beforeEach(() => { saved = { c: F.trailChunks, l: F.shipTrailLife, w: F.animalTrailWidth, s: F.animalTrailStrength, r: F.animalTrailRange } })
afterEach(() => { F.trailChunks = saved.c; F.shipTrailLife = saved.l; F.animalTrailWidth = saved.w; F.animalTrailStrength = saved.s; F.animalTrailRange = saved.r })

describe('sand trails', () => {
  it('a full stamp is ~1 on the centre line, ~0 at the half width, 0 beyond', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    expect(trailAt(t, 25, 10.2)).toBeGreaterThan(0.95)
    expect(trailAt(t, 25, 11.9)).toBeLessThan(0.5)
    expect(trailAt(t, 25, 12.5)).toBe(0)
  })
  it('is antialiased: the edge steps fall off smoothly, and a thin furrow is still a continuous line', () => {
    const t = newTrails()
    stampSegment(t, 10, 10.1, 40, 10.1, 1, 1) // off the pixel grid on purpose
    let faint = 0, strong = 0 // the edge pixels hold the in-between values, not just 0 and full
    for (const v of t.chunks.get('0,0')!.v) { if (v > 0 && v < 60) faint++; if (v > 200) strong++ }
    expect(faint).toBeGreaterThan(40)
    expect(strong).toBeGreaterThan(40)
    const thin = newTrails()
    stampSegment(thin, 10, 10.1, 40, 10.1, 0.05, 1) // far narrower than a pixel: widened to one pixel each side
    let gaps = 0
    for (let x = 12; x < 38; x += 0.2) if (trailAt(thin, x, 10.1) <= 0) gaps++
    expect(gaps).toBe(0)
  })
  it('fades linearly over shipTrailLife and the chunk is dropped', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    const full = trailAt(t, 25, 10.2)
    advanceTrails(t, F.shipTrailLife / 2)
    expect(trailAt(t, 25, 10.2)).toBeCloseTo(full / 2, 1)
    advanceTrails(t, F.shipTrailLife / 2 + 1)
    expect(trailAt(t, 25, 10.2)).toBe(0)
    ageChunk(t, t.chunks.get('0,0')!)
    expect(t.chunks.size).toBe(0)
  })
  it('a slow vessel lays a shallower furrow, a very slow one none', () => {
    const t = newTrails(), u = newTrails()
    paintTrails(t, [{ x: 10, z: 10, vx: 9, vz: 0 }], 1 / 60)
    paintTrails(t, [{ x: 11, z: 10, vx: 9, vz: 0 }], 1 / 60)
    paintTrails(u, [{ x: 10, z: 10, vx: 1, vz: 0 }], 1 / 60)
    paintTrails(u, [{ x: 11, z: 10, vx: 1, vz: 0 }], 1 / 60)
    expect(trailAt(t, 10.5, 10.2)).toBeGreaterThan(0.2)
    expect(trailAt(t, 10.5, 10.2)).toBeLessThan(0.8)
    expect(u.chunks.size).toBe(0)
  })
  it('a segment across a chunk border paints both chunks', () => {
    const t = newTrails()
    stampSegment(t, 90, 10, 100, 10, 2, 1)
    expect(t.chunks.has('0,0')).toBe(true)
    expect(t.chunks.has('1,0')).toBe(true)
    expect(trailAt(t, TRAIL_CHUNK + 0.1, 10.2)).toBeGreaterThan(0.9)
  })
  it('a chunk whose box is touched but where no pixel changes is not created (no empty chunks)', () => {
    const t = newTrails()
    // the band's box reaches into chunk (1,0) (x 96..), but its nearest sample there is 0.59 m away, outside the (one pixel) half width
    stampSegment(t, 95.5, 50, 95.5, 50, 0.3, 1)
    expect(t.chunks.has('0,0')).toBe(true)
    expect(t.chunks.has('1,0')).toBe(false)
  })
  it('a move over 15 m is a teleport: no stamp', () => {
    const t = newTrails()
    paintTrails(t, [{ x: 0, z: 0, vx: 20, vz: 0 }], 1 / 60)
    paintTrails(t, [{ x: 30, z: 0, vx: 20, vz: 0 }], 1 / 60)
    expect(t.chunks.size).toBe(0)
  })
  it('stamping twice never exceeds 255', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    const m = Math.max(...t.chunks.get('0,0')!.v)
    expect(m).toBeLessThanOrEqual(255)
    expect(m).toBeGreaterThan(250)
  })
  it('forgets the chunk painted longest ago when full', () => {
    F.trailChunks = 2
    const t = newTrails()
    stampSegment(t, 10, 10, 20, 10, 2, 1)
    advanceTrails(t, 1)
    stampSegment(t, 110, 10, 120, 10, 2, 1)
    advanceTrails(t, 1)
    stampSegment(t, 210, 10, 220, 10, 2, 1)
    expect([...t.chunks.keys()].sort()).toEqual(['1,0', '2,0'])
  })
  it('bytes: untouched white, full furrow trailDark darker', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1)
    const b = trailBytes(t.chunks.get('0,0')!)
    expect([b[0], b[1], b[2], b[3]]).toEqual([255, 255, 255, 255])
    const k = (Math.floor(10.2 / (TRAIL_CHUNK / TRAIL_RES)) * TRAIL_RES + Math.floor(25 / (TRAIL_CHUNK / TRAIL_RES))) * 4
    expect(b[k]).toBeLessThanOrEqual(Math.round(255 * (1 - F.trailDark * 0.97)) + 1)
    expect(b[k]).toBeGreaterThanOrEqual(Math.round(255 * (1 - F.trailDark)))
  })
})

describe('animal trails', () => {
  const walk = (t: ReturnType<typeof newTrails>, id: string, x0: number, z: number, steps: number, px = 0, ok?: (x: number, z: number) => boolean): void => {
    for (let i = 0; i <= steps; i++) paintAnimalTrails(t, [{ id, x: x0 + i, z }], px, 0, ok)
  }
  const width = (t: ReturnType<typeof newTrails>, x: number, z: number): number => { let n = 0; for (let d = -3; d <= 3; d += 0.1) if (trailAt(t, x, z + d) > 0) n++; return n * 0.1 }
  it('is narrower and fainter than a ship furrow', () => {
    const ship = newTrails(), an = newTrails()
    paintTrails(ship, [{ x: 10, z: 50, vx: 16, vz: 0 }], 1 / 60); paintTrails(ship, [{ x: 20, z: 50, vx: 16, vz: 0 }], 1 / 60)
    walk(an, 'f1', 10, 50, 10)
    expect(trailAt(an, 15, 50.1)).toBeGreaterThan(0.05)
    expect(trailAt(an, 15, 50.1)).toBeLessThan(trailAt(ship, 15, 50.1) * (F.animalTrailStrength + 0.05))
    expect(width(an, 15, 50)).toBeLessThan(width(ship, 15, 50) / 2)
    expect(width(an, 15, 50)).toBeLessThan(1.5) // (the soft profile's visible core is about half of this)
  })
  it('fades sooner: about animalTrailStrength of a ship furrow life', () => {
    const t = newTrails()
    walk(t, 'f1', 10, 50, 10)
    advanceTrails(t, F.shipTrailLife * F.animalTrailStrength + 5)
    expect(trailAt(t, 15, 50.1)).toBe(0)
    const s = newTrails()
    stampSegment(s, 10, 50, 20, 50, 1, 1)
    advanceTrails(s, F.shipTrailLife * F.animalTrailStrength + 5)
    expect(trailAt(s, 15, 50.1)).toBeGreaterThan(0.5)
  })
  it('stamps nothing for a standing animal, far animals, over the predicate, or a teleport', () => {
    const t = newTrails()
    paintAnimalTrails(t, [{ id: 'a', x: 10, z: 10 }], 0, 0); paintAnimalTrails(t, [{ id: 'a', x: 10.2, z: 10 }], 0, 0)
    expect(t.chunks.size).toBe(0)
    walk(t, 'far', 400, 10, 10, 0) // 400 m away
    expect(t.chunks.size).toBe(0)
    walk(t, 'wet', 10, 10, 10, 0, () => false)
    expect(t.chunks.size).toBe(0)
    paintAnimalTrails(t, [{ id: 'tp', x: 10, z: 10 }], 0, 0); paintAnimalTrails(t, [{ id: 'tp', x: 60, z: 10 }], 0, 0)
    expect(t.chunks.size).toBe(0)
  })
  it('does not paint a stretch walked over water or a village, then paints again on sand', () => {
    const t = newTrails(), ok = (x: number): boolean => x < 20 || x > 30
    walk(t, 'a', 10, 10, 30, 0, ok)
    expect(trailAt(t, 15, 10.1)).toBeGreaterThan(0)
    expect(trailAt(t, 25, 10.1)).toBe(0)
    expect(trailAt(t, 35, 10.1)).toBeGreaterThan(0)
  })
  it('caps the stamps in one tick and carries the rest over', () => {
    const t = newTrails(), many = (x: number) => Array.from({ length: 100 }, (_, i) => ({ id: `m${i}`, x, z: i }))
    paintAnimalTrails(t, many(10), 0, 0)
    paintAnimalTrails(t, many(12), 0, 0)
    let stamped = 0
    for (let i = 0; i < 100; i++) if (trailAt(t, 11, i) > 0) stamped++
    expect(stamped).toBe(ANIMAL_STAMP_CAP)
    paintAnimalTrails(t, many(12), 0, 0) // the next ticks serve the others (they still owe their segment)
    paintAnimalTrails(t, many(12), 0, 0); paintAnimalTrails(t, many(12), 0, 0); paintAnimalTrails(t, many(12), 0, 0)
    stamped = 0
    for (let i = 0; i < 100; i++) if (trailAt(t, 11, i) > 0) stamped++
    expect(stamped).toBe(100)
  })
  it('is deterministic and forgets animals that are gone', () => {
    const a = newTrails(), b = newTrails()
    for (const t of [a, b]) { walk(t, 'x', 10, 20, 12); walk(t, 'y', 30, 40, 12) }
    expect(Array.from(a.chunks.get('0,0')!.v)).toEqual(Array.from(b.chunks.get('0,0')!.v))
    paintAnimalTrails(a, [], 0, 0)
    expect(a.alast.size).toBe(0)
  })
  it('off with trailEnabled or strength 0', () => {
    const t = newTrails()
    F.animalTrailStrength = 0
    walk(t, 'a', 10, 10, 10)
    expect(t.chunks.size).toBe(0)
  })

  it('trailSpotOk: no furrow on a solid, in a rift or on a village pad; open ground is fine', () => {
    const pads = [{ cx: 100, cz: 100, r: 30 }]
    expect(trailSpotOk(0, 0, false, false, pads)).toBe(true)
    expect(trailSpotOk(0, 0, true, false, pads)).toBe(false)
    expect(trailSpotOk(0, 0, false, true, pads)).toBe(false)
    expect(trailSpotOk(120, 100, false, false, pads)).toBe(false)
    expect(trailSpotOk(131, 100, false, false, pads)).toBe(true)
    expect(trailSpotOk(0, 0, false, false, [])).toBe(true)
  })
  it('an animal that leaves the range and comes back starts a fresh furrow: no segment from where it was last seen, even when the pool is as big as the map was (stale entries pruned every tick)', () => {
    const t = newTrails(); F.animalTrailStrength = 0.5; F.animalTrailRange = 50
    const a = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 5, z: 5 }]
    paintAnimalTrails(t, a, 0, 0); expect(t.alast.size).toBe(2)
    a[0]!.x = 500 // out of range: pruned
    paintAnimalTrails(t, a, 0, 0); expect(t.alast.has('a')).toBe(false)
    a[0]!.x = 20; a[0]!.z = 0 // back in range: first sight again, no furrow drawn from the old spot
    expect(paintAnimalTrails(t, a, 0, 0)).toBe(false)
    expect(t.alast.get('a')).toMatchObject({ x: 20, z: 0 })
  })
})

describe('sand trails: weather wear (Q438)', () => {
  it('calm, clear air fades a furrow over shipTrailLife; dust and a storm faster', () => {
    expect(trailErosion(0)).toBe(1)
    expect(trailErosion(1)).toBeCloseTo(1 + F.trailErosionDust)
    expect(trailErosion(0, 1)).toBeGreaterThan(trailErosion(1))
    expect(F.shipTrailLife).toBeLessThanOrEqual(300) // (Pavel 2026-11-18: he never saw a trail fade at 900 s)
  })
  it('a chunk under a storm core is clear within a minute, one outside keeps its furrow', () => {
    const t = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1) // chunk 0,0
    stampSegment(t, 200, 10, 230, 10, 2, 1) // chunk 2,0
    const storm = (x: number): number => trailErosion(0, x < 96 ? 1 : 0)
    for (let i = 0; i < 60 * 60; i++) { erodeTrails(t, 1 / 60, storm); advanceTrails(t, 1 / 60) }
    expect(trailAt(t, 25, 10.2)).toBe(0)
    expect(trailAt(t, 215, 10.2)).toBeGreaterThan(0.5)
  })
  it('erosion 1 changes nothing', () => {
    const t = newTrails(), u = newTrails()
    stampSegment(t, 10, 10, 40, 10, 2, 1); stampSegment(u, 10, 10, 40, 10, 2, 1)
    for (let i = 0; i < 600; i++) { erodeTrails(t, 1 / 60, () => 1); advanceTrails(t, 1 / 60); advanceTrails(u, 1 / 60) }
    expect(trailAt(t, 25, 10.2)).toBe(trailAt(u, 25, 10.2))
  })
})
