// Which race pieces stand (Pavel 2026-11-26, gates redesign): start gate + arrow near the ship, only the next gate while a race runs; the wiring of the render module and main.ts.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ARROW_MODEL, FINISH_MODEL, GATE_MODEL, getCourses, markDir } from '../src/sim/raceCourses.ts'
import { racePieces } from '../src/sim/raceGateSet.ts'
import { TUNING } from '../src/sim/tuning.ts'

const G = TUNING.races.gate, courses = getCourses(1), c = courses[1]!, s = c.marks[0]!, last = c.marks.length - 1
const armed = { vi: c.vi, phase: 'armed' as const, next: 0 }

describe('racePieces', () => {
  it('nothing stands by default: no race, an ended race, or a race on another course gives nothing', () => {
    expect(racePieces(c, undefined)).toEqual([])
    expect(racePieces(c, { vi: c.vi, phase: 'over', next: 1 })).toEqual([])
    expect(racePieces(c, { vi: c.vi + 1, phase: 'armed', next: 0 })).toEqual([])
    expect(racePieces(undefined, armed)).toEqual([])
  })
  it('an ARMED race: its checkered start gate on the spot and an arrow arrowBefore m before it on the centre line, both facing the travel direction', () => {
    const list = racePieces(c, armed), g = list.find((p) => p.key === `start:${c.vi}`)!, a = list.find((p) => p.key === `arrow:${c.vi}`)!, [dx, dz] = markDir(s.heading)
    expect(list).toHaveLength(2); expect(g.model).toBe(FINISH_MODEL); expect(a.model).toBe(ARROW_MODEL)
    expect([g.x, g.z, g.yaw]).toEqual([s.x, s.z, s.heading]); expect(a.yaw).toBe(s.heading)
    expect(a.x).toBeCloseTo(s.x - dx * G.arrowBefore, 9); expect(a.z).toBeCloseTo(s.z - dz * G.arrowBefore, 9)
  })
  it('a RUNNING race: only the next target stands (a plain gate for a mark, the checkered gate for the finish), on the mark facing its heading; no start gate, no arrow', () => {
    for (const next of [1, last]) {
      const list = racePieces(c, { vi: c.vi, phase: 'running', next })
      expect(list).toHaveLength(1)
      expect(list[0]!.model).toBe(next === last ? FINISH_MODEL : GATE_MODEL)
      expect([list[0]!.x, list[0]!.z, list[0]!.yaw]).toEqual([c.marks[next]!.x, c.marks[next]!.z, c.marks[next]!.heading])
    }
  })
  it('wiring: the view stands upright gates (yaw only) and main.ts builds and updates it every frame', () => {
    const v = readFileSync('src/render/raceGates.ts', 'utf8'), m = readFileSync('src/main.ts', 'utf8')
    expect(v).toMatch(/rotation3D = vec3\(0, p\.yaw, 0\)/)
    expect(m).toMatch(/raceGates = buildRaceGates\(catalog\)/)
    expect(m).toMatch(/raceGates\.update\(raceCourseNow\(\), race, groundHere, !!tour\?\.course && race\?\.vi === tour\.vi\)/) // (Q239: every gate while the course fly-over plays)
    expect((m.match(/updateRaceGatesNow\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2)
  })
})
