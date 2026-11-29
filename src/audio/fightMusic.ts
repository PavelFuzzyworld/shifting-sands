// Q774 (Pavel, 2026-11-29): during a fight the music is ONE piece, Mendelssohn's Scherzo in E minor on strings (src/content/about.ts FIGHT_TRACK; not in the playlist). The playlist fades out, the Scherzo fades in
// (it loops while the fight lasts); when the fight ends it fades out and the playlist comes back where it stopped. The decision is pure (`fightMusicStep`, tested); src/audio/engine.ts plays it:
// it multiplies the playlist / live synth's own bus by `gain` and switches the piece at the bottom of the fade (the returned action).
import { TUNING } from '../sim/tuning.ts'
import type { MusicArea } from '../sim/musicArea.ts'

/** The fight piece's file stem (public/assets/music/): the same as FIGHT_TRACK.stem in src/content/about.ts (a test checks). Here so the audio code needs no content import. */
export const FIGHT_STEM = 'mendelssohn-scherzo-op16-2'
/** The instrument the Scherzo is played on, live (General MIDI 48 String Ensemble; the recorded fallback is rendered on it too). */
export const FIGHT_INSTRUMENT: MusicArea = 'strings'

export interface FightMusicState {
  /** True while the FIGHT piece is the one loaded (it is switched at the bottom of a fade). */
  active: boolean
  /** The fade's level 0..1 the playlist bus is multiplied by. */
  gain: number
}
export const newFightMusic = (): FightMusicState => ({ active: false, gain: 1 })

/** One step of dt seconds with `want` = a fight is on. The music fades out (over TUNING.music.fightFade s) while the piece loaded is not the wanted one, the piece is switched at silence (the action: 'enter' = load the Scherzo, 'leave' = load the playlist piece
 *  that was playing), then it fades in. A fight that ends before the first fade has finished just fades back in: nothing was switched. */
export function fightMusicStep(st: FightMusicState, want: boolean, dt: number): 'enter' | 'leave' | null {
  const step = Math.max(0, dt) / Math.max(0.01, TUNING.music.fightFade)
  if (st.active === want) { st.gain = Math.min(1, st.gain + step); return null }
  st.gain = Math.max(0, st.gain - step)
  if (st.gain > 0) return null
  st.active = want
  return want ? 'enter' : 'leave'
}
