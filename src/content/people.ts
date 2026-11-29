// THE WORDS ARE IN src/content/text/en/people.yaml (Q776). Names (Q663: one name each, no surnames) and titles of the people who speak for a village (src/sim/speakers.ts).
import EN from './text/en.gen.ts'
export const FEMALE_NAMES: readonly string[] = EN.people.femaleNames
export const MALE_NAMES: readonly string[] = EN.people.maleNames
/** The title shown over a speaker's name, per role. */
export const ROLE_TITLE: Record<'mayor' | 'shopkeeper' | 'mechanic' | 'keeper', string> = EN.people.roleTitle
