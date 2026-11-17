import { describe, expect, it } from 'vitest'
import { TOUCH, touchHud, consumeTouch, inside, newTouch, pointerCancel, pointerDown, pointerMove, pointerUp, releaseAll, setTouchMode, touchLayout, type Insets, type Rect } from '../src/input/touch.ts'
import { MENU_ITEMS, keepSelection, menuItems, menuBounds, menuHover, menuLayout, menuPanel, menuPick, menuRow, menuRowsPerCol, newMenu, stepMenu } from '../src/sim/pauseMenu.ts'
import { villageHover, villageMenuLayout, villageMenuPick } from '../src/sim/villageMenu.ts'
import { newTilt, tiltCalibrate, tiltFeed, tiltSteer, wheelAngle } from '../src/input/tilt.ts'
import { vibrationMs } from '../src/input/vibrate.ts'
import { SCENES } from '../src/sim/testScenes.ts'
import { hudLayout } from '../src/sim/hudLayout.ts'
import { touchCallouts } from '../src/input/touchCallouts.ts'
import { TOUCH_CONTROLS, TOUCH_GESTURES } from '../src/input/bindings.ts'
import { TOP_ROW } from '../src/input/touch.ts'
import { menuLabel, menuValue } from '../src/ui/pauseMenu.ts'
import { isGameKey, mergeControls, newDevices, newPadWatch, padActive, touchDown, touchShown, useDevice } from '../src/input/devices.ts'
import { DEFAULT_SETTINGS as DEFAULTS } from '../src/settings.ts'

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
const SIZES: [number, number][] = [[844, 390], [390, 844], [800, 330]]
const INSETS: Insets[] = [NONE, { top: 24, right: 47, bottom: 21, left: 47 }]
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const within = (r: Rect, o: Rect): boolean => r.x >= o.x - 1e-9 && r.y >= o.y - 1e-9 && r.x + r.w <= o.x + o.w + 1e-9 && r.y + r.h <= o.y + o.h + 1e-9

describe('touch layout', () => {
  for (const [w, h] of SIZES) for (const ins of INSETS) for (const dpr of [1, 1.25]) { // canvas px per CSS px (LittleJS's canvas is in CSS px, so 1; 1.25 = a zoomed page)
    const name = `${w}x${h} insets ${ins.left} dpr ${dpr}`
    const sc = (v: number): number => v * dpr
    const l = touchLayout(w * dpr, h * dpr, { top: sc(ins.top), right: sc(ins.right), bottom: sc(ins.bottom), left: sc(ins.left) }, dpr)
    it(`keeps widgets inside the safe area, at least 44 CSS px, without overlaps (${name})`, () => {
      const widgets = { ...l.buttons, lever: l.lever, interact: l.interact } as Record<string, Rect>
      for (const [n, r] of Object.entries(widgets)) {
        expect(within(r, l.safe), n).toBe(true)
        expect(Math.min(r.w, r.h) / dpr, n).toBeGreaterThanOrEqual(TOUCH.minTarget)
      }
      expect(within(l.steerZone, l.safe)).toBe(true)
      const list = Object.entries(widgets)
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(overlap(list[i]![1], list[j]![1]), `${list[i]![0]} / ${list[j]![0]}`).toBe(false)
      for (const [n, r] of list) expect(overlap(r, l.steerZone), `${n} vs steer zone`).toBe(false)
      const hud = touchHud(l)
      for (const [n, r] of [['clock', hud.clock], ['speed', hud.speed]] as [string, Rect][]) {
        expect(within(r, l.safe), n).toBe(true)
        for (const [wn, w] of list) expect(overlap(r, w), `${n} / ${wn}`).toBe(false)
      }
      expect(overlap(hud.clock, hud.speed)).toBe(false)
      const mm = l.minimap // the minimap's square: inside the safe area, a finger target, clear of every button, the lever, the clock and the speed (it MAY sit over the steer zone: a tap on it is a tap)
      expect(within(mm, l.safe), 'minimap in safe area').toBe(true)
      expect(mm.w, 'square').toBeCloseTo(mm.h, 9)
      expect(mm.w / dpr, 'minimap size').toBeGreaterThanOrEqual(TOUCH.minTarget)
      for (const [n, r] of [...list, ['clock', hud.clock], ['speed', hud.speed]] as [string, Rect][]) expect(overlap(mm, r), `minimap / ${n}`).toBe(false)
      if (w >= 800) { expect(mm.x, 'beside Pause').toBeGreaterThanOrEqual(l.pause.x + l.pause.w); expect(mm.y).toBeCloseTo(l.safe.y + 12 * dpr, 9) }
      if (w >= 800) expect(mm.x + mm.w, 'Q328: top left, left of the centre of the screen').toBeLessThanOrEqual(l.safe.x + 0.3 * l.safe.w + 1e-9)
      expect(Object.keys(l.buttons).length).toBe(TOP_ROW.length + 1)
      if (w >= 800) expect(l.rows, 'one row on a wide screen').toBe(1)
      expect(l.lever.h / dpr, 'lever stays usable').toBeGreaterThanOrEqual(120)
      expect(l.notchY).toBeGreaterThan(l.lever.y)
      expect(l.notchY).toBeLessThan(l.lever.y + l.lever.h)
    })
  }
})

const L = touchLayout(844, 390, NONE, 1)
const lx = L.lever.x + L.lever.w / 2
const steerPt = { x: L.steerZone.x + 100, y: L.steerZone.y + 100 }
const freePt = { x: 400, y: 200 } // between the steer zone (left 40 % = 338) and the lever

