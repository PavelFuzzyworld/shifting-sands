// A Standoff as it is played on screen (Q376): the rules' state (src/sim/battle.ts: the truth, already resolved), the state the screen SHOWS (it follows the show beat by beat: a sail falls when the ball lands, not before),
// the selection (src/sim/battleUi.ts) and the show being played (src/sim/battleShow.ts). The phases: 'aim' (the Sighting: the player chooses), 'show' (the shots play, skippable), 'over' (the outcome stays on screen).
// Pure (no engine, no DOM); the glue is src/main.ts, the picture src/render/battleView.ts and src/ui/battle.ts.
import type { BattleTextId } from '../content/battle.ts'
import { battleText } from '../content/battle.ts'
import { applyAction, endPlayerTurn, newBattle, otherSide, type Action, type BattleEvent, type BattleState, type Outcome, type Part, type Reason, type Side } from './battle.ts'
import type { Vessel } from './vessel.ts'
import { newBattleUi, normalizeUi, type BattleUi } from './battleUi.ts'
import { newShow, showDone, stepShow, type Beat, type Show } from './battleShow.ts'
import type { HullKind } from './hulls.ts'
import { TUNING } from './tuning.ts'

export type RunPhase = 'aim' | 'show' | 'over'
export interface BattleRun {
  /** The rules' state: always ahead of the screen while a show plays. */
  s: BattleState
  /** What the screen shows (a copy that follows the show). */
  shown: BattleState
  ui: BattleUi
  phase: RunPhase
  show?: Show
  /** Beats of the show whose result is on the screen (shots: after the ball landed; the others when they start). */
  applied: number
  /** Seconds of presentation (the world clock is frozen): the crews' clips, the sinking, the highlight's pulse. */
  t: number
  /** A ship that went down and when (`t`): the view sinks it over a few seconds. */
  sunk?: { side: Side; at: number }
  /** The last thing that happened, for the caption (set per beat). */
  line: string
  /** How the outcome screen closes: 'again' (the test scenes: start over), 'continue' (one button: the world goes on) or 'loot' (Take their cargo / Let them go; src/sim/encounter.ts). */
  ending: 'again' | 'continue' | 'loot'
}

const clone = (s: BattleState): BattleState => structuredClone(s)

/** A new Standoff against a pirate ship of `kind`; `from` = a saved or prepared state (the near-win / near-loss scenes). */
export function newRun(seed: number, kind: HullKind, from?: BattleState, playerHull?: number, playerCrew?: number, vessel?: Vessel): BattleRun {
  const s = from ?? newBattle(seed, kind, playerHull, playerCrew, vessel)
  const run: BattleRun = { s, shown: clone(s), ui: newBattleUi(), phase: s.over ? 'over' : 'aim', applied: 0, t: 0, line: '', ending: 'again' }
  normalizeUi(run.ui, s)
  return run
}

const who = (side: Side): string => battleText(side === 'player' ? 'sideYou' : 'sideThem')
const partName = (p: Part): string => battleText(p === 'hull' ? 'partHull' : p === 'sails' ? 'partSails' : p === 'gun' ? 'partGun' : 'partCrew')

/** The result of one event on the screen's copy of the state (a shot's damage, a sail lost, a brace, whose turn it is). Orders and the guns' `fired` counters are not followed: the screen resyncs at the end of the show. */
export function applyVisual(shown: BattleState, e: BattleEvent): void {
  const K = TUNING.battle
  if (e.kind === 'shot') {
    shown.ships[e.by].fired++
    if (!e.hit) return
    const foe = shown.ships[otherSide(e.by)]
    if (e.part === 'hull') { foe.hull = Math.max(0, foe.hull - e.damage); foe.morale = Math.max(0, foe.morale - K.hullHitMorale) }
    else if (e.part === 'sails' && e.sail !== undefined) foe.sailHp[e.sail] = Math.max(0, foe.sailHp[e.sail]! - e.damage)
    else if (e.part === 'gun') foe.guns = Math.max(0, foe.guns - 1)
    else if (e.part === 'crew') { foe.crew = Math.max(0, foe.crew - 1); foe.morale = Math.max(0, foe.morale - K.crewLostMorale) }
  } else if (e.kind === 'brace') shown.ships[e.by].braced = true
  else if (e.kind === 'patch') { const me = shown.ships[e.by]; me.hull = Math.min(me.hullMax, me.hull + e.healed); me.patched = true }
  else if (e.kind === 'turn') { shown.turn = e.side; shown.turnNo = e.turnNo }
  else if (e.kind === 'end') shown.over = e.outcome
}

