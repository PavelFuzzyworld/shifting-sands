// The pause menu's tab names (Q362; src/ui/pauseMenu.ts), the loading screen, the main menu and fast travel.
// THE WORDS ARE IN src/content/text/en/menu.yaml (Q776); this file holds the ids and types. The pause menu's rows' labels and values are here too (`PAUSE_ROW_TEXT`, `PAUSE_VALUE_TEXT`); only the rows local runs show (Scene, Reload page, the performance report) keep their words in src/ui/pauseMenu.ts.
import EN from './text/en.gen.ts'
import type { DeviceMode, MenuTab, PanelMode } from '../sim/pauseMenu.ts'

/** The Game tab's Version row (Q371): its label, this copy's name, and the value while it waits for the second press ({other} = the copy it switches to). */
export const CHANNEL_TEXT: Record<'label' | 'stable' | 'next' | 'dev' | 'confirm' | 'confirmCompact', string> = EN.menu.channel

/** Q759: the Game tab's Reset settings row (put every setting back to the game's defaults; the saved game is not touched): its label, the short label, and the value while it waits for the second press. */
export const RESET_SETTINGS_TEXT: Record<'label' | 'labelCompact' | 'confirm' | 'confirmCompact', string> = EN.menu.resetSettings

export const MENU_TAB_NAMES: Record<MenuTab, string> = EN.menu.menuTabNames

/** The Controls tab's "Controls shown" row values (Auto alternates every few seconds) and the big label over the controls panel (Pavel, 2026-11-16). */
export const PANEL_MODE_NAMES: Record<PanelMode, string> = EN.menu.panelModeNames
/** The Controls tab's "Controller shown" row values. */
export const DEVICE_MODE_NAMES: Record<DeviceMode, string> = EN.menu.deviceModeNames
export const PANEL_LABEL: Record<'regular' | 'debugPad' | 'debugKeys', string> = EN.menu.panelLabel

/** Q372: the loading screen's title and the line under the bar for each startup step (ids in src/sim/loadProgress.ts LOAD_STEPS). */
export const LOADING_TEXT: { title: string; steps: Record<'images' | 'ship' | 'models' | 'world' | 'logos' | 'terrain' | 'settle', string> } = EN.menu.loading

/** Q373: the main menu (title screen; src/sim/titleMenu.ts rows, src/ui/title.ts drawing). Placeholders until Pavel rewrites them (Q304). */
export const TITLE_TEXT: {
  title: string
  rows: Record<'resume' | 'ride' | 'new' | 'freeRoam' | 'race' | 'fullscreen' | 'utopia' | 'musicListen', string>
  fullscreenRefused: string; confirmNew: string; comingSoon: string; rideRow: string; resumeRow: string; lastLocation: string; rideFailed: string
} = EN.menu.title

/** Q655 (Pavel 2026-11-23: "please add fast travel to villages with docks from within the map, from the pause screen, and from the logbook"): the words of fast travel (src/sim/fastTravel.ts). Placeholders until Pavel rewrites them (Q304).
 *  `row` / `rowCompact` = the pause menu's Game-tab row (a value row: the village's name between arrows); `mapHint` = the map's readout while the cursor is on a village with a dock ({village}); `here` / `noDock` / `fight` / `scene` = the Logbook's Villages tab
 *  notes on a greyed row (the village you are docked at; a found village with no dock built; a fight is on or waiting; something else is going on); `hold` = the note on a village you can travel to; `status` = the tab's line while there is one; `empty` = nothing found yet. */
export const TRAVEL_TEXT: Record<'row' | 'rowCompact' | 'mapHint' | 'hold' | 'mark' | 'status' | 'here' | 'noDock' | 'fight' | 'scene' | 'empty', string> = EN.menu.travel

/** Q680 (Pavel 2026-11-24): on touch a held button / row says so (the finger covers it): after a held row's label, under the Interact button's word. Placeholder (Q304). */
export const HOLD_MARK: string = EN.menu.holdMark

/** The pause menu's row labels (a row not listed here has its words in another area: Travel to, Instrument, the About links, Version, Reset settings; the rows only local runs show stay in code). `PAUSE_ROW_COMPACT_TEXT`: the short labels of a very small phone screen. */
type PauseRowId = 'resume' | 'worldMap' | 'exit' | 'allSound' | 'musicOn' | 'sound' | 'music' | 'musicEngine' | 'musicAll' | 'strength' | 'invert' | 'lanterns' | 'minimap' | 'minimapNorth' | 'compass' | 'ao' | 'quality' | 'controlsView' | 'controllerView' | 'tilt' | 'fullscreen'
export const PAUSE_ROW_TEXT: Record<PauseRowId, string> = EN.menu.pauseRow
export const PAUSE_ROW_COMPACT_TEXT: Record<PauseRowId, string> = EN.menu.pauseRowCompact

/** The pause menu's value words (On / Off / Auto, the music engine's Live / Recorded, the Minimap's ranges, the hint after a volume while the browser has not started the sound yet, the Auto quality line) and the Quality row's words. */
export const PAUSE_VALUE_TEXT: Record<'on' | 'off' | 'auto' | 'live' | 'recorded' | 'near' | 'nearCompact' | 'mid' | 'midCompact' | 'far' | 'farCompact' | 'tapToStart' | 'tapToStartCompact' | 'qualityAuto' | 'qualityChanged', string> = EN.menu.pauseValue
export const QUALITY_TEXT: { mode: Record<'high' | 'medium' | 'low', string>; band: Record<'high' | 'medium' | 'low', string>; bandCompact: Record<'high' | 'medium' | 'low', string> } = { mode: EN.menu.qualityMode, band: EN.menu.qualityBand, bandCompact: EN.menu.qualityBandCompact }
