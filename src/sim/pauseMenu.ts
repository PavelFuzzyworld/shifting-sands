// The pause menu (M2 slice 6): its items, the selection and the "press again to confirm" step of the Version row. Pure: the game applies the
// returned events (src/main.ts) and draws it (src/ui/pauseMenu.ts). Controls come from `decide` (src/input/controlMode.ts, mode 'menu').
import { STRENGTH_STEP, clampStrength, clampVolume, clampMusicVolume, DEFAULT_SETTINGS, type Settings } from '../settings.ts'
import { LANTERN_MODES, stepLanternMode } from './shipLanterns.ts'
import { AO_MODES, stepAoMode } from './ambientOcclusion.ts'
import { MUSIC_ENGINE_MODES, stepMusicEngine } from './musicEngine.ts'
import { AREA_KINDS, INSTRUMENT_CHOICES, INSTRUMENT_ORDER, stepInstrument, stepInstrumentChoice, type AreaKind } from './musicArea.ts'
import { MINIMAP_MODES, stepMinimapMode } from './minimapView.ts'
import { QUALITY_MODES, stepQualityMode } from './quality.ts'
import { stepFromFrac } from './uiKit.ts'
import { disarm, stepMenu as stepCore, stepTab, type MenuRow, type MenuSpec } from './menuList.ts'
import { TRACKS } from '../content/about.ts'

/** A piece's check box row in the Music tab (Pavel, 2026-11-18): `track:<file stem>`. */
export type TrackItem = `track:${string}`
export const trackItem = (stem: string): TrackItem => `track:${stem}`
export const isTrackItem = (i: MenuItem): i is TrackItem => i.startsWith('track:')
export const trackStem = (i: TrackItem): string => i.slice(6)
/** Q735: one row per area kind under the Instrument row (shown while it is 'By region'): that area's instrument. */
export type RegionItem = 'musicDunes' | 'musicFlats' | 'musicBadlands' | 'musicGreen' | 'musicForest'
export const REGION_ITEM: Readonly<Record<AreaKind, RegionItem>> = { dunes: 'musicDunes', flats: 'musicFlats', badlands: 'musicBadlands', green: 'musicGreen', forest: 'musicForest' }
const REGION_ITEMS: readonly RegionItem[] = AREA_KINDS.map((k) => REGION_ITEM[k])
/** The area kind of a region row (undefined: not one). */
export const regionOf = (item: MenuItem): AreaKind | undefined => AREA_KINDS.find((k) => REGION_ITEM[k] === item)
export type MenuItem = 'resume' | 'worldMap' | 'travel' | 'exit' | 'allSound' | 'musicOn' | 'sound' | 'music' | 'musicEngine' | 'musicInstrument' | RegionItem | 'musicAll' | TrackItem | 'strength' | 'invert' | 'lanterns' | 'minimap' | 'minimapNorth' | 'compass' | 'ao' | 'quality' | 'controlsView' | 'controllerView' | 'tilt' | 'fullscreen' | 'scene' | 'perfReport' | 'aboutText' | 'source' | 'diary' | 'channel' | 'resetSettings' | 'reload'

/** Q362 (Pavel, 2026-11-16: "the pause menu is also very crowded, can we move the settings into different 'frames', and switch through the different frames using L1/R1"): the pause menu is six tabs (Game, Sound, Music (Q735), Controls, Display, About). L1 / R1 (Q / E, Tab / Shift+Tab, a click or tap on the tab strip) switch. Tab names: src/content/menu.ts. */
export type MenuTab = 'game' | 'sound' | 'music' | 'controls' | 'display' | 'about'
/** Q735 (Pavel 2026-11-27): the Music tab (the piece list) after Sound, so the Sound tab has room for the Instrument rows on a phone (whose menu does not scroll). */
export const MENU_TABS: readonly MenuTab[] = ['game', 'sound', 'music', 'controls', 'display', 'about']
/** The About tab (Pavel, 2026-11-16: "should we add an 'about' frame and just list all the info there?"): the What's new and Source code rows (they open their links), then the text (src/content/about.ts ABOUT_SECTIONS) as one more row, 'aboutText', drawn as a box ABOUT_TEXT_SLOTS row heights taller than a row.
 *  Q646 (Pavel 2026-11-23: "what about flattening the 'About' page to use the scrolling feature?"; the details "your call"): the text used to be six pages turned by a Page row; now it is one text that scrolls. With the text focused, D-pad / arrows up / down scroll it ABOUT_SCROLL_STEP lines (held = repeat, Q627); at its top / bottom they move on to the next row as usual. The mouse wheel over the text and a drag on it (mouse or finger) scroll it too. */
export const ABOUT_TEXT_SLOTS = 3 // (the text box = its own row + 3 slots: the About tab keeps 6 rows, so the phone menu stays one column)
/** The About tab's rows above the text (What's new, Source code): the text box goes under (or beside) the last of them. */
export const ABOUT_ROWS = 2
/** Q646: lines one press of up / down scrolls the About text. */
export const ABOUT_SCROLL_STEP = 2
/** The Music tab (Pavel, 2026-11-18: the piece list; its own tab since Q735): Select all / Deselect all and one check box per piece (TRACKS order), built once (the list keeps its identity). Same rows for desktop and touch. */
const MUSIC_PIECES: readonly MenuItem[] = ['musicAll', ...Object.keys(TRACKS).map(trackItem)]
/** The rows of each tab (desktop). The touch menu adds Tilt steering (Controls) and Fullscreen (Display): they mean nothing with a pad or keys. */
const TAB_ROWS: Record<MenuTab, readonly MenuItem[]> = {
  game: ['resume', 'worldMap', 'travel', 'exit', 'resetSettings', 'scene', 'reload', 'channel'], // travel (Q655): Travel to < village > (a value row; only while there is a place to go: `menuItems(..., travel)`; touch has it right after Resume); reload: dev only (Q490, Pavel 2026-11-20: "put the explicit 'reload page to pick up new changes' in the main menu"; the published build and touch drop it); worldMap: opens the map (Q419, 2026-11-18: every pad and device can reach it); channel: the Version row (stable / upcoming copy of the game; Q371); exit: Exit to main menu (Q379); resetSettings: Reset settings (Q759, Pavel 2026-11-28: press twice, settings only, every build, desktop and touch; right after Exit, above the dev-only rows)
  sound: ['allSound', 'sound', 'musicOn', 'music', 'musicEngine'], // (Q349 S2: Music engine under the Music level)  (Q561, Pavel 2026-11-21: check boxes for all sound and for the music)
  music: MUSIC_PIECES, // Q735 (Pavel 2026-11-27): the piece list has its own tab (it was under the Sound rows while music was on); shown whether the music is on or not
  controls: ['strength', 'invert', 'controlsView', 'controllerView'],
  display: ['lanterns', 'minimap', 'minimapNorth', 'compass', 'ao', 'quality'],
  about: ['diary', 'source', 'aboutText'], // (Q574: What's new = this version's developer-diary page; Q646: the text is the last row)
}
/** (No panel on touch: no Controls shown / Controller shown rows there; no World map row either: touch has its Map button, and a 7th row would push the phone menu to two columns.) */
const TOUCH_TAB_ROWS: Record<MenuTab, readonly MenuItem[]> = { ...TAB_ROWS, game: TAB_ROWS.game.filter((r) => r !== 'worldMap' && r !== 'reload'), controls: ['strength', 'invert', 'tilt'], display: [...TAB_ROWS.display, 'fullscreen'] }
/** Q615 (Pavel 2026-11-22: "keep it local for now"): whether the pause menu offers 'Send performance report': ONLY in a local run (`local` = import.meta.env.DEV), and
 *  there once the monitor has a report ready, debug mode was used this session, or the page has ?perfreport. A published build never offers it. */
