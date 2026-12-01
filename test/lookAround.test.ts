// Q630: look around while riding a train (src/sim/lookAround.ts), pure parts. The routing (controlMode, touch, bindings) and the 60 s ride are in controls / touch / bindings / trainRide tests.
import { describe, expect, it } from 'vitest'
import { LOOK_VIEWS, aerialEye, boatEye, holdShare, lookTarget, newLookHold, newLookState, relaxLook, resetLook, clearShot, groundLos, planShot, shotAim, shotOver, stepTrackside, type LookPath, type ShotEnv, smoothEyeY, stepLookHold, stepView, tugEye, trainPath, turnLook, wrapAngle } from '../src/sim/lookAround.ts'
import { trainLength, type Train } from '../src/sim/trains.ts'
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
  it('the views are the boat, the tug and trackside; the boat view opens looking BACKWARDS, the tug ahead', () => {
    expect(LOOK_VIEWS).toEqual(['boat', 'tug', 'trackside'])
    expect(K.yawStart.boat).toBeCloseTo(Math.PI, 9); expect(K.yawStart.tug).toBe(0)
    const s = newLookState(); expect(s).toMatchObject({ on: false, view: 'boat', yaw: Math.PI, pitch: 0 })
  })
  it('stepView wraps both ways, puts the yaw at the view\'s start, level, a cut (name timer 0, eye height forgotten)', () => {
    const s = newLookState()
    s.yaw = 1; s.pitch = 0.3; s.cutT = 9; s.eyeY = 12
    stepView(s, 1); expect(s).toMatchObject({ view: 'tug', yaw: 0, pitch: 0, cutT: 0, eyeY: undefined })
    stepView(s, 1); expect(s.view).toBe('trackside')
    stepView(s, 1); expect(s).toMatchObject({ view: 'boat', yaw: Math.PI }) // (wraps)
    stepView(s, -1); expect(s.view).toBe('trackside')
    stepView(s, -1); expect(s.view).toBe('tug')
    stepView(s, -1); expect(s.view).toBe('boat')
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
  it('Q642 boatEye floor: flat ground leaves p.y + up; a ground rising under the eye floors it at ground(eye) + eyeFloor; no ground function is p.y + up', () => {
    const v = VESSELS[0]!, row = K.eye[v], p = { x: 0, y: 5, z: 0, heading: 0 }
    expect(boatEye(p, v, () => 5).y).toBeCloseTo(5 + row.up, 9)
    expect(boatEye(p, v).y).toBeCloseTo(5 + row.up, 9)
    const hi = boatEye(p, v, () => 20); expect(hi.y).toBeCloseTo(20 + K.eyeFloor, 9)
    const ez = boatEye(p, v).z; expect(boatEye(p, v, (_x, z) => (Math.abs(z - ez) < 1e-9 ? 30 : 0)).y).toBeCloseTo(30 + K.eyeFloor, 9) // (the ground is read UNDER the eye's own x, z)
  })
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
  it('tugEye follows the tug\'s pitch (Pavel 2026-11-23: "the camera doesn\'t follow the lead tug"): on a climb the eye rises with the bow and leans back, staying at the same place on the hull', () => {
    const th = 0.3, flat = tugEye({ y: 2, len: 10 }, { x: 0, z: 0, dx: 0, dz: -1, h: 0 }), up = tugEye({ y: 2, len: 10, rotX: -th }, { x: 0, z: 0, dx: 0, dz: -1, h: 0 })
    const along = 10 * K.tugEye.u
    expect(up.y).toBeCloseTo(2 + along * Math.sin(th) + K.tugEye.up * Math.cos(th), 9)
    expect(-up.z).toBeCloseTo(along * Math.cos(th) - K.tugEye.up * Math.sin(th), 9)
    expect(Math.hypot(up.z, up.y - 2)).toBeCloseTo(Math.hypot(flat.z, flat.y - 2), 9) // (the same distance from the pivot: rigid with the hull)
    expect(up.pitch).toBe(0) // (the horizon stays level)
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
    expect(src).toMatch(/else if \(!lookS\.on && !glass\.on\) cam\.distance =/) // zoom (Q677: the spyglass has its own)
    expect(src).toMatch(/cam\.yaw = sim\.heading \+ lookRel/) // the orbit keeps its angle to the boat
    expect(src).toMatch(/lookRel = cam\.yaw - sim\.heading/)
    expect(src).toMatch(/lookS\.eyeY = undefined; clearShot\(lookS\); resetLook\(lookS\)/) // startLook: no shot from an earlier look-around
    expect(src).toMatch(/clearShot\(lookS\); resetLook\(lookS\); lookS\.cutT = 0/) // the spike's lookNow too
    expect(src).toMatch(/prepare: \(x, z\) => \{ if \(trainCtx\) solidsNear/)
  })
})

describe('Q630: no dust while looking around (Pavel 2026-11-23)', () => {
  it('the boat and the ridden train get noDust only while looking from the BOAT view (Pavel 2026-11-23: the tug and trackside views show the dust); shipFx spawns no dust or debris for them', async () => {
    const { readFileSync } = await import('node:fs')
    const main = readFileSync('src/main.ts', 'utf8'), fx = readFileSync('src/render/shipFx.ts', 'utf8')
    expect(main).toMatch(/const looking = lookS\.on && lookS\.view === 'boat', ridden = `train\$\{trainDock\.train\}:`/)
    expect(main).toMatch(/id: 'player', vx: sim\.vx, vz: sim\.vz, noDust: looking,/)
    expect(main).toMatch(/looking && v\.id\.startsWith\(ridden\) \? \{ \.\.\.v, noDust: true \}/)
    expect(fx).toMatch(/if \(!s\.noDust\) for \(let i = 0; i < d\.n; i\+\+\) spawnDust/)
    expect(fx).toMatch(/if \(!s\.noDust\) for \(let i = 0; i < b\.n; i\+\+\) spawnDebris/)
  })
})

// ---------- Q630 slice 2: the trackside shots, on a flat stub (the train runs along -z; `at` = how far its head has gone) ----------
const stub = (at: number, tail = 60): LookPath => ({ ahead: (a) => ({ x: 0, z: -(at + a), dx: 0, dz: -1 }), body: (d) => ({ x: 0, z: -at + d, dx: 0, dz: -1 }), tail })
const flat: ShotEnv = { ground: () => 0, ok: () => true, los: () => true }

describe('Q630 slice 2: planning a shot', () => {
  it('the foot is shotLead ahead of the head, the camera stands shotSide m to the preferred side at shotUp, and the other side is the 180-degree rule\'s second choice', () => {
    const a = planShot(stub(0), flat, 1, K.shotLead)!
    expect(a).toMatchObject({ fx: 0, fz: -K.shotLead, side: 1, age: 0, blocked: 0 }); expect(a.x).toBeCloseTo(K.shotSide[0]!, 9) // (heading -z: the left normal is +x)
    expect(a.z).toBeCloseTo(-K.shotLead + K.shotJitter[0]!, 9); expect(a.y).toBeCloseTo(K.shotUp, 9)
    const b = planShot(stub(0), flat, -1, K.shotLead)!; expect(b.side).toBe(-1); expect(b.x).toBeCloseTo(-K.shotSide[0]!, 9)
    const c = planShot(stub(0), { ...flat, ok: (x) => x < 0 }, 1, K.shotLead)!; expect(c.side).toBe(-1) // (the preferred side is not clear: the other)
  })
  it('walks the offsets and jitters until one is ok, sees the foot and 25 m either side; none = undefined', () => {
    const d = planShot(stub(0), { ...flat, ok: (x) => x > K.shotSide[1]! - 1 }, 1, K.shotLead)!; expect(d.x).toBeCloseTo(K.shotSide[1]!, 9)
    const e = planShot(stub(0), { ...flat, ok: (x, z) => !(Math.abs(x - K.shotSide[0]!) < 1e-6 && Math.abs(z + K.shotLead) < 1e-6) }, 1, K.shotLead)!; expect(e.z).toBeCloseTo(-K.shotLead - K.shotJitter[1]!, 9) // (the next jitter is taken, along the track: ahead is -z)
    let asked = 0; const f = planShot(stub(0), { ...flat, los: (_a, b) => { asked++; return b.z > -K.shotLead + 10 } }, 1, K.shotLead); expect(f).toBeUndefined(); expect(asked).toBeGreaterThan(0)
    expect(planShot(stub(0), { ...flat, ok: () => false }, 1, K.shotLead)).toBeUndefined()
    const seen: number[] = []; const g = planShot(stub(0), { ...flat, los: (_a, b) => { seen.push(Math.round(b.z)); return true } }, 1, K.shotLead); expect(g).toBeDefined()
    expect(seen).toEqual([-K.shotLead + 25, -K.shotLead, -K.shotLead - 25]) // (ahead is -z: the foot and 25 m either side, 2.5 m above the ground)
    const ys: number[] = []; planShot(stub(0), { ...flat, los: (_a, b) => { ys.push(b.y); return true } }, 1, K.shotLead); expect(new Set(ys)).toEqual(new Set([2.5]))
    const order: string[] = []; planShot(stub(0), { ground: () => 0, ok: (x) => { order.push('ok'); return x > 0 }, los: () => { order.push('los'); return false } }, 1, K.shotLead)
    expect(order.lastIndexOf('ok')).toBeLessThan(order.indexOf('los')) // (the cheap check runs on every candidate before any line of sight)
    let prepared = 0; planShot(stub(0), { ...flat, prepare: () => { prepared++ } }, 1, K.shotLead); expect(prepared).toBe(1)
    prepared = 0; planShot(stub(0), { ...flat, ok: () => false, prepare: () => { prepared++ } }, 1, K.shotLead); expect(prepared).toBe(0)
  })
  it('the eye is above the ground at the camera (shotUp) and at least 1.5 m above the ground at the foot', () => {
    const hill: ShotEnv = { ...flat, ground: (x) => (x > 5 ? 0 : 6) } // (the foot stands on a ridge 6 m up, the camera beside it at 0)
    expect(planShot(stub(0), hill, 1, K.shotLead)!.y).toBeCloseTo(7.5, 9)
    expect(planShot(stub(0), flat, 1, K.shotLead)!.y).toBeCloseTo(K.shotUp, 9)
  })
  it('groundLos: a ridge between blocks the line, flat ground and a high line do not', () => {
    const a = { x: 0, y: 2, z: 0 }, b = { x: 100, y: 2, z: 0 }
    expect(groundLos(() => 0, a, b)).toBe(true)
    expect(groundLos((x) => (Math.abs(x - 50) < 5 ? 5 : 0), a, b)).toBe(false)
    expect(groundLos((x) => (Math.abs(x - 50) < 5 ? 5 : 0), { ...a, y: 9 }, { ...b, y: 9 })).toBe(true)
  })
  it('the aim is the train\'s MIDDLE (halfway from the head to the boat) at a height fixed for the shot, never one carriage (Pavel 2026-11-23: "don\'t try to focus on a particular carriage")', () => {
    const sh = { fx: 0, fz: -70 }
    for (const head of [0, 40, 80, 120, 160]) { const a = shotAim(stub(head), sh, (x) => x * 0.1); const m = stub(head).body(stub(head).tail / 2); expect(a.x).toBeCloseTo(m.x, 9); expect(a.z).toBeCloseTo(m.z, 9); expect(a.y).toBeCloseTo(2.5, 9) } // (the height from the FOOT's ground, not the ground under the aim: no bumps)
  })
  it('the trackside pan is steady and slow (Pavel 2026-11-23: "keep the camera steady and move it slowly"): within a shot the camera never turns faster than aimRate and never turns back', () => {
    const s = newLookState(); s.view = 'trackside'
    let prev: number | undefined, dir = 0, fastest = 0, reversals = 0
    for (let i = 0; i < 60 * 12; i++) {
      const r = stepTrackside(s, stub(i * 14 / 60), flat, 1 / 60)!
      if (r.cut) { prev = undefined; dir = 0; continue }
      const y = s.aimYaw!
      if (prev !== undefined) { const d = wrapAngle(y - prev); fastest = Math.max(fastest, Math.abs(d) * 60); const sg = Math.sign(Math.round(d * 1e6)); if (sg !== 0) { if (dir !== 0 && sg !== dir) reversals++; dir = sg } }
      prev = y
    }
    expect(fastest).toBeLessThanOrEqual(K.aimRate + 1e-9)
    expect(fastest).toBeGreaterThan(0.05) // (it does follow the train)
    expect(reversals).toBe(0)
  })
})

describe('Q630 slice 2: a shot\'s life', () => {
  const run = (path: (t: number) => LookPath, env: ShotEnv, seconds: number, s = newLookState()) => {
    s.view = 'trackside'
    const cuts: number[] = [], shots: object[] = []
    for (let i = 0; i < seconds * 60; i++) { const r = stepTrackside(s, path(i / 60), env, 1 / 60); if (r?.cut) { cuts.push(i / 60); shots.push({ ...s.shot! }) } }
    return { s, cuts, shots }
  }
  const speed = 14
  it('shots follow each other (a cut each), on the same side, each over once the boat has passed the foot by shotPast, or after shotMax s', () => {
    const { cuts, shots, s } = run((t) => stub(t * speed), flat, 120)
    expect(cuts.length).toBeGreaterThanOrEqual(5); expect(cuts[0]).toBe(0)
    for (const sh of shots as { side: number }[]) expect(sh.side).toBe(1) // (the 180-degree rule: the train keeps crossing the picture the same way)
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]! - cuts[i - 1]!).toBeLessThanOrEqual(K.shotMax + 0.1)
    expect(s.shot).toBeDefined()
    // one shot's length: the boat (60 m behind the head) passes the foot (shotLead ahead) + shotPast: the head has gone shotLead + 60 + shotPast m
    expect(cuts[1]! - cuts[0]!).toBeCloseTo((K.shotLead + 60 + K.shotPast) / speed, 0)
  })
  it('the aim pans (slowly: aimSmooth, aimRate) within a shot and snaps on a cut; the eye stands still within a shot', () => {
    const s = newLookState(); s.view = 'trackside'
    const first = stepTrackside(s, stub(0), flat, 1 / 60)!; const a0 = { ...s.aim! }, eye0 = { ...first.eye }
    let max = 0
    for (let i = 1; i < 480; i++) { const r = stepTrackside(s, stub(i * speed / 60), flat, 1 / 60)!; max = Math.max(max, Math.hypot(s.aim!.x - a0.x, s.aim!.z - a0.z)); expect(r.eye.x).toBe(eye0.x); expect(r.eye.z).toBe(eye0.z); expect(r.cut).toBe(false) }
    expect(max).toBeGreaterThan(5) // (it followed the train)
  })
  it('no clear spot: undefined, tried every 8 ticks, the lead grows by 10 m each try and wraps back to shotLead at the longest a shot can still finish in time; then it takes the first spot that is clear', () => {
    const s = newLookState(); s.view = 'trackside'
    let ok = false, asked = 0; const env: ShotEnv = { ...flat, ok: () => { asked++; return ok } }
    const cap = K.shotMax * TUNING.trains.cruise - 60 - K.shotPast
    stepTrackside(s, stub(0), env, 1 / 60); expect(s.retry).toBe(K.shotLead + 10)
    const first = asked
    for (let i = 0; i < 7; i++) expect(stepTrackside(s, stub(0), env, 1 / 60)).toBeUndefined()
    expect(asked).toBe(first) // (the next 7 ticks plan nothing)
    stepTrackside(s, stub(0), env, 1 / 60); expect(s.retry).toBe(K.shotLead + 20) // (the 8th does)
    let max = 0, wrapped = false
    for (let i = 0; i < 8 * 40; i++) { stepTrackside(s, stub(0), env, 1 / 60); max = Math.max(max, s.retry!); if (s.retry === K.shotLead) wrapped = true }
    expect(max).toBeLessThanOrEqual(cap); expect(wrapped).toBe(true)
    expect(max).toBeLessThanOrEqual(K.shotLeadMax); expect(max).toBe(K.shotLeadMax - 5) // (Q642: the lead never grows past shotLeadMax: 55, 65 ... 95, then back to 55; the time cap alone would allow 100+ here)
    ok = true
    for (let i = 0; i < 8; i++) stepTrackside(s, stub(0), env, 1 / 60)
    expect(s.shot).toBeDefined(); expect(s.retry).toBeUndefined()
  })
  it('a new look-around or view starts with no shot: clearShot / stepView forget the shot, the aim and the retry', () => {
    const s = newLookState(); s.view = 'trackside'
    stepTrackside(s, stub(0), flat, 1 / 60); expect(s.shot).toBeDefined(); expect(s.aim).toBeDefined()
    s.retry = 100; s.wait = 3
    clearShot(s); expect(s).toMatchObject({ shot: undefined, aim: undefined, retry: undefined, wait: undefined })
    stepTrackside(s, stub(0), flat, 1 / 60); stepView(s, 1); expect(s.shot).toBeUndefined()
  })
  it('a train that misses the camera (the head past the foot and more than shotMiss away) or a blocked line of sight ends the shot', () => {
    const s = newLookState(); s.view = 'trackside'
    stepTrackside(s, stub(0), flat, 1 / 60)
    const sh = s.shot!
    expect(shotOver(sh, { ...stub(0) })).toBeUndefined()
    const far = { ahead: () => ({ x: 0, z: 0, dx: 0, dz: -1 }), body: (d: number) => ({ x: 200, z: sh.fz - 40 + d, dx: 0, dz: -1 }), tail: 400 }
    sh.came = false; expect(shotOver(sh, far)).toBe('miss') // (went by 182 m to the side)
    sh.came = true; expect(shotOver(sh, far)).toBe('past') // (Q642: it HAD come within reach, then curved away before the boat crossed the foot line: a pass)
    sh.came = false
    const blocked: ShotEnv = { ...flat, los: () => false }
    const t = newLookState(); t.view = 'trackside'
    let cuts = 0; for (let i = 0; i < 60; i++) if (stepTrackside(t, stub(0), blocked, 1 / 60)?.cut) cuts++
    expect(cuts).toBe(0) // (no shot has a line of sight: none is planned)
    const u = newLookState(); u.view = 'trackside'; let los = true
    stepTrackside(u, stub(0), { ...flat, los: () => los }, 1 / 60); los = false
    let n = 0; for (let i = 0; i < 60; i++) { stepTrackside(u, stub(0), { ...flat, los: () => los }, 1 / 60); if (u.shot!.blocked > 0.5) { n = i; break } }
    expect(n).toBeGreaterThan(25); expect(shotOver(u.shot!, stub(0))).toBe('blocked')
    const w = newLookState(); w.view = 'trackside'; stepTrackside(w, stub(0), flat, 1 / 60); w.shot!.age = K.shotMax + 1; expect(shotOver(w.shot!, stub(0))).toBe('max')
    expect(shotOver(w.shot!, stub(300))).toBe('past')
  })
})

