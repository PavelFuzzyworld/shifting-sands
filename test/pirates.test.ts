// Q376 slice 2: the pirates (src/sim/pirates.ts): deterministic spawn on the trade routes, steering that stays on the leg and gives way, the states (patrol / stalk / engage / fled / beaten), the triggers at 35 and 60 m, the sight rule (distance, dust, the ground),
// the maps' marks and their fade, the first sighting, the saved form, and the pirates' own rules about the dinghy and about being slower than the sand ship.
import { describe, expect, it } from 'vitest'
import { HULLS } from '../src/sim/hulls.ts'
import { directionAt, pointAt } from '../src/sim/routes.ts'
import { WRECK_R, beginEngage, battleSeedOf, canSee, decodePirates, encodePirates, endEngage, inSight, lineOfSight, pirateAt, pirateColliders, pirateMarks, salvageWreck, sightRange, spawnPirates, stepPirates, updateSight, wreckNear, type Pirates, type PirateCtx } from '../src/sim/pirates.ts'
import { aimTarget } from '../src/sim/fightSteer.ts'
import { nearestAlong } from '../src/sim/traffic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { forward } from '../src/sim/axes.ts'

const FRAME = 1 / 60
const FLAT = (): number => 0
const w = getWorld(1)
const ctxOf = (o: Partial<PirateCtx> = {}): PirateCtx => ({ seed: 1, routes: w.routes, hunt: false, hash: w.hash, ...o })
/** The distance (m) from a pirate to its own leg. */
const offLeg = (st: Pirates, i: number): number => { const p = st.ships[i]!, leg = w.routes[p.route]!.out, s = nearestAlong(leg, p.x, p.z, p.along), [x, z] = pointAt(leg, s); return Math.hypot(p.x - x, p.z - z) }

describe('the pirates: spawn', () => {
  it('a world has up to TUNING.pirates.bands bands, one per trade route, on legs long enough for a patrol, and the spawn is deterministic', () => {
    const a = spawnPirates(1, w.routes), b = spawnPirates(1, w.routes), bands = a.ships.filter((p) => !p.leg) // (Q518: the pirate line's ships come after the route bands: test/pirateLine.test.ts)
    expect(bands.length).toBeGreaterThan(0)
    expect(bands.length).toBeLessThanOrEqual(TUNING.pirates.bands)
    expect(JSON.stringify(a.ships.map((p) => [p.id, p.hull, p.route, p.dir, p.along, p.x, p.z]))).toBe(JSON.stringify(b.ships.map((p) => [p.id, p.hull, p.route, p.dir, p.along, p.x, p.z])))
    expect(new Set(bands.map((p) => p.route)).size).toBe(bands.length)
    for (const p of bands) {
      const r = w.routes[p.route]!
      expect(r.kind).toBe('trade')
      expect(p.along).toBeGreaterThanOrEqual(TUNING.pirates.endMargin)
      expect(p.along).toBeLessThanOrEqual(r.out.length - TUNING.pirates.endMargin)
      expect(['pirateSmall', 'pirateMedium']).toContain(p.hull)
      expect(p.state).toBe('patrol')
    }
  })
  it('another seed gives other pirates; a world with no route has none', () => {
    const w2 = getWorld(2)
    expect(JSON.stringify(spawnPirates(2, w2.routes).ships.map((p) => [p.route, p.along]))).not.toBe(JSON.stringify(spawnPirates(1, w.routes).ships.map((p) => [p.route, p.along])))
    expect(spawnPirates(1, []).ships.filter((p) => !p.leg)).toEqual([])
    expect(spawnPirates(2, getWorld(2).routes).ships.filter((p) => p.leg)).toEqual([]) // (no line in another seed)
  })
  it('Q497: the pirates are slower than the small and the medium ships (17 / 15 m/s), so a fight can always be avoided by sailing away (test/tiers.test.ts has the whole set)', () => {
    for (const k of ['pirateSmall', 'pirateMedium'] as const) expect(HULLS[k].speed).toBeLessThan(TUNING.tiers.ship.speed)
  })
})

