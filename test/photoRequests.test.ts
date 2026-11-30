// The Mayors' photo requests (Q342; Pavel 2026-11-27: a ladder like the race requests, any photo of the right subject counts): the ladder, the flow (accept -> photo AFTER accepting -> show -> pay once -> next rung), the night rung, the Mayor's row, the Quests rows.
import { describe, expect, it } from 'vitest'
import { photoReqText, photoWhat } from '../src/content/photoRequests.ts'
import { withdrawKind, acceptPhotoRequest, creditPhoto, currentPhotoRung, distinctDoable, emptyPhotoBook, photoOffers, type PhotoGiver, type Rung, KIND_ORDER, kindOfSubject, ladderOf, NIGHT_OK, photoChoices, photoInfoFor, photoQuestRows, showPhotoRequest, type PhotoBook, type PhotoKind, type PhotoPlace } from '../src/sim/photoRequests.ts'
import { mayorKey } from '../src/sim/raceRequests.ts'
import { screenChoices, visitHeld, visitSpec, VISIT_HOLD } from '../src/sim/visit.ts'
import { allQuests, questNextStep, questRows, removedQuestKey, type QuestWorld } from '../src/sim/quests.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'

const ALL = new Set<PhotoKind>(KIND_ORDER)
const G = mayorKey(2)
/** Each Mayor's ladder in the test world (seed 1, every kind). */
const lf = (g: string) => ladderOf(1, Number(g.slice(6)), ALL)
/** A book with every rung below `n` of `giver`'s ladder paid and rung `n` in `state`. */
const upTo = (giver: string, n: number, state: 'accepted' | 'taken'): PhotoBook => { const l = lf(giver); return { requests: l.slice(0, n + 1).map((r, i) => ({ giver, rung: i, kind: r.kind, night: r.night, state: i < n ? 'paid' as const : state })) } }

describe('the ladder', () => {
  it('is deterministic for a seed and village, differs between villages, and has the tuned number of rungs', () => {
    const a = ladderOf(1, 0, ALL), b = ladderOf(1, 0, ALL)
    expect(b).toEqual(a); expect(a).toHaveLength(TUNING.photoRequests.rungs + TUNING.photoRequests.newRungs)
    expect([0, 1, 2, 3, 4, 5].map((vi) => ladderOf(1, vi, ALL).map((r) => r.kind).join())).not.toEqual([0, 1, 2, 3, 4, 5].map(() => a.map((r) => r.kind).join()))
  })
  it('only uses the kinds the world has, never repeats a kind, pays cheapest first, at most one night rung and only a night-capable kind', () => {
    for (let seed = 1; seed <= 6; seed++) for (let vi = 0; vi < 8; vi++) {
      const have = new Set<PhotoKind>(['lh', 'ship', 'ghost', 'sandfish', 'herd', 'pirate']), l = ladderOf(seed, vi, have)
      expect(l.every((r) => have.has(r.kind))).toBe(true)
      expect(new Set(l.map((r) => r.kind)).size).toBe(l.length)
      for (let i = 1; i < l.length; i++) expect(l[i]!.pay).toBeGreaterThanOrEqual(l[i - 1]!.pay)
      const nights = l.filter((r) => r.night); expect(nights.length).toBeLessThanOrEqual(1)
      for (const r of nights) { expect(NIGHT_OK.has(r.kind)).toBe(true); expect(r.pay).toBe(TUNING.photoRequests.pay[r.kind]! + TUNING.photoRequests.nightBonus) }
      for (const r of l.filter((x) => !x.night)) expect(r.pay).toBe(TUNING.photoRequests.pay[r.kind])
    }
  })
  it('EVERY ladder has exactly one night rung whenever the world has a night-capable kind (seeds 1-20 x villages 0-7, three worlds)', () => {
    const worlds = [ALL, new Set<PhotoKind>(['pet', 'herd', 'bigcat', 'sandfish', 'ghost', 'train']), new Set<PhotoKind>(['pet', 'herd', 'bigcat', 'sandfish', 'ghost', 'pirate'])]
    for (const have of worlds) for (let seed = 1; seed <= 20; seed++) for (let vi = 0; vi < 8; vi++) {
      const l = ladderOf(seed, vi, have), n = l.filter((r) => r.night)
      expect(n, `${seed}:${vi}`).toHaveLength(1); expect(NIGHT_OK.has(n[0]!.kind)).toBe(true)
      expect(l.some((r) => r.kind === 'lh' && r.night)).toBe(false) // (Q785: the dark lighthouses are a DAY shot of the fallen one)
      expect(l).toHaveLength(TUNING.photoRequests.rungs + (have === ALL ? TUNING.photoRequests.newRungs : 0)); expect(new Set(l.map((r) => r.kind)).size).toBe(l.length) // (Q801: the new kinds' rungs come after the four)
    }
    for (let vi = 0; vi < 8; vi++) expect(ladderOf(3, vi, new Set<PhotoKind>(['pet', 'herd', 'bigcat', 'sandfish', 'ghost'])).some((r) => r.night)).toBe(false) // (no night-capable kind: no night rung)
  })
  it('a world with fewer kinds has a shorter ladder; with none, no ladder', () => {
    expect(ladderOf(1, 0, new Set<PhotoKind>(['ghost', 'sandfish']))).toHaveLength(2)
    expect(ladderOf(1, 0, new Set<PhotoKind>())).toEqual([])
    expect(ladderOf(1, 0, new Set<PhotoKind>(['ghost']))[0]!.night).toBe(false) // (the ghost is not a night-capable ask: it is night-only anyway)
  })
})