describe('Q630: no rumble while riding a train (Pavel 2026-11-23)', () => {
  it('the continuous rumble fades out while riding', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('src/main.ts', 'utf8')).toMatch(/rumbleQuiet = stepQuiet\(rumbleQuiet, wdt <= 0 \|\| !!endingRun \|\| !!openingRun \|\| !!fight\?\.on \|\| trainRiding\(trainDock\), 1 \/ 60\)/)
  })
})

describe('Q642: trainPath (the broadcast plan, dropped when it cannot be trusted)', () => {
  // a straight train heading -z at cruise, head at the origin, no trail; its plan holds the MIDDLE every planStep s (middle at z = half behind the head at the plan's start)
  const half = trainLength('passenger') / 2, C = TUNING.trains.cruise, STEP = TUNING.trains.planStep
  const mk = (n: number, bend: (i: number) => number): Train => {
    const pts: number[] = []; for (let i = 0; i < n; i++) pts.push(i * STEP, bend(i), half - C * STEP * i, 0)
    return { kind: 'passenger', x: 0, z: 0, h: 0, omega: 0, trail: [], plan: { t0: 0, pts } } as unknown as Train
  }
  it('a healthy plan is used (x 0 along the straight path), with a trusted reach of planEvery s', () => {
    const p = trainPath(mk(60, () => 0), 0)
    expect(p.ahead(100)).toMatchObject({ x: 0, dz: -1 }); expect(p.ahead(100).z).toBeCloseTo(-100, 6)
    expect(p.planned).toBeCloseTo(TUNING.trains.planEvery * C - half, 6)
  })
  it('planJump: a step of 400 m (a simulated respawn) ends the plan there: beyond it the head\'s own arc, not the far point', () => {
    const jump = 10, t = mk(60, (i) => (i > jump ? 400 : 0))
    const before = trainPath(t, 0).ahead(C * 5 - half), after = trainPath(t, 0).ahead(C * 30 - half)
    expect(before.x).toBeCloseTo(0, 6) // (before the jump: the plan)
    expect(after.x).toBeCloseTo(0, 6); expect(after.z).toBeCloseTo(-(C * 30 - half), 6) // (after: the head's arc straight on, not x 400)
  })
  it('planStale: a plan 15 m off where the train really is falls back to the head\'s arc (planned -1); 5 m off it is still used', () => {
    const off = trainPath(mk(60, () => 15), 0), near = trainPath(mk(60, () => 5), 0)
    expect(off.planned).toBe(-1); expect(off.ahead(100).x).toBeCloseTo(0, 6)
    expect(near.planned).toBeGreaterThan(0); expect(near.ahead(100).x).toBeCloseTo(5, 6)
  })
})

