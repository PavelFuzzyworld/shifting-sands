import { describe, expect, it } from 'vitest'
import { afkPiratesCalm, afkShouldPause, idleFor, newAfk, noteActive, padsActive } from '../src/sim/afk.ts'
import { TUNING } from '../src/sim/tuning.ts'

const pad = (axes: number[], pressed = false, value = 0, mapping = 'standard') => ({ mapping, axes, buttons: [{ pressed, value }] })

describe('away from the keyboard (Q441)', () => {
  it('counts the seconds since the last input', () => {
    const a = newAfk(10)
    expect(idleFor(a, 25)).toBe(15)
    noteActive(a, 30)
    expect(idleFor(a, 31)).toBe(1)
    expect(idleFor(a, 29)).toBe(0)
  })
  it('a resting or slightly drifting pad is not input; a push, a button or a pulled trigger is', () => {
    expect(padsActive([pad([0.02, -0.1, 0.05, 0])])).toBe(false)
    expect(padsActive([null, undefined])).toBe(false)
    expect(padsActive([pad([0, 0.6])])).toBe(true)
    expect(padsActive([pad([0, 0], true)])).toBe(true)
    expect(padsActive([pad([0, 0], false, 0.8)])).toBe(true)
    expect(padsActive([pad([0, 0, 0, 0, -1, -1], false, 0, '')])).toBe(false) // a non-standard pad's resting trigger axes
    expect(padsActive([pad([0, 0, 0, 0, -1, 0.9])])).toBe(false) // standard: only the sticks (axes 0-3)
  })
  it('pirates calm down before the game pauses itself', () => {
    expect(TUNING.afk.pirateIdle).toBeLessThan(TUNING.afk.pauseAfter)
    expect(afkPiratesCalm(TUNING.afk.pirateIdle - 1)).toBe(false)
    expect(afkPiratesCalm(TUNING.afk.pirateIdle)).toBe(true)
    expect(afkShouldPause(TUNING.afk.pauseAfter - 1)).toBe(false)
    expect(afkShouldPause(TUNING.afk.pauseAfter)).toBe(true)
  })
})
