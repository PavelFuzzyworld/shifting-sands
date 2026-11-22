// Controls panel, always on screen at the bottom (C / R3 hides it): the controller's line drawing with each
// button's Kenney glyph on it and a short label per control. Controls that do not work yet are dimmed and marked
// "soon"; a control that is being pressed lights up. Keyboard play gets a compact key list instead.
// Drawing: CC BY 4.0 by xUMR (see padLayouts.ts); glyphs: Kenney Input Prompts (CC0).
import { Color, drawCircle, drawLine, drawRect, drawTextScreen, drawTile, fontDefault, mainCanvasSize, mainContext, textureInfos, tile, vec2 } from 'littlejsengine'
import { KEY_CONTROLS, KEY_DEBUG_CONTROLS, PAD_BATTLE_CONTROLS, PAD_CINEMATIC_CONTROLS, PAD_CONTROLS, PAD_DEBUG_CONTROLS, PAD_DOCK_CONTROLS, PAD_QUESTS_CONTROLS, PAD_REPORT_CONTROLS, PAD_TALK_CONTROLS, padButtonName, type PadSlot } from '../input/bindings.ts'
import { PANEL_LABEL } from '../content/menu.ts'
import { PAD_LAYOUTS, type PadFamily, type PadLayout } from '../input/padLayouts.ts'
import { dpadGlyphId, glyphTexture, padGlyphId, type DpadDir } from './glyphs.ts'

const BLACK = new Color(0, 0, 0)

/** One 64 px glyph centred at (x, y) on screen. */
export function drawGlyph(id: string, x: number, y: number, size: number, alpha: number): void {
  glyph(id, x, y, size, alpha)
}

function glyph(id: string, x: number, y: number, size: number, alpha: number): void {
  const t = glyphTexture(id)
  if (t < 0) return
  drawTile(vec2(x, y), vec2(size), tile(0, vec2(64), t), new Color(1, 1, 1, alpha), 0, false, undefined, false, true)
}

/** Centre of a control on the drawing and the size of its glyph, in drawing units (1000 wide). */
function place(l: PadLayout, slot: PadSlot): { x: number; y: number; size: number; box?: boolean } {
  const dot = (d: { x: number; y: number; r: number }, k = 1.2) => ({ x: d.x, y: d.y, size: d.r * 2 * k })
  switch (slot) {
    case 'dpad': return dot(l.dpad)
    case 'lstick': return dot(l.lstick)
    case 'rstick': return dot(l.rstick)
    case 'north': return dot(l.north)
    case 'east': return dot(l.east)
    case 'west': return dot(l.west)
    case 'south': return dot(l.south)
    case 'share': return { ...dot(l.share, 1.8), size: Math.max(dot(l.share, 1.8).size, 80) }
    case 'options': return { ...dot(l.options, 1.8), size: Math.max(dot(l.options, 1.8).size, 80) }
    case 'l1': return { x: l.l1.x, y: l.l1.y, size: Math.max(90, l.l1.h * 2.6), box: true }
    case 'r1': return { x: l.r1.x, y: l.r1.y, size: Math.max(90, l.r1.h * 2.6), box: true }
    case 'l2': return { x: l.l2.x, y: l.l2.y, size: Math.max(90, l.l2.h * 2.6), box: true }
    case 'r2': return { x: l.r2.x, y: l.r2.y, size: Math.max(90, l.r2.h * 2.6), box: true }
  }
}

/** Q606: `text` split at the space nearest its middle (two lines), or null when it has no space. */
function splitHalf(text: string): [string, string] | null {
  let best = -1
  for (let i = 0; i < text.length; i++) if (text[i] === ' ' && (best < 0 || Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2))) best = i
  return best < 0 ? null : [text.slice(0, best), text.slice(best + 1)]
}

/** The size (at most `fs`, at least 11) at which `text` in the default font fits `room` px. */
function fitLabel(text: string, fs: number, room: number): number {
  mainContext.font = `${fs}px ${fontDefault}`
  const w = mainContext.measureText(text).width
  return w <= room ? fs : Math.max(11, fs * room / w)
}

