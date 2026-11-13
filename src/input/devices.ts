// Which device is in use (touch / pad / keys) and how the touch controls merge with the others (Q251). PURE: main.ts feeds it raw facts, tests pin the rules.
//   - the touch widgets draw only while the last input was a touch (`touchShown`); pad or key use hides them and zeroes the sticky lever;
//   - a tap while they are hidden only brings them back (`touchDown` returns false: it is swallowed, so no invisible button fires);
//   - only keys the game uses count as "keys" (volume / media / modifier keys do not hide the widgets);
//   - a pad counts when a button goes down or a stick MOVES from where it first rested (a non-standard pad that rests at -1 never hides them);
//   - `?touch` pins touch mode (screenshots, desktop preview).
import { PHYSICAL } from './controlMode.ts'
import { releaseAll, type TouchOut, type TouchState } from './touch.ts'

export type DeviceKind = 'touch' | 'pad' | 'keys'
export interface DeviceState { last: DeviceKind; forced: boolean }
export const newDevices = (initial: DeviceKind, forced: boolean): DeviceState => ({ last: forced ? 'touch' : initial, forced })
export const touchShown = (d: DeviceState): boolean => d.last === 'touch'

/** A finger went down: true = use it, false = swallow it (the widgets were hidden; they show now). */
export function touchDown(d: DeviceState): boolean {
  const was = d.last === 'touch'
  d.last = 'touch'
  return was
}
/** Pad or keys were used: the widgets hide and the sticky lever goes back to 0 (unless touch mode is forced). */
export function useDevice(d: DeviceState, kind: 'pad' | 'keys', touch: TouchState): void {
  if (d.forced || d.last === kind) return
  if (d.last === 'touch') releaseAll(touch)
  d.last = kind
}

const GAME_KEYS = new Set<string>(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'Escape', 'Minus', 'Equal', 'KeyT',
  ...Object.values(PHYSICAL.held).flatMap((c) => c?.keys ?? []), ...Object.values(PHYSICAL.pressed).flatMap((c) => c?.keys ?? [])])
/** Is this KeyboardEvent.code one the game uses? (AudioVolumeUp, MediaPlayPause, Shift, Control, Meta... are not.) */
export const isGameKey = (code: string): boolean => GAME_KEYS.has(code)

export interface PadWatch { id: string; axes: number[]; buttons: boolean[] }
export const newPadWatch = (): PadWatch => ({ id: '', axes: [], buttons: [] })
/** One poll: true when a button went down since it was last up or a stick moved more than 0.4 from its first-seen rest value (the rest is learnt when the pad is first seen or changes). */
export function padActive(w: PadWatch, id: string | null, axes: readonly number[], buttons: readonly boolean[]): boolean {
  if (id === null) { w.id = ''; return false }
  if (w.id !== id) { w.id = id; w.axes = [...axes]; w.buttons = [...buttons]; return false } // first sight: whatever it rests at is the rest
  let active = false
  buttons.forEach((b, i) => { if (b && !w.buttons[i]) active = true; w.buttons[i] = b })
  axes.forEach((a, i) => { if (Math.abs(a - (w.axes[i] ?? a)) > 0.4) active = true })
  return active
}

/** The touch controls merged into what the pad and keys gave: the larger throttle and brake (like the keys), the stick x added and clamped to -1..1. */
export function mergeControls(base: { throttle: number; brake: number; steerX: number }, t: Pick<TouchOut, 'throttle' | 'brake' | 'steer'>): { throttle: number; brake: number; steerX: number } {
  return { throttle: Math.max(base.throttle, t.throttle), brake: Math.max(base.brake, t.brake), steerX: Math.max(-1, Math.min(1, base.steerX + t.steer)) }
}
