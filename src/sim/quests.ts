// The Quests menu (Q346, Pavel 2026-11-16): the player's current quests as menu rows. Pure: no engine, no DOM; src/main.ts gathers `QuestWorld`,
// src/ui/villageMenu.ts drawHubMenu draws the rows (the same panel as the village and train menus).
//
// Two kinds of quest today:
//   timber (Q343): a village the player shouted to waits for timber. With timber aboard the row says "Bring timber to <village>" (target: that village);
//                  without, "Cut timber for <village>" (Q473), target = the nearest explored forest edge or dropped lumber log (`timberSpots`).
//   rescue (Q274/Q280): every FOUND village that lost people and does not have all of them home. With some of them aboard: "Bring <n> home to <village>"
//                  (target: the village); otherwise "Find <village>'s lost", target = the nearest camp of theirs the player has SEEN (explored, not yet aboard).
// Choosing a row with a target sets the map waypoint there (Pavel: "Set a waypoint there"); choosing it again while the waypoint is on it removes it
// (src/sim/waypoint.ts setWaypoint: within WAYPOINT_REMOVE_R). Q353: a quest's waypoint carries its step key (questKey) and the game clears it once the step is done (questStepOpen);
// after Cut timber it moves on to the village that asked (questNextStep); the 'waypoint set' note follows that key. Rows without a target are disabled with a note saying why. The last row is
// Close (the event log is the ship's book's News tab since Q384: src/sim/eventLog.ts eventRows).
// At most QUEST_ROWS_MAX quest rows are listed (timber first, in the order asked, then rescue by distance from the ship); the status says how many more.
import { characterText } from '../content/characters.ts'
import { questText } from '../content/quests.ts'
import type { MenuRow, Rect } from './uiKit.ts'
import { villageMenuLayout } from './villageMenu.ts'
import { WAYPOINT_REMOVE_R, type Waypoint } from './waypoint.ts'

export interface QuestVillage { name: string; x: number; z: number; found: boolean; /** Built docks now. */ docks: number }
export interface QuestWorld {
  villages: readonly QuestVillage[]
  /** dockProgress.tasks: villages waiting for timber, in the order asked. */
  tasks: readonly number[]
  timber: number
  timberCap: number
  /** Q473: where timber can be cut or picked up: the nearest point of each forest's edge and every dropped lumber log. Empty / absent: nowhere known (the timberCut quest is greyed). */
  timberSpots?: readonly { x: number; z: number }[]
  /** Per village index: its lost people, how many are home, how many are aboard now (undefined = it lost nobody). */
  rescue: readonly ({ lost: number; home: number; aboard: number } | undefined)[]
  /** Camps the player has seen whose traveller is not aboard or home yet, with their home village. */
  camps: readonly { x: number; z: number; home: number }[]
  /** Q395, travellers a lost fight scattered or who stepped off: those waiting at a village (`key` = 't12' for traveller 12) to be picked up by docking there. (Q608: the fixed crew, who could be missing in the desert too, were removed.) */
  scattered?: { waiting: readonly { key: string; name: string; vi: number }[] }
  /** Q660: the characters' own quests (src/sim/characters.ts: Harold's 'Photograph Chubs' and 'Show Harold the photo', Q660 S2; Q239: the accepted race requests, src/sim/raceRequests.ts raceQuestRows; Q342: the Mayors' photo requests, src/sim/photoRequests.ts photoQuestRows), after the crew pick-ups and before the rescues. */
  extra?: readonly QuestRow[]
  ship: { x: number; z: number }
  waypoint: Waypoint | null
}

export type QuestKind = 'timberBring' | 'timberCut' | 'rescueBring' | 'rescueFind' | 'crewPick' | 'harold' | 'race' | 'photoReq' | 'builder' | 'operator' | 'wanted'
export interface QuestRow extends MenuRow {
  /** Where choosing the row puts the waypoint (undefined: disabled). */
  target?: Waypoint
  /** The village the quest is about (the toast names it). */
  village?: string
  /** Q660: what a character's quest is about ('Chubs', a village's name): the toast names it. */
  what?: string
  kind?: QuestKind | 'none'
}

