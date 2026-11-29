// The village menu (Q302) drawn while the ship lies at a dock, reskinned with the UI toolkit (Q296 phase 1): a brown panel with the village's name, the status
// lines in a beige inset, the rows as wooden buttons (the selected one beige with the pointer arrow, disabled ones grey with their note at the right) and the
// pad / key footer. Same rows, layout contract and picking as before: src/sim/villageMenu.ts (villageMenuLayout, villageMenuPick) still decides where things are.
import type { Color, TileInfo } from 'littlejsengine'
import { Color as ColorClass, drawCircle, drawRect, drawTile, timeReal, vec2 } from 'littlejsengine'
import { listKeyFooter, dockFooter, FOOTER_WORDS } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { type MenuRow, type Rect } from '../sim/uiKit.ts'
import { dockTopNoStatus, visitBase, visitCompact, listSlots, STATUS_LINES_DESKTOP, adjustArrows, menuRowRects, scrollGutterW, scrollMarkRects, statusLines, villageListRects, villageMenuLayout, type VillageInfo, type VillageRow } from '../sim/villageMenu.ts'
import { logoText } from '../content/logo.ts'
import { villageText } from '../content/village.ts'
import { vesselText } from '../content/vessel.ts'
import { VISIT_CHOOSE, type Screen } from '../sim/visit.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { bookTabRects } from '../sim/book.ts'
import { ringOf } from '../sim/holdList.ts'
import { drawSpeaker, type SpeakerView } from './portrait.ts'
import { crossGlyph, drawBorderFill, drawHoldList, drawRowRing, drawScrollMarks, holdByPointer, type HoldListView } from './holdList.ts'
import { drawBar, drawInset, drawNine, drawPadFooter, drawPanel, drawRow, arrowColor, drawSprite, drawTextFooter, drawTitleText, drawUiText, listTextSize, measure, measureTitle, rowTextFit, THEMES } from './kit.ts'

/** A hub menu (Q312: the village menu and the train menu share the drawing): the title, the status lines, the rows and the selection. */
export interface HubMenuView {
  /** Q704: the desktop Logbook's close button (layout `close`): drawn when set, lit while the mouse (screen px) is over it. */
  close?: { mouse: { x: number; y: number } }
  title: string
  lines: readonly string[]
  /** Q725 / Q746: touch, a village screen's five rows in one column (40 px rows, a tight header: the one status line shares the title's line; `visitCompact`). */
  compact?: boolean
  rows: readonly MenuRow[]
  sel: number
  /** null = keyboard. */
  family: PadFamily | null
  w: number
  h: number
  touch: boolean
  scale?: number
  /** The speaker beside the panel (Q327); without it the menu is exactly as before. */
  speaker?: SpeakerView
  /** Touch: the safe-area rectangle (notch, rounded corners). */
  safe?: Rect
  /** The footer hints (Q346: the Quests menu has its own); default = the village menu's (select / choose / go to Undock / pause). */
  footer?: { pad: Parameters<typeof drawPadFooter>[0]; keys: string }
  /** Q366: a picture to show in the status block (the sail logo on its screen): an icon tile and its tint. */
  preview?: { tile: TileInfo; color: Color }
  /** Q384: the ship's book's tab strip (it takes the title's place): the names and the open tab. */
  tabs?: { names: readonly string[]; sel: number }
  /** Q583: the village hold list instead of the rows (`rows` is ignored; the layout has VISIT_SLOTS row slots: the list's rows and the description box). */
  list?: Pick<HoldListView, 'rows' | 'focus' | 'progress' | 'hideCard'> & { /** Q584: the row places the panel is laid out for (default `visitBase`, the village's usual five, desktop and touch (Q746), `visitPlaces`; the train menu's six); `rows` / `focus` are the rows ON SCREEN (src/sim/menuList.ts `menuView`). Q627: `scroll` = the scroll markers' state (`menuView().marks`): the rows give up a column at the right for them. */ slots?: number; scroll?: { up: boolean; down: boolean; pinned: boolean } }
  /** Q583: touch: the buttons of the top band (Pause, Map, ...): the list's description card stands clear of them. */
  avoid?: readonly Rect[]
  /** Q591 slice 7: the row (by id) chosen by HOLDING Cross in a press menu (the Logbook's lumber row): it carries the hold list's ring (`drawRowRing`; the Cross glyph when focused, touch: only while a finger holds it), filled to `progress` (0..1) while held. */
  held?: { id: string; progress: number }
  /** Q667: the row (by id) that throws electric sparks (the 'buggy' respec row of the Skills screen); none when that row is not on screen. */
  spark?: string
  /** Q660 S1c: room (canvas px) kept free at the right end of a row (by id) for something drawn there afterwards (the Photos tab's thumbnail): the name fits the rest. */
  reserve?: ReadonlyMap<string, number>
  /** Q627: the plain rows' scroll markers (the Logbook's Log / Almanac lists; `menuView().marks`): the rows give up a column at the right for them. */
  scroll?: { up: boolean; down: boolean; pinned: boolean }
  /** Q544: the panel is laid out for this many row slots (default: `rows.length`), so a list page and an opened entry have the same size. */
  slots?: number
  /** Q544: an opened Almanac entry instead of the rows: its text lines in an inset (`text`), and `rows` drawn as the buttons at `buttons` (the layout's last row slot; `sel` is the selected button). */
  page?: { lines: readonly string[]; text: Rect; /** Q576: where the lines go (the text box, less the picture's side) and the picture beside them (undefined: none). */ body: Rect; picture?: { rect: Rect; tile: TileInfo }; buttons: readonly Rect[]; size: number; lineH: number; padX: number; padY: number }
}

