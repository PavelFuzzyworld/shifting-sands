// The Standoff's screen (Q376): the part labels over the pirate ship ("SAILS 65%" with a condition bar; the aimed one is gold), the top bar (whose turn / what just happened, the Actions pips), the two ships' status lines, and the bottom
// bar (the action buttons with their cost in Actions, END TURN; SKIP while the shots play; Again when it is over; the Yield question; the pad / key footer on a desktop). The layout is src/sim/battleLayout.ts (pure, tested); this draws it
// and returns the label boxes so a click or a tap can be matched to a part (pickBattle).
import { Color, drawCircle, drawLine, drawPoly, drawRect, render3D, vec2, vec3 } from 'littlejsengine'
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
import { oddsNow, type Odds, type OddsRating } from '../sim/battleOdds.ts'
import type { Rect } from '../sim/uiKit.ts'
import { TUNING } from '../sim/tuning.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { drawUiText, measure } from './kit.ts'

const INK = new Color(0, 0, 0, 0.93)
const ARMED = new Color(0.55, 0.36, 0.08, 0.95), PANEL = new Color(0.08, 0.07, 0.06, 0.86), PANEL_LIGHT = new Color(0.2, 0.17, 0.12, 0.92), PANEL_OFF = new Color(0.1, 0.1, 0.1, 0.7)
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

/** The top bar while a button is armed (chosen once; Q388): what a second press does. */
const armedText = (run: BattleRun): string => (run.ui.action === 'fire' ? battleText('armedFire', { part: partLabel(run.ui.part) }) : battleText('armedAction', { action: battleText(run.ui.action) }))

/** An action button's name and its cost in Actions (Q399, Pavel: "rename turn buttons like 'fire 2' to 'fire (2x)', where x is the icon for 'actions'"; Yield reads "Yield (free)"; End turn has none). */
const actionName = (a: MenuAction): string => (a === 'yield' ? battleText('yieldFree') : battleText(a))
const costOf = (a: MenuAction): number => (a === 'endTurn' || a === 'yield' ? 0 : actionCost({ kind: a }))

/** The ACTIONS icon (Q399): a gold lightning bolt `sz` px tall centred on (cx, cy); `lit` false = a spent one (dark). The same shape is the Actions pips in the top bar and the cost on the buttons. */
export function actionIcon(cx: number, cy: number, sz: number, lit = true): void {
  const pts: [number, number][] = [[0.24, -0.5], [-0.36, 0.1], [-0.02, 0.1], [-0.2, 0.5], [0.38, -0.12], [0.04, -0.12]]
  drawPoly(pts.map(([x, y]) => vec2(x * sz, y * sz)), lit ? GOLD : new Color(0.25, 0.23, 0.2, 1), Math.max(1, sz * 0.05), lit ? new Color(0.3, 0.17, 0.02, 1) : EDGE, vec2(cx, cy), 0, false, true)
}

/** A stat line's icon (Q388), drawn in vector shapes `sz` px across centred on (cx, cy): morale a flag, hull a boat's hull, sails a sail on its mast, guns a cannon, crew a sailor. */
function icon(kind: Part | 'morale', cx: number, cy: number, sz: number, c: Color): void {
  const P = (pts: [number, number][]): void => drawPoly(pts.map(([x, y]) => vec2(x * sz, y * sz)), c, Math.max(1, sz * 0.08), BLACK, vec2(cx, cy), 0, false, true)
  const R = (x: number, y: number, w: number, h: number): void => rect({ x: cx + x * sz, y: cy + y * sz, w: w * sz, h: h * sz }, c)
  if (kind === 'morale') { R(-0.36, -0.46, 0.1, 0.92); P([[-0.26, -0.46], [0.42, -0.26], [-0.26, -0.04]]) }
  else if (kind === 'hull') P([[-0.5, -0.12], [0.5, -0.12], [0.32, 0.34], [-0.34, 0.34]])
  else if (kind === 'sails') { R(-0.3, -0.48, 0.08, 0.96); P([[-0.2, -0.44], [0.42, 0.3], [-0.2, 0.3]]) }
  else if (kind === 'gun') { R(-0.1, -0.16, 0.6, 0.22); drawCircle(vec2(cx - 0.18 * sz, cy + 0.12 * sz), 0.56 * sz, c, Math.max(1, sz * 0.08), BLACK, false, true) }
  else { drawCircle(vec2(cx, cy - 0.26 * sz), 0.4 * sz, c, Math.max(1, sz * 0.08), BLACK, false, true); P([[-0.34, 0.48], [-0.26, 0.02], [0.26, 0.02], [0.34, 0.48]]) }
}

