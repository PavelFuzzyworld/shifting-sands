// The ship's book (Q384, Pavel 2026-11-17: "the quest menu needs to be expanded just like the main menu. we need an inventory section, and a personnel section, and ship info,
// and maybe news. information that the player has available to them on the ship."): the Quests menu as tabs: Quests (src/sim/quests.ts), Log (the event log, src/sim/eventLog.ts), Almanac (Q544, src/sim/almanac.ts),
// Inventory, Personnel, Purse and Ship (this file: display-only rows). Pure: no engine, no DOM; src/main.ts gathers `BookInfo`, src/ui/villageMenu.ts draws the strip, the rows are the hub menu's.
// Only what exists is listed (Pavel: "go ahead with the tab framework with what exists, maybe disable/skip the missing parts for now"): the hull's health (Q376 slice 2) is a row of the Ship tab.
import { BOOK_TAB_NAMES, CAPTAIN_ROLE, DINGHY_ROLE, MATE_ROLE, bookText, type BookTab } from '../content/book.ts'
import { COLOUR_NAMES, ICON_NAMES } from '../content/logo.ts'
import { moneyText } from '../content/money.ts'
import { raceText } from '../content/races.ts'
import type { MenuRow, Rect } from './uiKit.ts'
import { battleText } from '../content/battle.ts'
import { hasHull, vesselClass, type Vessel } from './vessel.ts'
import { tradeText } from '../content/trade.ts'
import { holdCap, holdSize, holdUsed, seatsOf } from './hold.ts'
import { stepTab } from './menuList.ts'
import { TUNING } from './tuning.ts'
import { TRAVEL_TEXT } from '../content/menu.ts'
import type { TravelRow } from './fastTravel.ts'
import { SKILL_IDS, type SkillId, type SkillSource, cutOf, engineerCargo, haggledCut, pointsLeft, pointsSpent, traitsOf, type SkillSet } from './skills.ts'
import { characterText } from '../content/characters.ts'
import { crewBreakdown, crewDelta, skillEffects, type CrewPerson, type EffectsCtx, type SkillBreakdown } from './skillView.ts'
import { SKILL_NAMES, SKILL_SHORT, TRAIT_NAMES, breakdownText, compactSkills, clip, signed, skillEffectText, skillsText } from '../content/skills.ts'

export type { BookTab }
export const BOOK_TABS: readonly BookTab[] = ['quests', 'news', 'almanac', 'photos', 'inventory', 'personnel', 'purse', 'ship', 'races', 'villages'] // (Q239: Races before Villages, hidden until a first finish; Q660 S1c: Photos after the Almanac; Q655: Villages = fast travel, last so the other tabs keep their places)
/** Q688 (Pavel 2026-11-24: "the Photos tab shouldn't appear in the Logbook until the camera is picked up"): the tabs the strip shows. `bookTab` in src/main.ts is an index into THIS list, so L1 / R1, the touch / mouse hit and the jumps all use the same one. */
export const bookTabs = (camera: boolean, raced = false): readonly BookTab[] => BOOK_TABS.filter((t) => (t !== 'photos' || camera) && (t !== 'races' || raced)) // (Q239: the Races tab stays hidden until the first finished race)
export const bookTabName = (tab: BookTab): string => BOOK_TAB_NAMES[tab]
/** The tab `dir` steps from tab index `i`, wrapping (L1 / R1, Tab / Shift+Tab, Left / Right). */
export const stepBookTab = (i: number, dir: number, n: number = BOOK_TABS.length): number => stepTab(i, dir, n) // (Q591 slice 7: the shared tab step)
/** The information tabs (not lists of quests / log / entries): mostly display-only rows; the Inventory's lumber row (Q474) and the Crew tab's Mate spots (Q636) can be chosen. */
export const isInfoTab = (tab: BookTab): boolean => tab === 'inventory' || tab === 'personnel' || tab === 'purse' || tab === 'ship'

