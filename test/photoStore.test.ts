// Q660 slice S1c: the kept photos (src/sim/photoShelf.ts, src/photoStore.ts): one per subject, at most 40, the oldest dropped, newest first, a store that fails keeps the game going; the Logbook's Photos tab rows; the capture's crop and the wiring in main.ts.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { makeStore, type PhotoDb, type PhotoRec } from '../src/photoStore.ts'
import { captureSeam, cropTo169, requestPhotoCapture, takeIfWanted } from '../src/photoCapture.ts'
import { ROLL_NEW, isRollKey, newestFirst, nextRollKey, planPut, shelfRows } from '../src/sim/photoShelf.ts'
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
    const have = Array.from({ length: 40 }, (_, i) => ({ key: `k${i}`, name: `K${i}`, order: i }))
    expect(planPut(have, 'k7')).toEqual({ order: 40, drop: ['k7'] }) // (replaced: 40 stay)
    expect(planPut(have, 'new').drop).toEqual(['k0']) // (41st: the oldest)
    expect([...planPut(have, 'new', 38).drop].sort()).toEqual(['k0', 'k1', 'k2']) // (a smaller cap: several)
    expect(planPut([], 'x', 1).drop).toEqual([]); expect(planPut([{ key: 'y', name: 'Y', order: 0 }], 'x', 1).drop).toEqual(['y'])
    expect(TUNING.photo.max).toBe(40)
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
  it('holds at most 40 a world: the 41st drops the oldest; a retake at the cap drops nothing', async () => {
    const db = fake(), st = makeStore(db)
    for (let i = 0; i < 45; i++) await st.put(1, `k${i}`, `K${i}`, blob(String(i)))
    const list = await st.list(1)
    expect(list.length).toBe(40); expect(list[0]!.key).toBe('k44'); expect(list.at(-1)!.key).toBe('k5'); expect(list.some((r) => r.key === 'k4')).toBe(false)
    await st.put(1, 'k20', 'K20', blob('again'))
    expect((await st.list(1)).length).toBe(40); expect((await st.list(1))[0]!.key).toBe('k20')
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
  it('is the tab after the Almanac; nine tabs still fit the strip', () => {
    expect(BOOK_TABS).toEqual(['quests', 'news', 'almanac', 'photos', 'inventory', 'personnel', 'purse', 'ship', 'villages']); expect(bookTabName('photos')).toBe('Photos')
    expect(stepBookTab(2, 1)).toBe(3); expect(stepBookTab(8, 1)).toBe(0)
    const strip = { x: 0, y: 0, w: 640, h: 40 }, r = bookTabRects(strip)
    expect(r.length).toBe(9); expect(bookTabAt(strip, r[3]!.x + 2, 5)).toBe(3)
  })
  it('rows: a row per photo newest first (id photo:<key>, the subject as its label), then Close; empty: a greyed line and Close; loading says so', () => {
    const rows = shelfRows([{ key: 'lh:0', name: 'A lighthouse', order: 0 }, { key: 'v:1', name: "Gale's End", order: 1 }])
    expect(rows.map((r) => r.id)).toEqual(['photo:v:1', 'photo:lh:0', 'close']); expect(rows.map((r) => r.label).slice(0, 2)).toEqual(["Gale's End", 'A lighthouse'])
    expect(rows.every((r) => r.enabled)).toBe(true); expect(rows[0]).toMatchObject({ kind: 'photo', photo: 'v:1' })
    const withShort = [{ key: 'lh:0', name: 'A lighthouse near Saltwick', short: 'Lighthouse · Saltwick', order: 0 }, { key: 'v:1', name: "Gale's End", order: 1 }]
    expect(shelfRows(withShort, true, true).map((r) => r.label).slice(0, 2)).toEqual(["Gale's End", 'Lighthouse · Saltwick']); expect(shelfRows(withShort).map((r) => r.label).slice(0, 2)).toEqual(["Gale's End", 'A lighthouse near Saltwick'])
    const none = shelfRows([]); expect(none.map((r) => r.id)).toEqual(['none', 'close']); expect(none[0]!.enabled).toBe(false); expect(none[0]!.label).toMatch(/no photos/i)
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
    expect(src).toMatch(/function onPhotoTaken\(key: SubjectKey\): void \{[^]*?requestPhotoCapture\(\(blob\) => \{ if \(blob\) void photoStore\.put\(seed, key,/)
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
    expect(db.rows.get('1|roll:1')!.name).toBe('A view near Saltwick')
  })
  it('free photos share the cap of 40 with the others: the oldest goes first, a roll photo too', async () => {
    const db = fake(), store = makeStore(db)
    for (let i = 0; i < 40; i++) await store.put(1, ROLL_NEW, `v${i}`, blob(`${i}`))
    await store.put(1, 'lh:0', 'L', blob('x'))
    const ks = keys(db)
    expect(ks.length).toBe(40); expect(ks[0]).toBe('lh:0'); expect(ks).not.toContain('roll:1'); expect(ks).toContain('roll:40')
    await store.put(1, ROLL_NEW, 'next', blob('y')) // (the counter goes on past the dropped ones)
    expect(keys(db)[0]).toBe('roll:41')
  })
})
