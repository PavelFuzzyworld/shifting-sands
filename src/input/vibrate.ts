// Phone vibration for hits (Q251 stage 2; Firefox Android supports navigator.vibrate). PURE rule: a pulse of `ms` at strength `strong` (0..1) vibrates for min(ms, 80 x strong x strength) ms,
// nothing when rumble is off (muted) or the result is under 5 ms. main.ts calls navigator.vibrate with it, only while the touch widgets are the active device; stopRumble calls vibrate(0).
export function vibrationMs(strong: number, ms: number, muted: boolean, strength = 1): number {
  if (muted || !(strong > 0) || !(ms > 0)) return 0
  const v = Math.round(Math.min(ms, 80 * Math.min(1, strong) * Math.max(0, Math.min(1, strength))))
  return v >= 5 ? v : 0
}
