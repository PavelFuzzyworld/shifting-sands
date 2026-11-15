import { describe, expect, it } from 'vitest'
import { createJumpWatch } from '../src/sim/jumpWatch.ts'

describe('jump watch', () => {
  it('ignores the first sight and smooth motion, reports a teleport', () => {
    const w = createJumpWatch(), view = { x: 0, z: 0 }
    for (let i = 0; i < 100; i++) expect(w.observe('a', i * 0.5, 0, 1 / 60, 30, { view })).toBeUndefined()
    const j = w.observe('a', 500, 0, 1 / 60, 30, { view, time: 7 })
    expect(j).toBeDefined()
    expect(j!.dist).toBeGreaterThan(400)
    expect(j!.atTime).toBe(7)
    expect(w.counts()).toEqual({ total: 1, inView: 1 }) // (it started 50 m from the camera)
  })
  it('allows up to max(vmax*dt*K, slack) and no more', () => {
    const w = createJumpWatch()
    w.observe('a', 0, 0, 1, 10)
    expect(w.observe('a', 25, 0, 1, 10)).toBeUndefined() // 25 = 10*1*2.5
    expect(w.observe('a', 25 + 26, 0, 1, 10)).toBeDefined()
    w.observe('b', 0, 0, 0, 10)
    expect(w.observe('b', 3, 0, 0, 10)).toBeUndefined() // slack 3 m, dt 0
    expect(w.observe('b', 7, 0, 0, 10)).toBeDefined()
  })
  it('respawn and reset make the next observation legitimate, once', () => {
    const w = createJumpWatch()
    w.observe('a', 0, 0, 1 / 60, 5)
    w.respawn('a')
    expect(w.observe('a', 900, 0, 1 / 60, 5)).toBeUndefined()
    expect(w.observe('a', 1900, 0, 1 / 60, 5)).toBeDefined()
    w.reset()
    expect(w.observe('a', 0, 0, 1 / 60, 5)).toBeUndefined()
  })
  it('inView is only for jumps near the view, and the log keeps the last N', () => {
    const w = createJumpWatch(3), view = { x: 0, z: 0 }
    w.observe('far', 5000, 5000, 1, 1)
    expect(w.observe('far', 8000, 5000, 1, 1, { view })!.inView).toBe(false)
    for (let i = 1; i <= 5; i++) w.observe('far', 8000 + i * 1000, 5000, 1, 1, { view })
    expect(w.log()).toHaveLength(3)
    expect(w.counts()).toEqual({ total: 6, inView: 0 })
    w.observe('near', 200, 0, 1, 1)
    expect(w.observe('near', 2000, 0, 1, 1, { view })!.inView).toBe(true) // start within 300 m
  })
})
