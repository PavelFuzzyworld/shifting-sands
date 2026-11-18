// PLACEHOLDER TEXT (Q304): what people say in the short action scenes (Q347). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{speaker}` (title and name, or "A traveller from <village>"), `{village}`, `{other}` (the far end of a trade route), `{train}` and `{n}` are filled by `sceneText`.
export type SceneTextId =
  | 'boardSay' | 'traveller'
  | 'homeSay' | 'homeCheer' | 'restoredSay'
  | 'shoutSay' | 'shoutCheer'
  | 'timberSay'
  | 'dockGreet' | 'undockFarewell'
  | 'trainGreet' | 'conductor'
  | 'routeOpen'

export const SCENE_TEXT: Record<SceneTextId, string> = {
  traveller: '{speaker} from {village}',
  boardSay: '{speaker}: "Thank you, I thought nobody would come!"',
  homeSay: '{speaker}: "Welcome home! We never stopped hoping."',
  homeCheer: '{village} cheers its traveller home',
  restoredSay: '{speaker}: "Everyone is home. {village} trades again!"',
  shoutSay: '{speaker}: "Ahoy, the ship! We have no dock, but we have a job for you."',
  shoutCheer: 'The people of {village} come out to the gate',
  timberSay: '{speaker}: "Good timber. Mind the deck!"',
  dockGreet: '{speaker}: "Welcome to {village}!"',
  undockFarewell: '{speaker}: "Fair winds, come back soon!"',
  trainGreet: '{speaker}: "Welcome alongside {train}!"',
  conductor: 'Conductor',
  routeOpen: 'A trade route to {other} is open!',
}

export const sceneText = (id: SceneTextId, v: { speaker?: string; village?: string; other?: string; train?: string; n?: number } = {}): string =>
  SCENE_TEXT[id].replace('{speaker}', v.speaker ?? 'The mayor').replace('{village}', v.village ?? 'the village').replace('{other}', v.other ?? 'another village').replace('{train}', v.train ?? 'the train').replace('{n}', String(v.n ?? 0))
