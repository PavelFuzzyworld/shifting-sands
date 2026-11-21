import { describe, expect, it } from 'vitest'
import { dialProblems } from '../src/sim/dial.ts'
import { stepOffMessageTalk, homeMessageTalk, askTalk, newsTalk, timberRewardTalk, welcomeTalk } from '../src/sim/talks.ts'
import { talkProblems } from '../src/sim/conversation.ts'
import { armTimberReward, categoryChoices, categoryEmpty, newTimberReward, takeTimberReward, parentScreen, screenChoices, SCREEN_ROLE, type Screen } from '../src/sim/visit.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'

const base: VillageInfo = { name: 'Saltwick', slot: 1, slots: 3, people: 12, lost: 2, home: 1, trading: false, aboardHere: 0 }
const full: VillageInfo = { ...base, moreDocks: true, timber: { aboard: 0, asked: false }, hull: { now: 9, max: 12, coins: 100 }, logo: { icon: 'star', colour: 'teal', editing: false }, pickUp: { n: 2, room: 3 }, sleep: { ok: true } }
const SCREENS: Screen[] = ['top', 'mayor', 'harbour', 'inn']
const ships = { current: 'sailboat' as const, offers: [], travellers: 0, used: 0, cap: 8, editing: false }
const pairs = (cs: ReturnType<typeof screenChoices>) => cs.map((c) => [c.id, c.dir, c.enabled])

