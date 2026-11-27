// The race's sounds (Q239 slice 2; Pavel's list 2026-11-26): a gate passed, the finish (a medal sounds fuller than none), a race lost, the wrong way through a gate. They are the game's own Kenney CC0 menu clips (public/assets/sounds/ui-*.ogg, src/audio/uiSounds.ts)
// played at other pitches and in short runs: no new files. PURE: which clip, at what pitch (`rate`, 1 = as recorded) and how long after the cue (`at`, s). src/audio/engine.ts `ui(clip, rate, delay)` plays them on the menu bus, so they follow the
// Sound settings like every menu clip (All sound off, Sound off or volume 0: silent). Cues are never throttled by the menu gap (a run of notes is the point); `RACE_CUE_GAP` keeps one event from doubling.
import { UI_CLIP, type UiSound } from './uiSounds.ts'

export type RaceCueId = 'gate' | 'finish' | 'finishNone' | 'lost' | 'wrongWay'
export interface RaceNote { clip: string; rate: number; at: number }
/** A cue's notes. */
const note = (k: UiSound, rate: number, at = 0): RaceNote => ({ clip: UI_CLIP[k], rate, at })

/** The notes of a cue; `medal` (1 Bronze .. 3 Gold) is how many rising notes a finish plays (a Gold run is the fullest), 0 = a low single "done". */
export function raceCue(id: RaceCueId, medal = 0): RaceNote[] {
  switch (id) {
    case 'gate': return [note('select', 1.35)]
    case 'finish': { const n = Math.max(1, Math.min(3, Math.floor(medal))); return Array.from({ length: n }, (_, i) => note(i === n - 1 ? 'toggle' : 'select', [1, 1.25, 1.5][i]!, i * 0.13)) }
    case 'finishNone': return [note('move', 0.8)]
    case 'lost': return [note('back', 0.7), note('back', 0.55, 0.14)]
    case 'wrongWay': return [note('back', 1.1)]
  }
}

/** Shortest time (s) between two plays of the same cue. */
export const RACE_CUE_GAP = 0.25
