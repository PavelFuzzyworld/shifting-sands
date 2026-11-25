// Q591 (Pavel 2026-11-22: "STANDARDIZE THE MENUS across the whole game ... rewrite every interface on the same underlying classes so they can be reused across the project"): the ONE row model and
// step every menu runs on (plan: docs/menu-plan.md). PURE: no engine, no DOM, no text. Built on the hold list (src/sim/holdList.ts): a column of rows, one focused, the D-pad / arrow keys step it.
// A row is chosen one of four ways:
//   - HOLD (in-world choices that commit to something; Q679: the village list's and the train menu's commit rows only, a talk reply marked `hold`, the battle): Cross held for TUNING.holdList.hold s while a ring fills.
//   - PRESS (system menus, cheap choices): Cross goes down = chosen.
//   - VALUE (a value with Left / Right arrows, e.g. the sail Emblem / Colour): Left / Right step it, Cross steps it forward (Pavel's answer 5); always instant.
//   - CONFIRM (Version, New game: the one press-twice pattern, Pavel's answer 3): the first press ARMS the row, a second press on it chooses; moving away disarms.
// A row with `back` is the menu's Back (it is chosen like the others and answers 'back'). Circle / Backspace / Esc answer 'back' only in a menu whose spec says `circle: 'back'`; with a press-twice row armed they only disarm it (every menu).
// At most `limit` rows (MENU_ROWS_MAX = 6 including Back, Pavel's answer 1) are on screen; past that the list scrolls (`first`). The pointer's `press` / `pointerRow` / `hover` are indices into the
// rows ON SCREEN (the rects the drawer laid out), turned into list indices here.
// Q592 dev view (Pavel's answer 7): with DevOverrides.menuAll a `hidden` row (e.g. the current ship tier) is shown and a greyed `devOk` row (e.g. one the player cannot afford) can be chosen; both
// are marked `dev` (drawn greyed, noted "dev"), and the caller skips the cost of a `dev` row. Local runs only (src/main.ts `devNow`).
import { NO_DEV, type DevOverrides } from './devOverrides.ts'
import { focusOnOpen, newHoldList, rowsProblems, stepList, type HoldList, type HoldRow, type ListInput } from './holdList.ts'
import { TUNING } from './tuning.ts'
import { scrollWindow } from './uiKit.ts'

/** The most rows a menu shows at once, Back included (Pavel's answer 1; two columns on touch); past this the list scrolls. */
export const MENU_ROWS_MAX = 6

export type ChooseBy = 'hold' | 'press'
export interface MenuRow extends HoldRow {
  /** How this row is chosen, when not the menu's own way (e.g. an instant row in a held list). */
  choose?: ChooseBy
  /** A value row: the value shown between the arrows. Left / Right (and Cross, forward) answer 'adjust'. */
  value?: { text: string }
  /** Q640: a value row whose Cross / press CHOOSES it (answers 'picked') instead of stepping it: only Left / Right and a press on an arrow step it (the main menu's Ride a train, which starts the ride with the train its arrows picked). */
  pick?: boolean
  /** The menu's Back row: choosing it answers 'back'. */
  back?: boolean
  /** Press twice: the first choice arms the row, the second chooses it. */
  confirm?: boolean
  /** Not shown (why, for the dev view and the tests: e.g. 'current', 'too dear'); shown and takeable with DevOverrides.menuAll. */
  hidden?: string
  /** Greyed, but the dev view may take it anyway (and skips its cost). */
  devOk?: boolean
  /** Set by `shownRows`: shown or takeable only because of the dev view (draw it greyed, skip its cost). */
  dev?: boolean
  /** Q591 slice 5: in a two-column grid ('grid2', `gridMove`) the row fills its line alone (the battle strip used it for Cannons and Back to the helm until Q637 made that strip one column; no menu uses it now). */
  wide?: boolean
}
export interface MenuSpec {
  id: string
  rows: readonly MenuRow[]
  /** The menu's way of choosing (a row's `choose` overrides it). */
  choose: ChooseBy
  /** Whether Circle / Backspace / Esc go back out of this menu. */
  circle: 'back' | 'none'
  /** Rows on screen at once (default MENU_ROWS_MAX). */
  limit?: number
  /** Q627 (Pavel 2026-11-23: "Back / Close stays ON SCREEN while a list scrolls, in EVERY in-game menu"): the LAST shown row (Back / Close) always shows in the last slot; only the rows before it scroll. Matters only past `limit`. */
  pin?: boolean
}
/** The hold list's state, plus the first row on screen, the armed press-twice row (its id) and the focused row's id (the focus follows its ROW when rows come and go, e.g. the dev view switched on). */
export interface MenuState extends HoldList, Armable { first: number; focusId?: string }
/** A new menu (latched: a Cross still held from before does nothing until released), focused on the row `fromId` when it can be chosen, else the first one that can. */
export function newMenu(spec?: MenuSpec, fromId?: string, dev: Readonly<DevOverrides> = NO_DEV): MenuState {
  const s: MenuState = { ...newHoldList(), first: 0, armed: undefined, focusId: undefined } // (both listed: Object.assign(state, newMenu()) clears them)
  if (spec) { const rows = shownRows(spec, dev), { n, L } = span(spec, rows.length); s.focus = focusOnOpen(rows, fromId); s.focusId = rows[s.focus]?.id; s.first = s.focus < n ? scrollWindow(s.focus, n, L) : 0 } // (opening: the focus near the middle; Q627: a pinned Back / Close is always on screen)
  return s
}
/** The menu shows a new screen (or opens again) while it stays on screen: the focus, the window and the armed row are set as `newMenu` would, the hold restarts, and the latch is KEPT (a Cross held into the new screen still does nothing until released). */
export function openMenu(s: MenuState, spec: MenuSpec, fromId?: string, dev: Readonly<DevOverrides> = NO_DEV): void {
  const o = newMenu(spec, fromId, dev)
  s.focus = o.focus; s.focusId = o.focusId; s.first = o.first; s.armed = undefined; s.hold = 0
}
/** Q591 slice 6: THE press-twice confirm (Pavel's answer 3: Version, New game; and every `confirm` row here): a menu state that remembers which row is ARMED (its id; undefined = none).
 *  The pause menu (src/sim/pauseMenu.ts) and the title menu (src/sim/titleMenu.ts) use it on their own states until they move onto this core (slices 7-8). */
