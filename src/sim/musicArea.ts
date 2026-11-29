// Q350 regional music (Pavel, 2026-11-27): the music follows the AREA KIND under the ship. The SAME piece keeps playing; the area changes the INSTRUMENT, crossfading at the same spot of the piece.
// dunes = harp, flats = piano (the game's own CC0 piano), badlands = choir, green = flute, forest = oboe. The area kinds are computed from the world as it is (the biome weights, src/sim/biomes.ts, and the
// forest floor, src/sim/forests.ts); when real regions arrive (Q571) only `areaKindAt` changes. Pure: the audio side (src/audio/engine.ts, src/audio/liveMusic.ts) only plays the instrument it is told.
import { BIOMES, biomeWeightsAt, type Biome } from './biomes.ts'
import { forestWeight } from './forests.ts'
import { TUNING } from './tuning.ts'

/** The instruments (their ids are also the file suffixes of the recorded versions: <stem>.harp.ogg ...; the piano is the plain <stem>.ogg / .m4a).
 *  Q778 (Pavel, 2026-11-28: "can you please also add a few more instruments to the game? i'd like to start experimenting with different combinations"): 19 more, LIVE synth only for now (GM programs in src/audio/liveMusic.ts AREA_PROGRAM);
 *  the recorded versions come later for the ones he keeps (`RECORDED_INSTRUMENTS`). */
export const MUSIC_AREAS = ['harp', 'piano', 'choir', 'flute', 'oboe', 'strings', 'violin', 'cello', 'pizzicato', 'guitar', 'sitar', 'panflute', 'ocarina', 'kalimba', 'accordion', 'clarinet', 'bassoon', 'horn', 'recorder', 'celesta', 'musicbox', 'vibraphone', 'marimba', 'harpsichord'] as const
export type MusicArea = (typeof MUSIC_AREAS)[number]
/** Q735 (Pavel, 2026-11-27: "in the music menu, allow choosing different instruments for different regions, or a single instrument for the entire game"): the AREA KINDS the music follows, each with its instrument
 *  (Pavel's Q350 choice as the default; the player can change each in the Sound tab, or pick one instrument for the whole game). */
