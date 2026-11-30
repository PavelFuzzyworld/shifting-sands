// A visit to a village (Q471 / Q472, Pavel 2026-11-19): what happens between docking and setting sail. PURE: no engine, no DOM; the words are in src/content/village.ts, the game (src/main.ts) runs it.
//
//   1. The welcome conversation (src/sim/talks.ts welcomeTalk).
//   2. Travellers of this village aboard are home at once (Q549, Pavel 2026-11-21: no walk ashore; one MESSAGE pops up first, before the welcome, with who is back and the coins earned;
//      the game does it, src/main.ts homeAtDock). Timber is NEVER handed over by itself (Q546, Pavel 2026-11-21: "let's not
//      automatically do anything like completing a quest"): once the village has asked and lumber is aboard, the Mayor's screen offers "I've got your lumber right here" (up).
//   3. The village LIST (src/sim/holdList.ts; Q583, Pavel 2026-11-21, was the four-direction dial of Q471): every screen has up to THREE choices (four rows with Back; Q720: the top at a real dock has four, Mayor / Harbour master / Inn / Store, and Set sail; Q591 slice 4: a menu shows up to six, the Ships screen from the dinghy has five), each a name, an optional note and a description, all of them actions (Pavel, 2026-11-20); the D-pad
//      steps the focus, Cross chooses the focused row: a single PRESS, but HELD on the rows that commit to something (Q679, `VISIT_HOLD`); the last row is Back below the top screen and Set sail on it (Pavel 2026-11-21: the only way to set sail). Circle / Backspace / Esc do nothing on any screen (Q591, Pavel 2026-11-22: the Back row goes up a level). `screenChoices` builds them.
//      Top: Mayor, Harbour master, Inn. Mayor: ask for timber for a new dock (once asked and with lumber aboard: hand it over, Q546), news of the village. Harbour master: repair the hull, sail logo, Ships (Q505: switch to any tier, 100% off; Q584: its own hold-list screen under the Harbour master, Back returns there).
//      Inn: sleep, take waiting travellers aboard, Hire crew (Q657 S3: the villagers who would sail with you, their own hold-list screen under the Inn) (the travellers wait at the bar). The top screen's last row is Set sail. The shout form (no dock): the Mayor (asks for timber) and Sail on.
import { battleText } from '../content/battle.ts'
import { logoText } from '../content/logo.ts'
import { shoutText } from '../content/shout.ts'
import { sleepText } from '../content/sleep.ts'
import { vesselText } from '../content/vessel.ts'
import { compactSkills, hireRaiseSentence, repairMention, skillsText, tradeMention } from '../content/skills.ts'
import { traderPoints } from './skillView.ts'
import { characterText } from '../content/characters.ts'
import { villageText } from '../content/village.ts'
import { tradeText } from '../content/trade.ts'
import { TUNING } from './tuning.ts'
import type { HoldRow } from './holdList.ts'
import { MENU_ROWS_MAX, type MenuSpec } from './menuList.ts'
import { repairOffer } from './encounter.ts'
import { shipRowId, type VillageInfo, type VillageRowId } from './villageMenu.ts'
import { marinaChoices } from './marinaVisit.ts'
import { raceChoices } from './raceVisit.ts'
import { photoChoices, trophyChoices } from './photoRequests.ts'
import { bountyChoices } from './namedPirates.ts'
import { tierOf } from './vessel.ts'
import type { SwitchBlock } from './shipSwitch.ts'
import { TIER_NAMES } from '../content/vessel.ts'

/** The village list's screens: the top, its three categories and, under the Harbour master, the Ships screen (Q584: a hold list like the rest, was a press-to-choose list, Q505). */
export type Screen = 'top' | 'mayor' | 'harbour' | 'inn' | 'ships' | 'logo' | 'hire' | 'store'

