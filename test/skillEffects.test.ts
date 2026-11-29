// Q657 S2 (Pavel 2026-11-24): what the skills DO: Pilot (speed, acceleration, turning), Fighter (hit, Hail, the hand-over), Trader (income), Engineer (cargo, repairs), the working Mates' cut, and how the Crew tab shows them.
import { describe, expect, it } from 'vitest'
import { bookText } from '../src/content/book.ts'
import { TRAIT_NAMES, BREAKDOWN_TEXT, breakdownText } from '../src/content/skills.ts'
import { BASE_SKILLS, cutOf, engineerCargo, fighterHailBonus, fighterHitBonus, handOverMul, haggledCut, incomeFx, personSkills, repairPointPrice, traderMul, type SkillSet } from '../src/sim/skills.ts'
import { decodePurse, earn, emptyPurse, encodePurse, repairQuote, yieldCoins, yieldShareOf } from '../src/sim/purse.ts'
import { hailChance, hitChance } from '../src/sim/fightRules.ts'
import { aimChance, newDuel, pirateShip, playerShip, sailMulOf, skillMuls, speedMulOf } from '../src/sim/fight.ts'
import { readFileSync } from 'node:fs'
import { crewBreakdown } from '../src/sim/skillView.ts'
import { weaponDef } from '../src/sim/weapons.ts'
import { holdCap, roomFor, timberCapFor } from '../src/sim/hold.ts'
import { shipOffers, switchBlock } from '../src/sim/shipSwitch.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { repairOffer } from '../src/sim/encounter.ts'
import { bookInfoRows, type BookInfo } from '../src/sim/book.ts'
import { payOwed } from '../src/sim/ownReward.ts'
import { TUNING } from '../src/sim/tuning.ts'

const S = (p: number, f: number, t: number, e: number): SkillSet => ({ pilot: p, fighter: f, trader: t, engineer: e })

describe('Fighter', () => {
  const t = pirateShip('pirateMedium', 0).stats, w = weaponDef('cannons'), geo = { dist: 20, aspect: 'beam' as const }
  it('+4 hit points and +5 Hail points per level above 1, none at 1', () => {
    expect([1, 2, 5].map(fighterHitBonus)).toEqual([0, 4, 16]); expect([1, 2, 5].map(fighterHailBonus)).toEqual([0, 5, 20])
    const base = hitChance(t, 'hull', geo, w)
    expect(hitChance(t, 'hull', geo, w, 'round', 0, 8)).toBe(Math.min(TUNING.battle.hitMax, base + 8))
    expect(hitChance(t, 'hull', geo, w, 'round', 0, 0)).toBe(base)
    const hurt = { ...t, morale: t.moraleMax * 0.8, sailHp: [...t.sailHp] }
    expect(hailChance(hurt, true, 10)).toBe(Math.min(TUNING.battle.hitMax, hailChance(hurt, true) + 10))
  })
  it('a shot from a Fighter 5 ship has a higher aimChance than from a Fighter 1 ship, the pirate keeps none', () => {
    const at = (fighter: number) => {
      const f = newDuel(1, 'pirateMedium', 'ship', undefined, undefined, 0, { pilot: 1, fighter, engineer: 1 })
      return aimChance(f, 'you:0', 'pir:0', 'hull', 'round', { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 20, z: 0, heading: 0 } })
    }
    const a = at(1), b = at(5)
    expect(a).toBeDefined(); expect(b).toBeGreaterThan(a!)
    expect(pirateShip('pirateMedium', 0).skills.fighter).toBe(1)
  })
  it('the hand-over loses 10 % fewer coins per level above 1', () => {
    expect(handOverMul(1)).toBe(1); expect(handOverMul(3)).toBeCloseTo(0.8, 12); expect(handOverMul(5)).toBeCloseTo(0.6, 12)
    expect(yieldCoins(100)).toBe(50); expect(yieldCoins(100, 3)).toBe(40); expect(yieldCoins(100, 5)).toBe(30)
    expect(yieldShareOf(5)).toBeCloseTo(0.3, 12)
  })
})

