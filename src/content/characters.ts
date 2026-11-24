// PLACEHOLDER TEXT (Q304, Q660): the characters (src/sim/characters.ts): who they are, what the Inn and the Crew tab say of them. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{name}` = the person, `{lv}` = their level, `{done}` / `{next}` = jobs done and the jobs for the next level. Keep the lines short: a 667 px wide phone shows two columns of rows.
import type { CharacterId } from '../sim/characters.ts'

/** A character's own name (replaces the villager's, a mononym like every name) and their title (shown at the Inn and in the Crew tab). */
export const CHARACTER_WORDS: Partial<Record<CharacterId, { name: string; title: string }>> = {
  photographer: { name: 'Marcy', title: 'Photographer' },
}

export type CharacterTextId = 'hireLabel' | 'crewNote' | 'crewNoteMax' | 'crewNoteTouch' | 'crewNoteMaxTouch' | 'fromSource' | 'fromSourceTouch' | 'perkSkill' | 'descPerk'
const CHARACTER_TEXT: Record<CharacterTextId, string> = {
  hireLabel: '{name} · {title}', // the Inn's hire row (the title stands where the first trait does for everybody else)
  crewNote: '{name} · {title} · Lv {lv} · {done}/{next} jobs · {cut} %', // the Crew tab's hired spot ({cut} = the cut they were hired for)
  crewNoteMax: '{name} · {title} · Lv {lv} · {done} jobs · {cut} %', // ... at the top level
  crewNoteTouch: '{name} · Lv {lv} · {done}/{next} · {cut} %', // ... on a phone (no title, short)
  crewNoteMaxTouch: '{name} · Lv {lv} · {done} · {cut} %',
  fromSource: '+{n} from {name}', // 'Your skills': a skill row's note when a character adds to the crew's level
  fromSourceTouch: '+{n} {name}', // ... on a phone
  perkSkill: '{skill} +{n} while working', // the Inn's description: what they give NOW (more arrives with the photo jobs)
  descPerk: '{perk}. ', // ... in front of the traits, skills and cut
}
export const characterText = (id: CharacterTextId, v: { name?: string; title?: string; lv?: number; done?: number; next?: number; n?: number; cut?: number; skill?: string; perk?: string } = {}): string =>
  CHARACTER_TEXT[id].replace('{name}', v.name ?? '').replace('{title}', v.title ?? '').replace('{lv}', String(v.lv ?? 1)).replace('{done}', String(v.done ?? 0)).replace('{next}', String(v.next ?? 0)).replace('{n}', String(v.n ?? 0)).replace('{cut}', String(v.cut ?? 0)).replace('{skill}', v.skill ?? '').replace('{perk}', v.perk ?? '')
