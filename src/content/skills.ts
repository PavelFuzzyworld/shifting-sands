// The skills and traits (src/sim/skills.ts) and the Logbook's Skills screen (the Crew tab, the Captain row; src/sim/book.ts) (Q304, Q657).
// THE WORDS ARE IN src/content/text/en/skills.yaml (Q776); this file holds the ids, their types and the fill helpers. `{n}` = points, `{v}` = a skill's level, `{max}` = the top level, `{cut}` = a cut in % (may end in .5).
import type { SkillId, TraitId } from '../sim/skills.ts'
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'
import type { SkillEffect, SkillEffectId } from '../sim/skillView.ts'

export const SKILL_NAMES: Record<SkillId, string> = EN.skills.skillNames
/** One letter each, for a crowded line ('P3 F1 T2 E1'). */
export const SKILL_SHORT: Record<SkillId, string> = EN.skills.skillShort
/** The traits: names for a profile of skills, good and bad (the rules are in src/sim/skills.ts traitsOf). */
export const TRAIT_NAMES: Record<TraitId, string> = EN.skills.traitNames

export type SkillsTextId = 'pointsLeft' | 'pointLeft' | 'statusLeft' | 'statusDone' | 'traits' | 'traitsNone' | 'back' | 'holdAdd' | 'add' | 'addTouch' | 'toast' | 'mateNote' | 'mateNoTrait'
  // Q657 S3: hiring at the Inn and the Crew tab's hired spot
  | 'respec' | 'respecNote' | 'respecNone' | 'holdRespec' | 'respecTouch' | 'respecTouchNote' // Q667
  | 'hireRaise' | 'hireNoRaise' | 'hireRaiseItem' | 'hireTalked' | 'mateRaise' | 'mateRaiseTouch' | 'hireRowName' | 'hireRow' | 'descHireRow' | 'hireLabel' | 'hireNote' | 'noSpot' | 'descHire' | 'descHireFull' | 'hireStatus' | 'hireStatusSpots' | 'hireStatusRule' | 'hired' | 'hiredNote' | 'letGo' | 'letGoNote' | 'letGoStatus' | 'holdLetGo' | 'goHome' | 'goHomeMany' | 'hireLost' | 'descHireLost' | 'descHireLost1'
export const SKILLS_TEXT: Record<SkillsTextId, string> = EN.skills.skills

/** Q747 (Pavel 2026-11-28): what a skill does at the crew's level, with the real numbers of this ship (src/sim/skillView.ts skillEffects fills the placeholders from the gameplay functions). Placeholders; Pavel rewrites them.
 *  Keep each line short (the Skills screen shows up to three on a desktop, the first on a phone). `{pct}` = a percentage, `{top}` = m/s, `{s}` = seconds, `{hit}` `{hail}` = percentage points, `{pts}` = trade points, `{n}` `{floor}` `{price}` `{base}` `{at}` `{cool}`: numbers. */
export const SKILL_EFFECT_TEXT: Record<SkillEffectId, string> = EN.skills.skillEffect
/** Q747: the effect line `e` with its numbers filled in. */
export const skillEffectText = (e: SkillEffect): string => SKILL_EFFECT_TEXT[e.id].replace(/\{(\w+)\}/g, (m, id: string) => (e.v[id] !== undefined ? String(e.v[id]) : m))

/** Q747: how the Skills screen says where a level comes from. `{v}` = a level, `{max}` = the top, `{who}` = the names behind it, `{name}`, `{n}`. */
export const BREAKDOWN_TEXT: Record<keyof typeof EN.skills.breakdown, string> = EN.skills.breakdown
/** Q747 slices 3-4 (Pavel 2026-11-28: "if a attribute helps with aiming, mention that in the battle section"): where the game says a skill changes a number, only above level 1. `{v}` = the crew's level, `{who}` = ' (Ada)' (the best person; empty when the fight's saved level is not the crew's now), `{n}` / `{pct}` numbers. words (in skills.yaml); keep each short (the fight's description box shrinks its font when long; phones <= 26 characters for a note). */
export const SKILL_MENTION_TEXT: Record<keyof typeof EN.skills.skillMention, string> = EN.skills.skillMention
export const mentionText = (id: keyof typeof SKILL_MENTION_TEXT, v: Record<string, string | number> = {}): string => withCoin(SKILL_MENTION_TEXT[id]).replace(/\{(\w+)\}/g, (m, k: string) => (v[k] !== undefined ? String(v[k]) : m))
/** Q747 slices 3-4: what the crew's level of a skill is and who gives it (the best person, 'you' for the Captain), for the places that mention a skill. */
export interface SkillSay { v: number; who: string }
export const skillSay = (d: { value: number; bestBy: readonly { who: string; name: string }[] }): SkillSay => ({ v: d.value, who: d.bestBy[0]?.who === 'you' ? BREAKDOWN_TEXT.youLow : d.bestBy[0]?.name ?? '' })
/** Q747 slice 4: ' Engineer 3 (Ada): 4 {coin} a point, not 5.' to append to a Repair row's description, only when the crew's Engineer made the price lower; '' otherwise. */
export const repairMention = (per: number | undefined, base: number, say: SkillSay | undefined): string => (say && say.v > 1 && per !== undefined && per < base ? ' ' + mentionText('repair', { v: say.v, who: say.who, per, base }) : '')
/** Q747 slice 4: ' Trader 3 (Ada): +10 points.' to append to a sale's description, only when the crew's Trader is above 1 (`pts` = the points it adds, src/sim/skillView.ts traderPoints). */
export const tradeMention = (say: SkillSay | undefined, pts: number): string => (say && say.v > 1 && pts > 0 ? ' ' + mentionText('trade', { v: say.v, who: say.who, pts }) : '')
const fill = (t: string, v: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (m, id: string) => (v[id] !== undefined ? String(v[id]) : m))
export const breakdownText = (id: keyof typeof BREAKDOWN_TEXT, v: Record<string, string | number> = {}): string => fill(BREAKDOWN_TEXT[id], v)
/** A signed number for a bonus: '+1', '-1'. */
/** A name cut to `n` characters with an ellipsis (a phone's row note has little room). */
export const clip = (t: string, n: number): string => (t.length > n ? `${t.slice(0, Math.max(0, n - 1))}…` : t)
export const signed = (n: number): string => (n > 0 ? `+${n}` : String(n))

