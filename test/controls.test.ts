import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PAD_BUTTON, PHYSICAL, clamp01, decide, menuRepeat, newMenuRepeat, triggerValue, type Ctl, type Frame } from '../src/input/controlMode.ts'
import { gearForSpeed, newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { setTerrainOverride } from '../src/sim/terrain.ts'

const frame = (o: { held?: Ctl[]; pressed?: Ctl[]; map?: boolean; paused?: boolean; throttle?: number; brake?: number; dock?: 'cinematic' | 'menu'; battle?: 'aim' | 'scene' | 'show'; title?: boolean; quests?: boolean; look?: boolean; lookGlass?: boolean; glass?: boolean } = {}): Frame =>
  ({ dock: o.dock, battle: o.battle, title: o.title, quests: o.quests, look: o.look, lookGlass: o.lookGlass, glass: o.glass, mapOpen: o.map ?? false, paused: o.paused ?? false, held: new Set(o.held ?? []), pressed: new Set(o.pressed ?? []), throttle: o.throttle ?? 0, brake: o.brake ?? 0 })

describe('control modes', () => {
  it('pause screen: Circle and Options resume (there is no rumble switch any more: the strength row stops it)', () => {
    expect(decide(frame({ paused: true, pressed: ['circle'] }))).toMatchObject({ togglePause: true, toggleNorthUp: false })
    expect(decide(frame({ paused: true, pressed: ['pause'] })).togglePause).toBe(true)
    expect('toggleRumble' in decide(frame({ pressed: ['circle'] }))).toBe(false)
    expect(decide(frame({ paused: false, pressed: ['circle'] }))).toMatchObject({ togglePause: false, toggleControls: false })
    expect(PHYSICAL.pressed).not.toHaveProperty('rumble')
  })
  it('play: C is the panel key (music on a desktop), D-pad right = next music, Triangle = minimap range (2026-11-18), Z is minimap north up (no pad button since Q346), R3 resets the camera, R1 opens the Quests, the touchpad opens the map; the debug buttons do nothing', () => {
    expect(decide(frame({ pressed: ['triangle'] })).toggleControls).toBe(false) // (Pavel, 2026-11-18: the music moved to D-pad right)
    expect(decide(frame({ pressed: ['music'] }))).toMatchObject({ nextMusic: true, cycleLanterns: false })
    expect(PHYSICAL.pressed.music).toEqual({ pad: 'dpadRight', keys: [] })
    expect(decide(frame({ pressed: ['minimap'] })).cycleMinimap).toBe(true)
    expect(decide(frame({ held: ['debug'], pressed: ['minimap'] })).cycleMinimap).toBe(false) // L1 + Triangle is ludicrous speed
    expect(decide(frame({ map: true, pressed: ['minimap', 'legend'] }))).toMatchObject({ cycleMinimap: false, cycleLegend: true })
    expect(decide(frame({ pressed: ['controls'] })).toggleControls).toBe(true)
    expect(decide(frame({ pressed: ['northUp'] }))).toMatchObject({ toggleNorthUp: true, toggleControls: false })
    expect(PHYSICAL.pressed.northUp).toEqual({ keys: ['KeyZ'] })
    expect(decide(frame({ pressed: ['quests'] }))).toMatchObject({ openQuests: true, resetCamera: false })
    expect(PHYSICAL.pressed.controls).toEqual({ keys: ['KeyC'] }) // R3 no longer shows / hides the panel
    expect(decide(frame({ pressed: ['resetCamera'] })).resetCamera).toBe(true)
    expect(decide(frame({ pressed: ['map'] })).openMap).toBe(true)
    const a = decide(frame({ held: ['boost2', 'scrubBack', 'scrubFwd'], pressed: ['freeze', 'sceneBack', 'sceneFwd'] }))
    expect(a).toMatchObject({ mode: 'play', boost: 0, scrub: 0, stepScene: 0, toggleFreeze: false })
  })
  it('debug (L1 held): time freeze, ludicrous speed, scene stepping and time scrub work; Circle, Triangle and R1 lose their play meaning', () => {
    const d = (o: Parameters<typeof frame>[0]) => decide(frame({ ...o, held: ['debug', ...(o?.held ?? [])] }))
    expect(d({ pressed: ['freeze'] })).toMatchObject({ mode: 'debug', toggleFreeze: true, boost: 0 })
    expect(d({ held: ['boost2'] }).boost).toBe(2)
    expect(d({ pressed: ['sceneFwd'] }).stepScene).toBe(1)
    expect(d({ pressed: ['sceneBack'] }).stepScene).toBe(-1)
    expect(d({ held: ['scrubFwd'] }).scrub).toBe(1)
    expect(d({ held: ['scrubBack'] }).scrub).toBe(-1)
    expect(d({ held: ['scrubBack', 'scrubFwd'] }).scrub).toBe(0)
    expect(d({ pressed: ['northUp'] }).toggleNorthUp).toBe(false) // R3 is a play-mode control
    expect(d({ pressed: ['triangle'] }).toggleControls).toBe(false)
    expect(d({ pressed: ['music', 'sceneFwd'] })).toMatchObject({ nextMusic: false, stepScene: 1 }) // with L1, D-pad right steps the scene
    expect(decide(frame({ paused: true, pressed: ['music'] })).nextMusic).toBe(false)
    expect(d({ pressed: ['controls'] }).toggleControls).toBe(true) // C still works
    expect(d({ pressed: ['resetCamera'] }).resetCamera).toBe(false)
  })
  it('L1 + touchpad / ` + M toggles the maps between fully revealed and as discovered (Q565, debug only), in play and on the map, instead of opening / closing it', () => {
    expect(PHYSICAL.pressed.mapReveal).toEqual({ pad: 'touchpad', keys: ['KeyM'] })
    expect(decide(frame({ pressed: ['map', 'mapReveal'] }))).toMatchObject({ openMap: true, toggleMapReveal: false })
    expect(decide(frame({ held: ['debug'], pressed: ['map', 'mapReveal'] }))).toMatchObject({ openMap: false, toggleMapReveal: true })
    expect(decide(frame({ map: true, pressed: ['map', 'mapReveal'] }))).toMatchObject({ closeMap: true, toggleMapReveal: false })
    expect(decide(frame({ map: true, held: ['debug'], pressed: ['map', 'mapReveal'] }))).toMatchObject({ closeMap: false, toggleMapReveal: true })
  })
  it('Share (Xbox View, Nintendo Minus) opens and closes the world map, except with L1 held (Q614: L1 + Share is "send to Claude" in a local run, src/main.ts)', () => {
    expect(PHYSICAL.pressed.mapAlt).toEqual({ pad: 'share', keys: [] })
    expect(decide(frame({ pressed: ['mapAlt'] }))).toMatchObject({ openMap: true })
    expect(decide(frame({ held: ['debug'], pressed: ['mapAlt'] }))).toMatchObject({ openMap: false })
    expect(PHYSICAL.pressed).not.toHaveProperty('info') // (Q614: the debug info text is gone)
    expect(decide(frame({ dock: 'menu', pressed: ['mapAlt'] })).openMap).toBe(true)
    expect(decide(frame({ dock: 'menu', held: ['debug'], pressed: ['mapAlt'] })).openMap).toBe(false)
    expect(decide(frame({ map: true, pressed: ['mapAlt'] })).closeMap).toBe(true)
  })
  it('debug (L1 / `): D-pad down / G (held) is the dust storm key; it does nothing in play, paused, on the map or on any screen where the D-pad has its own job', () => {
    expect(decide(frame({ held: ['debug', 'storm'] }))).toMatchObject({ mode: 'debug', debugStorm: true })
    expect(decide(frame({ held: ['storm'] })).debugStorm).toBe(false)
    expect(decide(frame({ held: ['debug'] })).debugStorm).toBe(false)
    expect(decide(frame({ paused: true, held: ['debug', 'storm'] })).debugStorm).toBe(false)
    expect(decide(frame({ map: true, held: ['debug', 'storm'] })).debugStorm).toBe(false)
    for (const o of [{ dock: 'menu' as const }, { dock: 'cinematic' as const }, { look: true }, { glass: true }, { battle: 'aim' as const }, { quests: true }, { title: true }]) { // (Pavel 2026-11-28: the storm keys are L1 + D-pad down / up; screens where the D-pad has its own job never make a storm)
      expect(decide(frame({ ...o, held: ['debug', 'storm'] })).debugStorm, JSON.stringify(o)).toBe(false)
      expect(decide(frame({ ...o, held: ['debug'], pressed: ['stormTier'] })).cycleStormTier, JSON.stringify(o)).toBe(false)
    }
  })
  it('debug (L1 / `): Options / O toggles the pirates; the storm tier key; they do nothing in play, on the map or in the menu', () => {
    expect(decide(frame({ held: ['debug'], pressed: ['peace'] }))).toMatchObject({ mode: 'debug', togglePirates: true })
    expect(decide(frame({ held: ['debug'], pressed: ['stormTier'] }))).toMatchObject({ mode: 'debug', cycleStormTier: true }) // (Q558 S5: L1 + D-pad up / ` + I picks the storm key's tier)
    expect(decide(frame({ pressed: ['stormTier'] })).cycleStormTier).toBe(false)
    expect(decide(frame({ paused: true, held: ['debug'], pressed: ['stormTier'] })).cycleStormTier).toBe(false)
    expect(PHYSICAL.pressed.stormTier).toEqual({ pad: 'dpadUp', keys: ['KeyI'] }) // (Pavel 2026-11-28: was L2)
    expect(decide(frame({ pressed: ['peace'] })).togglePirates).toBe(false)
    expect(decide(frame({ map: true, held: ['debug'], pressed: ['peace'] })).togglePirates).toBe(false)
    expect(decide(frame({ paused: true, pressed: ['peace'] })).togglePirates).toBe(false)
  })
  it('Q790 debug (L1 / `): L2 / K toggles the attack mode (an edge); it does nothing without L1, on the map, paused or on a screen with its own controls', () => {
    expect(decide(frame({ held: ['debug'], pressed: ['attack'] }))).toMatchObject({ mode: 'debug', toggleAttack: true })
    expect(decide(frame({ held: ['debug'] })).toggleAttack).toBe(false)
    expect(decide(frame({ pressed: ['attack'] })).toggleAttack).toBe(false)
    expect(decide(frame({ map: true, held: ['debug'], pressed: ['attack'] })).toggleAttack).toBe(false)
    expect(decide(frame({ paused: true, held: ['debug'], pressed: ['attack'] })).toggleAttack).toBe(false)
    expect(decide(frame({ battle: 'aim', held: ['debug'], pressed: ['attack'] })).toggleAttack).toBe(false)
    // Pavel 2026-11-30: a debug key cycles the vessel (L1 + R2 / ` + V)
    expect(decide(frame({ held: ['debug'], pressed: ['vesselDev'] }))).toMatchObject({ mode: 'debug', cycleVessel: true })
    expect(decide(frame({ pressed: ['vesselDev'] })).cycleVessel).toBe(false)
    expect(decide(frame({ paused: true, held: ['debug'], pressed: ['vesselDev'] })).cycleVessel).toBe(false)
    expect(decide(frame({ held: ['debug'], pressed: ['vesselDev', 'minimap'] })).cycleMinimap).toBe(false) // (V is the minimap only without `)
    expect(PHYSICAL.pressed.vesselDev).toEqual({ pad: 'r2', keys: ['KeyV'] })
    expect(PHYSICAL.pressed.attack).toEqual({ pad: 'l2', keys: ['KeyK'] })
    expect(PHYSICAL.held.debug).toEqual({ pad: 'l1', keys: ['Backquote'] })
    expect(decide(frame({ held: ['debug'], pressed: ['attack'], brake: 1 })).brake).toBe(1) // (L2 is also the brake: the press brakes while held, nothing else)
  })
  it('Q794 debug (L1 / `): R1 / J toggles the pirate base flag (an edge); it does nothing without L1 (R1 still opens the Logbook), on the map, paused or in a fight panel; no other control shares R1 / J', () => {
    expect(decide(frame({ held: ['debug'], pressed: ['baseDev'] }))).toMatchObject({ mode: 'debug', toggleBase: true, openQuests: false })
    expect(decide(frame({ held: ['debug'] })).toggleBase).toBe(false)
    expect(decide(frame({ pressed: ['baseDev'] })).toggleBase).toBe(false)
    expect(decide(frame({ map: true, held: ['debug'], pressed: ['baseDev'] })).toggleBase).toBe(false)
    expect(decide(frame({ paused: true, held: ['debug'], pressed: ['baseDev'] })).toggleBase).toBe(false)
    expect(decide(frame({ battle: 'aim', held: ['debug'], pressed: ['baseDev'] })).toggleBase).toBe(false)
    expect(PHYSICAL.pressed.baseDev).toEqual({ pad: 'r1', keys: ['KeyJ'] })
    const all = [...Object.entries(PHYSICAL.held), ...Object.entries(PHYSICAL.pressed)] as [string, { pad?: string; keys: string[] }][]
    expect(all.filter(([, s]) => s.keys.includes('KeyJ')).map(([n]) => n)).toEqual(['baseDev'])
    expect(all.filter(([, s]) => s.pad === 'r1').map(([n]) => n).sort()).toEqual(['baseDev', 'quests', 'tabNext']) // quests only in play, tabNext only in menus
  })
  it('map: Circle / Backspace / M / touchpad close it; play and debug buttons are inert; Options still pauses', () => {
    expect(decide(frame({ map: true, pressed: ['mapClose'] }))).toMatchObject({ mode: 'map', closeMap: true })
    expect(decide(frame({ map: true, pressed: ['map'] })).closeMap).toBe(true)
    expect(decide(frame({ map: true, pressed: ['northUp'] })).toggleNorthUp).toBe(false)
    const a = decide(frame({ map: true, held: ['debug', 'boost2', 'scrubFwd'], pressed: ['freeze', 'triangle', 'controls', 'resetCamera', 'sceneFwd'], throttle: 1, brake: 1 }))
    expect(a).toMatchObject({ openMap: false, toggleControls: false, resetCamera: false, stepScene: 0, scrub: 0, boost: 0, toggleFreeze: false, throttle: 0, brake: 0 })
    expect(decide(frame({ map: true, pressed: ['pause'] })).togglePause).toBe(true)
  })
  it('interact (Cross / E / Enter): works in play; in debug Cross is the time freeze, and it is inert in the menu and on the map', () => {
    expect(decide(frame({ pressed: ['interact'] })).interact).toBe(true)
    expect(decide(frame({ held: ['debug'], pressed: ['interact'] })).interact).toBe(false)
    expect(decide(frame({ paused: true, pressed: ['interact'] })).interact).toBe(false)
    expect(decide(frame({ map: true, pressed: ['interact'] })).interact).toBe(false)
    expect(decide(frame()).interact).toBe(false)
    expect(PHYSICAL.pressed.interact).toEqual({ pad: 'cross', keys: ['KeyE', 'Enter'] })
  })
  it('passes the analog throttle and brake through, clamped, and the D-pad alone never changes scene', () => {
    expect(decide(frame({ throttle: 0.4, brake: 2 }))).toMatchObject({ throttle: 0.4, brake: 1 })
    expect(decide(frame({ pressed: ['sceneFwd', 'sceneBack'] })).stepScene).toBe(0)
  })
})

describe('pause menu controls', () => {
  it('paused without L1 is the menu mode: D-pad / arrows move and change, Cross / Enter activates, Circle and Options go back', () => {
    expect(decide(frame({ paused: true })).mode).toBe('menu')
    expect(decide(frame({ paused: true, pressed: ['menuDown'] })).menu).toMatchObject({ move: 1, adjust: 0, select: false, back: false })
    expect(decide(frame({ paused: true, pressed: ['menuUp'] })).menu.move).toBe(-1)
    expect(decide(frame({ paused: true, pressed: ['menuLeft'] })).menu.adjust).toBe(-1)
    expect(decide(frame({ paused: true, pressed: ['menuRight'] })).menu.adjust).toBe(1)
    expect(decide(frame({ paused: true, pressed: ['menuUp', 'menuDown'] })).menu.move).toBe(0)
    expect(decide(frame({ paused: true, pressed: ['menuSelect'] })).menu.select).toBe(true)
    expect(decide(frame({ paused: true, pressed: ['circle'] })).menu.back).toBe(true)
    expect(decide(frame({ paused: true, pressed: ['pause'] })).menu.back).toBe(true)
    expect(decide(frame({ paused: true, pressed: ['circle'] })).menu.circle).toBe(true)
    expect(decide(frame({ paused: true, pressed: ['pause'] })).menu.circle).toBe(false)
  })
  it('map legend (Q299): Triangle / L / the touch LEGEND button cycle it on the map screen only', () => {
    expect(PHYSICAL.pressed.legend).toEqual({ pad: 'triangle', keys: ['KeyL'] })
    expect(decide(frame({ map: true, pressed: ['legend'] }))).toMatchObject({ mode: 'map', cycleLegend: true, toggleControls: false })
    expect(decide(frame({ map: true }))).toMatchObject({ cycleLegend: false })
    for (const f of [frame({ pressed: ['legend'] }), frame({ held: ['debug'], pressed: ['legend'] }), frame({ paused: true, pressed: ['legend'] })]) expect(decide(f).cycleLegend).toBe(false)
  })
  it('map: Cross / Enter / Space set a waypoint at the cursor, Square / Delete clear it; they do nothing in play, debug or the menu', () => {
    expect(decide(frame({ map: true, pressed: ['waypoint'] }))).toMatchObject({ mode: 'map', placeWaypoint: true, clearWaypoint: false, closeMap: false })
    expect(decide(frame({ map: true, pressed: ['waypointClear'] }))).toMatchObject({ placeWaypoint: false, clearWaypoint: true })
    expect(PHYSICAL.pressed.waypoint).toEqual({ pad: 'cross', keys: ['Enter', 'Space'] })
    expect(PHYSICAL.pressed.waypointClear).toEqual({ pad: 'square', keys: ['Delete', 'KeyX'] })
    for (const f of [frame({ pressed: ['waypoint', 'waypointClear'] }), frame({ held: ['debug'], pressed: ['waypoint', 'waypointClear'] }), frame({ paused: true, pressed: ['waypoint', 'waypointClear'] })])
      expect(decide(f)).toMatchObject({ placeWaypoint: false, clearWaypoint: false })
  })
  it('menu keys do nothing outside the menu; the map is never a menu; L1 / ` held mean nothing in the pause menu', () => {
    for (const f of [frame({ pressed: ['menuDown', 'menuSelect'] }), frame({ map: true, paused: true, pressed: ['menuDown', 'menuSelect'] })]) {
      const a = decide(f)
      expect(a.mode).not.toBe('menu')
      expect(a.menu).toEqual({ move: 0, adjust: 0, tab: 0, select: false, back: false, circle: false, escape: false })
    }
    const d = decide(frame({ paused: true, held: ['debug'], pressed: ['sceneFwd', 'menuRight', 'menuSelect'] })) // Pavel, 2026-11-16: "l1 is a debug button during play, not during menus"
    expect(d).toMatchObject({ mode: 'menu', stepScene: 0, togglePirates: false })
    expect(d.menu).toMatchObject({ adjust: 1, select: true })
  })
  it('Q362 tabs: R1 / E / Tab = next, L1 / Q / Shift+Tab = previous (a plain press, also with the debug key held), only in the pause menu', () => {
    expect(decide(frame({ paused: true, pressed: ['tabNext'] })).menu.tab).toBe(1)
    expect(decide(frame({ paused: true, pressed: ['tabPrev'] })).menu.tab).toBe(-1)
    expect(decide(frame({ paused: true, held: ['debug'], pressed: ['tabPrev'] })).menu.tab).toBe(-1)
    expect(decide(frame({ paused: true, pressed: ['tabPrev', 'tabNext'] })).menu.tab).toBe(0)
    expect(decide(frame({ pressed: ['tabNext'] })).menu.tab).toBe(0) // play: nothing
    expect(decide(frame({ pressed: ['tabNext'] })).mode).not.toBe('menu')
    expect(decide(frame({ map: true, paused: true, pressed: ['tabNext'] })).menu.tab).toBe(0)
    expect(PHYSICAL.pressed.tabPrev).toEqual({ pad: 'l1', keys: ['KeyQ'] })
    expect(PHYSICAL.pressed.tabNext).toEqual({ pad: 'r1', keys: ['KeyE', 'Tab'] })
  })
  it('maps the physical controls: D-pad + arrows / WASD, Cross + Enter / Space', () => {
    const P = PHYSICAL.pressed
    expect(P.menuUp).toEqual({ pad: 'dpadUp', keys: ['ArrowUp', 'KeyW'] })
    expect(P.menuDown).toEqual({ pad: 'dpadDown', keys: ['ArrowDown', 'KeyS'] })
    expect(P.menuLeft).toEqual({ pad: 'dpadLeft', keys: ['ArrowLeft', 'KeyA'] })
    expect(P.menuRight).toEqual({ pad: 'dpadRight', keys: ['ArrowRight', 'KeyD'] })
    expect(P.menuSelect).toEqual({ pad: 'cross', keys: ['Enter', 'Space'] })
  })
})

describe('throttle and brake (the gears are removed for now)', () => {
  beforeAll(() => setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })) // flat ground: slopes would add their own push
  afterAll(() => setTerrainOverride(undefined))
  const run = (thr: number, seconds: number, brake = 0, boost = 0, s = newShip(0, 0, 0)) => {
    s.gear = s.fromGear = 1
    for (let i = 0; i < seconds * 60; i++) stepShip(s, { steer: 0, gearDelta: 0, brake, boost, throttle: thr }, { dx: 0, dz: 0, speed: 0 }, 1, 1 / 60)
    return s
  }
  it('maps the throttle to a target speed: full = the ship tier speed (Q497: the medium ship, 15 m/s), half = half of it, none = coast to a stop', () => {
    const top = TUNING.tiers.ship.speed
    expect(speedOf(run(1, 60))).toBeGreaterThan(top - 3)
    expect(speedOf(run(1, 60))).toBeLessThanOrEqual(top + 0.01)
    expect(speedOf(run(0.5, 60))).toBeGreaterThan(top / 2 - 4)
    expect(speedOf(run(0.5, 60))).toBeLessThan(top / 2 + 4)
    expect(speedOf(run(0, 5))).toBe(0)
  })
  it('releasing the throttle coasts down (slowly, not instantly); L2 brakes much harder', () => {
    const fast = run(1, 40)
    const v0 = speedOf(fast)
    const coast = run(0, 2, 0, 0, structuredClone(fast))
    expect(speedOf(coast)).toBeLessThan(v0 - 3) // decelerates
    expect(speedOf(coast)).toBeGreaterThan(v0 * 0.5) // but gently (Q497: the top speed is 15 m/s now, so the same 2.5 m/s^2 coast-down is a bigger share of it than at 28)
    const braked = run(0, 2, 1, 0, structuredClone(fast))
    expect(speedOf(braked)).toBeLessThan(speedOf(coast) / 2)
    const half = run(0, 1, 0.5, 0, structuredClone(fast))
    expect(speedOf(half)).toBeLessThan(speedOf(run(0, 1, 0, 0, structuredClone(fast))))
    expect(speedOf(half)).toBeGreaterThan(speedOf(run(0, 1, 1, 0, structuredClone(fast))))
  })
  it('a boost overrides the throttle and the brake still cuts it; the throttle never goes backwards', () => {
    expect(speedOf(run(0, 10, 0, 2))).toBeGreaterThan(30) // ludicrous speed with no throttle
    expect(speedOf(run(0, 10, 1, 2))).toBeLessThan(1)
    const s = run(0, 3, 0, 0, Object.assign(newShip(0, 0, 0), { vx: 0, vz: -6 })) // heading 0 faces -z: forward speed is -vz
    expect(-s.vz).toBeGreaterThanOrEqual(-0.01)
    expect(-run(0, 20, 1, 0, Object.assign(newShip(0, 0, 0), { vx: 0, vz: -6 })).vz).toBeGreaterThanOrEqual(-0.01)
  })
  it('handling follows the speed (virtual gear), never above gear 4', () => {
    expect(gearForSpeed(0)).toBe(0)
    expect(gearForSpeed(TUNING.ship.motorSpeed[2]!)).toBeCloseTo(2, 6)
    expect(gearForSpeed(100)).toBe(4)
  })
})

