// THE WORDS ARE IN src/content/text/en/clock.yaml (Q776): the HUD's time of day (Pavel, 2026-11-16: no clock time, a text description like "dusk").
import type { TimeWords } from '../sim/clock.ts'
import EN from './text/en.gen.ts'

export const TIME_WORDS: Record<TimeWords, string> = EN.clock
