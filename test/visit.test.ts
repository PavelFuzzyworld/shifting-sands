import { describe, expect, it } from 'vitest'
import { villageText } from '../src/content/village.ts'
import { repairText } from '../src/content/battle.ts'
import { tradeText } from '../src/content/trade.ts'
import { vesselText } from '../src/content/vessel.ts'
import { readFileSync } from 'node:fs'
import { focusOnOpen, rowsProblems } from '../src/sim/holdList.ts'
import { MENU_ROWS_MAX, menuProblems, shownRows } from '../src/sim/menuList.ts'
import { shipOffers, TIER_ORDER } from '../src/sim/shipSwitch.ts'
import { stepOffMessageTalk, homeMessageTalk, askTalk, newsTalk, timberRewardTalk, welcomeTalk } from '../src/sim/talks.ts'
import { talkProblems } from '../src/sim/conversation.ts'
import { armTimberReward, categoryChoices, categoryEmpty, newTimberReward, takeTimberReward, parentScreen, screenChoices, SCREEN_ROLE, visitHeld, visitSpec, type Screen } from '../src/sim/visit.ts'
import { statusLines, VISIT_ROWS_DESKTOP, VISIT_ROWS_TOUCH, type VillageInfo } from '../src/sim/villageMenu.ts'

const base: VillageInfo = { name: 'Saltwick', slot: 1, slots: 3, people: 12, lost: 2, home: 1, trading: false, aboardHere: 0 }
const full: VillageInfo = { ...base, moreDocks: true, timber: { aboard: 0, asked: false }, hull: { now: 9, max: 12, coins: 100 }, logo: { icon: 'star', colour: 'teal', editing: false }, pickUp: { n: 2, room: 3 }, sleep: { ok: true } }
const SCREENS: Screen[] = ['top', 'mayor', 'harbour', 'inn', 'ships', 'logo']
const ships = { current: 'sailboat' as const, offers: [], travellers: 0, used: 0, cap: 8, editing: false }
const pairs = (cs: ReturnType<typeof screenChoices>) => cs.filter((c) => c.id !== 'back' && c.id !== 'undock').map((c) => [c.id, c.enabled]) // (Back, the last row of a sub-screen, has its own test)