describe('kindOfSubject', () => {
  it('maps subject keys to kinds; Chubs is a house cat; villages, Edith and roll photos count for nothing', () => {
    expect(kindOfSubject('lh:3')).toBe('lh'); expect(kindOfSubject('ship:12')).toBe('ship'); expect(kindOfSubject('train:0')).toBe('train'); expect(kindOfSubject('herd:2')).toBe('herd')
    expect(kindOfSubject('pet:1')).toBe('pet'); expect(kindOfSubject('chubs')).toBe('pet'); expect(kindOfSubject('bigcat:0')).toBe('bigcat')
    expect(kindOfSubject('pirate:small')).toBe('pirate'); expect(kindOfSubject('pirate:large')).toBe('pirate'); expect(kindOfSubject('ghost')).toBe('ghost'); expect(kindOfSubject('sandfish')).toBe('sandfish')
    expect(kindOfSubject('v:1')).toBeUndefined(); expect(kindOfSubject('edith')).toBeUndefined(); expect(kindOfSubject('roll:4')).toBeUndefined()
  })
})

describe('the flow', () => {
  const ladder = ladderOf(1, 2, ALL), first = ladder[0]!
  const anyNight = ladder.findIndex((r) => r.night)
  it('a photo taken before accepting does not count; accept -> photo -> show pays once and opens the next rung', () => {
    let b: PhotoBook = emptyPhotoBook()
    expect(creditPhoto(b, first.kind, true, lf)).toBe(b)
    expect(currentPhotoRung(b, G, ladder)).toEqual({ index: 0, rung: first, state: 'open' })
    b = acceptPhotoRequest(b, G, ladder)
    expect(b.requests).toEqual([{ giver: G, rung: 0, kind: first.kind, night: first.night, state: 'accepted' }])
    expect(acceptPhotoRequest(b, G, ladder)).toBe(b) // (not open any more)
    expect(showPhotoRequest(b, G, ladder)).toBeUndefined() // (nothing to show before the photo)
    b = creditPhoto(b, first.kind, true, lf)
    expect(b.requests[0]!.state).toBe('taken')
    const shown = showPhotoRequest(b, G, ladder)!
    expect(shown.pay).toBe(first.pay); expect(shown.book.requests[0]!.state).toBe('paid')
    expect(showPhotoRequest(shown.book, G, ladder)).toBeUndefined() // (paid once)
    expect(currentPhotoRung(shown.book, G, ladder)).toMatchObject({ index: 1, state: 'open' })
  })
  it('the wrong kind does not credit; every rung can be walked and then there is nothing left', () => {
    let b = acceptPhotoRequest(emptyPhotoBook(), G, ladder)
    const other = KIND_ORDER.find((k) => k !== first.kind)!
    expect(creditPhoto(b, other, true, lf)).toBe(b)
    for (let i = 0; i < ladder.length; i++) {
      if (i > 0) b = acceptPhotoRequest(b, G, ladder)
      b = creditPhoto(b, ladder[i]!.kind, true, lf); b = showPhotoRequest(b, G, ladder)!.book
    }
    expect(currentPhotoRung(b, G, ladder)).toBeUndefined(); expect(photoInfoFor(b, G, ladder)).toBeUndefined(); expect(photoChoices(photoInfoFor(b, G, ladder))).toEqual([])
  })
  it('a day shot does not credit a night rung; a night shot credits a day rung', () => {
    expect(anyNight).toBeGreaterThanOrEqual(0)
    const night = ladder[anyNight]!, nightBook = upTo(G, anyNight, 'accepted')
    expect(creditPhoto(nightBook, night.kind, false, lf)).toBe(nightBook)
    expect(creditPhoto(nightBook, night.kind, true, lf).requests[anyNight]!.state).toBe('taken')
    const dayIdx = ladder.findIndex((r) => !r.night), day = upTo(G, dayIdx, 'accepted')
    expect(creditPhoto(day, ladder[dayIdx]!.kind, true, lf).requests[dayIdx]!.state).toBe('taken')
    expect(creditPhoto(day, ladder[dayIdx]!.kind, false, lf).requests[dayIdx]!.state).toBe('taken')
  })
  it('two Mayors that asked for the same kind are both credited by one photo', () => {
    const g3 = mayorKey(3), kind = ladderOf(1, 3, ALL)[0]!.kind
    // (find a village whose first rung is the same kind as G's: a tiny world has few kinds)
    const small = new Set<PhotoKind>(['ghost', 'sandfish']), lf2 = (g: string) => ladderOf(1, Number(g.slice(6)), small)
    const a = lf2(G)[0]!, c = lf2(g3)[0]!
    const b: PhotoBook = { requests: [{ giver: G, rung: 0, kind: a.kind, night: a.night, state: 'accepted' }, { giver: g3, rung: 0, kind: c.kind, night: c.night, state: 'accepted' }] }
    expect(kind).toBeDefined()
    const both = creditPhoto(creditPhoto(b, a.kind, true, lf2), c.kind, true, lf2)
    expect(both.requests.map((r) => r.state)).toEqual(['taken', 'taken'])
  })
  it('a STALE accepted row (a kind or night the ladder no longer asks there, or no ladder) is never credited', () => {
    const other = KIND_ORDER.find((k) => k !== first.kind)!
    const stale: PhotoBook = { requests: [{ giver: G, rung: 0, kind: other, night: false, state: 'accepted' }] }
    expect(creditPhoto(stale, other, true, lf)).toBe(stale)
    expect(creditPhoto(upTo(G, 0, 'accepted'), first.kind, true, () => [])).toEqual(upTo(G, 0, 'accepted')) // (no ladder: nothing is current)
  })
  it('a stored row that no longer matches the ladder is not stored: the rung reopens, and accepting replaces the row', () => {
    const stale: PhotoBook = { requests: [{ giver: G, rung: 0, kind: KIND_ORDER.find((k) => k !== first.kind)!, night: false, state: 'paid' }] }
    expect(currentPhotoRung(stale, G, ladder)).toMatchObject({ index: 0, state: 'open' })
    const b = acceptPhotoRequest(stale, G, ladder)
    expect(b.requests).toHaveLength(1); expect(b.requests[0]).toMatchObject({ kind: first.kind, state: 'accepted' })
  })
})

