// Q497, the real-time sea fight: N ships, each with its own stats and timers, and a hostility list (who is fighting whom: no fixed two sides). PURE (no engine, no DOM): the caller (src/main.ts) steps it with the ships' world poses; the pirates
// steer themselves (src/sim/fightSteer.ts) and decide their shots here (`sideChoice`: deterministic, no dice). Every shot rolls its dice when FIRED (one stream: mulberry32 of "seed:count", so a saved fight cannot re-roll) and does its damage
// when it LANDS (distance / ball speed later). Equipment owns its timers: the cannons are ONE action with one reload (either side, shared by round and chain shot; Pavel 2026-11-20: no port / starboard); Brace, Patch and Hail have cooldowns. Every reload / cooldown / speed is the ship's tier
// number x its skill multiplier (all 1 until Q406). A ship whose hull reaches 0 CATCHES FIRE and is lost `TUNING.battle.burn` s later unless Patch puts it out (the countdown only runs in live time: the aiming pause freezes it).
// A ship leaves the fight sunk, struck (surrendered) or escaped (more than `escape` m from every foe). The fight ends when no two hostile ships are left in it. Saved as v2 text (`encodeFight` / `decodeFightState`).
import type { BattleTextId } from '../content/battle.ts'
import { battleText } from '../content/battle.ts'
import { speedMul, sailsOfHull, type Part } from './battle.ts'
import { fighterHailBonus, fighterHitBonus } from './skills.ts'
import { BASE_SHIP_ID, isBaseShipId, neverStrikes } from './namedIds.ts'
import { geoOf, sideToward, zoneCheck, type Geo, type Pose2 } from './fightGeometry.ts'
import { applyShot, cloneStats, gunsTotal, partPoints, hailChance, hitChance, shotDust, makeStats, resolveShot, targetsOf, wouldStrike, type Guns, type ShipId, type ShipStats, type Shot } from './fightRules.ts'
import { HULLS, type HullKind } from './hulls.ts'
import { hashString, mulberry32 } from './rng.ts'
import { TUNING } from './tuning.ts'
import { hasHull, isVessel, tierOf, type Vessel } from './vessel.ts'
import { AMMOS, ammoDef, gunsOn, weaponDef, type Ammo, type FighterKind, type WeaponId } from './weapons.ts'
import { rangeFactor } from './fightGeometry.ts'
import type { DevOverrides } from './devOverrides.ts'

export type { ShipId, Shot }
/** A team label (who counts as winning together): 'player', 'enemy'; more later. Hostility is per pair, not per team (`Fight.hostile`). */
export type Team = string
export type Status = 'in' | 'sunk' | 'struck' | 'escaped'
export const STATUSES: readonly Status[] = ['in', 'sunk', 'struck', 'escaped']
export interface Skills { pilot: number; fighter: number; engineer: number }
export const NO_SKILLS: Skills = { pilot: 1, fighter: 1, engineer: 1 }
export type Cooldowns = { brace: number; patch: number; hail: number }

export interface FightShip {
  id: ShipId
  side: Team
  /** 'player' (the player's vessel, `vessel`), a pirate hull, or 'base' (Q772 S2: the pirate base, `baseShip`). */
  who: FighterKind
  vessel: Vessel
  stats: ShipStats
  /** The tier's / hull's battery reload (s), cooldown multiplier and top speed (m/s) before skills, sails and crew. */
  baseReload: number; coolRate: number; baseSpeed: number
  skills: Skills
  /** Seconds left before the cannons can fire again (0 = ready): ONE timer, shared by round and chain shot (Pavel 2026-11-20: no sides). */
  reload: number
  /** The reload the last shot started (s): the HUD's bar fills from empty to full over it for either ammunition. Not saved (a resumed fight falls back to `cannonTotal`). */
  reloadTotal?: number
  cool: Cooldowns
  /** Seconds of Brace left. */
  braceLeft: number
  status: Status
  /** When it left the fight (sunk / struck / escaped): the view sinks a sunk ship from then. */
  leftAt?: number
  /** Seconds of fire left (hull at 0): at 0 the ship is lost. Undefined = not burning. */
  fire?: number
  /** Shots this ship has fired (the pirates' aim cycle). */
  aiShots: number
  /** Decides its own actions (`sideChoice`) in `stepFight`. */
  ai: boolean
  /** Q772 S2: the pirate base while any of the three named ships still sails: no shot can be aimed at it ('unbreakable') and a ball in the air does nothing. Not saved: the caller sets it from the world (`!allNamedDown`). */
  immune?: boolean
}

export interface Outcome { winner: Team | null; how: 'sunk' | 'yielded' | 'drawn' | 'escaped'; fates: Record<ShipId, Status> }
export interface Fight {
  seed: number
  /** Dice rolled so far (the counter of the roll stream). */
  rolls: number
  /** Fight time (s): live time only. */
  t: number
  ships: FightShip[]
  /** Hostile pairs, "a|b" with the ids sorted (symmetric). */
  hostile: string[]
  flying: Shot[]
  over?: Outcome
  /** When the next periodic save is due (`saveDue`). */
  nextSave: number
  /** Dust now, 0..1 (set by the caller every step; not saved). */
  dust: number
}
export type FightAction =
  | { ship: ShipId; kind: 'fire'; weapon: WeaponId; ammo: Ammo; target: ShipId; part: Part }
  | { ship: ShipId; kind: 'hail'; target: ShipId }
  | { ship: ShipId; kind: 'brace' } | { ship: ShipId; kind: 'patch' } | { ship: ShipId; kind: 'yield' }
export type Reason = 'unbreakable' | 'reloading' | 'outOfRange' | 'tooAhead' | 'tooAstern' | 'noGun' | 'noTarget' | 'cooling' | 'full' | 'noCrew' | 'noFight' | 'notIn' | 'over'
export type FightEvent =
  | { kind: 'fired'; shot: Shot }
  | { kind: 'landed'; shot: Shot; before: number; after: number; moraleLost: number } // (landed: the part's points just before and after the ball, and the morale it cost; told, never saved)
  | { kind: 'brace' | 'yield'; by: ShipId } | { kind: 'patch'; by: ShipId; healed: number }
  | { kind: 'hail'; by: ShipId; target: ShipId; chance: number; success: boolean }
  | { kind: 'fire' | 'fireOut' | 'sunk' | 'struck' | 'escaped'; ship: ShipId }
  | { kind: 'hostile'; a: ShipId; b: ShipId }
  | { kind: 'end'; outcome: Outcome }
