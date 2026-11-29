// The small messages that pop up at the bottom of the screen and belong to no other area (Q779; src/main.ts): a rescue that went wrong, the tilt steering, a new game, the music,
// minimap and lantern keys, the first-sound hint, the portrait warning, the waypoint and the arrival at a village.
// THE WORDS ARE IN src/content/text/en/toasts.yaml (Q776); this file holds the ids and the fill helper. The toasts of local runs only (debug keys, the performance report, test scenes) stay in main.ts.
import EN from './text/en.gen.ts'

export type ToastId = 'tooFastBehind' | 'tooFastAboard' | 'tiltDenied' | 'tiltNoSensor' | 'tiltNoMotion' | 'resetDone' | 'resetFailed' | 'musicNow' | 'musicAllOff' | 'musicWaiting' | 'musicIsOff' | 'musicOff' | 'musicOn'
  | 'minimapNorth' | 'minimapHeading' | 'minimapRange' | 'lanterns' | 'portrait' | 'mapLater' | 'soundStart' | 'waypointReached' | 'waypointRemoved' | 'waypointMoved' | 'waypointSet' | 'waypointCleared' | 'arrived'
export const TOAST_TEXT: Record<ToastId, string> = EN.toasts.toast
export const MINIMAP_MODE_TEXT: Record<'near' | 'mid' | 'far' | 'off', string> = EN.toasts.minimapMode
export const LANTERN_MODE_TEXT: Record<'auto' | 'on' | 'off', string> = EN.toasts.lanternMode

/** The text of `id` with {title}, {composer}, {mode} and {village} filled. */
export const toastText = (id: ToastId, v: { title?: string; composer?: string; mode?: string; village?: string } = {}): string =>
  TOAST_TEXT[id].replaceAll('{title}', v.title ?? '').replaceAll('{composer}', v.composer ?? '').replaceAll('{mode}', v.mode ?? '').replaceAll('{village}', v.village ?? '')

