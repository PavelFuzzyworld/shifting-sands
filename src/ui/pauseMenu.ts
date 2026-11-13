// The pause menu (M2 slice 6), drawn over the dimmed game: a centred column of rows, the selected row highlighted, a footer of controls.
// Rows and the selection come from src/sim/pauseMenu.ts. Scales with the screen (laid out for 1280 x 720).
import { Color, drawRect, drawTextScreen, vec2 } from 'littlejsengine'
import { menuFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { MENU_ITEMS, menuItems, menuLayout, menuRow, menuRowsPerCol, type MenuItem, type MenuState } from '../sim/pauseMenu.ts'
import type { Settings } from '../settings.ts'
import { padGlyphId } from './glyphs.ts'
import { drawGlyph } from './controlsOverlay.ts'

const BLACK = new Color(0, 0, 0)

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
}

const LABEL: Record<MenuItem, string> = { resume: 'Resume', rumble: 'Rumble', strength: 'Rumble strength', invert: 'Invert vertical look', lanterns: 'Ship lanterns', minimap: 'Minimap', minimapNorth: 'Minimap north up', ao: 'Ambient occlusion', controls: 'Controls panel', tilt: 'Tilt steering', fullscreen: 'Fullscreen', scene: 'Scene', reset: 'Reset map' }

/** The value text of a row ('' = none). Value rows get arrows to show they change with left / right. */
export function menuValue(item: MenuItem, s: Settings, scene: string | undefined, confirming: boolean, fullscreen = false): string {
  switch (item) {
    case 'resume': return ''
    case 'rumble': return s.rumbleOn ? 'On' : 'Off'
    case 'strength': return `${s.rumbleStrength}%`
    case 'invert': return s.invertY ? 'On' : 'Off'
    case 'lanterns': return s.shipLanterns[0]!.toUpperCase() + s.shipLanterns.slice(1)
    case 'minimap': return s.minimap === 'off' ? 'Off' : s.minimap === 'near' ? 'Near (150 m)' : s.minimap === 'mid' ? 'Mid (300 m)' : 'Far (600 m)'
    case 'minimapNorth': return s.minimapNorthUp ? 'On' : 'Off (heading up)'
    case 'ao': return s.ambientOcclusion === 'auto' ? 'Auto' : s.ambientOcclusion === 'on' ? 'On' : 'Off'
    case 'controls': return s.showControls ? 'Shown' : 'Hidden'
    case 'tilt': return s.tiltSteering ? 'On (recentres)' : 'Off'
    case 'fullscreen': return fullscreen ? 'On' : 'Off'
    case 'scene': return scene ?? 'free sailing'
    case 'reset': return confirming ? 'Press again to confirm' : ''
  }
}

export function drawPauseMenu(v: MenuView): void {
  const { w: W, h: H } = v
  const touch = v.touch === true
  const lay = menuLayout(W, H, touch, v.scale ?? 1)
  const { s, colW, rowH, top } = lay, per = menuRowsPerCol(lay)
  drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, 0.5), 0, false, true)
  if (!touch) drawTextScreen('PAUSED', vec2(W / 2, 46 * s), 52 * s, new Color(1, 1, 1), 5 * s, BLACK, 'center')
  drawRect(vec2(W / 2, top + (per * rowH) / 2 - rowH / 2 - 4 * s), vec2(lay.cols * colW + (lay.cols - 1) * lay.gap + 24 * s, per * rowH + 16 * s), new Color(0.04, 0.05, 0.09, 0.6), 0, false, true)
  menuItems(touch).forEach((item, i) => {
    const row = menuRow(lay, W, i), cx = row.cx, y = row.cy + 4 * s, sel = i === v.menu.sel
    const confirming = item === 'reset' && v.menu.confirming
    if (sel) drawRect(vec2(cx, y - 4 * s), vec2(colW, rowH - 3 * s), confirming ? new Color(0.85, 0.2, 0.15, 0.85) : new Color(1, 0.8, 0.25, 0.9), 0, false, true)
    const ink = sel ? new Color(0.08, 0.06, 0.02) : new Color(1, 1, 1, 0.92)
    const stroke = sel ? new Color(0, 0, 0, 0) : BLACK
    const fs = 22 * s
    drawTextScreen(LABEL[item], vec2(cx - colW / 2 + 14 * s, y), fs, confirming ? new Color(1, 1, 1) : ink, sel ? 0 : 3, stroke, 'left')
    const val = menuValue(item, v.settings, v.scene, v.menu.confirming, v.fullscreen)
    if (val) {
      const adjustable = item !== 'reset'
      drawTextScreen(adjustable && sel ? `<  ${val}  >` : val, vec2(cx + colW / 2 - 14 * s, y), fs, confirming ? new Color(1, 1, 1) : ink, sel ? 0 : 3, stroke, 'right')
    }
  })
  if (touch) return // taps: a row selects and activates it, the left / right half of a value row changes it, the dimmed backdrop above or below the rows resumes
  // Footer: glyphs with a short label for a pad, the same words as text for the keyboard.
  const fy = top + MENU_ITEMS.length * rowH + 18 * s
  if (v.family) {
    const items: [Parameters<typeof padGlyphId>[1], string][] = [['dpad', 'select / change'], ['south', 'activate'], ['east', 'resume'], ['options', 'resume']]
    const stepX = 220 * s
    let x = W / 2 - ((items.length - 1) * stepX) / 2
    for (const [slot, label] of items) {
      drawGlyph(padGlyphId(v.family, slot), x - 60 * s, fy, 30 * s, 1)
      drawTextScreen(label, vec2(x - 38 * s, fy), 17 * s, new Color(1, 1, 1, 0.9), 3, BLACK, 'left')
      x += stepX
    }
  } else drawTextScreen(menuFooter(), vec2(W / 2, fy), 17 * s, new Color(1, 1, 1, 0.9), 3, BLACK, 'center')
}
