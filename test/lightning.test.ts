// Q558 S5 / Q452 (Pavel, 2026-11-27): the Fury's lightning (the schedule, the ring, the bolt, the hit, the sounds) and its drawing's pure parts.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lightningRand, newLightning, stepLightning, stormHull, type Lightning } from '../src/sim/lightning.ts'
import { coreSpot, stormStrengthAt, type Storm, type Storms } from '../src/sim/storms.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { BOLT_LIFE, boltGlow, ringGlow } from '../src/render/lightning.ts'
import { strikeBursts, strikeLevel } from '../src/audio/lightningSound.ts'
import { tossOf } from '../src/render/traffic.ts'

const K = TUNING.fury
const fury = (o: Partial<Storm> = {}): Storm => ({ id: 3, x: 0, z: 0, dx: 1, dz: 0, speed: 6, radius: 400, age: 400, life: 800, p0: 0, p1: 0, warned: true, bornX: 0, bornZ: 0, tier: 'fury', ...o })
const world = (...list: Storm[]): Storms => ({ v: 1, list, next: 1e9, rng: 5, nextId: 9, born: 5, clock: 0, furyAt: -1 })

/** Runs `seconds` in 0.1 s steps; returns every ring (time it appeared) and every bolt (time it fell), and the hits. */
function run(L: Lightning, st: Storms, seconds: number, ship?: { x: number; z: number }) {
  const rings: { id: number; x: number; z: number; at: number }[] = [], bolts: { id: number; at: number }[] = []
  let hits = 0
  for (let i = 0; i < seconds * 10; i++) {
    const ev = stepLightning(L, st, 0.1, ship), t = (i + 1) / 10
    for (const w of ev.warned) rings.push({ id: w.id, x: w.x, z: w.z, at: t })
    for (const b of ev.struck) bolts.push({ id: b.id, at: t })
    if (ev.hit) hits++
  }
  return { rings, bolts, hits }
}

describe('Q558 S5: lightning schedule', () => {
  it('a strike every 4-8 s, in the core only, each bolt 2 s after its ring', () => {
    const st = world(fury()), L = newLightning(), r = run(L, st, 400)
    expect(r.rings.length).toBeGreaterThan(40)
    for (let i = 1; i < r.rings.length; i++) { const g = r.rings[i]!.at - r.rings[i - 1]!.at; expect(g).toBeGreaterThanOrEqual(K.gapMin - 0.11); expect(g).toBeLessThanOrEqual(K.gapMax + 0.11) }
    for (const ring of r.rings) {
      expect(stormStrengthAt(st, ring.x, ring.z), `ring ${ring.id} at ${ring.x.toFixed(0)}, ${ring.z.toFixed(0)}`).toBeGreaterThanOrEqual(K.core)
      const bolt = r.bolts.find((b) => b.id === ring.id)
      if (bolt) expect(bolt.at - ring.at).toBeCloseTo(K.ringTime, 0)
    }
    expect(new Set(r.rings.map((q) => q.id)).size).toBe(r.rings.length)
  })
  it('strikes are not aimed at the player: over many strikes they land all over the core', () => {
    const st = world(fury()), L = newLightning(), r = run(L, st, 2000, { x: 0, z: 0 })
    const near = r.rings.filter((q) => Math.hypot(q.x, q.z) < 3 * K.ringRadius).length
    expect(near / r.rings.length).toBeLessThan(0.15)
    const xs = r.rings.map((q) => q.x), zs = r.rings.map((q) => q.z)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(300); expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(200)
  })
  it('only a Fury throws lightning, and only while it is grown to its core; none without a storm', () => {
    for (const tier of ['squall', 'dust', 'haboob'] as const) expect(run(newLightning(), world(fury({ tier })), 120).rings.length).toBe(0)
    expect(run(newLightning(), world(fury({ age: 5 })), 120).rings.length).toBe(0)
    expect(run(newLightning(), world(), 120).rings.length).toBe(0)
  })
  it('is repeatable (the same storm id gives the same strikes) and the rings are gone with the storm', () => {
    const a = run(newLightning(), world(fury()), 60), b = run(newLightning(), world(fury()), 60)
    expect(b.rings).toEqual(a.rings)
    const L = newLightning(), st = world(fury())
    run(L, st, 8)
    st.list.length = 0
    stepLightning(L, st, 0.1, undefined)
    expect(L.rings.length).toBe(0)
  })
  it('a time freeze (dt 0) schedules nothing', () => {
    const L = newLightning(), st = world(fury())
    for (let i = 0; i < 100; i++) { const ev = stepLightning(L, st, 0, undefined); expect(ev.warned.length + ev.struck.length).toBe(0) }
  })
})

