// Q497 stage 1T: the ship tiers (TUNING.tiers, src/sim/vessel.ts): the table, the saved ids, the speed invariants between the tiers and the pirates, the player's guns, the large pirate (test scenes only), and the lost-sails speed rule.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sailsOfHull, speedMul } from '../src/sim/battle.ts'
import { decodeFightState, encodeFight, newDuel, playerShip, shipOf } from '../src/sim/fight.ts'
import { hullsAfter } from '../src/sim/fightSave.ts'
import { bookInfoRows, type BookInfo } from '../src/sim/book.ts'
import { CREW_MODELS } from '../src/sim/crew.ts'
import { clampHull, hullMax, needsRepair } from '../src/sim/encounter.ts'
import { crewAboard, scatterPeople } from '../src/sim/scatter.ts'
import { joinedCrew, strandedSites } from '../src/sim/stranded.ts'
import { CREW_ROLES } from '../src/content/book.ts'
import { hullOf } from '../src/sim/collision.ts'
import { HULLS, playerGuns, type HullKind } from '../src/sim/hulls.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { spawnPirates } from '../src/sim/pirates.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { HULL_KINDS, spawnTraffic } from '../src/sim/traffic.ts'
import { SCENES, sceneByName, sceneFight } from '../src/sim/testScenes.ts'
import { setTerrainOverride } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { decodeVessel, encodeVessel, isShipTier, parseVessel, shipTiers, vesselClass, VESSELS } from '../src/sim/vessel.ts'
import { getWorld } from '../src/sim/world.ts'

const PIRATES: HullKind[] = (Object.keys(HULLS) as HullKind[]).filter((k) => HULLS[k].role === 'pirate')
const SHIPS: ('shipSmall' | 'ship' | 'shipLarge')[] = ['shipSmall', 'ship', 'shipLarge']
const sailsOf = (model: string): number => MODEL_FOOTPRINTS[model]!.nodes.filter((n) => n.name.startsWith('sail')).length

describe('the tier table (TUNING.tiers)', () => {
  it('has the four tiers in order with the agreed numbers', () => {
    const t = shipTiers()
    expect(t.map((r) => r.id)).toEqual(['sailboat', 'shipSmall', 'ship', 'shipLarge'])
    expect(t.map((r) => r.tier)).toEqual([1, 2, 3, 4])
    expect(t.map((r) => r.speed)).toEqual([15, 17, 15, 10])
    expect(t.slice(1).map((r) => r.hull)).toEqual([9, 12, 18])
    expect(t.map((r) => r.gunsPerSide)).toEqual([0, 1, 1, 1]) // (one gun spot per side on every model)
    expect(t.map((r) => r.work)).toEqual([2, 2, 3, 4])
    expect(t.map((r) => r.hold)).toEqual([8, 10, 12, 16])
    expect(t.map((r) => r.seats)).toEqual([4, 4, 8, 10])
  })
  it('reload and cooldowns: the T4 is twice as fast as the T3 (Pavel 2026-11-20)', () => {
    const t = TUNING.tiers
    expect([t.sailboat.reload, t.shipSmall.reload, t.ship.reload, t.shipLarge.reload]).toEqual([0, 10, 8, 4]); expect([t.sailboat.coolRate, t.shipSmall.coolRate, t.ship.coolRate, t.shipLarge.coolRate]).toEqual([1, 1.25, 1, 0.5])
    expect(t.shipLarge.reload).toBe(t.ship.reload / 2); expect(t.shipLarge.coolRate).toBe(t.ship.coolRate / 2)
  })
  it('the sailboat row matches the sailboat tuning; the ships are drawn from ship-small / -medium / -large', () => {
    expect(TUNING.tiers.sailboat.speed).toBe(TUNING.sailboat.speed)
    expect(TUNING.tiers.shipSmall.model).toBe('ship-small'); expect(TUNING.tiers.ship.model).toBe('ship-medium'); expect(TUNING.tiers.shipLarge.model).toBe('ship-large')
  })
  it('vesselClass reads the table: tier, speed, work, seats, guns, crew and spots; the sailboat never fights', () => {
    for (const id of ['sailboat', ...SHIPS] as const) {
      const c = vesselClass(id), r = TUNING.tiers[id]
      expect([c.tier, c.speed, c.work, c.seats, c.cargo, c.guns]).toEqual([r.tier, r.speed, r.work, r.seats, r.seats, r.gunsPerSide > 0])
    }
    expect(vesselClass('dinghy').tier).toBe(0)
    for (const id of SHIPS) {
      const c = vesselClass(id)
      expect(c.crew.length, id).toBe(TUNING.tiers[id].work) // a ship starts with its whole working crew aboard
      expect(c.joinSpots.length, id).toBe(TUNING.tiers[id].seats)
      expect(c.hireSpots.length, id).toBe(c.crew.length - 1)
      expect(new Set(c.crew.map((m) => m.index)).size).toBe(c.crew.length)
    }
    expect(vesselClass('sailboat').guns).toBe(false); expect(vesselClass('dinghy').guns).toBe(false)
    expect(SHIPS.every((v) => isShipTier(v))).toBe(true); expect(isShipTier('sailboat')).toBe(false)
  })
  it('crew and seat spots lie along the ship (inside its hull length, at the deck heights of the medium ship)', () => {
    for (const id of SHIPS) {
      const half = MODEL_FOOTPRINTS[TUNING.tiers[id].model]!.size[2]! / 2, c = vesselClass(id)
      for (const m of [...c.crew, ...c.joinSpots]) { expect(Math.abs(m.bow), id).toBeLessThan(half); expect(Math.abs(m.side)).toBeLessThan(2.4); expect(m.up).toBeGreaterThan(2) }
    }
  })
})

