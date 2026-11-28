// Q350 regional music (Pavel, 2026-11-27): the music follows the AREA KIND under the ship. The SAME piece keeps playing; the area changes the INSTRUMENT, crossfading at the same spot of the piece.
// dunes = harp, flats = piano (the game's own CC0 piano), badlands = choir, green = flute, forest = oboe. The area kinds are computed from the world as it is (the biome weights, src/sim/biomes.ts, and the
// forest floor, src/sim/forests.ts); when real regions arrive (Q571) only `areaInstrument` changes. Pure: the audio side (src/audio/engine.ts, src/audio/liveMusic.ts) only plays the instrument it is told.
import { BIOMES, biomeWeightsAt, type Biome } from './biomes.ts'
import { forestWeight } from './forests.ts'
import { TUNING } from './tuning.ts'

/** The instruments (their ids are also the file suffixes of the recorded versions: <stem>.harp.ogg ...; the piano is the plain <stem>.ogg / .m4a). */
export const MUSIC_AREAS = ['harp', 'piano', 'choir', 'flute', 'oboe'] as const
export type MusicArea = (typeof MUSIC_AREAS)[number]
/** No world (the title screen, clean sand, a scene without terrain): the dunes of home. */
export const MUSIC_HOME: MusicArea = 'harp'

/** The instrument of each biome. */
export const BIOME_INSTRUMENT: Readonly<Record<Biome, MusicArea>> = { dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute' }
/** The forest floor (src/sim/forests.ts forestWeight, 0..1) at which the oboe takes over from the biome's instrument. */
export const FOREST_OBOE = 0.5

const weights: number[] = [0, 0, 0, 0]
/** The instrument for the ground at (x, z): oboe inside a forest (forest weight >= FOREST_OBOE), else the instrument of the biome with the largest blend weight (a tie goes to the first of BIOMES). Deterministic. */
export function areaInstrument(seed: number, x: number, z: number): MusicArea {
  if (forestWeight(seed, x, z) >= FOREST_OBOE) return 'oboe'
  biomeWeightsAt(seed, x, z, weights)
  let best = 0
  for (let i = 1; i < BIOMES.length; i++) if (weights[i]! > weights[best]!) best = i
  return BIOME_INSTRUMENT[BIOMES[best]!]
}

/** The hysteresis between the area under the ship and the instrument that plays: `shown` plays now, `pending` is a different target that has held for `held` seconds so far. */
export interface MusicAreaState { shown: MusicArea; pending: MusicArea | null; held: number }
export const newMusicAreaState = (shown: MusicArea = MUSIC_HOME): MusicAreaState => ({ shown, pending: null, held: 0 })

/** Sets the instrument that plays NOW (no hold): a world that has just loaded starts in the instrument of the ground the ship stands on, not in the harp of home for 6 s and then a crossfade. */
export function seedMusicArea(s: MusicAreaState, shown: MusicArea): void { s.shown = shown; s.pending = null; s.held = 0 }

/** Advances the state by `dt` seconds with the area `target` under the ship now and returns the instrument to play. A new target must hold for TUNING.music.areaHold seconds without a break (going back to the shown one, or to a third area, restarts the count) before the instrument changes. */
export function stepMusicArea(s: MusicAreaState, target: MusicArea, dt: number): MusicArea {
  if (target === s.shown) { s.pending = null; s.held = 0; return s.shown }
  if (s.pending !== target) { s.pending = target; s.held = 0 }
  s.held += Math.max(0, dt)
  if (s.held >= TUNING.music.areaHold) { s.shown = target; s.pending = null; s.held = 0 }
  return s.shown
}