/** A ship's status panel (Q388, Pavel: "a line for each, and an icon for each"): the side's name, then morale, hull, sails, guns and crew, each a line with its icon, its name, a bar and the numbers. */
function status(r: Rect, side: Side, p: BattleDraw): void {
  const s = p.run.shown.ships[side], l = p.layout, k = l.k, line = l.statLine, ts = line * 0.66, ol = Math.max(1, 1.5 * k)
  box(r, PANEL, new Color(0, 0, 0, 0), 0)
  const pad = 6 * k, x0 = r.x + pad
  drawUiText(battleText(side === 'player' ? 'you' : 'them'), x0, r.y + pad / 2 + line / 2, line * 0.78, side === 'player' ? GREEN : RED, 'left', ol, BLACK)
  const sails = s.sailHp.filter((h) => h > 0).length
  const rows: [Part | 'morale', string, number, number][] = [['morale', battleText('morale').toUpperCase(), s.morale, s.moraleMax], ['hull', partLabel('hull'), s.hull, s.hullMax], ['sails', partLabel('sails'), sails, s.sailHp.length], ['gun', partLabel('gun'), s.guns, s.gunsMax], ['crew', partLabel('crew'), s.crew, s.crewMax]]
  const nameW = Math.max(...rows.map((q) => measure(q[1], ts))), numW = measure('88/88', ts)
  rows.forEach(([kind, name, v, max], i) => {
    const cy = r.y + pad / 2 + line * (i + 1.5), f = max > 0 ? v / max : 0, col = f > 0.5 ? GREEN : f > 0.25 ? GOLD : RED
    icon(kind, x0 + line * 0.45, cy, line * 0.95, WHITE)
    drawUiText(name, x0 + line * 1.1, cy, ts, WHITE, 'left', ol, BLACK)
    const bx = x0 + line * 1.1 + nameW + 6 * k, bw = Math.max(8 * k, r.x + r.w - pad - numW - 6 * k - bx), bh = Math.max(3, line * 0.28)
    rect({ x: bx, y: cy - bh / 2, w: bw, h: bh }, new Color(0.25, 0.25, 0.25, 1)); rect({ x: bx, y: cy - bh / 2, w: bw * f, h: bh }, col)
    drawUiText(`${v}/${max}`, r.x + r.w - pad, cy, ts, f <= 0 ? GREY : WHITE, 'right', ol, BLACK)
  })
}

/** The odds chip between the panels (Q388, "a value to indicate if this will be an easy fight for us or not"): the rating word and the win share, coloured green (easy) to red (deadly). Worked out on the player's turn only (the shots playing keep the last value: the real fight's result must not show early). */
let oddsShown: Odds | undefined
const ODDS_COLOR: Record<OddsRating, Color> = { easy: GREEN, good: new Color(0.7, 0.88, 0.4, 1), even: GOLD, hard: new Color(0.95, 0.55, 0.25, 1), deadly: RED }
const ODDS_ID: Record<OddsRating, BattleTextId> = { easy: 'oddsEasy', good: 'oddsGood', even: 'oddsEven', hard: 'oddsHard', deadly: 'oddsDeadly' }
function drawOdds(p: BattleDraw): void {
  const run = p.run, r = p.layout.odds, k = p.layout.k
  if (run.phase === 'aim' || !oddsShown) oddsShown = oddsNow(run.s)
  if (run.phase === 'over' || r.w < 60 * k) return
  const o = oddsShown, c = ODDS_COLOR[o.rating]
  box(r, PANEL, c, Math.max(1.5, 2 * k))
  fit(battleText('odds', { rating: battleText(ODDS_ID[o.rating]), pct: Math.round(o.win * 100) }), r, r.h * 0.5, c, k)
}

