import { describe, expect, it } from 'vitest'
import { MOUSE_LOOK_MAX_STEP, mouseLookTurn } from '../src/input/mouseLook.ts'

describe('mouseLookTurn', () => {
  it('drag right turns the camera yaw negative (like the touch drag), proportional to sensitivity', () => {
    expect(mouseLookTurn(100, 0, 0.004, true).yaw).toBeCloseTo(-0.4)
    expect(mouseLookTurn(-50, 0, 0.004, true).yaw).toBeCloseTo(0.2)
  })
  it('vertical drag honours invertY (inverted: drag up tilts the pole up, like the stick pushed up and the touch drag)', () => {
    expect(mouseLookTurn(0, -100, 0.004, true).pitch).toBeCloseTo(0.4)
    expect(mouseLookTurn(0, -100, 0.004, false).pitch).toBeCloseTo(-0.4)
    expect(mouseLookTurn(0, 100, 0.004, false).pitch).toBeCloseTo(0.4)
  })
  it('no drag, no turn', () => {
    expect(mouseLookTurn(0, 0, 0.004, true)).toEqual({ yaw: 0, pitch: 0 })
    expect(mouseLookTurn(0, 0, 0.004, false)).toEqual({ yaw: 0, pitch: 0 })
  })
  it('a huge jump is clamped to one step', () => {
    expect(mouseLookTurn(1e6, 1e6, 0.004, true)).toEqual({ yaw: -MOUSE_LOOK_MAX_STEP, pitch: -MOUSE_LOOK_MAX_STEP })
    expect(mouseLookTurn(-1e6, -1e6, 0.004, true)).toEqual({ yaw: MOUSE_LOOK_MAX_STEP, pitch: MOUSE_LOOK_MAX_STEP })
  })
  it('non-finite input is ignored', () => {
    expect(mouseLookTurn(NaN, 5, 0.004, true)).toEqual({ yaw: 0, pitch: 0 })
  })
})
