// Player settings (M2 slice 6, the pause menu): rumble strength (0 % = off; there is no separate on / off switch since 2026-11-14), inverted vertical look, the controls panel shown or hidden, the ship's lanterns (auto / on / off), sound on / off and volume, music on / off and volume.
// Saved in localStorage as one JSON entry; every storage call is wrapped like src/mapStore.ts (private windows, blocked storage and
// full quotas just mean the defaults are used and nothing is saved). encode / decode are pure and tested (test/settings.test.ts).
import { DEFAULT_LEGEND_SETTING, parseLegendSetting, type LegendSetting } from './sim/mapLegend.ts'
import { DEFAULT_MINIMAP_MODE, parseMinimapMode, type MinimapMode } from './sim/minimapView.ts'
import { DEFAULT_AO_MODE, parseAoMode, type AoMode } from './sim/ambientOcclusion.ts'
import { DEFAULT_MUSIC_ENGINE, parseMusicEngine, type MusicEngineMode } from './sim/musicEngine.ts'
import { DEFAULT_AREA_INSTRUMENTS, parseAreaInstruments, parseInstrumentChoice, type AreaKind, type InstrumentChoice, type MusicArea } from './sim/musicArea.ts'
import { DEFAULT_QUALITY_MODE, parseQualityMode, type QualityMode } from './sim/quality.ts'
import { PERF_STORAGE_KEY } from './sim/perfSave.ts'
import { AMMOS, type Ammo } from './sim/weapons.ts'
import { DEFAULT_LANTERN_MODE, parseLanternMode, type LanternMode } from './sim/shipLanterns.ts'

export interface Settings {
  /** Rumble strength in percent, 0..100 in steps of 10; scales the master haptics gain; 0 = off (the only way to stop it: the pause menu's Rumble row). An old save's `rumbleOn: false` decodes to 0. */
  rumbleStrength: number
  /** Vertical look inverted (TUNING.camera.invertY). */
  invertY: boolean
  /** Touch: the "?" help labels over the play screen are on. Off by default (2026-11-21: the phone view was cluttered); replaces the old `showControls` (an old save's value is ignored, so everyone starts clean once). */
  touchHelp: boolean
  /** The ship's lanterns: auto (lit at night), on, off. Added later than the rest: old saved data has none and gets 'auto'. */
  shipLanterns: LanternMode
  /** Touch: steer by tilting the phone (Q251 stage 2); off by default. */
  tiltSteering: boolean
  /** The minimap (Q212): off, or its range near / mid / far (150 / 300 / 600 m). Old saved data has none and gets 'mid'. */
  minimap: MinimapMode
  /** The minimap keeps north up instead of turning with the ship's heading. */
  minimapNorthUp: boolean
  /** Q717 (Pavel 2026-11-27): the compass strip along the top of the screen (on by default; the Display tab turns it off). */
  compass: boolean
  /** Ambient occlusion (Q232): auto (on unless touch is the active device), on, off. Old saved data has none and gets 'auto'. */
  ambientOcclusion: AoMode
  /** Quality (Q294): auto (the performance monitor lowers and raises it) or fixed high / medium / low. Old saved data has none and gets 'auto'. */
  quality: QualityMode
  /** Q561 (Pavel 2026-11-21): ALL SOUND on / off, the pause menu's All sound check box: off silences everything (the world, the menu clicks and the music); the rows below keep their values. Old saved data has none and gets on. */
  allSound: boolean
  /** Sound on (Q195); the volume below is kept while it is off. Old saved data has none and gets on. */
  soundOn: boolean
  /** Sound volume in percent, 0..100 in steps of 10 (default 30 since Q689, Pavel 2026-11-24; was 60; the master gain follows (v / 100)^2). */
  soundVolume: number
  /** Music on (Q333, Q350: the soundtrack, a playlist of pieces, src/content/about.ts TRACKS); independent of Sound, and it keeps playing while paused or on the map. Old saved data has none and gets on. */
  musicOn: boolean
  /** Music volume in percent, 0..100 in steps of 10 (default 70 since Q689, Pavel 2026-11-24; was 50; the music gain follows (v / 100)^2). */
  musicVolume: number
  /** Q349 S2 (Pavel, 2026-11-27): how the music is made: 'auto' (live synth on a desktop, recordings on phones and tablets), 'live' or 'recorded' (src/audio/mix.ts chooseMusicEngine). Old saved data has none and gets 'auto'. */
  musicEngine: MusicEngineMode
  /** Q735 (Pavel, 2026-11-27): the music's instrument: 'regions' (the default: each area its own, `musicRegions`) or one instrument for the whole game. Old saved data has none and gets 'regions'. */
  musicInstrument: InstrumentChoice
  /** Q735: each area's instrument while `musicInstrument` is 'regions' (default: Pavel's Q350 map, dunes harp, flats piano, badlands choir, green flute, forest oboe). */
  musicRegions: Record<AreaKind, MusicArea>
  /** The pieces switched OFF in the Music tab's list (the Sound tab's before Q735) (file stems, src/content/about.ts TRACKS; Pavel, 2026-11-18). The OFF set is stored so a piece added later plays by default. Unknown stems are kept (harmless; a removed piece comes back switched off if it returns). Old saved data has none: every piece on. */
  musicOff: string[]
  /** The map screen's legend (Q299): hidden, the marks page or the ground colours page. 'auto' (no choice yet, the default, also for old saved data and junk) shows nothing on a touch device and the marks page elsewhere (src/sim/mapLegend.ts resolveLegend). */
  mapLegend: LegendSetting
  /** The cannons' ammunition chosen last in the targeting panel (Pavel 2026-11-20): the panel opens with it, also after a reload. Anything not in AMMOS (old data, junk) gives 'round'. */
  cannonAmmo: Ammo
}

