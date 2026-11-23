// The quality ladder (Q294, src/sim/quality.ts): level 0 is today's values, every level is cumulative and no more expensive than the one before.
import { describe, expect, it } from 'vitest'
import { BURN_STEPS, CAPS, LADDER, PRESET_LEVEL, capsDiffer, capsFor, effectiveCaps, levelBand, levelReduces, modeSwitch, nextBurn, parseQualityMode, qualityHud, qualityLabel, savedQuality, stepQualityMode } from '../src/sim/quality.ts'
import type { QualityCaps } from '../src/sim/quality.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('quality ladder', () => {
  it('level 0 imposes no cap and TUNING stays authoritative', () => {
    expect(capsFor(0)).toEqual({
      dprMax: Infinity, ao: true, torchMax: Infinity, torchRate: Infinity,
      shadowMapSize: Infinity, shadowRange: Infinity, shadows: true,
      charMax: Infinity, charRange: Infinity, animalMax: Infinity, animalRange: Infinity, particleScale: 1,
      propLoadRange: Infinity, trafficViewRange: Infinity, chunkView: 3, forestInteriorKeep: 1, lighthouseLight: true,
    })
    expect(CAPS).toEqual(capsFor(0))
    // a T-panel value raised above its default still takes effect at level 0 (the effective value is TUNING's own)
    const old = TUNING.render.shadowRange, oldT = TUNING.torch.max
    TUNING.render.shadowRange = old * 2; TUNING.torch.max = oldT + 5
    try {
      const e = effectiveCaps(capsFor(0), 1)
      expect(e.shadowRange).toBe(old * 2); expect(e.torchMax).toBe(oldT + 5)
      expect(effectiveCaps(capsFor(4), 1).shadowRange).toBe(Math.min(old * 2, 220)) // a step sets an absolute target
    } finally { TUNING.render.shadowRange = old; TUNING.torch.max = oldT }
  })
  it('each level is no more expensive than the previous one, and every step changes something', () => {
    // "cost" of a caps object: every field is oriented so that a bigger number is more expensive
    const cost = (c: QualityCaps): number[] => [c.dprMax, +c.ao, c.torchMax, c.torchRate, c.shadowMapSize, c.shadowRange, +c.shadows, c.charMax, c.charRange, c.animalMax, c.animalRange, c.particleScale, c.propLoadRange, c.trafficViewRange, c.chunkView, -c.forestInteriorKeep, +c.lighthouseLight]
    for (let l = 1; l <= LADDER.length; l++) {
      const a = cost(capsFor(l - 1)), b = cost(capsFor(l))
      b.forEach((v, i) => expect(v, `level ${l} field ${i}`).toBeLessThanOrEqual(a[i]!))
      expect(b, `level ${l} (${LADDER[l - 1]!.name}) changes nothing`).not.toEqual(a)
    }
  })
  it('the ladder is cumulative, ordered and clamped; presets point at it', () => {
    expect(LADDER.map((s) => s.name)[0]).toMatch(/pixel ratio/)
    const names = LADDER.map((s) => s.name)
    expect(names.indexOf('thinner forests')).toBeGreaterThan(-1)
    expect(names.indexOf('thinner forests')).toBeLessThan(names.findIndex((n) => n.startsWith('props')))
    expect(capsFor(-3)).toEqual(capsFor(0))
    expect(capsFor(99)).toEqual(capsFor(LADDER.length))
    expect(PRESET_LEVEL).toEqual({ high: 0, medium: 5, low: LADDER.length })
    const top = capsFor(LADDER.length)
    expect(top.shadows).toBe(false); expect(top.ao).toBe(false); expect(top.dprMax).toBe(1); expect(top.forestInteriorKeep).toBe(2)
    expect(capsFor(PRESET_LEVEL.medium).charMax).toBe(12)
    expect(capsFor(PRESET_LEVEL.medium).animalMax).toBe(8); expect(capsFor(PRESET_LEVEL.medium).animalRange).toBe(100) // (Q261: the same step lowers the animals)
    expect(capsFor(PRESET_LEVEL.medium).propLoadRange).toBe(Infinity) // (props are capped only from step 9)
  })
  it('the lighthouse lamp light (Q268) is on through step 2 and off from step 3 (the torches step), at every level above', () => {
    expect(capsFor(0).lighthouseLight).toBe(true); expect(capsFor(2).lighthouseLight).toBe(true)
    expect(capsFor(3).lighthouseLight).toBe(false); expect(capsFor(LADDER.length).lighthouseLight).toBe(false)
    expect(LADDER[2]!.name).toBe('torches 8 / 20 per s, lighthouse / train lamps off')
    expect(effectiveCaps(capsFor(3), 1).lighthouseLight).toBe(false)
  })
  it('never raises a value that is already tuned lower than the step\'s target', () => {
    const old = TUNING.torch.max
    TUNING.torch.max = 4
    try { expect(effectiveCaps(capsFor(3), 1).torchMax).toBe(4) } finally { TUNING.torch.max = old }
  })
})