/** What the information tabs show, gathered by src/main.ts. */
export interface BookInfo {
  vessel: Vessel
  timber: number
  /** Q662: the Supplies aboard, one entry per lot (units and the village they were bought at); each takes one hold slot per unit. */
  goods?: readonly { n: number; village: string }[]
  /** Q474 / Q608: the hold's size in units (src/sim/hold.ts): the Inventory tab's status line reads 'Seats: s of seats · Hold: used of cap'. */
  holdCap: number
  /** The rescued travellers aboard, in the order they came (`id` = their stranded-site id, Q636: what a working spot holds). */
  travellers: readonly { id?: number; name: string; village: string; /** Q657 S2: their skills (a Mate's cut and traits show on the Crew tab). */ skills?: SkillSet }[]
  /** Q636: the working spots after the captain's, in order: the traveller id working there, or -1 (empty). Shorter than the spots = the rest empty. */
  mates?: readonly number[]
  /** Q657: the player's skills (src/sim/skills.ts): the Captain row shows the points left or the crew's skills and opens the Skills screen. Absent in older tests: the row says 'you'. */
  skills?: SkillSet
  /** Q657 S2: the CREW's skills (the best of you and the working Mates): the Skills screen's breakdown values; a Mate's cut is haggled by its Trader. */
  crew?: SkillSet
  /** Q657: the Crew tab shows the Skills screen (a skill row adds a point, held; Back returns). */
  skillsOpen?: boolean
  /** Q666: the skill whose row is focused on the Skills screen: the status block explains it (where its level comes from, what it does). */
  skillFocus?: SkillId
  /** Q747 slice 5: a skill's own page is open on the Skills screen (its buttons: Add a point, held, and Back; src/main.ts adds More when the text runs to a second page). */
  skillPage?: SkillId
  /** Q666: touch shows one status line: the points left and the focused skill's short line. */
  touch?: boolean
  /** Q657 S3: the hired hands, each at its Mate spot (a spot holds a traveller OR a hire): name, skills, the cut they were hired for (%), their home village. */
  hired?: readonly { spot: number; name: string; skills: SkillSet; cut: number; village: string; /** Q660: a character's title, level and jobs (done / the jobs for the next level, none at the top). */ character?: { title: string; level: number; done: number; next?: number } }[]
  /** Q747: where each of the crew's skills comes from (src/sim/skillView.ts crewBreakdown): the Skills screen's rows and status line. Absent in older tests: just you. */
  breakdown?: Record<SkillId, SkillBreakdown>
  /** Q747 slice 2: the working people and the ship's sources behind the breakdown: the Mate picker says what each traveller would add (src/sim/skillView.ts crewDelta). */
  crewOf?: { people: readonly CrewPerson[]; sources: readonly SkillSource[] }
  /** Q747: the ship the effect lines' numbers are about. */
  effectsCtx?: EffectsCtx
  /** Q636: the Crew tab is choosing who works at spot k (its picker shows instead of the list; Q657 S3: at a hired spot it is the 'Let them go' screen). */
  crewPick?: number
  /** The sail logo: icon and colour ids (src/sim/logos.ts). */
  logo: { icon: string; colour: string }
  /** The vessel's top speed (m/s). */
  topSpeed: number
  /** Q395: the travellers scattered by a lost fight or stepped off and not aboard: stranded (no village), waiting at `village`, or (Q550) riding a trade ship to `riding`. */
  apart?: readonly { name: string; village?: string; /** Q550: riding a trade ship bound for this village (their own way home). */ riding?: string }[]
  /** Q405: the coins in the purse and the ledger of what came in, the newest last (src/sim/purse.ts; `village` = the village's name, if the entry has one). */
  coins?: number
  ledger?: readonly { kind: 'bounty' | 'timber' | 'loot' | 'salvage' | 'find' | 'photo' | 'harold' | 'race' | 'robbed' | 'repair' | 'goods' | 'ship' | 'trade' | 'wanted'; gross: number; kept: number; village?: string }[]
  /** The sand ship's hull points now and when whole (Q376 slice 2: hit in fights, repaired at a dock for coins). */
  hull?: { now: number; max: number }
}

/** Q608: the vessel's seats for people (the dinghy has none; the sailboat 4 ... the large ship 10: src/sim/vessel.ts). Lost travellers past them ride in the hold. */
export const travellerRoom = (vessel: Vessel): number => seatsOf(vessel)
/** Q636: the working spots after the captain's (the Mates' spots): the vessel's `work` less the captain's (the sailboat and the small ship 1, the sand ship 2, the large ship 3, the dinghy none). */
export const mateSpots = (vessel: Vessel): number => Math.max(0, vesselClass(vessel).work - 1)
/** Q636: the traveller at spot k, or -1 (empty; also past the list's end). */
export const mateAt = (mates: readonly number[] | undefined, k: number): number => mates?.[k] ?? -1
/** Q608 / Q636: the working spots taken: the captain's and every filled Mate's spot the vessel has. */
export const workTaken = (vessel: Vessel, mates?: readonly number[], hired?: readonly { spot: number }[]): number => 1 + Array.from({ length: mateSpots(vessel) }, (_, k) => mateAt(mates, k) >= 0 || !!hired?.some((h) => h.spot === k)).filter(Boolean).length
/** Q636: the travellers aboard who could take a spot: everyone aboard not already working (in the order they came). */
export const freeTravellers = <T extends { id?: number }>(travellers: readonly T[], mates: readonly number[] | undefined, vessel: Vessel): T[] => {
  const busy = new Set(Array.from({ length: mateSpots(vessel) }, (_, k) => mateAt(mates, k)).filter((id) => id >= 0))
  return travellers.filter((t) => t.id !== undefined && !busy.has(t.id))
}
/** Q636 (Pavel 2026-11-23: choose an empty spot = pick a traveller aboard, a filled one = free it): the spots with traveller `id` at spot k (-1 frees it); the id leaves any other spot it held. Trailing empties are trimmed. */
export function setMate(mates: readonly number[] | undefined, k: number, id: number): number[] {
  const out = [...(mates ?? [])].map((x) => (id >= 0 && x === id ? -1 : x))
  while (out.length <= k) out.push(-1)
  out[k] = id
  while (out.length && out[out.length - 1]! < 0) out.pop()
  return out
}
/** Q636 (Pavel: a traveller leaving frees their spot): the spots with only travellers still `aboard`, cut to the vessel's `spots` (a smaller vessel drops the spots it lacks); the SAME array back when nothing changed. */
export function pruneMates(mates: readonly number[], aboard: readonly number[], spots: number): readonly number[] {
  const on = new Set(aboard), out = mates.slice(0, spots).map((id) => (id >= 0 && on.has(id) ? id : -1))
  while (out.length && out[out.length - 1]! < 0) out.pop()
  return out.length === mates.length && out.every((x, i) => x === mates[i]) ? mates : out
}

