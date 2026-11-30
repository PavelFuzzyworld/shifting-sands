// Q497, the targeting panel's selection, PURE (no engine, no DOM): which ship and part are aimed at (the pad walks the labels by screen position, src/sim/aimGrid.ts), which strip row is chosen (Cannons, Defence = Brace / Patch, Interact = Hail / Yield, then Back to the helm: the D-pad / arrow keys step
// through them and SKIP greyed ones; the left stick / W A S D walk the labels; L1 / R1 are unused; on a value row (Cannons, Defence, Interact; Q637) the D-pad / arrow keys left / right step its choice round and round), and the DO: every row is chosen by a HOLD of Cross (Pavel 2026-11-20: a ring on the focused row fills like the Interact hold; mouse / touch: press and hold a row), never a press.
// Q585 (Pavel 2026-11-21): Back to the helm is the LAST row and the only way out of the panel (Circle / Square / F / Backspace no longer close it); the Yield question ("Give up the fight?") and the outcome panel are hold rows too (Yield / Fight on; Take their cargo / Let them go / Continue): no single-press choice is left in the fight, and Circle answers nothing there.
// The caller runs the returned action through `act` (src/sim/fight.ts).
import type { Part } from './battle.ts'
import type { DevOverrides } from './devOverrides.ts'
import { canDo, foesOf, shipOf, targetShips, type Can, type Fight, type FightAction, type Poses, type ShipId } from './fight.ts'
import { neighbour, type Dir, type GridSlot } from './aimGrid.ts'
import { targetsOf } from './fightRules.ts'
import { battleText, describeText } from '../content/battle.ts'
import { holdOff, holdShare as shareOf, newHoldList, stepFocus, stepHold, stepList, type HoldList, type HoldRow, type ListInput } from './holdList.ts'
import { TUNING } from './tuning.ts'
import { yieldShareOf } from './purse.ts'
import type { MenuRow } from './menuList.ts'
import type { SkillSay } from '../content/skills.ts'
import { isBaseShipId, neverStrikes } from './namedIds.ts'
import { AMMOS, DEFENCES, INTERACTS, weaponsOf, type Ammo, type DefenceId, type EntryId, type InteractId } from './weapons.ts'

export interface AimUi {
  /** The acting ship (stage 1: always the player's first ship; Q499 switches it). */
  actor: ShipId
  /** The ship and part aimed at. */
  target: { ship: ShipId; part: Part }
  /** The chosen strip row (a row, or the last one, Back to the helm) and the choice each value row holds: the cannons' ammunition, Defence's Brace / Patch, Interact's Hail / Yield (Q637). */
  entry: StripId
  ammo: Ammo
  defence: DefenceId
  interact: InteractId
  /** The "Give up the fight?" question is up (two hold rows: `ask.focus` 0 = Yield, 1 = Fight on, the start). */
  confirm: boolean
  ask: HoldList
  /** Seconds the DO has been held, and whether a finished hold / refusal must be released before the next. */
  hold: number
  latch: boolean
  /** The outcome panel's rows (Take their cargo / Let them go, or one row): the focus and the hold (src/sim/holdList.ts). */
  out: HoldList
}
/** A strip row (Q637: Cannons, Defence = Brace / Patch, Interact = Hail / Yield), or the panel's last row (Q585). */
export type StripId = 'cannons' | 'defence' | 'interact' | 'leave'
/** The rows that hold a choice: Left / Right step it (round and round), holding Cross does the chosen one. */
export type ValueRow = 'cannons' | 'defence' | 'interact'
export const isValueRow = (e: StripId): e is ValueRow => e !== 'leave'
/** `fightOn` false = the panel is open on a pirate before any shot: Brace, Patch and Yield have nothing to do yet (refused with 'noFight'). */
export interface AimCtx { f: Fight; poses: Poses; grid: readonly GridSlot[]; /** The player's coins (the Yield description says what a yield would cost). */ coins?: number; fightOn?: boolean; /** The developer overrides (Q586 seam). */ dev?: DevOverrides; /** Q747 slice 3: the crew's level of each skill and who gives it (src/main.ts): a description names the person only when the fight's own level is the same (a saved fight keeps its own snapshot). */ skillFrom?: Partial<Record<'pilot' | 'fighter' | 'engineer', SkillSay>> }

