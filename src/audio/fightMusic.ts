// Q774 (Pavel, 2026-11-29): during a fight the music is a fight piece (Mendelssohn's Scherzo in E minor, or Q788: his Song without Words Op. 19 No. 5, taking turns) on strings (src/content/about.ts FIGHT_TRACKS; not in the playlist). The playlist fades out, the Scherzo fades in
// (it loops while the fight lasts); when the fight ends it fades out and the playlist comes back where it stopped. The decision is pure (`fightMusicStep`, tested); src/audio/engine.ts plays it:
// it multiplies the playlist / live synth's own bus by `gain` and switches the piece at the bottom of the fade (the returned action).
import { TUNING } from '../sim/tuning.ts'
import type { MusicArea } from '../sim/musicArea.ts'

/** The fight pieces' file stems (public/assets/music/), in turn order: the same as FIGHT_TRACKS[].stem in src/content/about.ts (a test checks). Here so the audio code needs no content import.
 *  Q788 (Pavel, 2026-11-29): two pieces, Scherzo Op. 16 No. 2 and Song without Words Op. 19 No. 5; each new fight starts with the piece the last fight did not end on, and a fight that outlasts its piece goes on with the other. */
export const FIGHT_STEMS: readonly string[] = ['mendelssohn-scherzo-op16-2', 'mendelssohn-sww-op19-5']
export const isFightStem = (stem: string | null | undefined): boolean => !!stem && FIGHT_STEMS.includes(stem)
/** The fight piece after `after` (the first for null or a stem that is not a fight piece). */
export const nextFightStem = (after: string | null | undefined): string => FIGHT_STEMS[(FIGHT_STEMS.indexOf(after ?? '') + 1) % FIGHT_STEMS.length]!
/** The instrument the fight pieces are played on, live (General MIDI 48 String Ensemble; the recorded fallback is rendered on it too). */
export const FIGHT_INSTRUMENT: MusicArea = 'strings'

export interface FightMusicState {
  /** True while the FIGHT piece is the one loaded (it is switched at the bottom of a fade). */
  active: boolean
  /** The fade's level 0..1 the playlist bus is multiplied by. */
  gain: number
}
export const newFightMusic = (): FightMusicState => ({ active: false, gain: 1 })

/** One step of dt seconds with `want` = a fight is on. The music fades out (over TUNING.music.fightFade s) while the piece loaded is not the wanted one, the piece is switched at silence (the action: 'enter' = load a fight piece, 'leave' = load the playlist piece
 *  that was playing), then it fades in. A fight that ends before the first fade has finished just fades back in: nothing was switched. */
export function fightMusicStep(st: FightMusicState, want: boolean, dt: number): 'enter' | 'leave' | null {
  const step = Math.max(0, dt) / Math.max(0.01, TUNING.music.fightFade)
  if (st.active === want) { st.gain = Math.min(1, st.gain + step); return null }
  st.gain = Math.max(0, st.gain - step)
  if (st.gain > 0) return null
  st.active = want
  return want ? 'enter' : 'leave'
}
