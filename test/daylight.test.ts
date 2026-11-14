import { describe, expect, it } from 'vitest'
import { todOfHour, clockColor, clockHours, dateLabel, dayOfYear, declinationOf, sunAzimuthOffset, sunPath, dayMoments, daylightAt, formatClock, lanternLevel, noonTime, shadowBiasFor, sunHeight, wrapDay, type RGB } from '../src/sim/daylight.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { gustAt, windAt, windField } from '../src/sim/wind.ts'
import { ENGINE_LIGHT_SLOTS, LIGHT_SLOTS_VILLAGE, distanceLevel, litVillages, villageLightPos } from '../src/sim/lanternLights.ts'
import { homeVillage } from '../src/sim/village.ts'
import { SCENES, sceneByName, sceneTime } from '../src/sim/testScenes.ts'

const lum = (c: RGB): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
const L = TUNING.day.length

describe('daylight', () => {
  it('has the sun on the horizon at sunrise and sunset, highest at noon, below it at midnight', () => {
    const m = dayMoments()
    expect(sunHeight(m.sunrise)).toBeCloseTo(0, 6)
    expect(sunHeight(m.sunset)).toBeCloseTo(0, 6)
    expect(sunHeight(m.noon)).toBeCloseTo(1, 6)
    expect(sunHeight(m.midnight)).toBeCloseTo(-0.367, 2)
    expect(m.sunrise).toBeLessThan(m.noon)
    expect(m.noon).toBeLessThan(m.sunset)
    expect(m.sunset).toBeLessThan(m.midnight)
  })
  it('noon reproduces the fixed lighting the game had before the day cycle (at an equinox: no axis tilt, so the path of day 1 is the old one)', () => {
    const tilt = TUNING.daylight.axisTilt
    TUNING.daylight.axisTilt = 0
    let d: ReturnType<typeof daylightAt>
    try { d = daylightAt(noonTime()) } finally { TUNING.daylight.axisTilt = tilt }
    const toSun = [-0.4, 0.8, 0.3], n = Math.hypot(...toSun)
    for (let i = 0; i < 3; i++) expect(d.lightDir[i]!).toBeCloseTo(toSun[i]! / n, 2)
    expect(d.lightColor).toEqual([1, 1, 1])
    expect(d.fogStart).toBe(150)
    expect(d.fogEnd).toBe(420)
    expect(d.night).toBe(0)
    expect(d.starAlpha).toBe(0)
  })
  it('is brighter by day than at night, in the light, the ambient and the sky', () => {
    const noon = daylightAt(noonTime()), mid = daylightAt(dayMoments().midnight)
    expect(lum(noon.lightColor)).toBeGreaterThan(lum(mid.lightColor))
    expect(lum(noon.ambientTop)).toBeGreaterThan(lum(mid.ambientTop))
    expect(lum(noon.skyHorizon)).toBeGreaterThan(lum(mid.skyHorizon) * 3)
    expect(lum(mid.ambientTop)).toBeGreaterThan(0.03) // never pitch black
    expect(mid.night).toBe(1)
    expect(mid.starAlpha).toBeGreaterThan(0.5)
    expect(mid.moonAlpha).toBeGreaterThan(0.9)
    expect(mid.sunAlpha).toBe(0)
  })
  it('is warm and orange at sunrise and sunset', () => {
    for (const t of [dayMoments().sunrise, dayMoments().sunset]) {
      const d = daylightAt(t)
      expect(d.lightColor[0]).toBeGreaterThan(d.lightColor[2] * 1.5)
      expect(d.skyHorizon[0]).toBeGreaterThan(d.skyHorizon[2])
    }
  })
  it('puts the moon opposite the sun, and shines the sun by day and the moon by night, never from below the minimum height', () => {
    for (let t = 0; t < L; t += 7) {
      const d = daylightAt(t)
      for (let i = 0; i < 3; i++) expect(d.moonDir[i]!).toBeCloseTo(-d.sunDir[i]!, 6)
      expect(Math.hypot(...d.lightDir)).toBeCloseTo(1, 6)
      expect(d.lightDir[1]).toBeGreaterThanOrEqual(TUNING.daylight.minLightHeight - 1e-9)
    }
    expect(daylightAt(noonTime()).lightDir[1]).toBeCloseTo(daylightAt(noonTime()).sunDir[1], 6)
    expect(daylightAt(dayMoments().midnight).lightDir[1]).toBeGreaterThan(0.2) // the moon is up
  })
  it('changes smoothly: no jump between neighbouring moments over a whole day, and the day wraps', () => {
    let prev = daylightAt(0)
    for (let t = 0.5; t <= L; t += 0.5) {
      const d = daylightAt(t)
      expect(Math.abs(lum(d.lightColor) - lum(prev.lightColor)), `t=${t}`).toBeLessThan(0.05)
      expect(Math.abs(lum(d.skyHorizon) - lum(prev.skyHorizon)), `t=${t}`).toBeLessThan(0.05)
      // The light swaps between the sun and the moon while it is dark (both faded to nothing), so the swing is only checked while there is light.
      if (lum(d.lightColor) > 0.01 || lum(prev.lightColor) > 0.01) expect(Math.hypot(d.lightDir[0] - prev.lightDir[0], d.lightDir[2] - prev.lightDir[2]), `t=${t}`).toBeLessThan(0.08)
      prev = d
    }
    expect(daylightAt(10).skyTop).toEqual(daylightAt(10 + L).skyTop)
    expect(daylightAt(-30).skyTop).toEqual(daylightAt(L - 30).skyTop)
    expect(wrapDay(-30)).toBe(L - 30)
  })
  it('lights the lanterns from the evening on, off by day', () => {
    expect(lanternLevel(daylightAt(noonTime()).night)).toBe(0)
    expect(lanternLevel(daylightAt(TUNING.day.duskStart - 20).night)).toBe(0)
    expect(lanternLevel(daylightAt(dayMoments().sunset).night)).toBeGreaterThan(0)
    expect(lanternLevel(daylightAt(dayMoments().midnight).night)).toBe(1)
    expect(lanternLevel(daylightAt(dayMoments().sunrise + 30).night)).toBe(0)
  })
  it('keeps the fog thinner (starting nearer) at night than by day, with the sun, moon and stars always inside it', () => {
    expect(TUNING.daylight.fogStartNight).toBeLessThan(TUNING.daylight.fogStartDay)
    expect(daylightAt(dayMoments().midnight).fogStart).toBe(TUNING.daylight.fogStartNight)
    expect(TUNING.daylight.skyRadius).toBeLessThan(TUNING.daylight.fogStartNight) // else the fog would wash them out
  })
  it('has a clock that reads 06:00 at sunrise, 12:00 at noon, 18:00 at sunset, midnight in the middle of the night', () => {
    const m = dayMoments()
    expect(formatClock(m.sunrise)).toBe('06:00')
    expect(formatClock(noonTime())).toBe('12:00')
    expect(formatClock(m.sunset)).toBe('18:00')
    expect(formatClock(m.midnight - 0.01)).toBe('23:59')
    let prev = clockHours(0)
    for (let t = 1; t < m.midnight; t++) { const h = clockHours(t); expect(h).toBeGreaterThanOrEqual(prev); prev = h }
    expect(clockHours(0)).toBeGreaterThan(3)
    expect(clockHours(0)).toBeLessThan(6)
  })
  it('colours the HUD clock white by day, gold at dusk, blue at night', () => {
    const noon = clockColor(noonTime()), dusk = clockColor(dayMoments().sunset), night = clockColor(dayMoments().midnight)
    expect(noon).toEqual([1, 1, 1])
    expect(dusk[0]).toBeGreaterThan(dusk[2] + 0.2)
    expect(night[2]).toBeGreaterThan(night[0] + 0.2)
  })
})

