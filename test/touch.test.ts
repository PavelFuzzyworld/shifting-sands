import { describe, expect, it } from 'vitest'
import { TRACKS } from '../src/content/about.ts'
import { TOUCH, spendMenuFingers, touchHud, consumeTouch, inside, newTouch, pointerCancel, pointerDown, pointerMove, pointerUp, releaseAll, setTouchMode, touchLayout, type Insets, type Rect } from '../src/input/touch.ts'
import { DESKTOP_MENU_K, MENU_ITEMS, MENU_TABS, aboutTextRect, maxTabRows, menuTabRect, keepSelection, menuItems, menuBounds, menuHover, menuLayout, menuPanel, menuPick, menuRow, menuRowsPerCol, newMenu, stepMenu } from '../src/sim/pauseMenu.ts'
import { villageHover, villageMenuLayout, villageMenuPick } from '../src/sim/villageMenu.ts'
import { newTilt, tiltCalibrate, tiltFeed, tiltSteer, wheelAngle } from '../src/input/tilt.ts'
import { vibrationMs } from '../src/input/vibrate.ts'
import { SCENES } from '../src/sim/testScenes.ts'
import { hudLayout } from '../src/sim/hudLayout.ts'
import { glassLayout } from '../src/sim/spyglass.ts'
import { touchCallouts } from '../src/input/touchCallouts.ts'
import { fightHudRect } from '../src/ui/aim.ts'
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
      if (w >= 800) { expect(mm.x, 'top left corner (Pause is top right now)').toBeCloseTo(l.safe.x + 12 * dpr, 9); expect(mm.x + mm.w, 'clear of Pause').toBeLessThan(l.pause.x); expect(mm.y).toBeCloseTo(l.safe.y + 12 * dpr, 9) }
      if (w >= 800) expect(mm.x + mm.w, 'Q328: top left, left of the centre of the screen').toBeLessThanOrEqual(l.safe.x + 0.3 * l.safe.w + 1e-9)
      expect(Object.keys(l.buttons).length).toBe(TOP_ROW.length)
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
    expect(touchCallouts(l).find((c) => c.target === 'interact')!.text).toMatch(/interact: tap or hold/i) // (Q744: the callout is short; the button shows its own word: ABOARD / HOME / TRAIN / DOCK ...)
  })
  it('Q280: the same button brings a traveller HOME (label HOME, shorter than ABOARD so it fits at 667x375); the callout is the short \'Interact: tap or hold\' (Q744)', () => {
    const l = touchLayout(667, 375, NONE, 1)
    expect(touchCallouts(l).find((c) => c.target === 'interact')!.text).toMatch(/interact: tap or hold/i) // (Q744: the callout is short; the button shows its own word: ABOARD / HOME / TRAIN / DOCK ...)
    expect('HOME'.length).toBeLessThan('ABOARD'.length)
    expect(l.interact.w).toBeGreaterThan(0)
  })
  it('Q312: the same button comes alongside a train (label TRAIN, no longer than ABOARD); the callout is the short one (Q744); the touch state accepts the label', () => {
    const l = touchLayout(667, 375, NONE, 1)
    expect(touchCallouts(l).find((c) => c.target === 'interact')!.text).toMatch(/interact: tap or hold/i) // (Q744: the callout is short; the button shows its own word: ABOARD / HOME / TRAIN / DOCK ...)
    expect('TRAIN'.length).toBeLessThanOrEqual('ABOARD'.length)
    const t = newTouch(); t.interactLabel = 'TRAIN'; expect(t.interactLabel).toBe('TRAIN')
  })
})