describe('Q558 S5: a strike\'s hit', () => {
  it('hits a ship inside the ring when the bolt falls, not one outside it, and none when nothing can be struck', () => {
    const st = world(fury())
    const probe = run(newLightning(), st, 20), ring = probe.rings[0]!
    const check = (dx: number, dz: number, ship = true): number => run(newLightning(), st, 20, ship ? { x: ring.x + dx, z: ring.z + dz } : undefined).hits
    expect(check(K.ringRadius - 1, 0)).toBeGreaterThanOrEqual(1)
    expect(check(K.ringRadius + 2, 0)).toBe(0)
    expect(check(0, 0, false)).toBe(0)
  })
  it('the hull loses points but never goes below 1', () => {
    expect(stormHull(6, K.strikeHit)).toBe(5); expect(stormHull(6, K.hullHit)).toBe(4)
    expect(stormHull(2, K.hullHit)).toBe(1); expect(stormHull(1, K.hullHit)).toBe(1); expect(stormHull(1, K.strikeHit)).toBe(1)
    expect(stormHull(3, 10)).toBe(1)
  })
  it('main.ts: a hit costs only a SHIP tier\'s hull, and only while furyOk (the stormwind\'s exclusions); the NPC fleet is never touched', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/stepLightning\(lightning, storms, dt, live && furyOk\(\) \? sim : undefined\)/)
    expect(src).toMatch(/if \(ev\.hit\) \{ if \(hasHull\(playerVessel\) && !devNow\(\)\.attack\) playerHull = stormHull\(playerHull, TUNING\.fury\.strikeHit\)/)
    const ok = /const furyOk = \(\): boolean => ([^\n]+\n[^\n]+)/.exec(src)![1]!
    for (const need of ['stormsOn', 'blackout', 'shipKin()', 'vig', 'buildScene()', 'anyCine()', 'anyMenu()', '!fight', '!race', 'freeze.frozen', "trainDock.phase === 'idle'", "dock.phase === 'idle'"]) expect(ok, need).toContain(need.replace(/^!/, ''))
    const tr = readFileSync('src/render/traffic.ts', 'utf8')
    expect(tr).toMatch(/ownBoat = it\.id === 'player'/); expect(tr).toMatch(/if \(toss && !ownBoat\)/) // (the player's own dinghy / sailboat is never tossed)
    expect(src).toMatch(/setStormToss\(furyShaking \? furyShakeAt : undefined, simTime\)/) // (one closure, none per frame)
    expect(tr).not.toMatch(/hull\s*-=|playerHull|stormHull/) // (the toss is visual only)
  })
})

describe('Q558 S5: coreSpot', () => {
  it('always lands in the core of a grown Fury, and on the centre of a Fury too small to have one', () => {
    let n = 1; const rnd = (): number => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296 }
    const f = fury()
    for (let i = 0; i < 200; i++) { const p = coreSpot(f, rnd); expect(stormStrengthAt(world(f), p.x, p.z)).toBeGreaterThanOrEqual(K.core) }
    expect(coreSpot(fury({ age: 2 }), rnd)).toEqual({ x: 0, z: 0 })
  })
  it('lightningRand gives floats in [0, 1) and never gets stuck', () => {
    const L = newLightning(); const seen = new Set<number>()
    for (let i = 0; i < 1000; i++) { const u = lightningRand(L); expect(u).toBeGreaterThanOrEqual(0); expect(u).toBeLessThan(1); seen.add(u) }
    expect(seen.size).toBeGreaterThan(990)
  })
})

