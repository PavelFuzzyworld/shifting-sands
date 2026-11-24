// FAST TRAVEL (Q655, Pavel 2026-11-23: "please add fast travel to villages with docks from within the map, from the pause screen, and from the logbook"). PURE: no engine, no DOM, no text (the words are src/content/menu.ts TRAVEL_TEXT).
// His answers: blocked exactly like Q651's main-menu village choice (a fight on, saved or just lost, or a scene running: src/main.ts titleHeld); allowed while riding a train or locked onto one (the ride just ends); FREE (no coins, no time);
// the map and the Logbook's Villages tab are HELD choices (the shared hold, src/sim/holdList.ts), the pause menu's row is a single press (a system menu). Where you can go = the found villages with a built dock, in the order they were found
// (the same list as Q651's Resume row, `resumeVillages`), except the one the ship is docked at now. src/main.ts `fastTravel(vi)` does the travelling (it reuses `resumeAtVillage`).
import { resumeVillages } from './titleMenu.ts'

/** Why a found village cannot be travelled to: you are docked there, it has no dock built, a fight is on / waiting, or a scene is running. */
export type TravelWhy = 'here' | 'noDock' | 'fight' | 'scene'
/** What decides where the player can travel. `found` = the villages found (discovery.found, in order); `docks(vi)` = the docks built at village vi; `here` = the village the ship is docked at now (undefined when not docked); `blocked` = why travel is off as a whole (undefined: it is on). */
export interface TravelWorld { found: readonly number[]; docks: (vi: number) => number; here?: number; blocked?: 'fight' | 'scene' }

/** The villages the player can travel to now: found, with a built dock, not the one docked at, in the order found; none while `blocked`. */
export function travelPlaces(w: TravelWorld): number[] {
  if (w.blocked) return []
  return resumeVillages(w.found, w.docks).filter((vi) => vi !== w.here)
}
/** The place the pause menu's Travel row shows after Left / Right (`dir`) from `cur` among `places` (wrapping); a `cur` not offered (or none yet): the first. Undefined when there is no place. */
export function stepTravelChoice(places: readonly number[], cur: number | undefined, dir: -1 | 0 | 1): number | undefined {
  if (!places.length) return undefined
  const i = cur === undefined ? -1 : places.indexOf(cur)
  if (i < 0) return places[0]
  return places[(((i + dir) % places.length) + places.length) % places.length]
}
/** One row of the Logbook's Villages tab: a found village and why it cannot be travelled to (undefined: it can). Every found village is listed (found order, no repeats), so a greyed row says why. */
export interface TravelRow { vi: number; why?: TravelWhy }
export function travelRows(w: TravelWorld): TravelRow[] {
  const places = new Set(travelPlaces(w))
  return [...new Set(w.found)].filter((vi) => Number.isInteger(vi) && vi >= 0).map((vi) => (places.has(vi) ? { vi } : { vi, why: w.blocked ?? (vi === w.here ? 'here' : 'noDock') }))
}

/** The map's hold (Q655): holding Cross / Enter / Space (`key`), the mouse button (`mouse`), a finger (`finger`) or the WP button (`wp`) on a village with a dock; `place` = a short hold still ends in the waypoint the press would have set (the press itself is held back). */
export interface MapHold { src: 'key' | 'mouse' | 'finger' | 'wp'; vi: number; t: number; place: boolean }
export type MapHoldEnd = 'none' | 'travel' | 'place' | 'cancel'
/** One step (`dt` s) of the map's hold: `down` = the held input is still down, `target` = the travel village it is on now (undefined: none). Let go early: 'place' when the press would have set a waypoint, else 'cancel'; moved off the village: 'cancel'; held `need` seconds: 'travel'. */
export function stepMapHold(h: MapHold, down: boolean, target: number | undefined, dt: number, need: number): { hold?: MapHold; end: MapHoldEnd } {
  if (!down) return { end: h.place && h.t < need ? 'place' : 'cancel' }
  if (target !== h.vi) return { end: 'cancel' }
  const t = h.t + dt
  return t >= need ? { end: 'travel' } : { hold: { ...h, t }, end: 'none' }
}
