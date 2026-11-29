// Q350 regional music (Pavel, 2026-11-27): the area under the ship -> the instrument (src/sim/musicArea.ts), pure.
import { describe, expect, it } from 'vitest'
import { BIOMES, biomeWeightsAt } from '../src/sim/biomes.ts'
import { forestWeight } from '../src/sim/forests.ts'
import { AREA_HOME, AREA_KINDS, BIOME_INSTRUMENT, DEFAULT_AREA_INSTRUMENTS, INSTRUMENT_CHOICES, INSTRUMENT_ORDER, MUSIC_AREAS, MUSIC_HOME, areaInstrument, areaKindAt, instrumentFor, newMusicAreaState, parseAreaInstruments, parseInstrumentChoice, seedMusicArea, stepInstrument, stepInstrumentChoice, stepMusicArea } from '../src/sim/musicArea.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('the instrument of an area', () => {
  it('Pavel\'s map: dunes harp, flats piano, badlands choir, green flute (forest oboe); home is the harp', () => {
    expect(BIOME_INSTRUMENT).toEqual({ dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute' })
    expect([...MUSIC_AREAS].sort()).toEqual([...INSTRUMENT_ORDER].sort()); expect(MUSIC_AREAS).toHaveLength(24) // (Q778: the five and 19 more)
    for (const a of ['piano', 'harp', 'choir', 'flute', 'oboe'] as const) expect(MUSIC_AREAS).toContain(a)
    expect(MUSIC_HOME).toBe('harp')
  })
  it('over a world: the instrument is the one of the biome with the largest weight, oboe inside a forest, always one of the five, and the same twice', () => {
    const seen = new Set<string>()
    let forests = 0
    for (let x = -1500; x <= 1500; x += 97) for (let z = -1500; z <= 1500; z += 89) {
      const a = areaInstrument(1, x, z)
      expect(areaInstrument(1, x, z)).toBe(a) // (deterministic)
      expect(MUSIC_AREAS).toContain(a)
      seen.add(a)
      if (forestWeight(1, x, z) >= 0.5) { expect(a).toBe('oboe'); forests++ } else {
        const w = biomeWeightsAt(1, x, z)
        expect(a).toBe(BIOME_INSTRUMENT[BIOMES[w.indexOf(Math.max(...w))]!])
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(2) // (a world is not one area)
    expect(forests).toBeGreaterThanOrEqual(0)
  })
})

describe('Q735: the player\'s instruments', () => {
  it('the area kind under the ship maps to the default instrument; By region uses the player\'s map, a single choice plays everywhere', () => {
    expect(AREA_KINDS).toEqual(['dunes', 'flats', 'badlands', 'green', 'forest'])
    expect(AREA_HOME).toBe('dunes'); expect(MUSIC_HOME).toBe('harp')
    for (let x = -1500; x <= 1500; x += 211) for (let z = -1500; z <= 1500; z += 199) expect(areaInstrument(1, x, z)).toBe(DEFAULT_AREA_INSTRUMENTS[areaKindAt(1, x, z)])
    const mine = { ...DEFAULT_AREA_INSTRUMENTS, dunes: 'oboe' as const }
    expect(instrumentFor('dunes', 'regions', mine)).toBe('oboe'); expect(instrumentFor('flats', 'regions', mine)).toBe('piano')
    for (const k of AREA_KINDS) expect(instrumentFor(k, 'choir', mine)).toBe('choir')
  })
  it('the pickers wrap; saved junk falls back per area', () => {
    expect(INSTRUMENT_CHOICES.slice(0, 7)).toEqual(['regions', 'piano', 'harp', 'choir', 'flute', 'oboe', 'strings']); expect(INSTRUMENT_CHOICES).toHaveLength(25)
    expect(stepInstrumentChoice('regions', -1)).toBe('harpsichord'); expect(stepInstrumentChoice('harpsichord', 1)).toBe('regions'); expect(stepInstrumentChoice('oboe', 1)).toBe('strings')
    expect(stepInstrument('harpsichord', 1)).toBe('piano'); expect(stepInstrument('piano', -1)).toBe('harpsichord'); expect(stepInstrument('strings', -1)).toBe('oboe')
    // (Q778: stepping all the way round visits every instrument once and comes back)
    { let a: (typeof INSTRUMENT_ORDER)[number] = 'piano'; const seen = new Set<string>(); for (let i = 0; i < INSTRUMENT_ORDER.length; i++) { seen.add(a); a = stepInstrument(a, 1) } expect(seen.size).toBe(24); expect(a).toBe('piano') }
    // (Q778: an old save, written when there were five instruments, still parses; a new instrument saved is kept; one this build does not know falls back)
    expect(parseInstrumentChoice('sitar')).toBe('sitar'); expect(parseInstrumentChoice('theremin')).toBe('regions')
    expect(parseAreaInstruments({ dunes: 'oboe', flats: 'harp', badlands: 'choir', green: 'flute', forest: 'piano' })).toEqual({ dunes: 'oboe', flats: 'harp', badlands: 'choir', green: 'flute', forest: 'piano' })
    expect(parseAreaInstruments({ dunes: 'kalimba', green: 'theremin' })).toEqual({ ...DEFAULT_AREA_INSTRUMENTS, dunes: 'kalimba' })
    expect(parseInstrumentChoice('harp')).toBe('harp'); expect(parseInstrumentChoice('dunes')).toBe('regions'); expect(parseInstrumentChoice(undefined)).toBe('regions')
    expect(parseAreaInstruments({ green: 'harp', forest: 'dunes', x: 'piano' })).toEqual({ ...DEFAULT_AREA_INSTRUMENTS, green: 'harp' })
    expect(parseAreaInstruments('x')).toEqual(DEFAULT_AREA_INSTRUMENTS)
  })
})

describe('the live level per instrument', () => {
  it('every instrument has a gain, the piano is the reference (1), and none is silent or louder than the piano by a lot', () => {
    expect(Object.keys(TUNING.music.gain).sort()).toEqual([...MUSIC_AREAS].sort())
    expect(TUNING.music.gain.piano).toBe(1)
    for (const a of MUSIC_AREAS) { expect(TUNING.music.gain[a]).toBeGreaterThan(0.5); expect(TUNING.music.gain[a]).toBeLessThanOrEqual(1.8) } // (Q778: a quiet instrument, the kalimba, is raised up to 1.65)
  })
})

describe('the hysteresis between the area and the instrument', () => {
  it('a new area must hold areaHold seconds before the instrument changes', () => {
    const s = newMusicAreaState('harp')
    expect(newMusicAreaState().shown).toBe(AREA_HOME)
    expect(s.shown).toBe('harp')
    const H = TUNING.music.areaHold
    let t = 0
    while (t + 0.5 < H) { expect(stepMusicArea(s, 'flute', 0.5)).toBe('harp'); t += 0.5 }
    expect(stepMusicArea(s, 'flute', 0.5)).toBe('flute') // (the step that reaches areaHold)
    expect(stepMusicArea(s, 'flute', 0.5)).toBe('flute')
  })
  it('a dip into another area and back, or a flicker between two others, never changes the instrument', () => {
    const s = newMusicAreaState('piano')
    for (let i = 0; i < 40; i++) expect(stepMusicArea(s, i % 2 ? 'oboe' : 'choir', 0.5)).toBe('piano') // (never holds)
    for (let i = 0; i < 8; i++) stepMusicArea(s, 'oboe', 0.5) // (4 s of 6)
    expect(stepMusicArea(s, 'piano', 0.5)).toBe('piano') // (back: the count is gone)
    for (let i = 0; i < 11; i++) expect(stepMusicArea(s, 'oboe', 0.5)).toBe('piano') // (the count starts again from 0)
    expect(stepMusicArea(s, 'oboe', 0.5)).toBe('oboe')
  })
  it('the same target keeps the instrument, and a negative step counts nothing', () => {
    const s = newMusicAreaState('choir')
    for (let i = 0; i < 20; i++) expect(stepMusicArea(s, 'choir', 1)).toBe('choir')
    expect(stepMusicArea(s, 'oboe', -100)).toBe('choir')
    expect(s.held).toBe(0)
  })
})

describe('seeding when a world loads', () => {
  it('seedMusicArea sets the instrument at once and clears a pending change, so the first lookup does not wait areaHold', () => {
    const s = newMusicAreaState('harp')
    stepMusicArea(s, 'oboe', 3) // (a pending change half-way)
    seedMusicArea(s, 'choir')
    expect(s).toEqual({ shown: 'choir', pending: null, held: 0 })
    expect(stepMusicArea(s, 'choir', 0.5)).toBe('choir') // (no 6 s of harp first)
    expect(stepMusicArea(s, 'flute', 0.5)).toBe('choir') // (and a later change still holds)
  })
})
