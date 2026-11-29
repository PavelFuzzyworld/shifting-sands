import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FEMALE_NAMES, MALE_NAMES, NON_BINARY_NAMES } from '../src/content/people.ts'
import { PORTRAIT, PORTRAIT_FRAMES, PORTRAIT_H, PORTRAIT_W, frameRect, clipSeconds } from '../src/sim/portraitAtlas.ts'
import { NON_BINARY_SHARE, PORTRAIT_MODELS, isNonBinary, personName, portraitName, speakerName, speakerOf, speakersOf } from '../src/sim/speakers.ts'
import { CIVILIANS, WORKER } from '../src/sim/crew.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { getWorld } from '../src/sim/world.ts'
import { hashString } from '../src/sim/rng.ts'

const everyVillage = (f: (seed: number, vi: number, people: ReturnType<typeof villagersOf>) => void): void => {
  for (let seed = 1; seed <= 60; seed++) { const w = getWorld(seed); w.villages.forEach((v, vi) => f(seed, vi, villagersOf(seed, vi, v.village))) }
}

describe('speakers (Q327)', () => {
  it('seeds 1-60: every village has a mayor and a storekeeper, different people when there are two or more', () => {
    let n = 0
    everyVillage((seed, vi, people) => {
      const sp = speakersOf(seed, vi, people), mayor = sp.find((s) => s.role === 'mayor'), shop = sp.find((s) => s.role === 'shopkeeper')
      expect(mayor, `${seed}/${vi}`).toBeDefined(); expect(shop, `${seed}/${vi}`).toBeDefined()
      if (people.length >= 2) expect(mayor!.key, `${seed}/${vi}`).not.toBe(shop!.key)
      expect(people.some((p) => p.key === mayor!.key && p.model === mayor!.model)).toBe(true)
      n++
    })
    expect(n).toBeGreaterThan(60)
  })
  it('the storekeeper is the keeper of stall 0 when the village has a stall', () => {
    everyVillage((seed, vi, people) => { const k = people.find((p) => p.role === 'keeper'); if (k) expect(speakerOf(seed, vi, people, 'shopkeeper')!.key).toBe(k.key) })
  })
  it('deterministic, and unchanged by travellers who came home', () => {
    for (const seed of [1, 7, 23, 41]) {
      const w = getWorld(seed)
      w.villages.forEach((v, vi) => {
        const a = speakersOf(seed, vi, villagersOf(seed, vi, v.village)), b = speakersOf(seed, vi, villagersOf(seed, vi, v.village))
        const home = villagersOf(seed, vi, v.village, [{ id: 0, model: CIVILIANS[3]! }, { id: 1, model: CIVILIANS[8]! }])
        expect(b).toEqual(a)
        expect(speakersOf(seed, vi, home)).toEqual(a)
        expect(a.every((s) => !s.key.includes(':r'))).toBe(true)
      })
    }
  })
  it('names come from the tables and follow the model; every name is one word (Q663: mononyms)', () => {
    everyVillage((seed, vi, people) => {
      for (const s of speakersOf(seed, vi, people)) {
        expect(isNonBinary(seed, s.key) ? NON_BINARY_NAMES : s.model.includes('female') ? FEMALE_NAMES : MALE_NAMES).toContain(s.name)
        expect(speakerName(s)).toBe(s.name)
      }
    })
    for (const n of [...FEMALE_NAMES, ...MALE_NAMES, ...NON_BINARY_NAMES]) expect(n).toMatch(/^\S+$/)
  })
  it('about one person in five is non-binary and takes a gender-neutral name, whatever the model; everybody else keeps the name they had before (Pavel 2026-11-28)', () => {
    const FEMALE = 'chars/character-female-a', MALE = 'chars/character-male-b'
    let all = 0, nb = 0
    everyVillage((seed, _vi, people) => {
      for (const p of people) {
        all++
        const name = personName(seed, p.key, p.model).name
        if (isNonBinary(seed, p.key)) {
          nb++
          expect(NON_BINARY_NAMES).toContain(name); expect([...FEMALE_NAMES, ...MALE_NAMES]).not.toContain(name)
          expect(personName(seed, p.key, FEMALE).name).toBe(personName(seed, p.key, MALE).name) // (the look does not matter)
        } else {
          const list = p.model.includes('female') ? FEMALE_NAMES : MALE_NAMES
          expect(name).toBe(list[hashString(`${seed}:${p.key}:first`) % list.length]) // (the old rule, unchanged: nobody else renamed)
        }
      }
    })
    expect(nb / all).toBeGreaterThan(NON_BINARY_SHARE - 0.04); expect(nb / all).toBeLessThan(NON_BINARY_SHARE + 0.04)
    for (const k of ['v0:r3', 'm2:keeper']) expect(isNonBinary(5, k)).toBe(isNonBinary(5, k)) // (other key forms: deterministic)
  })
  it('the mayor wears a different model than the storekeeper when the village has a choice', () => {
    let different = 0, total = 0
    everyVillage((seed, vi, people) => { const m = speakerOf(seed, vi, people, 'mayor')!, s = speakerOf(seed, vi, people, 'shopkeeper')!; total++; if (m.model !== s.model) different++ })
    expect(different / total).toBeGreaterThan(0.8)
  })
})

describe('portrait atlases', () => {
  it('every model a villager can wear has an atlas whose size matches the table', () => {
    expect(PORTRAIT_MODELS).toEqual([...CIVILIANS, WORKER])
    const used = new Set<string>()
    everyVillage((_s, _v, people) => people.forEach((p) => used.add(p.model)))
    for (const m of used) expect(PORTRAIT_MODELS).toContain(m)
    for (const m of PORTRAIT_MODELS) {
      const f = `public/assets/portraits/${portraitName(m)}.png`
      expect(existsSync(f), f).toBe(true)
      const b = readFileSync(f)
      expect(b.readUInt32BE(16), f).toBe(PORTRAIT_W); expect(b.readUInt32BE(20), f).toBe(PORTRAIT_H)
    }
  })
  it('the table is consistent: clips follow each other, fit the grid, and play at their own length', () => {
    const c = PORTRAIT.clips
    expect(c.idle.start).toBe(0); expect(c.yes.start).toBe(c.idle.count); expect(c.no.start).toBe(c.yes.start + c.yes.count)
    expect(PORTRAIT_FRAMES).toBe(c.no.start + c.no.count)
    expect(PORTRAIT_W).toBe(PORTRAIT.cols * PORTRAIT.frameW)
    const last = frameRect(PORTRAIT_FRAMES - 1)
    expect(last.x + last.w).toBeLessThanOrEqual(PORTRAIT_W); expect(last.y + last.h).toBe(PORTRAIT_H)
    expect(clipSeconds('idle')).toBeCloseTo(4 / 3, 1); expect(clipSeconds('yes')).toBeCloseTo(2 / 3, 1)
  })
})