describe('Q642: a trackside shot is cut only on a trusted plan', () => {
  it('no cut while the plan is stale (planned -1), ends before the foot (planned < lead), or has not held for shotCalm s; then it cuts', () => {
    const s = newLookState(); s.view = 'trackside'
    const at = (planned: number, seconds: number): boolean => { let cut = false; for (let i = 0; i < Math.round(seconds * 60); i++) if (stepTrackside(s, { ...stub(0), planned }, flat, 1 / 60)?.cut) cut = true; return cut }
    expect(at(-1, 5)).toBe(false); expect(s.calm).toBe(0) // (stale: nothing, and the calm clock is held at 0)
    expect(at(K.shotLead - 1, K.shotCalm + 1)).toBe(false) // (the plan is replaced before the foot arrives: wait, lead kept)
    s.calm = 0; s.wait = 0; expect(at(500, K.shotCalm - 0.5)).toBe(false) // (a fresh plan: not yet calm)
    expect(at(500, 1.5)).toBe(true)
  })
})

describe('Q652: the aerial camera (trackside with no ground shot)', () => {
  it('is there at once: airUp above the middle, airOut to the side of the last shot, airBack back along the train, looking down at the middle', () => {
    const s = newLookState(); s.view = 'trackside'; s.side = 1
    const p = stub(0), m = p.body(p.tail / 2), e = aerialEye(s, p, () => 0, DT)
    expect(e.x).toBeCloseTo(m.x + K.airOut, 9); expect(e.z).toBeCloseTo(m.z + K.airBack, 9); expect(e.y).toBeCloseTo(K.airUp, 9) // (heading -z: the left normal is +x, back is +z)
    expect(e.pitch).toBeLessThan(-0.5) // (looking down)
    const at = lookTarget(e, 0, 0), d = Math.hypot(at.x - e.x, at.z - e.z); expect((at.x - e.x) / d).toBeCloseTo((m.x - e.x) / Math.hypot(m.x - e.x, m.z - e.z), 9) // (aimed at the middle)
    const o = newLookState(); o.side = -1; expect(aerialEye(o, p, () => 0, DT).x).toBeCloseTo(m.x - K.airOut, 9)
  })
  it('follows the train without lag on a straight; a turn swings it round smoothly; never below airFloor over the ground under itself', () => {
    const s = newLookState(); s.side = 1
    aerialEye(s, stub(0), () => 0, DT)
    const e = aerialEye(s, stub(100), () => 0, DT), m = stub(100).body(stub(100).tail / 2)
    expect(e.x - m.x).toBeCloseTo(K.airOut, 9); expect(e.z - m.z).toBeCloseTo(K.airBack, 9) // (the same offset: the train never drifts out of the picture)
    const east: LookPath = { ...stub(0), body: (d) => ({ x: -d, z: 0, dx: 1, dz: 0 }) } // (the train now runs along +x: the wanted offset turns by 90 degrees)
    const a = aerialEye(s, east, () => 0, DT), ma = east.body(east.tail / 2); expect(Math.hypot(a.x - ma.x + K.airBack, a.z - ma.z - K.airOut)).toBeGreaterThan(10) // (one tick: still swinging)
    for (let i = 0; i < 60 * 10; i++) aerialEye(s, east, () => 0, DT)
    const b = aerialEye(s, east, () => 0, DT), mb = east.body(east.tail / 2); expect(b.x - mb.x).toBeCloseTo(-K.airBack, 1); expect(b.z - mb.z).toBeCloseTo(K.airOut, 1) // (the planner's normal of +x is +z)
    const hill = (x: number): number => (x > 10 ? 60 : 0), h = newLookState(); h.side = 1
    const c = aerialEye(h, stub(0), hill, DT); expect(c.y).toBeGreaterThanOrEqual(60 + K.airFloor - 1e-9)
  })
  it('clearShot and a ground shot forget it (the next aerial snaps)', () => {
    const s = newLookState(); aerialEye(s, stub(0), () => 0, DT); expect(s.air).toBeDefined(); clearShot(s); expect(s.air).toBeUndefined()
    s.view = 'trackside'; aerialEye(s, stub(0), () => 0, DT); s.calm = K.shotCalm + 1
    stepTrackside(s, stub(0), flat, DT); expect(s.shot).toBeDefined(); expect(s.air).toBeUndefined()
  })
  it('the boat view\'s eye turns with the boat\'s pitch (Pavel 2026-11-25: a level eye let the stern rise into the view on a tilted car)', () => {
    for (const v of ['sailboat', 'ship', 'shipLarge'] as const) {
      const e = TUNING.lookAround.eye[v], level = boatEye({ x: 0, y: 10, z: 0, heading: 0 }, v)
      expect(level.y).toBeCloseTo(10 + e.up, 9)
      for (const th of [0.33, -0.33]) {
        const t = boatEye({ x: 0, y: 10, z: 0, heading: 0, pitch: th }, v)
        expect(t.y).toBeCloseTo(10 + e.bow * Math.sin(th) + e.up * Math.cos(th), 9) // (the eye stays `up` m above the tilted deck under it)
        expect(t.pitch).toBe(0) // (it still looks level)
      }
    }
  })
})
