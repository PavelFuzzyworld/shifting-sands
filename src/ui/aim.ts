// The targeting panel's screen (Q497, replaces src/ui/battle.ts's Standoff screen): a PARCHMENT at the left of the frozen 3D view (like the map and the book) with the title and distance + the position's name ("Stern rake"), a status block per ship,
// the strip of rows (Cannons, Defence, Interact, Back to the helm; Q637, one column also on touch: the chosen one in focus, greyed ones with the reason or the seconds left and a fill that runs while it reloads / cools), a RING at the focused row's right end that fills while it is held (the do glyph inside it), the odds line and the
// pad / key footer; right of it the part LABELS stand in their compass slots round the pirate ship with a leader line to the part (hit chance for the chosen weapon, "--" when it cannot be aimed, "gone" for a lost part). While a fight is on and the panel
// is closed `drawFightHud` shows one parchment block: a bar per action (the cannons' reload, Brace, Patch, Hail), the pirate's part health bars and the Aim hint chip. The layout is src/sim/aimLayout.ts and the grid src/sim/aimGrid.ts (pure, tested); the selection src/sim/aimUi.ts.
import { Color, drawLine, drawPoly, drawRect, vec2 } from 'littlejsengine'
import { battleText } from '../content/battle.ts'
import { namedTitleOfShip } from '../content/pirates.ts'
import { isBaseShipId } from '../sim/namedIds.ts'
import { TUNING } from '../sim/tuning.ts'
import { battleFooter, battleListFooter, FOOTER_WORDS, type PadSlot } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import type { Part } from '../sim/battle.ts'
import { holdShare as listShare } from '../sim/holdList.ts'
import { listDesc, listRows, ringOf, type AimLayout } from '../sim/aimLayout.ts'
import { choiceOf, entryState, rowEnabled, holdShare, isValueRow, outcomeRows, questionRows, valueText, type AimCtx, type AimUi, type StripId } from '../sim/aimUi.ts'
import { describeEntry } from '../sim/aimDescribe.ts'
import { aimChance, fightSecs, cannonShare, cannonTotal, coolOf, outcomeText, partCondition, reasonText, shipOf, sailMulOf, type Fight, type FightShip, type ShipId } from '../sim/fight.ts'
import { positionId, geoOf } from '../sim/fightGeometry.ts'
import { fightCrewLine } from '../content/skills.ts'
import { pirateTraits } from '../sim/skills.ts'
import { oddsNow, type OddsRating } from '../sim/fightOdds.ts'
import type { Rect } from '../sim/uiKit.ts'
import { wrapText } from '../sim/uiKit.ts'
import type { EntryId } from '../sim/weapons.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { drawZoneMap } from './zoneMap.ts'
import { crossGlyph, drawBorderFill, drawHoldRows, drawRowRing, holdByPointer, holdLabel } from './holdList.ts'
import { padGlyphId } from './glyphs.ts'
import { drawIcon, type IconId } from './icons.ts'
import { PARCH_INK, THEMES, drawBar, drawInset, drawParchment, drawTextLines, drawUiText, measure } from './kit.ts'

const GOLD = new Color(0.78, 0.5, 0.05, 1), GOLD_BRIGHT = new Color(1, 0.8, 0.3, 1), RED = new Color(0.7, 0.18, 0.12, 1), GREEN = new Color(0.22, 0.5, 0.16, 1), GREY = new Color(0.45, 0.4, 0.34, 1), TRACK = new Color(0.3, 0.18, 0.08, 0.3)
const T = THEMES.rpg
const STAT_ICON: Record<Part | 'morale', IconId> = { morale: 'award', hull: 'shield', sails: 'flag', gun: 'blast', crew: 'crew' }
/** A part's label word; the pirate base's hull is its Walls (Q772 S3b). */
const partName = (p: Part, base = false): string => battleText(p === 'hull' ? (base ? 'partWalls' : 'partHull') : p === 'sails' ? 'partSails' : p === 'gun' ? 'partGun' : 'partCrew')
/** The title of the enemy's block: a named ship's name, the pirate base's, else 'Pirates'. */
const foeTitle = (id: string): string => namedTitleOfShip(id) ?? battleText(isBaseShipId(id) ? 'baseTitle' : 'them')
export const rect = (r: Rect, c: Color): void => drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(r.w, r.h), c, 0, false, true)
const hover = (r: Rect, m: { x: number; y: number } | null): boolean => !!m && m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h
const ink = (c: Color, a: number): Color => new Color(c.r, c.g, c.b, a)