/** Q660 S2: Harold's quest rows by his stage (src/sim/characters.ts HaroldStage): 1 = 'Photograph Chubs for Harold' (waypoint: the cats' home `cats`, else his village), 2 = 'Show Harold the photo' (waypoint: his village `village`);
 *  Q715: 4 and 5 = 'Photograph Edith for Harold' (waypoint: her place `edith`; at 5, her head seen, the note is the clue), 6 = 'Show Harold the photo of Edith' (his village); none at 0, 3 and 7. `button` = what opens the spyglass on this device. */
export function haroldRows(stage: number, village: { name: string; x: number; z: number }, cats: { x: number; z: number } | undefined, button: string, edith?: { x: number; z: number }): QuestRow[] {
  if (stage === 1) return [{ id: 'harold:chubs', kind: 'harold', label: characterText('questChubs'), note: characterText('questChubsNote', { button }), enabled: true, target: { x: cats?.x ?? village.x, z: cats?.z ?? village.z }, village: village.name, what: characterText('subjChubs') }]
  if (stage === 2) return [{ id: 'harold:show', kind: 'harold', label: characterText('questShow'), note: characterText('questShowNote'), enabled: true, target: { x: village.x, z: village.z }, village: village.name, what: village.name }]
  if ((stage === 4 || stage === 5) && edith) return [{ id: 'harold:edith', kind: 'harold', label: characterText('questEdith'), note: characterText(stage === 5 ? 'questEdithNote2' : 'questEdithNote'), enabled: true, target: { x: edith.x, z: edith.z }, village: village.name, what: characterText('subjEdith') }]
  if (stage === 6) return [{ id: 'harold:showEdith', kind: 'harold', label: characterText('questShowEdith'), note: characterText('questShowNote'), enabled: true, target: { x: village.x, z: village.z }, village: village.name, what: village.name }]
  return []
}

/** Q769: the builder's quest rows by his stage (src/sim/characters.ts BuilderStage). 0 (only once the fallen lighthouse's map cell is explored, `explored`): 'Find a builder for the lighthouse' (waypoint: his village);
 *  1 (home again after a lost fight): 'Pick up <name> in <village>' (his village); 2 (aboard): 'Take <name> to the fallen lighthouse' (waypoint: where its pieces lie, `site`). None at 3 (rebuilt). The caller passes nothing when the job is closed (`repairJobOpen`) or no fallen lighthouse exists.
 *  Slice 3 (`lumber`: the loads needed; `pile`: the loads at the site now, the loads `aboard`, and the nearest `forest` / lumber spot known, if any): while the pile is short a row 'Bring lumber to the fallen lighthouse' ('n of 6 there, m aboard'; the waypoint is the site when lumber is aboard, else the forest if one is known, else the site)
 *  stands at stages 1 and 2; at stage 2 'Take <name> to the fallen lighthouse' comes only once the pile is full (stage 1 keeps 'Pick up <name>'). Without `pile` the rows are the slice 2 ones. */
