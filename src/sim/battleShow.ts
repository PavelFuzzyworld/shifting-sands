// The Standoff's playback (Q376): after the player ends the turn (or fires) the events of src/sim/battle.ts are shown as timed BEATS (muzzle flash, a cannon ball flying along an arc, the impact, a sail falling, a sailor
// overboard ...). Instant resolution, skippable playback: the rules already ran, the show only lasts. Pure timing and geometry (no engine): `beatsOf` times the events, `stepShow` advances the clock and says which beats
// started / ended, `cannonArc` is the ball's path, `spreadLabels` keeps the Sighting's part labels from overlapping. The view is src/render/battleView.ts and src/ui/battle.ts.
import type { BattleEvent } from './battle.ts'
import { TUNING } from './tuning.ts'
import type { Vec3 } from './battleSetup.ts'

export interface Beat {
  /** Start and length (s) from the start of the show. */
  at: number
  dur: number
  event: BattleEvent
  /** Shots only: when the ball lands, within the beat (s). */
  impact?: number
}

/** The events as consecutive beats: a shot lasts its muzzle flash + the ball's flight + a pause (the impact is `flight` after the flash); a turn marker, Brace, Patch, Hail and Yield take one beat (a turn marker half), the end a beat and a half. */
export function beatsOf(events: readonly BattleEvent[]): Beat[] {
  const K = TUNING.battle.show, out: Beat[] = []
  let at = 0
  for (const e of events) {
    const dur = e.kind === 'shot' ? K.muzzle + K.flight + K.beat * 0.4 : e.kind === 'turn' ? K.beat * 0.5 : e.kind === 'end' ? K.beat * 1.5 : K.beat
    out.push(e.kind === 'shot' ? { at, dur, event: e, impact: K.muzzle + K.flight } : { at, dur, event: e })
    at += dur
  }
  return out
}

/** A point of the ball's flight at u (0 = the muzzle, 1 = the target): a straight line plus a parabola `arc` m high in the middle. */
export function cannonArc(from: Vec3, to: Vec3, u: number, arc: number = TUNING.battle.show.arc): Vec3 {
  const t = Math.max(0, Math.min(1, u))
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + 4 * arc * t * (1 - t), z: from.z + (to.z - from.z) * t }
}

export interface Show { beats: Beat[]; /** Seconds played. */ t: number; total: number; /** How many beats have started / ended. */ started: number; ended: number }
export const newShow = (events: readonly BattleEvent[]): Show => {
  const beats = beatsOf(events), last = beats[beats.length - 1]
  return { beats, t: 0, total: last ? last.at + last.dur : 0, started: 0, ended: 0 }
}
export const showDone = (s: Show): boolean => s.ended >= s.beats.length

/** Advances the show by dt seconds; `skip` jumps to the end. Returns the beats that started and ended in this step (a skipped show reports every remaining one, so the view can apply their results). */
export function stepShow(s: Show, dt: number, skip = false): { started: Beat[]; ended: Beat[] } {
  s.t = skip ? s.total : Math.min(s.total, s.t + dt)
  const started: Beat[] = [], ended: Beat[] = []
  while (s.started < s.beats.length && s.beats[s.started]!.at <= s.t + 1e-9) started.push(s.beats[s.started++]!)
  while (s.ended < s.beats.length && s.beats[s.ended]!.at + s.beats[s.ended]!.dur <= s.t + 1e-9) ended.push(s.beats[s.ended++]!)
  return { started, ended }
}

/** The beat playing now and how far into it (0..1), if any. */
export function activeBeat(s: Show): { beat: Beat; u: number } | undefined {
  const i = s.started - 1, b = s.beats[i]
  if (!b || i < s.ended) return undefined
  return { beat: b, u: Math.max(0, Math.min(1, (s.t - b.at) / b.dur)) }
}

/** Rounding slack: a label pushed exactly `gap` away must count as clear (without it `(y + gap) - y < gap` can be true by a rounding error and the loop never ends). */
const EPS = 1e-6
export interface LabelPos { key: string; x: number; y: number }
/**
 * Moves screen labels apart: two labels closer than `gap` px vertically while closer than `width` px sideways are pushed down (in order of y) until they are not; labels pushed below `maxY` are moved back up.
 * Returns new objects in the input order; x never changes, the order of the labels never changes. Labels that need no moving stay exactly where they are.
 */
export function spreadLabels(labels: readonly LabelPos[], gap: number = TUNING.battle.labelGap, width = 120, minY = -Infinity, maxY = Infinity): LabelPos[] {
  const out = labels.map((l) => ({ ...l })), order = out.map((_, i) => i).sort((a, b) => out[a]!.y - out[b]!.y || a - b)
  const near = (a: LabelPos, b: LabelPos): boolean => Math.abs(a.x - b.x) < width
  for (let k = 0; k < order.length; k++) {
    const l = out[order[k]!]!
    for (let moved = true; moved;) { moved = false; for (let j = 0; j < k; j++) { const o = out[order[j]!]!; if (near(l, o) && Math.abs(l.y - o.y) < gap - EPS && l.y <= o.y + gap) { l.y = o.y + gap; moved = true } } }
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const l = out[order[k]!]!
    if (l.y > maxY) l.y = maxY
    for (let moved = true; moved;) { moved = false; for (let j = k + 1; j < order.length; j++) { const o = out[order[j]!]!; if (near(l, o) && Math.abs(o.y - l.y) < gap - EPS && l.y >= o.y - gap) { l.y = o.y - gap; moved = true } } }
  }
  for (const l of out) if (l.y < minY) l.y = minY
  return out
}
