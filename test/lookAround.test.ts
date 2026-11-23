// Q630: look around while riding a train (src/sim/lookAround.ts), pure parts. The routing (controlMode, touch, bindings) and the 60 s ride are in controls / touch / bindings / trainRide tests.
import { describe, expect, it } from 'vitest'
import { LOOK_VIEWS, boatEye, holdShare, lookTarget, newLookHold, newLookState, relaxLook, resetLook, smoothEyeY, stepLookHold, stepView, tugEye, turnLook, wrapAngle } from '../src/sim/lookAround.ts'
import { VESSELS } from '../src/sim/vessel.ts'
import { TUNING } from '../src/sim/tuning.ts'

const DT = 1 / 60, K = TUNING.lookAround

describe('Q630: the Circle / Backspace hold', () => {
  it('fires once at the hold time, then needs a release; an early release starts over', () => {
    const h = newLookHold()
    expect(stepLookHold(h, false, DT)).toBe(false) // (armed: the button was seen up)
    let fired = 0, t = 0
    for (; t < 2; t += DT) if (stepLookHold(h, true, DT)) { fired++; expect(t).toBeGreaterThanOrEqual(K.hold - 2 * DT); expect(t).toBeLessThan(K.hold + 2 * DT) }
    expect(fired).toBe(1) // (held on for 2 s: still once)
    stepLookHold(h, false, DT)
    for (let i = 0; i < Math.round(K.hold / DT) - 3; i++) expect(stepLookHold(h, true, DT)).toBe(false)
    expect(holdShare(h)).toBeGreaterThan(0.8)
    stepLookHold(h, false, DT) // (let go just short of it)
    expect(holdShare(h)).toBe(0)
    for (let i = 0; i < Math.round(K.hold / DT) - 3; i++) expect(stepLookHold(h, true, DT)).toBe(false) // (starts over: not the sum of the two holds)
    expect(stepLookHold(h, true, DT) || stepLookHold(h, true, DT) || stepLookHold(h, true, DT) || stepLookHold(h, true, DT)).toBe(true)
  })
  it('a button already held when riding begins (the coupling\'s Skip, the pause menu\'s resume) never counts until it was let go', () => {
    const h = newLookHold()
    for (let i = 0; i < 120; i++) expect(stepLookHold(h, true, DT)).toBe(false)
    expect(holdShare(h)).toBe(0)
    stepLookHold(h, false, DT)
    let fired = false
    for (let i = 0; i < 60; i++) fired = stepLookHold(h, true, DT) || fired
    expect(fired).toBe(true)
    h.armed = false; h.t = 0 // (what main.ts does while the pause menu is up)
    for (let i = 0; i < 60; i++) expect(stepLookHold(h, true, DT)).toBe(false)
  })
})

