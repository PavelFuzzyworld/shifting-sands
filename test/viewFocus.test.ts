import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { farWakes, glassFocusPoint, minDist, newFocusState, stepFocus, streamAnchors, wantFocus } from '../src/sim/viewFocus.ts'
import { newGlass } from '../src/sim/spyglass.ts'
import { TUNING } from '../src/sim/tuning.ts'

const C = TUNING.viewFocus
const ship = { x: 0, z: 0 }

describe('wantFocus: priority', () => {
  it('the ending\'s stream focus, then the sight, then the glass, then where the camera looks', () => {
    const p = (x: number) => ({ x, z: 0 })
    expect(wantFocus({ stream: p(1), sight: p(2), glass: p(3), look: p(4) })).toEqual({ x: 1, z: 0, src: 'stream' })
    expect(wantFocus({ sight: p(2), glass: p(3), look: p(4) })).toEqual({ x: 2, z: 0, src: 'sight' })
    expect(wantFocus({ glass: p(3), look: p(4) })).toEqual({ x: 3, z: 0, src: 'glass' })
    expect(wantFocus({ look: p(4) })).toEqual({ x: 4, z: 0, src: 'look' })
    expect(wantFocus({})).toBeUndefined()
  })
  it('a higher source within minGap of the ship does not block a lower, far one (a sight 31 m away, a look-at 568 m away: the look-at)', () => {
    const ship = { x: -425, z: 305 }
    expect(wantFocus({ sight: { x: -394, z: 294 }, look: { x: 144, z: -103 } }, ship)).toEqual({ x: 144, z: -103, src: 'look' })
    expect(wantFocus({ stream: { x: -420, z: 300 }, sight: { x: 200, z: 305 }, look: { x: 144, z: -103 } }, ship)).toMatchObject({ src: 'sight' }) // (order kept among far ones)
    expect(wantFocus({ sight: { x: -394, z: 294 }, look: { x: -400, z: 300 } }, ship)).toBeUndefined() // (all near: none)
  })
})

describe('stepFocus: the far anchor', () => {
  it('is used only farther than minGap from the ship', () => {
    expect(stepFocus(newFocusState(), { x: C.minGap - 1, z: 0, src: 'look' }, ship, 0.016).far).toBeUndefined()
    expect(stepFocus(newFocusState(), { x: C.minGap + 1, z: 0, src: 'look' }, ship, 0.016).far).toEqual({ x: C.minGap + 1, z: 0 })
  })
  it('moves only when the wanted point is farther than regrab from it (the ending\'s stream focus is followed exactly)', () => {
    let st = stepFocus(newFocusState(), { x: 500, z: 0, src: 'sight' }, ship, 0.016)
    st = stepFocus(st, { x: 500 + C.regrab - 1, z: 0, src: 'sight' }, ship, 0.016)
    expect(st.far).toEqual({ x: 500, z: 0 })
    st = stepFocus(st, { x: 500 + C.regrab + 1, z: 0, src: 'sight' }, ship, 0.016)
    expect(st.far).toEqual({ x: 500 + C.regrab + 1, z: 0 })
    st = stepFocus(st, { x: 700, z: 5, src: 'stream' }, ship, 0.016)
    expect(st.far).toEqual({ x: 700, z: 5 })
  })
  it('lingers `linger` real seconds after nothing is wanted, then goes; wanting again resets the clock', () => {
    let st = stepFocus(newFocusState(), { x: 500, z: 0, src: 'sight' }, ship, 0.016)
    st = stepFocus(st, undefined, ship, C.linger - 0.5)
    expect(st.far).toBeDefined()
    st = stepFocus(st, { x: 500, z: 0, src: 'sight' }, ship, 0.016)
    expect(st.idle).toBe(0)
    st = stepFocus(st, undefined, ship, C.linger - 0.5)
    expect(st.far).toBeDefined()
    st = stepFocus(st, undefined, ship, 0.6)
    expect(st.far).toBeUndefined()
  })
  it('a wanted point back near the ship counts as nothing wanted', () => {
    let st = stepFocus(newFocusState(), { x: 500, z: 0, src: 'sight' }, ship, 0.016)
    st = stepFocus(st, { x: 10, z: 0, src: 'look' }, ship, C.linger + 0.1)
    expect(st.far).toBeUndefined()
  })
})

