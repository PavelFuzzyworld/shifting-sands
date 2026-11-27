// Split times (Q239 slice 2; Pavel's list 2026-11-26): passing a mark briefly shows its time against the same mark of YOUR BEST RUN of that course with that vessel ("Mark 2: 0:31.4 (-1.2)": negative = ahead, green; positive = behind, red).
// What is kept: the splits of the best finished, non-voided run per course and vessel (the run that set the best total, so the comparison is always against one real run, never a stitched-together ideal); a vessel with a best time
// but no splits (a save from before this slice) takes the splits of its next finish whatever its time. The book keeps them in `RaceBook.splits` (optional: old saves have none). Pure: no engine, no DOM.
import type { Vessel } from './vessel.ts'
import type { RaceBook } from './raceRequests.ts'

export const bestSplits = (b: Pick<RaceBook, 'splits'>, vi: number, vessel: Vessel): readonly number[] | undefined => b.splits?.[vi]?.[vessel]

/** This run's time (s) at mark `i` (1 = the first mark) minus the best run's: negative = ahead. Undefined with no best splits, or none for that mark. */
export function splitDelta(best: readonly number[] | undefined, i: number, t: number): number | undefined {
  const b = best?.[i - 1]
  return b === undefined || !Number.isFinite(b) || !Number.isFinite(t) ? undefined : t - b
}

/** "-1.2" / "+0.8" / "0.0": the delta in tenths (a tenth rounds toward zero's side: 0.04 is "0.0"). */
export function formatDelta(d: number): string {
  const tenths = Math.round(d * 10)
  return tenths === 0 ? '0.0' : `${tenths < 0 ? '-' : '+'}${(Math.abs(tenths) / 10).toFixed(1)}`
}

/** Is this finished run's splits worth keeping? A new best total, or no splits yet for this vessel. Voided runs never are. */
export const keepSplits = (b: Pick<RaceBook, 'splits'>, vi: number, vessel: Vessel, newBest: boolean, voided: boolean): boolean => !voided && (newBest || bestSplits(b, vi, vessel) === undefined)

/** The book with `splits` stored for (vi, vessel); the same book when they are unusable (empty, not finite, not rising). */
export function withSplits(b: RaceBook, vi: number, vessel: Vessel, splits: readonly number[]): RaceBook {
  if (!splits.length || splits.some((s, i) => !Number.isFinite(s) || s < 0 || (i > 0 && s < splits[i - 1]!))) return b
  return { ...b, splits: { ...b.splits, [vi]: { ...b.splits?.[vi], [vessel]: [...splits] } } }
}
