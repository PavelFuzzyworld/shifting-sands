// Q774 (Pavel, 2026-11-29): the fight's music: the pure fade / switch decision, the piece's files and credits. The engine's behavior (loads, loop, Music off) is in test/engineMusic.test.ts.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIGHT_INSTRUMENT, FIGHT_STEM, fightMusicStep, newFightMusic } from '../src/audio/fightMusic.ts'
import { FIGHT_TRACK, TRACKS } from '../src/content/about.ts'
import { MUSIC_AREAS } from '../src/sim/musicArea.ts'
import { TUNING } from '../src/sim/tuning.ts'

const steps = (st: ReturnType<typeof newFightMusic>, want: boolean, s: number): ('enter' | 'leave' | null)[] => { const out: ('enter' | 'leave' | null)[] = []; for (let i = 0; i < Math.round(s * 60); i++) out.push(fightMusicStep(st, want, 1 / 60)); return out }

describe('fightMusicStep', () => {
  it('starts at full level with the playlist loaded, and nothing happens with no fight', () => {
    const st = newFightMusic(); expect(st).toEqual({ active: false, gain: 1 })
    expect(steps(st, false, 5).every((a) => a === null)).toBe(true); expect(st.gain).toBe(1)
  })
  it('a fight fades out over fightFade s, switches ONCE at silence, then fades in', () => {
    const st = newFightMusic(), F = TUNING.music.fightFade
    const a = steps(st, true, F * 0.9); expect(a.every((x) => x === null)).toBe(true); expect(st.gain).toBeLessThan(0.5); expect(st.active).toBe(false)
    const b = steps(st, true, F * 3)
    expect(b.filter((x) => x === 'enter')).toHaveLength(1); expect(b.filter((x) => x !== null && x !== 'enter')).toHaveLength(0)
    expect(st.active).toBe(true); expect(st.gain).toBe(1)
  })
  it('the end fades the Scherzo out and switches back once; a fight that ends mid-fade switches nothing', () => {
    const st = newFightMusic(), F = TUNING.music.fightFade
    steps(st, true, F * 4)
    const b = steps(st, false, F * 4); expect(b.filter((x) => x === 'leave')).toHaveLength(1); expect(st.active).toBe(false); expect(st.gain).toBe(1)
    const s2 = newFightMusic(); expect(steps(s2, true, F * 0.4).every((x) => x === null)).toBe(true)
    expect(steps(s2, false, F * 4).every((x) => x === null)).toBe(true); expect(s2).toEqual({ active: false, gain: 1 })
  })
  it('never dips below 0 or above 1; a zero or negative dt changes nothing', () => {
    const st = newFightMusic()
    expect(fightMusicStep(st, true, 0)).toBeNull(); expect(fightMusicStep(st, true, -1)).toBeNull(); expect(st.gain).toBe(1)
  })
})

describe('the fight piece', () => {
  it('is its own stem outside the playlist, played on a real instrument', () => {
    expect(FIGHT_TRACK.stem).toBe(FIGHT_STEM)
    expect(Object.keys(TRACKS)).not.toContain(FIGHT_STEM)
    expect(MUSIC_AREAS).toContain(FIGHT_INSTRUMENT)
    expect(FIGHT_TRACK.title.length).toBeGreaterThan(0); expect(FIGHT_TRACK.composer.length).toBeGreaterThan(0)
    expect(FIGHT_TRACK.score).toContain('Andrew C. Norman') // (the typesetter in the .ly header; a fact, not wording)
    expect(readFileSync('docs/art-provenance.md', 'utf8')).toContain('Andrew C. Norman') // (the credit and the provenance row name the same person)
  })
  it('has its recordings (strings render in the plain files), its MIDI with a real tempo, its score and licence note', () => {
    for (const ext of ['ogg', 'm4a', 'mid']) expect(existsSync(`public/assets/music/${FIGHT_STEM}.${ext}`), ext).toBe(true)
    expect(existsSync(`public/assets/licenses/music-${FIGHT_STEM}.txt`)).toBe(true)
    for (const ext of ['ly', 'mid']) expect(existsSync(`tools/music/scores/mutopia-1653-mendelssohn-scherzo-op16-2.${ext}`), ext).toBe(true)
    const mid = readFileSync(`public/assets/music/${FIGHT_STEM}.mid`)
    const i = mid.indexOf(Buffer.from([0xff, 0x51, 0x03])); expect(i).toBeGreaterThan(0)
    const us = (mid[i + 3]! << 16) | (mid[i + 4]! << 8) | mid[i + 5]!
    expect(Math.round(60_000_000 / us)).toBe(160)
  })
})
