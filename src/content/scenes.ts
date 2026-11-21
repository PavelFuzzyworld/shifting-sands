// PLACEHOLDER TEXT (Q304): what people say in the short action scenes (Q347). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{speaker}` (title and name, or "A traveller from <village>"), `{village}`, `{other}` (the far end of a trade route), `{train}` and `{n}` are filled by `sceneText`.
export type SceneTextId =
  | 'homeCheer'
  | 'shoutCheer'
  | 'routeOpen'
// (Q542, Pavel 2026-11-21: the people's spoken lines in the scenes are gone, boardSay / homeSay / shoutSay / undockFarewell / trainGreet and its 'Conductor' and 'traveller' labels: people talk in conversations now)

export const SCENE_TEXT: Record<SceneTextId, string> = {
  homeCheer: '{village} cheers its traveller home',
  shoutCheer: 'The people of {village} come out to the gate',
  routeOpen: 'A trade route to {other} is open!',
}

export const sceneText = (id: SceneTextId, v: { speaker?: string; village?: string; other?: string; train?: string; n?: number } = {}): string =>
  SCENE_TEXT[id].replace('{speaker}', v.speaker ?? 'The mayor').replace('{village}', v.village ?? 'the village').replace('{other}', v.other ?? 'another village').replace('{train}', v.train ?? 'the train').replace('{n}', String(v.n ?? 0))
