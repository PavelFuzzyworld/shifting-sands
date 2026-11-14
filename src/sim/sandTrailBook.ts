// The sand-trail view's bookkeeping, without GL (so it can be tested): which terrain chunk holds which height map and which texture, and the pool of
// textures handed back. The view (src/render/sandTrails.ts) supplies the hooks that touch the height map and the GPU. Every height map must be detached
// (or the book cleared) before it is destroyed: a detached entry is gone, so nothing is ever bound to a destroyed height map.

export interface BookHooks<H, T> {
  /** A new texture (a canvas the size of the furrow grid). */
  create(): T
  /** Puts the texture on the height map (undefined = plain ground). */
  bind(hm: H, tex: T | undefined): void
  /** The texture is dropped for good (the pool is full): frees its GPU memory. */
  free(tex: T): void
}

export interface BookEntry<H, T> {
  hm: H
  tex?: T
  /** The furrow version last uploaded to the texture (-1 = never). */
  version: number
  /** Time of the last upload (s). */
  at: number
}

export class TrailBook<H, T> {
  private readonly entries = new Map<string, BookEntry<H, T>>()
  private readonly pool: T[] = []

  constructor(private readonly hooks: BookHooks<H, T>, private readonly poolMax: number) {}

  /** The entries, as a snapshot: safe to release or detach while walking it. */
  list(): [string, BookEntry<H, T>][] { return [...this.entries] }
  get size(): number { return this.entries.size }
  /** Textures waiting in the pool. */
  get pooled(): number { return this.pool.length }
  get(key: string): BookEntry<H, T> | undefined { return this.entries.get(key) }

  /** A chunk's height map was built. A rebuilt chunk (the same key) hands its texture back first. */
  attach(key: string, hm: H): void {
    const old = this.entries.get(key)
    if (old) this.release(old)
    this.entries.set(key, { hm, version: -1, at: 0 })
  }

  /** The chunk's height map is about to be destroyed: its texture goes back and the entry is gone. */
  detach(key: string): void {
    const e = this.entries.get(key)
    if (e) this.release(e)
    this.entries.delete(key)
  }

  /** Every chunk detached (a scene change or a world rebuild). */
  clear(): void {
    for (const e of this.entries.values()) this.release(e)
    this.entries.clear()
  }

  /** The entry's texture: from the pool if there is one, else new. Binds it to the height map. */
  texture(e: BookEntry<H, T>): T {
    if (!e.tex) {
      e.tex = this.pool.pop() ?? this.hooks.create()
      this.hooks.bind(e.hm, e.tex)
      e.version = -1
    }
    return e.tex
  }

  /** Takes the texture off the height map: into the pool if there is room, else freed. The entry stays. */
  release(e: BookEntry<H, T>): void {
    this.hooks.bind(e.hm, undefined)
    if (e.tex) {
      if (this.pool.length < this.poolMax) this.pool.push(e.tex)
      else this.hooks.free(e.tex)
    }
    e.tex = undefined
    e.version = -1
  }
}
