// Q497, the targeting panel's selection, PURE (no engine, no DOM): which ship and part are aimed at (the pad walks the labels by screen position, src/sim/aimGrid.ts), which strip row is chosen (Cannons, Brace, Patch, Hail, Yield, then Back to the helm: the D-pad / arrow keys step
// through them and SKIP greyed ones; the left stick / W A S D walk the labels; L1 / R1 are unused; with Cannons in focus the D-pad / arrow keys left / right step the ammunition round and round), and the DO: every row is chosen by a HOLD of Cross (Pavel 2026-11-20: a ring on the focused row fills like the Interact hold; mouse / touch: press and hold a row), never a press.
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
import { AMMOS, ENTRIES, weaponsOf, type Ammo, type EntryId } from './weapons.ts'

export interface AimUi {
  /** The acting ship (stage 1: always the player's first ship; Q499 switches it). */
  actor: ShipId
  /** The ship and part aimed at. */
  target: { ship: ShipId; part: Part }
  /** The chosen strip row (an entry, or the last row, Back to the helm) and the cannons' ammunition. */
  entry: StripId
  ammo: Ammo
  /** The "Give up the fight?" question is up (two hold rows: `ask.focus` 0 = Yield, 1 = Fight on, the start). */
  confirm: boolean
  ask: HoldList
  /** Seconds the DO has been held, and whether a finished hold / refusal must be released before the next. */
  hold: number
  latch: boolean
  /** The outcome panel's rows (Take their cargo / Let them go, or one row): the focus and the hold (src/sim/holdList.ts). */
  out: HoldList
}
/** A strip row: an entry, or the panel's last row (Q585). */
export type StripId = EntryId | 'leave'
/** `fightOn` false = the panel is open on a pirate before any shot: Brace, Patch and Yield have nothing to do yet (refused with 'noFight'). */
export interface AimCtx { f: Fight; poses: Poses; grid: readonly GridSlot[]; /** The player's coins (the Yield description says what a yield would cost). */ coins?: number; fightOn?: boolean; /** The strip's columns (1 on a desktop, 2 on touch: the D-pad then moves in all four directions). */ cols?: 1 | 2; /** The developer overrides (Q586 seam). */ dev?: DevOverrides }

/** What the player pressed this frame (Pavel 2026-11-20): `target` = the left stick / W A S D (a screen direction over the target labels), `act` = the D-pad / arrow keys (the action strip: up / down step it, greyed entries skipped; left / right too on a two-column strip; on Cannons left / right change the ammunition; in the Yield question every direction steps the focus), `hold` = Cross is down (a held mouse button / finger on the focused strip row counts); `press` / `pointerRow` = the question's rows, as `ListInput` (src/sim/holdList.ts). */
export interface UiInput { target?: Dir; act?: Dir; hold: boolean; press?: number; pointerRow?: number }
export const NO_INPUT: UiInput = { hold: false }
/** What a click or tap hit. 'ammo' is one of the Cannons row's arrows (dir -1 = left); 'row' is row `i` of the Yield question or the outcome panel (a press focuses it: the hold is the caller's `ListInput`). Holding a strip row is the caller's `hold` (it picks the row first). */
export type AimPick = { kind: 'entry'; entry: StripId } | { kind: 'label'; ship: ShipId; part: Part } | { kind: 'ammo'; dir: -1 | 1 } | { kind: 'row'; i: number }
/** What the caller has to do: nothing, run an action, close the panel (Back to the helm), or say a chosen row cannot be used now (a sound only: the reason is on its row). */
export type UiResult = { kind: 'none' } | { kind: 'do'; action: FightAction } | { kind: 'close' } | { kind: 'refused'; entry: StripId }
const NONE: UiResult = { kind: 'none' }
const wrap = (i: number, n: number): number => ((i % n) + n) % n

