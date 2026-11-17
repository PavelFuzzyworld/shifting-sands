// PLACEHOLDER (Q304): Pavel rewrites all text before launch. The pause menu's tab names (Q362; src/ui/pauseMenu.ts). Keep the ids; change the words freely.
// The rows' own labels are in src/ui/pauseMenu.ts for now.
import type { DeviceMode, MenuTab, PanelMode } from '../sim/pauseMenu.ts'

/** The Game tab's Version row (Q371): its label, this copy's name, and the value while it waits for the second press ({other} = the copy it switches to). */
export const CHANNEL_TEXT = { label: 'Version', stable: 'Stable', next: 'Upcoming', dev: 'Dev build', confirm: 'Press again: {other}', confirmCompact: 'Again: {other}' } as const

export const MENU_TAB_NAMES: Record<MenuTab, string> = { game: 'Game', sound: 'Sound', controls: 'Controls', display: 'Display', about: 'About' }

/** The Controls tab's "Controls shown" row values (Auto alternates every few seconds) and the big label over the controls panel (Pavel, 2026-11-16). */
export const PANEL_MODE_NAMES: Record<PanelMode, string> = { auto: 'Auto', regular: 'Regular', debug: 'Debug' }
/** The Controls tab's "Controller shown" row values. */
export const DEVICE_MODE_NAMES: Record<DeviceMode, string> = { connected: 'Connected', playstation: 'PlayStation', xbox: 'Xbox', nintendo: 'Nintendo', keyboard: 'Keyboard' }
export const PANEL_LABEL = { regular: 'Regular controls', debugPad: 'Debug controls (hold {button} in play)', debugKeys: 'Debug controls (hold ` in play)' } as const