export interface AimDraw {
  f: Fight
  ui: AimUi
  ctx: AimCtx
  layout: AimLayout
  mode: 'aim' | 'outcome'
  /** The outcome screen's ending ('loot': Take / Let go; 'continue'; 'again': a test scene). */
  ending: 'continue' | 'loot' | 'again'
  family: PadFamily | null
  /** The mouse (desktop): hover highlights; null on touch. */
  mouse: { x: number; y: number } | null
  /** The seconds a mouse / finger has held a row are in `ui.hold`; this says whether one is held (on touch the ring shows only then). */
  doDown: boolean
}

const entryName = (e: StripId): string => battleText(e)
/** Text fitted to a width (shrinks, never below a floor). */
function fit(text: string, x: number, y: number, size: number, room: number, color: Color, align: 'left' | 'center' | 'right' = 'left'): void {
  const w = measure(text, size)
  drawUiText(text, x, y, w > room ? Math.max(7, size * room / Math.max(1, w)) : size, color, align, 0)
}

/** One ship's status block: its name (with, at the right, the fire's countdown, the ship's fate or the speed lost with its sails), hull, sails, guns, crew, morale (icon, name, bar, numbers). */
function status(r: Rect, ship: FightShip, p: AimDraw): void {
  const L = p.layout, k = L.k, line = L.statLine, s = ship.stats, ts = line * (L.touch ? 0.72 : 0.8), x0 = r.x + 2 * k
  const youTeam = ship.side === 'player'
  drawUiText(youTeam ? battleText('you') : foeTitle(ship.id), x0, r.y + line * 0.5, line * 0.85, youTeam ? GREEN : RED, 'left', 0) // (Q771: a named ship's block carries its name)
  if (ship.fire !== undefined && ship.status === 'in') drawUiText(battleText('burnLeft', { n: fightSecs(ship.fire) }), r.x + r.w - 8 * k, r.y + line * 0.5, ts * 0.9, RED, 'right', 0)
  else if (ship.status === 'in' && sailMulOf(ship) < 0.999) drawUiText(battleText('speedDown', { n: Math.round((1 - sailMulOf(ship)) * 100) }), r.x + r.w, r.y + line * 0.5, ts * 0.9, RED, 'right', 0)
  else if (ship.status !== 'in') drawUiText(battleText(ship.status === 'sunk' ? 'shipSunk' : ship.status === 'struck' ? 'struck' : 'escaped', { who: '' }).replace(/^: /, ''), r.x + r.w, r.y + line * 0.5, ts * 0.9, GREY, 'right', 0)
  const base = isBaseShipId(ship.id) // (Q772 S3b: the base has Walls and Guns only: no Sails, Crew or morale rows)
  const all: [Part | 'morale', string, number, number][] = [['hull', partName('hull', base), s.hull, s.hullMax], ['sails', partName('sails'), s.sailHp.filter((h) => h > 0).length, s.sailHp.length], ['gun', partName('gun'), s.guns.port + s.guns.starboard, s.gunsMax.port + s.gunsMax.starboard], ['crew', partName('crew'), s.crew, s.crewMax], ['morale', battleText('morale'), s.morale, s.moraleMax]]
  const rows = base ? all.filter(([kind]) => kind === 'hull' || kind === 'gun') : all
  const numW = measure('88/88', ts), nameW = Math.max(...rows.map((q) => measure(q[1], ts)))
  rows.forEach(([kind, name, v, max], i) => {
    const cy = r.y + line * (i + 1.5), f = max > 0 ? v / max : 0, col = f > 0.5 ? GREEN : f > 0.25 ? GOLD : RED
    drawIcon(STAT_ICON[kind], x0 + line * 0.4, cy, line * 0.85, PARCH_INK)
    drawUiText(name, x0 + line * 0.95, cy, ts, PARCH_INK, 'left', 0)
    const bx = x0 + line * 0.95 + nameW + 4 * k, bw = Math.max(6 * k, r.x + r.w - numW - 4 * k - bx), bh = Math.max(3, line * 0.26)
    rect({ x: bx, y: cy - bh / 2, w: bw, h: bh }, TRACK); rect({ x: bx, y: cy - bh / 2, w: bw * f, h: bh }, col)
    drawUiText(`${v}/${max}`, r.x + r.w, cy, ts, f <= 0 ? GREY : PARCH_INK, 'right', 0)
  })
  // Q657 S4 (Pavel, Q497 answers): the crew's skills, and the pirates' traits (good / bad), under the bars
  if (base) return
  const ts7 = youTeam ? [] : pirateTraits(ship.skills), shown = [ts7.find((t) => t.good), ts7.find((t) => !t.good)].filter((t) => !!t).map((t) => t!.id) // (at most ONE good trait and the bad one: the line must fit a phone's half block)
  let crew = fightCrewLine(ship.skills, shown)
  if (shown.length > 1 && measure(crew, ts) > r.w - 4 * k) crew = fightCrewLine(ship.skills, [ts7[0]!.id]) // (still too long: the first trait only)
  fit(crew, x0, r.y + line * 6.5, ts, r.w - 4 * k, PARCH_INK)
}

