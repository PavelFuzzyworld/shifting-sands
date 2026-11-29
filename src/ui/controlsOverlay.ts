// Controls panel, always on screen at the bottom (C / R3 hides it): the controller's line drawing with each
// button's Kenney glyph on it and a short label per control. Controls that do not work yet are dimmed and marked
// "soon"; a control that is being pressed lights up. Keyboard play gets a compact key list instead.
// Drawing: CC BY 4.0 by xUMR (see padLayouts.ts); glyphs: Kenney Input Prompts (CC0).
import { Color, drawCircle, drawLine, drawRect, drawTextScreen, drawTile, fontDefault, mainCanvasSize, mainContext, textureInfos, tile, vec2 } from 'littlejsengine'
import { KEY_CONTROLS, keyControls, KEY_DEBUG_CONTROLS, PAD_BATTLE_CONTROLS, PAD_CINEMATIC_CONTROLS, PAD_CONTROLS, PAD_DEBUG_CONTROLS, PAD_DOCK_CONTROLS, padGlassControls, PAD_LOOK_CONTROLS, PAD_QUESTS_CONTROLS, PAD_TALK_CONTROLS, padButtonName, FOOTER_WORDS, type PadSlot } from '../input/bindings.ts'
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

/** Q606: `text` broken into lines at spaces so each is at most `room` px wide at `size` (a word longer than `room` keeps its own line). */
function wrapWords(text: string, size: number, room: number): string[] {
  mainContext.font = `${size}px ${fontDefault}`
  const out: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const t = line ? `${line} ${word}` : word
    if (line && mainContext.measureText(t).width > room) { out.push(line); line = word } else line = t
  }
  if (line) out.push(line)
  return out
}

/** Q606 (Pavel 2026-11-22: "make some of the callouts multi-line instead of making the whole panel wider"): one side's callouts inside the menu's box. Each label wraps to as many lines as it needs in the room beside the drawing; the text size is the largest (from `fs` down to 10 px) at which the whole column fits the box's height, and each callout gets the height of its own lines. */
function boxCallouts(list: { c: { slot: PadSlot; label: string; works: boolean }; x: number; y: number }[], side: boolean, family: PadFamily, box: PanelBox, left: number, artW: number, labelH: number, fs: number, edgeL: number, edgeR: number): void {
  const tx = side ? left - 10 : left + artW + 10, top = box.y + labelH + 10, span = box.h - labelH - 18
  const items = list.map((r) => { const id = padGlyphId(family, r.c.slot), hasGlyph = glyphTexture(id) >= 0; return { r, id, hasGlyph, text: `${hasGlyph ? '' : `${padButtonName(r.c.slot, family)}: `}${r.c.label}${r.c.works ? '' : FOOTER_WORDS.soon}` } })
  let f = fs, laid: { lines: string[]; h: number }[] = []
  for (; ; f -= 1) {
    const gs = f * 1.5, edge = 6 + gs + 5, room = (side ? tx - edgeL : edgeR - tx) - edge
    laid = items.map((it) => { const lines = wrapWords(it.text, f, room); return { lines, h: Math.max(gs, lines.length * f * 1.12) + f * 0.35 } })
    if (f <= 10 || laid.reduce((a, b) => a + b.h, 0) <= span) break
  }
  const gs = f * 1.5, edge = 6 + gs + 5, total = laid.reduce((a, b) => a + b.h, 0)
  let y = top + Math.max(0, (span - total) / 2)
  items.forEach((it, i) => {
    const a = it.r.c.works ? 1 : 0.4, h = laid[i]!.h, ty = y + h / 2, lines = laid[i]!.lines
    y += h
    drawLine(vec2(it.r.x, it.r.y), vec2(tx, ty), 2, new Color(1, 1, 1, 0.4 * a), vec2(), 0, false, true)
    if (it.hasGlyph) glyph(it.id, tx + (side ? -(6 + gs / 2) : 6 + gs / 2), ty, gs, a)
    lines.forEach((t, k) => drawTextScreen(t, vec2(tx + (side ? -edge : edge), ty + (k - (lines.length - 1) / 2) * f * 1.12), f, new Color(1, 1, 1, a), 3, BLACK, side ? 'right' : 'left'))
  })
}


/** The size (at most `fs`, at least 11) at which `text` in the default font fits `room` px. */
function fitLabel(text: string, fs: number, room: number): number {
  mainContext.font = `${fs}px ${fontDefault}`
  const w = mainContext.measureText(text).width
  return w <= room ? fs : Math.max(11, fs * room / w)
}

/** Q606: a box (canvas px) to draw the diagram into, inside the pause menu's panel, instead of across the bottom of the screen. */
export type PanelBox = { x: number; y: number; w: number; h: number }