describe('the vessel ids', () => {
  it('an old save with "ship" decodes (T3 keeps the id); the new ids round-trip; junk is rejected', () => {
    expect(decodeVessel('[1,"ship"]')).toEqual({ v: 'ship', picked: false })
    for (const v of VESSELS) expect(decodeVessel(encodeVessel(v))).toEqual({ v, picked: true })
    expect(decodeVessel('[1,"shipHuge"]')).toBeUndefined()
  })
  it('?vessel= accepts shipSmall and shipLarge', () => {
    expect(parseVessel('shipSmall')).toBe('shipSmall'); expect(parseVessel('shipLarge')).toBe('shipLarge'); expect(parseVessel('ship')).toBe('ship')
    expect(parseVessel('small')).toBeUndefined(); expect(parseVessel(null)).toBeUndefined(); expect(parseVessel('constructor')).toBeUndefined()
  })
})

describe('speeds: the tiers against the pirates', () => {
  beforeAll(() => setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })) // flat ground: slopes would add their own push
  afterAll(() => setTerrainOverride(undefined))
  it('the pirates: small 13, medium 12, large 11 m/s', () => {
    expect([HULLS.pirateSmall.speed, HULLS.pirateMedium.speed, HULLS.pirateLarge.speed]).toEqual([13, 12, 11])
  })
  it('T2 and T3 are faster than every pirate (sailing away always works)', () => {
    for (const k of PIRATES) for (const v of ['shipSmall', 'ship'] as const) expect(TUNING.tiers[v].speed, `${v} vs ${k}`).toBeGreaterThan(HULLS[k].speed)
  })
  it('T4 is slower than every whole pirate but faster than every pirate that has lost one sail', () => {
    const t4 = TUNING.tiers.shipLarge.speed
    for (const k of PIRATES) {
      const sails = sailsOf(HULLS[k].model)
      expect(sails, k).toBeGreaterThanOrEqual(1)
      expect(t4, `${k} whole`).toBeLessThan(HULLS[k].speed)
      expect(t4, `${k} one sail down`).toBeGreaterThan(HULLS[k].speed * speedMul(1, sails))
    }
  })
  it('the throttle tops out at the tier speed (full throttle on flat ground reaches it, not the old 28 m/s)', () => {
    for (const id of SHIPS) {
      const s = newShip(0, 0, 0)
      s.gear = s.fromGear = 1
      if (id !== 'ship') s.tier = id
      const wind = { dx: 0, dz: 0, speed: 0 }
      for (let i = 0; i < 60 * 80; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, wind, 1, 1 / 60)
      expect(speedOf(s), id).toBeGreaterThan(TUNING.tiers[id].speed - 1.5)
      expect(speedOf(s), id).toBeLessThan(TUNING.tiers[id].speed + 0.5)
    }
  })
  it('the hull circles stretch with the ship (small shorter, large longer than the medium)', () => {
    const e = (t?: 'shipSmall' | 'shipLarge') => hullOf(t ? { tier: t } : {}).offs[0]!
    expect(e('shipSmall')).toBeLessThan(e()); expect(e('shipLarge')).toBeGreaterThan(e())
  })
})

