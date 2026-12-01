// Q825: the opening's credit cards: one per establishing shot, inside the shot, gone with Skip, nothing outside the opening.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CARD_ORDER, GAME_OFF_IMAGE, cardAt, cardWindow } from '../src/sim/openingCards.ts'
import { newOpening, seekOpening, shotAt, stepOpening } from '../src/sim/opening.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { OPENING_CARD_TEXT } from '../src/content/openingCards.ts'

const L = TUNING.opening.shotLength
describe('opening credit cards', () => {
  it('shots 0, 1, 2 show the jam, the engine, the title; shot 3 none', () => {
    CARD_ORDER.forEach((kind, i) => {
      const w = cardWindow(i), mid = i * L + (w.from + w.to) / 2
      expect(shotAt(mid).i).toBe(i)
      const c = cardAt('establishing', mid)!
      expect(c.kind).toBe(kind)
      expect(c.alpha).toBeGreaterThan(0.99)
    })
    expect(CARD_ORDER).toEqual(['gameOff', 'littlejs', 'title'])
    for (let t = 3 * L; t < 4 * L; t += 0.05) expect(cardAt('establishing', t)).toBeUndefined()
  })
  it('alpha stays within 0..1, is 0 at every camera cut and never straddles one', () => {
    for (let i = 0; i < 4; i++) {
      expect(cardAt('establishing', i * L)).toBeUndefined()
      expect(cardAt('establishing', i * L + 0.01)).toBeUndefined()
      expect(cardAt('establishing', (i + 1) * L - 0.01)).toBeUndefined()
    }
    let last: string | undefined
    for (let t = 0; t < 4 * L; t += 1 / 60) {
      const c = cardAt('establishing', t)
      if (c) { expect(c.alpha).toBeGreaterThanOrEqual(0); expect(c.alpha).toBeLessThanOrEqual(1); expect(c.kind).toBe(CARD_ORDER[shotAt(t).i]); expect(c.u).toBeGreaterThan(0); expect(c.u).toBeLessThan(1) }
      last = c?.kind
    }
    expect(last).toBeUndefined()
  })
  it('the first card waits for the black fade-in', () => {
    expect(cardAt('establishing', TUNING.opening.fadeIn)).toBeUndefined()
    expect(cardWindow(0).from).toBeGreaterThan(TUNING.opening.fadeIn)
  })
  it('fades in, holds, fades out', () => {
    const { from, to } = cardWindow(1), at = (s: number): number => cardAt('establishing', L + s)?.alpha ?? 0
    expect(at(from + 0.1)).toBeLessThan(0.5)
    expect(at((from + to) / 2)).toBe(1)
    expect(at(to - 0.1)).toBeLessThan(0.5)
  })
  it('no card outside the establishing phase (storm, trash, after, mayor) and none after the last shot', () => {
    for (const ph of ['storm', 'trash', 'after', 'mayor']) for (const t of [0, 1, L + 1, 2 * L + 2]) expect(cardAt(ph, t)).toBeUndefined()
    expect(cardAt('establishing', 4 * L + 1)).toBeUndefined()
  })
  it('Skip leaves the establishing phase, so the card goes', () => {
    const o = newOpening()
    for (let i = 0; i < Math.round((L + 2) * 60); i++) stepOpening(o, 1 / 60, false)
    expect(cardAt(o.phase, o.t)?.kind).toBe('littlejs')
    stepOpening(o, 1 / 60, true)
    expect(o.phase).toBe('storm')
    expect(cardAt(o.phase, o.t)).toBeUndefined()
  })
  it('a dev seek into a later phase shows none', () => {
    const o = seekOpening('storm', 0.5)
    expect(cardAt(o.phase, o.t)).toBeUndefined()
  })
  it('the words are in the content file, the picture is switched on, and main.ts draws the cards only from the opening run', () => {
    expect(OPENING_CARD_TEXT.title).toBe('Shifting Sands')
    expect(OPENING_CARD_TEXT.gameOff).toMatch(/Game Off 2026/)
    expect(GAME_OFF_IMAGE).toBe(true)
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(main).toMatch(/if \(openingRun && !pause\.paused[^\n]*cardAt\(openingRun\.o\.phase, openingRun\.o\.t\)/)
  })
})
