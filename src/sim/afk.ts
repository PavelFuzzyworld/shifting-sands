// Away from the keyboard (Q441; both rules apply only while the ship is nearly still, src/main.ts afkStill, Pavel 2026-11-18: "every time I come back to the game, I'm in the middle of a battle with a pirate"). Pure: no engine, no DOM.
// The game notes the last moment of any input (a key, the mouse, a touch, a pad button or a stick off centre). In free sailing:
//  - after TUNING.afk.pirateIdle s without input, pirates stop hunting the player (a stalker goes back to its patrol, none starts a Standoff);
//  - after TUNING.afk.pauseAfter s, the game pauses itself (like a hidden tab: an automatic pause, not saved as the player's own).
// Test scenes are scripted and ignore it.
import { TUNING } from './tuning.ts'

export interface Afk { last: number }
export const newAfk = (now: number): Afk => ({ last: now })
export const noteActive = (a: Afk, now: number): void => { a.last = now }
export const idleFor = (a: Afk, now: number): number => Math.max(0, now - a.last)

/** Is anything on these pads in use: a button down (an analog trigger past half) or a stick past `dz` (a resting stick that drifts a little does not count)? */
export function padsActive(pads: readonly ({ mapping?: string; buttons: readonly { pressed: boolean; value: number }[]; axes: readonly number[] } | null | undefined)[], dz = 0.3): boolean {
  for (const p of pads) {
    if (!p) continue
    for (const b of p.buttons) if (b.pressed || b.value > 0.5) return true
    if (p.mapping === 'standard') for (let i = 0; i < Math.min(4, p.axes.length); i++) if (Math.abs(p.axes[i]!) > dz) return true // (only the two sticks: a pad without the standard mapping may have triggers or a hat as axes resting off centre, which would keep the game awake for ever; its buttons still count)
  }
  return false
}

/** The player has been away long enough that pirates leave them alone. */
export const afkPiratesCalm = (idle: number): boolean => idle >= TUNING.afk.pirateIdle
/** The player has been away long enough that the game pauses itself. */
export const afkShouldPause = (idle: number): boolean => idle >= TUNING.afk.pauseAfter