/** Progress 0..1 of what an entry is waiting for (a reload or a cooldown), or undefined when it is ready. */
function waiting(f: Fight, ui: AimUi, e: StripId, ctx: AimCtx): number | undefined {
  const st = entryState(ctx, ui, e), me = shipOf(f, ui.actor)
  if (st.ok || !me || st.reason !== 'reloading' && st.reason !== 'cooling' || st.left === undefined) return undefined
  const o = e === 'leave' ? undefined : choiceOf(ui, e), total = o === 'cannons' ? cannonTotal(me) : o === 'brace' || o === 'patch' || o === 'hail' ? coolOf(me, o) : 1
  return Math.max(0, Math.min(1, 1 - st.left / Math.max(0.01, total)))
}

/** The ring on the focused row (src/ui/holdList.ts drawRowRing): a track, the fill (the hold, gold bright) and, inside, the do glyph (the pad's Cross, or the Enter key; none on touch). A greyed row: grey ring, no fill. */
function ring(r: Rect, p: AimDraw, ok: boolean, share: number): void {
  const L = p.layout
  drawRowRing(ringOf(r, L.k, L.touch), ok, share, L.touch ? undefined : crossGlyph(p.family), L.k, ok ? 1 : 0.4)
}
/** A small solid triangle pointing left / right, centred at (cx, cy). */
function arrow(cx: number, cy: number, size: number, dir: -1 | 1, c: Color): void {
  drawPoly([vec2(dir * size * 0.5, 0), vec2(-dir * size * 0.5, -size * 0.6), vec2(-dir * size * 0.5, size * 0.6)], c, 0, c, vec2(cx, cy), 0, false, true)
}