describe('Pilot', () => {
  const w = { dx: 0, dz: 0, speed: 0 }, run = (mul: number) => { const s = newShip(0, 0, 0); s.speedMul = mul; s.turnMul = mul; for (let i = 0; i < 60 * 25; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, w, 1, 1 / 60); return s }
  it('the crew Pilot is +8 % a level (TUNING.battle.skill.pilot)', () => {
    expect(skillMuls({ pilot: 1, fighter: 1, engineer: 1 }).speed).toBe(1); expect(skillMuls({ pilot: 5, fighter: 1, engineer: 1 }).speed).toBeCloseTo(1.32, 12)
  })
  it('speedMul raises the sand ship\'s top speed, turnMul its turning', () => {
    const a = run(1), b = run(1.32)
    expect(speedOf(b)).toBeGreaterThan(speedOf(a) * 1.2)
    const turn = (m: number) => { const s = newShip(0, 0, 0); s.vx = 0; s.vz = -10; s.turnMul = m; const h = s.heading; for (let i = 0; i < 30; i++) stepShip(s, { steer: 1, gearDelta: 0, brake: 0, throttle: 0.6 }, w, 1, 1 / 60); return Math.abs(s.heading - h) }
    expect(turn(1.32) / turn(1)).toBeCloseTo(1.32, 1)
    expect(turn(1)).toBeGreaterThan(0)
  })
})

describe('Trader and the Mates\' cuts', () => {
  it('+5 % of the gross a level above 1', () => {
    expect(traderMul(S(1, 1, 1, 1))).toBe(1); expect(traderMul(S(1, 1, 5, 1))).toBeCloseTo(1.2, 12)
    expect(earn(emptyPurse(), 'bounty', 40, 0, traderMul(S(1, 1, 5, 1))).kept).toBe(48)
  })
  it('a working Mate takes floor(gross x cut / 100) out of the purse, the ledger says it was shared; the hires keep their place', () => {
    const r = earn(emptyPurse(), 'bounty', 100, 3, 1, [{ cut: 7.5 }, { cut: 12 }])
    expect(r.payouts.map((p) => p.amount)).toEqual([7, 12]); expect(r.kept).toBe(81); expect(r.purse.coins).toBe(81)
    expect(r.purse.ledger[0]).toMatchObject({ gross: 100, kept: 81 }); expect(r.purse.hires).toEqual([])
    expect(earn(emptyPurse(), 'bounty', 100, 3).kept).toBe(100) // (nobody in a Mate spot: the player takes it all)
  })
  it('the cut is the hire formula haggled by the crew\'s best Trader; x.5 allowed; the floor is 5', () => {
    const ada = S(1, 1, 3, 2) // 3 points: 8 %
    expect(cutOf(ada)).toBe(8)
    const fx = incomeFx(S(1, 1, 3, 2), [ada, S(1, 1, 1, 1)])
    expect(fx.cuts).toEqual([haggledCut(8, 3), 5]); expect(fx.cuts[0]).toBe(7); expect(fx.grossMul).toBeCloseTo(1.1, 12)
    expect(incomeFx(S(1, 1, 2, 1), [ada]).cuts[0]).toBe(7.5)
  })
  it('the bounty paid for an own-way-home traveller also takes the Trader and the cuts', () => {
    const r = payOwed(emptyPurse(), [0], [{ id: 0, home: 2 }], 2, { grossMul: 1.2, mates: [{ cut: 10 }] })
    expect(r.purse.coins).toBe(48 - 4); expect(r.kept).toBe(44)
  })
  it('the saved purse is unchanged: purse:v1 with hires [] still decodes, and an earn with Mates saves the same shape', () => {
    const old = '{"v":1,"coins":9,"hires":[],"ledger":[[0,40,40,2]]}'
    expect(decodePurse(old).coins).toBe(9)
    const after = earn(decodePurse(old), 'loot', 30, 1, 1, [{ cut: 10 }]).purse
    expect(JSON.parse(encodePurse(after))).toMatchObject({ v: 1, hires: [] })
    expect(decodePurse(encodePurse(after))).toEqual(after)
  })
})

