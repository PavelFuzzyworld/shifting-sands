// The Sighting's selection (Q376): which enemy part is aimed at and which bottom-bar button is chosen, then CHOOSE + CONFIRM. Pure (no engine, no DOM): the caller runs the returned action through `applyAction`.
// Pavel, 2026-11-17: the left stick (Up / Down, W / S) picks the target on the pirate ship; the D-pad (Left / Right, A / D) walks the bottom bar, END TURN included; every button needs Cross TWICE (the first press
// arms it, the second does it; anything else in between disarms it); there is no one-press end of turn. The mouse and the fingers follow the same rule: the first click / tap on a button or a label arms it, the second does it.
// Yield's arming IS its "Give up the fight?" question.
import { PARTS, canAct, targetsOf, type Action, type BattleState, type Part } from './battle.ts'

export type MenuAction = 'fire' | 'brace' | 'patch' | 'hail' | 'yield' | 'endTurn'
/** The bottom bar, left to right (END TURN last). */
export const MENU_ACTIONS: readonly MenuAction[] = ['fire', 'brace', 'patch', 'hail', 'yield', 'endTurn']

export interface BattleUi {
  /** The enemy part aimed at (Fire shoots it). */
  part: Part
  /** The chosen bottom-bar button. */
  action: MenuAction
  /** The "Give up the fight?" question is up (Yield armed). */
  confirm: boolean
  /** The chosen button was pressed once: the next press of it does it. */
  armed: boolean
  /** The highlighted button of the "Give up the fight?" question (Q395: the D-pad moves between the two; 0 = Yield, 1 = Fight on, the start). */
  ask: 0 | 1
  /** The two-button outcome screen (Take their cargo / Let them go; Q395): the highlighted one (0 = Take their cargo, the start) and whether it was chosen once (the next Cross does it). */
  out: { sel: 0 | 1; armed: boolean }
}
export const newBattleUi = (): BattleUi => ({ part: 'hull', action: 'fire', confirm: false, armed: false, ask: 1, out: { sel: 0, armed: false } })

/** What the player pressed: `part` = the left stick / Up, Down (the target), `action` = the D-pad / Left, Right (the bottom bar), Cross, Circle. */
export interface UiInput { part: -1 | 0 | 1; action: -1 | 0 | 1; select: boolean; back: boolean }
/** What a mouse click or a touch tap hit. */
export type UiPick = { kind: 'label'; part: Part } | { kind: 'action'; action: MenuAction } | { kind: 'yes' } | { kind: 'no' }
/** What the caller has to do: nothing, run an action, end the turn, or say why a clicked / tapped button cannot be pressed. */
export type UiResult = { kind: 'none' } | { kind: 'do'; action: Action } | { kind: 'endTurn' } | { kind: 'refused'; action: MenuAction }

const NONE: UiResult = { kind: 'none' }
const wrap = (i: number, n: number): number => ((i % n) + n) % n

/** The parts that can be aimed at, in the display order (hull, sails, guns, crew). */
export const aimable = (s: BattleState): Part[] => PARTS.filter((p) => targetsOf(s, 'player').includes(p))

/** Can the bottom-bar button `a` be pressed now (Q394, Pavel: "only move between buttons that can be pressed. if there aren't enough actions for a button, don't highlight it")? Yield and END TURN always; the others when the rules allow them (enough actions, a gun ready, a part to aim at...). */
export const usable = (s: BattleState, ui: Pick<BattleUi, 'part'>, a: MenuAction): boolean => a === 'yield' || a === 'endTurn' || canAct(s, a === 'fire' ? { kind: 'fire', part: ui.part } : { kind: a }).ok

/** Steps the bar `dir` (+1 right, -1 left) from `from` to the next usable button, wrapping (END TURN always is one). */
function nextUsable(s: BattleState, ui: BattleUi, from: MenuAction, dir: 1 | -1): MenuAction {
  const n = MENU_ACTIONS.length, i0 = MENU_ACTIONS.indexOf(from)
  for (let k = 1; k <= n; k++) { const a = MENU_ACTIONS[wrap(i0 + dir * k, n)]!; if (usable(s, ui, a)) return a }
  return 'endTurn'
}

/** Keeps the aimed part valid (a part that is gone cannot be aimed at) and the chosen button usable (one that can no longer be pressed hands the choice on to the next usable one to its right: after the last Fire, END TURN or Yield). */
export function normalizeUi(ui: BattleUi, s: BattleState): void {
  const t = aimable(s)
  if (!t.includes(ui.part)) ui.part = t[0] ?? 'hull'
  if (!usable(s, ui, ui.action)) { ui.action = nextUsable(s, ui, ui.action, 1); ui.armed = false; ui.confirm = false }
}