export interface Armable { armed?: string }
/** A press on the press-twice row `id`: the first press arms it (false), a second press on the same armed row chooses it (true, and it is disarmed). A press on another row first moves the arming there. */
export function pressConfirm(s: Armable, id: string): boolean {
  if (s.armed === id) { s.armed = undefined; return true }
  s.armed = id
  return false
}
/** Drops a pending press-twice (moving away, another tab, Circle, a value changed). */
export const disarm = (s: Armable): void => { s.armed = undefined }
/** The first row on screen after a step: it moves only as far as needed to keep the focus on screen (a centred window would move under a finger or a still mouse that just focused a row), and never past the end. */
export function keepInView(first: number, focus: number, total: number, limit: number): number {
  const f = Math.max(focus - limit + 1, Math.min(first, focus))
  return Math.max(0, Math.min(f, total - limit))
}
const limitOf = (spec: MenuSpec): number => Math.max(1, spec.limit ?? MENU_ROWS_MAX)
/** Q627: how a list of `total` shown rows is cut: `pinned` (the last row is fixed in the last slot, only past the limit), `n` = the rows that scroll, `L` = the slots they scroll through. */
function span(spec: MenuSpec, total: number): { pinned: boolean; n: number; L: number } {
  const limit = limitOf(spec), pinned = !!spec.pin && total > limit
  return { pinned, n: pinned ? total - 1 : total, L: pinned ? limit - 1 : limit }
}

/** The rows the menu shows: hidden ones dropped, unless the dev view is on (then hidden rows and greyed `devOk` rows are shown takeable, marked `dev`, noted "dev"). */
export function shownRows(spec: MenuSpec, dev: Readonly<DevOverrides> = NO_DEV): MenuRow[] {
  const out: MenuRow[] = []
  for (const r of spec.rows) {
    if (dev.menuAll && (r.hidden !== undefined || (r.devOk && !r.enabled))) out.push({ ...r, enabled: true, dev: true, note: r.note ? `${r.note} · dev` : 'dev' })
    else if (r.hidden === undefined) out.push(r)
  }
  return out
}
/** Whether the row is chosen the tick Cross goes down (press, confirm and value rows) rather than held. A press-twice row is instant even in a held menu: its second press is the confirmation. A value row is instant (Cross steps it)
 *  unless it says `choose: 'hold'` (Q591 slice 5: the battle strip's Cannons: Left / Right step the ammunition, holding Cross fires). */
