// Quality ladder (Q294): the levers the performance monitor (src/sim/perf.ts) pulls, in order of cost against visibility. Pure (no engine, no DOM).
// Level 0 imposes NO cap (Infinity / true / 1 / keep-all): TUNING stays authoritative, so a value raised in the T panel above its default still takes effect and
// shadowRange etc. stay live. Every further level applies one more step ON TOP of the previous ones (cumulative); a step sets an ABSOLUTE target. The render layer reads CAPS
// (a mutable object like TUNING: main.ts copies capsFor(level) into it) and takes the smaller of its own TUNING value and the cap (effectiveCaps below is the same min, pure).
import { TUNING } from './tuning.ts'

export type QualityMode = 'auto' | 'high' | 'medium' | 'low'

export interface QualityCaps {
  /** Largest canvas pixel ratio (setCanvasPixelRatio(Math.min(base, dprMax))); Infinity = no cap. Every other numeric cap below is likewise Infinity at level 0. */
  dprMax: number
  /** Ambient occlusion on (false also stops its depth pass). */
  ao: boolean
  /** Real torch flames: most alive and particles per second at full light (min with TUNING.torch.max / rate). */
  torchMax: number
  torchRate: number
  /** Sun shadows: map size in pixels, square range in metres (min with TUNING.render.shadowRange), and whether they are drawn at all. */
  shadowMapSize: number
  shadowRange: number
  shadows: boolean
  /** Skinned characters drawn at once and how far away (min with TUNING.characters.maxAlive / range). */
  charMax: number
  charRange: number
  /** Animated animals drawn at once and how far away (Q261, min with TUNING.animals.maxAlive / range). */
  animalMax: number
  animalRange: number
  /** Multiplier on the ship dust and debris rates and live caps (TUNING.fx.dustRate, dustMax, debrisRate, debrisMax). */
  particleScale: number
  /** Props tiles are built within this many metres (min with TUNING.props.loadRange). */
  propLoadRange: number
  /** Traffic is drawn and simulated at full rate within this many metres (min with TUNING.traffic.viewRange). */
  trafficViewRange: number
  /** Terrain chunk radius loaded (main.ts VIEW, 3 = 7x7). NOT lowered by the ladder (changes what the player sees too much); kept so a later step can. */
  chunkView: number
  /** Forest interior thinning: keep every k-th interior tree (setForestInteriorKeep(k); 1 = all, 2 = half). Integer >= 1, so "keep 1 -> 0.5" is k 1 -> 2. */
  forestInteriorKeep: number
  /** The lighthouse's one real light (Q268, src/render/lighthouses.ts) and the ridden train's headlamp pool (Q641, src/render/trains.ts) are on; ladder step 3 switches both off (the beam and the glows stay). */
  lighthouseLight: boolean
}

/** main.ts VIEW today (terrain chunk radius). */
export const CHUNK_VIEW_TODAY = 3

export interface LadderStep { name: string; apply: (c: QualityCaps) => void }

/** Step n (1-based) is LADDER[n - 1]; the name is what a toast / the report shows ("Quality lowered: AO off"). Each takes the smaller of the current cap and its own target, so a value already tuned lower is never raised. */
export const LADDER: readonly LadderStep[] = [
  { name: 'pixel ratio cap 2', apply: (c) => { c.dprMax = Math.min(c.dprMax, 2) } },
  { name: 'AO off', apply: (c) => { c.ao = false } },
  { name: 'torches 8 / 20 per s, lighthouse / train lamps off', apply: (c) => { c.torchMax = Math.min(c.torchMax, 8); c.torchRate = Math.min(c.torchRate, 20); c.lighthouseLight = false } },
  { name: 'shadows 2048 / 220 m', apply: (c) => { c.shadowMapSize = Math.min(c.shadowMapSize, 2048); c.shadowRange = Math.min(c.shadowRange, 220) } },
  { name: 'characters and animals 12 / 100 m', apply: (c) => { c.charMax = Math.min(c.charMax, 12); c.charRange = Math.min(c.charRange, 100); c.animalMax = Math.min(c.animalMax, 8); c.animalRange = Math.min(c.animalRange, 100) } },
  { name: 'half the particles', apply: (c) => { c.particleScale = Math.min(c.particleScale, 0.5) } },
  { name: 'pixel ratio cap 1.5', apply: (c) => { c.dprMax = Math.min(c.dprMax, 1.5) } },
  { name: 'thinner forests', apply: (c) => { c.forestInteriorKeep = Math.max(c.forestInteriorKeep, 2) } },
  { name: 'props 300 m, traffic 450 m', apply: (c) => { c.propLoadRange = Math.min(c.propLoadRange, 300); c.trafficViewRange = Math.min(c.trafficViewRange, 450) } },
  { name: 'pixel ratio 1, shadows 1024', apply: (c) => { c.dprMax = Math.min(c.dprMax, 1); c.shadowMapSize = Math.min(c.shadowMapSize, 1024) } },
  { name: 'shadows off', apply: (c) => { c.shadows = false } },
]

