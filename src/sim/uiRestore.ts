// Which full screen was open when the page reloaded (Q313, Pavel 2026-11-15: "if the page reloads while paused, it should return to the paused menu. Same for map."). Pure encode / decode;
// src/mapStore.ts keeps the string in sessionStorage (per tab: it survives a reload, not a closed tab) and src/main.ts writes it when the screen changes and reads it once after the world is set up.
// Only the pause menu and the map come back (not the dock menu or the cinematics); a value that does not fit is ignored or clamped, never an error.
import { MENU_TABS } from './pauseMenu.ts'
import { TUNING } from './tuning.ts'

export const UI_KEY = 'shifting-sands:ui:v1'
export type UiScreen = 'pause' | 'map'
export interface UiState {
  screen: UiScreen
  /** The world seed the screen belongs to: another seed's record is ignored. */
  seed: number
  /** The pause menu's selected row (of its open tab). */
  sel: number
  /** The pause menu's open tab (Q362; an index into MENU_TABS; absent in older records = the first). */
  tab?: number
  /** The map: it was opened from the pause menu, so closing it returns there (PauseState.pausedBeforeMap). */
  pausedBefore: boolean
  /** The map's view centre (world m), zoom and cursor (world m); undefined = the map's usual opening view. */
  cx?: number
  cz?: number
  zoom?: number
  kx?: number
  kz?: number
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const r2 = (n: number): number => Math.round(n * 100) / 100

/** The string to store; `undefined` state (no screen open) encodes to null (= remove the entry). */
export function encodeUi(s: UiState | undefined): string | null {
  if (!s) return null
  const o: Record<string, unknown> = { v: 1, s: s.screen, d: s.seed, sel: Math.round(s.sel) }
  if (s.screen === 'pause') o.tab = Math.round(s.tab ?? 0) // (always written: a record WITHOUT tab is from before the tabs, its row index means nothing now)
  if (s.screen === 'map') {
    o.pb = s.pausedBefore
    for (const [k, v] of [['cx', s.cx], ['cz', s.cz], ['zoom', s.zoom], ['kx', s.kx], ['kz', s.kz]] as const) if (v !== undefined && Number.isFinite(v)) o[k] = r2(v)
  }
  return JSON.stringify(o)
}

/** The state to restore from a stored string, or undefined (nothing stored, garbage, an unknown version or screen, another seed). `rows` = the pause menu's row count now: the selection is clamped into it. Unknown fields are ignored. */
export function decodeUi(raw: string | null | undefined, seed: number, rows: number): UiState | undefined {
  if (!raw) return undefined
  let o: unknown
  try { o = JSON.parse(raw) } catch { return undefined }
  if (typeof o !== 'object' || o === null) return undefined
  const r = o as Record<string, unknown>
  if (r.v !== 1 || (r.s !== 'pause' && r.s !== 'map') || r.d !== seed) return undefined
  const hasTab = num(r.tab) !== undefined, sel = r.s === 'pause' && !hasTab ? 0 : Math.max(0, Math.min(Math.max(0, rows - 1), Math.round(num(r.sel) ?? 0))) // (an old pause record without a tab: Resume)
  const zoom = num(r.zoom)
  return {
    screen: r.s, seed, sel, ...(r.s === 'pause' ? { tab: Math.max(0, Math.min(MENU_TABS.length - 1, Math.round(num(r.tab) ?? 0))) } : {}),
    pausedBefore: r.pb === true,
    cx: num(r.cx), cz: num(r.cz),
    zoom: zoom === undefined ? undefined : Math.min(TUNING.map.zoomMax, Math.max(TUNING.map.zoomMin, zoom)),
    kx: num(r.kx), kz: num(r.kz),
  }
}

/** Whether a paused game counts as the user's pause (saved, restored as the pause menu): not when the page paused itself because the tab was hidden while playing (Pavel 2026-11-15, second report: a reload then came back in the pause menu). */
export const userPaused = (paused: boolean, autoPaused: boolean): boolean => paused && !autoPaused
