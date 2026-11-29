// Q778: public/assets/music/instruments.sf3 holds every General MIDI program the live synth asks for (src/audio/liveMusic.ts AREA_PROGRAM) except the piano's 0, which is piano.sf3's: a program missing from the bank
// plays silence (or the wrong instrument) on the live engine and no other test would notice.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SoundBankLoader } from 'spessasynth_core'
import { AREA_PROGRAM } from '../src/audio/liveMusic.ts'

describe('instruments.sf3 (Q778)', () => {
  it('has a bank-0 preset for every instrument program but the piano, and none for program 0', async () => {
    const b = readFileSync('public/assets/music/instruments.sf3')
    const bank = SoundBankLoader.fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
    const programs = new Set(bank.presets.filter((p) => !p.isGMGSDrum && p.bankMSB === 0 && p.bankLSB === 0).map((p) => p.program))
    for (const [name, prog] of Object.entries(AREA_PROGRAM)) {
      if (prog === 0) expect(programs.has(0), 'piano must stay piano.sf3\'s').toBe(false)
      else expect(programs.has(prog), `${name} (program ${prog})`).toBe(true)
    }
    expect(programs.size).toBe(Object.values(AREA_PROGRAM).length - 1)
  })
})