describe('the village dial screens (Q471 / Q472)', () => {
  // (Pavel, 2026-11-20: up to four ACTIONS per screen; Circle / the touch Back button backs up a level and sets sail on the top screen: no Back or Set sail choice on the dial)
  const fullS = { ...full, ships }
  it('top: Mayor up, Harbour master left, Inn right; no Set sail choice (Circle sets sail)', () => {
    expect(pairs(screenChoices('top', fullS))).toEqual([['mayor', 'up', true], ['harbour', 'left', true], ['inn', 'right', true]])
  })
  it('the Mayor: ask for timber for a new dock (up; greyed "waiting" once asked; hidden without unbuilt docks), always the news (left); no Back choice', () => {
    expect(pairs(screenChoices('mayor', full))).toEqual([['task', 'up', true], ['news', 'left', true]])
    expect(screenChoices('mayor', { ...full, timber: { aboard: 0, asked: true } })[0]).toMatchObject({ id: 'task', enabled: false, note: 'waiting' })
    expect(pairs(screenChoices('mayor', { ...full, moreDocks: false }))).toEqual([['news', 'left', true]])
    expect(screenChoices('mayor', full).find((c) => c.id === 'news')!.label).toContain('Saltwick')
  })
  it('the Harbour master: repair (ship, damaged) up, sail logo left, Ships right (Q505)', () => {
    expect(pairs(screenChoices('harbour', fullS))).toEqual([['repair', 'up', true], ['logo', 'left', true], ['ships', 'right', true]])
    expect(screenChoices('harbour', full)[0]).toMatchObject({ note: expect.stringContaining('9/12: 15') }) // (3 points x 5 coins, all affordable)
    expect(screenChoices('harbour', { ...full, hull: { now: 5, max: 12, coins: 12 } })[0]).toMatchObject({ enabled: true, note: expect.stringContaining('2 of 7 for 10') }) // (only 2 points pay)
    expect(screenChoices('harbour', { ...full, hull: { now: 9, max: 12, coins: 4 } })[0]).toMatchObject({ id: 'repair', enabled: false, note: expect.stringContaining('Not enough: 5') }) // (less than one point: greyed, with the reason)
    expect(screenChoices('harbour', { ...full, hull: { now: 9, max: 12, coins: 0 } })[0]).toMatchObject({ enabled: false })
    expect(screenChoices('harbour', { ...fullS, hull: { now: 12, max: 12, coins: 100 } }).map((c) => c.id)).toEqual(['logo', 'ships'])
    expect(screenChoices('harbour', { ...full, hull: undefined }).some((c) => c.id === 'repair')).toBe(false)
    expect(screenChoices('harbour', { ...full, dinghy: true as const }).some((c) => c.id === 'repair' || c.id === 'logo')).toBe(false) // (the dinghy: no repair, no logo)
    expect(screenChoices('harbour', full).some((c) => c.id === 'pickUp')).toBe(false) // (the travellers wait at the Inn now)
  })
  it('the Inn: sleep up (greyed by day with a note), take waiting travellers aboard right (they wait at the bar)', () => {
    expect(pairs(screenChoices('inn', full))).toEqual([['sleep', 'up', true], ['pickUp', 'right', true]])
    expect(screenChoices('inn', { ...full, pickUp: { n: 0, room: 3 } }).some((c) => c.id === 'pickUp')).toBe(false)
    expect(screenChoices('inn', { ...full, pickUp: { n: 2, room: 0 } }).find((c) => c.id === 'pickUp')).toMatchObject({ enabled: false, note: 'no room aboard' })
    const day = { ...full, sleep: { ok: false }, pickUp: undefined }
    expect(screenChoices('inn', day)[0]).toMatchObject({ enabled: false, note: expect.any(String) })
    expect(screenChoices('top', { ...day, shout: false }).find((c) => c.id === 'inn')!.note).toBe(screenChoices('inn', day)[0]!.note)
    expect(screenChoices('top', day).find((c) => c.id === 'inn')).toMatchObject({ dir: 'right', enabled: false, note: screenChoices('inn', day)[0]!.note })
    expect(screenChoices('top', { ...full, sleep: { ok: false } }).find((c) => c.id === 'inn')!.enabled).toBe(true) // (travellers waiting: the Inn has something)
  })
  it('a category with nothing in it is greyed in place with a note (the Harbour master with no job)', () => {
    const none = { ...base, timber: { aboard: 0, asked: false } }
    expect(categoryChoices('harbour', none)).toEqual([]); expect(categoryEmpty('harbour', none)).toBe(true); expect(categoryEmpty('harbour', full)).toBe(false); expect(categoryEmpty('top', none)).toBe(false)
    expect(screenChoices('harbour', none)).toEqual([]) // (the game goes back to the top by itself)
    expect(screenChoices('top', none).find((c) => c.id === 'harbour')).toMatchObject({ enabled: false, dir: 'left', note: expect.any(String) })
  })
  it('the shout form (no dock): Mayor up only (Circle sails on)', () => {
    const shout = { ...base, slot: -1, shout: true }
    expect(pairs(screenChoices('top', shout))).toEqual([['mayor', 'up', true]])
    expect(categoryChoices('harbour', shout)).toEqual([]); expect(categoryChoices('inn', shout)).toEqual([])
  })
  it('2026-11-20: no screen ever has a Back or Set sail / Sail on choice (Circle does both), in every situation', () => {
    for (const info of [base, full, { ...full, ships }, { ...full, slot: -1, shout: true }, { ...full, dinghy: true as const }]) for (const sc of SCREENS) expect(screenChoices(sc, info).some((c) => c.id === 'back' || c.id === 'undock'), sc).toBe(false)
  })
  it('every screen is a valid dial (<= 4 choices, one per direction) in every situation', () => {
    for (const info of [base, full, { ...full, ships }, { ...full, slot: -1, shout: true }, { ...full, dinghy: true as const }, { ...full, sleep: { ok: false }, timber: { aboard: 1, asked: true } }]) for (const s of SCREENS) expect(dialProblems(screenChoices(s, info)), `${s}`).toEqual([])
  })
  it('no choice has hard-coded Trade / Talk "soon" rows any more', () => {
    for (const s of SCREENS) expect(screenChoices(s, full).some((c) => /soon|trade|talk/i.test(c.label + (c.note ?? '')))).toBe(false)
  })
  it('Circle goes from a category to the top, the top has no parent; each screen has a portrait role', () => {
    expect(parentScreen('harbour')).toBe('top'); expect(parentScreen('top')).toBeUndefined()
    expect(SCREEN_ROLE).toEqual({ top: 'mayor', mayor: 'mayor', harbour: 'mechanic', inn: 'shopkeeper' })
  })
})