export function builderRows(stage: number, explored: boolean, village: { name: string; x: number; z: number }, name: string, site: { x: number; z: number } | undefined, lumber: number, pile?: { pile: number; aboard: number; forest?: { x: number; z: number } }): QuestRow[] {
  const what = characterText('subjLighthouseFallen')
  if (stage === 0 && explored) return [{ id: 'builder:find', kind: 'builder', label: characterText('questBuilderFind'), note: characterText('questBuilderFindNote'), enabled: true, target: { x: village.x, z: village.z }, village: village.name, what: village.name }]
  const out: QuestRow[] = []
  if (pile && site && (stage === 1 || stage === 2) && pile.pile < lumber) {
    const to = pile.aboard > 0 ? site : pile.forest ?? site
    out.push({ id: to === site ? 'builder:lumber' : 'builder:cut', kind: 'builder', // (review 2026-11-29: two ids, so the waypoint moves on from the forest to the site once lumber is aboard: a row whose target moved under the same key would leave the marker at the forest)
      label: characterText('questBuilderLumber'), note: characterText('questBuilderLumberNote', { done: pile.pile, n: lumber, next: pile.aboard }), enabled: true, target: { x: to.x, z: to.z }, village: what, what })
  }
  if (stage === 1) out.push({ id: 'builder:fetch', kind: 'builder', label: characterText('questBuilderFetch', { name, what: village.name }), note: characterText('questBuilderFetchNote'), enabled: true, target: { x: village.x, z: village.z }, village: village.name, what: village.name })
  if (stage === 2 && site && (!pile || pile.pile >= lumber)) out.push({ id: 'builder:take', kind: 'builder', label: characterText('questBuilderTake', { name }), note: characterText(pile ? 'questBuilderTakeNote2' : 'questBuilderTakeNote', { n: lumber }), enabled: true, target: { x: site.x, z: site.z }, village: pile ? what : undefined, what })
  return out
}

/** Q770: the retired keeper's quest rows by his stage (src/sim/characters.ts OperatorStage). 0 (only once the Night Watch's map cell is explored, `explored`): 'Find the old lighthouse keeper' (waypoint: his village); 1 (home again after a lost fight): 'Pick up <name> in <village>' (his village);
 *  2 (aboard): 'Take <name> to the Night Watch' (waypoint: `site`, the work spot at the foot of the tower). None at 3 (lit). Like `builderRows`. */
export function operatorRows(stage: number, explored: boolean, village: { name: string; x: number; z: number }, name: string, site: { x: number; z: number } | undefined): QuestRow[] {
  const what = characterText('subjLighthouse')
  if (stage === 0 && explored) return [{ id: 'operator:find', kind: 'operator', label: characterText('questOperatorFind'), note: characterText('questOperatorFindNote'), enabled: true, target: { x: village.x, z: village.z }, village: village.name, what: village.name }]
  if (stage === 1) return [{ id: 'operator:fetch', kind: 'operator', label: characterText('questOperatorFetch', { name, what: village.name }), note: characterText('questOperatorFetchNote'), enabled: true, target: { x: village.x, z: village.z }, village: village.name, what: village.name }]
  if (stage === 2 && site) return [{ id: 'operator:take', kind: 'operator', label: characterText('questOperatorTake', { name }), note: characterText('questOperatorTakeNote'), enabled: true, target: { x: site.x, z: site.z }, what }]
  return []
}

/** The most quest rows the menu lists (desktop: 7 rows of 48 px fit a 720 px screen; touch makes two columns). */
export const QUEST_ROWS_MAX = 6

const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)

