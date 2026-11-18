import { describe, expect, it } from 'vitest'
import { LOAD_STEPS, enterStep, loadFraction, newLoadState, shownFraction, stepId, stepPart } from '../src/sim/loadProgress.ts'
import { LOADING_TEXT } from '../src/content/menu.ts'

describe('loading progress (Q372)', () => {
  it('rises with the steps and their parts, never backwards, and ends at 1', () => {
    const s = newLoadState()
    let prev = loadFraction(s)
    expect(prev).toBe(0)
    for (const st of LOAD_STEPS) {
      enterStep(s, st.id)
      for (const p of [0.25, 0.5, 1]) { stepPart(s, p); const f = loadFraction(s); expect(f).toBeGreaterThanOrEqual(prev); prev = f }
    }
    expect(prev).toBeCloseTo(1)
    enterStep(s, LOAD_STEPS[0]!.id) // a step never goes back
    expect(stepId(s)).toBe(LOAD_STEPS[LOAD_STEPS.length - 1]!.id)
    stepPart(s, 0.1) // nor a part
    expect(loadFraction(s)).toBeCloseTo(1)
  })
  it('the bar creeps inside a long step but stays short of its end', () => {
    const s = newLoadState()
    enterStep(s, 'models')
    let shown = 0
    for (let i = 0; i < 600; i++) shown = shownFraction(shown, s, 1 / 60, i / 60)
    const end = loadFraction({ step: LOAD_STEPS.findIndex((x) => x.id === 'models') + 1, part: 0 })
    expect(shown).toBeGreaterThan(loadFraction(s))
    expect(shown).toBeLessThan(end)
  })
  it('every step has its words', () => {
    for (const st of LOAD_STEPS) expect((LOADING_TEXT.steps as Record<string, string>)[st.id]).toBeTruthy()
  })
})
