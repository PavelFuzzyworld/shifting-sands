// The pause menu (M2 slice 6), drawn over the dimmed game, reskinned with the UI toolkit's `kit` theme (Q296 phase 6): a slate-grey panel with a blue title bar,
// white input rows, the focused row yellow (Reset's confirm red), arrows round a value, a check box for on / off, a slider fill for Sound, Music and Rumble, the device's UI font (src/ui/fonts.ts).
// Rows and the selection come from src/sim/pauseMenu.ts, the inside of a row from src/sim/pauseMenuRows.ts (text shrinks to fit). Scales with the screen (laid out for 1280 x 720).
import { Color, drawRect, vec2 } from 'littlejsengine'
import { FOOTER_WORDS, menuFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { MENU_TABS, regionOf, layoutRows, SOUND_TEXT_SLOTS, stepCount, stepIndex, stepStates, LEVEL_ROWS, isTrackItem, trackStem, aboutTextRect, menuLayout, layoutTail, menuPanel, menuRow, rowShown, menuTabRect, stripGlyphW, type MenuItem, type DeviceMode, type MenuState, type PanelMode } from '../sim/pauseMenu.ts'
import { CHANNEL_TEXT, DEVICE_MODE_NAMES, MENU_TAB_NAMES, PANEL_MODE_NAMES, PAUSE_ROW_COMPACT_TEXT, PAUSE_ROW_TEXT, PAUSE_VALUE_TEXT, RESET_SETTINGS_TEXT, TRAVEL_TEXT } from '../content/menu.ts'
import { channelOf, otherChannel, type Channel } from '../sim/channel.ts'
import { ABOUT_SECTIONS, ABOUT_TEXT, MUSIC_AREA_NAME, MUSIC_INSTRUMENT_MENU, MUSIC_INSTRUMENT_TEXT, MUSIC_MENU_TEXT, MUSIC_RENDER_CREDIT, TRACKS, fillAbout } from '../content/about.ts'
import { drawGlyph } from './controlsOverlay.ts'
import { padGlyphId } from './glyphs.ts'
import { layoutRow, rowKind } from '../sim/pauseMenuRows.ts'
import { updateReady, updateSummary } from '../dev/updateNotice.ts'
import type { Settings } from '../settings.ts'
import { qualityLabel } from '../sim/quality.ts'
import { drawNine, drawPadFooter, drawPanel, drawPieces, arrowColor, drawSprite, drawTextFooter, drawTextLines, drawUiText, measure, measureTitle, THEMES } from './kit.ts'
import { titleFont } from './fonts.ts'
import { fracOfStep, handleSliderParts, sliderFrac, sliderGrab, wrapText } from '../sim/uiKit.ts'
/** This copy of the game (Q371): stable, upcoming (-next) or a dev build, from the build's base path. */
export const THIS_CHANNEL: Channel = channelOf(import.meta.env.BASE_URL)

/** Q527: the Kenney UI Pack's pieces in the GAME's colours (sand, brown, gold) instead of the sample's blue: the pack's white / yellow / red sprites, the white ones tinted sand, the ink and outlines dark brown. */
const kit = { ...THEMES.kit, inkPanel: new Color(0.3, 0.17, 0.06), inkInset: new Color(0.3, 0.17, 0.06), inkFocus: new Color(0.3, 0.17, 0.06), outline: new Color(0.25, 0.13, 0.04) }
/** The panel behind the rows: the kit's white input box tinted brown, so the sand rows stand out on it; the footer text on it is white. */
const PANEL_TINT = new Color(0.62, 0.45, 0.28)
/** A row or an idle tab: the white input box tinted sand; the slider track and the unticked box tinted a little darker. */
const SAND = new Color(1, 0.93, 0.76), TRACK_TINT = new Color(1, 0.88, 0.66)
const FOOT_THEME = { ...kit, inkPanel: new Color(1, 1, 1) }
const WHITE = new Color(1, 1, 1)
const HANDLE_SELECTED = new Color(0.5, 0.3, 0.14)
/** Q646: the About text's section headings, and the frame round the text while it is focused. */
const ABOUT_HEAD = new Color(1, 0.85, 0.45), ABOUT_FRAME = new Color(1, 0.78, 0.25)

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
  /** The version, build and build date for the About text's version line. */
  about?: { version: string; build: string; date: string }
  /** The sound engine's state: while 'locked' the Sound row says how to start it. */
  audioState?: 'locked' | 'running' | 'off'
  /** Q655: the Travel row's place now (a village's name) and every place it can show (the row's width is sized for the longest). */
  travel?: { name: string; names: readonly string[] }
}