export type Poses = Record<ShipId, Pose2>
export type Can = { ok: true; makesHostile?: boolean } | { ok: false; reason: Reason; left?: number }

const B = (): typeof TUNING.battle => TUNING.battle

// ---------- building a fight ----------

/** Skill multipliers: speed x (1 + pilot x (pilot skill - 1)), reload x (1 - fighter x (skill - 1)), cooldowns x (1 - engineer x (skill - 1)); the last two never under `floor`. */
export function skillMuls(k: Skills): { speed: number; reload: number; cool: number } {
  const S = B().skill
  return { speed: Math.max(S.floor, 1 + S.pilot * (k.pilot - 1)), reload: Math.max(S.floor, 1 - S.fighter * (k.fighter - 1)), cool: Math.max(S.floor, 1 - S.engineer * (k.engineer - 1)) }
}

/** Q608 (Pavel 2026-11-22): the player's crew never drops below the captain: a crew hit then costs morale instead (fightRules.ts applyShot). */
export const PLAYER_CREW_FLOOR = 1
/** The player's ship in a fight (any vessel with a hull, Q750: the sailboat too, with no guns; the dinghy cannot); `hull` / `crew` = what it brings (default: whole / all). */
export function playerShip(vessel: Vessel, o: { id?: ShipId; hull?: number; crew?: number; skills?: Skills } = {}): FightShip {
  if (!hasHull(vessel) || vessel === 'dinghy') throw new Error(`playerShip: ${vessel} cannot fight`)
  const P = tierOf(vessel), guns: Guns = { port: gunsOn('player', 'port', vessel), starboard: gunsOn('player', 'starboard', vessel) }
  const stats = makeStats(P.hull, B().playerMorale, guns, sailsOfHull(P.model), P.work)
  if (o.hull !== undefined) stats.hull = Math.max(1, Math.min(P.hull, Math.round(o.hull)))
  if (o.crew !== undefined) stats.crew = Math.max(PLAYER_CREW_FLOOR, Math.min(P.work, Math.round(o.crew))) // (Q608: never below the captain)
  return blank(o.id ?? 'you:0', 'player', 'player', vessel, stats, P.reload, P.coolRate, P.speed, o.skills ?? NO_SKILLS, false)
}
/** A pirate ship of band `band` (a hull of role 'pirate'). */
export function pirateShip(kind: HullKind, band: number, skills?: Skills): FightShip {
  const h = HULLS[kind]
  if (h.role !== 'pirate' || !h.fight) throw new Error(`pirateShip: ${kind} is not a pirate hull`)
  const guns: Guns = { port: gunsOn(kind, 'port'), starboard: gunsOn(kind, 'starboard') }
  return blank(`pir:${band}`, 'enemy', kind, 'ship', makeStats(h.fight.hull, h.fight.morale, guns, sailsOfHull(h.model), h.crew.length), h.fight.reload, 1, h.speed, skills ?? NO_SKILLS, true)
}
/**
 * Q772 S2 (the pirate base, Pavel 2026-11-30): the base as a ship of the fight: the enemy team, no sails, no crew (so no Crew / Sails parts to aim at: Walls = hull and Guns only), speed 0, `TUNING.base.gunsPerSide` guns a side that fire all round
 * (`zoneCheck` allRound), a fixed reload, no morale to break (it never strikes: `neverStrikes`) and no Patch / Brace. Its hull at 0 sinks it AT ONCE (no fire; `landShots`). It always shows the beam (`geoBetween`). `o` = what a saved base brings.
 */
export function baseShip(o: { hull?: number; guns?: Guns; immune?: boolean } = {}): FightShip {
  const K = TUNING.base, guns: Guns = { port: gunsOn('base', 'port'), starboard: gunsOn('base', 'starboard') }
  const stats = makeStats(K.hull, 1, guns, 0, 0)
  if (o.hull !== undefined) stats.hull = Math.max(0, Math.min(K.hull, Math.round(o.hull)))
  if (o.guns) { stats.guns = { port: Math.max(0, Math.min(guns.port, Math.round(o.guns.port))), starboard: Math.max(0, Math.min(guns.starboard, Math.round(o.guns.starboard))) } }
  const s = blank(BASE_SHIP_ID, 'enemy', 'base', 'ship', stats, K.reload, 1, 0, NO_SKILLS, true)
  if (o.immune) s.immune = true
  return s
}
const blank = (id: ShipId, side: Team, who: FighterKind, vessel: Vessel, stats: ShipStats, baseReload: number, coolRate: number, baseSpeed: number, skills: Skills, ai: boolean): FightShip =>
  ({ id, side, who, vessel, stats, baseReload, coolRate, baseSpeed, skills: { ...skills }, reload: 0, cool: { brace: 0, patch: 0, hail: 0 }, braceLeft: 0, status: 'in', aiShots: 0, ai })

const pairKey = (a: ShipId, b: ShipId): string => (a < b ? `${a}|${b}` : `${b}|${a}`)
/** A new fight: `hostile` = the pairs fighting (default: every pair of ships on different teams). Every timer starts at 0 = ready. */
export function newFight(seed: number, ships: FightShip[], hostile?: readonly (readonly [ShipId, ShipId])[]): Fight {
  const f: Fight = { seed, rolls: 0, t: 0, ships, hostile: [], flying: [], nextSave: B().saveEvery, dust: 0 }
  if (hostile) for (const [a, b] of hostile) setHostile(f, a, b)
  else for (const a of ships) for (const b of ships) if (a.id < b.id && a.side !== b.side) setHostile(f, a.id, b.id)
  return f
}
/** The usual duel: the player's vessel ('you:0') against one pirate of `kind` (band 0). */
export const newDuel = (seed: number, kind: HullKind, vessel: Vessel = 'ship', playerHull?: number, playerCrew?: number, band = 0, skills?: Skills, foeSkills?: Skills): Fight =>
  newFight(seed, [playerShip(vessel, { hull: playerHull, crew: playerCrew, skills }), pirateShip(kind, band, foeSkills)])

