import { describe, expect, it } from 'vitest'
import { JOB_COLOR, parseCaption, plainCaption, tagSpeaker } from '../src/sim/speakerTag.ts'

describe('speaker tags in captions (Q377)', () => {
  it('splits a caption into the speaker and the words, keeping job and village', () => {
    const c = `${tagSpeaker('Mayor Ada Moss', 'mayor', 2)}: "Welcome!"`
    expect(parseCaption(c)).toEqual([{ text: 'Mayor Ada Moss', speaker: { job: 'mayor', vi: 2 } }, { text: ': "Welcome!"' }])
    expect(plainCaption(c)).toBe('Mayor Ada Moss: "Welcome!"')
  })
  it('village 0 and no village (-1) survive', () => {
    expect(parseCaption(tagSpeaker('A', 'mechanic', 0))[0]!.speaker).toEqual({ job: 'mechanic', vi: 0 })
    expect(parseCaption(tagSpeaker('Conductor', 'conductor'))[0]!.speaker).toEqual({ job: 'conductor', vi: -1 })
  })
  it('plain text and broken tags stay readable', () => {
    expect(parseCaption('Docking at Saltwick')).toEqual([{ text: 'Docking at Saltwick' }])
    expect(plainCaption('\u0001mayor:1\u0002Mayor B')).toBe('mayor:1Mayor B')
    expect(tagSpeaker('', 'mayor', 1)).toBe('')
  })
  it('every job has its own colour', () => {
    const keys = Object.values(JOB_COLOR).map((c) => c.join(','))
    expect(new Set(keys).size).toBe(keys.length)
  })
})
