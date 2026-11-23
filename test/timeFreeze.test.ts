import { describe, expect, it } from 'vitest'
import { hullColliders } from '../src/sim/traffic.ts'
import { freezeToast, newFreeze, toggleFreeze, worldDt } from '../src/sim/timeFreeze.ts'
import { decide, PHYSICAL, type Ctl, type Frame } from '../src/input/controlMode.ts'

describe('frozen NPC hulls are static colliders (reviewer 2026-11-13)', () => {
  it('a trade ship hull while frozen has no velocity, so a hit against it is resolved as against a static object', () => {
    const pose = { x: 10, z: -4, heading: 0.7, vx: 6, vz: -3 }
    const moving = hullColliders(pose, 'cargoA'), still = hullColliders(pose, 'cargoA', false)
    expect(moving.every((c) => c.vx === 6 && c.vz === -3)).toBe(true)
    expect(still.every((c) => c.vx === 0 && c.vz === 0)).toBe(true)
    expect(still.map((c) => [c.x, c.z, c.r])).toEqual(moving.map((c) => [c.x, c.z, c.r])) // the same circles, only still
  })
})

describe('time freeze state', () => {
  it('starts running; each toggle flips it and reports the new state', () => {
    const s = newFreeze()
    expect(s.frozen).toBe(false)
    expect(toggleFreeze(s)).toBe(true)
    expect(s.frozen).toBe(true)
    expect(toggleFreeze(s)).toBe(false)
  })
  it('gives the world a zero step while frozen and the full step otherwise', () => {
    const s = newFreeze()
    expect(worldDt(s, 1 / 60)).toBe(1 / 60)
    toggleFreeze(s)
    expect(worldDt(s, 1 / 60)).toBe(0)
  })
  it('toasts', () => {
    expect(freezeToast(true)).toBe('Time frozen')
    expect(freezeToast(false)).toBe('Time running')
  })
})

describe('freeze control', () => {
  const frame = (o: { held?: Ctl[]; pressed?: Ctl[]; paused?: boolean; map?: boolean }): Frame => ({ held: new Set(o.held ?? []), pressed: new Set(o.pressed ?? []), paused: o.paused ?? false, mapOpen: o.map ?? false, throttle: 0, brake: 0 })
  it('is Cross / B pressed, debug only; it works while the clock scrub is held; Interact stays off in debug', () => {
    expect(PHYSICAL.pressed.freeze).toEqual({ pad: 'cross', keys: ['KeyB'] })
    expect(decide(frame({ held: ['debug'], pressed: ['freeze'] })).toggleFreeze).toBe(true)
    expect(decide(frame({ pressed: ['freeze'] })).toggleFreeze).toBe(false)
    expect(decide(frame({ map: true, held: ['debug'], pressed: ['freeze'] })).toggleFreeze).toBe(false)
    expect(decide(frame({ held: ['debug', 'scrubFwd'], pressed: ['freeze', 'interact'] }))).toMatchObject({ toggleFreeze: true, scrub: 1, interact: false })
  })
})

describe('the train menu freezes the world (Q312)', () => {
  it('the menu flag gives the world a zero step like the debug toggle; the two are independent; the village menu never sets it', () => {
    const s = newFreeze()
    expect(s.menu).toBe(false)
    s.menu = true
    expect(worldDt(s, 1 / 60)).toBe(0)
    s.menu = false; s.frozen = true
    expect(worldDt(s, 1 / 60)).toBe(0)
    s.menu = true; s.frozen = false
    expect(worldDt(s, 1 / 60)).toBe(0)
    s.menu = false
    expect(worldDt(s, 1 / 60)).toBe(1 / 60)
    expect(toggleFreeze(s)).toBe(true); expect(s.menu).toBe(false) // (the debug toggle leaves the menu flag alone)
  })
})

describe('a Standoff freezes the world (Q376)', () => {
  it('the battle flag gives the world a zero step like the other two; the three are independent; it starts off', () => {
    const s = newFreeze()
    expect(s.battle).toBe(false)
    s.battle = true
    expect(worldDt(s, 1 / 60)).toBe(0)
    s.frozen = true; s.menu = true
    expect(worldDt(s, 1 / 60)).toBe(0)
    s.battle = false
    expect(worldDt(s, 1 / 60)).toBe(0) // (frozen and menu still hold it)
    s.frozen = false; s.menu = false
    expect(worldDt(s, 1 / 60)).toBe(1 / 60)
    s.battle = true
    expect(toggleFreeze(s)).toBe(true); expect(s.battle).toBe(true) // (the debug toggle leaves the battle flag alone)
  })
})

describe('docked at a village freezes the world (Q540)', () => {
  it('gives the world a zero step while docked and the full step after undocking', () => {
    const s = newFreeze()
    s.village = true
    expect(worldDt(s, 1 / 60)).toBe(0)
    s.village = false
    expect(worldDt(s, 1 / 60)).toBe(1 / 60)
  })
})

describe('an introduction scene freezes the world (Q620)', () => {
  it('the scene flag gives the world a zero step, independent of the others', () => {
    const s = newFreeze()
    expect(s.scene).toBe(false)
    s.scene = true
    expect(worldDt(s, 1 / 60)).toBe(0)
    s.scene = false
    expect(worldDt(s, 1 / 60)).toBe(1 / 60)
  })
})
