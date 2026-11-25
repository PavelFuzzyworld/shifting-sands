// The shutter's white flash (Q660 S1b; Q678: the photo panel is gone, the flash stays: it is drawn over the spyglass and everything else, also after the glass closes).
import { Color, drawRect, vec2 } from 'littlejsengine'
import { THEMES, drawUiText } from './kit.ts'

/** The white flash (alpha 0..1) over the whole screen. */
export function drawFlash(w: number, h: number, alpha: number): void {
  if (alpha > 0.01) drawRect(vec2(w / 2, h / 2), vec2(w, h), new Color(1, 1, 1, Math.min(1, alpha)), 0, false, true)
}

/** Q674: the retake panel's two captions ('New' / 'Old') centred over each picture's frame (`r` = the picture, `size` = the text size), in the inset's ink. */
export function drawRetakeLabel(text: string, r: { x: number; y: number; w: number }, size: number): void {
  drawUiText(text, r.x + r.w / 2, r.y - size * 0.8, size, THEMES.rpg.inkInset, 'center')
}
