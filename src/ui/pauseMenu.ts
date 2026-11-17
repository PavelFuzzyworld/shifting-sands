// The pause menu (M2 slice 6), drawn over the dimmed game, reskinned with the UI toolkit's `kit` theme (Q296 phase 6): a slate-grey panel with a blue title bar,
// white input rows, the focused row yellow (Reset's confirm red), arrows round a value, a check box for on / off, a slider fill for Sound, Music and Rumble, the device's UI font (src/ui/fonts.ts).
// Rows and the selection come from src/sim/pauseMenu.ts, the inside of a row from src/sim/pauseMenuRows.ts (text shrinks to fit). Scales with the screen (laid out for 1280 x 720).
import { Color, drawRect, vec2 } from 'littlejsengine'
import { menuFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { menuLayout, menuPanel, menuRow, type MenuItem, type MenuState } from '../sim/pauseMenu.ts'
import { layoutRow, rowKind } from '../sim/pauseMenuRows.ts'
import type { Settings } from '../settings.ts'
import { qualityLabel } from '../sim/quality.ts'
import { drawNine, drawPadFooter, drawPanel, drawPieces, drawSprite, drawTextFooter, drawUiText, measure, THEMES } from './kit.ts'
import { sliderPieces } from '../sim/uiKit.ts'

const kit = THEMES.kit
/** The panel behind the rows: the kit's white input box tinted slate grey, so the white rows stand out on it; the footer text on it is white. */
const PANEL_TINT = new Color(0.45, 0.49, 0.56)
const FOOT_THEME = { ...kit, inkPanel: new Color(1, 1, 1) }
const ARROW_IDLE = new Color(0.5, 0.54, 0.62)
const WHITE = new Color(1, 1, 1)

export interface MenuView {
  menu: MenuState
  settings: Settings
  /** Name of the current scene, or undefined for free sailing. */
  scene: string | undefined
  /** null = keyboard. */
  family: PadFamily | null
  w: number
  h: number
  /** Touch screen: bigger rows (src/sim/pauseMenu.ts menuLayout), no title or footer. */
  touch?: boolean
  /** Canvas px per CSS px (touch sizes). */
  scale?: number
  /** The page is fullscreen (the Fullscreen row's value). */
  fullscreen?: boolean
  /** The rows shown now (menuItems: the report row only once a report is ready). */
  items: readonly MenuItem[]
  /** The quality monitor's current level (the Quality row's 'Auto (medium)'). */
  qualityLevel: number
  /** The sound engine's state: while 'locked' the Sound row says how to start it. */
  audioState?: 'locked' | 'running' | 'off'
}

const LABEL: Record<MenuItem, string> = { resume: 'Resume', sound: 'Sound', music: 'Music', strength: 'Rumble', invert: 'Invert vertical look', lanterns: 'Ship lanterns', minimap: 'Minimap', minimapNorth: 'Minimap north up', ao: 'Ambient occlusion', quality: 'Quality', controls: 'Controls panel', tilt: 'Tilt steering', fullscreen: 'Fullscreen', scene: 'Scene', perfReport: 'Send performance report', about: 'About', reset: 'Reset everything' }
/** Short labels for the three-column touch layout (16 rows, 17 with the report row, at 800 x 330, src/sim/pauseMenu.ts menuLayout): narrower columns, smaller font. */
export const COMPACT_LABEL: Record<MenuItem, string> = { resume: 'Resume', sound: 'Sound', music: 'Music', strength: 'Rumble', invert: 'Invert look', lanterns: 'Lanterns', minimap: 'Minimap', minimapNorth: 'North up', ao: 'Occlusion', quality: 'Quality', controls: 'Controls', tilt: 'Tilt', fullscreen: 'Fullscreen', scene: 'Scene', perfReport: 'Send report', about: 'About', reset: 'Reset' }
export const menuLabel = (item: MenuItem, compact = false): string => (compact ? COMPACT_LABEL : LABEL)[item]
/** A scene name shortened for a narrow column ('trade-ship-blocked' -> 'trade-ship-b..'). */
export const shortName = (name: string, max = 11): string => (name.length > max ? `${name.slice(0, max - 2)}..` : name)

/** The value text of a row ('' = none). Value rows get arrows to show they change with left / right. */
export function menuValue(item: MenuItem, s: Settings, scene: string | undefined, confirming: boolean, fullscreen = false, qualityLevel = 0, compact = false, audioState: 'locked' | 'running' | 'off' = 'running'): string {
  switch (item) {
    case 'resume': return ''
    case 'sound': { const v = !s.soundOn || s.soundVolume === 0 ? 'Off' : `${s.soundVolume}%`; return v !== 'Off' && audioState === 'locked' ? `${v}${compact ? ' (tap)' : ' (click or tap to start)'}` : v }
    case 'music': { const v = !s.musicOn || s.musicVolume === 0 ? 'Off' : `${s.musicVolume}%`; return v !== 'Off' && audioState === 'locked' ? `${v}${compact ? ' (tap)' : ' (click or tap to start)'}` : v }
    case 'strength': return s.rumbleStrength === 0 ? 'Off' : `${s.rumbleStrength}%`
    case 'invert': return s.invertY ? 'On' : 'Off'
    case 'lanterns': return s.shipLanterns[0]!.toUpperCase() + s.shipLanterns.slice(1)
    case 'minimap': return s.minimap === 'off' ? 'Off' : s.minimap === 'near' ? (compact ? 'Near' : 'Near (150 m)') : s.minimap === 'mid' ? (compact ? 'Mid' : 'Mid (300 m)') : compact ? 'Far' : 'Far (600 m)'
    case 'minimapNorth': return s.minimapNorthUp ? 'On' : 'Off'
    case 'ao': return s.ambientOcclusion === 'auto' ? 'Auto' : s.ambientOcclusion === 'on' ? 'On' : 'Off'
    case 'quality': return compact ? qualityLabel(s.quality, qualityLevel).replace('medium', 'med') : qualityLabel(s.quality, qualityLevel)
    case 'perfReport': case 'about': return ''
    case 'controls': return s.showControls ? 'Shown' : 'Hidden'
    case 'tilt': return s.tiltSteering ? 'On' : 'Off'
    case 'fullscreen': return fullscreen ? 'On' : 'Off'
    case 'scene': return scene === undefined ? (compact ? 'free' : 'free sailing') : compact ? shortName(scene) : scene
    case 'reset': return confirming ? 'Press again' : ''
  }
}

/** Whether a toggle row's value is "on" (the check box is ticked). */
function toggleOn(item: MenuItem, st: Settings, fullscreen: boolean): boolean {
  switch (item) {
    case 'invert': return st.invertY
    case 'minimapNorth': return st.minimapNorthUp
    case 'controls': return st.showControls
    case 'tilt': return st.tiltSteering
    case 'fullscreen': return fullscreen
    default: return false
  }
}
/** The slider's fill 0..1 of a level row (Sound and Music read 0 when switched off). */
const levelOf = (item: MenuItem, st: Settings): number => (item === 'sound' ? (st.soundOn ? st.soundVolume : 0) : item === 'music' ? (st.musicOn ? st.musicVolume : 0) : st.rumbleStrength) / 100

/** Which arrow of value row `i` the point at x (on that row) is on: -1 the left `<` (lowers), 1 the right `>` (raises), 0 neither (Pavel, 2026-11-16: "only clicking down (left) arrow makes the value go down, and only clicking the up (right) arrow makes the value go up. clicking on non-arrow ui shouldn't do anything").
 *  The same row geometry as the drawing; each arrow's hit area is its square grown by `grow` x its size on every side (touch 0.6: a finger is wider than the arrow; mouse 0.25). */
export function menuArrowAt(v: MenuView, i: number, x: number): -1 | 0 | 1 {
  const { w: W, h: H } = v, touch = v.touch === true
  const lay = menuLayout(W, H, touch, v.scale ?? 1, v.items.length), compact = lay.cols >= 3, item = v.items[i]
  if (!item) return 0
  const { s, colW, rowH } = lay, row = menuRow(lay, W, i), gap = (touch ? 1 : 1.5) * s, rect = { x: row.cx - colW / 2, y: row.cy - rowH / 2 + gap, w: colW, h: rowH - 2 * gap }
  const val = menuValue(item, v.settings, v.scene, v.menu.confirming, v.fullscreen, v.qualityLevel, compact, v.audioState)
  const kind = rowKind(item), parts = layoutRow(kind, rect.w, rect.h, s, menuLabel(item, compact), kind === 'toggle' ? '' : val, measure)
  const grow = touch ? 0.6 : 0.25
  const on = (a: { x: number; w: number } | undefined): boolean => !!a && x >= rect.x + a.x - a.w * grow && x <= rect.x + a.x + a.w * (1 + grow) // (x only: the caller already found the row under the point)
  return on(parts.arrowL) ? -1 : on(parts.arrowR) ? 1 : 0
}

export function drawPauseMenu(v: MenuView): void {
  const { w: W, h: H } = v
  const touch = v.touch === true
  const lay = menuLayout(W, H, touch, v.scale ?? 1, v.items.length), compact = lay.cols >= 3
  const { s, colW, rowH, top } = lay
  drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, 0.5), 0, false, true)
  const pad = 14 * s, ps = (touch ? 0.5 : 0.7) * (touch ? (v.scale ?? 1) : s)
  const footY = top + v.items.length * rowH + 18 * s
  const panel = menuPanel(lay, W, touch), panelW = panel.w // (the same rectangle the mouse's 'click outside' uses)
  drawPanel(panel, kit, ps, PANEL_TINT)
  if (!touch) { // the blue title bar
    const bar = { x: W / 2 - 150 * s, y: 18 * s, w: 300 * s, h: 40 * s }
    drawNine(kit.row, bar, bar.h / 64)
    drawUiText('Paused', W / 2, bar.y + bar.h * 0.43, Math.min(26 * s, bar.w * 0.7 / Math.max(1, measure('Paused', 1))), WHITE, 'center', Math.max(2, 3 * s), kit.outline)
  }
  v.items.forEach((item, i) => {
    const row = menuRow(lay, W, i), sel = i === v.menu.sel, confirming = item === 'reset' && v.menu.confirming
    const gap = (touch ? 1 : 1.5) * s, rect = { x: row.cx - colW / 2, y: row.cy - rowH / 2 + gap, w: colW, h: rowH - 2 * gap }
    const sprite = confirming ? kit.rowPressed : sel ? kit.rowFocus : kit.panel
    drawNine(sprite, rect, rect.h / 64)
    const deep = confirming || sel // the coloured buttons have a drop shadow at the bottom: text sits above it
    const cy = rect.y + (rect.h * (deep ? 1 - kit.shadow : 1)) / 2
    const ink = confirming ? WHITE : sel ? kit.inkFocus : kit.inkInset, outline = confirming ? Math.max(2, 2 * s) : 0
    const val = menuValue(item, v.settings, v.scene, v.menu.confirming, v.fullscreen, v.qualityLevel, compact, v.audioState)
    const kind = rowKind(item), parts = layoutRow(kind, rect.w, rect.h, s, menuLabel(item, compact), kind === 'toggle' ? '' : val, measure)
    drawUiText(menuLabel(item, compact), rect.x + parts.label.x, cy, parts.label.size, ink, 'left', outline, kit.outline)
    if (parts.value) drawUiText(val, rect.x + parts.value.x, cy, parts.value.size, ink, parts.value.right ? 'right' : 'center', outline, kit.outline)
    const at = (r: { x: number; y: number; w: number; h: number }) => ({ x: rect.x + r.x, y: rect.y + r.y - (deep ? rect.h * kit.shadow * 0.5 : 0), w: r.w, h: r.h })
    const arrowCol = sel ? kit.inkFocus : ARROW_IDLE
    if (parts.arrowL && parts.arrowR) {
      for (const [id, a] of [['kit.arrowW', parts.arrowL], ['kit.arrowE', parts.arrowR]] as const) { const r = at(a); drawSprite(id, r.x + r.w / 2, r.y + r.h / 2, r.w, r.h, arrowCol) }
    }
    if (parts.check) { const r = at(parts.check); drawSprite(toggleOn(item, v.settings, v.fullscreen === true) ? 'kit.checkOn' : 'kit.checkOff', r.x + r.w / 2, r.y + r.h / 2, r.w, r.h) }
    if (parts.slider) {
      const r = at(parts.slider), f = levelOf(item, v.settings)
      const sp = sliderPieces(r, f) // (round end circles; the blue fill ends in a circle at the level: Pavel 2026-11-16)
      drawPieces('kit.slider', sp.track)
      drawPieces('kit.sliderFill', sp.fill)
    }
  })
  if (touch) return // taps: a row selects and activates it, the < / > arrows of a value row change it, the dimmed backdrop above or below the rows resumes
  // Footer inside the panel: glyphs with a short label for a pad, the same words as text for the keyboard; shrunk to the panel so it never spills out.
  const room = panelW - 2 * pad - 20 * s
  if (v.family) drawPadFooter([['dpad', 'select / change'], ['south', 'activate'], ['east', 'resume'], ['options', 'resume']], v.family, W / 2, footY, s, FOOT_THEME, room)
  else drawTextFooter(menuFooter(), W / 2, footY, s, FOOT_THEME, room)
}