/** A strip entry: the row sprite (focus / normal / greyed), its name, the note (the reason; Cannons: the ammunition between two arrows), the ring when it is the focused row and the waiting fill. */
function entry(r: Rect, e: StripId, p: AimDraw): void {
  const { f, ui, ctx, layout: L } = p, k = L.k, st = entryState(ctx, ui, e), on = ui.entry === e, ok = st.ok
  const live = rowEnabled(ctx, ui, e) // (Q637: the row is greyed only when NO choice can be used; with just the chosen one waiting, only its note and arrows go grey)
  const state = !live ? 'disabled' : on ? 'focus' : 'normal'
  const id = state === 'focus' ? T.rowFocus : state === 'disabled' ? T.rowOff : hover(r, p.mouse) ? T.rowFocus : T.row
  drawBar(id, r)
  const colour = state === 'disabled' ? T.inkOff : state === 'focus' || id === T.rowFocus ? T.inkFocus : T.ink, ol = state === 'focus' || state === 'normal' && id === T.row ? Math.max(1.5, 2 * k) : 0
  const cy = r.y + r.h * 0.46, pad = 8 * k, size = Math.min(r.h * 0.42, 22 * k), rq = ringOf(r, k, L.touch), ringing = on && (!L.touch || p.doDown)
  const right = L.touch ? r.x + r.w - pad : rq.x - 6 * k // (touch: the small cells keep the ring's room for the text; the ring covers the note while a finger holds the row)
  const name = holdLabel(entryName(e), L.touch, live), noteSize = size * 0.7, left = r.x + pad // (Q680: every strip row is held: "(hold)" on touch)
  const w = waiting(f, ui, e, ctx)
  const A = L.values.find((v) => v.id === e)
  const unbreakable = !ok && 'reason' in st && st.reason === 'unbreakable' // (Q772 S3b: the long reason has the row to itself: no ammunition arrows)
  if (A && isValueRow(e) && !unbreakable) { // a value row (Cannons, Defence, Interact; Q637): name, then [left arrow] the choice (or the reason while it cannot be done) [right arrow]; both arrows always work (they wrap)
    const note = !ok && 'reason' in st ? reasonText(st.reason, st.left) : valueText(ui, e), ac = ok ? colour : T.inkOff, as = Math.min(r.h * 0.3, 14 * k)
    const nameRoom = A.left.x + A.left.w * 0.5 - left, z = Math.min(1, nameRoom / Math.max(1, measure(name, size)))
    drawUiText(name, left, cy, size * z, colour, 'left', ol, T.outline)
    arrow(A.left.x + A.left.w - as * 0.9 - 2 * k, cy, as, -1, ac); arrow(A.right.x + as * 0.9 + 2 * k, cy, as, 1, ac)
    fit(note, A.slot.x + A.slot.w / 2, cy, noteSize, A.slot.w, ac, 'center')
  } else {
    const note = !ok ? ('reason' in st ? reasonText(st.reason, st.left) : '') : ('makesHostile' in st && st.makesHostile ? battleText('makesHostile') : '')
    const room = right - left, need = measure(name, size) + (note ? measure(note, noteSize) + 8 * k : 0), z = need > room ? room / need : 1
    drawUiText(name, left, cy, size * z, colour, 'left', ol, T.outline)
    if (note && !(L.touch && ringing)) drawUiText(note, right, cy, noteSize * z, colour, 'right', ol, T.outline)
  }
  if (ringing) { if (L.touch || holdByPointer()) { drawBorderFill(r, ok ? holdShare(ui) : 0, k); if (!L.touch) ring(r, p, ok, 0) } else ring(r, p, ok, holdShare(ui)) } // (Q680: a finger / the mouse holding the row fills its border, white -> blue; Cross / Enter the ring round the glyph)
  if (w !== undefined) { const bh = Math.max(3, 4 * k), by = r.y + r.h * 0.8; rect({ x: r.x + pad, y: by, w: right - r.x - pad, h: bh }, new Color(0, 0, 0, 0.35)); rect({ x: r.x + pad, y: by, w: (right - r.x - pad) * w, h: bh }, GOLD_BRIGHT) }
}

const ODDS_COLOR: Record<OddsRating, Color> = { easy: GREEN, good: new Color(0.4, 0.55, 0.12, 1), even: GOLD, hard: new Color(0.75, 0.38, 0.1, 1), deadly: RED }
const ODDS_ID: Record<OddsRating, 'oddsEasy' | 'oddsGood' | 'oddsEven' | 'oddsHard' | 'oddsDeadly'> = { easy: 'oddsEasy', good: 'oddsGood', even: 'oddsEven', hard: 'oddsHard', deadly: 'oddsDeadly' }

/** The footer on the parchment: the pad's buttons (when a pad is connected) or the keys, in dark ink. */
export function footer(p: { layout: Pick<AimLayout, 'k' | 'touch' | 'footer'>; family: PadFamily | null }, list = false, items?: [PadSlot, string][], keys?: string): void {
  const L = p.layout, k = L.k, f = L.footer
  if (L.touch) return
  if (p.family) {
    const its: [PadSlot, string][] = items ?? (list ? [['dpad', FOOTER_WORDS.choose], ['south', FOOTER_WORDS.holdDo]] : [['lstick', FOOTER_WORDS.target], ['rstick', FOOTER_WORDS.camera], ['dpad', FOOTER_WORDS.actionChoice], ['south', FOOTER_WORDS.holdDo]])
    const lay = (z: number) => { const gs = 26 * k * z, ts = 15 * k * z, gap = 4 * k * z, sp = 12 * k * z, ws = its.map(([, t]) => gs + gap + measure(t, ts)); return { gs, ts, gap, sp, ws, total: ws.reduce((a, b) => a + b, 0) + sp * (its.length - 1) } }
    let q = lay(1); if (q.total > f.maxW) q = lay(Math.max(0.4, f.maxW / q.total * 0.98))
    let x = f.cx - q.total / 2
    its.forEach(([slot, t], i) => { drawGlyph(padGlyphId(p.family!, slot), x + q.gs / 2, f.cy, q.gs, 1); drawUiText(t, x + q.gs + q.gap, f.cy, q.ts, PARCH_INK, 'left', 0); x += q.ws[i]! + q.sp })
  } else {
    const size = 14 * k, lines = wrapText((keys ?? (list ? battleListFooter() : battleFooter())).replace(/ {3,}/g, '  |  '), f.maxW, (t) => measure(t, size))
    drawTextLines(lines, f.cx, f.cy - ((lines.length - 1) * 17 * k) / 2, size, 17 * k, PARCH_INK, 'center', 0)
  }
}

