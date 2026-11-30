// Q660 slice S1c: the kept photos (src/sim/photoShelf.ts, src/photoStore.ts): one per subject, at most `TUNING.photo.max` (Q802: 60; 40 before), the oldest dropped, newest first, a store that fails keeps the game going; the Logbook's Photos tab rows; the capture's crop and the wiring in main.ts.
import { describe, expect, it } from 'vitest'
import { photoText } from '../src/content/photos.ts'
import { readFileSync } from 'node:fs'
import { makeStore, type PhotoDb, type PhotoRec } from '../src/photoStore.ts'
import { captureSeam, cropTo169, requestPhotoCapture, takeIfWanted } from '../src/photoCapture.ts'
import { ROLL_NEW, focusAfterDelete, isRollKey, newestFirst, nextRollKey, planPut, rollCount, rollFull, shelfRows, withPhoto, withoutPhoto } from '../src/sim/photoShelf.ts'
import { BOOK_TABS, bookTabName, bookTabAt, bookTabRects, stepBookTab } from '../src/sim/book.ts'
import { TUNING } from '../src/sim/tuning.ts'

/** A fake database in memory: the same contract as the IndexedDB adapter. */
function fake(fail = false, lag = 0): PhotoDb & { rows: Map<string, PhotoRec> } {
  const rows = new Map<string, PhotoRec>(), id = (s: number, k: string): string => `${s}|${k}`
  const guard = <T>(f: () => T): Promise<T> => (fail ? Promise.reject(new Error('no db')) : lag ? new Promise((ok) => setTimeout(() => ok(f()), lag)) : Promise.resolve(f()))
  return { rows, all: (s) => guard(() => [...rows.values()].filter((r) => r.seed === s)), put: (r) => guard(() => { rows.set(id(r.seed, r.key), r) }), del: (s, ks) => guard(() => { for (const k of ks) rows.delete(id(s, k)) }), clear: (s) => guard(() => { for (const [k, r] of rows) if (r.seed === s) rows.delete(k) }) }
}
const blob = (n: string): Blob => new Blob([n], { type: 'image/jpeg' })
const keys = (db: ReturnType<typeof fake>, seed = 1): string[] => newestFirst([...db.rows.values()].filter((r) => r.seed === seed)).map((r) => r.key)