describe('only what can be photographed now is offered (Pavel 2026-11-27: "if a quest can\'t be completed yet, it should probably not appear")', () => {
  const ladder = ladderOf(1, 2, ALL), none = (): boolean => false
  it('an undoable lower rung is skipped and offered again once it is doable; nothing doable offers nothing', () => {
    const not0 = (k: PhotoKind): boolean => k !== ladder[0]!.kind
    expect(currentPhotoRung(emptyPhotoBook(), G, ladder, not0)).toMatchObject({ index: 1, state: 'open' })
    expect(photoInfoFor(emptyPhotoBook(), G, ladder, not0)!.kind).toBe(ladder[1]!.kind)
    expect(currentPhotoRung(emptyPhotoBook(), G, ladder)).toMatchObject({ index: 0, state: 'open' }) // (doable again: the lower rung is back)
    expect(currentPhotoRung(emptyPhotoBook(), G, ladder, none)).toBeUndefined(); expect(photoChoices(photoInfoFor(emptyPhotoBook(), G, ladder, none))).toEqual([])
    expect(acceptPhotoRequest(emptyPhotoBook(), G, ladder, none).requests).toEqual([])
  })
  it('a rung accepted while a lower one waited stays in play when the lower one becomes doable; accepted and taken rows ignore what is doable', () => {
    const not0 = (k: PhotoKind): boolean => k !== ladder[0]!.kind
    let b = acceptPhotoRequest(emptyPhotoBook(), G, ladder, not0)
    expect(b.requests).toEqual([{ giver: G, rung: 1, kind: ladder[1]!.kind, night: ladder[1]!.night, state: 'accepted' }])
    expect(currentPhotoRung(b, G, ladder)).toMatchObject({ index: 1, state: 'accepted' }) // (rung 0 is doable now, but the accepted rung 1 stays)
    expect(currentPhotoRung(b, G, ladder, none)).toMatchObject({ index: 1, state: 'accepted' })
    expect(photoQuestRows(b, () => ({ name: 'S', x: 0, z: 0, ladder, home: () => undefined }))).toHaveLength(1) // (and keeps its Quests row)
    b = creditPhoto(b, ladder[1]!.kind, true, () => ladder); expect(b.requests[0]!.state).toBe('taken')
    expect(currentPhotoRung(b, G, ladder, none)).toMatchObject({ index: 1, state: 'taken' })
    const shown = showPhotoRequest(b, G, ladder)!
    expect(currentPhotoRung(shown.book, G, ladder)).toMatchObject({ index: 0, state: 'open' }) // (the waiting rung 0 comes back once rung 1 is paid)
  })
  it('a paid ladder offers nothing whatever is doable', () => {
    const paid: PhotoBook = { requests: ladder.map((r, i) => ({ giver: G, rung: i, kind: r.kind, night: r.night, state: 'paid' as const })) }
    expect(currentPhotoRung(paid, G, ladder)).toBeUndefined(); expect(photoInfoFor(paid, G, ladder)).toBeUndefined()
  })
})

