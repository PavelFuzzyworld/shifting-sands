import { describe, expect, it } from 'vitest'
import { dayMoments, daylightAt, noonTime } from '../src/sim/daylight.ts'
import { ghostAt, ghostNightKeyAt, ghostPlan, hauntKey, nightKeyAt, nightStart, slotAt, slotStart } from '../src/sim/ghost.ts'
import { isOpen } from '../src/sim/routes.ts'
import { ghostSpotOf, sceneTime, SCENES } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'

const G = TUNING.ghost, L = TUNING.day.length
const SEEDS = [1, 2, 3, 5, 7, 12]
const FAR = { x: 1e5, z: 1e5 } // a player nowhere near
/** The time of midnight of game day `day` (the middle of night key `day`'s night, a little after the clock's midnight moment). */
const midnight = (day: number): number => day * L + dayMoments().midnight
/** Five seconds into the haunt that midnight of game day `day` belongs to (so a few seconds either way stay in the same haunt). */
const inHaunt = (day: number): number => { const t = midnight(day); return slotStart(nightKeyAt(t), slotAt(t)) + 5 }
const noon = (day: number): number => day * L + noonTime()
/** A player `d` m from the ghost's place at `t` (the ghost's own place is what ghostAt reports when seen from FAR). */
function ghostPlace(seed: number, t: number): { x: number; z: number } | undefined {
  const g = ghostAt(seed, t, FAR, new Set())
  return g ? { x: g.x, z: g.z } : undefined
}

describe('the ghost ship', () => {
  it('is never there by day (noon of ten days, six seeds)', () => {
    for (const seed of SEEDS) for (let day = 0; day < 10; day++) expect(ghostAt(seed, noon(day), FAR, new Set())).toBeUndefined()
  })
  it('is ALWAYS there while it is night (every haunt of every night, seeds 1-30 and several days: Pavel 2026-11-13), and the alpha curve fades with the night and with the distance', () => {
    for (let seed = 1; seed <= 30; seed++) for (let day = 0; day < 4; day++) {
      const key = nightKeyAt(midnight(day))
      for (let t = nightStart(key); t < nightStart(key) + L; t += 20) {
        if (daylightAt(t).night < G.nightMin + 0.01) continue
        expect(ghostAt(seed, t, FAR, new Set()), `seed ${seed} day ${day} t ${t}`).toBeDefined()
      }
    }
    // Pick a night that has one, and walk the player in.
    const seed = SEEDS.find((s) => ghostAt(s, midnight(0), FAR, new Set()))!
    const t = midnight(0), g0 = ghostAt(seed, t, FAR, new Set())!
    expect(daylightAt(t).night).toBeGreaterThanOrEqual(G.nightMin)
    expect(g0.alpha).toBeCloseTo(G.alpha, 6) // far away, deep night: the top alpha
    const at = (d: number): number | undefined => ghostAt(seed, t, { x: g0.x + d, z: g0.z }, new Set())?.alpha
    expect(at(G.fadeFar)).toBeCloseTo(G.alpha, 6)
    expect(at(G.fadeFar + 100)).toBeCloseTo(G.alpha, 6)
    const mid = at((G.vanishNear + G.fadeFar) / 2)!
    expect(mid).toBeCloseTo(G.alpha / 2, 2)
    expect(at(G.vanishNear + 5)!).toBeGreaterThan(0)
    expect(at(G.vanishNear + 5)!).toBeLessThan(mid)
    expect(at(G.vanishNear - 1)).toBeUndefined() // (inside: gone)
  })
  it('fades in with the night: nothing before night reaches nightMin, rising to the top alpha', () => {
    const seed = 1
    let first: number | undefined, prev = 0
    const key = nightKeyAt(midnight(0))
    for (let t = nightStart(key); t < nightStart(key) + L; t += 2) {
      const night = daylightAt(t).night
      const g = ghostAt(seed, t, FAR, new Set())
      if (night < G.nightMin) { expect(g).toBeUndefined(); continue }
      if (!g) continue
      first ??= t
      if (t < (first ?? 0) + 20) expect(g.alpha).toBeGreaterThanOrEqual(prev - 1e-9) // (monotone while it fades in)
      prev = g.alpha
      expect(g.alpha).toBeLessThanOrEqual(G.alpha + 1e-9)
    }
  })
  it('is at the same place for the same seed and time, in any order, and moves along a straight line at the drift speed', () => {
    for (const seed of SEEDS) {
      const a = ghostPlace(seed, inHaunt(2)), b = ghostPlace(seed, inHaunt(2))
      expect(a).toEqual(b)
      const c = ghostPlace(seed, inHaunt(2) + 10)
      if (a && c) expect(Math.hypot(c.x - a.x, c.z - a.z)).toBeCloseTo(10 * G.speed, 3)
    }
    // different seeds / nights drift elsewhere
    expect(ghostPlace(1, midnight(2))).not.toEqual(ghostPlace(2, midnight(2)))
    expect(ghostPlace(1, midnight(2))).not.toEqual(ghostPlace(1, midnight(3)))
  })
  it('belongs to one night key from sunset to the next sunset (the hours after midnight are the same night)', () => {
    const m = dayMoments()
    expect(nightKeyAt(m.sunset + 1)).toBe(nightKeyAt(L + m.sunrise - 1))
    expect(nightKeyAt(m.sunset + 1)).not.toBe(nightKeyAt(m.sunset + 1 + L))
  })
  it('banishes: once the player has been within vanishNear the ghost is gone for the rest of that haunt and returns, elsewhere, when the next haunt begins', () => {
    const seed = 1
    const t = inHaunt(0), g = ghostAt(seed, t, FAR, new Set())!, banished = new Set<number>()
    const near = { x: g.x + 50, z: g.z }
    expect(ghostAt(seed, t, near, banished)).toBeUndefined()
    expect(banished.has(g.nightKey)).toBe(true)
    // far again, later the same night: still gone
    expect(ghostAt(seed, t, FAR, banished)).toBeUndefined()
    expect(ghostAt(seed, t + 30, FAR, banished)).toBeUndefined()
    // the next haunt (hauntSeconds later) brings it back, somewhere else
    const key = nightKeyAt(t), slot = slotAt(t), t2 = slotStart(key, slot + 1) + 30
    const next = ghostAt(seed, t2, FAR, banished)!
    expect(next).toBeDefined()
    expect(next.nightKey).toBe(hauntKey(key, slot + 1))
    expect(Math.hypot(next.x - g.x, next.z - g.z)).toBeGreaterThan(50)
    // another night: free again
    expect(ghostAt(seed, midnight(1), FAR, banished)).toBeDefined()
    // a ghost passing a player who stays beyond vanishNear is never banished
    const far = new Set<number>()
    expect(ghostAt(seed, t, { x: g.x + G.vanishNear + 20, z: g.z }, far)).toBeDefined()
    expect(far.size).toBe(0)
  })
  it('drifts on open water: its whole path passes the open-water grid every 10 m, starts clear of the villages, and stays inside the world', () => {
    for (const seed of SEEDS) {
      const villages = placeVillages(seed)
      for (let day = 0; day < 5; day++) {
        const plan = ghostPlan(seed, nightKeyAt(midnight(day)), 1)
        expect(plan.length).toBeLessThanOrEqual(G.speed * G.hauntSeconds + 1e-6)
        for (const v of villages) expect(Math.hypot(v.cx - plan.x0, v.cz - plan.z0)).toBeGreaterThanOrEqual(G.villageClear)
        for (let s = 0; s <= plan.length; s += 10) expect(isOpen(seed, plan.x0 + plan.dx * s, plan.z0 + plan.dz * s), `${seed}/${day} @${s}`).toBe(true)
      }
    }
  })
  it('shows no stray ghost of the last night in the dusk before sunset: the dusk belongs to the coming night, which starts at its first haunt and the ghost fades in from there', () => {
    const m = dayMoments()
    for (let seed = 1; seed <= 10; seed++) for (let day = 1; day < 4; day++) {
      const sunset = day * L + m.sunset
      for (let t = sunset - 60; t < sunset; t += 0.5) {
        const g = ghostAt(seed, t, FAR, new Set())
        if (!g) continue
        const plan = ghostPlan(seed, nightKeyAt(sunset), 0)
        expect(g.nightKey).toBe(hauntKey(nightKeyAt(sunset), 0))
        expect([g.x, g.z]).toEqual([plan.x0, plan.z0]) // at the start of the coming night's first drift, not at the end of the last one
      }
    }
  })
})

