// The ghost ship (Q267, Q293): a small state stepped by stepGhost, read by ghostView; no clock-keyed haunts any more.
import { describe, expect, it } from 'vitest'
import { dayMoments, daylightAt, noonTime } from '../src/sim/daylight.ts'
import { ghostPlan, ghostView, newGhostState, stepGhost, type GhostState } from '../src/sim/ghost.ts'
import { isOpen } from '../src/sim/routes.ts'
import { ghostSpotOf, sceneTime, SCENES } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { tier } from './soak.ts'

const G = TUNING.ghost, L = TUNING.day.length
const SEEDS = [1, 2, 3, 5, 7, 12]
const FAR = { x: 1e5, z: 1e5 } // a player nowhere near
const midnight = (day: number): number => day * L + dayMoments().midnight
const noon = (day: number): number => day * L + noonTime()
/** Runs a state from `t0` to `t1` in steps of `dt`, calling `each(t)` after each. */
function run(st: GhostState, seed: number, t0: number, t1: number, dt: number, each?: (t: number) => void, player = FAR): void {
  for (let t = t0; t < t1 - 1e-9; t += dt) { stepGhost(st, seed, t + dt, dt, player); each?.(t + dt) }
}
const see = (st: GhostState, seed: number, t: number, player = FAR) => ghostView(st, seed, daylightAt(t).night, player)
/** A state at the start of a haunt at night time `t`. */
function haunting(seed: number, t: number): GhostState { const st = newGhostState(); stepGhost(st, seed, t, 0, FAR); return st }
/** A state in the middle of its haunt (past the time fade-in), at night time `t`. */
function midHaunt(seed: number, t: number): GhostState { const st = haunting(seed, t); stepGhost(st, seed, t, G.hauntSeconds / 2, FAR); return st }

