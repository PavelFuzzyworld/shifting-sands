// The Standoff (Q376): a turn-based sea fight between the player's ship and one pirate ship. Pure rules, no engine, no DOM (the view is src/render/battleView.ts, the words are src/content/battle.ts, the numbers TUNING.battle).
// Pavel: "use a VATS system to target frozen enemies, highlight areas to attack ... opponents always do actions after the player. so it's turn-based, with VATS targeting, until someone gives up or dies."
// A turn: the player spends Orders (action points) on Fire (one gun at a chosen PART of the enemy: hull, sails, guns or crew), Brace, Patch, Hail (ask them to give up), Yield (give up), then ends the turn; the enemy
// then plays its plan (`enemyPlan`: deterministic, but its shots roll like the player's) and the next player turn begins. The player always goes first. It ends when a hull sinks, someone yields or is hailed into surrendering,
// or (safety net) both ships have no gun left / the fight runs past TUNING.battle.maxTurns. Every roll comes from `mulberry32(hash("seed:counter"))`, so a fight replays exactly and a reload (saved at the player's turn) cannot re-roll.
// Not in slice 1: helm and colours parts, Break away, the world encounter, the save key (src/sim/battleSave: slice 2).
import { HULLS, type HullKind } from './hulls.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { hashString, mulberry32 } from './rng.ts'
import { TUNING } from './tuning.ts'
import { isShipTier, isVessel, tierOf, type Vessel } from './vessel.ts'

export type Side = 'player' | 'enemy'
/** What a shot can aim at (slice 1): the hull (hits sink the ship), the sails (lost sails make the ship easier to hit), the guns (one is silenced), the crew (one goes overboard: fewer orders, lower morale). */
export type Part = 'hull' | 'sails' | 'gun' | 'crew'
export const PARTS: readonly Part[] = ['hull', 'sails', 'gun', 'crew']
export type ActionKind = 'fire' | 'brace' | 'patch' | 'hail' | 'yield' | 'endTurn'
export interface Action { kind: ActionKind; /** Fire only: the part aimed at. */ part?: Part }
/** Why an action is refused (ids into BATTLE_TEXT as `reason` + Id: src/content/battle.ts). */
export type Reason = 'notYourTurn' | 'noOrders' | 'noGun' | 'noTarget' | 'patched' | 'full' | 'over'

export interface ShipState {
  hull: number; hullMax: number
  /** Hit points of each sail (0 = lost). */
  sailHp: number[]
  /** Working guns (on the side facing the enemy) and how many fired this turn. */
  guns: number; gunsMax: number; fired: number
  crew: number; crewMax: number
  morale: number; moraleMax: number
  /** Orders of a full-crew turn. */
  ordersBase: number
  /** Braced since the start of its own last turn: incoming shots are easier to dodge. */
  braced: boolean
  /** Patched this turn. */
  patched: boolean
}
export interface Outcome { winner: Side | null; how: 'sunk' | 'yielded' | 'drawn' }
export interface BattleState {
  seed: number
  /** Dice rolled so far (the counter of the roll stream). */
  rolls: number
  /** The pirate's hull kind. */
  kind: HullKind
  /** Q497: the player's vessel (an armed tier: shipSmall, ship or shipLarge): its tier row gives the player's hull, guns, sails (its model's) and crew. */
  vessel: Vessel
  /** Whose turn it is, which turn (1 = the first round; it counts rounds, the player's turn starts each), the orders the side to move has left. */
  turn: Side
  turnNo: number
  orders: number
  ships: Record<Side, ShipState>
  over?: Outcome
}

export type Effect = 'sailTorn' | 'sailLost' | 'gunSilenced' | 'crewOverboard' | 'sunk'
/** What happened, in order: the show (src/sim/battleShow.ts) plays these as beats. */
export type BattleEvent =
  | { kind: 'shot'; by: Side; part: Part; /** Which of the shooter's guns (0-based). */ gun: number; chance: number; hit: boolean; crit: boolean; damage: number; effect?: Effect; /** The sail hit (sail effects only). */ sail?: number }
  | { kind: 'brace'; by: Side }
  | { kind: 'patch'; by: Side; healed: number }
  | { kind: 'hail'; by: Side; chance: number; success: boolean }
  | { kind: 'yield'; by: Side }
  | { kind: 'turn'; side: Side; turnNo: number }
  | { kind: 'end'; outcome: Outcome }

