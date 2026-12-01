// Q773: the opening of a new game (src/sim/opening.ts, the wiring in src/main.ts, the Mayor's briefing).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { OPENING_PHASES, SHOT_KINDS, afterPose, blackAt, coverTarget, followPose, newOpening, nextPhase, openingLength, openingOn, openingPose, phaseLength, phaseU, pickTrader, planShots, poseFrom, seekOpening, shotAt, shotClear, shotPose, stepOpening, stormCenter, stormEnd, openingDarkness, openingRumble, stormDirection, stormPose, switchDue, groundFree, eyeOf, type Opening, type OpeningSite } from '../src/sim/opening.ts'
import { baseSpot } from '../src/sim/baseSpot.ts'
import { villageReach } from '../src/sim/arrivalTour.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { introTalk } from '../src/sim/talks.ts'

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
const run = (o: Opening, secs: number, skipAt: number[] = [], switchAfter = 0): string[] => {
  const entered: string[] = []
  for (let i = 0; i < Math.round(secs * 60); i++) {
    if (i === Math.round(switchAfter * 60) && switchAfter > 0) o.switched = true
    const p = stepOpening(o, 1 / 60, skipAt.includes(i)); if (p) entered.push(p)
  }
  return entered
}
const SITE: OpeningSite = { cx: 100, cz: 200, harbor: [0, 1], radius: 40, docks: [{ x: 100, z: 250 }], gate: { x: 100, z: 232 }, berth: { x: 90, z: 240 } }
const FLAT = (): number => 0
const near = (a: object, b: object): void => { for (const k of Object.keys(b)) expect((a as Record<string, number>)[k]).toBeCloseTo((b as Record<string, number>)[k]!, 6) }

describe('the phases', () => {
  it('establishing -> storm -> trash -> after -> mayor, as long as TUNING.opening says; the whole is 30-40 s before the Mayor', () => {
    expect(OPENING_PHASES).toEqual(['establishing', 'storm', 'trash', 'after', 'mayor'])
    const K = TUNING.opening
    expect(phaseLength('establishing')).toBeCloseTo(K.shots * K.shotLength)
    expect(phaseLength('storm')).toBe(K.storm); expect(phaseLength('after')).toBe(K.after); expect(phaseLength('mayor')).toBe(Infinity)
    expect(openingLength()).toBeGreaterThanOrEqual(30); expect(openingLength()).toBeLessThanOrEqual(45)
    expect(nextPhase('mayor')).toBe('mayor')
  })
  it('runs through by time once the world is switched; the Mayor never ends by time', () => {
    const o = newOpening()
    expect(run(o, openingLength() + 5, [], phaseLength('establishing') + phaseLength('storm') + 0.5)).toEqual(['storm', 'trash', 'after', 'mayor'])
    expect(o.phase).toBe('mayor')
    expect(stepOpening(o, 1, true)).toBeUndefined()
  })
  it('trash is held until the world is switched, however long (and skip cannot leave it)', () => {
    const o = newOpening('trash')
    expect(run(o, 20, [60, 120])).toEqual([])
    expect(o.phase).toBe('trash')
    o.switched = true
    expect(run(o, 0.1)).toEqual(['after'])
  })
  it('Skip goes to the next phase, not in the first skipGuard seconds', () => {
    const o = newOpening()
    expect(run(o, 0.5, [10])).toEqual([])
    expect(run(o, 1, [40])).toEqual(['storm'])
    expect(o.phase).toBe('storm')
    expect(run(o, 0.5, [5])).toEqual(['trash'])
  })
  it('a Skip in `after` ends the opening (the Mayor)', () => {
    const o = newOpening('after')
    o.total = 100
    expect(run(o, 0.2, [3])).toEqual(['mayor'])
  })
  it('the opening is a cinematic until the Mayor speaks', () => {
    expect(openingOn(undefined)).toBe(false)
    for (const p of OPENING_PHASES) expect(openingOn(newOpening(p))).toBe(p !== 'mayor')
  })
})

