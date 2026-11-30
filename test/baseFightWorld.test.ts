// Q772 S3b: the pirate base's fight in the world (Pavel 2026-11-30): when it fires, its rig (muzzles, label points), no Interact row against it, the panel's Walls / Guns only, the all-round zone, the base save's fight counter, the Log line, the scenes and the debug route.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { baseFightsVessel, baseFoePose, baseRig, baseShouldFire, baseUnbreakable, baseVolleyHitsDinghy } from '../src/sim/baseFight.ts'
import { basePieces } from '../src/sim/baseLayout.ts'
import { decodeBase, encodeBase, newBaseState } from '../src/sim/baseSave.ts'
import { baseSpot } from '../src/sim/baseSpot.ts'
import { SCENES, baseStartSpot } from '../src/sim/testScenes.ts'
import { eventLine, decodeEventLog, encodeEventLog } from '../src/sim/eventLog.ts'
import { aimChance, baseShip, newFight, pirateShip, playerShip, shipOf } from '../src/sim/fight.ts'
import { stripOf } from '../src/sim/aimUi.ts'
import { assignSlots, buildGrid } from '../src/sim/aimGrid.ts'
import { buildZone, zoneStale } from '../src/sim/zoneMesh.ts'
import { BASE_SHIP_ID } from '../src/sim/namedIds.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { PHYSICAL, decide } from '../src/input/controlMode.ts'
import { groupSummaryLines, newGroup, packGroup, packReport, reportOfShot, shotText, unpackGroup, unpackReport } from '../src/sim/shotReport.ts'
import type { Shot } from '../src/sim/fightRules.ts'

const SEED = 1, src = (p: string): string => readFileSync(p, 'utf8')

describe('when the base fires (baseShouldFire)', () => {
  const ok = { standing: true, fight: false, hold: 0, dist: 80 }
  it('fires within TUNING.base.trigger m while standing, with no fight on and no hold', () => {
    expect(baseShouldFire(ok)).toBe(true)
    expect(baseShouldFire({ ...ok, dist: TUNING.base.trigger })).toBe(true)
    expect(baseShouldFire({ ...ok, dist: TUNING.base.trigger + 1 })).toBe(false)
  })
  it('not while destroyed, in a fight, or holding its fire (the 60 s after a fight)', () => {
    expect(baseShouldFire({ ...ok, standing: false })).toBe(false)
    expect(baseShouldFire({ ...ok, fight: true })).toBe(false)
    expect(baseShouldFire({ ...ok, hold: 0.5 })).toBe(false)
    expect(TUNING.base.trigger).toBe(95); expect(TUNING.base.hold).toBe(60); expect(TUNING.battle.escape).toBe(160)
  })
  it('a base with no working guns does not fire (no fight, no toast)', () => {
    expect(baseShouldFire({ ...ok, guns: 0 })).toBe(false); expect(baseShouldFire({ ...ok, guns: 1 })).toBe(true)
  })
  it('it is unbreakable while a named ship sails; the dinghy has no hull to fight with', () => {
    expect(baseUnbreakable(false)).toBe(true); expect(baseUnbreakable(true)).toBe(false)
    expect(baseFightsVessel('dinghy')).toBe(false)
    for (const v of ['sailboat', 'shipSmall', 'ship', 'shipLarge'] as const) expect(baseFightsVessel(v)).toBe(true)
  })
})

