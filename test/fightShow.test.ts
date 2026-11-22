// Q585 / Q586 (Pavel 2026-11-21 / 22): an action in the fight is shown before the panel comes back (src/sim/fightShow.ts), with ZERO world time passing: the rules are final at once (landNow), the show replays our volley in slow motion on its own clock
// (cues released as the clock passes them), holds the target's old look until its ball lands, the phases pre -> act -> result and their timing, the skip, no result for an action that ended the fight, the words, the camera.
import { describe, expect, it } from 'vitest'
import { act, landNow, newDuel, shipOf, strikeNow, type Fight, type FightEvent, type Poses } from '../src/sim/fight.ts'
import { cueEvents, newShow, showPose, showSide, shownLooks, stepShow, viewRate, type FightShow } from '../src/sim/fightShow.ts'
import { lookOf } from '../src/sim/damageLook.ts'
import { actText, shotText } from '../src/sim/shotReport.ts'
import { TUNING } from '../src/sim/tuning.ts'

const P: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
const T = TUNING.battle.show, dt = 1 / 60
const FIRE = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' } as const
/** Our volley as main.ts does it: act, land at once, strike at once; the show gets the looks from before. */
const fire = (f: Fight = newDuel(1, 'pirateMedium'), poses: Poses = P) => {
  const before = { 'pir:0': lookOf(shipOf(f, 'pir:0')!), 'you:0': lookOf(shipOf(f, 'you:0')!) }
  const r = act(f, FIRE, poses), ev = [...r.events, ...landNow(f, 'you:0'), ...strikeNow(f)]
  return { f, ev, show: newShow('cannons', ev, f, 'you:0', 1, before) }
}
/** Steps the show `secs` real seconds (no press); collects the released cues. */
const run = (s: FightShow, secs: number, cues: FightEvent[] = []): boolean => { let done = false; for (let t = 0; t < secs - 1e-9 && !done; t += dt) { const r = stepShow(s, dt, false); cues.push(...r.cues); done = r.done } return done }