describe('touch minimap', () => {
  it('at 800x330 it is about x 12-131, y 12-131 (the top left corner; Pause is top right)', () => {
    const l = touchLayout(800, 330, NONE, 1)
    expect(l.minimap.x).toBeCloseTo(12, 6); expect(l.minimap.y).toBeCloseTo(12, 6); expect(l.minimap.w).toBeCloseTo(118.8, 6)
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
  it('the pause menu has Minimap, Minimap north up and Compass strip (Q717) rows on the Display tab (Q362); its touch layout is one column of 7 rows plus the tab strip at 844x390 and 667x375 (two columns at 800x330), every height >= 44 CSS px', () => {
    const display = MENU_TABS.indexOf('display'), touchRows = menuItems(true, false, display)
    expect(touchRows).toHaveLength(7)
    for (const [w, h, cols] of [[844, 390, 1], [667, 375, 1], [800, 330, 2]] as const) {
      const ml = menuLayout(w, h, true, 1)
      expect(ml.cols, `${w}x${h}`).toBe(cols); expect(ml.count).toBe(7); expect(ml.rowH).toBeGreaterThanOrEqual(44); expect(ml.stripH).toBeGreaterThanOrEqual(44)
      expect(menuBounds(ml).bottom).toBeLessThanOrEqual(h); expect(menuBounds(ml).top).toBeGreaterThanOrEqual(0)
    }
    expect(touchRows).toEqual(expect.arrayContaining(['minimap', 'minimapNorth', 'compass']))
    expect(menuItems(false, false, display)).toEqual(expect.arrayContaining(['minimap', 'minimapNorth']))
    const i = touchRows.indexOf('minimap'), m = newMenu()
    const left = stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick: i, pickSide: -1 }, { ...DEFAULTS, minimap: 'mid' }, touchRows)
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
  for (const [W, H] of [[800, 330], [844, 390], [390, 844], [667, 375]] as [number, number][]) {
    const ml = menuLayout(W, H, true, 1)
    it(`strip and rows are at least 44 CSS px tall, fit the screen and hit-test (${W}x${H})`, () => {
      expect(ml.rowH).toBeGreaterThanOrEqual(TOUCH.minTarget)
      expect(ml.stripH).toBeGreaterThanOrEqual(TOUCH.minTarget)
      const b = menuBounds(ml)
      expect(b.top).toBeGreaterThanOrEqual(0)
      expect(b.bottom).toBeLessThanOrEqual(H)
      for (let i = 0; i < ml.count; i++) {
        const r = menuRow(ml, W, i)
        expect(r.cx - r.w / 2).toBeGreaterThanOrEqual(0)
        expect(r.cx + r.w / 2).toBeLessThanOrEqual(W)
        expect(menuPick(ml, W, r.cx - 30, r.cy, false, true)).toEqual({ kind: 'row', row: i, side: -1 })
        expect(menuPick(ml, W, r.cx + 30, r.cy + r.h * 0.4, false, true)).toEqual({ kind: 'row', row: i, side: 1 })
      }
      MENU_TABS.forEach((_, t) => { const r = menuTabRect(ml, W, t, true); expect(r.h).toBeGreaterThanOrEqual(TOUCH.minTarget); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(W); expect(menuPick(ml, W, r.x + r.w / 2, r.y + r.h / 2, false, true)).toEqual({ kind: 'tab', tab: t }) })
    })
  }
  it('one column (strip + 6 rows) while that fits 95 % of the height at 44 CSS px each, then two, then three narrower columns', () => {
    expect(menuLayout(800, 330, true).cols).toBe(2) // (7 rows since Q717's Compass strip: 8 x 44 = 352 does not fit 95 % of 330)
    expect(menuLayout(844, 390, true).cols).toBe(1)
    expect(menuLayout(390, 844, true).cols).toBe(1)
    expect(menuLayout(800, 250, true).cols).toBe(2)
    expect(menuLayout(800, 170, true).cols).toBe(3)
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
  it('the desktop layout (Q362): a tab strip where the title bar was, 36 x s rows for the longest tab (6, was 7 before Q668: the Game tab with World map (Q419) and Send report), the same panel on every tab', () => {
    const K = DESKTOP_MENU_K // (Q527: the desktop menu is drawn larger than the 1280 x 720 design)
    expect(menuLayout(1280, 720)).toMatchObject({ s: K, colW: 560 * K, top: 68 * K + 18 * K + 4 * K, rowH: 36 * K, cols: 1, gap: 0, count: 6, stripY: 38 * K, stripH: 40 * K })
    const l = menuLayout(1280, 720), p = menuPanel(l, 1280, false)
    expect(menuRow(l, 1280, 5).cy + l.rowH / 2).toBeLessThanOrEqual(p.y + p.h)
    expect(p.y + p.h).toBeLessThanOrEqual(720) // (inside the screen)
    expect(menuItems(false)).toHaveLength(25) // (Q759: + Reset settings); the flat list: every row of every tab (Q717: + Compass strip; Q574: + What's new; Q379: + Exit to main menu; Q419: + World map; Q490: + Reload page, dev only; Q561: + All sound, Music on; Q349: + Music engine)
    expect(menuItems(false, true)).toHaveLength(26) // with the report row
    expect(menuItems(false)).toEqual(MENU_ITEMS) // the desktop menu has no tilt or fullscreen row
    expect([0, 1, 2, 3, 4, 5].map((t) => menuItems(false, false, t).length)).toEqual([7, 5, 1 + Object.keys(TRACKS).length, 4, 6, 3]) // (Q735: the Music tab = All + the pieces)
    expect(menuItems(false, false, 0, false, false)).not.toContain('reload'); expect(menuItems(true, false, 0)).not.toContain('reload') // (Q490: published builds and touch have no Reload page row)
    expect([0, 1, 2, 3, 4, 5].map((t) => menuItems(true, false, t).length)).toEqual([5, 5, 1 + Object.keys(TRACKS).length, 3, 7, 3])
    expect(maxTabRows(false)).toBe(6); expect(maxTabRows(true)).toBe(7) // (Q717: the touch Display tab has 7 rows; desktop: the Display tab (a published Game tab has 5 since Q752); touch has no World map row)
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
    const ver = MENU_ITEMS.indexOf('channel')
    expect(tapRow(ver).channel).toBe(false)
    expect(m.armed).toBe('channel')
    expect(tapRow(ver).channel).toBe(true)
    tapRow(ver)
    expect(tapRow(1).channel).toBe(false)
    expect(m.armed).toBeUndefined()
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
  it('Q626: no top-row slot is reserved for a hidden button: the row is exactly the four buttons that are drawn, and the dock mode taps only those', () => {
    expect([...TOP_ROW]).toEqual(['pause', 'map', 'quests', 'help'])
    expect(Object.keys(L.buttons).sort()).toEqual(['help', 'map', 'pause', 'quests'])
    const s = newTouch()
    setTouchMode(s, 'dock')
    const want = { pause: 'pause', map: 'map', quests: 'quests', help: 'controls' } as const
    for (const id of ['pause', 'map', 'quests', 'help'] as const) { const r = L.buttons[id]; pointerDown(s, 1, r.x + r.w / 2, r.y + r.h / 2, L); pointerUp(s, 1, r.x + r.w / 2, r.y + r.h / 2, L); expect(consumeTouch(s).pressed, id).toEqual([want[id]]) }
    const h = L.buttons.help, ox = h.x - h.w / 2 - 4, oy = h.y + h.h / 2 // (where the old fifth slot was, left of '?': no button there any more)
    pointerDown(s, 1, ox, oy, L); pointerUp(s, 1, ox, oy, L); expect(consumeTouch(s).pressed).toEqual([])
    for (const [w, h] of [[800, 330], [667, 375], [844, 390]] as const) { const l = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }); expect(l.rows).toBe(1) } // (the four buttons fit one row on every phone size)
  })
  it('Q471: a dial pick spends the finger: its lift gives no menuTap (it cannot land on the logo list the pick opened) and it is no longer a hold; a later finger still taps', () => {
    const s = newTouch()
    setTouchMode(s, 'dock')
    pointerDown(s, 1, 300, 150, L)
    expect(consumeTouch(s).menuHold).toEqual({ x: 300, y: 150 })
    spendMenuFingers(s) // (the dial picked while the finger is still down)
    expect(consumeTouch(s).menuHold).toBeNull()
    pointerUp(s, 1, 300, 150, L)
    expect(consumeTouch(s).menuTap).toBeNull()
    pointerDown(s, 2, 320, 200, L); pointerUp(s, 2, 320, 200, L)
    expect(consumeTouch(s).menuTap).toEqual({ x: 320, y: 200 })
  })
  it('Q471: a finger that is DOWN in the dock menu is reported as menuHold (where it is now); lifting it clears it; the first finger counts; the tap still arrives on lift', () => {
    const s = newTouch()
    setTouchMode(s, 'dock')
    expect(consumeTouch(s).menuHold).toBeNull()
    pointerDown(s, 1, 300, 150, L)
    expect(consumeTouch(s).menuHold).toEqual({ x: 300, y: 150 })
    pointerMove(s, 1, 310, 160, L)
    expect(consumeTouch(s).menuHold).toEqual({ x: 310, y: 160 }) // (a finger sliding off a button cancels it: the game hit-tests the new place)
    pointerDown(s, 2, 320, 200, L)
    expect(consumeTouch(s).menuHold).toEqual({ x: 310, y: 160 }) // (the first finger)
    pointerUp(s, 1, 310, 160, L)
    expect(consumeTouch(s).menuHold).toEqual({ x: 320, y: 200 })
    pointerUp(s, 2, 320, 200, L)
    expect(consumeTouch(s).menuHold).toBeNull()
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
      const l = touchLayout(w, h, NONE, 1), cs = touchCallouts(l), cv = touchCallouts(l, true, undefined, false, true), cg = touchCallouts(l, true, undefined, true, false, true) // (riding a train: VIEW's callout takes AIM's place; Q677: GLASS sits left of AIM)
      for (const t of new Set([...TOUCH_CONTROLS, ...TOUCH_GESTURES].flatMap((c) => ('target' in c && c.target ? [c.target] : [])))) expect([...cs, ...cv, ...cg].some((c) => c.target === t), `${t} @${w}`).toBe(true)
      for (const c of [...cs, ...cv, ...cg]) { expect(c.text).not.toBe(''); expect(c.x).toBeGreaterThan(0); expect(c.x).toBeLessThan(w); expect(c.y).toBeGreaterThan(0); expect(c.y).toBeLessThan(h) }
    }
  })
  it('the Aim label shows only while the AIM button does (2026-11-21)', () => {
    const l = touchLayout(800, 330, NONE, 1)
    expect(touchCallouts(l, true, undefined, true).some((c) => c.target === 'aim')).toBe(true)
    expect(touchCallouts(l, true, undefined, false).some((c) => c.target === 'aim')).toBe(false)
  })
  it('no stage 2 row is marked planned', () => {
    for (const c of TOUCH_CONTROLS) if (!/stage 3/.test(c.gesture)) expect(c.works, c.action).toBe(true)
  })
  it('the new buttons give their controls', () => {
    const l = touchLayout(800, 330, NONE, 1), s = newTouch()
    const want: [keyof typeof l.buttons, string][] = [['quests', 'quests'], ['help', 'controls'], ['map', 'map']]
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
  it('the touch menu has Tilt steering (Controls tab) and Fullscreen (Display tab) rows; the desktop lists have neither; they fit at 800x330 with rows >= 44', () => {
    const controls = menuItems(true, false, 3), display = menuItems(true, false, 4)
    expect(controls).toContain('tilt'); expect(display).toContain('fullscreen')
    for (const t of [0, 1, 2, 3, 4]) { expect(menuItems(false, false, t)).not.toContain('tilt'); expect(menuItems(false, false, t)).not.toContain('fullscreen') }
    const ml = menuLayout(800, 330, true, 1)
    expect(ml.count).toBe(Math.max(...[0, 1, 3, 4, 5].map((t) => menuItems(true, true, t).length))) // (Q735: not the Music tab's piece list, which has its own layout)
    expect(ml.rowH).toBeGreaterThanOrEqual(44)
    expect(menuBounds(ml).bottom).toBeLessThanOrEqual(330)
    const m = newMenu(), set = { ...DEFAULTS }
    expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick: controls.indexOf('tilt') }, set, controls).settings.tiltSteering).toBe(true)
    expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pick: display.indexOf('fullscreen') }, set, display).fullscreen).toBe(true)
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
  for (const [w, h] of [[800, 330], [844, 390], [932, 430], [667, 375]] as [number, number][]) for (const minimapOn of [true, false]) { // (Q744: 667x375 too; 568x320: 'Two fingers: zoom' meets the speed readout there, older than Q744: Q745)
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
  it('every shared item stays selected both ways (per tab)', () => {
    for (const t of [0, 1, 2, 3]) {
      const desk = menuItems(false, false, t), touchList = menuItems(true, false, t)
      for (const item of desk.filter((i) => touchList.includes(i))) { // (Controls shown has no touch twin: there is no panel on touch)
        expect(touchList[keepSelection(desk.indexOf(item), desk, touchList)], item).toBe(item)
        expect(desk[keepSelection(touchList.indexOf(item), touchList, desk)], item).toBe(item)
      }
    }
  })
  it('Tilt and Fullscreen (touch only) move to the next shared row on the desktop list: Controls panel, or (last row) Quality', () => {
    const dc = menuItems(false, false, 3), tc = menuItems(true, false, 3), dd = menuItems(false, false, 4), td = menuItems(true, false, 4)
    expect(dc[keepSelection(tc.indexOf('tilt'), tc, dc)]).toBe('controllerView') // (tilt is the last touch row: falls to the last desktop row)
    expect(dd[keepSelection(td.indexOf('fullscreen'), td, dd)]).toBe('quality')
  })
})

describe('Q255d: every touch menu row fits its column, selected (with the < > arrows) too', () => {
  const sets = [{ ...DEFAULTS, tiltSteering: true, minimap: 'near' as const, minimapNorthUp: false, ambientOcclusion: 'auto' as const, shipLanterns: 'auto' as const, quality: 'auto' as const }, { ...DEFAULTS, minimap: 'far' as const, minimapNorthUp: true, rumbleStrength: 100, ambientOcclusion: 'off' as const, quality: 'medium' as const }]
  const longest = [...SCENES].map((sc) => sc.name).sort((a, b) => b.length - a.length)[0]
  for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as [number, number][]) for (const report of [false, true]) it(`at ${w}x${h}${report ? ' with the report row' : ''}`, () => {
    const items = menuItems(true, report)
    const l = menuLayout(w, h, true, 1), fs = 22 * l.s, em = 0.56, compact = l.cols >= 3 // an average character of bold sans is about 0.56 em wide
    expect(l.rowH).toBeGreaterThanOrEqual(44)
    expect(menuBounds(l).bottom).toBeLessThanOrEqual(h)
    for (const item of items) for (const st of sets) for (const lvl of [0, 5, 11]) {
      const val = menuValue(item, st, longest, true, true, lvl, compact) // the longest scene name
      const label = menuLabel(item, compact)
      const need = (label.length + (val ? (item === 'channel' || item === 'resetSettings' ? val.length : `<  ${val}  >`.length) : 0)) * fs * em + 28 * l.s + (val ? 12 * l.s : 0) // padding both sides and a gap
      expect(need, `${item}: ${label} ${val}`).toBeLessThanOrEqual(l.colW * (item === 'scene' ? 1.15 : 1)) // (a long scene name shrinks its text in the row: src/sim/pauseMenuRows.ts)
    }
  })
  it('one column at 844x390 and 667x375 (the longest tab, Display, has 7 rows since Q717), two at 800x330: the old three-column layout only returns on a very short screen', () => {
    for (const [w, h] of [[844, 390], [667, 375]] as const) { const l = menuLayout(w, h, true, 1); expect(l.cols, `${w}x${h}`).toBe(1); expect(menuRowsPerCol(l)).toBe(7) }
    expect(menuLayout(800, 330, true, 1).cols).toBe(2)
    const l = menuLayout(800, 170, true, 1)
    expect(l.cols).toBe(3)
    for (let i = 0; i < l.count; i++) { const r = menuRow(l, 800, i); expect(r.cx - r.w / 2).toBeGreaterThanOrEqual(0); expect(r.cx + r.w / 2).toBeLessThanOrEqual(800); expect(menuPick(l, 800, r.cx - 20, r.cy, false, true)).toEqual({ kind: 'row', row: i, side: -1 }) }
  })
})

describe('About tab text box (Q362 review)', () => {
  const ov = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  for (const [W, H, touch, cols] of [[1280, 720, false, 1], [800, 330, true, 2], [844, 390, true, 1], [740, 320, true, 2], [852, 310, true, 2], [667, 300, true, 3]] as const) it(`the text sits inside the panel, clear of the two rows, with room for the scrolled text (${W}x${H}, ${cols} column${cols > 1 ? 's' : ''})`, () => {
    const l = menuLayout(W, H, touch, 1), box = aboutTextRect(l, W), p = menuPanel(l, W, touch)
    expect(l.cols).toBe(cols)
    expect(box.x).toBeGreaterThanOrEqual(p.x); expect(box.x + box.w).toBeLessThanOrEqual(p.x + p.w + 1e-6)
    expect(box.y).toBeGreaterThanOrEqual(p.y); expect(box.y + box.h).toBeLessThanOrEqual(p.y + p.h + 1e-6); expect(box.y + box.h).toBeLessThanOrEqual(H)
    for (const i of [0, 1]) { const r = menuRow(l, W, i); expect(ov(box, { x: r.cx - r.w / 2, y: r.cy - r.h / 2, w: r.w, h: r.h }), `row ${i}`).toBe(false) }
    expect(box.h).toBeGreaterThanOrEqual((cols === 1 ? 3.9 : 1.9) * l.rowH) // (Q646: one column = the text row + 3 slots; the wide box of 2-3 columns is shorter: the text scrolls)
    expect(box.w).toBeGreaterThanOrEqual(touch ? (cols === 3 ? 200 : 300) : 500) // (Q646: the two About rows fill the first column of the 3-column phone layout, the text gets the other two)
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
    pointerDown(s, 3, l.buttons.quests.x + 3, l.buttons.quests.y + 3, l); pointerDown(s, 4, 100, 200, l); pointerDown(s, 5, l.interact.x + 3, l.interact.y + 3, l)
    expect(s.fingers.size).toBe(0)
  })
  it('cinematic mode while waiting in line (Q737: skipOn false): Pause only, the SKIP corner takes no finger', () => {
    const s = newTouch(); setTouchMode(s, 'cinematic'); s.skipOn = false
    pointerDown(s, 1, l.buttons.map.x + 3, l.buttons.map.y + 3, l); pointerUp(s, 1, l.buttons.map.x + 3, l.buttons.map.y + 3, l)
    pointerDown(s, 2, l.buttons.pause.x + 3, l.buttons.pause.y + 3, l); pointerUp(s, 2, l.buttons.pause.x + 3, l.buttons.pause.y + 3, l)
    expect(consumeTouch(s).pressed).toEqual(['pause'])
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
  const W = 1280, H = 720, ml = menuLayout(W, H, false, 1)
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
    for (const [x, y] of [[W / 2, b.bottom + 5], [W / 2, p.y + 4 * ml.s], [p.x + 2, p.y + p.h / 2], [p.x + p.w - 2, b.bottom + 3]] as const) expect(menuPick(ml, W, x, y, true), `${x},${y}`).toEqual({ kind: 'none' })
    expect(menuPick(ml, W, p.x - 3, p.y + p.h / 2, true)).toEqual({ kind: 'resume' })
    expect(menuPick(ml, W, p.x + p.w + 3, p.y + p.h / 2, true)).toEqual({ kind: 'resume' })
  })
  it('Esc and Circle step back from a pending Version confirm (review L3); with none pending they resume; P / Options always resume', () => {
    const reset = MENU_ITEMS.indexOf('channel')
    for (const key of ['escape', 'circle'] as const) {
      const m = { sel: reset, armed: 'channel', tab: 0, panel: 'auto' as const, device: 'connected' as const, aboutTop: 0 }
      expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: true, [key]: true }, DEFAULTS).resume).toBe(false)
      expect(m.armed).toBeUndefined()
      expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: true, [key]: true }, DEFAULTS).resume).toBe(true)
    }
    const m = { sel: reset, armed: 'channel', tab: 0, panel: 'auto' as const, device: 'connected' as const, aboutTop: 0 }
    expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: true }, DEFAULTS).resume).toBe(true) // P / Options
  })
  it('row boundaries: the pointer at the top and bottom edge of a row picks it, one pixel past picks the neighbour', () => {
    const r = menuRow(ml, W, 2)
    expect(menuPick(ml, W, r.cx, r.cy - r.h / 2 + 0.5, true)).toMatchObject({ kind: 'row', row: 2 })
    expect(menuPick(ml, W, r.cx, r.cy + r.h / 2 - 0.5, true)).toMatchObject({ kind: 'row', row: 2 })
    expect(menuPick(ml, W, r.cx, r.cy + r.h / 2 + 0.5, true)).toMatchObject({ kind: 'row', row: 3 })
    expect(menuPick(ml, W, r.cx, menuRow(ml, W, 4).cy + ml.rowH / 2 + 0.5, true, false, 5)).toEqual({ kind: 'none' }) // below the last row, inside the panel (the footer)
  })
  it('menuHover moves the selection once per row change, cancels a pending confirm, ignores non-rows and out-of-range rows', () => {
    const m = newMenu()
    expect(menuHover(m, { kind: 'row', row: 2, side: 1 }, 12)).toBe(true)
    expect(m.sel).toBe(2)
    expect(menuHover(m, { kind: 'row', row: 2, side: -1 }, 12)).toBe(false) // same row: no second tick
    m.armed = 'channel'
    expect(menuHover(m, { kind: 'row', row: 5, side: 1 }, 12)).toBe(true)
    expect(m).toEqual({ sel: 5, tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 })
    expect(menuHover(m, { kind: 'resume' }, 12)).toBe(false)
    expect(menuHover(m, { kind: 'none' }, 12)).toBe(false)
    expect(menuHover(m, { kind: 'row', row: 12, side: 1 }, 12)).toBe(false)
    expect(m.sel).toBe(5)
  })
  it('Q362 tabs: the strip is hit by a mouse click (a tab, never resume), stepMenu switches by pickTab / tab, wrapping, first row selected, confirm dropped', () => {
    const p = menuPanel(ml, W, false)
    MENU_TABS.forEach((_, t) => { const r = menuTabRect(ml, W, t, false); expect(menuPick(ml, W, r.x + r.w / 2, r.y + r.h / 2, true)).toEqual({ kind: 'tab', tab: t }) })
    const first = menuTabRect(ml, W, 0, false)
    expect(first.x).toBeGreaterThan(p.x + 20 * ml.s) // room for the L1 / Q glyph at the left end
    expect(menuPick(ml, W, p.x + 8, ml.stripY, true)).toEqual({ kind: 'none' }) // the glyph area: not a tab, not outside
    const m = newMenu(), rows = (t: number) => menuItems(false, false, t)
    m.sel = 3; m.armed = 'channel'
    expect(stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pickTab: 2 }, DEFAULTS, rows(0))).toMatchObject({ resume: false })
    expect(m).toEqual({ sel: 0, tab: 2, panel: 'auto', device: 'connected', aboutTop: 0 })
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, tab: 1 }, DEFAULTS, rows(2)); expect(m.tab).toBe(3)
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, tab: 1 }, DEFAULTS, rows(3)); expect(m.tab).toBe(4)
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, tab: 1 }, DEFAULTS, rows(4)); expect(m.tab).toBe(5)
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, tab: 1 }, DEFAULTS, rows(5)); expect(m.tab).toBe(0) // wraps (Q735: six tabs)
    stepMenu(m, { move: 0, adjust: 0, select: false, back: false, tab: -1 }, DEFAULTS, rows(0)); expect(m.tab).toBe(5)
    m.sel = 1; stepMenu(m, { move: 0, adjust: 0, select: false, back: false, pickTab: 5 }, DEFAULTS, rows(5)); expect(m.sel).toBe(1) // the open tab again: nothing moves
    const r = stepMenu(m, { move: 0, adjust: 0, select: true, back: false, tab: 1 }, DEFAULTS, rows(5)); expect(r.settings).toEqual(DEFAULTS) // a tab press does not also activate the row
    expect(stepMenu(m, { move: 1, adjust: 0, select: false, back: false }, DEFAULTS, rows(m.tab)).resume).toBe(false)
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

