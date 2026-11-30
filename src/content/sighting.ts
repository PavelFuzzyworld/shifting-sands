// The big white title of a first sighting (Pavel, 2026-11-21: "for a village, say 'You've just discovered Saltwick' in big white letters; for the first time noticing a pirate, 'You've just seen a pirate ship'; for trains, 'You've just discovered sand train Blah'").
// THE WORDS ARE IN src/content/text/en/sighting.yaml (Q776); this file holds the ids and the title helper.
// The title has two lines: the small `head` over the big `name` (the village's name, "a pirate ship", the train's name from `trainName`, src/content/trains.ts). Scenes: src/sim/arrivalTour.ts (villages), src/sim/sightScene.ts (pirates, trains).
import EN from './text/en.gen.ts'
export type SightTextId = 'villageHead' | 'pirateHead' | 'pirateName' | 'trainHead' | 'courseHead' | 'stormHead' | 'stormName' | 'baseHead' | 'baseName'
export const SIGHT_TEXT: Record<SightTextId, string> = EN.sighting
export interface SightTitle { head: string; name: string }
/** The two lines of a first sighting's title. `name` = the village's or the train's name, or a named pirate ship's (an ordinary pirate ship has none). */
export const sightTitle = (kind: 'village' | 'pirate' | 'train' | 'course' | 'storm' | 'named' | 'base', name = ''): SightTitle =>
  kind === 'named' ? { head: SIGHT_TEXT.pirateHead, name } : kind === 'base' ? { head: SIGHT_TEXT.baseHead, name: SIGHT_TEXT.baseName } : kind === 'storm' ? { head: SIGHT_TEXT.stormHead, name: SIGHT_TEXT.stormName } : kind === 'pirate' ? { head: SIGHT_TEXT.pirateHead, name: SIGHT_TEXT.pirateName } : { head: SIGHT_TEXT[kind === 'train' ? 'trainHead' : kind === 'course' ? 'courseHead' : 'villageHead'], name }
