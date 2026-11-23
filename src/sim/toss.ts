// Tossing timber overboard from the ship's book (Q474): the toss itself. Pure: no engine, no DOM; src/main.ts runs it. (Q591 slice 7: the lumber row is HELD in the book, on the shared menu core; the two-press question `tossStep` is gone.)
import { dropLog, tossSpot, type Log } from './logs.ts'

/** Throws ONE load out of `hold`: it leaves the hold and drops one lumber log at the spot behind the ship (see `tossSpot`; `free` = may a log lie there). False when there is no timber. */
export function tossOne(hold: { timber: number }, logs: Log[], ship: { x: number; z: number; heading: number }, hullReach: number, free?: (x: number, z: number) => boolean): boolean {
  if (hold.timber <= 0) return false
  hold.timber--
  const at = tossSpot(ship.x, ship.z, ship.heading, hullReach, free)
  dropLog(logs, at.x, at.z)
  return true
}