/** Q657 S2: the first trait's name of a person's skills ('' if none). */
const firstTrait = (s: SkillSet | undefined): string => { const t = s ? traitsOf(s)[0] : undefined; return t ? TRAIT_NAMES[t.id] : '' }
/** Q657 S2: a filled Mate row's note: who, their first trait, and the cut they take of every income (the hire formula, haggled by the crew's best Trader). Plain name when their skills are not known. */
const mateNote = (name: string, s: SkillSet | undefined, crew: SkillSet | undefined): string => {
  if (!s) return name
  const cut = haggledCut(cutOf(s), crew?.trader ?? s.trader), trait = firstTrait(s)
  return skillsText(trait ? 'mateNote' : 'mateNoTrait', { name, trait, cut })
}
/** Q657 / Q747: the Captain row's note: the points still to spend, else the crew's skills on one line ('P4 F2 T3 E1'; the traits are on the Skills screen's Traits row). */
const captainNote = (s: SkillSet, crew: SkillSet = s): string => { const n = pointsLeft(s); return n > 0 ? skillsText(n === 1 ? 'pointLeft' : 'pointsLeft', { n }) : compactSkills(crew) }
/** Q747: the breakdown the Skills screen reads: the one main.ts gathered, else just you (older callers). */
const breakdownOf = (b: BookInfo): Record<SkillId, SkillBreakdown> => b.breakdown ?? crewBreakdown([{ who: 'you', name: breakdownText('you'), skills: b.skills ?? { pilot: 1, fighter: 1, trader: 1, engineer: 1 } }])
const personName = (p: { who: string; name: string }): string => (p.who === 'you' ? breakdownText('you') : p.name)
/** Q747: a bonus as the row and the breakdown line say it ('+1 Compass'; the part that counts when only part does). */
const bonusText = (x: SkillBreakdown['bonuses'][number]): string => breakdownText(x.used === 0 && x.delta > 0 ? 'capped' : x.used !== x.delta ? 'part' : 'bonus', { n: signed(x.delta), used: signed(x.used), name: x.source })
/** Q747: who a skill's level comes from, short: the best person (the first when it is a tie, you first), then the bonuses that change the level ('Ada, +1 Compass'). */
function whoOf(d: SkillBreakdown): string {
  const first = d.bestBy[0], names = first ? [personName(first)] : []
  for (const x of d.bonuses) if (x.used !== 0) names.push(breakdownText('bonus', { n: signed(x.used), name: x.source }))
  return names.join(', ')
}
/** Q747: a skill row's note on a phone, at most 26 characters: the level, the best person (cut to fit; the bonuses are on the status line) and, when your own level is not the crew's, yours ('4 · Jason · you 1'). */
function touchNote(d: SkillBreakdown, own: number): string {
  const first = d.bestBy[0], who = first ? personName(first) : '', mine = first?.who !== 'you' && own !== d.value
  const fixed = breakdownText(mine ? 'rowTouchOwn' : 'rowTouch', { v: d.value, who: '', own })
  return breakdownText(mine ? 'rowTouchOwn' : 'rowTouch', { v: d.value, who: clip(who, 26 - fixed.length), own })
}
/** Q747: the breakdown on one line: every working person's level (the one that counts marked when there are several), then every bonus ('You 2 · Ada 4 (best) · +1 Compass'; one that does not count, or only partly, says so). */
function breakdownLine(d: SkillBreakdown): string {
  const many = d.people.length > 1, parts = d.people.map((x) => breakdownText('person', { name: personName(x.p), v: x.level }) + (many && x.counts ? breakdownText('counts') : ''))
  for (const x of d.bonuses) parts.push(bonusText(x))
  return parts.join(' · ')
}
/** Q747 slice 2: ' · +Trader 3' for each skill a traveller would raise the crew to when they take a spot (a phone: '+T3 +P2', with no village or trait); '' when they would raise nothing or their skills are not known. */
const raiseNote = (b: BookInfo, s: SkillSet | undefined): string => {
  if (!s || !b.crewOf) return ''
  return crewDelta(b.crewOf.people, b.crewOf.sources, s).map((x) => (b.touch ? ' ' : ' · ') + (b.touch ? skillsText('mateRaiseTouch', { short: SKILL_SHORT[x.skill], to: x.to }) : skillsText('mateRaise', { skill: SKILL_NAMES[x.skill], to: x.to }))).join('')
}
/** Q747 slice 4: the Pilot's share of the top speed in % (the crew's level; 0 at level 1), from the same effect line the Skills screen shows. */
const pilotPct = (b: BookInfo): number => (b.crew && b.crew.pilot > TUNING.skills.min ? skillEffects('pilot', b.crew.pilot, b.effectsCtx ?? { vessel: b.vessel }).find((e) => e.id === 'pilotSpeed')?.v.pct ?? 0 : 0)
/** Q747 slice 4: the hold room the crew's Engineer adds (0 below its level). */
const engineerRoom = (b: BookInfo): number => (b.crew ? holdCap(b.vessel, engineerCargo(b.crew)) - holdCap(b.vessel) : 0) // (the dinghy's hold is 0 and the Engineer adds nothing to it: the same rule as the cap itself)
/** Q657 S3: the Crew tab's held row that sends a hired hand home. */
export const BOOK_LETGO_ROW = /^letgo:\d+$/
/** Q657 / Q747 slice 5: the Skills screen's skill rows: PRESSED, they open that skill's page. */
export const BOOK_SKILL_ROW = /^skill:(pilot|fighter|trader|engineer)$/
/** Q747 slice 5: a skill page's button that adds a point to the skill: HELD, like every costly choice (the same spend function as ever, `addPoint`). */
export const BOOK_SKILL_ADD_ROW = 'skilladd'
/** Q747 slice 5: a point can be added to `k` now: one is left to spend and your own level is below the top. */
export const canAddPoint = (s: SkillSet, k: SkillId): boolean => pointsLeft(s) > 0 && s[k] < TUNING.skills.max
/** Q747 slice 5: the crew's level in `d` if YOUR level went one up (the same rule as crewSkills: the best working person plus every bonus, kept within min..max). */
export function crewAfterPoint(d: SkillBreakdown, own: number): number {
  const best = Math.max(...d.people.map((x) => (x.p.who === 'you' ? own + 1 : x.level))), sum = d.bonuses.reduce((a, x) => a + x.delta, 0)
  return Math.max(TUNING.skills.min, Math.min(TUNING.skills.max, best + sum))
}
/** Q747 slice 5: a skill's page as paragraphs (the screen wraps them): the rule; who works with their levels; the bonuses; what the crew's level does now; and, while a point can be spent, what the next level would do, or why it would not raise the crew. */
export function skillPageLines(k: SkillId, b: BookInfo): string[] {
  const d = breakdownOf(b)[k], own = b.skills?.[k] ?? TUNING.skills.min, ctx = b.effectsCtx ?? { vessel: b.vessel }, name = SKILL_NAMES[k]
  const many = d.people.length > 1
  const out = [breakdownText('rule', { skill: name, max: TUNING.skills.max }), breakdownText('pageCrew', { list: d.people.map((x) => breakdownText('person', { name: personName(x.p), v: x.level }) + (many && x.counts ? breakdownText('counts') : '')).join(' · ') })]
  if (d.bonuses.length) out.push(breakdownText('pageBonuses', { list: d.bonuses.map(bonusText).join(' · ') }))
  out.push(breakdownText('pageNow', { v: d.value }), ...skillEffects(k, d.value, ctx).map(skillEffectText))
  if (b.skills && canAddPoint(b.skills, k)) {
    const after = crewAfterPoint(d, own)
    if (after > d.value) out.push(breakdownText('pageNext', { v: after }), ...skillEffects(k, after, ctx).map(skillEffectText))
    else if (d.value >= TUNING.skills.max) out.push(breakdownText('warnTop', { skill: name, own: own + 1 })) // (the level is at the top whoever gives it: the bonuses may be what reaches it)
    else { const other = d.people.filter((x) => x.p.who !== 'you' && x.level >= own + 1).sort((a, c) => c.level - a.level)[0]; out.push(other ? breakdownText('warnBest', { skill: name, own: own + 1, name: other.p.name, v: other.level }) : breakdownText('warnTop', { skill: name, own: own + 1 })) }
  }
  return out
}
/** Q747 slice 5: a skill page's buttons: Add a point (HELD; only while a point can be spent) and Back (src/main.ts puts More first when the text has a second page). */
export function skillPageRows(k: SkillId, b: BookInfo): MenuRow[] {
  return [...(b.skills && canAddPoint(b.skills, k) ? [info(BOOK_SKILL_ADD_ROW, skillsText(b.touch ? 'addTouch' : 'add'), undefined, true)] : []), { id: 'back', label: skillsText('back'), enabled: true }]
}
/** Q667 (Pavel 2026-11-24): the Skills screen's respec row: HELD, takes every point back to spend again. Labelled buggy (sparks fly off it, src/ui/villageMenu.ts `spark`): a joke for now, to be "fixed eventually". */
export const BOOK_RESPEC_ROW = 'respec'
const info = (id: string, label: string, note?: string, enabled = false): MenuRow => ({ id, label, enabled, ...(note ? { note } : {}) })
/** Q718: a line of a scrolled list (the Purse's ledger): selectable (the focus moves over it and the list follows), choosing it does nothing, as a Log entry. */
const line = (id: string, label: string, note?: string): MenuRow => info(id, label, note, true)