export const isInstant = (spec: MenuSpec, r: MenuRow): boolean => !!r.confirm || (r.choose ?? (r.value ? 'press' : spec.choose)) === 'press'
/** The rows on screen now: list indices [first, first + count) (Q627: with a pinned last row, `count` = `limit`, the last slot is the list's last row, and `L` = the scrolling slots). */
export function windowOf(s: MenuState, spec: MenuSpec, dev: Readonly<DevOverrides> = NO_DEV): { first: number; count: number; total: number; pinned: boolean; L: number } {
  const total = shownRows(spec, dev).length, limit = limitOf(spec), { pinned, n, L } = span(spec, total), first = Math.max(0, Math.min(s.first, n - L)) // (the rows may have shrunk since the last step)
  return { first, count: pinned ? limit : Math.min(limit, total - first), total, pinned, L }
}
/** Q627: the list index of the row ON SCREEN `i` in window `w` (negative: unchanged). */
export const listIndex = (w: { first: number; count: number; total: number; pinned: boolean }, i: number): number => (i < 0 ? i : w.pinned && i === w.count - 1 ? w.total - 1 : w.first + i)
/** Q627 (Pavel 2026-11-23: markers shown only while the list scrolls and only for the direction(s) with more rows): undefined when every row fits; else whether rows lie above / below the window and whether the last row is pinned. */
export function scrollMarks(s: MenuState, spec: MenuSpec, dev: Readonly<DevOverrides> = NO_DEV): { up: boolean; down: boolean; pinned: boolean } | undefined {
  const w = windowOf(s, spec, dev)
  if (w.total <= limitOf(spec)) return undefined
  const n = w.pinned ? w.total - 1 : w.total
  return { up: w.first > 0, down: w.first + w.L < n, pinned: w.pinned }
}
/** Q627: focuses row `i` (clamped) and moves the window only as far as needed to keep it on screen (the pinned row needs no scrolling); the hold restarts. */
export function focusRow(s: MenuState, spec: MenuSpec, i: number, dev: Readonly<DevOverrides> = NO_DEV): void {
  const rows = shownRows(spec, dev), { pinned, n, L } = span(spec, rows.length), k = Math.max(0, Math.min(i, rows.length - 1))
  s.focus = k; s.focusId = rows[k]?.id; s.hold = 0
  if (!(pinned && k === rows.length - 1)) s.first = keepInView(Math.max(0, Math.min(s.first, n - L)), k, n, L)
}
/** Q627 (Pavel 2026-11-23: opening a fight near the bottom of the Log scrolls so its lines show, keeping the fight's own row on screen): scrolls down just far enough that row `to` shows, but never so far that row `from` leaves. */
export function revealRows(s: MenuState, spec: MenuSpec, from: number, to: number, dev: Readonly<DevOverrides> = NO_DEV): void {
  const { n, L } = span(spec, shownRows(spec, dev).length)
  s.first = Math.max(0, Math.min(Math.max(s.first, to - L + 1), from, n - L))
}

/** Q591 slice 4: what the drawer shows: the rows ON SCREEN (the window of the shown rows) and the focus among them (-1: the focus is off screen, which a step never leaves). The drawer's rects and the pointer's indices are these rows. Q627: `marks` = the scroll markers' state. */
export function menuView<R extends MenuRow>(s: MenuState, spec: MenuSpec & { rows: readonly R[] }, dev: Readonly<DevOverrides> = NO_DEV): { rows: R[]; focus: number; first: number; total: number; marks?: { up: boolean; down: boolean; pinned: boolean } } {
  const all = shownRows(spec, dev) as R[], w = windowOf(s, spec, dev), marks = scrollMarks(s, spec, dev)
  const rows = w.pinned ? [...all.slice(w.first, w.first + w.L), all[w.total - 1]!] : all.slice(w.first, w.first + w.count)
  const f = w.pinned && s.focus === w.total - 1 ? w.count - 1 : s.focus - w.first, onScreen = w.pinned ? f >= 0 && f < w.L || s.focus === w.total - 1 : f >= 0 && f < w.count
  return { rows, focus: onScreen ? f : -1, first: w.first, total: w.total, ...(marks ? { marks } : {}) }
}