/** Every quest, uncapped and unsorted within its kind (timber in the order asked, rescue in village order). */
export function allQuests(q: QuestWorld): QuestRow[] {
  const out: QuestRow[] = []
  for (const vi of q.tasks) {
    const v = q.villages[vi]
    if (!v) continue
    if (q.timber > 0) { out.push({ id: `timber:${vi}`, kind: 'timberBring', label: questText('timberBring', { village: v.name }), enabled: true, target: { x: v.x, z: v.z }, village: v.name }); continue }
    const spot = [...(q.timberSpots ?? [])].sort((a, b) => dist(a, q.ship) - dist(b, q.ship))[0] // (Q473: timber is cut from trees: the nearest forest edge or lumber log)
    out.push(spot
      ? { id: `timber:${vi}`, kind: 'timberCut', label: questText('timberCut', { village: v.name }), note: questText('timberCutAt'), enabled: true, target: { x: spot.x, z: spot.z }, village: v.name }
      : { id: `timber:${vi}`, kind: 'timberCut', label: questText('timberCut', { village: v.name }), note: questText('timberNoForest'), enabled: false })
  }
  const sc = q.scattered
  for (const w of sc?.waiting ?? []) { // those waiting at a village: dock there
    const v = q.villages[w.vi]
    if (v) out.push({ id: `crew:pick:${w.key}`, kind: 'crewPick', label: questText('crewPick', { name: w.name, village: v.name }), note: questText('travellerPickNote'), enabled: true, target: { x: v.x, z: v.z }, village: v.name })
  }
  for (const r of q.extra ?? []) out.push(r) // (Q660: a character's job)
  q.villages.forEach((v, vi) => {
    const r = q.rescue[vi]
    if (!v.found || !r || r.lost <= 0 || r.home >= r.lost) return
    if (r.aboard > 0) {
      const row: QuestRow = { id: `rescue:${vi}`, kind: 'rescueBring', label: questText('rescueBring', { village: v.name, n: r.aboard }), enabled: true, target: { x: v.x, z: v.z }, village: v.name }
      if (v.docks <= 0) row.note = questText('rescueNoDock')
      out.push(row)
      return
    }
    const camp = q.camps.filter((c) => c.home === vi).sort((a, b) => dist(a, q.ship) - dist(b, q.ship))[0]
    const label = questText('rescueFind', { village: v.name }), count = questText('rescueCount', { home: r.home, lost: r.lost })
    out.push(camp ? { id: `rescue:${vi}`, kind: 'rescueFind', label, note: count, enabled: true, target: { x: camp.x, z: camp.z }, village: v.name } : { id: `rescue:${vi}`, kind: 'rescueFind', label, note: questText('rescueUnseen'), enabled: false })
  })
  return out
}

/** The menu: the quests (timber first, then rescue nearest first; at most QUEST_ROWS_MAX), the waypoint note on the row it points at, (no Close row, Q696). `more` = quests left out. */
export function questRows(q: QuestWorld, max = QUEST_ROWS_MAX): { rows: QuestRow[]; more: number } {
  const all = allQuests(q)
  const timber = all.filter((r) => r.kind === 'timberBring' || r.kind === 'timberCut')
  const rescue = all.filter((r) => r.kind === 'rescueBring' || r.kind === 'rescueFind')
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'rescueBring' ? -1 : 1) || (a.target ? 0 : 1) - (b.target ? 0 : 1) || (a.target && b.target ? dist(a.target, q.ship) - dist(b.target, q.ship) : 0))
  const crew = all.filter((r) => r.kind === 'crewPick'), harold = all.filter((r) => r.kind === 'harold' || r.kind === 'race' || r.kind === 'photoReq' || r.kind === 'builder' || r.kind === 'operator' || r.kind === 'wanted') // (Q239: a Mayor's race request is a character-style job too: after the crew pick-ups; Q342: so is a Mayor's photo request)
  const listed = [...timber, ...crew, ...harold, ...rescue].slice(0, Math.max(1, max))
  for (const r of listed) if (r.target && q.waypoint && (q.waypoint.quest ? q.waypoint.quest === questKey(r) : dist(r.target, q.waypoint) <= WAYPOINT_REMOVE_R)) r.note = r.note ? `${r.note}, ${questText('waypointOn')}` : questText('waypointOn')
  const rows: QuestRow[] = listed.length ? [...listed] : [{ id: 'none', kind: 'none', label: questText('none'), note: questText('noneNote'), enabled: false }]
  return { rows, more: Math.max(0, timber.length + crew.length + harold.length + rescue.length - listed.length) }
}

/** How many quests the menu lists on this screen: QUEST_ROWS_MAX, fewer on a small touch screen where the rows (+ `extra` rows) would not fit below the buttons (`safe` = touch.ts menuSafe). */
export function questCap(w: number, h: number, touch: boolean, scale = 1, safe?: Rect, extra = 1, tabs = true): number {
  const bottom = safe ? safe.y + safe.h : h
  for (let n = QUEST_ROWS_MAX; n > 1; n--) { const l = villageMenuLayout(w, h, n + extra, touch, scale, false, safe, tabs); if (l.y + l.h <= bottom + 0.5) return n }
  return 1
}

