// The waypoint, the map cursor and the highlights (Q297): the pure maths, the save, the touch route and the scenes.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readoutText, waypointHintText } from '../src/content/mapScreen.ts'
import { CURSOR_EDGE, CURSOR_SPEED, CURSOR_VILLAGE_R, clampCursor, cursorAt, cursorOnShip, cursorReadout, followCursor, moveCursor, onCursor } from '../src/sim/mapCursor.ts'
import { openView, scaleOf, worldToMap } from '../src/sim/mapView.ts'
import { WAYPOINT_ARRIVE_R, WAYPOINT_REMOVE_R, compass8, decodeWaypoint, encodeWaypoint, formatDistance, setWaypoint, waypointHint, waypointKey, waypointReached } from '../src/sim/waypoint.ts'
import { FAR_FULL, FAR_NONE, HIGHLIGHT_STYLE, SIGHT_FOOT, beamVisibleFrom, buildHighlights, dustDim, farFade, highlightBlend } from '../src/sim/highlights.ts'
import { buildHash } from '../src/sim/collision.ts'
import { heightAt, setTerrainOverride } from '../src/sim/terrain.ts'
import { getLighthouses, lampPos, sightHidden, towerHeight } from '../src/sim/lighthouses.ts'
import { mulberry32 } from '../src/sim/rng.ts'
import { clearWaypoint, loadWaypoint, saveWaypoint } from '../src/mapStore.ts'
import { consumeTouch, newTouch, pointerDown, pointerMove, pointerUp, setTouchMode, touchLayout } from '../src/input/touch.ts'
import { SCENES, sceneByName, sceneStart } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'

const HALF = TUNING.world.size / 2

describe('waypoint: place, replace, remove, arrive', () => {
  it('the first one is placed (whole metres, inside the world); another far away replaces it; one within 25 m of it removes it', () => {
    const a = setWaypoint(null, 100.4, -200.6)
    expect(a).toEqual({ wp: { x: 100, z: -201 }, event: 'placed' })
    const b = setWaypoint(a.wp, 400, 400)
    expect(b).toEqual({ wp: { x: 400, z: 400 }, event: 'replaced' })
    expect(setWaypoint(b.wp, 400 + WAYPOINT_REMOVE_R - 1, 400)).toEqual({ wp: null, event: 'removed' })
    expect(setWaypoint(b.wp, 400 + WAYPOINT_REMOVE_R + 5, 400).event).toBe('replaced')
    expect(setWaypoint(null, 1e6, -1e6).wp).toEqual({ x: HALF, z: -HALF }) // clamped to the world
  })
  it('the ship arrives within 30 m (and only then); no waypoint never arrives', () => {
    const w = { x: 10, z: 10 }
    expect(waypointReached(w, 10 + WAYPOINT_ARRIVE_R - 1, 10)).toBe(true)
    expect(waypointReached(w, 10 + WAYPOINT_ARRIVE_R + 1, 10)).toBe(false)
    expect(waypointReached(null, 10, 10)).toBe(false)
  })
  it('compass points: north is -z, east +x', () => {
    expect(compass8(0, -5)).toBe('N'); expect(compass8(5, -5)).toBe('NE'); expect(compass8(5, 0)).toBe('E'); expect(compass8(5, 5)).toBe('SE')
    expect(compass8(0, 5)).toBe('S'); expect(compass8(-5, 5)).toBe('SW'); expect(compass8(-5, 0)).toBe('W'); expect(compass8(-5, -5)).toBe('NW')
  })
  it('the HUD line: "Waypoint 420 m NE", whole metres under 100, tens to 1 km, then km', () => {
    expect(waypointHint({ x: 300, z: -300 }, 0, 0)).toBe(waypointHintText('420 m', 'NE'))
    expect(formatDistance(42.4)).toBe('42 m'); expect(formatDistance(999)).toBe('1000 m'); expect(formatDistance(1234)).toBe('1.2 km')
  })
  it('the save round trips; junk, another version and a point outside the world decode to nothing', () => {
    const w = { x: -194, z: 164 }
    expect(decodeWaypoint(encodeWaypoint(w))).toEqual(w)
    for (const bad of [null, undefined, '', 'nope', '[]', '[2,1,1]', '[1,1]', '[1,"a",2]', '[1,null,2]', `[1,${HALF + 1},0]`, '{"x":1}']) expect(decodeWaypoint(bad as string | null | undefined), String(bad)).toBeUndefined()
  })
})

