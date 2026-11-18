import { describe, expect, it } from 'vitest'
import { clearAt, cloudsNear, type Tunnel } from '../src/sim/startStorm.ts'

const t: Tunnel = { ax: 0, az: 0, bx: 0, bz: 200, near: 14, far: 60, soft: 20 }

describe('start storm (Q383)', () => {
  it('the tunnel from the boat to the village is clear, outside it is cloud, with a soft edge', () => {
    expect(clearAt(t, 0, 0)).toBe(1) // the boat
    expect(clearAt(t, 0, 200)).toBe(1) // the village centre
    expect(clearAt(t, 50, 190)).toBe(1) // the village is wide: inside near its end
    expect(clearAt(t, 50, 10)).toBe(0) // beside the boat: cloud
    expect(clearAt(t, 0, -60)).toBe(0) // behind the boat
    const edge = clearAt(t, 24, 0)
    expect(edge).toBeGreaterThan(0); expect(edge).toBeLessThan(1)
  })
  it('clouds fill the area round the camera but none stand in the tunnel; they are fixed in the world', () => {
    const a = cloudsNear(t, 0, 100, 200, 20, 30, 6, () => 0).map((c) => ({ ...c }))
    expect(a.length).toBeGreaterThan(50)
    for (const c of a) expect(clearAt(t, c.x, c.z)).toBeLessThan(0.98)
    const b = cloudsNear(t, 5, 100, 200, 20, 30, 6, () => 0)
    const key = (c: { x: number; z: number }): string => `${c.x.toFixed(3)},${c.z.toFixed(3)}`
    const shared = new Set(a.map(key))
    expect(b.filter((c) => shared.has(key(c))).length).toBeGreaterThan(a.length * 0.8)
  })
})