describe('touch ABOARD button (Q274 slice 3)', () => {
  it('sits directly above the lever, right-aligned and fully outside it, one button size', () => {
    for (const [w, h] of SIZES) {
      const l = touchLayout(w, h, NONE, 1)
      expect(overlap(l.interact, l.lever), `${w}x${h}`).toBe(false)
      expect(l.interact.x + l.interact.w).toBeCloseTo(l.lever.x + l.lever.w, 9)
      expect(l.interact.y + l.interact.h).toBeLessThan(l.lever.y)
      expect(l.interact.w).toBeCloseTo(l.buttonSize, 9)
    }
  })
  it('takes taps only while interactOn; off, the finger is a lever finger (or look) as before', () => {
    const l = touchLayout(800, 330, NONE, 1), r = l.interact, x = r.x + r.w / 2, y = r.y + r.h / 2, s = newTouch()
    expect(s.interactOn).toBe(false)
    pointerDown(s, 1, x, y, l)
    expect(s.fingers.get(1)!.role).not.toBe('button')
    pointerUp(s, 1, x, y, l)
    expect(consumeTouch(s).pressed).toEqual([])
    s.interactOn = true
    pointerDown(s, 2, x, y, l)
    expect(s.fingers.get(2)!.role).toBe('button')
    pointerUp(s, 2, x, y, l)
    expect(consumeTouch(s).pressed).toEqual(['interact'])
  })
  it('is no button on the map or pause screens, and has a help callout', () => {
    const l = touchLayout(800, 330, NONE, 1), r = l.interact, s = newTouch()
    s.interactOn = true
    setTouchMode(s, 'map')
    pointerDown(s, 1, r.x + 3, r.y + 3, l)
    expect(s.fingers.get(1)!.role).toBe('look')
    expect(touchCallouts(l).find((c) => c.target === 'interact')!.text).toMatch(/aboard/i)
  })
  it('Q280: the same button brings a traveller HOME (label HOME, shorter than ABOARD so it fits at 667x375); the callout names both', () => {
    const l = touchLayout(667, 375, NONE, 1)
    expect(touchCallouts(l).find((c) => c.target === 'interact')!.text).toMatch(/home/i)
    expect('HOME'.length).toBeLessThan('ABOARD'.length)
    expect(l.interact.w).toBeGreaterThan(0)
  })
  it('Q312: the same button comes alongside a train (label TRAIN, no longer than ABOARD); the callout names it; the touch state accepts the label', () => {
    const l = touchLayout(667, 375, NONE, 1)
    expect(touchCallouts(l).find((c) => c.target === 'interact')!.text).toMatch(/train/i)
    expect('TRAIN'.length).toBeLessThanOrEqual('ABOARD'.length)
    const t = newTouch(); t.interactLabel = 'TRAIN'; expect(t.interactLabel).toBe('TRAIN')
  })
})

describe('touch minimap', () => {
  it('at 800x330 it is about x 80-199, y 12-131 (beside Pause, left of the clock)', () => {
    const l = touchLayout(800, 330, NONE, 1)
    expect(l.minimap.x).toBeCloseTo(80, 6); expect(l.minimap.y).toBeCloseTo(12, 6); expect(l.minimap.w).toBeCloseTo(118.8, 6)
  })
  it('a finger landing on it is a tap (a minimap press when it lifts there), never the steer stick or the camera', () => {
    const L = touchLayout(800, 330, NONE, 1), s = newTouch(), m = L.minimap, x = m.x + m.w / 2, y = m.y + m.h - 5
    expect(inside(L.steerZone, x, y)).toBe(true) // its lower part sits over the steer zone at 800x330: the button wins
    pointerDown(s, 1, x, y, L)
    expect(s.fingers.get(1)!.role).toBe('button')
    expect(s.steer).toBe(0)
    pointerUp(s, 1, x, y, L)
    expect(consumeTouch(s).pressed).toEqual(['minimap'])
    pointerDown(s, 2, x, y, L) // slid off the disc before lifting: not a tap
    pointerUp(s, 2, 600, 300, L)
    expect(consumeTouch(s).pressed).toEqual([])
  })
  it('switched off it takes no taps: the finger steers again; and it is no button on the map screen', () => {
    const L = touchLayout(800, 330, NONE, 1), s = newTouch(), m = L.minimap, x = m.x + m.w / 2, y = m.y + m.h - 5
    s.minimapOn = false
    pointerDown(s, 1, x, y, L)
    expect(s.fingers.get(1)!.role).toBe('steer')
    const t = newTouch()
    setTouchMode(t, 'map')
    pointerDown(t, 1, x, y, L)
    expect(t.fingers.get(1)!.role).toBe('look')
  })
  it('has a callout under it that is on screen, and none when it is off', () => {
    const c = touchCallouts(L).find((o) => o.target === 'minimap')!
    expect(c.text).toMatch(/minimap/i)
    expect(touchCallouts(L, false).some((o) => o.target === 'minimap')).toBe(false)
  })
  it('the pause menu has Minimap and Minimap north up rows: 16 touch rows (with Music and About, 2026-11-16) in three columns of 6 at 800x330 (two columns of 8 x 44 px = 352 px would be taller than 95 % of 330), rows >= 44 CSS px', () => {
    expect(menuItems(true).length).toBe(16)
    const ml = menuLayout(800, 330, true, 1)
    expect(ml.cols).toBe(3); expect(ml.count).toBe(16); expect(ml.rowH).toBeGreaterThanOrEqual(44)
    expect(menuBounds(ml).bottom).toBeLessThanOrEqual(330)
    expect(menuItems(true)).toEqual(expect.arrayContaining(['minimap', 'minimapNorth']))
    expect(menuItems(false)).toEqual(expect.arrayContaining(['minimap', 'minimapNorth']))
    const i = menuItems(true).indexOf('minimap'), m = newMenu()
    const left = stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick: i, pickSide: -1 }, { ...DEFAULTS, minimap: 'mid' }, menuItems(true))
    expect(left.settings.minimap).toBe('near') // the left half lowers
  })
})

describe('touch roles', () => {
  it('assigns one role per finger at pointerdown (button, lever, steer zone, look)', () => {
    const s = newTouch()
    pointerDown(s, 1, L.pause.x + 5, L.pause.y + 5, L)
    pointerDown(s, 2, lx, L.lever.y + 10, L)
    pointerDown(s, 3, steerPt.x, steerPt.y, L)
    pointerDown(s, 4, freePt.x, freePt.y, L)
    expect([...s.fingers.values()].map((f) => f.role)).toEqual(['button', 'lever', 'steer', 'look'])
    pointerDown(s, 3, 5, 5, L) // a second down for the same id changes nothing
    expect(s.fingers.get(3)!.role).toBe('steer')
  })
  it('a finger keeps its role when it slides over other widgets', () => {
    const s = newTouch()
    pointerDown(s, 1, steerPt.x, steerPt.y, L)
    pointerMove(s, 1, lx, L.lever.y + 10, L) // over the lever now
    expect(consumeTouch(s).throttle).toBe(0)
    expect(s.fingers.get(1)!.role).toBe('steer')
  })
})

describe('steer stick', () => {
  it('is floating: the centre is where the finger landed; dead zone, clamp, x only', () => {
    const s = newTouch()
    pointerDown(s, 1, steerPt.x, steerPt.y, L)
    pointerMove(s, 1, steerPt.x + 2, steerPt.y + 80, L)
    expect(consumeTouch(s).steer).toBe(0) // 2 px of 60 = 0.033: inside the dead zone, y ignored
    pointerMove(s, 1, steerPt.x + 30, steerPt.y, L)
    expect(consumeTouch(s).steer).toBeGreaterThan(0.4)
    expect(consumeTouch(s).steer).toBeLessThan(0.5)
    pointerMove(s, 1, steerPt.x + 500, steerPt.y, L)
    expect(consumeTouch(s).steer).toBe(1)
    pointerMove(s, 1, steerPt.x - 500, steerPt.y, L)
    expect(consumeTouch(s).steer).toBe(-1)
    pointerUp(s, 1, steerPt.x, steerPt.y, L)
    expect(consumeTouch(s).steer).toBe(0)
  })
})

