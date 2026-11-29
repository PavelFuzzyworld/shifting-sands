// Q747 (Pavel 2026-11-28: "a single unified display of the current points, and clearly show where those values are coming from ... we also need more clear explanations of how these values influence"): what the Skills screen shows.
// Pure: no engine, no DOM, and no rule of its own. `crewBreakdown` explains the crew's skills (src/sim/skills.ts crewSkills: per skill the BEST of the working people, plus the ship's sources, kept within min..max) by naming who gives what;
// its `value` is always exactly what `crewSkills` returns. `skillEffects` fills "what this skill does at level L" from the SAME functions the game plays by (skillMuls, fighterHitBonus, tradeRate ...), so the words can never drift from the rules.
// The words are in src/content/skills.ts (SKILL_EFFECT_TEXT).
import { SKILL_IDS, type SkillId, type SkillSet, type SkillSource, type SourceKind, crewSkills, engineerCargo, fighterHailBonus, fighterHitBonus, repairPointPrice, traderMul } from './skills.ts'
import { skillMuls } from './fight.ts'
import { yieldShareOf } from './purse.ts'
import { tradeRate } from './goods.ts'
import { tierOf, vesselClass, type TierVessel, type Vessel } from './vessel.ts'
import { TUNING } from './tuning.ts'

/** One working person of the crew: the Captain ('you'), a traveller in a Mate spot ('mate') or a hired hand ('hire'). */
export interface CrewPerson { who: 'you' | 'mate' | 'hire'; name: string; skills: SkillSet }
/** Where one skill's crew level comes from. */
export interface SkillBreakdown {
  skill: SkillId
  /** The crew's level: the best working person's plus every bonus, kept within min..max; equals `crewSkills(...)[skill]`. */
  value: number
  /** The best working person's level (the base when nobody works). */
  best: number
  /** Everyone at `best`, in crew order (you first). */
  bestBy: CrewPerson[]
  /** Every working person with their level; `counts` = they are at `best` (the others' levels do not add). */
  people: { p: CrewPerson; level: number; counts: boolean }[]
  /** Every bonus (or penalty) the ship's sources give this skill. */
  bonuses: { source: string; kind: SourceKind | undefined; delta: number; /** The part of `delta` that counts: a bonus past the top is wasted from the LAST one backwards (0 = wholly wasted); a penalty always counts in full. */ used: number }[]
  /** Some bonus is wasted (not all of it counts): the bonuses push the level past the top. */
  capped: boolean
}

/** The crew's skills explained: per skill who gives what. `people` are the working ones in crew order (you first). */
export function crewBreakdown(people: readonly CrewPerson[], sources: readonly SkillSource[] = []): Record<SkillId, SkillBreakdown> {
  const value = crewSkills(people.map((p) => p.skills), sources)
  const out = {} as Record<SkillId, SkillBreakdown>
  for (const k of SKILL_IDS) {
    const best = people.length ? Math.max(...people.map((p) => p.skills[k])) : TUNING.skills.min
    const list = sources.filter((x) => x.skill === k), raw = best + list.reduce((a, x) => a + x.delta, 0)
    let over = Math.max(0, raw - TUNING.skills.max) // (the surplus past the top comes off the last bonuses first)
    const used = list.map(() => 0)
    for (let i = list.length - 1; i >= 0; i--) { const d = list[i]!.delta, w = d > 0 ? Math.min(d, over) : 0; over -= w; used[i] = d - w }
    const bonuses = list.map((x, i) => ({ source: x.source, kind: x.kind, delta: x.delta, used: used[i]! }))
    out[k] = { skill: k, value: value[k], best, bestBy: people.filter((p) => p.skills[k] === best), people: people.map((p) => ({ p, level: p.skills[k], counts: p.skills[k] === best })), bonuses, capped: bonuses.some((x) => x.used !== x.delta) }
  }
  return out
}

/** One skill a newcomer would raise: the crew's level now and with them. */
export interface CrewRaise { skill: SkillId; from: number; to: number }
/** Q747 slice 2: what a person with skills `add` would add to the crew: every skill whose crew level (crewSkills, bonuses and all) is higher with them working than without; nothing when they are no better than the best already there. */
export function crewDelta(people: readonly CrewPerson[], sources: readonly SkillSource[], add: SkillSet): CrewRaise[] {
  const now = crewSkills(people.map((p) => p.skills), sources), more = crewSkills([...people.map((p) => p.skills), add], sources)
  return SKILL_IDS.filter((k) => more[k] > now[k]).map((k) => ({ skill: k, from: now[k], to: more[k] }))
}

