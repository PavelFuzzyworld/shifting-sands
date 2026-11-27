import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { edithSite } from '../src/sim/edith.ts'
import { scatterFinds } from '../src/sim/finds.ts'
import { marinaNear } from '../src/sim/marinas.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { isOpenBoatSteer } from '../src/sim/openSteer.ts'
import { getPastures } from '../src/sim/pastures.ts'
import { inCutOff } from '../src/sim/pirateLine.ts'
import { courseDist, courseNear, courseOf, coursePoints, coursePropsInTile, courseProps, courseSegments, getCourses, inCourse, markDir, markPerp, placeCourses, RACE_MODELS, resetCourseCache, wingsClear, withoutCourses, type RaceCourse } from '../src/sim/raceCourses.ts'
import { isClear, layoutTile, newPropStream, PACK_PROP_MODELS, PROP_MODELS, updatePropStream } from '../src/sim/props.ts'
import { berthStarts, FILL_CELL, floodGrid, getRoutes, inLane, isOpen, isOpenBoat, laneSegments, reachedAt } from '../src/sim/routes.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { getWorld } from '../src/sim/world.ts'
import { courseName } from '../src/content/races.ts'
import { ciTime, tier } from './soak.ts'

const K0 = TUNING.races
afterEach(() => { resetCourseCache() })

/** The pass that placed a course: the tuning with that pass's values laid over it. */
const passOf = (c: RaceCourse): typeof K0 & Partial<(typeof K0.relax)[number]> => ({ ...K0, ...(c.relaxed ? K0.relax[c.relaxed - 1] : {}) })

/** Seed 1 (the world the game really shows): a course at EVERY village. Its start gate, its sailed length and its pass are pinned (a change here moves the shipped courses: say so in the commit). */
const SEED1: readonly [number, number, number, number, number][] = [ // [village, start x, start z, length, pass]
  [0, 29, 434, 881, 2], [1, -183, -285, 837, 1], [2, -66, -314, 935, 3], [3, 335, 480, 758, 3], [4, 504, -232, 799, 2],
]

