// PLACEHOLDER TEXT (Q304): every player-facing dock hint, in one id -> text map. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{village}` and `{count}` are filled by `dockText` (src/content/dock.ts); the ids are chosen by the pure `dockHint` (src/sim/dockHint.ts).
export type DockTextId = 'hold' | 'tooFast' | 'noPath' | 'noPathClose' | 'busy' | 'taken' | 'tapReminder' | 'peopleAboard' | 'line' | 'lineTap' | 'lineCaption' | 'lineMakeWay' | 'hail' | 'lineGiveUp' | 'docking' | 'leaving' | 'dockingMarina'

export const DOCK_TEXT: Record<DockTextId, string> = {
  hold: 'Hold to dock at {village}', // (Q683, Pavel 2026-11-24: no dock number: which dock does not matter, only the village)
  tooFast: 'Slow down to dock',
  noPath: 'No clear way to the dock from here: sail out in front of the harbor',
  noPathClose: 'Too close to the dock to turn: sail clear into open water first',
  busy: 'Finish boarding or landing first',
  taken: 'The dock is in use: slow down to get in line',
  tapReminder: 'Hold to dock',
  peopleAboard: '{count} of their people aboard: bring them home inside',
  // Q365: getting in line at a dock in use (a time-lapse until the ship there leaves, then the docking)
  line: 'Dock in use: hold to get in line at {village}',
  lineTap: 'Hold to get in line',
  lineCaption: 'Waiting in line at {village}',
  lineMakeWay: 'Making way for the ship leaving {village}', // (Q443: the boat moves aside for a ship that cannot leave past it)
  hail: 'The ship leaving {village} asks you to make way', // (Q455: a parked boat holds a leaving ship in its lane: the ship hails once; nothing moves the boat)
  lineGiveUp: 'The dock is still in use: try again later',
  // the docking scene's caption (Q347; Q699, Pavel 2026-11-24: no dock number, as Q683 asked: it said 'Docking at Saltwick, dock 2')
  docking: 'Docking at {village}',
  leaving: 'Leaving {village}',
  // Q238 (Pavel 2026-11-26: "houseboat village, maybe give each a name"): docking at a houseboat village names it and says what it is
  dockingMarina: 'Docking at {village}, a houseboat village',
}

/** The text of `id` with `{village}` / `{count}` filled (a missing village drops " at {village}"). */
/** The words on the touch interact button (one button, six labels (SHOUT: Q343; LINE: Q365); Q304 placeholders like the rest): by what Interact would do. */
export const TOUCH_LABEL = { board: 'Aboard', dock: 'Dock', land: 'Home', train: 'Train', shout: 'Shout', line: 'Line', leave: 'Leave', wreck: 'Salvage', dig: 'Dig', search: 'Search', view: 'View', lookBack: 'Back', catch: 'Catch', quitRace: 'Quit' } as const
/** Pavel, 2026-11-18: the out-sailing actions take a 1 s hold: their HUD prompt reads "Hold to <action>". */
export const holdTo = (action: string): string => `Hold to ${action.charAt(0).toLowerCase()}${action.slice(1)}`
export const touchLabel = (kind: keyof typeof TOUCH_LABEL | undefined): string => TOUCH_LABEL[kind ?? 'board']

export function dockText(id: DockTextId, v: { village?: string; count?: number } = {}): string {
  return DOCK_TEXT[id]
    .replace(' at {village}', v.village ? ` at ${v.village}` : '')
    .replace('{count}', String(v.count ?? 0))
    .replace('{village}', v.village ?? '')
}
