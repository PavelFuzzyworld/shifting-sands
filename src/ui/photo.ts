// The shutter's white flash (Q660 S1b; Q678: the photo panel is gone, the flash stays: it is drawn over the spyglass and everything else, also after the glass closes).
import { Color, drawRect, vec2 } from 'littlejsengine'

/** The white flash (alpha 0..1) over the whole screen. */
export function drawFlash(w: number, h: number, alpha: number): void {
  if (alpha > 0.01) drawRect(vec2(w / 2, h / 2), vec2(w, h), new Color(1, 1, 1, Math.min(1, alpha)), 0, false, true)
}