/** The strip's rows for `actor`: the weapons it carries, then Brace, Patch, Hail, Yield, then Back to the helm (Q585: always last). */
export function stripOf(f: Fight, actor: ShipId): StripId[] {
  const me = shipOf(f, actor)
  return [...ENTRIES.filter((e) => e !== 'cannons' || (me !== undefined && weaponsOf(me.who, me.vessel).includes('cannons'))), 'leave']
}
/** The action a row does with the current choice (undefined: a weapon with no ship to aim at, and Back to the helm, which is no action). */
export function entryAction(ui: AimUi, entry: StripId): FightAction | undefined {
  if (entry === 'leave') return undefined
  if (entry === 'cannons') return { ship: ui.actor, kind: 'fire', weapon: 'cannons', ammo: ui.ammo, target: ui.target.ship, part: ui.target.part }
  if (entry === 'hail') return { ship: ui.actor, kind: 'hail', target: ui.target.ship }
  return { ship: ui.actor, kind: entry }
}
/** Whether a row can be used now, and why not (`reason` / `left` is what the greyed row says). Back to the helm always can. */
export function entryState(ctx: AimCtx, ui: AimUi, entry: StripId): Can {
  if (entry === 'leave') return { ok: true }
  const a = entryAction(ui, entry)
  if (ctx.fightOn === false && (entry === 'brace' || entry === 'patch' || entry === 'yield')) return { ok: false, reason: 'noFight' }
  return a ? canDo(ctx.f, a, ctx.poses, { dev: ctx.dev }) : { ok: false, reason: 'noTarget' }
}
export const usable = (ctx: AimCtx, ui: AimUi, entry: StripId): boolean => entryState(ctx, ui, entry).ok

/** The ship aimed at first: the nearest hostile one still in the fight, else the nearest other ship. */
function firstTarget(f: Fight, actor: ShipId, poses: Poses): ShipId | undefined {
  const me = poses[actor], d = (s: ShipId): number => (me && poses[s] ? Math.hypot(poses[s]!.x - me.x, poses[s]!.z - me.z) : Infinity)
  const foes = foesOf(f, actor), pool = foes.length ? foes : targetShips(f, actor)
  return [...pool].sort((a, b) => d(a.id) - d(b.id))[0]?.id
}

