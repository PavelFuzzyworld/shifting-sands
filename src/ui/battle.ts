// The Standoff's screen (Q376): the part labels over the pirate ship ("SAILS 65%" with a condition bar; the aimed one is gold), the top bar (whose turn / what just happened, the Orders pips), the two ships' status lines, and the bottom
// bar (the action buttons with their Orders cost, END TURN; SKIP while the shots play; Again when it is over; the Yield question; the pad / key footer on a desktop). The layout is src/sim/battleLayout.ts (pure, tested); this draws it
// and returns the label boxes so a click or a tap can be matched to a part (pickBattle).
import { Color, drawLine, drawRect, render3D, vec2, vec3 } from 'littlejsengine'
import { battleText, type BattleTextId } from '../content/battle.ts'
import { battleFooter, type PadSlot } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { PARTS, actionCost, canAct, hitChance, ordersOf, type Part, type Side } from '../sim/battle.ts'
import type { BattleLayout, LabelBox } from '../sim/battleLayout.ts'
import { labelBoxes } from '../sim/battleLayout.ts'
import type { Vec3 } from '../sim/battleSetup.ts'
import { captionOf, partCondition, type BattleRun } from '../sim/battleRun.ts'
import { spreadLabels } from '../sim/battleShow.ts'
import { aimable, type MenuAction } from '../sim/battleUi.ts'
import type { Rect } from '../sim/uiKit.ts'
import { TUNING } from '../sim/tuning.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { drawUiText, measure } from './kit.ts'

const INK = new Color(0, 0, 0, 0.93)
const PANEL = new Color(0.08, 0.07, 0.06, 0.86), PANEL_LIGHT = new Color(0.2, 0.17, 0.12, 0.92), PANEL_OFF = new Color(0.1, 0.1, 0.1, 0.7)
const GOLD = new Color(1, 0.8, 0.3, 1), EDGE = new Color(0.8, 0.7, 0.5, 1), WHITE = new Color(1, 1, 1, 1), GREY = new Color(0.62, 0.62, 0.62, 1), BLACK = new Color(0, 0, 0, 1)
const GREEN = new Color(0.45, 0.85, 0.4, 1), RED = new Color(0.9, 0.35, 0.3, 1)

const partId = (p: Part): BattleTextId => (p === 'hull' ? 'partHull' : p === 'sails' ? 'partSails' : p === 'gun' ? 'partGun' : 'partCrew')
export const partLabel = (p: Part): string => battleText(partId(p))

const rect = (r: Rect, c: Color): void => drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(r.w, r.h), c, 0, false, true)
/** A box with a border (the border drawn as a slightly larger rectangle behind). */
function box(r: Rect, fill: Color, edge: Color, t: number): void { rect({ x: r.x - t, y: r.y - t, w: r.w + 2 * t, h: r.h + 2 * t }, edge); rect(r, fill) }
/** Text centred in a rectangle, shrunk to fit its width. */
function fit(text: string, r: Rect, size: number, color: Color, k: number, align: 'center' | 'left' = 'center', pad = 6): void {
  const room = r.w - 2 * pad * k, w = measure(text, size), s = w > room ? Math.max(8 * k, size * room / w) : size
  drawUiText(text, align === 'center' ? r.x + r.w / 2 : r.x + pad * k, r.y + r.h / 2, s, color, align, Math.max(1, 2 * k), BLACK)
}

export interface BattleDraw {
  run: BattleRun
  layout: BattleLayout
  /** The pirate ship's part anchors (world) and its bow and stern points (the labels stand in a column beside the ship, not over it). */
  anchors: Record<Part, Vec3>
  ends: [Vec3, Vec3]
  family: PadFamily | null
  /** The mouse (desktop): hover highlights; null on touch. */
  mouse: { x: number; y: number } | null
  /** A toast is up in the top bar: the caption steps aside. */
  toastUp: boolean
}

const hover = (r: Rect, m: { x: number; y: number } | null): boolean => !!m && m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h

/** The text of an action button: its name and its cost in Orders. */
const actionLabel = (a: MenuAction): string => { const c = actionCost({ kind: a }); return c > 0 ? `${battleText(a)} ${c}` : battleText(a) }

