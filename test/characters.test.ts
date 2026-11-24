// Q660 slice S1a: the characters (src/sim/characters.ts): the Photographer is placed at village 0, never the cast specialist, only a working hire gives his sources, the level follows the jobs, the save drops garbage.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { bookInfoRows, type BookInfo } from '../src/sim/book.ts'
import { hireChoices } from '../src/sim/visit.ts'
import { buildCast, castOf } from '../src/sim/cast.ts'
import { CHARACTERS, CHARACTER_IDS, JOB_KINDS, afterPhoto, ensureJob, newPerks, nextJob, photoPay, buildCharacters, characterNames, characterPerks, characterSources, charactersKey, charactersOf, decodeCharacters, encodeCharacters, fullCastOf, levelOf, nextAt, stateOf } from '../src/sim/characters.ts'
import { hireCandidates, hireKey, hireSkills } from '../src/sim/hiring.ts'
import { crewSkills, effectiveSkills, BASE_SKILLS } from '../src/sim/skills.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { getWorld } from '../src/sim/world.ts'

const photographerKey = (seed: number): string => [...charactersOf(getWorld(seed)).entries()].find(([, id]) => id === 'photographer')![0]
const asHire = (key: string, spot = 0) => { const [vi, idx] = key.slice(1).split(':').map(Number) as [number, number]; return { vi, idx, spot } }

describe('the Photographer is placed (Q660)', () => {
  it('seeds 1-30: one Photographer at village 0, on the Inn list, never a cast specialist, the cast unchanged', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = getWorld(seed), chars = charactersOf(w), key = photographerKey(seed)
      expect([...chars.values()], `seed ${seed}`).toEqual(['photographer'])
      expect(key.startsWith('v0:'), `seed ${seed}`).toBe(true)
      expect(castOf(w).has(key), `seed ${seed}`).toBe(false)
      expect(castOf(w)).toEqual(buildCast(w)) // (the cast is exactly what it was: characters never touch it)
      const full = fullCastOf(w), cast = castOf(w)
      for (const [k, s] of cast) expect(full.get(k)).toEqual(s)
      expect(full.size).toBe(cast.size + 1)
      const list = hireCandidates(seed, 0, villagersOf(seed, 0, w.villages[0]!.village), [], TUNING.skills.hireShown, full, characterNames(chars))
      const c = list.find((x) => x.key === key)!
      expect(c, `seed ${seed}`).toBeDefined()
      expect(c.name).toBe('Marcy'); expect(c.title).toBe('Photographer')
      expect(c.skills).toEqual({ pilot: 3, fighter: 1, trader: 1, engineer: 1 })
      expect(hireSkills(seed, asHire(key), full)).toEqual(c.skills)
      expect(buildCharacters(w)).toEqual(chars)
    }
  })
  it('the others in the list keep their names and have no title', () => {
    const w = getWorld(1), key = photographerKey(1)
    const list = hireCandidates(1, 0, villagersOf(1, 0, w.villages[0]!.village), [], TUNING.skills.hireShown, fullCastOf(w), characterNames(charactersOf(w)))
    expect(list.filter((c) => c.key !== key).every((c) => c.title === undefined && c.name !== 'Marcy')).toBe(true)
  })
})

