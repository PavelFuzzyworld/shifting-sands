import { describe, expect, it } from 'vitest'
import { minDist, newFocusState, stepFocus, streamAnchors, wantFocus } from '../src/sim/viewFocus.ts'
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