describe('the base rig (the picture\'s fixed enemy)', () => {
  const spot = baseSpot(SEED)!, rig = baseRig(SEED)!, pose = baseFoePose(SEED)!
  it('has a pose at the base\'s middle looking where its gate looks', () => {
    expect(pose.x).toBe(spot.x); expect(pose.z).toBe(spot.z)
    expect(-Math.sin(pose.heading)).toBeCloseTo(Math.cos(spot.face), 6); expect(-Math.cos(pose.heading)).toBeCloseTo(Math.sin(spot.face), 6)
    expect(baseRig(99)).toBeUndefined(); expect(baseFoePose(99)).toBeUndefined()
  })
  it('the muzzles stand on the two gun towers NEAREST the target, from any direction, each gun its own', () => {
    const cannons = basePieces(SEED).filter((p) => p.kind === 'cannon' && p.gun >= 0)
    const towers = [...new Set(cannons.map((c) => c.gun))].map((g) => cannons.find((c) => c.gun === g)!)
    expect(towers.length).toBe(4)
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, from = { x: spot.x + Math.cos(a) * 85, z: spot.z + Math.sin(a) * 85 }
      const near = [...towers].sort((p, q) => Math.hypot(p.x - from.x, p.z - from.z) - Math.hypot(q.x - from.x, q.z - from.z)).slice(0, 2)
      const m0 = rig.muzzle('port', 0, from), m1 = rig.muzzle('starboard', 1, from)
      expect(Math.hypot(m0.x - m1.x, m0.z - m1.z)).toBeGreaterThan(5) // (two different towers, whatever mount the fight names)
      expect(rig.muzzle('port', 2, from)).toEqual(m0) // (more guns than towers: round again)
      for (const m of [m0, m1]) expect(near.some((c) => Math.hypot(c.x - m.x, c.z - m.z) < 0.01)).toBe(true)
    }
  })
  it('the label points: the wall toward the player, the two nearest gun towers, the keep top; the box ends span the base', () => {
    const from = { x: spot.x + 70, z: spot.z }, a = rig.anchors(from)
    expect(Math.hypot(a.hull.x - spot.x, a.hull.z - spot.z)).toBeCloseTo(TUNING.base.apothem, 5)
    expect((a.hull.x - spot.x) * (from.x - spot.x) + (a.hull.z - spot.z) * (from.z - spot.z)).toBeGreaterThan(0)
    expect(a.sails.y).toBeGreaterThan(a.gun.y)
    const [l, r, top] = rig.ends(from)
    expect(Math.hypot(l.x - r.x, l.z - r.z)).toBeGreaterThan(2 * TUNING.base.apothem - 1); expect(top.y).toBeGreaterThan(spot.y + 8)
  })
})

describe('no Give up against the base', () => {
  it('the strip has no Interact row against the base, but keeps it against a pirate ship', () => {
    const vsBase = newFight(1, [playerShip('ship'), baseShip()]), vsPirate = newFight(1, [playerShip('ship'), pirateShip('pirateSmall', 0)])
    expect(stripOf(vsBase, 'you:0')).toEqual(['cannons', 'defence', 'leave'])
    expect(stripOf(vsPirate, 'you:0')).toEqual(['cannons', 'defence', 'interact', 'leave'])
    expect(stripOf(newFight(1, [playerShip('sailboat'), baseShip()]), 'you:0')).toEqual(['defence', 'leave'])
  })
  it('no hit chance is shown while the walls are unbreakable, and one once they can be broken', () => {
    const f = newFight(1, [playerShip('ship'), baseShip({ immune: true })]), P = { 'you:0': { x: 0, z: 0, heading: 0 }, [BASE_SHIP_ID]: { x: 60, z: 0, heading: 0 } }
    expect(aimChance(f, 'you:0', BASE_SHIP_ID, 'hull', 'round', P)).toBeUndefined()
    shipOf(f, BASE_SHIP_ID)!.immune = false
    expect(aimChance(f, 'you:0', BASE_SHIP_ID, 'hull', 'round', P)).toBeGreaterThan(0)
  })
})

