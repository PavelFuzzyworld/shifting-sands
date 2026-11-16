// The speaker portrait's animation (Q327), PURE: which atlas frame (src/sim/portraitAtlas.ts) shows at time `now`. The portrait idles in a loop; a REACTION ('yes' = the nod, 'no' = the head shake)
// plays once, holds its last frame a moment, and goes back to idling. Only the Kenney clips idle / emote-yes / emote-no are used (no talking, no lip sync). Deterministic: the same
// calls give the same frames. `now` is any steadily growing clock in seconds (the draw passes the real time).
import { PORTRAIT, clipSeconds, type PortraitClip } from './portraitAtlas.ts'
import type { VillageRowId } from './villageMenu.ts'

export type Reaction = 'yes' | 'no'
/** Seconds a reaction holds its last frame before the portrait idles again. */
export const REACTION_HOLD = 0.3

export interface PortraitState {
  /** The reaction playing, if any, and when it started. */
  reaction: Reaction | undefined
  since: number
  /** Idle's clock starts here (the menu opening, or the end of the last reaction), so an idle loop always starts at its first frame. */
  idleFrom: number
}
export const newPortrait = (now = 0): PortraitState => ({ reaction: undefined, since: now, idleFrom: now })

/** Starts a reaction at `now` (replacing one that is playing). */
export function react(s: PortraitState, r: Reaction | undefined, now: number): void {
  if (r) { s.reaction = r; s.since = now }
}

/** The atlas frame at `now`; moves the state back to idling when a reaction is over. */
export function portraitFrame(s: PortraitState, now: number): number {
  if (s.reaction) {
    const spec = PORTRAIT.clips[s.reaction], t = now - s.since
    if (t < clipSeconds(s.reaction) + REACTION_HOLD) return spec.start + Math.min(spec.count - 1, Math.floor(Math.max(0, t) * spec.fps))
    s.idleFrom = s.since + clipSeconds(s.reaction) + REACTION_HOLD
    s.reaction = undefined
  }
  const idle = PORTRAIT.clips.idle
  return idle.start + Math.floor(Math.max(0, now - s.idleFrom) * idle.fps) % idle.count
}

/** Which clip frame `index` belongs to. */
export function clipOf(index: number): PortraitClip {
  for (const c of ['idle', 'yes', 'no'] as const) { const k = PORTRAIT.clips[c]; if (index >= k.start && index < k.start + k.count) return c }
  return 'idle'
}

/** What the speaker does when the player chooses row `id`: nods for an enabled row that does something (Bring travellers home, Trade and Talk once they work), shakes her head for a row that cannot be chosen ('refused'), and does nothing for Undock (the menu closes and the ship leaves: nothing to say). */
export function reactionFor(id: VillageRowId, outcome: 'row' | 'refused'): Reaction | undefined {
  if (outcome === 'refused') return 'no'
  return id === 'undock' ? undefined : 'yes'
}