export interface VillageMenuView extends Omit<HubMenuView, 'title' | 'lines' | 'rows' | 'sel'> {
  info: VillageInfo
  rows: readonly VillageRow[]
  sel?: number
  /** Q471: the screen the village list shows. */
  screen?: Screen
}

const DISC = new ColorClass(0.94, 0.9, 0.82), DISC_RIM = new ColorClass(0.35, 0.23, 0.13)

/** Q591: a hold / press menu's footer, made from how it chooses: D-pad select, Cross (hold to) choose, Circle back only where it goes back, Options pause; the keyboard's line from src/input/bindings.ts. */
export function menuFooter(m: { choose: 'hold' | 'press'; circle: 'back' | 'none'; values?: boolean }): { pad: Parameters<typeof drawPadFooter>[0]; keys: string } {
  const pad = [['dpad', villageText(m.values ? 'footSelectChange' : 'footSelect')], ['south', m.choose === 'hold' ? villageText('footHold') : villageText('footChoose')], ...(m.circle === 'back' ? [['east', villageText('footBack')]] : []), ['options', villageText('footPause')]]
  return { pad: pad as unknown as Parameters<typeof drawPadFooter>[0], keys: listKeyFooter(m) }
}

/** Q679: how the FOCUSED row of a mixed list is chosen ('hold' / 'press'; a row without its own way: `dflt`), for the footer's Cross line. */
export const focusedChoose = (rows: readonly { choose?: 'hold' | 'press' }[], focus: number, dflt: 'hold' | 'press'): 'hold' | 'press' => rows[focus]?.choose ?? dflt

export function drawVillageMenu(v: VillageMenuView): void {
  const logo = !!v.info.logo?.editing && !v.info.shout, ships = !!v.info.ships?.editing && !v.info.shout // (Q366 / Q591: the sail logo screen and Q505 / Q584: the Ships screen, village-list screens with their own titles)
  const listFoot = v.list ? { footer: menuFooter({ ...VISIT_CHOOSE, choose: focusedChoose(v.list.rows as readonly { choose?: 'hold' | 'press' }[], v.list.focus, VISIT_CHOOSE.choose), values: v.list.rows.some((r) => 'value' in r && !!r.value) }) } : {} // (Q591: no Circle / Back on any screen: the Back row goes up a level; a screen with value rows says Left / Right change them; Q679: the Cross line says hold only on a held row)
  drawHubMenu({ ...v, sel: v.sel ?? 0, title: ships ? vesselText('shipsTitle') : logo ? logoText('title') : v.info.name, lines: dockTopNoStatus(v.touch, v.screen ?? '', v.info) ? [] : statusLines(v.info), ...listFoot, compact: !!v.list && visitCompact(v.touch, v.list.slots ?? visitBase(v.touch)) }) // (Q725: no status line on a real dock's top screen on touch)
}