export const reportOffered = (local: boolean, ready: boolean, debugSeen: boolean, param: boolean): boolean => local && (ready || debugSeen || param)
/** The Game tab with 'Send performance report' after the Version row (the last row; Q668 removed Reset everything): shown only in a LOCAL run once the monitor has a report ready (or debug mode was used, or ?perfreport; Q615: src/main.ts reportAvail). */
const withReport = (l: readonly MenuItem[]): readonly MenuItem[] => [...l, 'perfReport']
/** Every list is a constant, so a list keeps its identity between frames (src/main.ts notices a change of list by that). */
const LISTS = (rows: Record<MenuTab, readonly MenuItem[]>, report: boolean): readonly (readonly MenuItem[])[] => MENU_TABS.map((t) => (report && t === 'game' ? withReport(rows[t]) : rows[t]))
/** Published builds have no debug mode (DEBUG_OK in main.ts), so no Controls shown row there: the panel always shows the regular controls (Pavel, 2026-11-18). */
const PLAY_TAB_ROWS: Record<MenuTab, readonly MenuItem[]> = { ...TAB_ROWS, game: TAB_ROWS.game.filter((r) => r !== 'reload'), controls: TAB_ROWS.controls.filter((r) => r !== 'controlsView') }
const TAB_LISTS = { desktop: LISTS(TAB_ROWS, false), desktopReport: LISTS(TAB_ROWS, true), desktopPlay: LISTS(PLAY_TAB_ROWS, false), desktopPlayReport: LISTS(PLAY_TAB_ROWS, true), touch: LISTS(TOUCH_TAB_ROWS, false), touchReport: LISTS(TOUCH_TAB_ROWS, true) }
/** Q735: the Sound tab while music is on: the Instrument row under the engine (one instrument), or with one row per area under it ('By region'). */
const SOUND_SINGLE: readonly MenuItem[] = [...TAB_ROWS.sound, 'musicInstrument']
const SOUND_REGIONS: readonly MenuItem[] = [...TAB_ROWS.sound, 'musicInstrument', ...REGION_ITEMS]
const isPieceList = (items: readonly MenuItem[]): boolean => items === MUSIC_PIECES
/** What the Sound tab shows (the `pieces` argument of menuItems): false = music off or silent (no Instrument rows); true = one instrument; 'regions' = with the area rows. */
export const soundRows = (s: { musicOn: boolean; musicVolume: number; musicInstrument: string }): boolean | 'regions' => (showPieces(s) ? (s.musicInstrument === 'regions' ? 'regions' : true) : false)
/** The pieces list shows only while music is on and audible (the Music row is not Off). */
export const showPieces = (s: { musicOn: boolean; musicVolume: number }): boolean => s.musicOn && s.musicVolume > 0
/** Two text rows under the piece list (the selected piece's score credit) on top of the longest tab. */
export const SOUND_TEXT_SLOTS = 2
/** (The flat views leave out the Travel row (Q655: it shows only while there is a place to go, like the dev Reload row; `menuItems(..., travel)` adds it) and the Music tab's piece list (Q735: the flat views are the settings rows, as before the pieces had a tab).) */
const noTravel = (l: readonly MenuItem[]): MenuItem[] => l.filter((i) => i !== 'travel' && !MUSIC_PIECES.includes(i)) // (Q735: nor the Music tab's piece list, as before it had a tab: the flat views are the settings rows)
const FLAT = { desktop: noTravel(TAB_LISTS.desktop.flat()), desktopReport: noTravel(TAB_LISTS.desktopReport.flat()), desktopPlay: noTravel(TAB_LISTS.desktopPlay.flat()), desktopPlayReport: noTravel(TAB_LISTS.desktopPlayReport.flat()), touch: noTravel(TAB_LISTS.touch.flat()), touchReport: noTravel(TAB_LISTS.touchReport.flat()) }
/** All rows in tab order (a flat view of the desktop / touch menu; the game shows one tab at a time, see menuItems). */
export const MENU_ITEMS: readonly MenuItem[] = FLAT.desktop
export const TOUCH_MENU_ITEMS: readonly MenuItem[] = FLAT.touch
/** The rows of tab number `tab` (an index into MENU_TABS; out of range = the first tab). Without `tab`: every row of every tab in tab order (a flat list for tests and tools; the game always passes the open tab). `debug` false (a published build): no Controls shown row, (Q731) no Scene row and (Q752) no Version row. */
export function menuItems(touch: boolean, reportReady = false, tab?: number, pieces: boolean | 'regions' = false, debug = true, reload = true, travel = false): readonly MenuItem[] {
  if (pieces && tab === MENU_TABS.indexOf('sound')) return pieces === 'regions' ? SOUND_REGIONS : SOUND_SINGLE
  const key = touch ? (reportReady ? 'touchReport' : 'touch') : debug ? (reportReady ? 'desktopReport' : 'desktop') : reportReady ? 'desktopPlayReport' : 'desktopPlay'
  const l = tab === undefined ? FLAT[key] : TAB_LISTS[key][tab] ?? TAB_LISTS[key][0]!
  const l2 = tab === undefined ? l : travel ? l : without(l, 'travel') // (the flat views never list Travel)
  const l3 = debug ? l2 : without(without(l2, 'scene'), 'channel') // (Q731, Pavel 2026-11-27: "please remove 'scene' from the non-local version": the test-scene picker is for local runs only, desktop and touch; Q752, Pavel 2026-11-28: the Version row (released / upcoming copy, Q371) too: "it's no longer relevant, now that the build is on itch")
  return reload ? l3 : without(l3, 'reload')
}
/** Q495 (Pavel, 2026-11-20: the Reload row "should be disabled (or not appear) if there are no new changes"): `menuItems(..., reload = false)` leaves the dev Reload page row out; Q655: without `travel` the Travel row is left out the same way. The trimmed copy is made once per list and row, so it keeps its identity between frames like every other list. */
const TRIMMED = new Map<MenuItem, WeakMap<readonly MenuItem[], readonly MenuItem[]>>()
function without(l: readonly MenuItem[], item: MenuItem): readonly MenuItem[] {
  if (!l.includes(item)) return l
  let m = TRIMMED.get(item)
  if (!m) { m = new WeakMap(); TRIMMED.set(item, m) }
  let t = m.get(l)
  if (!t) { t = l.filter((r) => r !== item); m.set(l, t) }
  return t
}
/** The most rows any tab has (the layout is sized for it, so the panel keeps its size from tab to tab). */
const tabRows = (touch: boolean, tab: MenuTab, t: number): number => tab === 'music' ? 0 : menuItems(touch, true, t, false, false).length + // (Q735: the piece list is taller than any tab: only its own panel grows, layoutRows)
  (tab === 'about' ? ABOUT_TEXT_SLOTS : 0) // (sized for the PUBLISHED lists: the dev-only Reload page row (Q490) must not make the players' panel taller; a dev Game tab is one row longer, see layoutRows)