// (Q615: the performance report row is local-runs only (src/main.ts reportAvail); its labels are empty in a build, so no 'performance report' text ships)
// (The words are in src/content/text/en/menu.yaml; the rows only local runs show keep theirs here: 'Scene', 'Send performance report' / 'Send report', 'Reload page...'. Dev-only words stay in code: Pavel does not rewrite them.)
const LABEL: Record<MenuItem, string> = { resume: PAUSE_ROW_TEXT.resume, worldMap: PAUSE_ROW_TEXT.worldMap, travel: TRAVEL_TEXT.row, exit: PAUSE_ROW_TEXT.exit, allSound: PAUSE_ROW_TEXT.allSound, musicOn: PAUSE_ROW_TEXT.musicOn, sound: PAUSE_ROW_TEXT.sound, music: PAUSE_ROW_TEXT.music, musicEngine: PAUSE_ROW_TEXT.musicEngine, musicInstrument: MUSIC_INSTRUMENT_MENU.row, musicDunes: MUSIC_AREA_NAME.dunes, musicFlats: MUSIC_AREA_NAME.flats, musicBadlands: MUSIC_AREA_NAME.badlands, musicGreen: MUSIC_AREA_NAME.green, musicForest: MUSIC_AREA_NAME.forest, musicAll: PAUSE_ROW_TEXT.musicAll, strength: PAUSE_ROW_TEXT.strength, invert: PAUSE_ROW_TEXT.invert, lanterns: PAUSE_ROW_TEXT.lanterns, minimap: PAUSE_ROW_TEXT.minimap, minimapNorth: PAUSE_ROW_TEXT.minimapNorth, compass: PAUSE_ROW_TEXT.compass, ao: PAUSE_ROW_TEXT.ao, quality: PAUSE_ROW_TEXT.quality, controlsView: PAUSE_ROW_TEXT.controlsView, controllerView: PAUSE_ROW_TEXT.controllerView, tilt: PAUSE_ROW_TEXT.tilt, fullscreen: PAUSE_ROW_TEXT.fullscreen, scene: 'Scene', perfReport: import.meta.env.DEV ? 'Send performance report' : '', aboutText: '', source: ABOUT_TEXT.source, diary: ABOUT_TEXT.diary, channel: CHANNEL_TEXT.label, resetSettings: RESET_SETTINGS_TEXT.label, reload: 'Reload page to pick up new changes' }
/** Short labels for the three-column touch layout (a very short screen, e.g. 667 x 300: src/sim/pauseMenu.ts menuLayout): narrower columns, smaller font. */
export const COMPACT_LABEL: Record<MenuItem, string> = { resume: PAUSE_ROW_COMPACT_TEXT.resume, worldMap: PAUSE_ROW_COMPACT_TEXT.worldMap, travel: TRAVEL_TEXT.rowCompact, exit: PAUSE_ROW_COMPACT_TEXT.exit, allSound: PAUSE_ROW_COMPACT_TEXT.allSound, musicOn: PAUSE_ROW_COMPACT_TEXT.musicOn, sound: PAUSE_ROW_COMPACT_TEXT.sound, music: PAUSE_ROW_COMPACT_TEXT.music, musicEngine: PAUSE_ROW_COMPACT_TEXT.musicEngine, musicInstrument: MUSIC_INSTRUMENT_MENU.row, musicDunes: MUSIC_AREA_NAME.dunes, musicFlats: MUSIC_AREA_NAME.flats, musicBadlands: MUSIC_AREA_NAME.badlands, musicGreen: MUSIC_AREA_NAME.green, musicForest: MUSIC_AREA_NAME.forest, musicAll: PAUSE_ROW_COMPACT_TEXT.musicAll, strength: PAUSE_ROW_COMPACT_TEXT.strength, invert: PAUSE_ROW_COMPACT_TEXT.invert, lanterns: PAUSE_ROW_COMPACT_TEXT.lanterns, minimap: PAUSE_ROW_COMPACT_TEXT.minimap, minimapNorth: PAUSE_ROW_COMPACT_TEXT.minimapNorth, compass: PAUSE_ROW_COMPACT_TEXT.compass, ao: PAUSE_ROW_COMPACT_TEXT.ao, quality: PAUSE_ROW_COMPACT_TEXT.quality, controlsView: PAUSE_ROW_COMPACT_TEXT.controlsView, controllerView: PAUSE_ROW_COMPACT_TEXT.controllerView, tilt: PAUSE_ROW_COMPACT_TEXT.tilt, fullscreen: PAUSE_ROW_COMPACT_TEXT.fullscreen, scene: 'Scene', perfReport: import.meta.env.DEV ? 'Send report' : '', aboutText: '', source: ABOUT_TEXT.source, diary: ABOUT_TEXT.diary, channel: CHANNEL_TEXT.label, resetSettings: RESET_SETTINGS_TEXT.labelCompact, reload: 'Reload page' }
export const menuLabel = (item: MenuItem, compact = false): string => {
  if (isTrackItem(item)) { const t = TRACKS[trackStem(item)]; return t ? (compact ? t.title : `${t.title} - ${t.composer}`) : trackStem(item) } // (a piece: title - composer; the narrow touch layout: the title)
  return (compact ? COMPACT_LABEL : LABEL)[item]
}
/** A scene name shortened for a narrow column ('trade-ship-blocked' -> 'trade-ship-b..'). */
export const shortName = (name: string, max = 11): string => (name.length > max ? `${name.slice(0, max - 2)}..` : name)

