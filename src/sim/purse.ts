// Q405 (Pavel 2026-11-17: "coins now"): the player's money. Coins come from jobs (a traveller brought home, timber sold, a pirate's strongbox, a wreck) and are kept in a purse with a short ledger of what came in. A
// hired hand (Q403 phase 6: a villager who joins the crew) takes a cut of every income: `splitIncome` shares it out, the player keeps the rest. Nothing costs coins yet. Pure: no engine, no DOM; saved per world seed
// (src/mapStore.ts) under its own key, not with the run: Utopia and the test scenes never touch it, Reset everything clears it. Names come from the villager at display time, never from here.
import { TUNING } from './tuning.ts'

/** PLACEHOLDER, to be replaced in phase 6 by Q406 (Pavel 2026-11-17): four skills pilot / fighter / trader / engineer, each 1-5, derived from the villager, cut = 5 + sum(skill - 1) %. No hire has ever been saved, so the v1 hire shape may still change freely. */
export type Skill = 'sailor' | 'lookout' | 'trader' | 'stevedore'
export const SKILLS: readonly Skill[] = ['sailor', 'lookout', 'trader', 'stevedore']
/** A hired hand: the villager they are (their home village `vi` and their number `idx` in its people: src/sim/villagers.ts), the skill and the cut (% of every income) they were hired with, and what they have earned for themselves so far. */
export interface Hire { vi: number; idx: number; skill: Skill; cut: number; earned: number }

export type IncomeKind = 'bounty' | 'timber' | 'loot' | 'salvage' | 'find'
/** One line of the ledger: what happened (`robbed` = coins lost to pirates), the gross amount, what the player kept (negative for a robbery), and the village it concerns (-1 none). */
export interface LedgerEntry { kind: IncomeKind | 'robbed'; gross: number; kept: number; v: number }
export interface Payout { hire: number; amount: number }
export interface Purse { coins: number; hires: Hire[]; ledger: LedgerEntry[] }

export const emptyPurse = (): Purse => ({ coins: 0, hires: [], ledger: [] })
export const purseKey = (seed: number): string => `shifting-sands:purse:v1:seed${seed}`

/** Shares `gross` coins out: each hire takes floor(gross x cut / 100); the player keeps the rest (never less than 0). */
export function splitIncome(gross: number, hires: readonly Pick<Hire, 'cut'>[]): { kept: number; payouts: Payout[] } {
  const g = Math.max(0, Math.floor(gross)), payouts = hires.map((h, hire) => ({ hire, amount: Math.floor(g * Math.max(0, h.cut) / 100) }))
  return { kept: Math.max(0, g - payouts.reduce((a, p) => a + p.amount, 0)), payouts }
}

/** Earns `gross` coins (a job's pay, times the trader's bonus `grossMul`, rounded): the hires take their cuts, the player keeps the rest, the ledger notes it (the newest last, at most TUNING.money.ledger). Returns the new purse and what was kept and paid out. */
export function earn(p: Purse, kind: IncomeKind, gross: number, v = -1, grossMul = 1): { purse: Purse; kept: number; payouts: Payout[]; gross: number } {
  const g = Math.max(0, Math.round(gross * grossMul)), { kept, payouts } = splitIncome(g, p.hires)
  const hires = p.hires.map((h, i) => ({ ...h, earned: h.earned + (payouts[i]?.amount ?? 0) }))
  const ledger = [...p.ledger, { kind, gross: g, kept, v }].slice(-TUNING.money.ledger)
  return { purse: { coins: p.coins + kept, hires, ledger }, kept, payouts, gross: g }
}

/** Loses up to `n` coins (a robbery): returns the new purse and how many were really lost (never more than the purse holds). */
export function loseCoins(p: Purse, n: number, v = -1): { purse: Purse; lost: number } {
  const lost = Math.max(0, Math.min(p.coins, Math.floor(n)))
  if (lost === 0) return { purse: p, lost }
  return { purse: { ...p, coins: p.coins - lost, ledger: [...p.ledger, { kind: 'robbed' as const, gross: lost, kept: -lost, v }].slice(-TUNING.money.ledger) }, lost }
}

/** What the pirates take of the coins on a yield: floor(coins x TUNING.money.yieldShare). */
export const yieldCoins = (coins: number): number => Math.floor(Math.max(0, coins) * TUNING.money.yieldShare)

const KINDS: readonly LedgerEntry['kind'][] = ['bounty', 'timber', 'loot', 'salvage', 'robbed', 'find']
export const encodePurse = (p: Purse): string => JSON.stringify({ v: 1, coins: p.coins, hires: p.hires.map((h) => [h.vi, h.idx, SKILLS.indexOf(h.skill), h.cut, h.earned]), ledger: p.ledger.map((e) => [KINDS.indexOf(e.kind), e.gross, e.kept, e.v]) })

/** A saved purse; an empty one for anything missing, malformed or of another version. Bad hires and ledger lines are dropped one by one; numbers are clamped to sane integers. */
export function decodePurse(text: string | null | undefined, villages = 1e6): Purse {
  if (!text) return emptyPurse()
  try {
    const o = JSON.parse(text) as { v?: unknown; coins?: unknown; hires?: unknown; ledger?: unknown }
    if (!o || o.v !== 1) return emptyPurse()
    const int = (n: unknown, lo: number, hi: number): number | undefined => (typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : undefined)
    const coins = int(o.coins, 0, 1e9) ?? 0
    const hires: Hire[] = [], ledger: LedgerEntry[] = []
    if (Array.isArray(o.hires)) for (const r of o.hires) {
      if (!Array.isArray(r) || r.length !== 5) continue
      const [vi, idx, sk, cut, earned] = [int(r[0], 0, villages - 1), int(r[1], 0, 1e4), int(r[2], 0, SKILLS.length - 1), int(r[3], 0, 100), int(r[4], 0, 1e9)]
      if (vi === undefined || idx === undefined || sk === undefined || cut === undefined || earned === undefined) continue
      if (hires.some((h) => h.vi === vi && h.idx === idx)) continue // (one villager is one hand)
      hires.push({ vi, idx, skill: SKILLS[sk]!, cut, earned })
    }
    if (Array.isArray(o.ledger)) for (const r of o.ledger) {
      if (!Array.isArray(r) || r.length !== 4) continue
      const [k, gross, kept, v] = [int(r[0], 0, KINDS.length - 1), int(r[1], 0, 1e9), int(r[2], -1e9, 1e9), int(r[3], -1, 1e6)]
      if (k === undefined || gross === undefined || kept === undefined || v === undefined) continue
      ledger.push({ kind: KINDS[k]!, gross, kept, v })
    }
    return { coins, hires, ledger: ledger.slice(-TUNING.money.ledger) }
  } catch {
    return emptyPurse()
  }
}