const MAX_ROWS = { desktop: Math.max(...MENU_TABS.map((tab, t) => tabRows(false, tab, t))), touch: Math.max(...MENU_TABS.map((tab, t) => tabRows(true, tab, t))) }
export const maxTabRows = (touch: boolean): number => (touch ? MAX_ROWS.touch : MAX_ROWS.desktop) // (a constant per device: the layout asks every frame)
/** The rows the layout is sized for while `items` are shown: the longest tab, except the Music tab's piece list (Q735; on the Sound tab before), which is taller than any tab (so only that tab's panel grows, rather than every tab's: on a short touch screen the other tabs would all fall back to two columns). */
export const layoutRows = (touch: boolean, items: readonly MenuItem[]): number => (isPieceList(items) ? Math.max(maxTabRows(touch), items.length + SOUND_TEXT_SLOTS) : items.includes('musicEngine') ? Math.max(maxTabRows(touch), SOUND_REGIONS.length) : Math.max(maxTabRows(touch), items.length)) // (Q735 review: the Sound tab is always sized for its longest list (By region), so its layout never changes under a finger when Instrument or Music on changes; items.length: a dev Game tab with both Reload page and Send report is 8 rows)
/** The tab a row lives on (a flat-list helper for tests and the screenshot tool). */
export const tabOf = (item: MenuItem): number => item === 'musicInstrument' || regionOf(item) !== undefined ? MENU_TABS.indexOf('sound') : item === 'musicAll' || isTrackItem(item) ? MENU_TABS.indexOf('music') : Math.max(0, MENU_TABS.findIndex((t) => TAB_ROWS[t].includes(item) || TOUCH_TAB_ROWS[t].includes(item) || withReport(TOUCH_TAB_ROWS[t]).includes(item))) // (Q443 review: the desktop rows too: World map, Controls shown, Controller shown read tab 0 before)

/** The selected row's index in `to` when the list changes from `from` (the device switched while paused: the touch list has Tilt and Fullscreen rows the desktop list lacks, and the report row comes and goes): the same ITEM stays selected; a row that has no twin (Tilt, Fullscreen) moves to the next row that does. */
export function keepSelection(sel: number, from: readonly MenuItem[], to: readonly MenuItem[]): number {
  for (let i = sel; i < from.length; i++) { const j = to.indexOf(from[i]!); if (j >= 0) return j }
  return Math.max(0, to.length - 1)
}

export interface MenuState {
  /** The selected row of the current tab. */
  sel: number
  /** Q591 slice 6 (the shared press-twice, src/sim/menuList.ts pressConfirm): the press-twice row (Version 'channel') pressed once, waiting for a second press. */
  armed?: string
  /** The open tab: an index into MENU_TABS. The pause menu opens on tab 0 (Game, Resume selected) and keeps the last tab while it stays paused (newMenu on resume). */
  tab: number
  /** Which controls the Controls tab's panel (pad picture / key list) shows: 'auto' alternates regular and debug every CONTROLS_AUTO_SECONDS, or one is picked with the Controls shown row. Not saved: Auto again on the next pause. */
  panel: PanelMode
  /** Which controller the Controls tab's panel draws: the connected one (or the key list without a pad), or a chosen family / the keyboard, to see another scheme. Only that panel follows it; every footer and hint keeps following the real device. Not saved. */
  device: DeviceMode
  /** Q646: the About text's first shown line (0 = the top; kept while paused, like the tab; clamped by stepMenu to MenuInput.textMax). */
  aboutTop: number
  /** Q596 (Pavel 2026-11-22: "we need scrolling asap"): the first row shown when the tab is taller than the desktop window (the Music tab's piece list, the Sound tab By region); followScroll keeps the selected row in view. 0 = from the top. */
  scroll?: number
}
export const newMenu = (): MenuState => ({ sel: 0, armed: undefined, tab: 0, panel: 'auto', device: 'connected', aboutTop: 0 }) // (no `scroll` here (Q596; tests compare newMenu()): an old value left by Object.assign is clamped by menuLayout and fixed by followScroll in the same frame)

