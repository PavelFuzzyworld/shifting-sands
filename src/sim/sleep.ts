// Q400 (Pavel, 2026-11-17: "night is scary, we need a way to dock at a village and sleep until the morning"): SLEEP at a dock. From dusk to dawn the village menu has "Sleep until morning": the screen fades to
// black, the clock jumps to the next morning (TUNING.sleep.wakeAt into the day) and fades back in, still docked. Pure: when sleeping is allowed and what time it is on waking.
// The night is LIVED THROUGH under the black (Pavel, 2026-11-17: "let's keep everything moving, including ships, trains, and pirates"): src/main.ts sleepNow runs world ticks (worldTick: the clock, the traders,
// skiffs, pirates, trains, villagers, animals) for a time budget each frame and holds the black until the morning is reached. This module only says when sleep is allowed and when the morning is.
import { TUNING } from './tuning.ts'
import { wrapDay } from './daylight.ts'

/** Sleep is offered from the start of dusk until the end of dawn (`tod` = seconds into the day). */
export const canSleep = (tod: number): boolean => { const t = wrapDay(tod); return t >= TUNING.day.duskStart || t < TUNING.sleep.wakeAt }

/** The clock on waking: the first time after `dayTime` that is `TUNING.sleep.wakeAt` seconds into a day (never the same moment). */
export function wakeTime(dayTime: number): number {
  const L = TUNING.day.length, w = TUNING.sleep.wakeAt
  const t = Math.floor(dayTime / L) * L + w
  return t > dayTime ? t : t + L
}
