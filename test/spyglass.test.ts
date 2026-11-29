import { describe, expect, it } from 'vitest'
import { aimAt, centredSubject, easeFov, endGlass, glassEye, glassFov, glassLayout, groundHit, glassTurn, newGlass, pickCone, pinchZoom, startGlass, stepZoom, turnGlass, viewDir, type GlassCand } from '../src/sim/spyglass.ts'
import { readFileSync } from 'node:fs'
import { SKILL_NAMES } from '../src/content/skills.ts'
import { GLASS_TEXT, glassCrewLine, glassText } from '../src/content/spyglass.ts'
import { TUNING } from '../src/sim/tuning.ts'

const K = TUNING.spyglass
const dist = (a: { x: number; y: number; z: number }) => Math.hypot(a.x, a.y, a.z)

describe('Q677 the spyglass view', () => {
  it('a new glass is off; start wraps the yaw, looks level at the opening zoom and takes the first field of view at once; end switches it off', () => {
    const s = newGlass()
    expect(s.on).toBe(false)
    startGlass(s, 3 * Math.PI)
    expect(s).toMatchObject({ on: true, pitch: 0, zoom: K.zoomStart, fov: undefined })
    expect(Math.abs(s.yaw)).toBeCloseTo(Math.PI)
    expect(easeFov(s, 1 / 60)).toBeCloseTo(glassFov(K.zoomStart)) // (the first call snaps)
    endGlass(s)
    expect(s.on).toBe(false); expect(s.fov).toBeUndefined()
  })
  it('the field of view: 60 at zoom 1, 32.2 at 2, narrower as the zoom grows', () => {
    expect(glassFov(1)).toBeCloseTo(60)
    expect(glassFov(2)).toBeCloseTo(32.2, 1)
    for (let i = 1; i < K.zooms.length; i++) expect(glassFov(K.zooms[i]!)).toBeLessThan(glassFov(K.zooms[i - 1]!))
  })
  it('zoom steps: 3 -> 4, the ends stay, after a pinch to 3.5 +1 -> 4 and -1 -> 3; a pinch clamps', () => {
    const s = newGlass(); startGlass(s, 0)
    stepZoom(s, 1); expect(s.zoom).toBe(4)
    for (let i = 0; i < 10; i++) stepZoom(s, 1)
    expect(s.zoom).toBe(8)
    for (let i = 0; i < 10; i++) stepZoom(s, -1)
    expect(s.zoom).toBe(2)
    s.zoom = 3; pinchZoom(s, 3.5 / 3); expect(s.zoom).toBeCloseTo(3.5)
    stepZoom(s, 1); expect(s.zoom).toBe(4)
    s.zoom = 3.5; stepZoom(s, -1); expect(s.zoom).toBe(3)
    pinchZoom(s, 100); expect(s.zoom).toBe(8)
    pinchZoom(s, 0.0001); expect(s.zoom).toBe(2)
  })
  it('the field of view eases toward the zoom and gets there', () => {
    const s = newGlass(); startGlass(s, 0); easeFov(s, 1 / 60)
    s.zoom = 8
    const f1 = easeFov(s, 1 / 60)
    expect(f1).toBeLessThan(glassFov(3)); expect(f1).toBeGreaterThan(glassFov(8))
    for (let i = 0; i < 600; i++) easeFov(s, 1 / 60)
    expect(s.fov).toBeCloseTo(glassFov(8), 3)
  })
  it('turning has turnLook\'s signs: right turns the yaw down (wrapped), up looks up (down with invertY), the pitch is clamped; it slows with the zoom', () => {
    const s = newGlass(); startGlass(s, 0)
    turnGlass(s, 0.1, 0, false); expect(s.yaw).toBeCloseTo(-0.1)
    turnGlass(s, 0, 0.1, false); expect(s.pitch).toBeCloseTo(0.1)
    turnGlass(s, 0, 0.1, true); expect(s.pitch).toBeCloseTo(0)
    turnGlass(s, 0, -10, false); expect(s.pitch).toBe(K.pitchMin)
    turnGlass(s, 0, 10, false); expect(s.pitch).toBe(K.pitchMax)
    s.yaw = Math.PI - 0.05; turnGlass(s, -0.1, 0, false); expect(s.yaw).toBeCloseTo(-Math.PI + 0.05)
    expect(glassTurn(4)).toBeCloseTo(glassTurn(2) / 2)
  })
  it('the eye is bow m FORWARD and up m over the pivot, never less than the floor over the ground under itself', () => {
    const e = K.eye.sailboat, p = { x: 10, y: 5, z: 20, heading: 0 }
    expect(glassEye(p, 'sailboat')).toMatchObject({ x: 10, z: 20 - e.bow, y: 5 + e.up, yaw: 0, pitch: 0 }) // (heading 0 looks along -z: forward is -z)
    const h = Math.PI / 2, q = glassEye({ ...p, heading: h }, 'ship')
    expect(q.x).toBeCloseTo(10 - K.eye.ship.bow); expect(q.z).toBeCloseTo(20)
    expect(glassEye(p, 'sailboat', () => 50).y).toBeCloseTo(50 + TUNING.lookAround.eyeFloor)
    expect(glassEye(p, 'sailboat', () => -50).y).toBeCloseTo(5 + e.up)
  })
  it('viewDir is a unit vector; (0, 0) looks along the heading; aimAt looks at the target', () => {
    const e = { x: 0, y: 3, z: 0, yaw: 0.7, pitch: 0 }
    const d = viewDir(e, 0, 0)
    expect(dist(d)).toBeCloseTo(1); expect(d.x).toBeCloseTo(-Math.sin(0.7)); expect(d.y).toBeCloseTo(0); expect(d.z).toBeCloseTo(-Math.cos(0.7))
    expect(dist(viewDir(e, 1.2, 0.3))).toBeCloseTo(1)
    const s = newGlass(); startGlass(s, 0)
    const t = { x: 30, y: 12, z: -80 }
    aimAt(s, e, t)
    const v = viewDir(e, s.yaw, s.pitch), n = dist({ x: t.x - e.x, y: t.y - e.y, z: t.z - e.z })
    expect(v.x * (t.x - e.x) / n + v.y * (t.y - e.y) / n + v.z * (t.z - e.z) / n).toBeCloseTo(1, 3)
    aimAt(s, e, { x: 0, y: 1000, z: -10 }); expect(s.pitch).toBe(K.pitchMax)
  })
  it('the layout keeps the circle inside the safe area at 1280x720 and on a phone with insets; the reticle and the name lines are inside the circle', () => {
    for (const [W, H, safe, touch] of [[1280, 720, undefined, false], [667, 375, { x: 47, y: 0, w: 667 - 47 - 21, h: 375 - 47 }, true]] as const) {
      const L = glassLayout(W, H, 1, touch, safe), s = safe ?? { x: 0, y: 0, w: W, h: H }
      expect(L.cx - L.r).toBeGreaterThanOrEqual(s.x); expect(L.cx + L.r).toBeLessThanOrEqual(s.x + s.w)
      expect(L.cy - L.r).toBeGreaterThanOrEqual(s.y); expect(L.cy + L.r).toBeLessThanOrEqual(s.y + s.h)
      expect(L.reticle).toBeCloseTo(K.reticle * L.r)
      expect(Math.hypot(L.name.x - L.cx, L.name.y + 2.2 * L.line - L.cy)).toBeLessThan(L.r) // (three lines)
      expect(Math.hypot(L.zoom.x - L.cx, L.zoom.y - L.cy)).toBeLessThan(L.r)
    }
  })
})

