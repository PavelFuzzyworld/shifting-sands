// Q239: the course fly-over (src/sim/courseTour.ts): the first arming of a course flies the camera along it, as an introduction scene (hold, in, glide, out).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { introPhase, stepIntro, type ShowPose } from '../src/sim/arrivalTour.ts'
import { courseTourPose, coursePath, glidePose, newCourseTour, pathAt } from '../src/sim/courseTour.ts'
import type { RaceCourse } from '../src/sim/raceCourses.ts'
import { markDir } from '../src/sim/raceCourses.ts'
import { racePieces } from '../src/sim/raceGateSet.ts'
import { decodeStory, encodeStory } from '../src/sim/story.ts'
import { SIGHT_TEXT, sightTitle } from '../src/content/sighting.ts'
import { TUNING } from '../src/sim/tuning.ts'

// A course going north (-z) then east (+x): start at (0, 0) heading -z, a mark at (0, -300), a mark at (300, -300), the finish at (600, -300) heading +x.
const hN = Math.atan2(0, -1), hE = Math.atan2(1, 0) // (markDir(h) = (sin h, cos h))
const course: RaceCourse = {
  vi: 2, name: 'Saltwick course', length: 900, turn: Math.PI / 2, relaxed: 0,
  marks: [{ x: 0, z: 0, heading: hN, half: 9, kind: 'start' }, { x: 0, z: -300, heading: (hN + hE) / 2, half: 10, kind: 'mark' }, { x: 300, z: -300, heading: hE, half: 10, kind: 'mark' }, { x: 600, z: -300, heading: hE, half: 9, kind: 'finish' }],
}
const from: ShowPose = { x: -200, y: 2, z: 100, yaw: 0.3, pitch: 0.4, distance: 15 }
const flat = (): number => 1
const camAt = (p: ShowPose): [number, number, number] => [p.x + Math.sin(p.yaw) * Math.cos(p.pitch) * p.distance, p.y + Math.sin(p.pitch) * p.distance, p.z + Math.cos(p.yaw) * Math.cos(p.pitch) * p.distance]
const run = (t: ReturnType<typeof newCourseTour>): { phases: string[]; poses: ShowPose[] } => {
  const phases: string[] = [], poses: ShowPose[] = []
  do { const ph = introPhase(t.show); if (phases[phases.length - 1] !== ph) phases.push(ph); poses.push(courseTourPose(t, flat)) } while (!stepIntro(t.show, 1 / 60, false).done)
  poses.push(courseTourPose(t, flat))
  return { phases, poses }
}