/** The panel: the parchment, the status blocks, the strip (or the Yield question / the outcome buttons), the odds and the footer, then the labels over the pirate ship. */
export function drawAim(p: AimDraw): void {
  const { f, ui, ctx, layout: L } = p, k = L.k, me = shipOf(f, ui.actor), tgt = shipOf(f, ui.target.ship)
  rect({ x: L.parch.x + 5 * k, y: L.parch.y + 6 * k, w: L.parch.w, h: L.parch.h }, new Color(0, 0, 0, 0.3)) // (a soft shadow: the paper lies on the view)
  drawParchment(L.parch, k, L.touch)
  const rule = (y: number): void => drawLine(vec2(L.parch.x + 18 * k, y), vec2(L.parch.x + L.parch.w - 18 * k, y), 2, ink(PARCH_INK, 0.45), vec2(), 0, false, true) // (hand-ruled lines between the parts, like the map's)
  if (!L.touch) { rule((L.status[0]?.y ?? 0) - 3 * k); rule(L.stripY - 6 * k); rule(L.odds.y - 2 * k) }
  // the title: where the shooter lies from the target (the named position) and the distance (after the fight: how it ended)
  const geo = me && tgt && ctx.poses[me.id] && ctx.poses[tgt.id] ? geoOf(ctx.poses[me.id]!, ctx.poses[tgt.id]!) : undefined
  if (geo && tgt && isBaseShipId(tgt.id)) geo.aspect = 'beam' // (Q772 S3b: a wall has no bow or stern: the title says Broadside)
  if (p.mode === 'outcome' && f.over) fit(outcomeText(f.over), L.title.x, L.title.y + L.title.h / 2, (L.touch ? 20 : 28) * k, L.title.w, PARCH_INK)
  else if (geo) fit(`${battleText(positionId({ aspect: geo.aspect }))} - ${battleText('distance', { n: Math.round(geo.dist) })}`, L.title.x, L.title.y + L.title.h / 2, (L.touch ? 20 : 28) * k, L.title.w, PARCH_INK)
  // the ships' status: the player's team first, then the others
  const ships = [...f.ships].sort((a, b) => Number(b.side === 'player') - Number(a.side === 'player'))
  ships.forEach((s, i) => { if (L.status[i]) status(L.status[i]!, s, p) })
  if (p.mode === 'outcome' || ui.confirm) { // Q585: the outcome panel and the Yield question are hold rows like the strip: the focused row has the ring (the Cross glyph on a desktop), its description under them
    const rows = p.mode === 'outcome' ? outcomeRows(p.ending) : questionRows(shipOf(f, ui.actor)?.skills.fighter), list = p.mode === 'outcome' ? ui.out : ui.ask
    drawHoldRows({ rows, focus: list.focus, progress: listShare(list, TUNING.holdList.hold), rects: { rows: listRows(L, rows.length) }, family: p.family, touch: L.touch, scale: k })
    text(p, rows[list.focus]?.desc, listDesc(L, rows.length))
    footer(p, true)
    if (p.mode === 'aim') oddsLine(p)
    return
  }
  for (const s of L.strip) entry(s.rect, s.id, p)
  text(p, describeEntry(p.ctx, p.ui, (pt) => partName(pt, !!tgt && isBaseShipId(tgt.id))), L.desc)
  oddsLine(p)
  footer(p)
  if (L.minimap && me && tgt && ctx.poses[me.id] && ctx.poses[tgt.id]) drawZoneMap(L.minimap, k, ctx.poses[me.id]!, ctx.poses[tgt.id]!, isBaseShipId(tgt.id))
  labels(p)
}

