// Q497, the saved fight and what the end of a fight does to the world, PURE (no engine, no DOM). The save (key battle:v2:seed<N>, v1 saves are dropped) holds every ship's pose and speed next to the fight's own text (src/sim/fight.ts
// `encodeFight`), written every `saveEvery` s of fight time and on every event (a shot fired or landed, an action, the end), so a reload neither escapes a fight nor re-rolls a shot. `settleAll` turns a finished fight into per-ship results (the pirate's fate, the timber that
// changes hands, whether the player wakes at a village) for any number of ships. src/sim/encounter.ts keeps the player's hull helpers used here.
import { decodeFightState, encodeFight, type Fight, type FightShip, type Outcome, type ShipId } from './fight.ts'
import { clampHull, hullMax, type Choice } from './encounter.ts'
import { TUNING } from './tuning.ts'

/** The player's team label (the team whose loss wakes the player at a village). */
export const PLAYER_TEAM = 'player'
export const fightKey = (seed: number): string => `shifting-sands:battle:v2:seed${seed}`
/** Q518: a loss that has begun but not yet reached its wake (the black scene), for a loss with no fight to keep saved (a line ship catching an unarmed boat): set when it begins, cleared at the wake, so a reload during the scene meets the loss again. */
export const lossKey = (seed: number): string => `shifting-sands:loss:v1:seed${seed}`
export const LOSS_PENDING = '1'
export const lossPendingOf = (text: string | null | undefined): boolean => text === LOSS_PENDING
/** Review 2026-11-20: should a saved loss marker begin its loss again on load? Only in free sailing of the real world (not in a test scene) and with no saved fight (that one is resumed instead, and its own loss follows): anything else is a stale marker, which the caller clears. */
export const lossReplays = (pending: boolean, inScene: boolean, fightSaved: boolean): boolean => pending && !inScene && !fightSaved

/** Where a ship was and how it moved (the pirates also need their yaw rate to resume turning). */
export interface SavedShip { id: ShipId; x: number; z: number; heading: number; vx: number; vz: number; yawRate: number }
export interface SavedFight { ships: SavedShip[]; fight: Fight }
const r2 = (v: number): number => Math.round(v * 100) / 100

/** The save of a fight: [2, [[id, x, z, heading, vx, vz, yawRate] ...], the fight's own text]. */
export const encodeSaved = (s: SavedFight): string => JSON.stringify([2, s.ships.map((p) => [p.id, r2(p.x), r2(p.z), r2(p.heading), r2(p.vx), r2(p.vz), r2(p.yawRate)]), encodeFight(s.fight)])
/** A saved fight, or undefined for anything missing or malformed (a v1 save, a pose outside the world `limit`, a ship without a pose, an unreadable fight). */
export function decodeSaved(text: string | null | undefined, limit: number): SavedFight | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || a[0] !== 2 || a.length !== 3 || !Array.isArray(a[1]) || typeof a[2] !== 'string') return undefined
    const ships: SavedShip[] = []
    for (const row of a[1] as unknown[]) {
      if (!Array.isArray(row) || row.length !== 7 || typeof row[0] !== 'string' || !row.slice(1).every((v) => typeof v === 'number' && Number.isFinite(v))) return undefined
      const [id, x, z, heading, vx, vz, yawRate] = row as [string, number, number, number, number, number, number]
      if (Math.abs(x) > limit || Math.abs(z) > limit || Math.abs(vx) > 200 || Math.abs(vz) > 200) return undefined
      ships.push({ id, x, z, heading, vx, vz, yawRate })
    }
    const fight = decodeFightState(a[2])
    if (!fight || new Set(ships.map((s) => s.id)).size !== ships.length || !fight.ships.every((s) => ships.some((p) => p.id === s.id))) return undefined
    return { ships, fight }
  } catch { return undefined }
}

// ---------- the ends ----------

