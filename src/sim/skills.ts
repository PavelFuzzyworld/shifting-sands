// Q657 / Q659 / Q406 (Pavel 2026-11-23): the four skills, the traits that name them, and the player's point-buy. Pure: no engine, no DOM; the storage calls are in src/mapStore.ts, the words in src/content/skills.ts.
// Pavel's decisions: four skills PILOT / FIGHTER / TRADER / ENGINEER, each 1-5, all start at 1, the player spends 6 points (the first sail's tips say so; no respec). TRAITS are names for stat profiles, good and bad
// ("speed demon" = a high Pilot, later racing quests), shown before hiring. Skills GROW from more than points: characters, equipment, upgrades you buy, artifacts you hold (a truth ring): so the number the game uses
// is a MODIFIER STACK, `effectiveSkills(base, sources)`, where each source adds (or takes) a delta to one skill; only the player's own points exist in S1, the stack is the hook (Q660 characters, Q360 upgrades, artifacts).
// S1 had NO gameplay effect. S2 (Q657, Pavel 2026-11-24): ONLY WORKING PEOPLE COUNT for the ship's skills (the Captain and the travellers in Mate spots, Q636; passengers count for nothing: "let's try that"), and a Mate TAKES A CUT of every income
// (the hire formula, `cutOf` haggled by the crew's best Trader; the player takes no cut). The effects: the Pilot's is TUNING.battle.skill.pilot (src/sim/fight.ts skillMuls: speed, acceleration, turning), the rest TUNING.skills.effect; hiring at the Inn is S3.
import { TUNING } from './tuning.ts'
import { stream } from './rng.ts'
import type { HullKind } from './hulls.ts'

/** The skills, in the order they are saved and shown (append-only: a save holds them by position). */
export type SkillId = 'pilot' | 'fighter' | 'trader' | 'engineer'
export const SKILL_IDS: readonly SkillId[] = ['pilot', 'fighter', 'trader', 'engineer']
/** Every skill's level (min..max). Assignable to the fight's `Skills` (pilot / fighter / engineer). */
export type SkillSet = Record<SkillId, number>
export const BASE_SKILLS: SkillSet = Object.freeze({ pilot: 1, fighter: 1, trader: 1, engineer: 1 })
/** A source of skill (a character, a piece of equipment, an upgrade, an artifact): it adds `delta` (may be negative) to one skill while it applies. */
export interface SkillSource { source: string; skill: SkillId; delta: number; /** Q747: what kind of thing it is (the Skills screen's breakdown groups and words it by this; absent = unspecified). */ kind?: SourceKind }
/** Q747: the kinds of skill source (a working character today; equipment, upgrades, artifacts and timed effects are the hooks for later). */
export type SourceKind = 'character' | 'equipment' | 'upgrade' | 'artifact' | 'effect'

