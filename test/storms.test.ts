import { describe, expect, it } from 'vitest'
import { decodeStorms, encodeStorms, liftRegion, newStormHide, prepareStormHide, zoneGale, newStorms, regionK, sceneStorms, withRegion, spawnStormComing, spawnStormOnTop, stepStorms, stormArrival, stormGrowth, stormInSight, stormMarks, stormRadius, stormStrengthAt, stormToWarn, stormWallPuffs, warnSeconds, type Puff, type Storm, type Storms } from '../src/sim/storms.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { inRegion, linePointInto } from '../src/sim/pirateLine.ts'

const K = TUNING.storms
const WIND = { dx: 1, dz: 0 }
const P = { x: 0, z: 0 }
const mk = (o: Partial<Storm> = {}): Storm => ({ id: 1, x: 0, z: 0, dx: 1, dz: 0, speed: 10, radius: 200, age: 100, life: 300, p0: 0, p1: 0, warned: false, bornX: 0, bornZ: 0, tier: 'dust', ...o })
const withStorm = (s: Storm): Storms => ({ v: 1, list: [s], next: 1e9, rng: 12345, nextId: 2, born: 0, clock: 0, furyAt: -1 })
const none = (): Storms => ({ v: 1, list: [], next: 1e9, rng: 12345, nextId: 1, born: 0, clock: 0, furyAt: -1 })

/** Runs `days` game days in 1 s steps with a rotating wind; returns the births (centre, speed, radius, the player) and whether two were ever alive. */
function simulate(seed: number, days: number, player = P) {
  const st = newStorms(seed), births: { x: number; z: number; wx: number; wz: number; radius: number; t: number }[] = []
  let two = false
  for (let t = 0; t < days * TUNING.day.length; t++) {
    const a = t / 900, wind = { dx: Math.cos(a), dz: Math.sin(a) }
    const ev = stepStorms(st, { wind, player, spawn: true }, 1)
    if (ev.born) births.push({ x: ev.born.x, z: ev.born.z, wx: wind.dx, wz: wind.dz, radius: ev.born.radius, t })
    if (st.list.length > 1) two = true
  }
  return { st, births, two }
}

describe('storms: strength', () => {
  it('is 1 in a grown storm\'s core, falls along a ray, 0 outside, 0 with no storms', () => {
    const s = mk({ age: 150 })
    const st = withStorm(s)
    expect(stormGrowth(s)).toBe(1)
    expect(stormStrengthAt(st, 0, 0)).toBe(1)
    expect(stormStrengthAt(st, 30, 20)).toBe(1)
    let prev = 1
    for (let d = K.core; d < 400; d += 5) {
      const v = stormStrengthAt(st, 0, d) // across the heading (the shorter axis)
      expect(v).toBeLessThanOrEqual(prev + 1e-12)
      prev = v
    }
    expect(stormStrengthAt(st, 0, 400)).toBe(0)
    expect(stormStrengthAt(st, 1000, 0)).toBe(0)
    expect(stormStrengthAt(none(), 0, 0)).toBe(0)
  })
})