/** The odds line (touch: right of the title). */
function oddsLine(p: AimDraw): void {
  const { f, ctx, layout: L } = p, k = L.k, me = shipOf(f, p.ui.actor)
  if (!me || f.over || f.ships.some((x) => x.immune && x.status === 'in')) return // (Q772 S3b: nothing to win while the walls cannot be broken)
  const o = oddsNow(f, ctx.poses, me.side, ctx.dev), c = ODDS_COLOR[o.rating]
  fit(battleText('odds', { rating: battleText(ODDS_ID[o.rating]), pct: Math.round(o.win * 100) }), L.odds.x, L.odds.y + L.odds.h / 2, (L.touch ? 15 : 20) * k, L.odds.w, c)
}

/** A description (the chosen row's, src/sim/aimDescribe.ts, or a hold row's): wrapped dark ink in `r`: under the rows on the parchment (desktop), or on a small parchment card at the top of the view (touch); shrinks to fit its box. */
export function text(p: { layout: Pick<AimLayout, 'k' | 'touch'> }, words: string | undefined, r: Rect): void {
  const L = p.layout, k = L.k
  if (!words || r.w <= 0) return
  const pad = L.touch ? 6 * k : 0, room = r.w - 2 * pad
  if (L.touch) { rect({ x: r.x + 3 * k, y: r.y + 4 * k, w: r.w, h: r.h }, new Color(0, 0, 0, 0.3)); drawParchment(r, k, true) }
  let size = (L.touch ? 12 : 15) * k, lines = wrapText(words, room, (t) => measure(t, size))
  while (size > 7 * k && lines.length * size * 1.2 > r.h - 2 * pad) { size *= 0.92; lines = wrapText(words, room, (t) => measure(t, size)) }
  drawTextLines(lines, r.x + pad, r.y + pad + size * 0.6, size, size * 1.2, PARCH_INK, 'left', 0)
}

/** The part labels: a chip in each slot with a leader line to the part's point on the ship. */
function labels(p: AimDraw): void {
  const { f, ui, ctx, layout: L, mouse } = p, k = L.k, me = shipOf(f, ui.actor)
  if (!me) return
  const needs = ui.entry === 'cannons'
  for (const s of ctx.grid) {
    const sh = shipOf(f, s.ship)
    if (!sh) continue
    const focus = needs && ui.target.ship === s.ship && ui.target.part === s.part, gone = s.gone || sh.status !== 'in', hot = hover(s.hit, mouse)
    const c = s.rect, cx = c.x + c.w / 2, cy = c.y + c.h / 2
    const ex = s.anchor.x < c.x ? c.x : s.anchor.x > c.x + c.w ? c.x + c.w : cx, ey = s.anchor.y < c.y ? c.y : s.anchor.y > c.y + c.h ? c.y + c.h : cy
    const dim = gone || !needs
    const halo = new Color(0.98, 0.93, 0.8, dim ? 0.5 : 0.95) // (a light halo under the dark line and dot: they read on sand, on dark hulls and on water alike)
    drawLine(vec2(s.anchor.x, s.anchor.y), vec2(ex, ey), Math.max(4, 5.5 * k), halo, vec2(), 0, false, true)
    drawLine(vec2(s.anchor.x, s.anchor.y), vec2(ex, ey), Math.max(2, 3 * k), ink(focus ? GOLD : PARCH_INK, dim ? 0.55 : 1), vec2(), 0, false, true)
    rect({ x: s.anchor.x - 7 * k, y: s.anchor.y - 7 * k, w: 14 * k, h: 14 * k }, halo)
    rect({ x: s.anchor.x - 4.5 * k, y: s.anchor.y - 4.5 * k, w: 9 * k, h: 9 * k }, ink(focus ? GOLD : PARCH_INK, dim ? 0.55 : 1))
    if (focus) rect({ x: c.x - 3 * k, y: c.y - 3 * k, w: c.w + 6 * k, h: c.h + 6 * k }, GOLD_BRIGHT)
    else if (hot) rect({ x: c.x - 2 * k, y: c.y - 2 * k, w: c.w + 4 * k, h: c.h + 4 * k }, ink(GOLD, 0.8))
    drawInset(c, T, 0.3 * k)
    const ch = gone ? undefined : aimChance(f, ui.actor, s.ship, s.part, ui.ammo, ctx.poses, { dev: ctx.dev })
    const text = s.gone || (sh.status === 'in' && partCondition(sh.stats, s.part) <= 0 && s.part !== 'hull') ? battleText('partGone', { part: partName(s.part, isBaseShipId(s.ship)) }) : ch !== undefined ? battleText('chance', { part: partName(s.part, isBaseShipId(s.ship)), pct: ch }) : battleText('chanceNone', { part: partName(s.part, isBaseShipId(s.ship)) })
    fit(text, cx, cy - 2 * k, Math.min(c.h * 0.5, 15 * k), c.w - 8 * k, dim || ch === undefined ? GREY : focus ? GOLD : PARCH_INK, 'center')
    if (!gone) { const cond = partCondition(sh.stats, s.part), bw = c.w - 14 * k, bx = c.x + 7 * k, by = c.y + c.h - 6 * k; rect({ x: bx, y: by, w: bw, h: 2.5 * k }, TRACK); rect({ x: bx, y: by, w: bw * cond, h: 2.5 * k }, cond > 0.5 ? GREEN : cond > 0.25 ? GOLD : RED) }
  }
}