describe('the dust cover', () => {
  it('is clear in the shots, rises over the end of the storm, is full while the world is switched and falls in `after`', () => {
    expect(coverTarget({ phase: 'establishing', t: 3 })).toBe(0)
    expect(coverTarget({ phase: 'storm', t: 0 })).toBe(0)
    expect(coverTarget({ phase: 'storm', t: TUNING.opening.storm * (TUNING.opening.coverFrom + 0.01) })).toBe(1)
    expect(coverTarget({ phase: 'trash', t: 0 })).toBe(1)
    expect(coverTarget({ phase: 'after', t: 0 })).toBe(0)
  })
  it('moves at the tuned rate, never jumps', () => {
    const o = newOpening('trash'); o.cover = 0
    stepOpening(o, 0.1, false)
    expect(o.cover).toBeCloseTo(0.1 * TUNING.opening.coverRise)
    const a = newOpening('after'); a.cover = 1
    stepOpening(a, 1, false)
    expect(a.cover).toBeCloseTo(1 - TUNING.opening.coverFall)
  })
  it('the world is switched only when the cover is full', () => {
    const o = newOpening('trash'); o.cover = 0.5
    expect(switchDue(o)).toBe(false)
    o.cover = 1
    expect(switchDue(o)).toBe(true)
    o.switched = true
    expect(switchDue(o)).toBe(false)
    expect(switchDue(newOpening('storm'))).toBe(false)
  })
  it('the first shot fades in from black over fadeIn s, and only then', () => {
    expect(blackAt({ phase: 'establishing', total: 0 })).toBe(1)
    expect(blackAt({ phase: 'establishing', total: TUNING.opening.fadeIn / 2 })).toBeGreaterThan(0)
    expect(blackAt({ phase: 'establishing', total: TUNING.opening.fadeIn })).toBe(0)
    expect(blackAt({ phase: 'storm', total: 0 })).toBe(0)
  })
})

describe('the shots', () => {
  const world = getWorld(1), v = world.villages[0]!.village
  const site: OpeningSite = { cx: v.cx, cz: v.cz, harbor: v.harbor, radius: villageReach(v.bounds), docks: v.docks.map((d) => ({ x: d.x, z: d.z })), gate: v.gate, berth: { x: v.berth.x, z: v.berth.z } }
  const ground = (x: number, z: number): number => heightAt(1, x, z)
  it('plans the four kinds, each looking at the village area from a clear place (no dune or cliff between the eye and what it looks at)', () => {
    const shots = planShots(site, ground, groundFree(ground))
    expect(shots.map((s) => s.kind)).toEqual([...SHOT_KINDS])
    for (const s of shots) {
      for (const p of [s.from, s.to]) for (const n of [p.x, p.y, p.z, p.yaw, p.pitch, p.distance]) expect(Number.isFinite(n)).toBe(true)
      expect(Math.hypot(s.at.x - site.cx, s.at.z - site.cz)).toBeLessThan(site.radius * 3)
      expect(shotClear(s, ground, groundFree(ground))).toBeGreaterThanOrEqual(0.95)
    }
  })
  it('moves a shot round to the first clear angle when the preferred one is blocked', () => {
    const open = planShots(SITE, FLAT)[0]!
    const blockFirst = (eye: { x: number; z: number }): boolean => Math.hypot(eye.x - eyeOf(open.from).x, eye.z - eyeOf(open.from).z) < 5
    const moved = planShots(SITE, FLAT, (eye) => (blockFirst(eye) ? 0 : 1))[0]!
    expect(eyeOf(moved.from)).not.toEqual(eyeOf(open.from))
    expect(shotClear(moved, FLAT, (eye) => (blockFirst(eye) ? 0 : 1))).toBe(1)
  })
  it('keeps the best when none is fully clear', () => {
    const shots = planShots(SITE, FLAT, () => 0.4)
    expect(shots).toHaveLength(4)
  })
  it('the shot index and the drift follow the clock; the drift runs from `from` to `to`', () => {
    const K = TUNING.opening
    expect(shotAt(0)).toEqual({ i: 0, u: 0 })
    expect(shotAt(K.shotLength * 1.5).i).toBe(1)
    expect(shotAt(K.shotLength * 1.5).u).toBeCloseTo(0.5)
    expect(shotAt(1000).i).toBe(Math.min(SHOT_KINDS.length, K.shots) - 1)
    const s = planShots(SITE, FLAT)[1]!
    near(shotPose(s, 0), s.from)
    expect(shotPose(s, 1).distance).toBeCloseTo(s.to.distance)
  })
  it('poseFrom puts the eye in the asked direction', () => {
    const e = eyeOf(poseFrom({ x: 0, y: 0, z: 0 }, 0, 10, 0)) // direction +x
    expect(e.x).toBeCloseTo(10); expect(e.z).toBeCloseTo(0)
    const f = eyeOf(poseFrom({ x: 0, y: 0, z: 0 }, Math.PI / 2, 10, 0)) // direction +z
    expect(f.z).toBeCloseTo(10); expect(f.x).toBeCloseTo(0)
  })
  it('the camera follows a trade ship from its front quarter; pickTrader takes the nearest moving one in reach', () => {
    const p = followPose({ x: 5, y: 2, z: 7, heading: 0 }, 0)
    expect(p.x).toBe(5); expect(p.z).toBe(7); expect(p.distance).toBeCloseTo(TUNING.opening.followDist)
    const ships = [{ x: 1000, z: 0, speed: 3 }, { x: 50, z: 0, speed: 0 }, { x: 80, z: 0, speed: 2 }, { x: 120, z: 0, speed: 4 }]
    expect(pickTrader(ships, 0, 0)).toBe(ships[2])
    expect(pickTrader([{ x: 1000, z: 0, speed: 3 }], 0, 0)).toBeUndefined()
  })
})