export const shipOf = (f: Fight, id: ShipId): FightShip | undefined => f.ships.find((s) => s.id === id)
export const isHostile = (f: Fight, a: ShipId, b: ShipId): boolean => f.hostile.includes(pairKey(a, b))
export function setHostile(f: Fight, a: ShipId, b: ShipId): boolean {
  const k = pairKey(a, b)
  if (a === b || f.hostile.includes(k)) return false
  f.hostile.push(k)
  return true
}
/** The ships still in the fight that `id` is hostile to. */
export const foesOf = (f: Fight, id: ShipId): FightShip[] => f.ships.filter((s) => s.id !== id && s.status === 'in' && isHostile(f, id, s.id))
/** The ships `id` could shoot at: every other ship still in the fight (hostile or not: shooting a neutral makes it hostile, Pavel 2026-11-20). */
export const targetShips = (f: Fight, id: ShipId): FightShip[] => f.ships.filter((s) => s.id !== id && s.status === 'in')

// ---------- timers and multipliers ----------

/** The share of a ship's crew that is lost (0..1). */
const crewLostShare = (s: ShipStats): number => (s.crewMax > 0 ? (s.crewMax - s.crew) / s.crewMax : 0)
/** Seconds a battery of `ship` takes to reload after `ammo`: its tier's / hull's reload x the ammunition x (1 + crewReload x share of crew lost) x the Fighter skill. */
export const reloadOf = (ship: FightShip, ammo: Ammo = 'round'): number => ship.baseReload * ammoDef(ammo).reloadMul * (1 + B().crewReload * crewLostShare(ship.stats)) * skillMuls(ship.skills).reload
/** The cannons' whole reload for the bar: the last shot's own (chain shot takes longer than round), else the round's; never under what is left (a resumed fight, crew lost meanwhile). */
export const cannonTotal = (ship: FightShip): number => Math.max(ship.reloadTotal ?? reloadOf(ship, 'round'), ship.reload)
/** The cannons' bar: 1 when ready, else the share of the last shot's reload that has passed (0 just after the shot), always within 0..1. */
export const cannonShare = (ship: FightShip): number => ship.reload <= 0 ? 1 : Math.max(0, Math.min(1, 1 - ship.reload / Math.max(0.01, cannonTotal(ship))))
/** Seconds of cooldown after Brace / Patch / Hail: the base x the tier's `coolRate` x the Engineer skill. */
export const coolOf = (ship: FightShip, kind: keyof Cooldowns): number => B().cool[kind] * ship.coolRate * skillMuls(ship.skills).cool
/** The share of its top speed a ship keeps for its SAILS lost alone (src/sim/battle.ts speedMul): the panel's 'Speed -n %' and the player's throttle (whose Pilot part is already in `sim.speedMul`) use it. */
export const sailMulOf = (ship: FightShip): number => speedMul(ship.stats.sailHp.filter((h) => h <= 0).length, ship.stats.sailHp.length)
/** The share of its top speed a ship keeps: sails lost x, for the PLAYER's ship only, the Pilot skill (a pirate's Pilot does not speed it up: see below). */
export const speedMulOf = (ship: FightShip): number => sailMulOf(ship) * (ship.who === 'player' ? skillMuls(ship.skills).speed : 1) // (Q657 S4: a PIRATE's Pilot does not raise its top speed: the sailing-away rules (T2 / T3 outrun every pirate, a Pilot-5 T4 outruns even a whole one) hold at any pirate skill; it sharpens its turning, `turnMulOf`)
/** Q657 S4: how much sharper a ship turns (x the hull's turn rate): the Pilot's multiplier. The player's goes through `sim.turnMul` (main.ts); this is the pirates' (pirates.ts). */
export const turnMulOf = (ship: FightShip): number => skillMuls(ship.skills).speed
/** The ship's top speed now (m/s). */
export const topSpeedOf = (ship: FightShip): number => ship.baseSpeed * speedMulOf(ship)

function roll(f: Fight): number { return mulberry32(hashString(`${f.seed}:${f.rolls++}`))() }

// ---------- what can be done ----------

/** Options for stepping / choosing: `frozen` = the odds simulation (the position is a broadside at fighting range, nobody escapes); `dev` = the developer overrides (Q586 seam, src/sim/devOverrides.ts: only the PLAYER's ship ever gets them). */
export interface Frame { frozen?: boolean; dev?: DevOverrides }

/** The geometry between two ships (a frozen fight: a broadside at the AI's fighting range). */
export function geoBetween(a: ShipId, b: ShipId, poses: Poses, fr: Frame = {}): Geo | undefined {
  const pa = poses[a], pb = poses[b]
  if (!pa || !pb) return undefined
  const g = geoOf(pa, pb)
  if (isBaseShipId(b)) g.aspect = 'beam' // (Q772 S2: a wall has no bow or stern)
  if (isBaseShipId(a)) g.bearing = Math.PI / 2 // (the base fires all round: for the aim's end-on penalty it always faces its target abeam, whatever way it is drawn)
  return fr.frozen ? { dist: Math.min(g.dist, B().ai.range), aspect: 'beam', facing: g.bearing >= 0 ? 'port' : 'starboard', bearing: Math.sign(g.bearing || 1) * Math.PI / 2 } : g
}

/** Can `a` be done now? A refusal says why (and `left` = the seconds until it can). Order: fight over, ship out, then for a shot the target, the gun, the arc, the range, the reload; for Brace / Patch / Hail the cooldown (Patch also a hull to mend; Hail a target). Yield is always allowed. */
export function canDo(f: Fight, a: FightAction, poses: Poses, fr: Frame = {}): Can {
  if (f.over) return { ok: false, reason: 'over' }
  const me = shipOf(f, a.ship)
  if (!me || me.status !== 'in') return { ok: false, reason: 'notIn' }
  if (a.kind === 'yield') return { ok: true }
  const free = !!fr.dev?.fightCooldowns && me.who === 'player' // (dev: the player's reloads / cooldowns do not refuse)
  if (a.kind === 'brace' || a.kind === 'patch') {
    if (me.who === 'base') return { ok: false, reason: 'noGun' } // (Q772 S2: walls are neither braced nor patched)
    if (me.cool[a.kind] > 0 && !free) return { ok: false, reason: 'cooling', left: me.cool[a.kind] }
    if (a.kind === 'patch' && me.stats.hull >= me.stats.hullMax) return { ok: false, reason: 'full' }
    if (me.stats.crew <= 0) return { ok: false, reason: 'noCrew' } // (Pavel 2026-11-30: Ursula, her crew all gone, kept patching her hull back from 0: nobody is left to brace or to mend; the player's crew never falls below the captain)
    return { ok: true }
  }
  const target = shipOf(f, a.target)
  if (!target || target === me || target.status !== 'in') return { ok: false, reason: 'noTarget' }
  if (a.kind === 'hail') {
    if (isBaseShipId(target.id)) return { ok: false, reason: 'noTarget' } // (Q772 S2: no Hail against the base)
    if (me.cool.hail > 0 && !free) return { ok: false, reason: 'cooling', left: me.cool.hail }
    return { ok: true, makesHostile: !isHostile(f, me.id, target.id) }
  }
  // fire
  if (target.immune) return { ok: false, reason: 'unbreakable' } // (Q772 S2: the base's walls hold while a named ship sails)
  if (!targetsOf(target.stats).includes(a.part)) return { ok: false, reason: 'noTarget' }
  const w = weaponDef(a.weapon), geo = geoBetween(me.id, target.id, poses, fr)
  if (!geo) return { ok: false, reason: 'noTarget' }
  if (gunsTotal(me.stats) <= 0) return { ok: false, reason: 'noGun' }
  const z = fr.frozen ? ({ ok: true } as const) : zoneCheck(geo.dist, geo.bearing, me.who === 'base')
  if (!z.ok) return { ok: false, reason: z.reason, left: geo.dist }
  if (rangeFactor(geo.dist, w) <= 0) return { ok: false, reason: 'outOfRange', left: geo.dist }
  if (me.reload > 0 && !free) return { ok: false, reason: 'reloading', left: me.reload }
  return { ok: true, makesHostile: !isHostile(f, me.id, target.id) }
}