/** The level a fixed mode sits at (auto moves between 0 and LADDER.length). 'medium' = through the characters step. */
export const PRESET_LEVEL: Record<Exclude<QualityMode, 'auto'>, number> = { high: 0, medium: 5, low: LADDER.length }

/** The caps at a level (clamped to 0..LADDER.length); level 0 caps nothing (the game then behaves exactly as TUNING says, live). */
export function capsFor(level: number): QualityCaps {
  const c: QualityCaps = {
    dprMax: Infinity, ao: true,
    torchMax: Infinity, torchRate: Infinity,
    shadowMapSize: Infinity, shadowRange: Infinity, shadows: true,
    charMax: Infinity, charRange: Infinity, animalMax: Infinity, animalRange: Infinity,
    particleScale: 1,
    propLoadRange: Infinity, trafficViewRange: Infinity,
    chunkView: CHUNK_VIEW_TODAY, forestInteriorKeep: 1, lighthouseLight: true,
  }
  const n = Math.max(0, Math.min(LADDER.length, Math.floor(level) || 0))
  for (let i = 0; i < n; i++) LADDER[i]!.apply(c)
  return c
}

/** The live caps the render layer reads; main.ts does Object.assign(CAPS, capsFor(level)). Starts at level 0. */
export const CAPS: QualityCaps = capsFor(0)

/** The canvas pixel ratio to set: `base` (what the game draws at with no cap: the engine default 1, or the device ratio under ?dpr=device) limited by the cap. Level 0 (no cap) keeps `base`. */
export function pixelRatioFor(base: number, dprMax: number): number {
  return Math.max(0.5, Math.min(base, dprMax))
}

/** What the player actually gets under `c`: each cap combined with the TUNING value it limits (the render layer's own Math.min) and the pixel ratio under `base`. */
export interface EffectiveCaps { pixelRatio: number; ao: boolean; torchMax: number; torchRate: number; shadowMapSize: number; shadowRange: number; shadows: boolean; charMax: number; charRange: number; animalMax: number; animalRange: number; particleScale: number; propLoadRange: number; trafficViewRange: number; forestInteriorKeep: number; lighthouseLight: boolean }
export function effectiveCaps(c: QualityCaps, base: number): EffectiveCaps {
  return {
    pixelRatio: pixelRatioFor(base, c.dprMax), ao: c.ao,
    torchMax: Math.min(TUNING.torch.max, c.torchMax), torchRate: Math.min(TUNING.torch.rate, c.torchRate),
    shadowMapSize: Math.min(TUNING.render.shadowMapSize, c.shadowMapSize), shadowRange: Math.min(TUNING.render.shadowRange, c.shadowRange), shadows: c.shadows,
    charMax: Math.min(TUNING.characters.maxAlive, c.charMax), charRange: Math.min(TUNING.characters.range, c.charRange), animalMax: Math.min(TUNING.animals.maxAlive, c.animalMax), animalRange: Math.min(TUNING.animals.range, c.animalRange), particleScale: c.particleScale,
    propLoadRange: Math.min(TUNING.props.loadRange, c.propLoadRange), trafficViewRange: Math.min(TUNING.traffic.viewRange, c.trafficViewRange), forestInteriorKeep: c.forestInteriorKeep, lighthouseLight: c.lighthouseLight,
  }
}
/** True when `a` and `b` give the player something different (a ladder step that lowers only the pixel ratio while the base ratio is already 1 changes nothing: no toast, no HUD label). */
export const capsDiffer = (a: QualityCaps, b: QualityCaps, base: number): boolean => {
  const x = effectiveCaps(a, base), y = effectiveCaps(b, base)
  return (Object.keys(x) as (keyof EffectiveCaps)[]).some((k) => x[k] !== y[k])
}
/** True when some effective cap at `level` is lower than at level 0 (what the HUD label is for). */
export const levelReduces = (level: number, base: number): boolean => capsDiffer(capsFor(0), capsFor(level), base)