describe('effective caps (items the player really gets)', () => {
  it('the pixel ratio steps change nothing while the base ratio is 1, and something when it is the device ratio', () => {
    expect(capsDiffer(capsFor(0), capsFor(1), 1)).toBe(false) // pixel ratio cap 2 over base 1
    expect(capsDiffer(capsFor(0), capsFor(1), 3)).toBe(true)
    expect(capsDiffer(capsFor(1), capsFor(2), 1)).toBe(true) // AO off
    expect(capsDiffer(capsFor(6), capsFor(7), 1)).toBe(false) // pixel ratio cap 1.5
    expect(capsDiffer(capsFor(6), capsFor(7), 2)).toBe(true)
  })
  it('levelReduces: level 0 never; level 1 only with a device-ratio base; level 2+ always', () => {
    expect(levelReduces(0, 3)).toBe(false)
    expect(levelReduces(1, 1)).toBe(false); expect(levelReduces(1, 3)).toBe(true)
    expect(levelReduces(2, 1)).toBe(true)
  })
  it('the HUD label shows only when something is effectively reduced', () => {
    expect(qualityHud('auto', 1, levelReduces(1, 1))).toBeNull()
    expect(qualityHud('auto', 1, levelReduces(1, 3))).toBe('Quality: auto (medium)')
    expect(qualityHud('auto', 2, levelReduces(2, 1))).toBe('Quality: auto (medium)')
  })
})

describe('mode switching and saving (the pure parts of applyQualityMode)', () => {
  it('auto -> high -> auto resumes the old auto level', () => {
    let st = modeSwitch({ mode: 'auto', level: 4 }, 0, 'high')
    expect(st).toEqual({ autoLevel: 4, level: 0 })
    st = modeSwitch({ mode: 'high', level: st.level }, st.autoLevel, 'auto')
    expect(st).toEqual({ autoLevel: 4, level: 4 })
    st = modeSwitch({ mode: 'auto', level: 4 }, 4, 'low')
    expect(st.level).toBe(LADDER.length)
    st = modeSwitch({ mode: 'low', level: st.level }, st.autoLevel, 'medium') // a fixed -> fixed switch keeps the remembered auto level
    expect(st).toEqual({ autoLevel: 4, level: PRESET_LEVEL.medium })
  })
  it('the saved Quality value is the player\'s own choice, never a URL override', () => {
    // a ?quality=low override: the live setting is low, the stored one stays auto while the player has not chosen
    expect(savedQuality('low', 'low', 'auto')).toBe('auto')
    expect(savedQuality('low', 'medium', 'auto')).toBe('medium') // the player picks a mode: that is stored
    expect(savedQuality('medium', 'medium', 'medium')).toBe('medium')
  })
  it('the test burn cycles 0, 8, 16, 32 and back; anything else goes to 0', () => {
    expect(BURN_STEPS).toEqual([0, 8, 16, 32])
    expect([0, 8, 16, 32].map(nextBurn)).toEqual([8, 16, 32, 0])
    expect(nextBurn(5)).toBe(0)
  })
})

describe('quality mode helpers (slice C)', () => {
  it('parse falls back to auto; step cycles auto, high, medium, low and wraps both ways', () => {
    expect(parseQualityMode(undefined)).toBe('auto'); expect(parseQualityMode('ultra')).toBe('auto'); expect(parseQualityMode('low')).toBe('low')
    expect(stepQualityMode('auto', 1)).toBe('high'); expect(stepQualityMode('low', 1)).toBe('auto'); expect(stepQualityMode('auto', -1)).toBe('low'); expect(stepQualityMode('medium', 0)).toBe('medium')
  })
  it('bands: 0 high, 1..5 medium (the medium preset), above low; labels and the HUD text', () => {
    expect([0, 1, 5, 6, 11].map(levelBand)).toEqual(['high', 'medium', 'medium', 'low', 'low'])
    expect(qualityLabel('auto', 5)).toBe('Auto (medium)'); expect(qualityLabel('high', 5)).toBe('High')
    expect(qualityHud('auto', 5)).toBe('Quality: auto (medium)')
    expect(qualityHud('auto', 0, false)).toBeNull(); expect(qualityHud('low', 11)).toBeNull(); expect(qualityHud('high', 3)).toBeNull()
  })
})