describe('Q789: no two Mayors ask for the same kind (Pavel 2026-11-29: "let\'s make sure that different characters give out different quests")', () => {
  const R = (kind: PhotoKind): Rung => ({ kind, night: false, pay: 1 })
  const A: PhotoGiver = { giver: 'mayor:0', ladder: [R('bigcat'), R('herd'), R('ship')] }, B: PhotoGiver = { giver: 'mayor:1', ladder: [R('bigcat'), R('train')] }, C: PhotoGiver = { giver: 'mayor:2', ladder: [R('bigcat')] }
  const all = [A, B, C]
  it('the first Mayor in order gets the shared kind; the next offers its next rung; one with nothing left offers nothing', () => {
    const o = photoOffers(emptyPhotoBook(), all)
    expect(o.get('mayor:0')!.rung.kind).toBe('bigcat'); expect(o.get('mayor:1')!.rung.kind).toBe('train'); expect(o.has('mayor:2')).toBe(false)
    expect(photoInfoFor(emptyPhotoBook(), B.giver, B.ladder, distinctDoable(emptyPhotoBook(), B.giver, all))!.kind).toBe('train')
    expect(photoInfoFor(emptyPhotoBook(), C.giver, C.ladder, distinctDoable(emptyPhotoBook(), C.giver, all))).toBeUndefined()
  })
  it('a request in play keeps its kind whatever the order: accepting big cats at the second Mayor moves the first one on', () => {
    const b = acceptPhotoRequest(emptyPhotoBook(), C.giver, C.ladder) // (accepted before the rule, or while the others had moved on)
    const o = photoOffers(b, all)
    expect(o.get('mayor:2')!.state).toBe('accepted'); expect(o.get('mayor:0')!.rung.kind).toBe('herd'); expect(o.get('mayor:1')!.rung.kind).toBe('train')
    expect(acceptPhotoRequest(b, A.giver, A.ladder, distinctDoable(b, A.giver, all)).requests.at(-1)!.kind).toBe('herd')
  })
  it('once paid, the kind is free again for the others', () => {
    let b = acceptPhotoRequest(emptyPhotoBook(), A.giver, A.ladder, distinctDoable(emptyPhotoBook(), A.giver, all))
    b = creditPhoto(b, 'bigcat', false, (g) => all.find((x) => x.giver === g)!.ladder); b = showPhotoRequest(b, A.giver, A.ladder)!.book
    const o = photoOffers(b, all)
    expect(o.get('mayor:0')!.rung.kind).toBe('herd'); expect(o.get('mayor:1')!.rung.kind).toBe('bigcat'); expect(o.has('mayor:2')).toBe(false)
  })
  it('with a partial doable and an accepted request, distinctDoable picks the rung photoOffers gives every Mayor', () => {
    const doable = (k: PhotoKind): boolean => k !== 'herd'
    const b = acceptPhotoRequest(emptyPhotoBook(), A.giver, A.ladder, distinctDoable(emptyPhotoBook(), A.giver, all, doable)) // (A takes big cats)
    const o = photoOffers(b, all, doable)
    expect(o.get('mayor:0')!.rung.kind).toBe('bigcat'); expect(o.get('mayor:1')!.rung.kind).toBe('train'); expect(o.has('mayor:2')).toBe(false)
    for (const g of all) expect(currentPhotoRung(b, g.giver, g.ladder, distinctDoable(b, g.giver, all, doable))?.index).toBe(o.get(g.giver)?.index)
  })
  it('every real world: the offers never repeat a kind (seeds 1-20, 10 Mayors, everything doable)', () => {
    const have = new Set<PhotoKind>(KIND_ORDER)
    for (let seed = 1; seed <= 20; seed++) {
      const gs = Array.from({ length: 10 }, (_, vi) => ({ giver: mayorKey(vi), ladder: ladderOf(seed, vi, have) })), kinds = [...photoOffers(emptyPhotoBook(), gs).values()].map((c) => c.rung.kind)
      expect(new Set(kinds).size, `seed ${seed}`).toBe(kinds.length)
      for (const g of gs) { const c = currentPhotoRung(emptyPhotoBook(), g.giver, g.ladder, distinctDoable(emptyPhotoBook(), g.giver, gs)); expect(c?.index, `${seed}:${g.giver}`).toBe(photoOffers(emptyPhotoBook(), gs).get(g.giver)?.index) }
    }
  })
})

