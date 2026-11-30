// Q801 / Q802 (Pavel 2026-11-29: "let's add some more photos that mayors can ask for: marinas, rock village, trophies ... in random spots around the world ... there will be 10 in all, buildings in the forest, more herds of animals"):
// the new photo-request kinds (a houseboat village, a rock village, a forest's treehouse or lookout), the ten trophies (placement, finding, paying once, the save), the extra herds and the wiring in src/main.ts.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { photoHint, photoWhat, photoReqText, trophyText } from '../src/content/photoRequests.ts'
import { newAnimals } from '../src/sim/animals.ts'
import { forestProps, getForests } from '../src/sim/forests.ts'
import { islandProps, getIslands } from '../src/sim/islands.ts'
import { getLighthouses, towerHalf } from '../src/sim/lighthouses.ts'
import { marinaProps, getMarinas } from '../src/sim/marinas.ts'
import { getOutcrops, outcropProps } from '../src/sim/outcrops.ts'
import { decodePhotoRequests, encodePhotoRequests } from '../src/sim/photoRequestSave.ts'
import { acceptPhotoRequest, creditPhoto, currentPhotoRung, emptyPhotoBook, showPhotoRequest, type PhotoBook, HOMED, KIND_ORDER, kindOfSubject, ladderOf, NIGHT_OK, photoChoices, photoOffers, trophyChoices, type PhotoGiver, type PhotoKind } from '../src/sim/photoRequests.ts'
import { decidePhoto, ownNamed } from '../src/sim/photoUi.ts'
import { mayorKey } from '../src/sim/raceRequests.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { SCENES, sceneByName, sceneStart } from '../src/sim/testScenes.ts'
import { centredSubject, type GlassCand } from '../src/sim/spyglass.ts'
import { screenChoices, VISIT_HOLD } from '../src/sim/visit.ts'
import { decodeTrophies, encodeTrophies, trophiesKey } from '../src/sim/trophySave.ts'
import { cupMid, emptyTrophyBook, findTrophy, getTrophies, payTrophies, trophyHidden, unpaidTrophies, viewScore } from '../src/sim/trophies.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'

const src = readFileSync('src/main.ts', 'utf8')
const NEW: readonly PhotoKind[] = ['marina', 'rock', 'treehouse']