describe('the storm', () => {
  it('comes from the pirate base: the direction is the unit vector toward its weather station (the south-west without one)', () => {
    const w = getWorld(1), v = w.villages[0]!.village, bs = baseSpot(1)!
    const d = stormDirection({ cx: v.cx, cz: v.cz }, bs)
    expect(Math.hypot(d[0], d[1])).toBeCloseTo(1)
    expect(d[0] * (bs.x - v.cx) + d[1] * (bs.z - v.cz)).toBeGreaterThan(0)
    const sw = stormDirection({ cx: 0, cz: 0 })
    expect(sw[0]).toBeLessThan(0); expect(sw[1]).toBeGreaterThan(0) // north is -z, east +x: south-west = (-x, +z)
  })
  it('starts TUNING.opening.edge m off (its near edge) and ends with its middle on the village, closing in all the way', () => {
    const dir: [number, number] = [-1, 0], reach = 500
    const c0 = stormCenter(SITE, dir, reach, 0), c1 = stormCenter(SITE, dir, reach, 1)
    expect(SITE.cx - c0.x).toBeCloseTo(reach + TUNING.opening.edge)
    expect(c1.x).toBeCloseTo(SITE.cx); expect(c1.z).toBeCloseTo(SITE.cz)
    let last = Infinity
    for (let u = 0; u <= 1.001; u += 0.1) { const c = stormCenter(SITE, dir, reach, u), d = Math.hypot(c.x - SITE.cx, c.z - SITE.cz); expect(d).toBeLessThanOrEqual(last + 1e-9); last = d }
  })
  it('the camera sits behind the village (away from the storm) and looks across it', () => {
    const dir: [number, number] = [-1, 0], p = stormPose(SITE, dir, 3, 0), e = eyeOf(p)
    expect(e.x).toBeGreaterThan(SITE.cx) // the storm is on -x: the eye on +x
    expect(p.distance).toBeLessThanOrEqual(TUNING.camera.distanceMax)
    expect(stormPose(SITE, dir, 3, 1).distance).toBeLessThan(p.distance) // pushing in
  })
})