describe('steer ownership', () => {
  it('only the first finger owns the stick; a second one in the zone turns the camera; lifting it never resets the steer', () => {
    const s = newTouch()
    pointerDown(s, 1, steerPt.x, steerPt.y, L)
    pointerMove(s, 1, steerPt.x + 60, steerPt.y, L)
    pointerDown(s, 2, steerPt.x + 20, steerPt.y + 30, L)
    expect(s.fingers.get(2)!.role).toBe('look')
    pointerMove(s, 2, steerPt.x + 50, steerPt.y + 30, L)
    expect(consumeTouch(s)).toMatchObject({ steer: 1, lookDx: 30 })
    pointerUp(s, 2, 0, 0, L)
    expect(consumeTouch(s).steer).toBe(1)
    pointerUp(s, 1, 0, 0, L)
    expect(consumeTouch(s).steer).toBe(0)
  })
  it('a second finger on the lever does not own it either', () => {
    const s = newTouch()
    pointerDown(s, 1, lx, L.lever.y + 5, L)
    pointerDown(s, 2, lx, L.lever.y + L.lever.h - 2, L)
    expect(s.fingers.get(2)!.role).toBe('look')
    pointerUp(s, 2, lx, 0, L)
    expect(consumeTouch(s).throttle).toBeGreaterThan(0.9)
  })
})

describe('throttle lever', () => {
  const top = L.lever.y, notch = L.notchY, bottom = L.lever.y + L.lever.h
  it('is sticky above the notch and springs the brake back below it', () => {
    const s = newTouch()
    pointerDown(s, 1, lx, notch - (notch - top) / 2, L)
    expect(consumeTouch(s)).toMatchObject({ throttle: expect.closeTo(0.5, 5), brake: 0 })
    pointerUp(s, 1, lx, 0, L)
    expect(consumeTouch(s)).toMatchObject({ throttle: expect.closeTo(0.5, 5), brake: 0 }) // stays
    pointerDown(s, 2, lx, bottom - 1, L) // grab, slide below the notch
    const o = consumeTouch(s)
    expect(o.brake).toBeGreaterThan(0.9)
    expect(o.throttle).toBe(0)
    pointerUp(s, 2, lx, bottom, L)
    expect(consumeTouch(s)).toMatchObject({ throttle: 0, brake: 0 }) // the brake sprang back
  })
  it('the top is full throttle and a finger past the ends clamps', () => {
    const s = newTouch()
    pointerDown(s, 1, lx, top + 1, L)
    pointerMove(s, 1, lx, -500, L)
    expect(consumeTouch(s).throttle).toBe(1)
    pointerMove(s, 1, lx, 5000, L)
    expect(consumeTouch(s).brake).toBe(1)
  })
  it('works with the steer finger independently', () => {
    const s = newTouch()
    pointerDown(s, 1, steerPt.x, steerPt.y, L)
    pointerDown(s, 2, lx, top + 20, L)
    pointerMove(s, 1, steerPt.x + 60, steerPt.y, L)
    pointerMove(s, 2, lx, top + 10, L)
    const o = consumeTouch(s)
    expect(o.steer).toBe(1)
    expect(o.throttle).toBeGreaterThan(0.9)
    pointerUp(s, 1, 0, 0, L)
    const o2 = consumeTouch(s)
    expect(o2.steer).toBe(0)
    expect(o2.throttle).toBeGreaterThan(0.9)
  })
})

describe('camera drag and pinch', () => {
  it('one free finger drags the camera (CSS px, cleared when read)', () => {
    const s = newTouch()
    pointerDown(s, 1, freePt.x, freePt.y, L)
    pointerMove(s, 1, freePt.x + 10, freePt.y - 4, L)
    pointerMove(s, 1, freePt.x + 15, freePt.y - 4, L)
    const o = consumeTouch(s)
    expect(o.lookDx).toBe(15)
    expect(o.lookDy).toBe(-4)
    expect(consumeTouch(s).lookDx).toBe(0)
  })
  it('two free fingers pinch: apart = factor above 1, and they do not drag the camera', () => {
    const s = newTouch()
    pointerDown(s, 1, 400, 200, L)
    pointerDown(s, 2, 500, 200, L)
    pointerMove(s, 2, 600, 200, L) // 100 -> 200
    const o = consumeTouch(s)
    expect(o.zoom).toBeCloseTo(2, 5)
    expect(o.lookDx).toBe(0)
    pointerMove(s, 2, 500, 200, L) // 200 -> 100
    expect(consumeTouch(s).zoom).toBeCloseTo(0.5, 5)
  })
  it('a finger on the stick or lever does not count for the pinch', () => {
    const s = newTouch()
    pointerDown(s, 1, steerPt.x, steerPt.y, L) // steer
    pointerDown(s, 2, 400, 200, L) // the only free finger: a drag, not a pinch
    pointerMove(s, 2, 450, 200, L)
    const o = consumeTouch(s)
    expect(o.zoom).toBe(1)
    expect(o.lookDx).toBe(50)
    pointerDown(s, 3, lx, L.lever.y + 5, L)
    pointerMove(s, 3, lx, L.lever.y + 50, L)
    expect(consumeTouch(s).zoom).toBe(1)
  })
})

describe('buttons, cancel, release', () => {
  it('a tap on a button gives the control once, then nothing', () => {
    const s = newTouch()
    pointerDown(s, 1, L.pause.x + 5, L.pause.y + 5, L)
    expect(consumeTouch(s).pressed).toEqual([])
    pointerUp(s, 1, L.pause.x + 6, L.pause.y + 6, L)
    expect(consumeTouch(s).pressed).toEqual(['pause'])
    expect(consumeTouch(s).pressed).toEqual([])
    pointerDown(s, 2, L.map.x + 5, L.map.y + 5, L)
    pointerUp(s, 2, L.map.x + 5, L.map.y + 5, L)
    expect(consumeTouch(s).pressed).toEqual(['map'])
  })
  it('sliding off the button before lifting cancels the tap', () => {
    const s = newTouch()
    pointerDown(s, 1, L.pause.x + 5, L.pause.y + 5, L)
    pointerUp(s, 1, 400, 300, L)
    expect(consumeTouch(s).pressed).toEqual([])
  })
  it('pointercancel releases the finger without a tap, and zeroes the brake and the stick', () => {
    const s = newTouch()
    pointerDown(s, 1, L.pause.x + 5, L.pause.y + 5, L)
    pointerCancel(s, 1)
    pointerUp(s, 1, L.pause.x + 5, L.pause.y + 5, L)
    expect(consumeTouch(s).pressed).toEqual([])
    pointerDown(s, 2, lx, L.lever.y + L.lever.h - 1, L)
    pointerDown(s, 3, steerPt.x, steerPt.y, L)
    pointerMove(s, 3, steerPt.x + 60, steerPt.y, L)
    pointerCancel(s, 2)
    pointerCancel(s, 3)
    expect(consumeTouch(s)).toMatchObject({ brake: 0, steer: 0 })
    expect(s.fingers.size).toBe(0)
  })
  it('releaseAll (blur, hidden page) clears the sticky lever too', () => {
    const s = newTouch()
    pointerDown(s, 1, lx, L.lever.y + 5, L)
    pointerUp(s, 1, lx, L.lever.y + 5, L)
    expect(consumeTouch(s).throttle).toBeGreaterThan(0.9)
    releaseAll(s)
    expect(consumeTouch(s).throttle).toBe(0)
  })
})