describe('the player\'s guns and the Standoff', () => {
  it('playerGuns has gunsPerSide a side, both sides, the sailboat and the dinghy none', () => {
    for (const id of SHIPS) {
      const g = playerGuns(id), n = TUNING.tiers[id].gunsPerSide
      expect(g.length, id).toBe(2 * n); expect(g.filter((q) => q.side > 0).length).toBe(n); expect(g.filter((q) => q.side < 0).length).toBe(n)
    }
    expect(playerGuns('sailboat')).toEqual([]); expect(playerGuns('dinghy')).toEqual([])
  })
  it('a fight builds the player\'s ship from its tier: hull, guns, crew, sails (from its model); the sailboat cannot fight', () => {
    for (const id of SHIPS) {
      const p = shipOf(newDuel(1, 'pirateMedium', id), 'you:0')!.stats, r = TUNING.tiers[id]
      expect([p.hullMax, p.gunsMax, p.crewMax, p.sailHp.length]).toEqual([r.hull, { port: r.gunsPerSide, starboard: r.gunsPerSide }, r.work, sailsOf(r.model)])
    }
    expect(() => playerShip('sailboat')).toThrow()
    expect(shipOf(newDuel(1, 'pirateMedium'), 'you:0')!.vessel).toBe('ship')
    expect(shipOf(newDuel(1, 'pirateMedium', 'shipLarge', 99), 'you:0')!.stats.hull).toBe(18) // (the hull is clamped to the tier's maximum)
  })
  it('the pirates\' own fight stats: large = hull 14, morale 10, one gun a side, two sails', () => {
    const p = shipOf(newDuel(1, 'pirateLarge'), 'pir:0')!.stats
    expect([p.hullMax, p.moraleMax, p.gunsMax, p.sailHp.length]).toEqual([14, 10, { port: 1, starboard: 1 }, 2])
    expect(HULLS.pirateLarge.model).toBe('ship-pirate-large')
  })
})

describe('the large pirate (pirateLarge)', () => {
  it('is the last hull kind in the save order, and a pirate', () => {
    expect(HULL_KINDS[HULL_KINDS.length - 1]).toBe('pirateLarge')
    expect(HULL_KINDS.indexOf('pirateLarge')).toBe(15); expect(HULL_KINDS).toHaveLength(16)
    expect(HULLS.pirateLarge.role).toBe('pirate')
  })
  it('never sails in traffic and does not spawn in any world yet (only once the player owns a T4; the test scenes use it)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = getWorld(seed)
      expect(spawnTraffic(seed, w.routes).ships.some((t) => t.hull === 'pirateLarge'), `traffic ${seed}`).toBe(false)
      expect(spawnPirates(seed, w.routes).ships.some((p) => p.hull === 'pirateLarge' && !p.leg), `pirates ${seed}`).toBe(false) // (Q518: the pirate line's ships are pirateLarge, always out in seed 1)
    }
  })
})

describe('lost sails slow a ship (Q497)', () => {
  it('speedMul = 1 - 0.4 x lost / sails: whole 1, one of two 0.8, all of them 0.6, clamped', () => {
    expect(speedMul(0, 2)).toBe(1); expect(speedMul(1, 2)).toBeCloseTo(0.8, 12); expect(speedMul(2, 2)).toBeCloseTo(0.6, 12); expect(speedMul(1, 1)).toBeCloseTo(0.6, 12)
    expect(speedMul(5, 2)).toBeCloseTo(0.6, 12); expect(speedMul(-1, 2)).toBe(1); expect(speedMul(0, 0)).toBe(1)
    expect(TUNING.battle.sailSlow).toBe(0.4)
  })
  it('counts the real sail nodes of the models (small 1, medium 2, large 2, the pirates alike)', () => {
    expect(['ship-small', 'ship-medium', 'ship-large', 'ship-pirate-small', 'ship-pirate-medium', 'ship-pirate-large'].map(sailsOfHull)).toEqual([1, 2, 2, 1, 2, 2])
  })
})

describe('the Q497 test scenes', () => {
  it('battle-small: the small ship against the small pirate; battle-large: the large ship against the large pirate with one sail gone', () => {
    expect(SCENES.some((s) => s.name === 'battle-small') && SCENES.some((s) => s.name === 'battle-large')).toBe(true)
    const a = sceneFight(sceneByName('battle-small')!)!, b = sceneFight(sceneByName('battle-large')!)!
    const [ap, ae] = a.ships.map((x) => x.stats), [bp, be] = b.ships.map((x) => x.stats)
    expect([a.ships[0]!.vessel, a.ships[1]!.who, ap!.hullMax, ae!.hullMax]).toEqual(['shipSmall', 'pirateSmall', 9, 6])
    expect([b.ships[0]!.vessel, b.ships[1]!.who, bp!.hullMax, be!.hullMax, bp!.gunsMax, be!.gunsMax]).toEqual(['shipLarge', 'pirateLarge', 18, 14, { port: 1, starboard: 1 }, { port: 1, starboard: 1 }])
    expect(be!.sailHp).toEqual([0, 2]); expect(bp!.sailHp).toEqual([2, 2])
    expect(sceneByName('battle-small')!.vessel).toBe('shipSmall'); expect(sceneByName('battle-large')!.vessel).toBe('shipLarge')
  })
})