export const SETTINGS_KEY = 'shift.settings.v1'
export const STRENGTH_STEP = 10
export const DEFAULT_SETTINGS: Readonly<Settings> = { rumbleStrength: 100, invertY: true, touchHelp: false, shipLanterns: DEFAULT_LANTERN_MODE, tiltSteering: false, minimap: DEFAULT_MINIMAP_MODE, minimapNorthUp: false, compass: true, ambientOcclusion: DEFAULT_AO_MODE, quality: DEFAULT_QUALITY_MODE, allSound: true, soundOn: true, soundVolume: 30, musicOn: true, musicVolume: 70, musicEngine: DEFAULT_MUSIC_ENGINE, musicInstrument: 'regions', musicRegions: DEFAULT_AREA_INSTRUMENTS, musicOff: [], mapLegend: DEFAULT_LEGEND_SETTING, cannonAmmo: 'round' }

/** Rounds to a step of 10 and clamps to 0..100; NaN or a non-number gives the default. */
export function clampStrength(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_SETTINGS.rumbleStrength
  return Math.max(0, Math.min(100, Math.round(v / STRENGTH_STEP) * STRENGTH_STEP))
}

/** Sound volume: rounds to a step of 10 and clamps to 0..100; a non-number gives the default (30). */
export function clampVolume(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_SETTINGS.soundVolume
  return Math.max(0, Math.min(100, Math.round(v / STRENGTH_STEP) * STRENGTH_STEP))
}

/** Music volume: as clampVolume, but a non-number gives the music default (70). */
export function clampMusicVolume(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_SETTINGS.musicVolume
  return clampVolume(v)
}

/** A saved ammunition: one of AMMOS, else 'round'. */
export const parseAmmo = (v: unknown): Ammo => (AMMOS as readonly unknown[]).includes(v) ? (v as Ammo) : 'round'

/** `aoV2` marks settings saved after ambient occlusion became off by default (2026-11-14): an older save's stored AO value was never a choice (the whole object is written), so it is reset once to the new default. */
export const encodeSettings = (s: Settings): string => JSON.stringify({ ...s, aoV2: true })

