// Q585 (Pavel 2026-11-21): an action in the fight is shown before the panel comes back (src/sim/fightShow.ts): the balls counted from the real rules' events, the phases and their timing, no result for an action that ended the fight, the words, the camera.
import { describe, expect, it } from 'vitest'
import { act, newDuel, shipOf, stepFight, type FightEvent, type Poses } from '../src/sim/fight.ts'
import { newShow, noteShowEvents, showPose, showRuns, showSide, stepShow, type FightShow } from '../src/sim/fightShow.ts'
import { actText, shotText } from '../src/sim/shotReport.ts'
import { TUNING } from '../src/sim/tuning.ts'

const P: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
const T = TUNING.battle.show, dt = 1 / 60
const fire = () => { const f = newDuel(1, 'pirateMedium'), r = act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P); return { f, ev: r.events, show: newShow('cannons', r.events, f, 'you:0', 1) } }
/** Steps the fight (and the show's notes) until our balls have landed. */
const landAll = (f: ReturnType<typeof fire>['f'], s: FightShow): FightEvent[] => { const all: FightEvent[] = []; for (let i = 0; i < 600 && s.balls > 0; i++) { s.t += dt; const ev = stepFight(f, dt, P); noteShowEvents(s, ev, 'you:0'); all.push(...ev) } return all }
const run = (s: FightShow, secs: number, over = false): boolean => { let done = false; for (let t = 0; t < secs && !done; t += dt) done = stepShow(s, dt, false, over).done; return done }

describe('a cannon volley', () => {
  it('counts the balls and the times from the real events: one ball per gun on the facing side, landing later', () => {
    const { f, ev, show } = fire(), fired = ev.filter((e) => e.kind === 'fired')
    expect(show).toMatchObject({ kind: 'cannons', phase: 'act', balls: fired.length, side: 1, ends: false })
    expect(show.balls).toBeGreaterThan(0); expect(show.landsAt).toBeGreaterThan(show.firedAt); expect(show.firedAt).toBeCloseTo(f.t, 6); expect(showRuns(show)).toBe(true)
  })
  it('the world runs only while OUR balls fly: the landings lower the count and merge into one report; the world then freezes (the result phase)', () => {
    const { f, show } = fire(), n = show.balls
    expect(landAll(f, show).filter((e) => e.kind === 'landed')).toHaveLength(n)
    expect(show.balls).toBe(0); expect(show.landedT).toBeDefined(); expect(show.report?.balls).toBe(n); expect(run(show, T.tail + 0.2)).toBe(false)
    expect(show.phase).toBe('result'); expect(show.text).toBe(shotText(show.report!)); expect(showRuns(show)).toBe(false)
  })
  it('the act ends `tail` s after the last ball lands (not before) and at `max` at the latest; a stuck count cannot hold it', () => {
    const { f, show } = fire(); landAll(f, show); show.t = 0; show.landedT = 0
    expect(run(show, T.tail - 0.1)).toBe(false); expect(show.phase).toBe('act'); run(show, 0.2); expect(show.phase).toBe('result')
    const stuck = fire().show; stuck.t = 0; run(stuck, T.max - 0.05); expect(stuck.phase).toBe('act'); run(stuck, 0.1); expect(stuck.phase === 'result' || stuck.text === '').toBe(true)
  })
  it('the result goes on by itself after `result` s; a press only counts after `debounce` s', () => {
    const { f, show } = fire(); landAll(f, show); run(show, T.tail + 0.2); expect(show.phase).toBe('result')
    expect(stepShow(show, dt, true, false).done).toBe(false) // (the hold that fired the shot must not skip it)
    show.t = T.debounce; expect(stepShow(show, dt, true, false).done).toBe(true)
    const b = fire(); landAll(b.f, b.show); run(b.show, T.tail + 0.2); b.show.t = 0; expect(run(b.show, T.result - 0.1)).toBe(false); expect(run(b.show, 0.3)).toBe(true)
  })
  it('a fight that ends under the act (our ship sunk by their fire) with none of our balls landed ends the act at once', () => {
    const { show } = fire(); expect(stepShow(show, dt, false, true).done).toBe(true)
  })
})