export interface HudDraw {
  /** The fight (undefined: only the Aim hint is drawn). */
  f?: Fight
  actor: ShipId
  /** The enemy ship whose health is shown. */
  foe?: ShipId
  /** The screen's UI scale, whether it is touch and the pad family for the glyph. */
  k: number; touch: boolean
  family: PadFamily | null
  /** Square (F) works now: show the small Aim hint (desktop; touch has the AIM button). */
  aimHint: boolean
  /** Q660: the hint chip's words when it is not the Aim hint ('Photograph': Square with a camera). */
  hintText?: string
  /** The block's bottom edge and the free span (left / right edges) it may stand in. */
  bottom: number; left: number; right: number
}

/** The ACTIONS the player's bars show, in the strip's order (Yield has no cooldown). */
const HUD_ACTIONS = ['cannons', 'brace', 'patch', 'hail'] as const
const HUD_HEALTH = ['hull', 'sails', 'gun', 'crew', 'morale'] as const
/**
 * A bar's NAME. One place on purpose: icons for the player's actions and a silhouette for the enemy (Pavel 2026-11-20: later) replace what this draws, nothing else changes.
 */
function barName(kind: (typeof HUD_ACTIONS)[number] | (typeof HUD_HEALTH)[number], x: number, y: number, size: number, base = false): void {
  const text = (HUD_ACTIONS as readonly string[]).includes(kind) ? battleText(kind as EntryId) : kind === 'morale' ? battleText('morale') : partName(kind as Part, base)
  drawUiText(text, x, y, size, PARCH_INK, 'left', 0)
}

/** A bar: a track, the fill, and the words at its right end. */
function bar(x: number, y: number, w: number, h: number, share: number, color: Color, words: string, size: number, wordsW: number): void {
  const bw = Math.max(6, w - wordsW)
  rect({ x, y: y - h / 2, w: bw, h }, TRACK); rect({ x, y: y - h / 2, w: bw * Math.max(0, Math.min(1, share)), h }, color)
  drawUiText(words, x + w, y, size, PARCH_INK, 'right', 0)
}

/** Where `drawFightHud` puts its parchment block (pure): the touch help moves its gesture labels clear of it (Q529). */
export function fightHudRect(p: Pick<HudDraw, 'k' | 'touch' | 'bottom' | 'left' | 'right'>): Rect {
  const k = p.k, rowH = (p.touch ? 15 : 21) * k, pad = 8 * k, colW = Math.min((p.touch ? 150 : 235) * k, (p.right - p.left - 3 * pad) / 2)
  const w = 2 * colW + 3 * pad, h = (1 + HUD_HEALTH.length) * rowH + 2 * pad
  return { x: (p.left + p.right) / 2 - w / 2, y: p.bottom - h, w, h }
}