const clampLevel = (n: number): number => Math.max(TUNING.skills.min, Math.min(TUNING.skills.max, n))
/** The points spent beyond all-ones. */
export const pointsSpent = (s: SkillSet): number => SKILL_IDS.reduce((a, k) => a + (s[k] - TUNING.skills.min), 0)
/** The player's points still to spend (never below 0). */
export const pointsLeft = (s: SkillSet): number => Math.max(0, TUNING.skills.playerPoints - pointsSpent(s))
/** One more point in skill `k`: the new set, or undefined when none is left to spend or the skill is at its top. Pure: the input is not changed. */
export function addPoint(s: SkillSet, k: SkillId): SkillSet | undefined {
  if (pointsLeft(s) <= 0 || s[k] >= TUNING.skills.max) return undefined
  return { ...s, [k]: s[k] + 1 }
}
/** The base skills with every source applied, each clamped to min..max. */
export function effectiveSkills(base: SkillSet, sources: readonly SkillSource[] = []): SkillSet {
  const out = { ...base }
  for (const x of sources) out[x.skill] += x.delta
  for (const k of SKILL_IDS) out[k] = clampLevel(out[k])
  return out
}
/** The crew's skills: per skill the best of everyone WORKING (the player and the Mates; passengers do not count), then the ship's own sources, clamped. No one working = the base. */
export function crewSkills(working: readonly SkillSet[], shipSources: readonly SkillSource[] = []): SkillSet {
  if (!working.length) return effectiveSkills(BASE_SKILLS, shipSources)
  const best = { ...BASE_SKILLS } as SkillSet
  for (const k of SKILL_IDS) best[k] = Math.max(...working.map((w) => w[k]))
  return effectiveSkills(best, shipSources)
}
/** Q657 S2: the share of the income the Trader skill adds: x (1 + effect.trader per level above 1). */
export const traderMul = (s: Pick<SkillSet, 'trader'>): number => 1 + TUNING.skills.effect.trader * (s.trader - TUNING.skills.min)
/** Q657 S2: extra cargo units (the hold) from the Engineer: effect.engineerCargo at effect.engineerCargoAt or more, else 0. */
export const engineerCargo = (s: Pick<SkillSet, 'engineer'>): number => (s.engineer >= TUNING.skills.effect.engineerCargoAt ? TUNING.skills.effect.engineerCargo : 0)
/** Q657 S2: the price of one hull point at a dock: `base` less effect.engineerRepair per Engineer level above 1, whole coins, at least 1. */
export const repairPointPrice = (base: number, s: Pick<SkillSet, 'engineer'>): number => Math.max(1, Math.floor(base * Math.max(0, 1 - TUNING.skills.effect.engineerRepair * (s.engineer - TUNING.skills.min)) + 1e-9))
/** Q657 S2: a Fighter's bonus (whole % points) to a shot's hit chance / a Hail's chance: per level above 1. */
export const fighterHitBonus = (fighter: number): number => TUNING.skills.effect.fighterHit * Math.max(0, fighter - TUNING.skills.min)
export const fighterHailBonus = (fighter: number): number => TUNING.skills.effect.fighterHail * Math.max(0, fighter - TUNING.skills.min)
/** Q657 S2: what the pirates take on a hand-over is x (1 - effect.handOver per Fighter level above 1), never below 0. */
export const handOverMul = (fighter: number): number => Math.max(0, 1 - TUNING.skills.effect.handOver * Math.max(0, fighter - TUNING.skills.min))
/** Q657 S2: what an income meets on this crew: the Trader's multiplier on the gross and each working Mate's (haggled) cut in %, in spot order. */
export function incomeFx(crew: SkillSet, mates: readonly SkillSet[]): { grossMul: number; cuts: number[] } {
  return { grossMul: traderMul(crew), cuts: mates.map((m) => haggledCut(cutOf(m), crew.trader)) }
}
/** A hired hand's cut of every income (%): TUNING.skills.cutBase plus cutPerPoint for each point they carry (1111 = 5, 5555 = 21). */
export const cutOf = (s: SkillSet): number => TUNING.skills.cutBase + TUNING.skills.cutPerPoint * pointsSpent(s)
/** The cut after a Trader aboard haggles (`bestTrader` = the crew's best Trader level): `haggle` per level above 1, never below cutFloor. Not rounded: a cut may be x.5 % (review: rounding made every even Trader level do nothing). */
export const haggledCut = (cut: number, bestTrader: number): number => Math.max(TUNING.skills.cutFloor, cut - TUNING.skills.haggle * (bestTrader - TUNING.skills.min))

/** A person's skills (a villager, a traveller: `key` is their identity key, e.g. `v3:r12`), the same in every game of this world `seed`: 0..person.maxExtra extra points over all-ones, each to their favourite skill with chance person.favourite, else to a random skill below the top. */
export function personSkills(seed: number, key: string): SkillSet {
  const r = stream(seed, `skills:${key}`), { min, max, person } = TUNING.skills
  const out = { ...BASE_SKILLS } as SkillSet
  const extra = Math.floor(r() * (person.maxExtra + 1)), fav = SKILL_IDS[Math.floor(r() * SKILL_IDS.length)]!
  for (let n = 0; n < extra; n++) {
    const open = SKILL_IDS.filter((k) => out[k] < max)
    if (!open.length) break
    if (r() < person.favourite && out[fav] < max) out[fav]++
    else out[open[Math.floor(r() * open.length)]!]++ // (a random skill below the top: drawn from the open ones, so no redraw is needed)
  }
  for (const k of SKILL_IDS) out[k] = Math.max(min, Math.min(max, out[k]))
  return out
}

