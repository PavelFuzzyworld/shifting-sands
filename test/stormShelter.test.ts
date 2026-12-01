// Q558 S2 (Pavel 2026-11-27): traders and skiffs in a sand storm; pirates are used to storms (dust per side, cover).
import { describe, expect, it } from 'vitest'
import { shelterChoice, stormEta, type StormView } from '../src/sim/stormShelter.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { pointAt } from '../src/sim/routes.ts'
import { fillSkiffs, stepSkiffs, type BigShip, type SkiffCtx } from '../src/sim/skiffs.ts'
import { decodeTraffic, deckLoaded, encodeTraffic, spawnAt, spawnTraffic, stepTraffic, trafficKey, type Traffic, type TrafficCtx } from '../src/sim/traffic.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { hitChance, makeStats, shotDust } from '../src/sim/fightRules.ts'
import { weaponDef } from '../src/sim/weapons.ts'
import { pirateAt, spots, inSight, updateSight } from '../src/sim/pirates.ts'
import { aimChance, newDuel, type Poses } from '../src/sim/fight.ts'
import { fightTrigger } from '../src/sim/fightSteer.ts'
import { stepPirates, type Pirates } from '../src/sim/pirates.ts'

const T = TUNING.traffic
const FRAME = 1 / 60
const w1 = getWorld(1)
const V = HULLS.cargoA.speed

/** A storm the tests steer by hand: `eta` s until it reaches any point (0: inside everywhere, Infinity: none). */
function fake(eta = Infinity): StormView & { eta: number } {
  const v = { eta, strengthAt: (): number => (v.eta === 0 ? 1 : 0), arrival: (): number => v.eta }
  return v
}
const ctxOf = (storm?: StormView): TrafficCtx => ({ seed: 1, routes: w1.routes, hash: w1.hash, ...(storm ? { storm } : {}) })
function run(tr: Traffic, ctx: TrafficCtx, seconds: number, each?: (t: number) => void): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) { stepTraffic(tr, ctx, FRAME); each?.(i * FRAME) }
}
const snap = (tr: Traffic): unknown[][] => tr.ships.map((t) => [t.x, t.z, t.heading, t.speed, t.along, t.timer, t.behaviour, t.leg])

describe('Q558 S2: shelterChoice', () => {
  it('carries on when the destination is reached before the storm (with the margin), turns back when only the origin is, else hunkers', () => {
    expect(shelterChoice(300, 700, 10, 60)).toBe('carry') // 30 s x 1.3 = 39 s <= 60 s
    expect(shelterChoice(300, 200, 10, 35)).toBe('turn') // 39 s > 35 s, the origin: 26 s <= 35 s
    expect(shelterChoice(300, 400, 10, 35)).toBe('hunker') // 52 s > 35 s too
    expect(shelterChoice(300, 400, 10, 0)).toBe('hunker') // already inside
  })
  it('inside a storm within stormPort m of the origin it turns back in (the destination within port still wins first)', () => {
    expect(shelterChoice(900, T.stormPort, 10, 0)).toBe('turn')
    expect(shelterChoice(900, T.stormPort + 1, 10, 0)).toBe('hunker')
    expect(shelterChoice(900, 50, 10, 30)).toBe('turn') // (in time anyway: 6.5 s)
    expect(shelterChoice(T.stormPort, 50, 10, 0)).toBe('carry')
  })
  it('carries on when the destination is within stormPort m even inside a storm, and with no storm in reach', () => {
    expect(shelterChoice(T.stormPort, 900, 10, 0)).toBe('carry')
    expect(shelterChoice(T.stormPort + 1, 900, 10, 0)).toBe('hunker')
    expect(shelterChoice(900, 900, 10, Infinity)).toBe('carry')
  })
  it('a ship that cannot move hunkers; the margin counts', () => {
    expect(shelterChoice(500, 500, 0, 100)).toBe('hunker')
    const edge = (500 / 10) * T.stormMargin
    expect(shelterChoice(500, 900, 10, edge)).toBe('carry')
    expect(shelterChoice(500, 900, 10, edge - 0.01)).toBe('hunker')
  })
  it('stormEta: 0 inside (strength above 0.05), else the arrival', () => {
    expect(stormEta(fake(0), 0, 0)).toBe(0)
    expect(stormEta(fake(25), 0, 0)).toBe(25)
    expect(stormEta(fake(), 0, 0)).toBe(Infinity)
  })
})