export type DeviceMode = 'connected' | 'playstation' | 'xbox' | 'nintendo' | 'keyboard'
export const DEVICE_MODES: readonly DeviceMode[] = ['connected', 'playstation', 'xbox', 'nintendo', 'keyboard']
export const stepDeviceMode = (m: DeviceMode, dir: number): DeviceMode => DEVICE_MODES[(DEVICE_MODES.indexOf(m) + dir + DEVICE_MODES.length) % DEVICE_MODES.length]!
/** The pad family the Controls tab's panel draws (null = the key list): `real` = the connected pad's family, or null with none. */
export const shownFamily = (m: DeviceMode, real: 'playstation' | 'xbox' | 'nintendo' | null): 'playstation' | 'xbox' | 'nintendo' | null => (m === 'connected' ? real : m === 'keyboard' ? null : m)
/** The Controls tab's panel (Pavel, 2026-11-16: "alternate the two modes and clearly label which one you're showing ... every few seconds, or allow the user to choose a specific mode with left/right arrows"). */
export type PanelMode = 'auto' | 'regular' | 'debug'
export const PANEL_MODES: readonly PanelMode[] = ['auto', 'regular', 'debug']
export const CONTROLS_AUTO_SECONDS = 4
export const stepPanelMode = (m: PanelMode, dir: number): PanelMode => PANEL_MODES[(PANEL_MODES.indexOf(m) + dir + PANEL_MODES.length) % PANEL_MODES.length]!
/** The controls to show `t` seconds after the Controls tab opened: the picked mode, or in Auto regular first, then debug, alternating. */
export const shownControls = (m: PanelMode, t: number): 'regular' | 'debug' => (m !== 'auto' ? m : Math.floor(Math.max(0, t) / CONTROLS_AUTO_SECONDS) % 2 === 0 ? 'regular' : 'debug')

/** What one frame of menu input asks the game to do. */
export interface MenuInput {
  /** -1 up, +1 down. */
  move: -1 | 0 | 1
  /** -1 left, +1 right (change the value). */
  adjust: -1 | 0 | 1
  select: boolean
  /** -1 previous tab (L1 tap, Q, Shift+Tab), +1 next tab (R1, E, Tab). Opens that tab with its first row selected. */
  tab?: -1 | 0 | 1
  /** Circle / Options / P: resume. */
  back: boolean
  /** Circle was among the back presses: with a Version confirm pending it only cancels that. Options / P always resume. */
  circle?: boolean
  /** Esc alone (the keyboard's Circle): with a Version confirm pending it only cancels the confirm. */
  escape?: boolean
  /** A tap (touch): the row index it hit, -1 = the backdrop (resumes). Handled before everything else. */
  pick?: number
  /** With `pick`: which half of the row was tapped (-1 left, +1 right); only value rows (strength, lanterns, scene) use it, the others toggle / activate. */
  pickSide?: -1 | 0 | 1
  /** A click, drag or tap on a row's SLIDER (Q527): where along its track, 0..1 (src/sim/uiKit.ts sliderFrac). With `pick`: a level row (Sound, Music, Rumble) takes that volume (steps of 10), a stepped row (`stepCount`) the nearest step. */
  pickFrac?: number
  /** A click or tap on the tab strip: the tab's index. Handled before everything else. */
  pickTab?: number
  /** Q646: the About text's last first-line (its lines minus those its box shows; 0 = it all fits; src/ui/pauseMenu.ts aboutTextMetrics). Without it the text does not scroll (and the shown line is left as it is). */
  textMax?: number
  /** Q646: scroll the About text by this many lines (the mouse wheel over it, a drag on it); it also focuses the text row. */
  textScroll?: number
}
export interface MenuResult {
  settings: Settings
  /** Step the test scene: -1 previous, +1 next. */
  scene: -1 | 0 | 1
  /** Reset the saved map for the current seed (confirmed). */
  resume: boolean
  /** Toggle fullscreen (the Fullscreen row; the game does it, the browser decides). */
  fullscreen: boolean
  /** Send the performance report to Claude (the Send performance report row; Q615: local runs only, no panel). */
  report: boolean
  /** Open the source code link (the About tab's Source code row). */
  source: boolean
  /** Open this version's developer-diary page (the About tab's What's new row, Q574). */
  diary: boolean
  /** Switch to the other copy of the game (the Version row, confirmed; Q371). */
  channel: boolean
  /** Q759: the Reset settings row, confirmed (pressed twice): the game puts every setting back to the game's defaults. */
  resetSettings: boolean
  /** Q490 (dev only): Reload page was chosen: the page reloads to pick up the code changed since it loaded. */
  reload: boolean
  /** Exit to the main menu (Q379; the world is saved first, nothing is lost: no confirm). */
  exit: boolean
  /** The World map row (Q419): open the map; closing it comes back to this menu. */
  map: boolean
  /** Q655: the Travel row: Cross / a tap on the row (not its arrows) = travel to the place it shows. */
  travel: boolean
  /** Q655: the Travel row's arrows (Left / Right, a tap on an arrow): the next place (+1) or the one before (-1). */
  travelStep: -1 | 0 | 1
}

