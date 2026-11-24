// Menu sounds (Q296 phase 6): Kenney's CC0 UI Pack clips (public/assets/sounds/ui-*.ogg). PURE mapping, tested in test/uiSounds.test.ts: which menu
// event is which clip, how often a clip may play (holding a direction must not machine-gun), and how loud (the Sound setting; muted = silent).
// src/audio/engine.ts decodes and plays the clips; src/main.ts calls `menuSound` / `uiSoundFor`.
import type { Settings } from '../settings.ts'
import type { MenuResult } from '../sim/pauseMenu.ts'

export type UiSound = 'move' | 'select' | 'back' | 'toggle'
export const UI_SOUNDS: readonly UiSound[] = ['move', 'select', 'back', 'toggle']
/** File names in public/assets/sounds/. */
export const UI_CLIP: Record<UiSound, string> = { move: 'ui-move.ogg', select: 'ui-select.ogg', back: 'ui-back.ogg', toggle: 'ui-toggle.ogg' }
/** Shortest time (s) between two plays of the same sound, and between any two sounds. A held D-pad repeats about every 0.15 s: moves are capped at about 12 a second. */
export const UI_GAP: Record<UiSound, number> = { move: 0.08, select: 0.12, back: 0.12, toggle: 0.1 }
export const UI_ANY_GAP = 0.04
/** Clip loudness before the Sound setting (the clips are already near full scale). */
export const UI_LEVEL = 0.55

export interface UiSoundState { last: Partial<Record<UiSound, number>>; lastAny: number }
export const newUiSoundState = (): UiSoundState => ({ last: {}, lastAny: -1 })

/** The clip to play for `kind` at time `now` (s), or null while it is inside its throttle gap; records the play. */
export function uiSoundFor(kind: UiSound, now: number, st: UiSoundState): string | null {
  if (now - (st.last[kind] ?? -1e9) < UI_GAP[kind] || now - st.lastAny < UI_ANY_GAP) return null
  st.last[kind] = now; st.lastAny = now
  return UI_CLIP[kind]
}

/** The menu clips' gain: 0 when Sound is Off or the tab is hidden, else follows the Sound volume like the world's sound (volume squared). Unlike the world's master it stays up while the game is paused (the pause menu is where it is heard). */
export function uiGain(s: { soundOn: boolean; soundVolume: number; allSound?: boolean }, hidden: boolean): number {
  if (s.allSound === false || !s.soundOn || hidden) return 0
  return UI_LEVEL * Math.max(0, Math.min(1, s.soundVolume / 100)) ** 2
}

/** What the pause menu frame sounded like: the sound for one `stepMenu` call, or null. `before` / `after` are the selection and the armed press-twice row (Q591 slice 6) and the settings round it. A tap on the backdrop or Circle / Options / P = back; a changed on / off value = toggle; a moved selection or a changed value = move (a tick); a chosen row = select. */
export function menuSound(
  before: { sel: number; armed?: string; tab?: number; panel?: string; aboutTop?: number; device?: string }, after: { sel: number; armed?: string; tab?: number; panel?: string; aboutTop?: number; device?: string },
  s0: Settings, r: MenuResult, i: { back: boolean; select: boolean; pick?: number },
): UiSound | null {
  if (i.back || i.pick === -1) return 'back'
  if (r.resume) return 'select'
  if (r.fullscreen) return 'toggle'
  let ticked = false
  for (const k of Object.keys(r.settings) as (keyof Settings)[]) {
    if (r.settings[k] === s0[k]) continue
    if (typeof r.settings[k] === 'boolean') return 'toggle'
    ticked = true
  }
  if ((after.tab ?? 0) !== (before.tab ?? 0)) return 'move' // a tab switch (Q362)
  if ((after.panel ?? 'auto') !== (before.panel ?? 'auto')) return 'move' // the Controls shown row
  if ((after.device ?? 'connected') !== (before.device ?? 'connected')) return 'move' // the Controller shown row
  if ((after.aboutTop ?? 0) !== (before.aboutTop ?? 0)) return 'move' // the About text scrolled (Q646)
  if (r.scene !== 0 || r.travelStep) return 'move' // (Q655: the Travel row's place stepped)
  if (r.travel) return null // (Q655: travelling from the pause menu: main.ts plays 'select' once it worked, 'back' when no berth was free)
  if (r.resetMap || r.report || r.source || r.channel || (after.armed !== undefined && after.armed !== before.armed)) return 'select'
  if (ticked || after.sel !== before.sel) return 'move'
  return null
}
