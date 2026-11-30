// The Mayors' photo requests (Q342; Pavel 2026-11-27: "any photo of the right subject counts", a LADDER like the race requests): every village's Mayor has a ladder of `TUNING.photoRequests.rungs` rungs, each asking for a photograph of one KIND of subject
// (the fallen lighthouse, a trade ship, a train, a herd, a house cat, big cats, sand fish, a pirate ship, the ghost ship; Q801: a houseboat village, a rock village, a treehouse or lookout in a forest), ONE rung open at a time, paid once each (Pavel 2026-11-27: "if a quest can't be completed yet, it should probably not appear": a rung whose subject cannot be photographed NOW is not offered until it can be: `Doable`). One rung of every ladder is a NIGHT shot (whenever the world has a night-capable kind). The flow is the race requests' (nothing completes by itself: Q546):
// ACCEPT at the Mayor (held), take the photo through the spyglass AFTER accepting (a photo taken before does not count; any photo of the right subject counts, nothing is judged), then SHOW it at the Mayor (held) to be paid and open the next rung.
// The ladder is a pure function of the world seed and the village (`ladderOf`: only kinds the world HAS, no repeats, cheapest first), so it never changes between loads. Requests are keyed by GIVER (src/sim/raceRequests.ts `mayorKey`: 'mayor:<vi>' now; any villager later).
// `PhotoBook` = the requests taken on (an open rung that nobody accepted is not stored). Pure: no engine, no DOM; src/sim/photoRequestSave.ts saves it, src/main.ts runs it.
import { photoHint, photoReqText, photoWhat, trophyText } from '../content/photoRequests.ts'
import { questKey, type QuestRow } from './quests.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import type { VillageRowId } from './villageMenu.ts'

export type PhotoKind = 'lh' | 'pet' | 'herd' | 'ship' | 'marina' | 'rock' | 'treehouse' | 'train' | 'bigcat' | 'sandfish' | 'pirate' | 'ghost'
/** The nine kinds of Q342 / Q785, in the order their ladders were built from: the OLD ladder of every Mayor (rungs 0..3) is made from these alone, exactly as before Q801, so a saved book still matches (a paid kind stays paid at its rung). */
const OLD_KINDS: readonly PhotoKind[] = ['lh', 'pet', 'herd', 'ship', 'train', 'bigcat', 'sandfish', 'pirate', 'ghost']
/** Q801: the kinds added later; they are APPENDED to a ladder as extra rungs from their own stream (`TUNING.photoRequests.newRungs` of them), never shuffled into the old ones. */
const NEW_KINDS: readonly PhotoKind[] = ['marina', 'rock', 'treehouse']
/** Every kind, the cheaper first (the pay table's order). */
export const KIND_ORDER: readonly PhotoKind[] = ['lh', 'pet', 'herd', 'ship', 'marina', 'rock', 'treehouse', 'train', 'bigcat', 'sandfish', 'pirate', 'ghost']
/** The kinds a NIGHT shot can be asked for (something that sails out at night with its lights: the ghost is night-only anyway and the rest sit in the dark). Q785 (Pavel 2026-11-29: "daytime photo of the ruins?"): the lighthouses are dark, so 'lh' is a DAY shot of the fallen one (src/main.ts credits only the broken lighthouse). */
export const NIGHT_OK: ReadonlySet<PhotoKind> = new Set<PhotoKind>(['ship', 'train', 'pirate'])

/** The request kind a photo SUBJECT counts for (src/sim/characters.ts SubjectKey): the prefix before ':' (any pirate size counts for 'pirate') or the literal key ('ghost', 'sandfish'); Chubs counts as a house cat (Q342 default). Villages, Edith and the roll's free photos count for no request. */
export function kindOfSubject(key: string): PhotoKind | undefined {
  if (key === 'chubs') return 'pet'
  const k = key.split(':')[0]
  return KIND_ORDER.find((x) => x === k)
}

/** The kinds whose subject has a place to go to (the fallen lighthouse, the big cats' and house cats' homes, a herd, a houseboat village, a rock village, a forest's treehouse or lookout): the Quests row's waypoint points there and accepting activates it. The roaming kinds (ships, trains, pirates, the ghost, sand fish) have none: accepting sets no waypoint (it would point at the village you are docked at) and the row only carries a hint. */
export const HOMED: ReadonlySet<PhotoKind> = new Set<PhotoKind>(['lh', 'pet', 'herd', 'bigcat', 'marina', 'rock', 'treehouse'])