describe('storms: lifecycle and movement', () => {
  it('k is 0 at birth, 1 after the grow share, 0 at the end of life; the storm is removed once, with died fired once', () => {
    const s = mk({ age: 0, life: 200 })
    expect(stormGrowth(s)).toBe(0)
    expect(stormRadius(s)).toBeCloseTo(s.radius / 2)
    s.age = K.grow * s.life
    expect(stormGrowth(s)).toBeCloseTo(1)
    s.age = s.life
    expect(stormGrowth(s)).toBe(0)
    const st = withStorm(mk({ age: 0, life: 50 }))
    let died = 0
    for (let t = 0; t < 80; t++) { if (stepStorms(st, { wind: WIND, player: P, spawn: false }, 1).died) died++ }
    expect(died).toBe(1)
    expect(st.list.length).toBe(0)
  })
  it('moves at its own speed; a 90 degree wind change turns it at most turn x t and never reverses', () => {
    const st = withStorm(mk({ speed: 12, life: 1e6, age: 0, x: -1000 }))
    const s = st.list[0]!
    for (let t = 0; t < 100; t++) stepStorms(st, { wind: { dx: 0, dz: 1 }, player: { x: -1000, z: 0 }, spawn: false }, 1)
    expect(Math.hypot(s.x + 1000, s.z)).toBeGreaterThan(0)
    const turned = Math.atan2(s.dz, s.dx)
    expect(turned).toBeGreaterThan(0)
    expect(turned).toBeLessThanOrEqual(K.turn * 100 + 1e-9)
    expect(s.dx).toBeGreaterThan(0)
    expect(Math.hypot(s.dx, s.dz)).toBeCloseTo(1, 9)
    // path length = speed x time (it moves along a slowly bending line)
    const st2 = withStorm(mk({ speed: 12, life: 1e6, age: 0 }))
    for (let t = 0; t < 10; t++) stepStorms(st2, { wind: WIND, player: P, spawn: false }, 1)
    expect(st2.list[0]!.x).toBeCloseTo(120, 6)
  })
  it('a storm beyond farKill is removed', () => {
    const st = withStorm(mk({ x: K.farKill + 100, life: 1e6, age: 0 }))
    expect(stepStorms(st, { wind: WIND, player: P, spawn: false }, 1).died).toBeDefined()
  })
})

describe('storms: the spawner', () => {
  const run = simulate(7, 10)
  it('births about one a day, never two alive, every one upwind and with its edge at least spawnClear away; same seed = same births', () => {
    expect(run.births.length).toBeGreaterThanOrEqual(8)
    expect(run.births.length).toBeLessThanOrEqual(13)
    expect(run.two).toBe(false)
    for (const b of run.births) {
      expect(b.x * b.wx + b.z * b.wz).toBeLessThan(0)
      expect(Math.hypot(b.x, b.z) - b.radius * K.elong).toBeGreaterThanOrEqual(K.spawnClear - 1e-6)
    }
    expect(simulate(7, 10).births).toEqual(run.births)
    expect(simulate(8, 10).births).not.toEqual(run.births)
  })
  it('does not birth with spawn false, or before firstDelay', () => {
    const st = newStorms(1)
    for (let t = 0; t < 2000; t++) stepStorms(st, { wind: WIND, player: P, spawn: false }, 1)
    expect(st.list.length).toBe(0)
    const st2 = newStorms(1)
    for (let t = 0; t < K.firstDelay - 2; t++) stepStorms(st2, { wind: WIND, player: P, spawn: true }, 1)
    expect(st2.list.length).toBe(0)
  })
  it('aim: over 40 seeds at least half reach a still player and at least one misses', () => {
    let hit = 0, miss = 0
    for (let seed = 1; seed <= 40; seed++) {
      const st = newStorms(seed)
      let born: Storm | undefined
      for (let t = 0; t < 2000 && !born; t++) born = stepStorms(st, { wind: WIND, player: P, spawn: true }, 1).born
      expect(born).toBeDefined()
      let reached = false
      for (let t = 0; t < 1000 && st.list.length; t++) {
        stepStorms(st, { wind: WIND, player: P, spawn: false }, 1)
        if (stormStrengthAt(st, 0, 0) > 0.05) { reached = true; break }
      }
      if (reached) hit++; else miss++
    }
    expect(hit).toBeGreaterThanOrEqual(20)
    expect(miss).toBeGreaterThanOrEqual(1)
  })
  it('save at step N, load, continue: identical births', () => {
    const wind = (t: number) => ({ dx: Math.cos(t / 700), dz: Math.sin(t / 700) })
    const a = newStorms(3), seen: string[] = []
    const stepTo = (st: Storms, from: number, to: number, log: string[]) => { for (let t = from; t < to; t++) { const ev = stepStorms(st, { wind: wind(t), player: P, spawn: true }, 1); if (ev.born) log.push(JSON.stringify([t, ev.born.x, ev.born.z, ev.born.speed])) } }
    stepTo(a, 0, 1500, seen)
    const b = decodeStorms(encodeStorms(a))!
    expect(b).toEqual(a)
    const la: string[] = [], lb: string[] = []
    stepTo(a, 1500, 6000, la); stepTo(b, 1500, 6000, lb)
    expect(la.length).toBeGreaterThan(3)
    expect(lb).toEqual(la)
  })
})

