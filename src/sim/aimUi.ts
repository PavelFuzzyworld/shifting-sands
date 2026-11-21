// Q497, the targeting panel's selection, PURE (no engine, no DOM): which ship and part are aimed at (the pad walks the labels by screen position, src/sim/aimGrid.ts), which strip entry is chosen (Cannons, Brace, Patch, Hail, Yield: the D-pad / arrow keys step
// through them and SKIP greyed ones; the left stick / W A S D walk the labels; L1 / R1 are unused; with Cannons in focus the D-pad / arrow keys left / right step the ammunition round and round), and the DO: FIRE / DO is a HOLD of Cross (Pavel 2026-11-20: a ring on the focused row fills like the Interact hold; mouse / touch: press and hold a row), not a press. Yield keeps its
// "Give up the fight?" question (a press opens it; Left / Right choose, Cross does the highlighted one). Circle / Square close the panel. The caller runs the returned action through `act` (src/sim/fight.ts).
import type { Part } from './battle.ts'
import { canDo, foesOf, shipOf, targetShips, type Can, type Fight, type FightAction, type Poses, type ShipId } from './fight.ts'
import { neighbour, type Dir, type GridSlot } from './aimGrid.ts'
import { targetsOf } from './fightRules.ts'
import { TUNING } from './tuning.ts'
import { AMMOS, ENTRIES, needsTarget, weaponsOf, type Ammo, type EntryId } from './weapons.ts'

export interface AimUi {
  /** The acting ship (stage 1: always the player's first ship; Q499 switches it). */
  actor: ShipId
  /** The ship and part aimed at. */
  target: { ship: ShipId; part: Part }
  /** The chosen strip entry and the cannons' ammunition. */
  entry: EntryId
  ammo: Ammo
  /** The "Give up the fight?" question is up; which of its two buttons is highlighted (0 = Yield, 1 = Fight on, the start). */
  confirm: boolean
  ask: 0 | 1
  /** Seconds the DO has been held, and whether a finished hold / refusal must be released before the next. */
  hold: number
  latch: boolean
  /** The two-button outcome screen (Take their cargo / Let them go): the highlighted one and whether it was chosen once (the next Cross does it). */
  out: { sel: 0 | 1; armed: boolean }
}
/** `fightOn` false = the panel is open on a pirate before any shot: Brace, Patch and Yield have nothing to do yet (refused with 'noFight'). */
export interface AimCtx { f: Fight; poses: Poses; grid: readonly GridSlot[]; /** The player's coins (the Yield description says what a yield would cost). */ coins?: number; fightOn?: boolean; /** The strip's columns (1 on a desktop, 2 on touch: the D-pad then moves in all four directions). */ cols?: 1 | 2 }

/** What the player pressed this frame (Pavel 2026-11-20): `target` = the left stick / W A S D (a screen direction over the target labels), `act` = the D-pad / arrow keys (the action strip: up / down step it, greyed entries skipped; left / right too on a two-column strip; on Cannons left / right change the ammunition), `select` = Cross just pressed, `hold` = Cross is down, `back` = Circle, `close` = Square / F. */
export interface UiInput { target?: Dir; act?: Dir; select: boolean; hold: boolean; back: boolean; close: boolean }
export const NO_INPUT: UiInput = { select: false, hold: false, back: false, close: false }
/** What a click or tap hit. 'ammo' is one of the Cannons row's arrows (dir -1 = left). Holding a row is the caller's `hold` (it picks the row first). */
export type AimPick = { kind: 'entry'; entry: EntryId } | { kind: 'label'; ship: ShipId; part: Part } | { kind: 'ammo'; dir: -1 | 1 } | { kind: 'close' } | { kind: 'yes' } | { kind: 'no' }
/** What the caller has to do: nothing, run an action, close the panel, or say a chosen entry cannot be used now (a sound only: the reason is on its row). */
export type UiResult = { kind: 'none' } | { kind: 'do'; action: FightAction } | { kind: 'close' } | { kind: 'refused'; entry: EntryId }
const NONE: UiResult = { kind: 'none' }
const wrap = (i: number, n: number): number => ((i % n) + n) % n

