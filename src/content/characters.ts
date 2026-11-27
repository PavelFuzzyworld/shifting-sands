// PLACEHOLDER TEXT (Q304, Q660): the characters (src/sim/characters.ts): who they are, what the Inn and the Crew tab say of them, and Harold's talks (the camera, Chubs). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{name}` = the person, `{lv}` = their level, `{done}` / `{next}` = jobs done and the jobs for the next level. Keep the lines short: a 667 px wide phone shows two columns of rows.
// Q660 S2 (Pavel 2026-11-24): the Photographer is gone; Harold, the shopkeeper of the village nearest home, gives the player a camera with the first photo quest.
import type { CharacterId } from '../sim/characters.ts'

/** A character's own name (replaces the villager's, a mononym like every name) and their title (shown at the Inn and in the Crew tab). */
export const CHARACTER_WORDS: Partial<Record<CharacterId, { name: string; title: string; /** Gives jobs (the Inn says so). */ jobs?: boolean }>> = {
  harold: { name: 'Harold', title: 'Storekeeper' },
}

export type CharacterTextId = 'hireLabel' | 'crewNote' | 'crewNoteMax' | 'crewNoteTouch' | 'crewNoteMaxTouch' | 'fromSource' | 'fromSourceTouch' | 'perkSkill' | 'perkJobs' | 'perkNew' | 'descPerk'
  | 'subjHouseCat' | 'subjChubs' | 'subjLighthouse' | 'subjTrain' | 'subjShip' | 'subjHerd' | 'subjGhost' | 'subjLions' | 'subjTigers' | 'subjSandfish'
  | 'haroldRow' | 'haroldRowDesc' | 'haroldShowRow' | 'haroldShowDesc'
  | 'haroldAsk1' | 'haroldAsk2' | 'haroldAsk3' | 'haroldAskReply' | 'haroldThanks1' | 'haroldThanks2' | 'haroldThanksReply'
  | 'questChubs' | 'questChubsNote' | 'questShow' | 'questShowNote' | 'toastChubs' | 'toastSet'
  | 'subjEdith' | 'subjStatue' | 'haroldEdithRow' | 'haroldEdithRowDesc' | 'haroldShowEdithRow' | 'haroldShowEdithDesc'
  | 'haroldEdith1' | 'haroldEdith2' | 'haroldEdith3' | 'haroldEdithReply' | 'haroldEdithThanks1' | 'haroldEdithThanks2' | 'haroldEdithThanksReply'
  | 'questEdith' | 'questEdithNote' | 'questEdithNote2' | 'questShowEdith' | 'toastEdithPeek' | 'toastEdith'