describe('Q801: the new photo kinds', () => {
  it('are in the kind table with a pay, words and a hint, are homed (the waypoint goes to a found one) and are day shots', () => {
    for (const k of NEW) {
      expect(KIND_ORDER).toContain(k)
      expect(TUNING.photoRequests.pay[k], k).toBeGreaterThan(0)
      expect(photoWhat(k, false), k).not.toBe(k); expect(photoWhat(k, false)).not.toContain('*')
      expect(photoHint(k), k).not.toBe(''); expect(photoHint(k)).not.toContain('*')
      expect(HOMED.has(k)).toBe(true); expect(NIGHT_OK.has(k)).toBe(false)
    }
    expect(KIND_ORDER.every((k) => TUNING.photoRequests.pay[k] !== undefined)).toBe(true)
    for (let i = 1; i < KIND_ORDER.length; i++) expect(TUNING.photoRequests.pay[KIND_ORDER[i]!]!, 'the order is cheapest first').toBeGreaterThanOrEqual(TUNING.photoRequests.pay[KIND_ORDER[i - 1]!]!)
  })
  it('a photo subject of the new places counts for its kind; a trophy counts for no request', () => {
    expect(kindOfSubject('marina:1')).toBe('marina'); expect(kindOfSubject('rock:0')).toBe('rock'); expect(kindOfSubject('treehouse:2:1')).toBe('treehouse')
    expect(kindOfSubject('trophy:3')).toBeUndefined()
    expect(decidePhoto({ key: 'trophy:3', dist: 100 }, TUNING.photo.range)).toEqual({ kind: 'subject', key: 'trophy:3' })
    expect(decidePhoto({ key: 'trophy:3', dist: TUNING.photo.range + 1 }, TUNING.photo.range)).toEqual({ kind: 'free' })
    expect(ownNamed({ key: 'marina:0', name: 'Driftwood' })).toBe(true); expect(ownNamed({ key: 'rock:0', name: 'a rock village' })).toBe(false)
  })
  it('are appended to the ladders (the old four rungs unchanged), `newRungs` of them from their own stream, each at least once over a few villages, never twice in one ladder', () => {
    const all = new Set<PhotoKind>(KIND_ORDER), old = new Set<PhotoKind>(['lh', 'pet', 'herd', 'ship', 'train', 'bigcat', 'sandfish', 'pirate', 'ghost'])
    for (const k of NEW) expect([1, 2, 3].some((seed) => [0, 1, 2, 3, 4, 5, 6, 7].some((vi) => ladderOf(seed, vi, all).some((r) => r.kind === k))), k).toBe(true)
    for (let vi = 0; vi < 8; vi++) {
      const l = ladderOf(1, vi, all), o = ladderOf(1, vi, old)
      expect(new Set(l.map((r) => r.kind)).size).toBe(l.length); expect(l).toHaveLength(o.length + TUNING.photoRequests.newRungs)
      expect(l.slice(0, o.length)).toEqual(o); expect(l.slice(o.length).every((r) => NEW.includes(r.kind) && !r.night)).toBe(true)
    }
  })
  it('an OLD saved book (made against the old ladders) loads against the new ones: every paid kind is still paid at its rung, every accepted and taken row is kept, and a paid kind is never offered again', () => {
    const old = new Set<PhotoKind>(['lh', 'pet', 'herd', 'ship', 'train', 'bigcat', 'sandfish', 'pirate', 'ghost']), all = new Set<PhotoKind>(KIND_ORDER)
    for (let seed = 1; seed <= 3; seed++) {
      const requests: PhotoBook['requests'] = []
      for (let vi = 0; vi < 8; vi++) ladderOf(seed, vi, old).forEach((r, i, l) => requests.push({ giver: mayorKey(vi), rung: i, kind: r.kind, night: r.night, state: i < l.length - 2 ? 'paid' : i === l.length - 2 ? 'taken' : 'accepted' }))
      const book = decodePhotoRequests(encodePhotoRequests({ requests })) // (the old file: same format, only old kinds)
      expect(book.requests).toHaveLength(requests.length)
      for (let vi = 0; vi < 8; vi++) {
        const ladder = ladderOf(seed, vi, all), cur = currentPhotoRung(book, mayorKey(vi), ladder)
        for (const r of book.requests.filter((x) => x.giver === mayorKey(vi))) { expect(ladder[r.rung]!.kind, `${seed}:${vi} rung ${r.rung}`).toBe(r.kind); expect(ladder[r.rung]!.night).toBe(r.night) }
        expect(cur, `${seed}:${vi}`).toMatchObject({ index: ladderOf(seed, vi, old).length - 2, state: 'taken' }) // (the taken row is still in play: nothing was lost)
        const offered = photoOffers(book, [{ giver: mayorKey(vi), ladder }]).get(mayorKey(vi))
        expect(offered!.state).toBe('taken')
        const paid = new Set(book.requests.filter((x) => x.giver === mayorKey(vi) && x.state === 'paid').map((x) => x.kind))
        const afterPay = showPhotoRequest(book, mayorKey(vi), ladder)!.book, next = currentPhotoRung(afterPay, mayorKey(vi), ladder)
        expect(next === undefined || !paid.has(next.rung.kind), `${seed}:${vi} a paid kind is offered again`).toBe(true)
      }
    }
  })
  it('are de-duplicated across Mayors (Q789): three Mayors whose ladders open on the same new kind offer it to only the first', () => {
    for (const k of NEW) {
      const rung = { kind: k, night: false, pay: TUNING.photoRequests.pay[k]! }, other = { kind: 'ghost' as const, night: false, pay: 30 }
      const givers: PhotoGiver[] = [1, 2, 3].map((i) => ({ giver: mayorKey(i), ladder: [rung, other] }))
      const offers = photoOffers(emptyPhotoBook(), givers)
      expect([...offers.values()].filter((o) => o.rung.kind === k)).toHaveLength(1)
      expect(offers.get(mayorKey(1))!.rung.kind).toBe(k); expect(offers.get(mayorKey(2))!.rung.kind).toBe('ghost')
    }
  })
  it('run the same flow as the others: accept, a photo of the kind after accepting takes it, a day shot of a marina counts, and the save keeps them', () => {
    const l = [{ kind: 'marina' as const, night: false, pay: 10 }], g = mayorKey(2)
    const a = acceptPhotoRequest(emptyPhotoBook(), g, l)
    expect(a.requests[0]).toMatchObject({ kind: 'marina', state: 'accepted' })
    const b = creditPhoto(a, kindOfSubject('marina:0')!, false, () => l)
    expect(b.requests[0]!.state).toBe('taken')
    expect(decodePhotoRequests(encodePhotoRequests(b))).toEqual(b)
    for (const k of NEW) { const row = photoChoices({ kind: k, night: false, pay: 12, state: 'open' })[0]!; expect(row.label).toBe(photoReqText('askRow', { what: photoWhat(k, false) })); expect(row.label).not.toMatch(/Q\d|\*/) }
  })
  it('the world has them: houseboat villages, rock villages and forest posts that are not ledges (seed 1)', () => {
    expect(getMarinas(1).length).toBeGreaterThan(0); expect(getOutcrops(1).length).toBeGreaterThan(0)
    expect(getForests(1).some((f) => f.posts.some((p) => p.kind !== 'ledge'))).toBe(true)
  })
})

