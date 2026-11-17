import { describe, expect, it } from 'vitest'
import { timeWords } from '../src/sim/clock.ts'
import { TIME_WORDS } from '../src/content/clock.ts'
import { TUNING as T2 } from '../src/sim/tuning.ts'

describe('the HUD time words (Pavel, 2026-11-16: a description like "dusk", no clock time)', () => {
  it('walks through the day in order, every word has text, and the phases stay where they were', () => {
    const d = T2.day, seen: string[] = []
    for (let s = 0; s < d.length; s += 1) { const w = timeWords(s); if (seen[seen.length - 1] !== w) seen.push(w); expect(TIME_WORDS[w].length).toBeGreaterThan(2) }
    expect(seen).toEqual(['dawn', 'morning', 'midday', 'afternoon', 'dusk', 'evening', 'night'])
    expect(timeWords(d.duskStart)).toBe('dusk')
    expect(timeWords(d.length + 1)).toBe('dawn') // (day 2)
  })
})
