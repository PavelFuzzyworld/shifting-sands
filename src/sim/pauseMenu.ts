// The pause menu (M2 slice 6): its items, the selection and the "press again to confirm" step of Reset everything. Pure: the game applies the
// returned events (src/main.ts) and draws it (src/ui/pauseMenu.ts). Controls come from `decide` (src/input/controlMode.ts, mode 'menu').
import { STRENGTH_STEP, clampStrength, clampVolume, clampMusicVolume, DEFAULT_SETTINGS, type Settings } from '../settings.ts'
import { stepLanternMode } from './shipLanterns.ts'
import { stepAoMode } from './ambientOcclusion.ts'
import { stepMinimapMode } from './minimapView.ts'
import { stepQualityMode } from './quality.ts'

export type MenuItem = 'resume' | 'sound' | 'music' | 'strength' | 'invert' | 'lanterns' | 'minimap' | 'minimapNorth' | 'ao' | 'quality' | 'controls' | 'tilt' | 'fullscreen' | 'scene' | 'perfReport' | 'about' | 'reset'
export const MENU_ITEMS: readonly MenuItem[] = ['resume', 'sound', 'music', 'strength', 'invert', 'lanterns', 'minimap', 'minimapNorth', 'ao', 'quality', 'controls', 'scene', 'about', 'reset']
/** The touch menu adds Tilt steering and Fullscreen (they mean nothing with a pad or keys; the desktop menu is unchanged). */
export const TOUCH_MENU_ITEMS: readonly MenuItem[] = ['resume', 'sound', 'music', 'strength', 'invert', 'lanterns', 'minimap', 'minimapNorth', 'ao', 'quality', 'controls', 'tilt', 'fullscreen', 'scene', 'about', 'reset']
/** The same lists with 'Send performance report' before Reset everything: shown only once the monitor has a report ready (or ?perfreport). Constants, so a list keeps its identity between frames. */
const withReport = (l: readonly MenuItem[]): readonly MenuItem[] => [...l.slice(0, -1), 'perfReport', 'reset']
export const MENU_ITEMS_REPORT: readonly MenuItem[] = withReport(MENU_ITEMS)
export const TOUCH_MENU_ITEMS_REPORT: readonly MenuItem[] = withReport(TOUCH_MENU_ITEMS)
export const menuItems = (touch: boolean, reportReady = false): readonly MenuItem[] => (touch ? (reportReady ? TOUCH_MENU_ITEMS_REPORT : TOUCH_MENU_ITEMS) : reportReady ? MENU_ITEMS_REPORT : MENU_ITEMS)

/** The selected row's index in `to` when the list changes from `from` (the device switched while paused: the touch list has Tilt and Fullscreen rows the desktop list lacks, and the report row comes and goes): the same ITEM stays selected; a row that has no twin (Tilt, Fullscreen) moves to the next row that does. */
export function keepSelection(sel: number, from: readonly MenuItem[], to: readonly MenuItem[]): number {
  for (let i = sel; i < from.length; i++) { const j = to.indexOf(from[i]!); if (j >= 0) return j }
  return Math.max(0, to.length - 1)
}

export interface MenuState {
  sel: number
  /** Reset everything was activated once and waits for a second press. */
  confirming: boolean
}
export const newMenu = (): MenuState => ({ sel: 0, confirming: false })

