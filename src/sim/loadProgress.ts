// Q372: the loading screen's progress. The engine's own bar counts loads (each image one, the whole gameInit one), so it jumped to ~95 %
// when the small images were in and sat there through gameInit, the long part. Here startup is a list of named steps, each with a weight
// (its rough share of the load time, measured), and a step can report its own part done (the models count one by one).

export interface LoadStep { readonly id: string; readonly weight: number }

/** The startup steps in order. Weights are rough shares of the load time (measured in headless Chrome, 2026-11-17); they only shape the bar. */
export const LOAD_STEPS: readonly LoadStep[] = [
  { id: 'images', weight: 1.5 },
  { id: 'ship', weight: 0.5 },
  { id: 'models', weight: 7 },
  { id: 'world', weight: 0.3 },
  { id: 'logos', weight: 0.4 },
  { id: 'terrain', weight: 1 },
  { id: 'settle', weight: 1.5 },
]

export interface LoadState { step: number; part: number }

export const newLoadState = (): LoadState => ({ step: 0, part: 0 })

/** Moves to step `id` (later steps only: a step never goes back), its part reset to 0. Unknown ids are ignored. */
export function enterStep(s: LoadState, id: string): void {
  const i = LOAD_STEPS.findIndex((x) => x.id === id)
  if (i > s.step) { s.step = i; s.part = 0 }
}

/** Sets the part of the current step done (0..1, never backwards). */
export function stepPart(s: LoadState, part: number): void { s.part = Math.max(s.part, Math.min(1, Math.max(0, part))) }

/** The whole load done, 0..1: the finished steps' weights plus the current step's part. */
export function loadFraction(s: LoadState): number {
  const total = LOAD_STEPS.reduce((a, x) => a + x.weight, 0)
  let done = 0
  for (let i = 0; i < Math.min(s.step, LOAD_STEPS.length); i++) done += LOAD_STEPS[i]!.weight
  const cur = LOAD_STEPS[s.step]
  if (cur) done += cur.weight * s.part
  return Math.min(1, done / total)
}

/** The current step's id ('' past the end). Its words are in src/content/menu.ts LOADING_TEXT. */
export const stepId = (s: LoadState): string => LOAD_STEPS[s.step]?.id ?? ''

/** What the bar shows: it eases towards the real fraction (never jumps, never goes back), and inside a long step it creeps on slowly
 *  towards the step's end (at most 90 % of the way) so it never looks stuck; `dt` seconds since the last frame, `inStep` seconds in this step. */
export function shownFraction(shown: number, s: LoadState, dt: number, inStep: number): number {
  const real = loadFraction(s)
  const total = LOAD_STEPS.reduce((a, x) => a + x.weight, 0)
  const cur = LOAD_STEPS[s.step]
  const stepEnd = cur ? real + cur.weight * (1 - s.part) / total : real
  const creep = real + (stepEnd - real) * 0.9 * (1 - Math.exp(-inStep / 4)) // half the way in ~3 s, never past 90 %
  const target = Math.max(real, creep)
  return Math.max(shown, shown + (target - shown) * (1 - Math.exp(-dt * 6)))
}
