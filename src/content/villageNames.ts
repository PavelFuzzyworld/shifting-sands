// The names of the villages on the sand (src/sim/world.ts shuffles them with the world's seed: one name per village).
// THE WORDS ARE IN src/content/text/en/villageNames.yaml (Q776, Q779); this file holds the list.
import EN from './text/en.gen.ts'
export const VILLAGE_NAMES: readonly string[] = EN.villageNames.names
