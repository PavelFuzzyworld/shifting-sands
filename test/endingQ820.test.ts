// Q820 (review of the ending, 2026-11-30): while the flight shows far places the ship is parked at the base, so storms, trains and traffic must read the CAMERA's view too,
// and the flight must clear the giant rocks and the mesas, not only the sand.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { groundWithTall, newEndingCtx, glidePose, newTallWarm, stepTallWarm, tallWarmDone, tourPath, tourTileKeys, warmTallOf, type Tall } from '../src/sim/baseEnding.ts'
import { baseSpot } from '../src/sim/baseSpot.ts'
import { layoutTile } from '../src/sim/props.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getLighthouses } from '../src/sim/lighthouses.ts'
import { getWorld } from '../src/sim/world.ts'

const main = readFileSync('src/main.ts', 'utf8')

describe('the flight clears the giant rocks and the mesas', () => {
  const T = TUNING.props.tile
  it('groundWithTall: raises the ground to the top of a covering tall solid, reads a neighbour tile only near the shared edge', () => {
    const asked: string[] = [], rock: Tall = { x: 200, z: 50, r: 30, top: 90 }
    const tiles = new Map<string, Tall[]>([['1,0', [rock, { x: 300, z: 50, r: 5 }]]]) // (T = 192: x 200 is in tile 1; a collider without a top never counts)
    const g = groundWithTall(() => 10, (tx, tz) => { asked.push(`${tx},${tz}`); return tiles.get(`${tx},${tz}`) ?? [] }, T, 6, 60)
    expect(g(210, 50)).toBe(90) // inside the circle
    expect(g(200 + 30 + 5, 50)).toBe(90) // inside the margin
    expect(g(200 + 30 + 7, 50)).toBe(10) // outside it
    expect(g(300, 50)).toBe(10) // a collider with no top
    asked.length = 0; g(100 + 0, 96) // (tile 0: far from the edges in z; x = 100 is 92 m from the edge at 192 and 100 from the one at 0)
    expect(asked).toEqual(['0,0'])
    asked.length = 0; g(170, 96); expect(asked.sort()).toEqual(['0,0', '1,0']) // (22 m from the edge: the next tile is read too)
    expect(g(170, 50)).toBe(90) // (30 m from the rock's middle, across the tile edge: the neighbour's circle counts)
  })
  it('the real world: the lifted heights keep the flight above every tall solid near the path, which the sand alone did not', () => {
    const w = getWorld(1), sp = baseSpot(1)!, centres = w.villages.map((v) => v.village)
    const stops = [...w.villages.map((v) => ({ x: v.village.cx, z: v.village.cz })), ...getLighthouses(1).map((l) => ({ x: l.x, z: l.z }))]
    const from = { x: sp.x - 20, y: sp.y, z: sp.z + 20, yaw: 0.6, pitch: 0.4, distance: 30 }, sand = (x: number, z: number): number => heightAt(1, x, z)
    const cache = new Map<string, ReturnType<typeof layoutTile>['colliders']>()
    const tallOf = (tx: number, tz: number) => { const k = `${tx},${tz}`; let c = cache.get(k); if (!c) { c = layoutTile(1, tx, tz, centres).colliders; cache.set(k, c) } return c }
    const plain = newEndingCtx(sp, from, stops, sand), lifted = newEndingCtx(sp, from, stops, groundWithTall(sand, tallOf, T))
    let under = 0, worst = Infinity
    for (let i = 0; i <= 1500; i++) {
      const u = i / 1500, a = glidePose(plain, u, sand), b = glidePose(lifted, u, sand)
      const tx = Math.floor(a.x / T), tz = Math.floor(a.z / T)
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const c of tallOf(tx + dx, tz + dz)) {
        if (c.top === undefined || Math.hypot(c.x - b.x, c.z - b.z) >= c.r) continue
        if (a.y < c.top + TUNING.ending.tourUp - 0.5) under++
        worst = Math.min(worst, b.y - c.top)
      }
      expect(b.y).toBeGreaterThanOrEqual(a.y - 1e-6) // (never lower than the sand-only flight)
    }
    expect(worst).toBeGreaterThanOrEqual(TUNING.ending.tourUp - 0.5) // (every point of the path over a tall solid's circle is 25 m over its top)
    expect(under, 'the sand-only flight passed inside a tall solid (77 of 1501 samples on seed 1 when written)').toBeGreaterThan(0) // (so this test would catch a regression)
  })
  it('stays smooth: the lifted heights change no faster than the sand-only ones are allowed to', () => {
    const w = getWorld(1), sp = baseSpot(1)!, centres = w.villages.map((v) => v.village)
    const stops = w.villages.map((v) => ({ x: v.village.cx, z: v.village.cz }))
    const from = { x: sp.x, y: sp.y, z: sp.z, yaw: 0, pitch: 0.4, distance: 30 }, sand = (x: number, z: number): number => heightAt(1, x, z)
    const cache = new Map<string, ReturnType<typeof layoutTile>['colliders']>()
    const c = newEndingCtx(sp, from, stops, groundWithTall(sand, (tx, tz) => { const k = `${tx},${tz}`; let t = cache.get(k); if (!t) { t = layoutTile(1, tx, tz, centres).colliders; cache.set(k, t) } return t }, T))
    let prev = glidePose(c, 0, sand).y, worst = 0
    for (let i = 1; i <= 60 * 250; i++) { const y = glidePose(c, i / (60 * 250), sand).y; worst = Math.max(worst, Math.abs(y - prev) * 60); prev = y }
    expect(worst).toBeLessThan(15)
  })
  it('main.ts: the ending context is built with the lifted ground', () => {
    expect(main).toContain('newEndingCtx({ x: sp.x, y: sp.y, z: sp.z }, from, stops, endingGroundTall())')
    expect(main).toContain('groundWithTall(endingGround, warmTallOf(w, tallLayout)')
  })
})