describe('the ghost scene start uses the ghost\'s own night (reviewer 2026-11-13)', () => {
  it('ghostSpotOf follows ghostNightKeyAt, also at the times where it differs from nightKeyAt', () => {
    const scene = SCENES.find((s) => s.start === 'ghost')!
    const differ: number[] = []
    for (let t = 0; t < 2 * L && differ.length < 6; t += 30) if (nightKeyAt(t) !== ghostNightKeyAt(t)) differ.push(t)
    expect(differ.length, 'a dusk where the two keys differ').toBeGreaterThan(0)
    for (const t of differ) {
      const sc = { ...scene, time: { at: 'noon' as const, plus: t - dayMoments().noon } }
      expect(Math.abs(sceneTime(sc) - t), 'the scene starts at t').toBeLessThan(1e-6)
      const key = ghostNightKeyAt(t), slot = slotAt(t), plan = ghostPlan(scene.seed, key, slot)
      const got = ghostSpotOf(sc)
      if (!plan) { expect(got).toEqual({ x: 0, z: 0, heading: 0 }); continue }
      const s = Math.max(0, Math.min(plan.length, TUNING.ghost.speed * (t - slotStart(key, slot)))) + (scene.ghost?.ahead ?? 300)
      expect(got.x).toBeCloseTo(plan.x0 + plan.dx * s, 6)
      expect(got.z).toBeCloseTo(plan.z0 + plan.dz * s, 6)
      expect(got.heading).toBeCloseTo(Math.atan2(plan.dx, plan.dz), 9)
    }
  })
})
