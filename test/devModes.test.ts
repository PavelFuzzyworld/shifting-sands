// Q791: the dev build's list of the debug modes that are on.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { activeDevModes, devModesLabel } from '../src/sim/devModes.ts'

describe('Q791: the dev modes label', () => {
  it('nothing on = no label', () => {
    expect(activeDevModes({})).toEqual([])
    expect(devModesLabel({ piratePeace: false, attack: false, mapReveal: false, frozen: false, utopia: false })).toBeUndefined()
  })
  it('lists each mode that is on, in a fixed order', () => {
    expect(devModesLabel({ piratePeace: true })).toBe('DEV: pirates ignore you')
    expect(activeDevModes({ utopia: true, frozen: true, mapReveal: true, attack: true, piratePeace: true })).toEqual(['pirates ignore you', 'attack (invincible, one shot wipes a part)', 'maps revealed', 'time frozen', 'utopia'])
    expect(devModesLabel({ attack: true, mapReveal: true })).toBe('DEV: attack (invincible, one shot wipes a part) · maps revealed')
  })
  it('Q794: the pirate base flag shows, between time frozen and utopia', () => {
    expect(devModesLabel({ baseDestroyed: true })).toBe('DEV: pirate base destroyed')
    expect(activeDevModes({ utopia: true, baseDestroyed: true, frozen: true })).toEqual(['time frozen', 'pirate base destroyed', 'utopia'])
  })
  it('main.ts draws it only in a local run, from the real toggles', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/devModesLabel\(\{ piratePeace, attack: debugAttack, mapReveal, frozen: freeze\.frozen, baseDestroyed: baseDown\(storyFlags\), utopia: UTOPIA_URL \}\)/)
    expect(src).toMatch(/if \(DEBUG_OK && !claudeShotWanted\(\)\) drawDevModes\(\)/)
  })
})