/** Q384: the tab strip: the open tab is the pressed (flat, lit) button, the others the normal wooden ones; on a desktop the previous / next tab glyphs (L1 / R1 on a pad; the keyboard's keys are in the footer) sit at its ends. */
function drawTabs(t: NonNullable<HubMenuView['tabs']>, lay: ReturnType<typeof villageMenuLayout>, family: PadFamily | null, touch: boolean, s: number, theme: typeof THEMES.rpg): void {
  const gap = (touch ? 1.5 : 2.5) * s
  const rects = bookTabRects(lay.tabs!, t.names.length).map((r0) => ({ x: r0.x + gap, y: r0.y + gap, w: r0.w - 2 * gap, h: r0.h - 2 * gap }))
  const size = Math.min(...rects.flatMap((r, i) => [r.h * 0.56, 24 * s, (r.w * 0.9) / Math.max(1, measure(t.names[i]!, 1))])) // (one size for every name: the smallest that fits them all; Pavel 2026-11-21: larger, with the wider desktop Logbook and 'Crew')
  rects.forEach((r, i) => {
    const on = i === t.sel
    drawBar(on ? theme.rowFocus : theme.row, r)
    drawUiText(t.names[i]!, r.x + r.w / 2, r.y + r.h * (on ? 0.42 : 0.46), size, on ? theme.inkFocus : theme.ink, 'center', on ? 0 : Math.max(1, 2 * s), theme.outline)
  })
  if (touch || !lay.tabGlyph || !family) return // (the keyboard's tab keys are named in the footer)
  const g = lay.tabGlyph, first = lay.tabs!, gx = (lay.tabs!.x - lay.x - lay.pad) / 2 // (half the room each side of the strip)
  drawGlyph(padGlyphId(family, 'l1'), first.x - gx, g.cy, g.size, 1)
  drawGlyph(padGlyphId(family, 'r1'), first.x + first.w + gx, g.cy, g.size, 1)
}

const SPARK_HOT = new ColorClass(1, 0.86, 0.2), SPARK_BLUE = new ColorClass(0.25, 0.6, 1), SPARK_RIM = new ColorClass(0.08, 0.12, 0.35)
/** A cheap repeatable hash in 0..1. */
const hash01 = (n: number): number => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
/** One glowing streak (a dark rim under a bright core, so it reads on the beige focus row and on the wood), screen space. */
function streak(x: number, y: number, len: number, w: number, ang: number, c: Color, alpha: number): void {
  const rim = SPARK_RIM.copy(), core = c.copy(); rim.a = 0.55 * alpha; core.a = alpha
  drawRect(vec2(x, y), vec2(len + w, w * 2.2), rim, ang, false, true)
  drawRect(vec2(x, y), vec2(len, w), core, ang, false, true)
}
/** One falling spark, `p` (0..1) through its `life` s, from `o`: an upward fan that gravity pulls down. */
function spark(o: { x: number; y: number }, seed: number, p: number, life: number, s: number, c: Color): void {
  const a = -Math.PI * (0.12 + 0.76 * hash01(seed)), sp = (70 + 110 * hash01(seed + 1)) * s // (screen y grows downward)
  const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp, g = 420 * s, tt = p * life
  const x = o.x + vx * tt, y = o.y + vy * tt + 0.5 * g * tt * tt, vyNow = vy + g * tt
  streak(x, y, Math.max(3 * s, 0.07 * Math.hypot(vx, vyNow)), 2 * s, Math.atan2(vyNow, vx), c, 1 - p * p)
}
/** Q667 (Pavel 2026-11-24: the respec button is "buggy", "maybe add an electric spark/shower to it"): ONE loose spot on the row's edge spits a shower of yellow and blue sparks and flashes now and then;
 *  it jumps to a new random place every `hop` s (a spark in flight keeps the place it left from). Pavel 2026-11-24: no arc, one spark source (yellow and blue combined) moving at random. Livelier while
 *  focused. Screen space, on the real clock (it runs while paused). */