/** What the player pressed this frame (Pavel 2026-11-20): `target` = the left stick / W A S D (a screen direction over the target labels), `act` = the D-pad / arrow keys (the action strip: up / down step it, greyed entries skipped; on a value row left / right change its choice; in the Yield question every direction steps the focus), `hold` = Cross is down (a held mouse button / finger on the focused strip row counts); `press` / `pointerRow` = the question's rows, as `ListInput` (src/sim/holdList.ts). */
export interface UiInput { target?: Dir; act?: Dir; hold: boolean; press?: number; pointerRow?: number }
export const NO_INPUT: UiInput = { hold: false }
/** What a click or tap hit. 'value' is one of a value row's arrows (Cannons, Defence, Interact; dir -1 = left); 'row' is row `i` of the Yield question or the outcome panel (a press focuses it: the hold is the caller's `ListInput`). Holding a strip row is the caller's `hold` (it picks the row first). */
export type AimPick = { kind: 'entry'; entry: StripId } | { kind: 'label'; ship: ShipId; part: Part } | { kind: 'value'; entry: ValueRow; dir: -1 | 1 } | { kind: 'row'; i: number }
/** What the caller has to do: nothing, run an action, close the panel (Back to the helm), or say a chosen row cannot be used now (a sound only: the reason is on its row). */
export type UiResult = { kind: 'none' } | { kind: 'do'; action: FightAction } | { kind: 'close' } | { kind: 'refused'; entry: StripId }
const NONE: UiResult = { kind: 'none' }
const wrap = (i: number, n: number): number => ((i % n) + n) % n

/** The strip's rows for `actor`: Cannons (when it carries them), Defence, Interact, then Back to the helm (Q585: always last). Q772 S3b (Pavel 2026-11-30: "the only way to give up is to run away"): against the pirate base there is NO Interact row at all (no Give up, no Hail). */
export function stripOf(f: Fight, actor: ShipId): StripId[] {
  const me = shipOf(f, actor), base = f.ships.some((s) => isBaseShipId(s.id) && s.id !== actor)
  return [...(me !== undefined && weaponsOf(me.who, me.vessel).includes('cannons') ? ['cannons' as const] : []), 'defence', ...(base ? [] : ['interact' as const]), 'leave']
}
/** The action ONE choice of a row does (Brace, Patch, Hail, Yield; the cannons' fire). */
function optionAction(ui: AimUi, o: EntryId): FightAction {
  if (o === 'cannons') return { ship: ui.actor, kind: 'fire', weapon: 'cannons', ammo: ui.ammo, target: ui.target.ship, part: ui.target.part }
  if (o === 'hail') return { ship: ui.actor, kind: 'hail', target: ui.target.ship }
  return { ship: ui.actor, kind: o }
}
/** The choice a row holds now: Defence's Brace / Patch, Interact's Hail / Yield, Cannons' own entry (Q637). */
export const choiceOf = (ui: AimUi, entry: ValueRow): EntryId => (entry === 'defence' ? ui.defence : entry === 'interact' ? ui.interact : 'cannons')
/** The action a row does with the current choice (undefined: Back to the helm, which is no action). */
export function entryAction(ui: AimUi, entry: StripId): FightAction | undefined {
  return entry === 'leave' ? undefined : optionAction(ui, choiceOf(ui, entry))
}
/** Whether ONE choice can be used now, and why not (`reason` / `left` is what the greyed row says). Before any shot (`fightOn` false) Brace, Patch and Yield have nothing to do. */
function optionState(ctx: AimCtx, ui: AimUi, o: EntryId): Can {
  if (ctx.fightOn === false && (o === 'brace' || o === 'patch' || o === 'yield')) return { ok: false, reason: 'noFight' }
  return canDo(ctx.f, optionAction(ui, o), ctx.poses, { dev: ctx.dev })
}
/** Whether a row's CHOSEN choice can be used now (a hold does it), and why not. Back to the helm always can. */
export function entryState(ctx: AimCtx, ui: AimUi, entry: StripId): Can {
  return entry === 'leave' ? { ok: true } : optionState(ctx, ui, choiceOf(ui, entry))
}
export const usable = (ctx: AimCtx, ui: AimUi, entry: StripId): boolean => entryState(ctx, ui, entry).ok
/** The choices a row holds, in stepping order. */
export const optionsOf = (entry: ValueRow, ui?: Pick<AimUi, 'target'>): readonly EntryId[] => (entry === 'defence' ? DEFENCES : entry === 'interact' ? (ui && neverStrikes(ui.target.ship) ? NAMED_INTERACTS : INTERACTS) : ['cannons'])
/** Q771 (Pavel 2026-11-29): against a NAMED pirate ship the Interact row has no Hail (she never surrenders): its one choice is Yield. */
const NAMED_INTERACTS: readonly EntryId[] = ['yield']
/** Q637: a row is ENABLED (focusable, the D-pad does not skip it) when ANY of its choices can be used now; with the chosen one unusable the row shows that one's reason and a hold is refused, but Left / Right still reach the usable one. */
export const rowEnabled = (ctx: AimCtx, ui: AimUi, entry: StripId): boolean => entry === 'leave' || optionsOf(entry, ui).some((o) => optionState(ctx, ui, o).ok)

