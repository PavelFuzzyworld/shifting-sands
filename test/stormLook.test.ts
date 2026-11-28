import { describe, expect, it } from 'vitest'
import { daylightAt } from '../src/sim/daylight.ts'
import { dustedDaylight } from '../src/sim/dust.ts'
import { projectToShell, shadowsOffFor, stormDaylight, wallBright, wallRgb, wallShade } from '../src/sim/stormLook.ts'
import { TUNING } from '../src/sim/tuning.ts'

const K = TUNING.stormLook
const noon = (): ReturnType<typeof daylightAt> => daylightAt(TUNING.day.length * 0.5 - 20)
const lum = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!

describe('stormDaylight (Q558 S1: very strong inside)', () => {
  it('strength 0 returns the daylight itself (the old look, exactly); out-of-range strengths clamp', () => {
    const dl = dustedDaylight(noon(), 0.8, 40)
    expect(stormDaylight(dl, 0, 40)).toBe(dl)
    expect(stormDaylight(dl, -3, 40)).toBe(dl)
    expect(stormDaylight(dl, 9, 40)).toEqual(stormDaylight(dl, 1, 40))
  })
  it('at 1 the fog is gone 40-65 m from the ship (Pavel: you see about 40-60 m) and starts before that, whatever the weather dust', () => {
    for (const dust of [0, 0.3, 0.8, 1]) {
      const dl = dustedDaylight(noon(), dust, 40), st = stormDaylight(dl, 1, 40)
      expect(st.fogStart).toBeLessThan(st.fogEnd - 25)
      expect(st.fogEnd - 40).toBeGreaterThanOrEqual(40); expect(st.fogEnd - 40).toBeLessThanOrEqual(65) // (the far fog end, seen from the ship: about 40-60 m)
    }
  })
  it('never thins what the weather already did (the storm layer is on top of the dust)', () => {
    const heavy = dustedDaylight(noon(), 1, 40) // fog 60..210 from the camera
    for (const k of [0.2, 0.5, 1]) { const st = stormDaylight(heavy, k, 40); expect(st.fogStart).toBeLessThanOrEqual(heavy.fogStart); expect(st.fogEnd).toBeLessThanOrEqual(heavy.fogEnd) }
    // and a camera pole so long that the storm's pad would be OUTSIDE the weather's fog does not push it out
    const far = stormDaylight(heavy, 1, 400)
    expect(far.fogStart).toBeLessThanOrEqual(heavy.fogStart)
  })
  it('the light is about half as bright and brown; the sun, moon and stars are gone; the sky is the fog', () => {
    const dl = dustedDaylight(noon(), 0.8, 40), st = stormDaylight(dl, 1, 40)
    expect(lum(st.lightColor) / lum(dl.lightColor)).toBeGreaterThan(0.3); expect(lum(st.lightColor) / lum(dl.lightColor)).toBeLessThan(0.55)
    expect(st.lightColor[0] / st.lightColor[2]).toBeGreaterThan(dl.lightColor[0] / dl.lightColor[2]) // (browner: more red than blue than before)
    expect(st.sunAlpha).toBe(0); expect(st.moonAlpha).toBe(0); expect(st.starAlpha).toBe(0)
    st.skyTop.forEach((v, i) => { expect(v).toBeCloseTo(st.fog[i]!, 9); expect(st.skyHorizon[i]!).toBeCloseTo(st.fog[i]!, 9) })
    expect(st.skyRadius).toBeLessThanOrEqual(0.85 * st.fogStart)
    expect(lum(st.fog)).toBeLessThan(lum(dl.fog)) // (a darker ochre than the dust)
    expect(lum(st.ambientTop)).toBeLessThan(lum(dl.ambientTop))
  })
  it('grows smoothly with the strength: fog closes, light dims, sun fades', () => {
    const dl = dustedDaylight(noon(), 0.3, 40)
    let prev = stormDaylight(dl, 0.01, 40)
    for (let k = 0.1; k <= 1.001; k += 0.1) {
      const st = stormDaylight(dl, k, 40)
      expect(st.fogEnd).toBeLessThanOrEqual(prev.fogEnd + 1e-9); expect(lum(st.lightColor)).toBeLessThanOrEqual(lum(prev.lightColor) + 1e-9); expect(st.sunAlpha).toBeLessThanOrEqual(prev.sunAlpha + 1e-9)
      prev = st
    }
  })
  it('keeps the night dark: the ochre fog is scaled by the fog\'s own brightness', () => {
    const night = dustedDaylight(daylightAt(TUNING.day.length * 0.95), 0.8, 40), st = stormDaylight(night, 1, 40)
    expect(lum(st.fog)).toBeLessThan(lum(stormDaylight(dustedDaylight(noon(), 0.8, 40), 1, 40).fog) * 0.5)
  })
  it('does not change the daylight it is given', () => {
    const dl = dustedDaylight(noon(), 0.5, 40), copy = JSON.stringify(dl)
    stormDaylight(dl, 1, 40)
    expect(JSON.stringify(dl)).toBe(copy)
  })
})