describe('streamAnchors / minDist', () => {
  it('the ship is solid and first; the far anchor is view-only', () => {
    expect(streamAnchors(ship, undefined)).toEqual([{ x: 0, z: 0, solid: true }])
    expect(streamAnchors(ship, { x: 9, z: 9 })).toEqual([{ x: 0, z: 0, solid: true }, { x: 9, z: 9, solid: false }])
  })
  it('minDist is the distance to the nearest anchor', () => {
    expect(minDist([{ x: 0, z: 0 }, { x: 100, z: 0 }], 90, 0)).toBe(10)
    expect(minDist([], 0, 0)).toBe(Infinity)
  })
})

describe('glassFocusPoint (S3): the spyglass\'s ground point', () => {
  const eye = { x: 0, y: 6, z: 0, yaw: 0, pitch: 0 } // looking along -z
  const flat = (): number => 0
  const glass = (o: Partial<ReturnType<typeof newGlass>>) => ({ ...newGlass(), on: true, ...o })
  it('needs the glass on and zoomed to glassZoom or more', () => {
    const down = { pitch: -0.05 }
    expect(glassFocusPoint(glass({ ...down, zoom: C.glassZoom }), eye, flat)).toBeDefined()
    expect(glassFocusPoint(glass({ ...down, zoom: C.glassZoom - 0.1 }), eye, flat)).toBeUndefined()
    expect(glassFocusPoint({ ...glass({ ...down, zoom: 4 }), on: false }, eye, flat)).toBeUndefined()
  })
  it('is the ground hit along the view (pitch down 0.05 rad from 6 m: about 120 m ahead), not further than glassReach', () => {
    const p = glassFocusPoint(glass({ pitch: -0.05, zoom: 3 }), eye, flat)!
    expect(p.x).toBeCloseTo(0, 5)
    expect(-p.z).toBeGreaterThan(100); expect(-p.z).toBeLessThan(140)
    expect(glassFocusPoint(glass({ pitch: -0.005, zoom: 3 }), eye, flat)).toBeUndefined() // (the ground would be 1200 m off: beyond the 900 m reach)
    expect(glassFocusPoint(glass({ pitch: 0.05, zoom: 3 }), eye, flat)).toBeUndefined() // (over the horizon: the camera's look-at takes over)
    const yawed = glassFocusPoint(glass({ yaw: Math.PI / 2, pitch: -0.05, zoom: 3 }), eye, flat)! // (turned left: looks along -x)
    expect(-yawed.x).toBeGreaterThan(100); expect(Math.abs(yawed.z)).toBeLessThan(1e-6)
  })
  it('hits rising ground (a hill 300 m off)', () => {
    const hill = (_x: number, z: number): number => (z < -300 ? 40 : 0)
    const p = glassFocusPoint(glass({ pitch: 0, zoom: 3 }), eye, hill)!
    expect(-p.z).toBeGreaterThan(300); expect(-p.z).toBeLessThan(312)
  })
  it('panning across the horizon does not thrash the far anchor: it moves only past regrab, and a gap is bridged by the linger', () => {
    let st = newFocusState(); const moves: number[] = []
    let last: { x: number; z: number } | undefined
    for (let i = 0; i < 60; i++) { // a slow pan: the point glides 10 m a step along the ground
      const want = wantFocus({ glass: { x: 400 + i * 10, z: 0 } }, ship)
      st = stepFocus(st, want, ship, 0.016)
      if (st.far && (!last || st.far.x !== last.x)) { moves.push(st.far.x); last = st.far }
    }
    for (let i = 1; i < moves.length; i++) expect(moves[i]! - moves[i - 1]!).toBeGreaterThan(C.regrab)
    expect(moves.length).toBeLessThanOrEqual(6) // (600 m of pan = a handful of regrabs, not 60)
    for (let i = 0; i < 20; i++) st = stepFocus(st, undefined, ship, 0.016) // (the look went over the horizon for a moment: the anchor stays)
    expect(st.far).toBeDefined()
  })
  it('the glass slot sits between the sight and the look in wantFocus, and a glass point near the ship passes the look-at down', () => {
    expect(wantFocus({ glass: { x: 500, z: 0 }, look: { x: 0, z: 400 } }, ship)).toMatchObject({ src: 'glass', x: 500 })
    expect(wantFocus({ sight: { x: 0, z: 300 }, glass: { x: 500, z: 0 } }, ship)).toMatchObject({ src: 'sight' })
    expect(wantFocus({ glass: { x: 40, z: 0 }, look: { x: 0, z: 400 } }, ship)).toMatchObject({ src: 'look' })
  })
})