export const otherSide = (s: Side): Side => (s === 'player' ? 'enemy' : 'player')
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))

/** Sails of a hull model: its `sail-*` nodes (ship-medium has 2, ship-small 1). */
const sailsOfModel = (model: string): number => Math.max(1, MODEL_FOOTPRINTS[model]?.nodes.filter((n) => n.name.startsWith('sail')).length ?? 1)

const T = (): typeof TUNING.battle => TUNING.battle
const makeShip = (hull: number, orders: number, morale: number, guns: number, sails: number, crew: number): ShipState =>
  ({ hull, hullMax: hull, sailHp: Array.from({ length: sails }, () => T().sailHp), guns, gunsMax: guns, fired: 0, crew, crewMax: crew, morale, moraleMax: morale, ordersBase: orders, braced: false, patched: false })

export const sailsLost = (ship: ShipState): number => ship.sailHp.filter((h) => h <= 0).length
/** Orders of a turn: the full number, 1 less for every `ordersPerCrew` crew lost, never under 1. */
export const ordersOf = (ship: ShipState): number => Math.max(1, ship.ordersBase - Math.floor((ship.crewMax - ship.crew) / T().ordersPerCrew))
/** Guns that can still fire this turn. */
export const shotsReady = (ship: ShipState): number => Math.max(0, ship.guns - ship.fired)

/** A new Standoff against a pirate ship of `kind` (a hull with role 'pirate'); the player's turn, nothing spent. `playerHull` = the hull the player brings (the persistent stat, slice 2; default: whole); `playerCrew` = the crew aboard (Q395: crew scattered by a lost fight are missing until found; default: all; none at all is allowed, the player still fights, with fewer Actions: ordersOf). */
export function newBattle(seed: number, kind: HullKind, playerHull?: number, playerCrew?: number, vessel: Vessel = 'ship'): BattleState {
  const h = HULLS[kind]
  if (h.role !== 'pirate' || !h.fight) throw new Error(`newBattle: ${kind} is not a pirate hull`)
  if (!isShipTier(vessel)) throw new Error(`newBattle: ${vessel} cannot fight`)
  const P = tierOf(vessel), K = T()
  const s: BattleState = {
    seed, rolls: 0, kind, vessel, turn: 'player', turnNo: 1, orders: 0,
    ships: { player: makeShip(P.hull, K.playerOrders, K.playerMorale, P.gunsPerSide, sailsOfModel(P.model), P.work), enemy: makeShip(h.fight.hull, h.fight.orders, h.fight.morale, (h.guns?.length ?? 0) / 2, sailsOfModel(h.model), h.crew.length) },
  }
  if (playerHull !== undefined) s.ships.player.hull = Math.max(1, Math.min(P.hull, Math.round(playerHull)))
  if (playerCrew !== undefined) s.ships.player.crew = Math.max(0, Math.min(P.work, Math.round(playerCrew)))
  s.orders = ordersOf(s.ships.player)
  return s
}

/** Q497: the share of its top speed a ship keeps with `lost` of its `sails` gone: 1 - sailSlow x lost / sails (TUNING.battle.sailSlow 0.4: one of two sails gone = 0.8, every sail gone = 0.6). For pirates and the player alike. */
export const speedMul = (lost: number, sails: number): number => 1 - T().sailSlow * Math.max(0, Math.min(lost, sails)) / Math.max(1, sails)
/** The number of sails a ship model has (its `sail-*` nodes, at least 1). */
export const sailsOfHull = (model: string): number => sailsOfModel(model)

/** The next number in [0, 1) of the fight's dice (deterministic from the seed and the count). */
export function roll(s: BattleState): number { return mulberry32(hashString(`${s.seed}:${s.rolls++}`))() }

/** The parts a shot from `side` can aim at on the other ship right now: the hull always, the sails while one is left, the guns while one works, the crew while someone is aboard. */
export function targetsOf(s: BattleState, side: Side = s.turn): Part[] {
  const foe = s.ships[otherSide(side)]
  const out: Part[] = ['hull']
  if (foe.sailHp.some((h) => h > 0)) out.push('sails')
  if (foe.guns > 0) out.push('gun')
  if (foe.crew > 0) out.push('crew')
  return out
}

/** The chance (whole %) that a shot from `side` hits `part` of the other ship: the part's base, + each lost sail of the target, - Brace, clamped. */
export function hitChance(s: BattleState, side: Side, part: Part): number {
  const foe = s.ships[otherSide(side)]
  return clamp(T().hit[part] + T().sailsLostHit * sailsLost(foe) - (foe.braced ? T().braceCut : 0), T().hitMin, T().hitMax)
}