describe('the shelf plan', () => {
  it('the order is a counter: one past the highest, from 0 on an empty shelf', () => {
    expect(planPut([], 'lh:0')).toEqual({ order: 0, drop: [] })
    expect(planPut([{ key: 'a', name: 'A', order: 4 }, { key: 'b', name: 'B', order: 2 }], 'c').order).toBe(5)
  })
  it('a retake drops the old record of the same subject; past the cap the oldest go, never the new one', () => {
    const MAX = TUNING.photo.max, have = Array.from({ length: MAX }, (_, i) => ({ key: `k${i}`, name: `K${i}`, order: i }))
    expect(planPut(have, 'k7')).toEqual({ order: MAX, drop: ['k7'] }) // (replaced: the cap stay)
    expect(planPut(have, 'new').drop).toEqual(['k0']) // (one past the cap: the oldest)
    expect([...planPut(have, 'new', MAX - 2).drop].sort()).toEqual(['k0', 'k1', 'k2']) // (a smaller cap: several)
    expect(planPut([], 'x', 1).drop).toEqual([]); expect(planPut([{ key: 'y', name: 'Y', order: 0 }], 'x', 1).drop).toEqual(['y'])
    expect(TUNING.photo.max).toBe(60) // (Q802: 40 before; the trophies and the new places add up to 20 more subjects)
  })
  it('Q676: free roll photos never push a subject photo out (and the reverse); only a full roll refuses a NEW roll photo', () => {
    const subjects = Array.from({ length: TUNING.photo.max }, (_, i) => ({ key: `k${i}`, name: `K${i}`, order: i })), rolls = Array.from({ length: 30 }, (_, i) => ({ key: `roll:${i + 1}`, name: `R${i + 1}`, order: 100 + i }))
    expect(planPut([...subjects, ...rolls], 'roll:31')).toEqual({ order: 130, drop: [], refused: true }) // (30 rolls: refused, nothing dropped)
    expect(planPut([...subjects, ...rolls.slice(1)], 'roll:31').drop).toEqual([]) // (29 rolls: kept, and it drops no subject even with 40 of them)
    expect(planPut([...subjects, ...rolls], 'k7').drop).toEqual(['k7']) // (a subject retake drops only its own old record, no roll photo)
    expect(planPut([...subjects, ...rolls], 'new').drop).toEqual(['k0']) // (the safety net counts subjects only)
    expect(planPut(rolls, 'lh:0').drop).toEqual([]) // (a full roll does not stop a subject photo)
    expect(TUNING.photo.rollMax).toBe(30)
  })
  it('Q676: the roll count, the cached shelf after a put / delete, and the focus after a delete (next, else previous, else the none row)', () => {
    const have = [{ key: 'a', name: 'A', order: 0 }, { key: 'roll:1', name: 'R1', order: 1 }, { key: 'roll:2', name: 'R2', order: 2 }]
    expect(rollCount(have)).toBe(2); expect(rollFull(have, 2)).toBe(true); expect(rollFull(have, 3)).toBe(false); expect(rollFull([])).toBe(false)
    expect(withPhoto(have, ROLL_NEW, 'R3', 'short').map((p) => p.key)).toEqual(['a', 'roll:1', 'roll:2', 'roll:3']); expect(withPhoto(have, 'a', 'A2').find((p) => p.key === 'a')).toEqual({ key: 'a', name: 'A2', order: 3 }) // (a retake takes the newest place)
    expect(withoutPhoto(have, 'a').length).toBe(2)
    // the list shows newest first: roll:2, roll:1, a
    expect(focusAfterDelete(have, 'roll:2')).toBe('photo:roll:1') // (the next photo down the list)
    expect(focusAfterDelete(have, 'roll:1')).toBe('photo:a')
    expect(focusAfterDelete(have, 'a')).toBe('photo:roll:1') // (the last: the one before it)
    expect(focusAfterDelete([{ key: 'a', name: 'A', order: 0 }], 'a')).toBe('none')
  })
  it('newest first, equal orders by key', () => {
    expect(newestFirst([{ key: 'b', name: '', order: 1 }, { key: 'a', name: '', order: 1 }, { key: 'c', name: '', order: 3 }]).map((p) => p.key)).toEqual(['c', 'a', 'b'])
  })
})

describe('the store over a database', () => {
  it('keeps the short label with the photo', async () => {
    const db = fake(), st = makeStore(db)
    await st.put(1, 'lh:0', 'A lighthouse near Saltwick', blob('x'), 'Lighthouse · Saltwick'); await st.put(1, 'v:1', 'Ember Quay', blob('y'))
    const l = await st.list(1); expect(l.find((r) => r.key === 'lh:0')!.short).toBe('Lighthouse · Saltwick'); expect(l.find((r) => r.key === 'v:1')!.short).toBeUndefined()
  })
  it('keeps one photo per subject (a retake replaces it and becomes the newest), per world seed', async () => {
    const db = fake(), st = makeStore(db)
    expect(st.available).toBe(true)
    for (const k of ['lh:0', 'v:1', 'train:2']) expect(await st.put(1, k, k.toUpperCase(), blob(k))).toBe(true)
    expect(await st.put(2, 'lh:0', 'Other world', blob('x'))).toBe(true)
    expect(keys(db)).toEqual(['train:2', 'v:1', 'lh:0'])
    expect(await st.put(1, 'lh:0', 'LH again', blob('again'))).toBe(true)
    const list = await st.list(1)
    expect(list.map((r) => r.key)).toEqual(['lh:0', 'train:2', 'v:1']); expect(list[0]!.name).toBe('LH again'); expect(await list[0]!.blob.text()).toBe('again')
    expect(list.map((r) => r.order)).toEqual([3, 2, 1]); expect((await st.list(2)).map((r) => r.key)).toEqual(['lh:0'])
  })
  it('holds at most `TUNING.photo.max` (60) a world: one past it drops the oldest; a retake at the cap drops nothing', async () => {
    const db = fake(), st = makeStore(db)
    const MAX = TUNING.photo.max
    for (let i = 0; i < MAX + 5; i++) await st.put(1, `k${i}`, `K${i}`, blob(String(i)))
    const list = await st.list(1)
    expect(list.length).toBe(MAX); expect(list[0]!.key).toBe(`k${MAX + 4}`); expect(list.at(-1)!.key).toBe('k5'); expect(list.some((r) => r.key === 'k4')).toBe(false)
    await st.put(1, 'k20', 'K20', blob('again'))
    expect((await st.list(1)).length).toBe(MAX); expect((await st.list(1))[0]!.key).toBe('k20')
  })
  it('clear forgets one world only', async () => {
    const db = fake(), st = makeStore(db)
    await st.put(1, 'a', 'A', blob('1')); await st.put(2, 'a', 'A', blob('2'))
    expect(await st.clear(1)).toBe(true); expect(await st.list(1)).toEqual([]); expect((await st.list(2)).length).toBe(1)
  })
  it('no database, or one that fails: nothing is kept and nothing throws', async () => {
    for (const st of [makeStore(undefined), makeStore(fake(true))]) {
      expect(await st.put(1, 'a', 'A', blob('1'))).toBe(false); expect(await st.list(1)).toEqual([]); expect(await st.clear(1)).toBe(false)
    }
    expect(makeStore(undefined).available).toBe(false)
  })
})

