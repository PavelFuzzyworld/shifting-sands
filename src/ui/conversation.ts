// The conversation screen (Q469 / Q470): the Kenney RPG look of the village menu and the ship's book (src/ui/kit.ts THEMES.rpg). The speaker's window at the left (src/ui/portrait.ts),
// a brown speech panel beside it with the line typing out in a beige inset, a blinking arrow when there is more, the player's reply as a wooden button at the bottom right of the panel
// (with the Cross glyph beside it on a pad), and the pad / key footer. Where things go: src/sim/talkLayout.ts. The state: src/sim/conversation.ts.
import type { PadFamily } from '../input/padLayouts.ts'
import { talkFooter } from '../input/bindings.ts'
import { talkText } from '../content/talk.ts'
import { canShowAll, lineOf, nodeOf, replySpec, type TalkState } from '../sim/conversation.ts'
import { talkLayout, textRoom, type TalkLayout } from '../sim/talkLayout.ts'
import { wrapText, type Rect } from '../sim/uiKit.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { drawSpeaker, type SpeakerView } from './portrait.ts'
import { drawHoldRows } from './holdList.ts'
import { menuFooter } from './villageMenu.ts'
import type { PadSlot } from '../input/bindings.ts'
import { drawInset, drawPadFooter, drawPanel, drawRow, drawSprite, drawTextFooter, drawUiText, measure, THEMES } from './kit.ts'

export interface TalkView {
  state: TalkState
  /** The speaker's window; undefined for a MESSAGE node (Q549: no window, the panel centred). */
  speaker?: SpeakerView
  /** null = keyboard. */
  family: PadFamily | null
  w: number
  h: number
  touch: boolean
  scale?: number
  safe?: Rect
  /** Seconds (any clock): the "more" arrow blinks with it. */
  now: number
  /** Q591 slice 8: the reply hold list (a node with 2..4 choices, at its reply): the focused reply and how far its ring has filled (0..1). */
  menu?: { focus: number; progress: number }
}

/** The wrapped lines of the current line at the size that fits the area (shrinks a little for a long line). */
export function fitLines(text: string, lay: TalkLayout): { lines: string[]; size: number; step: number } {
  const room = textRoom(lay)
  let size = lay.textSize, lines = wrapText(text, room.w, (t) => measure(t, size))
  while (lines.length > Math.max(1, Math.floor(room.lines * lay.textSize / size)) && size > lay.textSize * 0.55) { size *= 0.94; lines = wrapText(text, room.w, (t) => measure(t, size)) }
  return { lines, size, step: lay.lineH * size / lay.textSize } // (the rows step with the size: a shrunk line must not overflow the area)
}

export function drawTalk(v: TalkView): TalkLayout {
  const st = v.state, node = nodeOf(st), withSpeaker = !node.message && !!v.speaker
  const s = v.scale ?? 1, lay = talkLayout(v.w, v.h, v.touch, s, v.safe, withSpeaker, node.choices.length), theme = THEMES.rpg
  if (withSpeaker) drawSpeaker(v.speaker!, lay.portrait, s, v.touch)
  drawPanel(lay.panel, theme, s * (v.touch ? 0.6 : 0.8))
  drawInset(lay.text, theme, s * 0.6)
  // the line, wrapped whole, revealed in proportion to the typing (so words never jump lines while they appear)
  const full = lineOf(st), { lines, size, step } = fitLines(full, lay), total = lines.reduce((a, l) => a + l.length, 0)
  let left = full.length ? Math.round((Math.min(st.shown, full.length) / full.length) * total) : 0
  const tx = lay.text.x + lay.inset, ty = lay.text.y + lay.inset * 0.7 + step / 2
  if (st.phase !== 'choose') {
    lines.forEach((l, i) => { const part = l.slice(0, Math.max(0, left)); left -= l.length; if (part) drawUiText(part, tx, ty + i * step, size, theme.inkInset, 'left') })
  } else lines.forEach((l, i) => drawUiText(l, tx, ty + i * step, size, theme.inkInset, 'left')) // (at the reply the whole last line stays up)
  if (st.phase === 'read' && Math.floor(v.now * 2.5) % 2 === 0) drawSprite(theme.pointer, lay.more.x, lay.more.y, lay.more.size, undefined, theme.inkInset) // "more": a blinking arrow
  if (st.phase === 'choose' && node.choices.length === 1) {
    const c = node.choices[0]!
    drawRow(lay.reply, c.label, c.note, c.enabled === false ? 'disabled' : 'focus', theme, s)
    if (v.family) drawGlyph(padGlyphId(v.family, 'south'), lay.reply.x - 22 * s, lay.reply.y + lay.reply.h / 2, 32 * s, 1)
  }
  const spec = replySpec(st), many = !!spec // (Q591 slice 8: 2..4 replies = the village list's rows; Q679: a press, the ring only on a `hold` reply)
  if (spec) drawHoldRows({ rows: spec.rows, focus: v.menu?.focus ?? -1, progress: v.menu?.progress ?? 0, family: v.family, touch: v.touch, scale: s, rects: { rows: lay.replies } })
  if (lay.footer && !v.touch) {
    const f = lay.footer
    const all = canShowAll(st) // (Q488: 'show all' only while it would change something)
    if (many) { const m = menuFooter({ choose: spec.rows[v.menu?.focus ?? 0]?.choose === 'hold' ? 'hold' : 'press', circle: 'none' }); if (v.family) drawPadFooter(m.pad, v.family, f.cx, f.y, s, theme, f.room); else drawTextFooter(m.keys, f.cx, f.y, s, theme, f.room) }
    else if (v.family) drawPadFooter([['south', st.phase === 'typing' ? talkText('finish') : st.phase === 'choose' ? talkText('reply') : talkText('next')], ...(all ? [['east', talkText('showAll')] as [PadSlot, string]] : []), ['options', talkText('pause')]], v.family, f.cx, f.y, s, theme, f.room)
    else drawTextFooter(talkFooter(all), f.cx, f.y, s, theme, f.room)
  }
  return lay
}