describe('waypoint: the per-seed save (mapStore)', () => {
  const stub = (): Map<string, string> => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
    return store
  }
  afterEach(() => { vi.unstubAllGlobals() })
  it('saves per seed, loads it back, a null save removes the entry, Reset everything (clear) removes it', () => {
    const store = stub()
    expect(loadWaypoint(3)).toBeNull()
    expect(saveWaypoint(3, { x: 12, z: -34 })).toBe(true)
    expect(store.has(waypointKey(3))).toBe(true)
    expect(loadWaypoint(3)).toEqual({ x: 12, z: -34 })
    expect(loadWaypoint(4)).toBeNull() // per seed
    expect(saveWaypoint(3, null)).toBe(true)
    expect(store.size).toBe(0)
    saveWaypoint(3, { x: 1, z: 2 })
    expect(clearWaypoint(3)).toBe(true)
    expect(loadWaypoint(3)).toBeNull()
  })
  it('storage that throws never breaks it', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') }, removeItem: () => { throw new Error('blocked') } })
    expect(loadWaypoint(1)).toBeNull(); expect(saveWaypoint(1, { x: 0, z: 0 })).toBe(false); expect(clearWaypoint(1)).toBe(false)
  })
})

describe('map cursor', () => {
  const W = 1280, H = 720
  it('starts on the ship; is clamped to the world', () => {
    expect(cursorOnShip(10, 20)).toEqual({ x: 10, z: 20 })
    expect(clampCursor({ x: 5000, z: -5000 })).toEqual({ x: HALF, z: -HALF })
  })
  it('the stick moves it in screen space (the same px per second at any zoom), up = north (-z), and never out of the world', () => {
    for (const zoom of [1, 3]) {
      const view = openView(0, 0, W, H, zoom), c = { x: 0, z: 0 }, s = scaleOf(view, W, H)
      moveCursor(c, view, W, H, 1, 0, 1 / 60)
      expect(c.x * s).toBeCloseTo(CURSOR_SPEED / 60, 6)
      expect(c.z).toBe(0)
      moveCursor(c, view, W, H, 0, 1, 1 / 60)
      expect(c.z).toBeLessThan(0)
    }
    const view = openView(0, 0, W, H, 1), c = { x: HALF - 1, z: -HALF + 1 }
    for (let i = 0; i < 600; i++) moveCursor(c, view, W, H, 1, 1, 1 / 60)
    expect(c).toEqual({ x: HALF, z: -HALF })
    const idle = { x: 3, z: 4 }
    expect(moveCursor(idle, view, W, H, 0, 0, 1 / 60)).toEqual({ x: 3, z: 4 })
  })
  it('the view follows the cursor to the screen edge (and keeps it on screen)', () => {
    const view = openView(0, 0, W, H, 4), c = { x: 0, z: 0 }
    for (let i = 0; i < 100; i++) moveCursor(c, view, W, H, 1, 0, 1 / 60) // 700 px of travel: past the edge margin, short of the world's edge
    const [sx] = worldToMap(view, W, H, c.x, c.z)
    expect(sx).toBeCloseTo(W - CURSOR_EDGE, 6)
    expect(c.x).toBeLessThan(HALF)
    expect(followCursor(openView(0, 0, W, H, 1), W, H, { x: 0, z: 0 })).toBeDefined()
  })
  it('a click or tap puts it there (clamped); a second one on it counts as ON the cursor', () => {
    const view = openView(0, 0, W, H, 2), c = cursorAt(view, W, H, 800, 300)
    const [sx, sy] = worldToMap(view, W, H, c.x, c.z)
    expect(sx).toBeCloseTo(800, 6); expect(sy).toBeCloseTo(300, 6)
    expect(onCursor(c, view, W, H, 810, 310)).toBe(true)
    expect(onCursor(c, view, W, H, 900, 300)).toBe(false)
    const far = cursorAt(openView(0, 0, W, H, 1), W, H, -5000, -5000)
    expect(far).toEqual({ x: -HALF, z: -HALF })
  })
  it('the readout: coordinates, distance and direction from the ship, a found village when close, the waypoint', () => {
    const vs = [{ name: 'Saltwick', cx: 100, cz: 0, known: true }, { name: 'Hidden', cx: 105, cz: 0, known: false }, { name: 'Far', cx: 900, cz: 0, known: true }]
    const r = cursorReadout({ x: 130, z: 0 }, { x: 0, z: 0 }, vs, { x: 130, z: -90 })
    expect(r.coord).toBe('E 898  N 768') // (x 130, z 0: east / north of the south-west corner)
    expect(r.fromShip).toBe(readoutText('fromShip', { distance: '130 m', direction: 'E' }))
    expect(r.village).toBe(readoutText('nearVillage', { village: 'Saltwick', distance: '30 m' })) // the unfound village is never named
    expect(r.waypoint).toBe(readoutText('waypoint', { distance: '90 m', direction: 'N' }))
    expect(cursorReadout({ x: 0, z: 0 }, { x: 0, z: 0 }, vs, null)).toMatchObject({ fromShip: readoutText('atShip'), waypoint: '' })
    expect(cursorReadout({ x: 500, z: 500 }, { x: 0, z: 0 }, vs, null).village).toBe('')
    expect(CURSOR_VILLAGE_R).toBeGreaterThan(50)
  })
})