describe('analog triggers and the physical button table', () => {
  it('has a dead zone (a resting 0.04 reads 0), rescaled so a full pull is still 1, and NaN is 0', () => {
    expect(triggerValue(0.04)).toBe(0)
    expect(triggerValue(0.05)).toBe(0)
    expect(triggerValue(1)).toBe(1)
    expect(triggerValue(0.525)).toBeCloseTo(0.5, 6)
    expect(triggerValue(0.3)).toBeGreaterThan(0)
    expect(triggerValue(Number.NaN)).toBe(0)
    expect(triggerValue(-1)).toBe(0)
    expect(triggerValue(2)).toBe(1)
    expect(clamp01(Number.NaN)).toBe(0)
    expect(decide(frame({ throttle: Number.NaN, brake: Number.NaN }))).toMatchObject({ throttle: 0, brake: 0 })
  })
  it('pins the Standard Gamepad indices', () => {
    expect(PAD_BUTTON).toEqual({ cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9, l3: 10, r3: 11, dpadUp: 12, dpadDown: 13, dpadLeft: 14, dpadRight: 15, touchpad: 17 })
  })
  it('maps the physical controls to the logical ones as designed (L3 unused; the debug storm keys on the D-pad, Pavel 2026-11-28)', () => {
    const P = PHYSICAL
    expect(P.held.debug).toEqual({ pad: 'l1', keys: ['Backquote'] })
    expect(P.pressed.freeze?.pad).toBe('cross')
    expect(P.held.boost2?.pad).toBe('triangle')
    expect(P.held.scrubBack?.pad).toBe('square')
    expect(P.held.scrubFwd?.pad).toBe('circle')
    expect(P.pressed.sceneBack?.pad).toBe('dpadLeft')
    expect(P.pressed.sceneFwd?.pad).toBe('dpadRight')
    expect(P.pressed.map?.pad).toBe('touchpad')
    expect(P.pressed.mapClose?.pad).toBe('circle')
    expect(P.pressed.pause?.pad).toBe('options')
    expect(P.pressed.northUp?.pad).toBeUndefined()
    expect(P.pressed.minimap).toEqual({ pad: 'triangle', keys: ['KeyV'] }) // (Pavel, 2026-11-18)
    expect(P.pressed.quests).toEqual({ pad: 'r1', keys: ['KeyQ'] })
    expect(P.pressed.controls?.pad).toBeUndefined()
    expect(P.pressed.resetCamera).toEqual({ keys: ['KeyR'] }) // (Q677: the pad's R3 is the spyglass; the key R still resets the camera)
    expect(P.pressed.glass).toEqual({ pad: 'r3', keys: ['KeyY'] })
    expect(P.pressed.glassIn).toEqual({ pad: 'dpadUp', keys: ['Equal'] }); expect(P.pressed.glassOut).toEqual({ pad: 'dpadDown', keys: ['Minus'] })
    expect(P.pressed.lookReset).toEqual({ pad: 'r3', keys: [] })
    for (const [n, e] of [...Object.entries(P.held), ...Object.entries(P.pressed)]) if (n !== 'endingDev') expect(e!.pad).not.toBe('l3') // (Pavel 2026-11-28: L3 is free again; the storm key is L1 + D-pad down; Q772 S5: L1 + L3 plays the pirate base's ending, a dev route)
    expect(P.pressed.endingDev).toEqual({ pad: 'l3', keys: ['KeyU'] })
    expect(P.held.storm).toEqual({ pad: 'dpadDown', keys: ['KeyG'] })
  })
})