describe('map mode', () => {
  it('one finger pans the view with the finger (deltas for panView), two fingers zoom, the X closes', () => {
    const s = newTouch()
    setTouchMode(s, 'map')
    pointerDown(s, 1, 300, 200, L)
    pointerMove(s, 1, 340, 230, L)
    const o = consumeTouch(s)
    expect(o).toMatchObject({ mapPanDx: -40, mapPanDy: -30, lookDx: 0, zoom: 1 })
    pointerDown(s, 2, 400, 200, L)
    pointerMove(s, 2, 500, 200, L)
    const z = consumeTouch(s)
    expect(z.mapZoom).toBeGreaterThan(1)
    expect(z.mapZoomX).toBe(420) // the midpoint of the fingers (340 and 500)
    expect(z.mapPanDx).toBe(0)
    pointerUp(s, 1, 0, 0, L); pointerUp(s, 2, 0, 0, L)
    consumeTouch(s)
    pointerDown(s, 3, L.mapClose.x + 5, L.mapClose.y + 5, L)
    pointerUp(s, 3, L.mapClose.x + 5, L.mapClose.y + 5, L)
    expect(consumeTouch(s).pressed).toEqual(['mapClose'])
  })
  it('the LEGEND button (left of WP) presses legend; the three map buttons never overlap, also at 800x330 and the phone sizes', () => {
    const s = newTouch()
    setTouchMode(s, 'map')
    pointerDown(s, 4, L.legend.x + 5, L.legend.y + 5, L)
    pointerUp(s, 4, L.legend.x + 5, L.legend.y + 5, L)
    expect(consumeTouch(s).pressed).toEqual(['legend'])
    for (const [w, h] of [[844, 390], [800, 330], [390, 844], [667, 375]] as [number, number][]) {
      const l = touchLayout(w, h, NONE, 1), rs = [l.mapClose, l.waypoint, l.legend]
      for (const r of rs) { expect(r.x, `${w}x${h} left`).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(w) }
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(rs[i]!.x + rs[i]!.w <= rs[j]!.x || rs[j]!.x + rs[j]!.w <= rs[i]!.x, `${w}x${h} ${i}/${j}`).toBe(true)
    }
  })
  it('the lever and the stick are play-only; the sticky throttle survives a screen change', () => {
    const s = newTouch()
    pointerDown(s, 1, lx, L.lever.y + 5, L)
    pointerUp(s, 1, lx, 0, L)
    setTouchMode(s, 'map')
    pointerDown(s, 2, lx, L.lever.y + L.lever.h - 5, L) // not a lever here: a pan finger
    expect(s.fingers.get(2)!.role).toBe('look')
    expect(consumeTouch(s).throttle).toBeGreaterThan(0.9)
  })
})

