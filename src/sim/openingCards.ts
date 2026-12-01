// Q825 (Pavel 2026-11-30): the intro credit cards of a new game's opening (src/sim/opening.ts), ONE PER ESTABLISHING SHOT, drawn over the shots (no separate splash screen): 1 the jam (Game Off 2026), 2 the engine (LittleJS), 3 the game's name.
// Pure schedule: which card shows now and how opaque it is. Each card fades in, holds and fades out INSIDE its shot (never over a camera cut: the alpha is 0 at the start and the end of every shot); the first shot's card waits for the black fade-in.
// Cards exist only while the opening is in its `establishing` phase, so Skip (which leaves the phase) clears them, and nothing shows outside the opening.
import { shotAt } from './opening.ts'
import { TUNING } from './tuning.ts'

export type CardKind = 'gameOff' | 'littlejs' | 'title'
/** The cards, in the order of the shots (shot 0, 1, 2); the fourth shot has none. */
export const CARD_ORDER: readonly CardKind[] = ['gameOff', 'littlejs', 'title']
/**
 * The jam's logo (the arcade cabinet, public/assets/intro/game-off-cabinet.png) is shown as a picture. false = the text card instead (the jam's name in the title font): the one-line switch if the logo may not be used
 * (GitHub's brand pages allow no use of its marks without permission and do not mention the Game Off logo; Pavel 2026-11-30: "if we can't use the cabinet, let's just say the name, without using their imagery").
 */
export const GAME_OFF_IMAGE = true

/** Seconds of fade at each end of a card (a short shot shortens it), the margin from the shot's cut to the card's first / last visible moment, and the extra wait in the first shot (the black fade-in, `TUNING.opening.fadeIn`, is over first). */
export const CARD_FADE = 0.6
export const CARD_MARGIN = 0.35

export interface CardNow {
  kind: CardKind
  /** Opacity 0..1 (smooth, 0 at both ends of the card's window). */
  alpha: number
  /** Seconds since the card's window began (the engine logo draws itself in over the first of it). */
  t: number
  /** 0..1 through its time slot. */
  u: number
}

/** The window of shot `i` as seconds from the shot's start: [from, to]. */
export function cardWindow(i: number): { from: number; to: number } {
  const L = TUNING.opening.shotLength, from = CARD_MARGIN + (i === 0 ? TUNING.opening.fadeIn : 0)
  return { from: Math.min(from, L * 0.4), to: Math.max(L * 0.6, L - CARD_MARGIN) }
}

/** The card to draw `t` s into the opening's `phase` (undefined: none). */
export function cardAt(phase: string, t: number): CardNow | undefined {
  if (phase !== 'establishing') return undefined
  const { i } = shotAt(t), kind = CARD_ORDER[i]
  if (!kind || t >= TUNING.opening.shots * TUNING.opening.shotLength) return undefined
  const { from, to } = cardWindow(i), ts = t - i * TUNING.opening.shotLength
  if (ts <= from || ts >= to) return undefined
  const fade = Math.min(CARD_FADE, (to - from) / 3), k = Math.min((ts - from) / fade, (to - ts) / fade, 1), a = k * k * (3 - 2 * k)
  return { kind, alpha: Math.max(0, Math.min(1, a)), t: ts - from, u: (ts - from) / (to - from) }
}