describe('storms: the warning', () => {
  it('is quiet until the arrival is within warnSeconds, then fires once', () => {
    expect(warnSeconds()).toBe(40)
    const st = withStorm(mk({ x: -2000, speed: 10, radius: 100, age: 80, life: 600 }))
    let fired = 0, firstAt = -1
    for (let t = 0; t < 250; t++) {
      stepStorms(st, { wind: WIND, player: P, spawn: false }, 1)
      const w = stormToWarn(st, 0, 0)
      if (w) { fired++; if (firstAt < 0) firstAt = t; expect(w.dir).toBe('W'); expect(w.storm.warned).toBe(true) }
    }
    expect(fired).toBe(1)
    expect(stormArrival(withStorm(mk({ x: -2000 })), 0, 0, 40)).toBe(Infinity)
    expect(firstAt).toBeGreaterThan(50)
  })
  it('a storm already over the player warns at once with here true', () => {
    const st = withStorm(mk({ age: 100 }))
    const w = stormToWarn(st, 0, 0)!
    expect(w.here).toBe(true)
  })
})

describe('storms: debug spawns', () => {
  it('spawnStormComing: none at the player now, warns later, arrives within warn + debugLead + 15 s; replaces a live storm', () => {
    const st = withStorm(mk({ x: 50 }))
    const s = spawnStormComing(st, P, WIND)
    expect(st.list).toEqual([s])
    expect(stormStrengthAt(st, 0, 0)).toBe(0)
    expect(stormToWarn(st, 0, 0)).toBeUndefined() // (warn + debugLead s away: not yet)
    let t = 0, w = false, reached = -1
    for (; t < 200 && reached < 0; t++) {
      stepStorms(st, { wind: WIND, player: P, spawn: false }, 1)
      if (!w && stormToWarn(st, 0, 0)) w = true
      if (stormStrengthAt(st, 0, 0) > 0) reached = t
    }
    expect(w).toBe(true)
    expect(reached).toBeGreaterThan(0)
    expect(reached).toBeLessThanOrEqual(warnSeconds() + K.debugLead + 15)
  })
  it('spawnStormOnTop: at least 0.9 at once, no warning; replaces a live storm', () => {
    const st = withStorm(mk({ x: 900 }))
    const s = spawnStormOnTop(st, 5, 6, WIND)
    expect(st.list).toEqual([s])
    expect(stormStrengthAt(st, 5, 6)).toBeGreaterThanOrEqual(0.9)
    expect(stormToWarn(st, 5, 6)).toBeUndefined()
  })
  it('sceneStorms builds both scene kinds', () => {
    expect(stormStrengthAt(sceneStorms(1, 'inside', P, WIND), 0, 0)).toBeGreaterThanOrEqual(0.9)
    const c = sceneStorms(1, 'coming', P, WIND)
    expect(c.list.length).toBe(1)
    expect(stormStrengthAt(c, 0, 0)).toBe(0)
  })
})