function status(r: Rect, side: Side, p: BattleDraw): void {
  const s = p.run.shown.ships[side], k = p.layout.k
  box(r, PANEL, new Color(0, 0, 0, 0), 0)
  const sails = s.sailHp.filter((h) => h > 0).length
  drawUiText(`${battleText(side === 'player' ? 'you' : 'them')}   ${battleText('morale')} ${s.morale}/${s.moraleMax}`, r.x + 8 * k, r.y + r.h * 0.3, 14 * k, side === 'player' ? GREEN : RED, 'left', Math.max(1, 1.5 * k), BLACK)
  drawUiText(`${partLabel('hull')} ${s.hull}/${s.hullMax}  ${partLabel('sails')} ${sails}/${s.sailHp.length}  ${partLabel('gun')} ${s.guns}/${s.gunsMax}  ${partLabel('crew')} ${s.crew}/${s.crewMax}`, r.x + 8 * k, r.y + r.h * 0.72, 13 * k, WHITE, 'left', Math.max(1, 1.5 * k), BLACK)
}

function button(r: Rect, text: string, k: number, o: { focus?: boolean; off?: boolean; hot?: boolean; accent?: boolean }): void {
  box(r, o.off ? PANEL_OFF : o.focus || o.hot ? PANEL_LIGHT : PANEL, o.focus ? GOLD : o.accent ? new Color(0.9, 0.55, 0.25, 1) : EDGE, Math.max(1.5, (o.focus ? 3 : 2) * k))
  fit(text, r, Math.min(r.h * 0.42, 22 * k), o.off ? GREY : o.focus ? GOLD : WHITE, k)
}

