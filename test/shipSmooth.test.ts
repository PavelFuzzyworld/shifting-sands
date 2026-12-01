import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ShipSmoother } from '../src/sim/shipSmooth.ts'
import { spawnTraffic, steppedInFull, stepTraffic, encodeTraffic, type Traffic } from '../src/sim/traffic.ts'
import { getWorld } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'

const FRAME = 1 / 60, T = TUNING.traffic
const tun = { period: T.coarseTicks / 60, blend: 0.5, snap: 40 }

/** Steps the world from the ship at (px, pz) for `ticks`; calls `each` after every tick (the frame). */
function drive(tr: Traffic, ticks: number, player: { x: number; z: number }, routes: ReturnType<typeof getWorld>['routes'], hash: ReturnType<typeof getWorld>['hash'], each?: () => void): void {
  for (let i = 0; i < ticks; i++) { stepTraffic(tr, { seed: 1, routes, player: { ...player, vx: 0, vz: 0 }, hash }, FRAME); each?.() }
}

describe('ShipSmoother (Q819)', () => {
  it('a coarse ship glides: drawn steps between two frames are far smaller than the 0.5 s lump, and it never overshoots', () => {
    const sm = new ShipSmoother(tun), v = 8 // 8 m/s: a lump of 4 m every 0.5 s
    let x = 0, worst = 0, prev = 0, maxJump = 0
    for (let tick = 1; tick <= 600; tick++) {
      if (tick % 30 === 0) x += v * 0.5 // a coarse step lands
      const d = sm.update(1, { x, z: 0, heading: 0 }, false, FRAME)
      if (tick > 1) { maxJump = Math.max(maxJump, Math.abs(d.x - prev)); worst = Math.max(worst, d.x - x) }
      prev = d.x
    }
    expect(maxJump).toBeLessThan(v * FRAME * 1.6) // about one frame of travel at the ship's speed, not a 4 m lump
    expect(worst).toBeLessThanOrEqual(1e-9)
    expect(Math.abs(prev - x)).toBeLessThan(v * (0.5 + 2 * FRAME)) // lags by about one step
  })
  it('a ship crossing fullRange (both ways) does not pop: the drawn pose moves by at most a frame of travel plus the fading offset', () => {
    const sm = new ShipSmoother(tun), v = 8
    let x = 0, prev = 0, maxJump = 0
    for (let tick = 1; tick <= 1200; tick++) {
      const full = tick > 300 && tick <= 700 // full, then coarse again, then full
      x += full ? v * FRAME : tick % 30 === 0 ? v * 0.5 : 0
      const d = sm.update(1, { x, z: 0, heading: 0 }, full, FRAME)
      if (tick > 1) maxJump = Math.max(maxJump, Math.abs(d.x - prev))
      prev = d.x
    }
    expect(maxJump).toBeLessThan(v * FRAME * 2.2)
  })
  it('a jump above `snap` is drawn at once; heading turns the short way round', () => {
    const sm = new ShipSmoother(tun)
    sm.update(1, { x: 0, z: 0, heading: 0 }, false, FRAME)
    expect(sm.update(1, { x: 500, z: 0, heading: 0 }, false, FRAME).x).toBe(500)
    const h = new ShipSmoother(tun)
    h.update(2, { x: 0, z: 0, heading: 3.0 }, false, FRAME)
    const d = h.update(2, { x: 0, z: 0, heading: -3.0 }, false, 0.25)
    expect(Math.abs(d.heading - 3.0)).toBeLessThan(0.5) // 0.28 rad the short way, not 6 rad
  })
  it('real traders: far ones are drawn continuously (per-frame drawn move <= 1.6 frames of top speed) while the stepped pose lumps', () => {
    const w = getWorld(1), tr = spawnTraffic(1, w.routes), sm = new ShipSmoother(tun)
    const player = { x: tr.ships[0]!.x + 1500, z: tr.ships[0]!.z } // everyone but a few is beyond fullRange
    const far = tr.ships.filter((t) => !steppedInFull(t, player)).map((t) => t.id)
    expect(far.length).toBeGreaterThan(2)
    const last = new Map<number, { x: number; z: number }>()
    let worstDrawn = 0
    drive(tr, 60 * 30, player, w.routes, w.hash, () => {
      for (const t of tr.ships) {
        const d = sm.update(t.id, t, steppedInFull(t, player), FRAME), l = last.get(t.id)
        if (l && !steppedInFull(t, player)) worstDrawn = Math.max(worstDrawn, Math.hypot(d.x - l.x, d.z - l.z))
        last.set(t.id, { x: d.x, z: d.z })
      }
    })
    expect(worstDrawn).toBeLessThan(2.0 * 10 * FRAME) // top hull speed ~10 m/s -> a few cm a frame (a 0.5 s lump would be ~5 m)
  })
  it('the simulation is bit-identical with and without the smoothing: the traffic state after 20 s of ticks is the same string, and the smoother draws no random numbers', () => {
    const w = getWorld(1)
    const go = (smooth: boolean): string => {
      const tr = spawnTraffic(1, w.routes), sm = new ShipSmoother(tun)
      const player = { x: tr.ships[0]!.x + 900, z: tr.ships[0]!.z }
      drive(tr, 60 * 20, player, w.routes, w.hash, smooth ? () => { for (const t of tr.ships) sm.update(t.id, t, steppedInFull(t, player), FRAME) } : undefined)
      return encodeTraffic(tr, 'k') + JSON.stringify(tr.ships.map((t) => [t.x, t.z, t.heading, t.speed, t.along, t.timer, t.stuckT, t.vx, t.vz]))
    }
    expect(go(true)).toBe(go(false))
  })
  it('dt = 0 (time frozen) with a changed pose: the drawn pose holds still, then glides once time runs', () => {
    const sm = new ShipSmoother(tun)
    sm.update(1, { x: 0, z: 0, heading: 0 }, false, FRAME)
    const a = sm.update(1, { x: 4, z: 0, heading: 0 }, false, 0), b = sm.update(1, { x: 4, z: 0, heading: 0 }, false, 0)
    expect(a.x).toBe(0); expect(b.x).toBe(0)
    expect(sm.update(1, { x: 4, z: 0, heading: 0 }, false, 0.25).x).toBeCloseTo(2, 6)
  })
  it('the heading wraps while gliding: across +-pi it never swings the long way round', () => {
    const sm = new ShipSmoother(tun)
    sm.update(1, { x: 0, z: 0, heading: 3.1 }, false, FRAME)
    let prev = 3.1, worst = 0
    sm.update(1, { x: 0, z: 0, heading: -3.1 }, false, 0)
    for (let i = 0; i < 40; i++) { const d = sm.update(1, { x: 0, z: 0, heading: -3.1 }, false, FRAME); worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(d.heading - prev), Math.cos(d.heading - prev)))); prev = d.heading }
    expect(worst).toBeLessThan(0.02)
  })
  it('clear() forgets every ship: a same-id ship that respawns elsewhere (within snap range) is drawn at its new pose, not glided from the old one', () => {
    const sm = new ShipSmoother(tun)
    sm.update(0, { x: 0, z: 0, heading: 0 }, false, FRAME)
    expect(sm.update(0, { x: 20, z: 0, heading: 1 }, false, FRAME).x).toBeLessThan(20) // without clear: a glide from the old pose
    sm.clear()
    expect(sm.pose(0)).toBeUndefined()
    const d = sm.update(0, { x: 20, z: 0, heading: 1 }, false, FRAME)
    expect(d).toEqual({ x: 20, z: 0, heading: 1 })
  })
})