/** The press-twice rows (Q591 slice 6: the shared confirm, `armed` = the row's item): the Version row (it leaves this page; Q371). Q668: Reset everything is gone (New game on the main menu starts a world over). */
export const CONFIRM_ROWS: ReadonlySet<MenuItem> = new Set<MenuItem>(['channel', 'resetSettings'])
/** Q591 slice 8: the rows whose value Left / Right change (pickers, levels, check boxes, and Select all / Deselect all): VALUE rows of the shared core; the other rows are PRESS rows, Version the press-twice. */
const isValueRow = (item: MenuItem): boolean => VALUE_ROWS.has(item) || isTrackItem(item) || item === 'musicAll' || item === 'invert' || item === 'minimapNorth' || item === 'compass' || item === 'tilt' || item === 'fullscreen' || item === 'allSound' || item === 'musicOn' || item === 'travel'
/** The open tab as a menu of the shared core (src/sim/menuList.ts; row id = the item, the labels are the drawer's): its step moves the selection (wrapping), arms and confirms the press-twice rows, and says whether Cross or Left / Right reached a row. Made once per list (lists keep their identity). */
const SPECS = new WeakMap<readonly MenuItem[], MenuSpec>()
export function pauseSpec(items: readonly MenuItem[]): MenuSpec {
  let spec = SPECS.get(items)
  if (!spec) {
    const rows: MenuRow[] = items.map((item) => ({ id: item, label: item, enabled: true, ...(CONFIRM_ROWS.has(item) ? { confirm: true } : item === 'travel' ? { value: { text: '' }, pick: true } : isValueRow(item) ? { value: { text: '' } } : {}) }))
    spec = { id: 'pause', rows, choose: 'press', circle: 'none', limit: rows.length } // (Circle / Options resume: handled before the core step; the layout scrolls the list itself, Q596)
    SPECS.set(items, spec)
  }
  return spec
}
/** One menu frame. `items` = the rows of the open tab (menuItems; the default, the flat list of every row, is for tests that index into it). Moving, adjusting or backing out cancels a pending confirm; Circle and Esc with a confirm pending only cancel it; Options / P always resume. */
export function stepMenu(m: MenuState, i: MenuInput, s: Settings, items: readonly MenuItem[] = MENU_ITEMS): MenuResult {
  const r: MenuResult = { settings: { ...s }, scene: 0, resume: false, fullscreen: false, report: false, source: false, diary: false, channel: false, resetSettings: false, reload: false, exit: false, map: false, travel: false, travelStep: 0 }
  const n = items.length
  const textRow = items.indexOf('aboutText'), textMax = Math.max(0, Math.floor(i.textMax ?? 0))
  if (textRow >= 0 && i.textMax !== undefined) m.aboutTop = Math.max(0, Math.min(m.aboutTop, textMax)) // (Q646: the box can grow, e.g. a resized window; no textMax (a tap's inner step) = leave it)
  if (i.pickTab !== undefined || (i.tab !== undefined && i.tab !== 0 && i.pick === undefined && !i.back)) { // a tab switch: the new tab opens with its first row selected, a pending confirm is dropped
    const to = i.pickTab !== undefined ? i.pickTab : stepTab(m.tab, i.tab!, MENU_TABS.length) // (Q591 slice 7: the shared tab step)
    if (to >= 0 && to < MENU_TABS.length && to !== m.tab) { m.tab = to; m.sel = 0; disarm(m) }
    return r
  }
  if (i.pick !== undefined) { // a tap: outside resumes; a row is selected and activated (value rows: the left arrow `<` lowers, the right arrow `>` raises, anywhere else only selects: pickSide -1 / 1 / 0)
    if (i.pick === -1) { r.resume = true; return r }
    if (i.pick < 0 || i.pick >= n) return r
    if (i.pick !== m.sel) disarm(m)
    m.sel = i.pick
    const row = items[m.sel]!
    if (i.pickFrac !== undefined && (LEVEL_ROWS.has(row) || stepCount(row) >= 2)) { setByFrac(row, i.pickFrac, r.settings, m); return r } // (the slider: the value follows the pointer)
    if (row === 'travel') return stepMenu(m, i.pickSide ? { move: 0, adjust: i.pickSide, select: false, back: false } : { move: 0, adjust: 0, select: true, back: false }, s, items) // (Q655: a tap on an arrow steps the place, anywhere else travels)
    if (VALUE_ROWS.has(row) && !i.pickSide) return r // (Pavel, 2026-11-16: on a value row only the arrows change the value; a tap or click anywhere else on it only selects it)
    return stepMenu(m, VALUE_ROWS.has(row) ? { move: 0, adjust: i.pickSide!, select: false, back: false, textMax: i.textMax } : { move: 0, adjust: 0, select: true, back: false, textMax: i.textMax }, s, items)
  }
  if (i.textScroll && textRow >= 0 && !i.back) { // Q646: the wheel over the text or a drag on it: the text row is focused and scrolls
    if (m.sel !== textRow) disarm(m)
    m.sel = textRow
    m.aboutTop = Math.max(0, Math.min(textMax, m.aboutTop + Math.round(i.textScroll)))
    return r
  }
  if (i.back) {
    if (m.armed !== undefined && (i.circle || i.escape)) disarm(m)
    else r.resume = true
    return r
  }
  // Q591 slice 8: the step on the shared core: Up / Down move the selection (wrapping; moving disarms), Cross picks a press row, steps a value row forward or presses a press-twice row (the first press arms it, a second chooses), Left / Right step a value row.
  // The core's hold is not kept between frames (a press menu: `select` is the frame Cross went down), so every press counts.
  if (i.move !== 0 && m.sel === textRow) { // Q646: up / down on the focused text scroll it; at its top (up) or bottom (down) they move on to the next row as usual
    const to = Math.max(0, Math.min(textMax, m.aboutTop + i.move * ABOUT_SCROLL_STEP))
    if (to !== m.aboutTop) { m.aboutTop = to; return r }
  }
  if (i.adjust !== 0) disarm(m) // (Left / Right anywhere take back a pending press-twice: BEFORE the step, so Cross in the same frame only arms again, as before)
  const st = { focus: Math.max(0, Math.min(m.sel, n - 1)), hold: 0, latch: false, first: 0, armed: m.armed, focusId: items[m.sel] }
  const res = stepCore(st, pauseSpec(items), { move: i.move, hold: i.select, adjust: i.adjust }, 0)
  m.sel = st.focus; m.armed = st.armed
  const item = items[m.sel]!
  if (res.kind === 'picked' && CONFIRM_ROWS.has(item)) { if (item === 'resetSettings') r.resetSettings = true; else r.channel = true; return r } // (Q759: Reset settings; press twice: the Version row (it leaves this page; Q371))
  if (res.kind !== 'picked' && res.kind !== 'adjust') return r // (nothing reached a row: a move, a first press on a press-twice row, Left / Right on a press row)
  if (item === 'exit') { r.exit = true; return r } // (Q379)
  const act = res.kind === 'adjust' && !i.select ? res.dir : 1 // Cross acts like "right" on a value row
  switch (item) {
    case 'resume': if (i.select) r.resume = true; break
    case 'worldMap': if (i.select) r.map = true; break
    case 'travel': if (res.kind === 'adjust' && !i.select) r.travelStep = res.dir; else r.travel = true; break // (Q655: Left / Right step the place, Cross travels: the core's `pick` row)
    case 'reload': if (i.select) r.reload = true; break
    case 'sound': // left / right: the volume in steps of 10 (raising it switches sound on; 0 reads as Off); Cross toggles on / off and keeps the volume (switching on at 0 restores the default)
      if (i.adjust !== 0) { r.settings.soundVolume = clampVolume(s.soundVolume + i.adjust * STRENGTH_STEP); if (i.adjust > 0) r.settings.soundOn = true }
      else { r.settings.soundOn = !s.soundOn; if (r.settings.soundOn && s.soundVolume === 0) r.settings.soundVolume = DEFAULT_SETTINGS.soundVolume }
      break
    case 'music': // Q333: like Sound, for the soundtrack (its own on / off and volume)
      if (i.adjust !== 0) { r.settings.musicVolume = clampMusicVolume(s.musicVolume + i.adjust * STRENGTH_STEP); if (i.adjust > 0) r.settings.musicOn = true }
      else { r.settings.musicOn = !s.musicOn; if (r.settings.musicOn && s.musicVolume === 0) r.settings.musicVolume = DEFAULT_SETTINGS.musicVolume }
      break
    case 'musicAll': { // Select all / Deselect all (Pavel, 2026-11-18): any piece off -> all on; else all off
      const known = Object.keys(TRACKS)
      r.settings.musicOff = known.some((t) => s.musicOff.includes(t)) ? s.musicOff.filter((t) => !known.includes(t)) : [...new Set([...s.musicOff, ...known])]
      break
    }
    case 'strength': // the Rumble row: left / right in steps of 10 (0 % = Off, the one way to stop rumble); Cross switches it Off, or back to full when it is Off
      if (i.adjust !== 0) r.settings.rumbleStrength = clampStrength(s.rumbleStrength + i.adjust * STRENGTH_STEP)
      else r.settings.rumbleStrength = s.rumbleStrength > 0 ? 0 : DEFAULT_SETTINGS.rumbleStrength
      break
    case 'invert': r.settings.invertY = !s.invertY; break
    case 'allSound': r.settings.allSound = !s.allSound; break // (Q561)
    case 'musicOn': r.settings.musicOn = !s.musicOn; if (r.settings.musicOn && s.musicVolume === 0) r.settings.musicVolume = DEFAULT_SETTINGS.musicVolume; break // (Q561: like Cross on the Music row)
    case 'lanterns': r.settings.shipLanterns = stepLanternMode(s.shipLanterns, act); break
    case 'minimap': r.settings.minimap = stepMinimapMode(s.minimap, act); break
    case 'minimapNorth': r.settings.minimapNorthUp = !s.minimapNorthUp; break
    case 'compass': r.settings.compass = !s.compass; break // (Q717)
    case 'ao': r.settings.ambientOcclusion = stepAoMode(s.ambientOcclusion, act); break
    case 'musicEngine': r.settings.musicEngine = stepMusicEngine(s.musicEngine, act); break // (Q349 S2)
    case 'musicInstrument': r.settings.musicInstrument = stepInstrumentChoice(s.musicInstrument, act); break // (Q735)
    case 'quality': r.settings.quality = stepQualityMode(s.quality, act); break
    case 'controllerView': m.device = stepDeviceMode(m.device, act); break
    case 'controlsView': m.panel = stepPanelMode(m.panel, act); break // (not a setting: Auto again on the next pause)
    case 'tilt': r.settings.tiltSteering = !s.tiltSteering; break
    case 'fullscreen': r.fullscreen = true; break
    case 'perfReport': if (i.select) r.report = true; break
    case 'source': if (i.select) r.source = true; break
    case 'diary': if (i.select) r.diary = true; break
    case 'scene': r.scene = act; break
    default: { const k = regionOf(item); if (k) { r.settings.musicRegions = { ...s.musicRegions, [k]: stepInstrument(s.musicRegions[k], act) }; break } } // (Q735: an area's instrument)
      if (isTrackItem(item)) { const stem = trackStem(item); r.settings.musicOff = s.musicOff.includes(stem) ? s.musicOff.filter((t) => t !== stem) : [...s.musicOff, stem] } // a piece's check box
  }
  return r
}

