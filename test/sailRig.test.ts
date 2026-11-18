import { describe, expect, it } from 'vitest'
import { buildMatrix, vec3 } from 'littlejsengine'
import { JIB_MAX, SKIFF_MAIN, rigMatrix } from '../src/render/sailRig.ts'
import { forward, right } from '../src/sim/axes.ts'

describe('sail rig (Q416)', () => {
  it('a positive angle swings the back of the sail out to starboard, about the pivot, for any heading', () => {
    for (const heading of [0, 1, 2.5, -2]) {
      const p = { x: 10, y: 2, z: -5, pitch: 0, heading, roll: 0 }, m = buildMatrix(vec3())
      const pivot = rigMatrix(p, 2, SKIFF_MAIN, 0.6, m).transformPoint(vec3(0, 0, 0))
      const back = rigMatrix(p, 2, SKIFF_MAIN, 0.6, m).transformPoint(vec3(0, 0, -1))
      const [rx, rz] = right(heading), [fx, fz] = forward(heading)
      expect((pivot.x - p.x) * fx + (pivot.z - p.z) * fz).toBeCloseTo(0.95) // the mast is 0.475 forward of the middle, at scale 2
      expect((back.x - pivot.x) * rx + (back.z - pivot.z) * rz).toBeGreaterThan(0.5) // out to starboard
      expect((back.x - pivot.x) * fx + (back.z - pivot.z) * fz).toBeLessThan(0) // still aft of the mast
    }
  })
})

describe('splitRig (Q416)', () => {
  it('puts the jib (and its tall aft edge) apart from the main and the mast hoops, each about its own pivot, double sided', async () => {
    const { Mesh, Color } = await import('littlejsengine')
    const { splitRig } = await import('../src/render/sailRig.ts')
    const tri = (pts: [number, number, number][]) => new Mesh().addTriangles(pts.map(([x, y, z]) => vec3(x, y, z)), [0, 1, 2])
    const sail = new Mesh()
    sail.combine(tri([[0, 1, -1], [0, 3, 0.4], [0, 1, 0.4]])) // main, aft of the mast
    sail.combine(tri([[0, 1.2, 0.67], [0, 3.6, 0.67], [0, 1.2, 0.67]])) // the jib's aft edge: tall, at z 0.67
    sail.combine(tri([[0, 1.2, 0.6], [0, 1.4, 0.67], [0, 1.2, 0.67]])) // a mast hoop: short
    sail.combine(tri([[0, 1, 0.8], [0, 3, 0.67], [0, 1, 1.9]])) // the jib
    sail.doubleSided = true
    const hull = tri([[0, 0, -1], [0, 0, 1], [1, 0, 0]])
    const r = splitRig({ name: 'water/boat-sail-a', mesh: hull, footprint: undefined as never, texture: undefined, parts: [{ name: 'boat-sail-a', mesh: hull, color: new Color() }, { name: 'sail', mesh: sail, color: new Color() }] })
    expect(r.sails).toHaveLength(2)
    const main = r.sails[0]!, jib = r.sails[1]!
    const count = (m: InstanceType<typeof Mesh>) => (m.indices?.length ?? m.points.length) / 3
    expect(count(main.mesh)).toBe(2)
    expect(count(jib.mesh)).toBe(2)
    expect(main.pivot.z).toBeCloseTo(0.475)
    expect(jib.pivot).toEqual({ x: 0, y: 1, z: 1.9 }) // the tack
    expect(jib.axis.y).toBeGreaterThan(0) // up the forestay, toward the head (y 3.6, z 0.67)
    expect(jib.axis.z).toBeLessThan(0)
    expect(jib.max).toBe(JIB_MAX)
    expect(Math.max(...jib.mesh.points.map((p) => p.z))).toBeCloseTo(0) // the pivot moved to the origin
    // The jib's head stays on its forestay at any angle; its foot swings out to starboard, no further than JIB_MAX.
    const p = { x: 0, y: 0, z: 0, pitch: 0, heading: Math.PI, roll: 0 }, m = buildMatrix(vec3())
    const headAt = (a: number) => rigMatrix(p, 1, jib, a, m).transformPoint(vec3(0, 3.6 - 1, 0.67 - 1.9))
    expect(headAt(0.5).x).toBeCloseTo(headAt(0).x)
    const foot = (a: number) => rigMatrix(p, 1, jib, a, m).transformPoint(vec3(0, 0, 0.67 - 1.9))
    expect(foot(5).x).toBeCloseTo(foot(JIB_MAX).x)
    expect(main.mesh.doubleSided && jib.mesh.doubleSided).toBe(true)
  })
})
