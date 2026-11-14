import { describe, expect, it } from 'vitest'
import { selectTorches, type TorchCandidate } from '../src/sim/torches.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { ENGINE_LIGHT_SLOTS } from '../src/sim/lanternLights.ts'

const c = (id: number, x: number, level = 1): TorchCandidate => ({ id, x, y: 0, z: 0, level })

describe('torch selection', () => {
  it('picks the nearest first and caps at max', () => {
    const picks = selectTorches([c(1, 30), c(2, 5), c(3, 10), c(4, 20)], 0, 0, 0, 2, 100)
    expect(picks.map((p) => p.id)).toEqual([2, 3])
  })
  it('skips unlit points and points beyond the range', () => {
    const picks = selectTorches([c(1, 5, 0), c(2, 120), c(3, 50)], 0, 0, 0, 10, 100)
    expect(picks.map((p) => p.id)).toEqual([3])
  })
  it('fades over the last share of the range and scales with the lit level', () => {
    const [a, b, d] = selectTorches([c(1, 10, 0.5), c(2, 85), c(3, 99.9)], 0, 0, 0, 5, 100, 0.3)
    expect(a!.level).toBeCloseTo(0.5)
    expect(b!.level).toBeCloseTo(0.5) // (100-85)/30
    expect(d!.level).toBeLessThan(0.01)
  })
  it('max 0 gives nothing; the default budget is sane', () => {
    expect(selectTorches([c(1, 1)], 0, 0, 0, 0, 100)).toEqual([])
    expect(TUNING.torch.max).toBeGreaterThan(0)
    expect(TUNING.torch.max * TUNING.torch.rate).toBeLessThan(2000) // particles per second, all flames
    expect(ENGINE_LIGHT_SLOTS).toBe(8) // torches add no Light3D
  })
})
