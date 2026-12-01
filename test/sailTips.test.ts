import { describe, expect, it } from 'vitest'
import { SAIL_TIPS_TEXT, sailTipsText } from '../src/content/sailTips.ts'
import { sailTipsButtons, sailTipsTalk } from '../src/sim/talks.ts'
import { talkProblems } from '../src/sim/conversation.ts'
import { glyphSlotOf, hasIcons, padGlyphChar, splitIcons } from '../src/sim/inlineGlyphs.ts'
import { decodeStory, encodeStory } from '../src/sim/story.ts'
import { COIN, LUMBER } from '../src/content/money.ts'
import { timberGot } from '../src/content/timber.ts'
import { bookText } from '../src/content/book.ts'
import { questText } from '../src/content/quests.ts'
import { shoutText } from '../src/content/shout.ts'
import { eventText } from '../src/content/events.ts'

describe('the first-sail tips (Q545)', () => {
  it('a message box (no speaker window) whose reply sets sail, naming the controls, the Logbook, the map and the pirates', () => {
    const t = sailTipsTalk(0, sailTipsButtons({})), n = t.nodes[t.start]!
    expect(talkProblems(t)).toEqual([]); expect(n.message).toBe(true)
    expect(n.choices).toEqual([{ id: 'sail', label: SAIL_TIPS_TEXT.reply, act: 'sailTips' }])
    const all = n.lines.join(' ')
    expect(all).toMatch(/Logbook/); expect(all).toMatch(/map/); expect(all).toMatch(/[Pp]irates/)
    expect(n.lines.every((l) => !/\{\w+\}/.test(l))).toBe(true) // (every placeholder filled)
  })
  it('names the buttons per device: pad pictures (the touchpad named on a PlayStation pad), keys, touch buttons', () => {
    expect(sailTipsButtons({ pad: 'xbox' })).toEqual({ controls: padGlyphChar('l1'), logbook: padGlyphChar('r1'), map: padGlyphChar('share') })
    expect(sailTipsButtons({ pad: 'playstation' }).map).toBe(SAIL_TIPS_TEXT.padMapPs)
    expect(sailTipsButtons({})).toEqual({ controls: SAIL_TIPS_TEXT.keyControls, logbook: SAIL_TIPS_TEXT.keyLogbook, map: SAIL_TIPS_TEXT.keyMap })
    expect(sailTipsButtons({ touch: true }).logbook).toBe(SAIL_TIPS_TEXT.touchLogbook)
    const l = sailTipsTalk(0, sailTipsButtons({ pad: 'xbox' })).nodes.sailTips!.lines[1]!
    expect(l.startsWith(padGlyphChar('l1'))).toBe(true)
  })
  it('Q657: a skills line follows the Logbook\'s: the points to spend (6 in a new game), or only where they are when none are left', () => {
    const lines = (n?: number) => (n === undefined ? sailTipsTalk(0, sailTipsButtons({})) : sailTipsTalk(0, sailTipsButtons({}), n)).nodes.sailTips!.lines
    expect(lines()[3]).toBe(sailTipsText('skills', { points: 6 }))
    expect(lines(2)[3]).toBe(sailTipsText('skills', { points: 2 }))
    expect(lines(0)[3]).toBe(SAIL_TIPS_TEXT.skillsDone)
    expect(lines().length).toBe(6); expect(lines().every((l) => !/\{\w+\}/.test(l))).toBe(true)
  })
  it('is shown once: the story flag saves and reads back; old saves have none', () => {
    expect(decodeStory(encodeStory({ intro: true, sailTips: true }))).toEqual({ intro: true, sailTips: true })
    expect(decodeStory(encodeStory({ intro: true }))).toEqual({ intro: true })
    expect(decodeStory(encodeStory({ intro: true, sailTips: true, skillsTip: true }))).toEqual({ intro: true, sailTips: true, skillsTip: true }) // (Q657: told where the skills are)
    expect(decodeStory(JSON.stringify({ v: 1, intro: true, sailTips: true }))!.skillsTip).toBeUndefined() // (an older game: the one toast is still to come)
    expect(decodeStory(JSON.stringify({ v: 1, intro: true, sailTips: 'yes' }))).toEqual({ intro: true })
  })
})

describe('inline pad glyphs (Q545)', () => {
  it('each slot has its own character, read back; other characters are not glyphs', () => {
    expect(glyphSlotOf(padGlyphChar('r1'))).toBe('r1'); expect(glyphSlotOf(padGlyphChar('options'))).toBe('options')
    expect(padGlyphChar('l1')).not.toBe(padGlyphChar('r1'))
    expect(glyphSlotOf('a')).toBeUndefined(); expect(glyphSlotOf(COIN)).toBeUndefined()
  })
  it('text splits into plain runs and single icons (coin and glyphs), in order', () => {
    expect(splitIcons(`${padGlyphChar('l1')} shows 40 ${COIN}.`)).toEqual([padGlyphChar('l1'), ' shows 40 ', COIN, '.'])
    expect(splitIcons('plain')).toEqual(['plain'])
  })
})

describe('the lumber icon in text (Q493)', () => {
  it('is its own icon character, split out of a line like the coin and the pad glyphs', () => {
    expect(LUMBER).toBe(''); expect(hasIcons(`+2 ${LUMBER} (4)`)).toBe(true); expect(hasIcons('+2 lumber')).toBe(false)
    expect(splitIcons(`+2 ${LUMBER} (4) ${COIN}`)).toEqual(['+2 ', LUMBER, ' (4) ', COIN])
    expect(glyphSlotOf(LUMBER)).toBeUndefined()
  })
  it('{lumber} is filled by the lumber texts: the toast, the Inventory row, the status lines', () => {
    expect(timberGot(2, 4, 8)).toBe(`+2 ${LUMBER} (4)`); expect(timberGot(1, 8, 8)).toContain(LUMBER)
    expect(bookText('timber', { n: 3 })).toBe(`${LUMBER} x3`)
    expect(questText('statusTimber', { n: 2 })).toBe(`${LUMBER} aboard: 2`)
    expect(shoutText('timberAboard', { n: 2 })).toBe(`${LUMBER} aboard: 2`)
    expect(eventText('timberSold', { village: 'Dune', n: 5 })).toBe(`${LUMBER} sold at Dune: +5 ${COIN}`); expect(eventText('timberLoaded', { village: 'Dune', n: 3 })).toBe(`${LUMBER} loaded at Dune (3)`)
  })
})