/** Q790 debug attack toggle (DevOverrides.attack, local runs only): the player's shots always hit (100 %) and shots at the player's ship never do (0 %); otherwise the rules' `chance` unchanged. */
function attackChance(shooter: FightShip, target: FightShip, chance: number, fr: Frame): number {
  if (!fr.dev?.attack) return chance
  return shooter.who === 'player' ? 100 : target.who === 'player' ? 0 : chance
}

/** The hit chance (whole %) a shot of `ammo` from `shooter` at `part` of `target` would have now, or undefined when it cannot be aimed (no gun, outside the cannons' zone): the labels show it. A reloading battery still has a chance. */
export function aimChance(f: Fight, shooter: ShipId, target: ShipId, part: Part, ammo: Ammo, poses: Poses, fr: Frame = {}): number | undefined {
  const me = shipOf(f, shooter), t = shipOf(f, target)
  if (!me || !t || t.status !== 'in' || !targetsOf(t.stats).includes(part) || t.immune) return undefined // (Q772 S3b: no hit chance is shown against walls that cannot be broken)
  const w = weaponDef('cannons'), geo = geoBetween(shooter, target, poses, fr)
  if (!geo || gunsTotal(me.stats) <= 0 || (!fr.frozen && !zoneCheck(geo.dist, geo.bearing, me.who === 'base').ok)) return undefined
  const c = attackChance(me, t, hitChance(t.stats, part, geo, w, ammo, shotDust(f.dust, me.who !== 'player'), fighterHitBonus(me.skills.fighter)), fr)
  return c > 0 ? c : undefined
}

function leave(f: Fight, s: FightShip, status: Exclude<Status, 'in'>, ev: FightEvent[]): void {
  s.status = status; s.leftAt = f.t; s.fire = undefined
  ev.push({ kind: status === 'sunk' ? 'sunk' : status === 'struck' ? 'struck' : 'escaped', ship: s.id })
}

/** Does `a` for its ship: rolls and starts what it starts. Refused = `ok: false`, nothing changes. A shot's damage comes later, when it lands (`stepFight`). Shooting a ship that is not hostile makes it hostile. */
export function act(f: Fight, a: FightAction, poses: Poses, fr: Frame = {}): { ok: boolean; reason?: Reason; left?: number; events: FightEvent[] } {
  const can = canDo(f, a, poses, fr)
  if (!can.ok) return { ok: false, reason: can.reason, left: can.left, events: [] }
  const me = shipOf(f, a.ship)!, ev: FightEvent[] = [], K = B()
  if (a.kind === 'brace') { me.stats.braced = true; me.braceLeft = K.braceFor; me.cool.brace = coolOf(me, 'brace'); ev.push({ kind: 'brace', by: me.id }) }
  else if (a.kind === 'patch') {
    const healed = Math.min(K.patchHull, me.stats.hullMax - me.stats.hull)
    me.stats.hull += healed; me.cool.patch = coolOf(me, 'patch')
    ev.push({ kind: 'patch', by: me.id, healed })
    if (me.fire !== undefined && me.stats.hull > 0) { me.fire = undefined; ev.push({ kind: 'fireOut', ship: me.id }) }
  } else if (a.kind === 'yield') {
    const who = me.who === 'player' ? f.ships.filter((s) => s.side === me.side && s.status === 'in') : [me] // (the player's fleet gives up together; a pirate strikes by itself)
    ev.push({ kind: 'yield', by: me.id })
    for (const s of who) leave(f, s, 'struck', ev)
    endCheck(f, ev)
  } else if (a.kind === 'hail') {
    const target = shipOf(f, a.target)!
    if (setHostile(f, me.id, target.id)) ev.push({ kind: 'hostile', a: me.id, b: target.id })
    const chance = neverStrikes(target.id) ? 0 : hailChance(target.stats, target.who !== 'player', fighterHailBonus(me.skills.fighter)), success = roll(f) * 100 < chance // (Q771: a named ship, and (Q772) the base, never strikes: no chance at all; the roll is still made, so the dice of the rest of the fight do not depend on it)
    me.cool.hail = coolOf(me, 'hail')
    ev.push({ kind: 'hail', by: me.id, target: target.id, chance, success })
    if (success) { leave(f, target, 'struck', ev); endCheck(f, ev) }
  } else {
    const target = shipOf(f, a.target)!, w = weaponDef(a.weapon), geo = geoBetween(me.id, target.id, poses, fr)!, near = sideToward(poses[me.id]!, poses[target.id]!), mount = me.stats.guns[near] > 0 ? near : near === 'port' ? 'starboard' : 'port' // (the guns are ornaments: the shot is drawn from the side that faces the target, or the other one when that side's guns are silenced)
    if (setHostile(f, me.id, target.id)) ev.push({ kind: 'hostile', a: me.id, b: target.id })
    const chance = attackChance(me, target, hitChance(target.stats, a.part, geo, w, a.ammo, shotDust(f.dust, me.who !== 'player'), fighterHitBonus(me.skills.fighter)), fr)
    for (let i = 0; i < me.stats.guns[mount]; i++) {
      const r = resolveShot(() => roll(f), a.part, chance, a.ammo)
      const shot: Shot = { from: me.id, to: target.id, weapon: a.weapon, ammo: a.ammo, mount, part: a.part, gun: i, facing: geo.facing, chance, hit: r.hit, crit: r.crit, damage: r.damage, firedAt: f.t + i * w.stagger, landsAt: f.t + i * w.stagger + geo.dist / w.speed }
      f.flying.push(shot)
      ev.push({ kind: 'fired', shot })
    }
    me.reload = me.reloadTotal = reloadOf(me, a.ammo)
    me.aiShots++
  }
  return { ok: true, events: ev }
}