describe('auto-dock controls (Q302)', () => {
  it('pins the physical routes: interactHold = Cross + E + Enter (held), skip = Circle + Backspace (pressed)', () => {
    expect(PHYSICAL.held.interactHold).toEqual({ pad: 'cross', keys: ['KeyE', 'Enter'] })
    expect(PHYSICAL.pressed.skip).toEqual({ pad: 'circle', keys: ['Backspace'] })
  })
  it('play: dockHold follows the held Interact, not in debug mode; a plain press is only `interact`', () => {
    expect(decide(frame({ held: ['interactHold'] })).dockHold).toBe(true)
    expect(decide(frame({})).dockHold).toBe(false)
    expect(decide(frame({ held: ['debug', 'interactHold'] })).dockHold).toBe(false)
    expect(decide(frame({ pressed: ['interact'] }))).toMatchObject({ interact: true, dockHold: false })
  })
  it('cinematic: only Pause and Skip do anything; Cross, L1, the map, the sticks and the triggers are off', () => {
    const a = decide(frame({ dock: 'cinematic', held: ['debug', 'interactHold', 'boost2'], pressed: ['interact', 'map', 'resetCamera', 'lanterns', 'minimap', 'freeze', 'triangle', 'skip', 'pause'], throttle: 1, brake: 1 }))
    expect(a).toMatchObject({ mode: 'cinematic', skipCinematic: true, togglePause: true, throttle: 0, brake: 0, interact: false, dockHold: false, openMap: false, boost: 0, cycleLanterns: false, cycleMinimap: false, resetCamera: false, toggleFreeze: false, toggleControls: false })
    expect(decide(frame({ dock: 'cinematic' })).skipCinematic).toBe(false)
    expect(decide(frame({ dock: 'cinematic', pressed: ['pause'] })).togglePause).toBe(true)
  })
  it('dock menu: up / down select (Cross / Enter are held: dockMenu.hold; Q591: no press choose or Circle-back is decoded any more); the map and the pause menu still work; steering is off', () => {
    const a = decide(frame({ dock: 'menu', pressed: ['menuDown', 'menuSelect'], throttle: 1 }))
    expect(a).toMatchObject({ mode: 'dock', throttle: 0, dockMenu: { move: 1 }, interact: false, dockHold: false })
    expect(decide(frame({ dock: 'menu', pressed: ['menuUp'] })).dockMenu.move).toBe(-1)
    for (const k of ['circle', 'mapClose', 'escape', 'menuSelect'] as const) expect(Object.keys(decide(frame({ dock: 'menu', pressed: [k] })).dockMenu).sort()).toEqual(['adjust', 'hold', 'move'])
    expect(decide(frame({ dock: 'menu', pressed: ['map'] })).openMap).toBe(true)
    expect(decide(frame({ dock: 'menu', pressed: ['pause'] })).togglePause).toBe(true)
    expect(decide(frame({ dock: 'menu', paused: true, pressed: ['pause'] })).mode).toBe('menu') // the pause menu beats the village menu
    expect(decide(frame({ dock: 'menu', map: true })).mode).toBe('map')
    expect(decide(frame({ dock: 'cinematic', paused: true })).mode).toBe('menu')
  })
})

