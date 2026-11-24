// PLACEHOLDER TEXT (Q304, Q660): the characters (src/sim/characters.ts): who they are, what the Inn and the Crew tab say of them. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{name}` = the person, `{lv}` = their level, `{done}` / `{next}` = jobs done and the jobs for the next level. Keep the lines short: a 667 px wide phone shows two columns of rows.
import type { CharacterId } from '../sim/characters.ts'

/** A character's own name (replaces the villager's, a mononym like every name) and their title (shown at the Inn and in the Crew tab). */
export const CHARACTER_WORDS: Partial<Record<CharacterId, { name: string; title: string; /** Gives jobs (the Inn says so). */ jobs?: boolean }>> = {
  photographer: { name: 'Marcy', title: 'Photographer', jobs: true },
}

export type CharacterTextId = 'hireLabel' | 'crewNote' | 'crewNoteMax' | 'crewNoteTouch' | 'crewNoteMaxTouch' | 'fromSource' | 'fromSourceTouch' | 'perkSkill' | 'perkCamera' | 'perkJobs' | 'perkRange' | 'perkNew' | 'descPerk'
  | 'photoTitle' | 'rowTake' | 'rowLeave' | 'descWanted' | 'descPlain' | 'descPlainLost' | 'descLeave' | 'subjectLine' | 'hidden' | 'noSubjects' | 'hintPhoto' | 'touchPhoto'
  | 'subjLighthouse' | 'subjTrain' | 'subjShip' | 'subjHerd' | 'jobDone' | 'levelUp' | 'newJob' | 'questRow' | 'questNote' | 'toastSet'
const CHARACTER_TEXT: Record<CharacterTextId, string> = {
  hireLabel: '{name} · {title}', // the Inn's hire row (the title stands where the first trait does for everybody else)
  crewNote: '{name} · {title} · Lv {lv} · {done}/{next} jobs · {cut} %', // the Crew tab's hired spot ({cut} = the cut they were hired for)
  crewNoteMax: '{name} · {title} · Lv {lv} · {done} jobs · {cut} %', // ... at the top level
  crewNoteTouch: '{name} · Lv {lv} · {done}/{next} · {cut} %', // ... on a phone (no title, short)
  crewNoteMaxTouch: '{name} · Lv {lv} · {done} · {cut} %',
  fromSource: '+{n} from {name}', // 'Your skills': a skill row's note when a character adds to the crew's level
  fromSourceTouch: '+{n} {name}', // ... on a phone
  perkSkill: '{skill} +{n} while working', // the Inn's description: what they give at their level now (src/main.ts hirePerkLine); the camera and jobs words follow from the perks themselves
  perkCamera: 'carries a camera', // the camera perk's own words
  perkJobs: 'gives photo jobs', // a character who gives jobs
  perkRange: 'sees {pct} % farther', // the photo range perk's words
  perkNew: '{perk}', // the level-up line: what is NEW at the level, joined with ' and '
  descPerk: '{perk}. ', // ... in front of the traits, skills and cut
  // Q660 S1b: the photo panel (Square with a camera aboard and something in sight). The label on the subject says what and how far; the description box says what is new: the job, or why not.
  photoTitle: 'Photo',
  rowTake: 'Take photo',
  rowLeave: 'Back to the helm',
  descWanted: 'Wanted by {name}: {n} {coin} for this photo.', // the focused subject is the open job
  descPlain: 'No one asked for this one. The photo goes in the Photos tab.', // ... it is not (the Logbook's Photos tab keeps it: src/photoStore.ts)
  descPlainLost: 'No one asked for this one. This browser cannot keep photos.', // ... and the browser has no IndexedDB
  descLeave: 'Time runs on again.',
  subjectLine: '{what} · {n} m', // the label on a subject
  hidden: 'Something is in the way.', // the reason Take photo is greyed
  noSubjects: 'Nothing to photograph in sight.',
  hintPhoto: 'Photograph', // Square's hint chip with a camera aboard
  touchPhoto: 'Photo', // the touch button's label (it reads Aim when a pirate is the target)
  subjLighthouse: 'a lighthouse', // the names read mid-sentence ('Photograph a lighthouse for Marcy'); the panel capitalises them
  subjTrain: 'a train',
  subjShip: 'a trade ship',
  subjHerd: 'a herd',
  jobDone: '{name}: Got it! {n} {coin} for this job.',
  levelUp: '{name}: That is {done} jobs. Level {lv}: {perk}!', // {perk} = what is new at the level (perkNew words)
  newJob: '{name}: Next I want {what}. It is in the Logbook ({button}).',
  questRow: 'Photograph {what} for {name}',
  questNote: 'with the camera: {button} near it', // {button} = the Aim button on this device
  toastSet: 'Photo job: {what} is marked on your map', // choosing the job in the Logbook
}
export const characterText = (id: CharacterTextId, v: { name?: string; title?: string; lv?: number; done?: number; next?: number; n?: number; cut?: number; skill?: string; perk?: string; what?: string; pct?: number; button?: string } = {}): string =>
  CHARACTER_TEXT[id].replace('{name}', v.name ?? '').replace('{title}', v.title ?? '').replace('{lv}', String(v.lv ?? 1)).replace('{done}', String(v.done ?? 0)).replace('{next}', String(v.next ?? 0)).replace('{n}', String(v.n ?? 0)).replace('{cut}', String(v.cut ?? 0)).replace('{skill}', v.skill ?? '').replace('{perk}', v.perk ?? '').replace('{what}', v.what ?? '').replace('{button}', v.button ?? '').replace('{pct}', String(v.pct ?? 0)).replaceAll('{coin}', '\uE000')