describe('Q801: more herds', () => {
  it('doubles the herds, appended after the cats were placed: the first five herds and every cat are exactly where they were', () => {
    const A = TUNING.animals, more = newAnimals(1), was = { c: A.moreCows, d: A.moreDeer }
    expect(more.herds).toHaveLength(A.cows + A.deer + was.c + was.d); expect(A.moreCows + A.moreDeer).toBeGreaterThan(0)
    A.moreCows = 0; A.moreDeer = 0
    let old: ReturnType<typeof newAnimals>
    try { old = newAnimals(1) } finally { A.moreCows = was.c; A.moreDeer = was.d }
    expect(old.herds).toHaveLength(A.cows + A.deer)
    expect(more.herds.slice(0, old.herds.length)).toEqual(old.herds); expect(more.cats).toEqual(old.cats)
    expect(new Set(more.herds.map((h) => h.pasture)).size).toBe(more.herds.length)
  })
  it('holds on every seed: 10 herds on distinct pastures, deterministic', () => {
    for (let seed = 1; seed <= 6; seed++) { const s = newAnimals(seed); expect(s.herds, `seed ${seed}`).toHaveLength(10); expect(JSON.stringify(newAnimals(seed))).toBe(JSON.stringify(s)) }
  })
})

describe('Q802: the ten trophies', () => {
  it('are exactly ten on seeds 1..12, ids 0..9, the same every time, no two close together', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = getTrophies(seed)
      expect(t.map((x) => x.id), `seed ${seed}`).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
      expect(JSON.stringify(getTrophies(seed))).toBe(JSON.stringify(t))
      const fixed = t.filter((x) => !x.deck)
      for (const a of fixed) for (const b of fixed) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `seed ${seed}: ${a.id} / ${b.id}`).toBeGreaterThan(5)
      for (const x of fixed) { expect(Number.isFinite(x.x + x.y + x.z)).toBe(true); expect(Math.max(Math.abs(x.x), Math.abs(x.z))).toBeLessThan(TUNING.world.size / 2) }
    }
  })
  it('seed 1 (the shipped world) is a varied mix: two on liners, rock villages, islands, a forest, a lighthouse, a houseboat village (the lighthouse only where one shows)', () => {
    const t = getTrophies(1), sites = new Set(t.map((x) => x.site))
    expect(t.filter((x) => x.site === 'liner')).toHaveLength(2)
    expect(t.filter((x) => x.deck?.hull === 'liner')).toHaveLength(1); expect(t.filter((x) => x.deck?.hull === 'linerSmall')).toHaveLength(1)
    for (const s of ['outcrop', 'island', 'forest', 'lighthouse', 'marina'] as const) expect(sites.has(s), s).toBe(true)
    expect(sites.size).toBeGreaterThanOrEqual(6)
  })
  it('a liner trophy rides a liner that exists (a liner route of the seed), at the deck spot of its hull', () => {
    for (let seed = 1; seed <= 12; seed++) for (const t of getTrophies(seed).filter((x) => x.deck)) {
      expect(getTrophies(seed).length).toBe(10)
      expect(t.deck!.bow).toBe(TUNING.trophies.liner[t.deck!.hull].bow); expect(t.deck!.route).toBeGreaterThanOrEqual(0)
    }
  })
  it('none stands inside a solid: clear of every circle of the props of the outcrop, island, forest or houseboat village it stands on', () => {
    for (let seed = 1; seed <= 6; seed++) for (const t of getTrophies(seed)) {
      const props = t.site === 'outcrop' ? outcropProps(getOutcrops(seed)[t.ref!]!).filter((p) => !/^arena\/(block|stairs|floor)/.test(p.model))
        : t.site === 'island' ? islandProps(getIslands(seed).find((i) => i.index === t.ref)!) : t.site === 'forest' ? forestProps(getForests(seed)[t.ref!]!) : t.site === 'marina' ? marinaProps(getMarinas(seed)[t.ref!]!).filter((p) => !/platform/.test(p.model)) : [] // (the houseboat villages' walkway platforms are what the cup stands ON)
      for (const p of props) for (const c of (p.top !== undefined && p.top <= t.y + 0.1 ? [] : p.circles ?? [])) expect(Math.hypot(c.x - t.x, c.z - t.z) - c.r, `seed ${seed} trophy ${t.id} (${t.site}) vs ${p.model}`).toBeGreaterThan(0.2)
    }
  })
  it('each fixed one can be PHOTOGRAPHED from the sea: at least 3 spots 40-130 m off that a ship can reach have a clear line to the cup (its own small radius: a wall, a terrace or a tree beside it hides it), on seeds 1..6', () => {
    for (let seed = 1; seed <= 6; seed++) for (const t of getTrophies(seed).filter((x) => !x.deck)) expect(viewScore(seed, t), `seed ${seed} trophy ${t.id} (${t.site})`).toBeGreaterThanOrEqual(3)
    for (const t of getTrophies(1).filter((x) => x.site === 'lighthouse')) { expect(getLighthouses(1).some((l) => l.id === t.ref)).toBe(true); expect(viewScore(1, t)).toBeGreaterThanOrEqual(8) } // (the mesa-top lighthouse of seed 1 was a 1 m window once: the cup now stands where it shows)
  })
  it('a cup on a rock village is hidden from a low eye by its terraces and walls: not every direction sees it (the glass must not name what a wall hides)', () => {
    const t = getTrophies(1).find((x) => x.site === 'outcrop')!, to = { x: t.x, y: t.y + cupMid(), z: t.z }
    let hidden = 0
    for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, x = t.x + Math.sin(a) * 40, z = t.z + Math.cos(a) * 40; if (trophyHidden(1, t, { x, y: heightAt(1, x, z) + 1, z }, to)) hidden++ }
    expect(hidden).toBeGreaterThan(0)
  })
  it('no rock village trophy stands inside the lighthouse tower of an outcrop (seeds 1..40)', () => {
    for (let seed = 1; seed <= 40; seed++) for (const t of getTrophies(seed).filter((x) => x.site === 'outcrop'))
      for (const l of getLighthouses(seed).filter((q) => q.source === 'outcrop' && q.ref === t.ref)) expect(Math.hypot(l.x - t.x, l.z - t.z), `seed ${seed}`).toBeGreaterThan(towerHalf() * Math.SQRT2)
  })
  it('a trophy is found by a photo, paid once at any Mayor (all found and unpaid ones together), never twice, never before it is found', () => {
    let b = emptyTrophyBook()
    expect(payTrophies(b)).toEqual({ book: b, n: 0 })
    b = findTrophy(b, 3); expect(findTrophy(b, 3)).toBe(b)
    b = findTrophy(findTrophy(b, 7), 1)
    expect(b.found).toEqual([1, 3, 7]); expect(unpaidTrophies(b)).toEqual([1, 3, 7])
    const p = payTrophies(b)
    expect(p.n).toBe(3); expect(p.book.paid).toEqual([1, 3, 7]); expect(unpaidTrophies(p.book)).toEqual([])
    expect(payTrophies(p.book)).toEqual({ book: p.book, n: 0 })
    const c = findTrophy(p.book, 5)
    expect(payTrophies(c).n).toBe(1); expect(payTrophies(c).book.paid).toEqual([1, 3, 5, 7])
    expect(TUNING.trophies.pay).toBeGreaterThan(0); expect(TUNING.trophies.count).toBe(10)
  })
  it('the Mayor row: shown only while a photographed trophy waits, held, with the total in its note', () => {
    expect(trophyChoices(undefined)).toEqual([]); expect(trophyChoices({ n: 0, pay: 25 })).toEqual([])
    const [r] = trophyChoices({ n: 3, pay: 25 })
    expect(r!.id).toBe('trophyShow'); expect(r!.enabled).toBe(true); expect(r!.note).toContain('75'); expect(r!.desc).toContain('3')
    expect(VISIT_HOLD.has('trophyShow')).toBe(true)
    const info = { name: 'X', slot: 0, slots: 1, trophy: { n: 3, pay: 25 } } as unknown as VillageInfo
    expect(screenChoices('mayor', info).some((c) => c.id === 'trophyShow')).toBe(true)
    expect(screenChoices('mayor', { ...info, trophy: undefined } as unknown as VillageInfo).some((c) => c.id === 'trophyShow')).toBe(false)
    expect(trophyText('status', { found: 3, of: 10 })).toBe('Trophies: 3 of 10'); expect(trophyText('toastFound', { found: 1, of: 10 })).not.toMatch(/\*|Q\d/)
  })
  it('the save: a round trip, its own key, a paid id that was never found is dropped, bad ids dropped, garbage is an empty book', () => {
    expect(trophiesKey(7)).toBe('shifting-sands:trophies:v1:seed7')
    const b = { found: [0, 4, 9], paid: [4] }
    expect(decodeTrophies(encodeTrophies(b))).toEqual(b)
    expect(decodeTrophies(JSON.stringify({ v: 1, f: [2, 2, -1, 99, 'x', 1.5], p: [2, 6] }))).toEqual({ found: [2], paid: [2] })
    for (const bad of [null, undefined, '', 'nope', '{"v":2,"f":[1],"p":[]}', '[]', '{"v":1}']) expect(decodeTrophies(bad as string | null | undefined)).toEqual(emptyTrophyBook())
  })
  it('the glass picks the small trophy over the big thing it stands on (a rock village) when both are in the middle', () => {
    const eye = { x: 0, y: 5, z: 0 }, dir = { x: 0, y: 0, z: 1 }
    const rock: GlassCand = { key: 'rock:0', name: 'a rock village', x: 0, y: 5, z: 60, r: TUNING.spyglass.radius.rock! }, cup: GlassCand = { key: 'trophy:2', name: 'a trophy', x: 0, y: 5, z: 64, r: TUNING.spyglass.radius.trophy! }
    expect(centredSubject(eye, dir, [rock, cup], 0.05, 400, () => false)?.cand.key).toBe('trophy:2')
    expect(centredSubject(eye, dir, [cup, rock], 0.05, 400, () => false)?.cand.key).toBe('trophy:2')
  })
})