const V = PAUSE_VALUE_TEXT
/** The value text of a row ('' = none). Value rows get arrows to show they change with left / right. */
export function menuValue(item: MenuItem, s: Settings, scene: string | undefined, confirming: boolean, fullscreen = false, qualityLevel = 0, compact = false, audioState: 'locked' | 'running' | 'off' = 'running', panel: PanelMode = 'auto', device: DeviceMode = 'connected', channel: Channel = THIS_CHANNEL, travel = ''): string {
  switch (item) {
    case 'resume': case 'worldMap': case 'exit': return ''
    case 'travel': return travel // (Q655: the place the row would travel to: a village's name; main.ts keeps the choice)
    case 'sound': { const off = !s.soundOn || s.soundVolume === 0, v = off ? V.off : `${s.soundVolume}%`; return !off && audioState === 'locked' ? `${v}${compact ? V.tapToStartCompact : V.tapToStart}` : v }
    case 'music': { const off = !s.musicOn || s.musicVolume === 0, v = off ? V.off : `${s.musicVolume}%`; return !off && audioState === 'locked' ? `${v}${compact ? V.tapToStartCompact : V.tapToStart}` : v }
    case 'musicAll': { const any = Object.keys(TRACKS).some((t) => s.musicOff.includes(t)); return compact ? (any ? MUSIC_MENU_TEXT.selectAllCompact : MUSIC_MENU_TEXT.deselectAllCompact) : any ? MUSIC_MENU_TEXT.selectAll : MUSIC_MENU_TEXT.deselectAll }
    case 'strength': return s.rumbleStrength === 0 ? V.off : `${s.rumbleStrength}%`
    case 'invert': return s.invertY ? V.on : V.off
    case 'allSound': return s.allSound ? V.on : V.off
    case 'musicOn': return s.musicOn ? V.on : V.off
    case 'lanterns': return V[s.shipLanterns]
    case 'minimap': return s.minimap === 'off' ? V.off : s.minimap === 'near' ? (compact ? V.nearCompact : V.near) : s.minimap === 'mid' ? (compact ? V.midCompact : V.mid) : compact ? V.farCompact : V.far
    case 'minimapNorth': return s.minimapNorthUp ? V.on : V.off
    case 'compass': return s.compass ? V.on : V.off
    case 'musicEngine': return s.musicEngine === 'auto' ? V.auto : s.musicEngine === 'live' ? V.live : V.recorded
    case 'musicInstrument': return s.musicInstrument === 'regions' ? (compact ? MUSIC_INSTRUMENT_MENU.regionsCompact : MUSIC_INSTRUMENT_MENU.regions) : MUSIC_INSTRUMENT_TEXT[s.musicInstrument] // (Q735)
    case 'musicDunes': case 'musicFlats': case 'musicBadlands': case 'musicGreen': case 'musicForest': return MUSIC_INSTRUMENT_TEXT[s.musicRegions[regionOf(item)!]]
    case 'ao': return s.ambientOcclusion === 'auto' ? V.auto : s.ambientOcclusion === 'on' ? V.on : V.off
    case 'quality': return qualityLabel(s.quality, qualityLevel, compact)
    case 'perfReport': case 'source': case 'diary': case 'aboutText': return ''
    case 'controlsView': return PANEL_MODE_NAMES[panel]
    case 'controllerView': return DEVICE_MODE_NAMES[device]
    case 'tilt': return s.tiltSteering ? V.on : V.off
    case 'fullscreen': return fullscreen ? V.on : V.off
    case 'scene': return scene === undefined ? (compact ? 'free' : 'free sailing') : compact ? shortName(scene) : scene
    case 'channel': return confirming ? (compact ? CHANNEL_TEXT.confirmCompact : CHANNEL_TEXT.confirm).replaceAll('{other}', CHANNEL_TEXT[otherChannel(channel)]) : CHANNEL_TEXT[channel]
    case 'resetSettings': return confirming ? (compact ? RESET_SETTINGS_TEXT.confirmCompact : RESET_SETTINGS_TEXT.confirm) : ''
    case 'reload': return updateReady() ? updateSummary(true) : '' // Q495: the banner's information (how recent the newest change is, how old the build; no file count, Pavel 2026-11-23)
    default: return '' // a piece's check box
  }
}

