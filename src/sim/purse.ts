// Q405 (Pavel 2026-11-17: "coins now"): the player's money. Coins come from jobs (a traveller brought home, timber sold, a pirate's strongbox, a wreck) and are kept in a purse with a short ledger of what came in. A
// hired hand (Q403 phase 6: a villager who joins the crew) and a traveller working a Mate spot (Q657 S2) take a cut of every income: `splitIncome` shares it out, the player keeps the rest. A hull repair at a dock costs coins (`spend`, `repairQuote`; Pavel 2026-11-20); nothing else does yet. Pure: no engine, no DOM; saved per world seed
// (src/mapStore.ts) under its own key, not with the run: Utopia and the test scenes never touch it, New game clears it. Names come from the villager at display time, never from here.
import { TUNING } from './tuning.ts'
import { handOverMul } from './skills.ts'

/** A hired hand (Q657 S3, src/sim/hiring.ts): the villager they are (their home village `vi` and their number `idx` in its people: src/sim/villagers.ts; their skills are `hireSkills` of that key: `personSkills`, or the world's cast, Q664), the Mate spot they work (0-based) and the cut (% of every income, may end in .5) they were hired for, and what they have earned so far. In memory the purse holds them; they are SAVED under their own key (hiresKey) and the purse's own key writes `hires: []`, so 0.7.0 still reads it. */
export interface Hire { vi: number; idx: number; spot: number; cut: number; earned: number }

export type IncomeKind = 'bounty' | 'timber' | 'loot' | 'salvage' | 'find' | 'photo' | 'harold' | 'race' | 'wanted' // (review: not 'trade': a sale goes through `sellTrade`, so `earn` can never cut the capital or add the Trader twice)
/** One line of the ledger: what happened (`robbed` = coins lost to pirates, `repair` = coins paid for a hull repair, `goods` = coins paid for trade goods, Q662; a `trade` line is a sale: gross = capital + profit, kept = capital + what the crew left), the gross amount, what the player kept (negative for a robbery or a payment), and the village it concerns (-1 none). */
export interface LedgerEntry { kind: IncomeKind | 'robbed' | 'repair' | 'goods' | 'ship' | 'trade'; gross: number; kept: number; v: number }
export interface Payout { hire: number; amount: number }
export interface Purse { coins: number; hires: Hire[]; ledger: LedgerEntry[] }

export const emptyPurse = (): Purse => ({ coins: 0, hires: [], ledger: [] })
export const purseKey = (seed: number): string => `shifting-sands:purse:v1:seed${seed}`

/** Shares `gross` coins out: each hire takes floor(gross x cut / 100); the player keeps the rest (never less than 0). */
export function splitIncome(gross: number, hires: readonly Pick<Hire, 'cut'>[]): { kept: number; payouts: Payout[] } {
  const g = Math.max(0, Math.floor(gross)), payouts = hires.map((h, hire) => ({ hire, amount: Math.floor(g * Math.max(0, h.cut) / 100) }))
  return { kept: Math.max(0, g - payouts.reduce((a, p) => a + p.amount, 0)), payouts }
}

/** Earns `gross` coins (a job's pay, times the trader's bonus `grossMul`, rounded): the hires and the working `mates` (Q657 S2: travellers in Mate spots, each `{ cut }` in %) take their cuts, the player keeps the rest, the ledger notes it (the newest last, at most TUNING.money.ledger). Returns the new purse and what was kept and paid out. */
export function earn(p: Purse, kind: IncomeKind, gross: number, v = -1, grossMul = 1, mates: readonly Pick<Hire, 'cut'>[] = []): { purse: Purse; kept: number; payouts: Payout[]; gross: number } {
  const g = Math.max(0, Math.round(gross * grossMul)), { kept, payouts } = splitIncome(g, [...p.hires, ...mates]) // (Q657 S2: the working Mates' cuts follow the hires' in `payouts`; a Mate's earnings are not saved, only the ledger notes the sharing)
  const hires = p.hires.map((h, i) => ({ ...h, earned: h.earned + (payouts[i]?.amount ?? 0) }))
  const ledger = [...p.ledger, { kind, gross: g, kept, v }].slice(-TUNING.money.ledger)
  return { purse: { coins: p.coins + kept, hires, ledger }, kept, payouts, gross: g }
}

/** Q662: sells trade goods bought for `capital` coins at a profit of `profit` (0 for selling back where they were bought): the hires and the working `mates` take their cuts of the PROFIT only (no trader bonus here: the Trader's skill is already in the profit's rate), the capital comes back whole. One ledger line: gross = capital + profit, kept = capital + what the player kept of the profit. Returns the new purse, the profit kept, the payouts (hires first, then the mates) and the gross. */
export function sellTrade(p: Purse, capital: number, profit: number, v = -1, mates: readonly Pick<Hire, 'cut'>[] = []): { purse: Purse; kept: number; payouts: Payout[]; gross: number } {
  const cap = Math.max(0, Math.floor(capital)), { kept, payouts } = splitIncome(Number.isFinite(profit) ? profit : 0, [...p.hires, ...mates])
  const hires = p.hires.map((h, i) => ({ ...h, earned: h.earned + (payouts[i]?.amount ?? 0) }))
  const gross = cap + (Number.isFinite(profit) ? Math.max(0, Math.floor(profit)) : 0), ledger = [...p.ledger, { kind: 'trade' as const, gross, kept: cap + kept, v }].slice(-TUNING.money.ledger)
  return { purse: { coins: p.coins + cap + kept, hires, ledger }, kept, payouts, gross }
}