describe('the Mayor\'s row and the Quests rows', () => {
  const ladder = ladderOf(1, 2, ALL), first = ladder[0]!
  const village = (photo: VillageInfo['photo']): VillageInfo => ({ name: 'Saltwick', slot: 0, slots: 1, people: 3, lost: 0, home: 0, trading: false, aboardHere: 0, moreDocks: true, ...(photo ? { photo } : {}) })
  it('open = held accept with the pay in the note; accepted = greyed; taken = held show; paid = none; held rows', () => {
    let b = emptyPhotoBook()
    const rows = (): { id: string; label: string; enabled: boolean; note?: string }[] => screenChoices('mayor', village(photoInfoFor(b, G, ladder))).filter((r) => r.id.startsWith('photo'))
    const open = rows(); expect(open.map((r) => r.id)).toEqual(['photoAsk']); expect(open[0]!.enabled).toBe(true); expect(open[0]!.label).toBe(photoReqText('askRow', { what: photoWhat(first.kind, first.night) })); expect(open[0]!.note).toContain(String(first.pay))
    b = acceptPhotoRequest(b, G, ladder); expect(rows()[0]).toMatchObject({ id: 'photoAsk', enabled: false })
    b = creditPhoto(b, first.kind, true, lf); const show = rows(); expect(show.map((r) => r.id)).toEqual(['photoShow']); expect(show[0]!.enabled).toBe(true); expect(show[0]!.label).toBe(photoReqText('showRow', { what: photoWhat(first.kind, first.night) }))
    for (const id of ['photoAsk', 'photoShow']) { expect(VISIT_HOLD.has(id), id).toBe(true); expect(visitHeld(id)).toBe(true) }
    expect(visitSpec('mayor', village(photoInfoFor(b, G, ladder))).rows.filter((r) => r.id.startsWith('photo')).every((r) => r.choose === 'hold')).toBe(true)
  })
  it('the row comes after the lumber row and before the news; the night request says so; none in the shout form or without info', () => {
    const info = photoInfoFor(emptyPhotoBook(), G, ladder)!
    expect(screenChoices('mayor', village(info)).map((r) => r.id)).toEqual(['task', 'photoAsk', 'news', 'back'])
    expect(photoChoices({ kind: 'train', night: true, pay: 24, state: 'open' })[0]!.label).toBe(photoReqText('askRow', { what: photoWhat('train', true) }))
    expect(screenChoices('mayor', { ...village(info), shout: true }).some((r) => r.id.startsWith('photo'))).toBe(false)
    expect(screenChoices('mayor', village(undefined)).some((r) => r.id.startsWith('photo'))).toBe(false)
  })
  it('with BOTH a race and a photo request the photo rows come right after the race rows, before the news', () => {
    const race = { course: 'Saltwick course', vessel: 'sailboat' as const, targets: [{ medal: 3 as const, time: 50 }, { medal: 2 as const, time: 58 }, { medal: 1 as const, time: 68 }], medal: 0 as const, request: { medal: 1 as const, pay: 10, state: 'open' as const } }
    const rows = screenChoices('mayor', { ...village(photoInfoFor(emptyPhotoBook(), G, ladder)), race }).map((r) => r.id)
    expect(rows).toEqual(['task', 'race', 'raceAsk', 'photoAsk', 'news', 'back'])
  })
  const lad = [{ kind: 'lh' as const, night: false, pay: 8 }, { kind: 'ship' as const, night: true, pay: 20 }, { kind: 'herd' as const, night: false, pay: 10 }]
  const places = (g: string): PhotoPlace | undefined => (g === G ? { name: 'Saltwick', x: 100, z: 200, ladder: lad, home: (k) => (k === 'lh' ? { x: 5, z: 6 } : k === 'ship' ? { x: 7, z: 8 } : undefined) } : undefined)
  const world = (extra: QuestWorld['extra']): QuestWorld => ({ villages: [], tasks: [], timber: 0, timberCap: 4, rescue: [], camps: [], ship: { x: 0, z: 0 }, waypoint: null, ...(extra ? { extra } : {}) })
  const row = (rung: number, state: 'accepted' | 'taken' | 'paid'): PhotoBook['requests'][number] => ({ giver: G, rung, kind: lad[rung]!.kind, night: lad[rung]!.night, state })
  it('accepted -> a take row at the subject (or the village), taken -> a show row at the village; paid / unknown giver -> none; the ids are not `photo:`', () => {
    const take = photoQuestRows({ requests: [row(0, 'accepted')] }, places)
    expect(take.map((r) => r.id)).toEqual([`pq:take:${G}:0`]); expect(take[0]!.target).toEqual({ x: 5, z: 6 }); expect(take[0]!.label).toBe(photoReqText('questTake', { what: photoWhat('lh', false) })); expect(take[0]!.note).toContain('Saltwick')
    const show = photoQuestRows({ requests: [row(0, 'paid'), row(1, 'taken')] }, places)
    expect(show.map((r) => r.id)).toEqual([`pq:show:${G}:1`]); expect(show[0]!.target).toEqual({ x: 100, z: 200 }); expect(show[0]!.label).toBe(photoReqText('questShow', { what: photoWhat('ship', true) }))
    const roam = photoQuestRows({ requests: [row(0, 'paid'), row(1, 'accepted')] }, places)
    expect(roam[0]!.label).toBe(photoReqText('questTake', { what: photoWhat('ship', true) })); expect(roam[0]!.target).toEqual({ x: 100, z: 200 }) // (a roaming kind: the village, never a home; accepting sets no waypoint: src/main.ts)
    expect(photoQuestRows({ requests: [row(0, 'paid'), row(1, 'paid'), row(2, 'paid')] }, places)).toEqual([])
    expect(photoQuestRows({ requests: [{ ...row(0, 'accepted'), giver: 'mayor:9' }] }, places)).toEqual([])
    expect([...take, ...show].every((r) => r.kind === 'photoReq' && r.enabled && !removedQuestKey(`${r.id}|photoReq`))).toBe(true)
  })
  it('a STALE row (a kind or night the ladder no longer asks) gets no Quests row', () => {
    expect(photoQuestRows({ requests: [{ ...row(0, 'accepted'), kind: 'train' }] }, places)).toEqual([])
    expect(photoQuestRows({ requests: [{ ...row(1, 'accepted'), night: false }] }, places)).toEqual([]) // (the night flag no longer matches the rung)
  })
  it('they list with the Harold / race jobs, and the done take step moves the waypoint on to the show step', () => {
    const q = world(photoQuestRows({ requests: [row(0, 'accepted')] }, places))
    expect(questRows(q).rows.map((r) => r.id)).toEqual([`pq:take:${G}:0`])
    const shown = world(photoQuestRows({ requests: [row(0, 'taken')] }, places))
    expect(questRows(shown).rows.map((r) => r.id)).toEqual([`pq:show:${G}:0`])
    expect(questNextStep(shown, `pq:take:${G}:0|photoReq`)?.id).toBe(`pq:show:${G}:0`)
    expect(questNextStep(q, `pq:take:${G}:0|photoReq`)).toBeUndefined() // (the show row does not exist yet: it clears)
    expect(allQuests(q)).toHaveLength(1)
  })
})