/** The ship aimed at first: the nearest hostile one still in the fight, else the nearest other ship. */
function firstTarget(f: Fight, actor: ShipId, poses: Poses): ShipId | undefined {
  const me = poses[actor], d = (s: ShipId): number => (me && poses[s] ? Math.hypot(poses[s]!.x - me.x, poses[s]!.z - me.z) : Infinity)
  const foes = foesOf(f, actor), pool = foes.length ? foes : targetShips(f, actor)
  return [...pool].sort((a, b) => d(a.id) - d(b.id))[0]?.id
}

/** The question's rows (Q585): Yield (its description is the question: what a yield costs) and Fight on. */
export function questionRows(fighter = 1): HoldRow[] {
  return [
    { id: 'yield', label: battleText('confirmYes'), enabled: true, desc: battleText('confirmYield', { pct: Math.round(yieldShareOf(fighter) * 100) }) },
    { id: 'fightOn', label: battleText('confirmNo'), enabled: true, desc: describeText('fightOn') },
  ]
}
/** The outcome panel's rows (Q585): after a surrender Take their cargo / Let them go, a test scene Again, else one Continue row. */
export function outcomeRows(ending: 'continue' | 'loot' | 'again'): HoldRow[] {
  if (ending === 'loot') return [{ id: 'take', label: battleText('takeCargo'), enabled: true, desc: describeText('takeCargo') }, { id: 'letgo', label: battleText('letGo'), enabled: true, desc: describeText('letGo') }]
  return [{ id: ending === 'again' ? 'again' : 'continue', label: battleText(ending === 'again' ? 'again' : 'continue'), enabled: true, desc: describeText(ending === 'again' ? 'again' : 'continue') }]
}
const newAsk = (): HoldList => ({ ...newHoldList(), focus: 1 })

/** A fresh panel for `actor` (`ammo` = the ammunition the player chose last: it sticks from one opening to the next): the nearest foe's hull aimed at, the first usable entry chosen (else Back to the helm). */
export function newAimUi(ctx: AimCtx, actor: ShipId = 'you:0', ammo: Ammo = 'round'): AimUi {
  const ship = firstTarget(ctx.f, actor, ctx.poses) ?? actor
  const ui: AimUi = { actor, target: { ship, part: 'hull' }, entry: 'cannons', ammo, defence: 'brace', interact: 'hail', confirm: false, ask: newAsk(), hold: 0, latch: false, out: newHoldList() }
  ui.defence = DEFENCES.find((o) => optionState(ctx, ui, o).ok) ?? DEFENCES[0]! // (Q637: each choice starts on its first usable option, Brace before Patch, Hail before Yield)
  ui.interact = INTERACTS.find((o) => optionState(ctx, ui, o).ok) ?? INTERACTS[0]!
  if (neverStrikes(ship)) ui.interact = 'yield'
  const strip = stripOf(ctx.f, actor)
  ui.entry = strip.find((e) => e !== 'interact' && e !== 'leave' && rowEnabled(ctx, ui, e)) ?? (strip.includes('interact') && rowEnabled(ctx, ui, 'interact') ? 'interact' : 'leave') // (the start stays off Interact: its Yield must not be the first thing a held Cross lands on; only when nothing else can be used)
  return ui
}
/** The panel comes back after an action's show (Q585): the same choice, KEPT even though that entry is greyed now (it says "Reloading n s"), the hold dropped and latched (the Cross that did the action may still be down). */
export function reopenUi(ui: AimUi, ctx: AimCtx): AimUi {
  const u: AimUi = { ...ui, ask: newAsk(), out: newHoldList(), confirm: false }
  normalizeUi(u, ctx)
  holdOff(u)
  return u
}