describe('character perks (Q660)', () => {
  const w = getWorld(1), chars = charactersOf(w), key = photographerKey(1), h = asHire(key)
  const at = (done: number) => new Map([['photographer' as const, stateOf(CHARACTERS.photographer!, done)]])
  it('sources and the camera only while hired AND working a Mate spot', () => {
    expect(characterSources([h], chars, at(0), 2)).toEqual([{ source: 'Marcy', skill: 'pilot', delta: 1 }])
    expect(characterPerks([h], chars, at(0), 2)).toEqual({ camera: true, photoRange: 1, speedMul: 1 })
    expect(characterSources([], chars, at(0), 2)).toEqual([]) // not hired
    expect(characterSources([{ ...h, spot: 2 }], chars, at(0), 2)).toEqual([]) // no spot on this vessel
    expect(characterPerks([{ ...h, spot: 2 }], chars, at(0), 2).camera).toBe(false)
    const other = [...villagersOf(1, 0, w.villages[0]!.village)].find((p) => !chars.has(p.key))!
    expect(characterSources([asHire(other.key)], chars, at(0), 2)).toEqual([]) // an ordinary hire
  })
  it('levels grow the Pilot bonus and add the photo range at level 3', () => {
    expect(characterSources([h], chars, at(3), 2)[0]!.delta).toBe(2)
    expect(characterPerks([h], chars, at(3), 2).photoRange).toBe(1)
    expect(characterSources([h], chars, at(8), 2)[0]!.delta).toBe(2)
    expect(characterPerks([h], chars, at(8), 2)).toEqual({ camera: true, photoRange: TUNING.characterRoles.photographer.rangeMul, speedMul: 1 })
  })
  it('the Pilot source raises the crew skill (clamped)', () => {
    const base = hireSkills(1, h, fullCastOf(w))
    expect(crewSkills([effectiveSkills(BASE_SKILLS), base], characterSources([h], chars, at(0), 2)).pilot).toBe(4)
    expect(crewSkills([effectiveSkills(BASE_SKILLS), base], characterSources([h], chars, at(3), 2)).pilot).toBe(5)
    expect(crewSkills([effectiveSkills(BASE_SKILLS), base], []).pilot).toBe(3)
  })
  it('the level follows the jobs done, thresholds 3 and 8', () => {
    const d = CHARACTERS.photographer!
    expect([0, 2, 3, 7, 8, 99].map((n) => levelOf(d, n))).toEqual([1, 1, 2, 2, 3, 3])
    expect(nextAt(d, 0)).toBe(3); expect(nextAt(d, 3)).toBe(8); expect(nextAt(d, 8)).toBeUndefined()
  })
})

describe('the characters save (Q660)', () => {
  const d = CHARACTERS.photographer!
  it('is its own key per seed and round-trips', () => {
    expect(charactersKey(1)).not.toBe(charactersKey(2)); expect(charactersKey(1)).toContain('characters:v1:seed1')
    const s = new Map([['photographer' as const, stateOf(d, 5, 'lh:1', ['lh:0', 'v:2'])]])
    const back = decodeCharacters(encodeCharacters(s))
    expect(back).toEqual(s); expect(back.get('photographer')!.level).toBe(2)
  })
  it('drops garbage: nothing for unreadable text, bad rows one by one', () => {
    for (const bad of [null, undefined, '', 'x', '{', '[]', 'null', '{"v":2,"c":[]}', '{"v":1}', '{"v":1,"c":3}']) expect(decodeCharacters(bad as string | null).size, String(bad)).toBe(0)
    const out = decodeCharacters('{"v":1,"c":[["photographer",4,null,["a",3,"b"]],["photographer",9,null,[]],["nobody",1,null,[]],["photographer",-1,null,[]],"x",["harold",1.5,null,[]],["harold",1,7,[]],["harold",2,null,[]]]}')
    expect([...out.keys()]).toEqual(['photographer', 'harold'])
    expect(out.get('photographer')).toEqual({ level: 2, done: 4, photos: ['a', 'b'] }) // (the first row wins; non-string photo keys dropped)
    expect(out.get('harold')!.done).toBe(2)
  })
  it('every character id has a unique place in the append-only list', () => {
    expect(new Set(CHARACTER_IDS).size).toBe(CHARACTER_IDS.length); expect(CHARACTER_IDS.slice(0, 2)).toEqual(['photographer', 'harold'])
  })
  it('hireKey of the Photographer matches the characters map', () => { expect(charactersOf(getWorld(1)).get(hireKey(asHire(photographerKey(1))))).toBe('photographer') })
})