describe('the village list controls (Q471 / Q583)', () => {
  it('Cross / Enter / Space HELD reaches the list as dockMenu.hold (the battle\'s keys); the D-pad / arrows step it as move presses', () => {
    expect(PHYSICAL.held.doHold).toEqual({ pad: 'cross', keys: ['Enter', 'Space'] })
    expect(decide(frame({ dock: 'menu', held: ['doHold'] })).dockMenu.hold).toBe(true)
    expect(decide(frame({ dock: 'menu' })).dockMenu.hold).toBe(false)
    expect(decide(frame({ dock: 'menu', pressed: ['menuDown'] })).dockMenu.move).toBe(1)
    expect(decide(frame({ dock: 'menu', pressed: ['menuUp'] })).dockMenu.move).toBe(-1)
    expect((PHYSICAL.held as Record<string, unknown>).dialUp).toBeUndefined() // (the four held direction controls of the dial are gone)
  })
  it('Q591: Circle / Backspace / Esc decode to nothing on the dock screens (no back, no circleBack: every village and train screen is left by a held row)', () => {
    for (const k of ['circle', 'mapClose', 'escape'] as const) { const m = decide(frame({ dock: 'menu', pressed: [k] })).dockMenu as Record<string, unknown>; expect(m.back).toBeUndefined(); expect(m.circleBack).toBeUndefined() }
  })
  it('the list\'s hold is off in a conversation and in play', () => {
    expect(decide(frame({ dock: 'menu', held: ['doHold'] })).mode).toBe('dock')
    expect(decide({ ...frame({ dock: 'menu', held: ['doHold'] }), talk: true }).dockMenu.hold).toBeUndefined()
    expect(decide(frame({ held: ['doHold'] })).dockMenu.hold).toBeUndefined()
  })
})

