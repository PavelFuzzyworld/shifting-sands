// PLACEHOLDER TEXT (Q304): the HUD's time of day (Pavel, 2026-11-16: no clock time, a text description like "dusk"). Pavel rewrites these before launch; keep the ids.
import type { TimeWords } from '../sim/clock.ts'

export const TIME_WORDS: Record<TimeWords, string> = {
  dawn: 'Dawn',
  morning: 'Morning',
  midday: 'Midday',
  afternoon: 'Afternoon',
  dusk: 'Dusk',
  evening: 'Evening',
  night: 'Night',
}