/** The chosen button pressed (Cross, a click, a tap): the first press arms it, the second does it (Yield's arming is its question). */
function press(ui: BattleUi): UiResult {
  if (!ui.armed) { ui.armed = true; if (ui.action === 'yield') { ui.confirm = true; ui.ask = 1 } return NONE }
  ui.armed = false
  const a = ui.action
  if (a === 'endTurn') return { kind: 'endTurn' }
  if (a === 'yield') { ui.confirm = false; return { kind: 'do', action: { kind: 'yield' } } }
  return { kind: 'do', action: a === 'fire' ? { kind: 'fire', part: ui.part } : { kind: a } }
}
/** Steps back from an armed button (Circle, Fight on). */
const disarm = (ui: BattleUi): void => { ui.armed = false; ui.confirm = false; ui.ask = 1 }

/** One tick of the pad / keys on the Sighting. */
export function stepUi(ui: BattleUi, s: BattleState, inp: UiInput): UiResult {
  normalizeUi(ui, s)
  if (ui.confirm) { // Q395: the Give up question is two buttons like the bar: the D-pad moves between Yield and Fight on (it starts on Fight on), Cross does the highlighted one (on Yield that IS the confirm step), Circle = Fight on
    if (inp.back) { disarm(ui); return NONE }
    if (inp.action !== 0) ui.ask = ui.ask === 0 ? 1 : 0
    if (inp.select) { if (ui.ask === 0) return press(ui); disarm(ui) }
    return NONE
  }
  if (inp.back) { disarm(ui); return NONE }
  if (inp.part !== 0) { const t = aimable(s), was = ui.part; ui.part = t[wrap(t.indexOf(ui.part) + inp.part, t.length)] ?? ui.part; if (ui.part !== was) disarm(ui) }
  if (inp.action !== 0) { ui.action = nextUsable(s, ui, ui.action, inp.action); disarm(ui) }
  if (inp.select) return press(ui)
  return NONE
}

/** A click or a tap: on a label it aims there and chooses Fire (a second click / tap on the same label fires), on a button it chooses it (a second one does it); Yes / No answer the Yield question. */
export function pickUi(ui: BattleUi, s: BattleState, pick: UiPick): UiResult {
  normalizeUi(ui, s)
  if (pick.kind === 'yes') return ui.confirm ? press(ui) : NONE
  if (pick.kind === 'no') { disarm(ui); return NONE }
  if (ui.confirm) return NONE // (the question is up: only its two buttons count)
  if (pick.kind === 'label') {
    if (!aimable(s).includes(pick.part)) return NONE
    if (ui.part !== pick.part) { ui.part = pick.part; disarm(ui) }
    if (!usable(s, ui, 'fire')) return { kind: 'refused', action: 'fire' } // (the part is aimed at, but Fire cannot be pressed now)
    if (ui.action !== 'fire') { ui.action = 'fire'; disarm(ui) }
    return press(ui)
  }
  if (!usable(s, ui, pick.action)) return { kind: 'refused', action: pick.action } // (Q394: never chosen, never highlighted)
  if (ui.action !== pick.action) { ui.action = pick.action; disarm(ui) }
  return press(ui)
}

/** What the outcome screen's buttons did: nothing yet, the first button (`yes`: Take their cargo, or Continue / Again) or the second (`no`: Let them go). */
export type OutcomeResult = 'none' | 'yes' | 'no'

/**
 * One tick of the pad / keys on the outcome screen (Q395, Pavel: "dpad moves between buttons, Cross accepts, Circle cancels"). `loot` = the two-button screen (Take their cargo / Let them go): the D-pad moves the highlight (it starts on Take their cargo),
 * Cross chooses the highlighted button and a second Cross does it (the rule of the action bar, Q388), Circle only steps back from a chosen button and otherwise does nothing. One button (Continue / Again): Cross accepts, Circle does nothing.
 */
export function stepOutcomeUi(ui: BattleUi, loot: boolean, inp: Pick<UiInput, 'action' | 'select' | 'back'>): OutcomeResult {
  if (!loot) return inp.select ? 'yes' : 'none'
  const o = ui.out
  if (inp.back) { o.armed = false; return 'none' }
  if (inp.action !== 0) { o.sel = Math.max(0, Math.min(1, o.sel + inp.action)) as 0 | 1; o.armed = false }
  if (inp.select) {
    if (!o.armed) { o.armed = true; return 'none' }
    o.armed = false
    return o.sel === 0 ? 'yes' : 'no'
  }
  return 'none'
}

/** A click or tap on the outcome screen: on the two-button one the first on a button chooses it, a second on the same button does it (as the bar); on a one-button screen a click or tap accepts. */
export function pickOutcomeUi(ui: BattleUi, loot: boolean, pick: 'yes' | 'no' | 'again'): OutcomeResult {
  if (!loot) return pick === 'again' || pick === 'yes' ? 'yes' : 'none'
  const o = ui.out, idx = pick === 'no' ? 1 : 0
  if (o.armed && o.sel === idx) { o.armed = false; return pick === 'no' ? 'no' : 'yes' }
  o.sel = idx; o.armed = true
  return 'none'
}
