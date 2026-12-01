// Pavel 2026-11-20: a felled tree with no room aboard says so (src/content/timber.ts timberLeft).
import { describe, expect, it } from 'vitest'
import { LUMBER } from '../src/content/money.ts'
import { TIMBER_TEXT, timberGot, timberLeft } from '../src/content/timber.ts'

describe('the hold-full toast for felled trees', () => {
  it('one tree and several trees', () => {
    expect(timberLeft(1)).toBe(TIMBER_TEXT.left)
    expect(timberLeft(3)).toBe(TIMBER_TEXT.leftMany.replace('{gain}', '3'))
  })
  it('Q492: what a pickup says: the gain and the hold, "hold full" at the cap, never " of "', () => {
    expect(timberGot(1, 3, 6)).toBe(TIMBER_TEXT.got.replace('{gain}', '1').replace('{n}', '3').replace('{lumber}', LUMBER))
    expect(timberGot(2, 6, 6)).toBe(TIMBER_TEXT.gotFull.replace('{gain}', '2').replace('{n}', '6').replace('{lumber}', LUMBER))
    for (const t of [timberGot(1, 3, 6), timberGot(2, 6, 6)]) expect(t).not.toContain(' of ')
  })
})