describe('the store runs one thing at a time', () => {
  it('photos taken one on top of another each get their own place (the order is read-plan-write)', async () => {
    const db = fake(false, 3), st = makeStore(db)
    const rs = await Promise.all(['a', 'b', 'c', 'd'].map((k) => st.put(1, k, k.toUpperCase(), blob(k))))
    expect(rs).toEqual([true, true, true, true])
    expect((await st.list(1)).map((r) => [r.key, r.order])).toEqual([['d', 3], ['c', 2], ['b', 1], ['a', 0]])
  })
  it('a put racing a clear: they run in the order asked, never interleaved', async () => {
    const db = fake(false, 3), st = makeStore(db)
    await st.put(1, 'old', 'Old', blob('o'))
    const run = [st.put(1, 'a', 'A', blob('a')), st.clear(1), st.put(1, 'b', 'B', blob('b'))]
    await Promise.all(run)
    expect((await st.list(1)).map((r) => [r.key, r.order])).toEqual([['b', 0]]) // (the clear took 'old' and 'a'; the later put starts the counter again)
    const late = [st.clear(1), st.put(1, 'c', 'C', blob('c'))]; await Promise.all(late)
    expect((await st.list(1)).map((r) => r.key)).toEqual(['c'])
  })
  it('a failure does not stop the next call, and a store that failed is no longer available', async () => {
    let bad = true
    const db = fake(), real = db.all
    db.all = (s) => (bad ? Promise.reject(new Error('open failed')) : real(s))
    const st = makeStore(db)
    expect(st.available).toBe(true)
    expect(await st.put(1, 'a', 'A', blob('a'))).toBe(false); expect(st.available).toBe(false)
    bad = false
    expect(await st.put(1, 'b', 'B', blob('b'))).toBe(true) // (the next call is tried again)
    expect(makeStore(fake(true)).available).toBe(true)
  })
})

describe('capture with a lost context', () => {
  it('gives no picture (never a black one over a good one)', async () => {
    const was = captureSeam.contextLost
    captureSeam.contextLost = () => true
    try {
      const got = await new Promise<Blob | undefined>((ok) => { requestPhotoCapture(ok); takeIfWanted() })
      expect(got).toBeUndefined()
    } finally { captureSeam.contextLost = was }
  })
})

