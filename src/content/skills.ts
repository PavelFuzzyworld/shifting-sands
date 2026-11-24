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
export const SKILLS_TEXT: Record<SkillsTextId, string> = {
  pointsLeft: '{n} points to spend', // the Captain row's note while points are left
  pointLeft: '1 point to spend',
  statusLeft: 'Skill points to spend: {n}', // the status line over 'Your skills' while points are left
  statusDone: 'Your skills', // ... and when all are spent
  level: '{v} of {max}',
  levelAdd: '{v} of {max} · hold to add a point', // a skill row while there is a point to spend
  traits: 'Traits', // the row that names them
  traitsNone: 'none',
  back: 'Back',
  holdAdd: 'add a point', // the footer's label for the Cross / Enter button on a skill row
  levelCrew: '{v} of {max} · crew {c}', // Q657 S2: a Mate on the crew is better at it than you: the crew's level counts
  levelAddCrew: '{v} of {max} · crew {c} · hold to add a point',
  mateNote: '{name} · {trait} · {cut} %', // Q657 S2: a filled Mate row: who, their first trait, the cut of every income they take
  mateNoTrait: '{name} · {cut} %',
  toast: 'Your skills are in the Logbook, on the Crew tab: you have {n} points to spend.', // Q657: once, for a game that was past the first-sail tips
}

/** The words with `{n}` / `{v}` / `{max}` filled. */
export const skillsText = (id: SkillsTextId, v: { n?: number; v?: number; max?: number; c?: number; name?: string; trait?: string; cut?: number } = {}): string =>
  SKILLS_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{v}', String(v.v ?? 0)).replace('{max}', String(v.max ?? 0)).replace('{c}', String(v.c ?? 0)).replace('{name}', v.name ?? '').replace('{trait}', v.trait ?? '').replace('{cut}', String(v.cut ?? 0))