describe('the village list screens (Q471 / Q472 / Q583)', () => {
  // (Pavel, 2026-11-20 / 2026-11-21: up to three ACTIONS per screen (Q583) and a last row: Back on a sub-screen, Set sail on the top; Circle / the touch Back button go up a level and do nothing on the top)
  const fullS = { ...full, ships }
  it('top: Mayor, Harbour master, Inn, in that order, then Set sail (Q583)', () => {
    expect(pairs(screenChoices('top', fullS))).toEqual([['mayor', true], ['harbour', true], ['inn', true]])
  })
  it('the Mayor: ask for timber for a new dock (up; greyed "waiting" once asked; hidden without unbuilt docks), always the news (left); no Back choice', () => {
    expect(pairs(screenChoices('mayor', full))).toEqual([['task', true], ['news', true]])
    expect(screenChoices('mayor', { ...full, timber: { aboard: 0, asked: true } })[0]).toMatchObject({ id: 'task', enabled: false, note: 'waiting' })
    expect(pairs(screenChoices('mayor', { ...full, moreDocks: false }))).toEqual([['news', true]])
    expect(screenChoices('mayor', full).find((c) => c.id === 'news')!.label).toContain('Saltwick')
  })
  it('the Harbour master: repair (ship, damaged) up, sail logo left, Ships right (Q505)', () => {
    expect(pairs(screenChoices('harbour', fullS))).toEqual([['repair', true], ['logo', true], ['ships', true]])
    expect(screenChoices('harbour', full)[0]).toMatchObject({ note: expect.stringContaining('/ 15') }) // (Q692: a pack of 3 points for 15 coins)
    expect(screenChoices('harbour', { ...full, hull: { now: 5, max: 12, coins: 12 } })[0]).toMatchObject({ enabled: false, note: expect.stringContaining('15') }) // (Q692: 12 coins do not pay the pack of 15: no part repair)
    expect(screenChoices('harbour', { ...full, hull: { now: 9, max: 12, coins: 4 } })[0]).toMatchObject({ id: 'repair', enabled: false, note: expect.stringContaining(repairText('poor', { cost: 15 })) }) // (less than one point: greyed, with the reason)
    expect(screenChoices('harbour', { ...full, hull: { now: 9, max: 12, coins: 0 } })[0]).toMatchObject({ enabled: false })
    expect(screenChoices('harbour', { ...full, hull: { now: 9, max: 12, coins: 0, free: true } })[0]).toMatchObject({ id: 'repair', enabled: true, note: repairText('free', { pts: 3 }) }) // (Q782: the starting village mends for nothing)
    expect(screenChoices('harbour', { ...fullS, hull: { now: 12, max: 12, coins: 100 } }).map((c) => c.id)).toEqual(['logo', 'ships', 'back'])
    expect(screenChoices('harbour', { ...full, hull: undefined }).some((c) => c.id === 'repair')).toBe(false)
    expect(screenChoices('harbour', { ...full, dinghy: true as const }).some((c) => c.id === 'repair' || c.id === 'logo')).toBe(false) // (the dinghy: no repair, no logo)
    expect(screenChoices('harbour', full).some((c) => c.id === 'pickUp')).toBe(false) // (the travellers wait at the Inn now)
  })
  it('the Inn: sleep (greyed by day with a note), take waiting travellers aboard right (they wait at the bar)', () => {
    expect(pairs(screenChoices('inn', full))).toEqual([['sleep', true], ['pickUp', true]])
    expect(screenChoices('inn', { ...full, pickUp: { n: 0, room: 3 } }).some((c) => c.id === 'pickUp')).toBe(false)
    expect(screenChoices('inn', { ...full, pickUp: { n: 2, room: 0 } }).find((c) => c.id === 'pickUp')).toMatchObject({ enabled: false, note: vesselText('noRoom') })
    const day = { ...full, sleep: { ok: false }, pickUp: undefined }
    expect(screenChoices('inn', day)[0]).toMatchObject({ enabled: false, note: expect.any(String) })
    expect(screenChoices('top', { ...day, shout: false }).find((c) => c.id === 'inn')!.note).toBe(screenChoices('inn', day)[0]!.note)
    expect(screenChoices('top', day).find((c) => c.id === 'inn')).toMatchObject({ enabled: false, note: screenChoices('inn', day)[0]!.note })
    expect(screenChoices('top', { ...full, sleep: { ok: false } }).find((c) => c.id === 'inn')!.enabled).toBe(true) // (travellers waiting: the Inn has something)
  })
  it('a category with nothing in it is greyed in place with a note (the Harbour master with no job)', () => {
    const none = { ...base, timber: { aboard: 0, asked: false } }
    expect(categoryChoices('harbour', none)).toEqual([]); expect(categoryEmpty('harbour', none)).toBe(true); expect(categoryEmpty('harbour', full)).toBe(false); expect(categoryEmpty('top', none)).toBe(false)
    expect(screenChoices('harbour', none).map((c) => c.id)).toEqual(['back']) // (the game goes back to the top by itself)
    expect(screenChoices('top', none).find((c) => c.id === 'harbour')).toMatchObject({ enabled: false, note: expect.any(String) })
  })
  it('the shout form (no dock): the Mayor only (Circle sails on)', () => {
    const shout = { ...base, slot: -1, shout: true }
    expect(pairs(screenChoices('top', shout))).toEqual([['mayor', true]])
    expect(categoryChoices('harbour', shout)).toEqual([]); expect(categoryChoices('inn', shout)).toEqual([])
  })
  it('Q583: Back is the LAST row of every sub-screen (not of the top), it is always enabled and says what it does; the top has none', () => {
    for (const info of [base, full, { ...full, ships }, { ...full, slot: -1, shout: true }, { ...full, dinghy: true as const }]) {
      expect(screenChoices('top', info).some((c) => c.id === 'back')).toBe(false)
      for (const sc of ['mayor', 'harbour', 'inn'] as const) { const r = screenChoices(sc, info); expect(r.at(-1), sc).toMatchObject({ id: 'back', enabled: true }); expect(r.filter((c) => c.id === 'back'), sc).toHaveLength(1) }
    }
    expect(categoryChoices('harbour', full).some((c) => c.id === 'back')).toBe(false) // (the category's own choices have none: an empty category still goes up by itself)
  })
  it('Q583: the top screen\'s LAST row is Set sail (Sail on in the shout form): the only way to set sail; it is enabled, and the sub-screens have none', () => {
    for (const info of [base, full, { ...full, ships }, { ...full, dinghy: true as const }]) { const r = screenChoices('top', info); expect(r.at(-1)).toMatchObject({ id: 'undock', label: villageText('setSail'), enabled: true }); expect(r.filter((c) => c.id === 'undock')).toHaveLength(1) }
    expect(screenChoices('top', { ...full, slot: -1, shout: true }).map((c) => c.label)).toEqual([villageText('mayor'), villageText('sailOn')])
    for (const info of [base, full, { ...full, ships }, { ...full, slot: -1, shout: true }]) for (const sc of ['mayor', 'harbour', 'inn'] as const) expect(screenChoices(sc, info).some((c) => c.id === 'undock'), sc).toBe(false)
  })
  it('every screen is a valid list (unique ids, named) and the player sees <= 4 rows (3 choices and Back) in every situation without a Store (Q720: with one, the top screen has five; next test)', () => {
    for (const info of [base, full, { ...full, ships }, { ...full, slot: -1, shout: true }, { ...full, dinghy: true as const }, { ...full, sleep: { ok: false }, timber: { aboard: 1, asked: true } }]) for (const s of SCREENS) { expect(rowsProblems(screenChoices(s, info), Infinity), `${s}`).toEqual([]); expect(shownRows(visitSpec(s, info)).length, `${s}`).toBeLessThanOrEqual(VISIT_ROWS_TOUCH) }
  })
  it('Q679: rows that commit are HELD, the rest a single press (going to a screen, Back, Set sail, news, showing Harold); Q695: Sleep held; the logo value rows stay instant', () => {
    const fullH = { ...full, ships: { ...ships, offers: [{ id: 'ship' as const }] }, hire: { offers: [{ name: 'Ann', traits: ['Steady'], skills: { pilot: 1, fighter: 1, trader: 1, engineer: 1 }, cut: 10 }], free: 1, editing: false } }
    const way: Record<string, string> = {}
    for (const info of [fullH, { ...fullH, timber: { aboard: 2, asked: true } }, { ...fullH, slot: -1, shout: true }]) for (const s of [...SCREENS, 'hire' as const]) for (const r of visitSpec(s, info).rows) way[r.id] = r.value ? `value:${r.choose ?? 'press'}` : r.choose!
    expect(way).toMatchObject({ mayor: 'press', harbour: 'press', inn: 'press', back: 'press', undock: 'press', news: 'press', logo: 'press', ships: 'press', hireCrew: 'press', sleep: 'hold',
      task: 'hold', handOver: 'hold', pickUp: 'hold', repair: 'hold', shipT3: 'hold', 'hire:0': 'hold', logoIcon: 'value:press', logoColour: 'value:press' })
    expect(visitHeld('haroldAsk')).toBe(true); expect(visitHeld('haroldShow')).toBe(false); expect(['buyGoods', 'sellGoods', 'sellBack'].every(visitHeld)).toBe(true); expect(visitHeld('store')).toBe(false)
  })
  it('Q591: every screen is a valid menu (Q679: press, Circle does nothing, Back last and marked; the top screen has none)', () => {
    for (const info of [base, full, { ...full, ships }, { ...full, slot: -1, shout: true }, { ...full, dinghy: true as const }]) for (const s of SCREENS) {
      const m = visitSpec(s, info)
      expect(menuProblems(m), s).toEqual([]); expect(m).toMatchObject({ choose: 'press', circle: 'none', limit: MENU_ROWS_MAX, pin: true }) // (Q591 slice 4: six on screen, more would scroll)
      expect(m.rows.filter((r) => r.back).map((r) => r.id), s).toEqual(s === 'top' ? [] : ['back'])
    }
  })
  it('Q584: the Ships screen with real offers is a valid list from every tier and the dinghy, empty or loaded, and Back from it focuses the Ships row', () => {
    for (const cur of [...TIER_ORDER, 'dinghy' as const]) for (const aboard of [{ travellers: 0, timber: 0 }, { travellers: 6, timber: 0 }, { travellers: 0, timber: 6 }]) {
      const info: VillageInfo = { ...full, ships: { current: cur, offers: shipOffers(cur, aboard), travellers: aboard.travellers, used: 0, cap: 8, editing: true } }
      const rows = screenChoices('ships', info), spec = visitSpec('ships', info)
      expect(rowsProblems(rows, Infinity), `${cur}`).toEqual([]); expect(menuProblems(spec), `${cur}`).toEqual([])
      expect(shownRows(spec).length, `${cur}: every tier but the one sailed, and Back (no scrolling)`).toBe(cur === 'dinghy' ? 5 : 4); expect(shownRows(spec).length).toBeLessThanOrEqual(MENU_ROWS_MAX)
      expect(rows.at(-1)!.id).toBe('back')
      for (const r of rows) { expect(r.desc?.trim().length ?? 0, `${cur} ${r.id}`).toBeGreaterThan(5); expect(r.desc!.length, `${cur} ${r.id}`).toBeLessThanOrEqual(70) }
      const h = screenChoices('harbour', info)
      expect(h[focusOnOpen(h, 'ships')]!.id).toBe('ships') // (Back from Ships: the focus lands on the Ships row)
    }
  })
  it('every row says what it does: a non-empty description, in every situation', () => {
    for (const info of [base, full, { ...full, ships }, { ...full, slot: -1, shout: true }, { ...full, sleep: { ok: false }, timber: { aboard: 1, asked: true } }, { ...full, timber: { aboard: 0, asked: true } }]) for (const s of SCREENS) for (const r of screenChoices(s, info)) { expect(r.desc?.trim().length ?? 0, `${s} ${r.id}`).toBeGreaterThan(5); expect(r.desc!.length, `${s} ${r.id} (placeholder text: at most 70 characters)`).toBeLessThanOrEqual(70) }
  })
  it('no choice has hard-coded Trade / Talk "soon" rows any more', () => {
    for (const s of SCREENS) expect(screenChoices(s, full).some((c) => /soon|trade|talk/i.test(c.label + (c.note ?? '')))).toBe(false)
  })
  it('Back goes from a category to the top, the top has no parent; each screen has a portrait role', () => {
    expect(parentScreen('harbour')).toBe('top'); expect(parentScreen('top')).toBeUndefined()
    expect(SCREEN_ROLE).toEqual({ top: 'mayor', mayor: 'mayor', harbour: 'mechanic', inn: 'shopkeeper', ships: 'mechanic', logo: 'mechanic', hire: 'shopkeeper', store: 'shopkeeper' }); expect(parentScreen('hire')).toBe('inn'); expect(parentScreen('store')).toBe('top'); expect(parentScreen('ships')).toBe('harbour'); expect(parentScreen('logo')).toBe('harbour')
  })
})