/** Would `side` give up on its own turn now (the pirates' plan, `enemyPlan`)? Morale at or under `yieldMorale`, or the hull at `yieldHull` of full with morale at half or less; for the PIRATES also no crew left (Q397: a ship with
 *  nobody to work it strikes its colours; the player's ship is never made to yield by this, its captain fights on alone). */
export function wouldYield(s: BattleState, side: Side): boolean {
  const me = s.ships[side], K = T()
  return me.morale <= K.yieldMorale || (me.hull <= me.hullMax * K.yieldHull && me.morale <= me.moraleMax / 2) || (side === 'enemy' && me.crewMax > 0 && me.crew <= 0)
}

/** The chance (whole %) that Hail from `side` makes the other ship surrender: the more morale, hull and crew it has lost, the likelier; CERTAIN (100) when it would give up on its own turn anyway (Q397, Pavel 2026-11-17: two hails at
 *  a pirate with 0 crew failed, then it surrendered at once on its own turn). */
export function hailChance(s: BattleState, side: Side): number {
  const foeSide = otherSide(side), foe = s.ships[foeSide]
  if (wouldYield(s, foeSide)) return 100
  return clamp(Math.round(T().hailMorale * (1 - foe.morale / foe.moraleMax) + T().hailHull * (1 - foe.hull / foe.hullMax) + T().hailCrew * (foe.crewMax > 0 ? 1 - foe.crew / foe.crewMax : 0)), T().hitMin, T().hitMax)
}

export const actionCost = (a: Action): number => (a.kind === 'fire' ? T().cost.fire : a.kind === 'brace' ? T().cost.brace : a.kind === 'patch' ? T().cost.patch : a.kind === 'hail' ? T().cost.hail : 0)

/** Whether `side` can do `a` now (default: the side to move); a refusal says why. */
export function canAct(s: BattleState, a: Action, side: Side = s.turn): { ok: true } | { ok: false; reason: Reason } {
  if (s.over) return { ok: false, reason: 'over' }
  if (side !== s.turn) return { ok: false, reason: 'notYourTurn' }
  const me = s.ships[side]
  if (a.kind === 'endTurn' || a.kind === 'yield') return { ok: true }
  if (a.kind === 'fire') {
    if (shotsReady(me) <= 0) return { ok: false, reason: 'noGun' }
    if (!a.part || !targetsOf(s, side).includes(a.part)) return { ok: false, reason: 'noTarget' }
  }
  if (a.kind === 'patch') {
    if (me.patched) return { ok: false, reason: 'patched' }
    if (me.hull >= me.hullMax) return { ok: false, reason: 'full' }
  }
  if (s.orders < actionCost(a)) return { ok: false, reason: 'noOrders' }
  return { ok: true }
}

function finish(s: BattleState, outcome: Outcome, ev: BattleEvent[]): void {
  s.over = outcome
  ev.push({ kind: 'end', outcome })
}

