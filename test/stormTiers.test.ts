// Q558 S5 / Q452 (Pavel, 2026-11-27): the four storm tiers: the roll (45 / 35 / 15 / 5), the Fury's spacing, the tier's shape and strength, the warning's words, the save (v2; v1 decodes as a Dust storm) and the debug key's controls.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeStorms, encodeStorms, furyCoreAt, newStorms, spawnStormComing, spawnStormOnTop, stepStorms, stormStrengthAt, stormToWarn, type Storm, type Storms } from '../src/sim/storms.ts'
import { TIER_ORDER, furyAllowed, rollTier, tierSpec, type StormTier } from '../src/sim/stormTiers.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { stormText, STORM_TEXT, DIR_WORDS, TIER_NAME } from '../src/content/storms.ts'

const L = TUNING.day.length, WIND = { dx: 1, dz: 0 }, P = { x: 0, z: 0 }
const mk = (tier: StormTier, o: Partial<Storm> = {}): Storm => ({ id: 1, x: 0, z: 0, dx: 1, dz: 0, speed: 7, radius: 200, age: 100, life: 300, p0: 0, p1: 0, warned: false, bornX: 0, bornZ: 0, tier, ...o })
const one = (s: Storm): Storms => ({ v: 1, list: [s], next: 1e9, rng: 12345, nextId: 2, born: 0, clock: 0, furyAt: -1 })

/** The tiers of the first `n` births of world `seed`, in order, with the play clock of each. */
function births(seed: number, n: number): { tier: StormTier; at: number }[] {
  const st = newStorms(seed), out: { tier: StormTier; at: number }[] = []
  for (let t = 0; out.length < n && t < 60 * L; t += 5) { const ev = stepStorms(st, { wind: WIND, player: P, spawn: true }, 5); if (ev.born) out.push({ tier: ev.born.tier, at: st.clock! }) }
  return out
}

describe('Q558 S5: the tier roll', () => {
  it('splits 45 / 35 / 15 / 5 over an even sweep of draws', () => {
    const n = 2000, c: Record<StormTier, number> = { squall: 0, dust: 0, haboob: 0, fury: 0 }
    for (let i = 0; i < n; i++) c[rollTier((i + 0.5) / n, true)]++
    expect(c.squall / n).toBeCloseTo(0.45, 2); expect(c.dust / n).toBeCloseTo(0.35, 2); expect(c.haboob / n).toBeCloseTo(0.15, 2); expect(c.fury / n).toBeCloseTo(0.05, 2)
  })
  it('gives a Fury\'s share to the others while it is not allowed (45 : 35 : 15)', () => {
    const n = 2000, c: Record<StormTier, number> = { squall: 0, dust: 0, haboob: 0, fury: 0 }
    for (let i = 0; i < n; i++) c[rollTier((i + 0.5) / n, false)]++
    expect(c.fury).toBe(0)
    expect(c.squall / n).toBeCloseTo(45 / 95, 2); expect(c.dust / n).toBeCloseTo(35 / 95, 2); expect(c.haboob / n).toBeCloseTo(15 / 95, 2)
  })
  it('the real births (seeded worlds) come out near the shares, a Fury a little under 5 % (its spacing)', () => {
    const c: Record<StormTier, number> = { squall: 0, dust: 0, haboob: 0, fury: 0 }
    let n = 0
    for (let seed = 1; seed <= 150; seed++) for (const b of births(seed, 14)) { c[b.tier]++; n++ }
    expect(n).toBeGreaterThan(1800)
    expect(c.squall / n).toBeGreaterThan(0.4); expect(c.squall / n).toBeLessThan(0.5)
    expect(c.dust / n).toBeGreaterThan(0.3); expect(c.dust / n).toBeLessThan(0.4)
    expect(c.haboob / n).toBeGreaterThan(0.11); expect(c.haboob / n).toBeLessThan(0.19)
    expect(c.fury / n).toBeGreaterThan(0.02); expect(c.fury / n).toBeLessThan(0.065)
  })
})

describe('Q558 S5: the Fury\'s spacing', () => {
  it('furyAllowed: never among the first 3 storms, then not within 3 game days of the last', () => {
    expect(furyAllowed({ born: 0, clock: 0, furyAt: -1 })).toBe(false)
    expect(furyAllowed({ born: 2, clock: 5 * L, furyAt: -1 })).toBe(false)
    expect(furyAllowed({ born: 3, clock: 5 * L, furyAt: -1 })).toBe(true)
    expect(furyAllowed({ born: 9, clock: 10 * L, furyAt: 8 * L })).toBe(false)
    expect(furyAllowed({ born: 9, clock: 11 * L, furyAt: 8 * L })).toBe(true)
  })
  it('in 150 seeded worlds no Fury is among the first 3 storms and two Furies are at least 3 days apart', () => {
    let furies = 0
    for (let seed = 1; seed <= 150; seed++) {
      const b = births(seed, 14)
      for (let i = 0; i < 3; i++) expect(b[i]!.tier, `seed ${seed} storm ${i}`).not.toBe('fury')
      const f = b.filter((x) => x.tier === 'fury')
      furies += f.length
      for (let i = 1; i < f.length; i++) expect(f[i]!.at - f[i - 1]!.at, `seed ${seed}`).toBeGreaterThanOrEqual(3 * L)
    }
    expect(furies).toBeGreaterThan(10) // (the rule does not forbid them)
  })
  it('a debug spawn does not count toward the spacing', () => {
    const st = newStorms(1)
    spawnStormOnTop(st, 0, 0, WIND, 'fury')
    expect(st.born).toBe(0); expect(st.furyAt).toBe(-1)
  })
})