describe('the lumber hand-over is the player\'s choice (Q546)', () => {
  const base: VillageInfo = { name: 'Saltwick', slot: 0, slots: 1, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0, moreDocks: true }
  const up = (i: VillageInfo) => screenChoices('mayor', i).find((c) => c.id !== 'news' && c.id !== 'back')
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
    expect(n.lines).toEqual([villageText('stepOff', { who: 'Emma Perez', village: 'Saltwick' })])
    expect(stepOffMessageTalk(1, 'Saltwick', ['A', 'B', 'C']).nodes.stepOff!.lines[0]).toBe(villageText('stepOffMany', { who: 'A, B and C', village: 'Saltwick' }))
  })
})

describe('the back-home message (Q549)', () => {
  it('is a MESSAGE (no speaker window) naming who is back, the village and the coins; one more line when the village is whole', () => {
    const one = homeMessageTalk(1, 'Saltwick', ['Ann'], '40 COIN', false), n1 = one.nodes[one.start]!
    expect(talkProblems(one)).toEqual([]); expect(n1.message).toBe(true)
    expect(n1.lines).toEqual([villageText('homeBack', { who: 'Ann', village: 'Saltwick', n: '40 COIN' })])
    const many = homeMessageTalk(1, 'Saltwick', ['Ann', 'Bo', 'Cy'], '120 COIN', true), n3 = many.nodes[many.start]!
    expect(n3.lines[0]).toBe(villageText('homeBackMany', { who: 'Ann, Bo and Cy', village: 'Saltwick', n: '120 COIN' }))
    expect(n3.lines[1]).toBe(villageText('homeBackWhole', { village: 'Saltwick' }))
  })
  it('the layout without a speaker centres the panel', async () => {
    const { talkLayout } = await import('../src/sim/talkLayout.ts')
    const l = talkLayout(1280, 720, false, 1, undefined, false)
    expect(Math.abs(l.panel.x + l.panel.w / 2 - 640)).toBeLessThan(1)
  })
})

