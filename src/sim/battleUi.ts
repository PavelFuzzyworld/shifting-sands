// The Sighting's selection (Q376): which enemy part is aimed at and which action is chosen, moved by the pad / keys (D-pad up / down = part, left / right = action, Cross = do it) or picked directly with the mouse and touch
// (a label, an action button, END TURN, the Yield confirmation). Pure (no engine, no DOM): the caller runs the returned action through `applyAction`. Yield is never one press: it asks first.
import { PARTS, targetsOf, type Action, type BattleState, type Part } from './battle.ts'

export type MenuAction = 'fire' | 'brace' | 'patch' | 'hail' | 'yield'
export const MENU_ACTIONS: readonly MenuAction[] = ['fire', 'brace', 'patch', 'hail', 'yield']

export interface BattleUi {
  /** The enemy part aimed at (Fire shoots it). */
  part: Part
  /** The chosen action. */
  action: MenuAction
  /** The "Give up the fight?" question is up. */
  confirm: boolean
  /** The label a finger tapped last (a second tap on it fires); cleared by anything else. */
  armed?: Part
}
export const newBattleUi = (): BattleUi => ({ part: 'hull', action: 'fire', confirm: false })

/** What the player pressed: the pad / keys (part and action steps, Do, Back, End turn). */
export interface UiInput { part: -1 | 0 | 1; action: -1 | 0 | 1; select: boolean; back: boolean; endTurn: boolean }
/** What a mouse click or a touch tap hit. */
export type UiPick = { kind: 'label'; part: Part } | { kind: 'action'; action: MenuAction } | { kind: 'endTurn' } | { kind: 'yes' } | { kind: 'no' }
/** What the caller has to do: nothing, run an action, or end the turn. */
export type UiResult = { kind: 'none' } | { kind: 'do'; action: Action } | { kind: 'endTurn' }

const NONE: UiResult = { kind: 'none' }
const wrap = (i: number, n: number): number => ((i % n) + n) % n

/** The parts that can be aimed at, in the display order (hull, sails, guns, crew). */
export const aimable = (s: BattleState): Part[] => PARTS.filter((p) => targetsOf(s, 'player').includes(p))

/** Keeps the aimed part valid (a part that is gone cannot be aimed at). */
export function normalizeUi(ui: BattleUi, s: BattleState): void {
  const t = aimable(s)
  if (!t.includes(ui.part)) ui.part = t[0] ?? 'hull'
}

/** What `a` of the menu means for the engine (Fire carries the aimed part). */
const toAction = (ui: BattleUi, a: MenuAction): Action => (a === 'fire' ? { kind: 'fire', part: ui.part } : { kind: a })

/** Does the chosen action (Yield asks first). */
function doChosen(ui: BattleUi, a: MenuAction): UiResult {
  if (a === 'yield') { ui.confirm = true; return NONE }
  ui.action = a
  return { kind: 'do', action: toAction(ui, a) }
}

/** One tick of the pad / keys on the Sighting. */
export function stepUi(ui: BattleUi, s: BattleState, inp: UiInput): UiResult {
  normalizeUi(ui, s)
  if (ui.confirm) {
    if (inp.select) { ui.confirm = false; return { kind: 'do', action: { kind: 'yield' } } }
    if (inp.back || inp.endTurn) ui.confirm = false
    return NONE
  }
  if (inp.part !== 0 || inp.action !== 0 || inp.select || inp.endTurn) ui.armed = undefined
  if (inp.part !== 0) { const t = aimable(s); ui.part = t[wrap(t.indexOf(ui.part) + inp.part, t.length)] ?? ui.part }
  if (inp.action !== 0) ui.action = MENU_ACTIONS[wrap(MENU_ACTIONS.indexOf(ui.action) + inp.action, MENU_ACTIONS.length)]!
  if (inp.endTurn) return { kind: 'endTurn' }
  if (inp.select) return doChosen(ui, ui.action)
  return NONE
}

/** A click or a tap. A label fires when it was tapped just before (a finger taps once to aim, again to fire), or at once when `direct` (a mouse click: the pointer was over it). */
export function pickUi(ui: BattleUi, s: BattleState, pick: UiPick, direct = false): UiResult {
  normalizeUi(ui, s)
  if (ui.confirm) {
    if (pick.kind === 'yes') { ui.confirm = false; return { kind: 'do', action: { kind: 'yield' } } }
    if (pick.kind === 'no') ui.confirm = false
    return NONE
  }
  if (pick.kind === 'label') {
    if (!aimable(s).includes(pick.part)) return NONE
    const was = direct || ui.armed === pick.part
    ui.part = pick.part; ui.action = 'fire'; ui.armed = was ? undefined : pick.part
    return was ? { kind: 'do', action: toAction(ui, 'fire') } : NONE
  }
  ui.armed = undefined
  if (pick.kind === 'action') return doChosen(ui, pick.action)
  if (pick.kind === 'endTurn') return { kind: 'endTurn' }
  return NONE
}