describe('storms: sight and outline', () => {
  it('a mark inside range, none outside, thick dust shrinks the range; inside counts', () => {
    const s = mk({ age: 150, x: 0, z: 0 })
    const st = withStorm(s)
    expect(stormInSight(s, 0, 0, 1)).toBe(true)
    expect(stormMarks(st, 0, 0, 0).length).toBe(1)
    expect(stormInSight(s, -(K.sight + s.radius * K.elong + 50), 0, 0)).toBe(false)
    expect(stormMarks(st, -(K.sight + s.radius * K.elong + 50), 0, 0).length).toBe(0)
    const x = -(s.radius * K.elong * (1 + 0.15) + K.sight * 0.8)
    expect(stormInSight(s, x, 0, 0)).toBe(true)
    expect(stormInSight(s, x, 0, 1)).toBe(false)
  })
  it('the outline has `outline` points: just inside each is > 0, just outside is 0', () => {
    const s = mk({ age: 150, p0: 1.1, p1: 2.3 })
    const st = withStorm(s)
    const m = stormMarks(st, 0, 0, 0)[0]!
    expect(m.pts.length).toBe(2 * K.outline)
    for (let i = 0; i < K.outline; i++) {
      const x = m.pts[2 * i]!, z = m.pts[2 * i + 1]!
      const f = 0.99, g = 1.01
      expect(stormStrengthAt(st, s.x + (x - s.x) * f, s.z + (z - s.z) * f)).toBeGreaterThan(0)
      expect(stormStrengthAt(st, s.x + (x - s.x) * g, s.z + (z - s.z) * g)).toBe(0)
    }
  })
  it('stormMarks reuses its arrays', () => {
    const st = withStorm(mk({ age: 150 }))
    const a = stormMarks(st, 0, 0, 0), b = stormMarks(st, 1, 1, 0)
    expect(a).toBe(b)
    expect(a[0]).toBe(b[0])
    expect(a[0]!.pts).toBe(b[0]!.pts)
  })
})

describe('storms: the wall', () => {
  it('puffs sit on the edge facing the camera; none inside or beyond wallRange; the objects are reused', () => {
    const s = mk({ age: 150 })
    const st = withStorm(s)
    const out: Puff[] = []
    const cam = -(s.radius * K.elong + 300)
    const r = stormWallPuffs(st, cam, 0, 10, K.wallPuffs, out)
    expect(r).toBe(out)
    expect(r.length).toBeLessThanOrEqual(K.wallPuffs); expect(r.length).toBeGreaterThanOrEqual(K.wallPuffs - Math.round(K.wallRows)) // (whole columns in the arc)
    for (const p of r) { expect(p.x).toBeGreaterThan(cam - 40); expect(p.x).toBeLessThan(0.1); expect(p.y).toBeGreaterThan(10); expect(p.alpha).toBeGreaterThan(0) }
    const first = r[0]
    stormWallPuffs(st, cam, 0, 10, K.wallPuffs, out)
    expect(out[0]).toBe(first)
    expect(stormWallPuffs(st, 0, 0, 0, K.wallPuffs, out).length).toBe(0)
    expect(stormWallPuffs(st, -(K.wallRange + s.radius * 3), 0, 0, K.wallPuffs, out).length).toBe(0)
  })
})