describe('Esc (Pavel, 2026-11-15)', () => {
  it('is its own physical control, a keyboard key only', () => {
    expect(PHYSICAL.pressed.escape).toEqual({ keys: ['Escape'] })
    expect(PHYSICAL.pressed.pause).toEqual({ pad: 'options', keys: ['KeyP'] })
  })
  it('pauses in play, debug and the docking scene (never skips the scene)', () => {
    expect(decide(frame({ pressed: ['escape'] })).togglePause).toBe(true)
    expect(decide(frame({ held: ['debug'], pressed: ['escape'] })).togglePause).toBe(true)
    expect(decide(frame({ dock: 'cinematic', pressed: ['escape'] }))).toMatchObject({ mode: 'cinematic', togglePause: true, skipCinematic: false })
  })
  it('resumes from the pause menu, closes the map, goes to Undock in the village menu (and does not also pause)', () => {
    expect(decide(frame({ paused: true, pressed: ['escape'] }))).toMatchObject({ mode: 'menu', togglePause: true, menu: { back: true, escape: true, circle: false } }) // (stepMenu: with a Reset confirm pending Esc only cancels it)
    expect(decide(frame({ paused: true, pressed: ['pause'] }))).toMatchObject({ menu: { back: true, escape: false } })
    expect(decide(frame({ map: true, pressed: ['escape'] }))).toMatchObject({ mode: 'map', closeMap: true })
    expect(decide(frame({ dock: 'menu', pressed: ['escape'] }))).toMatchObject({ mode: 'dock', togglePause: false }) // (Esc does not pause at a dock; since Q591 it does nothing there)
  })
})