export const AREA_KINDS = ['dunes', 'flats', 'badlands', 'green', 'forest'] as const
export type AreaKind = (typeof AREA_KINDS)[number]
export const DEFAULT_AREA_INSTRUMENTS: Readonly<Record<AreaKind, MusicArea>> = { dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute', forest: 'oboe' }
/** No world (the title screen, clean sand, a scene without terrain): the dunes of home. */
export const AREA_HOME: AreaKind = 'dunes'
export const MUSIC_HOME: MusicArea = DEFAULT_AREA_INSTRUMENTS[AREA_HOME]
/** The Instrument setting: 'regions' = each area its own instrument (`musicRegions`), else one instrument everywhere. The order the picker steps through. */
export type InstrumentChoice = 'regions' | MusicArea
/** The instruments in the order a region's picker steps through (Q778: the original five, then strings, desert / folk, winds and brass, bells and keys). */
export const INSTRUMENT_ORDER: readonly MusicArea[] = ['piano', 'harp', 'choir', 'flute', 'oboe', 'strings', 'violin', 'cello', 'pizzicato', 'guitar', 'sitar', 'panflute', 'ocarina', 'kalimba', 'accordion', 'clarinet', 'bassoon', 'horn', 'recorder', 'celesta', 'musicbox', 'vibraphone', 'marimba', 'harpsichord']
export const INSTRUMENT_CHOICES: readonly InstrumentChoice[] = ['regions', ...INSTRUMENT_ORDER]
/** Q778: the instruments that have RECORDED versions (public/assets/music/<stem>.<instrument>.ogg; the piano is the plain file). Every other instrument is live-synth only: the recorded engine (phones, tablets, Music engine = Recorded) plays the piano recording
 *  for it (never a 404, never silence) and "Now playing" names the piano. Add an id here when its recordings are rendered (tools/music/render-area.sh). */
export const RECORDED_INSTRUMENTS: ReadonlySet<MusicArea> = new Set<MusicArea>(['piano', 'harp', 'choir', 'flute', 'oboe'])
const wrapStep = <T>(list: readonly T[], v: T, dir: number): T => list[(list.indexOf(v) + (dir < 0 ? -1 : 1) + list.length) % list.length]!
/** `dir` steps (+1 / -1, wrapping) through the Instrument choices / one region's instruments (the pause menu's left / right). */
export const stepInstrumentChoice = (c: InstrumentChoice, dir: number): InstrumentChoice => wrapStep(INSTRUMENT_CHOICES, c, dir)
export const stepInstrument = (a: MusicArea, dir: number): MusicArea => wrapStep(INSTRUMENT_ORDER, a, dir)
/** Saved data may hold anything: a known choice, else 'regions'. */
export const parseInstrumentChoice = (v: unknown): InstrumentChoice => ((INSTRUMENT_CHOICES as readonly unknown[]).includes(v) ? (v as InstrumentChoice) : 'regions')
/** Saved data may hold anything: each known area with a known instrument is kept, the rest get the default. */
export function parseAreaInstruments(v: unknown): Record<AreaKind, MusicArea> {
  const out = { ...DEFAULT_AREA_INSTRUMENTS }
  if (typeof v !== 'object' || v === null) return out
  const r = v as Record<string, unknown>
  for (const k of AREA_KINDS) if ((MUSIC_AREAS as readonly unknown[]).includes(r[k])) out[k] = r[k] as MusicArea
  return out
}
/** The instrument that plays in area `kind` with the player's choice. */
export const instrumentFor = (kind: AreaKind, choice: InstrumentChoice, regions: Readonly<Record<AreaKind, MusicArea>>): MusicArea => (choice === 'regions' ? regions[kind] : choice)

/** The instrument of each biome (by default). */
export const BIOME_INSTRUMENT: Readonly<Record<Biome, MusicArea>> = { dunes: 'harp', flats: 'piano', badlands: 'choir', green: 'flute' }
/** The forest floor (src/sim/forests.ts forestWeight, 0..1) at which the forest takes over from the biome. */
export const FOREST_OBOE = 0.5

const weights: number[] = [0, 0, 0, 0]
/** The area kind of the ground at (x, z): forest inside a forest (forest weight >= FOREST_OBOE), else the biome with the largest blend weight (a tie goes to the first of BIOMES). Deterministic. */
export function areaKindAt(seed: number, x: number, z: number): AreaKind {
  if (forestWeight(seed, x, z) >= FOREST_OBOE) return 'forest'
  biomeWeightsAt(seed, x, z, weights)
  let best = 0
  for (let i = 1; i < BIOMES.length; i++) if (weights[i]! > weights[best]!) best = i
  return BIOMES[best]!
}
/** The DEFAULT instrument for the ground at (x, z) (Pavel's Q350 map; the game plays `instrumentFor(areaKindAt(...), ...)`). */
export const areaInstrument = (seed: number, x: number, z: number): MusicArea => DEFAULT_AREA_INSTRUMENTS[areaKindAt(seed, x, z)]

/** The hysteresis between the area under the ship and the instrument that plays: `shown` plays now, `pending` is a different target that has held for `held` seconds so far. */
export interface MusicAreaState<T extends string = AreaKind> { shown: T; pending: T | null; held: number }
export function newMusicAreaState(): MusicAreaState
export function newMusicAreaState<T extends string>(shown: T): MusicAreaState<T>
export function newMusicAreaState(shown: string = AREA_HOME): MusicAreaState<string> { return { shown, pending: null, held: 0 } }

/** Sets the instrument that plays NOW (no hold): a world that has just loaded starts in the instrument of the ground the ship stands on, not in the harp of home for 6 s and then a crossfade. */
export function seedMusicArea<T extends string>(s: MusicAreaState<T>, shown: T): void { s.shown = shown; s.pending = null; s.held = 0 }

/** Advances the state by `dt` seconds with the area `target` under the ship now and returns the instrument to play. A new target must hold for TUNING.music.areaHold seconds without a break (going back to the shown one, or to a third area, restarts the count) before the instrument changes. */
export function stepMusicArea<T extends string>(s: MusicAreaState<T>, target: T, dt: number): T {
  if (target === s.shown) { s.pending = null; s.held = 0; return s.shown }
  if (s.pending !== target) { s.pending = target; s.held = 0 }
  s.held += Math.max(0, dt)
  if (s.held >= TUNING.music.areaHold) { s.shown = target; s.pending = null; s.held = 0 }
  return s.shown
}