describe('storms: the wall is FIXED in the world (Q736: the planes turned with the camera)', () => {
  const key = (p: Puff): string => `${p.x.toFixed(6)},${p.y.toFixed(6)},${p.z.toFixed(6)},${p.size.toFixed(6)},${p.tx.toFixed(6)},${p.tz.toFixed(6)}`
  it('moving the camera neither moves nor turns a puff: the puffs seen from both places are the same quads (only which ones, and their fade, change)', () => {
    const s = mk({ age: 150 }), st = withStorm(s), R = s.radius * K.elong
    const a = stormWallPuffs(st, -(R + 200), 0, 10, K.wallPuffs, []).map(key)
    const b = new Set(stormWallPuffs(st, -(R + 200) + 30, 40, 10, K.wallPuffs, []).map(key))
    const shared = a.filter((k) => b.has(k)).length
    expect(shared).toBeGreaterThan(a.length * 0.6)
  })
  it('across the wrap (camera on the +x side, facing angle near pi) the set stays stable too; each column stands on the ground at its own slot; fewer puffs than a column = no wall', () => {
    const s = mk({ age: 150 }), st = withStorm(s), R = s.radius * K.elong
    const a = stormWallPuffs(st, R + 200, 0, 10, K.wallPuffs, []).map(key)
    expect(a.length).toBeGreaterThan(0)
    const b = new Set(stormWallPuffs(st, R + 200 - 20, 30, 10, K.wallPuffs, []).map(key))
    expect(a.filter((k) => b.has(k)).length).toBeGreaterThan(a.length * 0.6)
    const ground = (x: number, z: number): number => 0.05 * x + 0.02 * z
    const flat = stormWallPuffs(st, -(R + 200), 0, 0, K.wallPuffs, []).map((p) => ({ ...p }))
    const hilly = stormWallPuffs(st, -(R + 200), 0, ground, K.wallPuffs, [])
    const rows = Math.round(K.wallRows)
    for (let i = 0; i < hilly.length; i += rows) { // the base of each column: the ground at its slot, not at the camera (the same for every row of it)
      for (let r = 1; r < rows; r++) expect(hilly[i + r]!.y - flat[i + r]!.y).toBeCloseTo(hilly[i]!.y - flat[i]!.y, 9)
      expect(hilly[i]!.y - flat[i]!.y).not.toBeCloseTo(ground(-(R + 200), 0), 3)
    }
    expect(stormWallPuffs(st, -(R + 200), 0, 10, rows - 1, []).length).toBe(0)
  })
  it('each puff lies along the edge: its direction is horizontal, unit, and at right angles to the way out from the centre (within the wobble)', () => {
    const s = mk({ age: 150 }), st = withStorm(s)
    for (const p of stormWallPuffs(st, -(s.radius * K.elong + 200), 0, 10, K.wallPuffs, [])) {
      expect(Math.hypot(p.tx, p.tz)).toBeCloseTo(1, 9)
      const ox = p.x - s.x, oz = p.z - s.z, dot = (ox * p.tx + oz * p.tz) / Math.hypot(ox, oz)
      expect(Math.abs(dot)).toBeLessThan(0.6)
    }
  })
  it('the perpetual storm wall: fixed too (columns at fixed places along its line)', () => {
    const st = withRegion(none(), 1), r = st.region!
    const mid: [number, number] = [0, 0], nxt: [number, number] = [0, 0]
    linePointInto(r, r.length / 2, mid); linePointInto(r, r.length / 2 + 5, nxt)
    let nx = -(nxt[1] - mid[1]), nz = nxt[0] - mid[0]; const l = Math.hypot(nx, nz); nx /= l; nz /= l
    if (inRegion(r, mid[0] + nx * 50, mid[1] + nz * 50)) { nx = -nx; nz = -nz } // (outside the region)
    const camA = [mid[0] + nx * 200, mid[1] + nz * 200] as const, camB = [camA[0] + (nxt[0] - mid[0]) * 4, camA[1] + (nxt[1] - mid[1]) * 4] as const
    const a = stormWallPuffs(st, camA[0], camA[1], 10, K.wallPuffs, []).map(key)
    expect(a.length).toBeGreaterThan(0)
    const b = new Set(stormWallPuffs(st, camB[0], camB[1], 10, K.wallPuffs, []).map(key))
    expect(a.filter((k) => b.has(k)).length).toBeGreaterThan(a.length * 0.6)
  })
})