describe('Q558 S2: traders in a storm', () => {
  const r = w1.routes[0]!
  it('with no storm, or one that never arrives, the ships behave exactly the same (30 s of the whole fleet)', () => {
    const a = spawnTraffic(1, w1.routes), b = spawnTraffic(1, w1.routes)
    run(a, ctxOf(), 30); run(b, ctxOf(fake()), 30)
    expect(snap(b)).toEqual(snap(a))
  })
  it('carries on when it can reach the destination first: no turn, no stop, berthed in the end', () => {
    expect(r.kind).toBe('trade')
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: 300 }), t = tr.ships[0]!, S = fake((300 / V) * T.stormMargin + 40)
    let hunkered = false, berthed = false
    run(tr, ctxOf(S), 300 / V + 15, () => { if (t.behaviour === 'hunkered') hunkered = true; if (t.behaviour === 'berthed') berthed = true; if (!berthed) expect(t.leg).toBe('out') })
    expect(hunkered).toBe(false)
    expect(berthed).toBe(true)
  })
  it('turns back when only the village it left is in time: its leg flips, and it berths at the origin', () => {
    const L = r.out.length, back = 150 // (Q821: the home village is a medium, its berth moved and the leg is 498 m: back was 200)
    expect(L - back).toBeGreaterThan(back + 100)
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: L - back }), t = tr.ships[0]!, S = fake(((back / V) * T.stormMargin + ((L - back) / V) * T.stormMargin) / 2)
    run(tr, ctxOf(S), 3)
    expect(t.leg).toBe('back'); expect(t.behaviour).not.toBe('hunkered')
    expect(t.along).toBeGreaterThan(r.back.length - back - 40); expect(t.along).toBeLessThan(r.back.length - back + 40) // (the same spot on the other leg)
    run(tr, ctxOf(S), back / V + 80)
    expect(t.behaviour).toBe('berthed')
    expect(t.leg).toBe('out') // (it will leave on the out leg again)
    const [bx, bz] = pointAt(r.out, 0)
    expect(Math.hypot(t.x - bx, t.z - bz)).toBeLessThan(15)
  })
  it('hunkers when neither is in time: it stops, stands still while the storm is near, and sails on after it has passed', () => {
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: r.out.length / 2 }), t = tr.ships[0]!, S = fake(5)
    run(tr, ctxOf(S), 10)
    expect(t.behaviour).toBe('hunkered'); expect(t.speed).toBe(0)
    const x = t.x, z = t.z
    run(tr, ctxOf(S), 20)
    expect(t.behaviour).toBe('hunkered'); expect(t.x).toBe(x); expect(t.z).toBe(z)
    S.eta = Infinity
    run(tr, ctxOf(S), 2)
    expect(t.behaviour).not.toBe('hunkered')
    run(tr, ctxOf(S), 15)
    expect(t.speed).toBeGreaterThan(1)
  })
  it('a hunkered ship sails on at once when there is no storm data at all', () => {
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: r.out.length / 2 }), t = tr.ships[0]!
    run(tr, ctxOf(fake(5)), 10)
    expect(t.behaviour).toBe('hunkered')
    run(tr, ctxOf(), 1)
    expect(t.behaviour).not.toBe('hunkered')
  })
  it('decides once per storm: no flip-flop while the storm stays near (the ship that turned back keeps going back)', () => {
    const L = r.out.length, back = 150 // (Q821: the home village is a medium, its berth moved and the leg is 498 m: back was 200)
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: L - back }), t = tr.ships[0]!, S = fake(((back / V) * T.stormMargin + ((L - back) / V) * T.stormMargin) / 2)
    const legs = new Set<string>()
    run(tr, ctxOf(S), back / V * 0.8, () => { if (t.behaviour !== 'berthed') legs.add(t.leg) })
    expect([...legs]).toEqual(['back'])
  })
  it('a berthed ship whose leg it cannot sail before the storm stays at its berth, and leaves soon after the storm has gone', () => {
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: 0, berthed: 1 }), t = tr.ships[0]!, S = fake(20)
    expect(t.behaviour).toBe('berthed')
    run(tr, ctxOf(S), 40)
    expect(t.behaviour).toBe('berthed')
    S.eta = Infinity
    run(tr, ctxOf(S), 4)
    expect(t.behaviour).not.toBe('berthed')
  })
  it('a berthed ship that can sail its whole leg before the storm leaves as usual', () => {
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: 0, berthed: 1 }), t = tr.ships[0]!
    run(tr, ctxOf(fake((r.out.length / V) * T.stormMargin + 60)), 4)
    expect(t.behaviour).not.toBe('berthed')
  })
  it('a hunkered ship is still solid: a train disc on it pushes it clear', () => {
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: r.out.length / 2 }), t = tr.ships[0]!, S = fake(5)
    run(tr, ctxOf(S), 10)
    expect(t.behaviour).toBe('hunkered')
    const disc = { x: t.x, z: t.z, vx: 0, vz: 0, r: 4 }
    stepTraffic(tr, { ...ctxOf(S), trains: [disc] }, FRAME)
    expect(Math.hypot(t.x - disc.x, t.z - disc.z)).toBeGreaterThan(0.5)
  })
  it('a hunkered ship has no place in line: a ship bound for the same village does not hold 80 m out for it', () => {
    const L = r.out.length, tr = spawnAt(w1.routes, { leg: 'out', fromEnd: 300 }), a = tr.ships[0]!
    const b = spawnAt(w1.routes, { leg: 'out', fromEnd: 50 }).ships[0]!; b.id = 1; b.x += 60; b.z += 60; b.behaviour = 'hunkered'; b.speed = 0; b.vx = b.vz = 0 // (nearer the berth than the hold point, 60 m aside so it does not block the lane)
    tr.ships.push(b)
    let reached = false
    run(tr, ctxOf(fake(1e6)), 300 / V + 20, () => { if (a.along > L - 60) reached = true }) // (a finite eta: b stays hunkered, a is far and carries on)
    expect(b.behaviour).toBe('hunkered')
    expect(reached, 'a went past the hold point (80 m out)').toBe(true)
  })
  it('a tow boat that turned back keeps its container; berthed again it is loaded for the leg it leaves on', () => {
    const L = r.out.length, back = 150 // (Q821: the home village is a medium, its berth moved and the leg is 498 m: back was 200)
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: L - back, hull: 'tow' }), t = tr.ships[0]!
    expect(deckLoaded(t)).toBe(true)
    run(tr, ctxOf(fake(((back / V) * T.stormMargin + ((L - back) / V) * T.stormMargin) / 2)), 3)
    expect(t.leg).toBe('back'); expect(deckLoaded(t)).toBe(true)
    run(tr, ctxOf(fake(60)), 120)
    expect(t.behaviour).toBe('berthed'); expect(t.leg).toBe('out'); expect(deckLoaded(t)).toBe(true)
  })
  it('at most one leg flip while the storm counts down, passes and a second one comes', () => {
    const L = r.out.length, back = 150 // (Q821: the home village is a medium, its berth moved and the leg is 498 m: back was 200)
    const tr = spawnAt(w1.routes, { leg: 'out', fromEnd: L - back }), t = tr.ships[0]!, S = fake()
    const mid = ((back / V) * T.stormMargin + ((L - back) / V) * T.stormMargin) / 2
    let flips = 0, last = t.leg
    const track = (): void => { if (t.leg !== last) { flips++; last = t.leg } }
    S.eta = mid
    for (let i = 0; i < 10; i++) { S.eta = Math.max(0, S.eta - mid / 8); run(tr, ctxOf(S), 1, track) } // (counts down)
    S.eta = Infinity; run(tr, ctxOf(S), 2, track)
    S.eta = mid; run(tr, ctxOf(S), 2, track)
    expect(flips).toBeLessThanOrEqual(1)
  })
  it('saves: hunkered is the last behaviour in the list and round-trips; saves with the older behaviours still decode', () => {
    const key = trafficKey(1, w1.routes), tr = spawnTraffic(1, w1.routes)
    const old = JSON.parse(encodeTraffic(tr, key)) as { ships: number[][] }
    expect(decodeTraffic(JSON.stringify(old), key, w1.routes)).toBeDefined() // (every behaviour index up to 'recovering' = 5 is as before)
    tr.ships[0]!.behaviour = 'holding'
    expect((JSON.parse(encodeTraffic(tr, key)) as { ships: number[][] }).ships[0]![7]).toBe(4)
    tr.ships[0]!.behaviour = 'recovering'
    expect((JSON.parse(encodeTraffic(tr, key)) as { ships: number[][] }).ships[0]![7]).toBe(5)
    tr.ships[0]!.behaviour = 'hunkered'
    const text = encodeTraffic(tr, key)
    expect((JSON.parse(text) as { ships: number[][] }).ships[0]![7]).toBe(6)
    expect(decodeTraffic(text, key, w1.routes)!.ships[0]!.behaviour).toBe('hunkered')
  })
})