/** Q606: a box (canvas px) to draw the diagram into, inside the pause menu's panel, instead of across the bottom of the screen. */
export type PanelBox = { x: number; y: number; w: number; h: number }

function drawPad(family: PadFamily, pressed: (slot: PadSlot) => boolean, dpadDir: () => DpadDir | null, W: number, H: number, debug: boolean, report = false, dock?: 'cinematic' | 'menu' | 'quests' | 'battle' | 'talk', label = true, box?: PanelBox): void {
  const l = PAD_LAYOUTS[family]
  const margin = 190 // keeps clear of the wind compass (left) and the speed readout (right)
  const labelH = box && label && !report ? Math.max(18, Math.min(30, box.h * 0.09)) : 0 // (in a box the 'Regular / Debug controls' heading takes the top strip)
  const side = box ? Math.min(380, box.w * 0.3) : 225 // (the room each side of the drawing for the labels)
  const above = box ? Math.max(0, ...(['l1', 'r1', 'l2', 'r2'] as const).map((k) => { const p = place(l, k); return p.size / 2 - p.y })) : 0 // (in a box: how far the shoulder-button markers reach above the drawing, layout units; room is kept so they clear the heading)
  const u = box ? Math.max(0.12, Math.min((box.h - labelH - 24) / (l.height + above + 30), (box.w - 2 * side) / 1000)) : Math.max(0.22, Math.min((0.4 * H) / (l.height + 60), (W - 2 * margin - 2 * 200) / 1000))
  const artW = 1000 * u, artH = l.height * u, cx = box ? box.x + box.w / 2 : W / 2
  const left = cx - artW / 2, top = box ? box.y + labelH + 12 + above * u + (box.h - labelH - 24 - artH - above * u) / 2 : H - 16 - artH
  const edgeL = box ? box.x + 8 : 12, edgeR = box ? box.x + box.w - 8 : W - 12 // (where a label must stop)
  // A dark backdrop so the white line drawing and the labels read on pale sand (in a box: the whole box, on the panel).
  if (box) drawRect(vec2(cx, box.y + box.h / 2), vec2(box.w, box.h), new Color(0.04, 0.05, 0.09, 0.55), 0, false, true)
  else drawRect(vec2(W / 2, top + artH / 2 - 14), vec2(artW + 2 * 225, artH + 90 * u + 28), new Color(0.04, 0.05, 0.09, 0.4), 0, false, true)
  const art = glyphTexture(`art:${family}`)
  if (art >= 0) drawTile(vec2(left + artW / 2, top + artH / 2), vec2(artW, artH), tile(0, textureInfos[art]!.size, art), new Color(1, 1, 1, 0.95), 0, false, undefined, false, true)
  const px = (x: number) => left + x * u, py = (y: number) => top + y * u
  const rows = (debug ? PAD_DEBUG_CONTROLS : report ? PAD_REPORT_CONTROLS : dock === 'cinematic' ? PAD_CINEMATIC_CONTROLS : dock === 'menu' ? PAD_DOCK_CONTROLS : dock === 'talk' ? PAD_TALK_CONTROLS : dock === 'quests' ? PAD_QUESTS_CONTROLS : dock === 'battle' ? PAD_BATTLE_CONTROLS : PAD_CONTROLS).map((c) => {
    const p = place(l, c.slot)
    return { c, x: px(p.x), y: py(p.y), size: Math.max(24, p.size * u), left: p.x < 500 }
  })
  const fs = box ? Math.max(11, Math.min(26, box.h / 16)) : Math.max(14, Math.min(20, 52 * u))
  if (!report && label) bigLabel(debug ? PANEL_LABEL.debugPad.replace('{button}', padButtonName('l1', family)) : PANEL_LABEL.regular, cx, box ? box.y + 6 + labelH / 2 : top - 40 * Math.max(0.6, u * 3), box ? labelH : Math.max(24, Math.min(40, 80 * u)), debug)
  for (const side of [true, false]) {
    const list = rows.filter((r) => r.left === side).sort((a, b) => a.y - b.y || (side ? a.x - b.x : b.x - a.x))
    const span = box ? Math.max(artH, box.h - labelH - 20 - fs) : artH + 30 * u, step = Math.min(fs * 1.7, span / Math.max(1, list.length - 1)), first = (box ? box.y + labelH + 10 + (box.h - labelH - 20) / 2 : top + artH / 2) - ((list.length - 1) * step) / 2
    list.forEach((r, i) => {
      const a = r.c.works ? 1 : 0.4
      const ty = first + i * step, tx = side ? left - 14 : left + artW + 14
      drawLine(vec2(r.x, r.y), vec2(tx, ty), 2, new Color(1, 1, 1, 0.4 * a), vec2(), 0, false, true)
      // The button's own glyph (the same picture as on the controller drawing) sits between the leader line's end and the text, as tall as the text is wide-spaced; the text shrinks to the room that is left. No glyph texture: the button's name in text instead.
      const id = padGlyphId(family, r.c.slot), hasGlyph = glyphTexture(id) >= 0, gs = hasGlyph ? fs * 1.6 : 0, edge = 6 + (hasGlyph ? gs + 5 : 0)
      const text = `${hasGlyph ? '' : `${padButtonName(r.c.slot, family)}: `}${r.c.label}${r.c.works ? '' : ' (soon)'}`, room = (side ? tx - edgeL : edgeR - tx) - edge // (each label shrinks to fit between the glyph and the screen edge, never under 11 px)
      if (hasGlyph) glyph(id, tx + (side ? -(6 + gs / 2) : 6 + gs / 2), ty, gs, a)
      const one = fitLabel(text, fs, room), half = box && one < fs * 0.8 ? splitHalf(text) : null, cutSize = half ? Math.max(10, Math.min(fitLabel(half[0], fs, room), fitLabel(half[1], fs, room), step / 2.2)) : 0, cut = half && cutSize > one ? half : null // (two lines only when that is bigger) // Q606: in the menu's box a long label goes on two lines rather than shrinking to a crumb
      if (cut) { const size = cutSize; cut.forEach((t, k) => drawTextScreen(t, vec2(tx + (side ? -edge : edge), ty + (k - 0.5) * size * 1.05), size, new Color(1, 1, 1, a), 3, BLACK, side ? 'right' : 'left')) }
      else drawTextScreen(text, vec2(tx + (side ? -edge : edge), ty), one, new Color(1, 1, 1, a), 3, BLACK, side ? 'right' : 'left')
    })
  }
  for (const r of rows) {
    const on = r.c.works && pressed(r.c.slot)
    // The d-pad lights only the pressed arm (red); the other controls get a yellow ring.
    if (r.c.slot === 'dpad') {
      const d = dpadDir()
      glyph(d && r.c.works ? dpadGlyphId(family, d) : padGlyphId(family, 'dpad'), r.x, r.y, r.size, r.c.works ? 1 : 0.3)
      continue
    }
    if (on) drawCircle(vec2(r.x, r.y), r.size * 1.35, new Color(1, 0.85, 0.25, 0.45), 3, new Color(1, 0.9, 0.4, 0.95), false, true)
    glyph(padGlyphId(family, r.c.slot), r.x, r.y, r.size, r.c.works ? (on ? 1 : 0.9) : 0.3)
  }
}