/** The coins paid for timber that built a dock: the mayor's thanks is a conversation after the ship docks again (the build scene runs first, `deadline` = Infinity until it ends, then `window` s). A docking that never comes must not leave it for a later visit. */
export interface TimberReward { vi: number; coins: number; deadline: number }
export const newTimberReward = (vi: number, coins: number): TimberReward => ({ vi, coins, deadline: Infinity })
export const armTimberReward = (r: TimberReward, now: number, window = 30): TimberReward => ({ ...r, deadline: now + window })
/** At a docking: the conversation to play (this village, still in time) or the stale reward to say as a toast instead. */
export function takeTimberReward(r: TimberReward | undefined, vi: number, now: number): { talk?: TimberReward; stale?: TimberReward } {
  if (!r) return {}
  return r.vi === vi && now <= r.deadline ? { talk: r } : { stale: r }
}
/** A village row: the hold list's row with the id typed. */
export type VisitRow = HoldRow & { id: VillageRowId; /** Q679: how the row is chosen (`visitSpec` sets it: held for a commitment). */ choose?: 'hold' | 'press'; /** Q591: a value row (the sail logo's Emblem / Colour): Left / Right or Cross step it, at once. */ value?: { text: string }; /** Q591 slice 4: not shown (why; the dev view shows it): the Ships screen's current tier. */ hidden?: string }
const choice = (id: VillageRowId, label: string, desc: string, enabled = true, note?: string): VisitRow => ({ id, label, desc, enabled, ...(note !== undefined ? { note } : {}) })

/** The rows of one screen of the village list: the screen's choices (at most three, all actions; the Ships screen from the dinghy has four, Q591 slice 4) and a last row: Back below the top screen (Q583, Pavel 2026-11-21: the village has levels, so going up is a button too; since Q591 the only way up), Set sail (Sail on in the shout form) on the top screen, where it is the ONLY way to set sail (Pavel 2026-11-21: Circle / Backspace / Esc / the touch button do nothing there; id 'undock'). A category with nothing enabled is shown greyed in its place on the top screen, with the note of its first choice (or a note that it is empty). */
export const screenChoices = (screen: Screen, i: VillageInfo): VisitRow[] => (screen === 'top' ? [...categoryChoices(screen, i), choice('undock', villageText(i.shout ? 'sailOn' : 'setSail'), villageText(i.shout ? 'descSailOn' : 'descSetSail', { village: i.name }))] : [...categoryChoices(screen, i), choice('back', villageText('back'), villageText(parentScreen(screen) === 'harbour' ? 'descBackHarbour' : 'descBack'))])
/** Q591: how the village list chooses, and Circle / Backspace / Esc never back out (Pavel 2026-11-22: "Remove everywhere": the Back row goes up a level).
 *  Q679 (Pavel 2026-11-24: in a conversation "hold-to-choose doesn't make a lot of sense"; only commitments stay held): a PRESS list; the rows in `VISIT_HOLD` stay HELD. */
export const VISIT_CHOOSE = { choose: 'press', circle: 'none' } as const satisfies Pick<MenuSpec, 'choose' | 'circle'>
/** Q679: the village rows that COMMIT to something (accept a quest, give something away, take people on, spend or earn coins, change the ship or the crew): chosen by HOLDING Cross. Everything else
 *  (going to a screen, Back, Set sail, the news, showing Harold the photo) is a single press; the sail logo's value rows were always instant. */