describe('Quests menu mode (Q346)', () => {
  const q = (o: Parameters<typeof frame>[0]): Frame => ({ ...frame(o), quests: true })
  it('R1 / Q opens it from play and from the village menu, never with L1 held (debug mode owns L1) nor on the map or paused', () => {
    expect(decide(frame({ pressed: ['quests'] })).openQuests).toBe(true)
    expect(decide(frame({ dock: 'menu', pressed: ['quests'] })).openQuests).toBe(true)
    expect(decide(frame({ held: ['debug'], pressed: ['quests', 'peace'] }))).toMatchObject({ openQuests: false, togglePirates: true })
    expect(decide(frame({ map: true, pressed: ['quests'] })).openQuests).toBe(false)
    expect(decide(frame({ paused: true, pressed: ['quests'] })).openQuests).toBe(false)
    expect(decide(frame({ dock: 'cinematic', pressed: ['quests'] })).openQuests).toBe(false)
  })
  it('open: D-pad moves, Cross chooses, Circle / Q / Backspace / Esc close, Options pauses; nothing else works (not steering, not L1)', () => {
    expect(decide(q({ pressed: ['menuDown'] }))).toMatchObject({ mode: 'quests', quests: { move: 1, select: false, back: false, pause: false, tab: 0 } })
    expect(decide(q({ pressed: ['menuUp'] })).quests.move).toBe(-1)
    expect(decide(q({ pressed: ['menuSelect'] })).quests.select).toBe(true)
    for (const c of ['circle', 'quests', 'mapClose', 'escape'] as Ctl[]) expect(decide(q({ pressed: [c] })).quests.back, c).toBe(true)
    expect(decide(q({ pressed: ['pause'] }))).toMatchObject({ togglePause: false, quests: { pause: true, back: false } })
    const a = decide(q({ held: ['debug'], pressed: ['map', 'interact', 'resetCamera', 'freeze'], throttle: 1 }))
    expect(a).toMatchObject({ mode: 'quests', openMap: false, interact: false, resetCamera: false, toggleFreeze: false, throttle: 0, openQuests: false })
  })
  it('Q384 tabs: L1 / R1, Tab / Shift+Tab (tabNext / tabPrev), D-pad or arrows left / right switch; R1 (which is also "quests") switches and does NOT close; the Q key (quests + tabPrev) and the touch button (quests) close', () => {
    expect(decide(q({ pressed: ['tabNext'] })).quests).toMatchObject({ tab: 1, back: false })
    expect(decide(q({ pressed: ['tabPrev'] })).quests).toMatchObject({ tab: -1, back: false })
    expect(decide(q({ pressed: ['menuRight'] })).quests.tab).toBe(1)
    expect(decide(q({ pressed: ['menuLeft'] })).quests.tab).toBe(-1)
    expect(decide(q({ pressed: ['quests', 'tabNext'] })).quests).toMatchObject({ tab: 1, back: false }) // R1 on a pad
    expect(decide(q({ pressed: ['quests', 'tabPrev'] })).quests).toMatchObject({ tab: 0, back: true }) // the Q key
    expect(decide(q({ pressed: ['quests'] })).quests).toMatchObject({ tab: 0, back: true }) // the touch QUEST button
    expect(decide(q({ pressed: [] })).quests.tab).toBe(0)
  })
  it('Pavel 2026-11-25: Left / Right and the bumpers are also given apart (an opened photo or Almanac entry: Left / Right move between its two buttons, only the bumpers switch tabs)', () => {
    expect(decide(q({ pressed: ['menuRight'] })).quests).toMatchObject({ side: 1, bumper: 0 })
    expect(decide(q({ pressed: ['menuLeft'] })).quests).toMatchObject({ side: -1, bumper: 0 })
    expect(decide(q({ pressed: ['tabNext'] })).quests).toMatchObject({ side: 0, bumper: 1 })
    expect(decide(q({ pressed: ['tabPrev'] })).quests).toMatchObject({ side: 0, bumper: -1 })
    expect(decide(q({ pressed: ['quests', 'tabPrev'] })).quests).toMatchObject({ bumper: 0, back: true }) // the Q key closes, it is no bumper
  })
  it('Q716: Square / X / Delete (waypointClear) is the Logbook\'s mark (the Villages tab: waypoint on the selected village); nothing else marks', () => {
    expect(decide(q({ pressed: ['waypointClear'] })).quests.mark).toBe(true)
    expect(decide(q({ pressed: ['menuSelect'] })).quests.mark).toBe(false)
  })
})

describe('targeting panel mode (Q497)', () => {
  const b = (o: NonNullable<Parameters<typeof frame>[0]>): Frame => frame({ ...o, battle: o.battle ?? 'aim' })
  const NONE = { target: undefined, act: undefined, select: false, hold: false, skip: false }
  it('the physical routes: Square / F = aim, Cross / Enter / Space HELD = do; the stick pushes and W A S D are the target (aim*), the D-pad and the arrow keys the actions (act*); no End turn', () => {
    expect(Object.keys(PHYSICAL.pressed)).not.toContain('endTurn')
    expect(PHYSICAL.pressed.aim).toEqual({ pad: 'square', keys: ['KeyF'] }); expect(Object.keys(PHYSICAL.pressed)).not.toContain('aimAmmo'); expect(PHYSICAL.held.doHold).toEqual({ pad: 'cross', keys: ['Enter', 'Space'] })
    expect(PHYSICAL.pressed.aimUp).toEqual({ keys: ['KeyW'] }); expect(PHYSICAL.pressed.aimDown).toEqual({ keys: ['KeyS'] }); expect(PHYSICAL.pressed.aimLeft).toEqual({ keys: ['KeyA'] }); expect(PHYSICAL.pressed.aimRight).toEqual({ keys: ['KeyD'] })
    expect(PHYSICAL.pressed.actUp).toEqual({ pad: 'dpadUp', keys: ['ArrowUp'] }); expect(PHYSICAL.pressed.actRight).toEqual({ pad: 'dpadRight', keys: ['ArrowRight'] })
    for (const [c, e] of Object.entries(PHYSICAL.pressed)) if (c !== 'tabNext') expect(e!.keys, c).not.toContain('Tab')
  })
  it('aim: the stick / WASD (aim*) move over the labels, the D-pad / arrows (act*) step the strip, left / right on Cannons the ammunition (aimAmmo is gone), Cross pressed = select and held = hold, Options pauses; L1 / R1 do nothing; Circle / Backspace / Square / F do nothing (Q585: Back to the helm is a row)', () => {
    expect(decide(b({ pressed: ['aimDown'] })).battle).toEqual({ ...NONE, target: 'down' })
    expect(decide(b({ pressed: ['aimUp'] })).battle.target).toBe('up'); expect(decide(b({ pressed: ['aimLeft'] })).battle.target).toBe('left'); expect(decide(b({ pressed: ['aimRight'] })).battle.target).toBe('right')
    expect(decide(b({ pressed: ['actDown'] })).battle).toEqual({ ...NONE, act: 'down' }); expect(decide(b({ pressed: ['actUp'] })).battle.act).toBe('up'); expect(decide(b({ pressed: ['actLeft'] })).battle.act).toBe('left'); expect(decide(b({ pressed: ['actRight'] })).battle.act).toBe('right')
    expect(decide(b({ pressed: ['menuUp', 'menuLeft', 'tabNext', 'tabPrev'] })).battle).toEqual(NONE) // (the menu keys and the shoulder buttons mean nothing in the panel)
    expect(decide(b({ pressed: ['menuSelect'] })).battle.select).toBe(true); expect(decide(b({ held: ['doHold'] })).battle.hold).toBe(true)
    for (const c of ['circle', 'mapClose', 'skip', 'aim'] as Ctl[]) expect(decide(b({ pressed: [c] })).battle, c).toEqual(NONE)
    expect(decide(b({ pressed: ['pause'] })).togglePause).toBe(true); expect(decide(b({ pressed: ['escape'] })).togglePause).toBe(true)
    expect(decide(b({})).battle).toEqual(NONE)
  })
  it('show (Q585, an action being shown): Cross / Enter / E / Space = select and Circle / Backspace = skip continue the result; nothing else; Options pauses', () => {
    const sh = (o: NonNullable<Parameters<typeof frame>[0]>): Frame => frame({ ...o, battle: 'show' })
    expect(decide(sh({ pressed: ['menuSelect'] })).battle).toEqual({ ...NONE, select: true }); expect(decide(sh({ pressed: ['interact'] })).battle.select).toBe(true)
    for (const c of ['skip', 'mapClose'] as Ctl[]) expect(decide(sh({ pressed: [c] })).battle, c).toEqual({ ...NONE, skip: true })
    expect(decide(sh({ pressed: ['aimDown', 'actUp', 'aim'], held: ['doHold'] })).battle).toEqual(NONE); expect(decide(sh({ pressed: ['aim'] })).openAim).toBe(false)
    expect(decide(sh({ pressed: ['pause'] })).togglePause).toBe(true); expect(decide(sh({})).mode).toBe('battle')
  })
  it('aim: nothing else works (steering, the map, Quests, L1 and the debug buttons are off)', () => {
    const a = decide(b({ held: ['debug', 'boost2', 'interactHold'], pressed: ['map', 'quests', 'triangle', 'resetCamera', 'lanterns', 'freeze', 'peace', 'minimap', 'controls', 'sceneFwd'], throttle: 1, brake: 1 }))
    expect(a).toMatchObject({ mode: 'battle', openMap: false, openQuests: false, toggleControls: false, resetCamera: false, cycleLanterns: false, toggleFreeze: false, togglePirates: false, cycleMinimap: false, stepScene: 0, boost: 0, dockHold: false, interact: false, throttle: 0, brake: 0, openAim: false })
  })
  it('the order: title, map, quests and the pause menu win over the panel; the panel wins over the dock', () => {
    expect(decide(frame({ battle: 'aim', title: true })).mode).toBe('title')
    expect(decide(frame({ battle: 'aim', map: true })).mode).toBe('map')
    expect(decide(frame({ battle: 'aim', quests: true })).mode).toBe('quests')
    expect(decide(frame({ battle: 'aim', paused: true })).mode).toBe('menu')
    expect(decide(frame({ battle: 'aim', dock: 'menu' })).mode).toBe('battle'); expect(decide(frame({ battle: 'scene', dock: 'cinematic' })).mode).toBe('battle')
    expect(decide(frame({ dock: 'menu' })).mode).toBe('dock'); expect(decide(frame({})).battle).toEqual(NONE)
  })
  it('Square / F open the panel in play (and in no other mode); with no panel the move keys mean nothing', () => {
    expect(decide(frame({ pressed: ['aim'] })).openAim).toBe(true); expect(decide(frame({ held: ['debug'], pressed: ['aim'] })).openAim).toBe(false)
    for (const f of [frame({ battle: 'aim', pressed: ['aim'] }), frame({ map: true, pressed: ['aim'] }), frame({ paused: true, pressed: ['aim'] }), frame({ dock: 'menu', pressed: ['aim'] })]) expect(decide(f).openAim).toBe(false)
    expect(decide(frame({ pressed: ['aimUp'] }))).toMatchObject({ mode: 'play', battle: { target: undefined, act: undefined } })
  })
})