// ---------- the pirates' (and the odds') choice ----------

/**
 * What ship `id` does now, if anything (deterministic, no dice): put out a fire with Patch; strike when its morale is gone (or the hull nearly gone and morale half; a pirate with no crew); Brace when the hull is half gone; else fire the cannons (when their one
 * cooldown is up) at the NEAREST hostile ship in range, at a part from the cycle (hull, crew, hull, sails, guns) that falls back to the hull when the part is not there (a last gun is never aimed at).
 */
export function sideChoice(f: Fight, id: ShipId, poses: Poses, fr: Frame = {}): FightAction | undefined {
  const me = shipOf(f, id)
  if (!me || me.status !== 'in' || f.over) return undefined
  const foes = foesOf(f, id)
  if (!foes.length) return undefined
  if (me.fire !== undefined && me.cool.patch <= 0 && me.stats.hull < me.stats.hullMax && me.stats.crew > 0) return { ship: id, kind: 'patch' } // (no crew, no Patch: canDo)
  if (!neverStrikes(me.id) && wouldStrike(me.stats, me.who !== 'player')) return { ship: id, kind: 'yield' } // (Q771: a named ship fights until it is sunk; so does the base)
  if (me.who !== 'base' && me.stats.hull <= me.stats.hullMax * B().braceHull && me.cool.brace <= 0 && !me.stats.braced && me.stats.crew > 0) return { ship: id, kind: 'brace' }
  const cycle: Part[] = ['hull', 'crew', 'hull', 'sails', 'gun']
  const near = [...foes].sort((a, b) => (geoBetween(id, a.id, poses, fr)?.dist ?? Infinity) - (geoBetween(id, b.id, poses, fr)?.dist ?? Infinity))
  for (const t of near) {
    const want = t.stats.gunsMax.port + t.stats.gunsMax.starboard === 0 ? 'hull' : cycle[me.aiShots % cycle.length]! // (Q750: a boat with no guns, the sailboat, is aimed at by the hull only: crew, sails and guns would not sink it)
    const valid = want === 'hull' || (want === 'crew' && t.stats.crew > 0) || (want === 'sails' && t.stats.sailHp.some((h) => h > 0)) || (want === 'gun' && gunsTotal(t.stats) >= 2)
    const a: FightAction = { ship: id, kind: 'fire', weapon: 'cannons', ammo: 'round', target: t.id, part: valid ? want : 'hull' }
    if (canDo(f, a, poses, fr).ok) return a
  }
  return undefined
}
// ---------- the end ----------

/** Has the fight ended? No two hostile ships are left in it (the survivors' team wins; all gone, or survivors of several teams = a draw; if every departed ship escaped, nobody wins and the fight "was escaped"), or every ship that still has a foe is out of guns (a draw). */
export function endOf(f: Fight): Outcome | undefined {
  const live = f.ships.filter((s) => s.status === 'in'), fates: Record<ShipId, Status> = Object.fromEntries(f.ships.map((s) => [s.id, s.status]))
  const engaged = live.filter((s) => foesOf(f, s.id).length > 0)
  if (engaged.length) return engaged.every((s) => gunsTotal(s.stats) === 0) ? { winner: null, how: 'drawn', fates } : undefined
  const parties = f.ships.filter((s) => f.hostile.some((k) => k.split('|').includes(s.id)))
  const survivors = parties.filter((s) => s.status === 'in'), sides = [...new Set(survivors.map((s) => s.side))]
  const gone = parties.filter((s) => s.status !== 'in' && !sides.includes(s.side))
  if (sides.length !== 1) return { winner: null, how: 'drawn', fates }
  const last = [...gone].sort((a, b) => (a.leftAt ?? 0) - (b.leftAt ?? 0)).pop()
  if (gone.length && gone.every((s) => s.status === 'escaped')) return { winner: null, how: 'escaped', fates }
  return { winner: sides[0]!, how: last?.status === 'struck' ? 'yielded' : 'sunk', fates }
}
function endCheck(f: Fight, ev: FightEvent[]): void {
  if (f.over) return
  const o = endOf(f)
  if (o) { f.over = o; ev.push({ kind: 'end', outcome: o }) }
}

// ---------- stepping ----------

/** True (once) when the periodic save is due: every `saveEvery` s of fight time. The caller also saves after every fired / landed / action event. */
export function saveDue(f: Fight): boolean {
  if (f.t < f.nextSave) return false
  f.nextSave = f.t + B().saveEvery
  return true
}

/**
 * Advances the fight by `dt` s with the ships at `poses` (`dust` = the dust now): timers count down, balls land (a hull at 0 catches fire), fires burn down (the ship is lost at 0), ships farther than `escape` m from every foe escape, then every `ai` ship
 * (every ship with `auto: 'all'`) may act. Returns what happened. A finished fight returns nothing. A frozen fight (the odds) ignores arcs and escapes.
 */