/** Loses up to `n` coins (a robbery): returns the new purse and how many were really lost (never more than the purse holds). */
export function loseCoins(p: Purse, n: number, v = -1): { purse: Purse; lost: number } {
  const lost = Math.max(0, Math.min(p.coins, Math.floor(n)))
  if (lost === 0) return { purse: p, lost }
  return { purse: { ...p, coins: p.coins - lost, ledger: [...p.ledger, { kind: 'robbed' as const, gross: lost, kept: -lost, v }].slice(-TUNING.money.ledger) }, lost }
}

/** Pays `n` coins (never more than the purse holds) for `kind` (a hull repair, or trade goods: Q662): the ledger notes it (gross n, kept -n). Returns the new purse and what was really paid. */
export function spend(p: Purse, kind: 'repair' | 'goods' | 'ship', n: number, v = -1): { purse: Purse; paid: number } {
  const paid = Math.max(0, Math.min(p.coins, Math.floor(n)))
  if (paid === 0) return { purse: p, paid }
  return { purse: { ...p, coins: p.coins - paid, ledger: [...p.ledger, { kind, gross: paid, kept: -paid, v }].slice(-TUNING.money.ledger) }, paid }
}

/** A hull repair at a dock (the hull is `now` of `max`, the purse holds `coins`, a point costs `perPoint`). Q692 (Pavel 2026-11-24: "it won't be possible to heal just 1-2 points, it's always 3 (up to vessel
 *  max), for 15 coins"): one repair is a PACK of `pack` points (TUNING.money.repairPack) for pack x perPoint coins, the points capped at the hull's gap (the price is not). `points` = what it mends (0 = the hull
 *  is whole), `cost` = its price, `ok` = the purse pays it, `full` = it makes the hull whole. */
export function repairQuote(now: number, max: number, coins: number, perPoint: number, pack: number = TUNING.money.repairPack): { points: number; cost: number; ok: boolean; full: boolean } {
  const gap = Math.max(0, Math.floor(max) - Math.floor(now)), per = Math.max(1, Math.floor(perPoint)), n = Math.max(1, Math.floor(pack))
  const points = Math.min(gap, n), cost = n * per
  return { points, cost, ok: points > 0 && Math.max(0, coins) >= cost, full: points === gap }
}

/** Q750 (Pavel 2026-11-28): what a FULL repair of a hull costs at a dock: every pack from `now` to `max` at `perPoint` per point (the sailboat 0 -> 5 = two packs of 15 = 30; a whole hull = 0). What a ship sunk by a ship of the pirate line pays: the caller takes at most the purse. */
export function fullRepairCost(now: number, max: number, perPoint: number, pack: number = TUNING.money.repairPack): number {
  let cost = 0, at = Math.floor(now), guard = 0
  while (at < Math.floor(max) && guard++ < 1000) { const q = repairQuote(at, max, Infinity, perPoint, pack); if (q.points <= 0) break; cost += q.cost; at += q.points }
  return cost
}

/** What the pirates take of the coins on a yield: floor(coins x TUNING.money.yieldShare x the hand-over discount of the player's Fighter level, Q657 S2: 10 % less per level above 1). */
export const yieldShareOf = (fighter = 1): number => TUNING.money.yieldShare * handOverMul(fighter)
export const yieldCoins = (coins: number, fighter = 1): number => Math.floor(Math.max(0, coins) * yieldShareOf(fighter) + 1e-9)

const KINDS: readonly LedgerEntry['kind'][] = ['bounty', 'timber', 'loot', 'salvage', 'robbed', 'find', 'repair', 'goods', 'trade', 'photo', 'harold', 'race', 'ship', 'wanted'] // (Q783: 'ship' last, so a saved index keeps its meaning; Q771: 'wanted', the named pirates' bounty, after it)
export const encodePurse = (p: Purse): string => JSON.stringify({ v: 1, coins: p.coins, hires: [], ledger: p.ledger.map((e) => [KINDS.indexOf(e.kind), e.gross, e.kept, e.v]) })

/** A saved purse; an empty one for anything missing, malformed or of another version. Bad ledger lines are dropped one by one; numbers are clamped to sane integers. The hires are NOT in it (their own key, src/sim/hiring.ts). */
export function decodePurse(text: string | null | undefined): Purse {
  if (!text) return emptyPurse()
  try {
    const o = JSON.parse(text) as { v?: unknown; coins?: unknown; hires?: unknown; ledger?: unknown }
    if (!o || o.v !== 1) return emptyPurse()
    const int = (n: unknown, lo: number, hi: number): number | undefined => (typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : undefined)
    const coins = int(o.coins, 0, 1e9) ?? 0
    const ledger: LedgerEntry[] = []
    if (Array.isArray(o.ledger)) for (const r of o.ledger) {
      if (!Array.isArray(r) || r.length !== 4) continue
      const [k, gross, kept, v] = [int(r[0], 0, KINDS.length - 1), int(r[1], 0, 1e9), int(r[2], -1e9, 1e9), int(r[3], -1, 1e6)]
      if (k === undefined || gross === undefined || kept === undefined || v === undefined) continue
      ledger.push({ kind: KINDS[k]!, gross, kept, v })
    }
    return { coins, hires: [], ledger: ledger.slice(-TUNING.money.ledger) } // (the hires are read from their own key, src/mapStore.ts loadPurse)
  } catch {
    return emptyPurse()
  }
}