describe('the Store (Q662; Q720: a top-level row beside the Inn)', () => {
  const trade = (o: Partial<NonNullable<VillageInfo['trade']>> = {}): NonNullable<VillageInfo['trade']> => ({ open: true, missing: 0, buy: { n: 8, cost: 80 }, sale: { n: 0, gross: 0, profit: 0, pct: 0 }, back: { n: 0, capital: 0 }, aboard: 0, used: 0, cap: 8, editing: false, ...o })
  const withTrade = (o: Partial<NonNullable<VillageInfo['trade']>> = {}): VillageInfo => ({ ...full, trade: trade(o) })
  it('Q720: the Store is a top-level row after the Inn, only while the village shows a Store (never in the shout form or without trade info); the Inn has no Store row', () => {
    expect(screenChoices('top', withTrade()).map((c) => c.id)).toEqual(['mayor', 'harbour', 'inn', 'store', 'undock'])
    expect(screenChoices('top', { ...withTrade(), trade: undefined, dinghy: true }).some((c) => c.id === 'store')).toBe(false) // (the dinghy: main.ts gives no trade info, so no Store)
    expect(screenChoices('top', withTrade()).find((c) => c.id === 'store')).toMatchObject({ enabled: true })
    expect(screenChoices('inn', withTrade()).map((c) => c.id)).toEqual(['sleep', 'pickUp', 'back'])
    expect(screenChoices('top', full).some((c) => c.id === 'store')).toBe(false)
    expect(screenChoices('top', { ...withTrade(), shout: true, slot: -1 }).some((c) => c.id === 'store')).toBe(false) // (the shout form: only the Mayor)
  })
  it('Q723: with a Store the top screen has five rows (VISIT_ROWS_DESKTOP, the desktop panel places), every other screen at most four (one place to spare: every screen has five places since Q746)', () => {
    for (const sc of [...SCREENS, 'store'] as Screen[]) {
      const n = shownRows(visitSpec(sc, { ...withTrade(), ships })).length
      expect(n, sc).toBeLessThanOrEqual(sc === 'top' ? VISIT_ROWS_DESKTOP : 4)
      if (sc === 'top') expect(n).toBe(VISIT_ROWS_DESKTOP)
    }
  })
  it('Buy supplies: starts at the most that fits and is paid; its note says how many for how much', () => {
    const r = screenChoices('store', withTrade()).find((c) => c.id === 'buyGoods')!
    expect(r).toMatchObject({ enabled: true }); expect(r.note).toContain('8 for 80')
  })
  it('Buy supplies is a HELD value row (Left / Right: the quantity) when more than one can be bought; its note shows the chosen amount and cost (Q669)', () => {
    const r = screenChoices('store', withTrade({ buy: { n: 5, cost: 50 }, buyMax: 8 })).find((c) => c.id === 'buyGoods')!
    expect(r).toMatchObject({ enabled: true, choose: 'hold', value: { text: '5' } }); expect(r.note).toContain('5 for 50')
    expect(screenChoices('store', withTrade({ buy: { n: 1, cost: 10 }, buyMax: 1 })).find((c) => c.id === 'buyGoods')!.value).toBeUndefined() // (nothing to choose between)
    expect(menuProblems(visitSpec('store', withTrade({ buy: { n: 5, cost: 50 }, buyMax: 8 })))).toEqual([])
  })
  it('the quantity is main.ts state, reset to the new most when it changes and after a buy', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/function buyQtyNow\(\): number \{ const m = buyMaxNow\(\); if \(m !== buyQty\.max\) buyQty = \{ n: m, max: m \}/)
    expect(src).toMatch(/buyQty = \{ n: 0, max: -1 \}/)
    expect(src).toMatch(/if \(id === 'buyGoods'\) \{ const m = buyMaxNow\(\); buyQty = \{ n: stepBuyQty\(buyQtyNow\(\), m, dir\)/)
  })
  it('Buy supplies is greyed with the reason: not trading yet, hold full, no coins', () => {
    const buy = (o: Partial<NonNullable<VillageInfo['trade']>>) => screenChoices('store', withTrade(o)).find((c) => c.id === 'buyGoods')!
    expect(buy({ open: false, missing: 2 })).toMatchObject({ enabled: false, note: tradeText('notTrading') }); expect(buy({ open: false, missing: 2 }).desc).toBe(tradeText('descNotTrading', { n: 2 }))
    expect(buy({ buy: { n: 0, cost: 0, why: 'noRoom' } })).toMatchObject({ enabled: false, note: tradeText('noRoom') })
    expect(buy({ buy: { n: 0, cost: 0, why: 'noCoins' } })).toMatchObject({ enabled: false, note: tradeText('noCoins') })
  })
  it('Sell supplies / Sell back appear only with something to sell, and say what they bring', () => {
    expect(screenChoices('store', withTrade()).map((c) => c.id)).toEqual(['buyGoods', 'back'])
    const rows = screenChoices('store', withTrade({ sale: { n: 5, gross: 62, profit: 12, pct: 24 }, back: { n: 3, capital: 30 }, aboard: 8, used: 8 }))
    expect(rows.map((c) => c.id)).toEqual(['buyGoods', 'sellGoods', 'sellBack', 'back'])
    expect(rows[1]!.note).toBe(tradeText('sellNote', { gross: 62 })); expect(rows[1]!.desc).toBe(tradeText('descSell', { n: 5, profit: 12, pct: 24 }))
    expect(rows[2]!.note).toBe(tradeText('sellBackNote', { capital: 30 }))
  })
  it('a village that does not trade greys the sell rows too, with the reason', () => {
    const rows = screenChoices('store', withTrade({ open: false, missing: 1, sale: { n: 5, gross: 62, profit: 12, pct: 24 }, back: { n: 3, capital: 30 } }))
    expect(rows.filter((c) => c.id !== 'back').every((c) => !c.enabled && c.note === tradeText('notTrading'))).toBe(true)
  })
  it('the Store is a well-formed menu: its trade rows HELD (Q679), Back a press and the last row, Circle does nothing', () => {
    const spec = visitSpec('store', withTrade({ sale: { n: 5, gross: 62, profit: 12, pct: 24 }, back: { n: 3, capital: 30 } }))
    expect(spec.rows.filter((r) => r.id !== 'back').every((r) => r.choose === 'hold')).toBe(true); expect(spec.rows.at(-1)!.choose).toBe('press'); expect(spec.circle).toBe('none'); expect(spec.rows.at(-1)).toMatchObject({ id: 'back', back: true })
    expect(menuProblems(spec)).toEqual([]); expect(rowsProblems(spec.rows, Infinity)).toEqual([])
  })
  it('the status lines count what is aboard and the hold, with the closed reason first', () => {
    expect(statusLines(withTrade({ editing: true, aboard: 5, used: 6, cap: 8 }))[0]).toBe(tradeText('statusAboard', { n: 5, used: 6, cap: 8 }))
    expect(statusLines(withTrade({ editing: true, open: false, missing: 2 }))[0]).toContain(tradeText('statusClosed', { n: 2 }))
  })
})