export function stepFight(f: Fight, dt: number, poses: Poses, o: Frame & { dust?: number; auto?: 'all'; /** Q586: the PLAYER's volleys land at once and a broken AI ship strikes at once (as in real play, `landNow` / `strikeNow`): the odds simulation. */ playerAtOnce?: boolean } = {}): FightEvent[] {
  const ev: FightEvent[] = []
  if (f.over) return ev
  f.t += dt
  if (o.dust !== undefined) f.dust = o.dust
  for (const s of f.ships) {
    if (s.status !== 'in') continue
    s.reload = Math.max(0, s.reload - dt)
    for (const k of ['brace', 'patch', 'hail'] as const) s.cool[k] = Math.max(0, s.cool[k] - dt)
    if (s.braceLeft > 0) { s.braceLeft = Math.max(0, s.braceLeft - dt); if (s.braceLeft <= 0) s.stats.braced = false }
    if (s.fire !== undefined) s.fire = Math.max(0, s.fire - dt)
  }
  landShots(f, f.flying.filter((s) => s.landsAt <= f.t + 1e-9), ev, o)
  if (o.dev?.attack) for (const s of f.ships) if (s.who === 'player') s.fire = undefined // (Q790: the player's ship does not burn or sink)
  for (const s of f.ships) if (s.status === 'in' && s.fire !== undefined && s.fire <= 0) leave(f, s, 'sunk', ev)
  endCheck(f, ev)
  if (!f.over && !o.frozen) {
    for (const s of f.ships) {
      if (s.status !== 'in' || !poses[s.id]) continue
      const foes = foesOf(f, s.id).filter((x) => poses[x.id])
      if (foes.length && foes.every((x) => Math.hypot(poses[x.id]!.x - poses[s.id]!.x, poses[x.id]!.z - poses[s.id]!.z) > B().escape)) { leave(f, s, 'escaped', ev); endCheck(f, ev) }
      if (f.over) break
    }
  }
  for (const s of f.ships) {
    if (f.over) break
    if (s.status !== 'in' || !(s.ai || o.auto === 'all')) continue
    const a = sideChoice(f, s.id, poses, o)
    if (!a) continue
    const r = act(f, a, poses, o)
    ev.push(...r.events)
    if (o.playerAtOnce && r.ok && s.who === 'player' && a.kind === 'fire') ev.push(...landNow(f, s.id, o), ...strikeNow(f))
  }
  return ev
}

/** Debug attack toggle (Q790; Pavel 2026-11-30: "make the shots more powerful, so a component is wiped out in one shot"): sets the target up so that `applyShot` of this hit takes the WHOLE aimed part: the hull (or walls) to 0, every sail, every gun on both sides, the crew down to `crewFloor`. */
function wipeOut(t: ShipStats, shot: Shot, crewFloor: number): void {
  if (shot.part === 'hull') shot.damage = Math.max(shot.damage, t.hull)
  else if (shot.part === 'sails') { const i = t.sailHp.findIndex((h) => h > 0); for (let j = 0; j < t.sailHp.length; j++) if (j !== i) t.sailHp[j] = 0; if (i >= 0) shot.damage = Math.max(shot.damage, t.sailHp[i]!) }
  else if (shot.part === 'gun') { const keep: keyof Guns = t.guns[shot.facing] > 0 ? shot.facing : shot.facing === 'port' ? 'starboard' : 'port'; if (t.guns[keep] > 0) { t.guns.port = keep === 'port' ? 1 : 0; t.guns.starboard = keep === 'starboard' ? 1 : 0 } }
  else if (t.crew > crewFloor) t.crew = crewFloor + 1
}

/** Lands `shots` (balls in `f.flying`) in order of landing: out of the air, the damage applied, a hull at 0 catches fire. */
function landShots(f: Fight, shots: Shot[], ev: FightEvent[], fr: Frame = {}): void {
  const landed = [...shots].sort((a, b) => a.landsAt - b.landsAt)
  if (landed.length) f.flying = f.flying.filter((s) => !landed.includes(s))
  for (const shot of landed) {
    const t = shipOf(f, shot.to)
    if (!t) continue
    if (t.immune) continue // (Q772 S2: a ball in the air when the walls were still unbreakable does nothing)
    if (fr.dev?.attack && t.who === 'player') continue // (Q790: a ball already in the air when the toggle went on does nothing to the player's ship)
    const before = partPoints(t.stats, shot.part), morale = t.stats.morale
    if (fr.dev?.attack && shot.hit && shipOf(f, shot.from)?.who === 'player') wipeOut(t.stats, shot, t.who === 'player' ? PLAYER_CREW_FLOOR : 0) // (Pavel 2026-11-30: with the debug attack toggle one hit wipes the aimed part out)
    const fire = applyShot(t.stats, shot, t.who === 'player' ? PLAYER_CREW_FLOOR : 0) // (Q608: the captain stays aboard)
    ev.push({ kind: 'landed', shot, before, after: partPoints(t.stats, shot.part), moraleLost: morale - t.stats.morale })
    if (fire && t.status === 'in' && t.who === 'base') { shot.effect = undefined; leave(f, t, 'sunk', ev) } // (Q772 S2: the base's walls fall at once: no fire to put out)
    else if (fire && t.status === 'in' && t.fire === undefined) { t.fire = B().burn; ev.push({ kind: 'fire', ship: t.id }) }
  }
}

/** Q586: lands every ball of `from` still in flight NOW, without moving fight time (the dice were rolled when fired): the same damage and fire as at their landing; nothing counts down, nobody moves, the other ships' balls stay in the air. Then the end check. */
export function landNow(f: Fight, from: ShipId, fr: Frame = {}): FightEvent[] {
  const ev: FightEvent[] = []
  if (f.over) return ev
  landShots(f, f.flying.filter((s) => s.from === from), ev, fr)
  endCheck(f, ev)
  return ev
}

/** Q586: every AI ship whose morale broke (`wouldStrike`) strikes now, in zero time (deterministic, no dice: what `sideChoice` would do on the next live tick; a burning ship whose Patch is ready is left alone: sideChoice patches it first). Never the player's ship (not `ai`). */
export function strikeNow(f: Fight): FightEvent[] {
  const ev: FightEvent[] = []
  for (const s of f.ships) {
    if (f.over) break
    if (s.fire !== undefined && s.cool.patch <= 0 && s.stats.hull < s.stats.hullMax && s.stats.crew > 0) continue // (a burning ship with Patch ready patches first on its next live tick, as sideChoice does)
    if (s.ai && s.status === 'in' && !neverStrikes(s.id) && foesOf(f, s.id).length && wouldStrike(s.stats, s.who !== 'player')) ev.push(...act(f, { ship: s.id, kind: 'yield' }, {}).events)
  }
  return ev
}

// ---------- the save (v2) ----------

const EFFECTS = ['sailTorn', 'sailLost', 'gunSilenced', 'crewOverboard', 'fire'] as const
const MOUNTS = ['port', 'starboard'] as const
const PARTS_: readonly Part[] = ['hull', 'sails', 'gun', 'crew']
const FACINGS = ['port', 'starboard'] as const
const HOWS = ['sunk', 'yielded', 'drawn', 'escaped'] as const
const idx = <T,>(a: readonly T[], v: T | undefined): number => (v === undefined ? -1 : a.indexOf(v))