describe('the other actions: a short shot on a frozen world', () => {
  it('Brace and Patch: the act lasts `act` s, then the result is the act line (one line for the News group too); the world stays frozen', () => {
    const f = newDuel(1, 'pirateMedium'); shipOf(f, 'you:0')!.stats.hull = 5
    const b = newShow('brace', act(f, { ship: 'you:0', kind: 'brace' }, P).events, f, 'you:0', -1)
    expect(showRuns(b)).toBe(false); expect(b.text).toBe(actText('braceYou')); expect(run(b, T.act - 0.1)).toBe(false); expect(b.phase).toBe('act'); run(b, 0.2); expect(b.phase).toBe('result')
    const g = newDuel(1, 'pirateMedium'); shipOf(g, 'you:0')!.stats.hull = 5
    const pe = act(g, { ship: 'you:0', kind: 'patch' }, P).events, p = newShow('patch', pe, g, 'you:0', 1), hull = shipOf(g, 'you:0')!.stats.hull
    expect(p.text).toBe(actText('patchYou', { a: 5, b: hull })); expect(hull).toBeGreaterThan(5)
  })
  it('Yield, and a Hail that worked, end the fight: no result phase (the outcome panel\'s title says it)', () => {
    const f = newDuel(1, 'pirateMedium'), y = newShow('yield', act(f, { ship: 'you:0', kind: 'yield' }, P).events, f, 'you:0', 1)
    expect(y.ends).toBe(true); expect(run(y, T.act + 0.1)).toBe(true)
    let won = false
    for (let seed = 1; seed < 400 && !won; seed++) {
      const g = newDuel(seed, 'pirateSmall'); shipOf(g, 'pir:0')!.stats.morale = 0; shipOf(g, 'pir:0')!.stats.hull = 1
      const ev = act(g, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, P).events, h = newShow('hail', ev, g, 'you:0', 1)
      if (ev.some((e) => e.kind === 'hail' && e.success)) { won = true; expect(h.ends).toBe(true); expect(run(h, T.act + 0.1)).toBe(true) }
    }
    expect(won).toBe(true)
  })
  it('a Hail that failed shows the refusal text with its chance, then the panel comes back', () => {
    let seen = false
    for (let seed = 1; seed < 400 && !seen; seed++) {
      const g = newDuel(seed, 'pirateMedium'), ev = act(g, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, P).events, h = newShow('hail', ev, g, 'you:0', 1), e = ev.find((x) => x.kind === 'hail')
      if (e && e.kind === 'hail' && !e.success) { seen = true; expect(h.ends).toBe(false); expect(h.text).toBe(actText('hailRefused', { pct: e.chance })); run(h, T.act + 0.1); expect(h.phase).toBe('result') }
    }
    expect(seen).toBe(true)
  })
})

describe('the camera', () => {
  it('cannons: the look-at point starts at our ship and ends on theirs with the ball (smoothly); the side is kept; the pole is clamped; it gets closer at the impact', () => {
    const { show } = fire(), me = P['you:0']!, foe = P['pir:0']!
    const a = showPose(show, me, foe, show.firedAt), b = showPose(show, me, foe, (show.firedAt + show.landsAt) / 2), c = showPose(show, me, foe, show.landsAt + 1)
    expect(a.x).toBeCloseTo(me.x, 3); expect(c.x).toBeCloseTo(foe.x, 3); expect(b.x).toBeGreaterThan(a.x); expect(b.x).toBeLessThan(c.x)
    for (const p of [a, b, c]) { expect(p.distance).toBeGreaterThanOrEqual(T.dist[0] - 1e-9); expect(p.distance).toBeLessThanOrEqual(T.dist[1] + 1e-9); expect(p.pitch).toBe(T.pitch) }
    expect(c.distance).toBeLessThanOrEqual(a.distance)
    const far = showPose(show, me, { ...foe, x: 400 }, show.landsAt + 1); expect(far.distance).toBeLessThanOrEqual(T.dist[1] + 1e-9)
    const flipped = { ...show, side: -1 as const }; expect(showPose(flipped, me, foe, show.firedAt).yaw).not.toBeCloseTo(a.yaw, 3)
  })
  it('showSide gives the side the panel camera is on, and showPose keeps it (a camera looking over the shoulder stays on its side)', () => {
    const me = P['you:0']!, foe = P['pir:0']!, look = Math.atan2(-(foe.x - me.x), -(foe.z - me.z))
    expect(showSide(look + 0.7, me, foe)).toBe(1); expect(showSide(look - 0.7, me, foe)).toBe(-1)
    for (const side of [1, -1] as const) { const s = { ...fire().show, side }, y = showPose(s, me, foe, 0).yaw; expect(showSide(y, me, foe)).toBe(side) }
  })
  it('the other actions: our ship in view at the own distance, the yaw drifting a little over the shot', () => {
    const f = newDuel(1, 'pirateMedium'), s = newShow('brace', act(f, { ship: 'you:0', kind: 'brace' }, P).events, f, 'you:0', 1), me = P['you:0']!, foe = P['pir:0']!
    const a = showPose(s, me, foe, 0); s.t = T.act; const b = showPose(s, me, foe, 0)
    expect([a.x, a.z]).toEqual([me.x, me.z]); expect(a.distance).toBe(T.ownDist); expect(a.pitch).toBe(T.ownPitch); expect(Math.abs(b.yaw - a.yaw)).toBeCloseTo(T.drift, 6)
  })
})