/** What a finished fight did to one pirate ship (src/sim/pirates.ts endEngage): it sank, was robbed / spared after a surrender, the fight was a draw, it won (the player lost), or it was escaped from / got away. */
export interface ShipResult { pirate: 'sunk' | 'robbed' | 'spared' | 'drawn' | 'won' | 'escaped'; gain: number }
export interface Settlement {
  /** Per ship that is not the player's. */
  ships: Record<ShipId, ShipResult>
  /** Timber the player gains (cargo taken) in total, whether the player lost the fight (timber gone, wakes at a village), whether the player's ships got away. */
  gain: number; lose: boolean; wake: boolean; escaped: boolean
  /** Pavel 2026-11-20: the player YIELDED (struck their colours): a loss without the wake: the pirates take the lumber and a share of the coins and let the ship go, damage and all (`yieldedOf`). */
  yielded: boolean
}
/** Did the player's side lose by striking its colours (Yield) rather than by being sunk / burned? */
export const yieldedOf = (f: Fight): boolean => !!f.over && f.over.winner !== null && f.over.winner !== PLAYER_TEAM && f.ships.some((s) => s.side === PLAYER_TEAM && s.status === 'struck')
/** The player's ships' hull after the fight: the fight's own (patching counts), at least 1; after a loss whole again (the player wakes repaired). Keyed by ship id. */
export function hullsAfter(f: Fight): Record<ShipId, number> {
  const lost = f.over?.winner !== null && f.over?.winner !== undefined && f.over.winner !== PLAYER_TEAM && !yieldedOf(f) // (a yield keeps the ship as the fight left it)
  return Object.fromEntries(f.ships.filter((s) => s.side === PLAYER_TEAM).map((s) => [s.id, lost ? hullMax(s.vessel) : clampHull(s.stats.hull, s.vessel)]))
}
/** The screen an outcome ends in: a win by surrender asks what to do with the cargo (only when some struck pirate still has some: `hasCargo`); anything else is one button. */
export function endingOfFight(f: Fight, hasCargo: (id: ShipId) => boolean): 'continue' | 'loot' {
  const o = f.over
  return o && o.winner === PLAYER_TEAM && o.how === 'yielded' && f.ships.some((s) => s.side !== PLAYER_TEAM && s.status === 'struck' && hasCargo(s.id)) ? 'loot' : 'continue'
}
/** The effects of a finished fight (`choices` = Take / Let go per struck pirate ship; a missing one counts as Let go). Losing = the winner is a team other than the player: the timber is lost and the player wakes (the caller scatters everyone aboard, src/sim/scatter.ts). */
export function settleAll(f: Fight, choices: Record<ShipId, Choice> = {}): Settlement {
  const o: Outcome = f.over ?? { winner: null, how: 'drawn', fates: {} }
  const lose = o.winner !== null && o.winner !== PLAYER_TEAM
  const ships: Record<ShipId, ShipResult> = {}
  let gain = 0
  for (const s of f.ships) {
    if (s.side === PLAYER_TEAM) continue
    ships[s.id] = resultOf(s, o, choices[s.id])
    gain += ships[s.id]!.gain
  }
  const escaped = o.how === 'escaped' && f.ships.some((s) => s.side === PLAYER_TEAM && s.status === 'escaped')
  const yielded = lose && yieldedOf(f)
  return { ships, gain, lose, wake: lose && !yielded, escaped, yielded }
}
function resultOf(s: FightShip, o: Outcome, choice?: Choice): ShipResult {
  if (s.status === 'sunk') return { pirate: 'sunk', gain: 0 }
  if (s.status === 'escaped' || o.how === 'escaped') return { pirate: 'escaped', gain: 0 }
  if (s.status === 'struck') return choice === 'take' ? { pirate: 'robbed', gain: TUNING.pirates.cargo } : { pirate: 'spared', gain: 0 }
  return o.winner === s.side ? { pirate: 'won', gain: 0 } : { pirate: 'drawn', gain: 0 }
}
