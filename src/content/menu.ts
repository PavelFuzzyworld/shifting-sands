// PLACEHOLDER (Q304): Pavel rewrites all text before launch. The pause menu's tab names (Q362; src/ui/pauseMenu.ts). Keep the ids; change the words freely.
// The rows' own labels are in src/ui/pauseMenu.ts for now.
import type { DeviceMode, MenuTab, PanelMode } from '../sim/pauseMenu.ts'

/** The Game tab's Version row (Q371): its label, this copy's name, and the value while it waits for the second press ({other} = the copy it switches to). */
export const CHANNEL_TEXT = { label: 'Version', stable: 'Stable', next: 'Upcoming', dev: 'Dev build', confirm: 'Press again: {other}', confirmCompact: 'Again: {other}' } as const

/** Q759: the Game tab's Reset settings row (put every setting back to the game's defaults; the saved game is not touched): its label, the short label, and the value while it waits for the second press. */
export const RESET_SETTINGS_TEXT = { label: 'Reset settings', labelCompact: 'Reset settings', confirm: 'Press again', confirmCompact: 'Again' } as const

export const MENU_TAB_NAMES: Record<MenuTab, string> = { game: 'Game', sound: 'Sound', music: 'Music', controls: 'Controls', display: 'Display', about: 'About' }

/** The Controls tab's "Controls shown" row values (Auto alternates every few seconds) and the big label over the controls panel (Pavel, 2026-11-16). */
export const PANEL_MODE_NAMES: Record<PanelMode, string> = { auto: 'Auto', regular: 'Regular', debug: 'Debug' }
/** The Controls tab's "Controller shown" row values. */
export const DEVICE_MODE_NAMES: Record<DeviceMode, string> = { connected: 'Connected', playstation: 'PlayStation', xbox: 'Xbox', nintendo: 'Nintendo', keyboard: 'Keyboard' }
export const PANEL_LABEL = { regular: 'Regular controls', debugPad: 'Debug controls (hold {button} in play)', debugKeys: 'Debug controls (hold ` in play)' } as const

/** Q372: the loading screen's title and the line under the bar for each startup step (ids in src/sim/loadProgress.ts LOAD_STEPS). */
export const LOADING_TEXT = {
  title: 'Shifting Sands',
  steps: { images: 'Unpacking the sails', ship: 'Rigging your ship', models: 'Carving the boats and houses', world: 'Building the villages', logos: 'Painting the sails', terrain: 'Shaping the dunes', settle: 'Waking the desert' },
} as const

/** Q373: the main menu (title screen; src/sim/titleMenu.ts rows, src/ui/title.ts drawing). Placeholders until Pavel rewrites them (Q304). */
export const TITLE_TEXT = {
  title: 'Shifting Sands',
  rows: { resume: 'Resume from', ride: 'Ride a train', new: 'New game', freeRoam: 'Free roam', race: 'Race', fullscreen: 'Fullscreen', utopia: 'Free sail - Utopia', musicListen: 'Music listening page' },
  /** The New game row while its confirm is pending (a returning player's saved world is erased). */
  /** The browser refused fullscreen (a controller button is not a request it trusts). */
  fullscreenRefused: 'The browser did not allow fullscreen: click the row or press Enter',
  confirmNew: 'Press again: start over (your saved world is erased)',
  /** Shown as a toast by the modes that are not built yet (story finished: Free roam, Race). */
  comingSoon: 'Coming soon',
  /** Q640 (Pavel 2026-11-23): the Ride a train row once a train was seen: the label, a colon, the chosen train's name (src/content/trains.ts trainName; Left / Right choose among the trains seen). */
  rideRow: '{label}: {name}',
  /** Q651 (Pavel 2026-11-23): the Resume row: the label, a space, the place (`lastLocation`, or a village's name: Left / Right choose among the villages the player has been to that have a dock; resuming there starts docked). */
  resumeRow: '{label} {name}',
  lastLocation: 'last location',
  /** Shown as a toast when the chosen train cannot take the boat (it is sinking): the run carries on where it was. */
  rideFailed: 'The train cannot take you aboard now',
} as const

/** Q655 (Pavel 2026-11-23: "please add fast travel to villages with docks from within the map, from the pause screen, and from the logbook"): the words of fast travel (src/sim/fastTravel.ts). Placeholders until Pavel rewrites them (Q304).
 *  `row` / `rowCompact` = the pause menu's Game-tab row (a value row: the village's name between arrows); `mapHint` = the map's readout while the cursor is on a village with a dock ({village}); `here` / `noDock` / `fight` / `scene` = the Logbook's Villages tab
 *  notes on a greyed row (the village you are docked at; a found village with no dock built; a fight is on or waiting; something else is going on); `hold` = the note on a village you can travel to; `status` = the tab's line while there is one; `empty` = nothing found yet. */
export const TRAVEL_TEXT = { row: 'Travel to', rowCompact: 'Travel', mapHint: 'Hold: travel to {village}', hold: 'hold to travel', mark: 'waypoint', status: 'Hold a village to travel there, free', here: 'you are here', noDock: 'no dock yet', fight: 'not during a fight', scene: 'not right now', empty: 'No villages found yet' } as const

/** Q680 (Pavel 2026-11-24): on touch a held button / row says so (the finger covers it): after a held row's label, under the Interact button's word. Placeholder (Q304). */
export const HOLD_MARK = '(hold)'