/** The rows of an information tab (display-only, greyed except the Inventory's lots, the Crew tab's spots and (Q718) the Purse's lines, selectable so the list scrolls; no Close row, Q696: the book closes by its own controls). `max` = the most rows the screen has room for (the Crew and Purse tabs ignore it: they scroll, Q636 / Q718). */
export function bookInfoRows(tab: 'inventory' | 'personnel' | 'purse' | 'ship', b: BookInfo, max = 6): MenuRow[] {
  if (tab === 'inventory') {
    return [
      // Q474: timber can be tossed (a choosable row while there is any; Q591 slice 7, Pavel's answer 2: HELD, like every costly in-world choice, `holdRows`).
      // Q635 (Pavel 2026-11-22: "remove 'coins' and 'travellers' entries, no reason to have these"): the status line counts the seats and the hold, the Crew tab names the travellers, the Purse the coins.
      info('timber', bookText('timber', { n: b.timber }), b.timber > 0 ? bookText('eachToss', { size: holdSize('timber') }) : bookText('each', { size: holdSize('timber') }), b.timber > 0),
      ...(b.goods ?? []).map((g, i) => ({ g, i })).filter(({ g }) => g.n > 0).map(({ g, i }) => info(`goods:${i}`, tradeText('inventory', { n: g.n }), tradeText('inventoryToss', { village: g.village }), true)), // (Q662: one row per lot, `i` = its place in the cargo: HELD, one hold tosses the whole lot, slice 3)
    ]
  }
  if (tab === 'personnel') {
    // Q636 (Pavel 2026-11-22: "list the working spots and allow them to be filled with travelers"): the captain (you), one Mate row per working spot (filled: the traveller, chosen = freed; empty: chosen = pick a traveller aboard,
    // choosable only while one is free), then the travellers aboard who are not working (those past the seats ride in the hold) and those apart. One scrolled list (src/main.ts), so `max` does not cut it.
    if (b.skills && b.skillsOpen && b.skillPage) return skillPageRows(b.skillPage, b) // Q747 slice 5: a skill's page: Add a point (held) and Back
    if (b.skills && b.skillsOpen) { // Q657: the Skills screen: one row per skill (PRESSED: opens that skill's page, where a point is added, held), the traits, Respec, Back
      const tr = traitsOf(b.skills).map((t) => TRAIT_NAMES[t.id]).join(', ')
      const bd = breakdownOf(b)
      return [...SKILL_IDS.map((k) => info(`skill:${k}`, SKILL_NAMES[k], b.touch ? touchNote(bd[k], b.skills![k]) : breakdownText('row', { v: bd[k].value, max: TUNING.skills.max, who: whoOf(bd[k]) }), true)),
        info('traits', skillsText('traits'), tr || skillsText('traitsNone')),
        info(BOOK_RESPEC_ROW, skillsText(b.touch ? 'respecTouch' : 'respec'), b.touch ? skillsText('respecTouchNote', { note: skillsText(pointsSpent(b.skills) > 0 ? 'respecNote' : 'respecNone') }) : skillsText(pointsSpent(b.skills) > 0 ? 'respecNote' : 'respecNone'), pointsSpent(b.skills) > 0) /* (a phone: the short label, Pavel 2026-11-24) */, { id: 'back', label: skillsText('back'), enabled: true }]
    }
    const hireAt = (k: number): NonNullable<BookInfo['hired']>[number] | undefined => b.hired?.find((h) => h.spot === k)
    if (b.crewPick !== undefined && hireAt(b.crewPick)) { // Q657 S3: a hired spot chosen: 'Let them go' (HELD: they go home) and Back
      const h = hireAt(b.crewPick)!
      return [info(`letgo:${b.crewPick}`, skillsText('letGo'), skillsText('letGoNote', { name: h.name, village: h.village }), true), { id: 'back', label: skillsText('back'), enabled: true }]
    }
    if (b.crewPick !== undefined) { // the picker: who works at this spot
      const seats = seatsOf(b.vessel), order = new Map(b.travellers.map((t, i) => [t.id, i]))
      return [...freeTravellers(b.travellers, b.mates, b.vessel).map((t) => {
        const raise = raiseNote(b, t.skills), from = bookText((order.get(t.id) ?? 0) >= seats ? 'fromInHold' : 'from', { village: t.village }) + (firstTrait(t.skills) ? ` · ${firstTrait(t.skills)}` : '')
        return info(`pick:${t.id}`, t.name, b.touch && raise ? raise.trimStart() : from + raise, true) // (a phone's note is at most 26 characters: with a raise to show, it is the raise alone, '+P3 +F4')
      }), { id: 'back', label: bookText('pickBack'), enabled: true }] // (no `back: true`: chooseCrew handles it as a row, as the Almanac entry's Back)
    }
    const seats = seatsOf(b.vessel), nameOf = new Map(b.travellers.map((t) => [t.id, mateNote(t.name, t.skills, b.crew)])), canFill = freeTravellers(b.travellers, b.mates, b.vessel).length > 0 && Array.from({ length: mateSpots(b.vessel) }, (_, k) => k).some((k) => mateAt(b.mates, k) < 0 && !hireAt(k))
    const spots = Array.from({ length: mateSpots(b.vessel) }, (_, k) => { const id = mateAt(b.mates, k), h = hireAt(k), name = id >= 0 ? nameOf.get(id) : h ? (h.character ? characterText(`${h.character.next !== undefined ? 'crewNote' : 'crewNoteMax'}${b.touch ? 'Touch' : ''}` as 'crewNote', { name: h.name, title: h.character.title, lv: h.character.level, done: h.character.done, next: h.character.next, cut: h.cut }) : skillsText('hiredNote', { name: h.name, cut: h.cut })) : undefined; return info(`spot:${k}`, MATE_ROLE, name ?? bookText('spotEmpty'), name !== undefined || canFill) })
    const working = new Set(Array.from({ length: mateSpots(b.vessel) }, (_, k) => mateAt(b.mates, k)))
    const folk = b.travellers.flatMap((t, i) => (t.id !== undefined && working.has(t.id) ? [] : [info(`traveller:${i}`, t.name, bookText(i >= seats ? 'fromInHold' : 'from', { village: t.village }))]))
    const apart = (b.apart ?? []).map((t, i) => info(`apart:${i}`, t.name, t.riding ? bookText('riding', { village: t.riding }) : t.village ? bookText('waitingAt', { village: t.village }) : bookText('missing')))
    return [info('crew:0', b.vessel === 'dinghy' ? DINGHY_ROLE : CAPTAIN_ROLE, b.skills ? captainNote(b.skills, b.crew) : bookText('you'), !!b.skills), ...spots, ...folk, ...apart]
  }
  if (tab === 'purse') { // Q405: what came in (newest first). Q718 (Pavel 2026-11-25: "make it be similar to the log list, where it can be an infinite scrollable list"): every line the ledger keeps (TUNING.money.ledger), selectable so the list scrolls (src/main.ts), no 'and n more'
    const lines = [...(b.ledger ?? [])].reverse().map((e, i) => line(`ledger:${i}`, moneyText(e.kind, { village: e.village }), e.kind === 'robbed' || e.kind === 'repair' || e.kind === 'goods' || e.kind === 'ship' ? moneyText('ledgerNote', { kept: e.kept }) : e.kept === e.gross ? moneyText('ledgerNote', { kept: e.kept }) : moneyText('ledgerShared', { kept: e.kept, gross: e.gross })))
    return lines.length ? lines : [info('empty', moneyText('purseEmpty'))] // (Q684, Pavel 2026-11-24: no 'Coins' row: the status line above says 'Your purse: N')
  }
  // Q608: Seats and Hold share one Room row. Short of room (a phone holds 2 rows), rows go in this order: the logo (the header's disc shows it), the vessel (the header's status line names it), the top speed, the working spots; Room and the Hull stay. Only if even they do not fit, the last give way to 'and n more', so the list always fits.
  let rows = [
    info('vessel', bookText('vessel'), bookText(b.vessel === 'ship' ? 'vesselShip' : b.vessel === 'shipSmall' ? 'vesselShipSmall' : b.vessel === 'shipLarge' ? 'vesselShipLarge' : b.vessel === 'sailboat' ? 'vesselSailboat' : 'vesselDinghy')),
    info('logo', bookText('logo'), bookText('logoNote', { emblem: ICON_NAMES[b.logo.icon] ?? b.logo.icon, colour: COLOUR_NAMES[b.logo.colour] ?? b.logo.colour })),
    info('speed', bookText('speed'), pilotPct(b) > 0 ? bookText('speedNoteSkill', { speed: Math.round(b.topSpeed), pct: pilotPct(b) }) : bookText('speedNote', { speed: Math.round(b.topSpeed) })), // (Q747 slice 4: the Pilot's share, only above level 1)
    info('work', bookText('work'), bookText('workNote', { n: workTaken(b.vessel, b.mates, b.hired), cap: vesselClass(b.vessel).work })), // Q608 / Q636: the spots taken (the captain's and the Mates'), of all of them
    info('room', bookText('room'), bookText(`${travellerRoom(b.vessel) ? 'roomNote' : 'roomNoSeats'}${engineerRoom(b) > 0 ? (b.touch ? 'SkillTouch' : 'Skill') : ''}` as 'roomNote', { n: travellerRoom(b.vessel), cap: b.holdCap, x: engineerRoom(b) })), // (Q747 slice 4: the Engineer's extra hold room is named)
    ...(hasHull(b.vessel) && b.hull ? [info('hull', bookText('hull'), battleText('hullNote', { n: b.hull.now, max: b.hull.max }))] : []),
  ]
  for (const id of ['logo', 'vessel', 'speed', 'work']) if (rows.length > max) rows = rows.filter((r) => r.id !== id)
  if (rows.length > max) { const keep = Math.max(1, max - 1); rows = [...rows.slice(0, keep), info('more', bookText('andMoreRows', { n: rows.length - keep }))] }
  return rows
}

