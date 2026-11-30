// The characters (Q304, Q660; src/sim/characters.ts): who they are, what the Inn and the Crew tab say of them, and Harold's talks (the camera, Chubs).
// THE WORDS ARE IN src/content/text/en/characters.yaml (Q776); this file holds the ids and their types. `{name}` = the person, `{lv}` = their level, `{done}` / `{next}` = jobs done and the jobs for the next level. Keep the lines short: a 667 px wide phone shows two columns of rows.
// Q660 S2 (Pavel 2026-11-24): the Photographer is gone; Harold, the shopkeeper of the village nearest home, gives the player a camera with the first photo quest.
import type { CharacterId } from '../sim/characters.ts'
import EN from './text/en.gen.ts'

/** A character's own name (replaces the villager's, a mononym like every name) and their title (shown at the Inn and in the Crew tab). */
export const CHARACTER_WORDS: Partial<Record<CharacterId, { name: string; title: string; /** Gives jobs (the Inn says so). */ jobs?: boolean }>> = EN.characters.characterWords

export type CharacterTextId = 'hireLabel' | 'crewNote' | 'crewNoteMax' | 'crewNoteTouch' | 'crewNoteMaxTouch' | 'perkSkill' | 'perkJobs' | 'perkNew' | 'descPerk'
  | 'subjHouseCat' | 'subjChubs' | 'subjLighthouse' | 'subjLighthouseFallen' | 'subjTrain' | 'subjShip' | 'subjHerd' | 'subjGhost' | 'subjLions' | 'subjTigers' | 'subjSandfish' | 'subjRock' | 'subjTreehouse' | 'subjLookout' | 'subjTrophy'
  | 'haroldRow' | 'haroldRowDesc' | 'haroldShowRow' | 'haroldShowDesc'
  | 'haroldAsk1' | 'haroldAsk2' | 'haroldAsk3' | 'haroldAskReply' | 'haroldThanks1' | 'haroldThanks2' | 'haroldThanksReply'
  | 'questChubs' | 'questChubsNote' | 'questShow' | 'questShowNote' | 'toastChubs' | 'toastSet'
  | 'subjEdith' | 'subjStatue' | 'haroldEdithRow' | 'haroldEdithRowDesc' | 'haroldShowEdithRow' | 'haroldShowEdithDesc'
  | 'haroldEdith1' | 'haroldEdith2' | 'haroldEdith3' | 'haroldEdithReply' | 'haroldEdithThanks1' | 'haroldEdithThanks2' | 'haroldEdithThanksReply'
  | 'builderRow' | 'builderRowDesc' | 'builderBoardRow' | 'builderBoardDesc' | 'builderNoSeat' | 'builderAsk1' | 'builderAsk2' | 'builderAsk3' | 'builderAskReply' | 'questBuilderFind' | 'questBuilderFindNote' | 'questBuilderFetch' | 'questBuilderFetchNote' | 'questBuilderTake' | 'questBuilderTakeNote' | 'questBuilderTakeNote2' | 'questBuilderLumber' | 'questBuilderLumberNote'
  | 'operatorRow' | 'operatorRowDesc' | 'operatorBoardRow' | 'operatorBoardDesc' | 'operatorNoSeat' | 'operatorAsk1' | 'operatorAsk2' | 'operatorAsk3' | 'operatorAskReply' | 'questOperatorFind' | 'questOperatorFindNote' | 'questOperatorFetch' | 'questOperatorFetchNote' | 'questOperatorTake' | 'questOperatorTakeNote'
  | 'lampHint' | 'lampDay' | 'captionClimb' | 'captionLit'
  | 'repairHint' | 'unloadHint' | 'repairTooFast' | 'repairNeed' | 'repairNoBuilder' | 'captionWork' | 'captionDone'
  | 'questEdith' | 'questEdithNote' | 'questEdithNote2' | 'questShowEdith' | 'toastEdithPeek' | 'toastEdith'
const CHARACTER_TEXT: Record<CharacterTextId, string> = EN.characters.character
export const characterText = (id: CharacterTextId, v: { name?: string; title?: string; lv?: number; done?: number; next?: number; n?: number | string; cut?: number; skill?: string; perk?: string; what?: string; button?: string } = {}): string =>
  CHARACTER_TEXT[id].replaceAll('{name}', v.name ?? '').replaceAll('{title}', v.title ?? '').replaceAll('{lv}', String(v.lv ?? 1)).replaceAll('{done}', String(v.done ?? 0)).replaceAll('{next}', String(v.next ?? 0)).replaceAll('{n}', String(v.n ?? 0)).replaceAll('{cut}', String(v.cut ?? 0)).replaceAll('{skill}', v.skill ?? '').replaceAll('{perk}', v.perk ?? '').replaceAll('{what}', v.what ?? '').replaceAll('{button}', v.button ?? '').replaceAll('{coin}', '')