/** Keeps the choice valid: a target ship that left the fight hands the aim to the nearest other one, a part that is gone goes back to the hull, the entry must be on the strip. */
export function normalizeUi(ui: AimUi, ctx: AimCtx): void {
  const t = shipOf(ctx.f, ui.target.ship)
  if (!t || t.status !== 'in' || t.id === ui.actor) { const s = firstTarget(ctx.f, ui.actor, ctx.poses); if (s) ui.target = { ship: s, part: 'hull' } }
  const t2 = shipOf(ctx.f, ui.target.ship)
  if (t2 && !targetsOf(t2.stats).includes(ui.target.part)) ui.target.part = 'hull'
  const strip = stripOf(ctx.f, ui.actor)
  if (!strip.includes(ui.entry)) ui.entry = strip[0] ?? 'leave'
  if (neverStrikes(ui.target.ship) && ui.interact === 'hail') ui.interact = 'yield' // (Q771: no Hail row against a named ship)
  if (ui.confirm && !(ui.entry === 'interact' && ui.interact === 'yield')) ui.confirm = false
}

/** The ammunition `dir` steps from `a`, round and round (left on the first goes to the last, right on the last to the first). */
export const stepAmmo = (a: Ammo, dir: -1 | 1): Ammo => AMMOS[wrap(AMMOS.indexOf(a) + dir, AMMOS.length)]!
/** Q637: a value row's choice stepped `dir`, round and round, whatever its state (a choice that cannot be used now is still stepped past: its reason shows on the row). */
export function stepValue(ui: AimUi, entry: ValueRow, dir: -1 | 1): void {
  if (entry === 'cannons') ui.ammo = stepAmmo(ui.ammo, dir)
  else if (entry === 'defence') ui.defence = DEFENCES[wrap(DEFENCES.indexOf(ui.defence) + dir, DEFENCES.length)]!
  else if (neverStrikes(ui.target.ship)) ui.interact = 'yield' // (Q771: no Hail against a named ship)
  else ui.interact = INTERACTS[wrap(INTERACTS.indexOf(ui.interact) + dir, INTERACTS.length)]!
}
/** The words of a value row's choice (the row's value text). */
export const valueText = (ui: AimUi, entry: ValueRow): string => battleText(entry === 'cannons' ? (ui.ammo === 'chain' ? 'ammoChain' : 'ammoRound') : (choiceOf(ui, entry) as 'brace'))

/** Q591 slice 5 / Q637: the strip as menu rows (src/sim/menuList.ts): each a HELD row, greyed when none of its choices can be used now (Back to the helm always can, it is the strip's Back row); Cannons, Defence and Interact are VALUE rows (Left / Right
 *  step the choice round and round, holding Cross does it); the strip is ONE column on a desktop and on touch (Q637: a touch pair left too little room for the choice). The drawing (src/ui/aim.ts) reads the same rows. */
export function stripRows(ctx: AimCtx, ui: AimUi): MenuRow[] {
  return stripOf(ctx.f, ui.actor).map((e): MenuRow => ({
    id: e, label: battleText(e), enabled: rowEnabled(ctx, ui, e), choose: 'hold',
    ...(isValueRow(e) ? { value: { text: valueText(ui, e) } } : {}),
    ...(e === 'leave' ? { back: true } : {}),
  }))
}
/** The row the D-pad lands on: one column: up / previous, down / next (wrapping, the hold list's `stepFocus`), greyed rows skipped, left / right nothing (Q637: touch has the same single column). The same row when none is usable. */
function stepEntry(ui: AimUi, dir: Dir, rows: readonly MenuRow[]): StripId {
  const i0 = rows.findIndex((r) => r.id === ui.entry), ok = (i: number): boolean => rows[i]!.enabled
  return dir === 'left' || dir === 'right' ? ui.entry : (rows[stepFocus(rows.length, i0, dir === 'down' ? 1 : -1, ok)]?.id as StripId | undefined) ?? ui.entry
}
const idle = (ui: AimUi): void => { ui.hold = 0 }
/** How far the DO hold has got, 0..1 (the fill). */
export const holdShare = (ui: AimUi): number => shareOf(ui, TUNING.holdList.hold)
const moveOf = (d: Dir | undefined): -1 | 0 | 1 => (d === 'up' || d === 'left' ? -1 : d === 'down' || d === 'right' ? 1 : 0)

/** Is the part skipped by the pad (a gone one keeps its label but cannot be aimed at)? */
const goneSlot = (ctx: AimCtx) => (s: GridSlot): boolean => { const sh = shipOf(ctx.f, s.ship); return !sh || sh.status !== 'in' || !targetsOf(sh.stats).includes(s.part) }