/** The question's rows (Q585): Yield (its description is the question: what a yield costs) and Fight on. */
export function questionRows(): HoldRow[] {
  return [
    { id: 'yield', label: battleText('confirmYes'), enabled: true, desc: battleText('confirmYield', { pct: Math.round(TUNING.money.yieldShare * 100) }) },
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
  const ui: AimUi = { actor, target: { ship, part: 'hull' }, entry: 'cannons', ammo, confirm: false, ask: newAsk(), hold: 0, latch: false, out: newHoldList() }
  const strip = stripOf(ctx.f, actor)
  ui.entry = strip.find((e) => e !== 'yield' && e !== 'leave' && usable(ctx, ui, e)) ?? 'leave'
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
  if (ui.confirm && ui.entry !== 'yield') ui.confirm = false
}

/** The ammunition `dir` steps from `a`, round and round (left on the first goes to the last, right on the last to the first). */
export const stepAmmo = (a: Ammo, dir: -1 | 1): Ammo => AMMOS[wrap(AMMOS.indexOf(a) + dir, AMMOS.length)]!

/** The row the D-pad lands on: one column: up / previous, down / next (wrapping), greyed rows skipped; two columns (Cannons, when on the strip, has a row of its own; the rest stand two by two; Back to the helm has the last row to itself): up / down move by a row, left / right by one cell, until a usable row (no wrap); the same row when none is. Left / right on Cannons are the ammunition's, not a move; on Back to the helm they do nothing. */
function stepEntry(ctx: AimCtx, ui: AimUi, dir: Dir): StripId {
  const strip = stripOf(ctx.f, ui.actor), n = strip.length, i0 = strip.indexOf(ui.entry), cols = ctx.cols ?? 1
  if (cols === 1) {
    if (dir === 'left' || dir === 'right') return ui.entry
    return strip[stepFocus(n, i0, dir === 'down' ? 1 : -1, (i) => usable(ctx, ui, strip[i]!))] ?? ui.entry
  }
  const lv = strip[n - 1] === 'leave' ? n - 1 : -1, m = lv >= 0 ? lv : n // (m = the rows of the grid, without the last row)
  const off = strip[0] === 'cannons' ? 1 : 0
  const row = (i: number): number => (i < off ? i : off + ((i - off) >> 1)), col = (i: number): number => (i < off ? 0 : (i - off) & 1)
  const at = (r: number, c: number): number => (r < off ? r : off + (r - off) * 2 + c)
  if (i0 === lv) { // Back to the helm: up goes to the first usable row above, its left column first, else its right one (Q585 review: Patch / Yield usable alone must stay reachable by pad)
    if (dir !== 'up') return ui.entry
    for (let r = row(m - 1); r >= 0; r--) for (const c of [0, 1]) { if (r < off && c === 1) continue; const i = at(r, c); if (i < m && usable(ctx, ui, strip[i]!)) return strip[i]! }
    return ui.entry
  }
  if (i0 < off && (dir === 'left' || dir === 'right')) return ui.entry
  const c = col(i0)
  if (dir === 'left' || dir === 'right') { const i = at(row(i0), dir === 'left' ? 0 : 1); return i !== i0 && i < m && usable(ctx, ui, strip[i]!) ? strip[i]! : ui.entry }
  const d = dir === 'down' ? 1 : -1
  for (let r = row(i0) + d; r >= 0; r += d) {
    const i = at(r, c)
    if (i >= m) return lv >= 0 ? strip[lv]! : ui.entry
    if (usable(ctx, ui, strip[i]!)) return strip[i]!
  }
  return ui.entry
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
      ui.confirm = false; ui.entry = 'yield'; holdOff(ui)
      return r.row.id === 'yield' ? { kind: 'do', action: { ship: ui.actor, kind: 'yield' } } : NONE
    }
    return NONE
  }
  if ((inp.act === 'left' || inp.act === 'right') && ui.entry === 'cannons') ui.ammo = stepAmmo(ui.ammo, inp.act === 'left' ? -1 : 1)
  else if (inp.act) ui.entry = stepEntry(ctx, ui, inp.act)
  if (inp.target && ui.entry === 'cannons') ui.target = neighbour(ctx.grid, ui.target, inp.target, goneSlot(ctx))
  if (!inp.hold) { idle(ui); ui.latch = false; return NONE }
  if (ui.latch) return NONE
  const a = entryAction(ui, ui.entry), r = stepHold(ui, true, ui.entry === 'leave' || (!!a && usable(ctx, ui, ui.entry)), dt, TUNING.holdList.hold) // (the shared hold: src/sim/holdList.ts)
  if (r === 'refused') return { kind: 'refused', entry: ui.entry }
  if (r !== 'done') return NONE
  if (ui.entry === 'leave') return { kind: 'close' }
  if (ui.entry === 'yield') { ui.confirm = true; ui.ask = newAsk(); return NONE } // (the hold opened the question: the same hold does not also pick a row)
  return a ? { kind: 'do', action: a } : NONE
}

/** A click or a tap: a strip row chooses it (a greyed one is refused and not chosen; Yield only focuses: HOLDING it opens its question), an ammunition arrow steps the ammunition (and chooses Cannons when it can be used), a label aims there (and picks Cannons when the chosen row takes no target and Cannons can be used). Holding a row is the caller's `hold` (it picks the row first); the question's and the outcome's rows are the caller's `ListInput`. */
export function pickUi(ui: AimUi, ctx: AimCtx, pick: AimPick): UiResult {
  normalizeUi(ui, ctx)
  if (ui.confirm || pick.kind === 'row') return NONE
  if (pick.kind === 'ammo') { ui.ammo = stepAmmo(ui.ammo, pick.dir); if (stripOf(ctx.f, ui.actor).includes('cannons') && usable(ctx, ui, 'cannons')) { ui.entry = 'cannons'; idle(ui) } return NONE }
  if (pick.kind === 'entry') {
    if (!usable(ctx, ui, pick.entry)) return { kind: 'refused', entry: pick.entry }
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