export interface Rung { kind: PhotoKind; night: boolean; pay: number }
const ladders = new Map<string, readonly Rung[]>()
/** The ladder of the Mayor of village `vi` in world `seed` (Q801: the old rungs first, unchanged, then up to `newRungs` rungs of the new kinds): `kinds` (the kinds this world HAS: seed facts only) shuffled by the village's own stream, the first `rungs` of the old kinds (a night-capable kind is forced in when the shuffle picked none), one night-capable kind among them asked at night, ordered by pay (cheapest first). Fewer rungs when the world has fewer kinds; none when it has none. */
export function ladderOf(seed: number, vi: number, kinds: ReadonlySet<PhotoKind>): readonly Rung[] {
  const memo = `${seed}:${vi}:${KIND_ORDER.filter((k) => kinds.has(k)).join(',')}`, hit = ladders.get(memo)
  if (hit) return hit
  const rng = stream(seed, `photoReq:${vi}`), pool = OLD_KINDS.filter((k) => kinds.has(k)) // (Q801: the old pool and the old stream: the old rungs are exactly what they were)
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j]!, pool[i]!] }
  const chosen = pool.slice(0, TUNING.photoRequests.rungs), nightPick = rng()
  if (!chosen.some((k) => NIGHT_OK.has(k))) { const extra = pool.slice(chosen.length).find((k) => NIGHT_OK.has(k)); if (extra) chosen[chosen.length - 1] = extra } // (every ladder has its night rung whenever the world has a night-capable kind: the shuffle's last pick makes room)
  const nightKinds = chosen.filter((k) => NIGHT_OK.has(k)), night = nightKinds.length ? nightKinds[Math.floor(nightPick * nightKinds.length)] : undefined
  const pay = (k: PhotoKind, n: boolean): number => (TUNING.photoRequests.pay[k] ?? 0) + (n ? TUNING.photoRequests.nightBonus : 0)
  const out = chosen.map((kind) => ({ kind, night: kind === night, pay: pay(kind, kind === night) })).sort((a, b) => a.pay - b.pay || OLD_KINDS.indexOf(a.kind) - OLD_KINDS.indexOf(b.kind))
  const rng2 = stream(seed, `photoReq:new:${vi}`), extra = NEW_KINDS.filter((k) => kinds.has(k)) // (Q801: then `newRungs` of the new kinds, their own shuffle, cheapest first, day shots)
  for (let i = extra.length - 1; i > 0; i--) { const j = Math.floor(rng2() * (i + 1)); [extra[i], extra[j]] = [extra[j]!, extra[i]!] }
  out.push(...extra.slice(0, TUNING.photoRequests.newRungs).map((kind) => ({ kind, night: false, pay: pay(kind, false) })).sort((a, b) => a.pay - b.pay || NEW_KINDS.indexOf(a.kind) - NEW_KINDS.indexOf(b.kind)))
  ladders.set(memo, out)
  return out
}

/** 'accepted' = taken on, the photo not taken yet; 'taken' = the photo taken after accepting, not shown yet; 'paid' = shown and paid. An open rung that nobody accepted is not stored. */
export type PhotoState = 'accepted' | 'taken' | 'paid'
export interface PhotoRequest { giver: string; rung: number; kind: PhotoKind; night: boolean; state: PhotoState }
export interface PhotoBook { requests: PhotoRequest[] }
export const emptyPhotoBook = (): PhotoBook => ({ requests: [] })

const rowOf = (b: PhotoBook, giver: string, i: number): PhotoRequest | undefined => b.requests.find((r) => r.giver === giver && r.rung === i)
/** Q342 (Pavel 2026-11-27: "if a quest can't be completed yet, it should probably not appear"): can a photo of `kind` be taken in the world NOW? The caller (src/main.ts) knows; the ladder itself stays the seed-fixed list, only which rung is OFFERED depends on this. */
export type Doable = (kind: PhotoKind) => boolean
/** The rung in play for `giver`, with its state: a rung already ACCEPTED or TAKEN stays (the lowest such), whatever the world is doing now; else the lowest unpaid rung whose kind is DOABLE now ('open': a rung that cannot be photographed yet waits, and is offered once it can); undefined when every rung is paid or nothing is doable. A stored row whose kind or night no longer matches the ladder (a changed tuning) counts as not stored. */
export function currentPhotoRung(b: PhotoBook, giver: string, ladder: readonly Rung[], doable: Doable = () => true): { index: number; rung: Rung; state: 'open' | PhotoState } | undefined {
  let open: { index: number; rung: Rung; state: 'open' } | undefined
  for (let i = 0; i < ladder.length; i++) {
    const rung = ladder[i]!, r = rowOf(b, giver, i), ok = r && r.kind === rung.kind && r.night === rung.night ? r : undefined
    if (ok?.state === 'paid') continue
    if (ok) return { index: i, rung, state: ok.state }
    if (!open && doable(rung.kind)) open = { index: i, rung, state: 'open' }
  }
  return open
}