/** Whether a toggle row's value is "on" (the check box is ticked). */
function toggleOn(item: MenuItem, st: Settings, fullscreen: boolean): boolean {
  switch (item) {
    case 'invert': return st.invertY
    case 'allSound': return st.allSound
    case 'musicOn': return st.musicOn
    case 'minimapNorth': return st.minimapNorthUp
    case 'compass': return st.compass
    case 'tilt': return st.tiltSteering
    case 'fullscreen': return fullscreen
    default: return isTrackItem(item) && !st.musicOff.includes(trackStem(item))
  }
}
/** The slider's fill 0..1 of a level row (Sound and Music read 0 when switched off). */
const levelOf = (item: MenuItem, st: Settings): number => (item === 'sound' ? (st.soundOn ? st.soundVolume : 0) : item === 'music' ? (st.musicOn ? st.musicVolume : 0) : st.rumbleStrength) / 100

/** Which arrow of value row `i` the point at x (on that row) is on: -1 the left `<` (lowers), 1 the right `>` (raises), 0 neither (Pavel, 2026-11-16: "only clicking down (left) arrow makes the value go down, and only clicking the up (right) arrow makes the value go up. clicking on non-arrow ui shouldn't do anything").
 *  The same row geometry as the drawing; each arrow's hit area is its square grown by `grow` x its size on every side (touch 0.6: a finger is wider than the arrow; mouse 0.25). */
export function menuArrowAt(v: MenuView, i: number, x: number, text?: (t: string, size: number) => number): -1 | 0 | 1 {
  const g = rowGeometry(v, i, text)
  if (!g) return 0
  return arrowHit(g, x)
}
function arrowHit(g: NonNullable<ReturnType<typeof rowGeometry>>, x: number): -1 | 0 | 1 {
  const { rect, parts, touch } = g, grow = touch ? 0.6 : 0.25
  const on = (a: { x: number; w: number } | undefined): boolean => !!a && x >= rect.x + a.x - a.w * grow && x <= rect.x + a.x + a.w * (1 + grow) // (x only: the caller already found the row under the point)
  return on(parts.arrowL) ? -1 : on(parts.arrowR) ? 1 : 0
}
/** Row `i`'s rectangle (canvas px) and the places of its parts: the one geometry the drawing and the hit tests share. */
/** The widest value a row can show (its layout is sized for it, so the slider never moves under the pointer when the value changes; Pavel 2026-11-20): every step of a stepped row, '100%' for a volume row. */
function widestValue(v: MenuView, item: MenuItem, compact: boolean, val: string, text: (t: string, size: number) => number): string {
  const all = [val, ...(LEVEL_ROWS.has(item) ? ['100%'] : []), ...stepStates(item, v.settings, v.menu).map((o) => menuValue(item, o.s, v.scene, false, v.fullscreen, v.qualityLevel, compact, v.audioState, o.m.panel, o.m.device)), ...(item === 'travel' ? (v.travel?.names ?? []) : [])]
  return all.reduce((a, b) => (text(b, 20) > text(a, 20) ? b : a), val)
}