/** Q527: the rows with a continuous slider (volumes in steps of 10), and the number of steps of a row with a stepped one (0 = none): its options, in the order the arrows go through them. */
export const LEVEL_ROWS: ReadonlySet<MenuItem> = new Set<MenuItem>(['sound', 'music', 'strength'])
export function stepCount(item: MenuItem): number {
  switch (item) {
    case 'lanterns': return LANTERN_MODES.length
    case 'minimap': return MINIMAP_MODES.length
    case 'ao': return AO_MODES.length
    case 'musicEngine': return MUSIC_ENGINE_MODES.length
    case 'musicInstrument': return INSTRUMENT_CHOICES.length
    case 'quality': return QUALITY_MODES.length
    case 'controlsView': return PANEL_MODES.length
    case 'controllerView': return DEVICE_MODES.length
    default: return regionOf(item) ? INSTRUMENT_ORDER.length : 0
  }
}
/** The step a stepped row is on now. */
export function stepIndex(item: MenuItem, s: Settings, m: MenuState): number {
  switch (item) {
    case 'lanterns': return LANTERN_MODES.indexOf(s.shipLanterns)
    case 'minimap': return MINIMAP_MODES.indexOf(s.minimap)
    case 'ao': return AO_MODES.indexOf(s.ambientOcclusion)
    case 'musicEngine': return MUSIC_ENGINE_MODES.indexOf(s.musicEngine)
    case 'musicInstrument': return INSTRUMENT_CHOICES.indexOf(s.musicInstrument)
    case 'quality': return QUALITY_MODES.indexOf(s.quality)
    case 'controlsView': return PANEL_MODES.indexOf(m.panel)
    case 'controllerView': return DEVICE_MODES.indexOf(m.device)
    default: { const k = regionOf(item); return k ? INSTRUMENT_ORDER.indexOf(s.musicRegions[k]) : 0 }
  }
}
/** Every (settings, menu) a stepped row can show, one per step (for sizing its value text: the widest decides the row's layout); a level row: none. */
export function stepStates(item: MenuItem, st: Settings, m: MenuState): { s: Settings; m: MenuState }[] {
  const n = stepCount(item)
  return Array.from({ length: n >= 2 ? n : 0 }, (_, k) => { const s2 = { ...st }, m2 = { ...m }; setByFrac(item, n > 1 ? k / (n - 1) : 0, s2, m2); return { s: s2, m: m2 } })
}
/** A slider row set to the position `f` (0..1) of its track: a volume or the nearest step. Raising a volume switches its sound on (as the right arrow does). */
function setByFrac(item: MenuItem, f: number, st: Settings, m: MenuState): void {
  const n = stepCount(item), step = n >= 2 ? stepFromFrac(f, n) : 0, v = Math.round(Math.max(0, Math.min(1, f)) * 100 / STRENGTH_STEP) * STRENGTH_STEP
  switch (item) {
    case 'sound': st.soundVolume = clampVolume(v); if (v > 0) st.soundOn = true; break
    case 'music': st.musicVolume = clampMusicVolume(v); if (v > 0) st.musicOn = true; break
    case 'strength': st.rumbleStrength = clampStrength(v); break
    case 'lanterns': st.shipLanterns = LANTERN_MODES[step]!; break
    case 'minimap': st.minimap = MINIMAP_MODES[step]!; break
    case 'ao': st.ambientOcclusion = AO_MODES[step]!; break
    case 'musicEngine': st.musicEngine = MUSIC_ENGINE_MODES[step]!; break
    case 'musicInstrument': st.musicInstrument = INSTRUMENT_CHOICES[step]!; break
    case 'quality': st.quality = QUALITY_MODES[step]!; break
    case 'controlsView': m.panel = PANEL_MODES[step]!; break
    case 'controllerView': m.device = DEVICE_MODES[step]!; break
    default: { const k = regionOf(item); if (k) st.musicRegions = { ...st.musicRegions, [k]: INSTRUMENT_ORDER[step]! } }
  }
}