/** Draws the Standoff's screen; returns the label boxes (empty unless the player is choosing). */
export function drawBattle(p: BattleDraw): LabelBox[] {
  const { run, layout: l, mouse } = p, k = l.k, phase = run.phase, mid = (l.top.w) / 2
  rect(l.top, INK); rect(l.bottom, INK)
  // top bar: the caption and the Orders pips
  if (!p.toastUp) {
    const text = run.ui.confirm && phase === 'aim' ? battleText('confirmYield') : captionOf(run), size = Math.min(l.top.h * 0.56, 30 * k), w = measure(text, size), s = w > l.caption.maxW ? size * l.caption.maxW / w : size
    const tw = Math.min(w, l.caption.maxW), cx = Math.max(l.caption.l + tw / 2, Math.min(l.caption.r - tw / 2, mid)) // (centred on the screen when it fits between the pause button and the pips)
    drawUiText(text, cx, l.caption.cy, s, phase === 'over' ? GOLD : WHITE, 'center', Math.max(1.5, 2.5 * k), BLACK)
  }
  if (phase === 'aim') {
    const me = run.s.ships.player, max = ordersOf(me), ps = 15 * k, gap = 5 * k, total = max * ps + (max - 1) * gap, x0 = l.pips.x + l.pips.w - total, cy = l.pips.h / 2
    drawUiText(battleText('orders'), x0 - 8 * k, cy, 14 * k, WHITE, 'right', Math.max(1, 2 * k), BLACK)
    for (let i = 0; i < max; i++) { const r = { x: x0 + i * (ps + gap), y: cy - ps / 2, w: ps, h: ps }; box(r, i < run.s.orders ? GOLD : new Color(0.2, 0.2, 0.2, 1), EDGE, Math.max(1, 1.5 * k)) }
  }
  status(l.statusYou, 'player', p); status(l.statusThem, 'enemy', p)
  // bottom bar
  if (phase === 'show') button(l.skip, battleText('skip'), k, { hot: hover(l.skip, mouse) })
  else if (phase === 'over') button(l.again, battleText('again'), k, { focus: true, hot: hover(l.again, mouse) })
  else if (run.ui.confirm) { button(l.yes, battleText('confirmYes'), k, { focus: true, hot: hover(l.yes, mouse) }); button(l.no, battleText('confirmNo'), k, { hot: hover(l.no, mouse) }) }
  else {
    for (const a of l.actions) button(a.rect, actionLabel(a.id), k, { focus: run.ui.action === a.id, off: !canAct(run.s, a.id === 'fire' ? { kind: 'fire', part: run.ui.part } : { kind: a.id }).ok && a.id !== 'yield', hot: hover(a.rect, mouse) })
    button(l.endTurn, battleText('endTurn'), k, { accent: true, hot: hover(l.endTurn, mouse) })
  }
  // footer (desktop)
  if (!l.touch) {
    const f = l.footer
    if (p.family && phase !== 'over') {
      const items: [PadSlot, string][] = phase === 'show' ? [['east', battleText('skip')], ['options', 'Pause']] : [['dpad', 'part / action'], ['south', 'do it'], ['west', battleText('endTurn')], ['east', 'back'], ['options', 'Pause']]
      const gs = 24 * k, ts = 13 * k, gap = 5 * k, sp = 22 * k
      const w = items.map(([, t]) => gs + gap + measure(t, ts)), total = w.reduce((a, b) => a + b, 0) + sp * (items.length - 1)
      let x = f.cx - total / 2
      items.forEach(([slot, t], i) => { drawGlyph(padGlyphId(p.family!, slot), x + gs / 2, f.cy, gs, 1); drawUiText(t, x + gs + gap, f.cy, ts, WHITE, 'left', Math.max(1, 1.5 * k), BLACK); x += w[i]! + sp })
    } else {
      const text = phase === 'over' ? 'Enter / Space / E: again' : phase === 'show' ? 'Backspace: skip   P: pause' : battleFooter(), size = 13 * k, w = measure(text, size)
      drawUiText(text, f.cx, f.cy, w > f.maxW ? size * f.maxW / w : size, new Color(1, 1, 1, 0.85), 'center', Math.max(1, 1.5 * k), BLACK)
    }
  }
  if (phase !== 'aim') return []
  // labels over the pirate ship's parts
  const stage = l.stage, size = (l.touch ? 15 : 17) * k, h = 30 * k, can = aimable(run.s)
  const raw: { part: Part; x: number; y: number; sx: number; sy: number }[] = []
  for (const part of PARTS) {
    const a = p.anchors[part], s2 = render3D.worldToScreen(vec3(a.x, a.y, a.z))
    if (s2) raw.push({ part, x: s2.x, y: s2.y, sx: s2.x, sy: s2.y })
  }
  const text = (part: Part): string => (can.includes(part) ? battleText('chance', { part: partLabel(part), pct: hitChance(run.s, 'player', part) }) : battleText('partGone', { part: partLabel(part) }))
  const colW = Math.max(86 * k, ...PARTS.map((q) => measure(text(q), size) + 20 * k))
  const e0 = render3D.worldToScreen(vec3(p.ends[0].x, p.ends[0].y, p.ends[0].z)), e1 = render3D.worldToScreen(vec3(p.ends[1].x, p.ends[1].y, p.ends[1].z))
  const cx0 = raw.length ? raw.reduce((a, q) => a + q.sx, 0) / raw.length : stage.w / 2, half = e0 && e1 ? Math.abs(e0.x - e1.x) / 2 : 60 * k
  let colX = cx0 + half + colW / 2 + 18 * k // the labels stand in a column beside the ship (right of it, else left), each with a line to its point on the ship
  if (colX + colW / 2 > stage.w - 6 * k) colX = cx0 - half - colW / 2 - 18 * k
  const toRight = colX > cx0
  for (const r of raw) r.x = colX
  const spread = spreadLabels(raw.map((r) => ({ key: r.part, x: r.x, y: r.y })), TUNING.battle.labelGap * k + 6 * k, colW + 10 * k, stage.y + h, stage.y + stage.h - h)
  const boxes = labelBoxes(spread.map((q) => ({ part: q.key as Part, x: q.x, y: q.y })), () => colW, h, stage, l.touch ? 44 * k : 0)
  const order = [...boxes].sort((a, b) => (a.part === run.ui.part ? 1 : 0) - (b.part === run.ui.part ? 1 : 0))
  for (const b of order) {
    const r = raw.find((q) => q.part === b.part)!, focus = b.part === run.ui.part && can.includes(b.part), off = !can.includes(b.part), hot = hover(b.hit, mouse)
    const cx = b.rect.x + b.rect.w / 2, cy = b.rect.y + b.rect.h / 2
    drawLine(vec2(r.sx, r.sy), vec2(toRight ? b.rect.x : b.rect.x + b.rect.w, cy), Math.max(1, 1.5 * k), new Color(1, 1, 1, off ? 0.25 : 0.6), vec2(), 0, false, true) // the leader line to the point on the ship
    rect({ x: r.sx - 3 * k, y: r.sy - 3 * k, w: 6 * k, h: 6 * k }, off ? GREY : focus ? GOLD : WHITE)
    box(b.rect, off ? PANEL_OFF : focus || hot ? PANEL_LIGHT : PANEL, focus ? GOLD : EDGE, Math.max(1.5, (focus ? 3 : 1.5) * k))
    drawUiText(text(b.part), cx, cy - 3 * k, size, off ? GREY : focus ? GOLD : WHITE, 'center', Math.max(1, 2 * k), BLACK)
    if (!off) { // the part's condition under the text
      const c = partCondition(run.s, 'enemy', b.part), bw = b.rect.w - 16 * k, bx = b.rect.x + 8 * k, by = b.rect.y + b.rect.h - 7 * k
      rect({ x: bx, y: by, w: bw, h: 3 * k }, new Color(0.25, 0.25, 0.25, 1)); rect({ x: bx, y: by, w: bw * c, h: 3 * k }, c > 0.5 ? GREEN : c > 0.25 ? GOLD : RED)
    }
  }
  return boxes
}
