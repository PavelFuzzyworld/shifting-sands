import { afterEach, describe, expect, it } from 'vitest'
import { addColliders, buildHash } from '../src/sim/collision.ts'
import { newOcclusion, occludeCamera } from '../src/sim/cameraOcclusion.ts'
import { rockExtent } from '../src/sim/islands.ts'
import { layoutTile } from '../src/sim/props.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { getWorld } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'

afterEach(() => setPads([]))
const T = TUNING.props.tile

describe('camera occlusion (Q228: the camera never goes under the ship)', () => {
  it('scripted laps INSIDE the wall of rock islands and between the giants and the wall (seeds 1-6, both ways, two pitches), the camera truly behind the ship: never inside a rock circle below its top (bar the minimum-distance clamp), steps of a few metres, the floor above the ship while pulled in, no zigzag', () => {
    const K = TUNING.camera
    let frames = 0, pulled = 0, inside = 0, worstStep = 0, zigzag = 0, minAbove = Infinity
    for (let seed = 1; seed <= 6; seed++) {
      const w = getWorld(seed), cs = w.villages.map((v) => v.village)
      setPads(w.pads)
      for (const isl of w.islands.filter((o) => o.kind === 'rock')) {
        const hash = buildHash([])
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) addColliders(hash, layoutTile(seed, Math.floor(isl.x / T) + dx, Math.floor(isl.z / T) + dz, cs).colliders)
        const circles = hash.all.filter((c) => c.r >= K.occlusionMinRadius && Math.hypot(c.x - isl.x, c.z - isl.z) < isl.radius * 1.3)
        // the free band between the giants' circles and the wall's: rings at 55 % and 75 % of the way out
        let wallIn = Infinity, giantOut = 0
        for (const c of circles) { const d = Math.hypot(c.x - isl.x, c.z - isl.z); if (d > isl.radius * 0.6) wallIn = Math.min(wallIn, d - c.r); else giantOut = Math.max(giantOut, d + c.r) }
        void rockExtent
        for (const ring of [giantOut + (wallIn - giantOut) * 0.5, wallIn - 6]) for (const dir of [1, -1]) for (const pitch of [K.pitchMin, 0.45]) {
          const st = newOcclusion()
          let prev: { x: number; y: number; z: number } | undefined, prevOcc = 1, prevDelta = 0
          for (let k = 0; k < 2 * Math.PI * ring / 0.25; k++) { // 0.25 m a frame = 15 m/s
            const a = dir * k * 0.25 / ring
            const sx = isl.x + Math.cos(a) * ring, sz = isl.z + Math.sin(a) * ring
            if (circles.some((c) => Math.hypot(sx - c.x, sz - c.z) < c.r + 2.2)) { prev = undefined; continue } // the ship cannot be here
            const heading = Math.atan2(-dir * -Math.sin(a), -dir * Math.cos(a)) // forward = (-sin h, -cos h) = the tangent of travel
            const pv = { x: sx, y: heightAt(seed, sx, sz) - TUNING.ship.sink + 1, z: sz }
            // the engine's camera: offset (sin yaw, cos yaw) x L, yaw = the ship's heading: behind the ship
            const L = K.distance
            const p = { x: pv.x + Math.sin(heading) * Math.cos(pitch) * L, y: pv.y + Math.sin(pitch) * L, z: pv.z + Math.cos(heading) * Math.cos(pitch) * L }
            const oy0 = p.y - pv.y
            occludeCamera(hash, st, pv, p)
            const pole = Math.hypot(p.x - pv.x, p.y - pv.y, p.z - pv.z)
            frames++
            if (st.occl < 0.999) pulled++
            // the floor above the ship while pulled in (fading in), none otherwise
            const above = p.y - pv.y
            if (st.occl >= 0.999) expect(above).toBeCloseTo(oy0, 9)
            else minAbove = Math.min(minAbove, above - Math.min(oy0, K.minHeightAboveShip * Math.min(1, (1 - st.occl) / 0.15)))
            // never inside a rock circle below its top, except when the pole is at the minimum-distance clamp
            if (pole > K.occlusionMinDistance + 0.5 && circles.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r && p.y < c.top!)) inside++
            if (prev) worstStep = Math.max(worstStep, Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z))
            const delta = st.occl - prevOcc
            if (Math.abs(delta) > 0.05 && Math.abs(prevDelta) > 0.05 && Math.sign(delta) !== Math.sign(prevDelta)) zigzag++
            prev = { ...p }; prevOcc = st.occl; prevDelta = delta
          }
        }
      }
    }
    expect(frames).toBeGreaterThan(20000)
    expect(pulled, 'the laps are pulled in by the rocks at times').toBeGreaterThan(200)
    expect(minAbove, 'the camera is at least the floor (or its own height, if lower) above the ship while pulled in').toBeGreaterThanOrEqual(-1e-9)
    expect(inside, 'frames with the camera inside a rock circle').toBeLessThanOrEqual(Math.ceil(frames * 0.001))
    expect(worstStep, 'the camera moves a few metres at most per frame').toBeLessThanOrEqual(6)
    expect(zigzag, 'occlusion flipping up and down').toBeLessThanOrEqual(Math.ceil(frames * 0.001))
  })
  it('a pulled-in camera keeps its height instead of diving with the pole, and the normal camera is untouched: a rock between a 40 m pole at the lowest pitch and the ship leaves the camera at least occlusionMinHeight above (or its natural height, if lower); close zoom at the lowest pitch is left alone', () => {
    const K = TUNING.camera
    const hash = buildHash([{ x: 0, z: -20, r: 10, kind: 'rock', top: 100 }])
    const st = newOcclusion()
    const pv = { x: 0, y: 0, z: 0 }
    let p = { x: 0, y: 0, z: 0 }
    for (let i = 0; i < 120; i++) { p = { x: 0, y: Math.sin(0.1) * 40, z: -Math.cos(0.1) * 40 }; occludeCamera(hash, st, pv, p) } // pole through the rock
    expect(st.occl).toBeLessThan(0.65) // 40 m pole, 24 m floor (Q229) = 0.6
    expect(p.y).toBeGreaterThanOrEqual(Math.min(Math.sin(0.1) * 40, K.occlusionMinHeight) - 1e-9)
    expect(p.y).toBeGreaterThanOrEqual(K.minHeightAboveShip)
    expect(Math.hypot(p.x, p.y, p.z)).toBeGreaterThanOrEqual(K.occlusionMinDistance - 1e-6)
    // released: slowly back to the full pole
    for (let i = 0; i < 600; i++) { p = { x: 0, y: Math.sin(0.1) * 40, z: 40 * Math.cos(0.1) }; occludeCamera(hash, st, pv, p) }
    expect(st.occl).toBeGreaterThan(0.99)
    // no rock: distanceMin 10 at pitchMin 0.1 stays exactly where the engine put it (1 m above the pivot)
    const q = { x: 0, y: Math.sin(K.pitchMin) * K.distanceMin, z: K.distanceMin }
    const before = { ...q }
    occludeCamera(buildHash([]), newOcclusion(), pv, q)
    expect(q).toEqual(before)
  })
})