/** Q353: the key a quest-set waypoint remembers: the quest and its step (`timber:3|timberCut`). A new step of the same quest (the timber loaded, the traveller landed) is another key. */
export const questKey = (r: Pick<QuestRow, 'id' | 'kind'>): string => `${r.id}|${r.kind ?? ''}`
/** Q353: is the quest step `key` still open (some current quest has that key)? A waypoint set for a step that is done clears itself. */
export const questStepOpen = (q: QuestWorld, key: string): boolean => allQuests(q).some((r) => questKey(r) === key)
/** Q608: a saved waypoint's quest key from the removed fixed crew ('Find your crew', 'Pick up <crew member>' = 'crew:pick:c<n>'), and (Q660 S2) from the removed Photographer's jobs ('photo:photographer:<subject>'): the game drops such a waypoint silently on load (no 'quest done' toast). */
export const removedQuestKey = (key: string | undefined): boolean => !!key && (key.startsWith('crew:find') || key.startsWith('crew:pick:c') || key.startsWith('photo:'))

/** Q353 (Pavel, 2026-11-16: "after timber is loaded, the quest waypoint should move on to the village that needs it"): the step a done step's waypoint moves on to.
 *  The timber job does this: 'Cut timber for V' -> 'Bring timber to V' (the same quest id, now with timber aboard), and (Q660 S2) Harold's 'Photograph Chubs' -> 'Show Harold the photo' (Q715: 'Photograph Edith' -> 'Show Harold the photo of Edith'). Any other done step: undefined (the waypoint clears). */
export function questNextStep(q: QuestWorld, key: string): QuestRow | undefined {
  const [id = '', kind] = key.split('|')
  if (id.startsWith('race:win:') && kind === 'race') return allQuests(q).find((r) => r.id === `race:tell:${id.slice(9)}` && r.target) // (Q239: the medal is won: on to the village that pays)
  if (id.startsWith('pq:take:') && kind === 'photoReq') return allQuests(q).find((r) => r.id === `pq:show:${id.slice(8)}` && r.target) // (Q342: the photo is taken: on to the village that pays)
  if (id === 'harold:chubs' && kind === 'harold') return allQuests(q).find((r) => r.id === 'harold:show' && r.target) // (Q660 S2: the photo is taken: on to his village)
  if (id === 'harold:edith' && kind === 'harold') return allQuests(q).find((r) => r.id === 'harold:showEdith' && r.target) // (Q715: Edith is photographed: on to his village)
  if (id.startsWith('builder:') && kind === 'builder' && id !== 'builder:take') return allQuests(q).find((r) => r.id !== id && (r.id === 'builder:lumber' || r.id === 'builder:take' || r.id === 'builder:fetch') && r.target) // (Q769: the builder is asked or picked up: on to the lumber, or the fallen lighthouse; the pile is full: on to taking him there)
  if (id.startsWith('operator:') && kind === 'operator' && id !== 'operator:take') return allQuests(q).find((r) => r.id !== id && (r.id === 'operator:take' || r.id === 'operator:fetch') && r.target) // (Q770: the keeper is asked or picked up: on to taking him to the Night Watch)
  if (kind !== 'timberCut') return undefined
  return allQuests(q).find((r) => r.id === id && r.kind === 'timberBring' && r.target)
}

/** The status lines over the rows (desktop shows all, touch the first). */
export function questStatus(q: QuestWorld, more: number): string[] {
  const aboard = q.rescue.reduce((n, r) => n + (r?.aboard ?? 0), 0)
  const out = [questText('statusNone')]
  if (q.timber > 0 || q.tasks.length) out.push(questText(q.timber > 0 && q.timber >= q.timberCap ? 'statusTimberFull' : 'statusTimber', { n: q.timber }))
  if (aboard > 0) out.push(questText('statusAboard', { n: aboard }))
  if (more > 0) out.push(questText('more', { n: more }))
  return out
}

/** The row selected when the menu opens: the first enabled quest (row 0 when there is none). */
export const firstQuest = (rows: readonly QuestRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