describe('Q768: the perpetual storm lifts (both lighthouses lit)', () => {
  it('regionFade scales its strength and its wall puffs; at 0 nothing is left; liftRegion removes it for good', () => {
    const st = withRegion(newStorms(1), 1), r = st.region!
    const mid: [number, number] = [0, 0], nxt: [number, number] = [0, 0]
    linePointInto(r, r.length / 2, mid); linePointInto(r, r.length / 2 + 5, nxt)
    let nx = -(nxt[1] - mid[1]), nz = nxt[0] - mid[0]; const l = Math.hypot(nx, nz); nx /= l; nz /= l
    if (!inRegion(r, mid[0] + nx * 100, mid[1] + nz * 100)) { nx = -nx; nz = -nz }
    const ix = mid[0] + nx * 100, iz = mid[1] + nz * 100, ox = mid[0] - nx * 200, oz = mid[1] - nz * 200 // (deep inside; outside, facing the wall)
    expect(regionK(st)).toBe(1); expect(stormStrengthAt(st, ix, iz)).toBeCloseTo(1, 6)
    const full = stormWallPuffs(st, ox, oz, 10, K.wallPuffs, []).map((p) => p.alpha)
    st.regionFade = 0.25
    expect(stormStrengthAt(st, ix, iz)).toBeCloseTo(0.25, 6)
    const faded = stormWallPuffs(st, ox, oz, 10, K.wallPuffs, []).map((p) => p.alpha)
    expect(faded.length).toBe(full.length); faded.forEach((a, i) => expect(a).toBeCloseTo(full[i]! * 0.25, 9))
    st.regionFade = 0
    expect(stormStrengthAt(st, ix, iz)).toBe(0); expect(stormWallPuffs(st, ox, oz, 10, K.wallPuffs, [])).toHaveLength(0)
    st.regionFade = 0.4
    expect(decodeStorms(encodeStorms(st))!.regionFade).toBeUndefined() // (not saved: a lifted world has no region at load)
    const g = zoneGale(st, ix, iz, "sailboat", undefined, { s: 0, dx: 0, dz: 0 }); expect(g?.s ?? 0).toBeCloseTo(0.4, 6) // (the sailboat's zone wind fades with it)
    const h = newStormHide(); prepareStormHide(h, st, ox, oz, ox, oz); expect(h.region).toBeUndefined() // (below half: nothing is hidden any more, and no map outline)
    expect(stormMarks(st, ox, oz, 0).some((m) => m.sev === 2)).toBe(false)
    st.regionFade = 0.6; prepareStormHide(h, st, ox, oz, ox, oz); expect(h.region).toBe(st.region)
    liftRegion(st)
    expect(st.region).toBeUndefined(); expect(regionK(st)).toBe(1); expect(stormStrengthAt(st, ix, iz)).toBe(0)
  })
})

