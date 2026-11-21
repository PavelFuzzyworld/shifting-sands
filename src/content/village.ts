// PLACEHOLDER TEXT (Q304, Q471 / Q472): the village dial (the four-direction menu shown while the ship lies at a dock: src/sim/visit.ts builds it, src/ui/dial.ts draws it), its status lines
// and the conversations that belong to a village visit (the reward for bringing travellers home, the thanks for timber, the mayor's answer to a timber request, the mayor's news).
// Pavel rewrites ALL of this before launch; keep the ids, change the words. `{village}`, `{n}`, `{slot}`, `{slots}`, `{lost}` are filled by `villageText`.
export type VillageTextId =
  // the top screen's four categories (and the shout form's two)
  | 'mayor' | 'harbour' | 'inn' | 'touchSail' | 'touchSailOn' | 'touchBack' | 'touchDone'
  // the Mayor's choices
  | 'ask' | 'askWaiting' | 'handOver' | 'news' | 'waiting'
  // the Harbour master's choices (the repair, logo and boarding rows' own words are in battle.ts, logo.ts and vessel.ts)
  // the dial's footer labels (the pad shows glyphs, the keyboard's list is `dockFooter()` in src/input/bindings.ts)
  | 'footHold' | 'footBack' | 'footSail' | 'footSailOn' | 'footPause' | 'footNothing'
  // status lines
  | 'statusDock' | 'statusPeople' | 'statusNoLost' | 'statusHome' | 'statusTrading' | 'statusNoTrade' | 'statusGoods'
  // the conversations
  | 'homeBack' | 'homeBackMany' | 'homeBackWhole' | 'homeBackReply' | 'stepOff' | 'stepOffMany' | 'timberThanks' | 'timberReward' | 'timberReply' | 'askAccepted' | 'askAcceptedMore' | 'askReply' | 'newsReply'
  | 'newsIntro'

export const VILLAGE_TEXT: Record<VillageTextId, string> = {
  mayor: 'Mayor',
  harbour: 'Harbour master',
  inn: 'Inn',
  // the touch button that is Circle (2026-11-20: the dial has no Back / Set sail choices): short, it sits in a round button
  touchSail: 'Sail',
  touchDone: 'Done',
  touchSailOn: 'Sail on',
  touchBack: 'Back',
  ask: 'Ask for lumber for a new dock',
  askWaiting: 'Ask for lumber for a new dock',
  handOver: "I've got your lumber right here", // (Q546: the Mayor takes it only when the player says so)
  news: 'News of {village}',
  waiting: 'waiting',
  footHold: 'hold to choose',
  footBack: 'back',
  footSail: 'set sail',
  footSailOn: 'sail on',
  footPause: 'pause',
  footNothing: 'nothing here yet',
  statusDock: 'Dock {slot} of {slots}',
  statusPeople: 'People: {n}',
  statusNoLost: 'Nobody from here is lost',
  statusHome: 'Home again: {n} of {lost} lost',
  statusTrading: 'Trading',
  statusNoTrade: 'No trade until everyone is home',
  statusGoods: 'Goods in store: {n} (shipped {shipped})',
  // Q549 (Pavel 2026-11-21): the message that pops up first when you dock at a village with its people aboard (replaces the walk ashore and the mayor's reward)
  homeBack: '{who} is back home in {village}. +{n}',
  homeBackMany: '{who} are back home in {village}. +{n}',
  homeBackWhole: 'Everyone is home again: {village} is whole! Trading can begin at last.',
  homeBackReply: 'Good',
  // Q550 (Pavel 2026-11-21): the message when travellers from OTHER villages step off here (they find their own way home on the traders)
  stepOff: '{who} will find their own way home from {village}.',
  stepOffMany: '{who} will find their own way home from {village}.',
  timberThanks: 'Lumber! Everyone to the wall: {village} has a new dock!',
  timberReward: 'Here is {n} for the lumber.',
  timberReply: 'Glad to help.',
  askAccepted: '{village} needs lumber for a new dock: cut trees (sail through them fast) and bring it. The Logbook marks where.',
  askAcceptedMore: 'Bring the lumber when you have it: we will build the dock the same day.',
  askReply: 'I will.',
  newsReply: 'Thank you.',
  newsIntro: 'News of {village}:',
}

export const villageText = (id: VillageTextId, v: { village?: string; who?: string; n?: number | string; slot?: number; slots?: number; lost?: number; shipped?: number } = {}): string =>
  VILLAGE_TEXT[id].replace('{who}', v.who ?? '').replace('{village}', v.village ?? 'the village').replace('{n}', String(v.n ?? 0)).replace('{slot}', String(v.slot ?? 0)).replace('{slots}', String(v.slots ?? 0)).replace('{lost}', String(v.lost ?? 0)).replace('{shipped}', String(v.shipped ?? 0))
