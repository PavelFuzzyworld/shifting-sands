// Where the Standoff's screen furniture goes (Q376), PURE (no engine, no DOM; src/ui/battle.ts draws it): a top bar (the turn caption, the Orders pips), a bottom bar (the action buttons, END TURN; SKIP while the shots play; Again when it is over;
// Yield / Fight on while the question is up; the pad / key footer on a desktop), the two ships' status panels and the odds chip, and the hit rectangles of the part labels. `k` is the UI scale (CSS px to canvas px). On touch every button is at least
// TOUCH.minTarget (44) CSS px high and wide, and a label's tap area is padded to it. Fits 800x330 and 1280x720 (test/battleLayout.test.ts).
import { PARTS, type Part } from './battle.ts'
import { MENU_ACTIONS, type MenuAction, type UiPick } from './battleUi.ts'
import { pickRect, type Rect } from './uiKit.ts'

export interface BattleLayout {
  k: number
  touch: boolean
  top: Rect
  bottom: Rect
  /** The bottom bar left to right: the five actions, then END TURN (also in `endTurn`), the order the D-pad walks (Q388). */
  actions: { id: MenuAction; rect: Rect }[]
  endTurn: Rect
  skip: Rect
  again: Rect
  yes: Rect
  no: Rect
  /** The caption's centre and the room it has (the top bar between the pause button / the margin and the Orders pips). */
  caption: { cx: number; cy: number; maxW: number; /** The free span (px) the text may use, left and right edge. */ l: number; r: number }
  pips: Rect
  /** The two status panels (under the top bar, the player's left, the pirates' right: a name line, then one line per stat, Q388), the odds chip between them (how the fight looks for us), and the footer's centre line (desktop: in the bottom bar's lower part). */
  statusYou: Rect
  statusThem: Rect
  /** The height of one stat line in the status panels. */
  statLine: number
  odds: Rect
  footer: { cx: number; cy: number; maxW: number }
  /** The free band between the bars where labels may stand. */
  stage: Rect
}

/** `k` = the UI scale; `touch` = fingers (big buttons, no footer); `left` = room kept free at the top left (the touch Pause button). */
export function battleLayout(W: number, H: number, k: number, touch: boolean, left = 0): BattleLayout {
  const M = 12 * k, gap = 8 * k
  const btnH = (touch ? 46 : 46) * k
  const topH = (touch ? 44 : 54) * k
  const botH = btnH + (touch ? 14 : 20) * k + (touch ? 0 : 28 * k)
  const top: Rect = { x: 0, y: 0, w: W, h: topH }, bottom: Rect = { x: 0, y: H - botH, w: W, h: botH }
  const rowY = bottom.y + (touch ? 7 : 10) * k
  // five actions and END TURN across the bar
  const five = MENU_ACTIONS.filter((a) => a !== 'endTurn'), n = five.length, endW = Math.max(touch ? 110 : 120, 0) * k, avail = W - 2 * M - endW - gap * 2
  const w = Math.min(150 * k, (avail - gap * (n - 1)) / n)
  const total = w * n + gap * (n - 1) + gap * 2 + endW, x0 = (W - total) / 2
  const actions = five.map((id, i): { id: MenuAction; rect: Rect } => ({ id, rect: { x: x0 + i * (w + gap), y: rowY, w, h: btnH } }))
  const endTurn: Rect = { x: x0 + n * (w + gap) + gap, y: rowY, w: endW, h: btnH }
  actions.push({ id: 'endTurn', rect: endTurn })
  const bw = Math.min(190 * k, (W - 2 * M - gap) / 2), pair = bw * 2 + gap
  const yes: Rect = { x: (W - pair) / 2, y: rowY, w: bw, h: btnH }, no: Rect = { x: yes.x + bw + gap, y: rowY, w: bw, h: btnH }
  const skipW = Math.min(220 * k, W - 2 * M)
  const skip: Rect = { x: W - M - skipW, y: rowY, w: skipW, h: btnH }, again: Rect = { x: (W - Math.min(260 * k, W - 2 * M)) / 2, y: rowY, w: Math.min(260 * k, W - 2 * M), h: btnH }
  const pipsW = 150 * k
  const pips: Rect = { x: W - M - pipsW, y: 0, w: pipsW, h: topH }
  const capL = Math.max(M, left), capR = pips.x - M
  const caption = { cx: (capL + capR) / 2, cy: topH / 2, maxW: Math.max(80, capR - capL), l: capL, r: capR }
  // the status panels: a name line and five stat lines (morale, hull, sails, guns, crew), each with an icon, a bar and the numbers (Q388)
  const line = (touch ? 15 : 19) * k, sy = top.h + 6 * k, sh = line * 6 + 8 * k, sw = Math.min(W * (touch ? 0.26 : 0.3), 230 * k), sl = Math.max(M, left)
  const ow = Math.min(W - sl - 2 * sw - 4 * M, 260 * k), odds: Rect = { x: (sl + sw + W - M - sw) / 2 - ow / 2, y: sy, w: ow, h: (touch ? 24 : 30) * k }
  return {
    k, touch, top, bottom, actions, endTurn, skip, again, yes, no, caption, pips,
    statusYou: { x: sl, y: sy, w: sw, h: sh }, statusThem: { x: W - M - sw, y: sy, w: sw, h: sh }, statLine: line, odds,
    footer: { cx: W / 2, cy: bottom.y + btnH + (touch ? 0 : 20 * k) + 4 * k, maxW: W - 2 * M },
    stage: { x: 0, y: top.h, w: W, h: bottom.y - top.h },
  }
}