/** One giver of photo requests and its ladder (src/main.ts: every real village's Mayor, in village order). */
export interface PhotoGiver { giver: string; ladder: readonly Rung[] }
/** Q789 (Pavel 2026-11-29: "two different mayors just asked me for photos of big cats. let's make sure that different characters give out different quests"): what every giver offers or has in play, with NO kind twice.
 * First every request already in play (accepted or taken) keeps its kind; then, in `givers` order, each other giver offers its lowest unpaid rung that is doable and whose kind nobody has yet.
 * A giver whose remaining kinds are all in use offers nothing for now (its rung waits, like a rung that is not doable). Old saves with the same kind in play twice keep both. */
export function photoOffers(b: PhotoBook, givers: readonly PhotoGiver[], doable: Doable = () => true): Map<string, { index: number; rung: Rung; state: 'open' | PhotoState }> {
  const out = new Map<string, { index: number; rung: Rung; state: 'open' | PhotoState }>(), used = new Set<PhotoKind>()
  for (const g of givers) { const c = currentPhotoRung(b, g.giver, g.ladder, () => false); if (c) { out.set(g.giver, c); used.add(c.rung.kind) } } // (nothing doable: only a rung in play comes back)
  for (const g of givers) {
    if (out.has(g.giver)) continue
    const c = currentPhotoRung(b, g.giver, g.ladder, (k) => doable(k) && !used.has(k))
    if (c) { out.set(g.giver, c); used.add(c.rung.kind) }
  }
  return out
}
/** Q789: the `Doable` for `giver` that keeps out every kind the OTHER givers offer or have in play (`photoOffers`): with it, `currentPhotoRung` / `acceptPhotoRequest` / `photoInfoFor` pick the same rung `photoOffers` gives this giver. */
export function distinctDoable(b: PhotoBook, giver: string, givers: readonly PhotoGiver[], doable: Doable = () => true): Doable {
  const others = new Set<PhotoKind>()
  for (const [g, c] of photoOffers(b, givers, doable)) if (g !== giver) others.add(c.rung.kind)
  return (k) => doable(k) && !others.has(k)
}

/** Accepts the open rung (a new book; the same book when there is none or it is not open). */
export function acceptPhotoRequest(b: PhotoBook, giver: string, ladder: readonly Rung[], doable: Doable = () => true): PhotoBook {
  const c = currentPhotoRung(b, giver, ladder, doable)
  if (!c || c.state !== 'open') return b
  return { requests: [...b.requests.filter((r) => !(r.giver === giver && r.rung === c.index)), { giver, rung: c.index, kind: c.rung.kind, night: c.rung.night, state: 'accepted' }] }
}

/** Does the unpaid row `r` still match its rung of `ladder` (kind and night)? A stale row (e.g. from a retuned ladder) does not: it is never credited or listed. */
const isCurrent = (_b: PhotoBook, r: PhotoRequest, ladder: readonly Rung[]): boolean => { const rung = ladder[r.rung]; return !!rung && r.state !== 'paid' && rung.kind === r.kind && rung.night === r.night } // (an accepted or taken row that still matches its rung is in play whatever the world does now)

/** A photo of `kind` has been taken (`night`: at night): every ACCEPTED request for that kind that is its giver's CURRENT rung (`ladderFor(giver)`: a stale row never counts) becomes taken (a night request needs a night shot; a day request takes either). A request not yet accepted is not touched. The SAME book when nothing changed. */
export function creditPhoto(b: PhotoBook, kind: PhotoKind, night: boolean, ladderFor: (giver: string) => readonly Rung[]): PhotoBook {
  const hit = (r: PhotoRequest): boolean => r.state === 'accepted' && r.kind === kind && (!r.night || night) && isCurrent(b, r, ladderFor(r.giver))
  if (!b.requests.some(hit)) return b
  return { requests: b.requests.map((r) => (hit(r) ? { ...r, state: 'taken' as const } : r)) }
}

/** Q769: withdraws every UNPAID request of `kind` (the subject is gone: the fallen lighthouse was rebuilt); paid rows stay. Returns the new book and the quest keys (`questKey`: `<id>|photoReq`, ids `pq:take:<giver>:<rung>` / `pq:show:<giver>:<rung>`) the withdrawn rows had: a waypoint set from one of them stores that key, so the caller can clear a waypoint that pointed at one. */
export function withdrawKind(b: PhotoBook, kind: PhotoKind): { book: PhotoBook; keys: string[] } {
  const gone = (r: PhotoRequest): boolean => r.kind === kind && r.state !== 'paid'
  if (!b.requests.some(gone)) return { book: b, keys: [] }
  const keys = b.requests.filter(gone).flatMap((r) => ['take', 'show'].map((w) => questKey({ id: `pq:${w}:${r.giver}:${r.rung}`, kind: 'photoReq' })))
  return { book: { requests: b.requests.filter((r) => !gone(r)) }, keys }
}

