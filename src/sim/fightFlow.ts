// Q497, the small decisions around a fight that main.ts makes, kept PURE so they can be tested (no engine, no DOM): may the panel take input, is the fight settled once, what hull the player keeps, may an action begin a fight, may other pirates hunt.
import { canDo, type Fight, type FightAction, type Poses } from './fight.ts'
import { hullsAfter } from './fightSave.ts'
import type { DevOverrides } from './devOverrides.ts'

/** The state a fight keeps while it is being settled (a loss scene plays over the black with the fight still saved: nothing may settle it a second time). */
export interface Settling { resolving: boolean }
/** Marks the fight as settling; false when it already is (resolveBattle returns at once: a Cross press during the loss scene must not restart the scene). */
export function beginResolve(F: Settling): boolean {
  if (F.resolving) return false
  F.resolving = true
  return true
}
/** The panel reads input only while the fight is not being settled (the old stepBattle had the same guard). */
export const aimTakesInput = (F: Settling): boolean => !F.resolving

/** The hull the player keeps when a fight ends, whichever way (win, loss, escape, yield): the fight's own (Patch counts, a loss mends it); `current` when the player's ship is not in it. */
export const hullKept = (f: Fight, current: number): number => hullsAfter(f)['you:0'] ?? current

/** Actions that mean nothing before the fight has begun: Brace, Patch and Yield. */
const needsFight = (a: FightAction): boolean => a.kind === 'brace' || a.kind === 'patch' || a.kind === 'yield'
/** May `a` be done now? Checked BEFORE the fight begins, so a refused first press (reloading, out of the zone) does not start it: the first shot or hail begins the fight only when it can really be done. */
export const mayDo = (on: boolean, f: Fight, a: FightAction, poses: Poses, dev?: DevOverrides): boolean => !(!on && needsFight(a)) && canDo(f, a, poses, { dev }).ok

/** May pirates other than the one in the fight notice and stalk the player? Not while a fight is on (until a second pirate may join): they keep patrolling. */
export const otherPiratesMayHunt = (canFight: boolean, calm: boolean, fightActive: boolean): boolean => canFight && !calm && !fightActive