describe('the pirates: patrol steering', () => {
  it('a patrolling pirate stays on its leg for ten minutes (within a few metres), turns round at the ends and never goes past the end margin', () => {
    const st = spawnPirates(1, w.routes), p = st.ships[0]!, leg = w.routes[p.route]!.out
    let worst = 0, flipped = 0, last = p.dir, minAlong = Infinity, maxAlong = 0
    for (let i = 0; i < 60 * 600; i++) {
      stepPirates(st, ctxOf({ player: { x: p.x + 150, z: p.z + 20, vx: 0, vz: 0 } }), FRAME) // (a player escorting it at a distance: the full steering runs, not the coarse one)
      if (i % 30 === 0) { worst = Math.max(worst, offLeg(st, 0)); const s = nearestAlong(leg, p.x, p.z, p.along); minAlong = Math.min(minAlong, s); maxAlong = Math.max(maxAlong, s) }
      if (p.dir !== last) { flipped++; last = p.dir }
    }
    expect(worst).toBeLessThan(12)
    expect(flipped).toBeGreaterThan(0)
    expect(minAlong).toBeGreaterThan(TUNING.pirates.endMargin * 0.5 - 30)
    expect(maxAlong).toBeLessThan(leg.length - TUNING.pirates.endMargin * 0.5 + 30)
    expect(p.state).toBe('patrol')
  })
  it('it keeps clear of the player parked on its lane (it steers round, never through)', () => {
    const st: Pirates = { ships: [pirateAt(0, w.routes, 0, 400, 'pirateMedium', 'patrol', -1)], warned: [], tick: 0 }, p = st.ships[0]!
    const [x, z] = pointAt(w.routes[0]!.out, 300), player = { x, z, vx: 0, vz: 0 }
    let least = Infinity
    for (let i = 0; i < 60 * 90; i++) { stepPirates(st, ctxOf({ player }), FRAME); least = Math.min(least, Math.hypot(p.x - x, p.z - z)) }
    expect(least).toBeGreaterThan(5)
  })
  it('a pirate gives way to a trade ship in its way instead of sailing through it', () => {
    const st: Pirates = { ships: [pirateAt(0, w.routes, 0, 400, 'pirateMedium', 'patrol', -1)], warned: [], tick: 0 }, p = st.ships[0]!
    const [x, z] = pointAt(w.routes[0]!.out, 340), [dx, dz] = directionAt(w.routes[0]!.out, 340), other = { x, z, vx: 0, vz: 0, heading: Math.atan2(-dx, -dz), hull: 'cargoA' as const }
    let least = Infinity
    for (let i = 0; i < 60 * 80; i++) { stepPirates(st, ctxOf({ ships: [other], player: { x: x + 120, z, vx: 0, vz: 0 } }), FRAME); least = Math.min(least, Math.hypot(p.x - x, p.z - z)) }
    expect(least).toBeGreaterThan(5)
  })
  it('far from the player a pirate only follows its leg (no hash needed), and a stalk of the dinghy never starts: it does not hunt when hunt is false', () => {
    const st = spawnPirates(1, w.routes), p = st.ships[0]!
    const player = { x: p.x + 60, z: p.z, vx: 0, vz: 0 }
    p.seenT = 0
    for (let i = 0; i < 600; i++) { p.seenT = 0; stepPirates(st, ctxOf({ player, hunt: false }), FRAME) }
    expect(p.state).toBe('patrol')
  })
})

