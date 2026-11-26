// The UI's picture icons (Q433): Kenney CC0 icons (board-game icons, game icons, crosshair pack, space shooter), copied to public/assets/ui-icons/ by
// tools/copy-assets.mjs, in place of the shapes the code used to draw (so the itch.io AI form can leave "Graphics" unticked: marketing/itch/itchio.md 5b).
// Plain geometry (dots, lines, rings, bars, the route dashes, the ghost's glow) stays drawn in code: it is not a picture.
// Drawn with plain canvas 2D on LittleJS's mainContext (like every other screen-space UI draw here). The white icons are TINTED (any colour) and can get a dark
// OUTLINE (the silhouette drawn black around them); each (icon, colour, size, outline) is baked once into a small canvas and cached. An icon whose image has
// not loaded yet draws nothing (they are tiny and load with the page: preloadIcons at startup).
import { Color, mainContext } from 'littlejsengine'

/** Icon id -> file in public/assets/ui-icons/ (without .png). Keep in step with the ICON_BOARD / ICON_GAME / ICON_CROSSHAIR / ICON_SHOOTER lists in tools/copy-assets.mjs (test/icons.test.ts checks every file is there). */
export const ICON_FILES = {
  house: 'structure_house', // a village (map, minimap, legend)
  person: 'pawn', // a village's traveller is aboard
  statue: 'chess_queen', // Edith's place (Q724: her own icon, a crowned figure on a plinth; the traveller keeps the pawn)
  castle: 'structure_wall', // a rock village
  tower: 'structure_tower', // a lighthouse
  pennant: 'flag_triangle', // a forest post; the loading screen's sail
  flag: 'flag_square', // the waypoint; the battle's sails line
  north: 'direction_n', // the map's north arrow (the N is part of the icon)
  arrow: 'arrowUp', // the player's ship and the wind
  pointer: 'up', // trade ships, pirates, a rim pointer
  warning: 'warning', // pirates seen on a route
  crosshair: 'crosshair036', // the map cursor
  award: 'award', // battle: morale
  gem: 'suit_diamonds', // a find in the sand, once seen (Q440; map, minimap, legend)
  shield: 'shield', // battle: hull
  blast: 'exploding', // battle: guns
  crew: 'pawns', // battle: crew
  bolt: 'bolt_gold', // battle: an Action (coloured: drawn untinted)
  pause: 'pause', // the touch Pause button
  musicOn: 'audioOn', // the music button: a speaker with sound waves (Pavel, Q420: "just a speaker icon")
  steps: 'steps', // the speed bar's thumb (Kenney Cursor Pack; Pavel 2026-11-20)
  musicOff: 'audioOff', // ... and without them (drawn red) when the music is off
  touchButton: 'mc_a_button_circle', // Q709: a touch button's face (Kenney Mobile Controls, Style A: dark, drawn untinted)
  touchButtonDown: 'mc_hl_button_circle_highlight', // ... its ring while a finger is on it (Highlights A, gold)
  stickPad: 'mc_a_joystick_circle_pad_d', // the steer stick's base (it appears where the finger lands)
  stickNub: 'mc_a_joystick_circle_nub_a', // ... and its knob
} as const
export type IconId = keyof typeof ICON_FILES

const images = new Map<IconId, HTMLImageElement>()

/** Starts loading every icon (call once at startup; `base` = import.meta.env.BASE_URL). */
export function preloadIcons(base: string): void {
  if (typeof Image === 'undefined') return
  for (const id of Object.keys(ICON_FILES) as IconId[]) {
    if (images.has(id)) continue
    const img = new Image()
    img.src = `${base}assets/ui-icons/${ICON_FILES[id]}.png`
    images.set(id, img)
  }
}

export interface IconOpts {
  /** Radians, clockwise on screen (0 = as drawn: the arrows point up). */
  angle?: number
  /** 0..1, times the context's alpha. */
  alpha?: number
  /** A dark outline round the icon: its colour (CSS), or false (the default) for none. */
  outline?: string | false
  /** Draw on this context instead of mainContext. */
  ctx?: CanvasRenderingContext2D
}

const cache = new Map<string, HTMLCanvasElement>()
const MAX_CACHED = 400

/** The outline's width in px for an icon `px` across. */
const outlineWidth = (px: number): number => Math.max(1, Math.round(px * 0.07))

/** A canvas `w` x `h` with the image drawn in `colour` (its alpha kept), or the image as it is when `colour` is undefined. */
function tinted(img: HTMLImageElement, w: number, h: number, colour: string | undefined): HTMLCanvasElement {
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const c = cv.getContext('2d')!
  c.drawImage(img, 0, 0, w, h)
  if (colour) { c.globalCompositeOperation = 'source-in'; c.fillStyle = colour; c.fillRect(0, 0, w, h) }
  return cv
}

function baked(id: IconId, colour: string | undefined, px: number, outline: string | false): HTMLCanvasElement | undefined {
  const img = images.get(id)
  if (!img || !img.complete || !img.naturalWidth) return undefined
  const key = `${id}|${colour ?? ''}|${px}|${outline || ''}`
  const hit = cache.get(key)
  if (hit) return hit
  const aspect = img.naturalHeight / img.naturalWidth, w = px, h = Math.max(1, Math.round(px * aspect))
  const o = outline ? outlineWidth(px) : 0
  const cv = document.createElement('canvas')
  cv.width = w + 2 * o; cv.height = h + 2 * o
  const c = cv.getContext('2d')!
  if (outline) {
    const dark = tinted(img, w, h, outline)
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; c.drawImage(dark, o + Math.cos(a) * o, o + Math.sin(a) * o) }
  }
  c.drawImage(tinted(img, w, h, colour), o, o)
  if (cache.size >= MAX_CACHED) cache.clear()
  cache.set(key, cv)
  return cv
}

/** A colour as CSS (a LittleJS Color without its alpha: pass that as `alpha`), or undefined to keep the icon's own colours. */
export const iconColour = (c: Color | string | undefined): string | undefined => c === undefined ? undefined : typeof c === 'string' ? c : c.toString(false)

/** Draws icon `id` centred at (x, y) screen px, `size` px across (its height follows the image), in `colour` (CSS or a LittleJS Color, whose alpha is used;
 *  undefined = the icon's own colours). */
export function drawIcon(id: IconId, x: number, y: number, size: number, colour: Color | string | undefined, o: IconOpts = {}): void {
  const px = Math.max(4, Math.round(size))
  const cv = baked(id, iconColour(colour), px, o.outline ?? false)
  if (!cv) return
  const ctx = o.ctx ?? mainContext, alpha = (o.alpha ?? 1) * (colour instanceof Color ? colour.a : 1)
  if (alpha <= 0) return
  const k = size / px // (sizes are baked whole: scale the last fraction)
  ctx.save()
  ctx.translate(x, y)
  if (o.angle) ctx.rotate(o.angle)
  ctx.globalAlpha *= Math.min(1, alpha)
  ctx.drawImage(cv, -cv.width * k / 2, -cv.height * k / 2, cv.width * k, cv.height * k)
  ctx.restore()
}

/** The screen angle (for IconOpts.angle) that turns an up-pointing icon to point along the screen direction (dx, dy) (y down). */
export const angleTo = (dx: number, dy: number): number => Math.atan2(dx, -dy)