export const VISIT_HOLD: ReadonlySet<string> = new Set(['race', 'raceAsk', 'raceReport', 'photoAsk', 'photoShow', 'trophyShow', 'bountyShow', 'builderAsk', 'builderBoard', 'operatorAsk', 'operatorBoard', 'task', 'handOver', 'haroldAsk', 'haroldEdith', 'pickUp', 'repair', 'buyGoods', 'sellGoods', 'sellBack', 'sleep']) // (Q695, Pavel 2026-11-24: Sleep until morning is held too)
/** Q679: whether a village row is held (VISIT_HOLD, a ship tier, a person to hire). */
export const visitHeld = (id: string): boolean => VISIT_HOLD.has(id) || /^shipT\d$/.test(id) || /^hire:\d+$/.test(id)
/** Q591: one screen of the village list as a menu (src/sim/menuList.ts): its rows, the Back row marked. `limit` = the rows on screen at once (default MENU_ROWS_MAX = 6, Pavel's answer 1; more scroll; no screen has more yet). */
export const visitSpec = (screen: Screen, i: VillageInfo, limit = MENU_ROWS_MAX): MenuSpec & { rows: VisitRow[] } => ({ id: `visit:${screen}`, ...VISIT_CHOOSE, limit, pin: true, rows: screenChoices(screen, i).map((r) => ({ ...r, ...(r.value && !visitHeld(r.id) ? {} : { choose: visitHeld(r.id) ? ('hold' as const) : ('press' as const) }), ...(r.id === 'back' ? { back: true } : {}) })) }) // (Q679: every row says how it is chosen, so the drawer shows the ring only on held rows)
/** Q584 / Q591 slice 4: the Ships screen's choices (Q505's deal: every tier, free): EVERY tier, T1 first, its numbers as the note, or greyed with the reason it cannot be taken. The one sailed is a HIDDEN row (`hidden: 'current'`: the status
 *  lines say which it is; the dev view shows it, src/sim/menuList.ts `shownRows`), so a tier shows three choices and Back, the dinghy (only scenes and `?vessel=dinghy`) four and Back. Each choice swaps the ship at once (the game's `switchShip`). */