/** The status lines over an information tab's rows (touch shows the first). */
export function bookInfoStatus(tab: 'inventory' | 'personnel' | 'purse' | 'ship', b: BookInfo): string[] {
  if (tab === 'inventory') { const c = { travellers: b.travellers.length, timber: b.timber, goods: (b.goods ?? []).reduce((a, g) => a + g.n, 0) }, used = holdUsed(c, b.vessel), seats = seatsOf(b.vessel); return [bookText(used > b.holdCap ? 'inventoryOver' : 'inventoryStatus', { s: Math.min(seats, c.travellers), seats, n: used, cap: b.holdCap })] } // (an overfull hold, e.g. a sand-ship save moved to the sailboat: nothing new fits until something goes)
  if (tab === 'purse') return [moneyText('purseStatus', { n: b.coins ?? 0 })]
  if (tab === 'personnel' && b.skills && b.skillsOpen) { // (Q657; Q666 / Q747: a focused skill is explained under the points line: where its level comes from, then what it does at that level; touch has one line)
    const n = pointsLeft(b.skills), k = b.skillFocus
    if (b.skillPage) { const v = breakdownOf(b)[b.skillPage].value; return [breakdownText(n > 0 ? 'pageStatusLeft' : 'pageStatus', { skill: SKILL_NAMES[b.skillPage], v, max: TUNING.skills.max, n })] } // (Q747 slice 5: the page's own status line)
    if (!k) return [n > 0 ? skillsText('statusLeft', { n }) : skillsText('statusDone')]
    const d = breakdownOf(b)[k], fx = skillEffects(k, d.value, b.effectsCtx ?? { vessel: b.vessel }).map(skillEffectText)
    if (b.touch) { const line = breakdownText('touchLine', { skill: SKILL_NAMES[k], v: d.value, effect: fx[0] ?? '' }); return [n > 0 ? breakdownText('touchLeft', { n, line }) : line] }
    return [n > 0 ? skillsText('statusLeft', { n }) : breakdownText('rule', { skill: SKILL_NAMES[k], max: TUNING.skills.max }), breakdownLine(d), ...fx]
  }
  if (tab === 'personnel' && b.crewPick !== undefined && b.hired?.some((h) => h.spot === b.crewPick)) return [skillsText('letGoStatus', { name: b.hired.find((h) => h.spot === b.crewPick)!.name })] // (Q657 S3)
  if (tab === 'personnel') return [b.crewPick !== undefined ? bookText('pickStatus') : bookText('crewStatus', { n: workTaken(b.vessel, b.mates, b.hired), cap: vesselClass(b.vessel).work })] // (Q636: "remove 'who is aboard' text": the spots taken of all; the picker asks who works there)
  return [bookText(b.vessel === 'ship' ? 'shipStatusShip' : b.vessel === 'shipSmall' ? 'shipStatusShipSmall' : b.vessel === 'shipLarge' ? 'shipStatusShipLarge' : b.vessel === 'sailboat' ? 'shipStatusSailboat' : 'shipStatusDinghy')]
}