/** What one frame of menu input asks the game to do. */
export interface MenuInput {
  /** -1 up, +1 down. */
  move: -1 | 0 | 1
  /** -1 left, +1 right (change the value). */
  adjust: -1 | 0 | 1
  select: boolean
  /** Circle / Options / P: resume. */
  back: boolean
  /** Circle was among the back presses: with a Reset everything confirm pending it only cancels that. Options / P always resume. */
  circle?: boolean
  /** Esc alone (the keyboard's Circle): with a Reset confirm pending it only cancels the confirm. */
  escape?: boolean
  /** A tap (touch): the row index it hit, -1 = the backdrop (resumes). Handled before everything else. */
  pick?: number
  /** With `pick`: which half of the row was tapped (-1 left, +1 right); only value rows (strength, lanterns, scene) use it, the others toggle / activate. */
  pickSide?: -1 | 0 | 1
}
export interface MenuResult {
  settings: Settings
  /** Step the test scene: -1 previous, +1 next. */
  scene: -1 | 0 | 1
  /** Reset the saved map for the current seed (confirmed). */
  resetMap: boolean
  resume: boolean
  /** Toggle fullscreen (the Fullscreen row; the game does it, the browser decides). */
  fullscreen: boolean
  /** Open the performance report panel (the Send performance report row). */
  report: boolean
  /** Open the About panel (the About row): the game, its version, credits and a link to the source. */
  about: boolean
}

/** One menu frame. Moving, adjusting or backing out cancels a pending confirm; Circle and Esc with a confirm pending only cancel it; Options / P always resume. */
export function stepMenu(m: MenuState, i: MenuInput, s: Settings, items: readonly MenuItem[] = MENU_ITEMS): MenuResult {
  const r: MenuResult = { settings: { ...s }, scene: 0, resetMap: false, resume: false, fullscreen: false, report: false, about: false }
  const n = items.length
  if (i.pick !== undefined) { // a tap: outside resumes; a row is selected and activated (value rows: the left arrow `<` lowers, the right arrow `>` raises, anywhere else only selects: pickSide -1 / 1 / 0)
    if (i.pick === -1) { r.resume = true; return r }
    if (i.pick < 0 || i.pick >= n) return r
    if (i.pick !== m.sel) m.confirming = false
    m.sel = i.pick
    const row = items[m.sel]!
    if (VALUE_ROWS.has(row) && !i.pickSide) return r // (Pavel, 2026-11-16: on a value row only the arrows change the value; a tap or click anywhere else on it only selects it)
    return stepMenu(m, VALUE_ROWS.has(row) ? { move: 0, adjust: i.pickSide!, select: false, back: false } : { move: 0, adjust: 0, select: true, back: false }, s, items)
  }
  if (i.back) {
    if (m.confirming && (i.circle || i.escape)) m.confirming = false
    else r.resume = true
    return r
  }
  if (i.move !== 0) { m.sel = (m.sel + i.move + n) % n; m.confirming = false }
  const item = items[m.sel]!
  const act = i.select ? 1 : i.adjust // Cross acts like "right" on a value row
  if (item === 'reset') {
    if (i.adjust !== 0) m.confirming = false
    if (i.select) { if (m.confirming) { m.confirming = false; r.resetMap = true } else m.confirming = true }
    return r
  }
  if (i.adjust !== 0) m.confirming = false
  if (act === 0) return r
  switch (item) {
    case 'resume': if (i.select) r.resume = true; break
    case 'sound': // left / right: the volume in steps of 10 (raising it switches sound on; 0 reads as Off); Cross toggles on / off and keeps the volume (switching on at 0 restores the default)
      if (i.adjust !== 0) { r.settings.soundVolume = clampVolume(s.soundVolume + i.adjust * STRENGTH_STEP); if (i.adjust > 0) r.settings.soundOn = true }
      else { r.settings.soundOn = !s.soundOn; if (r.settings.soundOn && s.soundVolume === 0) r.settings.soundVolume = DEFAULT_SETTINGS.soundVolume }
      break
    case 'music': // Q333: like Sound, for the soundtrack (its own on / off and volume)
      if (i.adjust !== 0) { r.settings.musicVolume = clampMusicVolume(s.musicVolume + i.adjust * STRENGTH_STEP); if (i.adjust > 0) r.settings.musicOn = true }
      else { r.settings.musicOn = !s.musicOn; if (r.settings.musicOn && s.musicVolume === 0) r.settings.musicVolume = DEFAULT_SETTINGS.musicVolume }
      break
    case 'strength': // the Rumble row: left / right in steps of 10 (0 % = Off, the one way to stop rumble); Cross switches it Off, or back to full when it is Off
      if (i.adjust !== 0) r.settings.rumbleStrength = clampStrength(s.rumbleStrength + i.adjust * STRENGTH_STEP)
      else r.settings.rumbleStrength = s.rumbleStrength > 0 ? 0 : DEFAULT_SETTINGS.rumbleStrength
      break
    case 'invert': r.settings.invertY = !s.invertY; break
    case 'lanterns': r.settings.shipLanterns = stepLanternMode(s.shipLanterns, i.select ? 1 : i.adjust); break
    case 'minimap': r.settings.minimap = stepMinimapMode(s.minimap, i.select ? 1 : i.adjust); break
    case 'minimapNorth': r.settings.minimapNorthUp = !s.minimapNorthUp; break
    case 'ao': r.settings.ambientOcclusion = stepAoMode(s.ambientOcclusion, i.select ? 1 : i.adjust); break
    case 'quality': r.settings.quality = stepQualityMode(s.quality, i.select ? 1 : i.adjust); break
    case 'controls': r.settings.showControls = !s.showControls; break
    case 'tilt': r.settings.tiltSteering = !s.tiltSteering; break
    case 'fullscreen': r.fullscreen = true; break
    case 'perfReport': if (i.select) r.report = true; break
    case 'about': if (i.select) r.about = true; break
    case 'scene': r.scene = i.select ? 1 : i.adjust; break
  }
  return r
}