describe('the pirates: stalk, triggers and the Standoff', () => {
  const stalker = (dist: number): { st: Pirates; p: ReturnType<typeof pirateAt>; player: { x: number; z: number; vx: number; vz: number } } => {
    const st: Pirates = { ships: [pirateAt(0, w.routes, 0, 400, 'pirateMedium', 'patrol', -1)], warned: [], tick: 0 }, p = st.ships[0]!
    const [fx, fz] = forward(p.heading)
    return { st, p, player: { x: p.x + fx * dist, z: p.z + fz * dist, vx: 0, vz: 0 } }
  }
  it('a pirate that sees the player inside the detect range stalks it; one that does not see it keeps patrolling', () => {
    const a = stalker(TUNING.pirates.detect - 20)
    for (let i = 0; i < 10; i++) { a.p.seenT = 0; stepPirates(a.st, ctxOf({ player: a.player, hunt: true }), FRAME) }
    expect(a.p.state).toBe('stalk')
    const b = stalker(TUNING.pirates.detect - 20)
    for (let i = 0; i < 10; i++) stepPirates(b.st, ctxOf({ player: b.player, hunt: true }), FRAME) // (never seen: seenT is Infinity)
    expect(b.p.state).toBe('patrol')
    const c = stalker(TUNING.pirates.detect + 40)
    for (let i = 0; i < 10; i++) { c.p.seenT = 0; stepPirates(c.st, ctxOf({ player: c.player, hunt: true }), FRAME) }
    expect(c.p.state).toBe('patrol')
  })
  it('a stalker closes in and gives up when the player gets away (beyond the lose range)', () => {
    const a = stalker(120)
    a.p.state = 'stalk'; a.p.timer = TUNING.pirates.stalkMax
    let d0 = Math.hypot(a.p.x - a.player.x, a.p.z - a.player.z)
    for (let i = 0; i < 60 * 8; i++) { a.p.seenT = 0; stepPirates(a.st, ctxOf({ player: a.player, hunt: true }), FRAME) }
    expect(Math.hypot(a.p.x - a.player.x, a.p.z - a.player.z)).toBeLessThan(d0 - 10)
    a.player.x += 1000
    stepPirates(a.st, ctxOf({ player: a.player, hunt: true }), FRAME)
    expect(a.p.state).toBe('patrol')
  })
  it('a fight with nobody steering the pirate leaves it standing; its ends: sunk = a wreck (salvaged once), robbed = flees with nothing, spared / drawn = flees, won = patrols on hold', () => {
    const mk = (): ReturnType<typeof pirateAt> => { const p = pirateAt(0, w.routes, 0, 400, 'pirateMedium', 'stalk', -1); beginEngage(p); return p }
    const p = mk()
    expect(p.state).toBe('engage'); expect(p.fights).toBe(1)
    const st: Pirates = { ships: [p], warned: [], tick: 0 }
    const x = p.x, z = p.z
    for (let i = 0; i < 120; i++) stepPirates(st, ctxOf({ hunt: true }), FRAME)
    expect(p.x).toBe(x); expect(p.z).toBe(z)
    endEngage(p, 'sunk')
    expect(p.state).toBe('beaten')
    expect(wreckNear(st, x + 5, z, 18)).toBe(p)
    expect(wreckNear(st, x + 50, z, 18)).toBeUndefined()
    expect(salvageWreck(p)).toBe(true)
    expect(salvageWreck(p)).toBe(false)
    expect(wreckNear(st, x, z, 18)).toBeUndefined()
    expect(pirateColliders(st, x, z)).toEqual([{ x, z, r: WRECK_R, kind: 'rock' }])
    const q = mk(); endEngage(q, 'robbed')
    expect(q.state).toBe('fled'); expect(q.cargo).toBe(false); expect(q.hold).toBeGreaterThan(0)
    for (const how of ['spared', 'drawn'] as const) { const r = mk(); endEngage(r, how); expect(r.state, how).toBe('fled'); expect(r.cargo, how).toBe(true) }
    const s2 = mk(); endEngage(s2, 'won')
    expect(s2.state).toBe('patrol'); expect(s2.hold).toBeGreaterThan(0)
  })
  it('a fled pirate keeps away from the player and stays fleeing (never engageable) while it is seen, however long', () => {
    const { st, p, player } = stalker(40)
    beginEngage(p); endEngage(p, 'robbed')
    const d0 = Math.hypot(p.x - player.x, p.z - player.z)
    for (let i = 0; i < 60 * (TUNING.pirates.fled + 20); i++) { p.seenT = 0; stepPirates(st, ctxOf({ player, hunt: true }), FRAME) }
    expect(Math.hypot(p.x - player.x, p.z - player.z)).toBeGreaterThan(d0); expect(p.state).toBe('fled')
    expect(aimTarget(st, { x: p.x, z: p.z })).toBeUndefined() // (Q497: Square never aims at a fleeing pirate)
  })
  it('Q398: once nobody has seen it for a few seconds and the player is far, it vanishes to the far end of its leg, patrols again and does not hunt for `regroup` s', () => {
    const { st, p, player } = stalker(40)
    beginEngage(p); endEngage(p, 'robbed')
    for (let i = 0; i < 60 * 2; i++) { p.seenT = 0; stepPirates(st, ctxOf({ player, hunt: true }), FRAME) }
    const far = { x: player.x, z: player.z, vx: 0, vz: 0 }
    p.seenT = TUNING.pirates.vanish + 1
    let moved = false
    for (let i = 0; i < 60 * 60 && !moved; i++) { stepPirates(st, ctxOf({ player: far, hunt: true }), FRAME); p.seenT += FRAME; moved = p.state === 'patrol' }
    expect(moved).toBe(true)
    const leg = w.routes[p.route]!.out, ends = [pointAt(leg, Math.min(TUNING.pirates.endMargin, leg.length / 2)), pointAt(leg, Math.max(leg.length - TUNING.pirates.endMargin, leg.length / 2))]
    expect(ends.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 1)).toBe(true)
    expect(p.hold).toBeGreaterThan(TUNING.pirates.regroup - 1)
    for (let i = 0; i < 60 * 10; i++) { p.seenT = 0; stepPirates(st, ctxOf({ player: { x: p.x + 50, z: p.z, vx: 0, vz: 0 }, hunt: true }), FRAME) }
    expect(p.state).not.toBe('stalk') // (lies low: no hunting while the regroup hold runs)
  })
  it('the dice seed of a fight is fixed by the world, the band and the fights fought', () => {
    expect(battleSeedOf(1, { id: 0, fights: 1 })).toBe(battleSeedOf(1, { id: 0, fights: 1 }))
    expect(battleSeedOf(1, { id: 0, fights: 1 })).not.toBe(battleSeedOf(1, { id: 0, fights: 2 }))
    expect(battleSeedOf(1, { id: 0, fights: 1 })).not.toBe(battleSeedOf(1, { id: 1, fights: 1 }))
    expect(battleSeedOf(1, { id: 0, fights: 1 })).not.toBe(battleSeedOf(2, { id: 0, fights: 1 }))
  })
})