export function shipChoices(sh: NonNullable<VillageInfo['ships']>): VisitRow[] {
  return sh.offers.map((o) => {
    const t = tierOf(o.id), name = TIER_NAMES[o.id], guns = t.gunsPerSide > 0, desc = o.price !== undefined ? vesselText(guns ? 'shipsDescBuyGuns' : 'shipsDescBuy', { name, speed: t.speed, seats: t.seats, cap: t.hold, cost: o.price }) : vesselText(guns ? 'shipsDescGuns' : 'shipsDesc', { name, speed: t.speed, seats: t.seats, cap: t.hold }) // (Q783: a ship not owned yet says its price)
    if (o.block?.why === 'current') return { ...choice(shipRowId(o.id), `T${t.tier} ${name}`, desc, false, vesselText('shipsCurrent')), hidden: 'current' }
    const b = o.block as Exclude<SwitchBlock, { why: 'current' }> | undefined
    const home = !b && o.goHome?.length ? (o.goHome.length === 1 ? skillsText('goHome', { name: o.goHome[0]! }) : skillsText('goHomeMany', { n: o.goHome.length })) : '' // (Q657 S3: said BEFORE the switch)
    const note = home || (!b ? (o.price !== undefined ? vesselText('shipsBuy', { cost: o.price }) : vesselText(guns ? 'shipsNoteGuns' : 'shipsNote', { speed: t.speed, seats: t.seats, cap: t.hold })) : b.why === 'coins' ? vesselText('shipsPoor', { cost: b.cost }) : vesselText('shipsHold', { used: b.n, cap: b.cap }))
    return choice(shipRowId(o.id), `T${t.tier} ${name}`, home ? `${desc} ${home}.` : desc, !b, note)
  })
}
/** Q657 S3 (Q406): the Inn's hire screen's choices: each villager who can be hired, name and first trait, their skills ('P3 F1 T2 E1') and the cut they ask as the note, all their traits in the description (traits are shown BEFORE hiring); every row greyed with the reason when no Mate spot is free (2026-11-24: nobody is pushed out silently). Chosen HELD (the village list's rule: expensive in-world choices). */
export function hireChoices(h: NonNullable<VillageInfo['hire']>): VisitRow[] {
  return h.offers.map((o, k) => {
    const first = o.traits[0], traits = o.traits.length ? o.traits.join(', ') : '-', skills = compactSkills(o.skills)
    const label = o.title ? characterText('hireLabel', { name: o.name, title: o.title }) : first ? skillsText('hireLabel', { name: o.name, trait: first }) : o.name // (Q660: a character's title stands where the first trait does)
    const missing = h.missing ?? 0, ok = missing === 0 && h.free > 0 // (Pavel 2026-11-24: "hiring only unlocks once the lost are back home": that reason first, then a free spot)
    const raise = o.raise ? hireRaiseSentence(o.raise) : '', talked = o.raw !== undefined && o.raw > o.cut ? skillsText('hireTalked', { raw: o.raw }) : '' // (Q747 slice 2: what they would add to the crew's levels, shown even with no free spot; the cut when your Trader talked it down)
    const desc = missing > 0 ? skillsText(missing === 1 ? 'descHireLost1' : 'descHireLost', { n: missing }) : h.free > 0 ? (o.perk ? characterText('descPerk', { perk: o.perk }) : '') + skillsText('descHire', { traits, skills, cut: o.cut, raise, talked }) : skillsText('descHireFull', { raise }).trim()
    const shown = compactSkills(o.skills, new Set((o.raise ?? []).map((x) => x.skill)))
    return choice(`hire:${k}`, label, desc, ok, missing > 0 ? skillsText('hireLost') : h.free > 0 ? skillsText('hireNote', { skills: shown, cut: o.cut }) : skillsText('noSpot'))
  })
}
/** Q662: the Store screen's choices (Q720: reached from the top, beside the Inn): Buy supplies (a quantity, starting at the most the free hold and the purse allow: Left / Right step it, the note says how many for how much; greyed with the reason when this village does not trade yet, the hold is full or the purse is short), Sell supplies (while any bought elsewhere are aboard) and Sell back (while any bought here are aboard); all HELD like the rest of the village list. */
export function storeChoices(t: NonNullable<VillageInfo['trade']>): VisitRow[] {
  const price = TUNING.trade.price, out: VisitRow[] = []
  const closed = tradeText('notTrading'), closedDesc = tradeText('descNotTrading', { n: t.missing })
  if (!t.open) out.push(choice('buyGoods', tradeText('buy'), closedDesc, false, closed))
  else if (t.buy.n > 0) out.push({ ...choice('buyGoods', tradeText('buy'), tradeText((t.buyMax ?? t.buy.n) > 1 ? 'descBuy' : 'descBuyOne', { price }), true, tradeText('buyNote', { n: t.buy.n, cost: t.buy.cost })), ...((t.buyMax ?? t.buy.n) > 1 ? { value: { text: String(t.buy.n) }, choose: 'hold' as const } : {}) }) // (Q669: with more than one to buy, the quantity: Left / Right step it, HOLD buys it)
  else out.push(choice('buyGoods', tradeText('buy'), tradeText(t.buy.why === 'noRoom' ? 'descNoRoom' : 'descNoCoins', { price }), false, tradeText(t.buy.why === 'noRoom' ? 'noRoom' : 'noCoins')))
  if (t.sale.n > 0) out.push(t.open ? choice('sellGoods', tradeText('sell'), tradeText('descSell', { n: t.sale.n, profit: t.sale.profit, pct: t.sale.pct }) + tradeMention(t.sale.say, t.sale.say ? traderPoints(t.sale.say.v) : 0), true, tradeText('sellNote', { gross: t.sale.gross })) : choice('sellGoods', tradeText('sell'), closedDesc, false, closed))
  if (t.back.n > 0) out.push(t.open ? choice('sellBack', tradeText('sellBack'), tradeText('descSellBack', { n: t.back.n }), true, tradeText('sellBackNote', { capital: t.back.capital })) : choice('sellBack', tradeText('sellBack'), closedDesc, false, closed))
  return out
}
/** Q660 S2: Harold's rows at the end of the Store screen: his favour before he has asked ('Harold'), 'Show Harold' once Chubs is photographed; Q715: 'Harold' again once Chubs is paid (Edith's story),
 *  'Show Harold' once Edith is photographed; nothing in between (the Logbook has the quest) and nothing after. */