describe('the storms follow the camera in the ending', () => {
  it('stormEye is the view centre while an ending runs and the ship otherwise; the strength, the drums and the light read it', () => {
    expect(main).toContain('const stormEye = (): { x: number; z: number } => (endingRun ? viewCentre() : sim)')
    const step = main.slice(main.indexOf('function stepDustStorms('), main.indexOf('/** Q558 S5: may a Fury lift'))
    expect(step).toContain('const eye = stormEye()')
    expect(step).toContain('stormHere = stormStrengthAt(storms, eye.x, eye.z)')
    expect(step).toContain('stormArrival(storms, eye.x, eye.z, TUNING.stormLook.drumLead)')
    expect(step).toMatch(/spawn: !SCENE && !openingRun && !endingRun/) // (no new storm round the parked ship during the ending)
  })
})

describe('trains and traffic do not pop in front of the camera in the ending', () => {
  it('the second view point (endingEye: the view centre, only while an ending runs) (normal play: no key, so the same hashes)', () => {
    expect(main.match(/trainCtx\.eye = endingEye\(\)/g)!.length).toBeGreaterThanOrEqual(2)
    expect(main.match(/\.\.\.\(endingRun \? \{ eye: endingEye\(\) \} : \{\}\)/g)).toHaveLength(2) // traffic and skiffs
  })
  it('the sims check it: a train "in view" counts the camera, a jammed trader is only skipped ahead out of sight of both, skiffs appear and are dropped out of sight of both', () => {
    const trains = readFileSync('src/sim/trains.ts', 'utf8'), traffic = readFileSync('src/sim/traffic.ts', 'utf8'), skiffs = readFileSync('src/sim/skiffs.ts', 'utf8')
    expect(trains).toContain('ctx.eye.x, z - ctx.eye.z')
    expect(traffic).toContain('Math.hypot(t.x - ctx.eye.x, t.z - ctx.eye.z) > T.viewRange')
    expect(skiffs).toContain('!e || Math.hypot(c.target.x - e.x, c.target.z - e.z) > TUNING.skiffs.spawnMin')
    expect(skiffs).toContain('dist(s, ctx.eye) > 250')
  })
})

describe('the tiles are laid out a few at a time, not in the frame the ending starts', () => {
  const T = TUNING.props.tile, w = getWorld(1), sp = baseSpot(1)!, centres = w.villages.map((v) => v.village)
  const stops = [...w.villages.map((v) => ({ x: v.village.cx, z: v.village.cz })), ...getLighthouses(1).map((l) => ({ x: l.x, z: l.z }))]
  const from = { x: sp.x - 20, y: sp.y, z: sp.z + 20, yaw: 0.6, pitch: 0.4, distance: 30 }, sand = (x: number, z: number): number => heightAt(1, x, z)
  const layout = (tx: number, tz: number) => layoutTile(1, tx, tz, centres).colliders
  const tp = tourPath(sp, stops), keys = tourTileKeys(tp.path, tp.cum, T)
  it('the same heights as building it all at once, with nothing left to lay out at the start', () => {
    const once = newEndingCtx(sp, from, stops, groundWithTall(sand, (tx, tz) => layout(tx, tz), T))
    const warm = newTallWarm(keys); let frames = 0, ticks = 0
    // a fake clock: every tile costs 1 ms, a frame has 3 ms: two tiles a frame (the third would pass it)
    while (!stepTallWarm(warm, (tx, tz) => layout(tx, tz), 3, () => ticks++)) frames++
    expect(frames).toBeGreaterThan(keys.length / 3 - 1)
    expect(tallWarmDone(warm)).toBe(true)
    let late = 0
    const inc = newEndingCtx(sp, from, stops, groundWithTall(sand, warmTallOf(warm, (tx, tz) => { late++; return layout(tx, tz) }), T))
    expect(late).toBe(0) // (tourTileKeys names every tile the path's heights read)
    expect(inc.ys).toEqual(once.ys)
    expect(inc.path).toEqual(once.path)
  })
  it('stopped half way, the rest is laid out on demand (the fallback) and the heights are still the same', () => {
    const once = newEndingCtx(sp, from, stops, groundWithTall(sand, (tx, tz) => layout(tx, tz), T))
    const warm = newTallWarm(keys); let ticks = 0
    for (let i = 0; i < 5; i++) stepTallWarm(warm, (tx, tz) => layout(tx, tz), 3, () => ticks++)
    expect(tallWarmDone(warm)).toBe(false)
    expect(newEndingCtx(sp, from, stops, groundWithTall(sand, warmTallOf(warm, (tx, tz) => layout(tx, tz)), T)).ys).toEqual(once.ys)
  })
  it('main.ts: a frame\'s warm-up is a few ms, only near the base or with an ending waiting, and it is reset with the world', () => {
    expect(main).toContain('stepTallWarm(w, tallLayout, 4)')
    expect(main).toContain('stepTallWarmFrame() // (Q820)')
    expect(main).toContain('tallWarm = undefined; endingRun = undefined')
    expect(main).toMatch(/endingWant \|\| Math\.hypot\(sim\.x - sp\.x, sim\.z - sp\.z\) < 900/)
  })
})
