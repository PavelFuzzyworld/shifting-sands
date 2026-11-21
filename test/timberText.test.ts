// Pavel 2026-11-20: a felled tree with no room aboard says so (src/content/timber.ts timberLeft).
import { describe, expect, it } from 'vitest'
import { timberGot, timberLeft } from '../src/content/timber.ts'

describe('the hold-full toast for felled trees', () => {
  it('one tree and several trees', () => {
    expect(timberLeft(1)).toMatch(/no room aboard/); expect(timberLeft(1)).toMatch(/log stays/)
    expect(timberLeft(3)).toMatch(/^3 trees felled/)
  })
  it('Q492: what a pickup says: the gain and the hold, "hold full" at the cap, never " of "', () => {
    expect(timberGot(1, 3, 6)).toBe('+1 lumber (3)')
    expect(timberGot(2, 6, 6)).toMatch(/hold full/)
    for (const t of [timberGot(1, 3, 6), timberGot(2, 6, 6)]) expect(t).not.toContain(' of ')
  })
})