describe('Q558 S2: skiffs in a storm', () => {
  function ctxFor(storm?: StormView): SkiffCtx {
    const vil = w1.villages[0]!.village
    const bigShips: BigShip[] = spawnTraffic(1, w1.routes).ships.filter((t) => t.behaviour === 'berthed').map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: 0, vz: 0 }))
    return { seed: 1, villages: w1.villages.map((q) => q.village), islands: w1.islands, bigShips, player: { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150, vx: 0, vz: 0 }, hash: w1.hash, tick: 0, ...(storm ? { storm } : {}) }
  }
  it('a moored skiff does not set out while a storm is at or arriving at its mooring, and sets out after it has passed', () => {
    setPads(w1.pads)
    try {
      const go = (storm?: StormView, seconds = 40) => {
        const c = ctxFor(storm), st = fillSkiffs(1, c), start = st.skiffs.filter((s) => s.behaviour === 'moored').map((s) => s.id)
        for (let i = 0; i < seconds * 60; i++) { c.tick = i; stepSkiffs(st, c, FRAME) }
        return { st, start }
      }
      const free = go()
      expect(free.start.length).toBeGreaterThan(0)
      expect(free.st.skiffs.filter((s) => free.start.includes(s.id)).some((s) => s.behaviour !== 'moored'), 'without a storm some leave').toBe(true)
      const S = fake(30), held = go(S)
      for (const s of held.st.skiffs.filter((q) => held.start.includes(q.id))) expect(s.behaviour, `skiff ${s.id}`).toBe('moored')
      // after it has passed they go
      const c = ctxFor(S), st = fillSkiffs(1, c), start = st.skiffs.filter((s) => s.behaviour === 'moored').map((s) => s.id)
      for (let i = 0; i < 20 * 60; i++) { c.tick = i; stepSkiffs(st, c, FRAME) }
      S.eta = Infinity
      for (let i = 20 * 60; i < 60 * 60; i++) { c.tick = i; stepSkiffs(st, c, FRAME) }
      expect(st.skiffs.filter((s) => start.includes(s.id)).some((s) => s.behaviour !== 'moored')).toBe(true)
    } finally { setPads([]) }
  })
})