describe('review fixes (Q497 1T)', () => {
  it('the fight save round-trips the vessel (vs); the sailboat and junk are rejected', () => {
    for (const v of ['shipSmall', 'ship', 'shipLarge'] as const) {
      const f = newDuel(3, 'pirateMedium', v), back = decodeFightState(encodeFight(f))
      expect(back?.ships[0]!.vessel).toBe(v); expect(encodeFight(back!)).toBe(encodeFight(f))
    }
    const o = JSON.parse(encodeFight(newDuel(3, 'pirateSmall'))) as { ships: { vs: unknown }[] }
    for (const bad of ['sailboat', 'dinghy', 'raft', 7, null]) { const c = JSON.parse(JSON.stringify(o)); c.ships[0].vs = bad; expect(decodeFightState(JSON.stringify(c)), String(bad)).toBeUndefined() }
  })
  it('hullMax / clampHull / needsRepair follow the tier; an unarmed vessel never clobbers a saved hull', () => {
    expect([hullMax('shipSmall'), hullMax('ship'), hullMax('shipLarge')]).toEqual([9, 12, 18])
    expect(hullMax('sailboat')).toBe(12); expect(hullMax('dinghy')).toBe(12)
    expect(clampHull(undefined, 'sailboat')).toBe(12); expect(clampHull(12, 'sailboat')).toBe(12); expect(clampHull(15, 'shipLarge')).toBe(15); expect(clampHull(15, 'shipSmall')).toBe(9)
    expect(needsRepair(15, 'shipLarge')).toBe(true); expect(needsRepair(18, 'shipLarge')).toBe(false); expect(needsRepair(12)).toBe(false)
    const lost = newDuel(1, 'pirateLarge', 'shipLarge'); lost.over = { winner: 'enemy', how: 'sunk', fates: {} }
    expect(hullsAfter(lost)).toEqual({ 'you:0': 18 })
    const won = newDuel(1, 'pirateSmall', 'shipLarge', 14); won.over = { winner: 'player', how: 'sunk', fates: {} }
    expect(hullsAfter(won)).toEqual({ 'you:0': 14 })
  })
  it('joinedCrew numbers the travellers from the crew length (4 on the large ship)', () => {
    const ids = strandedSites(1).slice(0, 2).map((x) => x.id)
    expect(joinedCrew(1, ids, undefined, 4).map((m) => m.index)).toEqual([4, 5]); expect(joinedCrew(1, ids).map((m) => m.index)).toEqual([3, 4])
  })
  it('personnel rows name every crew member of the small (2) and large (4) ship; the models match the scatter looks', () => {
    const b = (vessel: BookInfo['vessel']): BookInfo => ({ vessel, timber: 0, holdCap: 10, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 17 })
    const rows = (v: BookInfo['vessel']) => bookInfoRows('personnel', b(v)).filter((r) => r.id.startsWith('crew:'))
    expect(rows('shipSmall').map((r) => r.label)).toEqual(CREW_ROLES.slice(0, 2)); expect(rows('shipLarge').map((r) => r.label)).toEqual(CREW_ROLES.slice(0, 4))
    expect(CREW_ROLES).toHaveLength(4)
    for (const v of ['shipSmall', 'ship', 'shipLarge'] as const) for (const m of vesselClass(v).crew) expect(m.model, `${v} ${m.index}`).toBe(CREW_MODELS[m.index])
  })
  it('scatter only takes the crew really aboard: 2 on the small ship, 4 on the large', () => {
    expect(crewAboard({ crewOut: [] }, 2)).toEqual([0, 1]); expect(crewAboard({ crewOut: [] }, 4)).toEqual([0, 1, 2, 3]); expect(crewAboard({ crewOut: [{ idx: 3, vi: 0 }] }, 4)).toEqual([0, 1, 2])
    const sites = strandedSites(7), world = getWorld(7), v = world.villages[0]!.village
    const input = (n: number) => ({ x: v.cx + 400, z: v.cz, crew: crewAboard({ crewOut: [] }, n), travellers: [] as { id: number; home: number }[], places: [0, 1, 2] })
    for (const n of [2, 4]) for (let f = 1; f < 12; f++) { const r = scatterPeople(7, f, input(n)); for (const c of r.crewOut) expect(c.idx).toBeLessThan(n); for (const st of r.strays) expect(st).toBeDefined(); expect(r.crewOut.length + r.strays.length + r.home.length).toBeLessThanOrEqual(n) }
    expect(sites.length).toBeGreaterThan(0)
  })
})

describe('review fixes', () => {
  it('a battle scene sailed in an unarmed vessel (?vessel=sailboat / dinghy) gets no fight instead of throwing', () => {
    const sc = sceneByName('battle')!
    expect(() => sceneFight(sc, 'sailboat')).not.toThrow()
    expect(sceneFight(sc, 'sailboat')).toBeUndefined()
    expect(sceneFight(sc, 'dinghy')).toBeUndefined()
    expect(sceneFight(sc, 'shipLarge')?.ships[0]!.vessel).toBe('shipLarge')
  })
})