/** The tab strip's rectangles (canvas px) inside `strip` (src/sim/villageMenu.ts MenuLayout.tabs): `n` equal tabs side by side. */
export function bookTabRects(strip: Rect, n = BOOK_TABS.length): Rect[] {
  const w = strip.w / n
  return Array.from({ length: n }, (_, i) => ({ x: strip.x + i * w, y: strip.y, w, h: strip.h }))
}
/** The tab under (x, y), or -1. */
export function bookTabAt(strip: Rect | undefined, x: number, y: number, n = BOOK_TABS.length): number {
  if (!strip) return -1
  return bookTabRects(strip, n).findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
}

/** The selection after a switch of tabs: Quests and News start on their first enabled row (row 0 when none), the information tabs on their first choosable row (row 0 when none are), except the Inventory's timber row (Q474: choosable while there is timber to toss; held, `BOOK_HOLD_ROWS`). */
export const firstRowOf = (rows: readonly MenuRow[]): number => { const t = rows.findIndex((r) => r.enabled && BOOK_TRAVEL_ROW.test(r.id)); return t >= 0 ? t : Math.max(0, rows.findIndex((r) => r.enabled)) } // (Q716: the Villages tab starts on its first village you can travel to: every row there can be selected)
/** Q591 slice 7 (Pavel's answer 2: tossing lumber is a costly in-world choice, so it is HELD): the book's rows chosen by holding Cross (the ring fills); every other row is chosen as Cross goes down. */
export const BOOK_HOLD_ROWS: ReadonlySet<string> = new Set(['timber'])
/** Q662 slice 3: an Inventory row for a lot of Supplies (`goods:<place in the cargo>`): HELD too, tossing the whole lot. */
export const BOOK_GOODS_ROW = /^goods:\d+$/
/** An Inventory row chosen by holding Cross: the lumber row or a lot of Supplies. */
export const isBookHoldRow = (id: string): boolean => BOOK_HOLD_ROWS.has(id) || BOOK_GOODS_ROW.test(id)