/** The big label over the controls panel naming which set it shows (regular / debug): debug in yellow. */
function bigLabel(text: string, x: number, y: number, size: number, debug: boolean): void {
  drawTextScreen(text, vec2(x, y), size, debug ? new Color(1, 0.8, 0.3) : new Color(1, 1, 1), Math.max(3, size / 8), BLACK, 'center')
}

function drawKeys(W: number, H: number, debug: boolean, label = true, box?: PanelBox): void {
  const list = debug ? KEY_DEBUG_CONTROLS : KEY_CONTROLS
  const cols = 2, per = Math.ceil(list.length / cols)
  if (box) { drawKeysInBox(list, per, debug, label, box); return }
  const s = Math.max(0.7, Math.min(1, H / 800))
  const step = 38 * s, colW = 440 * s, cx = W / 2, top = H - 24 - per * step
  drawRect(vec2(W / 2, top - 6 * s + (per * step + 12 * s) / 2), vec2(colW * cols + 30 * s, per * step + 16 * s), new Color(0.03, 0.04, 0.07, 0.45), 0, false, true)
  if (label) bigLabel(debug ? PANEL_LABEL.debugKeys : PANEL_LABEL.regular, cx, top - 22 * s, 30 * s, debug)
  list.forEach((k, i) => {
    const col = Math.floor(i / per), row = i % per
    const a = k.works ? 1 : 0.4, y = top + row * step + step / 2, gx = cx - colW + col * colW + 24 * s
    k.glyphs.forEach((g, j) => glyph(g, gx + j * 36 * s, y, 32 * s, a))
    drawTextScreen(k.label + (k.works ? '' : ' (soon)'), vec2(gx + 3 * 36 * s + 4, y), 18 * s, new Color(1, 1, 1, a), 3, BLACK, 'left')
  })
}

