// Q779: the controls panel's words are in src/content/text/en/controls.yaml (filled in by src/content/controls.ts, read by src/input/bindings.ts). These tests check what the
// moving must keep, not the words (Pavel rewrites them): every {placeholder} that names another area's words is filled in, a row built from another area follows it, the
// footers' filters work on ids and never on words, and the toast / outcome helpers that took over literals from the code.
import { describe, expect, it } from 'vitest'
import EN from '../src/content/text/en.gen.ts'
import { CONTROLS_TEXT } from '../src/content/controls.ts'
import { BOOK_TAB_NAMES } from '../src/content/book.ts'
import { TALK_TEXT } from '../src/content/talk.ts'
import { VILLAGE_TEXT } from '../src/content/village.ts'
import { toastText } from '../src/content/toasts.ts'
import { PAUSE_ROW_TEXT, PAUSE_VALUE_TEXT, QUALITY_TEXT } from '../src/content/menu.ts'
import { eventToastText } from '../src/content/events.ts'
import { TRAVELER_FALLBACK_NAME } from '../src/content/people.ts'
import { joinVillages, outcomeText } from '../src/content/outcome.ts'
import { qualityLabel } from '../src/sim/quality.ts'
import { KEY_LIST_CONTROLS, KEY_TALK_CONTROLS, KEY_TITLE_CONTROLS, PAD_CONTROLS, battleFooter, listKeyFooter, questsFooter, talkFooter, titleFooter } from '../src/input/bindings.ts'

const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [])

describe('the controls text', () => {
  it('every line that names another area\'s words has them filled in (only the caller\'s own placeholders are left)', () => {
    const mine = new Set(['{label}', '{hold}', '{back}', '{button}'])
    for (const s of strings(CONTROLS_TEXT)) for (const p of s.match(/\{\w+\}/g) ?? []) expect(mine.has(p), `${s}: ${p}`).toBe(true)
  })

  it('the Logbook tab names in the panel\'s lines come from book.yaml', () => {
    const line = CONTROLS_TEXT.pad.play.r1!.toLowerCase()
    const placeholders: Record<string, keyof typeof BOOK_TAB_NAMES> = { lcQuests: 'quests', lcLog: 'news', lcAlmanac: 'almanac', lcPhotos: 'photos', lcInventory: 'inventory', lcCrew: 'personnel', lcPurse: 'purse', lcShip: 'ship', lcVillages: 'villages' }
    for (const [ph, tab] of Object.entries(placeholders)) if (EN.controls.pad.play.r1.includes(`{${ph}}`)) expect(line, ph).toContain(BOOK_TAB_NAMES[tab].toLowerCase())
  })

  it('a footer filter works on the entry\'s id, not on its words', () => {
    expect(KEY_TITLE_CONTROLS.map((c) => c.id)).toEqual(['select', 'change', 'choose', 'cancel'])
    expect(titleFooter(false).split('   ')).toHaveLength(3); expect(titleFooter(true).split('   ')).toHaveLength(4)
    expect(KEY_TALK_CONTROLS.map((c) => c.id)).toEqual(['next', 'showAll', 'click', 'pause'])
    expect(talkFooter(false).split('   ')).toHaveLength(3); expect(talkFooter(true)).toContain(TALK_TEXT.showAll) // (talk.yaml's own words)
    const f = listKeyFooter({ choose: 'hold', circle: 'back', values: true })
    expect(f).toContain(VILLAGE_TEXT.footSelect); expect(f).toContain(VILLAGE_TEXT.footBack) // (the village list's words)
    expect(KEY_LIST_CONTROLS({ choose: 'press', circle: 'none' }).map((c) => c.id)).toEqual(['select', 'choose', 'mouse', 'pause'])
    expect(questsFooter(false, 'add a point', true)).toContain('add a point'); expect(questsFooter(true).split('   ').length).toBe(questsFooter(false).split('   ').length + 1)
    expect(battleFooter().length).toBeGreaterThan(0)
  })

  it('every footer word and pad line is short enough for its place (key footer labels at most 34 characters)', () => {
    for (const [k, w] of Object.entries(CONTROLS_TEXT.words)) if (k !== 'soon') expect(w.length, k).toBeLessThanOrEqual(34)
    for (const w of Object.values(CONTROLS_TEXT.padFooter)) expect(w.length).toBeLessThanOrEqual(34)
    for (const c of PAD_CONTROLS) expect(c.label.length, c.slot).toBeGreaterThan(0)
    for (const [t, rows] of Object.entries(CONTROLS_TEXT.keyFooter)) for (const [id, e] of Object.entries(rows) as [string, { label?: string }][]) if (e.label && !(t.startsWith('battle') && id === 'mouse')) expect(e.label.length, `${t}.${id}`).toBeLessThanOrEqual(34) // (the fight panel's mouse hints are long: that footer wraps over lines)
    for (const [t, rows] of [['pad', CONTROLS_TEXT.map.pad], ['keys', CONTROLS_TEXT.map.keys]] as const) for (const [id, e] of Object.entries(rows)) expect(e.label.length, `map.${t}.${id}`).toBeLessThanOrEqual(60) // (the map's footer is two lines, so its labels run longer than a one-line footer's 34; the longest today is 56)
    for (const s of [...Object.values(CONTROLS_TEXT.touch), ...Object.values(CONTROLS_TEXT.gestures)]) expect(s.length, s).toBeLessThanOrEqual(26)
  })
})

describe('the words the code used to hold (Q779)', () => {
  it('the loss summary names up to two villages', () => {
    expect(joinVillages(['A', 'B', 'C'])).not.toContain('C'); expect(outcomeText('foundSome', { n: 1, villages: joinVillages(['A', 'B']) })).toContain('A')
  })
  it('the lantern / minimap / home toasts fill their placeholders; the fallback name is a name', () => {
    expect(toastText('lanterns', { mode: 'on' })).not.toMatch(/[{}]/); expect(toastText('musicNow', { title: 'T', composer: 'C' })).toMatch(/T.*C/)
    expect(eventToastText('home', { village: 'V', n: 1, of: 3 })).toMatch(/V.*1.*3/); expect(eventToastText('restored', { village: 'V' })).toContain('V')
    expect(TRAVELER_FALLBACK_NAME.length).toBeGreaterThan(0)
  })
  it('the pause menu\'s quality value is built from menu.yaml', () => {
    expect(qualityLabel('high', 0)).toBe(QUALITY_TEXT.mode.high)
    expect(qualityLabel('auto', 0)).toBe(PAUSE_VALUE_TEXT.qualityAuto.replace('{band}', QUALITY_TEXT.band.high)); expect(qualityLabel('auto', 5, true)).toContain(QUALITY_TEXT.bandCompact.medium)
    expect(PAUSE_ROW_TEXT.worldMap.length).toBeGreaterThan(0)
  })
})