describe('Engineer', () => {
  it('+1 cargo at 4 or more; the dinghy has no hold to add to', () => {
    expect([1, 3, 4, 5].map((e) => engineerCargo(S(1, 1, 1, e)))).toEqual([0, 0, 1, 1])
    expect(holdCap('sailboat')).toBe(8); expect(holdCap('sailboat', 1)).toBe(9); expect(holdCap('dinghy', 1)).toBe(0)
    expect(roomFor('timber', { travellers: 0, timber: 0 }, 'sailboat', 1)).toBe(4) // (9 units, 2 per load)
    expect(timberCapFor({ travellers: 0, timber: 3 }, 'sailboat', 1)).toBe(4)
    expect(switchBlock('ship', 'sailboat', { travellers: 0, timber: 5 }, 0)).toMatchObject({ why: 'hold', cap: 8 }); expect(switchBlock('ship', 'sailboat', { travellers: 0, timber: 5 }, 1)).toMatchObject({ why: 'hold', cap: 9 }) // (10 units: over 8, over 9)
    expect(switchBlock('ship', 'sailboat', { travellers: 5, timber: 4 }, 0)).toMatchObject({ why: 'hold' }); expect(switchBlock('ship', 'sailboat', { travellers: 5, timber: 4 }, 1)).toBeUndefined() // (5 people: 1 in the hold + 8 units = 9: only the extra unit takes it)
  })
  it('repairs cost 10 % less a level (whole coins, at least 1) and the quote follows', () => {
    const per = (e: number) => repairPointPrice(TUNING.money.repairPoint, S(1, 1, 1, e))
    expect([1, 2, 3, 4, 5].map(per)).toEqual([5, 4, 4, 3, 3])
    expect(repairPointPrice(1, S(1, 1, 1, 5))).toBe(1)
    expect(repairQuote(5, 12, 20, per(5)).cost).toBe(9); expect(repairQuote(5, 12, 20, per(5)).points).toBe(3) // (Q692: a pack of 3 at 3 a point)
    expect(repairOffer(5, 12, 100, per(5)).enabled).toBe(true)
  })
})

describe('the Crew tab', () => {
  const info = (o: Partial<BookInfo> = {}): BookInfo => ({ vessel: 'ship', timber: 0, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 15, ...o })
  const ada = S(1, 1, 4, 1), bob = S(1, 1, 1, 1)
  const folk = [{ id: 7, name: 'Ada', village: 'Dune', skills: ada }, { id: 8, name: 'Bob', village: 'Bay', skills: bob }]
  it('a filled Mate row reads name, first trait and the (haggled) cut', () => {
    const rows = bookInfoRows('personnel', info({ travellers: folk, mates: [7], crew: S(1, 1, 4, 1), skills: BASE_SKILLS }))
    expect(rows.find((r) => r.id === 'spot:0')!.note).toBe(`Ada · ${TRAIT_NAMES.haggler} · ${haggledCut(cutOf(ada), 4)} %`)
    expect(rows.find((r) => r.id === 'spot:1')!.note).toBe('empty')
  })
  it('without skills (older callers) a filled row is just the name', () => {
    const rows = bookInfoRows('personnel', info({ travellers: [{ id: 7, name: 'Ada', village: 'Dune' }], mates: [7] }))
    expect(rows.find((r) => r.id === 'spot:0')!.note).toBe('Ada')
  })
  it('the picker names a traveller\'s first trait after the village', () => {
    const rows = bookInfoRows('personnel', info({ travellers: folk, mates: [], crewPick: 0 }))
    expect(rows.find((r) => r.id === 'pick:7')!.note).toBe(`${bookText('from', { village: 'Dune' })} · ${TRAIT_NAMES.haggler}`); expect(rows.find((r) => r.id === 'pick:8')!.note).toBe(`${bookText('from', { village: 'Bay' })} · Greenhorn`)
  })
  it('the Skills screen shows the crew\'s level and who it is from (a Mate who beats you)', () => {
    const breakdown = crewBreakdown([{ who: 'you', name: 'You', skills: S(2, 1, 1, 1) }, { who: 'mate', name: 'Ada', skills: S(1, 1, 4, 1) }])
    const rows = bookInfoRows('personnel', info({ skills: S(2, 1, 1, 1), crew: S(2, 1, 4, 1), breakdown, skillsOpen: true }))
    expect(rows.find((r) => r.id === 'skill:trader')!.note).toContain(breakdownText('row', { v: 4, max: 5, who: 'Ada' })); expect(rows.find((r) => r.id === 'skill:pilot')!.note).toContain(BREAKDOWN_TEXT.you)
  })
})

