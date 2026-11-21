// A visit to a village (Q471 / Q472, Pavel 2026-11-19): what happens between docking and setting sail. PURE: no engine, no DOM; the words are in src/content/village.ts, the game (src/main.ts) runs it.
//
//   1. The welcome conversation (src/sim/talks.ts welcomeTalk).
//   2. The ONE-OFF EVENTS, run by themselves as conversations before the dial: travellers of this village aboard are brought home (they walk ashore, then a reward conversation with the coins
//      actually earned); timber asked for and aboard is handed over (the dock-build scene, then a reward conversation). `visitEvents` says which apply; the game checks each again when its turn comes.
//   3. The DIAL (src/sim/dial.ts): every screen has up to FOUR choices, one per D-pad direction, all of them actions (Pavel, 2026-11-20): CIRCLE (Backspace, the touch Back button) backs up a level,
//      and on the top screen it sets sail (the only Set sail: no Set sail choice on the dial). `screenChoices` builds them.
//      Top: Mayor up, Harbour master left, Inn right. Mayor: ask for timber for a new dock (up), news of the village (left). Harbour master: repair the hull (up), sail logo (left),
//      ships (right, Q505: switch to any tier, 100% off). Inn: sleep (up), take waiting travellers aboard (right: the travellers wait at the bar). The shout form (no dock): Mayor up (asks for timber); Circle sails on.
import { battleText } from '../content/battle.ts'
import { logoText } from '../content/logo.ts'
import { shoutText } from '../content/shout.ts'
import { sleepText } from '../content/sleep.ts'
import { vesselText } from '../content/vessel.ts'
import { villageText } from '../content/village.ts'
import type { DialChoice } from './dial.ts'
import { repairOffer } from './encounter.ts'
import type { VillageInfo, VillageRowId } from './villageMenu.ts'

export type Screen = 'top' | 'mayor' | 'harbour' | 'inn'
export type VisitEvent = 'land' | 'deliver'

/** What decides whether a one-off event applies now. */
export interface VisitFacts {
  /** Travellers of this village aboard. */
  aboardHere: number
  /** The village waits for timber (asked), the timber aboard, and whether it has a dock to build (unbuilt sites, or the shout form). */
  asked: boolean
  timber: number
  canBuild: boolean
  /** The landing can start now (default true): not while a boarding offer is up, and never when the vessel takes nobody aboard (cargo 0): the walk ashore would never begin and the visit would wait for it for ever. */
  landOk?: boolean
}
/** Does the event apply now? */
export const eventApplies = (e: VisitEvent, f: VisitFacts): boolean => (e === 'land' ? f.aboardHere > 0 && f.landOk !== false : f.asked && f.timber > 0 && f.canBuild)
/** Can the walk ashore start: the vessel takes people (`cargo` > 0) and no boarding offer is up (that one has the Interact button first). */
export const landCanStart = (cargo: number, boardOffered: boolean): boolean => cargo > 0 && !boardOffered
/** A landing the visit started must begin within `max` seconds: `waited` is the seconds spent waiting for it (`active` = still waiting). Returns the new wait and whether to give up (the visit goes on). */
export function landWait(waited: number, active: boolean, dt: number, max = 4): { waited: number; giveUp: boolean } {
  if (!active) return { waited: 0, giveUp: false }
  const w = waited + dt
  return w >= max ? { waited: 0, giveUp: true } : { waited: w, giveUp: false }
}

/** The travellers brought home in one visit and the coins actually earned for them (the reward conversation says them). */
export interface HomeAcc { n: number; coins: number; restored: boolean }
export const addHome = (acc: HomeAcc | undefined, kept: number, restored: boolean): HomeAcc => ({ n: (acc?.n ?? 0) + 1, coins: (acc?.coins ?? 0) + kept, restored: !!acc?.restored || restored })
/** After "Take travellers aboard": the travellers of this village among them are brought home next (once). */
export const afterPickUp = (q: readonly VisitEvent[]): VisitEvent[] => (q.includes('land') ? [...q] : [...q, 'land'])

/** The coins paid for timber that built a dock: the mayor's thanks is a conversation after the ship docks again (the build scene runs first, `deadline` = Infinity until it ends, then `window` s). A docking that never comes must not leave it for a later visit. */
export interface TimberReward { vi: number; coins: number; deadline: number }
export const newTimberReward = (vi: number, coins: number): TimberReward => ({ vi, coins, deadline: Infinity })
export const armTimberReward = (r: TimberReward, now: number, window = 30): TimberReward => ({ ...r, deadline: now + window })
/** At a docking: the conversation to play (this village, still in time) or the stale reward to say as a toast instead. */
export function takeTimberReward(r: TimberReward | undefined, vi: number, now: number): { talk?: TimberReward; stale?: TimberReward } {
  if (!r) return {}
  return r.vi === vi && now <= r.deadline ? { talk: r } : { stale: r }
}
/** The one-off events a docking opens with, in order (each is checked again by `eventApplies` when its turn comes). */
export const visitEvents = (f: VisitFacts): VisitEvent[] => (['land', 'deliver'] as const).filter((e) => eventApplies(e, f))

