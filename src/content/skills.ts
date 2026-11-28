// PLACEHOLDER TEXT (Q304, Q657): the skills and traits (src/sim/skills.ts) and the Logbook's Skills screen (the Crew tab, the Captain row; src/sim/book.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` = points, `{v}` = a skill's level, `{max}` = the top level, `{cut}` = a cut in % (may end in .5). Keep the lines short: a 667 px wide phone shows two columns of rows.
import type { SkillId, TraitId } from '../sim/skills.ts'
import type { SkillEffect, SkillEffectId } from '../sim/skillView.ts'

export const SKILL_NAMES: Record<SkillId, string> = { pilot: 'Pilot', fighter: 'Fighter', trader: 'Trader', engineer: 'Engineer' }
/** One letter each, for a crowded line ('P3 F1 T2 E1'). */
export const SKILL_SHORT: Record<SkillId, string> = { pilot: 'P', fighter: 'F', trader: 'T', engineer: 'E' }
/** The traits: names for a profile of skills, good and bad (the rules are in src/sim/skills.ts traitsOf). */
export const TRAIT_NAMES: Record<TraitId, string> = {
  speedDemon: 'Speed demon', sharpshooter: 'Sharpshooter', haggler: 'Haggler', tinkerer: 'Tinkerer',
  landlubber: 'Landlubber', fainthearted: 'Faint-hearted', softTouch: 'Soft touch', butterfingers: 'Butterfingers',
  allRounder: 'All-rounder', greenhorn: 'Greenhorn',
}

export type SkillsTextId = 'pointsLeft' | 'pointLeft' | 'statusLeft' | 'statusDone' | 'traits' | 'traitsNone' | 'back' | 'holdAdd' | 'add' | 'addTouch' | 'toast' | 'mateNote' | 'mateNoTrait'
  // Q657 S3: hiring at the Inn and the Crew tab's hired spot
  | 'respec' | 'respecNote' | 'respecNone' | 'holdRespec' | 'respecTouch' | 'respecTouchNote' // Q667
  | 'hireRow' | 'descHireRow' | 'hireLabel' | 'hireNote' | 'noSpot' | 'descHire' | 'descHireFull' | 'hireStatus' | 'hireStatusSpots' | 'hireStatusRule' | 'hired' | 'hiredNote' | 'letGo' | 'letGoNote' | 'letGoStatus' | 'holdLetGo' | 'goHome' | 'goHomeMany' | 'hireLost' | 'descHireLost' | 'descHireLost1'
export const SKILLS_TEXT: Record<SkillsTextId, string> = {
  pointsLeft: '{n} points to spend', // the Captain row's note while points are left
  pointLeft: '1 point to spend',
  statusLeft: 'Skill points to spend: {n}', // the status line over the Skills screen while points are left
  statusDone: 'Skills', // ... and when all are spent
  traits: 'Traits', // the row that names them
  traitsNone: 'none',
  back: 'Back',
  holdAdd: 'add a point', // the footer's label for the Cross / Enter button on a skill page's Add a point
  add: 'Add a point', // that button
  addTouch: 'Add point', // ... on a phone (a long label shrinks next to the hold ring)
  mateNote: '{name} · {trait} · {cut} %', // Q657 S2: a filled Mate row: who, their first trait, the cut of every income they take
  mateNoTrait: '{name} · {cut} %',
  respec: 'Respec (buggy, works for free, will be fixed eventually)', // Q667 (Pavel 2026-11-24): the Skills screen's row that takes every point back, any time; it throws sparks: "buggy, will be fixed eventually"
  respecNote: 'All points back',
  respecTouch: 'Respec (buggy)', // Pavel 2026-11-24: a phone shows this short label, the rest of `respec` goes in the note (the long label made every row's text tiny at 667 px)
  respecTouchNote: 'Works for free, will be fixed eventually · {note}', // {note} = respecNote / respecNone
  respecNone: 'No points spent',
  holdRespec: 'respec', // the footer's label for Cross / Enter on the respec row
  hireRow: 'Hire crew ({n})', // Q657 S3: the Inn's row; {n} = the villagers who can be hired
  descHireRow: 'Villagers who would sail with you. A hand takes a cut of every income.',
  hireLabel: '{name} · {trait}', // a candidate's row: name, first trait
  hireNote: '{skills} · {cut} %', // ... its note: P3 F1 T2 E1 and the cut they ask (after your best Trader haggled it)
  noSpot: 'No free working spot', // the greyed reason: free one in the Logbook's Crew tab
  hireLost: 'Bring everyone home first', // Pavel 2026-11-24: hiring unlocks once all of this village's lost people are home
  descHireLost: '{n} of our people are still lost. Nobody here will sail with you until they are all home.',
  descHireLost1: 'One of our people is still lost. Nobody here will sail with you until they are all home.',
  descHire: '{traits}. {skills}. Asks {cut} % of every income. Hold to hire.',
  descHireFull: 'No free working spot: free one in the Logbook\'s Crew tab.',
  hireStatus: 'Villagers of {village} who would sail with you',
  hireStatusSpots: 'Free working spots: {n}',
  hireStatusRule: 'A hand takes a cut of every income. Skills: Pilot, Fighter, Trader, Engineer.',
  hired: '{name} joins your crew', // the toast after a hire
  hiredNote: '{name} · hired · {cut} %', // Q657 S3: the Crew tab's hired spot row
  letGo: 'Let them go', // the Crew tab: a hired spot, chosen: the held row that sends them home
  letGoNote: '{name} heads home to {village} · hold',
  letGoStatus: 'Let {name} go?',
  holdLetGo: 'let them go',
  goHome: '{name} goes home', // the Ships screen: this ship has no working spot for a hired hand
  goHomeMany: '{n} hands go home',
  toast: 'Your skills are in the Logbook, on the Crew tab: you have {n} points to spend.', // Q657: once, for a game that was past the first-sail tips
}