describe('the fight carries the crew\'s skills', () => {
  it('playerShip keeps them, the pirates have none, and personSkills of a Mate is stable per key', () => {
    expect(playerShip('ship', { skills: { pilot: 3, fighter: 4, engineer: 2 } }).skills).toEqual({ pilot: 3, fighter: 4, engineer: 2 })
    expect(personSkills(1, 'v2:r3')).toEqual(personSkills(1, 'v2:r3'))
  })
})

describe('review fixes (Q657 S2)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the panel\'s speed loss is the sails\' part only: the Pilot bonus never hides it', () => {
    const f = newDuel(1, 'pirateMedium', 'ship', undefined, undefined, 0, { pilot: 5, fighter: 1, engineer: 1 }), me = f.ships[0]!
    expect(sailMulOf(me)).toBe(1); expect(speedMulOf(me)).toBeCloseTo(1.32, 12)
    me.stats.sailHp = me.stats.sailHp.map(() => 0)
    expect(sailMulOf(me)).toBeCloseTo(1 - TUNING.battle.sailSlow, 12); expect(speedMulOf(me)).toBeCloseTo((1 - TUNING.battle.sailSlow) * 1.32, 12)
    expect(readFileSync('src/ui/aim.ts', 'utf8')).toMatch(/sailMulOf\(ship\) < 0\.999/)
  })
  it('the Ships screen takes the extra cargo of the crew that keeps a spot on EACH ship (a function of the ship)', () => {
    const eight = { travellers: 0, timber: 4 }
    expect(shipOffers('ship', eight, undefined, () => 0).find((o) => o.id === 'sailboat')!.block).toBeUndefined() // (8 units fit 8)
    const nine = { travellers: 5, timber: 4 } // 1 in the hold + 8 = 9
    expect(shipOffers('ship', nine, undefined, (to) => (to === 'sailboat' ? 0 : 1)).find((o) => o.id === 'sailboat')!.block).toMatchObject({ why: 'hold' }) // (the Engineer would stand down on the sailboat)
    expect(shipOffers('ship', nine, undefined, 1).find((o) => o.id === 'sailboat')!.block).toBeUndefined()
  })
  it('main.ts: the fight throttle takes the sails\' part only (Pilot counted once), speed / turn read the fight\'s snapshot, the switch counts the Mates that keep a spot, a batch of arrivals shares one income fx', () => {
    expect(src).toMatch(/\* \(shipOf\(fight\.f, 'you:0'\) \? sailMulOf\(shipOf\(fight\.f, 'you:0'\)!\) : 1\)/)
    expect(src).not.toMatch(/speedMulOf\(shipOf\(fight\.f, 'you:0'\)!\) \//)
    expect(src).toMatch(/pm = skillMuls\(mine \? mine\.skills : crewNow\(\)\)\.speed; sim\.speedMul = pm; sim\.turnMul = pm/)
    expect(src).toMatch(/switchBlock\(playerVessel, to, holdNow\(\), cargoExtraOn\(to\), \{ fleet: playerFleet, coins: purse\.coins \}\)/)
    expect(src).toMatch(/playerFleet = fleetAfterLoss\(playerFleet, playerVessel\)[^\n]*\n  playerVessel = LOSS_VESSEL/) // (Q783: the sunk ship is forgotten BEFORE the sailboat replaces it)
    expect(src).toMatch(/playerFleet = fleetFor\(next\)/) // (Q783: a scene / free sailing reloads its own fleet)
    expect(src).toMatch(/\.\.\.\(dock\.vi === 0 \? \{ free: true \} : \{\}\)/); expect(src).toMatch(/e\.row === 'repair'\) repairHull\(dock\.vi === 0\)/) // (Q782: free only at the starting village)
    expect(src.slice(src.indexOf('function cargoExtraOn'), src.indexOf('function cargoExtraOn') + 400)).toMatch(/pruneMates\(mates, rescued, mateSpots\(to\)\)/)
    const home = src.slice(src.indexOf('function homeAtDock'), src.indexOf('function homeAtDock') + 1200)
    expect(home.indexOf('incomeFxNow()')).toBeGreaterThan(0); expect(home.indexOf('incomeFxNow()')).toBeLessThan(home.indexOf('arriveHome(id, vi, fx)'))
  })
})