/** The words with `{n}` / `{v}` / `{max}` filled. */
export const skillsText = (id: SkillsTextId, v: { skill?: string; short?: string; to?: number; raw?: number; raise?: string; talked?: string; n?: number; v?: number; max?: number; name?: string; trait?: string; cut?: number; skills?: string; traits?: string; village?: string; note?: string; /** Q660: ' · +1 from Marcy' or '' (the slot is inside the level rows). */ from?: string } = {}): string =>
  SKILLS_TEXT[id].replaceAll('{hireRowName}', SKILLS_TEXT.hireRowName).replaceAll('{n}', String(v.n ?? 0)).replaceAll('{v}', String(v.v ?? 0)).replaceAll('{max}', String(v.max ?? 0)).replaceAll('{name}', v.name ?? '').replaceAll('{trait}', v.trait ?? '').replaceAll('{cut}', String(v.cut ?? 0)).replaceAll('{skills}', v.skills ?? '').replaceAll('{traits}', v.traits ?? '').replaceAll('{village}', v.village ?? '').replaceAll('{note}', v.note ?? '').replaceAll('{raise}', v.raise ?? '').replaceAll('{skill}', v.skill ?? '').replaceAll('{short}', v.short ?? '').replaceAll('{to}', String(v.to ?? 0)).replaceAll('{raw}', String(v.raw ?? 0)).replaceAll('{talked}', v.talked ?? '')
/** A person's skills on one line: 'P3 F1 T2 E1' (the letters of SKILL_SHORT, in the order the skills are saved). */
export const compactSkills = (s: Record<SkillId, number>, raised: ReadonlySet<SkillId> = new Set()): string => (Object.keys(SKILL_SHORT) as SkillId[]).map((k) => `${raised.has(k) ? '+' : ''}${SKILL_SHORT[k]}${s[k]}`).join(' ') // (Q747 slice 2: a skill that would raise the crew's level is marked '+')
/** Q747 slice 2: 'Pilot 2 to 3, Trader 1 to 2'. */
export const raiseListText = (d: readonly { skill: SkillId; from: number; to: number }[]): string => d.map((x) => fill(SKILLS_TEXT.hireRaiseItem, { skill: SKILL_NAMES[x.skill], from: x.from, to: x.to })).join(', ')
/** Q747 slice 2: what the hire desc says of a candidate: what they would raise (or that they would not). Always a sentence ending in a space (empty when `d` is undefined: older callers). */
export const hireRaiseSentence = (d: readonly { skill: SkillId; from: number; to: number }[] | undefined): string => (d === undefined ? '' : d.length ? fill(SKILLS_TEXT.hireRaise, { list: raiseListText(d) }) + ' ' : SKILLS_TEXT.hireNoRaise + ' ')
/** Q657 S4: a fighting crew on one line for the targeting screen: 'P3 F1 E2' (a ship's crew has no Trader there) and, when `traits` are given, ' - Sharpshooter, Landlubber' (the pirates', from `pirateTraits`). */
export const fightCrewLine = (s: { pilot: number; fighter: number; engineer: number }, traits: readonly TraitId[] = []): string =>
  `${(['pilot', 'fighter', 'engineer'] as const).map((k) => `${SKILL_SHORT[k]}${s[k]}`).join(' ')}${traits.length ? ` - ${traits.map((t) => TRAIT_NAMES[t]).join(', ')}` : ''}`
