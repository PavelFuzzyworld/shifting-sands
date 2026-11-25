// The speaker portrait's window (Q327): the animated atlas frame (src/sim/portraitAnim.ts picks it) in a framed window with the role title and the name under it.
import { Color, TextureInfo, TileInfo, drawTile, vec2 } from 'littlejsengine'
import { PORTRAIT_FRAMES, frameRect } from '../sim/portraitAtlas.ts'
import type { PortraitLayout } from '../sim/villageMenu.ts'
import { drawNine, drawPanel, drawUiText, measure, THEMES } from './kit.ts'
import { portraitUrl } from './uiSprites.ts'

export interface SpeakerView {
  model: string
  /** Atlas frame to show (portraitFrame). */
  frame: number
  title: string
  name: string
  /** Q377: the speaker's job colour (title and name drawn bold in it) and their village's logo (drawn before the title). */
  color?: Color
  logo?: { tile: TileInfo; color: Color }
}

/** The portrait atlases are loaded ON DEMAND (Q316 review: all 11 at engineInit cost ~944 KB of download and ~39 MB of decoded texture, for one window shown at a time): `preloadPortrait(model)` starts the download when a docking is offered or starts, the texture is made when the image is in (a TextureInfo of our own: no engine texture slot, the other indices never move), and until then the window shows its plain inset (the layout is the same, so nothing jumps). */
const loaded = new Map<string, TextureInfo | 'loading' | 'failed'>()
const frames = new Map<string, TileInfo[]>() // model -> one tile per atlas frame, made once when the texture is in (no allocation per frame)
export function preloadPortrait(model: string, base: string = import.meta.env.BASE_URL): void {
  if (loaded.has(model)) return
  loaded.set(model, 'loading')
  try {
    const img = new Image()
    img.onload = () => { try { loaded.set(model, new TextureInfo(img)) } catch { loaded.set(model, 'failed') } }
    img.onerror = () => loaded.set(model, 'failed')
    img.src = portraitUrl(base, model)
  } catch { loaded.set(model, 'failed') }
}
/** Is the portrait of `model` ready to draw? */
export const portraitReady = (model: string): boolean => loaded.get(model) instanceof TextureInfo
function tileOf(model: string, frame: number): TileInfo | undefined {
  let list = frames.get(model)
  if (!list) {
    const info = loaded.get(model)
    if (!(info instanceof TextureInfo) || !info.size.x) return undefined
    list = Array.from({ length: PORTRAIT_FRAMES }, (_, i) => { const r = frameRect(i); return new TileInfo(vec2(r.x, r.y), vec2(r.w, r.h), info, 0, 0) })
    frames.set(model, list)
  }
  return list[Math.max(0, Math.min(PORTRAIT_FRAMES - 1, frame))]
}

const WHITE = new Color(1, 1, 1)
/** Draws the window: panel frame, a dark inset round the picture, the picture, the title and the name (shrunk to fit). `s` = canvas pixels per CSS pixel; `touch` picks the thinner border. */
export function drawSpeaker(v: SpeakerView, lay: PortraitLayout, s: number, touch: boolean): void {
  const theme = THEMES.rpg
  drawPanel(lay.win, theme, s * (touch ? 0.6 : 0.8))
  const i = lay.image, e = 4 * s
  drawNine('rpg.insetDark', { x: i.x - e, y: i.y - e, w: i.w + 2 * e, h: i.h + 2 * e }, s * 0.35)
  preloadPortrait(v.model) // (a no-op once started: the first draw of a window whose docking was not offered first, e.g. the test hook)
  const tile = tileOf(v.model, v.frame)
  if (tile) drawTile(vec2(Math.round(i.x + i.w / 2), Math.round(i.y + i.h / 2)), vec2(Math.round(i.w), Math.round(i.h)), tile, WHITE, 0, false, undefined, false, true)
  const p = lay.plate, room = p.w - 4 * s, ts = (touch ? 11 : 13) * s, ns = (touch ? 13 : 16) * s
  const st = v.color ? 'bold' : '' // (the names are drawn bold when job-coloured: measured so)
  const fit = (text: string, size: number): number => { const w = measure(text, size, undefined, st); return w > room ? size * room / w : size }
  const tf = fit(v.title, ts), ty = p.y + p.h * 0.28, lg = v.logo ? tf * 1.15 : 0
  if (v.logo) drawTile(vec2(Math.round(p.x + p.w / 2 - measure(v.title, tf, undefined, st) / 2 - lg * 0.55), Math.round(ty)), vec2(lg, lg), v.logo.tile, v.logo.color, 0, false, undefined, false, true) // (Q377: the village's logo before the title)
  drawUiText(v.title, p.x + p.w / 2 + lg * 0.1, ty, tf, v.color ?? theme.inkPanel, 'center', Math.max(2, 2 * s), theme.outline, v.color ? 'bold' : '')
  drawUiText(v.name, p.x + p.w / 2, p.y + p.h * 0.72, fit(v.name, ns), v.color ?? theme.inkPanel, 'center', Math.max(2, 2 * s), theme.outline, v.color ? 'bold' : '')
}
