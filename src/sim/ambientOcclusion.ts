// Ambient occlusion setting (Q232, Pavel 2026-11-13): auto = on except while the touch widgets are the active device (a phone pays for the extra depth pass and the 16-tap shader), on, off.
// Pure: no engine, no DOM; the shader and its switch are src/render/postFx.ts.
export type AoMode = 'auto' | 'on' | 'off'
export const AO_MODES: readonly AoMode[] = ['auto', 'on', 'off']
export const DEFAULT_AO_MODE: AoMode = 'off' // (Pavel 2026-11-14: off by default; 'auto' and 'on' stay in the menu, a saved choice is kept)
/** `dir` steps (+1 / -1) through the modes, wrapping (the pause menu's left / right). */
export const stepAoMode = (m: AoMode, dir: number): AoMode => AO_MODES[(AO_MODES.indexOf(m) + (dir < 0 ? -1 : 1) + AO_MODES.length) % AO_MODES.length]!
/** Saved data may hold anything: only the three known words count, else the default ('off'). */
export const parseAoMode = (v: unknown): AoMode => (AO_MODES as readonly unknown[]).includes(v) ? (v as AoMode) : DEFAULT_AO_MODE
/** Is the effect running, with `touch` = the touch widgets are the active device. */
export const aoActive = (m: AoMode, touch: boolean): boolean => m === 'on' || (m === 'auto' && !touch)