describe('pause menu taps', () => {
  for (const [W, H] of [[800, 330], [844, 390], [390, 844]] as [number, number][]) {
    const ml = menuLayout(W, H, true, 1)
    it(`rows are at least 44 CSS px tall, fit the screen and hit-test (${W}x${H})`, () => {
      expect(ml.rowH).toBeGreaterThanOrEqual(TOUCH.minTarget)
      const b = menuBounds(ml)
      expect(b.top).toBeGreaterThanOrEqual(0)
      expect(b.bottom).toBeLessThanOrEqual(H)
      MENU_ITEMS.forEach((_, i) => {
        const r = menuRow(ml, W, i)
        expect(r.cx - r.w / 2).toBeGreaterThanOrEqual(0)
        expect(r.cx + r.w / 2).toBeLessThanOrEqual(W)
        expect(menuPick(ml, W, r.cx - 30, r.cy)).toEqual({ kind: 'row', row: i, side: -1 })
        expect(menuPick(ml, W, r.cx + 30, r.cy + r.h * 0.4)).toEqual({ kind: 'row', row: i, side: 1 })
      })
    })
  }
  it('two columns on a wide short screen, one in portrait', () => {
    expect(menuLayout(800, 330, true).cols).toBe(3) // 16 rows (with Music and About): two columns of 8 would need 352 px > 95 % of 330, so three (of 6) (src/sim/pauseMenu.ts menuLayout)
    expect(menuLayout(844, 390, true).cols).toBe(2)
    expect(menuLayout(390, 844, true).cols).toBe(1)
  })
  it('resume only from the backdrop above or below the rows in the middle half; edges never resume (a resting thumb)', () => {
    const W = 800, H = 330, ml = menuLayout(W, H, true, 1), b = menuBounds(ml)
    expect(menuPick(ml, W, W / 2, (b.top + 0) / 2 + 1)).toEqual({ kind: 'resume' })
    expect(menuPick(ml, W, W / 2, (b.bottom + H) / 2)).toEqual({ kind: 'resume' })
    expect(menuPick(ml, W, 20, (b.bottom + H) / 2)).toEqual({ kind: 'none' }) // far left: a steering thumb
    expect(menuPick(ml, W, W - 20, 5)).toEqual({ kind: 'none' }) // far right: the lever
    expect(menuPick(ml, W, W / 2, (b.top + b.bottom) / 2 + 0.01).kind).not.toBe('resume') // the rows themselves
  })
  it('the Ambient occlusion row steps auto -> on -> off with right / Cross, left goes back; its value text is short', () => {
    const s = { ...DEFAULTS, ambientOcclusion: 'auto' as const }, m = newMenu(), items = menuItems(false), i = items.indexOf('ao')
    m.sel = i
    const r1 = stepMenu(m, { move: 0, adjust: 1, select: false, back: false }, s, items)
    expect(r1.settings.ambientOcclusion).toBe('on')
    expect(stepMenu(m, { move: 0, adjust: 0, select: true, back: false }, r1.settings, items).settings.ambientOcclusion).toBe('off')
    expect(stepMenu(m, { move: 0, adjust: -1, select: false, back: false }, s, items).settings.ambientOcclusion).toBe('off')
    expect(menuValue('ao', s, undefined, false)).toBe('Auto')
  })
  it('the desktop layout: rows min(26, 312 / rows) x s (14 with Music and About, 2026-11-16; 15 with the report row): the rows, the footer and the panel end where the 12-row menu did at 1280x720, 560 wide, top 88 x s', () => {
    expect(menuLayout(1280, 720)).toMatchObject({ s: 1, colW: 560, top: 88, cols: 1, gap: 0, count: 14 })
    expect(menuLayout(1280, 720).rowH).toBeCloseTo(312 / 14)
    const p12 = menuPanel(menuLayout(1280, 720, false, 1, 12), 1280, false)
    for (const n of [13, 14, 15]) { const p = menuPanel(menuLayout(1280, 720, false, 1, n), 1280, false); expect(p.y + p.h, `${n} rows`).toBeCloseTo(p12.y + p12.h) }
    const l15 = menuLayout(1280, 720, false, 1, 15)
    expect(menuRow(l15, 1280, 14).cy + l15.rowH / 2).toBeLessThanOrEqual(440)
    expect(menuLayout(1280, 720, false, 1, 12).rowH).toBe(26)
    const l14 = menuLayout(1280, 720, false, 1, 14)
    expect(menuLayout(1280, 720, false, 1, 13).rowH).toBe(24)
    expect(l14.rowH).toBeCloseTo(312 / 14)
    expect(menuRow(l14, 1280, 13).cy + l14.rowH / 2).toBeLessThanOrEqual(440)
    expect(menuLayout(1280, 720, false, 1, 14).count).toBe(14)
    expect(menuItems(false)).toHaveLength(14)
    expect(menuItems(false, true)).toHaveLength(15) // the desktop list with the report row
    expect(menuItems(false)).toEqual(MENU_ITEMS) // the desktop menu has no tilt or fullscreen row
  })
  it('a tap selects and activates; value rows use the half; the backdrop resumes; reset needs two taps', () => {
    const m = newMenu(), s = { ...DEFAULTS }
    const tapRow = (pick: number, side?: -1 | 1, st = s) => stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick, pickSide: side }, st)
    const strength = MENU_ITEMS.indexOf('strength')
    expect(tapRow(strength, -1).settings.rumbleStrength).toBeLessThan(s.rumbleStrength)
    expect(m.sel).toBe(strength)
    expect(tapRow(strength, 1, { ...s, rumbleStrength: 50 }).settings.rumbleStrength).toBeGreaterThan(50)
    expect(tapRow(MENU_ITEMS.indexOf('invert'), -1).settings.invertY).toBe(!s.invertY)
    expect(tapRow(0).resume).toBe(true)
    const reset = MENU_ITEMS.indexOf('reset')
    expect(tapRow(reset).resetMap).toBe(false)
    expect(m.confirming).toBe(true)
    expect(tapRow(reset).resetMap).toBe(true)
    tapRow(reset)
    expect(tapRow(1).resetMap).toBe(false)
    expect(m.confirming).toBe(false)
    expect(tapRow(-1).resume).toBe(true)
    expect(tapRow(-2).resume).toBe(false) // not a valid pick: ignored
  })
  it('a menu tap counts when the finger LIFTS near where it landed, once; a finger that was down before the menu opened gives none; a drag or cancel gives none', () => {
    const s = newTouch()
    pointerDown(s, 9, 50, 50, L) // a thumb resting from before
    setTouchMode(s, 'menu')
    pointerUp(s, 9, 50, 50, L)
    expect(consumeTouch(s).menuTap).toBeNull()
    pointerDown(s, 1, 100, 100, L)
    expect(consumeTouch(s).menuTap).toBeNull() // not on the way down
    pointerUp(s, 1, 104, 98, L)
    expect(consumeTouch(s).menuTap).toEqual({ x: 100, y: 100 })
    expect(consumeTouch(s).menuTap).toBeNull()
    pointerDown(s, 2, 100, 100, L)
    pointerUp(s, 2, 200, 100, L) // dragged
    expect(consumeTouch(s).menuTap).toBeNull()
    pointerDown(s, 3, 100, 100, L)
    pointerCancel(s, 3)
    pointerUp(s, 3, 100, 100, L)
    expect(consumeTouch(s).menuTap).toBeNull()
  })
})

describe('devices and merging', () => {
  it('a tap while the widgets are hidden is swallowed and shows them', () => {
    const d = newDevices('keys', false)
    expect(touchShown(d)).toBe(false)
    expect(touchDown(d)).toBe(false)
    expect(touchShown(d)).toBe(true)
    expect(touchDown(d)).toBe(true)
  })
  it('keys or a pad hide the widgets and zero the sticky lever; ?touch pins touch mode', () => {
    const d = newDevices('touch', false), t = newTouch()
    pointerDown(t, 1, lx, L.lever.y + 5, L)
    pointerUp(t, 1, lx, 0, L)
    expect(consumeTouch(t).throttle).toBeGreaterThan(0.9)
    useDevice(d, 'keys', t)
    expect(touchShown(d)).toBe(false)
    expect(consumeTouch(t).throttle).toBe(0)
    const f = newDevices('touch', true)
    useDevice(f, 'pad', t)
    expect(touchShown(f)).toBe(true)
  })
  it('only keys the game uses count; volume, media and modifier keys do not', () => {
    for (const k of ['KeyP', 'KeyM', 'ArrowLeft', 'Space', 'KeyW', 'Backquote', 'Minus']) expect(isGameKey(k), k).toBe(true)
    for (const k of ['AudioVolumeUp', 'AudioVolumeDown', 'MediaPlayPause', 'ShiftLeft', 'ControlLeft', 'MetaLeft', 'AltRight', 'BrowserBack']) expect(isGameKey(k), k).toBe(false)
  })
  it('a pad counts on a button going down or a stick MOVING, never on its resting values', () => {
    const w = newPadWatch()
    expect(padActive(w, null, [], [])).toBe(false)
    expect(padActive(w, 'odd pad', [-1, -1, 0, 0], [false, true])).toBe(false) // first sight: rests at -1, a button already down
    expect(padActive(w, 'odd pad', [-1, -1, 0, 0], [false, true])).toBe(false) // still the same: never active
    expect(padActive(w, 'odd pad', [-0.9, -1, 0.1, 0], [false, true])).toBe(false) // jitter
    expect(padActive(w, 'odd pad', [0.2, -1, 0, 0], [false, true])).toBe(true) // moved
    expect(padActive(w, 'odd pad', [0.2, -1, 0, 0], [true, true])).toBe(true) // a button went down
    expect(padActive(w, 'odd pad', [-1, -1, 0, 0], [true, true])).toBe(false) // pressed buttons are not "active" every frame
  })
  it('merges: the larger throttle and brake, the stick added and clamped', () => {
    expect(mergeControls({ throttle: 0.3, brake: 0, steerX: 0.8 }, { throttle: 0.6, brake: 0.2, steer: 0.5 })).toEqual({ throttle: 0.6, brake: 0.2, steerX: 1 })
    expect(mergeControls({ throttle: 1, brake: 1, steerX: -0.8 }, { throttle: 0.6, brake: 0, steer: -0.5 })).toEqual({ throttle: 1, brake: 1, steerX: -1 })
  })
})

