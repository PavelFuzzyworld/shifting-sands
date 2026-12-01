// Q823: the pirate base's ruins are dark rubble, not the pale stone of the standing base.
import { describe, expect, it } from 'vitest'
import { basePlacements, ruinTint } from '../src/sim/baseLayout.ts'

describe('ruin tint (Q823)', () => {
  it('is dark, brownish-grey, deterministic and differs between pieces', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 40; i++) {
      const t = ruinTint(1, i)
      expect(t).toEqual(ruinTint(1, i))
      expect(Math.max(...t)).toBeLessThan(1.05); expect(Math.min(...t)).toBeGreaterThan(0.3)
      expect(t[0]).toBeGreaterThan(t[2]) // (warm: more red than blue)
      seen.add(t.join())
    }
    expect(seen.size).toBeGreaterThan(30)
  })
  it('only the fallen pieces are tinted: the standing base keeps its colours', () => {
    expect(basePlacements(1, []).every((p) => !p.tint)).toBe(true)
    const all = basePlacements(1, 'all')
    expect(all.length).toBeGreaterThan(0); expect(all.every((p) => !!p.tint)).toBe(true)
    const some = basePlacements(1, [0, 2]); expect(some.filter((p) => p.tint).length).toBe(2)
  })
})