/** Q747 (Pavel 2026-11-28): what a skill does at the crew's level, with the real numbers of this ship (src/sim/skillView.ts skillEffects fills the placeholders from the gameplay functions). Placeholders; Pavel rewrites them.
 *  Keep each line short (the Skills screen shows up to three on a desktop, the first on a phone). `{pct}` = a percentage, `{top}` = m/s, `{s}` = seconds, `{hit}` `{hail}` = percentage points, `{pts}` = trade points, `{n}` `{floor}` `{price}` `{base}` `{at}` `{cool}`: numbers. */
export const SKILL_EFFECT_TEXT: Record<SkillEffectId, string> = {
  pilotNone: 'No bonus yet: each level adds {pct} % to speed and turning',
  pilotSpeed: 'Top speed +{pct} % ({top} m/s on this ship)',
  pilotTurn: 'Pick-up and turning +{pct} %',
  fighterNone: 'No bonus yet: each level adds {hit} % to hit, faster reloads',
  fighterNoGuns: 'No guns on this boat: Fighter helps on a ship with cannons',
  fighterHit: 'Cannons +{hit} % to hit; a Hail +{hail} %',
  fighterReload: 'Cannons reload {pct} % sooner: {s} s on this ship',
  fighterYield: 'Handing over: the pirates take {pct} % of your coins',
  traderNone: 'No bonus yet: each level adds {pct} % income, {pts} trade points',
  traderIncome: 'Every income pays {pct} % more',
  traderTrade: 'A supply trade returns {pts} points more',
  traderHaggle: 'Hands ask {n} points less of their cut (not under {floor} %)',
  engineerNone: 'No bonus yet: each level cuts repairs {pct} %, cooldowns {cool} %',
  engineerRepair: 'Dock repairs: {price} coins a point, not {base}',
  engineerCool: 'Brace, Patch and Hail come back {pct} % sooner',
  engineerCargo: '+{n} cargo space',
  engineerCargoAt: 'At level {at}: +{n} cargo space',
}
/** Q747: the effect line `e` with its numbers filled in. */
export const skillEffectText = (e: SkillEffect): string => SKILL_EFFECT_TEXT[e.id].replace(/\{(\w+)\}/g, (m, id: string) => (e.v[id] !== undefined ? String(e.v[id]) : m))