describe('the pirates: hunted by sight, not by radar', () => {
  it('a line of sight is blocked by ground that rises above it and is clear over a dip', () => {
    const hill = (x: number): number => (Math.abs(x - 50) < 12 ? 20 : 0)
    expect(lineOfSight((x) => hill(x), 0, 0, 4, 100, 0, 5)).toBe(false)
    expect(lineOfSight((x) => hill(x), 0, 0, 40, 100, 0, 40)).toBe(true) // (a high eye looks over it)
    expect(lineOfSight(FLAT, 0, 0, 4, 100, 0, 5)).toBe(true)
  })
  it('the range is `sight` in clear air and shrinks with dust; beyond it nothing is seen', () => {
    const K = TUNING.pirates
    expect(sightRange(0)).toBe(K.sight)
    expect(sightRange(1)).toBeCloseTo(K.sight * (1 - K.sightDust), 6)
    expect(sightRange(0.5)).toBeLessThan(sightRange(0)); expect(sightRange(0.5)).toBeGreaterThan(sightRange(1))
    expect(canSee(FLAT, { x: 0, z: 0 }, { x: K.sight - 5, z: 0 }, 0)).toBe(true)
    expect(canSee(FLAT, { x: 0, z: 0 }, { x: K.sight + 5, z: 0 }, 0)).toBe(false)
    expect(canSee(FLAT, { x: 0, z: 0 }, { x: K.sight - 5, z: 0 }, 1)).toBe(false)
    expect(canSee(FLAT, { x: 0, z: 0 }, { x: 100, z: 0 }, 1)).toBe(true)
  })
  it('a pirate behind a dune is not seen, until the player moves to where the ground does not hide it', () => {
    const dune = (x: number): number => (Math.abs(x - 60) < 15 ? 12 : 0)
    expect(canSee((x) => dune(x), { x: 0, z: 0 }, { x: 120, z: 0 }, 0)).toBe(false)
    expect(canSee((x) => dune(x), { x: 90, z: 0 }, { x: 120, z: 0 }, 0)).toBe(true)
  })
  it('updateSight: nothing on the maps until it is seen; the first sighting of a band is reported once and its route is warned; the mark fades after it is lost', () => {
    const st: Pirates = { ships: [pirateAt(0, w.routes, 0, 400, 'pirateMedium', 'patrol', -1)], warned: [], tick: 0 }, p = st.ships[0]!
    const near = { x: p.x + 100, z: p.z }, far = { x: p.x + 1000, z: p.z }
    expect(pirateMarks(st)).toEqual([])
    let fresh = 0
    for (let i = 0; i < 30; i++) { fresh += updateSight(st, far, FLAT, 0, FRAME).fresh.length; st.tick++ }
    expect(fresh).toBe(0); expect(pirateMarks(st)).toEqual([]); expect(st.warned).toEqual([])
    for (let i = 0; i < 30; i++) { fresh += updateSight(st, near, FLAT, 0, FRAME).fresh.length; st.tick++ }
    expect(fresh).toBe(1) // (once, however long it stays in sight)
    expect(p.sighted).toBe(true); expect(inSight(p)).toBe(true); expect(st.warned).toEqual([p.route])
    expect(pirateMarks(st)).toHaveLength(1); expect(pirateMarks(st)[0]!.alpha).toBe(1)
    const seenAt = { x: p.x, z: p.z }
    p.x += 200 // it moves on while the player is looking elsewhere: the mark stays where it was last seen, and fades
    for (let i = 0; i < 60 * 2; i++) { updateSight(st, far, FLAT, 0, FRAME); st.tick++ }
    const m = pirateMarks(st)
    expect(m).toHaveLength(1); expect(m[0]!.x).toBe(seenAt.x); expect(m[0]!.alpha).toBeLessThan(1); expect(m[0]!.alpha).toBeGreaterThan(0)
    for (let i = 0; i < 60 * (TUNING.pirates.seenFade + 1); i++) { updateSight(st, far, FLAT, 0, FRAME); st.tick++ }
    expect(pirateMarks(st)).toEqual([])
    fresh = 0
    for (let i = 0; i < 30; i++) { fresh += updateSight(st, near, FLAT, 0, FRAME).fresh.length; st.tick++ }
    expect(fresh).toBe(0) // (a band already seen is not announced again)
    expect(st.warned).toEqual([p.route])
  })
  it('a wreck is never a mark', () => {
    const st: Pirates = { ships: [pirateAt(0, w.routes, 0, 400, 'pirateSmall', 'beaten')], warned: [], tick: 0 }
    for (let i = 0; i < 30; i++) { updateSight(st, { x: st.ships[0]!.x + 50, z: st.ships[0]!.z }, FLAT, 0, FRAME); st.tick++ }
    expect(pirateMarks(st)).toEqual([])
  })
})