/** Rows whose value has a left and a right half on a touch screen (the others are switches or actions: one tap). */
export const VALUE_ROWS: ReadonlySet<MenuItem> = new Set<MenuItem>(['sound', 'music', 'strength', 'controlsView', 'controllerView', 'lanterns', 'minimap', 'ao', 'quality', 'scene', 'musicEngine', 'musicInstrument', ...REGION_ITEMS])

export interface MenuLayout {
  /** Scale of the 1280 x 720 design (touch: from the screen's CSS scale). */
  s: number
  /** Width of one column of rows. */
  colW: number
  rowH: number
  /** y of the first row's text; row i of a column is at top + i * rowH, its highlight centred 4 s above that. */
  top: number
  /** Columns (touch only, when one column of rows plus the strip would not fit the height) and the gap between them. */
  cols: number
  gap: number
  /** Number of rows the layout is sized for: the longest tab (see maxTabRows), so the panel keeps its size from tab to tab. On a desktop a tab taller than the window shows only `count` of its `total` rows, from row `first` (Q596 scrolling). */
  count: number
  /** The first row shown (0 unless the desktop list scrolls), how many list rows are shown from it, and the list rows the open tab has. While the list scrolls, the text slots after it (the piece credit) stay fixed under the shown rows (Pavel 2026-11-22: "always visible"). */
  first: number
  view: number
  total: number
  /** The tab strip (Q362): its centre y and height; it spans the block of rows. */
  stripY: number
  stripH: number
}
export const menuRowsPerCol = (l: MenuLayout): number => Math.ceil(l.count / l.cols)
/** Q527 (Pavel, 2026-11-20): the desktop menu is drawn this much larger than the 1280 x 720 design (never wider or taller than the screen: see menuLayout). */
export const DESKTOP_MENU_K = 1.35
/** The one layout of the pause menu, shared by the drawing (src/ui/pauseMenu.ts) and the click / tap hit-test. Canvas pixels; `scale` = canvas px per CSS px (touch sizes are CSS px). `count` = the rows to leave room for (default: the longest tab; the game shows one tab's rows at a time, see menuItems).
 *  Desktop: a tab strip where the blue "Paused" title bar used to be, the rows under it, the footer under them. Touch: the strip is one more 44-64 CSS px row on top of the rows (no title or footer); one column unless the strip and the rows would be under 44 CSS px each (then two, then three narrower columns with a smaller font and short labels). */
