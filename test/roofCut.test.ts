// Roof cut-away (Q291): a roof comes off only for a house with a sleeper and a camera within `near`, and stays off until the camera is beyond `far`.
import { describe, expect, it } from 'vitest'
import { roofsCut, sleepersPerHouse } from '../src/sim/roofCut.ts'

const houses = [{ x: 0, z: 0 }, { x: 100, z: 0 }]
const cut = (prev: number[], sleepers: number[], camX: number): number[] => [...roofsCut(new Set(prev), houses, sleepers, { x: camX, z: 0 }, 25, 30)]

describe('roofsCut', () => {
  it('cuts the roof of a house with a sleeper when the camera is within near, and no other', () => {
    expect(cut([], [1, 0], 20)).toEqual([0])
    expect(cut([], [1, 0], 26)).toEqual([])
    expect(cut([], [0, 0], 5)).toEqual([]) // nobody asleep there: the roof stays on
    expect(cut([], [1, 1], 90)).toEqual([1]) // the near house is the second one then
  })
  it('keeps a cut roof off until the camera is beyond far (hysteresis), and puts it back there', () => {
    expect(cut([0], [1, 0], 28)).toEqual([0])
    expect(cut([0], [1, 0], 31)).toEqual([])
    expect(cut([], [1, 0], 28)).toEqual([]) // never cut: 28 m is not near
  })
  it('puts the roof back when the sleeper wakes, wherever the camera is', () => {
    expect(cut([0], [0, 0], 3)).toEqual([])
  })
})

describe('sleepersPerHouse', () => {
  it('counts a person walking in (house set, not lying) as well as one lying, so the roof is cut while she is visible', () => {
    const n = sleepersPerHouse(3, [{ house: 1 }, { house: 1 }, {}, { house: 2 }, { house: 9 }])
    expect(n).toEqual([0, 2, 1])
    expect([...roofsCut(new Set(), houses, [0, 1], { x: 90, z: 0 }, 25, 30)]).toEqual([1])
  })
})