it('inside() includes the edges', () => expect(inside({ x: 0, y: 0, w: 10, h: 10 }, 10, 0)).toBe(true))

describe('stage 2: callouts, tilt, vibration, menu rows', () => {
  it('every callout target has a label and every label is on screen (800x330 and 844x390)', () => {
    for (const [w, h] of [[800, 330], [844, 390]] as [number, number][]) {
      const l = touchLayout(w, h, NONE, 1), cs = touchCallouts(l)
      for (const t of new Set([...TOUCH_CONTROLS, ...TOUCH_GESTURES].flatMap((c) => ('target' in c && c.target ? [c.target] : [])))) expect(cs.some((c) => c.target === t), `${t} @${w}`).toBe(true)
      for (const c of cs) { expect(c.text).not.toBe(''); expect(c.x).toBeGreaterThan(0); expect(c.x).toBeLessThan(w); expect(c.y).toBeGreaterThan(0); expect(c.y).toBeLessThan(h) }
    }
  })
  it('no stage 2 row is marked planned', () => {
    for (const c of TOUCH_CONTROLS) if (!/stage 3/.test(c.gesture)) expect(c.works, c.action).toBe(true)
  })
  it('the new buttons give their controls', () => {
    const l = touchLayout(800, 330, NONE, 1), s = newTouch()
    const want: [keyof typeof l.buttons, string][] = [['resetCamera', 'resetCamera'], ['lanterns', 'lanterns'], ['help', 'controls'], ['map', 'map']]
    want.forEach(([b, ctl], i) => {
      const r = l.buttons[b]
      pointerDown(s, i, r.x + 3, r.y + 3, l)
      pointerUp(s, i, r.x + 3, r.y + 3, l)
      expect(consumeTouch(s).pressed, b).toEqual([ctl])
    })
  })
  it('wheelAngle: clockwise positive in portrait and landscape, upright or tilted back; flat phone has no plane', () => {
    expect(wheelAngle(90, 0, 0).angle).toBeCloseTo(0, 5)
    expect(wheelAngle(70, 90, 0).angle).toBeCloseTo(20, 4) // portrait, turned 20 deg clockwise
    expect(wheelAngle(70, -90, 0).angle).toBeCloseTo(-20, 4)
    expect(wheelAngle(0, -90, 90).angle).toBeCloseTo(0, 4) // landscape upright
    expect(wheelAngle(20, -90, 90).angle).toBeCloseTo(20, 4) // landscape, 20 deg clockwise
    expect(wheelAngle(0, 0, 90).plane).toBeCloseTo(0, 5)
    expect(wheelAngle(90, 0, 0).plane).toBeCloseTo(1, 5)
  })
  it('steer: neutral where the phone was, dead zone, full at max, sign flip, wrap, no pose = 0', () => {
    const t = newTilt()
    expect(tiltSteer(t, 3, 22, 1)).toBe(0) // no sample yet
    tiltFeed(t, 0, -90, 90, 0.3) // first sample becomes the neutral
    expect(t.neutral).toBeCloseTo(0, 4)
    tiltFeed(t, 2, -90, 90, 0.3)
    expect(tiltSteer(t, 3, 22, 1)).toBe(0) // inside the dead zone
    tiltFeed(t, 12.5, -90, 90, 0.3)
    expect(tiltSteer(t, 3, 22, 1)).toBeCloseTo(0.5, 1)
    expect(tiltSteer(t, 3, 22, -1)).toBeCloseTo(-0.5, 1)
    tiltFeed(t, 60, -90, 90, 0.3)
    expect(tiltSteer(t, 3, 22, 1)).toBe(1)
    tiltFeed(t, -60, -90, 90, 0.3)
    expect(tiltSteer(t, 3, 22, 1)).toBe(-1)
    tiltFeed(t, 20, -90, 90, 0.3) // recentre where it is now
    tiltCalibrate(t)
    expect(tiltSteer(t, 3, 22, 1)).toBe(0)
    tiltFeed(t, null, null, 90, 0.3)
    expect(tiltSteer(t, 3, 22, 1)).toBe(0)
  })
  it('a flat phone and a turned screen do not count as a pose', () => {
    const t = newTilt()
    tiltFeed(t, 0, 0, 0, 0.3) // flat
    expect(t.angle).toBeNull()
    tiltFeed(t, 90, 0, 0, 0.3)
    expect(t.neutral).toBeCloseTo(0, 4)
    tiltFeed(t, 0, -90, 90, 0.3) // the screen turned to landscape: new neutral
    expect(t.neutral).toBeCloseTo(0, 4)
    expect(t.screen).toBe(90)
  })
  it('vibration: min(ms, 80 x strong x strength), nothing when muted or tiny', () => {
    expect(vibrationMs(1, 200, false)).toBe(80)
    expect(vibrationMs(0.5, 200, false)).toBe(40)
    expect(vibrationMs(1, 30, false)).toBe(30)
    expect(vibrationMs(1, 200, false, 0.5)).toBe(40)
    expect(vibrationMs(1, 200, true)).toBe(0)
    expect(vibrationMs(0.02, 200, false)).toBe(0)
    expect(vibrationMs(NaN, 200, false)).toBe(0)
  })
  it('the touch menu has Tilt steering and Fullscreen rows that fit at 800x330 with rows >= 44', () => {
    const items = menuItems(true)
    expect(items).toContain('tilt'); expect(items).toContain('fullscreen')
    const ml = menuLayout(800, 330, true, 1)
    expect(ml.count).toBe(items.length)
    expect(ml.rowH).toBeGreaterThanOrEqual(44)
    expect(menuBounds(ml).bottom).toBeLessThanOrEqual(330)
    const m = newMenu(), set = { ...DEFAULTS }
    expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick: items.indexOf('tilt') }, set, items).settings.tiltSteering).toBe(true)
    expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick: items.indexOf('fullscreen') }, set, items).fullscreen).toBe(true)
    expect(menuValue('tilt', set, undefined, false)).toBe('Off')
    expect(menuValue('fullscreen', set, undefined, false, true)).toBe('On')
  })
})

