// The Almanac's pictures (Q576): one per entry, the same for every player, baked at BUILD time from the game itself (tools/bake-almanac.mjs, tools/almanacPictures.ts) and served at
// assets/almanac/<id>.jpg. Loaded on demand like the speaker portraits (src/ui/portrait.ts): the image, then a texture of our own for the UI. A picture that is missing or not in yet
// is `undefined`, and the entry then shows its text across the full width.
import { TextureInfo, TileInfo, vec2 } from 'littlejsengine'
import type { AlmanacId } from '../content/almanac.ts'

const loaded = new Map<string, HTMLImageElement | 'loading' | 'failed'>()
const tiles = new Map<string, TileInfo>()
/** The default picture's URL. */
export const almanacPictureUrl = (id: string, base: string = import.meta.env.BASE_URL): string => `${base}assets/almanac/${id}.jpg`
/** Starts loading the picture of `id` (a no-op once started). */
export function preloadAlmanacPicture(id: AlmanacId, base?: string): void {
  if (loaded.has(id)) return
  loaded.set(id, 'loading')
  try {
    const img = new Image()
    img.onload = () => loaded.set(id, img)
    img.onerror = () => loaded.set(id, 'failed')
    img.src = almanacPictureUrl(id, base)
  } catch { loaded.set(id, 'failed') }
}
/** THE ONE PLACE a picture comes from: the entry's picture once it is loaded, else undefined (and the load is started). Q577 (the player's own photos from the photography feature / spyglass) will return the player's image HERE when one is set for the entry, and the default otherwise. */
export function almanacPicture(id: AlmanacId): HTMLImageElement | undefined {
  preloadAlmanacPicture(id)
  const v = loaded.get(id)
  return v && typeof v === 'object' ? v : undefined
}
/** The picture as a tile to draw in the UI (made once per image), or undefined while there is none. */
export function almanacPictureTile(id: AlmanacId): TileInfo | undefined {
  const img = almanacPicture(id)
  if (!img) return undefined
  const key = `${id}:${img.src}`
  let t = tiles.get(key)
  if (!t) {
    try { t = new TileInfo(vec2(0, 0), vec2(img.naturalWidth, img.naturalHeight), new TextureInfo(img), 0, 0) } catch { return undefined }
    tiles.set(key, t)
  }
  return t
}