describe('the touch AIM button (Q497)', () => {
  it.each([[800, 330], [667, 375], [844, 390]] as const)('at %ix%i it sits left of the ABOARD button, one button size, clear of the lever, the top row and the minimap; a tap is Ctl aim, and only while a pirate is in reach', (w, h) => {
    const l = touchLayout(w, h, NONE, 1), a = l.aim
    expect(a.w).toBe(l.interact.w); expect(a.h).toBe(l.interact.h); expect(a.y).toBe(l.interact.y); expect(a.x + a.w).toBeLessThan(l.interact.x)
    for (const r of [l.lever, l.interact, l.minimap, ...Object.values(l.buttons)]) expect(overlap(a, r), `${w}x${h}`).toBe(false)
    expect(within(a, { x: 0, y: 0, w, h })).toBe(true)
    const s = newTouch()
    pointerDown(s, 1, a.x + 3, a.y + 3, l); expect(s.fingers.get(1)!.role).not.toBe('button') // (no pirate in reach: the AIM button is not there)
    pointerUp(s, 1, a.x + 3, a.y + 3, l); consumeTouch(s)
    s.aimOn = true
    pointerDown(s, 2, a.x + 3, a.y + 3, l); expect(s.fingers.get(2)!.role).toBe('button'); pointerUp(s, 2, a.x + 3, a.y + 3, l)
    expect(consumeTouch(s).pressed).toEqual(['aim'])
  })
  it('has a help callout that does not overlap the ABOARD one', () => {
    const l = touchLayout(800, 330, NONE, 1), c = touchCallouts(l)
    expect(c.find((q) => q.target === 'aim')!.text).toBe('Aim')
    expect(TOUCH_CONTROLS.find((q) => q.action === 'openAim')!.target).toBe('aim')
  })
  it('Q529: with the fight HUD up, the gesture labels move above its block (800x330 covered "Drag here to steer" and the camera line), keep their order and stay on screen', () => {
    const boxOf = (c: { text: string; size: number; x: number; y: number; align: string }): Rect => { const cw = c.text.length * c.size * 0.58; return { x: c.align === 'left' ? c.x : c.align === 'right' ? c.x - cw : c.x - cw / 2, y: c.y - c.size * 0.6, w: cw, h: c.size * 1.2 } }
    for (const [w, h] of [[800, 330], [667, 375], [844, 390], [740, 360], [568, 320]] as const) for (const dev of [0, 52]) { // (a dev build lifts the block 52 px for the perf line: main.ts fightHudBox)
      const l = touchLayout(w, h, NONE, 1), hud = fightHudRect({ k: l.scale, touch: true, bottom: h - (8 + dev) * l.scale, left: 8 * l.scale, right: Math.max(touchHud(l).speed.x - 8 * l.scale, w * 0.4) })
      const cs = touchCallouts(l, true, hud), g = (t: string) => cs.find((c) => c.target === t)!
      for (const t of ['steer', 'look', 'pinch']) {
        const c = g(t), cw = c.text.length * c.size * 0.58, x = c.align === 'left' ? c.x : c.x - cw / 2
        expect(overlap({ x, y: c.y - c.size * 0.6, w: cw, h: c.size * 1.2 }, hud), `${w}x${h} dev ${dev} ${t}`).toBe(false)
        expect(c.y - c.size * 0.6, `${w}x${h} ${t} on screen`).toBeGreaterThan(l.safe.y)
      }
      expect(g('look').y).toBeLessThan(g('pinch').y)
      const before = touchCallouts(l)
      if (!(dev && w === 568)) for (const t of ['steer', 'look', 'pinch']) if (g(t).y !== before.find((c) => c.target === t)!.y) for (const o of cs) if (o !== g(t)) expect(overlap(boxOf(g(t)), boxOf(o)), `${w}x${h} dev ${dev} ${t} / ${o.target}`).toBe(false) // (lifted onto the lever's labels: the review found it; a dev build at 568x320 has no room left, accepted)
      expect(touchCallouts(l)).toEqual(touchCallouts(l, true, { x: -100, y: -100, w: 1, h: 1 })) // (nothing in the way: nothing moves)
    }
  })
})