describe('farWakes (S4): which places the far anchor alone wakes', () => {
  const R = TUNING.agents.simRange
  const place = (key: string, x: number, z = 0, range = R) => ({ key, x, z, range })
  const far = { x: 800, z: 0 }
  it('with no far anchor nothing is returned and the awake set is emptied (the ship\'s places are the caller\'s own, unbudgeted test: bit-identical to before)', () => {
    const awake = new Set(['a'])
    expect(farWakes(ship, undefined, [place('a', 800)], awake).size).toBe(0)
    expect(awake.size).toBe(0)
  })
  it('wakes a place round the far anchor, not one beyond its range, and never one the ship\'s own range covers', () => {
    const w = farWakes(ship, far, [place('in', 800 + R - 1), place('out', 800 + R + 1), place('ship', R - 1)], new Set())
    expect([...w]).toEqual(['in'])
  })
  it('at most wakesPerFrame NEW places wake a frame, nearest the far anchor first; the awake ones keep going; each place wakes once (no double step)', () => {
    const places = [place('c', 800 + 300), place('a', 800 + 10), place('b', 800 - 100)]
    const awake = new Set<string>()
    expect(C.wakesPerFrame).toBe(1)
    expect([...farWakes(ship, far, places, awake)]).toEqual(['a'])
    expect([...farWakes(ship, far, places, awake)].sort()).toEqual(['a', 'b'])
    expect([...farWakes(ship, far, places, awake)].sort()).toEqual(['a', 'b', 'c'])
    expect([...farWakes(ship, far, places, awake)].sort()).toEqual(['a', 'b', 'c']) // (steady: all three, once each: a Set)
  })
  it('a place that leaves the far disc is released, and wakes afresh (budgeted) if it comes back; the linger going releases all', () => {
    const awake = new Set<string>(), p = place('a', 800)
    farWakes(ship, far, [p], awake)
    expect(farWakes(ship, { x: 2000, z: 0 }, [p], awake).size).toBe(0)
    expect([...farWakes(ship, far, [p], awake)]).toEqual(['a'])
    farWakes(ship, undefined, [p], awake)
    expect(awake.size).toBe(0)
  })
})

describe('main.ts wiring (S4 budget, S3 eye)', () => {
  const main = readFileSync('src/main.ts', 'utf8')
  const body = (head: string): string => { const i = main.indexOf(head); expect(i, head).toBeGreaterThan(0); return main.slice(i, main.indexOf('\n}\n', i)) }
  it('each place is gated by ONE may() test, in one stepper, and each stepper is called from stepAgents only', () => {
    expect(body('function stepAgents(now: number): void {').match(/may\(/g)!.length).toBe(1) // (the villages' loop test; the folk steppers get it passed in)
    for (const [head, call] of [['function stepOutcropFolk(', 'stepOutcropFolk('], ['function stepMarinaFolk(', 'stepMarinaFolk('], ['function stepForestFolk(', 'stepForestFolk(']] as const) {
      expect(body(head).match(/may\(/g)!.length).toBe(1)
      expect(main.split(call).length - 1).toBe(2) // (the definition and the one call in stepAgents)
    }
    for (const l of ['settleVillage(', 'stepVillage(']) expect(main.split(l).length - 1).toBeLessThanOrEqual(3)
    expect(body('function agentGate(): AgentGate {')).toContain('farWakes(ship, far, places, farAwake)')
    expect(body('function agentGate(): AgentGate {')).toContain('if (!far) { farAwake.clear(); return (_k, x, z, range) => Math.hypot(x - ship.x, z - ship.z) <= range }')
  })
  it('resetViewFocus clears the glass point, the far anchor and the awake places', () => {
    const r = main.slice(main.indexOf('const resetViewFocus ='), main.indexOf('\n', main.indexOf('const resetViewFocus =')))
    expect(r).toContain('focusState = newFocusState()'); expect(r).toContain('glassPoint = undefined'); expect(r).toContain('farAwake.clear()')
  })
  it('the glass\'s view and the far anchor\'s ground point use the same eye (glassViewEye: the ride\'s look-around eye, else the masthead)', () => {
    expect(main).toContain('const glassViewEye = (): EyePose => (lookS.on && lookPose ? lookPose.eye : glassEyeNow())')
    expect(main).not.toMatch(/lookS\.on && lookPose \? lookPose\.eye : glassEyeNow\(\)(?!\))/)
    expect(main).toContain('glassFocusPoint(glass, glassViewEye(),')
    expect(body('function stepGlassView(act: Actions): void {')).not.toContain('glassEyeNow()')
  })
})
