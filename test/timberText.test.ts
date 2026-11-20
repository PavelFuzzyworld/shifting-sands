// Q492 (Pavel, 2026-11-20): the lumber toast says the gain first and the new count at the end, never "n of cap".
import { describe, expect, it } from 'vitest'
import { timberGot } from '../src/content/timber.ts'

describe('lumber toast (Q492)', () => {
  it('reads "+gain lumber (count)", with "hold full" only when the hold is full', () => {
    expect(timberGot(1, 3, 4)).toBe('+1 lumber (3)')
    expect(timberGot(1, 4, 4)).toBe('+1 lumber (4, hold full)')
    expect(timberGot(2, 2, 6)).toBe('+2 lumber (2)')
    expect(timberGot(1, 3, 4)).not.toMatch(/ of /)
  })
})
