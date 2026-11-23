// Where the conversation screen's parts go (Q469). PURE (tested at desktop and touch sizes, test/conversation.test.ts); src/ui/conversation.ts draws with it. The speaker's window (the same one
// the village menu has: src/ui/portrait.ts) sits at the left, the speech panel beside it, both on the bottom of the screen so the village stays in view above. Touch: inside the safe area,
// below the top button row (Pause, Skip, Help keep their places), the reply button at least 44 CSS px tall.
import { PORTRAIT_MIN_W, TOUCH_TOP_BAND, type PortraitLayout } from './villageMenu.ts'
import type { Rect } from './uiKit.ts'

export interface TalkLayout {
  portrait: PortraitLayout
  /** The speech panel, the sunken text area inside it, the reply button (bottom right of the panel) and the "more" arrow's centre. */
  panel: Rect
  text: Rect
  /** The one reply's button (with 2..4 replies: the first row of `replies`). */
  reply: Rect
  /** Q591 slice 8: where each reply is (one: [reply]; 2..4: a hold list at the bottom of the panel, one column on desktop, two on touch). */
  replies: Rect[]
  more: { x: number; y: number; size: number }
  /** The pad / key footer's centre x, y and the room it has (desktop only; touch has none: the SKIP button is at the top). */
  footer?: { cx: number; y: number; room: number }
  /** The text's font size and line height (canvas px). */
  textSize: number
  lineH: number
  /** Inner padding of the text area, content padding of the panel. */
  inset: number
  pad: number
}

/** `replies` = the node's choices (1..4): with 2..4 the panel is taller by the extra lines of reply rows (desktop: one column, so 1 more line a reply; touch: two columns), within the screen. */
export function talkLayout(w: number, h: number, touch: boolean, scale = 1, safe?: Rect, speaker = true, replies = 1): TalkLayout {
  const s = scale, gap = speaker ? (touch ? 8 : 12) * s : 0
  const sx = touch && safe ? safe.x : 0, sw = touch && safe ? safe.w : w, sy = touch && safe ? safe.y : 0, sb = touch && safe ? safe.y + safe.h : h
  const ww = !speaker ? 0 : touch ? Math.max(150 * s, Math.min(210 * s, 0.24 * w)) : w >= PORTRAIT_MIN_W * s ? 232 * s : Math.max(150 * s, 0.25 * w)
  const pw = touch ? Math.min(640 * s, sw - 2 * 12 * s - ww - gap) : Math.min(520 * s, w - 2 * 12 * s - ww - gap)
  const x0 = sx + (sw - (ww + gap + pw)) / 2, px = x0 + ww + gap
  const many = replies >= 2, cols = many && touch ? 2 : 1, lines = many ? Math.ceil(replies / cols) : 1
  const pad = (touch ? 10 : 22) * s, btnH = (touch ? 44 : 48) * s, inset = (touch ? 10 : 16) * s, rgap = (touch ? 6 : 8) * s
  const extra = (lines - 1) * (btnH + rgap) // (the panel grows by the extra reply lines, so the text keeps its room where the screen allows)
  const ph = touch ? Math.min(250 * s + extra, sb - (sy + TOUCH_TOP_BAND * s) - 8 * s) : Math.min(300 * s + extra, h - 2 * 16 * s)
  const bottom = sb - (touch ? 8 : 16) * s, y = bottom - ph
  const foot = touch ? 0 : 34 * s
  const panel = { x: px, y, w: pw, h: ph }
  const replyW = Math.min(pw - 2 * pad, (touch ? 220 : 270) * s), base = y + ph - pad - foot - btnH
  let rects: Rect[]
  if (!many) rects = [{ x: px + pw - pad - replyW, y: base, w: replyW, h: btnH }]
  else { // (Q591 slice 8: the replies as a hold list across the panel's inner width, in reading order: left to right, then down)
    const iw = pw - 2 * pad, cw = (iw - (cols - 1) * rgap) / cols, top = base - (lines - 1) * (btnH + rgap)
    rects = Array.from({ length: replies }, (_, i) => ({ x: px + pad + (i % cols) * (cw + rgap), y: top + Math.floor(i / cols) * (btnH + rgap), w: cw, h: btnH }))
  }
  const reply = rects[0]!
  const text = { x: px + pad, y: y + pad, w: pw - 2 * pad, h: reply.y - 8 * s - (y + pad) }
  // portrait window: same top and bottom as the panel
  const wx = x0, pp = (touch ? 6 : 14) * s, plateH = (touch ? 34 : 44) * s
  const win = { x: wx, y, w: ww, h: ph }, box = { x: wx + pp, y: y + pp, w: ww - 2 * pp, h: ph - 2 * pp - plateH - 4 * s }
  const iw = Math.min(box.w, box.h * 0.8), ih = iw / 0.8
  const portrait: PortraitLayout = { win, image: { x: box.x + (box.w - iw) / 2, y: box.y + (box.h - ih) / 2, w: iw, h: ih }, plate: { x: wx + pp, y: y + ph - pp - plateH, w: ww - 2 * pp, h: plateH } }
  const more = { x: text.x + text.w - 14 * s, y: text.y + text.h - 14 * s, size: 18 * s }
  return { portrait, panel, text, reply, replies: rects, more, ...(touch ? {} : { footer: { cx: px + pw / 2, y: y + ph - pad - 10 * s, room: pw - 2 * pad } }), textSize: (touch ? 20 : 24) * s, lineH: (touch ? 26 : 31) * s, inset, pad }
}

/** The room (px) the wrapped text has inside its area: its width and how many lines fit. */
export const textRoom = (l: TalkLayout): { w: number; lines: number } => ({ w: l.text.w - 2 * l.inset, lines: Math.max(1, Math.floor((l.text.h - 2 * l.inset * 0.7) / l.lineH)) })