describe('the lumber hand-over is the player\'s choice (Q546)', () => {
  const base: VillageInfo = { name: 'Saltwick', slot: 0, slots: 1, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0, moreDocks: true }
  const up = (i: VillageInfo) => screenChoices('mayor', i).find((c) => c.dir === 'up')
  it('not asked yet: the ask, even with lumber aboard (taking the job hands nothing over)', () => {
    expect(up({ ...base, timber: { aboard: 3, asked: false } })?.id).toBe('task')
  })
  it('asked and lumber aboard: "I\'ve got your lumber right here" (enabled), docked or shouting', () => {
    const c = up({ ...base, timber: { aboard: 1, asked: true } })
    expect(c?.id).toBe('handOver'); expect(c?.enabled).toBe(true); expect(c?.label).toMatch(/lumber right here/)
    const { moreDocks: _m, ...noDock } = base
    expect(up({ ...noDock, shout: true, timber: { aboard: 1, asked: true } })?.id).toBe('handOver')
  })
  it('asked, no lumber aboard: the ask stays greyed "waiting"', () => {
    const c = up({ ...base, timber: { aboard: 0, asked: true } })
    expect(c?.id).toBe('task'); expect(c?.enabled).toBe(false)
  })
  it('no dock left to build: no hand-over', () => {
    expect(up({ ...base, moreDocks: false, timber: { aboard: 2, asked: true } })).toBeUndefined()
  })
})

describe('the visit conversations (Q472)', () => {
  it('all build valid Talks with one reply and the coins / village in the words', () => {
    const talks = [welcomeTalk(1, 'Saltwick', true), timberRewardTalk(1, 'Saltwick', '40 COIN'), askTalk(1, 'Saltwick', true), askTalk(1, 'Saltwick', false), newsTalk(1, 'Saltwick', ['People: 3'])]
    for (const t of talks) { expect(talkProblems(t)).toEqual([]); expect(t.nodes[t.start]!.choices).toHaveLength(1); expect(t.nodes[t.start]!.speaker.role).toBe('mayor') }
    const lines = (t: typeof talks[0]) => t.nodes[t.start]!.lines.join(' ')
    expect(lines(talks[1]!)).toContain('40 COIN'); expect(lines(talks[1]!)).toContain('Saltwick')
    expect(lines(talks[4]!)).toContain('People: 3')
  })
})

describe('the timber reward (Q472 review)', () => {
  it('the timber reward plays on the docking right after the build; later, or at another village, it is stale (a toast)', () => {
    const r0 = newTimberReward(2, 40)
    expect(takeTimberReward(r0, 2, 100).talk).toBe(r0) // (still in the build scene)
    const r = armTimberReward(r0, 100)
    expect(takeTimberReward(r, 2, 120).talk).toMatchObject({ vi: 2, coins: 40 })
    expect(takeTimberReward(r, 2, 131).stale).toMatchObject({ coins: 40 })
    expect(takeTimberReward(r, 3, 110).stale).toBeDefined()
    expect(takeTimberReward(undefined, 2, 0)).toEqual({})
  })
})

describe('the step-off message (Q550)', () => {
  it('is a MESSAGE: one name, or several, will find their own way home; no coins', () => {
    const one = stepOffMessageTalk(1, 'Saltwick', ['Emma Perez']), n = one.nodes[one.start]!
    expect(talkProblems(one)).toEqual([]); expect(n.message).toBe(true)
    expect(n.lines).toEqual(['Emma Perez will find their own way home from Saltwick.'])
    expect(stepOffMessageTalk(1, 'Saltwick', ['A', 'B', 'C']).nodes.stepOff!.lines[0]).toBe('A, B and C will find their own way home from Saltwick.')
  })
})

describe('the back-home message (Q549)', () => {
  it('is a MESSAGE (no speaker window) naming who is back, the village and the coins; one more line when the village is whole', () => {
    const one = homeMessageTalk(1, 'Saltwick', ['Ann Smith'], '40 COIN', false), n1 = one.nodes[one.start]!
    expect(talkProblems(one)).toEqual([]); expect(n1.message).toBe(true)
    expect(n1.lines).toEqual(['Ann Smith is back home in Saltwick. +40 COIN'])
    const many = homeMessageTalk(1, 'Saltwick', ['Ann Smith', 'Bo Lee', 'Cy Park'], '120 COIN', true), n3 = many.nodes[many.start]!
    expect(n3.lines[0]).toBe('Ann Smith, Bo Lee and Cy Park are back home in Saltwick. +120 COIN')
    expect(n3.lines[1]).toMatch(/whole/)
  })
  it('the layout without a speaker centres the panel', async () => {
    const { talkLayout } = await import('../src/sim/talkLayout.ts')
    const l = talkLayout(1280, 720, false, 1, undefined, false)
    expect(Math.abs(l.panel.x + l.panel.w / 2 - 640)).toBeLessThan(1)
  })
})