describe('the camera over the opening', () => {
  const shots = planShots(SITE, FLAT), storm = (u: number) => stormPose(SITE, [-1, 0], 0, u)
  it('is a shot in establishing, the storm pose in storm, held in trash, the first shot again in after', () => {
    const o = newOpening(); o.t = TUNING.opening.shotLength * 0.5
    expect(openingPose(o, shots, storm)).toEqual(shotPose(shots[0]!, 0.5))
    o.phase = 'storm'; o.t = TUNING.opening.storm * 0.4
    expect(openingPose(o, shots, storm)).toEqual(storm(0.4))
    o.phase = 'trash'
    expect(openingPose(o, shots, storm)).toEqual(storm(1))
    o.phase = 'after'; o.t = 0
    near(openingPose(o, shots, storm), shots[0]!.from)
    expect(afterPose(shots[0]!, 1)).not.toEqual(shots[0]!.from)
  })
  it('the trader shot follows a ship when there is one, else drifts on its own', () => {
    const o = newOpening(); o.t = TUNING.opening.shotLength * 2.5
    const ship = { x: 9, y: 1, z: 9, heading: 1 }
    expect(openingPose(o, shots, storm, ship)).toEqual(followPose(ship, 0.5))
    expect(openingPose(o, shots, storm)).toEqual(shotPose(shots[2]!, 0.5))
  })
  it('the dev seek lands in the phase, `u` through it, the world flag and the cover as the phase has them', () => {
    const o = seekOpening('storm', 0.5)
    expect(o.phase).toBe('storm'); expect(phaseU(o)).toBeCloseTo(0.5); expect(o.switched).toBe(false); expect(o.cover).toBe(0)
    const t = seekOpening('trash', 0)
    expect(t.cover).toBe(1); expect(t.switched).toBe(false)
    expect(seekOpening('after', 0.5).switched).toBe(true)
    expect(seekOpening('establishing', 0.99).total).toBeGreaterThan(phaseLength('establishing') * 0.98)
  })
})

describe('the Mayor\'s briefing', () => {
  const t = introTalk(0, 'Golden Dunes'), lines = t.nodes.intro!.lines
  it('is a mission briefing, no amnesia: the storms came from the south-west, go and find out and help the world heal', () => {
    expect(lines).toHaveLength(4)
    const all = lines.join(' ')
    expect(all).not.toMatch(/remember|found you|your name|who you are|memories/i)
    expect(all).toMatch(/south-west/)
    expect(all).toMatch(/find out/)
    expect(all).toMatch(/heal/)
    expect(all).toMatch(/sailboat/)
    expect(all).toContain('Golden Dunes')
    expect(all).not.toContain('*')
  })
  it('keeps the approved reply and the structure (one reply that ends the intro)', () => {
    const c = t.nodes.intro!.choices!
    expect(c).toHaveLength(1)
    expect(c[0]!.act).toBe('introDone')
  })
})

