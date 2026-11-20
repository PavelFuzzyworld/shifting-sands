// The pirates' encounters in free sailing (Q376 slice 2), pure: the opening of a Standoff (the stage: both ships where they are, turned broadside to each other, Q402), what the ends of a Standoff do to the world
// (`settle`: the pirate's fate, the timber that changes hands, whether the player wakes at a village), the player's hull health (a persistent stat, repaired free at a dock), where the player wakes (`wakeVillage`) and the save of a
// fight in progress (key battle:v1:seed<N>, written right after every action: the fight is always at the player's turn or over, so a reload neither escapes it nor re-rolls the dice). Words are in src/content/battle.ts.
import { decodeBattle, encodeBattle, type BattleState, type Outcome } from './battle.ts'
import type { FlatPose } from './battleSetup.ts'
import { TUNING } from './tuning.ts'
import { isShipTier, tierOf, type Vessel } from './vessel.ts'

// ---------- the player's hull ----------

/** The player's full hull: its tier's `hull` (TUNING.tiers, Q497; the sand ship = T3 = 12, the default and the answer for the unarmed vessels too, so sailing the sailboat never clobbers a saved hull). */
export const hullMax = (vessel: Vessel = 'ship'): number => tierOf(isShipTier(vessel) ? vessel : 'ship').hull
/** A hull value kept inside 1..max (a saved or carried one; a missing one is whole). The hull never sits at 0 outside a fight: a ship that reaches 0 loses the fight and wakes repaired. */
export const clampHull = (h: number | undefined, vessel: Vessel = 'ship'): number => (h === undefined || !Number.isFinite(h) ? hullMax(vessel) : Math.max(1, Math.min(hullMax(vessel), Math.round(h))))
/** Is the hull damaged? */
export const needsRepair = (h: number, vessel: Vessel = 'ship'): boolean => h < hullMax(vessel)

// ---------- the stage ----------

export interface Stage { player: FlatPose; enemy: FlatPose; mid: { x: number; z: number } }
/**
 * The poses of a Standoff (Q402, Pavel 2026-11-17: "the ships don't have to be in any kind of relative position, they just have to be close enough. once they are close, lock their positions, then turn both so they are in
 * fighting stances, then fight"): both ships STAY WHERE THEY ARE and only turn, to the same heading, broadside to each other (the pirate on the player's starboard, as the view and the guns expect). No room is needed.
 */
export function stageFor(player: { x: number; z: number; heading?: number }, enemy: { x: number; z: number }): Stage {
  const dx = enemy.x - player.x, dz = enemy.z - player.z, d = Math.hypot(dx, dz), minGap = TUNING.battle.minGap
  const h = d > 1e-6 ? Math.atan2(-dz / d, dx / d) : (player.heading ?? 0) // (right(h) = (cos h, -sin h) points at the pirate; on top of each other: the player's own heading)
  // (review: a pirate that closed in to touching would lie hull in hull once both turn: it stands off to `minGap` m along the same bearing; the opening's glide blends the distance, so it slides there)
  const g = Math.max(d, minGap), ex = player.x + Math.cos(h) * g, ez = player.z - Math.sin(h) * g
  return { player: { x: player.x, z: player.z, heading: h }, enemy: { x: ex, z: ez, heading: h }, mid: { x: (player.x + ex) / 2, z: (player.z + ez) / 2 } }
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const lerpAngle = (a: number, b: number, u: number): number => a + wrap(b - a) * u
export const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }
/** A heading `u` (0..1, eased) of the way from `a` to `b`, the shorter way round (the ships' turn into their stances). */
export const turnHeading = (a: number, b: number, u: number): number => lerpAngle(a, b, smooth(u))

/** The pirate's pose `u` (0..1) of the way from its pose `from` to the stage's `to`, sweeping round the player's ship `centre` (never through it): the bearing turns by the shorter way, the distance and the heading blend. Since Q402 the stage keeps the pirate where it is, so this only turns it. */
export function glidePose(from: FlatPose, to: FlatPose, centre: { x: number; z: number }, u: number): FlatPose {
  const k = smooth(u)
  const a0 = Math.atan2(from.z - centre.z, from.x - centre.x), a1 = Math.atan2(to.z - centre.z, to.x - centre.x)
  const d0 = Math.hypot(from.x - centre.x, from.z - centre.z), d1 = Math.hypot(to.x - centre.x, to.z - centre.z)
  const a = lerpAngle(a0, a1, k), d = d0 + (d1 - d0) * k
  return { x: centre.x + Math.cos(a) * d, z: centre.z + Math.sin(a) * d, heading: lerpAngle(from.heading, to.heading, k) }
}

// ---------- the ends ----------