/** The ids of the effect lines (the words are SKILL_EFFECT_TEXT, src/content/skills.ts). */
export type SkillEffectId =
  | 'pilotNone' | 'pilotSpeed' | 'pilotTurn'
  | 'fighterNone' | 'fighterNoGuns' | 'fighterHit' | 'fighterReload' | 'fighterYield'
  | 'traderNone' | 'traderIncome' | 'traderTrade' | 'traderHaggle'
  | 'engineerNone' | 'engineerRepair' | 'engineerCool' | 'engineerCargo' | 'engineerCargoAt'
/** One effect line: its id and the numbers the words use. */
export interface SkillEffect { id: SkillEffectId; v: Record<string, number> }
/** What `skillEffects` needs of the situation: the ship (some numbers are about it). */
export interface EffectsCtx { vessel: Vessel }

const r1 = (x: number): number => Math.round(x * 10) / 10
const pct = (x: number): number => r1(x * 100)
/** The level-1 line of each skill: no bonus yet, and what each level adds (the per-level numbers of TUNING). */
function noneLine(k: SkillId): SkillEffect {
  const e = TUNING.skills.effect, b = TUNING.battle.skill
  if (k === 'pilot') return { id: 'pilotNone', v: { pct: pct(b.pilot) } }
  if (k === 'fighter') return { id: 'fighterNone', v: { hit: e.fighterHit, hail: e.fighterHail, pct: pct(b.fighter) } }
  if (k === 'trader') return { id: 'traderNone', v: { pct: pct(e.trader), pts: pct(TUNING.trade.perTrader) } }
  return { id: 'engineerNone', v: { pct: pct(e.engineerRepair), cool: pct(b.engineer) } }
}

/** The points a Trader of `level` adds to the return of a supply trade (the Store's sale, the houseboat's): the same difference the effect line shows. */
export const traderPoints = (level: number): number => pct(tradeRate(0, level) - tradeRate(0, TUNING.skills.min))
/** What skill `k` at `level` does, line by line (at most three), with the real numbers of this ship. Level 1: one 'no bonus yet' line saying what each level adds. */
export function skillEffects(k: SkillId, level: number, ctx: EffectsCtx): SkillEffect[] {
  const guns = ctx.vessel !== 'dinghy' && tierOf(ctx.vessel).gunsPerSide > 0
  if (k === 'fighter' && !guns) return [{ id: 'fighterNoGuns', v: {} }] // (no cannons, no Hail, no hand-over on the sailboat or the dinghy: nothing of it applies)
  if (level <= TUNING.skills.min) return [noneLine(k)]
  const s = { pilot: level, fighter: level, trader: level, engineer: level }, m = skillMuls(s)
  if (k === 'pilot') return [{ id: 'pilotSpeed', v: { pct: pct(m.speed - 1), top: r1(vesselClass(ctx.vessel).speed * m.speed) } }, { id: 'pilotTurn', v: { pct: pct(m.speed - 1) } }]
  if (k === 'fighter') {
    const out: SkillEffect[] = [{ id: 'fighterHit', v: { hit: fighterHitBonus(level), hail: fighterHailBonus(level) } }]
    out.push({ id: 'fighterReload', v: { pct: pct(1 - m.reload), s: r1(tierOf(ctx.vessel as TierVessel).reload * m.reload) } })
    out.push({ id: 'fighterYield', v: { pct: pct(yieldShareOf(level)) } })
    return out
  }
  if (k === 'trader') return [
    { id: 'traderIncome', v: { pct: pct(traderMul({ trader: level }) - 1) } },
    { id: 'traderTrade', v: { pts: traderPoints(level) } },
    { id: 'traderHaggle', v: { n: TUNING.skills.haggle * (level - TUNING.skills.min), floor: TUNING.skills.cutFloor } },
  ]
  const cargo = engineerCargo({ engineer: level })
  return [
    { id: 'engineerRepair', v: { price: repairPointPrice(TUNING.money.repairPoint, { engineer: level }), base: TUNING.money.repairPoint } },
    { id: 'engineerCool', v: { pct: pct(1 - m.cool) } },
    cargo > 0 ? { id: 'engineerCargo', v: { n: cargo } } : { id: 'engineerCargoAt', v: { n: TUNING.skills.effect.engineerCargo, at: TUNING.skills.effect.engineerCargoAt } },
  ]
}