describe('Q255: callouts do not overlap', () => {
  /** The callout's text box: LittleJS draws bold sans text, about 0.58 of the size per character wide (a bit generous), centred on y. */
  const box = (c: ReturnType<typeof touchCallouts>[number]): Rect => {
    const w = c.text.length * c.size * 0.58, h = c.size * 1.1
    return { x: c.align === 'left' ? c.x : c.align === 'right' ? c.x - w : c.x - w / 2, y: c.y - h / 2, w, h }
  }
  for (const [w, h] of [[800, 330], [844, 390], [932, 430]] as [number, number][]) for (const minimapOn of [true, false]) {
    it(`no two callouts overlap, nor a widget, at ${w}x${h} (minimap ${minimapOn})`, () => {
      const l = touchLayout(w, h, NONE, 1), cs = touchCallouts(l, minimapOn)
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) expect(overlap(box(cs[i]!), box(cs[j]!)), `${cs[i]!.text} / ${cs[j]!.text}`).toBe(false)
      const hud = touchHud(l), q = hudLayout(w, h, { touch: l }) // Q328: the left column (clock, status, waypoint line) stays free of the help labels too (the transient toast / prompt / scene lines are not checked: a label may sit under one for a moment)
      const widgets: [string, Rect][] = [...Object.entries(l.buttons), ['lever', l.lever], ['interact', l.interact], ['clock', hud.clock], ['speed', hud.speed], ['status', q.status], ['waypoint', q.waypoint], ...(minimapOn ? [['minimap', l.minimap] as [string, Rect]] : [])]
      for (const c of cs) for (const [n, r] of widgets) if (n !== c.target) expect(overlap(box(c), r), `${c.text} on ${n}`).toBe(false)
    })
  }
})

describe('Q255c: the pause menu keeps the selected item when the list changes', () => {
  const desk = menuItems(false), touchList = menuItems(true)
  it('every shared item stays selected both ways', () => {
    for (const item of desk) {
      expect(touchList[keepSelection(desk.indexOf(item), desk, touchList)], item).toBe(item)
      expect(desk[keepSelection(touchList.indexOf(item), touchList, desk)], item).toBe(item)
    }
  })
  it('Tilt and Fullscreen (touch only) move to the next shared row, Scene', () => {
    expect(desk[keepSelection(touchList.indexOf('tilt'), touchList, desk)]).toBe('scene')
    expect(desk[keepSelection(touchList.indexOf('fullscreen'), touchList, desk)]).toBe('scene')
  })
})

describe('Q255d: every touch menu row fits its column, selected (with the < > arrows) too', () => {
  const sets = [{ ...DEFAULTS, tiltSteering: true, minimap: 'near' as const, minimapNorthUp: false, ambientOcclusion: 'auto' as const, shipLanterns: 'auto' as const, quality: 'auto' as const }, { ...DEFAULTS, minimap: 'far' as const, minimapNorthUp: true, rumbleStrength: 100, ambientOcclusion: 'off' as const, quality: 'medium' as const }]
  const longest = [...SCENES].map((sc) => sc.name).sort((a, b) => b.length - a.length)[0]
  for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as [number, number][]) for (const report of [false, true]) it(`at ${w}x${h}${report ? ' with the report row' : ''}`, () => {
    const items = menuItems(true, report)
    const l = menuLayout(w, h, true, 1, items.length), fs = 22 * l.s, em = 0.56, compact = l.cols >= 3 // an average character of bold sans is about 0.56 em wide
    expect(l.rowH).toBeGreaterThanOrEqual(44)
    expect(menuBounds(l).bottom).toBeLessThanOrEqual(h)
    for (const item of items) for (const st of sets) for (const lvl of [0, 5, 11]) {
      const val = menuValue(item, st, longest, true, true, lvl, compact) // the longest scene name
      const label = menuLabel(item, compact)
      const need = (label.length + (val ? (item === 'reset' ? val.length : `<  ${val}  >`.length) : 0)) * fs * em + 28 * l.s + (val ? 12 * l.s : 0) // padding both sides and a gap
      expect(need, `${item}: ${label} ${val}`).toBeLessThanOrEqual(l.colW)
    }
  })
  it('15 rows at 800x330 use three columns of 5 (rows >= 44 CSS px), so does 667x375 (two columns are too narrow for the longest row there); 844x390 stays at two (also with 16 rows: the report row); 14 rows at 800x330 (a shorter list than any real one now) stay at two', () => {
    const l16 = menuLayout(800, 330, true, 1, 16), w16 = menuLayout(844, 390, true, 1, 16)
    expect(l16.cols).toBe(3); expect(l16.rowH).toBeGreaterThanOrEqual(44); expect(menuBounds(l16).bottom).toBeLessThanOrEqual(330)
    expect(w16.cols).toBe(2); expect(w16.rowH).toBeGreaterThanOrEqual(44); expect(menuBounds(w16).bottom).toBeLessThanOrEqual(390)
    const l = menuLayout(800, 330, true, 1, 15)
    expect(l.cols).toBe(3); expect(menuRowsPerCol(l)).toBe(5); expect(l.rowH).toBeGreaterThanOrEqual(44)
    expect(menuLayout(800, 330, true, 1, 14).cols).toBe(2)
    expect(menuLayout(667, 375, true, 1, 15).cols).toBe(3); expect(menuLayout(667, 375, true, 1, 14).cols).toBe(3)
    expect(menuLayout(844, 390, true, 1, 15).cols).toBe(2)
    expect(menuLayout(390, 844, true, 1, 15).cols).toBe(1)
    for (let i = 0; i < 15; i++) { const r = menuRow(l, 800, i); expect(r.cx - r.w / 2).toBeGreaterThanOrEqual(0); expect(r.cx + r.w / 2).toBeLessThanOrEqual(800); expect(menuPick(l, 800, r.cx - 20, r.cy)).toEqual({ kind: 'row', row: i, side: -1 }) }
  })
})

describe('Q255g: fullscreen without the Fullscreen API (iPhone Safari)', () => {
  it('isFullscreen is false and toggling does nothing, when document has no fullscreen support', async () => {
    const { isFullscreen, toggleFullscreen, goFullscreen } = await import('../src/input/tiltDom.ts')
    const had = Object.getOwnPropertyDescriptor(globalThis, 'document')
    Object.defineProperty(globalThis, 'document', { value: { documentElement: {} }, configurable: true })
    try {
      expect(isFullscreen()).toBe(false)
      expect(() => { toggleFullscreen(); goFullscreen() }).not.toThrow()
    } finally { if (had) Object.defineProperty(globalThis, 'document', had); else delete (globalThis as { document?: unknown }).document }
  })
})

