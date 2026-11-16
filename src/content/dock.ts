// PLACEHOLDER TEXT (Q304): every player-facing dock hint, in one id -> text map. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{village}` and `{n}` are filled by `dockText` (src/content/dock.ts); the ids are chosen by the pure `dockHint` (src/sim/dockHint.ts).
export type DockTextId = 'hold' | 'tooFast' | 'noPath' | 'noPathClose' | 'busy' | 'taken' | 'tapReminder' | 'peopleAboard'

export const DOCK_TEXT: Record<DockTextId, string> = {
  hold: 'Hold to dock at {village} (dock {n})',
  tooFast: 'Slow down to dock',
  noPath: 'No clear way to the dock from here: sail out in front of the harbor',
  noPathClose: 'Too close to the piers to turn: back out into open water first',
  busy: 'Finish boarding or landing first',
  taken: 'The dock is in use',
  tapReminder: 'Hold to dock',
  peopleAboard: '{count} of their people aboard: bring them home inside',
}

/** The text of `id` with `{village}` / `{n}` / `{count}` filled (a missing village drops " at {village}"). */
export function dockText(id: DockTextId, v: { village?: string; n?: number; count?: number } = {}): string {
  return DOCK_TEXT[id]
    .replace(' at {village}', v.village ? ` at ${v.village}` : '')
    .replace(' (dock {n})', v.n !== undefined ? ` (dock ${v.n})` : '')
    .replace('{count}', String(v.count ?? 0))
}
