// THE WORDS ARE IN src/content/text/en/people.yaml (Q776). Names (Q663: one name each, no surnames) and titles of the people who speak for a village (src/sim/speakers.ts).
import EN from './text/en.gen.ts'
export const FEMALE_NAMES: readonly string[] = EN.people.femaleNames
export const MALE_NAMES: readonly string[] = EN.people.maleNames
/** Pavel 2026-11-28: gender-neutral names for the non-binary people (src/sim/speakers.ts NON_BINARY_SHARE). */
export const NON_BINARY_NAMES: readonly string[] = EN.people.nonBinaryNames
/** The name of a stranded traveler whose model has no name yet (a stand-in; the lists above give everyone else theirs). */
export const TRAVELER_FALLBACK_NAME: string = EN.people.travelerFallback
/** The title shown over a speaker's name, per role. */
export const ROLE_TITLE: Record<'mayor' | 'shopkeeper' | 'mechanic' | 'keeper', string> = EN.people.roleTitle
