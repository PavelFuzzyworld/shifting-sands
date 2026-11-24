// Q657 S4 (Pavel, Q497 answers 2026-11-20: pirates have skilled crews too, shown on the targeting screen): pirateSkills (deterministic per band, bigger ships stronger), the fight ship carries them, the sailing-away rules still hold, the targeting words.
import { describe, expect, it } from 'vitest'
import { pirateSkills, pirateTraits } from '../src/sim/skills.ts'
import { NO_SKILLS, newDuel, pirateShip, playerShip, speedMulOf, shipOf, topSpeedOf, turnMulOf, decodeFightState, encodeFight } from '../src/sim/fight.ts'
import { fightCrewLine, TRAIT_NAMES } from '../src/content/skills.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { TUNING } from '../src/sim/tuning.ts'

const KINDS = ['pirateSmall', 'pirateMedium', 'pirateLarge'] as const
const total = (s: { pilot: number; fighter: number; engineer: number }): number => s.pilot + s.fighter + s.engineer - 3
const avg = (k: (typeof KINDS)[number]): number => { let a = 0; for (let b = 0; b < 200; b++) a += total(pirateSkills(3, b, k)); return a / 200 }

describe('pirateSkills', () => {
  it('is deterministic per (seed, band) and varies between bands and seeds', () => {
    expect(pirateSkills(5, 2, 'pirateMedium')).toEqual(pirateSkills(5, 2, 'pirateMedium'))
    const all = new Set<string>(); for (let b = 0; b < 30; b++) all.add(JSON.stringify(pirateSkills(5, b, 'pirateMedium')))
    expect(all.size).toBeGreaterThan(5)
    expect(new Set(Array.from({ length: 12 }, (_, sd) => JSON.stringify(pirateSkills(sd, 2, 'pirateMedium')))).size).toBeGreaterThan(1)
  })
  it('stays within 1..max and spends the tuned points', () => {
    const P = TUNING.skills.pirate
    for (const k of KINDS) for (let b = 0; b < 100; b++) {
      const s = pirateSkills(9, b, k), size = k === 'pirateSmall' ? 'small' : k === 'pirateLarge' ? 'large' : 'medium'
      for (const v of Object.values(s)) { expect(v).toBeGreaterThanOrEqual(TUNING.skills.min); expect(v).toBeLessThanOrEqual(TUNING.skills.max) }
      expect(total(s)).toBeGreaterThanOrEqual(P.extra[size]); expect(total(s)).toBeLessThanOrEqual(P.extra[size] + P.spread)
    }
  })
  it('a bigger ship has the better crew on average (small < medium < large)', () => {
    expect(avg('pirateSmall')).toBeLessThan(avg('pirateMedium')); expect(avg('pirateMedium')).toBeLessThan(avg('pirateLarge'))
  })
  it('the fight ship carries them, and a reload keeps them (the save holds the skills)', () => {
    const sk = pirateSkills(4, 3, 'pirateLarge'), f = newDuel(1, 'pirateLarge', 'ship', undefined, undefined, 3, undefined, sk)
    expect(f.ships.find((s) => s.id === 'pir:3')!.skills).toEqual(sk)
    expect(pirateShip('pirateLarge', 3, sk).skills).toEqual(sk); expect(pirateShip('pirateLarge', 3).skills).toEqual(NO_SKILLS)
    const back = decodeFightState(encodeFight(f)); expect(back).toBeDefined()
    expect(shipOf(back!, 'pir:3')!.skills).toEqual(sk)
  })
  it('the sailing-away rules hold at any pirate crew: a pirate Pilot never raises its top speed (it only turns it sharper)', () => {
    for (const k of KINDS) for (const p of [1, 3, 5]) {
      const s = pirateShip(k, 0, { pilot: p, fighter: 1, engineer: 1 })
      expect(topSpeedOf(s)).toBeCloseTo(HULLS[k].speed, 9); expect(speedMulOf(s)).toBe(1)
      expect(turnMulOf(s)).toBeCloseTo(1 + TUNING.battle.skill.pilot * (p - 1), 9)
      for (const v of ['shipSmall', 'ship'] as const) expect(TUNING.tiers[v].speed).toBeGreaterThan(topSpeedOf(s)) // T2 / T3 outrun every pirate
      // a Pilot-5 T4 outruns every pirate, whatever its crew (13.2 > 13, 12, 11)
      expect(topSpeedOf(playerShip('shipLarge', { skills: { pilot: 5, fighter: 1, engineer: 1 } }))).toBeGreaterThan(topSpeedOf(s))
    }
  })
  it('traits: a skilled pirate crew is named, a middling one is not', () => {
    expect(pirateTraits({ pilot: 5, fighter: 1, engineer: 1 }).map((t) => t.id)).toEqual(['speedDemon', 'fainthearted'])
    expect(pirateTraits({ pilot: 2, fighter: 2, engineer: 2 })).toEqual([])
    expect(pirateTraits({ pilot: 1, fighter: 1, engineer: 1 })).toEqual([]) // (never a Greenhorn)
  })
  it('the targeting line: skills, then the traits for a pirate', () => {
    expect(fightCrewLine({ pilot: 3, fighter: 1, engineer: 2 })).toBe('P3 F1 E2')
    expect(fightCrewLine({ pilot: 5, fighter: 4, engineer: 1 }, ['speedDemon', 'sharpshooter'])).toBe(`P5 F4 E1 - ${TRAIT_NAMES.speedDemon}, ${TRAIT_NAMES.sharpshooter}`)
  })
})