describe('the ghost ship', () => {
  it('is never there by day (noon of ten days, six seeds, stepped through every day)', () => {
    for (const seed of SEEDS) {
      const st = newGhostState()
      run(st, seed, noon(0), noon(10), 1, (t) => { if (daylightAt(t).night < G.nightMin) expect(see(st, seed, t), `${seed} ${t}`).toBeUndefined() })
    }
  })
  it('is ALWAYS there while it is night (every second of three nights, seeds 1-30 (SOAK; else 1-8): Pavel 2026-11-13), and the alpha curve fades with the night and with the distance', () => {
    for (let seed = 1; seed <= tier(8, 30); seed++) {
      const st = newGhostState()
      run(st, seed, noon(0), noon(3), 1, (t) => { if (daylightAt(t).night >= G.nightMin) expect(see(st, seed, t), `seed ${seed} t ${t}`).toBeDefined() })
    }
    const seed = 1, t = midnight(0), st = midHaunt(seed, t), g0 = see(st, seed, t)!
    expect(g0.alpha).toBeCloseTo(G.alpha, 6) // far away, deep night: the top alpha
    const at = (d: number): number | undefined => see(st, seed, t, { x: g0.x + d, z: g0.z })?.alpha
    expect(at(G.fadeFar)).toBeCloseTo(G.alpha, 6)
    expect(at(G.fadeFar + 100)).toBeCloseTo(G.alpha, 6)
    const mid = at((G.vanishNear + G.fadeFar) / 2)!
    expect(mid).toBeCloseTo(G.alpha / 2, 2)
    expect(at(G.vanishNear + 5)!).toBeGreaterThan(0)
    expect(at(G.vanishNear + 5)!).toBeLessThan(mid)
  })
  it('fades in with the night: rising to the top alpha, nothing below nightMin', () => {
    const seed = 1, st = newGhostState()
    let prev = 0, first: number | undefined
    run(st, seed, noon(0), noon(1), 1, (t) => {
      const g = see(st, seed, t)
      if (!g) return
      first ??= t
      if (t < first + 20) expect(g.alpha).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = g.alpha
      expect(g.alpha).toBeLessThanOrEqual(G.alpha + 1e-9)
    })
    expect(first).toBeDefined()
  })
  it('is deterministic, drifts in a straight line at the drift speed, and a new seed or haunt drifts elsewhere', () => {
    for (const seed of SEEDS) {
      const a = haunting(seed, midnight(2)), b = haunting(seed, midnight(2))
      expect(a).toEqual(b)
      const p0 = see(a, seed, midnight(2))!
      stepGhost(a, seed, midnight(2) + 10, 10, FAR)
      const p1 = see(a, seed, midnight(2) + 10)!
      if (ghostPlan(seed, 0).length >= 10 * G.speed) expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeCloseTo(10 * G.speed, 3)
    }
    expect(ghostPlan(1, 0)).not.toEqual(ghostPlan(2, 0))
    expect(ghostPlan(1, 0)).not.toEqual(ghostPlan(1, 1))
  })
  it('does not move while time is frozen (dt 0), however often it is stepped', () => {
    const seed = 1, st = haunting(seed, midnight(1)), copy = { ...st }
    for (let i = 0; i < 50; i++) stepGhost(st, seed, midnight(1), 0, FAR)
    expect(st).toEqual(copy)
  })
  it('banishes: once the player has been within vanishNear the ghost is gone for the rest of that haunt and returns, elsewhere, with the next one', () => {
    const seed = 1, t = midnight(0), st = midHaunt(seed, t), g = see(st, seed, t)!
    const near = { x: g.x + 50, z: g.z }
    expect(see(st, seed, t, near)).toBeDefined() // (a pure read: it does not banish)
    stepGhost(st, seed, t, 0, near)
    expect(st.banished).toBe(true)
    expect(see(st, seed, t, FAR)).toBeUndefined() // far again: still gone
    stepGhost(st, seed, t + 15, 15, FAR)
    expect(see(st, seed, t + 15)).toBeUndefined()
    stepGhost(st, seed, t + G.hauntSeconds + 1, G.hauntSeconds / 2 - 14, FAR) // the next haunt begins
    expect(st.n).toBe(1)
    const next = see(st, seed, t + G.hauntSeconds + 1)!
    expect(next).toBeDefined()
    expect(next.haunt).toBe(1)
    expect(next.alpha).toBeLessThan(0.1 * G.alpha) // (a new haunt fades in)
    expect(Math.hypot(next.x - g.x, next.z - g.z)).toBeGreaterThan(50)
    // a ghost passing a player who stays beyond vanishNear is never banished
    const st2 = midHaunt(seed, t)
    stepGhost(st2, seed, t, 0, { x: g.x + G.vanishNear + 20, z: g.z })
    expect(st2.banished).toBe(false)
    expect(see(st2, seed, t, { x: g.x + G.vanishNear + 20, z: g.z })).toBeDefined()
  })
  it('goes through haunts of hauntSeconds, each elsewhere, stays in the night, and ends with the day (the next night brings the next haunt)', () => {
    const seed = 1, st = newGhostState(), ns = new Set<number>()
    run(st, seed, noon(0), noon(1), 0.5, () => { if (st.active) ns.add(st.n) })
    expect(ns.size).toBeGreaterThanOrEqual(2) // a night is about 166 s: more than one haunt
    expect(st.active).toBe(false) // noon again
    const n = st.n
    run(st, seed, noon(1), midnight(1), 0.5)
    expect(st.active).toBe(true)
    expect(st.n).toBeGreaterThan(n)
  })
  it('drifts on open water: its whole path passes the open-water grid every 10 m, starts clear of the villages, and stays inside the world', () => {
    for (const seed of SEEDS) {
      const villages = placeVillages(seed)
      for (let n = 0; n < 6; n++) {
        const plan = ghostPlan(seed, n)
        expect(plan.length).toBeLessThanOrEqual(G.speed * G.hauntSeconds + 1e-6)
        for (const v of villages) expect(Math.hypot(v.cx - plan.x0, v.cz - plan.z0)).toBeGreaterThanOrEqual(G.villageClear)
        for (let s = 0; s <= plan.length; s += 10) expect(isOpen(seed, plan.x0 + plan.dx * s, plan.z0 + plan.dz * s), `${seed}/${n} @${s}`).toBe(true)
      }
    }
  })
})