/** What the player did this tick: the hold list's input (`press` / `pointerRow` = rows ON SCREEN), plus Left / Right on a value row, Circle pressed, and the row the mouse moved onto. */
export interface MenuInput extends ListInput { adjust?: -1 | 0 | 1; back?: boolean; hover?: number; /** Q627: a tap on a scroll marker: the window moves one page (the scrolling rows on screen less one, at least 1) up (-1) / down (1). */ scroll?: -1 | 1 }
export type MenuResult =
  | { kind: 'none'; moved: boolean }
  /** The row was chosen (held to the end, or pressed). */
  | { kind: 'picked'; row: MenuRow; moved: boolean }
  /** A greyed row was held or pressed (once per hold). */
  | { kind: 'refused'; row: MenuRow; moved: boolean }
  /** A value row was stepped: `dir` -1 back, 1 forward. */
  | { kind: 'adjust'; row: MenuRow; dir: -1 | 1; moved: boolean }
  /** A press-twice row was pressed once: press it again to choose it. */
  | { kind: 'armed'; row: MenuRow; moved: boolean }
  /** Back: the Back row was chosen (`row`), or Circle in a `circle: 'back'` menu (no row). */
  | { kind: 'back'; row?: MenuRow; moved: boolean }

/** One step of `dt` seconds of the menu `spec` with input `inp`. */
export function stepMenu(s: MenuState, spec: MenuSpec, inp: MenuInput, dt: number, dev: Readonly<DevOverrides> = NO_DEV): MenuResult {
  const rows = shownRows(spec, dev), limit = limitOf(spec), { pinned, n, L } = span(spec, rows.length)
  if (s.focusId !== undefined && rows[s.focus]?.id !== s.focusId) { // (the rows changed under the focus: follow its row, or drop the hold so it cannot finish on another row)
    const i = rows.findIndex((r) => r.id === s.focusId)
    if (i >= 0) s.focus = i
    else s.hold = 0
  }
  s.first = Math.max(0, Math.min(s.first, n - L))
  const w0 = { first: s.first, count: pinned ? limit : Math.min(limit, rows.length - s.first), total: rows.length, pinned } // (the window the pointer's rows were laid out for)
  const abs = (i: number | undefined): number | undefined => (i === undefined ? i : listIndex(w0, i))
  let skipView = false // (Q627: a marker's page step keeps its window this tick)
  const done = (r: MenuResult): MenuResult => { if (!skipView && !(pinned && s.focus === rows.length - 1)) s.first = keepInView(s.first, Math.max(0, s.focus), n, L); s.focusId = rows[s.focus]?.id; return r }
  if (inp.back && s.armed !== undefined) { disarm(s); return done({ kind: 'none', moved: false }) } // (Q591 slice 7: Circle with a press-twice row armed only takes the arming back, in every menu; the pause menu's rule)
  if (inp.back && spec.circle === 'back') { s.hold = 0; s.latch = true; return done({ kind: 'back', moved: false }) }
  const f0 = s.focus
  let moved = false, move = inp.move
  if (inp.scroll && n > L) { // (Q627: a tap on a scroll marker: one page; a focus scrolled off lands on the nearest enabled row in the new window, else the pinned row, else nothing changes)
    const f1 = Math.max(0, Math.min(n - L, s.first + inp.scroll * Math.max(1, L - 1)))
    if (f1 !== s.first) {
      let k = s.focus
      if (s.focus < n && (s.focus < f1 || s.focus >= f1 + L)) {
        k = -1
        for (let d = 0; d < L && k < 0; d++) for (const c of [s.focus + d, s.focus - d]) if (k < 0 && c >= f1 && c < f1 + L && rows[c]!.enabled) k = c
        if (k < 0 && pinned && rows[rows.length - 1]!.enabled) k = rows.length - 1
      }
      if (k >= 0) {
        s.first = f1; skipView = true
        if (k !== s.focus) { s.focus = k; s.hold = 0; s.armed = undefined; if (inp.hold && isInstant(spec, rows[k]!)) s.latch = true }
        return done({ kind: 'none', moved: true })
      }
    }
    return done({ kind: 'none', moved: false })
  }
  if (pinned && move === -1 && s.focus === rows.length - 1) { // (Q627: up from the pinned Back / Close lands on the last enabled row at or above the window's last slot)
    for (let j = s.first + L - 1; j >= 0; j--) if (rows[j]!.enabled) { s.focus = j; s.hold = 0; moved = true; if (inp.hold && isInstant(spec, rows[j]!)) s.latch = true; break }
    move = 0
  }
  const h = abs(inp.hover)
  if (h !== undefined && h >= 0 && h < rows.length && rows[h]!.enabled && h !== s.focus) { s.focus = h; s.hold = 0; moved = true; if (inp.hold && isInstant(spec, rows[h]!)) s.latch = true } // (the mouse moved onto an enabled row: it is focused; onto a press row with Cross down: latched, as a D-pad move, src/sim/holdList.ts stepList)
  const r = stepList(s, rows, { move, hold: inp.hold, press: abs(inp.press), pointerRow: abs(inp.pointerRow) }, dt, (row) => (isInstant(spec, row) ? 0 : TUNING.holdList.hold))
  moved = moved || r.moved
  if (s.focus !== f0) s.armed = undefined // (moving away disarms a press-twice row)
  if (r.kind === 'refused') return done({ kind: 'refused', row: r.row as MenuRow, moved })
  if (r.kind === 'picked') {
    const row = r.row as MenuRow
    if (row.value && !row.pick && isInstant(spec, row)) return done({ kind: 'adjust', row, dir: 1, moved }) // (a held value row is picked like any row)
    if (row.confirm && !pressConfirm(s, row.id)) return done({ kind: 'armed', row, moved })
    disarm(s)
    return done(row.back ? { kind: 'back', row, moved } : { kind: 'picked', row, moved })
  }
  const row = rows[s.focus]
  if (inp.adjust && row?.value && row.enabled) return done({ kind: 'adjust', row, dir: inp.adjust, moved })
  return done({ kind: 'none', moved })
}