describe('gusts', () => {
  it('are deterministic, in 0..1, and the wind speed stays within base + strength', () => {
    for (let i = 0; i < 300; i++) {
      const x = (i * 37) % 700 - 350, z = (i * 91) % 700 - 350, t = i * 1.7
      const g = gustAt(3, x, z, t)
      expect(g).toBeGreaterThanOrEqual(0)
      expect(g).toBeLessThanOrEqual(1)
      expect(gustAt(3, x, z, t)).toBe(g)
      const w = windField(3, x, z, t), b = windAt(3, x, z, t)
      expect(w.dx).toBe(b.dx)
      expect(w.speed).toBeGreaterThanOrEqual(b.speed)
      expect(w.speed).toBeLessThanOrEqual(b.speed + TUNING.gust.strength + 1e-9)
    }
  })
  it('vary over space (some places are in a gust, some not) and sweep along: a spot in a gust later has it elsewhere downwind', () => {
    let inGust = 0, calm = 0
    for (let i = 0; i < 400; i++) { const g = gustAt(1, (i * 53) % 900 - 450, (i * 29) % 900 - 450, 70); if (g > 0.3) inGust++; if (g < 0.02) calm++ }
    expect(inGust).toBeGreaterThan(10)
    expect(calm).toBeGreaterThan(50)
    // Points that are in a gust at t0: the gust is better found at the point moved downwind by speed * dt than where it was.
    let moved = 0, stayed = 0, n = 0
    for (let i = 0; i < 600; i++) {
      const x = (i * 53) % 900 - 450, z = (i * 29) % 900 - 450, t0 = 70, dt = 2
      const g0 = gustAt(1, x, z, t0)
      if (g0 < 0.5) continue
      const w = windAt(1, 0, 0, t0 + dt / 2)
      moved += Math.abs(gustAt(1, x + w.dx * TUNING.gust.speed * dt, z + w.dz * TUNING.gust.speed * dt, t0 + dt) - g0)
      stayed += Math.abs(gustAt(1, x, z, t0 + dt) - g0)
      n++
    }
    expect(n).toBeGreaterThan(5)
    expect(moved / n).toBeLessThan(stayed / n)
  })
})