/** The strip's entries for `actor`: the weapons it carries, then Brace, Patch, Hail, Yield. */
export function stripOf(f: Fight, actor: ShipId): EntryId[] {
  const me = shipOf(f, actor)
  return ENTRIES.filter((e) => e !== 'cannons' || (me !== undefined && weaponsOf(me.who, me.vessel).includes('cannons')))
}
/** The action an entry does with the current choice (undefined: a weapon with no ship to aim at). */
export function entryAction(ui: AimUi, entry: EntryId): FightAction | undefined {
  if (entry === 'cannons') return { ship: ui.actor, kind: 'fire', weapon: 'cannons', ammo: ui.ammo, target: ui.target.ship, part: ui.target.part }
  if (entry === 'hail') return { ship: ui.actor, kind: 'hail', target: ui.target.ship }
  return { ship: ui.actor, kind: entry }
}
/** Whether an entry can be used now, and why not (`reason` / `left` is what the greyed row says). */
export function entryState(ctx: AimCtx, ui: AimUi, entry: EntryId): Can {
  const a = entryAction(ui, entry)
  if (ctx.fightOn === false && (entry === 'brace' || entry === 'patch' || entry === 'yield')) return { ok: false, reason: 'noFight' }
  return a ? canDo(ctx.f, a, ctx.poses) : { ok: false, reason: 'noTarget' }
}
export const usable = (ctx: AimCtx, ui: AimUi, entry: EntryId): boolean => entryState(ctx, ui, entry).ok

/** The ship aimed at first: the nearest hostile one still in the fight, else the nearest other ship. */
function firstTarget(f: Fight, actor: ShipId, poses: Poses): ShipId | undefined {
  const me = poses[actor], d = (s: ShipId): number => (me && poses[s] ? Math.hypot(poses[s]!.x - me.x, poses[s]!.z - me.z) : Infinity)
  const foes = foesOf(f, actor), pool = foes.length ? foes : targetShips(f, actor)
  return [...pool].sort((a, b) => d(a.id) - d(b.id))[0]?.id
}

/** A fresh panel for `actor` (`ammo` = the ammunition the player chose last: it sticks from one opening to the next): the nearest foe's hull aimed at, the first usable entry chosen (else Yield's neighbour: the first entry). */
export function newAimUi(ctx: AimCtx, actor: ShipId = 'you:0', ammo: Ammo = 'round'): AimUi {
  const ship = firstTarget(ctx.f, actor, ctx.poses) ?? actor
  const ui: AimUi = { actor, target: { ship, part: 'hull' }, entry: 'cannons', ammo, confirm: false, ask: 1, hold: 0, latch: false, out: { sel: 0, armed: false } }
  const strip = stripOf(ctx.f, actor)
  ui.entry = strip.find((e) => e !== 'yield' && usable(ctx, ui, e)) ?? strip[0] ?? 'yield'
  return ui
}

/** Keeps the choice valid: a target ship that left the fight hands the aim to the nearest other one, a part that is gone goes back to the hull, the entry must be on the strip. */
export function normalizeUi(ui: AimUi, ctx: AimCtx): void {
  const t = shipOf(ctx.f, ui.target.ship)
  if (!t || t.status !== 'in' || t.id === ui.actor) { const s = firstTarget(ctx.f, ui.actor, ctx.poses); if (s) ui.target = { ship: s, part: 'hull' } }
  const t2 = shipOf(ctx.f, ui.target.ship)
  if (t2 && !targetsOf(t2.stats).includes(ui.target.part)) ui.target.part = 'hull'
  const strip = stripOf(ctx.f, ui.actor)
  if (!strip.includes(ui.entry)) ui.entry = strip[0] ?? 'yield'
  if (ui.confirm && ui.entry !== 'yield') ui.confirm = false
}

/** The ammunition `dir` steps from `a`, round and round (left on the first goes to the last, right on the last to the first). */
export const stepAmmo = (a: Ammo, dir: -1 | 1): Ammo => AMMOS[wrap(AMMOS.indexOf(a) + dir, AMMOS.length)]!

