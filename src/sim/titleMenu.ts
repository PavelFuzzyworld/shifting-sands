// The main menu / title screen (Q373, Pavel 2026-11-17: "we need to add a main menu. new player just sees 'new game'. returning player sees 'new game' and 'resume'. a player who finished the
// story sees 'new game', 'resume', 'free roam', 'race', etc., other modes that will be unlocked after the story mode is finished."). Pure: which rows show, the selection, the "press again to confirm"
// step of New game for a returning player (like Reset everything in the pause menu), whether the menu shows at all, and the layout. src/main.ts applies the result (src/ui/title.ts draws it).
// Controls come from `decide` (src/input/controlMode.ts, mode 'title'). Words: src/content/menu.ts TITLE_TEXT.
import type { MenuLayout } from './villageMenu.ts'
import type { Rect } from './uiKit.ts'
import { disarm, pressConfirm, type Armable } from './menuList.ts'

/** How fast the camera circles the ship behind the menu (rad per second: one turn in about a minute). */
export const TITLE_ORBIT = 0.1

export type TitleRowId = 'resume' | 'new' | 'freeRoam' | 'race' | 'utopia'

/** Who is looking at the menu. `returning` = a saved world exists (src/mapStore.ts hasSavedWorld); `storyDone` = the story was finished (storyFinished: nothing sets it yet, the story is Q340). */
export interface TitleWho { returning: boolean; storyDone: boolean; /** A local run (the vite dev server): adds 'Free sail - Utopia' at the end (Pavel, 2026-11-17: "only be enabled on local runs"). */ dev?: boolean }

/**
 * The rows, top to bottom. A new player: New game. A returning player: Resume (selected first), New game. A player who finished the story: Resume, New game, then the modes the story unlocks (Free roam, Race; more later).
 * Finishing the story implies a saved world, so `storyDone` always counts as returning.
 */
export function titleRows(w: TitleWho): TitleRowId[] {
  const rows: TitleRowId[] = w.storyDone ? ['resume', 'new', 'freeRoam', 'race'] : w.returning ? ['resume', 'new'] : ['new']
  return w.dev ? [...rows, 'utopia'] : rows
}

/**
 * Whether the story is finished. False for now (the story, Q340, is not built); `?story=done` pretends it is, to preview the extra rows. Later this reads the saved story progress.
 * `override` = the URL's `story` value (null when absent).
 */
export const storyFinished = (override: string | null): boolean => override === 'done'

/** `armed` = 'new': New game was pressed once for a returning player and asks to be pressed again (Q591 slice 6: the shared press-twice, src/sim/menuList.ts pressConfirm). */
export interface TitleState extends Armable {
  sel: number
}
export const newTitle = (): TitleState => ({ sel: 0, armed: undefined }) // (`armed` listed so Object.assign(title, newTitle()) clears a pending confirm)

export interface TitleInput {
  move: -1 | 0 | 1
  select: boolean
  /** Circle / Esc / Backspace: cancels a pending confirm (nothing else: the menu cannot be left). */
  back: boolean
  /** A mouse click or a tap on this row (-1 / undefined = none): selects it and chooses it. */
  pick?: number
}

/** What a frame chose: `resume` = start play as it was, `new` = start a new game (already confirmed when it needed to be), `freeRoam` / `race` = not built yet. */
export interface TitleResult { choose?: TitleRowId }

/** One frame. `returning` decides whether New game needs the second press. Moving, picking another row or backing out drops a pending confirm. */
export function stepTitle(t: TitleState, rows: readonly TitleRowId[], i: TitleInput, returning: boolean): TitleResult {
  const n = rows.length
  if (n === 0) return {}
  t.sel = Math.max(0, Math.min(n - 1, t.sel))
  if (i.back) disarm(t)
  if (i.move !== 0) { t.sel = (t.sel + i.move + n) % n; disarm(t) }
  let activate = i.select
  if (i.pick !== undefined && i.pick >= 0 && i.pick < n) { if (i.pick !== t.sel) disarm(t); t.sel = i.pick; activate = true }
  if (!activate) return {}
  const row = rows[t.sel]!
  if (row === 'new' && returning) return pressConfirm(t, row) ? { choose: row } : {}
  disarm(t)
  return { choose: row }
}

/** Mouse hover: the row under a MOVING pointer becomes the selection (a pending confirm is dropped). True when the selection changed. */
export function titleHover(t: TitleState, hovered: number, rows: number): boolean {
  if (hovered < 0 || hovered >= rows || hovered === t.sel) return false
  t.sel = hovered; disarm(t)
  return true
}

/** Everything that decides whether the menu shows on page load. */
export interface TitleGate {
  /** `?scene=...`: a test scene is running. */
  scene: boolean
  /** `navigator.webdriver`: the headless screenshot and test tools expect to land in play. */
  webdriver: boolean
  /** `?title` forces the menu (screenshots of it); beats `webdriver` and `seen`, not `scene`. */
  forced: boolean
  /** `?notitle` skips it. */
  skipped: boolean
}
export function showTitle(g: TitleGate): boolean {
  if (g.scene || g.skipped) return false
  if (g.forced) return true
  return !g.webdriver // (Pavel, 2026-11-21: reloads are no longer uncontrolled (the dev server's 'New version ready' banner), so EVERY page load, a reload mid-play too, starts on the main menu with Resume selected; before, a tab that had played or a restored pause menu / map went straight back to play)
}

/** The panel of the menu, for drawing, hover and taps (the same call for all three). It reuses the village menu's MenuLayout so villageMenuPick / menuRowRects work on it. Pure geometry; `safe` = the touch safe area. */
export interface TitleLayout { lay: MenuLayout; titleY: number; titleSize: number; versionX: number; versionY: number; versionSize: number; versionAlign: 'left' | 'right'; footerY: number }
export function titleLayout(w: number, h: number, rows: number, touch: boolean, scale = 1, safe?: Rect): TitleLayout {
  const s = scale
  const sx = touch && safe ? safe.x : 0, sw = touch && safe ? safe.w : w, sy = touch && safe ? safe.y : 0, sb = touch && safe ? safe.y + safe.h : h
  const pad = (touch ? 10 : 22) * s, n = Math.max(1, rows)
  const titleSize = (touch ? 44 : 96) * s, titleY = sy + (touch ? 12 * s : h * 0.1) + titleSize * 0.5
  const pw = touch ? Math.min(0.62 * sw, 520 * s) : 460 * s, x = sx + (sw - pw) / 2
  const top0 = titleY + titleSize * 0.5 + (touch ? 8 : 28) * s
  const foot = touch ? 8 * s : 56 * s
  const avail = sb - top0 - (touch ? 8 * s : 12 * s)
  const rowH = Math.max((touch ? 34 : 40) * s, Math.min((touch ? 52 : 56) * s, (avail - 2 * pad - foot) / n))
  const ph = 2 * pad + n * rowH + foot, y = top0
  const lay: MenuLayout = { x, y, w: pw, h: ph, rowH, cols: 1, top: y + pad, header: pad, pad, titleY, titleSize, status: { x: x + pad, y: y + pad, w: pw - 2 * pad, h: 0 } }
  const vs = (touch ? 11 : 14) * s
  return { lay, titleY, titleSize, versionX: sx + sw - 10 * s, versionY: sb - 10 * s - vs * 0.5, versionSize: vs, versionAlign: 'right', footerY: y + pad + n * rowH + 22 * s }
}