export function menuLayout(w: number, h: number, touch = false, scale = 1, count = maxTabRows(touch), scroll = 0, tail = 0): MenuLayout {
  if (!touch) {
    const s = Math.max(0.5, Math.min(DESKTOP_MENU_K * Math.min(w / 1280, h / 720), 0.95 * Math.min(w / 600, h / 400))), rowH = 36 * s
    // Q596 scrolling: the panel's bottom (footer included) is (132 + 36 x rows) x s; a tab with more rows than fit (the Music tab's piece list) shows a window of them, same size and scale as always
    // (`tail` = text slots at the end of `count`, the piece credit: they do not scroll, the list rows above them do. `tail` < 0 (Q606, the Controls tab): the panel fills the window's height, the rows past the tab's own are room for the controls diagram)
    const fit = Math.floor((h / s - 140) / 36)
    if (tail < 0 && fit >= count) { const shown = Math.max(count, fit); return { s, colW: 560 * s, rowH, top: 68 * s + rowH / 2 + 4 * s, cols: 1, gap: 0, count: shown, first: 0, view: count, total: count, stripY: 38 * s, stripH: 40 * s } }
    if (tail < 0) tail = 0 // (a window too short for the diagram: the plain layout)
    const shown = Math.max(1 + tail, Math.min(count, fit)), total = count - tail, view = shown - tail, first = Math.max(0, Math.min(Math.round(scroll), total - view))
    return { s, colW: 560 * s, rowH, top: 68 * s + rowH / 2 + 4 * s, cols: 1, gap: 0, count: shown, first, view, total, stripY: 38 * s, stripH: 40 * s }
  }
  const cols = (count + 1) * 44 * scale <= 0.95 * h ? 1 : (Math.ceil(count / 2) + 1) * 44 * scale <= 0.95 * h && w >= 740 * scale ? 2 : 3
  const per = Math.ceil(count / cols), s = (cols === 3 ? (w < 740 * scale ? 0.62 : 0.7) : 0.9) * scale
  const rowH = Math.min(64 * scale, Math.max(44 * scale, (0.7 * h) / (per + 1)))
  const gap = (cols === 3 ? 8 : 16) * scale, colW = cols === 3 ? (0.98 * w - 2 * gap) / 3 : cols === 2 ? Math.min(0.47 * w, 400 * scale) : Math.min(0.9 * w, 360 * scale)
  const blockTop = h / 2 - ((per + 1) * rowH) / 2
  return { s, colW, rowH, top: blockTop + 1.5 * rowH + 4 * s, cols, gap, count, first: 0, view: count, total: count, stripY: blockTop + rowH / 2, stripH: rowH }
}
/** Centre of row `i` and its width and height. */
export function menuRow(l: MenuLayout, w: number, i: number): { cx: number; cy: number; w: number; h: number } {
  i -= l.first // (Q596: a scrolled desktop list; rows before `first` lie above the panel and are not drawn)
  const per = menuRowsPerCol(l), col = Math.floor(i / per)
  return { cx: w / 2 + (col - (l.cols - 1) / 2) * (l.colW + l.gap), cy: l.top + (i % per) * l.rowH - 4 * l.s, w: l.colW, h: l.rowH }
}
/** Width of the whole block of rows (the strip spans it). */
const blockWidth = (l: MenuLayout): number => l.cols * l.colW + (l.cols - 1) * l.gap
/** Tab `i` of the strip (`n` tabs): its rectangle (canvas px). On a desktop the strip has room at both ends for the L1 / R1 (Q / E) key glyphs (`stripGlyphW`); a touch screen has none. */
export const stripGlyphW = (l: MenuLayout): number => 44 * l.s
export function menuTabRect(l: MenuLayout, w: number, i: number, touch: boolean, n = MENU_TABS.length): { x: number; y: number; w: number; h: number } {
  const end = touch ? 0 : stripGlyphW(l), x0 = w / 2 - blockWidth(l) / 2 + end, tw = (blockWidth(l) - 2 * end) / n
  return { x: x0 + i * tw, y: l.stripY - l.stripH / 2, w: tw, h: l.stripH }
}
/** Where the About tab's text goes (canvas px; the 'aboutText' row's box): one column = under the two rows (What's new, Source code), the full column width down to the bottom of the rows; two or three columns (a short touch screen) = right of the first column (which holds the two rows), across the other columns, as tall as the rows. Never overlaps a row. */
export function aboutTextRect(l: MenuLayout, w: number): { x: number; y: number; w: number; h: number } {
  const r0 = menuRow(l, w, 0), rl = menuRow(l, w, ABOUT_ROWS - 1), bw = blockWidth(l), bottom = menuBounds(l).bottom
  const used = Math.ceil(ABOUT_ROWS / menuRowsPerCol(l)) // (columns the rows take: a very short screen may need two)
  if (l.cols === 1 || used >= l.cols) { const y = rl.cy + l.rowH / 2; return { x: r0.cx - l.colW / 2, y, w: l.cols === 1 ? l.colW : bw, h: bottom - y } }
  const x = w / 2 - bw / 2 + used * (l.colW + l.gap), y = r0.cy - l.rowH / 2
  return { x, y, w: bw - used * (l.colW + l.gap), h: bottom - y }
}
/** Vertical extent of the strip and the rows (for the backdrop and for placing the toast). */
export function menuBounds(l: MenuLayout): { top: number; bottom: number } {
  const first = l.top - 4 * l.s - l.rowH / 2
  return { top: l.stripY - l.stripH / 2, bottom: first + menuRowsPerCol(l) * l.rowH }
}
/** The panel behind the strip and rows (canvas px): desktop from near the top to under the footer, touch just round the strip and rows. Shared by the drawing and the mouse's 'click outside'. */
export function menuPanel(l: MenuLayout, w: number, touch: boolean): { x: number; y: number; w: number; h: number } {
  const { s, rowH, top } = l, per = menuRowsPerCol(l), blockW = blockWidth(l), pad = 14 * s
  const first = top - 4 * s - rowH / 2, footY = top + l.count * rowH + 18 * s, y0 = touch ? l.stripY - l.stripH / 2 - 7 * s : 8 * s, y1 = touch ? first + per * rowH + 7 * s : footY + 24 * s
  const x = Math.max(2, w / 2 - blockW / 2 - pad)
  return { x, y: y0, w: Math.min(w - 4, blockW + 2 * pad), h: y1 - y0 }
}
/** What a tap at (x, y) means: a row (+ which half), a tab of the strip, `resume` = on the dimmed backdrop above or below the rows in the middle half of the screen (a resting thumb at the edges never resumes), or `none`. With `anywhere` (the mouse) `resume` = a click OUTSIDE the whole panel (title bar, border and footer included: they are not "outside"; `touch` picks the panel's shape). `n` = the rows of the open tab (rows past it do not exist). */
export type MenuTap = { kind: 'row'; row: number; side: -1 | 1 } | { kind: 'tab'; tab: number } | { kind: 'resume' } | { kind: 'none' }
export function menuPick(l: MenuLayout, w: number, x: number, y: number, anywhere = false, touch = false, n = l.total, text = -1): MenuTap {
  for (let i = 0; i < MENU_TABS.length; i++) {
    const r = menuTabRect(l, w, i, touch)
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { kind: 'tab', tab: i }
  }
  for (let i = l.first; i < Math.min(n, l.first + l.view); i++) {
    if (i === text) { const b = aboutTextRect(l, w); if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { kind: 'row', row: i, side: 1 }; continue } // (Q646: `text` = the About text's row: its box is the whole text)
    const r = menuRow(l, w, i)
    if (Math.abs(x - r.cx) <= r.w / 2 && Math.abs(y - r.cy) <= r.h / 2) return { kind: 'row', row: i, side: x < r.cx ? -1 : 1 }
  }
  const b = menuBounds(l)
  if (anywhere) { const p = menuPanel(l, w, touch); return x < p.x || x > p.x + p.w || y < p.y || y > p.y + p.h ? { kind: 'resume' } : { kind: 'none' } }
  return Math.abs(x - w / 2) <= w / 4 && (y < b.top || y > b.bottom) ? { kind: 'resume' } : { kind: 'none' }
}
/** Mouse hover (Pavel, 2026-11-15): the row under a MOVING pointer becomes the selection (a pending Version confirm is cancelled, like moving with the keys). Returns true when the selection changed (the caller plays the tick once, not every frame). Not a row, or the same row: nothing. */
export function menuHover(m: MenuState, t: MenuTap, count: number): boolean {
  if (t.kind !== 'row' || t.row < 0 || t.row >= count || t.row === m.sel) return false
  m.sel = t.row
  disarm(m)
  return true
}
/** Q596: is row `i` inside the shown window of a (scrolled) layout? */
export const rowShown = (l: MenuLayout, i: number): boolean => i >= l.first && i < l.first + l.view
/** Q596: the scroll that keeps the selected row in view, moving as little as possible. `l` = the layout for the current scroll (MenuState.scroll). */
export function followScroll(sel: number, l: MenuLayout): number {
  let f = l.first
  if (sel < f) f = sel
  else if (sel >= f + l.view) f = sel - l.view + 1
  return Math.max(0, Math.min(f, l.total - l.view))
}
/** Q596: the text slots at the end of a tab's layout rows (the Music tab's piece credit) that stay put while its list scrolls. */
export const layoutTail = (items: readonly MenuItem[]): number => (isPieceList(items) ? SOUND_TEXT_SLOTS : items.includes('controllerView') ? -1 : 0) // (-1: the Controls tab fills the window for the diagram, Q606)
/** Q606 (Pavel 2026-11-22: "the control diagram can't be seen behind the menu. can we include the diagram inside the menu itself?"): the room for the controls diagram inside the desktop panel, from under the tab's `used` rows to the panel's last row slot (canvas px). */
export function menuSpareRect(l: MenuLayout, w: number, used: number): { x: number; y: number; w: number; h: number } {
  const a = menuRow(l, w, used), b = menuRow(l, w, l.count - 1), y = a.cy - l.rowH / 2
  return { x: a.cx - l.colW / 2, y, w: l.colW, h: b.cy + l.rowH / 2 - y }
}