/** Rows whose value has a left and a right half on a touch screen (the others are switches or actions: one tap). */
export const VALUE_ROWS: ReadonlySet<MenuItem> = new Set<MenuItem>(['sound', 'music', 'strength', 'lanterns', 'minimap', 'ao', 'quality', 'scene'])

export interface MenuLayout {
  /** Scale of the 1280 x 720 design (touch: from the screen's CSS scale). */
  s: number
  /** Width of one column of rows. */
  colW: number
  rowH: number
  /** y of the first row's text; row i of a column is at top + i * rowH, its highlight centred 4 s above that. */
  top: number
  /** Columns (touch on a wide, short screen: two or three, so every row stays at least 44 CSS px tall) and the gap between them. */
  cols: number
  gap: number
  /** Number of rows. */
  count: number
}
export const menuRowsPerCol = (l: MenuLayout): number => Math.ceil(l.count / l.cols)
/** The one layout of the pause menu rows, shared by the drawing (src/ui/pauseMenu.ts) and the tap hit-test. Canvas pixels; `scale` = canvas px per CSS px (touch sizes are CSS px). `count` = the rows shown now (the list has 14 to 17 rows: see menuItems).
 *  Touch: rows are 44-64 CSS px tall; a screen wider than 1.2 x its height uses two columns (column-major), else one column. When two columns would need more than 95 % of the screen height at the minimum row height (15 or more rows at 800x330) or are too narrow for the longest row (under 740 CSS px wide, e.g. 667x375), THREE narrower columns with a smaller font and short labels (src/ui/pauseMenu.ts) keep every row 44 CSS px. No title or footer. */