function drawSparks(r: Rect, s: number, focus: boolean): void {
  const t = timeReal, n = focus ? 20 : 10, life = 0.6, hop = 1.3
  const spotAt = (epoch: number): { x: number; y: number } => ({ x: r.x + r.w * (0.08 + 0.84 * hash01(epoch * 29 + 0.25)), y: hash01(epoch * 29 + 0.75) < 0.6 ? r.y + 1 * s : r.y + r.h - 1 * s }) // (the top edge more often than the bottom)
  for (let i = 0; i < n; i++) {
    const ph = t / life + i / n, cyc = Math.floor(ph), seed = cyc * 31 + i * 7, born = (cyc - i / n) * life // (when this spark left the spot)
    if (hash01(seed + 5) >= 0.2) spark(spotAt(Math.floor(born / hop)), seed, ph - cyc, life, s, hash01(seed + 2) < 0.6 ? SPARK_HOT : SPARK_BLUE) // (a spark that never lit this time round: the shower stutters)
  }
  if (hash01(Math.floor(t * 18)) < (focus ? 0.35 : 0.15)) { const q = spotAt(Math.floor(t / hop)); drawCircle(vec2(q.x, q.y), 9 * s, hash01(Math.floor(t * 18) + 0.5) < 0.5 ? SPARK_HOT : SPARK_BLUE, 0, undefined, false, true) } // (the loose spot flashes)
}