describe('the labels, the zone, the save and the log', () => {
  it('a part with no anchor has no label: the grid gives the base a Walls and a Guns label only', () => {
    const stage = { x: 400, y: 0, w: 800, h: 700 }, box = { x: 700, y: 200, w: 200, h: 150 }
    expect(Object.keys(assignSlots(box, { hull: { x: 760, y: 320 }, gun: { x: 820, y: 230 } }, [])).length).toBe(0) // (no slots to take: nothing assigned)
    const g = buildGrid([{ ship: BASE_SHIP_ID, box, anchors: { hull: { x: 760, y: 320 }, gun: { x: 820, y: 230 } }, gone: { sails: true, crew: true } }], stage, { w: 120, h: 30 }, 8)
    expect(g.map((s) => s.part).sort()).toEqual(['gun', 'hull'])
  })
  it('the all-round zone covers the whole disc: no limit lines, vertices on every side, rebuilt when the flag changes', () => {
    const ground = (): number => 0, round = buildZone({ x: 0, z: 0, heading: 0, allRound: true }, 0.3, ground), fan = buildZone({ x: 0, z: 0, heading: 0 }, 0.3, ground)
    const ahead = (z: ReturnType<typeof buildZone>): boolean => z.points.some((_, i) => i % 3 === 2 && z.points[i - 2]! > -2 && z.points[i - 2]! < 2 && z.points[i]! < -40) // (a vertex dead ahead, beyond 40 m)
    const astern = (z: ReturnType<typeof buildZone>): boolean => z.points.some((_, i) => i % 3 === 2 && z.points[i - 2]! > -2 && z.points[i - 2]! < 2 && z.points[i]! > 40)
    expect(ahead(round) && astern(round)).toBe(true); expect(ahead(fan) || astern(fan)).toBe(false)
    expect(zoneStale({ x: 0, z: 0, heading: 0, allRound: true }, { x: 0, z: 0, heading: 0 })).toBe(true)
    expect(zoneStale({ x: 0, z: 0, heading: 0 }, { x: 0, z: 0, heading: 0 })).toBe(false)
  })
  it('the base save keeps the number of fights (the dice of the next one); a fresh base has none and writes no field', () => {
    expect(JSON.parse(encodeBase(newBaseState())).fights).toBeUndefined()
    const s = { ...newBaseState(), hull: 9, guns: [1, 2] as [number, number], fights: 3 }
    expect(decodeBase(encodeBase(s), 55)).toEqual(s)
    expect(decodeBase(JSON.stringify({ v: 1, hull: 9, guns: [1, 2], fallen: [], fights: 'x' }), 55)?.fights).toBeUndefined()
  })
  it('the Log kind baseDown is appended last and says where', () => {
    const log = [{ kind: 'baseSeen' as const, v: 1 }, { kind: 'baseDown' as const, v: 1 }]
    expect(decodeEventLog(encodeEventLog(log), 5)).toEqual(log)
    expect(JSON.parse(encodeEventLog(log))[2][0]).toBe(JSON.parse(encodeEventLog([{ kind: 'baseSeen', v: 0 }]))[1][0] + 1)
    expect(eventLine({ kind: 'baseDown', v: 1 }, ['A', 'Saltwick'])).toContain('Saltwick'); expect(eventLine({ kind: 'baseDown', v: 1 }, ['A', 'Saltwick'])).not.toMatch(/Q\d{3}|\{/)
  })
})

describe('the dinghy (Pavel: a hit sinks it, you wake up)', () => {
  it('one volley: deterministic per fight number, about 1 - 0.7^2 of them hit, and a lone ball is a third as likely twice over', () => {
    const rate = (balls: number): number => { let n = 0; for (let f = 1; f <= 600; f++) if (baseVolleyHitsDinghy(1, f, balls)) n++; return n / 600 }
    expect(baseVolleyHitsDinghy(1, 3, 2)).toBe(baseVolleyHitsDinghy(1, 3, 2))
    expect(rate(2)).toBeGreaterThan(0.43); expect(rate(2)).toBeLessThan(0.59)
    expect(rate(1)).toBeGreaterThan(0.24); expect(rate(1)).toBeLessThan(0.36)
  })
  it('main.ts: the toast starts a short timer, the volley then needs the base standing and the dinghy still in reach, and a hit is the usual loss', () => {
    const main = src('src/main.ts'), fn = main.slice(main.indexOf('function stepBaseDinghy'), main.indexOf('function stepBaseDinghy') + 900)
    expect(main).toContain('baseDinghyT = TUNING.base.dinghyDelay'); expect(fn).toContain('baseDistNow() > TUNING.base.trigger'); expect(fn).toContain('startLoss(0)')
  })
})

describe('walls wording in the shot lines', () => {
  const shot = { from: 'you:0', to: BASE_SHIP_ID, weapon: 'cannons', ammo: 'round', mount: 'starboard', part: 'hull', gun: 0, facing: 'port', chance: 50, hit: true, crit: false, damage: 3, firedAt: 0, landsAt: 1 } as Shot
  it('a shot at the base says walls, one at a pirate still says hull, and the log numbers keep the difference', () => {
    const w = reportOfShot(shot, 'you', 24, 21, 0, true), h = reportOfShot({ ...shot, to: 'pir:0' }, 'you', 24, 21, 0)
    expect(shotText(w)).toContain('walls'); expect(shotText(w)).not.toContain('hull'); expect(shotText(h)).toContain('hull')
    const p = packReport(w); expect(unpackReport('you', p.n, p.of)).toEqual(w)
    const q = packReport(h); expect(unpackReport('you', q.n, q.of)).toEqual(h)
    expect(shotText(unpackReport('you', p.n, p.of))).toContain('walls')
    const g = newGroup(24, 18, true); g.theirHull = 21
    expect(unpackGroup(packGroup(g))).toEqual(g); expect(groupSummaryLines(g)[1]).toContain('walls')
    const gh = newGroup(10, 18); expect(unpackGroup(packGroup(gh))).toEqual(gh); expect(groupSummaryLines(gh)[1]).toContain('Their hull')
  })
})

describe('the winning volley and reloads (static)', () => {
  const main = src('src/main.ts')
  it('the win brings the camera back from the show, and a reload in the show, or a base saved at 0 walls, still ends in the fall', () => {
    expect(main).toMatch(/function baseFell\(resume\?: \{ ui: AimUi; own: CamPose \}\): void \{[\s\S]{0,300}if \(resume\) \{ cam\.target = ship; cutCamera\(resume\.own\) \}[\s\S]{0,500}finishBaseFall\(\)/)
    expect(main).toContain('{ baseFell(resume); return }')
    expect(main).toContain('if (fight.f.over) fightOver(); else if (vesselCls().guns) openAim(\'base\')')
    expect(main).toMatch(/function resolveBaseBattle\(\): void \{\n  const F = fight!\n  if \(!SCENE && F\.f\.over\?\.winner === PLAYER_TEAM && F\.f\.over\.how === 'sunk'\) \{ baseFell\(\); return \}/)
    expect(main).toMatch(/baseState\.hull <= 0 && !baseDown\(storyFlags\)[^\n]*endingWant = 'fall'; finishBaseFall\(\); endingHad = had/)
  })
})

describe('the scenes and the debug route', () => {
  it('base-fight (named ships sunk, broadside), base-unbreakable (a named ship sails) and base-sailboat start within the base\'s reach, on open water', () => {
    const sp = baseSpot(SEED)!
    for (const name of ['base-fight', 'base-unbreakable', 'base-sailboat']) {
      const sc = SCENES.find((s) => s.name === name)!, p = baseStartSpot(sc), d = Math.hypot(p.x - sp.x, p.z - sp.z)
      expect(sc.base!.ahead).toBe(85); expect(d).toBeLessThanOrEqual(TUNING.base.trigger); expect(d).toBeGreaterThan(40)
    }
    expect(SCENES.find((s) => s.name === 'base-fight')!.base).toMatchObject({ named: 'down', side: true })
    expect(SCENES.find((s) => s.name === 'base-unbreakable')!.base!.named).toBeUndefined()
    expect(SCENES.find((s) => s.name === 'base-sailboat')!.vessel).toBe('sailboat')
    // broadside: the base lies on the starboard side (right(h) = (cos h, -sin h))
    const sc = SCENES.find((s) => s.name === 'base-fight')!, p = baseStartSpot(sc), b = baseSpot(SEED)!, rx = Math.cos(p.heading), rz = -Math.sin(p.heading)
    expect(((b.x - p.x) * rx + (b.z - p.z) * rz) / Math.hypot(b.x - p.x, b.z - p.z)).toBeGreaterThan(0.99)
  })
  it('L1 + R3 / ` + H is "Base ready": R3 / H are free otherwise in debug mode, and it does nothing without L1', () => {
    expect(PHYSICAL.pressed.baseReady).toEqual({ pad: 'r3', keys: ['KeyH'] })
    const f = (o: Record<string, unknown>) => decide({ held: new Set(), pressed: new Set(), throttle: 0, brake: 0, ...o } as never)
    expect(f({ held: new Set(['debug']), pressed: new Set(['baseReady']) })).toMatchObject({ mode: 'debug', baseReady: true })
    expect(f({ pressed: new Set(['baseReady']) }).baseReady).toBe(false)
    expect(f({ held: new Set(['debug']), pressed: new Set(['glass']) }).openGlass).toBe(false) // (R3 with L1 held is not the spyglass)
    const all = [...Object.entries(PHYSICAL.held), ...Object.entries(PHYSICAL.pressed)] as [string, { pad?: string; keys: string[] }][]
    expect(all.filter(([, s]) => s.keys.includes('KeyH')).map(([n]) => n)).toEqual(['baseReady'])
  })
})

describe('main.ts wiring (static)', () => {
  const main = src('src/main.ts')
  it('the base starts a fight from updateBase: any vessel, not while calm, the dinghy only warned, the sailboat toasted', () => {
    expect(main).toMatch(/updateBase\(dt\)/)
    const fn = main.slice(main.indexOf('function updateBase(dt: number)'), main.indexOf('function updateBase(dt: number)') + 1400)
    expect(fn).toContain('baseShouldFire('); expect(fn).toContain('piratesCalm()'); expect(fn).toContain("battleText('baseFires')"); expect(fn).toContain('baseHoldT = TUNING.base.hold'); expect(fn).toContain('!vesselCls().guns')
  })
  it('the win saves the story flag FIRST, then clears the fight and base saves, writes the Log line, and calls the S5 hook', () => {
    const fn = main.slice(main.indexOf('function finishBaseFall(): void'), main.indexOf('function startBaseEnding('))
    const order = ['setBaseFlag(true)', 'clearFight(world.seed); clearBase(world.seed)', "addEvent({ kind: 'baseDown'"].map((s) => fn.indexOf(s))
    expect(order.every((i) => i >= 0)).toBe(true); expect([...order].sort((a, b) => a - b)).toEqual(order)
    const fell = main.slice(main.indexOf('function baseFell('), main.indexOf('function finishBaseFall(): void'))
    expect(fell.indexOf('finishBaseFall()')).toBeLessThan(fell.indexOf('endBattle()')); expect(fell.indexOf('endBattle()')).toBeLessThan(fell.indexOf('startBaseEnding(had)'))
    expect(main).toContain("function startBaseEnding(had: ReadonlySet<number> = new Set(), phase: EndingPhase = 'fall'): boolean {") // (Q772 S5: the stub is the real ending)
    expect(main).toContain("o.winner === PLAYER_TEAM && o.how === 'sunk') { baseFell(resume); return }")
  })
  it('the base\'s damage is saved with every fight save and when the fight ends; the hold starts when it ends', () => {
    expect(main).toMatch(/fight: F\.f \}\)\n  storeBaseDamage\(F\)/)
    expect(main).toMatch(/function endBattle\(\): void \{\n  if \(fight\?\.foe\.kind === 'base'\) \{ storeBaseDamage\(fight\); baseHoldT = TUNING\.base\.hold \}/)
  })
  it('a saved base fight is resumed, a loss is the usual loss with no coins, and the walls\' immunity follows the named book every tick', () => {
    expect(main).toContain('if (pid === BASE_SHIP_ID) { resumeBaseFight(S); return }')
    expect(main).toMatch(/if \(st\.wake\) \{ startLoss\(0\); return \}/)
    expect(main).toContain('b.immune = baseUnbreakable(allNamedDown(namedBook))')
    expect(main.match(/syncBaseFight\(/g)!.length).toBeGreaterThanOrEqual(6)
  })
})
