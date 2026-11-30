// THE WORDS ARE IN src/content/text/en/dock.yaml (Q776): every player-facing dock hint, in one id -> text map.
// `{village}` and `{count}` are filled by `dockText` (src/content/dock.ts); the ids are chosen by the pure `dockHint` (src/sim/dockHint.ts).
import EN from './text/en.gen.ts'
export type DockTextId = 'hold' | 'tooFast' | 'noPath' | 'noPathClose' | 'busy' | 'taken' | 'tapReminder' | 'peopleAboard' | 'line' | 'lineTap' | 'lineCaption' | 'lineMakeWay' | 'hail' | 'lineGiveUp' | 'docking' | 'leaving' | 'dockingMarina' | 'slowLand' | 'slowBoard' | 'holdLand' | 'holdBoard'

export const DOCK_TEXT: Record<DockTextId, string> = EN.dock.dock

/** The text of `id` with `{village}` / `{count}` filled (a missing village drops " at {village}"). */
/** The words on the touch interact button (one button, six labels (SHOUT: Q343; LINE: Q365); Q304 placeholders like the rest): by what Interact would do. */
export const TOUCH_LABEL: Record<'board' | 'dock' | 'land' | 'train' | 'shout' | 'line' | 'leave' | 'wreck' | 'dig' | 'search' | 'view' | 'lookBack' | 'catch' | 'quitRace' | 'repair' | 'light', string> = EN.dock.touchLabel
/** Pavel, 2026-11-18: the out-sailing actions take a 1 s hold: their HUD prompt reads "Hold to <action>". */
export const holdTo = (action: string): string => `Hold to ${action.charAt(0).toLowerCase()}${action.slice(1)}`
export const touchLabel = (kind: keyof typeof TOUCH_LABEL | undefined): string => TOUCH_LABEL[kind ?? 'board']

export function dockText(id: DockTextId, v: { village?: string; count?: number } = {}): string {
  return DOCK_TEXT[id]
    .replace(' at {village}', v.village ? ` at ${v.village}` : '')
    .replaceAll('{count}', String(v.count ?? 0))
    .replaceAll('{village}', v.village ?? '')
}