const choice = (id: VillageRowId, label: string, dir: DialChoice['dir'], enabled = true, note?: string): DialChoice & { id: VillageRowId } => ({ id, label, dir, enabled, ...(note !== undefined ? { note } : {}) })

/** The choices of one screen of the dial (at most four, one per direction, all actions: Back and Set sail are Circle / the touch Back button, not choices). A category with nothing enabled is shown greyed in its place, with the note of its first choice (or a note that it is empty). */
export const screenChoices = (screen: Screen, i: VillageInfo): (DialChoice & { id: VillageRowId })[] => categoryChoices(screen, i)
/** What a screen offers: the top's categories, or a category's own choices. A category with none is empty. */
export function categoryChoices(screen: Screen, i: VillageInfo): (DialChoice & { id: VillageRowId })[] {
  if (screen === 'top') {
    if (i.shout) return [choice('mayor', villageText('mayor'), 'up')]
    const grey = (cat: 'harbour' | 'inn'): { enabled: boolean; note?: string } => {
      const cs = categoryChoices(cat, i)
      return cs.some((c) => c.enabled) ? { enabled: true } : { enabled: false, note: cs[0]?.note ?? villageText('footNothing') }
    }
    const h = grey('harbour'), n = grey('inn')
    return [choice('mayor', villageText('mayor'), 'up'), choice('harbour', villageText('harbour'), 'left', h.enabled, h.note), choice('inn', villageText('inn'), 'right', n.enabled, n.note)]
  }
  const asked = !!i.timber?.asked
  if (screen === 'mayor') {
    const ask = i.shout ? (asked ? choice('task', shoutText('ask'), 'up', false, villageText('waiting')) : choice('task', shoutText('ask'), 'up')) : !i.moreDocks ? undefined : asked ? choice('task', villageText('askWaiting'), 'up', false, villageText('waiting')) : choice('task', villageText('ask'), 'up')
    return [...(ask ? [ask] : []), choice('news', villageText('news', { village: i.name }), 'left')]
  }
  if (i.shout) return [] // (no dock: only the Mayor and Sail on)
  if (screen === 'harbour') {
    const out: (DialChoice & { id: VillageRowId })[] = []
    if (i.hull && !i.dinghy && i.hull.now < i.hull.max) { const o = repairOffer(i.hull.now, i.hull.max, i.hull.coins); out.push(choice('repair', battleText('repairRow'), 'up', o.enabled, o.note)) } // (Pavel 2026-11-20: it costs coins; greyed with the reason when the purse cannot pay one point)
    if (i.logo && !i.dinghy) out.push(choice('logo', logoText('row'), 'left'))
    if (i.ships) out.push(choice('ships', vesselText('shipsRow'), 'right')) // (Q505)
    return out
  }
  // inn (Pavel, 2026-11-20: the travellers wait at the bar)
  const out: (DialChoice & { id: VillageRowId })[] = []
  // (Q540: `ok` is always true now; the greyed branch and `notTired` are kept on purpose for a later rule)
  if (i.sleep) out.push(i.sleep.ok ? choice('sleep', sleepText('row'), 'up') : choice('sleep', sleepText('row'), 'up', false, sleepText('notTired')))
  if (i.pickUp && i.pickUp.n > 0) out.push(i.pickUp.room > 0 ? choice('pickUp', vesselText('pickUp', { n: i.pickUp.n }), 'right') : choice('pickUp', vesselText('pickUp', { n: i.pickUp.n }), 'right', false, vesselText('noRoom')))
  return out
}

/** True when a category has nothing of its own left (its last choice was used up): the game goes back to the top. */
export const categoryEmpty = (screen: Screen, i: VillageInfo): boolean => screen !== 'top' && categoryChoices(screen, i).length === 0
/** The screen Circle / Backspace goes back to: a category goes to the top; the top has none (Circle there sets sail). */
export const parentScreen = (s: Screen): Screen | undefined => (s === 'top' ? undefined : 'top')
/** The speaker role (src/sim/speakers.ts) whose portrait sits beside each screen: the Mayor, the Harbour master (the village's mechanic) and the Inn (the shopkeeper). */
export const SCREEN_ROLE: Record<Screen, 'mayor' | 'mechanic' | 'shopkeeper'> = { top: 'mayor', mayor: 'mayor', harbour: 'mechanic', inn: 'shopkeeper' }