/** The toast text for a quality change ('Quality lowered: AO off', 'Quality raised'); null for events that change nothing visible. */
export function qualityToast(ev: { kind: 'down' | 'up' | 'revert'; reason: string }): string {
  return ev.kind === 'up' ? 'Quality raised' : `Quality lowered: ${ev.reason}`
}

export const QUALITY_MODES: readonly QualityMode[] = ['auto', 'high', 'medium', 'low']
export const DEFAULT_QUALITY_MODE: QualityMode = 'auto'
/** Anything that is not one of the four modes gives 'auto' (an old save has none). */
export const parseQualityMode = (v: unknown): QualityMode => (v === 'high' || v === 'medium' || v === 'low' || v === 'auto' ? v : DEFAULT_QUALITY_MODE)
/** The next / previous mode in the order auto, high, medium, low (wraps); `step` 0 gives the mode itself. */
export function stepQualityMode(m: QualityMode, step: number): QualityMode {
  const i = QUALITY_MODES.indexOf(m)
  return QUALITY_MODES[((i + Math.sign(step) + QUALITY_MODES.length) % QUALITY_MODES.length)]!
}
/** The word for a level in the menu and HUD: 0 = high (nothing lowered), 1..PRESET_LEVEL.medium = medium, above = low. */
export const levelBand = (level: number): 'high' | 'medium' | 'low' => (level <= 0 ? 'high' : level <= PRESET_LEVEL.medium ? 'medium' : 'low')
const cap1 = (w: string): string => w[0]!.toUpperCase() + w.slice(1)
/** The pause menu's value text: 'High', 'Medium', 'Low', or 'Auto (medium)' (auto shows the band its current level is in). */
export const qualityLabel = (mode: QualityMode, level: number): string => (mode === 'auto' ? `Auto (${levelBand(level)})` : cap1(mode))
/** The HUD label under the clock: only in auto mode with something EFFECTIVELY lowered (`reduced`: levelReduces(level, base)), else null. Lower case: 'Quality: auto (medium)'. */
export const qualityHud = (mode: QualityMode, level: number, reduced = level > 0): string | null => (mode === 'auto' && level > 0 && reduced ? `Quality: auto (${levelBand(level)})` : null)

/** The performance test burn steps (ms a frame; debug mode D-pad up / U cycles them): 0 -> 8 -> 16 -> 32 -> 0. Any other value (a ?burn=N) goes to 0. */
export const BURN_STEPS: readonly number[] = [0, 8, 16, 32]
export const nextBurn = (ms: number): number => BURN_STEPS[(BURN_STEPS.indexOf(ms) + 1) % BURN_STEPS.length]!

/** What the Quality setting does to the monitor's level (pure; main.ts applies it): `autoLevel` = the level auto resumes at. Leaving auto remembers its level; a fixed mode sits at its preset; auto resumes the remembered one. */
export function modeSwitch(prev: { mode: QualityMode; level: number }, autoLevel: number, next: QualityMode): { autoLevel: number; level: number } {
  const resume = prev.mode === 'auto' ? prev.level : autoLevel
  return { autoLevel: resume, level: next === 'auto' ? resume : PRESET_LEVEL[next] }
}
/** The Quality value that is written to the save: the player's own stored choice. A URL ?quality= override changes the live setting without going through here, so `saved` stays until the player picks a mode (live setting changes from `prev` to `next`). */
export const savedQuality = (prev: QualityMode, next: QualityMode, saved: QualityMode): QualityMode => (next !== prev ? next : saved)