describe('the wiring in main.ts (Q819)', () => {
  const main = readFileSync('src/main.ts', 'utf8')
  const body = (head: string): string => { const i = main.indexOf(head); return main.slice(i, main.indexOf('\n}\n', i)) }
  it('npcPlacements (colliders, minimap, trophies) are the stepped pose; fleetItems alone carries the smoothed one', () => {
    expect(main).toContain('const p = placementAt(SEED, t, t.hull)')
    expect(body('function trophyPlacesNow()')).toContain('npcPlacements[i]')
    expect(body('function trophyPlacesNow()')).not.toContain('fleetItems')
    expect(main).not.toMatch(/npcPlacements\s*=\s*[^\n]*shipSmooth/)
    for (const head of ['function hullDebugList', 'function skiffCtx']) if (main.includes(head)) expect(body(head)).not.toContain('shipSmooth')
  })
  it('the smoother is cleared where the traffic is replaced; ?smooth=off brings back the old fx gate; the saved trails never use the smoothed pose or the camera', () => {
    expect(body('function respawnTrafficForLife')).toContain('shipSmooth.clear()')
    expect(body('function setVillage(')).toContain('shipSmooth.clear()')
    expect(body('function loadScene(')).toContain('shipSmooth.clear()')
    const fx = body('function fxVessels(')
    expect(fx).toContain('SMOOTH_OFF && !steppedInFull(t, sim)')
    expect(fx).toContain('forTrails ? !steppedInFull(t, sim)')
    expect(fx).toContain('const sp = forTrails ? t :')
    expect(main).toContain('paintTrails(trails, fxVessels(true), wdt)')
  })
})
