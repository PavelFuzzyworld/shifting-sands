// Player settings (M2 slice 6, the pause menu): rumble on / off and strength, inverted vertical look, the controls panel shown or hidden, the ship's lanterns (auto / on / off).
// Saved in localStorage as one JSON entry; every storage call is wrapped like src/mapStore.ts (private windows, blocked storage and
// full quotas just mean the defaults are used and nothing is saved). encode / decode are pure and tested (test/settings.test.ts).
import { DEFAULT_MINIMAP_MODE, parseMinimapMode, type MinimapMode } from './sim/minimapView.ts'
import { DEFAULT_AO_MODE, parseAoMode, type AoMode } from './sim/ambientOcclusion.ts'
import { DEFAULT_QUALITY_MODE, parseQualityMode, type QualityMode } from './sim/quality.ts'
import { DEFAULT_LANTERN_MODE, parseLanternMode, type LanternMode } from './sim/shipLanterns.ts'

export interface Settings {
  /** Sailing rumble on (false = muted). */
  rumbleOn: boolean
  /** Rumble strength in percent, 0..100 in steps of 10; scales the master haptics gain. */
  rumbleStrength: number
  /** Vertical look inverted (TUNING.camera.invertY). */
  invertY: boolean
  /** The controls panel is shown while sailing (it always shows while paused). */
  showControls: boolean
  /** The ship's lanterns: auto (lit at night), on, off. Added later than the rest: old saved data has none and gets 'auto'. */
  shipLanterns: LanternMode
  /** Touch: steer by tilting the phone (Q251 stage 2); off by default. */
  tiltSteering: boolean
  /** The minimap (Q212): off, or its range near / mid / far (150 / 300 / 600 m). Old saved data has none and gets 'mid'. */
  minimap: MinimapMode
  /** The minimap keeps north up instead of turning with the ship's heading. */
  minimapNorthUp: boolean
  /** Ambient occlusion (Q232): auto (on unless touch is the active device), on, off. Old saved data has none and gets 'auto'. */
  ambientOcclusion: AoMode
  /** Quality (Q294): auto (the performance monitor lowers and raises it) or fixed high / medium / low. Old saved data has none and gets 'auto'. */
  quality: QualityMode
}

export const SETTINGS_KEY = 'shift.settings.v1'
export const STRENGTH_STEP = 10
export const DEFAULT_SETTINGS: Readonly<Settings> = { rumbleOn: true, rumbleStrength: 100, invertY: true, showControls: true, shipLanterns: DEFAULT_LANTERN_MODE, tiltSteering: false, minimap: DEFAULT_MINIMAP_MODE, minimapNorthUp: false, ambientOcclusion: DEFAULT_AO_MODE, quality: DEFAULT_QUALITY_MODE }

/** Rounds to a step of 10 and clamps to 0..100; NaN or a non-number gives the default. */
export function clampStrength(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_SETTINGS.rumbleStrength
  return Math.max(0, Math.min(100, Math.round(v / STRENGTH_STEP) * STRENGTH_STEP))
}

export const encodeSettings = (s: Settings): string => JSON.stringify(s)

/** Parses saved settings; anything missing or of the wrong type falls back to its default; garbage or null gives all defaults. */
export function decodeSettings(raw: string | null | undefined): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS }
  if (!raw) return out
  let o: unknown
  try { o = JSON.parse(raw) } catch { return out }
  if (typeof o !== 'object' || o === null) return out
  const r = o as Record<string, unknown>
  if (typeof r.rumbleOn === 'boolean') out.rumbleOn = r.rumbleOn
  if ('rumbleStrength' in r) out.rumbleStrength = clampStrength(r.rumbleStrength)
  if (typeof r.invertY === 'boolean') out.invertY = r.invertY
  if (typeof r.showControls === 'boolean') out.showControls = r.showControls
  if (typeof r.tiltSteering === 'boolean') out.tiltSteering = r.tiltSteering
  if (typeof r.minimapNorthUp === 'boolean') out.minimapNorthUp = r.minimapNorthUp
  if ('minimap' in r) out.minimap = parseMinimapMode(r.minimap)
  if ('ambientOcclusion' in r) out.ambientOcclusion = parseAoMode(r.ambientOcclusion)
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
