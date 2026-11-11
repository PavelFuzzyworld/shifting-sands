// The pause menu (M2 slice 6): its items, the selection and the "press again to confirm" step of Reset map. Pure: the game applies the
// returned events (src/main.ts) and draws it (src/ui/pauseMenu.ts). Controls come from `decide` (src/input/controlMode.ts, mode 'menu').
import { STRENGTH_STEP, clampStrength, type Settings } from '../settings.ts'
import { stepLanternMode } from './shipLanterns.ts'

export type MenuItem = 'resume' | 'rumble' | 'strength' | 'invert' | 'lanterns' | 'controls' | 'scene' | 'reset'
export const MENU_ITEMS: readonly MenuItem[] = ['resume', 'rumble', 'strength', 'invert', 'lanterns', 'controls', 'scene', 'reset']

export interface MenuState {
  sel: number
  /** Reset map was activated once and waits for a second press. */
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
  /** Circle was among the back presses: with a Reset map confirm pending it only cancels that. Options / P always resume. */
  circle?: boolean
}
export interface MenuResult {
  settings: Settings
  /** Step the test scene: -1 previous, +1 next. */
  scene: -1 | 0 | 1
  /** Reset the saved map for the current seed (confirmed). */
  resetMap: boolean
  resume: boolean
}

/** One menu frame. Moving, adjusting or backing out cancels a pending confirm; Circle with a confirm pending only cancels it; Options / P always resume. */
export function stepMenu(m: MenuState, i: MenuInput, s: Settings): MenuResult {
  const r: MenuResult = { settings: { ...s }, scene: 0, resetMap: false, resume: false }
  const n = MENU_ITEMS.length
  if (i.back) {
    if (m.confirming && i.circle) m.confirming = false
    else r.resume = true
    return r
  }
  if (i.move !== 0) { m.sel = (m.sel + i.move + n) % n; m.confirming = false }
  const item = MENU_ITEMS[m.sel]!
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
    case 'rumble': r.settings.rumbleOn = !s.rumbleOn; break
    case 'strength': if (i.adjust !== 0) r.settings.rumbleStrength = clampStrength(s.rumbleStrength + i.adjust * STRENGTH_STEP); break
    case 'invert': r.settings.invertY = !s.invertY; break
    case 'lanterns': r.settings.shipLanterns = stepLanternMode(s.shipLanterns, i.select ? 1 : i.adjust); break
    case 'controls': r.settings.showControls = !s.showControls; break
    case 'scene': r.scene = i.select ? 1 : i.adjust; break
  }
  return r
}