describe('Q630: look-around buttons', () => {
  for (const [w, h] of [[800, 330], [667, 375], [844, 390]] as const) for (const ins of INSETS) {
    it(`VIEW, < and > are at least 44 px, on screen, clear of each other and of the top row, lever and minimap (${w}x${h}, insets ${ins.left})`, () => {
      const l = touchLayout(w, h, ins, 1), box = { x: 0, y: 0, w, h }
      expect(l.view).toEqual(l.aim); expect(l.viewNext).toEqual(l.interact) // (VIEW sits where AIM does, > where ABOARD / LEAVE does)
      for (const [n, r] of [['view', l.view], ['viewPrev', l.viewPrev], ['viewNext', l.viewNext]] as [string, Rect][]) {
        expect(Math.min(r.w, r.h), n).toBeGreaterThanOrEqual(TOUCH.minTarget); expect(within(r, l.safe), n).toBe(true)
        for (const o of [l.lever, l.minimap, ...Object.values(l.buttons)]) expect(overlap(r, o), n).toBe(false)
        expect(within(r, box)).toBe(true)
      }
      expect(overlap(l.view, l.viewPrev)).toBe(false); expect(overlap(l.view, l.viewNext)).toBe(false); expect(overlap(l.viewPrev, l.viewNext)).toBe(false)
      expect(l.viewPrev.x + l.viewPrev.w).toBeLessThan(l.view.x)
    })
  }
  it('VIEW takes taps only while viewOn (riding); a tap is Ctl lookToggle, and AIM gives way to it', () => {
    const l = touchLayout(800, 330, NONE, 1), v = l.view, s = newTouch()
    pointerDown(s, 1, v.x + 3, v.y + 3, l); expect(s.fingers.get(1)!.role).not.toBe('button'); pointerUp(s, 1, v.x + 3, v.y + 3, l); consumeTouch(s)
    s.viewOn = true; s.aimOn = true
    pointerDown(s, 2, v.x + 3, v.y + 3, l); expect(s.fingers.get(2)!.role).toBe('button'); pointerUp(s, 2, v.x + 3, v.y + 3, l)
    expect(consumeTouch(s).pressed).toEqual(['lookToggle']) // (the AIM button is not drawn nor hit while VIEW is there)
    pointerDown(s, 3, l.viewPrev.x + 3, l.viewPrev.y + 3, l); expect(s.fingers.get(3)!.role).not.toBe('button') // (the arrows exist in look mode only)
  })
  it('in look mode: VIEW (Back), < and > and Pause / Map / Quests are buttons, LEAVE and the lever are not, a free finger drags the view (lookDx / lookDy), a pinch is not a camera drag', () => {
    const l = touchLayout(800, 330, NONE, 1), s = newTouch()
    s.interactOn = true; s.viewOn = true
    setTouchMode(s, 'look')
    const tap = (id: number, r: Rect, ctl: string): void => { pointerDown(s, id, r.x + 3, r.y + 3, l); expect(s.fingers.get(id)!.role, ctl).toBe('button'); pointerUp(s, id, r.x + 3, r.y + 3, l); expect(consumeTouch(s).pressed, ctl).toEqual([ctl]) }
    tap(1, l.view, 'lookToggle'); tap(2, l.viewPrev, 'lookPrev'); tap(3, l.viewNext, 'lookNext'); tap(4, l.buttons.pause, 'pause'); tap(5, l.buttons.map, 'map'); tap(6, l.buttons.quests, 'quests')
    pointerDown(s, 7, l.lever.x + 5, l.lever.y + 5, l); expect(s.fingers.get(7)!.role).toBe('look') // (steering and the lever are off while looking around: a finger there is a drag)
    pointerMove(s, 7, l.lever.x + 25, l.lever.y + 35, l); pointerUp(s, 7, l.lever.x + 25, l.lever.y + 35, l)
    const o = consumeTouch(s); expect(o.lookDx).toBeCloseTo(20, 9); expect(o.lookDy).toBeCloseTo(30, 9); expect(o.steer).toBe(0); expect(o.throttle).toBe(0)
    pointerDown(s, 8, 300, 150, l); pointerDown(s, 9, 340, 150, l); pointerMove(s, 9, 380, 150, l) // (a pinch changes `zoom`: main.ts ignores it in look mode)
    expect(consumeTouch(s).zoom).toBeGreaterThan(1)
  })
  it('Q703: in look mode GLASS (where the spyglass\'s Back sits) takes taps only while glassOn (boat / tug views) and sends Ctl glass; clear of the views\' buttons', () => {
    for (const [w, h] of [[800, 330], [844, 390], [667, 375], [568, 320]] as const) for (const ins of [NONE, { top: 0, right: 47, bottom: 21, left: 47 }]) {
      const lo = touchLayout(w, h, ins, 1)
      expect(within(lo.glassBack, lo.safe), `${w}x${h}`).toBe(true)
      for (const r of [lo.view, lo.viewPrev, lo.viewNext, lo.buttons.pause, lo.buttons.map, lo.buttons.quests, lo.buttons.help]) expect(overlap(lo.glassBack, r), `${w}x${h} insets ${ins.left}`).toBe(false)
    }
    const l = touchLayout(844, 390, NONE, 1), s = newTouch(), c = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2]
    s.viewOn = true; setTouchMode(s, 'look')
    pointerDown(s, 1, ...c(l.glassBack), l); expect(s.fingers.get(1)!.role).toBe('look'); pointerUp(s, 1, ...c(l.glassBack), l); consumeTouch(s) // (trackside: no GLASS, a drag)
    s.glassOn = true
    pointerDown(s, 2, ...c(l.glassBack), l); expect(s.fingers.get(2)!.role).toBe('button'); pointerUp(s, 2, ...c(l.glassBack), l)
    expect(consumeTouch(s).pressed).toEqual(['glass'])
    for (const r of [l.view, l.viewPrev, l.viewNext, l.buttons.pause, l.buttons.map, l.buttons.quests]) expect(overlap(l.glassBack, r)).toBe(false)
  })
  it('the touch controls table has a row for the look action', () => {
    expect(TOUCH_CONTROLS.find((c) => c.action === 'look')!.gesture).toMatch(/VIEW/)
  })
})