describe('map touch: tap, WP button', () => {
  const L = touchLayout(844, 390, { top: 0, right: 0, bottom: 0, left: 0 }, 1)
  it('a tap on the map is reported once (not a pan, not a pinch); the WP button gives Ctl waypoint; X still closes', () => {
    const s = newTouch(); setTouchMode(s, 'map')
    pointerDown(s, 1, 300, 200, L); pointerUp(s, 1, 302, 201, L)
    expect(consumeTouch(s).mapTap).toEqual({ x: 300, y: 200 })
    expect(consumeTouch(s).mapTap).toBeNull()
    pointerDown(s, 1, 300, 200, L); pointerMove(s, 1, 380, 260, L); pointerUp(s, 1, 380, 260, L) // a drag pans: no tap
    const o = consumeTouch(s)
    expect(o.mapTap).toBeNull(); expect(o.mapPanDx).not.toBe(0)
    pointerDown(s, 1, 300, 200, L); pointerDown(s, 2, 360, 200, L); pointerUp(s, 2, 360, 200, L); pointerUp(s, 1, 300, 200, L) // a pinch that did not move far: still no tap
    expect(consumeTouch(s).mapTap).toBeNull()
    const r = L.waypoint
    pointerDown(s, 3, r.x + 4, r.y + 4, L); pointerUp(s, 3, r.x + 4, r.y + 4, L)
    expect(consumeTouch(s).pressed).toEqual(['waypoint'])
    pointerDown(s, 4, L.mapClose.x + 4, L.mapClose.y + 4, L); pointerUp(s, 4, L.mapClose.x + 4, L.mapClose.y + 4, L)
    expect(consumeTouch(s).pressed).toEqual(['mapClose'])
  })
  it('the WP button sits left of the X, inside the screen, as big as the others, and never overlaps the X (several screens)', () => {
    for (const [w, h] of [[844, 390], [800, 330], [667, 375], [390, 844]] as [number, number][]) {
      const l = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), r = l.waypoint
      expect(r.x, `${w}x${h}`).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(l.mapClose.x)
      expect(r.w).toBe(l.mapClose.w); expect(r.w).toBeGreaterThanOrEqual(44)
    }
  })
  it('in play mode the WP button is not there (a tap in its place is a plain finger)', () => {
    const s = newTouch()
    pointerDown(s, 1, L.waypoint.x + 3, L.waypoint.y + 3, L); pointerUp(s, 1, L.waypoint.x + 3, L.waypoint.y + 3, L)
    expect(consumeTouch(s).pressed).not.toContain('waypoint')
  })
})