/** Does `a` for the side to move (`side` must be it): spends the orders, rolls, returns what happened. Refused = `ok: false`, nothing changes. `endTurn` is `endPlayerTurn` / `aiTurn`, not this. */
export function applyAction(s: BattleState, a: Action, side: Side = s.turn): { ok: boolean; reason?: Reason; events: BattleEvent[] } {
  const can = canAct(s, a, side)
  if (!can.ok) return { ok: false, reason: can.reason, events: [] }
  if (a.kind === 'endTurn') return { ok: false, events: [] } // (ending a turn is endPlayerTurn / aiTurn)
  const ev: BattleEvent[] = [], me = s.ships[side], foe = s.ships[otherSide(side)], K = T()
  s.orders -= actionCost(a)
  if (a.kind === 'brace') { me.braced = true; ev.push({ kind: 'brace', by: side }) }
  else if (a.kind === 'patch') { const healed = Math.min(K.patchHull, me.hullMax - me.hull); me.hull += healed; me.patched = true; ev.push({ kind: 'patch', by: side, healed }) }
  else if (a.kind === 'yield') { ev.push({ kind: 'yield', by: side }); finish(s, { winner: otherSide(side), how: 'yielded' }, ev) }
  else if (a.kind === 'hail') {
    const chance = hailChance(s, side), success = roll(s) * 100 < chance
    ev.push({ kind: 'hail', by: side, chance, success })
    if (success) finish(s, { winner: side, how: 'yielded' }, ev)
  } else {
    const part = a.part!, gun = me.fired++, chance = hitChance(s, side, part), hit = roll(s) * 100 < chance
    const shot: BattleEvent & { kind: 'shot' } = { kind: 'shot', by: side, part, gun, chance, hit, crit: false, damage: 0 }
    ev.push(shot)
    if (hit) {
      if (part === 'hull') {
        shot.crit = roll(s) < K.critChance
        shot.damage = shot.crit ? K.critDamage : K.hullDamage
        foe.hull = Math.max(0, foe.hull - shot.damage)
        foe.morale = Math.max(0, foe.morale - K.hullHitMorale)
        if (foe.hull <= 0) { shot.effect = 'sunk'; finish(s, { winner: side, how: 'sunk' }, ev) }
      } else if (part === 'sails') {
        const i = foe.sailHp.findIndex((h) => h > 0)
        foe.sailHp[i] = Math.max(0, foe.sailHp[i]! - K.sailDamage)
        shot.sail = i; shot.damage = K.sailDamage; shot.effect = foe.sailHp[i]! <= 0 ? 'sailLost' : 'sailTorn'
      } else if (part === 'gun') { foe.guns--; shot.damage = 1; shot.effect = 'gunSilenced' }
      else { foe.crew--; foe.morale = Math.max(0, foe.morale - K.crewLostMorale); shot.damage = 1; shot.effect = 'crewOverboard' }
    }
  }
  return { ok: true, events: ev }
}

/** Starts `side`'s turn: its orders (fewer with lost crew), its guns ready, its brace and patch cleared. */
function beginTurn(s: BattleState, side: Side, ev: BattleEvent[]): void {
  const me = s.ships[side]
  s.turn = side; s.orders = ordersOf(me); me.fired = 0; me.braced = false; me.patched = false
  ev.push({ kind: 'turn', side, turnNo: s.turnNo })
}

/** Passes the turn to the other side; a draw is called when neither ship has a gun left or the fight is too long. */
function passTurn(s: BattleState, ev: BattleEvent[]): void {
  if (s.turn === 'enemy') s.turnNo++
  if (s.ships.player.guns <= 0 && s.ships.enemy.guns <= 0) { finish(s, { winner: null, how: 'drawn' }, ev); return }
  if (s.turnNo > T().maxTurns) { finish(s, { winner: null, how: 'drawn' }, ev); return }
  beginTurn(s, otherSide(s.turn), ev)
}

/**
 * What `side` does with its orders this turn (the pirates' plan; also the autoplayer in tests): yield when morale is gone (or the hull is nearly gone and the morale half), brace when the hull is half gone and there is
 * room for it, then one shot per ready gun, aimed by a cycle (hull, crew, hull, sails, guns) that falls back to the hull when the part is not there; guns are only aimed at while the target has two or more (the plan never silences a last gun).
 * Deterministic (no dice): the shots roll in `applyAction`.
 */
export function enemyPlan(s: BattleState, side: Side = 'enemy'): Action[] {
  const me = s.ships[side], foe = s.ships[otherSide(side)], K = T(), plan: Action[] = []
  if (wouldYield(s, side)) return [{ kind: 'yield' }]
  let orders = s.orders
  if (me.hull <= me.hullMax * K.braceHull && orders >= K.cost.brace + K.cost.fire) { plan.push({ kind: 'brace' }); orders -= K.cost.brace }
  const cycle: Part[] = ['hull', 'crew', 'hull', 'sails', 'gun']
  const valid = (p: Part): boolean => (p === 'hull') || (p === 'crew' && foe.crew > 0) || (p === 'sails' && foe.sailHp.some((h) => h > 0)) || (p === 'gun' && foe.guns >= 2)
  for (let k = 0, shots = shotsReady(me); shots > 0 && orders >= K.cost.fire; k++, shots--, orders -= K.cost.fire) {
    const p = cycle[(s.turnNo + k) % cycle.length]!
    plan.push({ kind: 'fire', part: valid(p) ? p : 'hull' })
  }
  return plan
}

/** Plays the side to move's plan (`enemyPlan`) and ends its turn; returns the events. For the enemy's turn and for AI-vs-AI tests. */
export function aiTurn(s: BattleState): BattleEvent[] {
  const ev: BattleEvent[] = []
  if (s.over) return ev
  const side = s.turn
  for (const a of enemyPlan(s, side)) { ev.push(...applyAction(s, a, side).events); if (s.over) return ev }
  passTurn(s, ev)
  return ev
}