describe('lanterns and scenes', () => {
  it('every village has lanterns (towers, gate, pier), all above the ground pad and inside a sane distance of the village', () => {
    const v = homeVillage(1)
    expect(v.lanterns.length).toBeGreaterThanOrEqual(8)
    for (const l of v.lanterns) {
      expect(l.y).toBeGreaterThan(TUNING.village.baseHeight)
      expect(Math.hypot(l.x - v.cx, l.z - v.cz)).toBeLessThan(40)
    }
  })
  it('a village has one real light over its centre, and the village pool leaves most engine slots free', () => {
    const v = homeVillage(1)
    const p = villageLightPos(v)
    expect(p.x).toBe(v.cx)
    expect(p.z).toBe(v.cz)
    const base = v.lanterns.slice(0, 9) // towers, gate, pier: the dressing's low glows come after and must not lower the light (Q277)
    expect(v.lightY).toBeCloseTo(base.reduce((s, l) => s + l.y, 0) / base.length, 9)
    expect(p.y).toBeCloseTo(v.lightY + 6, 9)
    expect(v.lanterns.length).toBeGreaterThan(9)
    expect(villageLightPos(v)).toEqual(p) // fixed: no ship position involved
    expect(LIGHT_SLOTS_VILLAGE).toBe(2) // changing the village budget is a decision: update decisions.md too
    expect(ENGINE_LIGHT_SLOTS - LIGHT_SLOTS_VILLAGE).toBeGreaterThanOrEqual(6) // room for the ship's lights, torches, pirates
  })
  it('the light level falls monotonically with the ship\'s distance: full near, nothing far, never a jump; neighbouring villages cross-fade', () => {
    expect(distanceLevel(0)).toBe(1)
    expect(distanceLevel(TUNING.lantern.lightFull)).toBe(1)
    expect(distanceLevel(TUNING.lantern.lightFar)).toBe(0)
    expect(distanceLevel(1000)).toBe(0)
    let prev = 1
    for (let d = 0; d <= 260; d += 1) { const l = distanceLevel(d); expect(l).toBeLessThanOrEqual(prev + 1e-12); expect(prev - l).toBeLessThan(0.06); prev = l }
    const A = { cx: 0, cz: 0, lanterns: [] }, B = { cx: 350, cz: 0, lanterns: [] }
    // Sailing from A to B: the lit set changes only through levels that move smoothly (A fades out as B fades in; the two nearest are kept).
    let last = new Map<unknown, number>()
    for (let x = -50; x <= 400; x += 1) {
      const lit = litVillages([A, B], x, 0)
      expect(lit.length).toBeLessThanOrEqual(2)
      const now = new Map(lit.map((e) => [e.village, e.level] as const))
      for (const v of [A, B]) expect(Math.abs((now.get(v) ?? 0) - (last.get(v) ?? now.get(v) ?? 0))).toBeLessThan(0.06)
      last = now
    }
    expect(litVillages([A, B], 175, 0).length).toBe(Math.min(2, LIGHT_SLOTS_VILLAGE)) // both lit between them
    const C = { cx: 175, cz: 100, lanterns: [] }, D = { cx: 175, cz: -100, lanterns: [] }
    const four = litVillages([A, B, C, D], 175, 0) // all four within 200 m: only the LIGHT_SLOTS_VILLAGE strongest are kept, strongest first
    expect(four.length).toBe(LIGHT_SLOTS_VILLAGE)
    expect(four.every((e) => e.level > 0)).toBe(true)
    expect(four[0]!.level).toBeGreaterThanOrEqual(four[1]!.level)
  })
  it('the old scenes start at noon; the new ones have their own times, and every time is inside the day', () => {
    for (const s of SCENES) {
      expect(sceneTime(s), s.name).toBeGreaterThanOrEqual(0)
      expect(sceneTime(s), s.name).toBeLessThan(L)
    }
    for (const n of ['drive-flat', 'village-home', 'rim', 'rocks']) expect(sceneTime(sceneByName(n)!)).toBe(noonTime())
    const t = (n: string): number => sceneTime(sceneByName(n)!)
    expect(daylightAt(t('dawn')).night).toBeLessThan(0.5)
    expect(daylightAt(t('dawn')).height).toBeGreaterThan(0)
    expect(daylightAt(t('dawn')).height).toBeLessThan(0.3)
    expect(daylightAt(t('dusk')).height).toBeGreaterThan(0)
    expect(daylightAt(t('dusk')).height).toBeLessThan(0.3)
    expect(daylightAt(t('night-village')).night).toBe(1)
    expect(t('noon')).toBe(noonTime())
  })
  it('the clock keeps rising across midnight (00:00 -> the start of the next day) with no jump', () => {
    const m = dayMoments()
    expect(formatClock(m.midnight + 1)).toMatch(/^00:0\d$/)
    expect(formatClock(m.midnight + 3)).toBe('00:13')
    expect(formatClock(m.midnight + 20)).toBe('01:30')
    let prev = clockHours(m.midnight - 5)
    for (let t = m.midnight - 5; t < m.midnight + 60; t += 1) {
      const h = (clockHours(t) + 24 * (t > m.midnight ? 1 : 0))
      expect(h).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = h
    }
    let last = -1
    for (let t = m.midnight + 1; t < TUNING.day.length; t += 1) { const h = clockHours(t); expect(h).toBeGreaterThan(last); last = h } // rises from midnight to the end of the day
    const end = clockHours(TUNING.day.length - 0.01), start = clockHours(0)
    expect(start).toBeGreaterThan(3.5)
    expect(start).toBeLessThan(4.5)
    expect(end).toBeLessThan(start + 1e-6 + 0.2) // the day ends where the next one begins: about 04:00
    expect(end).toBeGreaterThan(3.5)
  })
})

