// Q825: draws the opening's credit cards (the schedule is src/sim/openingCards.ts) over the camera shots, on the main 2D canvas, under the letterbox bars. Where: centred in the lower part of the picture (the jam's tall cabinet: the lower left of a wide screen) (the shot's subject is in the middle of the screen
// and in the upper half: the village, its docks, a ship, the plaza), above the bottom bar; a soft dark pool behind each card keeps it readable on bright sand without a visible box.
// The jam's cabinet is a picture (300 x 404, small: drawn at most 34 % of the screen's height, never enlarged past its own pixels times the device ratio), the engine's logo is drawn live (src/ui/engineLogo.ts), the title is Special Elite in cream with a soft dark shadow (the store logo's recipe, tools/store-shots.mjs).
import { mainContext } from 'littlejsengine'
import { OPENING_CARD_TEXT } from '../content/openingCards.ts'
import { GAME_OFF_IMAGE, type CardNow } from '../sim/openingCards.ts'
import { drawEngineLogo } from './engineLogo.ts'
import { titleFont } from './fonts.ts'

let cabinet: HTMLImageElement | undefined
/** Starts loading the jam's logo (call when the opening begins). */
export function preloadOpeningCards(base: string = import.meta.env.BASE_URL): void {
  if (cabinet || !GAME_OFF_IMAGE) return
  try { const img = new Image(); img.src = `${base}assets/intro/game-off-cabinet.png`; cabinet = img } catch { /* the text card is drawn */ }
}

/** The title's text, in the title font: cream, a soft dark shadow and a thin brown halo (as the Steam library logo). */
function drawTitleText(x: CanvasRenderingContext2D, text: string, cx: number, cy: number, px: number, a: number): void {
  x.save()
  x.globalAlpha *= a
  x.font = `400 ${px}px ${titleFont()}`
  x.textAlign = 'center'; x.textBaseline = 'middle'
  try { (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(px * 0.02).toFixed(2)}px` } catch { /* none */ }
  x.fillStyle = '#fff3d6'
  const sh = (blur: number, dy: number, col: string): void => { x.shadowColor = col; x.shadowBlur = blur; x.shadowOffsetY = dy; x.fillText(text, cx, cy) }
  sh(Math.max(4, px * 0.18), Math.max(2, px * 0.06), 'rgba(0,0,0,.75)')
  sh(Math.max(3, px * 0.09), 0, 'rgba(58,36,16,.8)')
  x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetY = 0
  x.fillText(text, cx, cy)
  x.restore()
}

/** Draws `card` on a W x H canvas; `barH` = the height of one letterbox bar (px). */
export function drawOpeningCard(card: CardNow, W: number, H: number, barH: number): void {
  const x = mainContext, a = card.alpha, side = card.kind === 'gameOff' && W > H * 1.2, cx = side ? W * 0.2 : W / 2, cy = H * (side ? 0.66 : 0.7) // (the tall cabinet goes to the lower left on a wide screen: shot 1's village sits in the middle)
  if (a <= 0.002) return
  // the dark pool
  x.save()
  const r = Math.min(W * 0.5, H * 0.45), g = x.createRadialGradient(cx, cy, 0, cx, cy, r)
  g.addColorStop(0, `rgba(10,6,2,${(0.5 * a).toFixed(3)})`); g.addColorStop(1, 'rgba(10,6,2,0)')
  x.fillStyle = g; x.fillRect(cx - r, cy - r, 2 * r, 2 * r)
  x.restore()
  const room = Math.max(40, Math.min(H * 0.34, (H - barH) - cy + H * 0.15)) // (the picture's height: 34 % of the screen, less on a squat screen)
  if (card.kind === 'gameOff') {
    if (GAME_OFF_IMAGE && cabinet?.complete && cabinet.naturalWidth > 0) {
      const h = Math.min(room, W * 0.5 * cabinet.naturalHeight / cabinet.naturalWidth), w = h * cabinet.naturalWidth / cabinet.naturalHeight
      x.save(); x.globalAlpha *= a; x.imageSmoothingQuality = 'high'; x.drawImage(cabinet, cx - w / 2, cy - h / 2, w, h); x.restore()
    } else if (!GAME_OFF_IMAGE) drawTitleText(x, OPENING_CARD_TEXT.gameOff, W / 2, cy, Math.min(W * 0.8 / 7.5, H * 0.1, 90), a)
  } else if (card.kind === 'littlejs') {
    const draw = Math.min(1, card.t / 1.4), p = draw * draw * (3 - 2 * draw) // (the lines draw themselves in over the first 1.4 s, then it stays)
    drawEngineLogo(x, W / 2, cy, Math.min(room / 70, (W * 0.6) / 80, 6), p, a)
  } else {
    const em = 0.62 * OPENING_CARD_TEXT.title.length // (Special Elite's letters are about 0.62 em wide)
    drawTitleText(x, OPENING_CARD_TEXT.title, W / 2, cy, Math.min(H * 0.16, (W * 0.9) / em, 120), a)
  }
}
