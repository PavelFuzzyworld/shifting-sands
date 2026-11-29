// What people say in the short action scenes (Q304, Q347). THE WORDS ARE IN src/content/text/en/scenes.yaml (Q776); this file holds the ids and the fill helper.
// `{speaker}` (title and name, or "A traveller from <village>"), `{village}`, `{other}` (the far end of a trade route), `{train}` and `{n}` are filled by `sceneText`.
import EN from './text/en.gen.ts'

export type SceneTextId =
  | 'homeCheer'
  | 'shoutCheer'
  | 'routeOpen'
// (Q542, Pavel 2026-11-21: the people's spoken lines in the scenes are gone, boardSay / homeSay / shoutSay / undockFarewell / trainGreet and its 'Conductor' and 'traveller' labels: people talk in conversations now)

export const SCENE_TEXT: Record<SceneTextId, string> = EN.scenes

export const sceneText = (id: SceneTextId, v: { speaker?: string; village?: string; other?: string; train?: string; n?: number } = {}): string =>
  SCENE_TEXT[id].replaceAll('{speaker}', v.speaker ?? 'The mayor').replaceAll('{village}', v.village ?? 'the village').replaceAll('{other}', v.other ?? 'another village').replaceAll('{train}', v.train ?? 'the train').replaceAll('{n}', String(v.n ?? 0))