export function haroldChoices(h: VillageInfo['harold']): VisitRow[] {
  switch (h?.stage) {
    case 0: return [choice('haroldAsk', characterText('haroldRow'), characterText('haroldRowDesc'))]
    case 2: return [choice('haroldShow', characterText('haroldShowRow'), characterText('haroldShowDesc'))]
    case 3: return [choice('haroldEdith', characterText('haroldEdithRow'), characterText('haroldEdithRowDesc'))]
    case 6: return [choice('haroldShowEdith', characterText('haroldShowEdithRow'), characterText('haroldShowEdithDesc'))]
    default: return []
  }
}
/** Q769: the builder's row on the Mayor's screen of his village: 'Ask <name> about the lighthouse' (stage 0) or 'Take <name> aboard' (stage 1), HELD (it commits: a seat, a job); greyed with 'No free seat' when no seat is free. */
export function builderChoices(b: VillageInfo['builder']): VisitRow[] {
  if (!b) return []
  const ask = b.stage === 0, id = ask ? 'builderAsk' : 'builderBoard'
  const label = characterText(ask ? 'builderRow' : 'builderBoardRow', { name: b.name }), desc = characterText(ask ? 'builderRowDesc' : 'builderBoardDesc', { name: b.name })
  return b.seat ? [choice(id, label, desc)] : [choice(id, label, desc, false, characterText('builderNoSeat'))]
}
/** Q770: the retired keeper's row on the Mayor's screen of his village: 'Ask <name> about the Night Watch' (stage 0) or 'Take <name> aboard' (stage 1), HELD like the builder's; greyed with 'No free seat' when no seat is free. */
export function operatorChoices(o: VillageInfo['operator']): VisitRow[] {
  if (!o) return []
  const ask = o.stage === 0, id = ask ? 'operatorAsk' : 'operatorBoard'
  const label = characterText(ask ? 'operatorRow' : 'operatorBoardRow', { name: o.name }), desc = characterText(ask ? 'operatorRowDesc' : 'operatorBoardDesc', { name: o.name })
  return o.seat ? [choice(id, label, desc)] : [choice(id, label, desc, false, characterText('operatorNoSeat'))]
}
/** What a screen offers: the top's categories, or a category's own choices (without Back). A category with none is empty. */
export function categoryChoices(screen: Screen, i: VillageInfo): VisitRow[] {
  if (i.marina) return screen === 'top' ? marinaChoices(i.marina) : [] // (Q238 slice 2: a houseboat village has ONE flat screen: Sleep, Sell supplies, News, then Set sail)
  if (screen === 'top') {
    const mayor = choice('mayor', villageText('mayor'), villageText('descMayor', { village: i.name }))
    if (i.shout) return [mayor]
    const grey = (cat: 'harbour' | 'inn'): { enabled: boolean; note?: string } => {
      const cs = categoryChoices(cat, i)
      return cs.some((c) => c.enabled) ? { enabled: true } : { enabled: false, note: cs[0]?.note ?? villageText('footNothing') }
    }
    const h = grey('harbour'), n = grey('inn')
    return [mayor, choice('harbour', villageText('harbour'), villageText('descHarbour'), h.enabled, h.note), choice('inn', villageText('inn'), villageText('descInn'), n.enabled, n.note), ...(i.trade ? [choice('store', tradeText('row'), tradeText('descRow'))] : [])] // (Q720, Pavel 2026-11-25: the Store is its own place beside the Inn; always open to look at: its rows are greyed with the reason)
  }
  const asked = !!i.timber?.asked
  if (screen === 'mayor') {
    const canBuild = !!i.shout || !!i.moreDocks, lumber = (i.timber?.aboard ?? 0) > 0
    const ask = asked && canBuild && lumber ? choice('handOver', villageText('handOver'), villageText('descHandOver')) // (Q546: the player hands the lumber over; nothing completes by itself)
      : i.shout ? (asked ? choice('task', shoutText('ask'), villageText('descShoutAsk'), false, villageText('waiting')) : choice('task', shoutText('ask'), villageText('descShoutAsk'))) : !i.moreDocks ? undefined : asked ? choice('task', villageText('askWaiting'), villageText('descAskWaiting'), false, villageText('waiting')) : choice('task', villageText('ask'), villageText('descAsk'))
    return [...(ask ? [ask] : []), ...(!i.shout ? [...raceChoices(i.race), ...photoChoices(i.photo), ...trophyChoices(i.trophy), ...bountyChoices(i.bounty)].map((r) => choice(r.id, r.label, r.desc, r.enabled, r.note)) : []), ...(!i.shout ? [...builderChoices(i.builder), ...operatorChoices(i.operator)] : []), choice('news', villageText('news', { village: i.name }), villageText('descNews', { village: i.name }))]
  }
  if (i.shout) return [] // (no dock: only the Mayor and Sail on)
  if (screen === 'ships') return i.ships ? shipChoices(i.ships) : []
  if (screen === 'hire') return i.hire ? hireChoices(i.hire) : []
  if (screen === 'store') return i.trade ? [...storeChoices(i.trade), ...haroldChoices(i.harold)] : []
  if (screen === 'logo') return i.logo && !i.dinghy ? [{ ...choice('logoIcon', logoText('icon', i.logo), logoText('descIcon')), value: { text: logoText('icon', i.logo) } }, { ...choice('logoColour', logoText('colour', i.logo), logoText('descColour')), value: { text: logoText('colour', i.logo) } }] : [] // (Q366 / Q591: cheap and freely changed, so instant value rows)
  if (screen === 'harbour') {
    const out: VisitRow[] = []
    if (i.hull && !i.dinghy && i.hull.now < i.hull.max) { const o = repairOffer(i.hull.now, i.hull.max, i.hull.coins, i.hull.per, i.hull.free); out.push(choice('repair', battleText('repairRow'), (i.hull.free ? villageText('descRepairFree') : villageText('descRepair') + repairMention(i.hull.per, TUNING.money.repairPoint, i.hull.say)), o.enabled, o.note)) } // (Pavel 2026-11-20: it costs coins; greyed with the reason when the purse cannot pay one point)
    if (i.logo && !i.dinghy) out.push(choice('logo', logoText('row'), villageText('descLogo')))
    if (i.ships) out.push(choice('ships', vesselText('shipsRow'), villageText('descShips'))) // (Q505)
    return out
  }
  // inn (Pavel, 2026-11-20: the travellers wait at the bar)
  const out: VisitRow[] = []
  // (Q540: `ok` is always true now; the greyed branch and `notTired` are kept on purpose for a later rule)
  if (i.sleep) out.push(i.sleep.ok ? choice('sleep', sleepText('row'), villageText('descSleep')) : choice('sleep', sleepText('row'), villageText('descSleep'), false, sleepText('notTired')))
  if (i.pickUp && i.pickUp.n > 0) out.push(i.pickUp.room > 0 ? choice('pickUp', vesselText('pickUp', { n: i.pickUp.n }), villageText('descPickUp')) : choice('pickUp', vesselText('pickUp', { n: i.pickUp.n }), villageText('descPickUp'), false, vesselText('noRoom')))
  if (i.hire && i.hire.offers.length > 0) out.push(choice('hireCrew', skillsText('hireRow', { n: i.hire.offers.length }), skillsText('descHireRow'))) // (Q657 S3: always open to look at: the rows inside are greyed with the reason (lost people not home yet, or no free spot) when no spot is free)
  return out
}

/** True when a category has nothing of its own left (its last choice was used up): the game goes back to the top. */
export const categoryEmpty = (screen: Screen, i: VillageInfo): boolean => screen !== 'top' && categoryChoices(screen, i).length === 0
/** The screen the Back row goes back to: the Ships and sail logo screens to the Harbour master (Q584, Q591), a category to the top; the top has none (Circle does nothing there: Set sail is a row, Pavel 2026-11-21). */
export const parentScreen = (s: Screen): Screen | undefined => (s === 'top' ? undefined : s === 'ships' || s === 'logo' ? 'harbour' : s === 'hire' ? 'inn' : 'top') // (Q720: the Store goes back to the top, beside the Inn)
/** The speaker role (src/sim/speakers.ts) whose portrait sits beside each screen: the Mayor, the Harbour master (the village's mechanic) and the Inn (the shopkeeper). */
export const SCREEN_ROLE: Record<Screen, 'mayor' | 'mechanic' | 'shopkeeper'> = { top: 'mayor', mayor: 'mayor', harbour: 'mechanic', inn: 'shopkeeper', ships: 'mechanic', logo: 'mechanic', hire: 'shopkeeper', store: 'shopkeeper' }
