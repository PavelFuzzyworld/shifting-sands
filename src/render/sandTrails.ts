// The sand trails' view (Q285): each terrain chunk with a furrow gets a 128 x 128 texture that multiplies the ground colour
// (white = untouched), set as the chunk's tileInfo, so it follows slopes and takes the lighting for free. Textures are pooled (the bookkeeping is
// src/sim/sandTrailBook.ts, which is pure and tested); a texture the full pool cannot take back is freed on the GPU.
import { TextureInfo, TileInfo, vec2, type HeightMap } from 'littlejsengine'
import { TRAIL_RES, ageChunk, trailBytes, type Trails } from '../sim/sandTrails.ts'
import { TrailBook } from '../sim/sandTrailBook.ts'
import { TUNING } from '../sim/tuning.ts'

export interface SandTrailsView {
  /** A terrain chunk was built / is about to be destroyed. The caller detaches (or resets) before it destroys a height map. */
  attach(cx: number, cz: number, hm: HeightMap): void
  detach(cx: number, cz: number): void
  /** Once per frame: textures for chunks with furrows, uploads of the changed ones (at most 2 per frame). */
  update(): void
  /** Every chunk detached and its texture back: a scene change or a world rebuild (the chunks are attached again as they are built). */
  reset(): void
}

const POOL_MAX = 16
const MAX_UPLOADS = 2
const MIN_GAP = 0.2 // s between uploads of one chunk

export function makeSandTrailsView(t: Trails): SandTrailsView {
  const bytes = new Uint8Array(TRAIL_RES * TRAIL_RES * 4)
  let round = 0
  const now = (): number => performance.now() / 1000
  const book = new TrailBook<HeightMap, TextureInfo>({
    create: () => {
      const c = document.createElement('canvas')
      c.width = c.height = TRAIL_RES
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, TRAIL_RES, TRAIL_RES)
      return new TextureInfo(c, true, false, false)
    },
    bind: (hm, tex) => { hm.tileInfo = tex ? new TileInfo(vec2(), tex.size, tex, 0, 0) : undefined },
    free: (tex) => tex.destroyWebGLTexture(),
  }, POOL_MAX)

  const upload = (key: string, e: { tex?: TextureInfo; version: number; at: number }): void => {
    const c = t.chunks.get(key)
    if (!c || !e.tex) return
    e.tex.updateData(trailBytes(c, bytes), 0, 0, TRAIL_RES, TRAIL_RES)
    e.version = c.version
    e.at = now()
  }

  return {
    attach(cx, cz, hm) { book.attach(`${cx},${cz}`, hm) },
    detach(cx, cz) { book.detach(`${cx},${cz}`) },
    update() {
      let uploads = 0
      const list = book.list()
      for (const [key, e] of list) {
        const c = t.chunks.get(key)
        if (!c) { if (e.tex) book.release(e); continue }
        if (uploads >= MAX_UPLOADS || now() - e.at < MIN_GAP) continue
        book.texture(e)
        if (c.version !== e.version) { upload(key, e); uploads++ }
      }
      // Round robin: one chunk per frame whose furrow has aged since its last upload.
      if (list.length && uploads < MAX_UPLOADS) {
        const [key, e] = list[round++ % list.length]!
        const c = t.chunks.get(key)
        if (c && e.tex && now() - e.at > TUNING.fx.trailRefresh) { ageChunk(t, c); if (t.chunks.has(key)) upload(key, e) }
      }
    },
    reset() { book.clear() },
  }
}