describe('Q558 S2: fight per-side dust and the pirate trigger', () => {
  it('aimChance: with dust 1 the pirate\'s shot is likelier than the player\'s; equal at dust 0', () => {
    const f = newDuel(1, 'pirateMedium', 'ship'), p: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
    f.dust = 1
    const you = aimChance(f, 'you:0', 'pir:0', 'hull', 'round', p)!, them = aimChance(f, 'pir:0', 'you:0', 'hull', 'round', p)!
    expect(them).toBeGreaterThan(you)
    f.dust = 0
    expect(aimChance(f, 'pir:0', 'you:0', 'hull', 'round', p)).toBe(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', p))
  })
  it('a patrol pirate that sees you (spotT) stalks, and the stalker starts the fight, though you do not see it (seenT Infinity)', () => {
    const w = getWorld(1), p = pirateAt(0, w.routes, 0, 300, 'pirateMedium', 'patrol'), me = { x: p.x + 60, z: p.z }
    const st: Pirates = { ships: [p], warned: [], tick: 0 }
    p.spotT = 0; p.seenT = Infinity
    expect(inSight(p)).toBe(false); expect(spots(p)).toBe(true)
    for (let i = 0; i < 5 && p.state === 'patrol'; i++) { p.spotT = 0; stepPirates(st, { seed: 1, routes: w.routes, player: { x: me.x, z: me.z, vx: 0, vz: 0 }, hunt: true, huntLine: false }, FRAME) }
    expect(p.state).toBe('stalk')
    p.hold = 0
    p.x = me.x - 40; p.z = me.z; p.spotT = 0
    expect(fightTrigger(st, me)).toHaveLength(1)
    p.spotT = Infinity
    expect(fightTrigger(st, me)).toHaveLength(0)
  })
})

describe('Q558 S2: skiffs adrift at sea', () => {
  it('a skiff moored at a sea target (goSea) still sets out during a storm', () => {
    setPads(w1.pads)
    try {
      const vil = w1.villages[0]!.village
      const c: SkiffCtx = { seed: 1, villages: w1.villages.map((q) => q.village), islands: w1.islands, bigShips: [], player: { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150, vx: 0, vz: 0 }, hash: w1.hash, tick: 0, storm: fake(30) }
      const st = fillSkiffs(1, c), s = st.skiffs.find((q) => q.behaviour === 'moored')
      expect(s).toBeDefined()
      s!.target = { kind: 'sea', x: s!.x, z: s!.z }; s!.marina = -1; s!.timer = 0
      stepSkiffs(st, c, FRAME)
      expect(s!.behaviour === 'moored' && s!.timer === 1, 'it did not wait out the storm').toBe(false)
    } finally { setPads([]) }
  })
})

describe('Q558 S2: pirates are used to storms', () => {
  it('a pirate\'s shots feel half the dust, the player\'s all of it (shotDust, TUNING.battle.pirateDust)', () => {
    expect(TUNING.battle.pirateDust).toBe(0.5)
    expect(shotDust(0.8, false)).toBe(0.8)
    expect(shotDust(0.8, true)).toBeCloseTo(0.4, 9)
    const stats = makeStats(100, 50, { port: 3, starboard: 3 }, 2, 10), w = weaponDef('cannons')
    const geo = { dist: 30, aspect: 'beam' as const, bearing: Math.PI / 2 }
    const you = hitChance(stats, 'hull', geo, w, 'round', shotDust(1, false)), them = hitChance(stats, 'hull', geo, w, 'round', shotDust(1, true)), clear = hitChance(stats, 'hull', geo, w, 'round', 0)
    expect(you).toBeLessThan(them); expect(them).toBeLessThan(clear)
  })
  const flat = (): number => 0
  const mk = () => { const w = getWorld(1), p = pirateAt(0, w.routes, 0, 300, 'pirateMedium', 'patrol'); return { st: { ships: [p], tick: 0, warned: [] as number[] } as never as Parameters<typeof updateSight>[0], p } }
  const K = TUNING.pirates
  const place = (p: { x: number; z: number }, d: number): { x: number; z: number } => { p.x = 0; p.z = 0; return { x: d, z: 0 } }
  it('with no storm the pirate and the player see each other under the same rule as before', () => {
    const { st, p } = mk(), me = place(p, K.sight - 10)
    updateSight(st, me, flat, 0, 0.1, () => 0)
    expect(inSight(p)).toBe(true); expect(spots(p)).toBe(true)
    const b = mk(), me2 = place(b.p, K.sight - 10)
    updateSight(b.st, me2, flat, 0, 0.1)
    expect(inSight(b.p)).toBe(true)
    const c = mk(), me3 = place(c.p, K.sight - 10)
    updateSight(c.st, me3, flat, 1, 0.1, () => 0) // (dust at the player: neither sees)
    expect(inSight(c.p)).toBe(false); expect(spots(c.p)).toBe(false)
  })
  it('a pirate inside a storm sees the player (dust only at the player) before the player sees it', () => {
    const d = K.sight * (1 - K.sightDust * 0.2) - 10 // inside the pirate's range (no dust at the player), outside the player's range (storm 1 at the pirate)
    expect(d).toBeGreaterThan(K.sight * (1 - K.sightDust))
    const { st, p } = mk(), me = place(p, d)
    updateSight(st, me, flat, 0, 0.1, () => 1)
    expect(spots(p)).toBe(true) // the pirate sees you ...
    expect(inSight(p)).toBe(false) // ... you do not see it
    expect(p.sighted).toBe(false)
    const near = mk(), me2 = place(near.p, K.sight * (1 - K.sightDust) - 10)
    updateSight(near.st, me2, flat, 0, 0.1, () => 1)
    expect(inSight(near.p)).toBe(true) // close enough to see through the storm
  })
  it('dust at the player cuts the pirate\'s sight as well (the storm the player is in)', () => {
    const { st, p } = mk(), me = place(p, K.sight * (1 - K.sightDust * 0.5) + 20)
    updateSight(st, me, flat, 1, 0.1, () => 1) // dust 1 at the player: range sight x (1 - sightDust)
    expect(spots(p)).toBe(false); expect(inSight(p)).toBe(false)
  })
})
