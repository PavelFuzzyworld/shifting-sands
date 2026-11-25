// Q681 slice 2: rocks stand on the ground's floor (the lowest the drifting dunes ever leave it). A passing crest buries a rock's
// mound (its circles stop counting, `buried`) and a trough uncovers it again; the rock and its colliders never move.
import { describe, expect, it } from 'vitest'
import { layoutTile, type PropTile } from '../src/sim/props.ts'
import { buildHash, buried, resolveShip } from '../src/sim/collision.ts'
import { newShip } from '../src/sim/shipPhysics.ts'
import { moundOf } from '../src/sim/mounds.ts'
import { groundFloorAt, heightAt, heightAtTime, heightParts, setPads, withSandTime } from '../src/sim/terrain.ts'
import { getWorld } from '../src/sim/world.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { TUNING } from '../src/sim/tuning.ts'

const SEED = 1
const PERIOD_T = TUNING.terrain.duneWavelength / TUNING.sand.driftPerDay * TUNING.day.length
const isRock = (k: string): boolean => k === 'rocks' || k === 'rocksSand' || k === 'kitRock' || k === 'kitSolid'
const TILES = [-3, -2, -1, 0, 1, 2]
const WIDE = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]

/** The rocks of a tile with their colliders, as plain data. */
function rocksOf(t: PropTile): unknown[] {
  return t.props.filter((p) => isRock(p.kind)).map((p) => ({ p, cols: t.colliders.filter((_, k) => t.solidProps[k] === p) }))
}

describe('Q681 slice 2: rocks on the floor', () => {
  const world = getWorld(SEED), centres = world.villages.map((v) => v.village)

  it('the rocks, their mounds and their colliders are the same whatever the sand time', () => {
    setPads(world.pads)
    try {
      let rocks = 0
      for (const tx of TILES) for (const tz of TILES) {
        const rest = layoutTile(SEED, tx, tz, centres)
        const later = withSandTime(PERIOD_T * 0.37, () => layoutTile(SEED, tx, tz, centres))
        expect(rocksOf(later)).toEqual(rocksOf(rest))
        expect(later.mounds).toEqual(rest.mounds)
        rocks += rocksOf(rest).length
      }
      expect(rocks).toBeGreaterThan(10)
    } finally { setPads([]) }
  })

  it('on drifting ground a crest buries a mound circle and a trough uncovers it; the rock itself stays solid', () => {
    setPads(world.pads)
    try {
      let mounds = 0, both = 0, rockBuried = 0
      for (const tx of WIDE) for (const tz of WIDE) {
        const t = layoutTile(SEED, tx, tz, centres)
        t.colliders.forEach((c, k) => {
          const p = t.solidProps[k]!
          if (p.kind !== 'rocks' && p.kind !== 'rocksSand' || c.top === undefined) return
          if (heightParts(SEED, c.x, c.z).gainMove < 0.5) return // (only drifting ground)
          const rockTop = p.y + MODEL_FOOTPRINTS[p.model]!.size[1] * p.scale!
          let wasBuried = false, wasSolid = false
          for (let s = 0; s < PERIOD_T; s += PERIOD_T / 64) {
            const ground = (x: number, z: number): number => heightAtTime(SEED, x, z, s)
            if (buried(c, ground, c.x, c.z)) wasBuried = true; else wasSolid = true
          }
          if (c.top < rockTop - 1e-9) { mounds++; if (wasBuried && wasSolid) both++ } else if (wasBuried) rockBuried++
        })
      }
      expect(mounds).toBeGreaterThan(10)
      expect(both / mounds).toBeGreaterThan(0.3) // a good share of the mound circles on open dunes come and go with the crests
      expect(rockBuried).toBe(0) // the big rocks stand taller than any crest
    } finally { setPads([]) }
  })

  it('at sand time 0 nothing blocks that the old rule left free: a mound stops the ship only where it stands moundVisible above the sand (Pavel 2026-11-14)', () => {
    setPads(world.pads)
    try {
      let rocks = 0, newOnly = 0, oldOnly = 0, both = 0
      const g = (x: number, z: number): number => heightAt(SEED, x, z)
      for (const tx of WIDE) for (const tz of WIDE) {
        const t = layoutTile(SEED, tx, tz, centres)
        for (const p of t.props) {
          if (p.kind !== 'rocks' && p.kind !== 'rocksSand') continue
          if (Math.abs(heightAt(SEED, p.x, p.z) - groundFloorAt(SEED, p.x, p.z)) < 0.3) continue // (rocks on drifting ground: elsewhere nothing changed)
          rocks++
          const m = moundOf(p.model, p.scale!), yb = p.moundTop! - m.height, cols = t.colliders.filter((_, k) => t.solidProps[k] === p)
          const old = m.circlesFor(p.yaw, { base: yb, ground: (dx, dz) => g(p.x + dx, p.z + dz), margin: TUNING.props.moundVisible, key: `old-rule,${p.x},${p.z}` }) // the fit against the live sand, every circle solid
          for (let dx = -m.bound; dx <= m.bound; dx += 1) for (let dz = -m.bound; dz <= m.bound; dz += 1) {
            const x = p.x + dx, z = p.z + dz
            const a = old.some((o) => Math.hypot(p.x + o.x - x, p.z + o.z - z) < o.r)
            const b = cols.some((c) => Math.hypot(c.x - x, c.z - z) < c.r && !buried(c, g, x, z))
            if (a && b) both++; else if (a) oldOnly++; else if (b) newOnly++
          }
        }
      }
      expect(rocks).toBeGreaterThan(5)
      expect(newOnly, 'm2 solid now but not under the old rule').toBe(0)
      expect(oldOnly / (both + oldOnly), 'share of the old solid area now free').toBeLessThan(0.01)
    } finally { setPads([]) }
  }, 120_000)

  it('a buried mound circle of a rock does not push the ship, even beside a solid circle of the same rock (the group blend)', () => {
    const old = TUNING.collision.molassesRange
    TUNING.collision.molassesRange = 0
    try {
      const rock = { x: 0, z: 0, r: 5, kind: 'rock' as const, group: 7, top: 100 } // the rock face, always solid
      const mound = { x: 4, z: 6, r: 6, kind: 'rock' as const, group: 7, top: 1 } // a mound circle under 5 m of sand
      const s = newShip(0, 0, 0)
      s.dinghy = true
      const R = TUNING.dinghy.radius
      s.x = 0; s.z = 5 + R - 0.2 // the boat's one circle overlaps the rock by 0.2 m and lies deep in the buried mound circle
      expect(Math.hypot(s.x - mound.x, s.z - mound.z)).toBeLessThan(mound.r + R - 1)
      resolveShip(buildHash([rock, mound] as never), s, 1 / 60, () => 5)
      expect(s.x).toBeCloseTo(0, 6) // pushed straight out of the rock face, not toward the buried mound's side
      expect(s.z).toBeCloseTo(5 + R, 6) // by the rock's own 0.2 m
    } finally { TUNING.collision.molassesRange = old }
  })
})