/** The pirate hulls. */
export type PirateKind = Extract<HullKind, 'pirateSmall' | 'pirateMedium' | 'pirateLarge'>
/** Q657 S4 (Pavel, Q497 answers 2026-11-20: pirates have skilled crews too, shown on the targeting screen): a pirate band's crew skills, the same in every game of this world `seed`. `kind` is the pirate hull: it draws TUNING.skills.pirate.extra[size] + 0..spread points over all-ones into Pilot / Fighter / Engineer (a pirate has no Trader: it stays 1), each point to the favourite skill with chance person.favourite, else to a random skill below the top; so a bigger ship's crew is better on average. */
export function pirateSkills(seed: number, band: number, kind: PirateKind): { pilot: number; fighter: number; engineer: number } {
  const r = stream(seed, `skills:pirate:${band}`), { max, person, pirate } = TUNING.skills
  const size = kind === 'pirateSmall' ? 'small' : kind === 'pirateLarge' ? 'large' : 'medium'
  const out = { pilot: 1, fighter: 1, engineer: 1 }, ks = ['pilot', 'fighter', 'engineer'] as const
  const extra = pirate.extra[size] + Math.floor(r() * (pirate.spread + 1)), fav = ks[Math.floor(r() * ks.length)]!
  for (let n = 0; n < extra; n++) {
    const open = ks.filter((k) => out[k] < max)
    if (!open.length) break
    if (r() < person.favourite && out[fav] < max) out[fav]++
    else out[open[Math.floor(r() * open.length)]!]++
  }
  return out
}
/** The traits of a pirate crew (what the targeting screen names): `traitsOf` with a middling Trader, so a pirate is never a Greenhorn nor Soft-touch for a skill it has no use for. */
export const pirateTraits = (s: { pilot: number; fighter: number; engineer: number }): Trait[] => traitsOf({ ...s, trader: TUNING.skills.traits.allRound })

/** The traits (names for a profile of skills), in the order they are saved (append-only). */
export type TraitId = 'speedDemon' | 'sharpshooter' | 'haggler' | 'tinkerer' | 'landlubber' | 'fainthearted' | 'softTouch' | 'butterfingers' | 'allRounder' | 'greenhorn'
export interface Trait { id: TraitId; good: boolean }
const GOOD_OF: Record<SkillId, TraitId> = { pilot: 'speedDemon', fighter: 'sharpshooter', trader: 'haggler', engineer: 'tinkerer' }
const BAD_OF: Record<SkillId, TraitId> = { pilot: 'landlubber', fighter: 'fainthearted', trader: 'softTouch', engineer: 'butterfingers' }
/** The traits of a set of skills. Good: the (at most 2) highest skills at TUNING.skills.traits.high or more, ties in SKILL_IDS order. All-rounder: every skill at allRound or more. Greenhorn: no points spent. Bad: the FIRST skill at min, only while another skill is at lowNeedsHigh or more (at most 1). In that order. */
export function traitsOf(s: SkillSet): Trait[] {
  const { min, traits } = TUNING.skills, out: Trait[] = []
  const high = SKILL_IDS.map((k, i) => ({ k, i })).filter((x) => s[x.k] >= traits.high).sort((a, b) => s[b.k] - s[a.k] || a.i - b.i).slice(0, 2)
  for (const x of high) out.push({ id: GOOD_OF[x.k], good: true })
  if (SKILL_IDS.every((k) => s[k] >= traits.allRound)) out.push({ id: 'allRounder', good: true })
  if (pointsSpent(s) === 0) out.push({ id: 'greenhorn', good: false })
  const top = Math.max(...SKILL_IDS.map((k) => s[k])), low = SKILL_IDS.find((k) => s[k] === min)
  if (low && top >= traits.lowNeedsHigh) out.push({ id: BAD_OF[low], good: false })
  return out
}

/** The player's skills, saved per world seed under their own key (older builds never read it, so their saves stay readable). */
export const skillsKey = (seed: number): string => `shifting-sands:skills:v1:seed${seed}`
export const encodeSkills = (s: SkillSet): string => JSON.stringify({ v: 1, p: SKILL_IDS.map((k) => s[k]) })
/** The saved skills, or BASE_SKILLS for nothing / unreadable / another version / a level out of range / more points than the player has. */
export function decodeSkills(text: string | null | undefined): SkillSet {
  if (!text) return BASE_SKILLS
  try {
    const o: unknown = JSON.parse(text)
    if (typeof o !== 'object' || o === null) return BASE_SKILLS
    const r = o as { v?: unknown; p?: unknown }
    if (r.v !== 1 || !Array.isArray(r.p) || r.p.length !== SKILL_IDS.length) return BASE_SKILLS
    if (!r.p.every((n) => Number.isInteger(n) && n >= TUNING.skills.min && n <= TUNING.skills.max)) return BASE_SKILLS
    const p = r.p as number[], s = Object.fromEntries(SKILL_IDS.map((k, i) => [k, p[i]!])) as SkillSet
    return pointsSpent(s) > TUNING.skills.playerPoints ? BASE_SKILLS : s
  } catch {
    return BASE_SKILLS
  }
}