describe('Q769: withdrawKind (the fallen lighthouse is rebuilt: its photo job goes)', () => {
  const r = (giver: string, rung: number, kind: PhotoKind, state: 'accepted' | 'taken' | 'paid') => ({ giver, rung, kind, night: false, state })
  it('removes the unpaid rows of that kind, returns their quest keys, keeps paid rows and other kinds', () => {
    const b = { requests: [r('mayor:1', 0, 'lh', 'paid'), r('mayor:2', 0, 'lh', 'accepted'), r('mayor:3', 1, 'lh', 'taken'), r('mayor:2', 1, 'herd', 'accepted')] }
    const out = withdrawKind(b, 'lh')
    expect(out.book.requests.map((q) => `${q.giver}:${q.rung}:${q.kind}`)).toEqual(['mayor:1:0:lh', 'mayor:2:1:herd'])
    expect(out.keys).toContain('pq:take:mayor:2:0|photoReq'); expect(out.keys).toContain('pq:show:mayor:3:1|photoReq')
    expect(out.keys.some((k) => k.includes('mayor:1:0') || k.includes('herd'))).toBe(false)
  })
  it('nothing to withdraw: the same book, no keys', () => {
    const b = { requests: [r('mayor:1', 0, 'lh', 'paid')] }
    expect(withdrawKind(b, 'lh')).toEqual({ book: b, keys: [] }); expect(withdrawKind(b, 'lh').book).toBe(b)
  })
})