/** Parses saved settings; anything missing or of the wrong type falls back to its default; garbage or null gives all defaults. */
export function decodeSettings(raw: string | null | undefined): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS }
  if (!raw) return out
  let o: unknown
  try { o = JSON.parse(raw) } catch { return out }
  if (typeof o !== 'object' || o === null) return out
  const r = o as Record<string, unknown>
  if ('rumbleStrength' in r) out.rumbleStrength = clampStrength(r.rumbleStrength)
  if (r.rumbleOn === false) out.rumbleStrength = 0 // the old on / off switch was off: the strength row now says so
  if (typeof r.invertY === 'boolean') out.invertY = r.invertY
  if (typeof r.touchHelp === 'boolean') out.touchHelp = r.touchHelp // (the old `showControls` is ignored on purpose)
  if (typeof r.tiltSteering === 'boolean') out.tiltSteering = r.tiltSteering
  if (typeof r.minimapNorthUp === 'boolean') out.minimapNorthUp = r.minimapNorthUp
  if (typeof r.compass === 'boolean') out.compass = r.compass
  if (typeof r.allSound === 'boolean') out.allSound = r.allSound
  if (typeof r.soundOn === 'boolean') out.soundOn = r.soundOn
  if ('soundVolume' in r) out.soundVolume = clampVolume(r.soundVolume)
  if (typeof r.musicOn === 'boolean') out.musicOn = r.musicOn
  if ('musicVolume' in r) out.musicVolume = clampMusicVolume(r.musicVolume)
  if ('musicEngine' in r) out.musicEngine = parseMusicEngine(r.musicEngine)
  if ('musicInstrument' in r) out.musicInstrument = parseInstrumentChoice(r.musicInstrument)
  if ('musicRegions' in r) out.musicRegions = parseAreaInstruments(r.musicRegions)
  if (Array.isArray(r.musicOff)) out.musicOff = [...new Set(r.musicOff.filter((x): x is string => typeof x === 'string' && x !== ''))]
  if ('minimap' in r) out.minimap = parseMinimapMode(r.minimap)
  if ('ambientOcclusion' in r && r.aoV2 === true) out.ambientOcclusion = parseAoMode(r.ambientOcclusion) // (a save without the aoV2 mark keeps the new default 'off')
  if ('mapLegend' in r) out.mapLegend = parseLegendSetting(r.mapLegend)
  if ('cannonAmmo' in r) out.cannonAmmo = parseAmmo(r.cannonAmmo)
  if ('quality' in r) out.quality = parseQualityMode(r.quality)
  if ('shipLanterns' in r) out.shipLanterns = parseLanternMode(r.shipLanterns)
  return out
}

export function loadSettings(): Settings {
  try {
    return decodeSettings(localStorage.getItem(SETTINGS_KEY))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(s: Settings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, encodeSettings(s))
    return true
  } catch {
    return false
  }
}

/** Fresh defaults: a copy that shares nothing with DEFAULT_SETTINGS (the Music regions and the OFF list are objects the game may edit). */
export const defaultSettings = (): Settings => ({ ...DEFAULT_SETTINGS, musicRegions: { ...DEFAULT_SETTINGS.musicRegions }, musicOff: [...DEFAULT_SETTINGS.musicOff] })

/** Q759 (Pavel 2026-11-28: "remove all existing settings from storage and replace them with current game defaults"): removes the saved settings and the performance monitor's remembered quality (the other things the Settings screens keep; the music's reload-resume point is the audio engine's, `forgetResume`), and returns the defaults to put in their place. The saved game, map, photos, storms and battle saves are NOT touched. Every storage call is wrapped; blocked storage just means nothing was there to remove. */
export function resetSettings(storage?: Pick<Storage, 'removeItem'>): Settings {
  for (const key of [SETTINGS_KEY, PERF_STORAGE_KEY]) {
    try { (storage ?? localStorage).removeItem(key) } catch { /* blocked storage: nothing to remove */ }
  }
  return defaultSettings()
}