describe('Q558 S5: the tiers\' shape', () => {
  it('Dust storm = the S1 storm (every multiplier 1, peak 1); the others scale', () => {
    const d = tierSpec('dust')
    expect([d.radius, d.speed, d.life, d.peak, d.core]).toEqual([1, 1, 1, 1, 1])
    expect(tierSpec('squall').peak).toBeLessThan(1); expect(tierSpec('squall').radius).toBeLessThan(1); expect(tierSpec('squall').life).toBeLessThan(1)
    expect(tierSpec('haboob').radius).toBeGreaterThan(1); expect(tierSpec('haboob').life).toBeGreaterThan(1)
    expect(tierSpec('fury').radius).toBeGreaterThan(tierSpec('haboob').radius); expect(tierSpec('fury').peak).toBe(1)
    expect(TIER_ORDER).toEqual(['squall', 'dust', 'haboob', 'fury'])
  })
  it('strength peaks at the tier\'s peak: a Squall tops out near 0.6, the others reach 1', () => {
    for (const t of TIER_ORDER) expect(stormStrengthAt(one(mk(t, { age: 150 })), 0, 0)).toBeCloseTo(tierSpec(t).peak, 9)
  })
  it('born storms are bigger or smaller by tier (a spawned storm of each tier)', () => {
    const r = (t: StormTier): number => spawnStormComing(newStorms(1), P, WIND, t).radius
    expect(r('squall')).toBeLessThan(r('dust')); expect(r('dust')).toBeLessThan(r('haboob')); expect(r('haboob')).toBeLessThan(r('fury'))
  })
  it('the Fury\'s core is where furyCoreAt finds it (grown, strength >= TUNING.fury.core); other tiers have none', () => {
    const f = mk('fury', { age: 150, radius: 300 })
    expect(furyCoreAt(one(f), 0, 0)).toBe(f)
    expect(furyCoreAt(one(f), 0, 700)).toBeUndefined()
    expect(furyCoreAt(one(mk('haboob', { age: 150 })), 0, 0)).toBeUndefined()
    expect(furyCoreAt(one(mk('fury', { age: 5, radius: 300 })), 0, 0)).toBeUndefined() // (not grown yet)
  })
})

describe('Q558 S5: the warning names the tier', () => {
  it('every tier has its own words and the message says them', () => {
    expect(new Set(Object.values(TIER_NAME)).size).toBe(4)
    for (const t of TIER_ORDER) { expect(stormText('coming', { dir: 'NE', tier: t })).toBe(STORM_TEXT.coming.replace('{tier}', TIER_NAME[t]).replace('{dir}', DIR_WORDS.NE!)); expect(stormText('here', { tier: t })).toBe(STORM_TEXT.here.replace('{tier}', TIER_NAME[t])) }
    expect(stormText('coming', { dir: 'N' })).toBe(STORM_TEXT.coming.replace('{tier}', TIER_NAME.dust).replace('{dir}', DIR_WORDS.N!)) // (no tier = the old words)
  })
  it('stormToWarn hands the tier over', () => {
    const st = one(mk('haboob', { x: -400, speed: 10, radius: 100, age: 80, life: 600 }))
    const w = stormToWarn(st, 0, 0)
    expect(w?.tier).toBe('haboob')
  })
})

describe('Q558 S5: the save (v2)', () => {
  it('round trips the tier, the carried flag and the spacing history', () => {
    const st = one(mk('fury', { age: 77.5, carried: true, warned: true })); st.born = 7; st.clock = 123.5; st.furyAt = 100
    const back = decodeStorms(encodeStorms(st))
    expect(back).toEqual(st)
    expect(back!.list[0]!.tier).toBe('fury'); expect(back!.list[0]!.carried).toBe(true)
    expect(JSON.parse(encodeStorms(st))[0]).toBe(2)
  })
  it('a v1 save decodes with every storm a Dust storm and the first-3 rule spent', () => {
    const row = [1, 10, 20, 1, 0, 7, 200, 50, 300, 0, 0, 1, 0, 0]
    const back = decodeStorms(JSON.stringify([1, 5, 99, 2, [row]]))!
    expect(back.list[0]!.tier).toBe('dust'); expect(back.list[0]!.carried).toBeUndefined()
    expect(furyAllowed({ born: back.born!, clock: back.clock ?? 0, furyAt: back.furyAt ?? -1 })).toBe(true)
  })
  it('junk is refused: a bad tier index, a bad carried flag, a short v2 row, a bad history', () => {
    const ok = JSON.parse(encodeStorms(one(mk('fury')))) as unknown[]
    const row = (ok[4] as number[][])[0]!
    const bad = (r: unknown[]): string => JSON.stringify([2, ok[1], ok[2], ok[3], [r], 0, 0, -1])
    expect(decodeStorms(bad(row))).toBeDefined()
    expect(decodeStorms(bad([...row.slice(0, 14), 9, 0]))).toBeUndefined()
    expect(decodeStorms(bad([...row.slice(0, 15), 2]))).toBeUndefined()
    expect(decodeStorms(bad(row.slice(0, 14)))).toBeUndefined()
    expect(decodeStorms(JSON.stringify([2, ok[1], ok[2], ok[3], [row], -1, 0, -1]))).toBeUndefined()
    expect(decodeStorms(JSON.stringify([2, ok[1], ok[2], ok[3], [row]]))).toBeUndefined()
  })
})

describe('Q558 S5: the debug tier key (controller-reachable)', () => {
  it('main.ts cycles TIER_ORDER with it and makes the storm key\'s storms of that tier', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/act\.cycleStormTier\) \{ debugTier = TIER_ORDER\[/)
    expect(src).toMatch(/spawnStormOnTop\(storms, sim\.x, sim\.z, windNow\(\), debugTier\)/)
    expect(src).toMatch(/spawnStormComing\(storms, sim, windNow\(\), debugTier\)/)
  })
})