export function menuLayout(w: number, h: number, touch = false, scale = 1, count = touch ? TOUCH_MENU_ITEMS.length : MENU_ITEMS.length): MenuLayout {
  if (!touch) { const s = Math.max(0.5, Math.min(w / 1280, h / 720)); return { s, colW: 560 * s, rowH: Math.min(26, 312 / count) * s, top: 88 * s, cols: 1, gap: 0, count } }
  const wide = w >= 1.2 * h
  const cols = !wide ? 1 : Math.ceil(count / 2) * 44 * scale > 0.95 * h || w < 740 * scale ? 3 : 2, per = Math.ceil(count / cols), s = (cols === 3 ? (w < 740 * scale ? 0.62 : 0.7) : 0.9) * scale
  const rowH = Math.min(64 * scale, Math.max(44 * scale, (0.7 * h) / per))
  const gap = (cols === 3 ? 8 : 16) * scale, colW = cols === 3 ? (0.98 * w - 2 * gap) / 3 : cols === 2 ? Math.min(0.47 * w, 400 * scale) : Math.min(0.9 * w, 560 * scale)
  return { s, colW, rowH, top: h / 2 - (per * rowH) / 2 + rowH / 2 + 4 * s, cols, gap, count }
}
/** Centre of row `i` and its width and height. */
export function menuRow(l: MenuLayout, w: number, i: number): { cx: number; cy: number; w: number; h: number } {
  const per = menuRowsPerCol(l), col = Math.floor(i / per)
  return { cx: w / 2 + (col - (l.cols - 1) / 2) * (l.colW + l.gap), cy: l.top + (i % per) * l.rowH - 4 * l.s, w: l.colW, h: l.rowH }
}
/** Vertical extent of the rows (for the backdrop and for placing the toast). */
export function menuBounds(l: MenuLayout): { top: number; bottom: number } {
  const first = l.top - 4 * l.s - l.rowH / 2
  return { top: first, bottom: first + menuRowsPerCol(l) * l.rowH }
}
/** The panel behind the rows (canvas px): desktop from near the top (the title bar) to under the footer, touch just round the rows. Shared by the drawing and the mouse's 'click outside'. */
export function menuPanel(l: MenuLayout, w: number, touch: boolean): { x: number; y: number; w: number; h: number } {
  const { s, colW, rowH, top } = l, per = menuRowsPerCol(l), blockW = l.cols * colW + (l.cols - 1) * l.gap, blockTop = top - 4 * s - rowH / 2, pad = 14 * s
  const footY = top + l.count * rowH + 18 * s, y0 = touch ? blockTop - 7 * s : 8 * s, y1 = touch ? blockTop + per * rowH + 7 * s : footY + 24 * s
  const x = Math.max(2, w / 2 - blockW / 2 - pad)
  return { x, y: y0, w: Math.min(w - 4, blockW + 2 * pad), h: y1 - y0 }
}
/** What a tap at (x, y) means: a row (+ which half), `resume` = on the dimmed backdrop above or below the rows in the middle half of the screen (a resting thumb at the edges never resumes), or `none`. With `anywhere` (the mouse) `resume` = a click OUTSIDE the whole panel (title bar, border and footer included: they are not "outside"; `touch` picks the panel's shape). */
export type MenuTap = { kind: 'row'; row: number; side: -1 | 1 } | { kind: 'resume' } | { kind: 'none' }
export function menuPick(l: MenuLayout, w: number, x: number, y: number, anywhere = false, touch = false): MenuTap {
  for (let i = 0; i < l.count; i++) {
    const r = menuRow(l, w, i)
    if (Math.abs(x - r.cx) <= r.w / 2 && Math.abs(y - r.cy) <= r.h / 2) return { kind: 'row', row: i, side: x < r.cx ? -1 : 1 }
  }
  const b = menuBounds(l)
  if (anywhere) { const p = menuPanel(l, w, touch); return x < p.x || x > p.x + p.w || y < p.y || y > p.y + p.h ? { kind: 'resume' } : { kind: 'none' } }
  return Math.abs(x - w / 2) <= w / 4 && (y < b.top || y > b.bottom) ? { kind: 'resume' } : { kind: 'none' }
}
/** Mouse hover (Pavel, 2026-11-15): the row under a MOVING pointer becomes the selection (a pending Reset confirm is cancelled, like moving with the keys). Returns true when the selection changed (the caller plays the tick once, not every frame). Not a row, or the same row: nothing. */
export function menuHover(m: MenuState, t: MenuTap, count: number): boolean {
  if (t.kind !== 'row' || t.row < 0 || t.row >= count || t.row === m.sel) return false
  m.sel = t.row
  m.confirming = false
  return true
}