/** The fight as compact JSON (v 2): ships as objects, balls in flight as arrays; every number exact (a reload must land the same shot in the same step). Not saved: the dust (the caller sets it every step). */
export function encodeFight(f: Fight): string {
  return JSON.stringify({
    v: 2, seed: f.seed, rolls: f.rolls, t: f.t, next: f.nextSave, hostile: f.hostile,
    ships: f.ships.map((s) => ({ id: s.id, side: s.side, who: s.who, vs: s.vessel, h: [s.stats.hull, s.stats.hullMax], sh: s.stats.sailHp, g: [s.stats.guns.port, s.stats.guns.starboard, s.stats.gunsMax.port, s.stats.gunsMax.starboard], c: [s.stats.crew, s.stats.crewMax], m: [s.stats.morale, s.stats.moraleMax], br: s.stats.braced ? 1 : 0, rl: s.baseReload, cr: s.coolRate, sp: s.baseSpeed, sk: [s.skills.pilot, s.skills.fighter, s.skills.engineer], rt: s.reload, cd: [s.cool.brace, s.cool.patch, s.cool.hail], bl: s.braceLeft, st: STATUSES.indexOf(s.status), at: s.leftAt === undefined ? -1 : s.leftAt, fi: s.fire === undefined ? -1 : s.fire, ai: s.aiShots, a: s.ai ? 1 : 0 })),
    flying: f.flying.map((s) => [s.from, s.to, s.weapon, AMMOS.indexOf(s.ammo), MOUNTS.indexOf(s.mount), PARTS_.indexOf(s.part), s.gun, FACINGS.indexOf(s.facing), s.chance, s.hit ? 1 : 0, s.crit ? 1 : 0, s.damage, idx(EFFECTS, s.effect), s.sail ?? -1, s.firedAt, s.landsAt]),
    over: f.over ? [f.over.winner, HOWS.indexOf(f.over.how), f.over.fates] : 0,
  })
}

const isInt = (n: unknown, lo = 0, hi = 1e6): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi
const isNum = (n: unknown, lo = 0, hi = 1e6): n is number => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
const isStr = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 40 && !s.includes('|')
const pair = (a: unknown, n = 2): a is unknown[] => Array.isArray(a) && a.length === n

/** Reads a saved fight; undefined for anything that is not exactly one (bad JSON, another version, a wrong shape, a hull that is not a pirate, an unarmed vessel, values out of range). */
export function decodeFightState(text: string | null | undefined): Fight | undefined {
  try {
    const o = JSON.parse(text ?? '') as Record<string, unknown>
    if (!o || o.v !== 2 || !isInt(o.seed, -2147483648, 4294967296) || !isInt(o.rolls) || !isNum(o.t, 0, 1e7) || !isNum(o.next, 0, 1e7) || !Array.isArray(o.hostile) || !Array.isArray(o.ships) || !Array.isArray(o.flying) || o.ships.length < 1 || o.ships.length > 32) return undefined
    const ships: FightShip[] = []
    for (const e of o.ships as Record<string, unknown>[]) {
      if (!e || !isStr(e.id) || !isStr(e.side) || typeof e.who !== 'string' || !isVessel(e.vs)) return undefined
      if ((e.who === 'base') !== (e.id === BASE_SHIP_ID)) return undefined // (Q772 S2: 'base' only with the base's id, and that id only for it)
      if (e.who === 'player') { if (!hasHull(e.vs)) return undefined } else if (e.who === 'base') { if (e.vs !== 'ship' || e.side !== 'enemy') return undefined } else if (!(e.who in HULLS) || HULLS[e.who as HullKind].role !== 'pirate') return undefined
      const { h, sh, g, c, m, cd, sk } = e as { h: unknown[]; sh: unknown[]; g: unknown[]; c: unknown[]; m: unknown[]; cd: unknown[]; sk: unknown[] }
      if (!pair(h) || !Array.isArray(sh) || sh.length > 8 || !sh.every((x) => isInt(x, 0, 100)) || !pair(g, 4) || !pair(c) || !pair(m) || !pair(cd, 3) || !pair(sk, 3)) return undefined
      if (![...h, ...g, ...c, ...m].every((x) => isInt(x, 0, 1000)) || ![e.rt, ...cd, e.bl, e.rl, e.cr, e.sp, ...sk].every((x) => isNum(x, 0, 1e5)) || !isInt(e.ai, 0, 1e6) || !isInt(e.st, 0, 3) || !isInt(e.br, 0, 1) || !isInt(e.a, 0, 1)) return undefined
      const [hull, hullMax] = h as number[], [gp, gs, gpm, gsm] = g as number[], [crew, crewMax] = c as number[], [morale, moraleMax] = m as number[]
      if (hull! > hullMax! || gp! > gpm! || gs! > gsm! || crew! > crewMax! || morale! > moraleMax!) return undefined
      if (!(e.at === -1 || isNum(e.at)) || !(e.fi === -1 || isNum(e.fi, 0, 1000))) return undefined
      const stats: ShipStats = { hull: hull!, hullMax: hullMax!, sailHp: sh as number[], guns: { port: gp!, starboard: gs! }, gunsMax: { port: gpm!, starboard: gsm! }, crew: crew!, crewMax: crewMax!, morale: morale!, moraleMax: moraleMax!, braced: e.br === 1 }
      const [cb, cp, ch] = cd as number[], [pi, fi, en] = sk as number[]
      const s = blank(e.id, e.side, e.who as FighterKind, e.vs, stats, e.rl as number, e.cr as number, e.sp as number, { pilot: pi!, fighter: fi!, engineer: en! }, e.a === 1)
      s.reload = e.rt as number; s.cool = { brace: cb!, patch: cp!, hail: ch! }; s.braceLeft = e.bl as number; s.status = STATUSES[e.st as number]!; s.aiShots = e.ai as number
      if (e.at !== -1) s.leftAt = e.at as number
      if (e.fi !== -1) s.fire = e.fi as number
      ships.push(s)
    }
    const ids = new Set(ships.map((s) => s.id))
    if (ids.size !== ships.length) return undefined
    const hostile = o.hostile as unknown[]
    if (!hostile.every((k) => typeof k === 'string' && k.split('|').length === 2 && k.split('|').every((i) => ids.has(i)) && k === pairKey(k.split('|')[0]!, k.split('|')[1]!))) return undefined
    const flying: Shot[] = []
    for (const a of o.flying as unknown[]) {
      if (!pair(a, 16)) return undefined
      const [from, to, weapon, ammo, mount, part, gun, facing, chance, hit, crit, damage, eff, sail, firedAt, landsAt] = a
      if (!ids.has(from as string) || !ids.has(to as string) || weapon !== 'cannons' || !isInt(ammo, 0, AMMOS.length - 1) || !isInt(mount, 0, 1) || !isInt(part, 0, 3) || !isInt(gun, 0, 16) || !isInt(facing, 0, 1) || !isInt(chance, 0, 100) || !isInt(hit, 0, 1) || !isInt(crit, 0, 1) || !isInt(damage, 0, 100) || !isInt(eff, -1, EFFECTS.length - 1) || !isInt(sail, -1, 8) || !isNum(firedAt, 0, 1e7) || !isNum(landsAt, 0, 1e7)) return undefined
      const shot: Shot = { from: from as string, to: to as string, weapon: 'cannons', ammo: AMMOS[ammo]!, mount: MOUNTS[mount]!, part: PARTS_[part]!, gun, facing: FACINGS[facing]!, chance, hit: hit === 1, crit: crit === 1, damage, firedAt, landsAt }
      if (eff !== -1) shot.effect = EFFECTS[eff]!
      if (sail !== -1) shot.sail = sail
      flying.push(shot)
    }
    const f: Fight = { seed: o.seed, rolls: o.rolls, t: o.t, ships, hostile: hostile as string[], flying, nextSave: o.next, dust: 0 }
    if (o.over !== 0) {
      const ov = o.over
      if (!pair(ov, 3) || !(ov[0] === null || (typeof ov[0] === 'string' && isStr(ov[0]))) || !isInt(ov[1], 0, HOWS.length - 1) || !ov[2] || typeof ov[2] !== 'object') return undefined
      const fates = ov[2] as Record<string, unknown>
      if (!Object.keys(fates).every((k) => ids.has(k) && STATUSES.includes(fates[k] as Status))) return undefined
      f.over = { winner: ov[0] as Team | null, how: HOWS[ov[1]]!, fates: fates as Record<ShipId, Status> }
    }
    return f
  } catch { return undefined }
}
/** A deep copy (the odds simulation plays copies). */
export const cloneFight = (f: Fight): Fight => ({ ...f, ships: f.ships.map((s) => ({ ...s, stats: cloneStats(s.stats), skills: { ...s.skills }, cool: { ...s.cool } })), hostile: [...f.hostile], flying: f.flying.map((s) => ({ ...s })), over: f.over ? { ...f.over, fates: { ...f.over.fates } } : undefined })

