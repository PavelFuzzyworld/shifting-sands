// Q239 slice 2: the course line on the maps (raceLine.ts), the split times (raceSplits.ts + the save's optional `s` field), the race's sounds (raceSounds.ts), the gates' night glow, the Almanac's Races entry and the glue in main.ts.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { raceCue, RACE_CUE_GAP } from '../src/audio/raceSounds.ts'
import { UI_CLIP } from '../src/audio/uiSounds.ts'
import { ALMANAC_TEXT } from '../src/content/almanac.ts'
import { ALMANAC_ORDER, backfill, emptyAlmanac } from '../src/sim/almanac.ts'
import { courseOf } from '../src/sim/raceCourses.ts'
import { raceLine, legDashesStraight } from '../src/sim/raceLine.ts'
import { emptyRaceBook, type RaceBook } from '../src/sim/raceRequests.ts'
import { decodeRaces, encodeRaces } from '../src/sim/raceSave.ts'
import { bestSplits, formatDelta, keepSplits, splitDelta, withSplits } from '../src/sim/raceSplits.ts'
import { gateGlow, GATE_GLOW } from '../src/render/raceGates.ts'
import { STAGING } from '../tools/almanacPictures.ts'
import { sceneByName } from '../src/sim/testScenes.ts'

const main = readFileSync('src/main.ts', 'utf8')
const course = courseOf(1, 1)!
const dashLen = (d: readonly (readonly [number, number, number, number])[]): number => d.reduce((a, [ax, az, bx, bz]) => a + Math.hypot(bx - ax, bz - az), 0)

describe('the course line (src/sim/raceLine.ts)', () => {
  it('dashes run along a straight leg: 16 m on, 14 m off, the last cut at the end', () => {
    const d = legDashesStraight(0, 0, 100, 0)
    expect(d[0]).toEqual([0, 0, 16, 0]); expect(d[1]).toEqual([30, 0, 46, 0]); expect(d[d.length - 1]![2]).toBeCloseTo(100, 6)
    expect(legDashesStraight(5, 5, 5, 5)).toEqual([])
  })
  it('nothing for no race, an ended one or another village\'s race', () => {
    expect(raceLine(course, undefined)).toBeUndefined()
    expect(raceLine(course, { vi: course.vi, phase: 'over', next: 2 })).toBeUndefined()
    expect(raceLine(course, { vi: course.vi + 1, phase: 'armed', next: 0 })).toBeUndefined()
    expect(raceLine(undefined, { vi: 1, phase: 'armed', next: 0 })).toBeUndefined()
  })
  it('armed: the whole line is ahead, the start gate is the next gate, one gate point per mark', () => {
    const l = raceLine(course, { vi: course.vi, phase: 'armed', next: 0 })!
    expect(l.done).toEqual([]); expect(l.ahead.length).toBeGreaterThan(10)
    expect(dashLen(l.ahead)).toBeGreaterThan(course.length * 0.4); expect(dashLen(l.ahead)).toBeLessThan(course.length * 0.75) // (16 of every 30 m is drawn)
    expect(l.gates).toHaveLength(course.marks.length)
    expect(l.gates.map((g) => g.next)).toEqual(course.marks.map((_, i) => i === 0))
    expect(l.gates.every((g) => !g.done)).toBe(true)
    expect(l.gates.map((g) => g.kind)).toEqual(course.marks.map((m) => m.kind))
  })
  it('running: the legs behind the previous gate are faint, the next gate is emphasised, passed gates are done', () => {
    const l = raceLine(course, { vi: course.vi, phase: 'running', next: 3 })!
    expect(l.gates.map((g) => g.next)).toEqual(course.marks.map((_, i) => i === 3))
    expect(l.gates.map((g) => g.done)).toEqual(course.marks.map((_, i) => i < 3))
    const behind = course.marks.slice(0, 3), want = legDashesStraight(behind[0]!.x, behind[0]!.z, behind[1]!.x, behind[1]!.z).length
    expect(l.done.length).toBe(want + legDashesStraight(behind[1]!.x, behind[1]!.z, behind[2]!.x, behind[2]!.z).length) // (legs 0 and 1: the leg INTO the next gate is still ahead)
    expect(l.done[0]![0]).toBeCloseTo(course.marks[0]!.x, 6)
    const first = raceLine(course, { vi: course.vi, phase: 'running', next: 1 })!
    expect(first.done).toEqual([]); expect(first.gates.map((g) => g.done)).toEqual(course.marks.map((_, i) => i < 1))
  })
  it('the last target is the finish gate: its leg is the only one ahead', () => {
    const last = course.marks.length - 1, l = raceLine(course, { vi: course.vi, phase: 'running', next: last })!
    expect(l.gates[last]!.next).toBe(true); expect(l.gates[last]!.kind).toBe('finish')
    const a = course.marks[last - 1]!, b = course.marks[last]!
    expect(l.ahead).toEqual(legDashesStraight(a.x, a.z, b.x, b.z))
  })
  it('wiring: both maps get the line only from raceLineNow (your race), and the legend row is a mark of its own', () => {
    expect(main).toMatch(/routes: routeLines\(\)\.filter\(\(r\) => mapKnown\(r\.from\) && mapKnown\(r\.to\)\), raceCourse: raceLineNow\(\)/)
    expect(main).toMatch(/waypoint, raceMark: raceGuideNow\(\), raceCourse: raceLineNow\(\)/)
    expect(main).toMatch(/const c = raceCourseNow\(\), key = race && c && race\.phase !== 'over'/)
  })
})