/** Q747: how the Skills screen says where a level comes from. `{v}` = a level, `{max}` = the top, `{who}` = the names behind it, `{name}`, `{n}`. */
export const BREAKDOWN_TEXT = {
  rule: 'The crew uses its best {skill}, plus bonuses (top {max})', // the status line over a focused skill when no points are left
  you: 'You',
  person: '{name} {v}', // 'Ada 4'
  counts: ' (best)', // after the person whose level counts
  bonus: '{n} {name}', // '+1 Compass'; {n} is signed
  capped: '{n} {name} (at the top)', // a bonus that is wholly wasted: the level is already at the top
  part: '{n} {name} ({used} counts)', // a bonus of which only part counts (the rest is past the top)
  row: '{v} of {max} · {who}', // a skill row's note on a desktop: '4 of 5 · Ada, +1 Compass'
  rowTouch: '{v} · {who}', // on a phone (notes are at most 26 characters: the name is cut to fit, no bonuses)
  rowTouchOwn: '{v} · {who} · you {own}', // ... when your own level is not the crew's
  touchLine: '{skill} {v}: {effect}', // a phone's one status line (the row names who)
  touchLeft: '{n} left · {line}',
  // Q747 slice 5: a skill's own page (press a skill row). Paragraphs; the screen wraps them and adds a More button when they run past one page.
  pageStatus: '{skill}: the crew has {v} of {max}', // the status line over the page
  pageStatusLeft: '{skill}: the crew has {v} of {max} · {n} to spend',
  pageCrew: 'Who works: {list}', // '{list}' = 'You 2 · Ada 4 (best)'
  pageBonuses: 'Bonuses: {list}',
  pageNow: 'At {v}:', // heads the effect lines of the crew's level now
  pageNext: 'With your point, the crew has {v}:', // heads the effect lines of the next level, when your point would raise the crew
  warnBest: 'Your point: {skill} goes to {own}, but the crew keeps {name}\'s {v}', // when your point would not raise the crew: someone else is as good
  warnTop: 'Your point: {skill} goes to {own}, but the crew is already at the top',
} as const
const fill = (t: string, v: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (m, id: string) => (v[id] !== undefined ? String(v[id]) : m))
export const breakdownText = (id: keyof typeof BREAKDOWN_TEXT, v: Record<string, string | number> = {}): string => fill(BREAKDOWN_TEXT[id], v)
/** A signed number for a bonus: '+1', '-1'. */
/** A name cut to `n` characters with an ellipsis (a phone's row note has little room). */
export const clip = (t: string, n: number): string => (t.length > n ? `${t.slice(0, Math.max(0, n - 1))}…` : t)
export const signed = (n: number): string => (n > 0 ? `+${n}` : String(n))

/** The words with `{n}` / `{v}` / `{max}` filled. */
export const skillsText = (id: SkillsTextId, v: { n?: number; v?: number; max?: number; name?: string; trait?: string; cut?: number; skills?: string; traits?: string; village?: string; note?: string; /** Q660: ' · +1 from Marcy' or '' (the slot is inside the level rows). */ from?: string } = {}): string =>
  SKILLS_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{v}', String(v.v ?? 0)).replace('{max}', String(v.max ?? 0)).replace('{name}', v.name ?? '').replace('{trait}', v.trait ?? '').replace('{cut}', String(v.cut ?? 0)).replace('{skills}', v.skills ?? '').replace('{traits}', v.traits ?? '').replace('{village}', v.village ?? '').replace('{note}', v.note ?? '')
/** A person's skills on one line: 'P3 F1 T2 E1' (the letters of SKILL_SHORT, in the order the skills are saved). */
export const compactSkills = (s: Record<SkillId, number>): string => (Object.keys(SKILL_SHORT) as SkillId[]).map((k) => `${SKILL_SHORT[k]}${s[k]}`).join(' ')
/** Q657 S4: a fighting crew on one line for the targeting screen: 'P3 F1 E2' (a ship's crew has no Trader there) and, when `traits` are given, ' - Sharpshooter, Landlubber' (the pirates', from `pirateTraits`). */
export const fightCrewLine = (s: { pilot: number; fighter: number; engineer: number }, traits: readonly TraitId[] = []): string =>
  `${(['pilot', 'fighter', 'engineer'] as const).map((k) => `${SKILL_SHORT[k]}${s[k]}`).join(' ')}${traits.length ? ` - ${traits.map((t) => TRAIT_NAMES[t]).join(', ')}` : ''}`