function drawPad(family: PadFamily, pressed: (slot: PadSlot) => boolean, dpadDir: () => DpadDir | null, W: number, H: number, debug: boolean, dock?: 'cinematic' | 'menu' | 'quests' | 'battle' | 'talk' | 'look' | 'glass', label = true, box?: PanelBox, camera = false): void {
  const l = PAD_LAYOUTS[family]
  const margin = 190 // keeps clear of the wind compass (left) and the speed readout (right)
  const labelH = box && label ? Math.max(18, Math.min(44, box.h * 0.09)) : 0 // (in a box the 'Regular / Debug controls' heading takes the top strip)
  const controls = debug ? PAD_DEBUG_CONTROLS : dock === 'cinematic' ? PAD_CINEMATIC_CONTROLS : dock === 'menu' ? PAD_DOCK_CONTROLS : dock === 'talk' ? PAD_TALK_CONTROLS : dock === 'quests' ? PAD_QUESTS_CONTROLS : dock === 'battle' ? PAD_BATTLE_CONTROLS : dock === 'look' ? PAD_LOOK_CONTROLS : dock === 'glass' ? padGlassControls(camera) : PAD_CONTROLS
  const side = box ? box.w * 0.37 : 225 // (the room each side of the drawing for the labels)
  // In a box the drawing moves toward the side with less text, so the wordier column gets the wider room (Q606)
  const chars = (left: boolean) => controls.filter((c) => (place(l, c.slot).x < 500) === left).reduce((a, c) => a + c.label.length + 6, 0)
  const leftShare = box ? Math.max(0.3, Math.min(0.7, chars(true) / Math.max(1, chars(true) + chars(false)))) : 0.5
  const above = box ? Math.max(0, ...(['l1', 'r1', 'l2', 'r2'] as const).map((k) => { const p = place(l, k); return p.size / 2 - p.y })) : 0 // (in a box: how far the shoulder-button markers reach above the drawing, layout units; room is kept so they clear the heading)
  const u = box ? Math.max(0.12, Math.min((box.h - labelH - 24) / (l.height + above + 30), (box.w - 2 * side) / 1000)) : Math.max(0.22, Math.min((0.4 * H) / (l.height + 60), (W - 2 * margin - 2 * 200) / 1000))
  const artW = 1000 * u, artH = l.height * u, cx = box ? box.x + (box.w - artW) * leftShare + artW / 2 : W / 2
  const left = cx - artW / 2, top = box ? box.y + labelH + 12 + above * u + (box.h - labelH - 24 - artH - above * u) / 2 : H - 16 - artH
  const edgeL = box ? box.x + 8 : 12, edgeR = box ? box.x + box.w - 8 : W - 12 // (where a label must stop)
  // A dark backdrop so the white line drawing and the labels read on pale sand (in the menu's box none: the panel's brown is backdrop enough, Pavel 2026-11-22).
  if (!box) drawRect(vec2(W / 2, top + artH / 2 - 14), vec2(artW + 2 * 225, artH + 90 * u + 28), new Color(0.04, 0.05, 0.09, 0.4), 0, false, true)
  const art = glyphTexture(`art:${family}`)
  if (art >= 0) drawTile(vec2(left + artW / 2, top + artH / 2), vec2(artW, artH), tile(0, textureInfos[art]!.size, art), new Color(1, 1, 1, 0.95), 0, false, undefined, false, true)
  const px = (x: number) => left + x * u, py = (y: number) => top + y * u
  const rows = controls.map((c) => {
    const p = place(l, c.slot)
    return { c, x: px(p.x), y: py(p.y), size: Math.max(24, p.size * u), left: p.x < 500 }
  })
  const fs = box ? Math.max(11, Math.min(26, box.h / 16)) : Math.max(14, Math.min(20, 52 * u))
  if (label) bigLabel(debug ? PANEL_LABEL.debugPad.replaceAll('{button}', padButtonName('l1', family)) : PANEL_LABEL.regular, box ? box.x + box.w / 2 : cx, box ? box.y + 6 + labelH / 2 : top - 40 * Math.max(0.6, u * 3), box ? labelH : Math.max(24, Math.min(40, 80 * u)), debug)
  for (const side of [true, false]) {
    const list = rows.filter((r) => r.left === side).sort((a, b) => a.y - b.y || (side ? a.x - b.x : b.x - a.x))
    if (box) { boxCallouts(list, side, family, box, left, artW, labelH, fs, edgeL, edgeR); continue }
    const span = artH + 30 * u, step = Math.min(fs * 1.7, span / Math.max(1, list.length - 1)), first = top + artH / 2 - ((list.length - 1) * step) / 2
    list.forEach((r, i) => {
      const a = r.c.works ? 1 : 0.4
      const ty = first + i * step, tx = side ? left - 14 : left + artW + 14
      drawLine(vec2(r.x, r.y), vec2(tx, ty), 2, new Color(1, 1, 1, 0.4 * a), vec2(), 0, false, true)
      // The button's own glyph (the same picture as on the controller drawing) sits between the leader line's end and the text, as tall as the text is wide-spaced; the text shrinks to the room that is left. No glyph texture: the button's name in text instead.
      const id = padGlyphId(family, r.c.slot), hasGlyph = glyphTexture(id) >= 0, gs = hasGlyph ? fs * 1.6 : 0, edge = 6 + (hasGlyph ? gs + 5 : 0)
      const text = `${hasGlyph ? '' : `${padButtonName(r.c.slot, family)}: `}${r.c.label}${r.c.works ? '' : FOOTER_WORDS.soon}`, room = (side ? tx - edgeL : edgeR - tx) - edge // (each label shrinks to fit between the glyph and the screen edge, never under 11 px)
      if (hasGlyph) glyph(id, tx + (side ? -(6 + gs / 2) : 6 + gs / 2), ty, gs, a)
      drawTextScreen(text, vec2(tx + (side ? -edge : edge), ty), fitLabel(text, fs, room), new Color(1, 1, 1, a), 3, BLACK, side ? 'right' : 'left')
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

function drawKeys(W: number, H: number, debug: boolean, label = true, box?: PanelBox, camera = false): void {
  const list = debug ? KEY_DEBUG_CONTROLS : keyControls(camera)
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
    const text = k.label + (k.works ? '' : FOOTER_WORDS.soon), tx = gx + 3 * 36 * s + 4, room = cx - colW + (col + 1) * colW - 8 * s - tx // Q743: a label never runs into the next column: it shrinks to fit its own
    drawTextScreen(text, vec2(tx, y), fitLabel(text, 18 * s, room), new Color(1, 1, 1, a), 3, BLACK, 'left')
  })
}

/** Q606: the key list inside the pause menu's box: two columns across the box, rows as tall as the box allows, one text size for the whole list, each label wrapped onto as many lines as its row holds. */
function drawKeysInBox(list: typeof KEY_CONTROLS, per: number, debug: boolean, label: boolean, box: PanelBox): void {
  const cx = box.x + box.w / 2, head = label ? Math.max(20, Math.min(34, box.h / 11)) : 0
  const step = (box.h - 12 - (label ? head + 6 : 0)) / per, gs = Math.min(30, step * 0.75)
  const colW = (box.w - 24) / 2, top = box.y + 6 + (label ? head + 6 : 0)
  if (label) bigLabel(debug ? PANEL_LABEL.debugKeys : PANEL_LABEL.regular, cx, box.y + 6 + head / 2, head, debug)
  const at = list.map((k, i) => { const col = Math.floor(i / per), gx = box.x + 12 + col * colW + gs / 2, tx = gx + 3 * (gs + 2) - gs / 2 + 4; return { k, col, row: i % per, gx, tx, room: box.x + 12 + (col + 1) * colW - 10 - tx, text: k.label + (k.works ? '' : FOOTER_WORDS.soon) } })
  // one text size for the whole list: the largest (24 px down to 9) at which every label fits its row, wrapped onto as many lines as the row holds
  let f = Math.max(9, Math.min(24, step * 0.6)), wrapped: string[][] = []
  for (; ; f -= 0.5) { wrapped = at.map((a) => wrapWords(a.text, f, a.room)); if (f <= 9 || wrapped.every((w) => w.length * f * 1.1 <= step * 0.98)) break }
  at.forEach((a, i) => {
    const al = a.k.works ? 1 : 0.4, y = top + a.row * step + step / 2, lines = wrapped[i]!
    a.k.glyphs.forEach((g, j) => glyph(g, a.gx + j * (gs + 2), y, gs, al))
    lines.forEach((t, j) => drawTextScreen(t, vec2(a.tx, y + (j - (lines.length - 1) / 2) * f * 1.1), f, new Color(1, 1, 1, al), 3, BLACK, 'left'))
  })
}

/** `family` null = keyboard. `pressed` says whether a pad control is being used right now. `debug`: show the debug-mode controls (the Controls tab's Debug half) instead of the play ones; either way a big label names the set (not over the report panel). */
export function drawControlsPanel(family: PadFamily | null, pressed: (slot: PadSlot) => boolean, dpadDir: () => DpadDir | null, debug = false, dock?: 'cinematic' | 'menu' | 'quests' | 'battle' | 'talk' | 'look' | 'glass', label = true, box?: PanelBox, camera = false): void {
  const W = mainCanvasSize.x, H = mainCanvasSize.y
  if (family) drawPad(family, pressed, dpadDir, W, H, debug, dock, label, box, camera)
  else drawKeys(W, H, debug, label, box, camera)
}