function rowGeometry(v: MenuView, i: number, text: (t: string, size: number) => number = measure): { rect: { x: number; y: number; w: number; h: number }; parts: ReturnType<typeof layoutRow>; touch: boolean } | undefined {
  const { w: W, h: H } = v, touch = v.touch === true
  const lay = menuLayout(W, H, touch, v.scale ?? 1, layoutRows(touch, v.items), v.menu.scroll, layoutTail(v.items)), compact = lay.cols >= 3, item = v.items[i]
  if (!item) return undefined
  const { s, colW, rowH } = lay, row = menuRow(lay, W, i), gap = (touch ? 1 : 1.5) * s, rect = { x: row.cx - colW / 2, y: row.cy - rowH / 2 + gap, w: colW, h: rowH - 2 * gap }
  const val = menuValue(item, v.settings, v.scene, v.menu.armed === item && i === v.menu.sel, v.fullscreen, v.qualityLevel, compact, v.audioState, v.menu.panel, v.menu.device, undefined, v.travel?.name)
  const kind = rowKind(item)
  return { rect, parts: layoutRow(kind, rect.w, rect.h, s, menuLabel(item, compact), kind === 'toggle' ? '' : val, text, stepCount(item), widestValue(v, item, compact, val, text)), touch }
}
/** Q527: where along row `i`'s slider (0..1, src/sim/uiKit.ts sliderFrac) the point (x, y) is, or undefined when the row has no slider or the point is not on it (the grab area is the track grown to the handle's width and to the row's height: a finger need not hit the thin track). Pass `held` while a drag is going on: the point then only needs to be anywhere (the drag follows x). `text` = the text measure (tests pass a fake: there is no canvas). */
export function menuSliderAt(v: MenuView, i: number, x: number, y: number, held = false, text?: (t: string, size: number) => number): number | undefined {
  const g = rowGeometry(v, i, text)
  if (!g?.parts.slider) return undefined
  const sl = { x: g.rect.x + g.parts.slider.x, y: g.rect.y + g.parts.slider.y, w: g.parts.slider.w, h: g.parts.slider.h }, grab = sliderGrab(sl, g.rect.y, g.rect.h)
  if (!held && !(x >= grab.x && x <= grab.x + grab.w && y >= grab.y && y <= grab.y + grab.h)) return undefined
  if (!held && arrowHit(g, x) !== 0) return undefined // (an arrow's enlarged hit area wins where the grab area overlaps it: a tap on the < never sets 100 %)
  return sliderFrac(sl, x)
}

/** The tab strip (Q362): where the blue "Paused" title bar used to be (desktop) or a row above the rows (touch). The open tab is blue with white text, the others white; on a desktop the previous / next keys sit at its ends (L1 / R1 glyphs for a pad, Q / E for the keyboard). */
function drawTabStrip(v: MenuView, lay: ReturnType<typeof menuLayout>, touch: boolean): void {
  const { w: W } = v, { s } = lay, gap = (touch ? 2 : 3) * s
  MENU_TABS.forEach((tab, i) => {
    const r = menuTabRect(lay, W, i, touch), rect = { x: r.x + gap, y: r.y + gap, w: r.w - 2 * gap, h: r.h - 2 * gap }, on = i === v.menu.tab, name = MENU_TAB_NAMES[tab]
    drawNine(on ? kit.row : kit.panel, rect, rect.h / 64, on ? WHITE : SAND)
    const size = Math.min(rect.h * 0.5, 24 * s, (rect.w * 0.9) / Math.max(1, measure(name, 1)))
    drawUiText(name, rect.x + rect.w / 2, rect.y + rect.h * (on ? 0.43 : 0.5), size, kit.inkInset, 'center')
  })
  if (touch) return
  const first = menuTabRect(lay, W, 0, false), last = menuTabRect(lay, W, MENU_TABS.length - 1, false), gs = Math.min(lay.stripH * 0.9, 34 * s), cy = lay.stripY
  drawGlyph(v.family ? padGlyphId(v.family, 'l1') : 'key_q', first.x - stripGlyphW(lay) / 2, cy, gs, 1)
  drawGlyph(v.family ? padGlyphId(v.family, 'r1') : 'key_e', last.x + last.w + stripGlyphW(lay) / 2, cy, gs, 1)
}

