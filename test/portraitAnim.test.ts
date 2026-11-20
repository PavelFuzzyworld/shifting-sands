import { describe, expect, it } from 'vitest'
import { PORTRAIT } from '../src/sim/portraitAtlas.ts'
import { REACTION_HOLD, clipOf, newPortrait, portraitFrame, react, reactionFor } from '../src/sim/portraitAnim.ts'

const idle = PORTRAIT.clips.idle, yes = PORTRAIT.clips.yes, no = PORTRAIT.clips.no

describe('portrait animation (Q327)', () => {
  it('idle loops through its frames and wraps', () => {
    const s = newPortrait(10), seen = new Set<number>()
    for (let t = 10; t < 10 + 3 * (idle.count / idle.fps); t += 0.01) seen.add(portraitFrame(s, t))
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: idle.count }, (_, i) => idle.start + i))
    expect(portraitFrame(s, 10)).toBe(idle.start)
    expect(portraitFrame(s, 10 + idle.count / idle.fps + 0.001)).toBe(idle.start)
  })
  it('a reaction plays once from its first frame, holds the last one, then idles again from frame 0', () => {
    for (const [r, spec] of [['yes', yes], ['no', no]] as const) {
      const s = newPortrait(0); react(s, r, 5)
      expect(portraitFrame(s, 5)).toBe(spec.start)
      const mid = portraitFrame(s, 5 + (spec.count / spec.fps) / 2)
      expect(mid).toBeGreaterThan(spec.start); expect(mid).toBeLessThan(spec.start + spec.count - 1)
      expect(portraitFrame(s, 5 + spec.count / spec.fps - 0.001)).toBe(spec.start + spec.count - 1)
      expect(portraitFrame(s, 5 + spec.count / spec.fps + REACTION_HOLD - 0.01)).toBe(spec.start + spec.count - 1)
      const end = 5 + spec.count / spec.fps + REACTION_HOLD
      expect(portraitFrame(s, end + 0.001)).toBe(idle.start)
      expect(s.reaction).toBeUndefined()
      expect(clipOf(portraitFrame(s, end + 0.5))).toBe('idle')
    }
  })
  it('deterministic: the same calls give the same frames; no reaction (undefined) changes nothing', () => {
    const run = (): number[] => { const s = newPortrait(1), out: number[] = []; for (let t = 1; t < 9; t += 0.05) { if (Math.abs(t - 3) < 0.001) react(s, 'yes', t); if (Math.abs(t - 6) < 0.001) react(s, undefined, t); out.push(portraitFrame(s, t)) } return out }
    expect(run()).toEqual(run())
    const s = newPortrait(0); react(s, undefined, 2); expect(s.reaction).toBeUndefined()
  })
  it('a new reaction replaces the one playing', () => {
    const s = newPortrait(0); react(s, 'yes', 1); react(s, 'no', 1.1)
    expect(clipOf(portraitFrame(s, 1.1))).toBe('no')
  })
  it('dial choices and rows: enabled ones nod (Undock does nothing), refused ones shake the head', () => {
    expect(reactionFor('mayor', 'row')).toBe('yes'); expect(reactionFor('undock', 'row')).toBeUndefined()
    expect(reactionFor('inn', 'refused')).toBe('no'); expect(reactionFor('undock', 'refused')).toBe('no')
  })
})
