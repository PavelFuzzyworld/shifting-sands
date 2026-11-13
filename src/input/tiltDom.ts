// The DOM side of tilt steering and the page's fullscreen / orientation (Q251 stage 2). No logic worth testing here: src/input/tilt.ts has it.
import { tiltCalibrate, tiltFeed, type Tilt } from './tilt.ts'

export type TiltStatus = 'ok' | 'denied' | 'unsupported'

/** Starts listening to deviceorientation (once) and feeds `tilt`; iOS asks for permission first (must run inside a tap: Firefox Android needs none). */
export function installTilt(tilt: Tilt, minPlane: () => number): { enable: () => Promise<TiltStatus>; got: () => boolean } {
  let listening = false, got = false
  const screenAngle = (): number => screen.orientation?.angle ?? (window.orientation as number | undefined) ?? 0
  const onEvent = (e: DeviceOrientationEvent): void => { got = got || e.beta !== null; tiltFeed(tilt, e.beta, e.gamma, screenAngle(), minPlane()) }
  async function enable(): Promise<TiltStatus> {
    if (typeof DeviceOrientationEvent === 'undefined') return 'unsupported'
    const req = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission
    if (typeof req === 'function') {
      try { if ((await req.call(DeviceOrientationEvent)) !== 'granted') return 'denied' } catch { return 'denied' }
    }
    if (!listening) { listening = true; window.addEventListener('deviceorientation', onEvent) }
    tiltCalibrate(tilt) // neutral = the pose now (or the first sample)
    return 'ok'
  }
  return { enable, got: () => got }
}

/** Fullscreen and a landscape lock, each tried and any failure ignored (Firefox Android allows both from a tap; iOS Safari neither). */
export function goFullscreen(): void {
  try { void document.documentElement.requestFullscreen?.()?.then(() => screen.orientation?.lock?.('landscape').catch(() => {}), () => {}) } catch { /* not allowed */ }
}
export const isFullscreen = (): boolean => !!document.fullscreenElement
export function toggleFullscreen(): void {
  try { if (isFullscreen()) void document.exitFullscreen?.() ; else goFullscreen() } catch { /* ignore */ }
}
