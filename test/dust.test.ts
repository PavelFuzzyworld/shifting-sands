import { describe, expect, it } from 'vitest'
import { dayMoments, daylightAt, type RGB } from '../src/sim/daylight.ts'
import { decodeWeather, dustedDaylight, encodeWeather, newWeather, stepWeather, weatherKey } from '../src/sim/dust.ts'
import { TUNING } from '../src/sim/tuning.ts'

const lum = (c: RGB): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
const m = dayMoments()
const TIMES = [0, m.sunrise, m.noon, m.sunset, m.midnight]

describe('dustedDaylight (Q235)', () => {
  it('dust 0 is the daylight itself', () => {
    for (const t of TIMES) { const dl = daylightAt(t); expect(dustedDaylight(dl, 0, 40)).toEqual(dl) }
  })
  it('thick dust keeps the ship out of the fog at every camera distance, with a band and the sky sphere inside the fog start', () => {
    for (const t of TIMES) for (const cam of [10, 40, 140]) for (const dust of [0.05, 0.5, 1]) {
      const dl = dustedDaylight(daylightAt(t), dust, cam)
      if (dust === 1) expect(dl.fogStart).toBeGreaterThanOrEqual(cam + TUNING.dust.thickStartPad - 1e-9)
      expect(dl.fogEnd - dl.fogStart).toBeGreaterThanOrEqual(TUNING.dust.minBand - 1e-9)
      expect(dl.skyRadius).toBeLessThan(dl.fogStart)
    }
  })
  it('the fog turns sandy by day and stays dark at night', () => {
    const night = daylightAt(m.midnight), dn = dustedDaylight(night, 1, 40)
    expect(Math.abs(lum(dn.fog) - lum(night.fog)) / lum(night.fog)).toBeLessThan(0.1)
    const noon = daylightAt(m.noon), dd = dustedDaylight(noon, 1, 40)
    expect(dd.fog[0]).toBeGreaterThan(dd.fog[2]) // brownish: red above blue
    expect(dd.skyHorizon).toEqual([...dd.fog]) // the dome horizon meets the fog exactly at full dust
  })
  it('stars, discs and light dim with dust', () => {
    const dl = daylightAt(m.midnight + 50), d = dustedDaylight(dl, 1, 40)
    expect(d.starAlpha).toBeCloseTo(dl.starAlpha * (1 - TUNING.dust.starsDim))
    expect(d.moonAlpha).toBeCloseTo(dl.moonAlpha * (1 - TUNING.dust.discDim))
    const noon = daylightAt(m.noon)
    expect(dustedDaylight(noon, 1, 40).lightColor[0]).toBeCloseTo(noon.lightColor[0] * (1 - TUNING.dust.sunDim))
  })
})

describe('weather (Q235)', () => {
  it('a new world starts thick', () => {
    const w = newWeather(1)
    expect(w.dust).toBe(TUNING.dust.start)
    expect(w.rng).toBeGreaterThan(0)
  })
  it('stays in 0..1, is deterministic, and spends 50-70 % of a long run thick and some of it clear', () => {
    const a = newWeather(7), b = newWeather(7)
    let thick = 0, clear = 0, n = 0
    for (let i = 0; i < 100000; i++) {
      stepWeather(a, 1); stepWeather(b, 1)
      expect(a.dust).toBeGreaterThanOrEqual(0); expect(a.dust).toBeLessThanOrEqual(1)
      if (i % 10 === 0) { n++; if (a.dust >= 0.7) thick++; if (a.dust <= 0.2) clear++ }
    }
    expect(a).toEqual(b)
    expect(thick / n).toBeGreaterThan(0.5); expect(thick / n).toBeLessThan(0.75)
    expect(clear / n).toBeGreaterThan(0.03)
  })
  it('does nothing for dt 0 (time frozen)', () => {
    const w = newWeather(3), before = { ...w }
    stepWeather(w, 0)
    expect(w).toEqual(before)
  })
  it('round-trips through its saved text; garbage gives undefined', () => {
    const w = newWeather(5)
    for (let i = 0; i < 5000; i++) stepWeather(w, 1)
    const r = decodeWeather(encodeWeather(w))!
    expect(r.rng).toBe(w.rng); expect(r.dust).toBeCloseTo(w.dust, 4); expect(r.target).toBeCloseTo(w.target, 4)
    for (const bad of [undefined, null, '', 'x', '[]', '[2,0.5,0.5,10,5]', '[1,2,0.5,10,5]', '[1,0.5,0.5,10,0]', '{"a":1}', '[1,"a",0.5,10,5]']) expect(decodeWeather(bad as string)).toBeUndefined()
  })
  it('has a per-seed storage key', () => { expect(weatherKey(3)).not.toBe(weatherKey(4)) })
})