describe('the wiring in src/main.ts', () => {
  it('UTOPIA is the live mode (let), UTOPIA_URL the dev URL; the URL meanings use UTOPIA_URL', () => {
    expect(main).toMatch(/const UTOPIA_URL = import\.meta\.env\.DEV && PARAMS\.has\('utopia'\)/)
    expect(main).toMatch(/\nlet UTOPIA = UTOPIA_URL\n/)
    expect(main).toMatch(/let introPending = !SCENE && !UTOPIA_URL && !NO_INTRO/)
    expect(main).toMatch(/introPending = !UTOPIA_URL && !NO_INTRO/)
    expect(main).toMatch(/utopia: UTOPIA_URL \}\)/)
    expect(main).toMatch(/UTOPIA_URL \|\| !world\) \{ notify\('Pirate base: free sailing only'/)
    expect(main).toMatch(/UTOPIA_URL \|\| !world\) \{ notify\('Base ready: free sailing only'/)
  })
  it('New game starts the opening after the reset (both paths); the old HOOK note is gone; the world waits for it', () => {
    expect(main).toMatch(/if \(erase\) resetEverything\(\)\n  startOpening\(\)/)
    expect(main).not.toContain('HOOK for Q374')
    expect(main).toMatch(/if \(openingRun\) \{ parkOpeningShip\(\); return \}[^\n]*\n  if \(!SCENE && introPending\) \{ enterIntroDock\(\); return \}/)
  })
  it('the opening is a cinematic whose toasts wait and its own step, dust cover and skip button', () => {
    expect(main).toMatch(/const anyCine = \(\): boolean => [^\n]*!!openingRun/)
    expect(main).toMatch(/const shipKin = \(\): boolean => [^\n]*!!openingRun/)
    expect(main).toMatch(/else if \(openingRun\) stepOpeningRun\(act\.skipCinematic\)/)
    expect(main).toMatch(/function notify\([^\n]*if \(noticeHeld\(\)\) \{ noticeHold = holdNotice/) // (Q824: queued, not dropped)
    expect(main).toMatch(/if \(!pause\.paused && !pause\.map && !questsOpen\) drawOpeningCover\(W, H\)/)
    expect(main).toMatch(/touch\.skipOn = openingRun \? true/)
  })
  it('the player\'s ship is never stepped and the storm never spawns, carries or strikes during it', () => {
    expect(main).toMatch(/!freeze\.scene && !endingRun && !openingRun\) \{ const mine/)
    expect(main).toMatch(/spawn: !SCENE && !openingRun/)
    expect(main).toMatch(/R\.storm\.carried = true/)
  })
  it('the switch drops the dock progression and builds the real start; the dev route and hooks exist (local runs)', () => {
    expect(main).toMatch(/function enterOpeningWorld\(utopia: boolean\): void \{\n  UTOPIA = utopia \? true : UTOPIA_URL\n  dockProgLoaded = undefined\n  persistent = false\n  loadScene\(undefined\)/)
    expect(main).toMatch(/PARAMS\.has\('opening'\)/)
    expect(main).toMatch(/openingSeek: \(phase: OpeningPhase, u = 0\) =>/)
    expect(main).toMatch(/openingPhase: \(\) =>/)
  })
  it('a brand-new world writes nothing before the intro\'s reply, the trails included', () => {
    expect(main).toMatch(/if \(trailsSeed === undefined \|\| introPending\) return/)
  })
  it('the cover is drawn before the letterbox, the Skip hint, the touch buttons and the toast, and never over the pause menu, the map or the Logbook', () => {
    const cover = main.indexOf('drawOpeningCover(W, H) // (Q773'), bars = main.indexOf("if (barsNow() > 0.001 && !pause.map) { // the docking"), touchUi = main.indexOf('if (cine) touchUi()'), toast = main.indexOf('drawToast(W, H) // (after the letterbox')
    expect(cover).toBeGreaterThan(0); expect(cover).toBeLessThan(bars); expect(bars).toBeLessThan(touchUi); expect(touchUi).toBeLessThan(toast)
    expect(main).not.toMatch(/drawOpeningCover\(W, H\) \/\/ \(Q773: the dust over everything/)
  })
  it('the world switch keeps the player\'s own chase pose, not the storm shot\'s pitch', () => {
    expect(main).toMatch(/stub\.camBefore = tourCam = \{ yaw: cam\.yaw, pitch: cam\.pitch, distance: cam\.distance \}/)
    expect(main).toMatch(/tourCam = R\.camBefore \? \{ \.\.\.R\.camBefore \} : undefined/)
    expect(main).not.toMatch(/enterOpeningWorld\(false\)\n  tourCam = \{ yaw: cam\.yaw/)
  })
  it('Exit to the main menu ends the opening (the Utopia half reloads, as Utopia does; the real half is cleaned up) and a later New game starts a fresh one', () => {
    expect(main).toMatch(/function abortOpening\(\): void \{\n  const R = openingRun\n  if \(!R\) return\n  openingRun = undefined\n  haptics\.setContinuous\('opening', 0, 0\); stopRumble\(\)\n  UTOPIA = UTOPIA_URL\n[^\n]*storms\.list\.splice[^\n]*\n  restoreAfterScene\(\)\n\}/)
    expect(main).toMatch(/const openingUtopia = !!openingRun && !openingRun\.o\.switched[^\n]*\n  abortOpening\(\)[^\n]*\n  if \(SCENE \|\| UTOPIA \|\| openingUtopia\)/)
    expect(main).toMatch(/function startOpening\([^)]*\): boolean \{\n  if \(openingRun \|\|/) // (a fresh one: only a running one blocks it)
  })
  it('pausing during the opening stops its clock and its cover; the Logbook and the map also hide the cover', () => {
    expect(main).toMatch(/if \(!pause\.paused && !pause\.map && !questsOpen\) drawOpeningCover/)
    expect(main).toMatch(/!endingRun && !openingRun && !pause\.paused && !pause\.map && dock\.phase !== 'waiting' && afkStill\(\)/) // (no auto-pause kicks in while it plays)
  })
  it('Q826: the wall\'s near edge never passes the camera: it halts edgeMargin m in front of the closest pose', () => {
    const dir: [number, number] = [-1, 0], reach = 500, end = stormEnd(SITE, dir, 3, reach)
    expect(end).toBeGreaterThan(0)
    for (let u = 0; u <= 1.0001; u += 0.02) {
      const c = stormCenter(SITE, dir, reach, u, end), e = eyeOf(stormPose(SITE, dir, 3, u))
      const edge = (c.x - SITE.cx) * dir[0] + (c.z - SITE.cz) * dir[1] - reach // the near edge along dir
      const eye = (e.x - SITE.cx) * dir[0] + (e.z - SITE.cz) * dir[1]
      expect(edge - eye).toBeGreaterThanOrEqual(TUNING.opening.edgeMargin - 1e-6)
    }
    expect(stormCenter(SITE, dir, reach, 1, end).x).toBeCloseTo(SITE.cx - end)
  })
  it('Q826: the full brown-out holds trashMin s (2.4 s longer than before) and the dark brown rises, holds, and eases off with the cover', () => {
    expect(TUNING.opening.trashMin).toBeGreaterThanOrEqual(3.5)
    const o = newOpening('storm')
    expect(openingDarkness(o)).toBe(0)
    o.t = phaseLength('storm') * 0.6; const mid = openingDarkness(o)
    o.t = phaseLength('storm') * 0.99; expect(openingDarkness(o)).toBeGreaterThan(mid)
    expect(mid).toBeGreaterThan(TUNING.stormLook.lanternAt * 0.5)
    expect(openingDarkness({ phase: 'trash', t: 1, cover: 1 })).toBe(TUNING.opening.darkPeak)
    expect(openingDarkness({ phase: 'after', t: 1, cover: 0 })).toBe(0)
    expect(openingDarkness({ phase: 'establishing', t: 1, cover: 0 })).toBe(0)
  })
  it('Q826: the rumble is 0 in the shots and after, rises through the storm, holds in the brown-out, and is 0 at Rumble 0 %', () => {
    for (const phase of ['establishing', 'after', 'mayor'] as const) expect(openingRumble({ phase, t: 1 }).strong).toBe(0)
    const L = phaseLength('storm'), a = openingRumble({ phase: 'storm', t: 0.1 * L }), b = openingRumble({ phase: 'storm', t: 0.9 * L }), c = openingRumble({ phase: 'trash', t: 1 })
    expect(a.strong).toBeGreaterThan(0); expect(b.strong).toBeGreaterThan(a.strong); expect(c.strong).toBeGreaterThanOrEqual(b.strong); expect(c.weak).toBeGreaterThan(0)
    expect(openingRumble({ phase: 'storm', t: 0.5 * L }, 0)).toEqual({ strong: 0, weak: 0 })
    expect(openingRumble({ phase: 'trash', t: 1 }, 0)).toEqual({ strong: 0, weak: 0 })
    const o = newOpening('storm'); stepOpening(o, 1 / 60, true); expect(o.total).toBeLessThan(TUNING.opening.skipGuard + 99)
  })
  it('Q826: main stops the opening rumble when the opening ends or aborts', () => {
    expect(main).toMatch(/openingRumbleTick\(o\)/)
    expect(main.match(/haptics\.setContinuous\('opening', 0, 0\)/g)!.length).toBeGreaterThanOrEqual(3)
  })
})