describe('highlights (the generic glow list, Q297)', () => {
  it('the waypoint is the first user: one highlight with its id, place, kind and colour; none without one', () => {
    expect(buildHighlights({})).toEqual([]); expect(buildHighlights({ waypoint: null })).toEqual([])
    const h = buildHighlights({ waypoint: { x: 5, z: -6 } })
    expect(h).toEqual([{ id: 'waypoint', x: 5, z: -6, kind: 'waypoint', colour: HIGHLIGHT_STYLE.waypoint.colour }])
  })
  it('the waypoint column is 200 m tall, cyan-green (not the lighthouse yellow); every kind has a look', () => {
    const w = HIGHLIGHT_STYLE.waypoint
    expect(w.height).toBe(200)
    expect(w.colour[1]).toBeGreaterThan(w.colour[0]); expect(w.colour[2]).toBeGreaterThan(w.colour[0])
    for (const k of ['waypoint', 'village', 'rock', 'ship'] as const) { const s = HIGHLIGHT_STYLE[k]; expect(s.height).toBeGreaterThan(0); expect(s.width).toBeGreaterThan(0); expect(s.strength).toBeGreaterThan(0); expect(s.strength).toBeLessThanOrEqual(1) }
  })
  it('the column is drawn up to the fog end, the far beacon fades in across the fog band (0 at its start, 1 at its end); the beacon fades only past FAR_FULL and is gone at FAR_NONE (farther than any point of the world)', () => {
    expect(highlightBlend(100, 150, 450)).toEqual({ column: true, far: 0 }); expect(highlightBlend(300, 150, 450)).toEqual({ column: true, far: 0.5 }); expect(highlightBlend(450, 150, 450)).toEqual({ column: false, far: 1 }); expect(highlightBlend(2000, 150, 450).far).toBe(1)
    expect(farFade(FAR_FULL)).toBe(1); expect(farFade(FAR_NONE)).toBe(0); expect(farFade((FAR_FULL + FAR_NONE) / 2)).toBeCloseTo(0.5, 9)
    expect(FAR_FULL).toBeGreaterThan(Math.hypot(2 * HALF, 2 * HALF) * 0.6) // anything in the 1536 m world is at most ~2170 m away: the beacon is bright over most of it
    expect(FAR_NONE).toBeGreaterThan(Math.hypot(2 * HALF, 2 * HALF))
  })
  it('dust dims the far beacon like the lighthouse beacons', () => {
    expect(dustDim(0, 0.3)).toBe(1); expect(dustDim(1, 0.3)).toBeCloseTo(0.7, 9); expect(dustDim(5, 0.3)).toBeCloseTo(0.7, 9)
  })
})

describe('waypoint scenes', () => {
  it('waypoint, waypoint-night and waypoint-far exist once, carry a waypoint in the world, and the far one is beyond the fog', () => {
    for (const n of ['waypoint', 'waypoint-night', 'waypoint-far']) {
      expect(SCENES.filter((s) => s.name === n)).toHaveLength(1)
      const sc = sceneByName(n)!, st = sceneStart(sc)
      expect(sc.waypoint, n).toBeDefined()
      expect(Math.abs(sc.waypoint!.x)).toBeLessThanOrEqual(HALF); expect(Math.abs(sc.waypoint!.z)).toBeLessThanOrEqual(HALF)
      expect(Math.hypot(sc.waypoint!.x - st.x, sc.waypoint!.z - st.z), n).toBeGreaterThan(50)
    }
    const far = sceneByName('waypoint-far')!
    expect(Math.hypot(far.waypoint!.x, far.waypoint!.z)).toBeGreaterThan(TUNING.daylight.fogStartDay)
    expect(SCENES.filter((s) => s.waypoint).map((s) => s.name)).toEqual(['waypoint', 'waypoint-night', 'waypoint-far'])
  })
})