describe('Q678 the masthead eye and the crosshair\'s ground point', () => {
  it('every vessel with a mast looks from its top (over 9 m: the models are 9.5 to 10 m tall), the dinghy from a standing eye; the eye is higher than any foredeck', () => {
    for (const v of ['sailboat', 'shipSmall', 'ship', 'shipLarge'] as const) { expect(K.eye[v].up, v).toBeGreaterThan(9); expect(K.eye[v].up, v).toBeLessThanOrEqual(9.964) }
    expect(K.eye.dinghy.up).toBeLessThan(3)
    expect(K.eye.sailboat.bow).toBeCloseTo(0.95) // (the sailboat's mast stands 0.95 m ahead of the origin: shipLantern.lantern)
  })
  it('groundHit: a level ray down meets the flat ground at the right distance, a ray above the horizon never does', () => {
    const flat = (): number => 0, eye = { x: 0, y: 10, z: 0 }
    const d = { x: 0, y: -Math.sin(Math.atan(10 / 100)), z: -Math.cos(Math.atan(10 / 100)) } // (100 m ahead on the ground)
    const h = groundHit(eye, d, flat, 600, 1)!
    expect(h.z).toBeCloseTo(-100, -1); expect(h.x).toBe(0)
    expect(groundHit(eye, { x: 0, y: 0.2, z: -0.98 }, flat)).toBeUndefined()
  })
})