/**
 * While a fight is on and the panel is closed: ONE parchment block (Pavel 2026-11-20): on the left the player's side, a bar for each action (name, a bar that fills while it cools and is lit when ready, the seconds left in words), on the right the enemy's
 * health bars (Hull, Sails, Guns, Crew, Morale: the panel's status rows). It stands bottom centre, clear of the ships. The Square (F) Aim hint is a separate small chip above it. With no fight only the hint is drawn.
 */
export function drawFightHud(p: HudDraw): void {
  const { f, k } = p, me = f ? shipOf(f, p.actor) : undefined, foe = f && p.foe ? shipOf(f, p.foe) : undefined
  let top = p.bottom
  if (f && me && foe) {
    const r = fightHudRect(p), rowH = (p.touch ? 15 : 21) * k, pad = 8 * k, ts = rowH * 0.66, colW = (r.w - 3 * pad) / 2
    drawParchment(r, k, true)
    const nameW = Math.max(...[...HUD_ACTIONS, ...HUD_HEALTH].map((q) => measure(((HUD_ACTIONS as readonly string[]).includes(q) ? battleText(q as EntryId) : q === 'morale' ? battleText('morale') : partName(q as Part)), ts))) + 6 * k
    const x0 = r.x + pad, x1 = r.x + 2 * pad + colW, barH = Math.max(4, rowH * 0.34), wordsW = Math.max(measure('88/88', ts), measure('88.8 s', ts)) + 4 * k // (Q797: a countdown has one decimal now)
    drawUiText(battleText('you'), x0, r.y + pad + rowH * 0.5, ts * 1.1, GREEN, 'left', 0)
    const base = isBaseShipId(foe.id) // (Q772 S3b: the pirate base: Walls and Guns only, no Hail bar)
    drawUiText(foeTitle(foe.id), x1, r.y + pad + rowH * 0.5, ts * 1.1, RED, 'left', 0)
    HUD_ACTIONS.filter((a) => a !== 'hail' || (!namedTitleOfShip(foe.id) && !base)).forEach((a, i) => { // (Q771: no Hail bar against a named ship, which never surrenders)
      const cy = r.y + pad + rowH * (i + 1.5), left = a === 'cannons' ? me.reload : me.cool[a], share = a === 'cannons' ? cannonShare(me) : left <= 0 ? 1 : 1 - left / Math.max(0.01, coolOf(me, a)), ready = left <= 0
      barName(a, x0, cy, ts)
      bar(x0 + nameW, cy, colW - nameW, barH, ready ? 1 : share, ready ? GREEN : GOLD, ready ? '' : `${fightSecs(left)} s`, ts, wordsW)
    })
    HUD_HEALTH.filter((q) => !base || q === 'hull' || q === 'gun').forEach((q, i) => {
      const cy = r.y + pad + rowH * (i + 1.5), s = foe.stats, v = q === 'hull' ? [s.hull, s.hullMax] : q === 'sails' ? [s.sailHp.filter((h) => h > 0).length, s.sailHp.length] : q === 'gun' ? [s.guns.port + s.guns.starboard, s.gunsMax.port + s.gunsMax.starboard] : q === 'crew' ? [s.crew, s.crewMax] : [s.morale, s.moraleMax]
      const share = v[1]! > 0 ? v[0]! / v[1]! : 0
      barName(q, x1, cy, ts, base)
      bar(x1 + nameW, cy, colW - nameW, barH, share, share > 0.5 ? GREEN : share > 0.25 ? GOLD : RED, `${v[0]}/${v[1]}`, ts, wordsW)
    })
    top = r.y
  }
  if (p.aimHint && !p.touch) { // the small hint: the button's glyph and the words
    const text = p.hintText ?? battleText('aimHint'), ts = 14 * k, w = 40 * k + measure(text, ts) + 14 * k, h = 32 * k, r: Rect = { x: (p.left + p.right) / 2 - w / 2, y: top - h - 4 * k, w, h }
    drawParchment(r, k, true)
    if (p.family) drawGlyph(padGlyphId(p.family, 'west'), r.x + 22 * k, r.y + h / 2, 24 * k, 1); else drawGlyph('key_f', r.x + 22 * k, r.y + h / 2, 24 * k, 1)
    drawUiText(text, r.x + 38 * k, r.y + h / 2, ts, PARCH_INK, 'left', 0)
  }
}
