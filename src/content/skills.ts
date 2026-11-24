// PLACEHOLDER TEXT (Q304, Q657): the skills and traits (src/sim/skills.ts) and the Logbook's 'Your skills' screen (the Crew tab, the Captain row; src/sim/book.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` = points, `{v}` = a skill's level, `{max}` = the top level, `{c}` = the crew's level, `{cut}` = a cut in % (may end in .5). Keep the lines short: a 667 px wide phone shows two columns of rows.
import type { SkillId, TraitId } from '../sim/skills.ts'

export const SKILL_NAMES: Record<SkillId, string> = { pilot: 'Pilot', fighter: 'Fighter', trader: 'Trader', engineer: 'Engineer' }
/** One letter each, for a crowded line ('P3 F1 T2 E1'). */
export const SKILL_SHORT: Record<SkillId, string> = { pilot: 'P', fighter: 'F', trader: 'T', engineer: 'E' }
/** The traits: names for a profile of skills, good and bad (the rules are in src/sim/skills.ts traitsOf). */
export const TRAIT_NAMES: Record<TraitId, string> = {
  speedDemon: 'Speed demon', sharpshooter: 'Sharpshooter', haggler: 'Haggler', tinkerer: 'Tinkerer',
  landlubber: 'Landlubber', fainthearted: 'Faint-hearted', softTouch: 'Soft touch', butterfingers: 'Butterfingers',
  allRounder: 'All-rounder', greenhorn: 'Greenhorn',
}

export type SkillsTextId = 'pointsLeft' | 'pointLeft' | 'statusLeft' | 'statusDone' | 'level' | 'levelAdd' | 'traits' | 'traitsNone' | 'back' | 'holdAdd' | 'toast' | 'levelCrew' | 'levelAddCrew' | 'mateNote' | 'mateNoTrait'
  // Q657 S3: hiring at the Inn and the Crew tab's hired spot
  | 'respec' | 'respecNote' | 'respecNone' | 'holdRespec' | 'respecTouch' | 'respecTouchNote' // Q667
  | 'hireRow' | 'descHireRow' | 'hireLabel' | 'hireNote' | 'noSpot' | 'descHire' | 'descHireFull' | 'hireStatus' | 'hireStatusSpots' | 'hireStatusRule' | 'hired' | 'hiredNote' | 'letGo' | 'letGoNote' | 'letGoStatus' | 'holdLetGo' | 'goHome' | 'goHomeMany' | 'hireLost' | 'descHireLost' | 'descHireLost1'
export const SKILLS_TEXT: Record<SkillsTextId, string> = {
  pointsLeft: '{n} points to spend', // the Captain row's note while points are left
  pointLeft: '1 point to spend',
  statusLeft: 'Skill points to spend: {n}', // the status line over 'Your skills' while points are left
  statusDone: 'Your skills', // ... and when all are spent
  level: '{v} of {max}{from}',
  levelAdd: '{v} of {max}{from} · hold to add a point', // a skill row while there is a point to spend
  traits: 'Traits', // the row that names them
  traitsNone: 'none',
  back: 'Back',
  holdAdd: 'add a point', // the footer's label for the Cross / Enter button on a skill row
  levelCrew: '{v} of {max} · crew {c}{from}', // Q657 S2: a Mate on the crew is better at it than you: the crew's level counts
  levelAddCrew: '{v} of {max} · crew {c}{from} · hold to add a point',
  mateNote: '{name} · {trait} · {cut} %', // Q657 S2: a filled Mate row: who, their first trait, the cut of every income they take
  mateNoTrait: '{name} · {cut} %',
  respec: 'Respec (buggy, works for free, will be fixed eventually)', // Q667 (Pavel 2026-11-24): the 'Your skills' row that takes every point back, any time; it throws sparks: "buggy, will be fixed eventually"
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

/** Q666 (Pavel 2026-11-24): what each skill does, incl. in FIGHTS, for 'Your skills' (the status block while a skill row is focused). `long` = the desktop's lines (keep each under ~70 characters), `short` = the touch line.
 *  Placeholders are filled from TUNING (src/sim/book.ts skillDescription): {pilot} {hit} {hail} {reload} {handOver} {trader} {haggle} {trade} {floor} {repair} {cargo} {cargoAt} {cool}, all per level above 1. */
export const SKILL_DESC: Record<SkillId, { long: readonly string[]; short: string }> = {
  pilot: { long: ['Pilot: sail faster, pick up speed sooner and turn tighter:', '+{pilot} % to each for every level above 1. In fights too:', 'catch a pirate, or get away from one.'], short: 'Pilot: speed, pick-up and turning +{pilot} % a level' },
  fighter: { long: ['Fighter (fights): +{hit} % to hit and +{hail} % for a Hail,', 'and the cannons reload {reload} % sooner, for every level above 1.', 'Hand over to pirates and they take {handOver} % less a level.'], short: 'Fighter: hit +{hit} %, Hail +{hail} %, reload -{reload} % a level' },
  trader: { long: ['Trader: income pays +{trader} % a level above 1; a supply trade', 'returns +{trade} points more. Mates and hires ask {haggle} points', 'less of a cut a level (not under {floor} %). No effect in fights.'], short: 'Trader: income +{trader} %, trades +{trade} points a level; cuts haggled' },
  engineer: { long: ['Engineer: dock repairs cost {repair} % less for every level above 1,', 'and level {cargoAt} gives +{cargo} cargo space.', 'In fights: Brace, Patch and Hail come back {cool} % sooner a level.'], short: 'Engineer: repairs -{repair} %, cooldowns -{cool} % a level; +{cargo} cargo at {cargoAt}' },
}
/** The touch status line in 'Your skills' with a skill focused: the points left, then the skill's short line. */
export const SKILL_DESC_TOUCH = '{n} left · {desc}'

/** The words with `{n}` / `{v}` / `{max}` filled. */
export const skillsText = (id: SkillsTextId, v: { n?: number; v?: number; max?: number; c?: number; name?: string; trait?: string; cut?: number; skills?: string; traits?: string; village?: string; note?: string; /** Q660: ' · +1 from Marcy' or '' (the slot is inside the level rows). */ from?: string } = {}): string =>
  SKILLS_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{v}', String(v.v ?? 0)).replace('{max}', String(v.max ?? 0)).replace('{c}', String(v.c ?? 0)).replace('{name}', v.name ?? '').replace('{trait}', v.trait ?? '').replace('{cut}', String(v.cut ?? 0)).replace('{skills}', v.skills ?? '').replace('{traits}', v.traits ?? '').replace('{village}', v.village ?? '').replace('{note}', v.note ?? '').replace('{from}', v.from ?? '')
/** A person's skills on one line: 'P3 F1 T2 E1' (the letters of SKILL_SHORT, in the order the skills are saved). */
export const compactSkills = (s: Record<SkillId, number>): string => (Object.keys(SKILL_SHORT) as SkillId[]).map((k) => `${SKILL_SHORT[k]}${s[k]}`).join(' ')
/** Q657 S4: a fighting crew on one line for the targeting screen: 'P3 F1 E2' (a ship's crew has no Trader there) and, when `traits` are given, ' - Sharpshooter, Landlubber' (the pirates', from `pirateTraits`). */
export const fightCrewLine = (s: { pilot: number; fighter: number; engineer: number }, traits: readonly TraitId[] = []): string =>
  `${(['pilot', 'fighter', 'engineer'] as const).map((k) => `${SKILL_SHORT[k]}${s[k]}`).join(' ')}${traits.length ? ` - ${traits.map((t) => TRAIT_NAMES[t]).join(', ')}` : ''}`