/** The entry the D-pad lands on: one column: up / previous, down / next (wrapping), greyed entries skipped; two columns (Cannons, when on the strip, has a row of its own; the rest stand two by two): up / down move by a row, left / right by one cell, until a usable entry (no wrap); the same entry when none is. Left / right on Cannons are the ammunition's, not a move. */
function stepEntry(ctx: AimCtx, ui: AimUi, dir: Dir): EntryId {
  const strip = stripOf(ctx.f, ui.actor), n = strip.length, i0 = strip.indexOf(ui.entry), cols = ctx.cols ?? 1
  if (cols === 1) {
    if (dir === 'left' || dir === 'right') return ui.entry
    const d = dir === 'down' ? 1 : -1
    for (let k = 1; k <= n; k++) { const e = strip[wrap(i0 + d * k, n)]!; if (usable(ctx, ui, e)) return e }
    return ui.entry
  }
  const off = strip[0] === 'cannons' ? 1 : 0
  const row = (i: number): number => (i < off ? i : off + ((i - off) >> 1)), col = (i: number): number => (i < off ? 0 : (i - off) & 1)
  const at = (r: number, c: number): number => (r < off ? r : off + (r - off) * 2 + c)
  if (i0 < off && (dir === 'left' || dir === 'right')) return ui.entry
  const c = col(i0)
  if (dir === 'left' || dir === 'right') { const i = at(row(i0), dir === 'left' ? 0 : 1); return i !== i0 && i < n && usable(ctx, ui, strip[i]!) ? strip[i]! : ui.entry }
  const d = dir === 'down' ? 1 : -1
  for (let r = row(i0) + d; r >= 0; r += d) {
    const i = at(r, c)
    if (i >= n) break
    if (usable(ctx, ui, strip[i]!)) return strip[i]!
  }
  return ui.entry
}
const idle = (ui: AimUi): void => { ui.hold = 0 }
/** Steps back from the Yield question (Circle, Fight on). */
const disarm = (ui: AimUi): void => { ui.confirm = false; ui.ask = 1 }
/** How far the DO hold has got, 0..1 (the fill). */
export const holdShare = (ui: AimUi): number => Math.max(0, Math.min(1, ui.hold / TUNING.battle.holdDo))

/** Is the part skipped by the pad (a gone one keeps its label but cannot be aimed at)? */
const goneSlot = (ctx: AimCtx) => (s: GridSlot): boolean => { const sh = shipOf(ctx.f, s.ship); return !sh || sh.status !== 'in' || !targetsOf(sh.stats).includes(s.part) }

/** One tick of the pad / keys on the panel. `dt` = the seconds since the last tick (the hold fills with it). */
export function stepUi(ui: AimUi, ctx: AimCtx, inp: UiInput, dt: number): UiResult {
  normalizeUi(ui, ctx)
  if (ui.confirm) { // the question: Left / Right between Yield and Fight on, Cross does the highlighted one, Circle = Fight on
    idle(ui)
    if (inp.hold || inp.select) ui.latch = true
    if (inp.back) { disarm(ui); return NONE }
    const lr = inp.act ?? inp.target
    if (lr === 'left' || lr === 'right') ui.ask = ui.ask === 0 ? 1 : 0
    if (inp.select) { if (ui.ask === 0) { disarm(ui); return { kind: 'do', action: { ship: ui.actor, kind: 'yield' } } } disarm(ui) }
    return NONE
  }
  if (inp.back || inp.close) { idle(ui); ui.latch = inp.hold; return { kind: 'close' } }
  if ((inp.act === 'left' || inp.act === 'right') && ui.entry === 'cannons') ui.ammo = stepAmmo(ui.ammo, inp.act === 'left' ? -1 : 1)
  else if (inp.act) ui.entry = stepEntry(ctx, ui, inp.act)
  if (inp.target && needsTarget(ui.entry)) ui.target = neighbour(ctx.grid, ui.target, inp.target, goneSlot(ctx))
  if (!inp.hold) { idle(ui); ui.latch = false; return NONE }
  if (ui.latch) return NONE
  if (ui.entry === 'yield' && usable(ctx, ui, 'yield')) { ui.latch = true; ui.confirm = true; ui.ask = 1; return NONE }
  const a = entryAction(ui, ui.entry)
  if (!a || !usable(ctx, ui, ui.entry)) { ui.latch = true; idle(ui); return { kind: 'refused', entry: ui.entry } } // (one refusal per press: the reason is on the row)
  ui.hold += dt
  if (ui.hold >= TUNING.battle.holdDo) { ui.hold = 0; ui.latch = true; return { kind: 'do', action: a } }
  return NONE
}

