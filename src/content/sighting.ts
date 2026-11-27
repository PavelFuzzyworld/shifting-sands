// PLACEHOLDER TEXT (Q304, Q536): the big white title of a first sighting (Pavel, 2026-11-21: "for a village, say 'You've just discovered Saltwick' in big white letters; for the first time noticing a pirate, 'You've just seen a pirate ship'; for trains, 'You've just discovered sand train Blah'"). Pavel rewrites these before launch; keep the ids.
// The title has two lines: the small `head` over the big `name` (the village's name, "a pirate ship", the train's name from `trainName`, src/content/trains.ts). Scenes: src/sim/arrivalTour.ts (villages), src/sim/sightScene.ts (pirates, trains).
export type SightTextId = 'villageHead' | 'pirateHead' | 'pirateName' | 'trainHead' | 'courseHead'
export const SIGHT_TEXT: Record<SightTextId, string> = {
  villageHead: "You've just discovered",
  pirateHead: "You've just seen",
  pirateName: 'a pirate ship',
  trainHead: "You've just discovered sand train",
  courseHead: 'Your race:', // (Q239: the course fly-over, src/sim/courseTour.ts; the name is the course's, e.g. 'Saltwick course')
}
export interface SightTitle { head: string; name: string }
/** The two lines of a first sighting's title. `name` = the village's or the train's name (a pirate ship has none). */
export const sightTitle = (kind: 'village' | 'pirate' | 'train' | 'course', name = ''): SightTitle =>
  kind === 'pirate' ? { head: SIGHT_TEXT.pirateHead, name: SIGHT_TEXT.pirateName } : { head: SIGHT_TEXT[kind === 'train' ? 'trainHead' : kind === 'course' ? 'courseHead' : 'villageHead'], name }
