import { describe, expect, it } from 'vitest'
import { HULL_HALF_LENGTH, HULL_HALF_WIDTH, debrisPerSecond, dustPerSecond, hullContact, ramp, takeCount, wakePoint, wakeStrength } from '../src/sim/shipFx.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('ship effects', () => {
  it('ramp eases between its ends', () => {
    expect(ramp(0, 1, 3)).toBe(0)
    expect(ramp(3, 1, 3)).toBe(1)
    expect(ramp(2, 1, 3)).toBeCloseTo(0.5)
  })
  it('nothing is made by a stopped ship, more by a faster one', () => {
    expect(dustPerSecond(0)).toBe(0)
    expect(debrisPerSecond(0)).toBe(0)
    expect(wakeStrength(0)).toBe(0)
    expect(dustPerSecond(20)).toBeGreaterThan(dustPerSecond(8))
    expect(debrisPerSecond(28)).toBeGreaterThan(debrisPerSecond(12))
    expect(debrisPerSecond(28)).toBeCloseTo(TUNING.fx.debrisRate)
    expect(wakeStrength(30)).toBe(1)
  })
  it('the master switch turns every effect off', () => {
    TUNING.fx.enabled = false
    try { expect([dustPerSecond(30), debrisPerSecond(30), wakeStrength(30)]).toEqual([0, 0, 0]) } finally { TUNING.fx.enabled = true }
  })
  it('takeCount spawns whole particles and carries the rest, and respects the cap', () => {
    let acc = 0, total = 0
    for (let i = 0; i < 60; i++) { const r = takeCount(acc, 100, 1 / 60); total += r.n; acc = r.acc }
    expect(total).toBe(100)
    expect(takeCount(0, 600, 1 / 60, 258, 260).n).toBe(2)
    expect(takeCount(0, 600, 1 / 60, 260, 260)).toEqual({ n: 0, acc: 0 })
  })
  it('the contact line hugs the hull outline: stern to bow, narrowing to a point at the bow', () => {
    const mid = hullContact(0, 0, 0, 0, 1), bow = hullContact(0, 0, 0, 1, 1), stern = hullContact(0, 0, 0, -1, -1)
    expect(Math.hypot(mid.x, mid.z)).toBeCloseTo(HULL_HALF_WIDTH)
    expect(Math.hypot(bow.x, bow.z)).toBeCloseTo(HULL_HALF_LENGTH) // heading 0 faces -z
    expect(bow.z).toBeLessThan(0)
    expect(stern.z).toBeGreaterThan(0)
    expect(hullContact(0, 0, 0, 0, -1).x).toBeCloseTo(-mid.x) // port is the other side
    expect(Math.hypot(mid.ox, mid.oz)).toBeCloseTo(1)
  })
  it('a bigger hull (a trader) puts its contact line and wake head further out and back', () => {
    const p = hullContact(0, 0, 0, 0, 1), big = hullContact(0, 0, 0, 0, 1, 7.9, 2.9)
    expect(Math.hypot(big.x, big.z)).toBeGreaterThan(Math.hypot(p.x, p.z))
    expect(wakePoint(0, 0, 0, 0, 7.9)[1]).toBeGreaterThan(wakePoint(0, 0, 0, 0)[1])
  })
  it('the wake head sits on the centre line behind the hull (side 0), and a side offset goes one each side', () => {
    const [cx, cz] = wakePoint(0, 0, 0, 0)
    expect(cx).toBeCloseTo(0); expect(cz).toBeGreaterThan(0)
    const [ax, az] = wakePoint(0, 0, 0, 1), [bx, bz] = wakePoint(0, 0, 0, -1)
    expect(az).toBeGreaterThan(0) // behind a ship heading -z
    expect(ax).toBeCloseTo(-bx)
    expect(az).toBeCloseTo(bz)
  })
})