describe('the words and rows (Q660)', () => {
  const sk = { pilot: 3, fighter: 1, trader: 1, engineer: 1 }
  const crewRow = (b: Partial<BookInfo>) => bookInfoRows('personnel', { vessel: 'ship', timber: 0, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, ...b }).find((r) => r.id === 'spot:0')!
  it('the Inn row of a character: name and title, the perk first in the description, the cut in the note', () => {
    const rows = hireChoices({ offers: [{ name: 'Marcy', title: 'Photographer', perk: 'Pilot +1 while working', traits: [], skills: sk, cut: 7 }, { name: 'Bo', traits: ['Haggler'], skills: sk, cut: 7 }], free: 2, editing: true })
    expect(rows[0]!.label).toBe('Marcy · Photographer'); expect(rows[0]!.desc).toContain('Pilot +1 while working. ')
    expect(rows[0]!.note).toContain('7 %')
    expect(rows[1]!.label).toBe('Bo · Haggler'); expect(rows[1]!.desc).not.toContain('while working')
  })
  it('the Crew row: title, level and jobs; short on a phone; no jobs to go at the top', () => {
    const h = (character: NonNullable<NonNullable<BookInfo['hired']>[number]['character']>) => ({ hired: [{ spot: 0, name: 'Marcy', skills: sk, cut: 7, village: 'V', character }] })
    expect(crewRow(h({ title: 'Photographer', level: 1, done: 0, next: 3 })).note).toBe('Marcy · Photographer · Lv 1 · 0/3 jobs · 7 %')
    expect(crewRow(h({ title: 'Photographer', level: 3, done: 9 })).note).toBe('Marcy · Photographer · Lv 3 · 9 jobs · 7 %')
    expect(crewRow({ ...h({ title: 'Photographer', level: 1, done: 2, next: 3 }), touch: true }).note).toBe('Marcy · Lv 1 · 2/3 · 7 %')
    expect(crewRow({ ...h({ title: 'Photographer', level: 3, done: 9 }), touch: true }).note).toBe('Marcy · Lv 3 · 9 · 7 %')
  })
  it("'Your skills' says +1 from Marcy on the Pilot row only (short on a phone), the level text intact", () => {
    const b = { skills: sk, skillsOpen: true, crew: { ...sk, pilot: 4 }, crewFrom: [{ source: 'Marcy', skill: 'pilot' as const, delta: 1 }] }
    const row = (o: Partial<BookInfo>, id: string) => bookInfoRows('personnel', { vessel: 'ship', timber: 0, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, ...b, ...o }).find((r) => r.id === id)!
    expect(row({}, 'skill:pilot').note).toContain('crew 4 · +1 from Marcy'); expect(row({}, 'skill:fighter').note).not.toContain('Marcy')
    expect(row({ touch: true }, 'skill:pilot').note).toContain('+1 Marcy'); expect(row({ touch: true }, 'skill:pilot').note).not.toContain('from')
    expect(row({ skills: { ...sk, pilot: 5 }, crew: { ...sk, pilot: 5 }, crewFrom: [] }, 'skill:pilot').note).not.toContain('Marcy') // (at the cap main.ts hands over no sources)
  })
  it('main.ts: the sources are in both crewSkills calls, only those that raise the crew are shown, and the progress loads with the world', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/crewSkills\(working, all\)/); expect(src).toMatch(/crew\[x\.skill\] > plain\[x\.skill\]/)
    expect(src).toMatch(/crewSkills\(\[effectiveSkills\(playerSkills\), \.\.\.ms, \.\.\.hs\], all\)|crewSkills\(working, all\)/)
    expect(src).toMatch(/crewSkills\(\[effectiveSkills\(playerSkills\), \.\.\.keep, \.\.\.hired\], characterSources\(/)
    expect(src).toMatch(/charStates = persistent && world && !UTOPIA \? loadCharacters\(world\.seed\)/)
  })
})