/** The Villages tab's rows (Q655, Pavel 2026-11-23: fast travel "from the logbook"): every found village in the order found (`travelRows`, src/sim/fastTravel.ts), (Q696: no Close row). A village you can travel to is a HOLD row (BOOK_TRAVEL_ROW; the note says so);
 *  one you cannot (you are here, no dock yet, a fight, a scene) says why and is a PRESS row (`place:<vi>`) that puts the waypoint on it (Q716, Pavel 2026-11-25: "a way to put a waypoint on the village, instead of only fast traveling there"; Square / X / Delete does it on any village row, a short tap on touch). */
export const BOOK_TRAVEL_ROW = /^village:\d+$/
/** Q716: any village row of the Villages tab (travel or not): `villageOfRow` gives its village. */
export const BOOK_VILLAGE_ROW = /^(village|place):\d+$/
export const villageOfRow = (id: string): number | undefined => (BOOK_VILLAGE_ROW.test(id) ? Number(id.slice(id.indexOf(':') + 1)) : undefined)
export function villagesRows(rows: readonly TravelRow[], name: (vi: number) => string): MenuRow[] {
  const list = rows.map((r) => (r.why ? info(`place:${r.vi}`, name(r.vi), TRAVEL_TEXT[r.why], true) : info(`village:${r.vi}`, name(r.vi), TRAVEL_TEXT.hold, true)))
  return list.length ? list : [info('empty', TRAVEL_TEXT.empty)]
}

/** Q239: a row of the Races tab (`course:<village>`): choosing it puts the waypoint on that course's start gate. */
export const BOOK_RACE_ROW = /^course:\d+$/
export const raceCourseOfRow = (id: string): number | undefined => (BOOK_RACE_ROW.test(id) ? Number(id.slice(7)) : undefined)
/** The Races tab's rows: one per raced course, its name with the best medal as the label, the best time per vessel as the note ('no medal yet' when every finish was slower than Bronze); a press row. */
export function racesRows(rows: readonly { vi: number; course: string; medal: number; bests: string }[]): MenuRow[] {
  const list = rows.map((r) => info(`course:${r.vi}`, r.course, r.medal > 0 ? raceText('tabRowNote', { medal: r.medal, bests: r.bests }) : `${raceText('tabRowNoBest')} · ${r.bests}`, true))
  return list.length ? list : [info('empty', raceText('tabEmpty'))]
}