/** A click or a tap: a strip entry chooses it (a greyed one is refused and not chosen; Yield opens its question), an ammunition arrow steps the ammunition (and chooses Cannons when it can be used), a label aims there (and picks Cannons when the chosen entry takes no target and Cannons can be used), Yes / No answer the question, X closes. Holding a row is the caller's `hold` (it picks the row first). */
export function pickUi(ui: AimUi, ctx: AimCtx, pick: AimPick): UiResult {
  normalizeUi(ui, ctx)
  if (pick.kind === 'close') return { kind: 'close' }
  if (pick.kind === 'yes') { if (!ui.confirm) return NONE; disarm(ui); return { kind: 'do', action: { ship: ui.actor, kind: 'yield' } } }
  if (pick.kind === 'no') { disarm(ui); return NONE }
  if (ui.confirm) return NONE
  if (pick.kind === 'ammo') { ui.ammo = stepAmmo(ui.ammo, pick.dir); if (stripOf(ctx.f, ui.actor).includes('cannons') && usable(ctx, ui, 'cannons')) { ui.entry = 'cannons'; idle(ui) } return NONE }
  if (pick.kind === 'entry') {
    if (pick.entry === 'yield') { if (!usable(ctx, ui, 'yield')) return { kind: 'refused', entry: 'yield' }; ui.entry = 'yield'; ui.confirm = true; ui.ask = 1; return NONE }
    if (!usable(ctx, ui, pick.entry)) return { kind: 'refused', entry: pick.entry }
    ui.entry = pick.entry; idle(ui)
    return NONE
  }
  const sh = shipOf(ctx.f, pick.ship)
  if (!sh || sh.status !== 'in' || sh.id === ui.actor || !targetsOf(sh.stats).includes(pick.part)) return NONE
  ui.target = { ship: pick.ship, part: pick.part }; idle(ui)
  if (!needsTarget(ui.entry) && stripOf(ctx.f, ui.actor).includes('cannons') && usable(ctx, ui, 'cannons')) ui.entry = 'cannons'
  return NONE
}

/** What the outcome screen's buttons did: nothing yet, the first button (Take their cargo, or Continue / Again) or the second (Let them go). */
export type OutcomeResult = 'none' | 'yes' | 'no'
/** One tick of the pad / keys on the outcome screen: `loot` = the two-button screen (Left / Right move the highlight, Cross chooses and a second Cross does it, Circle steps back); one button (Continue / Again): Cross accepts. */
export function stepOutcome(ui: Pick<AimUi, 'out'>, loot: boolean, inp: { move?: Dir; select: boolean; back: boolean }): OutcomeResult {
  if (!loot) return inp.select ? 'yes' : 'none'
  const o = ui.out
  if (inp.back) { o.armed = false; return 'none' }
  if (inp.move === 'left' || inp.move === 'right') { o.sel = inp.move === 'left' ? 0 : 1; o.armed = false }
  if (inp.select) { if (!o.armed) { o.armed = true; return 'none' } o.armed = false; return o.sel === 0 ? 'yes' : 'no' }
  return 'none'
}
/** A click or tap on the outcome screen: on the two-button screen the first on a button chooses it and a second on the same one does it; on a one-button screen a tap accepts. */
export function pickOutcome(ui: Pick<AimUi, 'out'>, loot: boolean, pick: 'yes' | 'no' | 'again'): OutcomeResult {
  if (!loot) return pick === 'again' || pick === 'yes' ? 'yes' : 'none'
  const o = ui.out, i = pick === 'no' ? 1 : 0
  if (o.armed && o.sel === i) { o.armed = false; return pick === 'no' ? 'no' : 'yes' }
  o.sel = i as 0 | 1; o.armed = true
  return 'none'
}