// ---------- words ----------

const who = (f: Fight, id: ShipId): string => battleText(shipOf(f, id)?.side === 'player' ? 'sideYou' : 'sideThem')
const partName = (p: Part): string => battleText(p === 'hull' ? 'partHull' : p === 'sails' ? 'partSails' : p === 'gun' ? 'partGun' : 'partCrew')
/** The words of one event ("Pirates: a sail is gone"), '' for those that say nothing. A shot's result is told when it LANDS. */
export function fightLine(f: Fight, e: FightEvent): string {
  if (e.kind === 'landed') {
    const s = e.shot, v = { who: who(f, s.from), part: partName(s.part).toLowerCase() }
    if (!s.hit) return battleText('miss', v)
    if (s.effect === 'fire') return battleText('onFire', { who: who(f, s.to) })
    if (s.effect) return battleText(s.effect === 'sailLost' ? 'sailLost' : s.effect === 'sailTorn' ? 'sailTorn' : s.effect === 'gunSilenced' ? 'gunSilenced' : 'crewOverboard', { who: who(f, s.to) })
    return battleText(s.crit ? 'crit' : 'hit', v)
  }
  if (e.kind === 'brace') return battleText('braced', { who: who(f, e.by) })
  if (e.kind === 'patch') return battleText('patched', { who: who(f, e.by) })
  if (e.kind === 'hail') return battleText(e.success ? 'hailWon' : 'hailFailed')
  if (e.kind === 'fire') return battleText('onFire', { who: who(f, e.ship) })
  if (e.kind === 'fireOut') return battleText('fireOut', { who: who(f, e.ship) })
  if (e.kind === 'sunk') return battleText('shipSunk', { who: who(f, e.ship) })
  if (e.kind === 'yield') return battleText('struck', { who: who(f, e.by) })
  if (e.kind === 'struck') return battleText('struck', { who: who(f, e.ship) })
  if (e.kind === 'end') return outcomeText(e.outcome)
  return ''
}
/** The outcome in words (from the player's side: 'player' is the team that wins or loses). */
export function outcomeId(o: Outcome): BattleTextId {
  if (o.how === 'escaped') return 'escaped'
  if (o.winner === null) return 'drawn'
  if (o.winner === 'player') return o.how === 'sunk' ? 'wonSunk' : 'wonYielded'
  return o.how === 'sunk' ? 'lostSunk' : 'lostYielded'
}
export const outcomeText = (o: Outcome): string => battleText(outcomeId(o))
/** Why an action was refused, in words; `left` = seconds to wait (shown rounded up; for 'outOfRange' the distance in metres). */
/** Q797 (Pavel 2026-11-29: "the seconds that show up during battle are rounded to integers. can you change it to show one digit after the decimal?"): a countdown in seconds with one decimal, rounded UP to the tenth (it reads 0.1 until it is really ready: never '0.0 s' while still waiting). */
export const fightSecs = (s: number): string => (Math.ceil(Math.max(0, s) * 10 - 1e-9) / 10).toFixed(1)
export const reasonText = (r: Reason, left?: number): string => battleText(`reason${r[0]!.toUpperCase()}${r.slice(1)}` as BattleTextId, { n: left === undefined ? undefined : r === 'reloading' || r === 'cooling' ? fightSecs(left) : Math.ceil(left), max: r === 'outOfRange' ? TUNING.battle.cannon.max : undefined })
/** A part's condition 0..1 (the label's bar). */
export function partCondition(s: ShipStats, part: Part): number {
  if (part === 'hull') return s.hullMax ? s.hull / s.hullMax : 0
  if (part === 'sails') return s.sailHp.length ? s.sailHp.reduce((a, b) => a + b, 0) / (s.sailHp.length * B().sailHp) : 0
  if (part === 'gun') { const m = s.gunsMax.port + s.gunsMax.starboard; return m ? gunsTotal(s) / m : 0 }
  return s.crewMax ? s.crew / s.crewMax : 0
}