describe('split times (src/sim/raceSplits.ts)', () => {
  const best = [10.04, 21.5, 33]
  it('the delta against the best run at the same mark; none without one', () => {
    expect(splitDelta(best, 1, 9.04)).toBeCloseTo(-1, 6); expect(splitDelta(best, 2, 22.5)).toBeCloseTo(1, 6); expect(splitDelta(best, 3, 33)).toBe(0)
    expect(splitDelta(undefined, 1, 5)).toBeUndefined(); expect(splitDelta(best, 4, 5)).toBeUndefined(); expect(splitDelta(best, 1, NaN)).toBeUndefined()
  })
  it('formats tenths with a sign: negative = ahead', () => {
    expect(formatDelta(-1.24)).toBe('-1.2'); expect(formatDelta(0.86)).toBe('+0.9'); expect(formatDelta(0.04)).toBe('0.0'); expect(formatDelta(-0.04)).toBe('0.0'); expect(formatDelta(12)).toBe('+12.0')
  })
  it('kept only for a finished, non-voided run that is a new best, or when the vessel has none yet', () => {
    const none = emptyRaceBook(), has = withSplits(none, 1, 'ship', best)
    expect(keepSplits(none, 1, 'ship', false, false)).toBe(true) // (no splits yet: an old save with a best time)
    expect(keepSplits(has, 1, 'ship', false, false)).toBe(false); expect(keepSplits(has, 1, 'ship', true, false)).toBe(true)
    expect(keepSplits(has, 1, 'ship', true, true)).toBe(false); expect(keepSplits(none, 1, 'ship', true, true)).toBe(false)
    expect(keepSplits(has, 1, 'dinghy', false, false)).toBe(true) // (per vessel)
  })
  it('withSplits stores per course and vessel without touching the rest, copies, and refuses unusable splits', () => {
    const b0: RaceBook = { records: { 1: { medal: 1, runs: 1, best: { ship: 40 } } }, requests: [] }
    const b1 = withSplits(b0, 1, 'ship', best), b2 = withSplits(b1, 1, 'dinghy', [5, 9])
    expect(bestSplits(b1, 1, 'ship')).toEqual(best); expect(bestSplits(b1, 1, 'ship')).not.toBe(best); expect(b1.records).toBe(b0.records)
    expect(bestSplits(b2, 1, 'ship')).toEqual(best); expect(bestSplits(b2, 1, 'dinghy')).toEqual([5, 9]); expect(bestSplits(b0, 1, 'ship')).toBeUndefined()
    for (const bad of [[], [3, NaN], [5, 4], [-1]]) expect(withSplits(b0, 1, 'ship', bad)).toBe(b0)
  })
  it('save: round-trips to the millisecond, an old save (no `s`) has no splits, and a book without splits writes none', () => {
    const b = withSplits(withSplits({ records: { 1: { medal: 2, runs: 2, best: { ship: 33 } } }, requests: [] }, 1, 'ship', [10.04, 21.5, 33]), 2, 'dinghy', [7.123, 15])
    const back = decodeRaces(encodeRaces(b), 8)
    expect(back.splits).toEqual({ 1: { ship: [10.04, 21.5, 33] }, 2: { dinghy: [7.123, 15] } })
    expect(JSON.parse(encodeRaces({ records: {}, requests: [] })).s).toBeUndefined()
    const old = JSON.stringify({ v: 1, c: [[1, 2, 2, [-1, -1, -1, 33000, -1]]], q: [] })
    const o = decodeRaces(old, 8); expect(o.splits).toBeUndefined(); expect(o.records[1]!.best).toEqual({ ship: 33 })
  })
  it('save: bad split rows are dropped one by one (not numbers, going back in time, too long, outside the world, a duplicate village)', () => {
    const row = (r: unknown): ReturnType<typeof decodeRaces> => decodeRaces(JSON.stringify({ v: 1, c: [], q: [], s: [r] }), 8)
    const ok = [[1000, 2000], null, null, null, null]
    expect(row([1, ok]).splits).toEqual({ 1: { dinghy: [1, 2] } })
    for (const bad of [[99, ok], [1, [[2000, 1000], null, null, null, null]], [1, [['x', 1], null, null, null, null]], [1, [[], null, null, null, null]], [1, [Array(13).fill(5), null, null, null, null]], [1, [[1.5, 2], null, null, null, null]], [1, [[999999999], null, null, null, null]], [1], 'x', [1, 'x']]) expect(row(bad).splits, JSON.stringify(bad)).toBeUndefined()
    expect(decodeRaces(JSON.stringify({ v: 1, c: [], q: [], s: 'x' }), 8).splits).toBeUndefined()
    const dup = decodeRaces(JSON.stringify({ v: 1, c: [], q: [], s: [[1, ok], [1, [null, [5000], null, null, null]]] }), 8)
    expect(dup.splits).toEqual({ 1: { dinghy: [1, 2] } })
  })
  it('wiring: a mark shows a split against the best run, the finish keeps the best run\'s splits, voided runs keep nothing', () => {
    expect(main).toMatch(/const d = splitDelta\(bestSplits\(raceBook, c\.vi, race\.vessel\), e\.i, e\.t\)/)
    expect(main).toMatch(/keepSplits\(raceBook, c\.vi, run\.vessel, v\.newBest, run\.voided\)\) raceBook = \/\*[^*]*\*\/ withSplits\(raceBook, c\.vi, run\.vessel, run\.splits\)/)
    expect(main).toMatch(/if \(run\.voided\) \{ notify\(raceText\('abandoned'\), 3\.5\); continue \}/) // (before anything is recorded)
    expect(main).toMatch(/e\.k === 'mark' && e\.i < c\.marks\.length - 1 && race/) // (the finish has its own line, no repeat)
  })
})