describe('the Photos tab (Logbook)', () => {
  it('is the tab after the Almanac; the tabs (ten with Races, Q239) still fit the strip', () => {
    expect(BOOK_TABS).toEqual(['quests', 'news', 'almanac', 'photos', 'inventory', 'personnel', 'purse', 'ship', 'races', 'villages']); expect(bookTabName('photos')).toBe('Photos')
    expect(stepBookTab(2, 1)).toBe(3); expect(stepBookTab(9, 1)).toBe(0)
    const strip = { x: 0, y: 0, w: 640, h: 40 }, r = bookTabRects(strip)
    expect(r.length).toBe(10); expect(bookTabAt(strip, r[3]!.x + 2, 5)).toBe(3)
  })
  it('rows: a row per photo newest first (id photo:<key>, the subject as its label), (no Close row, Q696); empty: a greyed line; loading says so', () => {
    const rows = shelfRows([{ key: 'lh:0', name: 'A lighthouse', order: 0 }, { key: 'v:1', name: "Gale's End", order: 1 }])
    expect(rows.map((r) => r.id)).toEqual(['photo:v:1', 'photo:lh:0']); expect(rows.map((r) => r.label).slice(0, 2)).toEqual(["Gale's End", 'A lighthouse'])
    expect(rows.every((r) => r.enabled)).toBe(true); expect(rows[0]).toMatchObject({ kind: 'photo', photo: 'v:1' })
    const withShort = [{ key: 'lh:0', name: 'A lighthouse near Saltwick', short: 'Lighthouse · Saltwick', order: 0 }, { key: 'v:1', name: "Gale's End", order: 1 }]
    expect(shelfRows(withShort, true, true).map((r) => r.label).slice(0, 2)).toEqual(["Gale's End", 'Lighthouse · Saltwick']); expect(shelfRows(withShort).map((r) => r.label).slice(0, 2)).toEqual(["Gale's End", 'A lighthouse near Saltwick'])
    const none = shelfRows([]); expect(none.map((r) => r.id)).toEqual(['none']); expect(none[0]!.enabled).toBe(false); expect(none[0]!.label).toBe(photoText('none'))
    expect(shelfRows([], false)[0]!.label).not.toBe(none[0]!.label)
  })
})