describe('the outcome scene after a Standoff (Q395)', () => {
  const b = (o: NonNullable<Parameters<typeof frame>[0]>): Frame => frame({ ...o, battle: o.battle ?? 'aim' })
  it('scene: Cross / Enter / E = the next line, Circle / Backspace = skip all, Pause works; nothing else does', () => {
    const s = decide(b({ battle: 'scene', pressed: ['menuSelect', 'aimDown', 'map', 'quests'] }))
    expect(s).toMatchObject({ mode: 'battle', openMap: false, openQuests: false, battle: { target: undefined, select: true, skip: false } })
    expect(decide(b({ battle: 'scene', pressed: ['interact'] })).battle.select).toBe(true)
    expect(decide(b({ battle: 'scene', pressed: ['skip'] })).battle.skip).toBe(true)
    expect(decide(b({ battle: 'scene', pressed: ['pause'] })).togglePause).toBe(true)
  })
})

describe('Q630: look around while riding a train', () => {
  it('play: Circle / Backspace held = look.hold, the touch VIEW button = look.toggle (neither with L1 held); no views yet', () => {
    expect(decide(frame({ held: ['lookHold'] }))).toMatchObject({ mode: 'play', look: { hold: true, step: 0, reset: false, toggle: false } })
    expect(decide(frame({ pressed: ['lookToggle'] })).look.toggle).toBe(true)
    expect(decide(frame({ held: ['debug', 'lookHold'], pressed: ['lookToggle'] })).look).toMatchObject({ hold: false, toggle: false })
    expect(decide(frame({ pressed: ['lookNext'] })).look.step).toBe(0) // (the D-pad is the lanterns / music in play)
    expect(PHYSICAL.held.lookHold).toEqual({ pad: 'circle', keys: ['Backspace'] })
    expect(PHYSICAL.pressed.lookPrev).toEqual({ pad: 'dpadUp', keys: ['ArrowUp', 'KeyW'] }); expect(PHYSICAL.pressed.lookNext).toEqual({ pad: 'dpadDown', keys: ['ArrowDown', 'KeyS'] }) // (Pavel 2026-11-23: up / down change the camera, so D-pad right stays the music)
  })
  it('look mode: the D-pad UP / DOWN steps the views (previous / next), D-pad RIGHT is still the music and LEFT the lanterns (Pavel 2026-11-23), Circle held goes back, R3 resets, Options / the map / the Logbook still open', () => {
    expect(decide(frame({ look: true, pressed: ['lookNext'] }))).toMatchObject({ mode: 'look', look: { step: 1 } })
    expect(decide(frame({ look: true, pressed: ['lookPrev'] })).look.step).toBe(-1)
    expect(decide(frame({ look: true, pressed: ['lookPrev', 'lookNext'] })).look.step).toBe(0)
    expect(decide(frame({ look: true, held: ['lookHold'] })).look.hold).toBe(true)
    // Q697: in the boat / tug view (lookGlass) R3 / Y open the spyglass and R3 no longer resets the view; trackside: R3 resets, Y does nothing
    expect(decide(frame({ look: true, lookGlass: true, pressed: ['glass', 'lookReset'] }))).toMatchObject({ mode: 'look', openGlass: true, look: { reset: false } })
    expect(decide(frame({ look: true, pressed: ['glass', 'lookReset'] }))).toMatchObject({ mode: 'look', openGlass: false, look: { reset: true } })
    expect(decide(frame({ look: true, pressed: ['resetCamera'] })).look.reset).toBe(true)
    expect(decide(frame({ look: true, pressed: ['lookToggle'] })).look.toggle).toBe(true)
    expect(decide(frame({ look: true, pressed: ['pause'] })).togglePause).toBe(true)
    expect(decide(frame({ look: true, pressed: ['escape'] })).togglePause).toBe(true)
    expect(decide(frame({ look: true, pressed: ['map'] })).openMap).toBe(true)
    expect(decide(frame({ look: true, pressed: ['mapAlt'] })).openMap).toBe(true)
    expect(decide(frame({ look: true, pressed: ['quests'] })).openQuests).toBe(true)
  })
  it('Q677 the spyglass: R3 / Y opens it in play (not with L1: that is debug mode), in glass mode R3 / Circle / Esc close it, the D-pad zooms, Options pauses, everything else does nothing', () => {
    expect(decide(frame({ pressed: ['glass'] }))).toMatchObject({ mode: 'play', openGlass: true, resetCamera: false })
    const dbg = decide(frame({ held: ['debug'], pressed: ['glass', 'peace'] }))
    expect(dbg).toMatchObject({ mode: 'debug', openGlass: false, togglePirates: true })
    const g = (pressed: Ctl[] = [], held: Ctl[] = []) => decide(frame({ glass: true, pressed, held, throttle: 1, brake: 1 }))
    expect(g()).toMatchObject({ mode: 'glass', openGlass: false, glass: { close: false, zoom: 0 }, throttle: 0, brake: 0 })
    for (const c of ['glass', 'mapClose', 'escape'] as const) expect(g([c]).glass.close, c).toBe(true)
    expect(g(['glassIn']).glass.zoom).toBe(1); expect(g(['glassOut']).glass.zoom).toBe(-1); expect(g(['glassIn', 'glassOut']).glass.zoom).toBe(0)
    expect(g(['pause']).togglePause).toBe(true)
    expect(g(['escape']).togglePause).toBe(false)
    expect(g(['map', 'mapAlt', 'quests', 'interact', 'aim', 'resetCamera', 'lanterns', 'minimap', 'freeze', 'peace', 'northUp'], ['interactHold', 'debug', 'boost2'])).toMatchObject({ mode: 'glass', openMap: false, openQuests: false, interact: false, openAim: false, resetCamera: false, cycleLanterns: false, cycleMinimap: false, toggleFreeze: false, togglePirates: false, dockHold: false, boost: 0, toggleNorthUp: false })
    expect(decide(frame({ glass: true, paused: true, pressed: ['pause'] })).mode).toBe('menu') // (the pause menu is above the glass; it stays up after)
    expect(decide(frame({ glass: true, battle: 'aim', pressed: ['glass'] })).mode).toBe('battle')
  })
  it('Q677 look mode: R3 (lookReset) still turns the view back to its start', () => {
    expect(decide(frame({ look: true, pressed: ['lookReset'] })).look.reset).toBe(true)
    expect(decide(frame({ look: true, pressed: ['glass'] })).openGlass).toBe(false) // (not while riding: look-around has its own mode)
  })
  it('look mode: D-pad right = music (a press: the next piece; held: off) and D-pad left = lanterns, as in play; the keys are the same ones', () => {
    expect(decide(frame({ look: true, pressed: ['music'], held: ['musicHold'] }))).toMatchObject({ mode: 'look', nextMusic: true, musicHeld: true, cycleLanterns: false })
    expect(decide(frame({ look: true, pressed: ['lanterns'] }))).toMatchObject({ mode: 'look', cycleLanterns: true, nextMusic: false })
    expect(decide(frame({ look: true, pressed: ['music'] })).look.step).toBe(0) // (right is not a view step)
    expect(PHYSICAL.pressed.music!.pad).toBe('dpadRight'); expect(PHYSICAL.pressed.lanterns!.pad).toBe('dpadLeft')
    for (const c of ['lookPrev', 'lookNext'] as const) for (const k of [...PHYSICAL.pressed[c]!.keys]) for (const o of ['lanterns', 'controls'] as const) expect(PHYSICAL.pressed[o]!.keys, `${k} is both ${c} and ${o}`).not.toContain(k) // (no key does two things in look mode)
  })
  it('look mode: Cross does nothing (no hold to leave the train, no interact), nor steering, zoom, the debug keys', () => {
    const a = decide(frame({ look: true, held: ['interactHold', 'doHold', 'debug', 'musicHold', 'boost2'], pressed: ['interact', 'lanterns', 'music', 'minimap', 'northUp', 'aim', 'freeze', 'sceneBack'], throttle: 1, brake: 1 }))
    expect(a).toMatchObject({ mode: 'look', dockHold: false, interact: false, cycleLanterns: true, nextMusic: true, musicHeld: true, cycleMinimap: false, toggleNorthUp: false, openAim: false, toggleFreeze: false, stepScene: 0, boost: 0, throttle: 0, brake: 0 })
    expect(a.look.step).toBe(0)
  })
  it('the screens above look mode keep their own controls (look-around stays on behind them and resumes)', () => {
    expect(decide(frame({ look: true, paused: true, pressed: ['circle', 'lookNext'] }))).toMatchObject({ mode: 'menu', togglePause: true })
    expect(decide(frame({ look: true, map: true, pressed: ['mapClose'] }))).toMatchObject({ mode: 'map', closeMap: true })
    expect(decide(frame({ look: true, quests: true }))).toMatchObject({ mode: 'quests' })
    expect(decide(frame({ look: true, dock: 'cinematic', pressed: ['skip'] }))).toMatchObject({ mode: 'cinematic', skipCinematic: true })
    expect(decide(frame({ look: true, battle: 'aim' })).mode).toBe('battle')
  })
})