describe('storms: the wall seen from outside (Q558 S1 / Q580)', () => {
  const base = (): { st: Storms; s: Storm; cam: number } => { const s = mk({ age: 150, life: 400 }); return { st: withStorm(s), s, cam: -(s.radius * K.elong + 300) } }
  const keep = (a: readonly Puff[]): Puff[] => a.map((p) => ({ ...p }))
  it('more, taller rows than before: wallRows rows, the heights climb with the row, shades differ (dark foot, light top)', () => {
    const { st, cam } = base()
    const r = stormWallPuffs(st, cam, 0, 10, K.wallPuffs, [])
    expect(r.length).toBe(K.wallPuffs)
    const rows = Math.round(K.wallRows), foot = r.filter((_, j) => j % rows === 0), top = r.filter((_, j) => j % rows === rows - 1)
    const mean = (a: Puff[], f: (p: Puff) => number): number => a.reduce((n, p) => n + f(p), 0) / a.length
    expect(mean(top, (p) => p.y)).toBeGreaterThan(mean(foot, (p) => p.y) + 1.5 * K.wallSize)
    expect(mean(top, (p) => p.shade)).toBeGreaterThan(mean(foot, (p) => p.shade) + 0.3)
    for (const p of r) { expect(p.shade).toBeGreaterThanOrEqual(0); expect(p.shade).toBeLessThanOrEqual(1) }
  })
  it('rolls with the storm\'s simulated age (positions, sizes and shades change with it), not with anything else', () => {
    const { st, s, cam } = base()
    const a = keep(stormWallPuffs(st, cam, 0, 10, K.wallPuffs, []))
    s.age = 160 // (still fully grown: the same storm 10 s older)
    const b = keep(stormWallPuffs(st, cam, 0, 10, K.wallPuffs, []))
    const same = keep(stormWallPuffs(st, cam, 0, 10, K.wallPuffs, []))
    expect(same).toEqual(b) // (a pure function of the storm: the same age gives the same wall)
    expect(b.some((p, i) => Math.hypot(p.x - a[i]!.x, p.z - a[i]!.z) > 0.5)).toBe(true)
    expect(b.some((p, i) => Math.abs(p.shade - a[i]!.shade) > 0.01)).toBe(true)
    expect(b.some((p, i) => Math.abs(p.size - a[i]!.size) > 0.01)).toBe(true)
  })
  it('with a view, puffs beyond the shell sit ON it with their angular size kept; all of them stay inside the fog start', () => {
    const { st, cam } = base()
    const plain = keep(stormWallPuffs(st, cam, 0, 10, K.wallPuffs, []))
    const view = { camY: 12, shell: 50 }
    const r = stormWallPuffs(st, cam, 0, 10, K.wallPuffs, [], view)
    expect(r.length).toBe(plain.length)
    r.forEach((p, i) => {
      const d = Math.hypot(p.x - cam, p.y - view.camY, p.z), q = plain[i]!, d0 = Math.hypot(q.x - cam, q.y - view.camY, q.z)
      expect(d).toBeLessThanOrEqual(view.shell + 1e-6)
      if (d0 > view.shell) { expect(d).toBeCloseTo(view.shell, 6); expect(p.size / d).toBeCloseTo(q.size / d0, 9) }
      expect(p.alpha).toBeCloseTo(q.alpha, 12)
    })
    expect(r.filter((p) => Math.hypot(p.x - cam, p.y - view.camY, p.z) > view.shell - 1e-6).length).toBeGreaterThan(r.length * 0.9) // (a wall 600 m away is on the shell)
  })
  it('the number of puffs is capped by the count asked for, one list for any number of storms; none inside', () => {
    const { st, s, cam } = base()
    st.list.push({ ...s, id: 2, z: 900 })
    expect(stormWallPuffs(st, cam, 0, 10, 12, []).length).toBeLessThanOrEqual(24)
    expect(stormWallPuffs(st, 0, 0, 10, 12, []).length).toBeLessThanOrEqual(12) // (inside the first; the second may still show)
    expect(stormWallPuffs(withStorm(s), 0, 0, 10, 12, []).length).toBe(0)
  })
  it('the perpetual region storm\'s wall rolls with its own age counter, which only stepStorms advances (and not the clock)', () => {
    const st = withRegion(newStorms(1), 1)
    expect(st.regionAge).toBeUndefined()
    stepStorms(st, { wind: WIND, player: P, spawn: false }, 0)
    expect(st.regionAge).toBeUndefined() // (time frozen: no age)
    stepStorms(st, { wind: WIND, player: P, spawn: false }, 2.5)
    stepStorms(st, { wind: WIND, player: P, spawn: false }, 2.5)
    expect(st.regionAge).toBeCloseTo(5, 9)
    expect(decodeStorms(encodeStorms(st))!.regionAge).toBeUndefined() // (not saved: a fixed fact of the seed)
  })
  it('the wall scene: a grown storm dead ahead with its near edge about 200 m away (Q733), coming at the player', () => {
    const st = sceneStorms(1, 'wall', P, { dx: 1, dz: 0 }) // wind toward +x: the storm is upwind, at -x
    const s = st.list[0]!
    expect(stormGrowth(s)).toBeCloseTo(1, 6)
    expect(s.x).toBeLessThan(-150); expect(Math.abs(s.z)).toBeLessThan(1); expect(s.dx).toBeCloseTo(1, 9)
    expect(stormStrengthAt(st, 0, 0)).toBe(0)
    expect(stormInSight(s, 0, 0, 0)).toBe(true)
    expect(stormWallPuffs(st, 0, 0, 0, K.wallPuffs, []).length).toBeGreaterThanOrEqual(K.wallPuffs - Math.round(K.wallRows))
    // the near edge is 200 m off (exactly: strength 0 at 180 m upwind, a little at 220 m) whatever the wobble of this seed's edge
    expect(stormStrengthAt(st, -180, 0)).toBe(0)
    expect(stormStrengthAt(st, -220, 0)).toBeGreaterThan(0)
    for (const seed of [2, 3, 4, 5, 6]) { const q = sceneStorms(seed, 'wall', P, { dx: 1, dz: 0 }); expect(stormStrengthAt(q, -195, 0), `seed ${seed}`).toBe(0); expect(stormStrengthAt(q, -205, 0), `seed ${seed}`).toBeGreaterThan(0) }
  })
})