describe('the pirates: the save', () => {
  it('round-trips the bands (state, place, what became of them) and the warned routes', () => {
    const st = spawnPirates(1, w.routes)
    st.warned = [st.ships[0]!.route]
    st.ships[0]!.sighted = true; st.ships[0]!.fights = 2; st.ships[0]!.cargo = false
    st.ships[1] && (st.ships[1].state = 'beaten', st.ships[1].salvaged = true)
    for (let i = 0; i < 600; i++) stepPirates(st, ctxOf(), FRAME)
    const back = decodePirates(encodePirates(st), w.routes, 1e5, 1)!
    expect(back).toBeDefined()
    expect(back.warned).toEqual(st.warned)
    expect(back.ships).toHaveLength(st.ships.length)
    st.ships.forEach((p, i) => {
      const q = back.ships[i]!
      expect([q.id, q.hull, q.route, q.dir, q.state, q.fights, q.cargo, q.sighted, q.salvaged]).toEqual([p.id, p.hull, p.route, p.dir, p.state, p.fights, p.cargo, p.sighted, p.salvaged])
      expect(q.x).toBeCloseTo(p.x, 1); expect(q.z).toBeCloseTo(p.z, 1); expect(q.heading).toBeCloseTo(p.heading, 1)
      expect(q.seenT).toBe(Infinity) // (the sight is not saved)
    })
  })
  it('a pirate saved in a Standoff comes back patrolling (the fight has its own save)', () => {
    const st: Pirates = { ships: [pirateAt(0, w.routes, 0, 400, 'pirateMedium')], warned: [], tick: 0 }
    beginEngage(st.ships[0]!)
    expect(decodePirates(encodePirates(st), w.routes, 1e5, 1)!.ships[0]!.state).toBe('patrol')
  })
  it('rejects anything that is not a save of this world: nothing, junk, another version, a route that is not there, a place outside the world, repeated bands', () => {
    const good = encodePirates(spawnPirates(1, w.routes)), a = JSON.parse(good) as unknown[]
    expect(decodePirates(good, w.routes, 1e5, 1)).toBeDefined()
    for (const bad of [null, undefined, '', 'x', '{}', '[2,[]]', '[1]', JSON.stringify([1, [], [0, 0, 999, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]]), JSON.stringify([1, [], [0, 0, 0, 1, 0, 1e9, 0, 0, 0, 0, 0, 0, 1, 0, 0]]), JSON.stringify([1, [], [0, 0, 0, 1, 0, 0, 0, 0, 9, 0, 0, 0, 1, 0, 0]]), JSON.stringify([1, [], a[2], a[2]])]) expect(decodePirates(bad as string | null | undefined, w.routes, 1e5), String(bad)).toBeUndefined()
    expect(decodePirates(good, [], 1e5)).toBeUndefined() // (no such route in a world without routes)
  })
})



