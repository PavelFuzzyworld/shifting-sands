import { describe, expect, it } from 'vitest'
import { ENGINE_LIGHT_SLOTS, LIGHT_SLOTS_NPC, LIGHT_SLOTS_SHIP, LIGHT_SLOTS_VILLAGE } from '../src/sim/lanternLights.ts'
import { LANTERN_MODES, lanternFlicker, nextLanternMode, parseLanternMode, shipLanternPositions, shipPoint, stepLanternLevel, stepLanternMode, targetLanternLevel } from '../src/sim/shipLanterns.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { decide, PHYSICAL, type Ctl, type Frame } from '../src/input/controlMode.ts'
import { KEY_CONTROLS, PAD_CONTROLS } from '../src/input/bindings.ts'

const still = { x: 0, z: 0, heading: 0, pitch: 0, roll: 0, y: 0 }
const frame = (pressed: Ctl[], held: Ctl[] = [], extra: Partial<Frame> = {}): Frame => ({ mapOpen: false, held: new Set(held), pressed: new Set(pressed), throttle: 0, brake: 0, ...extra })

describe('ship lanterns', () => {
  it('the light budget: village + ship lights fit the engine, with the rest left for torches and pirates', () => {
    expect(LIGHT_SLOTS_SHIP).toBe(3)
    expect(TUNING.shipLantern.mounts.length).toBe(LIGHT_SLOTS_SHIP)
    expect(LIGHT_SLOTS_VILLAGE + LIGHT_SLOTS_SHIP).toBeLessThanOrEqual(ENGINE_LIGHT_SLOTS)
    expect(LIGHT_SLOTS_NPC).toBe(1)
    expect(LIGHT_SLOTS_VILLAGE + LIGHT_SLOTS_SHIP + LIGHT_SLOTS_NPC).toBeLessThanOrEqual(ENGINE_LIGHT_SLOTS)
    expect(ENGINE_LIGHT_SLOTS - LIGHT_SLOTS_VILLAGE - LIGHT_SLOTS_SHIP - LIGHT_SLOTS_NPC).toBeGreaterThanOrEqual(2)
  })
  it('the mode cycles auto -> on -> off -> auto, and steps both ways', () => {
    expect(nextLanternMode('auto')).toBe('on')
    expect(nextLanternMode('on')).toBe('off')
    expect(nextLanternMode('off')).toBe('auto')
    expect(stepLanternMode('auto', -1)).toBe('off')
    expect(stepLanternMode('off', 1)).toBe('auto')
    expect(LANTERN_MODES).toEqual(['auto', 'on', 'off'])
  })
  it('parse accepts only the three words', () => {
    expect(parseLanternMode('off')).toBe('off')
    for (const bad of [undefined, null, 1, '', 'ON', {}]) expect(parseLanternMode(bad)).toBe('auto')
  })
  it('target level: on = 1 and off = 0 whatever the light; auto follows the night factor (dark by day, fading in at dusk, full at night)', () => {
    for (const n of [0, 0.5, 1]) { expect(targetLanternLevel('on', n)).toBe(1); expect(targetLanternLevel('off', n)).toBe(0) }
    expect(targetLanternLevel('auto', 0)).toBe(0)
    expect(targetLanternLevel('auto', 1)).toBe(1)
    const mid = targetLanternLevel('auto', TUNING.lantern.litAt + 0.1)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(1)
    let prev = 0
    for (let n = 0; n <= 1; n += 0.05) { const v = targetLanternLevel('auto', n); expect(v).toBeGreaterThanOrEqual(prev); prev = v }
  })
  it('the fade eases toward the target without overshooting and arrives', () => {
    let l = 0
    for (let i = 0; i < 20; i++) { const n = stepLanternLevel(l, 1, 1 / 60); expect(n).toBeGreaterThan(l); expect(n).toBeLessThanOrEqual(1); l = n }
    expect(l).toBeLessThan(1)
    for (let i = 0; i < 600; i++) l = stepLanternLevel(l, 1, 1 / 60)
    expect(l).toBe(1)
    for (let i = 0; i < 600; i++) l = stepLanternLevel(l, 0, 1 / 60)
    expect(l).toBe(0)
    expect(stepLanternLevel(0.5, 1, 0)).toBe(0.5) // paused: dt 0 changes nothing
  })
  it('positions: three on the centre line (bow, middle, stern), each post foot on the model\'s hull and clear of the masts', () => {
    const f = shipLanternPositions(still) // heading 0: forward -Z
    const L = TUNING.shipLantern
    expect(f.length).toBe(3)
    f.forEach((p, i) => {
      expect(p.x).toBeCloseTo(0)
      expect(p.z).toBeCloseTo(-L.mounts[i]!.bow)
      expect(p.y).toBeCloseTo(L.mounts[i]!.deck + L.post)
    })
    const bows = L.mounts.map((m) => m.bow)
    expect(bows[0]!).toBeGreaterThan(bows[1]!)
    expect(bows[1]!).toBeGreaterThan(bows[2]!)
    for (const b of bows) { expect(Math.abs(b)).toBeLessThan(5.3) } // inside the hull's length (ship-medium z -5.3 .. 5.3)
    for (const mast of [-4.0073, 0.6666, 2.9653]) for (const b of bows) expect(Math.abs(b - mast)).toBeGreaterThan(0.6) // not on a mast
  })
  it('they follow heading and position', () => {
    const f = shipLanternPositions({ ...still, x: 100, z: 50, heading: Math.PI / 2 }) // facing -X
    const L = TUNING.shipLantern
    f.forEach((p, i) => { expect(p.x).toBeCloseTo(100 - L.mounts[i]!.bow); expect(p.z).toBeCloseTo(50) })
  })
  it('pitch lifts the bow and roll lowers the starboard side', () => {
    expect(shipPoint({ ...still, pitch: 0.1 }, 3, 0, 2).y).toBeGreaterThan(2)
    expect(shipPoint({ ...still, roll: 0.1 }, 0, 2, 2).y).toBeLessThan(2)
    expect(shipPoint({ ...still, roll: 0.1 }, 0, 2, 0).y).toBeLessThan(0)
    expect(shipPoint({ ...still, roll: 0.1 }, 0, -2, 2).y).toBeGreaterThan(2)
  })
  it('matches the engine\'s own transform (R = Ry * Rx * Rz of (-pitch, heading + PI, roll)) at large angles', () => {
    const engine = (pose: typeof still, bow: number, side: number, height: number) => {
      const ex = -pose.pitch, ey = pose.heading + Math.PI, ez = pose.roll
      const cx = Math.cos(ex), sx = Math.sin(ex), cy = Math.cos(ey), sy = Math.sin(ey), cz = Math.cos(ez), sz = Math.sin(ez)
      const m = [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz, 0, -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz, 0, sy * cx, -sx, cy * cx, 0] // column major, as matrix4RotationAt
      const v = [-side, height, bow] // model space: starboard is -X, bow +Z
      return { x: pose.x + m[0]! * v[0]! + m[4]! * v[1]! + m[8]! * v[2]!, y: pose.y + m[1]! * v[0]! + m[5]! * v[1]! + m[9]! * v[2]!, z: pose.z + m[2]! * v[0]! + m[6]! * v[1]! + m[10]! * v[2]! }
    }
    for (const pose of [{ x: 10, z: -4, heading: 0.7, pitch: 0.35, roll: -0.3, y: 5 }, { x: -3, z: 8, heading: 4, pitch: -0.3, roll: 0.35, y: 1 }, { x: 0, z: 0, heading: 2, pitch: 0.4, roll: 0.4, y: 0 }]) {
      for (const [bow, side, h] of [[3, 1.7, 2.7], [3, -1.7, 2.7], [3, 1.7, 1.5], [-2, 0, 0.5]] as const) {
        const a = shipPoint(pose, bow, side, h), b = engine(pose, bow, side, h)
        expect(a.x).toBeCloseTo(b.x, 9); expect(a.y).toBeCloseTo(b.y, 9); expect(a.z).toBeCloseTo(b.z, 9)
      }
    }
  })
  it('a post stays attached to its flame: the post top (half a post up the tilted axis from its centre) is the flame', () => {
    const pose = { x: 1, z: 2, heading: 1.1, pitch: 0.4, roll: -0.3, y: 3 }
    const L = TUNING.shipLantern
    const m = L.mounts[0]!, top = shipPoint(pose, m.bow, 0, m.deck + L.post), foot = shipPoint(pose, m.bow, 0, m.deck)
    const centre = shipPoint(pose, m.bow, 0, m.deck + L.post / 2)
    expect(Math.hypot(top.x - foot.x, top.y - foot.y, top.z - foot.z)).toBeCloseTo(L.post, 9)
    expect((top.x + foot.x) / 2).toBeCloseTo(centre.x, 9)
    expect((top.y + foot.y) / 2).toBeCloseTo(centre.y, 9)
  })
  it('the flicker stays subtle and the two lanterns differ', () => {
    for (let t = 0; t < 20; t += 0.1) { const f = lanternFlicker(t, 0); expect(f).toBeGreaterThan(0.8); expect(f).toBeLessThanOrEqual(1) }
    expect(lanternFlicker(1, 0)).not.toBe(lanternFlicker(1, 2.1))
  })
  it('minimap control: Triangle (since 2026-11-18), V and the touch minimap tap cycle it in play mode, not with L1 held, nor on the map or paused', () => {
    expect(PHYSICAL.pressed.minimap).toEqual({ pad: 'triangle', keys: ['KeyV'] })
    expect(decide(frame(['minimap'])).cycleMinimap).toBe(true)
    expect(decide(frame([])).cycleMinimap).toBe(false)
    const dbg = decide(frame(['minimap', 'sceneFwd'], ['debug']))
    expect(dbg.cycleMinimap).toBe(false)
    expect(dbg.stepScene).toBe(1)
    expect(decide(frame(['minimap'], [], { mapOpen: true })).cycleMinimap).toBe(false)
    expect(decide(frame(['minimap'], [], { paused: true })).cycleMinimap).toBe(false) // the menu uses left / right for values
  })
  it('controls: D-pad left / N cycle them in play mode, not with L1 held (D-pad left steps the scene there), nor on the map', () => {
    expect(PHYSICAL.pressed.lanterns).toEqual({ pad: 'dpadLeft', keys: ['KeyN'] })
    expect(decide(frame(['lanterns'])).cycleLanterns).toBe(true)
    expect(decide(frame([])).cycleLanterns).toBe(false)
    const dbg = decide(frame(['lanterns', 'sceneBack'], ['debug']))
    expect(dbg.cycleLanterns).toBe(false)
    expect(dbg.stepScene).toBe(-1) // debug behaviour unchanged
    expect(decide(frame(['lanterns'], [], { mapOpen: true })).cycleLanterns).toBe(false)
    expect(decide(frame(['lanterns'], [], { paused: true })).cycleLanterns).toBe(false) // the menu uses left / right for values
    const pd = decide(frame(['lanterns', 'sceneBack'], ['debug'], { paused: true })) // paused with L1 held: the pause menu owns the controls, debug does not work there (Pavel, 2026-11-16: L1 is a debug button during play, not during menus)
    expect(pd.cycleLanterns).toBe(false)
    expect(pd.stepScene).toBe(0)
  })
  it('the controls panel lists them for the pad (D-pad) and the keyboard (N)', () => {
    expect(PAD_CONTROLS.find((c) => c.slot === 'dpad')!.label).toMatch(/lantern/i)
    expect(KEY_CONTROLS.some((c) => c.glyphs.includes('key_n') && /lantern/i.test(c.label))).toBe(true)
  })
})