describe('shadowBiasFor (shadow bias by light height)', () => {
  it('is the base at a high sun, grows toward the horizon up to base x (1 + lowSun), and never shrinks', () => {
    expect(shadowBiasFor(0.0006, 1, [0, 0.85, 0.527])).toBeCloseTo(0.0006, 5) // noon (58 degrees)
    expect(shadowBiasFor(0.0006, 1, [0, 1, 0])).toBeCloseTo(0.0006, 5) // straight up
    expect(shadowBiasFor(0.0006, 1, [1, 0.15, 0])).toBeGreaterThan(0.0011) // near the horizon
    expect(shadowBiasFor(0.0006, 1, [1, 0, 0])).toBeCloseTo(0.0012, 5)
    expect(shadowBiasFor(0.0006, 0, [1, 0.05, 0])).toBeCloseTo(0.0006, 5) // lowSun 0 turns it off
  })
})

describe('the sun takes a different path every day (Q264)', () => {
  it('day 1 is Feb 12 and day 2 is May 29 (Pavel), and the dates go on 106 days at a time', () => {
    expect(dayOfYear(0)).toBe(43); expect(dateLabel(0)).toBe('Feb 12')
    expect(dayOfYear(1)).toBe(149); expect(dateLabel(1)).toBe('May 29')
    expect(dateLabel(2)).toBe('Sep 12')
    for (let d = 0; d < 30; d++) { expect(dayOfYear(d)).toBeGreaterThanOrEqual(1); expect(dayOfYear(d)).toBeLessThanOrEqual(365) }
  })
  it('the declination follows the seasons: about -23 degrees on Dec 21, +23 on Jun 21, near 0 at the equinoxes', () => {
    expect(declinationOf(355) * 180 / Math.PI).toBeCloseTo(-23.44, 0)
    expect(declinationOf(172) * 180 / Math.PI).toBeCloseTo(23.44, 0)
    expect(Math.abs(declinationOf(80)) * 180 / Math.PI).toBeLessThan(2)
  })
  it('the noon sun is lower and its arc narrower on Feb 12 than on May 29', () => {
    const feb = sunPath(0), may = sunPath(1)
    expect(feb.noonAltitude * 180 / Math.PI).toBeCloseTo(43.7, 0)
    expect(may.noonAltitude * 180 / Math.PI).toBeCloseTo(79.6, 0)
    expect(feb.sweepHalf).toBeLessThan(Math.PI / 2); expect(may.sweepHalf).toBeGreaterThan(Math.PI / 2)
    expect(daylightAt(noonTime()).sunDir[1]).toBeLessThan(daylightAt(noonTime() + L).sunDir[1])
  })
  it('the six days of a run are all different', () => {
    const alts = [0, 1, 2, 3, 4, 5].map((d) => Math.round(sunPath(d).noonAltitude * 1000))
    expect(new Set(alts).size).toBe(6)
  })
  it('the sun is up between sunrise and sunset and down outside them, every day', () => {
    const m = dayMoments()
    for (let d = 0; d < 6; d++) {
      expect(daylightAt(d * L + m.noon).sunDir[1]).toBeGreaterThan(0.5)
      expect(daylightAt(d * L + m.sunrise + 5).sunDir[1]).toBeGreaterThan(0)
      expect(daylightAt(d * L + m.sunset - 5).sunDir[1]).toBeGreaterThan(0)
      expect(daylightAt(d * L + m.midnight).sunDir[1]).toBeLessThan(0)
    }
  })
  it('the compass angle only ever increases through a day and goes once round, with no jump at the day change', () => {
    for (const d of [0, 1, 4]) {
      const sw = sunPath(d).sweepHalf
      let prev = sunAzimuthOffset(0, sw), total = 0
      for (let t = 1; t <= L; t++) { const o = sunAzimuthOffset(t % L, sw) + (t === L ? 2 * Math.PI : 0); expect(o).toBeGreaterThanOrEqual(prev - 1e-9); total += o - prev; prev = o }
      expect(total).toBeCloseTo(2 * Math.PI, 5)
    }
    for (let d = 0; d < 5; d++) {
      const a = daylightAt((d + 1) * L - 0.01).sunDir, b = daylightAt((d + 1) * L + 0.01).sunDir
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.01)
    }
  })
})


describe('todOfHour', () => {
  it('is the inverse of clockHours, on any day, including the hours after midnight', () => {
    for (const day of [0, 1, 5]) for (let h = 0; h <= 24; h += 0.5) expect(((clockHours(todOfHour(day, h)) - h) % 24 + 24) % 24 < 1e-6 || ((clockHours(todOfHour(day, h)) - h) % 24 + 24) % 24 > 24 - 1e-6).toBe(true)
    expect(todOfHour(2, 12)).toBeCloseTo(2 * L + noonTime(), 6)
    expect(todOfHour(2, 0)).toBeLessThan(todOfHour(2, 24))
  })
})