describe('the course fly-over (Q239)', () => {
  it('the path runs from the arrow before the start gate through every mark to past the finish', () => {
    const { path, cum } = coursePath(course), lead = TUNING.races.tour.lead
    expect(path[0]![0]).toBeCloseTo(0, 9); expect(path[0]![1]).toBeCloseTo(lead, 9) // (lead m before the start, against its heading -z)
    expect(path.slice(1, -1)).toEqual(course.marks.map((m) => [m.x, m.z]))
    expect(path[path.length - 1]![0]).toBeCloseTo(600 + lead, 9)
    expect(cum[cum.length - 1]).toBeCloseTo(lead + 900 + lead, 9)
    expect(pathAt(path, cum, -5)).toEqual(path[0])
    const p150 = pathAt(path, cum, lead + 150); expect(p150[0]).toBeCloseTo(0, 9); expect(p150[1]).toBeCloseTo(-150, 9)
  })
  it('one introduction scene: hold, in, glide, out, within the cinematic cap; starts and ends at the player view', () => {
    const t = newCourseTour(course, from)
    expect(t.show.length).toBeLessThanOrEqual(TUNING.cine.max + 1e-9)
    expect(t.name).toBe('Saltwick course')
    const { phases, poses } = run(t)
    expect(phases).toEqual(['hold', 'in', 'orbit', 'out'])
    expect(poses[0]).toEqual(from)
    const last = poses[poses.length - 1]!
    for (const k of ['x', 'y', 'z', 'pitch', 'distance'] as const) expect(last[k]).toBeCloseTo(from[k], 6)
  })
  it('glides from the start to the finish, the camera behind the way the course goes, with no frame jumps', () => {
    const t = newCourseTour(course, from), a = glidePose(t, 0, flat), b = glidePose(t, 1, flat), mid = glidePose(t, 0.25, flat)
    expect(a.x).toBeCloseTo(coursePath(course).path[0]![0], 9); expect(a.z).toBeCloseTo(coursePath(course).path[0]![1], 9)
    expect(b.x).toBeCloseTo(600 + TUNING.races.tour.lead, 6)
    expect(a.y).toBe(1 + TUNING.races.tour.up)
    // on the first leg (going -z) the camera sits behind = +z of what it looks at
    expect(camAt(mid)[2]).toBeGreaterThan(mid.z + 50)
    // at the end (going +x) it sits at -x
    expect(camAt(b)[0]).toBeLessThan(b.x - 50)
    // the glide alone, frame by frame: the camera moves smoothly and turns gently at the marks (the flights there and back are the introduction scenes' own, tested in arrivalTour.test.ts)
    const n = Math.round(t.show.circle * 60), glide = Array.from({ length: n + 1 }, (_, i) => glidePose(t, i / n, flat))
    let worst = 0, turn = 0
    for (let i = 1; i < glide.length; i++) {
      const p = camAt(glide[i - 1]!), q = camAt(glide[i]!)
      worst = Math.max(worst, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))
      turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(glide[i]!.yaw - glide[i - 1]!.yaw), Math.cos(glide[i]!.yaw - glide[i - 1]!.yaw))))
    }
    expect(worst).toBeLessThan(12) // (metres a frame: ~950 m glided in under 5 s, eased; a cut would be hundreds)
    expect(turn).toBeLessThan(0.08) // (rad a frame: the heading window rounds the 90-degree mark)
    // and the whole scene has no cut: no frame moves the camera further than the flight back over the whole course needs
    const { poses } = run(t)
    let all = 0
    for (let i = 1; i < poses.length; i++) { const p = camAt(poses[i - 1]!), q = camAt(poses[i]!); all = Math.max(all, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])) }
    expect(all).toBeLessThan(25)
  })
  it('Skip in the glide flies back from where the camera is; Skip in the flight back ends it', () => {
    const t = newCourseTour(course, from)
    t.show.t = t.show.hold + t.show.fly + 1
    const now = courseTourPose(t, flat)
    expect(stepIntro(t.show, 1 / 60, true, now).done).toBe(false)
    expect(introPhase(t.show)).toBe('out')
    const back = courseTourPose(t, flat)
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'distance'] as const) expect(back[k]).toBeCloseTo(now[k], 6)
    expect(stepIntro(t.show, 1 / 60, true, courseTourPose(t, flat)).done).toBe(true)
  })
  it('while it plays EVERY gate stands (the start with its arrow, the marks plain, the finish checkered); after it only the start again; never while running', () => {
    const race = { vi: 2, phase: 'armed' as const, next: 0 }
    const all = racePieces(course, race, true)
    expect(all.map((p) => p.model)).toEqual(['water/gate-finish', 'water/arrow-standing', 'water/gate', 'water/gate', 'water/gate-finish'])
    expect(all.slice(2).map((p) => [p.x, p.z])).toEqual(course.marks.slice(1).map((m) => [m.x, m.z]))
    expect(new Set(all.map((p) => p.key)).size).toBe(all.length)
    expect(racePieces(course, race)).toHaveLength(2)
    expect(racePieces(course, { vi: 2, phase: 'running', next: 1 }, true)).toHaveLength(1)
    expect(racePieces(course, { vi: 3, phase: 'armed', next: 0 }, true)).toEqual([])
    const [dx] = markDir(hE); expect(dx).toBeCloseTo(1, 9)
  })
  it('the courses already flown over are saved with the story flags (older saves: none)', () => {
    const f = { intro: true, courses: [0, 3] }
    expect(decodeStory(encodeStory(f))).toEqual(f)
    expect(decodeStory(encodeStory({ intro: true }))).toEqual({ intro: true })
    expect(decodeStory(JSON.stringify({ v: 1, intro: true, courses: [1, -1, 'x', 2.5, 4] }))?.courses).toEqual([1, 4])
  })
  it('the title names the course', () => {
    expect(sightTitle('course', 'Saltwick course')).toEqual({ head: SIGHT_TEXT.courseHead, name: 'Saltwick course' })
  })
  it('wiring (main.ts): the arming asks for it, it starts after the scene step of the arming tick (below stepTour_) only while the race is still armed and nothing else is up, once per course, never in scenes / Utopia / with the tours off', () => {
    const m = readFileSync('src/main.ts', 'utf8')
    const arm = m.slice(m.indexOf('function armWantedRace'), m.indexOf('function startCourseTour'))
    expect(arm).toMatch(/courseWant = vi/)
    expect(arm).not.toMatch(/startCourseTour\(/) // (review: started inside the 'undocked' event, the undocking's own Skip ended it on its first frame and the undocking camera was kept)
    const start = m.slice(m.indexOf('function startCourseTour'), m.indexOf('function raceAskRow'))
    for (const cond of ['SCENE', 'UTOPIA', 'TUNING.races.tour.on', 'TUNING.arrival.tour', 'storyFlags.courses?.includes(vi)']) expect(start).toContain(cond)
    expect(start).toMatch(/courses: \[\.\.\.\(storyFlags\.courses \?\? \[\]\), vi\]/)
    expect(start).toMatch(/tour = \{ vi, name: c\.name, show: ct\.show, course: ct \}/)
    expect(m).toMatch(/if \(courseWant !== undefined\) \{ const vi = courseWant; courseWant = undefined; if \(!tour && !sight && race\?\.vi === vi && race\.phase === 'armed' && !glass\.on && !anyCine\(\)/)
    expect(m.indexOf('if (courseWant !== undefined)')).toBeGreaterThan(m.indexOf('if (tour) stepTour_(')) // (above it, the undocking's Skip of the same tick would end it on its first frame)
    expect(m).toMatch(/if \(t\?\.course\) \{ const ct = t\.course; if \(stepShowCam\(t\.show, 0, 0, skip, \(\) => courseTourPose\(ct,/)
  })
})
