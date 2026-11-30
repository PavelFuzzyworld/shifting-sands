// The race's wiring in main.ts and the scenes (Q239): nothing saved in Utopia or a scene, cleared by reset, every sailing offer off while running with the one forced quit offer, pirates calm, the Races tab hidden until a finish, the race scenes' poses.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { armRace, stepRace, type Race } from '../src/sim/race.ts'
import { courseOf, markDir } from '../src/sim/raceCourses.ts'
import { raceSpot, SCENES, sceneByName } from '../src/sim/testScenes.ts'
import { buildHighlights, HIGHLIGHT_STYLE } from '../src/sim/highlights.ts'
import { hudLayout } from '../src/sim/hudLayout.ts'
import { touchLayout } from '../src/input/touch.ts'
import { TOUCH_LABEL, touchLabel } from '../src/content/dock.ts'
import { raceText } from '../src/content/races.ts'
import { decodeEventLog, encodeEventLog, eventLine } from '../src/sim/eventLog.ts'
import { bookTabs } from '../src/sim/book.ts'

const src = readFileSync('src/main.ts', 'utf8')

describe('main.ts wiring', () => {
  it('slice 2 review: the course line cache key has the seed; only the splits of a whole run are kept', () => {
    expect(src).toContain('`${SEED}:${race.vi}:${race.phase}:${race.next}`')
    expect(src).toMatch(/if \(run\.splits\.length === c\.marks\.length - 1 && keepSplits\(/)
  })
  it('the race line and arrow show only over the open world, never over the pause menu, the map, the Logbook, a conversation or a dock menu (Pavel\'s play-test 2026-11-26)', () => {
    expect(src).toMatch(/if \(!pause\.paused && !pause\.map && !cine && !fight\?\.aim && !glass\.on && !questsUp && !docked && !talk && !anyMenu\(\)\) \{ drawRaceTimer\(\); drawRaceSplit\(\) \}/)
    expect(src).not.toMatch(/drawClock\(\); drawRaceTimer\(\)/)
  })
  it('review fixes: the quit hold latches a Cross already down; an armed race ends silently when far or when an action hold is done; only the Race row (or its tips) keeps raceWant; the finish gate has its own loss line', () => {
    expect(src).toMatch(/anyMenu\(\)\) \{ raceQuitT = 0; raceQuitLatch = down; return \}/)
    expect(src).toMatch(/courseDist\(c0, sim\.x, sim\.z\) > TUNING\.races\.armedLeave/)
    expect(src).toMatch(/raceBroken\(race, busy \|\| \(race\.phase === 'armed' && \(actDone \|\| strayed\)\)\)/)
    expect(src).toMatch(/if \(e\.row === 'undock' && !raceKeep\) raceWant = undefined/)
    expect(src).toMatch(/raceText\('lostFinish'\)/)
  })
  it('records and requests are loaded only in free sailing (not Utopia, not a scene) and saved only there; a race in progress is never saved', () => {
    expect(src).toMatch(/raceBook = persistent && world && !UTOPIA \? loadRaces\(world\.seed, world\.villages\.length\) : emptyRaceBook\(\)/)
    expect(src).toMatch(/const saveRacesNow = \(\): void => \{ if \(persistent && world && !UTOPIA && !SCENE\) saveRaces\(world\.seed, raceBook\) \}/)
    expect(src).not.toMatch(/saveRaces\(world\.seed, \{[^}]*race\b/) // (only the book)
    expect(src).toMatch(/race = undefined; raceWant = undefined; courseWant = undefined; raceQuitT = 0/) // (a load starts with no race, nor a waiting course fly-over)
  })
  it('reset everything (and New game, which calls it) clears the races (and the photo requests, Q342): the 29th key', () => {
    expect(src).toMatch(/clearCharacters\(seed\), clearRaces\(seed\), clearPhotoRequests\(seed\), clearTrophies\(seed\), clearRepairPile\(seed\), clearNamed\(seed\), clearBase\(seed\)\]\.every\(Boolean\) \/\/ all thirty-three run/)
  })
  it('while a race is running every sailing offer is off (dock, shout, train, wreck, find) and interactNow is forced to quitRace', () => {
    expect(src).toContain('const racingNow = raceOffersOff(race)')
    expect(src).toMatch(/dockOfferNow = world && idleish && !trainOn && !boardHint && !pause\.map && !fighting && !racingNow/)
    expect(src).toMatch(/shoutOfferNow = [^\n]*&& !fighting && !racingNow/)
    expect(src).toMatch(/const trainFree = !fighting && !racingNow/)
    expect(src).toMatch(/wreckOfferNow = fightOk && !racingNow/)
    expect(src).toMatch(/findsOn && !shipKin\(\) && !fighting && !vig && !racingNow/)
    expect(src).toMatch(/interactNow = \(racingNow \|\| \(race && !offerBase[^\n]*\{ kind: 'quitRace', state: 'ok' \} : offerBase/)
    expect(touchLabel('quitRace')).toBe(TOUCH_LABEL.quitRace); expect(TOUCH_LABEL.quitRace.length).toBeGreaterThan(0)
  })
  it('the quit hold uses TUNING.races.quitHold for the touch ring and the hint ring; the hint reads "Hold to quit the race"', () => {
    expect(src).toMatch(/raceQuitT \/ TUNING\.races\.quitHold/)
    expect(src).toContain("raceText('quitHint')")
  })
  it('pirates do not hunt while a race is running (an armed race does not calm them: it may wait forever)', () => {
    expect(src).toMatch(/hunt: otherPiratesMayHunt\(canFight\(\), piratesCalm\(\) \|\| race\?\.phase === 'running', !!fight\)/)
  })
  it('the Races tab shows only after a first finish; the race follows the ship each tick; the courses are placed behind the loading', () => {
    expect(src).toMatch(/bookTabs\(cameraNow\(\), anyRaced\(raceBook\)\)/)
    expect(src).toContain('stepRaceNow(racePrev,')
    expect(src).toMatch(/getCourses\(world\.seed\)/)
    expect(bookTabs(true, false)).not.toContain('races'); expect(bookTabs(true, true)).toContain('races')
  })
  it('the Mayor\'s race row sets sail at once and arms at the undocking; a finish is recorded, logged and the requests marked won', () => {
    expect(src).toMatch(/raceWant = dock\.vi\n\s*raceKeep = true\n\s*try \{ onDockEvent\(\{ type: 'row', row: 'undock' \}\) \} finally \{ raceKeep = false \}/)
    expect(src).toContain("case 'undocked': armWantedRace();")
    expect(src).toMatch(/wonRequests\(withRecord\(raceBook, c\.vi, v\), c\.vi, v\.medal\)/)
    expect(src).toMatch(/addEvent\(\{ kind: 'race'/)
    expect(src).toContain("earnCoins('race', r.pay, dock.vi)")
  })
})

describe('the HUD, the highlight, the log', () => {
  it('the layout has a race timer rect at the top centre on desktop and inside the safe area on touch', () => {
    const d = hudLayout(1280, 720), r = d.race
    expect(r.x + r.w / 2).toBeCloseTo(640, 0); expect(r.y).toBeLessThan(80) // (below the debug scene line's two rows)
    const t = touchLayout(800, 330, { top: 0, right: 0, bottom: 0, left: 0 }, 1), h = hudLayout(800, 330, { touch: t })
    expect(h.race.x).toBeGreaterThanOrEqual(0); expect(h.race.x + h.race.w).toBeLessThanOrEqual(800); expect(h.race.w).toBeGreaterThan(40)
  })
  it('the next mark is a gold column and the waypoint is left alone', () => {
    const h = buildHighlights({ waypoint: { x: 1, z: 2 }, raceMark: { x: 5, z: 6 } })
    expect(h.map((x) => x.id)).toEqual(['waypoint', 'raceMark']); expect(h[1]!.colour).toEqual(HIGHLIGHT_STYLE.raceMark.colour)
    expect(buildHighlights({ waypoint: null }).length).toBe(0)
  })
  it('a race log entry round-trips and reads with the village, the medal and the time; an unknown kind index is dropped', () => {
    const log = [{ kind: 'race' as const, v: 1, n: 3, of: 612 }]
    expect(decodeEventLog(encodeEventLog(log), 4)).toEqual(log)
    expect(eventLine(log[0]!, ['A', 'Saltwick'])).toBe(raceText('logLine', { village: 'Saltwick', medal: 3, time: 61.2 }))
    expect(decodeEventLog(JSON.stringify([1, [99, 1], [0, 1]]), 4)).toEqual([{ kind: 'found', v: 1 }])
  })
})

describe('the race scenes', () => {
  const c = courseOf(1, 1)!
  it('all six exist on seed 1, village 1', () => {
    for (const n of ['race-mayor', 'race-start', 'race-run', 'race-missed', 'race-finish', 'race-report']) { const s = sceneByName(n); expect(s, n).toBeDefined(); expect(s!.seed).toBe(1); expect(s!.race!.village).toBe(1) }
    expect(SCENES.filter((s) => s.race).length).toBe(6)
  })
  const fly = (name: string): ReturnType<typeof stepRace> => {
    const sc = sceneByName(name)!, sp = raceSpot(sc), race: Race = { ...armRace(1, 'ship'), ...sp.race! }, [fx, fz] = [-Math.sin(sp.heading), -Math.cos(sp.heading)]
    let prev = { x: sp.x, z: sp.z }, ev: ReturnType<typeof stepRace> = []
    for (let i = 1; i <= 360 && race.phase !== 'over'; i++) { const now = { x: sp.x + fx * 8 * i / 60, z: sp.z + fz * 8 * i / 60 }; ev = ev.concat(stepRace(race, c, prev, now, 1 / 60)); prev = now }
    return ev
  }
  it('start: armed 45 m before the gate on its line, and sailing on starts the clock', () => {
    const sp = raceSpot(sceneByName('race-start')!), m = c.marks[0]!, [dx, dz] = markDir(m.heading)
    expect(sp.race).toMatchObject({ phase: 'armed', next: 0 }); expect(Math.hypot(sp.x - m.x, sp.z - m.z)).toBeCloseTo(45, 3)
    expect((m.x - sp.x) * dx + (m.z - sp.z) * dz).toBeCloseTo(45, 3)
    expect(fly('race-start').map((e) => e.k)).toContain('started')
  })
  it('run: running on the first leg at 14 s; missed: lost within a second; finish: ends with a finish', () => {
    expect(raceSpot(sceneByName('race-run')!).race).toMatchObject({ phase: 'running', next: 1, t: 14.2 })
    expect(fly('race-missed').find((e) => e.k === 'lost')).toMatchObject({ why: 'missed', mark: 1 })
    expect(fly('race-finish').map((e) => e.k)).toContain('finished')
  })
})
