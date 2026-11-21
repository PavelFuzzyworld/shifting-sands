// Q497: the cannon ball's path (src/sim/battleShow.ts cannonArc); the turn-based show and the label spreader are gone.
import { describe, expect, it } from 'vitest'
import { cannonArc } from '../src/sim/battleShow.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('the cannon ball', () => {
  it('starts at the muzzle, ends on the target, and rises to `arc` m above the straight line in the middle', () => {
    const a = { x: 0, y: 2, z: 0 }, b = { x: 28, y: 3, z: 4 }
    expect(cannonArc(a, b, 0)).toEqual(a); expect(cannonArc(a, b, 1)).toEqual(b)
    const m = cannonArc(a, b, 0.5)
    expect(m.x).toBeCloseTo(14, 9); expect(m.z).toBeCloseTo(2, 9); expect(m.y).toBeCloseTo(2.5 + TUNING.battle.cannon.arcH, 9)
    expect(cannonArc(a, b, -1)).toEqual(a); expect(cannonArc(a, b, 2)).toEqual(b); expect(cannonArc(a, b, 0.5, 0).y).toBeCloseTo(2.5, 9)
  })
})