describe('the pirates in a real-time fight (Q497)', () => {
  const engaged = (): { p: ReturnType<typeof pirateAt>; st: Pirates } => { const p = pirateAt(0, w.routes, 0, 400, 'pirateMedium', 'stalk', -1); beginEngage(p); return { p, st: { ships: [p], warned: [], tick: 0 } } }
  const player = (p: { x: number; z: number }, d: number) => ({ x: p.x + d, z: p.z, vx: 0, vz: 0 })
  it('beginEngage keeps the pirate sailing (counts the fight, no braking); without the fight\'s steering an engaged pirate still stands still, with it the pirate moves and steers toward a beam on the player', () => {
    const { p, st } = engaged(); p.speed = 6; beginEngage(p)
    expect(p.speed).toBe(6); expect(p.state).toBe('engage')
    const x = p.x, z = p.z
    for (let i = 0; i < 60; i++) stepPirates(st, ctxOf({ hunt: true }), FRAME)
    expect(p.x).toBe(x); expect(p.z).toBe(z) // (nobody steers it)
    const pl = player(p, 40), h0 = p.heading
    for (let i = 0; i < 600; i++) stepPirates(st, ctxOf({ hunt: true, player: pl, fight: { pirate: p.id, target: pl, speedMul: 1 } }), FRAME)
    expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(5); expect(p.heading).not.toBe(h0); expect(p.state).toBe('engage')
  })
  it('Q657 S4: the fight\'s turnMul (the pirate\'s Pilot) raises an engaged pirate\'s yaw rate; a pirate that is not the engaged one ignores it', () => {
    const peak = (turnMul: number, engage: boolean): number => {
      const { p, st } = engaged(), pl = { x: p.x, z: p.z - 60, vx: 0, vz: 0 }; p.speed = 8; p.heading = 0 // (the player abeam-behind: it has to turn hard)
      if (!engage) { p.state = 'stalk' }
      let m = 0
      for (let i = 0; i < 180; i++) { stepPirates(st, ctxOf({ hunt: true, player: pl, fight: { pirate: engage ? p.id : p.id + 99, target: pl, speedMul: 1, turnMul } }), FRAME); m = Math.max(m, Math.abs(p.yawRate)) }
      return m
    }
    expect(peak(2, true)).toBeGreaterThan(peak(1, true) * 1.3)
    expect(peak(1, true)).toBeLessThanOrEqual(HULLS.pirateMedium.maxYawRate + 1e-6)
    expect(peak(3, false)).toBeCloseTo(peak(1, false), 9)
  })
  it('the speed cap follows the sails lost (speedMul): a pirate with 0.6 of its speed never exceeds it', () => {
    const { p, st } = engaged(), pl = player(p, 120)
    for (let i = 0; i < 1800; i++) stepPirates(st, ctxOf({ hunt: true, player: pl, fight: { pirate: p.id, target: pl, speedMul: 0.6 } }), FRAME)
    expect(p.speed).toBeLessThanOrEqual(HULLS.pirateMedium.speed * 0.6 + 1e-6)
  })
  it('an engaged pirate is a moving hull collider and a solid for the others (the ships cannot pass through each other)', () => {
    const { p, st } = engaged(); p.speed = 5; p.vx = 3; p.vz = 4
    const cols = pirateColliders(st, p.x, p.z)
    expect(cols.length).toBeGreaterThan(0); expect(cols.every((c) => c.kind === 'ship')).toBe(true)
  })
  it('the stuck handler never takes an engaged pirate out of the fight (it only flips its patrol direction)', () => {
    const { p, st } = engaged(), pl = player(p, 30)
    p.speed = 0
    for (let i = 0; i < 60 * 40; i++) { p.speed = 0; stepPirates(st, ctxOf({ hunt: true, player: pl, fight: { pirate: p.id, target: pl, speedMul: 1 } }), FRAME); p.x = p.x; if (p.state !== 'engage') break }
    expect(p.state).toBe('engage')
  })
  it('escaped: the pirate patrols again at once (it keeps its speed) with the 60 s hold; its fight was counted', () => {
    const { p } = engaged(); p.speed = 7
    endEngage(p, 'escaped')
    expect(p.state).toBe('patrol'); expect(p.hold).toBe(TUNING.pirates.escapedHold); expect(p.hold).toBe(60); expect(p.speed).toBe(7); expect(p.fights).toBe(1)
  })
})
