// Q400: sleeping at a dock until the morning (src/sim/sleep.ts).
import { describe, expect, it } from 'vitest'
import { canSleep, wakeTime } from '../src/sim/sleep.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import { screenChoices } from '../src/sim/visit.ts'

const L = TUNING.day.length, W = TUNING.sleep.wakeAt
describe('sleep until morning', () => {
  it('is offered from dusk until the morning, not in the day', () => {
    expect(canSleep(TUNING.day.duskStart)).toBe(true); expect(canSleep(L - 1)).toBe(true); expect(canSleep(5)).toBe(true)
    expect(canSleep(W)).toBe(false); expect(canSleep(200)).toBe(false); expect(canSleep(L * 3 + 200)).toBe(false); expect(canSleep(L * 3 + 400)).toBe(true)
  })
  it('wakes at the next morning: after midnight the same day, before it the next day, always later', () => {
    expect(wakeTime(400)).toBe(L + W)
    expect(wakeTime(L * 2 + 10)).toBe(L * 2 + W)
    expect(wakeTime(L * 2 + W)).toBe(L * 3 + W)
    for (const t of [0, 13, 373, 479, 960.5]) expect(wakeTime(t)).toBeGreaterThan(t)
  })
  it('the Inn has the choice at a dock (greyed by day with a note, the Inn itself greyed on the top screen; never in the shout form)', () => {
    const base: VillageInfo = { name: 'X', slot: 0, slots: 1, people: 3, aboardHere: 0 } as VillageInfo
    const night = screenChoices('inn', { ...base, sleep: { ok: true } }).find((r) => r.id === 'sleep')!
    expect(night.enabled).toBe(true)
    const day = screenChoices('inn', { ...base, sleep: { ok: false } }).find((r) => r.id === 'sleep')!
    expect(day.enabled).toBe(false); expect(day.note).toBeTruthy()
    expect(screenChoices('top', { ...base, sleep: { ok: false } }).find((r) => r.id === 'inn')).toMatchObject({ enabled: false, note: day.note })
    expect(screenChoices('top', { ...base, sleep: { ok: true } }).find((r) => r.id === 'inn')).toMatchObject({ enabled: true })
    expect(screenChoices('top', { ...base, shout: true, sleep: { ok: true } }).some((r) => r.id === 'inn')).toBe(false)
  })
})