/** Whether `spec` is a valid menu (the tests run it over every menu the game builds): the hold list's checks over EVERY row (hidden ones too), at most one Back row and it comes last,
 *  a value row is not also a Back / press-twice row. `max` = a hard cap on all rows (a layout that cannot scroll); default none. */
export function menuProblems(spec: MenuSpec, max = Infinity): string[] {
  const out = rowsProblems(spec.rows, max), backs = spec.rows.filter((r) => r.back), shown = spec.rows.filter((r) => r.hidden === undefined)
  if (backs.length > 1) out.push('more than one Back row')
  if (backs.some((r) => r.hidden !== undefined)) out.push('the Back row is hidden')
  else if (backs.length === 1 && shown[shown.length - 1] !== backs[0]) out.push('the Back row is not last')
  if (spec.rows.some((r) => r.value && (r.back || r.confirm))) out.push('a value row is also a Back / press-twice row')
  if (spec.rows.some((r) => r.back && r.confirm)) out.push('the Back row is a press-twice row')
  if (spec.pin) { const last = shown[shown.length - 1]; if (last && !last.back && last.id !== 'close' && last.id !== 'undock') out.push('a pinned list does not end in Back / Close / Undock') } // (Q627: the pinned last row is Back / Close)
  if (spec.limit !== undefined && spec.limit < 1) out.push('a limit below 1')
  return out
}

/** A direction on a two-column grid. */
export type GridDir = 'up' | 'down' | 'left' | 'right'
/** Q591 slice 5: the D-pad on a two-column grid (the plan's `nav: 'grid2'`; the battle strip used it on touch until Q637, no menu does now): rows in order, a `wide` row fills its line alone, the others stand two by two (left, right) between them.
 *  Up / down move a line at a time (no wrap), keeping the column; from a wide line the left cell is tried first, then the right; lines with no usable cell are skipped. Left / right move within a line (nothing on a wide one).
 *  `ok` = the row can be focused (greyed rows are skipped). Returns `i0` when nothing usable is that way. */
export function gridMove(wide: readonly boolean[], i0: number, dir: GridDir, ok: (i: number) => boolean): number {
  const lines: number[][] = []
  let open = false // (the last line is a pair with one cell so far)
  wide.forEach((w, i) => { if (w) { lines.push([i]); open = false } else if (open) { lines[lines.length - 1]!.push(i); open = false } else { lines.push([i]); open = true } })
  const L0 = lines.findIndex((l) => l.includes(i0))
  if (L0 < 0) return i0
  const line0 = lines[L0]!, c0 = wide[i0] ? -1 : line0.indexOf(i0)
  if (dir === 'left' || dir === 'right') { if (line0.length < 2) return i0; const t = line0[dir === 'left' ? 0 : 1]!; return t !== i0 && ok(t) ? t : i0 }
  const d = dir === 'down' ? 1 : -1
  for (let L = L0 + d; L >= 0 && L < lines.length; L += d) {
    const line = lines[L]!, tries = line.length === 1 || c0 < 0 ? line : [line[c0]!]
    for (const i of tries) if (ok(i)) return i
  }
  return i0
}

/** Q591 slice 7: the shared tab step (the pause menu's tabs, the Logbook's): tab `i` stepped by `dir` (L1 / R1, Q / E, Tab, Left / Right) among `n` tabs, wrapping. */
export const stepTab = (i: number, dir: number, n: number): number => (n <= 0 ? 0 : (((i + dir) % n) + n) % n)
