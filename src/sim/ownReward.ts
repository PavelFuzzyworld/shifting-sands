// Q621 (Pavel 2026-11-23: "there's a reward for bringing a person to their village. if the person gets to their village on their own, the next time the player goes to that village, the player will get
// the reward money. same amount, no matter how a villager that they rescued actually made it home."): a traveller the player RESCUED (took aboard at least once: every id the scatter lists and the
// rescue lists hold) who reaches their home village by any other means (the traders, src/sim/ownWayHome.ts; a lost fight's scattering that left them at home, src/sim/scatter.ts) leaves the player the
// same bounty (TUNING.money.bounty) as a delivery would. It is OWED, saved (RescueState.owed) and paid the next time the player's ship docks at that village (src/main.ts homeAtDock). Once per
// person: they are added when they come home and removed when paid, and nobody comes home twice. Pure: no engine, no DOM.
import { earn, type Purse } from './purse.ts'
import type { StrandedSite } from './stranded.ts'
import { TUNING } from './tuning.ts'

/** `id` reached home on their own: owed once. `rescued` = the player had rescued them (they were aboard, waiting or riding): anybody else (never rescued) owes nothing. Returns the same array when nothing is added. */
export function oweOwnWay(owed: readonly number[], id: number, rescued: boolean): readonly number[] {
  return !rescued || owed.includes(id) ? owed : [...owed, id]
}

/** The owed people whose home is village `vi`, in the order they came home. */
export const owedAt = (sites: readonly Pick<StrandedSite, 'id' | 'home'>[], owed: readonly number[], vi: number): number[] =>
  owed.filter((id) => sites.find((s) => s.id === id)?.home === vi)

/** Takes `ids` (just paid) off the owed list. */
export const settleOwed = (owed: readonly number[], ids: readonly number[]): number[] => owed.filter((id) => !ids.includes(id))

/** A lost fight's scattering left `ids` at their own village (src/sim/scatter.ts `home`): they join `home` (the ones not there yet) and, all of them having been aboard, are owed. Returns the new lists (same arrays when nothing changed). */
export function scatterHome(home: readonly number[], owed: readonly number[], ids: readonly number[]): { home: readonly number[]; owed: readonly number[] } {
  let h = home, o = owed
  for (const id of ids) if (!h.includes(id)) { h = [...h, id]; o = oweOwnWay(o, id, true) }
  return { home: h, owed: o }
}

/** The player docked at village `vi` (a REAL docking: the 'docked' arrival, fast travel included; never the shout form at a dockless village, the Inn's pick-up row, or the wake-up after a lost fight: Pavel 2026-11-23 "only when you dock at their village"): everybody owed whose home it is is paid the bounty (the purse's ledger gets a line each, like a delivery), once. Returns the new purse and owed list, who was paid and the coins kept. */
export function payOwed(purse: Purse, owed: readonly number[], sites: readonly Pick<StrandedSite, 'id' | 'home'>[], vi: number, fx: { grossMul?: number; mates?: readonly { cut: number }[] } = {}): { purse: Purse; owed: number[]; ids: number[]; kept: number } {
  const ids = owedAt(sites, owed, vi)
  let p = purse, kept = 0
  for (let k = 0; k < ids.length; k++) { const r = earn(p, 'bounty', TUNING.money.bounty, vi, fx.grossMul ?? 1, fx.mates ?? []); p = r.purse; kept += r.kept }
  return { purse: p, owed: settleOwed(owed, ids), ids, kept }
}

// ---------- the saves (their own keys: a build from before Q621 rewrites the rescue key without them, 0.7.0's Version row, Q371) ----------

export const owedKey = (seed: number): string => `shifting-sands:owed:v1:seed${seed}`
export const encodeOwed = (owed: readonly number[]): string => JSON.stringify(owed)
/** The saved owed list: integers in [0, count), each once; anything else gives []. */
export function decodeOwed(text: string | null | undefined, count: number): number[] {
  if (!text) return []
  try {
    const o = JSON.parse(text) as unknown
    return Array.isArray(o) ? [...new Set((o as unknown[]).filter((id): id is number => Number.isInteger(id) && (id as number) >= 0 && (id as number) < count))] : []
  } catch {
    return []
  }
}

/** Q621 (Pavel 2026-11-23, "once per person per village"): which travellers the player was already told about at which village: [id, village] pairs, saved per seed so a reload does not tell again. */
export const metKey = (seed: number): string => `shifting-sands:met:v1:seed${seed}`
export const encodeMet = (met: readonly (readonly [number, number])[]): string => JSON.stringify(met)
export function decodeMet(text: string | null | undefined, count: number, villages: number): [number, number][] {
  if (!text) return []
  try {
    const o = JSON.parse(text) as unknown
    if (!Array.isArray(o)) return []
    return (o as unknown[]).flatMap((q): [number, number][] => (Array.isArray(q) && q.length === 2 && Number.isInteger(q[0]) && q[0] >= 0 && q[0] < count && Number.isInteger(q[1]) && q[1] >= 0 && q[1] < villages ? [[q[0], q[1]]] : [])).slice(-2000)
  } catch {
    return []
  }
}