/** Q606: the key list inside the pause menu's box: two columns across the box, rows as tall as the box allows, each label fitted to its column (two lines when long). */
function drawKeysInBox(list: typeof KEY_CONTROLS, per: number, debug: boolean, label: boolean, box: PanelBox): void {
  const cx = box.x + box.w / 2, head = label ? Math.max(20, Math.min(34, box.h / 11)) : 0
  const step = (box.h - 12 - (label ? head + 6 : 0)) / per, fs = Math.max(10, Math.min(24, step * 0.62)), gs = Math.min(40, step * 0.92)
  const colW = (box.w - 24) / 2, top = box.y + 6 + (label ? head + 6 : 0)
  drawRect(vec2(cx, box.y + box.h / 2), vec2(box.w, box.h), new Color(0.03, 0.04, 0.07, 0.55), 0, false, true)
  if (label) bigLabel(debug ? PANEL_LABEL.debugKeys : PANEL_LABEL.regular, cx, box.y + 6 + head / 2, head, debug)
  list.forEach((k, i) => {
    const col = Math.floor(i / per), row = i % per, a = k.works ? 1 : 0.4, y = top + row * step + step / 2, gx = box.x + 12 + col * colW + gs / 2
    k.glyphs.forEach((g, j) => glyph(g, gx + j * (gs + 2), y, gs, a))
    const text = k.label + (k.works ? '' : ' (soon)'), tx = gx + 3 * (gs + 2) - gs / 2 + 4, room = box.x + 12 + (col + 1) * colW - 10 - tx
    const one = fitLabel(text, fs, room), half = one < fs * 0.8 ? splitHalf(text) : null, cutSize = half ? Math.max(9, Math.min(fitLabel(half[0], fs, room), fitLabel(half[1], fs, room), step / 2.2)) : 0, cut = half && cutSize > one ? half : null
    if (cut) { const size = cutSize; cut.forEach((t, j) => drawTextScreen(t, vec2(tx, y + (j - 0.5) * size * 1.05), size, new Color(1, 1, 1, a), 3, BLACK, 'left')) }
    else drawTextScreen(text, vec2(tx, y), one, new Color(1, 1, 1, a), 3, BLACK, 'left')
  })
}

/** `report`: the performance report panel is open and owns the pad (the panel then lists its buttons). `family` null = keyboard. `pressed` says whether a pad control is being used right now. `debug`: show the debug-mode controls (the Controls tab's Debug half) instead of the play ones; either way a big label names the set (not over the report panel). */
export function drawControlsPanel(family: PadFamily | null, pressed: (slot: PadSlot) => boolean, dpadDir: () => DpadDir | null, debug = false, report = false, dock?: 'cinematic' | 'menu' | 'quests' | 'battle' | 'talk', label = true, box?: PanelBox): void {
  const W = mainCanvasSize.x, H = mainCanvasSize.y
  if (family) drawPad(family, pressed, dpadDir, W, H, debug && !report, report, dock, label, box)
  else drawKeys(W, H, debug && !report, !report && label, box)
}