describe('race courses: placement', () => {
  it('seed 1 has a course at EVERY village, pinned (start gate, sailed length, pass), named for its village', () => {
    const list = getCourses(1), n = placeVillages(1).length
    expect(n).toBe(5)
    expect(list.map((c) => c.vi)).toEqual([0, 1, 2, 3, 4])
    list.forEach((c, i) => {
      const [vi, x, z, len, pass] = SEED1[i]!
      expect([c.vi, Math.round(c.marks[0]!.x), Math.round(c.marks[0]!.z), Math.round(c.length), c.relaxed]).toEqual([vi, x, z, len, pass])
      expect(c.name).toBe(courseName(getWorld(1).villages[c.vi]!.name))
      expect(courseOf(1, c.vi)).toBe(c)
    })
    expect(courseOf(1, 99)).toBeUndefined()
    expect(courseOf(1, 100)).toBeUndefined() // (a houseboat village's place id is never a village)
  })
  it('at least 80% of the villages of seeds 1-20 have a course (SOAK: seeds 1-80), none more than one', () => {
    let have = 0, all = 0
    for (const seed of tier(Array.from({ length: 20 }, (_, i) => i + 1), Array.from({ length: 80 }, (_, i) => i + 1))) {
      const list = getCourses(seed), n = placeVillages(seed).length
      expect(new Set(list.map((c) => c.vi)).size, `seed ${seed}: one each`).toBe(list.length)
      for (const c of list) expect(c.vi, `seed ${seed}`).toBeLessThan(n)
      have += list.length; all += n
    }
    expect(have / all).toBeGreaterThanOrEqual(0.8)
  }, ciTime(tier(120_000, 600_000)))
  it('is deterministic and cached: the same objects until the cache is reset, the same numbers after', () => {
    const a = getCourses(3), snap = JSON.stringify(a)
    expect(getCourses(3)).toBe(a)
    resetCourseCache()
    const b = getCourses(3)
    expect(b).not.toBe(a)
    expect(JSON.stringify(b)).toBe(snap)
    expect(JSON.stringify(placeCourses(3))).toBe(snap)
  })
  it('gives none while the courses are placed (withoutCourses), in a plain-dunes scene, and no props or near-checks then', () => {
    const c = getCourses(1)[0]!, m = c.marks[1]!
    withoutCourses(() => {
      expect(getCourses(1)).toEqual([])
      expect(courseNear(1, m.x, m.z, 50)).toBe(false)
      expect(courseSegments(1, m.x - 50, m.z - 50, m.x + 50, m.z + 50, 10)).toEqual([])
      expect(coursePropsInTile(1, Math.floor(m.x / TUNING.props.tile), Math.floor(m.z / TUNING.props.tile))).toEqual([])
    })
    expect(courseNear(1, m.x, m.z, 0)).toBe(true)
  })
  it('keeps the shape rules: 4-6 marks, a sailed length of 700-1000 m, legs and corners within the pass\'s limits, the gates and marks facing along the course, no mark\'s line across another leg', () => {
    for (const seed of tier([1, 2, 3, 4, 5, 6], Array.from({ length: 30 }, (_, i) => i + 1))) for (const c of getCourses(seed)) {
      const K = passOf(c), n = c.marks.length
      expect(n - 2, `seed ${seed} v${c.vi} marks`).toBeGreaterThanOrEqual(K0.marks[0]); expect(n - 2).toBeLessThanOrEqual(K0.marks[1])
      expect([c.marks[0]!.kind, c.marks.at(-1)!.kind]).toEqual(['start', 'finish']); expect(c.marks.slice(1, -1).every((m) => m.kind === 'mark')).toBe(true)
      expect(c.length).toBeGreaterThanOrEqual(K.lengthMin); expect(c.length).toBeLessThanOrEqual(K.lengthMax)
      const pts = coursePoints(c)
      let len = 0, turn = 0
      for (let i = 0; i + 1 < n; i++) {
        const l = Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1])
        expect(l, `seed ${seed} v${c.vi} leg ${i}`).toBeGreaterThanOrEqual(K.legMin - 1e-9)
        len += l
        if (i > 0) { // the corner at mark i: the angle between the legs in and out
          const [ax, az] = [pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]], [bx, bz] = [pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]]
          const ang = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz))
          expect(ang, `seed ${seed} v${c.vi} corner ${i}`).toBeLessThanOrEqual(K.turnMax + 1e-9); expect(ang).toBeGreaterThanOrEqual(K.turnMin - 1e-9)
          turn += ang
          // the mark faces along the bisector: its direction is between the legs' directions, so a ship on either leg crosses it the right way
          const [dx, dz] = markDir(c.marks[i]!.heading)
          expect(dx * ax + dz * az, `seed ${seed} v${c.vi} mark ${i} heading vs the leg in`).toBeGreaterThan(0); expect(dx * bx + dz * bz).toBeGreaterThan(0)
        }
      }
      expect(len).toBeCloseTo(c.length, 6); expect(turn).toBeCloseTo(c.turn, 6)
      const s = c.marks[0]!, [d0x, d0z] = markDir(s.heading)
      expect(d0x * (pts[1]![0] - s.x) + d0z * (pts[1]![1] - s.z), 'the start gate faces the first leg').toBeCloseTo(Math.hypot(pts[1]![0] - s.x, pts[1]![1] - s.z), 6)
      expect(c.marks[0]!.half).toBe(K0.gateHalf); expect(c.marks[1]!.half).toBe(K0.markHalf)
      expect(wingsClear(c, K0.wing), `seed ${seed} v${c.vi} wings`).toBe(true)
      // a ship on the course's line is never beyond the course's corridor of itself
      expect(courseDist(c, pts[2]![0], pts[2]![1])).toBe(0)
    }
  })
  it('the start gate lies within startMax of its village (the strict throw: startDist)', () => {
    for (const seed of [1, 2, 3]) {
      const vs = placeVillages(seed)
      for (const c of getCourses(seed)) {
        const d = Math.hypot(c.marks[0]!.x - vs[c.vi]!.cx, c.marks[0]!.z - vs[c.vi]!.cz), K = passOf(c)
        expect(d, `seed ${seed} v${c.vi}`).toBeGreaterThanOrEqual(K0.startDist[0] - 1e-9); expect(d).toBeLessThanOrEqual(Math.max(K.startMax ?? 0, K0.startDist[1]) + 1e-9)
      }
    }
  })
  it('keeps every clearance of the pass that placed it: open water, the lanes, camps, finds, pastures, Edith, houseboat villages, the rim, other courses; every mark reached by the flood (seeds 1-8; SOAK 1-30)', () => {
    const W = TUNING.world
    for (const seed of tier([1, 2, 3, 4, 5, 6, 7, 8], Array.from({ length: 30 }, (_, i) => i + 1))) {
      const list = getCourses(seed), routes = getRoutes(seed), edith = edithSite(seed), lim = W.size / 2 - W.rimWidth
      const grids = new Map<boolean, ReturnType<typeof floodGrid>>()
      for (const c of list) {
        const K = passOf(c), bad = !!K.badlands, pts = coursePoints(c)
        const bx0 = Math.min(...pts.map((p) => p[0])) - 100, bx1 = Math.max(...pts.map((p) => p[0])) + 100, bz0 = Math.min(...pts.map((p) => p[1])) - 100, bz1 = Math.max(...pts.map((p) => p[1])) + 100
        const lanes = laneSegments(routes, bx0, bz0, bx1, bz1, 100)
        let worst = Infinity
        for (let i = 0; i + 1 < pts.length; i++) {
          const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4))
          for (let q = 0; q <= n; q++) {
            const x = ax + (bx - ax) * q / n, z = az + (bz - az) * q / n
            expect(bad ? isOpen(seed, x, z, -1, -1, K.clear, true) && !inCutOff(seed, x, z) : isOpenBoatSteer(seed, x, z, -1, -1, K.clear), `seed ${seed} v${c.vi} open at ${x.toFixed(0)},${z.toFixed(0)}`).toBe(true)
            expect(marinaNear(seed, x, z, 0), `seed ${seed} v${c.vi} marina`).toBe(false)
            if (K.laneClear >= 0) expect(inLane(lanes, x, z, K.clear + K.laneClear), `seed ${seed} v${c.vi} lane at ${x.toFixed(0)},${z.toFixed(0)}`).toBe(false)
            expect(Math.max(Math.abs(x), Math.abs(z)), `seed ${seed} v${c.vi} rim`).toBeLessThanOrEqual(lim)
            if (edith) worst = Math.min(worst, Math.hypot(edith.x - x, edith.z - z))
          }
        }
        for (const m of c.marks) expect(inLane(lanes, m.x, m.z, K0.lanePost), `seed ${seed} v${c.vi} gate in a lane`).toBe(false) // (every pass keeps every gate and mark, its posts and buoys, out of the lanes, even one that lets the legs cross a lane)
        for (const q of strandedSites(seed)) expect(courseDist(c, q.x, q.z), `seed ${seed} camp`).toBeGreaterThanOrEqual(TUNING.stranded.clearing + K.clear + K.campClear - 0.5)
        for (const f of scatterFinds(seed)) expect(courseDist(c, f.x, f.z), `seed ${seed} find`).toBeGreaterThanOrEqual(K.clear + K.findClear - 0.5)
        for (const p of getPastures(seed)) expect(courseDist(c, p.x, p.z), `seed ${seed} pasture`).toBeGreaterThanOrEqual(p.r + K.clear + K.pastureClear - 0.5)
        if (edith) expect(worst, `seed ${seed} Edith`).toBeGreaterThanOrEqual(K.edithClear - 4) // (sampled every 4 m)
        for (const o of list) if (o !== c) for (const [x, z] of coursePoints(o)) expect(courseDist(c, x, z), `seed ${seed} v${c.vi} vs v${o.vi}`).toBeGreaterThanOrEqual(passOf(c.vi > o.vi ? c : o).courseClear - 1e-9) // (the later-placed course's pass decided)
        // the flood from the villages' berths (Q625) reaches every mark
        if (!grids.has(bad)) grids.set(bad, floodGrid((x, z) => (bad ? isOpen(seed, x, z, -1, -1, 0, true) : isOpenBoat(seed, x, z, -1, -1, 0)), Math.ceil(W.size / FILL_CELL), FILL_CELL, berthStarts(seed)))
        for (const m of c.marks) expect(reachedAt(grids.get(bad)!, m.x, m.z, 1.5 * FILL_CELL), `seed ${seed} v${c.vi} flood at ${m.x.toFixed(0)},${m.z.toFixed(0)}`).toBe(true)
      }
    }
  }, ciTime(tier(240_000, 900_000)))
})