describe('Q627: hold-to-repeat in menus (Pavel 2026-11-23: after 0.35 s, every 0.07 s)', () => {
  const DT = 1 / 60
  const fires = (secs: number, dir: -1 | 0 | 1 = 1, s = newMenuRepeat(), freshFirst = true): number[] => { const out: number[] = []; for (let i = 0; i < Math.round(secs / DT); i++) if (menuRepeat(s, dir, DT, freshFirst && i === 0)) out.push(i * DT); return out }
  it('nothing fires on the first tick or before 0.35 s; then about every 0.07 s', () => {
    const f = fires(1)
    expect(f[0]!).toBeGreaterThanOrEqual(TUNING.menuRepeat.delay - DT); expect(f[0]!).toBeLessThan(TUNING.menuRepeat.delay + 2 * DT)
    for (let i = 1; i < f.length; i++) expect(f[i]! - f[i - 1]!).toBeGreaterThan(TUNING.menuRepeat.every - DT * 1.01)
    expect(f.length).toBeGreaterThanOrEqual(8); expect(f.length).toBeLessThanOrEqual(10)
  })
  it('a release or a change of direction starts over; both held (0) never fires', () => {
    const s = newMenuRepeat(); fires(0.5, 1, s); expect(menuRepeat(s, 0, DT)).toBe(false)
    expect(fires(0.3, 1, s)).toEqual([]) // (a fresh press waits the delay again)
    fires(0.5, 1, s); expect(menuRepeat(s, -1, DT, true)).toBe(false); expect(s.dir).toBe(-1)
    expect(fires(2, 0)).toEqual([])
  })
  it('one step a tick even after a long frame', () => {
    const s = newMenuRepeat(); menuRepeat(s, 1, DT, true); expect(menuRepeat(s, 1, 1)).toBe(true); expect(menuRepeat(s, 1, DT)).toBe(false)
  })
  it('a direction held from BEFORE the menu opened (no fresh press) never repeats; releasing clears it, then a fresh press repeats as usual', () => {
    const s = newMenuRepeat()
    expect(fires(3, 1, s, false)).toEqual([]) // (W held while sailing, then P: no press in the menu)
    expect(menuRepeat(s, 0, DT)).toBe(false); expect(s.stale).toBe(false)
    expect(fires(1, 1, s, true).length).toBeGreaterThan(5)
  })
})