describe('photo jobs (Q660 S1b)', () => {
  const d = CHARACTERS.photographer!, known = ['lh:0', 'lh:1', 'v:0', 'v:2', 'train:1', 'ship:9', 'herd:3'] as const
  it('a job is drawn from the known, lasting, not yet photographed subjects: deterministic per seed and count, never a ship or herd', () => {
    for (let seed = 1; seed <= 30; seed++) for (let done = 0; done < 6; done++) {
      const a = nextJob(seed, done, [...known], []), b = nextJob(seed, done, [...known].reverse(), [])
      expect(a, `${seed}/${done}`).toBe(b); expect(a).toBeDefined(); expect(['lh', 'v', 'train']).toContain(a!.split(':')[0])
    }
    expect(JOB_KINDS).toEqual(['lh', 'v', 'train'])
    expect(nextJob(1, 0, ['lh:0', 'lh:1'], ['lh:0', 'lh:1'])).toBeUndefined() // (all photographed)
    expect(nextJob(1, 0, ['ship:1', 'herd:2'], [])).toBeUndefined()
    expect(nextJob(1, 0, ['lh:0', 'lh:1'], ['lh:0'])).toBe('lh:1')
    expect(new Set(Array.from({ length: 30 }, (_, i) => nextJob(i + 1, 0, [...known], []))).size).toBeGreaterThan(1) // (the seed matters)
  })
  it('ensureJob asks one job when none is open, keeps a valid one and drops one that is no longer possible', () => {
    const fresh = stateOf(d, 0), asked = ensureJob(1, fresh, [...known])
    expect(asked.active).toBe(nextJob(1, 0, [...known], [])); expect(ensureJob(1, asked, [...known])).toBe(asked)
    expect(ensureJob(1, asked, [])).not.toHaveProperty('active') // (nothing known: no job)
    expect(ensureJob(1, stateOf(d, 0, 'lh:0', ['lh:0']), ['lh:0', 'v:0']).active).toBe('v:0') // (a job that was photographed anyway is replaced)
  })
  it('a photo of the job counts it, the level rises at 3 and 8 jobs, the next job follows; any other photo is only recorded once', () => {
    const lots = [...known, ...Array.from({ length: 12 }, (_, i) => `lh:${i + 10}`)] as never[]
    let st = ensureJob(1, stateOf(d, 0), lots), levelUps: number[] = [], jobs = 0
    for (let i = 0; i < 9; i++) {
      const r = afterPhoto(d, 1, st, st.active as never, lots)
      expect(r.jobDone).toBe(true); jobs++; if (r.levelUp) levelUps.push(jobs)
      st = r.state
      expect(st.level).toBe(levelOf(d, st.done)); expect(st.photos.length).toBe(Math.min(jobs, 200))
    }
    expect(levelUps).toEqual([3, 8]); expect(st.done).toBe(9)
    const other = afterPhoto(d, 1, stateOf(d, 0, 'lh:0', []), 'ship:4', [...known])
    expect(other.jobDone).toBe(false); expect(other.state.done).toBe(0); expect(other.state.photos).toEqual(['ship:4'])
    expect(afterPhoto(d, 1, other.state, 'ship:4', [...known]).state.photos).toEqual(['ship:4']) // (a retake: one record)
    expect(photoPay()).toBe(15)
  })
  it('the save keeps the job and the photos', () => {
    const st = new Map([['photographer' as const, stateOf(d, 4, 'v:2', ['lh:0', 'ship:9'])]])
    expect(decodeCharacters(encodeCharacters(st))).toEqual(st)
  })
  it('an open job whose kind cannot be checked yet (no trains) is kept; one that can be checked and is gone is replaced', () => {
    const st = stateOf(d, 2, 'train:1', [])
    expect(ensureJob(1, st, ['lh:0'], ['train'])).toBe(st)
    expect(ensureJob(1, st, ['lh:0']).active).toBe('lh:0')
    expect(ensureJob(1, stateOf(d, 2, 'v:3', []), ['lh:0'], ['train']).active).toBe('lh:0')
  })
  it('a level-up names only what is new: Pilot +2 at level 2, only the range at level 3, everything at level 1', () => {
    expect(newPerks(d, 1)).toEqual([{ kind: 'camera' }, { kind: 'skill', skill: 'pilot', delta: 1 }])
    expect(newPerks(d, 2)).toEqual([{ kind: 'skill', skill: 'pilot', delta: 2 }])
    expect(newPerks(d, 3)).toEqual([{ kind: 'photoRange', mul: 1.5 }])
  })
})