describe('Q801 / Q802: the scenes and the wiring', () => {
  it('has the scenes: the three Mayor rows, the trophy sites, the pay row and the new herds', () => {
    for (const n of ['photo-marina', 'photo-rock', 'photo-treehouse', 'trophy-liner', 'trophy-liner-small', 'trophy-rock', 'trophy-island', 'trophy-forest', 'trophy-lighthouse', 'trophy-marina', 'trophy-pay', 'herds-more']) expect(sceneByName(n), n).toBeDefined()
    expect(SCENES.filter((s) => s.photoReq?.kind).map((s) => s.photoReq!.kind)).toEqual(['marina', 'rock', 'treehouse'])
    for (const n of ['trophy-rock', 'trophy-island', 'trophy-forest', 'trophy-lighthouse', 'trophy-marina']) {
      const sc = sceneByName(n)!, s = sceneStart(sc), t = getTrophies(sc.seed).find((x) => x.site === sc.trophy!.site)!
      expect(Math.hypot(s.x - t.x, s.z - t.z), n).toBeGreaterThan(40); expect(Math.hypot(s.x - t.x, s.z - t.z), n).toBeLessThan(260)
    }
  })
  it('src/main.ts: a photo of a trophy finds it, the Mayor row pays it, the saves load and reset, the Photos tab counts them, the view draws them', () => {
    expect(src).toContain("if (key.startsWith('trophy:')) { creditTrophy(Number(key.slice(7))); return }")
    expect(src).toContain("else if (e.row === 'trophyShow') trophyShowRow()")
    expect(src).toContain("earnCoins('photo', r.n * TUNING.trophies.pay, dock.vi)")
    expect(src).toContain('trophyBook = persistent && world && !UTOPIA ? loadTrophies(world.seed) : emptyTrophyBook()')
    expect(src).toContain('const saveTrophiesNow = (): void => { if (persistent && world && !UTOPIA && !SCENE) saveTrophies(world.seed, trophyBook) }')
    expect(src).toContain('clearTrophies(seed)')
    expect(src).toContain('trophyStatus()')
    expect(src).toContain('trophyView?.update(trophyPlacesNow()')
    expect(src).toContain("'arena/trophy'")
    expect(src).toMatch(/case 'marina': return seenMarinas\(\)\.length > 0/); expect(src).toMatch(/case 'rock': return foundOutcrops\(\)\.length > 0/); expect(src).toMatch(/case 'treehouse': return foundTreehouses\(\)\.length > 0/)
    expect(src).toContain('key: `marina:${m.index}`'); expect(src).toContain('key: `rock:${o.index}`'); expect(src).toContain('key: `treehouse:${f.index}:${p.id}`'); expect(src).toContain('key: `trophy:${q.id}`')
  })
})
