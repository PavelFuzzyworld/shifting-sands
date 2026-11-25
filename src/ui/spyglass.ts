// The spyglass's screen (Q677, src/sim/spyglass.ts): the frozen world seen through a round glass: near-black outside the circle with a soft inner rim, a thin brass ring, a crosshair with a gap in the middle and a reticle ring, the magnification at the lower right and, under the middle, the name of what is
// centred (its distance, for a pirate ship its crew's skills and traits). A 2D overlay only: it is never in the 3D picture of a photo (src/photoCapture.ts takes the WebGL canvas). On a desktop a footer names the keys (or the pad's buttons) at the bottom edge.
import { Color, mainContext } from 'littlejsengine'
import { glassFooter, glassFooterItems } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import type { GlassLayout } from '../sim/spyglass.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { drawUiText, measure } from './kit.ts'

const CREAM = new Color(1, 0.95, 0.8, 1), PALE = new Color(0.9, 0.87, 0.78, 0.92), FOOT = new Color(0.92, 0.9, 0.84, 0.8)
export interface GlassView {
  W: number
  H: number
  k: number
  layout: GlassLayout
  /** The magnification as it reads ('3x'). */
  zoomLabel: string
  /** What is in the middle: the name and distance, then (a pirate ship) the crew's skills and its traits. Empty = nothing is named. */
  lines: readonly string[]
  touch: boolean
  /** A camera is aboard (Q678): the footer names the photo button. */
  camera: boolean
  family: PadFamily | null
  /** Q674: the retake panel is up: its own footer shows, not the glass's. */
  choosing?: boolean
}

export function drawSpyglass(v: GlassView): void {
  const { W, H, k, layout: L } = v, c = mainContext
  c.save()
  c.fillStyle = 'rgba(3,3,4,0.97)' // outside the circle: the glass's dark barrel
  c.beginPath(); c.rect(0, 0, W, H); c.arc(L.cx, L.cy, L.r, 0, Math.PI * 2); c.fill('evenodd')
  const g = c.createRadialGradient(L.cx, L.cy, L.r * 0.94, L.cx, L.cy, L.r) // the soft inner rim: the picture darkens toward the edge
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)')
  c.fillStyle = g; c.beginPath(); c.arc(L.cx, L.cy, L.r, 0, Math.PI * 2); c.fill()
  c.strokeStyle = 'rgba(184,144,72,0.9)'; c.lineWidth = Math.max(2, 3 * k) // the brass ring
  c.beginPath(); c.arc(L.cx, L.cy, L.r, 0, Math.PI * 2); c.stroke()
  const gap = L.reticle * 0.4, reach = L.r * 0.95 // the crosshair: thin dark lines with a gap in the middle, and the reticle's ring (what is inside it is named)
  c.strokeStyle = 'rgba(8,8,8,0.6)'; c.lineWidth = Math.max(1, 1.2 * k)
  c.beginPath()
  c.moveTo(L.cx - reach, L.cy); c.lineTo(L.cx - gap, L.cy); c.moveTo(L.cx + gap, L.cy); c.lineTo(L.cx + reach, L.cy)
  c.moveTo(L.cx, L.cy - reach); c.lineTo(L.cx, L.cy - gap); c.moveTo(L.cx, L.cy + gap); c.lineTo(L.cx, L.cy + reach)
  c.stroke()
  c.strokeStyle = 'rgba(8,8,8,0.55)'; c.lineWidth = Math.max(2, 2.4 * k); c.beginPath(); c.arc(L.cx, L.cy, L.reticle, 0, Math.PI * 2); c.stroke()
  c.strokeStyle = 'rgba(255,240,200,0.6)'; c.lineWidth = Math.max(1, 1.2 * k); c.beginPath(); c.arc(L.cx, L.cy, L.reticle, 0, Math.PI * 2); c.stroke()
  c.restore()
  drawUiText(v.zoomLabel, L.zoom.x, L.zoom.y, Math.max(14, 20 * k), CREAM, 'right', 3)
  if (!v.choosing) v.lines.forEach((t, i) => { // (Q674: not under the retake panel)
    const size = L.line * (i === 0 ? 1.05 : 0.9), s = Math.min(size, size * L.name.w / Math.max(1, measure(t, size)))
    drawUiText(t, L.name.x, L.name.y + i * L.line * 1.15, s, i === 0 ? CREAM : PALE, 'center', 3)
  })
  if (!v.touch && !v.choosing) footer(v)
}

/** The hint line at the bottom edge: the pad's buttons (when a pad is connected) or the keys. */
function footer(v: GlassView): void {
  const k = v.k, y = v.H - 11 * k, size = Math.max(11, 13 * k)
  if (v.family) {
    const its = glassFooterItems(v.camera), gs = 22 * k, gap = 4 * k, sp = 12 * k
    const ws = its.map(([, t]) => gs + gap + measure(t, size)), total = ws.reduce((a, b) => a + b, 0) + sp * (its.length - 1)
    let x = v.W / 2 - total / 2
    its.forEach(([slot, t], i) => { drawGlyph(padGlyphId(v.family!, slot), x + gs / 2, y, gs, 1); drawUiText(t, x + gs + gap, y, size, FOOT, 'left', 2); x += ws[i]! + sp })
  } else drawUiText(glassFooter(v.camera).replace(/ {3,}/g, '  |  '), v.W / 2, y, size, FOOT, 'center', 2)
}