describe('Q558 S5: how it looks and sounds', () => {
  it('the ring fades in, blinks and is lit all the way to the bolt (0 the instant it appears)', () => {
    expect(ringGlow(K.ringTime)).toBe(0)
    const lit = [1.9, 1.5, 1.0, 0.5, 0.1].map((t) => ringGlow(t))
    for (const v of lit) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
    expect(Math.max(...lit)).toBeGreaterThan(0.5)
  })
  it('the ring never blinks: after its fade-in it only brightens (no oscillation, so nothing flickers faster than 3 Hz)', () => {
    const v: number[] = []
    for (let e = 0; e <= K.ringTime + 1e-9; e += 0.01) v.push(ringGlow(K.ringTime - e))
    let turns = 0
    for (let i = 2; i < v.length; i++) if (Math.sign(v[i]! - v[i - 1]!) * Math.sign(v[i - 1]! - v[i - 2]!) < 0) turns++
    expect(turns).toBe(0) // (no direction change at all: at most the one smooth rise)
    expect(turns / K.ringTime).toBeLessThan(3 * 2) // (a Hz is two direction changes: far under 3 Hz)
    expect(v[v.length - 1]).toBeLessThanOrEqual(1)
  })
  it('main.ts: time-lapses make no lightning sound, bolt or flash (live is false from worldTick, the waiting line and the train catch-up)', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/function stepFuryLightning\(dt: number, live: boolean\)/)
    expect(src).toMatch(/stepLightning\(lightning, storms, dt, live && furyOk\(\) \? sim : undefined\)/)
    expect(src).toMatch(/updateTraffic\(dt\)\n  stepDustStorms\(dt, false\)/)
    expect(src).toMatch(/stepDustStorms\(wdt, !blackout && dock\.phase !== 'waiting' && !trainLapsing\(trainDock\)\)/)
    const body = /function stepFuryLightning[\s\S]*?\n}\n/.exec(src)![0]
    expect(body).toMatch(/if \(live\) audio\.strike\('crackle'/); expect(body).toMatch(/if \(!live\) continue\n[\s\S]*audio\.strike\('thunder'[\s\S]*bolts\.push[\s\S]*flashK =/)
  })
  it('the lightning random draw is lightningRand (no clash with the renderer\'s drawLightning)', () => {
    expect(readFileSync('src/main.ts', 'utf8')).not.toMatch(/drawLightningDraw/)
  })
  it('the bolt is a flash: full for its first third, gone by BOLT_LIFE', () => {
    expect(boltGlow(0)).toBe(1); expect(boltGlow(BOLT_LIFE / 3)).toBe(1); expect(boltGlow(BOLT_LIFE)).toBeCloseTo(0, 9); expect(boltGlow(BOLT_LIFE * 2)).toBe(0)
    expect(boltGlow(BOLT_LIFE * 0.6)).toBeLessThan(1); expect(boltGlow(BOLT_LIFE * 0.6)).toBeGreaterThan(0)
  })
  it('sounds: silent beyond TUNING.fury.heard m, full near, thunder longer and lower than the crackle', () => {
    expect(strikeLevel(0)).toBe(1); expect(strikeLevel(K.heard)).toBe(0); expect(strikeLevel(K.heard / 2)).toBeGreaterThan(0); expect(strikeLevel(K.heard / 2)).toBeLessThan(1)
    expect(strikeBursts('thunder', 0, Math.random)).toEqual([])
    const crack = strikeBursts('crackle', 1, () => 0.5), thunder = strikeBursts('thunder', 1, () => 0.5)
    expect(crack.length).toBeGreaterThan(3); expect(Math.max(...crack.map((b) => b.at + b.ms / 1000))).toBeLessThan(0.7)
    expect(Math.max(...thunder.map((b) => b.at + b.ms / 1000))).toBeGreaterThan(2.5)
    expect(Math.min(...thunder.map((b) => b.freq))).toBeLessThan(200); expect(Math.min(...crack.map((b) => b.freq))).toBeGreaterThan(2000)
    expect(strikeBursts('thunder', 0.25, () => 0.5)[1]!.gain).toBeLessThan(thunder[1]!.gain)
  })
  it('the fleet is only tossed: extra roll / pitch / heave, none with no shake, small and bounded', () => {
    const none = tossOf(0, 5, 1); expect(Math.abs(none.roll) + Math.abs(none.pitch) + Math.abs(none.heave)).toBe(0)
    for (let t = 0; t < 30; t += 0.7) { const o = tossOf(1, t, 2); expect(Math.abs(o.roll)).toBeLessThanOrEqual(K.npcRoll + 1e-9); expect(Math.abs(o.heave)).toBeLessThan(1) }
  })
})