describe('a cannon volley (zero world time, Q586)', () => {
  it('the show knows our volley from the real events: its balls, its first firing and its flight; the cues are our fired and landed balls in time order', () => {
    const { f, ev, show } = fire(), fired = ev.filter((e) => e.kind === 'fired')
    expect(show).toMatchObject({ kind: 'cannons', phase: 'pre', vt: 0, side: 1, ends: false, target: 'pir:0' })
    expect(show.shots).toHaveLength(fired.length); expect(show.t0).toBeCloseTo(f.t, 9); expect(show.flight).toBeCloseTo(30 / TUNING.battle.cannon.speed, 6)
    expect(show.cues.map((c) => c.e.kind).filter((k) => k !== 'fire')).toEqual([...fired.map(() => 'fired'), ...fired.map(() => 'landed')])
    for (let i = 1; i < show.cues.length; i++) expect(show.cues[i]!.at).toBeGreaterThanOrEqual(show.cues[i - 1]!.at)
    expect(show.text).toBe(shotText(show.report!)); expect(show.report!.balls).toBe(fired.length)
  })
  it('pre: a still pause of `pre` s (nothing released, the view still); then the fired cue at the start of the act and the landed cue when the clock reaches the flight', () => {
    const { show } = fire(), got: FightEvent[] = []
    expect(viewRate(show)).toBe(T.rate.pre)
    run(show, T.pre - 0.05, got); expect(show.phase).toBe('pre'); expect(got).toHaveLength(0)
    run(show, 0.1, got); expect(show.phase).toBe('act'); expect(got.some((e) => e.kind === 'fired')).toBe(true); expect(got.some((e) => e.kind === 'landed')).toBe(false)
    expect(viewRate(show)).toBe(show.rate)
    run(show, show.flight / show.rate + 0.05, got); expect(got.some((e) => e.kind === 'landed')).toBe(true); expect(show.vt).toBeCloseTo(show.flight, 9)
  })
  it('the act is in slow motion: about flight / slow + tail real s; a long shot is sped up to fit `actMax`', () => {
    const { show } = fire(); run(show, T.pre + 0.02)
    const want = show.flight / T.slow + T.tail
    expect(run(show, want - 0.1)).toBe(false); expect(show.phase).toBe('act'); run(show, 0.2); expect(show.phase).toBe('result')
    const far = fire(newDuel(1, 'pirateMedium'), { ...P, 'pir:0': { x: 85, z: 0, heading: 0 } }).show
    expect(far.flight / far.rate).toBeLessThanOrEqual(T.actMax + 1e-9); expect(far.rate).toBeGreaterThanOrEqual(T.slow)
  })
  it('the target keeps its old look until its ball lands, then the real one (the rules were final from the start)', () => {
    const { f, show } = fire(), before = show.before['pir:0']!
    expect(shownLooks(show)['pir:0']).toBe(before)
    run(show, T.pre + 0.02); expect(shownLooks(show)['pir:0']).toBe(before)
    run(show, show.flight / show.rate + 0.05); expect(shownLooks(show)['pir:0']).toBeUndefined()
    expect(shipOf(f, 'pir:0')!.stats).not.toBe(before.stats)
  })
  it('a press after `debounce` s skips the rest of the act: every cue released, straight to the result; a press before it does nothing', () => {
    const { show } = fire()
    expect(stepShow(show, dt, true).cues).toHaveLength(0); expect(show.phase).toBe('pre') // (the hold that fired must not skip it)
    show.t = show.total = T.debounce; const r = stepShow(show, dt, true)
    expect(r.cues.length).toBe(show.cues.length); expect(show.cued).toBe(show.cues.length); expect(show.phase).toBe('result'); expect(shownLooks(show)['pir:0']).toBeUndefined()
  })
  it('the skip\'s debounce counts from the show\'s start: a press at the very start of the act (after the pause) skips', () => {
    const { show } = fire(); run(show, T.pre + 0.02); expect(show.phase).toBe('act'); expect(show.t).toBeLessThan(T.debounce)
    const r = stepShow(show, dt, true); expect(show.phase).toBe('result'); expect(r.cues.some((e) => e.kind === 'landed')).toBe(true)
  })
  it('the result goes on by itself after `result` s; a press only counts after `debounce` s', () => {
    const { show } = fire(); run(show, 20); show.phase = 'result'; show.t = 0
    expect(stepShow(show, dt, true).done).toBe(false)
    show.t = T.debounce; expect(stepShow(show, dt, true).done).toBe(true)
    const b = fire().show; b.phase = 'result'; b.t = 0; expect(run(b, T.result - 0.1)).toBe(false); expect(run(b, 0.3)).toBe(true)
  })
  it('a pirate whose morale our volley broke strikes at once (strikeNow): the show ends with the act, no result (the outcome panel says it)', () => {
    let seen = false
    for (let seed = 1; seed < 200 && !seen; seed++) {
      const f = newDuel(seed, 'pirateSmall'); shipOf(f, 'pir:0')!.stats.morale = 1
      const { ev, show } = fire(f)
      if (!ev.some((e) => e.kind === 'end')) continue
      seen = true; expect(f.over).toBeDefined(); expect(show.ends).toBe(true); expect(run(show, 30)).toBe(true)
    }
    expect(seen).toBe(true)
  })
  it('cueEvents takes only our balls and a fire one of them lit, never the pirate\'s', () => {
    const f = newDuel(3, 'pirateMedium'), r = act(f, FIRE, P), them = act(f, { ...FIRE, ship: 'pir:0', target: 'you:0' }, P)
    const ev = [...r.events, ...them.events, ...landNow(f, 'you:0')], cues = cueEvents(ev, 'you:0')
    expect(cues.every((c) => (c.e.kind === 'fired' || c.e.kind === 'landed' ? c.e.shot.from === 'you:0' : c.e.kind === 'fire' && c.e.ship === 'pir:0'))).toBe(true)
    expect(f.flying.every((s) => s.from === 'pir:0')).toBe(true); expect(f.flying.length).toBeGreaterThan(0)
  })
})

