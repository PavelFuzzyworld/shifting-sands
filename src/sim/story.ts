// Q475: the story flag of a world (Pavel, 2026-11-19): what the game has told the player so far. For now only `intro`: the mayor's opening conversation at the home village has been played to its end.
// Pure: no engine, no DOM. The storage calls are in src/mapStore.ts. A world with a run save but NO story key is an older game: its intro counts as done (main.ts decides that).
/** Q536 (Pavel, 2026-11-21): the first sightings that got their title scene ("You've just seen a pirate ship", "You've just discovered sand train ..."): `pirate` once for the first pirate ship ever seen, `trains` the ids of the trains already shown (src/sim/sightScene.ts). Absent in older saves (nothing seen yet). */
export interface StoryFlags { intro: boolean; pirate?: boolean; trains?: number[]; /** Q545: the first-sail tips were shown. */ sailTips?: boolean; /** Q657: the player has been told where the skills are (the first-sail tips' line, or the one toast an older game got). */ skillsTip?: boolean; /** Q662 slice 3: the villages whose 'Trade starts up' message was shown (or that already traded when the build first ran, or the home village). Absent = never checked: the first check seeds it silently. */ trade?: number[]; /** Q239: the villages whose race course has had its fly-over (src/sim/courseTour.ts: the first arming of each course plays it). */ courses?: number[]; /** Q768: the storm-lift scene (both lighthouses lit) has played or been skipped: the perpetual storm is gone for good, also after a reload (absent in older saves: the scene plays once if both are lit and the storm is up). */ stormLifted?: boolean; /** Q794 groundwork: the pirate base has been destroyed (the five-pirate story ends; the world is safe). Set (and saved FIRST) when the pirate base's walls fall in the real fight (src/main.ts `baseFell`), and by the dev toggle (R1 / J in debug mode, `devToggleBase`); the pirates, the storm and the ruins follow from it (the ending, `ending`, below, plays before the storm and the ruins show). Absent in older saves = false; old builds drop it like `stormLifted`. */ baseDestroyed?: boolean; /** Q772 S1: the player has SEEN the pirate base (its first-sight title scene played or was wanted, its Log line and Quests row exist). Absent in older saves = not seen yet; old builds drop it like `stormLifted`. */ baseSeen?: boolean; /** Q772 S5: the ending after the pirate base's fall (the collapse, the flight round the world with the credits) has FINISHED or was skipped past the credits (src/sim/baseEnding.ts). With `baseDestroyed` set and this unset, a reload plays the whole ending again from the collapse. Absent in older saves (a dev toggle sets both); old builds drop it like `stormLifted`. */ ending?: boolean; /** Q821: how many of the stranded camps hold the HOME village's people (src/sim/stranded.ts `setHomeLost`): 2 in a new game (written when the intro finishes), absent in a world saved before Q821, which counts as 0 (its camps' homes are what they were). */ homeLost?: number }
/** Q662 slice 3: the one-time 'Trade starts up' check. `trading[vi]` = village vi can trade now (`canTradeAt`). With no record yet, the villages that trade now are recorded silently (Q821: no longer 'and always the home village': a new game's home does not trade until its lost people are back); after that, every village that trades and is not recorded is announced once. Pure: the input is not changed. `fresh` = the villages to announce now. */
export function tradeStarts(f: StoryFlags, trading: readonly boolean[]): { flags: StoryFlags; fresh: number[] } {
  const now = trading.flatMap((t, i) => (t ? [i] : []))
  if (!f.trade) return { flags: { ...f, trade: [...new Set(now)].sort((a, b) => a - b) }, fresh: [] } // (Q821: not the home village by default: in a new game it has lost people and does not trade yet, so its "trading starts" toast fires when they are home; a world saved before Q821 trades at home, which is recorded silently here)
  const fresh = now.filter((i) => !f.trade!.includes(i))
  return fresh.length ? { flags: { ...f, trade: [...f.trade, ...fresh] }, fresh } : { flags: f, fresh }
}
/** Records a first sighting: the updated flags, or undefined when it was known already (`id` = the train's index; ignored for a pirate). Pure: the input is not changed. */
export function firstSeen(f: StoryFlags, kind: 'pirate' | 'train', id: number): StoryFlags | undefined {
  if (kind === 'pirate') return f.pirate ? undefined : { ...f, pirate: true }
  return f.trains?.includes(id) ? undefined : { ...f, trains: [...(f.trains ?? []), id] }
}
/** Q794 groundwork: is the pirate base destroyed? */
export const baseDown = (f: StoryFlags): boolean => f.baseDestroyed === true
export const storyKey = (seed: number): string => `shifting-sands:story:v1:seed${seed}`
export const encodeStory = (s: StoryFlags): string => JSON.stringify({ v: 1, intro: s.intro, ...(s.pirate ? { pirate: true } : {}), ...(s.trains?.length ? { trains: s.trains } : {}), ...(s.sailTips ? { sailTips: true } : {}), ...(s.skillsTip ? { skillsTip: true } : {}), ...(s.trade ? { trade: s.trade } : {}), ...(s.courses?.length ? { courses: s.courses } : {}), ...(s.stormLifted ? { stormLifted: true } : {}), ...(s.baseDestroyed ? { baseDestroyed: true } : {}), ...(s.baseSeen ? { baseSeen: true } : {}), ...(s.ending ? { ending: true } : {}), ...(s.homeLost !== undefined ? { homeLost: s.homeLost } : {}) })
/** The saved flags, or undefined for nothing / unreadable / another version. */
export function decodeStory(text: string | null | undefined): StoryFlags | undefined {
  if (!text) return undefined
  try {
    const o: unknown = JSON.parse(text)
    if (typeof o !== 'object' || o === null) return undefined
    const r = o as { v?: unknown; intro?: unknown; pirate?: unknown; trains?: unknown; sailTips?: unknown; skillsTip?: unknown; trade?: unknown; courses?: unknown; stormLifted?: unknown; baseDestroyed?: unknown; baseSeen?: unknown; ending?: unknown; homeLost?: unknown }
    if (r.v !== 1 || typeof r.intro !== 'boolean') return undefined
    const trains = Array.isArray(r.trains) ? r.trains.filter((n): n is number => Number.isInteger(n) && n >= 0) : []
    const courses = Array.isArray(r.courses) ? r.courses.filter((n): n is number => Number.isInteger(n) && n >= 0) : []
    const trade = Array.isArray(r.trade) ? r.trade.filter((n): n is number => Number.isInteger(n) && n >= 0) : undefined
    return { intro: r.intro, ...(r.pirate === true ? { pirate: true } : {}), ...(trains.length ? { trains } : {}), ...(r.sailTips === true ? { sailTips: true } : {}), ...(r.skillsTip === true ? { skillsTip: true } : {}), ...(trade ? { trade } : {}), ...(courses.length ? { courses } : {}), ...(r.stormLifted === true ? { stormLifted: true } : {}), ...(r.baseDestroyed === true ? { baseDestroyed: true } : {}), ...(r.baseSeen === true ? { baseSeen: true } : {}), ...(r.ending === true ? { ending: true } : {}), ...(typeof r.homeLost === 'number' && Number.isInteger(r.homeLost) && r.homeLost >= 0 && r.homeLost <= 8 ? { homeLost: r.homeLost } : {}) }
  } catch {
    return undefined
  }
}
/** Is the intro still to play? A saved flag wins; with none, a world that already has a run save is an older game (done), a brand-new one plays it. A save still in the old dinghy phase (its saved vessel is the dinghy) has not had the story yet: it plays the intro at the home dock. */
export const introPendingFor = (saved: StoryFlags | undefined, worldHasRun: boolean, savedVessel?: string): boolean => (saved ? !saved.intro : !worldHasRun || savedVessel === 'dinghy')
/** Is this the id of the intro talk (a talk that goes away without its reply must then finish the intro)? */
export const introLost = (talkStart: string): boolean => talkStart === 'intro'
