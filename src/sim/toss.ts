// Tossing timber overboard from the ship's book (Q474): the two-press confirm as a pure state machine, and the toss itself. Pure: no engine, no DOM; src/main.ts runs it.
import { dropLog, tossSpot, type Log } from './logs.ts'

/** What can happen while the Inventory tab is open, as far as the toss question cares: `choose` = the Timber row chosen (Cross / Enter / click / tap), `chooseOther` = any other row chosen, `back` = Circle / Esc / Backspace, `greyTap` = a touch tap on a greyed row, `move` = the selection moved, `tab` = another tab opened, `close` = the book closed (or paused). */
export type TossEvent = 'choose' | 'chooseOther' | 'back' | 'greyTap' | 'move' | 'tab' | 'close'

/** The next state of the question: `ask` = the Timber row reads "Toss one timber overboard?"; `toss` = throw ONE load now (the second press); `closeBook` = a `back` with no question open closes the book (with one open it only withdraws it). */
export function tossStep(ask: boolean, ev: TossEvent): { ask: boolean; toss: boolean; closeBook: boolean } {
  if (ev === 'choose') return ask ? { ask: false, toss: true, closeBook: false } : { ask: true, toss: false, closeBook: false }
  return { ask: false, toss: false, closeBook: ev === 'back' && !ask }
}

/** Throws ONE load out of `hold`: it leaves the hold and drops one lumber log at the spot behind the ship (see `tossSpot`; `free` = may a log lie there). False when there is no timber. */
export function tossOne(hold: { timber: number }, logs: Log[], ship: { x: number; z: number; heading: number }, hullReach: number, free?: (x: number, z: number) => boolean): boolean {
  if (hold.timber <= 0) return false
  hold.timber--
  const at = tossSpot(ship.x, ship.z, ship.heading, hullReach, free)
  dropLog(logs, at.x, at.z)
  return true
}