describe('the wall\'s colours (Q580)', () => {
  it('shade: dark at the foot, light at the top, within 0..1 whatever the phase', () => {
    for (let ph = 0; ph < 6.3; ph += 0.3) { for (let r = 0; r < 6; r++) { const v = wallShade(r, 6, ph); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) } expect(wallShade(5, 6, ph)).toBeGreaterThan(wallShade(0, 6, ph)) }
    expect(wallShade(0, 6, 0)).not.toBe(wallShade(0, 6, 1.5)) // (it boils with the phase)
    expect(wallShade(0, 1, 0)).toBeGreaterThan(0)
  })
  it('rgb: by shade between the dark and the light brown, dimmed by the day\'s brightness; NOT the fog\'s colour', () => {
    const out: [number, number, number] = [0, 0, 0]
    expect(wallRgb(0, 1, out)).toBe(out)
    expect(out[0]).toBeCloseTo(K.wallDark[0], 9)
    wallRgb(1, 1, out); expect(out[2]).toBeCloseTo(K.wallLight[2], 9)
    wallRgb(1, 0.25, out); expect(out[0]).toBeCloseTo(K.wallLight[0] * 0.25, 9)
    const dl = dustedDaylight(noon(), 0.8, 40), fog = dl.fog
    wallRgb(0.5, wallBright(dl), out)
    expect(Math.abs(out[0] - fog[0]) + Math.abs(out[1] - fog[1]) + Math.abs(out[2] - fog[2])).toBeGreaterThan(0.15) // (a puff the colour of the fog was invisible: the Q580 bug)
    expect(wallBright(dl)).toBeLessThanOrEqual(1)
    expect(wallBright(dustedDaylight(daylightAt(TUNING.day.length * 0.95), 0.8, 40))).toBeLessThan(wallBright(dl))
  })
})

describe('projectToShell (the stars\' trick, Q580)', () => {
  it('puts a far puff on the sphere in the same direction with the same angular size; leaves a near one alone', () => {
    const p = { x: 600, y: 120, z: -300, size: 100 }
    const d0 = Math.hypot(p.x - 10, p.y - 5, p.z - 20)
    const ang0 = p.size / d0, ux = (p.x - 10) / d0, uy = (p.y - 5) / d0, uz = (p.z - 20) / d0
    projectToShell(p, 10, 5, 20, 50)
    const d1 = Math.hypot(p.x - 10, p.y - 5, p.z - 20)
    expect(d1).toBeCloseTo(50, 6)
    expect(p.size / d1).toBeCloseTo(ang0, 9)
    expect((p.x - 10) / d1).toBeCloseTo(ux, 9); expect((p.y - 5) / d1).toBeCloseTo(uy, 9); expect((p.z - 20) / d1).toBeCloseTo(uz, 9)
    const q = { x: 10, y: 5, z: 40, size: 3 }
    projectToShell(q, 10, 5, 20, 50)
    expect(q).toEqual({ x: 10, y: 5, z: 40, size: 3 })
    const z = { x: 1, y: 1, z: 1, size: 1 }
    projectToShell(z, 0, 0, 0, 0)
    expect(z).toEqual({ x: 1, y: 1, z: 1, size: 1 })
  })
})

describe('shadows in a storm (Q558 S1 review)', () => {
  it('off from 0.7 up, back on below 0.6, no flicker between', () => {
    expect(shadowsOffFor(0.5, false)).toBe(false); expect(shadowsOffFor(0.69, false)).toBe(false); expect(shadowsOffFor(0.7, false)).toBe(true)
    expect(shadowsOffFor(0.65, true)).toBe(true); expect(shadowsOffFor(0.6, true)).toBe(true); expect(shadowsOffFor(0.59, true)).toBe(false); expect(shadowsOffFor(0, true)).toBe(false)
  })
})