describe('Q630: views and turning', () => {
  it('slice 1 has the boat and the tug; the boat view opens looking BACKWARDS, the tug ahead', () => {
    expect(LOOK_VIEWS).toEqual(['boat', 'tug'])
    expect(K.yawStart.boat).toBeCloseTo(Math.PI, 9); expect(K.yawStart.tug).toBe(0)
    const s = newLookState(); expect(s).toMatchObject({ on: false, view: 'boat', yaw: Math.PI, pitch: 0 })
  })
  it('stepView wraps both ways, puts the yaw at the view\'s start, level, a cut (name timer 0, eye height forgotten)', () => {
    const s = newLookState()
    s.yaw = 1; s.pitch = 0.3; s.cutT = 9; s.eyeY = 12
    stepView(s, 1); expect(s).toMatchObject({ view: 'tug', yaw: 0, pitch: 0, cutT: 0, eyeY: undefined })
    stepView(s, 1); expect(s).toMatchObject({ view: 'boat', yaw: Math.PI })
    stepView(s, -1); expect(s.view).toBe('tug')
    stepView(s, -1); expect(s.view).toBe('boat')
    stepView(s, 1, ['boat', 'tug', 'trackside']); stepView(s, 1, ['boat', 'tug', 'trackside']); expect(s.view).toBe('trackside') // (ready for slice 2)
  })
  it('turnLook: the stick right turns right, the view clamps (tug, trackside), the boat view turns all the way round and wraps', () => {
    const s = newLookState(); s.view = 'tug'; resetLook(s)
    turnLook(s, 0.3, 0, 'tug', true)
    const t = lookTarget({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, s.yaw, s.pitch)
    expect(t.x).toBeGreaterThan(0) // (heading 0 looks along -z: right is +x)
    for (let i = 0; i < 100; i++) turnLook(s, 0.5, 0, 'tug', true)
    expect(s.yaw).toBeCloseTo(-K.yawMax.tug, 9)
    for (let i = 0; i < 100; i++) turnLook(s, -0.5, 0, 'tug', true)
    expect(s.yaw).toBeCloseTo(K.yawMax.tug, 9)
    const b = newLookState(); resetLook(b)
    for (let i = 0; i < 200; i++) { turnLook(b, 0.4, 0, 'boat', true); expect(Math.abs(b.yaw)).toBeLessThanOrEqual(Math.PI + 1e-9) }
    const w = newLookState(); w.yaw = Math.PI - 0.1; turnLook(w, -0.3, 0, 'boat', true) // (left past the back: wraps to the other side)
    expect(w.yaw).toBeCloseTo(-Math.PI + 0.2, 9)
    const k = newLookState(); k.view = 'trackside'
    for (let i = 0; i < 100; i++) turnLook(k, 0.5, 0.5, 'trackside', false)
    expect(Math.abs(k.yaw)).toBeCloseTo(K.yawMax.trackside, 9); expect(Math.abs(k.pitch)).toBeLessThanOrEqual(0.4 + 1e-9)
  })
  it('vertical look: inverted (Pavel\'s preference, TUNING.camera.invertY): the stick up looks DOWN; not inverted: up looks up; the pitch stays within its range', () => {
    const a = newLookState(); turnLook(a, 0, 0.2, 'tug', true); expect(a.pitch).toBeCloseTo(-0.2, 9)
    const b = newLookState(); turnLook(b, 0, 0.2, 'tug', false); expect(b.pitch).toBeCloseTo(0.2, 9)
    for (let i = 0; i < 100; i++) turnLook(a, 0, 0.5, 'tug', true)
    expect(a.pitch).toBeCloseTo(K.pitchMin, 9)
    for (let i = 0; i < 100; i++) turnLook(a, 0, -0.5, 'tug', true)
    expect(a.pitch).toBeCloseTo(K.pitchMax, 9)
  })
  it('resetLook goes back to the view\'s start; relaxLook springs only the trackside view back', () => {
    const s = newLookState(); s.yaw = 0.5; s.pitch = 0.2; resetLook(s); expect(s).toMatchObject({ yaw: Math.PI, pitch: 0 })
    s.view = 'tug'; s.yaw = 1; relaxLook(s, 1); expect(s.yaw).toBe(1)
    s.view = 'trackside'; s.yaw = 0.8; s.pitch = 0.4
    for (let i = 0; i < 600; i++) relaxLook(s, DT)
    expect(Math.abs(s.yaw)).toBeLessThan(0.01); expect(Math.abs(s.pitch)).toBeLessThan(0.01)
  })
  it('wrapAngle keeps an angle in (-PI, PI]', () => {
    for (const a of [0, 1, -1, Math.PI, -Math.PI, 3 * Math.PI, 7, -7]) { const w = wrapAngle(a); expect(w).toBeGreaterThan(-Math.PI - 1e-9); expect(w).toBeLessThanOrEqual(Math.PI + 1e-9); expect(Math.cos(w)).toBeCloseTo(Math.cos(a), 9); expect(Math.sin(w)).toBeCloseTo(Math.sin(a), 9) }
  })
})

describe('Q630: the eyes', () => {
  it('boatEye: each vessel\'s own row, along the heading (forward = (-sin, -cos)), level, looking along the heading', () => {
    for (const v of VESSELS) {
      const e = boatEye({ x: 10, y: 5, z: -20, heading: 0 }, v), row = K.eye[v]
      expect(e).toMatchObject({ x: 10, y: 5 + row.up, yaw: 0, pitch: 0 }); expect(e.z).toBeCloseTo(-20 - row.bow, 9)
      const q = boatEye({ x: 0, y: 0, z: 0, heading: Math.PI / 2 }, v) // (heading 90 deg: forward is -x)
      expect(q.x).toBeCloseTo(-row.bow, 9); expect(q.z).toBeCloseTo(0, 9); expect(q.yaw).toBeCloseTo(Math.PI / 2, 9)
    }
  })
  it('tugEye: ahead of the tug\'s middle by u x its length, up from its pivot, looking along the frame', () => {
    const e = tugEye({ y: 2, len: 10 }, { x: 5, z: 7, dx: 0, dz: -1, h: 0 })
    expect(e).toMatchObject({ x: 5, y: 2 + K.tugEye.up, yaw: 0, pitch: 0 }); expect(e.z).toBeCloseTo(7 - 10 * K.tugEye.u, 9)
  })
  it('smoothEyeY snaps the first time, then follows with the time constant', () => {
    const s = newLookState()
    expect(smoothEyeY(s, 10, DT)).toBe(10)
    const a = smoothEyeY(s, 12, DT); expect(a).toBeGreaterThan(10); expect(a).toBeLessThan(10.2)
    let y = a; for (let i = 0; i < 300; i++) y = smoothEyeY(s, 12, DT)
    expect(y).toBeCloseTo(12, 3)
  })
  it('lookTarget: 20 m along the heading + the turn, tilted by the pitch', () => {
    const e = { x: 1, y: 3, z: 2, yaw: 0, pitch: 0 }
    expect(lookTarget(e, 0, 0)).toMatchObject({ x: 1, y: 3 }); expect(lookTarget(e, 0, 0).z).toBeCloseTo(2 - 20, 9)
    const back = lookTarget(e, Math.PI, 0); expect(back.z).toBeCloseTo(22, 9); expect(back.x).toBeCloseTo(1, 9)
    const up = lookTarget(e, 0, 0.5); expect(up.y).toBeGreaterThan(3); expect(Math.hypot(up.x - 1, up.y - 3, up.z - 2)).toBeCloseTo(20, 9)
  })
})

describe('Q630: the wiring in main.ts', () => {
  it('pins the latch, the ends, the guards', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/if \(pause\.paused \|\| questsOpen \|\| titleUp\) \{ lookH\.armed = false; lookH\.t = 0;/) // the Circle that resumes / closes must be let go first
    expect(src).toMatch(/\} else \{ lookH\.armed = false; lookH\.t = 0 \}/) // other modes (debug: Circle scrubs time) disarm it too
    expect(src).toMatch(/case 'uncoupleStart': endLook\(\)/)
    expect(src).toMatch(/case 'rideEnded': [^\n]*endLook\(\)/)
    expect(src).toMatch(/if \(lookS\.on && !lookAllowed\(\)\) endLook\(\)/)
    expect(src).toMatch(/function loadScene[^\n]*\n(?:[^\n]*\n){0,4}[^\n]*resetLookNow\(\)/)
    expect(src).toMatch(/function exitToTitle\(\): void \{\n\s*endLook\(\)/)
    expect(src).toMatch(/if \(lookPose && !titleUp\)/)
    expect(src).toMatch(/cam\.autoSwing = !kin && !lookS\.on/)
    expect(src).toMatch(/kin \|\| lookS\.on \|\| dock\.phase === 'waiting' \? \{ x: 0, y: 0 \}/) // the right stick
    expect(src).toMatch(/!kin && !lookS\.on && \(touchOut\.lookDx/) // touch drag
    expect(src).toMatch(/!kin && !lookS\.on && !touchWidgets\(\) && !mouseSwallow/) // mouse drag
    expect(src).toMatch(/else if \(!lookS\.on\) cam\.distance =/) // zoom
    expect(src).toMatch(/cam\.yaw = sim\.heading \+ lookRel/) // the orbit keeps its angle to the boat
    expect(src).toMatch(/lookRel = cam\.yaw - sim\.heading/)
  })
})

describe('Q630: no dust while looking around (Pavel 2026-11-23)', () => {
  it('the boat and the ridden train get noDust while looking; shipFx spawns no dust or debris for them', async () => {
    const { readFileSync } = await import('node:fs')
    const main = readFileSync('src/main.ts', 'utf8'), fx = readFileSync('src/render/shipFx.ts', 'utf8')
    expect(main).toMatch(/const looking = lookS\.on, ridden = `train\$\{trainDock\.train\}:`/)
    expect(main).toMatch(/id: 'player', vx: sim\.vx, vz: sim\.vz, noDust: looking,/)
    expect(main).toMatch(/looking && v\.id\.startsWith\(ridden\) \? \{ \.\.\.v, noDust: true \}/)
    expect(fx).toMatch(/if \(!s\.noDust\) for \(let i = 0; i < d\.n; i\+\+\) spawnDust/)
    expect(fx).toMatch(/if \(!s\.noDust\) for \(let i = 0; i < b\.n; i\+\+\) spawnDebris/)
  })
})