/** Q646: the About tab's text (src/content/about.ts ABOUT_SECTIONS) as one list of lines, wrapped to its box (`aboutTextRect`) at one readable size: each section's heading (`head`, gold), its paragraphs, an empty line between sections. `view` = the lines the box shows, `max` = the last first line (lines - view; 0 = it all fits), `lineH` = the line pitch (canvas px; a drag of one line height scrolls one line).
 *  The wrap is cached (it only changes with the box, the size or the version line). */
type AboutLines = { key: string; box: ReturnType<typeof aboutTextRect>; x0: number; y0: number; size: number; headSize: number; lineH: number; lines: { t: string; head: boolean }[]; view: number; max: number }
let aboutCache: AboutLines | undefined
function aboutLines(v: MenuView, lay: ReturnType<typeof menuLayout>, touch: boolean): AboutLines {
  const box = aboutTextRect(lay, v.w), pad = 10 * lay.s
  const x0 = box.x + pad, room = box.w - 2 * pad - 8 * lay.s, y0 = box.y + 6 * lay.s, height = box.h - 12 * lay.s // (8 s: room for the scroll bar at the box's right edge)
  const vars = { version: v.about?.version ?? '', build: v.about?.build ?? '', date: v.about?.date ?? '' }
  const size = touch ? 15 * (v.scale ?? 1) : 18 * lay.s, headSize = size * 1.15, lineH = size * 1.3
  const key = `${Math.round(box.x)}|${Math.round(box.y)}|${Math.round(room)}|${Math.round(height)}|${Math.round(size * 100)}|${vars.version}${vars.build}${vars.date}`
  if (aboutCache?.key === key) return aboutCache
  const lines: { t: string; head: boolean }[] = []
  ABOUT_SECTIONS.forEach((sec, k) => {
    if (k > 0) lines.push({ t: '', head: false })
    for (const t of wrapText(sec.title, room, (q) => measureTitle(q, headSize))) lines.push({ t, head: true })
    for (const l of sec.lines) for (const t of wrapText(fillAbout(l, vars), room, (q) => measure(q, size))) lines.push({ t, head: false })
  })
  const view = Math.max(1, Math.floor(height / lineH))
  aboutCache = { key, box, x0, y0, size, headSize, lineH, lines, view, max: Math.max(0, lines.length - view) }
  return aboutCache
}
/** Q646: what the game needs to scroll the About text (src/main.ts): its box, the last first line (MenuInput.textMax) and the line pitch. */
export function aboutTextMetrics(v: MenuView): { box: ReturnType<typeof aboutTextRect>; max: number; lineH: number } {
  const touch = v.touch === true, a = aboutLines(v, menuLayout(v.w, v.h, touch, v.scale ?? 1, layoutRows(touch, v.items), v.menu.scroll, layoutTail(v.items)), touch)
  return { box: a.box, max: a.max, lineH: a.lineH }
}
/** Q646: the About text, from line `aboutTop`, as many lines as the box shows; a scroll bar at the box's right edge when it does not all fit (like the Music tab's, Q596); focused (the 'aboutText' row selected), the box gets the selected row's gold frame. */
function drawAboutText(v: MenuView, lay: ReturnType<typeof menuLayout>, touch: boolean, focused: boolean): void {
  const a = aboutLines(v, lay, touch), box = a.box, s = lay.s
  if (focused) { const t = Math.max(2, 3 * s), c = ABOUT_FRAME; for (const [x, y, w, h] of [[box.x, box.y, box.w, t], [box.x, box.y + box.h - t, box.w, t], [box.x, box.y, t, box.h], [box.x + box.w - t, box.y, t, box.h]] as const) drawRect(vec2(x + w / 2, y + h / 2), vec2(w, h), c, 0, false, true) }
  const top = Math.max(0, Math.min(v.menu.aboutTop, a.max)), ol = Math.max(2, 2.5 * s)
  a.lines.slice(top, top + a.view).forEach((l, k) => { if (l.t) drawUiText(l.t, a.x0, a.y0 + (k + 0.5) * a.lineH, l.head ? a.headSize : a.size, l.head ? ABOUT_HEAD : FOOT_THEME.inkPanel, 'left', ol, kit.outline, '', l.head ? titleFont() : undefined) })
  if (a.max > 0) {
    const x = box.x + box.w - 9 * s, y0 = box.y + 6 * s, hh = box.h - 12 * s, n = a.lines.length
    const t0 = y0 + (hh * top) / n, th = (hh * a.view) / n
    drawRect(vec2(x, y0 + hh / 2), vec2(4 * s, hh), new Color(0, 0, 0, 0.25), 0, false, true)
    drawRect(vec2(x, t0 + th / 2), vec2(6 * s, th), SAND, 0, false, true)
  }
}