/** One tick of the pad / keys on the panel. `dt` = the seconds since the last tick (the hold fills with it). */
export function stepUi(ui: AimUi, ctx: AimCtx, inp: UiInput, dt: number): UiResult {
  normalizeUi(ui, ctx)
  if (ui.confirm) { // the question: two hold rows (Yield, Fight on); the strip's hold waits
    idle(ui)
    const r = stepList(ui.ask, questionRows(), { move: moveOf(inp.act ?? inp.target), hold: inp.hold, press: inp.press, pointerRow: inp.pointerRow }, dt)
    if (r.kind === 'picked') {
      ui.confirm = false; ui.entry = 'interact'; ui.interact = 'yield'; holdOff(ui)
      return r.row.id === 'yield' ? { kind: 'do', action: { ship: ui.actor, kind: 'yield' } } : NONE
    }
    return NONE
  }
  const rows = stripRows(ctx, ui), focused = rows.find((r) => r.id === ui.entry)
  if ((inp.act === 'left' || inp.act === 'right') && focused?.value) { stepValue(ui, ui.entry as ValueRow, inp.act === 'left' ? -1 : 1); idle(ui); ui.latch = true } // (a changed choice drops the hold and latches it: a ring that was filling cannot finish as the OTHER action; release and hold again)  (Left / Right on a value row step its choice: Cannons' ammunition, Defence, Interact)
  else if (inp.act) ui.entry = stepEntry(ui, inp.act, rows)
  if (inp.target && ui.entry === 'cannons') ui.target = neighbour(ctx.grid, ui.target, inp.target, goneSlot(ctx))
  if (!inp.hold) { idle(ui); ui.latch = false; return NONE }
  if (ui.latch) return NONE
  const a = entryAction(ui, ui.entry), r = stepHold(ui, true, ui.entry === 'leave' || (!!a && usable(ctx, ui, ui.entry)), dt, TUNING.holdList.hold) // (the shared hold: src/sim/holdList.ts)
  if (r === 'refused') return { kind: 'refused', entry: ui.entry }
  if (r !== 'done') return NONE
  if (ui.entry === 'leave') return { kind: 'close' }
  if (ui.entry === 'interact' && ui.interact === 'yield') { ui.confirm = true; ui.ask = newAsk(); return NONE } // (the hold opened the question: the same hold does not also pick a row)
  return a ? { kind: 'do', action: a } : NONE
}

/** A click or a tap: a strip row chooses it (a greyed one is refused and not chosen; Interact with Yield only focuses: HOLDING it opens its question), a value row's arrow steps its choice (and chooses the row when it can be used), a label aims there (and picks Cannons when the chosen row takes no target and Cannons can be used). Holding a row is the caller's `hold` (it picks the row first); the question's and the outcome's rows are the caller's `ListInput`. */
export function pickUi(ui: AimUi, ctx: AimCtx, pick: AimPick): UiResult {
  normalizeUi(ui, ctx)
  if (ui.confirm || pick.kind === 'row') return NONE
  if (pick.kind === 'value') { stepValue(ui, pick.entry, pick.dir); idle(ui); ui.latch = true; if (stripOf(ctx.f, ui.actor).includes(pick.entry) && rowEnabled(ctx, ui, pick.entry)) ui.entry = pick.entry; return NONE }
  if (pick.kind === 'entry') {
    if (!rowEnabled(ctx, ui, pick.entry)) return { kind: 'refused', entry: pick.entry } // (a row whose CHOSEN choice cannot be used but another can is focused: the hold refuses, Left / Right reach the usable one)
    ui.entry = pick.entry; idle(ui)
    return NONE
  }
  const sh = shipOf(ctx.f, pick.ship)
  if (!sh || sh.status !== 'in' || sh.id === ui.actor || !targetsOf(sh.stats).includes(pick.part)) return NONE
  ui.target = { ship: pick.ship, part: pick.part }; idle(ui)
  if (ui.entry !== 'cannons' && stripOf(ctx.f, ui.actor).includes('cannons') && usable(ctx, ui, 'cannons')) ui.entry = 'cannons'
  return NONE
}

/** What the outcome panel's rows did: nothing yet, or the row held. */
export type OutcomeResult = 'none' | 'take' | 'letgo' | 'continue' | 'again'
/** One tick of the outcome panel (Q585): rows held like the strip's (the list starts latched: a Cross still down from the last shot picks nothing). */
export function stepOutcomeList(ui: Pick<AimUi, 'out'>, ending: 'continue' | 'loot' | 'again', inp: ListInput, dt: number): OutcomeResult {
  const r = stepList(ui.out, outcomeRows(ending), inp, dt)
  return r.kind === 'picked' ? (r.row.id as OutcomeResult) : 'none'
}
