import { describe, expect, it } from 'vitest'
import { AO_MODES, aoActive, parseAoMode, stepAoMode } from '../src/sim/ambientOcclusion.ts'

describe('ambient occlusion setting (Q232)', () => {
  it('auto is on except with the touch widgets, on / off ignore the device', () => {
    expect(aoActive('auto', false)).toBe(true)
    expect(aoActive('auto', true)).toBe(false)
    expect(aoActive('on', true)).toBe(true)
    expect(aoActive('off', false)).toBe(false)
  })
  it('steps through the modes both ways and wraps; junk parses to auto', () => {
    expect(AO_MODES).toEqual(['auto', 'on', 'off'])
    expect(stepAoMode('auto', 1)).toBe('on'); expect(stepAoMode('off', 1)).toBe('auto'); expect(stepAoMode('auto', -1)).toBe('off')
    expect(parseAoMode('on')).toBe('on'); expect(parseAoMode(3)).toBe('auto'); expect(parseAoMode(undefined)).toBe('auto')
  })
})