describe('the race sounds (src/audio/raceSounds.ts)', () => {
  const clips = new Set(Object.values(UI_CLIP))
  it('every note is one of the existing menu clips (no new files), at a sane pitch and soon after the cue', () => {
    for (const id of ['gate', 'finish', 'finishNone', 'lost', 'wrongWay'] as const) for (const medal of [0, 1, 2, 3]) for (const n of raceCue(id, medal)) {
      expect(clips.has(n.clip), `${id} ${n.clip}`).toBe(true); expect(n.rate).toBeGreaterThan(0.4); expect(n.rate).toBeLessThan(2); expect(n.at).toBeGreaterThanOrEqual(0); expect(n.at).toBeLessThan(0.6)
    }
  })
  it('a finish with a medal plays one rising note per medal (Gold the fullest), no medal one low note, and the cues differ', () => {
    expect([1, 2, 3].map((m) => raceCue('finish', m).length)).toEqual([1, 2, 3])
    const g = raceCue('finish', 3); expect(g.map((n) => n.rate)).toEqual([...g.map((n) => n.rate)].sort((a, b) => a - b)); expect(new Set(g.map((n) => n.rate)).size).toBe(3)
    expect(raceCue('finishNone')).toHaveLength(1); expect(raceCue('finishNone')[0]!.rate).toBeLessThan(1)
    const key = (id: Parameters<typeof raceCue>[0]): string => JSON.stringify(raceCue(id, 3))
    expect(new Set(['gate', 'finish', 'finishNone', 'lost', 'wrongWay'].map((id) => key(id as 'gate'))).size).toBe(5)
    expect(raceCue('finish', 9)).toHaveLength(3); expect(raceCue('finish', 0)).toHaveLength(1)
    expect(RACE_CUE_GAP).toBeGreaterThan(0)
  })
  it('wiring: the cues go through audio.ui on the menu bus (the Sound settings apply), at the gates, the start, the finish, a loss and the wrong way', () => {
    expect(main).toMatch(/for \(const n of raceCue\(id, medal\)\) audio\.ui\(n\.clip, n\.rate, n\.at\)/)
    expect(main).toMatch(/if \(e\.k === 'lost'\) \{ raceSound\('lost'\)/)
    expect(main).toMatch(/raceSound\('wrongWay'\)/); expect(main).toMatch(/else if \(e\.k === 'started'\) raceSound\('gate'\)/)
    expect(main).toMatch(/raceSound\(v\.medal === 0 \? 'finishNone' : 'finish', v\.medal\)/)
    expect(readFileSync('src/audio/engine.ts', 'utf8')).toMatch(/ui\(clip, rate = 1, delay = 0\)/)
  })
})

describe('the gates glow at night (src/render/raceGates.ts)', () => {
  it('self-light follows the lantern level: none by day, GATE_GLOW at full night, clamped', () => {
    expect(gateGlow(0)).toBe(0); expect(gateGlow(1)).toBe(GATE_GLOW); expect(gateGlow(0.5)).toBeCloseTo(GATE_GLOW / 2, 9); expect(gateGlow(7)).toBe(GATE_GLOW); expect(gateGlow(-1)).toBe(0)
  })
  it('wiring: the same onNightLevel the windows use, emissive only (no light slot), removed with the view', () => {
    const t = readFileSync('src/render/raceGates.ts', 'utf8')
    expect(t).toMatch(/onNightLevel\(\(l\) => \{ level = l; for \(const o of objs\.values\(\)\) o\.emissive = gateGlow\(l\) \}\)/)
    expect(t).toMatch(/o\.emissive = gateGlow\(level\)/); expect(t).toMatch(/destroy\(\) \{ off\(\);/); expect(t).not.toMatch(/Light|light\(/)
  })
})

describe('the Almanac\'s Races entry', () => {
  it('exists, with text, picture staging on a real scene, and sits last', () => {
    expect(ALMANAC_ORDER[ALMANAC_ORDER.length - 1]).toBe('races'); expect(ALMANAC_TEXT.races.title.length).toBeGreaterThan(0); expect(ALMANAC_TEXT.races.text.length).toBeGreaterThan(0)
    expect(STAGING.races.scene).toBe('race-start'); expect(sceneByName(STAGING.races.scene)).toBeDefined()
  })
  it('an old world that already finished a race is filled in quietly (backfill), one that has not is not', () => {
    const seen = { village: false, pirate: false, train: false, find: false }
    expect(backfill(emptyAlmanac(), { ...seen, race: true })).toEqual({ unlocked: ['races'], unread: [] })
    expect(backfill(emptyAlmanac(), seen).unlocked).toEqual([]); expect(backfill(emptyAlmanac(), { ...seen, race: false }).unlocked).toEqual([])
  })
  it('wiring: the first finish unlocks it with the usual notice, never a voided one; the load backfills from the book', () => {
    expect(main).toMatch(/saveRacesNow\(\)\n\s+unlockAlmanac\('races', true\)/)
    expect(main).toMatch(/find: finds\.seen\.length \+ finds\.taken\.length > 0, race: anyRaced\(raceBook\) \}/)
    const i = main.indexOf("unlockAlmanac('races', true)"), v = main.indexOf('if (run.voided) { notify(raceText(\'abandoned\')')
    expect(v).toBeGreaterThan(0); expect(i).toBeGreaterThan(v)
  })
})
