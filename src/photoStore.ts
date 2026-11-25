// Q660 slice S1c: the kept photos in IndexedDB (browser code, like src/mapStore.ts), keyed per world seed. ONE photo per subject (a retake replaces it, once the player chose it, Q674; free `roll:` photos are never replaced, Q678), at most `TUNING.photo.max` subject photos per world (a safety net) and `TUNING.photo.rollMax` free ones (Q676: past that a free photo is refused: `put` answers false; nothing is dropped), stored as {seed, key, name, order, blob}: `order` is a counter, NOT a time.
// The logic (src/sim/photoShelf.ts) is pure; the IndexedDB calls sit behind the thin `PhotoDb` adapter so a test can use a fake. EVERYTHING is wrapped: with no IndexedDB (a private window, blocked storage) the game works and the photo is just not kept.
import { ROLL_NEW, newestFirst, nextRollKey, planPut, type ShelfPhoto } from './sim/photoShelf.ts'

export interface PhotoRec extends ShelfPhoto { seed: number; blob: Blob }
/** The store behind the logic: every call may reject (the logic swallows it). */
export interface PhotoDb {
  all(seed: number): Promise<PhotoRec[]>
  put(rec: PhotoRec): Promise<void>
  del(seed: number, keys: readonly string[]): Promise<void>
  clear(seed: number): Promise<void>
}
export interface PhotoStore {
  /** False without a database, or once opening it has failed (nothing is kept). */
  readonly available: boolean
  /** Stores a photo: a retake replaces the old one (subject photos past the safety cap: the oldest go). `key` ROLL_NEW stores a FREE photo under the next `roll:<n>` (Q678: never a replacement; Q676: false, nothing stored, when the roll is full). False when it could not be kept. */
  put(seed: number, key: string, name: string, blob: Blob, short?: string): Promise<boolean>
  /** The photos of a world, newest first (with their pictures); none on any failure. */
  list(seed: number): Promise<PhotoRec[]>
  /** Q676: deletes the photo `key` of a world (the Logbook's Delete this photo). False when the store failed. */
  del(seed: number, key: string): Promise<boolean>
  /** Forgets a world's photos (New game). */
  clear(seed: number): Promise<boolean>
}

/** The store's logic over `db`. Every put and clear runs through ONE promise chain (two photos taken quickly, or a New game while a photo is being kept, never interleave their read-plan-write); `available` is false while the last call failed with the database (a failed open); a later call that works (the adapter reopens) makes it true again. */
export function makeStore(db: PhotoDb | undefined): PhotoStore {
  let chain: Promise<unknown> = Promise.resolve(), failed = false
  const serial = <T>(f: () => Promise<T>): Promise<T> => { const r = chain.then(f, f); chain = r.then(() => undefined, () => undefined); return r }
  return {
    get available() { return !!db && !failed },
    put: (seed, key, name, blob, short) => serial(async () => {
      if (!db) return false
      try {
        const have = await db.all(seed), at = key === ROLL_NEW ? nextRollKey(have) : key, plan = planPut(have, at)
        if (plan.refused) return false // (Q676: the roll is full: nothing stored, nothing dropped; the database is fine)
        await db.put({ seed, key: at, name, order: plan.order, blob, ...(short ? { short } : {}) })
        const drop = plan.drop.filter((k) => k !== at) // (the replaced photo's record is overwritten by the put: same key)
        if (drop.length) await db.del(seed, drop)
        failed = false; return true
      } catch { failed = true; return false }
    }),
    async list(seed) {
      if (!db) return []
      try { await chain; const all = await db.all(seed); failed = false; return newestFirst(all) } catch { failed = true; return [] }
    },
    del: (seed, key) => serial(async () => {
      if (!db) return false
      try { await db.del(seed, [key]); failed = false; return true } catch { failed = true; return false }
    }),
    clear: (seed) => serial(async () => {
      if (!db) return false
      try { await db.clear(seed); failed = false; return true } catch { failed = true; return false }
    }),
  }
}

const DB_NAME = 'shifting-sands-photos', STORE = 'photos'
const wrap = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error ?? new Error('indexeddb')) })
const done = (t: IDBTransaction): Promise<void> => new Promise((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error ?? new Error('indexeddb')); t.onabort = () => fail(t.error ?? new Error('indexeddb aborted')) })
/** The IndexedDB adapter (undefined where there is none or opening it throws). The database opens on the first call. */
function idbAdapter(): PhotoDb | undefined {
  let open: Promise<IDBDatabase> | undefined
  try { if (typeof indexedDB === 'undefined') return undefined } catch { return undefined }
  const db = (): Promise<IDBDatabase> => open ??= new Promise<IDBDatabase>((ok, fail) => {
    const r = indexedDB.open(DB_NAME, 1)
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: ['seed', 'key'] }); s.createIndex('seed', 'seed') }
    r.onsuccess = () => {
      const d = r.result
      d.onversionchange = () => { d.close(); open = undefined } // (another tab upgrades the database: let go of it, the next call reopens)
      d.onclose = () => { open = undefined } // (the browser closed it: the next call reopens)
      ok(d)
    }
    r.onerror = () => fail(r.error ?? new Error('indexeddb'))
    // (onblocked is not final: the open waits for the other tab and still ends in onsuccess or onerror)
  }).catch((e) => { open = undefined; throw e }) // (a failed open is not remembered: the next call tries again)
  return {
    async all(seed) { const d = await db(); return wrap(d.transaction(STORE).objectStore(STORE).index('seed').getAll(IDBKeyRange.only(seed))) as Promise<PhotoRec[]> },
    async put(rec) { const t = (await db()).transaction(STORE, 'readwrite'); t.objectStore(STORE).put(rec); await done(t) },
    async del(seed, keys) { const t = (await db()).transaction(STORE, 'readwrite'); for (const k of keys) t.objectStore(STORE).delete([seed, k]); await done(t) },
    async clear(seed) { const t = (await db()).transaction(STORE, 'readwrite'), s = t.objectStore(STORE); s.index('seed').openKeyCursor(IDBKeyRange.only(seed)).onsuccess = (e) => { const c = (e.target as IDBRequest<IDBCursor | null>).result; if (c) { s.delete(c.primaryKey); c.continue() } }; await done(t) }, // (one transaction: the keys are read and deleted in it)
  }
}
/** The game's store (IndexedDB, or nothing where there is none). */
export const photoStore: PhotoStore = makeStore(idbAdapter())
