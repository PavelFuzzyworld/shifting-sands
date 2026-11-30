// The words of the ending after the pirate base falls (Q772 S5): THE WORDS ARE IN src/content/text/en/ending.yaml (Q776); this file holds the ids and the helpers.
// The scene itself is src/sim/baseEnding.ts; the credits are the About tab's (src/content/about.ts ABOUT_SECTIONS) plus `thanks` (src/sim/creditsLayout.ts).
import EN from './text/en.gen.ts'

export const ENDING_TEXT: { readonly stormDies: string; readonly tour: readonly string[]; readonly endHead: string; readonly endName: string; readonly thanks: string } = EN.ending