/** The Music tab's piece list (Q735; the Sound tab's before): the selected piece's score credit and the shared sound credit, in the free row after the list (Pavel, 2026-11-18: correct attribution for every piece). */
function drawPieceCredit(v: MenuView, lay: ReturnType<typeof menuLayout>): void {
  const n = v.items.length, last = v.items[n - 1]
  if (!last || !isTrackItem(last)) return
  const sel = v.items[v.menu.sel], t = sel && isTrackItem(sel) ? TRACKS[trackStem(sel)] : undefined
  const slots = SOUND_TEXT_SLOTS, row = menuRow(lay, v.w, Math.min(n, lay.first + lay.view)), x = row.cx - lay.colW / 2 + 12 * lay.s, room = lay.colW - 24 * lay.s, size = Math.min(lay.rowH * 0.36, 16 * lay.s) // (Q596: the credit sits under the shown rows and stays put while the list scrolls)
  if (!t) return // (Pavel 2026-11-22: the credit only while a piece row is selected, not under the other Sound rows)
  const lines = [t.score, MUSIC_RENDER_CREDIT].flatMap((l) => wrapText(l, room, (q) => measure(q, size)))
  const shown = lines.slice(0, Math.max(1, Math.floor((slots * lay.rowH) / (size * 1.2))))
  drawTextLines(shown, x, row.cy - lay.rowH / 2 + size * 0.9, size, size * 1.2, FOOT_THEME.inkPanel, 'left', Math.max(2, 2 * lay.s), kit.outline)
}