describe('capture and wiring', () => {
  it('crops to 16:9, centred', () => {
    expect(cropTo169(1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080 })
    expect(cropTo169(1000, 1000)).toEqual({ sx: 0, sy: 218, sw: 1000, sh: 563 }) // (a square: the middle band)
    expect(cropTo169(2000, 800)).toEqual({ sx: 289, sy: 0, sw: 1422, sh: 800 }) // (a wide one: the middle columns)
  })
  const src = readFileSync('src/main.ts', 'utf8')
  it('main.ts: the shutter requests the capture in onPhotoTaken and keeps it in the store; New game clears the world\'s photos; the plugin is installed; the book frees the pictures on close', () => {
    expect(src).toMatch(/function onPhotoTaken\(key: SubjectKey, choose: boolean, cand\?: \{[^}]*\}\): void \{[^]*?requestPhotoCapture\(\(blob\) => \{[^]*?keepPhoto\(seed, key, name, blob, short\)/)
    expect(src).toMatch(/function keepPhoto\([^)]*\): void \{[^]*?void photoStore\.put\(seed, key, name, blob, short\)/)
    expect(src).toMatch(/void photoStore\.clear\(seed\)/); expect(src).toMatch(/installPhotoCapture\(\)/)
    expect(src).toMatch(/const closeQuests = \(\): void => \{[^}]*releasePhotos\(\)/)
    expect(src).toMatch(/b\.close\(\)/)
  })
  it('a touch row keeps its thumbnail: the name is fitted to the room left of it (reserve), the thumbnail is drawn whenever it is decoded (no overlap guard), the short label is stored', () => {
    expect(src).toMatch(/reserve\.set\(r\.id, thumbOf\(rc\)\.w \+ 18 \* sc0\)/); expect(src).toMatch(/drawHubMenu\(\{ \.\.\.base, sel: v\.focus, title: photoText\('title'\), slots, lines: \[photosStatus\(\)\], rows: v\.rows, reserve/)
    expect(src).toMatch(/if \(rc && img\) drawPhotoPicture\(img, thumbOf\(rc\), false\)/); expect(src).not.toMatch(/measure\(r\.label, rc\.h \* 0\.4\)/)
    expect(src).toMatch(/photoStore\.put\(seed, key, name, blob, short\)/); expect(src).toMatch(/shelfRows\(photosShelf\?\.recs \?\? \[\], !!photosShelf\?\.loaded, touchWidgets\(\)\)/)
    const menu = readFileSync('src/ui/villageMenu.ts', 'utf8'); expect(menu).toMatch(/v\.reserve\?\.get\(r\.id\) \?\? 0, stack, one\)/)
  })
  it('an opened photo has its own token: an older decode is dropped, the old picture is closed first; a thumbnail falls back to the plain decode', () => {
    expect(src).toMatch(/photosView\?\.img\?\.close\(\)\s*const view: NonNullable<typeof photosView> = \{ key \}/); expect(src).toMatch(/photosView === view\) \{ view\.img\?\.close\(\); view\.img = b \} else b\.close\(\)/)
    expect(src).toMatch(/resizeWidth: 192[^]*?catch \{ try \{ b = await createImageBitmap\(r\.blob\) \}/)
    expect(src).toMatch(/shelf\.recs = recs; shelf\.loaded = true[^]*?for \(const r of recs\)/) // (the rows first, the thumbnails as they decode)
    expect(src).toMatch(/photoText\('near', \{ what: capFirst\(c\.name\), village: nearest \}\)/)
  })
  it('the capture reads the WebGL canvas only (no UI) at the end of the frame, and encodes off the frame', () => {
    const cap = readFileSync('src/photoCapture.ts', 'utf8')
    expect(cap).toMatch(/engineAddPlugin\(undefined, takeIfWanted\)/); expect(cap).toMatch(/drawImage\(glCanvas/); expect(cap).not.toMatch(/combineCanvases|mainCanvas\b/); expect(cap).toMatch(/toBlob\(/); expect(cap).toMatch(/'image\/jpeg'/)
  })
})

describe('Q678 the roll: free photos', () => {
  it('roll keys count up from the highest on the shelf and are told from subject keys', () => {
    expect(nextRollKey([])).toBe('roll:1')
    expect(nextRollKey([{ key: 'lh:0', name: 'L', order: 0 }, { key: 'roll:3', name: 'R', order: 1 }, { key: 'roll:2', name: 'R', order: 2 }])).toBe('roll:4')
    expect(isRollKey('roll:12')).toBe(true); expect(isRollKey('roll:')).toBe(false); expect(isRollKey('lh:roll:1')).toBe(false)
  })
  it('the store keeps every free photo (never replaced), next to subject photos (replaced), newest first', async () => {
    const db = fake(), store = makeStore(db)
    await store.put(1, ROLL_NEW, 'A view near Saltwick', blob('a'))
    await store.put(1, 'lh:0', 'A lighthouse', blob('b'))
    await store.put(1, ROLL_NEW, 'A view', blob('c'))
    await store.put(1, 'lh:0', 'A lighthouse', blob('d')) // (a retake of a subject replaces it)
    expect(keys(db)).toEqual(['lh:0', 'roll:2', 'roll:1'])
    expect(db.rows.get('1|roll:1')!.name).toBe(photoText('view', { village: 'Saltwick' }))
  })
  it('Q676: the roll has its own cap of 30: the 31st free photo is refused, nothing is dropped, and subject photos are never pushed out by free ones', async () => {
    const db = fake(), store = makeStore(db)
    for (let i = 0; i < 30; i++) expect(await store.put(1, ROLL_NEW, `v${i}`, blob(`${i}`))).toBe(true)
    expect(await store.put(1, ROLL_NEW, 'one too many', blob('x'))).toBe(false)
    expect(keys(db).length).toBe(30); expect(keys(db)).toContain('roll:1'); expect(store.available).toBe(true) // (a refusal is not a failed database)
    expect(await store.put(1, 'lh:0', 'L', blob('l'))).toBe(true) // (subjects are separate: the full roll does not stop them, and they drop nothing of the roll)
    expect(keys(db).length).toBe(31); expect(keys(db)).toContain('roll:1')
    expect(await store.del(1, 'roll:5')).toBe(true) // (a deleted free photo makes room: the counter goes on past it)
    expect(await store.put(1, ROLL_NEW, 'again', blob('y'))).toBe(true); expect(keys(db)[0]).toBe('roll:31')
  })
  it('Q676: deleting a photo removes its record (any kind), per world, and a failing database says so', async () => {
    const db = fake(), store = makeStore(db)
    await store.put(1, 'lh:0', 'L', blob('l')); await store.put(1, ROLL_NEW, 'v', blob('v')); await store.put(2, 'lh:0', 'Other world', blob('o'))
    expect(await store.del(1, 'lh:0')).toBe(true)
    expect(keys(db)).toEqual(['roll:1']); expect(keys(db, 2)).toEqual(['lh:0'])
    expect((await store.list(1)).map((r) => r.key)).toEqual(['roll:1'])
    expect(await store.del(1, 'nope')).toBe(true) // (nothing to delete is not an error)
    const bad = makeStore(fake(true)); expect(await bad.del(1, 'x')).toBe(false); expect(bad.available).toBe(false)
    expect(await makeStore(undefined).del(1, 'x')).toBe(false)
  })
})
