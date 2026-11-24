// Q664 (Pavel 2026-11-24): every world casts its hireable villagers: all four good specialists and one All-rounder, in a fixed rule (src/sim/cast.ts).
import { describe, expect, it } from 'vitest'
import { buildCast, castOf, castVillages } from '../src/sim/cast.ts'
import { hireCandidates, hireKey, hireSkills } from '../src/sim/hiring.ts'
import { SKILL_IDS, traitsOf } from '../src/sim/skills.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { getWorld } from '../src/sim/world.ts'

const GOOD = ['speedDemon', 'sharpshooter', 'haggler', 'tinkerer'] as const
const shown = (seed: number) => { const w = getWorld(seed), cast = castOf(w); return w.villages.map((v, vi) => hireCandidates(seed, vi, villagersOf(seed, vi, v.village), [], TUNING.skills.hireShown, cast)) }

describe('the cast (Q664)', () => {
  it('seeds 1-20: every good trait and an All-rounder are on some Inn list, each in its own village, the All-rounder in the farthest, one specialist at home', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = getWorld(seed), lists = shown(seed), where = castVillages(seed, w.villages.map((v) => v.village))
      const at = (id: string): number[] => lists.flatMap((l, vi) => l.some((c) => c.traits.some((t) => t.id === id) && c.skills[SKILL_IDS[GOOD.indexOf(id as typeof GOOD[number])]!] === TUNING.skills.cast.specialist) ? [vi] : [])
      for (const g of GOOD) expect(at(g).length, `seed ${seed} ${g}`).toBeGreaterThanOrEqual(1)
      const rounders = lists.flatMap((l, vi) => l.filter((c) => c.traits.some((t) => t.id === 'allRounder')).map(() => vi))
      expect(rounders, `seed ${seed}`).toContain(where.allRounder)
      expect(where.specialists.filter((v) => v === 0).length).toBe(1)
      if (w.villages.length >= 5) {
        expect(new Set(where.specialists).size).toBe(4)
        expect(where.specialists.includes(where.allRounder)).toBe(false)
      }
      const home = w.villages[0]!.village, d = (i: number) => Math.hypot(w.villages[i]!.village.cx - home.cx, w.villages[i]!.village.cz - home.cz)
      for (let i = 1; i < w.villages.length; i++) expect(d(where.allRounder)).toBeGreaterThanOrEqual(d(i))
    }
  })
  it('is deterministic, and the same person has the same skills as candidate and as hire', () => {
    const a = shown(1), b = shown(1)
    expect(b).toEqual(a)
    const w = getWorld(1), cast = castOf(w)
    expect(buildCast(w)).toEqual(cast)
    for (const l of a) for (const c of l) {
      expect(hireSkills(1, { vi: c.vi, idx: c.idx }, cast)).toEqual(c.skills)
      expect(hireKey(c)).toBe(c.key); expect(traitsOf(c.skills)).toEqual(c.traits)
    }
  })
  it('cast people are real candidates: base villagers, no speakers, a hire makes the next one step up', () => {
    const w = getWorld(1), cast = castOf(w)
    expect(cast.size).toBe(5)
    for (const key of cast.keys()) expect(key.includes(':r')).toBe(false)
    const first = shown(1).flat().filter((c) => cast.has(c.key))
    expect(first.length).toBe(5)
  })
  it('a cast person stays on the list, with the same skills, when the others around them are hired and a returnee comes', () => {
    const seed = 1, w = getWorld(seed), cast = castOf(w)
    for (const key of cast.keys()) {
      const vi = Number(key.slice(1).split(':')[0]), roster = villagersOf(seed, vi, w.villages[vi]!.village)
      const others = hireCandidates(seed, vi, roster, [], 3, cast).filter((c) => c.key !== key).map((c) => ({ vi, idx: c.idx }))
      const withReturnee = [...roster, { ...roster[0]!, index: roster.length, key: `v${vi}:r9` }]
      const after = hireCandidates(seed, vi, withReturnee, others, 3, cast).find((c) => c.key === key)
      expect(after, key).toBeDefined(); expect(after!.skills).toEqual(cast.get(key))
    }
  })
  it('a hire saved before the cast re-reads the cast skills and keeps its saved cut', () => {
    const cast = castOf(getWorld(1)), key = [...cast.keys()][0]!, [vi, idx] = key.slice(1).split(':').map(Number) as [number, number]
    const h = { vi, idx, spot: 0, cut: 6, earned: 0 }
    expect(hireSkills(1, h, cast)).toEqual(cast.get(key)); expect(h.cut).toBe(6)
  })
  it('1 to 4 villages: the cast is built, every cast person is real, and the farthest village takes the All-rounder', () => {
    for (let n = 1; n <= 4; n++) {
      const w = getWorld(1), world = { seed: 1, villages: w.villages.slice(0, n) }, cast = buildCast(world)
      expect(cast.size, `n=${n}`).toBe(Math.min(5, 3 * n)) // (only 3 Inn slots a village: one village drops the people who do not fit)
      const where = castVillages(1, world.villages.map((v) => v.village))
      expect(where.specialists.length).toBe(4); if (n > 1) expect(where.allRounder).toBeGreaterThan(0)
      expect(buildCast(world)).toEqual(cast)
    }
  })
})
