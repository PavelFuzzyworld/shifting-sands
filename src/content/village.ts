// The village list (the rows and descriptions shown while the ship lies at a dock: src/sim/visit.ts builds it, src/ui/holdList.ts draws it), its status lines
// and the conversations that belong to a village visit (the reward for bringing travellers home, the thanks for timber, the mayor's answer to a timber request, the mayor's news) (Q304, Q471 / Q472, Q583).
// THE WORDS ARE IN src/content/text/en/village.yaml (Q776); this file holds the ids and the fill helper. `{village}`, `{n}`, `{slot}`, `{slots}`, `{lost}` are filled by `villageText`.
import EN from './text/en.gen.ts'
export type VillageTextId =
  // the top screen's four categories (and the shout form's two)
  | 'mayor' | 'harbour' | 'inn'
  // the Mayor's choices
  | 'ask' | 'askWaiting' | 'handOver' | 'news' | 'waiting'
  // the Harbour master's choices (the repair, logo and boarding rows' own words are in battle.ts, logo.ts and vessel.ts)
  // the list's footer labels (the pad shows glyphs, the keyboard's list is `dockFooter()` in src/input/bindings.ts)
  | 'footSelect' | 'footHold' | 'footBack' | 'footPause' | 'footChoose' | 'footSelectChange' | 'footNothing'
  // Q583: the description box under the list: what the focused row does (short: two lines in the box)
  | 'back' | 'descBack' | 'descBackHarbour' | 'setSail' | 'sailOn' | 'descSetSail' | 'descSailOn' | 'descMayor' | 'descHarbour' | 'descInn' | 'descAsk' | 'descAskWaiting' | 'descHandOver' | 'descNews' | 'descShoutAsk' | 'descRepair' | 'descRepairFree' | 'descLogo' | 'descShips' | 'descSleep' | 'descPickUp'
  // status lines
  | 'statusPeople' | 'statusNoLost' | 'statusHome' | 'statusTrading' | 'statusNoTrade' | 'statusGoods'
  // the conversations
  | 'homeBack' | 'homeBackMany' | 'homeBackWhole' | 'homeBackReply' | 'ownHome' | 'ownHomeMany' | 'stepOff' | 'stepOffMany' | 'namesJoin' | 'timberThanks' | 'timberReward' | 'timberReply' | 'askAccepted' | 'askAcceptedMore' | 'askReply' | 'newsReply'
  | 'newsIntro'

export const VILLAGE_TEXT: Record<VillageTextId, string> = EN.village

export const villageText = (id: VillageTextId, v: { village?: string; who?: string; n?: number | string; slot?: number; slots?: number; lost?: number; shipped?: number } = {}): string =>
  VILLAGE_TEXT[id].replaceAll('{who}', v.who ?? '').replaceAll('{village}', v.village ?? 'the village').replaceAll('{n}', String(v.n ?? 0)).replaceAll('{slot}', String(v.slot ?? 0)).replaceAll('{slots}', String(v.slots ?? 0)).replaceAll('{lost}', String(v.lost ?? 0)).replaceAll('{shipped}', String(v.shipped ?? 0))
