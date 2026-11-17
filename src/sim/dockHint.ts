// Why a dock offer can or cannot be used right now (Pavel's report 2026-11-15: 'Hold to dock' showed while the hold could not start; say WHY NOT instead). Pure: no engine, no DOM.
//   DockOffer.state 'ok' | 'tooFast' (autodock.ts offerDock), 'taken' (every dock in range is claimed by a trader: offerDock), 'busy' (a boarding / landing walk) and 'noPath' (planDocking fails here: this file).
import type { DockTextId } from '../content/dock.ts'
import type { TrainTextId } from '../content/trains.ts'
import type { TrainOfferState } from './trainDock.ts'
import type { DockOffer } from './autodock.ts'
import { TUNING } from './tuning.ts'

/** The text id for an offer: 'hold' only when the dock can really be used now. 'noPath' close to the piers gets its own hint (back out first). */
export function dockHint(o: Pick<DockOffer, 'state' | 'dist'>): DockTextId {
  switch (o.state) {
    case 'ok': return 'hold'
    case 'tooFast': return 'tooFast'
    case 'busy': return 'busy'
    case 'taken': return 'taken'
    case 'noPath': return o.dist < TUNING.dock.turnOut[0]! ? 'noPathClose' : 'noPath'
  }
}

/** The text id for a train offer (Q312): 'hold' only when the lock-on can really start now; otherwise the reason (never a false 'Hold to come alongside'). */
export function trainHint(state: TrainOfferState): TrainTextId {
  switch (state) {
    case 'ok': return 'hold'
    case 'match': return 'match'
    case 'side': return 'side'
    case 'busy': return 'busy'
  }
}
/** Does the player see 'Hold to come alongside' (with the ring and the hold glyph)? Only for 'ok'. */
export const canHoldTrain = (o: { state: TrainOfferState } | undefined): boolean => o?.state === 'ok'

/** Does the player see 'Hold to dock' (with the ring and the hold glyph)? Only for 'ok'. */
export const canHoldDock = (o: Pick<DockOffer, 'state'> | undefined): boolean => o?.state === 'ok'

/** The offer with the availability applied: 'ok' (and 'taken', Q365: getting in line needs a way in too) becomes 'busy' while a walk is going, then 'noPath' when `feasible(o)` says the autopilot has no way from here (`feasible` should be a stable function, cached: see `feasibleNow`). tooFast stays as it is. */
export function applyAvailability(o: DockOffer | undefined, busy: boolean, feasible: (o: DockOffer) => boolean): DockOffer | undefined {
  if (!o || (o.state !== 'ok' && o.state !== 'taken')) return o
  if (busy) return { ...o, state: 'busy' }
  return feasible(o) ? o : { ...o, state: 'noPath' }
}

/** The cached answer to 'is there a plan from here?': recomputed only when the ship moved more than `moveM` m or turned more than `turnRad`, the target changed, or `maxAge` s passed. No allocation per call. */
export interface Feasibility { job?: { step: (n: number) => boolean | undefined }; valid: boolean; ok: boolean; x: number; z: number; heading: number; vi: number; slot: number; age: number }
export const newFeasibility = (): Feasibility => ({ valid: false, ok: true, x: 0, z: 0, heading: 0, vi: -1, slot: -1, age: 0 })
export const FEAS = { moveM: 1, turnRad: 5 * Math.PI / 180, maxAge: 0.5 }
export function feasibleNow(c: Feasibility, ship: { x: number; z: number; heading: number }, vi: number, slot: number, dt: number, compute: (vi: number, slot: number) => boolean): boolean {
  c.age += dt
  const dh = Math.abs(Math.atan2(Math.sin(ship.heading - c.heading), Math.cos(ship.heading - c.heading)))
  if (!c.valid || c.vi !== vi || c.slot !== slot || c.age >= FEAS.maxAge || Math.hypot(ship.x - c.x, ship.z - c.z) > FEAS.moveM || dh > FEAS.turnRad) {
    c.ok = compute(vi, slot); c.valid = true; c.x = ship.x; c.z = ship.z; c.heading = ship.heading; c.vi = vi; c.slot = slot; c.age = 0
  }
  return c.ok
}

/** Like `feasibleNow`, but the (slow) computation runs as a job, `perFrame` units of work per call (see `feasibilityJob` in autodock.ts): while it runs the answer stays the last known one (true at the start: the offer shows as it was), and the result is taken when it is done. A job whose target changed is dropped and restarted. */
export function feasibleStaged(c: Feasibility, ship: { x: number; z: number; heading: number }, vi: number, slot: number, dt: number, start: (vi: number, slot: number) => { step: (n: number) => boolean | undefined }, perFrame: number): boolean {
  c.age += dt
  if (c.job && (c.vi !== vi || c.slot !== slot)) { c.job = undefined; c.valid = false }
  if (!c.job) {
    const dh = Math.abs(Math.atan2(Math.sin(ship.heading - c.heading), Math.cos(ship.heading - c.heading)))
    if (!c.valid || c.vi !== vi || c.slot !== slot || c.age >= FEAS.maxAge || Math.hypot(ship.x - c.x, ship.z - c.z) > FEAS.moveM || dh > FEAS.turnRad) {
      c.job = start(vi, slot); c.valid = true; c.x = ship.x; c.z = ship.z; c.heading = ship.heading; c.vi = vi; c.slot = slot; c.age = 0
    }
  }
  if (c.job) { const r = c.job.step(perFrame); if (r !== undefined) { c.ok = r; c.job = undefined; c.age = 0 } }
  return c.ok
}