describe('the far beacon hides behind what stands between (Pavel 2026-11-25: the waypoint showed through a village)', () => {
  // flat ground; the camera 10 m up at the origin; the beam 600 m north (+z), HIGHLIGHT_STYLE.waypoint.height (200 m) tall
  const H = HIGHLIGHT_STYLE.waypoint.height, beam = { x: 0, z: 600 }
  const flat = (): void => setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })
  afterEach(() => setTerrainOverride(undefined))
  it('open ground: the whole column is seen (from its foot)', () => {
    flat()
    expect(beamVisibleFrom(1, 0, 10, 0, beam, 0, H, buildHash([]))).toBe(0)
  })
  it('a village wall halfway: the foot is hidden, the column is seen from above the wall line', () => {
    flat()
    const wall = buildHash([{ x: 0, z: 450, r: 8, kind: 'wall' }] as never) // a wall's occluder is 6 m high (OCCLUDER_HEIGHT); the ray meets its circle at z = 442
    const lo = beamVisibleFrom(1, 0, 10, 0, beam, 0, H, wall)
    expect(lo).toBeDefined()
    expect(lo!).toBeGreaterThan(0) // the foot is behind the wall
    expect(lo!).toBeLessThan(1)
    // a height y on the beam is hidden while the line from the 10 m eye passes at or below 6 m at z = 442: y <= 10 - 4 x 600 / 442 (4.57 m); the halving finds it to within 2 m, never below it
    const cut = 10 - 4 * 600 / 442
    expect(lo! * H).toBeGreaterThan(cut)
    expect(lo! * H - cut).toBeLessThan(2)
  })
  it('a tall rock in front hides the whole column', () => {
    flat()
    const rock = buildHash([{ x: 0, z: 300, r: 20, kind: 'rock', top: 200 }] as never)
    expect(beamVisibleFrom(1, 0, 10, 0, beam, 0, H, rock)).toBeUndefined()
  })
  it('without the colliders only the ground can hide it', () => {
    flat()
    expect(beamVisibleFrom(1, 0, 10, 0, beam, 0, H, buildHash([{ x: 0, z: 300, r: 20, kind: 'rock', top: 200 }] as never))).toBeUndefined()
    expect(beamVisibleFrom(1, 0, 10, 0, beam, 0, H)).toBe(0) // (the same rock, not passed)
  })
  it('a lighthouse tower between hides the beam behind it (Pavel 2026-11-25: it showed in front of one)', () => {
    const l = getLighthouses(4)[1]!, p = lampPos(l) // (Q785: a whole tower: seed 4's second, on a mesa like seed 1's first was; the first of every seed is broken, see the next test)
    // an eye 300 m from the lamp, level with its foot; the beam 300 m beyond it on the same line
    const ux = 0.6, uz = 0.8, ex = p.x - ux * 300, ez = p.z - uz * 300, bx = p.x + ux * 300, bz = p.z + uz * 300
    const y = p.y - 3 // through the tower's upper part, above its mesa's body (which hides on its own): only the tower is in the way
    expect(y).toBeGreaterThan(p.y - towerHeight())
    expect(sightHidden(4, ex, y, ez, { x: bx, y, z: bz })).toBe(true) // straight through the tower
    expect(sightHidden(4, ex, p.y + 30, ez, { x: bx, y: p.y + 30, z: bz })).toBe(false) // well over its top
    expect(sightHidden(4, ex, y, ez, { x: p.x, y: p.y, z: p.z })).toBe(false) // its own lamp is never hidden by its own tower
  })
  it('Q785: the broken tower hides only up to its stump (its lamp room and roof lie on the sand)', () => {
    const l = getLighthouses(1)[0]!, p = lampPos(l)
    expect(l.broken).toBe(true)
    const ux = 0.6, uz = 0.8, ex = p.x - ux * 300, ez = p.z - uz * 300, bx = p.x + ux * 300, bz = p.z + uz * 300
    expect(sightHidden(1, ex, p.y - 3, ez, { x: bx, y: p.y - 3, z: bz })).toBe(false) // (where the lamp room stood: nothing now)
  })
  it('behind the dunes: the lowest seen height is found to within 2 m (a brute-force scan every 0.25 m agrees)', () => {
    const rng = mulberry32(11)
    let cut = 0
    for (let k = 0; k < 120; k++) { // (120 views, was 40: the rounded dune corners, 2026-11-25, left the crests lower and fewer views with a foot behind one)
      const cx = (rng() * 2 - 1) * 500, cz = (rng() * 2 - 1) * 500, a = rng() * Math.PI * 2, d = 500 + rng() * 600
      const bx = cx + Math.cos(a) * d, bz = cz + Math.sin(a) * d, eye = 4 + rng() * 8
      if (Math.max(Math.abs(bx), Math.abs(bz)) > 700) continue
      const cy = heightAt(1, cx, cz) + eye, gy = heightAt(1, bx, bz)
      const lo = beamVisibleFrom(1, cx, cy, cz, { x: bx, z: bz }, gy, H)
      let exact: number | undefined // the lowest height (from SIGHT_FOOT up) seen
      for (let y = H; y >= SIGHT_FOOT; y -= 0.25) { if (sightHidden(1, cx, cy, cz, { x: bx, y: gy + y, z: bz })) break; exact = y }
      if (exact === undefined) { expect(lo).toBeUndefined(); continue }
      expect(lo).toBeDefined()
      if (exact <= SIGHT_FOOT) { expect(lo).toBe(0); continue }
      cut++
      expect(Math.abs(lo! * H - exact), `view ${k}`).toBeLessThan(2)
    }
    expect(cut, 'some views have the foot behind a dune').toBeGreaterThan(3)
  })
})

