// Q475: the story flag of a world (Pavel, 2026-11-19): what the game has told the player so far. For now only `intro`: the mayor's opening conversation at the home village has been played to its end.
// Pure: no engine, no DOM. The storage calls are in src/mapStore.ts. A world with a run save but NO story key is an older game: its intro counts as done (main.ts decides that).
export interface StoryFlags { intro: boolean }
export const storyKey = (seed: number): string => `shifting-sands:story:v1:seed${seed}`
export const encodeStory = (s: StoryFlags): string => JSON.stringify({ v: 1, intro: s.intro })
/** The saved flags, or undefined for nothing / unreadable / another version. */
export function decodeStory(text: string | null | undefined): StoryFlags | undefined {
  if (!text) return undefined
  try {
    const o: unknown = JSON.parse(text)
    if (typeof o !== 'object' || o === null) return undefined
    const r = o as { v?: unknown; intro?: unknown }
    return r.v === 1 && typeof r.intro === 'boolean' ? { intro: r.intro } : undefined
  } catch {
    return undefined
  }
}
/** Is the intro still to play? A saved flag wins; with none, a world that already has a run save is an older game (done), a brand-new one plays it. A save still in the old dinghy phase (its saved vessel is the dinghy) has not had the story yet: it plays the intro at the home dock. */
export const introPendingFor = (saved: StoryFlags | undefined, worldHasRun: boolean, savedVessel?: string): boolean => (saved ? !saved.intro : !worldHasRun || savedVessel === 'dinghy')
/** Is this the id of the intro talk (a talk that goes away without its reply must then finish the intro)? */
export const introLost = (talkStart: string): boolean => talkStart === 'intro'