function button(r: Rect, text: string, k: number, o: { focus?: boolean; off?: boolean; hot?: boolean; accent?: boolean; armed?: boolean; /** The cost in Actions: drawn as "text (nx<icon>)". */ cost?: number }): void {
  box(r, o.armed ? ARMED : o.off ? PANEL_OFF : o.focus || o.hot ? PANEL_LIGHT : PANEL, o.focus ? GOLD : o.accent ? new Color(0.9, 0.55, 0.25, 1) : EDGE, Math.max(1.5, (o.focus ? 3 : 2) * k) * (o.armed ? 1.5 : 1))
  const color = o.armed ? WHITE : o.off ? GREY : o.focus ? GOLD : WHITE, tail = o.armed ? ' ?' : ''
  if (!o.cost) { fit(text + tail, r, Math.min(r.h * 0.42, 22 * k), color, k); return }
  // "Fire (2x" + the Actions icon + ")": measured as a whole and shrunk to fit like `fit`
  const a = `${text} (${o.cost}x`, b = `)${tail}`, size0 = Math.min(r.h * 0.42, 22 * k), room = r.w - 12 * k
  const width = (z: number): number => measure(a, z) + z * 0.95 + measure(b, z)
  const z = width(size0) > room ? Math.max(8 * k, size0 * room / width(size0)) : size0, ol = Math.max(1, 2 * k)
  let x = r.x + r.w / 2 - width(z) / 2
  const cy = r.y + r.h / 2
  drawUiText(a, x, cy, z, color, 'left', ol, BLACK); x += measure(a, z)
  actionIcon(x + z * 0.475, cy, z * 1.15, !o.off); x += z * 0.95
  drawUiText(b, x, cy, z, color, 'left', ol, BLACK)
}

/** The opening of a Standoff in the world (the pirate glides alongside): the bars, the word Standoff and the Skip button (Backspace / Circle skips it); no labels yet. Returns the skip button's rectangle for the taps. */
export function drawBattleIntro(layout: BattleLayout, mouse: { x: number; y: number } | null, toastUp: boolean): void {
  const l = layout, k = l.k
  rect(l.top, INK); rect(l.bottom, INK)
  if (!toastUp) drawUiText(battleText('standoffOpening'), l.top.w / 2, l.caption.cy, Math.min(l.top.h * 0.56, 30 * k), WHITE, 'center', Math.max(1.5, 2.5 * k), BLACK)
  button(l.skip, battleText('skipIntro'), k, { hot: hover(l.skip, mouse) })
}

