// The named pirate ships (Q771): their names, the Quests row, the Mayors' bounty row, the Log lines.
// THE WORDS ARE IN src/content/text/en/pirates.yaml; this file holds the ids and the fill helpers. `{name}` = the ship, `{village}` = the village nearest, `{n}` / `{pay}` / `{total}` = ships, coins each and coins in all, `{coin}` = the coin icon.
import { isNamedBand, namedK, namedKOfShip } from '../sim/namedIds.ts'
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'

/** The names of the named ships, by number (Pavel's own: Romulus, Little Horn, Ursula). */
export const NAMED_NAMES: readonly string[] = EN.pirates.names
export const namedName = (k: number): string => NAMED_NAMES[k] ?? `ship ${k + 1}`
/** The name of the named ship with band id `id` ('' for any other band). */
export const namedNameOfBand = (id: number): string => (isNamedBand(id) ? namedName(namedK(id)) : '')
/** The title of the enemy's block in the targeting panel: a named ship's name, else undefined (the panel says 'Pirates'). */
export const namedTitleOfShip = (shipId: string): string | undefined => { const k = namedKOfShip(shipId); return k >= 0 ? namedName(k) : undefined }

export type PiratesTextId = 'questSink' | 'questNote' | 'questBase' | 'questBaseNote' | 'bountyRow' | 'bountyDesc' | 'bountyDescOne' | 'bountyNote' | 'logSeen' | 'logDown' | 'logAllDown'
const T = EN.pirates
const TEXT: Record<PiratesTextId, string> = { questSink: T.quest.sink, questNote: T.quest.note, questBase: T.quest.base, questBaseNote: T.quest.baseNote, bountyRow: T.bounty.row, bountyDesc: T.bounty.desc, bountyDescOne: T.bounty.descOne, bountyNote: T.bounty.note, logSeen: T.log.seen, logDown: T.log.down, logAllDown: T.log.allDown }
export const piratesText = (id: PiratesTextId, v: { name?: string; village?: string; n?: number; pay?: number; total?: number } = {}): string =>
  withCoin(TEXT[id]).replaceAll('{name}', v.name ?? '').replaceAll('{village}', v.village ?? 'a village').replaceAll('{n}', String(v.n ?? 0)).replaceAll('{pay}', String(v.pay ?? 0)).replaceAll('{total}', String(v.total ?? 0))