describe('Q677 what is centred', () => {
  const eye = { x: 0, y: 3, z: 0 }, ahead = { x: 0, y: 0, z: -1 }
  const cand = (key: string, x: number, z: number, r = 5, y = 3): GlassCand => ({ key, name: key, x, y, z, r })
  const cone = 0.05, none = () => false
  it('the one nearest the axis wins; off the axis beyond the cone is not named; range cuts', () => {
    const a = cand('lh:0', 6, -100), b = cand('lh:1', 1, -100), c = cand('lh:2', 30, -100)
    expect(centredSubject(eye, ahead, [a, b, c], cone, 400, none)?.cand.key).toBe('lh:1')
    expect(centredSubject(eye, ahead, [c], cone, 400, none)).toBeUndefined() // (0.3 rad off)
    expect(centredSubject(eye, ahead, [b], cone, 50, none)).toBeUndefined() // (100 m away, range 50)
    expect(centredSubject(eye, ahead, [b], cone, 400, none)?.dist).toBeCloseTo(Math.hypot(1, 100))
  })
  it('a hidden one is skipped (and hidden is asked only of those in the cone); a big near village counts through its angular radius; a tie goes to the nearer', () => {
    const asked: string[] = [], spy = (c: GlassCand): boolean => { asked.push(c.key); return c.key === 'lh:1' }
    const near = cand('lh:1', 0, -100), far = cand('lh:2', 1, -200), out = cand('lh:3', 80, -100)
    expect(centredSubject(eye, ahead, [near, far, out], cone, 400, spy)?.cand.key).toBe('lh:2')
    expect(asked).not.toContain('lh:3'); expect(asked).toEqual(['lh:1', 'lh:2'])
    const village = cand('v:0', 30, -60, 30) // (30 m off the axis at 60 m: 0.46 rad off, but 30 m big covers 0.42 rad)
    expect(centredSubject(eye, ahead, [village], 0.1, 400, none)?.cand.key).toBe('v:0')
    expect(centredSubject(eye, ahead, [{ ...village, r: 1 }], 0.1, 400, none)).toBeUndefined()
    const a = cand('ship:1', 0, -200, 6), b = cand('ship:2', 0, -100, 6) // (both dead centre: 0 off)
    expect(centredSubject(eye, ahead, [a, b], cone, 400, none)?.cand.key).toBe('ship:2')
  })
  it('the picking cone is half the field of view when the reticle reaches the picture\'s edge', () => {
    expect(pickCone(40, 360, 720)).toBeCloseTo(20 * Math.PI / 180)
    expect(pickCone(40, 36, 720)).toBeLessThan(pickCone(40, 72, 720))
  })
  it('the words: the zoom, the name line, the crew line', () => {
    expect(glassText('zoom', { n: 3 })).toBe('3x')
    expect(glassText('nameLine', { what: 'A lighthouse', n: 212 })).toBe(GLASS_TEXT.nameLine.replace('{what}', 'A lighthouse').replace('{n}', '212'))
    expect(glassCrewLine({ pilot: 3, fighter: 1, engineer: 2 })).toBe(`${SKILL_NAMES.pilot} 3 · ${SKILL_NAMES.fighter} 1 · ${SKILL_NAMES.engineer} 2`)
  })
})

describe('Q677 the wiring in main.ts (source pins, like Q630)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('closing restores the panels\' freeze, auto-closes on the gate, resets with a scene, and the title closes it', () => {
    expect(src).toMatch(/function closeGlass\([^)]*\): void \{[^]*?freeze\.battle = !!\(fight\?\.aim \|\| fight\?\.show\)/)
    expect(src).toMatch(/if \(glass\.on && \(act\.glass\.close \|\| \(!pause\.paused && !pause\.map && !glassGate\(\)\)\)\) closeGlass\(\)/)
    expect(src).toMatch(/if \(glass\.on \|\| glassFly\) \{ freeze\.battle = false; lookPose = undefined; fovNow = undefined \} const wasGlass = glass\.on \|\| !!glassFly; glassFly = undefined; glass = newGlass\(\); if \(wasGlass\) hideOwnBoat\(false\)/) // (the flight cleared before the boat is shown: hideOwnBoat keeps the lanterns out while a glass or flight is on)
    expect(src).toMatch(/function exitToTitle\(\): void \{\n\s*endLook\(\)[^\n]*\n\s*if \(glass\.on\) closeGlass\(true\)/)
  })
  it('every orbit / zoom input is gated by glass.on, so the orbit camera never drifts', () => {
    expect(src).toMatch(/const look = glass\.on \|\| kin \|\| lookS\.on/) // right stick
    expect(src).toMatch(/\(touchOut\.lookDx !== 0 \|\| touchOut\.lookDy !== 0\) && !glass\.on\) cam\.turn/) // touch drag
    expect(src).toMatch(/\(mouseDeltaScreen\.x !== 0 \|\| mouseDeltaScreen\.y !== 0\) && !glass\.on\) \{ const t = mouseLookTurn/) // mouse drag
    expect(src).toMatch(/cam\.autoSwing = !kin && !lookS\.on && !glass\.on/)
    expect(src).toMatch(/dpadZoom = !glass\.on && !gamepadIsDown\(PAD_BUTTON\.l1\)/) // (Pavel 2026-11-28: with L1 held the D-pad up / down are the debug storm keys)
    expect(src).toMatch(/else if \(!lookS\.on && !glass\.on\) cam\.distance =/)
    expect(src).toMatch(/!trainKinematic\(trainDock\) && !glass\.on && !fight\?\.aim/) // the ship stands still
  })
  it('notices wait while the glass is up, and an Almanac notice on screen is re-queued, not lost', () => {
    expect(src).toMatch(/function stepAlmanacNotice\(\): void \{\n  if \(!almanacPending\.length \|\| !world \|\| glass\.on \|\| sight/)
    expect(src).toMatch(/function skillsTipPoll[^]*?glass\.on \|\| sight/)
    expect(src).toMatch(/r\.fresh\.length && \(glass\.on \|\| sight/)
    expect(src).toMatch(/const free = !glass\.on && !sight/)
    expect(src).toMatch(/tourWant !== undefined && !glass\.on && !anyCine/)
    expect(src).toMatch(/function clearMessagesKeepNotice[^]*?almanacPending = \[\.\.\.almanacPending, almanacNotice\.id\]/)
  })
})