describe('storms: Q558 S1 pace (Pavel: slower and longer, a still ship inside within 1-2 minutes)', () => {
  it('born storms that hit a STILL player (aimed within 1.6 radii: about half do) are over them well within their life, and last long enough to sit in', () => {
    const player = P, wind = { dx: 1, dz: 0 }
    let hit = 0
    const insides: number[] = []
    for (let seed = 1; seed <= 60; seed++) {
      const st = newStorms(seed)
      const s = stepStorms(st, { wind, player, spawn: true }, K.firstDelay + 1).born!
      expect(s).toBeDefined()
      if (s.tier === 'squall') continue // (Q558 S5: a Squall is smaller, shorter and 0.6 strong at most: this is the Dust storm's pace)
      let t = 0, inside = 0, first = -1, warnedAt = -1, edgeAt = -1
      for (; t < s.life && st.list.length; t++) {
        stepStorms(st, { wind, player, spawn: false }, 1)
        if (warnedAt < 0 && stormToWarn(st, 0, 0)) warnedAt = t
        const v = stormStrengthAt(st, 0, 0)
        if (edgeAt < 0 && v > 0.05) edgeAt = t
        if (v > 0.5) { inside++; if (first < 0) first = t }
      }
      if (first < 0) continue
      expect(edgeAt - warnedAt, `seed ${seed}: the warning still comes about warnSeconds (${warnSeconds()} s) before it reaches you, at the slower speeds and the 500 m spawnClear`).toBeGreaterThanOrEqual(warnSeconds() - 4)
      expect(edgeAt - warnedAt, `seed ${seed}`).toBeLessThanOrEqual(warnSeconds() + 1)
      hit++
      expect(first, `seed ${seed}`).toBeLessThan(0.6 * s.life) // arrives after about a minute or two, not at the end of its life
      insides.push(inside)
    }
    expect(hit).toBeGreaterThanOrEqual(5)
    expect(Math.max(...insides)).toBeGreaterThanOrEqual(60) // (a storm that hits square keeps a still ship above half strength for a minute or more: slower and longer)
  })
})

describe('storms: save', () => {
  it('round trips; bad text or another version gives undefined', () => {
    const st = withStorm(mk({ warned: true, age: 77.123456 }))
    st.next = 123.456
    expect(decodeStorms(encodeStorms(st))).toEqual(st)
    expect(decodeStorms(encodeStorms(none()))).toEqual(none())
    expect(decodeStorms(null)).toBeUndefined()
    expect(decodeStorms('')).toBeUndefined()
    expect(decodeStorms('not json')).toBeUndefined()
    expect(decodeStorms('[2,1,1,1,[]]')).toBeUndefined()
    expect(decodeStorms('[1,1,0,1,[]]')).toBeUndefined()
    expect(decodeStorms('[1,1,5,1,[[1,0,0,1,0,10,100,0,0,0,0,0,0,0]]]')).toBeUndefined() // life 0
    expect(decodeStorms('[1,1,5,1,[[1,0,0,1]]]')).toBeUndefined()
  })

  it('Q831: the wall rises and falls smoothly as the storm crosses uneven ground, every puff together', () => {
    const hilly = (x: number, z: number): number => 20 * Math.sin(x / 37) + 15 * Math.cos(z / 23) + (Math.floor(x / 50) % 2) * 12 // (rough: steps and ridges)
    const s = mk({ age: 150 })
    const st = withStorm(s)
    const out: Puff[] = []
    const cam = -(s.radius * K.elong + 300)
    let prev: number[] | undefined
    for (let t = 0; t < 120; t++) {
      s.x = t * 7 // the storm moves 7 m per step over the ground
      stormWallPuffs(st, cam, 0, hilly, K.wallPuffs, out)
      const ys = out.map((p) => p.y)
      if (prev && prev.length === ys.length) for (let i = 0; i < ys.length; i++) expect(Math.abs(ys[i]! - prev[i]!)).toBeLessThan(0.5) // (bounded rate: the ground itself steps 12 m)
      prev = ys
    }
    // one base for the whole storm: two columns' bottom rows share the same height, up to their own size and roll
    const rows = Math.round(K.wallRows)
    const base = out.filter((_, i) => i % rows === 0).map((p) => p.y - p.size * 0.05)
    expect(Math.max(...base) - Math.min(...base)).toBeLessThan(1e-6)
  })
})