/** Shows the taken photo: the rung becomes paid and the pay comes back (the caller earns the coins); undefined when no rung is taken. */
export function showPhotoRequest(b: PhotoBook, giver: string, ladder: readonly Rung[]): { book: PhotoBook; pay: number } | undefined {
  const c = currentPhotoRung(b, giver, ladder) // (a taken rung is in play whatever is doable)
  if (!c || c.state !== 'taken') return undefined
  return { book: { requests: b.requests.map((r) => (r.giver === giver && r.rung === c.index ? { ...r, state: 'paid' as const } : r)) }, pay: c.rung.pay }
}

/** What the Mayor's screen shows (src/sim/villageMenu.ts VillageInfo.photo): the open rung's subject, night or not, the pay and where it stands. */
export interface PhotoReqInfo { kind: PhotoKind; night: boolean; pay: number; state: 'open' | PhotoState }
export function photoInfoFor(b: PhotoBook, giver: string, ladder: readonly Rung[], doable: Doable = () => true): PhotoReqInfo | undefined {
  const c = currentPhotoRung(b, giver, ladder, doable)
  return c ? { kind: c.rung.kind, night: c.rung.night, pay: c.rung.pay, state: c.state } : undefined
}

export interface PhotoChoice { id: VillageRowId; label: string; desc: string; enabled: boolean; note?: string }
/** The Mayor screen's photo row: open = 'Photo request: a train' (held: accept), accepted = the same, greyed (the Quests tab has the job), taken = 'Show the photo of a train' (held: the Mayor pays); none once every rung is paid or without a camera / ladder. */
export function photoChoices(i: PhotoReqInfo | undefined): PhotoChoice[] {
  if (!i) return []
  const args = { what: photoWhat(i.kind, i.night), pay: i.pay }
  if (i.state === 'open') return [{ id: 'photoAsk', label: photoReqText('askRow', args), desc: photoReqText('askDesc', args), enabled: true, note: photoReqText('askNote', args) }]
  if (i.state === 'accepted') return [{ id: 'photoAsk', label: photoReqText('askRow', args), desc: photoReqText('askAcceptedDesc', args), enabled: false, note: photoReqText('askNote', args) }]
  return [{ id: 'photoShow', label: photoReqText('showRow', args), desc: photoReqText('showDesc', args), enabled: true, note: photoReqText('showNote', args) }]
}

/** Q802: the Mayor's trophy row (every Mayor): 'Show the trophy photos' (held), paying `pay` coins for each trophy photographed and not shown yet; none when nothing waits. */
export function trophyChoices(i: { n: number; pay: number } | undefined): PhotoChoice[] {
  if (!i || i.n <= 0) return []
  const args = { n: i.n, pay: i.pay, total: i.n * i.pay }
  return [{ id: 'trophyShow', label: trophyText('row', args), desc: trophyText(i.n === 1 ? 'descOne' : 'desc', args), enabled: true, note: trophyText('note', args) }]
}

/** Where a giver's village is and, per kind, where the subject is to be found (undefined: the village itself): the Quests rows' waypoints. */
export interface PhotoPlace { name: string; x: number; z: number; /** The giver's ladder: a row that is not its current rung (stale) gets no Quests row. */ ladder: readonly Rung[]; home: (kind: PhotoKind) => { x: number; z: number } | undefined }
/** The Quests tab rows of the accepted and taken requests (QuestWorld.extra): an accepted one points at where its subject is (or the village), a taken one at the village. Ids `pq:take:<giver>:<rung>` / `pq:show:...` (NOT a `photo:` prefix: src/sim/quests.ts removedQuestKey drops those waypoints). */
export function photoQuestRows(b: PhotoBook, places: (giver: string) => PhotoPlace | undefined): QuestRow[] {
  const out: QuestRow[] = []
  for (const r of b.requests) {
    const p = r.state === 'paid' ? undefined : places(r.giver)
    if (!p || !isCurrent(b, r, p.ladder)) continue
    const what = photoWhat(r.kind, r.night)
    if (r.state === 'accepted') { const h = (HOMED.has(r.kind) ? p.home(r.kind) : undefined) ?? p; out.push({ id: `pq:take:${r.giver}:${r.rung}`, kind: 'photoReq', label: photoReqText('questTake', { what }), note: photoReqText('questTakeNote', { village: p.name, hint: photoHint(r.kind) }), enabled: true, target: { x: h.x, z: h.z }, village: p.name, what }) }
    else out.push({ id: `pq:show:${r.giver}:${r.rung}`, kind: 'photoReq', label: photoReqText('questShow', { what }), note: photoReqText('questShowNote', { village: p.name }), enabled: true, target: { x: p.x, z: p.z }, village: p.name, what: p.name })
  }
  return out
}