describe('race courses: props', () => {
  const seed = 1, T = TUNING.props.tile
  const tilesOf = (c: RaceCourse): { tx: number; tz: number }[] => {
    const set = new Map<string, { tx: number; tz: number }>()
    for (const p of courseProps(seed, c)) { const tx = Math.floor(p.x / T), tz = Math.floor(p.z / T); set.set(`${tx},${tz}`, { tx, tz }) }
    return [...set.values()]
  }
  it('every course has a gate at the start and the finish, a flag buoy pair at each mark and a standing arrow before each mark and the finish; the models are catalogued, shipped and in the pack list, not in PROP_MODELS', () => {
    for (const c of getCourses(seed)) {
      const ps = courseProps(seed, c), k = c.marks.length - 2
      expect(ps.filter((p) => p.model === 'water/gate'), 'start gate').toHaveLength(1)
      expect(ps.filter((p) => p.model === 'water/gate-finish'), 'finish gate').toHaveLength(1)
      expect(ps.filter((p) => p.model === 'water/buoy-flag'), 'buoys').toHaveLength(2 * k)
      expect(ps.filter((p) => p.model === 'water/arrow-standing'), 'arrows').toHaveLength(k + 1)
      expect(ps.every((p) => p.kind === 'race' && p.y !== undefined && Number.isFinite(p.y))).toBe(true)
      // a gate faces along its leg: the opening is clear, one solid circle on each post, the opening between them at least 16 m
      const s = ps.find((p) => p.model === 'water/gate')!, m = c.marks[0]!
      expect([s.x, s.z]).toEqual([m.x, m.z]); expect(s.circles).toHaveLength(2); expect(s.occludes).toBe(false)
      const [px, pz] = markPerp(m.heading), a = s.circles![0]!, b = s.circles![1]!
      expect(Math.abs((a.x - m.x) * px + (a.z - m.z) * pz)).toBeCloseTo(K0.postOff * K0.gateScale, 6)
      expect(Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r).toBeGreaterThanOrEqual(16)
      expect(s.top! - s.y!).toBeCloseTo(MODEL_FOOTPRINTS['water/gate']!.size[1] * K0.gateScale, 6)
      // a mark's two buoys stand at +-markHalf along its line, each with a small solid circle
      const b1 = ps.filter((p) => p.model === 'water/buoy-flag').slice(0, 2)
      for (const bb of b1) { expect(bb.circles).toHaveLength(1); expect(bb.circles![0]!.r).toBeCloseTo(K0.buoyR * K0.buoyScale, 6); expect(Math.hypot(bb.x - c.marks[1]!.x, bb.z - c.marks[1]!.z)).toBeCloseTo(K0.markHalf, 6) }
      // a ship passes through every opening: no circle within the half opening of a mark's centre (less its own width)
      for (const mk of c.marks) for (const p of ps) for (const ci of p.circles ?? []) expect(Math.hypot(ci.x - mk.x, ci.z - mk.z) - ci.r, `${p.model} in the opening of a ${mk.kind}`).toBeGreaterThanOrEqual(mk.half - 2)
    }
    for (const m of RACE_MODELS) { expect(MODEL_FOOTPRINTS[m], m).toBeDefined(); expect(PACK_PROP_MODELS, m).toContain(m); expect(PROP_MODELS, m).not.toContain(m); expect(existsSync(`public/assets/models/${m}.glb`), m).toBe(true) }
  })
  it('the props come out of layoutTile: the gates and buoys are in the tiles they stand in, the posts and buoys are solid (rock colliders that do not occlude), the pieces ride the sand (kind race)', () => {
    const centres = placeVillages(seed)
    for (const c of getCourses(seed)) {
      let pieces = 0, solid = 0
      for (const { tx, tz } of tilesOf(c)) {
        const t = layoutTile(seed, tx, tz, centres)
        const own = courseProps(seed, c), mine = t.props.filter((p) => p.kind === 'race' && own.some((r) => r.x === p.x && r.z === p.z))
        pieces += mine.length
        const cols = t.colliders.filter((q) => mine.some((p) => (own.find((r) => r.x === p.x && r.z === p.z)?.circles ?? []).some((ci) => ci.x === q.x && ci.z === q.z)))
        solid += cols.length
        for (const q of cols) { expect(q.kind).toBe('rock'); expect(q.occludes).toBeFalsy(); expect(Number.isFinite(q.top)).toBe(true) }
      }
      expect(pieces).toBe(courseProps(seed, c).length)
      expect(solid).toBe(4 + 2 * (c.marks.length - 2)) // two gates x two posts + two buoys a mark
    }
  })
  it('no solid scatter (rocks, palms) stands in a course\'s corridor, and nothing grows through a gate or a buoy: isClear is not touched, the scatter is cleared per tile', () => {
    const centres = placeVillages(seed)
    for (const c of getCourses(seed)) for (const { tx, tz } of tilesOf(c)) for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
      const t = layoutTile(seed, tx + dx, tz + dz, centres), segs = courseSegments(seed, (tx + dx) * T, (tz + dz) * T, (tx + dx + 1) * T, (tz + dz + 1) * T, 40)
      for (const p of t.props) {
        if (p.kind === 'race' || p.kind === 'marina' || p.kind === 'forest' || p.kind === 'arena' || p.kind === 'lighthouse') continue
        if (p.kind === 'rocks' || p.kind === 'rocksSand' || p.kind === 'palm') expect(inCourse(segs, p.x, p.z, 0), `${p.model} at ${p.x.toFixed(0)},${p.z.toFixed(0)} in a corridor`).toBe(false)
      }
      for (const q of t.colliders) if (q.kind === 'rock' || q.kind === 'palm') if (courseDist(c, q.x, q.z) < K0.corridor - 1e-9) expect(courseProps(seed, c).some((p) => p.circles?.some((ci) => ci.x === q.x && ci.z === q.z)), `a collider at ${q.x.toFixed(0)},${q.z.toFixed(0)} inside the corridor is the course's own`).toBe(true)
    }
    expect(isClear(1e6, 1e6, 1, centres)).toBe(false)
  })
  it('a ship sails through the opening of a gate without touching anything, and a gate post stops it', () => {
    const c = getCourses(seed)[1]!, ps = newPropStream(seed, placeVillages(seed))
    const m = c.marks[0]!, [dx, dz] = markDir(m.heading), [px, pz] = markPerp(m.heading)
    updatePropStream(ps, m.x, m.z, Infinity)
    const run = (lateral: number): number => {
      const sx = m.x - dx * 60 + px * lateral, sz = m.z - dz * 60 + pz * lateral
      let hit = 0
      for (let step = 0; step <= 120; step += 0.5) if (courseBlocked(ps, sx + dx * step, sz + dz * step, 3)) hit++
      return hit
    }
    expect(run(0), 'the middle').toBe(0)
    expect(run(K0.postOff * K0.gateScale), 'a post').toBeGreaterThan(0)
  })
})

/** Does a ship circle (x, z, r) touch a solid prop of the stream's tiles? (The courses' posts and buoys are the colliders there.) */
function courseBlocked(ps: ReturnType<typeof newPropStream>, x: number, z: number, r: number): boolean {
  for (const t of ps.tiles.values()) for (const q of t.colliders) if (Math.hypot(q.x - x, q.z - z) < q.r + r) return true
  return false
}