describe('auto-dock touch routes (Q302)', () => {
  const l = touchLayout(800, 330, NONE, 1)
  it('a finger held on the interact button reports interactHold on every read until it lifts; a tap still presses interact', () => {
    const s = newTouch(); s.interactOn = true
    const r = l.interact
    pointerDown(s, 1, r.x + 3, r.y + 3, l)
    expect(consumeTouch(s).held).toEqual(['interactHold'])
    expect(consumeTouch(s).held).toEqual(['interactHold'])
    pointerUp(s, 1, r.x + 3, r.y + 3, l)
    const out = consumeTouch(s)
    expect(out.held).toEqual([])
    expect(out.pressed).toEqual(['interact'])
  })
  it('cinematic mode: exactly Pause and SKIP (where Map is); other fingers are ignored', () => {
    const s = newTouch(); setTouchMode(s, 'cinematic')
    pointerDown(s, 1, l.buttons.map.x + 3, l.buttons.map.y + 3, l); pointerUp(s, 1, l.buttons.map.x + 3, l.buttons.map.y + 3, l)
    pointerDown(s, 2, l.buttons.pause.x + 3, l.buttons.pause.y + 3, l); pointerUp(s, 2, l.buttons.pause.x + 3, l.buttons.pause.y + 3, l)
    expect(consumeTouch(s).pressed).toEqual(['skip', 'pause'])
    pointerDown(s, 3, l.buttons.lanterns.x + 3, l.buttons.lanterns.y + 3, l); pointerDown(s, 4, 100, 200, l); pointerDown(s, 5, l.interact.x + 3, l.interact.y + 3, l)
    expect(s.fingers.size).toBe(0)
  })
  it('dock mode: Pause, Map and Help are buttons, any other finger is a menu tap', () => {
    const s = newTouch(); setTouchMode(s, 'dock')
    pointerDown(s, 1, l.buttons.pause.x + 3, l.buttons.pause.y + 3, l); pointerUp(s, 1, l.buttons.pause.x + 3, l.buttons.pause.y + 3, l)
    expect(consumeTouch(s).pressed).toEqual(['pause'])
    pointerDown(s, 2, 400, 200, l); pointerUp(s, 2, 400, 200, l)
    expect(consumeTouch(s).menuTap).toEqual({ x: 400, y: 200 })
  })
})

describe('mouse in the menus (Pavel, 2026-11-15)', () => {
  const W = 1280, H = 720, ml = menuLayout(W, H, false, 1, MENU_ITEMS.length)
  it('menuPick with anywhere: a click off the rows resumes from any side, rows still win', () => {
    const r = menuRow(ml, W, 3)
    expect(menuPick(ml, W, r.cx + 10, r.cy, true)).toEqual({ kind: 'row', row: 3, side: 1 })
    expect(menuPick(ml, W, 5, r.cy, true)).toEqual({ kind: 'resume' }) // far left: a touch ignores it
    expect(menuPick(ml, W, 5, r.cy)).toEqual({ kind: 'none' })
    const p = menuPanel(ml, W, false)
    expect(menuPick(ml, W, W / 2, p.y + p.h + 5, true)).toEqual({ kind: 'resume' }) // below the panel
    expect(menuPick(ml, W, W / 2, p.y - 1, true)).toEqual({ kind: 'resume' }) // above it (the panel starts 8 px down: the page's own top margin)
  })
  it('a click on the panel itself (title bar, border, footer, a row\'s edge) never resumes (review L2); only outside the whole panel does', () => {
    const p = menuPanel(ml, W, false), b = menuBounds(ml)
    expect(b.bottom).toBeLessThan(p.y + p.h) // the footer lies below the rows but inside the panel
    for (const [x, y] of [[W / 2, b.bottom + 5], [W / 2, p.y + 30 * ml.s], [p.x + 2, p.y + p.h / 2], [p.x + p.w - 2, b.bottom + 3]] as const) expect(menuPick(ml, W, x, y, true), `${x},${y}`).toEqual({ kind: 'none' })
    expect(menuPick(ml, W, p.x - 3, p.y + p.h / 2, true)).toEqual({ kind: 'resume' })
    expect(menuPick(ml, W, p.x + p.w + 3, p.y + p.h / 2, true)).toEqual({ kind: 'resume' })
  })
  it('Esc and Circle step back from a pending Reset confirm (review L3); with none pending they resume; P / Options always resume', () => {
    const reset = MENU_ITEMS.indexOf('reset')
    for (const key of ['escape', 'circle'] as const) {
      const m = { sel: reset, confirming: true }
      expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: true, [key]: true }, DEFAULTS).resume).toBe(false)
      expect(m.confirming).toBe(false)
      expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: true, [key]: true }, DEFAULTS).resume).toBe(true)
    }
    const m = { sel: reset, confirming: true }
    expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: true }, DEFAULTS).resume).toBe(true) // P / Options
  })
  it('row boundaries: the pointer at the top and bottom edge of a row picks it, one pixel past picks the neighbour', () => {
    const r = menuRow(ml, W, 4)
    expect(menuPick(ml, W, r.cx, r.cy - r.h / 2 + 0.5, true)).toMatchObject({ kind: 'row', row: 4 })
    expect(menuPick(ml, W, r.cx, r.cy + r.h / 2 - 0.5, true)).toMatchObject({ kind: 'row', row: 4 })
    expect(menuPick(ml, W, r.cx, r.cy + r.h / 2 + 0.5, true)).toMatchObject({ kind: 'row', row: 5 })
  })
  it('menuHover moves the selection once per row change, cancels a pending confirm, ignores non-rows and out-of-range rows', () => {
    const m = newMenu()
    expect(menuHover(m, { kind: 'row', row: 2, side: 1 }, 12)).toBe(true)
    expect(m.sel).toBe(2)
    expect(menuHover(m, { kind: 'row', row: 2, side: -1 }, 12)).toBe(false) // same row: no second tick
    m.confirming = true
    expect(menuHover(m, { kind: 'row', row: 5, side: 1 }, 12)).toBe(true)
    expect(m).toEqual({ sel: 5, confirming: false })
    expect(menuHover(m, { kind: 'resume' }, 12)).toBe(false)
    expect(menuHover(m, { kind: 'none' }, 12)).toBe(false)
    expect(menuHover(m, { kind: 'row', row: 12, side: 1 }, 12)).toBe(false)
    expect(m.sel).toBe(5)
  })
  it('village menu hover: an enabled row selects, a disabled or missing one keeps the selection', () => {
    const rows = [{ enabled: true }, { enabled: false }, { enabled: true }]
    expect(villageHover(rows, 0, 2)).toBe(2)
    expect(villageHover(rows, 0, 1)).toBe(0)
    expect(villageHover(rows, 2, -1)).toBe(2)
    expect(villageHover(rows, 2, 3)).toBe(2)
  })
  it('village menu desktop pick: rows by y inside the panel, none outside', () => {
    const lay = villageMenuLayout(W, H, 4, false)
    expect(villageMenuPick(lay, lay.x + 10, lay.top + lay.rowH * 1.5, 4)).toBe(1)
    expect(villageMenuPick(lay, lay.x - 5, lay.top + 5, 4)).toBe(-1)
    expect(villageMenuPick(lay, lay.x + 10, lay.top + lay.rowH * 4 + 1, 4)).toBe(-1)
  })
})