describe('the ghost scene start (Q293)', () => {
  it('ghostSpotOf is `ahead` m along the drift of haunt 0, which is the haunt a fresh state starts at the scene\'s night', () => {
    const scene = SCENES.find((s) => s.start === 'ghost')!, t = sceneTime(scene)
    expect(daylightAt(t).night).toBeGreaterThanOrEqual(G.nightMin)
    const plan = ghostPlan(scene.seed, 0), got = ghostSpotOf(scene), ahead = scene.ghost!.ahead
    expect(got.x).toBeCloseTo(plan.x0 + plan.dx * ahead, 6)
    expect(got.z).toBeCloseTo(plan.z0 + plan.dz * ahead, 6)
    expect(got.heading).toBeCloseTo(Math.atan2(plan.dx, plan.dz), 9)
    const st = haunting(scene.seed, t), g = see(st, scene.seed, t, got)!
    expect(Math.hypot(g.x - got.x, g.z - got.z)).toBeCloseTo(ahead, 6)
  })
})

describe('the ghost never pops (2026-11-14)', () => {
  it('fades in over fadeIn and out over fadeOut of a haunt', () => {
    const seed = 1, t = midnight(0), st = haunting(seed, t)
    expect(see(st, seed, t)!.alpha).toBe(0)
    stepGhost(st, seed, t, G.fadeIn / 2, FAR)
    expect(see(st, seed, t)!.alpha).toBeCloseTo(G.alpha / 2, 6)
    stepGhost(st, seed, t, G.hauntSeconds - G.fadeOut / 2 - G.fadeIn / 2, FAR)
    expect(see(st, seed, t)!.alpha).toBeCloseTo(G.alpha / 2, 6)
  })
  it('a haunt that would begin within spawnClear of the player begins banished', () => {
    const seed = 1, t = midnight(0), p = ghostPlan(seed, 0), st = newGhostState()
    stepGhost(st, seed, t, 0, { x: p.x0 + 100, z: p.z0 + 100 })
    expect(st.banished).toBe(true)
    const far = newGhostState()
    stepGhost(far, seed, t, 0, { x: p.x0 + G.spawnClear + 200, z: p.z0 })
    expect(far.banished).toBe(false)
    const scene = newGhostState()
    stepGhost(scene, seed, t, 0, { x: p.x0 + 100, z: p.z0 }, { noSpawnClear: true })
    expect(scene.banished).toBe(false)
  })
  it('over 5 nights with a player sailing about, neither alpha nor position jumps while it shows', () => {
    const dt = 1 / 30
    for (const seed of [1, 2, 3, 7]) {
      const st = newGhostState(), player = { x: -300, z: 200 }
      let prev: { x: number; z: number; alpha: number } | undefined
      for (let t = noon(0); t < noon(5); t += dt) {
        const a = t * 0.05
        player.x = 800 * Math.cos(a) + 200 * Math.sin(a * 3.1); player.z = 800 * Math.sin(a * 1.3) // a path through the middle
        stepGhost(st, seed, t, dt, player)
        const g = ghostView(st, seed, daylightAt(t).night, player)
        if (g && prev) {
          expect(Math.abs(g.alpha - prev.alpha), `alpha ${seed} ${t}`).toBeLessThan(0.02)
          if (g.alpha > 0.05) expect(Math.hypot(g.x - prev.x, g.z - prev.z), `pos ${seed} ${t}`).toBeLessThanOrEqual(G.speed * dt * 1.5 + 1e-9)
        }
        prev = g ? { x: g.x, z: g.z, alpha: g.alpha } : undefined
      }
    }
  })
})