describe('Q677 the GLASS button (the spyglass)', () => {
  const PHONES: [number, number][] = [[800, 330], [844, 390], [667, 375], [568, 320]]
  const IN: Insets[] = [NONE, { top: 0, right: 47, bottom: 21, left: 47 }]
  it('sits left of AIM, clear of AIM, the interact button, the lever, the steer zone buttons and the top row, inside the safe area, at least 44 px', () => {
    for (const [w, h] of PHONES) for (const ins of IN) {
      const l = touchLayout(w, h, ins, 1), g = l.glass, name = `${w}x${h} insets ${ins.left}`
      expect(within(g, l.safe), name).toBe(true)
      expect(g.w, name).toBeGreaterThanOrEqual(44)
      for (const [n, r] of Object.entries({ ...l.buttons, aim: l.aim, interact: l.interact, lever: l.lever, minimap: l.minimap })) expect(overlap(g, r), `${name} glass / ${n}`).toBe(false)
      expect(g.x + g.w, name).toBeLessThanOrEqual(l.aim.x)
    }
  })
  it('a tap on it sends Ctl glass in play (when it is on); in glass mode the Back button (bottom right) sends it too; only Pause and Back take fingers, a drag turns the view, two fingers pinch', () => {
    const l = touchLayout(844, 390, NONE, 1), c = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2]
    const s = newTouch(); s.glassOn = true
    pointerDown(s, 1, ...c(l.glass), l); pointerUp(s, 1, ...c(l.glass), l)
    expect(consumeTouch(s).pressed).toEqual(['glass'])
    const off = newTouch() // (not available: no button, the finger is a camera drag)
    pointerDown(off, 1, ...c(l.glass), l); pointerUp(off, 1, ...c(l.glass), l)
    expect(consumeTouch(off).pressed).toEqual([])
    const g = newTouch(); setTouchMode(g, 'glass')
    pointerDown(g, 1, ...c(l.glassBack), l); pointerUp(g, 1, ...c(l.glassBack), l)
    pointerDown(g, 2, ...c(l.buttons.pause), l); pointerUp(g, 2, ...c(l.buttons.pause), l)
    pointerDown(g, 3, ...c(l.buttons.map), l); pointerUp(g, 3, ...c(l.buttons.map), l) // (the Map button does nothing here: a drag finger)
    expect(consumeTouch(g).pressed).toEqual(['glass', 'pause'])
    pointerDown(g, 4, 300, 200, l); pointerMove(g, 4, 330, 180, l)
    const o = consumeTouch(g)
    expect(o.lookDx).toBeCloseTo(30); expect(o.lookDy).toBeCloseTo(-20)
    pointerDown(g, 5, 400, 200, l); pointerMove(g, 5, 440, 200, l) // (a second finger: the pinch)
    expect(consumeTouch(g).zoom).toBeGreaterThan(1)
    const ch = newTouch(); setTouchMode(ch, 'glass'); ch.glassChoice = true // Q674: the retake panel is up: a finger is a menu finger (a tap / a press on the rows), the Back button still closes it
    pointerDown(ch, 1, 300, 200, l); expect(ch.fingers.get(1)!.role).toBe('menu'); expect(consumeTouch(ch).menuHold).toEqual({ x: 300, y: 200 }); pointerUp(ch, 1, 300, 200, l)
    pointerDown(ch, 2, ...c(l.glassBack), l); pointerUp(ch, 2, ...c(l.glassBack), l); expect(consumeTouch(ch).pressed).toEqual(['glass'])
    const lev = c(l.lever), st = newTouch(); setTouchMode(st, 'glass'); pointerDown(st, 1, ...lev, l); expect(st.throttle + st.brake).toBe(0) // (no lever in glass mode)
    const z = l.steerZone, sx = z.x + z.w / 2, sy = z.y + z.h / 2, sg = newTouch(); setTouchMode(sg, 'glass')
    pointerDown(sg, 1, sx, sy, l); pointerMove(sg, 1, sx + 50, sy, l)
    expect(sg.steer).toBe(0); expect(consumeTouch(sg).lookDx).toBeCloseTo(50) // (a finger in the steer zone aims the glass, it does not steer)
  })
  it('callouts: the Glass label sits under its button and the interact label goes left of it; neither covers the button; all on screen', () => {
    for (const [w, h] of PHONES) for (const ins of IN) {
      const l = touchLayout(w, h, ins, 1), cs = touchCallouts(l, true, undefined, true, false, true), gl = cs.find((c) => c.target === 'glass')!, it = cs.find((c) => c.target === 'interact')!
      const box = (c: { text: string; size: number; x: number; y: number; align: string }): Rect => { const cw = c.text.length * c.size * 0.58; return { x: c.align === 'left' ? c.x : c.align === 'right' ? c.x - cw : c.x - cw / 2, y: c.y - c.size * 0.6, w: cw, h: c.size * 1.2 } }
      expect(gl.text).toMatch(/spyglass/i)
      expect(overlap(box(gl), l.glass), `${w}x${h} glass label / button`).toBe(false)
      expect(overlap(box(it), l.glass), `${w}x${h} interact label / glass`).toBe(false)
      expect(overlap(box(gl), l.aim), `${w}x${h} glass label / aim`).toBe(false)
      expect(it.x, `${w}x${h}`).toBeLessThan(l.glass.x)
      expect(touchCallouts(l, true, undefined, true, false, false).some((c) => c.target === 'glass')).toBe(false)
    }
  })
})