describe('the other actions: a short shot on a frozen world', () => {
  it('Brace: the pause, then the act lasts `act` s with its effect released on the first act tick, then the act line as the result', () => {
    const f = newDuel(1, 'pirateMedium'), b = newShow('brace', act(f, { ship: 'you:0', kind: 'brace' }, P).events, f, 'you:0', -1)
    expect(b.text).toBe(actText('braceYou'))
    run(b, T.pre - 0.02); expect(b.phase).toBe('pre'); expect(b.fx).toBe(false)
    let fx = false; for (let i = 0; i < 3 && !fx; i++) fx = stepShow(b, dt, false).fx
    expect(fx).toBe(true); expect(b.phase).toBe('act')
    expect(run(b, T.act - 0.1)).toBe(false); expect(b.phase).toBe('act'); run(b, 0.2); expect(b.phase).toBe('result')
  })
  it('Patch: the act line; our old look until half-way through the act', () => {
    const g = newDuel(1, 'pirateMedium'); shipOf(g, 'you:0')!.stats.hull = 5
    const before = { 'you:0': lookOf(shipOf(g, 'you:0')!) }, pe = act(g, { ship: 'you:0', kind: 'patch' }, P).events, p = newShow('patch', pe, g, 'you:0', 1, before), hull = shipOf(g, 'you:0')!.stats.hull
    expect(p.text).toBe(actText('patchYou', { a: 5, b: hull })); expect(hull).toBeGreaterThan(5)
    expect(shownLooks(p)['you:0']).toBe(before['you:0']); run(p, T.pre + 0.02); expect(shownLooks(p)['you:0']).toBe(before['you:0'])
    run(p, T.act / 2 + 0.05); expect(shownLooks(p)['you:0']).toBeUndefined()
  })
  it('Yield, and a Hail that worked, end the fight: no result phase (the outcome panel\'s title says it)', () => {
    const f = newDuel(1, 'pirateMedium'), y = newShow('yield', act(f, { ship: 'you:0', kind: 'yield' }, P).events, f, 'you:0', 1)
    expect(y.ends).toBe(true); expect(run(y, T.pre + T.act + 0.1)).toBe(true)
    let won = false
    for (let seed = 1; seed < 400 && !won; seed++) {
      const g = newDuel(seed, 'pirateSmall'); shipOf(g, 'pir:0')!.stats.morale = 0; shipOf(g, 'pir:0')!.stats.hull = 1
      const ev = act(g, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, P).events, h = newShow('hail', ev, g, 'you:0', 1)
      if (ev.some((e) => e.kind === 'hail' && e.success)) { won = true; expect(h.ends).toBe(true); expect(run(h, T.pre + T.act + 0.1)).toBe(true) }
    }
    expect(won).toBe(true)
  })
  it('a Hail that failed shows the refusal text with its chance, then the panel comes back', () => {
    let seen = false
    for (let seed = 1; seed < 400 && !seen; seed++) {
      const g = newDuel(seed, 'pirateMedium'), ev = act(g, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, P).events, h = newShow('hail', ev, g, 'you:0', 1), e = ev.find((x) => x.kind === 'hail')
      if (e && e.kind === 'hail' && !e.success) { seen = true; expect(h.ends).toBe(false); expect(h.text).toBe(actText('hailRefused', { pct: e.chance })); run(h, T.pre + T.act + 0.1); expect(h.phase).toBe('result') }
    }
    expect(seen).toBe(true)
  })
})

describe('the camera', () => {
  it('cannons: the look-at point is at our ship in the pause, travels with the ball (smoothly, on the show clock), rests on theirs in the result; the side is kept; the pole is clamped; closer at the impact', () => {
    const { show } = fire(), me = P['you:0']!, foe = P['pir:0']!
    const a = showPose(show, me, foe); show.vt = show.flight / 2; const b = showPose(show, me, foe); show.vt = show.flight; show.phase = 'result'; const c = showPose(show, me, foe)
    expect(a.x).toBeCloseTo(me.x, 3); expect(c.x).toBeCloseTo(foe.x, 3); expect(b.x).toBeGreaterThan(a.x); expect(b.x).toBeLessThan(c.x)
    for (const p of [a, b, c]) { expect(p.distance).toBeGreaterThanOrEqual(T.dist[0] - 1e-9); expect(p.distance).toBeLessThanOrEqual(T.dist[1] + 1e-9); expect(p.pitch).toBe(T.pitch) }
    expect(c.distance).toBeLessThanOrEqual(a.distance)
    const far = showPose(show, me, { ...foe, x: 400 }); expect(far.distance).toBeLessThanOrEqual(T.dist[1] + 1e-9)
    const flipped = { ...show, side: -1 as const, vt: 0 }; expect(showPose(flipped, me, foe).yaw).not.toBeCloseTo(a.yaw, 3)
  })
  it('showSide gives the side the panel camera is on, and showPose keeps it (a camera looking over the shoulder stays on its side)', () => {
    const me = P['you:0']!, foe = P['pir:0']!, look = Math.atan2(-(foe.x - me.x), -(foe.z - me.z))
    expect(showSide(look + 0.7, me, foe)).toBe(1); expect(showSide(look - 0.7, me, foe)).toBe(-1)
    for (const side of [1, -1] as const) { const s = { ...fire().show, side }, y = showPose(s, me, foe).yaw; expect(showSide(y, me, foe)).toBe(side) }
  })
  it('the other actions: our ship in view at the own distance, the yaw drifting a little over the shot', () => {
    const f = newDuel(1, 'pirateMedium'), s = newShow('brace', act(f, { ship: 'you:0', kind: 'brace' }, P).events, f, 'you:0', 1), me = P['you:0']!, foe = P['pir:0']!
    const a = showPose(s, me, foe); s.phase = 'act'; s.t = T.act; const b = showPose(s, me, foe)
    expect([a.x, a.z]).toEqual([me.x, me.z]); expect(a.distance).toBe(T.ownDist); expect(a.pitch).toBe(T.ownPitch); expect(Math.abs(b.yaw - a.yaw)).toBeCloseTo(T.drift, 6)
  })
})
