import { describe, expect, it } from 'vitest'
import { TrailBook, type BookHooks } from '../src/sim/sandTrailBook.ts'

// Fake height maps and textures: the hooks record every bind to a destroyed map (which must never happen) and every free.
interface Tex { id: number }
interface Hm { id: number; tex?: Tex; destroyed: boolean }

function rig(poolMax: number) {
  const log = { created: 0, freed: [] as number[], boundWhileDestroyed: [] as number[] }
  const hooks: BookHooks<Hm, Tex> = {
    create: () => ({ id: ++log.created }),
    bind: (hm, tex) => {
      if (hm.destroyed && tex) log.boundWhileDestroyed.push(hm.id)
      hm.tex = tex
    },
    free: (tex) => { log.freed.push(tex.id) },
  }
  const book = new TrailBook<Hm, Tex>(hooks, poolMax)
  const hm = (id: number): Hm => ({ id, destroyed: false })
  /** The view's destroy order: detach first, then the map goes. */
  const destroy = (key: string, h: Hm): void => { book.detach(key); h.destroyed = true }
  return { book, log, hm, destroy }
}

describe('sand-trail texture bookkeeping', () => {
  it('a texture is made on first use, bound to its map, and unbound when the map is detached', () => {
    const { book, log, hm, destroy } = rig(4)
    const h = hm(1)
    book.attach('0,0', h)
    const e = book.get('0,0')!
    expect(e.version).toBe(-1)
    const tex = book.texture(e)
    expect(log.created).toBe(1)
    expect(h.tex).toBe(tex)
    destroy('0,0', h)
    expect(h.tex).toBeUndefined()
    expect(book.get('0,0')).toBeUndefined()
    expect(book.pooled).toBe(1)
  })

  it('a texture handed back is reused for the next map (the pool), not made again', () => {
    const { book, log, hm, destroy } = rig(4)
    const a = hm(1), b = hm(2)
    book.attach('0,0', a)
    const first = book.texture(book.get('0,0')!)
    destroy('0,0', a)
    book.attach('1,0', b)
    expect(book.texture(book.get('1,0')!)).toBe(first)
    expect(log.created).toBe(1)
    expect(book.pooled).toBe(0)
  })

  it('a full pool frees the texture on the GPU instead of keeping it', () => {
    const { book, log, hm, destroy } = rig(1)
    const hs = [hm(1), hm(2), hm(3)]
    hs.forEach((h, i) => { book.attach(`${i},0`, h); book.texture(book.get(`${i},0`)!) })
    expect(log.created).toBe(3)
    destroy('0,0', hs[0]!) // pool: 1 (room for one)
    destroy('1,0', hs[1]!) // full: freed
    destroy('2,0', hs[2]!) // full: freed
    expect(book.pooled).toBe(1)
    expect(log.freed).toEqual([2, 3])
  })

  it('a rebuilt chunk (the same key, a new map) hands its texture back first and starts plain', () => {
    const { book, log, hm } = rig(4)
    const old = hm(1), fresh = hm(2)
    book.attach('0,0', old)
    const tex = book.texture(book.get('0,0')!)
    old.destroyed = true // (the view has already detached it: attach over the key is the rebuild)
    book.attach('0,0', fresh)
    expect(log.boundWhileDestroyed).toEqual([])
    expect(old.tex).toBeUndefined()
    expect(fresh.tex).toBeUndefined()
    expect(book.get('0,0')!.version).toBe(-1)
    expect(book.texture(book.get('0,0')!)).toBe(tex) // (from the pool)
    expect(log.created).toBe(1)
  })

  it('clear() detaches every map: nothing is left to bind, and no destroyed map is touched later', () => {
    const { book, log, hm } = rig(2)
    const hs = [hm(1), hm(2), hm(3)]
    hs.forEach((h, i) => { book.attach(`${i},0`, h); book.texture(book.get(`${i},0`)!) })
    // the world is rebuilt: clear first, then the maps die
    book.clear()
    for (const h of hs) { expect(h.tex).toBeUndefined(); h.destroyed = true }
    expect(book.size).toBe(0)
    expect(book.list()).toEqual([])
    expect(book.pooled).toBe(2)
    expect(log.freed).toEqual([3])
    // a new world attaches fresh maps; the destroyed ones never come back
    book.attach('0,0', hm(4))
    expect(book.list().map(([k]) => k)).toEqual(['0,0'])
    expect(log.boundWhileDestroyed).toEqual([])
  })

  it('release() takes the texture off but keeps the entry (a chunk whose furrow is gone)', () => {
    const { book, hm } = rig(4)
    const h = hm(1)
    book.attach('0,0', h)
    book.texture(book.get('0,0')!)
    book.release(book.get('0,0')!)
    expect(h.tex).toBeUndefined()
    expect(book.get('0,0')).toBeDefined()
    expect(book.pooled).toBe(1)
  })

  it('detaching an unknown key does nothing', () => {
    const { book, log } = rig(4)
    book.detach('9,9')
    expect(book.size).toBe(0)
    expect(log.boundWhileDestroyed).toEqual([])
  })

  it('list() is a snapshot: a detach while walking it is safe', () => {
    const { book, hm, destroy } = rig(4)
    book.attach('0,0', hm(1)); book.attach('1,0', hm(2))
    const seen: string[] = []
    for (const [key, e] of book.list()) { seen.push(key); destroy(key, e.hm) }
    expect(seen).toEqual(['0,0', '1,0'])
    expect(book.size).toBe(0)
  })
})