export type Choice = 'take' | 'letgo'
/** What a finished Standoff does: the pirate's fate (pirates.ts `endEngage`), the timber the player gains (cargo taken / a wreck salvaged later) or loses, and whether the player wakes at a village (a loss). `ending` = how the outcome screen closes: 'continue' (one button) or 'loot' (Take their cargo / Let them go). */
export interface Settle { pirate: 'sunk' | 'robbed' | 'spared' | 'drawn' | 'won'; gain: number; lose: boolean; wake: boolean }
export type Ending = 'continue' | 'loot'
/** The screen an outcome ends in: a surrender asks what to do with the cargo (only when they still have some). */
export const endingOf = (o: Outcome, hasCargo: boolean): Ending => (o.winner === 'player' && o.how === 'yielded' && hasCargo ? 'loot' : 'continue')
/** The effects of an outcome (`choice` only matters for a surrender with cargo). A loss loses the timber, wakes the player and scatters everyone aboard (Q395, src/sim/scatter.ts: the caller does that). */
export function settle(o: Outcome, choice?: Choice): Settle {
  if (o.winner === 'enemy') return { pirate: 'won', gain: 0, lose: true, wake: true }
  if (o.winner === null) return { pirate: 'drawn', gain: 0, lose: false, wake: false }
  if (o.how === 'sunk') return { pirate: 'sunk', gain: 0, lose: false, wake: false }
  return choice === 'take' ? { pirate: 'robbed', gain: TUNING.pirates.cargo, lose: false, wake: false } : { pirate: 'spared', gain: 0, lose: false, wake: false }
}
/** The player's hull after a fight: the fight's own (patching counts), at least 1; after a loss the hull is whole again (the player wakes repaired). */
export const hullAfter = (s: BattleState): number => (s.over?.winner === 'enemy' ? hullMax(s.vessel) : clampHull(s.ships.player.hull, s.vessel))

/** The village the player wakes at after a loss: the last FOUND village (in the order found) that has a dock, else village 0. `docks(vi)` = how many docks it has built. */
export function wakeVillage(found: readonly number[], docks: (vi: number) => number): number {
  for (let i = found.length - 1; i >= 0; i--) if (docks(found[i]!) > 0) return found[i]!
  return 0
}

/** The dock slot the player wakes at: the first built slot no trade ship claims, else the first one (`slots` = the village's built dock slots, `claimed` = berthClaims). */
export const wakeSlot = (slots: readonly number[], claimed: ReadonlySet<number>): number => slots.find((s) => !claimed.has(s)) ?? slots[0] ?? 0

/** Timber after a loss: none (the pirates take it). The people aboard are scattered (src/sim/scatter.ts, Q395). */
export const timberAfterLoss = (): number => 0

// ---------- the fade of a loss ----------

/** The black overlay's opacity `t` seconds into the loss fade (out, hold at black, in), and the moment (`at`) the world changes under it. */
export function fadeAlpha(t: number): number {
  const F = TUNING.pirates.fade
  if (t < F.out) return smooth(t / F.out)
  if (t < F.out + F.hold) return 1
  return 1 - smooth((t - F.out - F.hold) / F.in)
}
export const fadeSwitchAt = (): number => TUNING.pirates.fade.out + TUNING.pirates.fade.hold * 0.5
export const fadeLength = (): number => TUNING.pirates.fade.out + TUNING.pirates.fade.hold + TUNING.pirates.fade.in

// ---------- the saved fight ----------

export const battleKey = (seed: number): string => `shifting-sands:battle:v1:seed${seed}`
export interface SavedFight { pirate: number; stage: Stage; battle: BattleState }
const r2 = (v: number): number => Math.round(v * 100) / 100

/** The save of a fight: [1, pirate id, player x, z, heading, pirate x, z, heading, the battle's own text]. */
export function encodeFight(f: SavedFight): string {
  const P = f.stage.player, E = f.stage.enemy
  return JSON.stringify([1, f.pirate, r2(P.x), r2(P.z), r2(P.heading), r2(E.x), r2(E.z), r2(E.heading), encodeBattle(f.battle)])
}
/** A saved fight, or undefined for anything missing or malformed. */
export function decodeFight(text: string | null | undefined, limit: number): SavedFight | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || a[0] !== 1 || a.length !== 9) return undefined
    const n = a.slice(1, 8) as unknown[]
    if (!n.every((v) => typeof v === 'number' && Number.isFinite(v)) || typeof a[8] !== 'string') return undefined
    const [pirate, px, pz, ph, ex, ez, eh] = n as number[]
    if (!Number.isInteger(pirate) || pirate! < 0 || [px, pz, ex, ez].some((v) => Math.abs(v!) > limit)) return undefined
    const battle = decodeBattle(a[8])
    if (!battle) return undefined
    const player = { x: px!, z: pz!, heading: ph! }, enemy = { x: ex!, z: ez!, heading: eh! }
    return { pirate: pirate!, stage: { player, enemy, mid: { x: (player.x + enemy.x) / 2, z: (player.z + enemy.z) / 2 } }, battle }
  } catch { return undefined }
}