export interface LabelBox { part: Part; /** The drawn box (centre-anchored in `rect`). */ rect: Rect; /** The area a tap counts in (padded to the minimum target on touch). */ hit: Rect }

/** The label boxes from the spread screen positions: each box `w` x `h` centred on (x, y) kept inside the stage; on touch the hit area is padded to `minTarget` px. */
export function labelBoxes(pos: readonly { part: Part; x: number; y: number }[], w: (p: Part) => number, h: number, stage: Rect, minTarget = 0): LabelBox[] {
  return pos.map((p) => {
    const bw = w(p.part), x = Math.max(stage.x + 4 + bw / 2, Math.min(stage.x + stage.w - 4 - bw / 2, p.x)), y = Math.max(stage.y + 4 + h / 2, Math.min(stage.y + stage.h - 4 - h / 2, p.y))
    const rect: Rect = { x: x - bw / 2, y: y - h / 2, w: bw, h }
    const hw = Math.max(bw, minTarget), hh = Math.max(h, minTarget)
    return { part: p.part, rect, hit: { x: x - hw / 2, y: y - hh / 2, w: hw, h: hh } }
  })
}

export type BattlePhaseView = 'aim' | 'show' | 'over'
/** What (x, y) hit: a label (the nearest one when taps overlap: the first in part order), an action button, END TURN, the confirm buttons; 'skip' / 'again' on their screens. */
export function pickBattle(l: BattleLayout, labels: readonly LabelBox[], phase: BattlePhaseView, confirm: boolean, x: number, y: number, loot = false): UiPick | 'skip' | 'again' | undefined {
  if (phase === 'show') return pickRect([l.skip], x, y) === 0 ? 'skip' : undefined
  if (phase === 'over' && loot) { const i = pickRect([l.yes, l.no], x, y); return i === 0 ? { kind: 'yes' } : i === 1 ? { kind: 'no' } : undefined } // (Take their cargo / Let them go)
  if (phase === 'over') return pickRect([l.again], x, y) === 0 ? 'again' : undefined
  if (confirm) { const i = pickRect([l.yes, l.no], x, y); return i === 0 ? { kind: 'yes' } : i === 1 ? { kind: 'no' } : undefined }
  const b = pickRect(l.actions.map((a) => a.rect), x, y)
  if (b >= 0) return { kind: 'action', action: l.actions[b]!.id }
  const order = [...labels].sort((a, c) => PARTS.indexOf(a.part) - PARTS.indexOf(c.part))
  const i = pickRect(order.map((q) => q.hit), x, y)
  return i >= 0 ? { kind: 'label', part: order[i]!.part } : undefined
}