export function drawPauseMenu(v: MenuView): void {
  const { w: W, h: H } = v
  const touch = v.touch === true
  const lay = menuLayout(W, H, touch, v.scale ?? 1, layoutRows(touch, v.items), v.menu.scroll, layoutTail(v.items)), compact = lay.cols >= 3
  const { s, colW, rowH, top } = lay
  drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, 0.5), 0, false, true)
  const pad = 14 * s, ps = (touch ? 0.5 : 0.7) * (touch ? (v.scale ?? 1) : s)
  const footY = top + lay.count * rowH + 18 * s
  const panel = menuPanel(lay, W, touch), panelW = panel.w // (the same rectangle the mouse's 'click outside' uses)
  drawPanel(panel, kit, ps, PANEL_TINT)
  drawTabStrip(v, lay, touch)
  v.items.forEach((item, i) => {
    if (!rowShown(lay, i) || item === 'aboutText') return // (Q596: outside the scrolled window; Q646: the About text is drawn as its box)
    const row = menuRow(lay, W, i), sel = i === v.menu.sel, confirming = v.menu.armed === item && sel // (Q491: only the row being confirmed, the selected one; both used to turn red)
    const gap = (touch ? 1 : 1.5) * s, rect = { x: row.cx - colW / 2, y: row.cy - rowH / 2 + gap, w: colW, h: rowH - 2 * gap }
    const sprite = confirming ? kit.rowPressed : sel ? kit.rowFocus : kit.panel
    drawNine(sprite, rect, rect.h / 64, sprite === kit.panel ? SAND : WHITE)
    const deep = confirming || sel // the coloured buttons have a drop shadow at the bottom: text sits above it
    const cy = rect.y + (rect.h * (deep ? 1 - kit.shadow : 1)) / 2
    const ink = confirming ? WHITE : sel ? kit.inkFocus : kit.inkInset, outline = confirming ? Math.max(2, 2 * s) : 0
    const val = menuValue(item, v.settings, v.scene, confirming, v.fullscreen, v.qualityLevel, compact, v.audioState, v.menu.panel, v.menu.device, undefined, v.travel?.name)
    const kind = rowKind(item), parts = layoutRow(kind, rect.w, rect.h, s, menuLabel(item, compact), kind === 'toggle' ? '' : val, measure, stepCount(item), widestValue(v, item, compact, val, measure))
    drawUiText(menuLabel(item, compact), rect.x + parts.label.x, cy, parts.label.size, ink, 'left', outline, kit.outline)
    if (parts.value) drawUiText(val, rect.x + parts.value.x, cy, parts.value.size, ink, parts.value.right ? 'right' : 'center', outline, kit.outline)
    const at = (r: { x: number; y: number; w: number; h: number }) => ({ x: rect.x + r.x, y: rect.y + r.y - (deep ? rect.h * kit.shadow * 0.5 : 0), w: r.w, h: r.h })
    const arrowCol = arrowColor(kit, sel)
    if (parts.arrowL && parts.arrowR) {
      for (const [id, a] of [['kit.arrowW', parts.arrowL], ['kit.arrowE', parts.arrowR]] as const) { const r = at(a); drawSprite(id, r.x + r.w / 2, r.y + r.h / 2, r.w, r.h, arrowCol) }
    }
    if (parts.check) { const r = at(parts.check); drawSprite(toggleOn(item, v.settings, v.fullscreen === true) ? 'kit.checkOn' : 'kit.checkOff', r.x + r.w / 2, r.y + r.h / 2, r.w, r.h) }
    if (parts.slider) { // Q527: as the pack's sample: round end caps, the gold fill, the pentagon handle; a stepped row has a dot at every step
      const r = at(parts.slider), n = stepCount(item), f = n >= 2 ? fracOfStep(stepIndex(item, v.settings, v.menu), n) : levelOf(item, v.settings)
      const sp = handleSliderParts(r, f, n)
      drawPieces('kit.slider', sp.track, TRACK_TINT)
      drawPieces('kit.sliderFill', sp.fill)
      for (const d of sp.dots) drawSprite(d.on ? 'kit.dotOn' : 'kit.dot', d.x, d.y, d.d, d.d, d.on ? WHITE : TRACK_TINT)
      drawSprite('kit.handle', sp.handle.x + sp.handle.w / 2, sp.handle.y + sp.handle.h / 2, sp.handle.w, sp.handle.h, sel ? HANDLE_SELECTED : undefined) // (on the gold selected row the gold handle would vanish: brown)
      if (parts.sliderEnds) { const e = parts.sliderEnds, ey = rect.y + e.y - (deep ? rect.h * kit.shadow * 0.5 : 0); drawUiText('0', rect.x + e.x0, ey, e.size, ink, 'center'); drawUiText('100', rect.x + e.x1, ey, e.size, ink, 'center') }
    }
  })
  if (v.menu.tab === MENU_TABS.indexOf('about')) drawAboutText(v, lay, touch, v.items[v.menu.sel] === 'aboutText')
  drawPieceCredit(v, lay)
  if (lay.total > lay.view) { // Q596: a scroll bar right of the rows (the panel's padding): the track spans the shown rows, the thumb shows which part of the list is on screen
    const r0 = menuRow(lay, W, lay.first), x = r0.cx + colW / 2 + 7 * s, y0 = r0.cy - rowH / 2, hh = lay.view * rowH
    const t0 = y0 + (hh * lay.first) / lay.total, th = (hh * lay.view) / lay.total
    drawRect(vec2(x, y0 + hh / 2), vec2(4 * s, hh), new Color(0, 0, 0, 0.25), 0, false, true)
    drawRect(vec2(x, t0 + th / 2), vec2(6 * s, th), SAND, 0, false, true)
  }
  if (touch) return // taps: a row selects and activates it, the < / > arrows of a value row change it, the dimmed backdrop above or below the rows resumes
  // Footer inside the panel: glyphs with a short label for a pad, the same words as text for the keyboard; shrunk to the panel so it never spills out.
  const room = panelW - 2 * pad - 20 * s
  if (v.family) drawPadFooter([['l1', FOOTER_WORDS.tab], ['r1', FOOTER_WORDS.tab], ['dpad', FOOTER_WORDS.selectChange], ['south', FOOTER_WORDS.activate], ['east', FOOTER_WORDS.resume], ['options', FOOTER_WORDS.resume]], v.family, W / 2, footY, s, FOOT_THEME, room)
  else drawTextFooter(menuFooter(), W / 2, footY, s, FOOT_THEME, room)
}