export function drawHubMenu(v: HubMenuView): void {
  const s0 = v.scale ?? 1, nslots = v.slots ?? v.rows.length, lrows = v.list?.slots ?? visitBase(v.touch), lay = villageMenuLayout(v.w, v.h, v.list ? listSlots(lrows, v.touch) : nslots, v.touch, s0, !!v.speaker, v.safe, !!v.tabs, !!v.compact), theme = THEMES.rpg, cx = lay.x + lay.w / 2
  const s = s0 * (lay.fit ?? 1) // (Q579: a short desktop window shrinks the panel and everything drawn in it)
  if (v.speaker && lay.portrait) drawSpeaker(v.speaker, lay.portrait, s, v.touch)
  drawPanel({ x: lay.x, y: lay.y, w: lay.w, h: lay.h }, theme, s * (v.touch ? 0.6 : 0.8))
  if (v.tabs && lay.tabs) drawTabs(v.tabs, lay, v.family, v.touch, s, theme)
  else {
    let tsize = lay.titleSize
    const disc = v.preview && v.touch ? lay.titleSize * 1.6 + 8 * s : 0, room = lay.w - 2 * lay.pad - 20 * s - (v.compact ? 2 * disc : 0), tw = measureTitle(v.title, tsize)
    const st = v.compact && v.touch ? v.lines[0] : undefined // (Q746: the compact touch header has no status row; its one line sits after the title, on the same line, the two shrunk together to fit)
    if (st) {
      let ssize = 15 * s
      const gapT = 14 * s, sw = measure(st, ssize), k = Math.min(1, room / (tw + gapT + sw))
      tsize *= k; ssize *= k
      const tw2 = tw * k, x0 = cx - (tw2 + gapT * k + sw * k) / 2
      drawTitleText(v.title, x0, lay.titleY, tsize, theme.inkPanel, 'left', Math.max(2, 3 * s), theme.outline)
      drawUiText(st, x0 + tw2 + gapT * k, lay.titleY, ssize, theme.inkPanel, 'left', 2 * s, theme.outline)
    } else {
      if (tw > room) tsize *= room / tw
      drawTitleText(v.title, cx, lay.titleY, tsize, theme.inkPanel, 'center', Math.max(2, 3 * s), theme.outline)
    }
  }
  if (v.close && lay.close && !v.touch) { const c = lay.close, cx2 = c.x + c.w / 2, cy2 = c.y + c.h / 2; const m = v.close.mouse, hover = m.x >= c.x && m.y >= c.y && m.x < c.x + c.w && m.y < c.y + c.h; drawSprite(hover ? 'rpg.squareFocus' : 'rpg.square', cx2, cy2, c.w, c.h); drawSprite(hover ? 'rpg.cross' : 'rpg.close', cx2, cy2, c.w * 0.5) } // (Q704: a wooden square with the cross; the mouse's way to close the book)
  const lines = v.compact ? [] : v.touch ? v.lines.slice(0, 1) : v.lines
  if (v.touch) lines.forEach((t) => drawUiText(t, cx, lay.status.y + lay.status.h / 2, Math.min(15 * s, 15 * s * (lay.w - 2 * lay.pad - 20 * s) / Math.max(1, measure(t, 15 * s))), theme.inkPanel, 'center', 2 * s, theme.outline))
  else {
    drawInset(lay.status, theme, s * 0.6)
    lines.forEach((t, i) => {
      const sroom = lay.status.w - 44 * s - (v.preview ? lay.status.h : 0), tw2 = measure(t, 16 * s), size = tw2 > sroom ? 16 * s * sroom / tw2 : 16 * s
      drawUiText(t, lay.status.x + 22 * s, lay.status.y + 8 * s + 11 * s + (STATUS_LINES_DESKTOP - lines.length) * 11 * s + i * 22 * s, size, theme.inkInset, 'left')
    })
  }
  if (v.preview && !(v.tabs && v.touch)) { // (touch with tabs: the strip fills the title's place, no disc) on a cream disc at the status block's right end (touch: at the title's right), as it would sit on a sail
    const d = v.touch ? lay.titleSize * 1.6 : lay.status.h - 12 * s, px = v.touch ? lay.x + lay.w - lay.pad - d / 2 : lay.status.x + lay.status.w - d / 2 - 8 * s, py = v.touch ? lay.titleY : lay.status.y + lay.status.h / 2
    drawCircle(vec2(px, py), d, DISC, Math.max(2, d * 0.04), DISC_RIM, false, true)
    drawTile(vec2(px, py), vec2(d * 0.86, d * 0.86), v.preview.tile, v.preview.color, 0, false, undefined, false, true)
  }
  const gap = (v.touch ? 1 : 2) * s
  if (v.list) drawHoldList({ ...v.list, family: v.family, touch: v.touch, rects: villageListRects(v.w, v.h, v.touch, s0, !!v.speaker, v.safe, v.avoid, lrows, v.list.scroll, !!v.compact), ...(v.list.scroll ? { marks: v.list.scroll } : {}), scale: s })
  else if (v.page) {
    const pg = v.page
    drawInset(pg.text, theme, s * 0.6)
    if (pg.picture) { // (Q576: the picture in its own dark frame, the inset round it)
      const r = pg.picture.rect, e = 3 * s
      drawNine('rpg.insetDark', { x: r.x - e, y: r.y - e, w: r.w + 2 * e, h: r.h + 2 * e }, s * 0.35)
      drawTile(vec2(Math.round(r.x + r.w / 2), Math.round(r.y + r.h / 2)), vec2(Math.round(r.w), Math.round(r.h)), pg.picture.tile, new ColorClass(1, 1, 1), 0, false, undefined, false, true)
    }
    pg.lines.forEach((t, i) => drawUiText(t, pg.body.x + pg.padX, pg.body.y + pg.padY + (i + 0.5) * pg.lineH, pg.size, theme.inkInset, 'left'))
    pg.buttons.forEach((slot, i) => {
      const r = v.rows[i]
      if (!r) return
      const rect = { x: slot.x, y: slot.y + gap, w: slot.w, h: slot.h - 2 * gap }, focus = i === v.sel
      if (v.held?.id === r.id && r.enabled) { // (Q676: a held button on a page, an opened photo's 'Delete this photo': the hold list's ring at its right end, or the border fill for a finger / the mouse, as a held row)
        const q = ringOf(rect, s, v.touch)
        drawRow(rect, r.label, r.note, focus ? 'focus' : 'normal', theme, s, v.touch ? 0 : q.w + 14 * s) // (touch draws no ring, only the border fill: nothing to leave room for, so the label keeps the size its button gives it, held or not)
        if (v.touch || holdByPointer()) { if (focus && v.held.progress > 0) drawBorderFill(rect, v.held.progress, s); if (!v.touch && focus) drawRowRing(q, true, 0, crossGlyph(v.family), s, 1) }
        else if (focus) drawRowRing(q, true, v.held.progress, crossGlyph(v.family), s, 1)
        return
      }
      drawRow(rect, r.label, r.note, !r.enabled ? 'disabled' : focus ? 'focus' : 'normal', theme, s)
    })
  } else {
    const slots = menuRowRects(lay, nslots, v.scroll ? scrollGutterW(lay, v.touch, s0) : 0).slice(0, v.rows.length), inner = (slot: Rect): Rect => ({ x: slot.x, y: slot.y + gap, w: slot.w, h: slot.h - 2 * gap })
    const padOf = (i: number, rect: Rect) => { const r = v.rows[i]!; return (v.held?.id === r.id && r.enabled ? ringOf(rect, s, v.touch).w + 14 * s : 0) + (v.reserve?.get(r.id) ?? 0) }
    const fits = slots.map((slot, i) => { const rect = inner(slot), r = v.rows[i]!; return { rect, label: r.label, note: r.note, padRight: padOf(i, rect) } })
    const stack = fits.some((q) => rowTextFit(q.rect, q.label, q.note, s, q.padRight).stack) || undefined // (Q636: one row's note under its name: every row's, as the hold lists do (Q591 slice 4), so the list reads evenly)
    const one = listTextSize(fits, s, !!stack) // (Q647: every row of the list at one text size, stacked or not)
    slots.forEach((slot, i) => {
    const r = v.rows[i]!, rect = inner(slot)
    if (v.held?.id === r.id && r.enabled) { // (Q591 slice 7: a held row in a press menu: the hold list's ring at its right end, the note left of it)
      const q = ringOf(rect, s, v.touch), focus = i === v.sel
      drawRow(rect, r.label, r.note, focus ? 'focus' : 'normal', theme, s, q.w + 14 * s, stack, one) // (Q680: no "(hold)" here: the Logbook's held rows say 'hold to ...' in their notes)
      if (v.touch || holdByPointer()) { if (focus && v.held.progress > 0) drawBorderFill(rect, v.held.progress, s); if (!v.touch && focus) drawRowRing(q, true, 0, crossGlyph(v.family), s, 1) } // (Q680: a finger / the mouse: the border fills)
      else if (focus) drawRowRing(q, true, v.held.progress, crossGlyph(v.family), s, 1)
      return
    }
    drawRow(rect, r.label, r.note, !r.enabled ? 'disabled' : i === v.sel ? 'focus' : 'normal', theme, s, v.reserve?.get(r.id) ?? 0, stack, one)
    if (r.adjust && r.enabled) { const ar = adjustArrows(slot), col = arrowColor(theme, i === v.sel); for (const [id, a] of [['kit.arrowW', ar.l], ['kit.arrowE', ar.r]] as const) drawSprite(id, a.x + a.w / 2, a.y + a.h / 2, a.w, a.h, col) } // (Q380: left / right change it)
    })
    const k = v.spark === undefined ? -1 : v.rows.findIndex((r) => r.id === v.spark) // (Q667: after every row, so no later row covers the falling sparks)
    if (k >= 0 && slots[k]) drawSparks(inner(slots[k]!), s, k === v.sel)
  }
  const sm = v.scroll && !v.page ? scrollMarkRects(lay, nslots, v.touch, s0, v.scroll.pinned) : undefined
  if (v.scroll && sm) drawScrollMarks({ ...(v.scroll.up ? { up: sm.up } : {}), ...(v.scroll.down ? { down: sm.down } : {}) }) // (Q627)
  if (v.touch) return // taps: a row selects and chooses it
  const fy = lay.top + Math.ceil((v.list ? listSlots(lrows, v.touch) : nslots) / lay.cols) * lay.rowH + 22 * s
  if (v.family) drawPadFooter(v.footer?.pad ?? [['dpad', villageText('footSelect')], ['south', villageText('footChoose')], ['east', FOOTER_WORDS.goUndock], ['options', villageText('footPause')]], v.family, cx, fy, s, theme, lay.w - 2 * lay.pad)
  else drawTextFooter(v.footer?.keys ?? dockFooter(), cx, fy, s, theme, lay.w - 2 * lay.pad)
}