describe('Q677 the glass-mode Back button is outside the circle', () => {
  it('on the phone sizes', () => {
    for (const [w, h, ins] of [[568, 320, NONE], [667, 375, { top: 0, right: 47, bottom: 21, left: 47 }], [844, 390, NONE], [800, 330, NONE]] as [number, number, Insets][]) {
      const l = touchLayout(w, h, ins, 1), L = glassLayout(w, h, 1, true, l.safe), b = l.glassBack
      expect(within(b, l.safe), `${w}x${h}`).toBe(true)
      const nx = Math.max(b.x, Math.min(L.cx, b.x + b.w)), ny = Math.max(b.y, Math.min(L.cy, b.y + b.h))
      expect(Math.hypot(nx - L.cx, ny - L.cy), `${w}x${h} Back clear of the circle`).toBeGreaterThan(L.r)
      expect(overlap(b, l.buttons.pause), `${w}x${h}`).toBe(false)
    }
  })
})

describe('Q678 the glass-mode PHOTO button', () => {
  it('is inside the safe area, clear of the circle, Back and Pause, at the phone sizes', () => {
    for (const [w, h, ins] of [[568, 320, NONE], [667, 375, { top: 0, right: 47, bottom: 21, left: 47 }], [844, 390, NONE], [800, 330, NONE]] as [number, number, Insets][]) {
      const l = touchLayout(w, h, ins, 1), L = glassLayout(w, h, 1, true, l.safe), b = l.glassPhoto
      expect(within(b, l.safe), `${w}x${h}`).toBe(true)
      expect(b.w).toBeGreaterThanOrEqual(44)
      const nx = Math.max(b.x, Math.min(L.cx, b.x + b.w)), ny = Math.max(b.y, Math.min(L.cy, b.y + b.h))
      expect(Math.hypot(nx - L.cx, ny - L.cy), `${w}x${h} clear of the circle`).toBeGreaterThan(L.r)
      expect(overlap(b, l.glassBack), `${w}x${h} / Back`).toBe(false); expect(overlap(b, l.buttons.pause), `${w}x${h} / Pause`).toBe(false)
    }
  })
  it('only takes taps with a camera (photoOn), then sends the Square control', () => {
    const l = touchLayout(844, 390, NONE, 1), c = [l.glassPhoto.x + l.glassPhoto.w / 2, l.glassPhoto.y + l.glassPhoto.h / 2] as const
    const on = newTouch(); setTouchMode(on, 'glass'); on.photoOn = true
    pointerDown(on, 1, ...c, l); pointerUp(on, 1, ...c, l)
    expect(consumeTouch(on).pressed).toEqual(['aim'])
    const off = newTouch(); setTouchMode(off, 'glass') // (no camera: a finger there is a drag)
    pointerDown(off, 1, ...c, l); pointerUp(off, 1, ...c, l)
    expect(consumeTouch(off).pressed).toEqual([])
  })
})
