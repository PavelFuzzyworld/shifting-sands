// The player's vessel (Q374 / Q403): the sailboat every game sails (the mayor gives it in the intro, src/content/talk.ts) and the dinghy's one note (Q304).
// THE WORDS ARE IN src/content/text/en/vessel.yaml (Q776); this file holds the ids and the fill helper.
import { TRAVELER_FALLBACK_NAME } from './people.ts'
import EN from './text/en.gen.ts'
import { withCoin } from './money.ts'
export type VesselTextId = 'tooSmallBoard' | 'pickUp' | 'noRoom' | 'noRoomLumber' | 'noRoomGoods' | 'noRoomFull' | 'rescued' | 'rescuedHold' | 'allAboard' | 'tookAboard' | 'tookAboardMany' | 'ownWayHome' | 'passedThrough'
  | 'shipsRow' | 'shipsTitle' | 'shipsDeal' | 'shipsYours' | 'shipsAboard' | 'shipsRule' | 'shipsNote' | 'shipsNoteGuns' | 'shipsHold' | 'shipsCurrent' | 'shipsDesc' | 'shipsDescGuns' | 'shipsDescBuy' | 'shipsDescBuyGuns' | 'shipsBuy' | 'shipsPoor' | 'letGo' | 'letGoMany'

export const VESSEL_TEXT: Record<VesselTextId, string> = EN.vessel.vessel

/** Q505: the ship names on the Ships screen, T1 first. */
export const TIER_NAMES: Record<'sailboat' | 'shipSmall' | 'ship' | 'shipLarge', string> = EN.vessel.tierNames

/** The text of `id` with `{n}`, `{name}` and `{village}` filled. */
export const vesselText = (id: VesselTextId, v: { n?: number; name?: string; village?: string; used?: number; cap?: number; speed?: number; seats?: number; cost?: number } = {}): string =>
  withCoin(VESSEL_TEXT[id]).replaceAll('{cost}', String(v.cost ?? 0)).replaceAll('{n}', String(v.n ?? 0)).replaceAll('{name}', v.name ?? TRAVELER_FALLBACK_NAME).replaceAll('{village}', v.village ?? 'a village').replaceAll('{used}', String(v.used ?? 0)).replaceAll('{cap}', String(v.cap ?? 0)).replaceAll('{speed}', String(v.speed ?? 0)).replaceAll('{seats}', String(v.seats ?? 0))