/** The words of a beat's result ("Pirates: a sail is gone"). */
export function beatLine(e: BattleEvent): string {
  if (e.kind === 'shot') {
    const v = { who: who(e.by), part: partName(e.part).toLowerCase() }
    if (!e.hit) return battleText('miss', v)
    if (e.effect === 'sunk') return battleText('hullSunk', { who: who(otherSide(e.by)) })
    const foe = who(otherSide(e.by))
    if (e.effect) return battleText(e.effect === 'sailLost' ? 'sailLost' : e.effect === 'sailTorn' ? 'sailTorn' : e.effect === 'gunSilenced' ? 'gunSilenced' : 'crewOverboard', { who: foe })
    return battleText(e.crit ? 'crit' : 'hit', v)
  }
  if (e.kind === 'brace') return battleText('braced', { who: who(e.by) })
  if (e.kind === 'patch') return battleText('patched', { who: who(e.by) })
  if (e.kind === 'hail') return battleText(e.success ? 'hailWon' : 'hailFailed')
  if (e.kind === 'yield') return battleText(e.by === 'player' ? 'lostYielded' : 'wonYielded')
  if (e.kind === 'end') return outcomeText(e.outcome)
  return ''
}

/** The outcome in words. */
export function outcomeId(o: Outcome): BattleTextId {
  if (o.winner === null) return 'drawn'
  if (o.winner === 'player') return o.how === 'sunk' ? 'wonSunk' : 'wonYielded'
  return o.how === 'sunk' ? 'lostSunk' : 'lostYielded'
}
export const outcomeText = (o: Outcome): string => battleText(outcomeId(o))

/** The top bar's words: the outcome once over; during a show the result of the beat on screen (else whose turn it is); else "Your turn". */
export function captionOf(run: BattleRun): string {
  if (run.phase === 'over' && run.s.over) return outcomeText(run.s.over)
  if (run.phase === 'show') return run.line || battleText(run.shown.turn === 'player' ? 'yourTurn' : 'theirTurn')
  return battleText('yourTurn')
}

/** Why an action was refused, in words (the toast). */
export const reasonText = (r: Reason): string => battleText(`reason${r[0]!.toUpperCase()}${r.slice(1)}` as BattleTextId)

function begin(run: BattleRun, events: BattleEvent[]): void {
  run.show = newShow(events)
  run.phase = 'show'
  run.applied = 0
  run.line = ''
  run.ui.confirm = false
  run.ui.armed = false
}

/** The player does `a` (Fire, Brace, Patch, Hail, Yield) in the Sighting; the show of what it did starts. Refused: nothing changes. */
export function playerAct(run: BattleRun, a: Action): { ok: true } | { ok: false; reason: Reason } {
  if (run.phase !== 'aim') return { ok: false, reason: run.s.over ? 'over' : 'notYourTurn' }
  const r = applyAction(run.s, a)
  if (!r.ok) return { ok: false, reason: r.reason ?? 'notYourTurn' }
  begin(run, r.events)
  run.shown.orders = run.s.orders
  return { ok: true }
}

/** The player ends the turn: the pirates answer, the show plays all of it. */
export function playerEnd(run: BattleRun): void {
  if (run.phase !== 'aim') return
  begin(run, endPlayerTurn(run.s))
}

export interface RunStep { started: Beat[]; /** Beats whose result just reached the screen (a shot's landing). */ impacts: Beat[]; /** The show was skipped: play no effects, only keep the state. */ skipped: boolean }

/** Advances the presentation clock; plays the show (`skip` jumps to its end). */
export function stepRun(run: BattleRun, dt: number, skip = false): RunStep {
  run.t += dt
  const out: RunStep = { started: [], impacts: [], skipped: false }
  const sh = run.show
  if (run.phase !== 'show' || !sh) return out
  const { started } = stepShow(sh, dt, skip)
  out.started = started
  out.skipped = skip
  for (const b of started) run.line = b.event.kind === 'shot' || b.event.kind === 'turn' ? '' : beatLine(b.event) // (a shot's result comes when the ball lands; a turn marker shows whose turn it is)
  while (run.applied < sh.started) {
    const b = sh.beats[run.applied]!
    if (b.event.kind === 'shot' && sh.t < b.at + (b.impact ?? 0) - 1e-9) break // the ball is still flying
    applyVisual(run.shown, b.event)
    if (b.event.kind === 'shot' && b.event.effect === 'sunk') run.sunk = { side: otherSide(b.event.by), at: run.t }
    if (b.event.kind === 'shot') run.line = beatLine(b.event)
    out.impacts.push(b)
    run.applied++
  }
  if (showDone(sh)) {
    run.show = undefined
    run.shown = clone(run.s)
    run.phase = run.s.over ? 'over' : 'aim'
    normalizeUi(run.ui, run.s)
  }
  return out
}

/** A part's condition 0..1 on a ship's screen state (the label's bar). */
export function partCondition(s: BattleState, side: Side, part: Part): number {
  const sh = s.ships[side]
  if (part === 'hull') return sh.hullMax ? sh.hull / sh.hullMax : 0
  if (part === 'sails') return sh.sailHp.length ? sh.sailHp.reduce((a, b) => a + b, 0) / (sh.sailHp.length * TUNING.battle.sailHp) : 0
  if (part === 'gun') return sh.gunsMax ? sh.guns / sh.gunsMax : 0
  return sh.crewMax ? sh.crew / sh.crewMax : 0
}