/** The player ends the turn: the pirates play theirs at once (always after the player), then the player's next turn begins. Returns every event, in order. */
export function endPlayerTurn(s: BattleState): BattleEvent[] {
  if (s.over || s.turn !== 'player') return []
  const ev: BattleEvent[] = []
  passTurn(s, ev) // (hands over to the pirates, or ends in a draw)
  if (s.over) return ev
  ev.push(...aiTurn(s))
  return ev
}

/** The Standoff saved as text (slice 2 keeps it under shifting-sands:battle:v1:seed<N> at the player's turn). */
export const encodeBattle = (s: BattleState): string =>
  JSON.stringify({ v: 1, seed: s.seed, rolls: s.rolls, kind: s.kind, vs: s.vessel, turn: s.turn === 'player' ? 0 : 1, turnNo: s.turnNo, orders: s.orders, over: s.over ? [s.over.winner === null ? 2 : s.over.winner === 'player' ? 0 : 1, ['sunk', 'yielded', 'drawn'].indexOf(s.over.how)] : 0, ships: [s.ships.player, s.ships.enemy].map((k) => [k.hull, k.hullMax, k.sailHp, k.guns, k.gunsMax, k.fired, k.crew, k.crewMax, k.morale, k.moraleMax, k.ordersBase, k.braced ? 1 : 0, k.patched ? 1 : 0]) })

const isInt = (n: unknown, lo = 0, hi = 1e6): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi
/** Reads a saved Standoff; undefined for anything that is not exactly one (bad JSON, a wrong shape, a hull that is not a pirate, values out of range). */
export function decodeBattle(text: string | null | undefined): BattleState | undefined {
  try {
    const o = JSON.parse(text ?? '') as Record<string, unknown>
    if (!o || o.v !== 1 || !isInt(o.seed, -2147483648, 4294967296) || !isInt(o.rolls) || typeof o.kind !== 'string' || !(o.kind in HULLS) || HULLS[o.kind as HullKind].role !== 'pirate') return undefined
    if (!(o.turn === 0 || o.turn === 1) || !isInt(o.turnNo, 1, 1000) || !isInt(o.orders, 0, 100) || !Array.isArray(o.ships) || o.ships.length !== 2) return undefined
    const ships = o.ships.map((e): ShipState | undefined => {
      if (!Array.isArray(e) || e.length !== 13 || !Array.isArray(e[2]) || e[2].length > 8 || !e[2].every((h) => isInt(h, 0, 100))) return undefined
      const [hull, hullMax, sailHp, guns, gunsMax, fired, crew, crewMax, morale, moraleMax, ordersBase, braced, patched] = e as [number, number, number[], number, number, number, number, number, number, number, number, number, number]
      if (![hull, hullMax, guns, gunsMax, fired, crew, crewMax, morale, moraleMax, ordersBase].every((n) => isInt(n, 0, 1000)) || hull > hullMax || guns > gunsMax || crew > crewMax || morale > moraleMax || fired > gunsMax || (braced !== 0 && braced !== 1) || (patched !== 0 && patched !== 1)) return undefined
      return { hull, hullMax, sailHp, guns, gunsMax, fired, crew, crewMax, morale, moraleMax, ordersBase, braced: braced === 1, patched: patched === 1 }
    })
    if (!ships[0] || !ships[1]) return undefined
    let over: Outcome | undefined
    if (o.over !== 0) {
      if (!Array.isArray(o.over) || !isInt(o.over[0], 0, 2) || !isInt(o.over[1], 0, 2)) return undefined
      over = { winner: o.over[0] === 2 ? null : o.over[0] === 0 ? 'player' : 'enemy', how: (['sunk', 'yielded', 'drawn'] as const)[o.over[1]]! }
    }
    const vessel = o.vs === undefined ? 'ship' : o.vs // (a save from before the tiers: the sand ship)
    if (!isVessel(vessel) || !isShipTier(vessel)) return undefined
    const s: BattleState = { seed: o.seed, rolls: o.rolls, kind: o.kind as HullKind, vessel, turn: o.turn === 0 ? 'player' : 'enemy', turnNo: o.turnNo, orders: o.orders, ships: { player: ships[0], enemy: ships[1] } }
    if (over) s.over = over
    return s
  } catch { return undefined }
}