const CHARACTER_TEXT: Record<CharacterTextId, string> = {
  hireLabel: '{name} · {title}', // the Inn's hire row (the title stands where the first trait does for everybody else)
  crewNote: '{name} · {title} · Lv {lv} · {done}/{next} jobs · {cut} %', // the Crew tab's hired spot ({cut} = the cut they were hired for)
  crewNoteMax: '{name} · {title} · Lv {lv} · {done} jobs · {cut} %', // ... at the top level
  crewNoteTouch: '{name} · Lv {lv} · {done}/{next} · {cut} %', // ... on a phone (no title, short)
  crewNoteMaxTouch: '{name} · Lv {lv} · {done} · {cut} %',
  fromSource: '+{n} from {name}', // 'Your skills': a skill row's note when a character adds to the crew's level
  fromSourceTouch: '+{n} {name}', // ... on a phone
  perkSkill: '{skill} +{n} while working', // the Inn's description: what they give at their level now (src/main.ts hirePerkLine)
  perkJobs: 'gives jobs', // a crew character who gives jobs
  perkNew: '{perk}', // a level-up line: what is NEW at the level, joined with ' and '
  descPerk: '{perk}. ', // ... in front of the traits, skills and cut
  subjHouseCat: 'a house cat', // the subject names read mid-sentence; the spyglass capitalises them ('A house cat near Saltwick')
  subjChubs: 'Chubs', // a cat's own name: no village after it
  subjLighthouse: 'a lighthouse',
  subjTrain: 'a train',
  subjShip: 'a trade ship',
  subjHerd: 'a herd',
  subjGhost: 'the ghost ship', // Q342 (new subjects; placeholders)
  subjLions: 'lions',
  subjTigers: 'tigers',
  subjSandfish: 'sand fish',
  // Harold's rows on the Store screen (held): at the start, and with the photo
  haroldRow: 'Harold',
  haroldRowDesc: 'Harold has a favour to ask',
  haroldShowRow: 'Show Harold',
  haroldShowDesc: 'Show Harold the photo of Chubs',
  // the favour
  haroldAsk1: 'Ah, a sailor! Have you seen Chubs? Orange and white, big as a loaf of bread. He lives with the cats round the village.',
  haroldAsk2: 'I would love a picture of him, but I have nothing to take one with. Here, take my camera. Look through your spyglass ({button}) and press the photo button.',
  haroldAsk3: 'Photograph Chubs and bring the picture back to me.',
  haroldAskReply: 'I will find Chubs',
  haroldThanks1: 'There he is! Look at that face. Chubs, my boy!',
  haroldThanks2: 'Keep the camera. Take a picture of anything you like. And here is something for your trouble: {n} {coin}.',
  haroldThanksReply: 'Glad you like it',
  questChubs: 'Photograph Chubs for Harold',
  questChubsNote: 'a big orange and white cat; look through the spyglass ({button}) and take the photo',
  questShow: 'Show Harold the photo',
  questShowNote: "at the Store",
  toastChubs: 'Got Chubs! Show Harold the photo.',
  toastSet: '{what} is marked on your map', // choosing Harold's quest in the Logbook
  // Q715 Edith (Harold's second quest, after Chubs): a statue the drifting dunes nearly always bury
  subjEdith: 'Edith', // her own name once Harold has told her story: no village after it
  subjStatue: 'a statue', // before that ('A statue near Saltwick')
  haroldEdithRow: 'Harold',
  haroldEdithRowDesc: 'Harold has a story to tell',
  haroldShowEdithRow: 'Show Harold',
  haroldShowEdithDesc: 'Show Harold the photo of Edith',
  haroldEdith1: 'That picture of Chubs got me thinking. Have you ever heard of Edith? A stone lady on a plinth, taller than two men.',
  haroldEdith2: 'She stood out in the open dunes before the sand took her. I have marked her place on your map.',
  haroldEdith3: 'They say she comes up for air now and then. Only now and then. Bring me a picture of her and there are {n} {coin} in it for you.',
  haroldEdithReply: 'I will watch for her',
  haroldEdithThanks1: 'Edith! I never thought I would see her face again. Standing tall in the sand, just as I remember.',
  haroldEdithThanks2: 'As promised: {n} {coin}. Thank you, sailor.',
  haroldEdithThanksReply: 'She is a fine lady',
  questEdith: 'Photograph Edith for Harold',
  questEdithNote: 'a statue buried in the dunes; she only shows now and then',
  questEdithNote2: 'her head came up as a dune trough passed; at about one trough in three, more of her shows',
  questShowEdith: 'Show Harold the photo of Edith',
  toastEdithPeek: 'A stone head in the sand: Edith! The Logbook has a note.',
  toastEdith: 'Got Edith! Show Harold the photo.',
}
export const characterText = (id: CharacterTextId, v: { name?: string; title?: string; lv?: number; done?: number; next?: number; n?: number | string; cut?: number; skill?: string; perk?: string; what?: string; button?: string } = {}): string =>
  CHARACTER_TEXT[id].replace('{name}', v.name ?? '').replace('{title}', v.title ?? '').replace('{lv}', String(v.lv ?? 1)).replace('{done}', String(v.done ?? 0)).replace('{next}', String(v.next ?? 0)).replace('{n}', String(v.n ?? 0)).replace('{cut}', String(v.cut ?? 0)).replace('{skill}', v.skill ?? '').replace('{perk}', v.perk ?? '').replace('{what}', v.what ?? '').replace('{button}', v.button ?? '').replaceAll('{coin}', '')