/** Draws the Standoff's screen; returns the label boxes (empty unless the player is choosing). */
export function drawBattle(p: BattleDraw): LabelBox[] {
  const { run, layout: l, mouse } = p, k = l.k, phase = run.phase, mid = (l.top.w) / 2
  rect(l.top, INK); rect(l.bottom, INK)
  // top bar: the caption and the Actions pips
  if (!p.toastUp) {
    const text = phase === 'aim' && run.ui.confirm ? battleText('confirmYield') : phase === 'aim' && run.ui.armed ? armedText(run) : phase === 'over' && run.ending === 'loot' && run.ui.out.armed ? battleText(run.ui.out.sel === 0 ? 'armedTake' : 'armedLetGo') : captionOf(run), size = Math.min(l.top.h * 0.56, 30 * k), w = measure(text, size), s = w > l.caption.maxW ? size * l.caption.maxW / w : size
    const tw = Math.min(w, l.caption.maxW), cx = Math.max(l.caption.l + tw / 2, Math.min(l.caption.r - tw / 2, mid)) // (centred on the screen when it fits between the pause button and the pips)
    drawUiText(text, cx, l.caption.cy, s, phase === 'over' ? GOLD : WHITE, 'center', Math.max(1.5, 2.5 * k), BLACK)
  }
  if (phase === 'aim') {
    const me = run.s.ships.player, max = ordersOf(me), ps = 15 * k, gap = 5 * k, total = max * ps + (max - 1) * gap, x0 = l.pips.x + l.pips.w - total, cy = l.pips.h / 2
    drawUiText(battleText('orders'), x0 - 8 * k, cy, 14 * k, WHITE, 'right', Math.max(1, 2 * k), BLACK)
    for (let i = 0; i < max; i++) actionIcon(x0 + i * (ps + gap) + ps / 2, cy, ps * 1.5, i < run.s.orders) // (Q399: the Actions left, as bolts; spent ones dark)
  }
  status(l.statusYou, 'player', p); status(l.statusThem, 'enemy', p); drawOdds(p)
  // bottom bar
  if (phase === 'show') button(l.skip, battleText('skip'), k, { hot: hover(l.skip, mouse) })
  else if (phase === 'over' && run.ending === 'loot') { const o = run.ui.out; button(l.yes, battleText('takeCargo'), k, { focus: o.sel === 0, armed: o.sel === 0 && o.armed, hot: hover(l.yes, mouse) }); button(l.no, battleText('letGo'), k, { focus: o.sel === 1, armed: o.sel === 1 && o.armed, hot: hover(l.no, mouse) }) }
  else if (phase === 'over') button(l.again, battleText(run.ending === 'continue' ? 'continue' : 'again'), k, { focus: true, hot: hover(l.again, mouse) })
  else if (run.ui.confirm) { button(l.yes, battleText('confirmYes'), k, { focus: run.ui.ask === 0, hot: hover(l.yes, mouse) }); button(l.no, battleText('confirmNo'), k, { focus: run.ui.ask === 1, hot: hover(l.no, mouse) }) }
  else {
    for (const a of l.actions) { const on = run.ui.action === a.id; button(a.rect, actionName(a.id), k, { cost: costOf(a.id), focus: on, armed: on && run.ui.armed, accent: a.id === 'endTurn', off: a.id !== 'yield' && a.id !== 'endTurn' && !canAct(run.s, a.id === 'fire' ? { kind: 'fire', part: run.ui.part } : { kind: a.id }).ok, hot: hover(a.rect, mouse) }) }
  }
  // footer (desktop)
  if (!l.touch) {
    const f = l.footer
    if (p.family) {
      const items: [PadSlot, string][] = phase === 'over' ? (run.ending === 'loot' ? [['dpad', battleText('padChoose')], ['south', battleText(run.ui.out.armed ? 'padConfirm' : 'padAccept')], ['east', battleText('padBack')]] : [['south', battleText(run.ending === 'continue' ? 'continue' : 'again')]]) : phase === 'show' ? [['east', battleText('skip')], ['options', 'Pause']] : [['lstick', battleText('padTarget')], ['dpad', battleText('padAction')], ['south', battleText(run.ui.armed ? 'padConfirm' : 'padChoose')], ['east', battleText('padBack')], ['options', 'Pause']]
      const gs = 24 * k, ts = 13 * k, gap = 5 * k, sp = 22 * k
      const w = items.map(([, t]) => gs + gap + measure(t, ts)), total = w.reduce((a, b) => a + b, 0) + sp * (items.length - 1)
      let x = f.cx - total / 2
      items.forEach(([slot, t], i) => { drawGlyph(padGlyphId(p.family!, slot), x + gs / 2, f.cy, gs, 1); drawUiText(t, x + gs + gap, f.cy, ts, WHITE, 'left', Math.max(1, 1.5 * k), BLACK); x += w[i]! + sp })
    } else {
      const text = phase === 'over' ? battleText(run.ending === 'loot' ? 'footerLoot' : run.ending === 'continue' ? 'footerContinue' : 'footerAgain') : phase === 'show' ? 'Backspace: skip   P: pause' : battleFooter(), size = 13 * k, w = measure(text, size)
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
  // the labels stand in a column beside the ship (right of it, else left), each with a line to its point on the ship; a side whose column would run into the screen edge or a status panel (Q388: the panels are taller now) loses
  const right = cx0 + half + colW / 2 + 18 * k, left = cx0 - half - colW / 2 - 18 * k
  const blocked = (x: number): boolean => x - colW / 2 < 6 * k || x + colW / 2 > stage.w - 6 * k || [l.statusYou, l.statusThem].some((r) => x - colW / 2 < r.x + r.w && x + colW / 2 > r.x)
  const colX = !blocked(right) ? right : !blocked(left) ? left : right + colW / 2 > stage.w - 6 * k ? left : right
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
