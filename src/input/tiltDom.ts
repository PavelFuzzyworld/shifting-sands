// The DOM side of tilt steering and the page's fullscreen / orientation (Q251 stage 2). No logic worth testing here: src/input/tilt.ts has it.
import { tiltCalibrate, tiltFeed, type Tilt } from './tilt.ts'

export type TiltStatus = 'ok' | 'denied' | 'unsupported'

/** Starts listening to deviceorientation (once) and feeds `tilt`. iOS asks for permission first, and only inside a user gesture (`needsGesture`: ask from a tap handler, not at load); Firefox Android needs none. The permission is asked once: later calls get the same answer (and recentre). */
export function installTilt(tilt: Tilt, minPlane: () => number): { enable: () => Promise<TiltStatus>; got: () => boolean; needsGesture: () => boolean } {
  let listening = false, got = false
  let asked: Promise<TiltStatus> | undefined
  const screenAngle = (): number => screen.orientation?.angle ?? (window.orientation as number | undefined) ?? 0
  const onEvent = (e: DeviceOrientationEvent): void => { got = got || e.beta !== null; tiltFeed(tilt, e.beta, e.gamma, screenAngle(), minPlane()) }
  const permissionFn = (): (() => Promise<string>) | undefined => {
    const req = typeof DeviceOrientationEvent === 'undefined' ? undefined : (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission
    return typeof req === 'function' ? () => req.call(DeviceOrientationEvent) : undefined
  }
  async function request(): Promise<TiltStatus> {
    if (typeof DeviceOrientationEvent === 'undefined') return 'unsupported'
    const req = permissionFn()
    if (req) { try { if ((await req()) !== 'granted') return 'denied' } catch { return 'denied' } }
    if (!listening) { listening = true; window.addEventListener('deviceorientation', onEvent) }
    return 'ok'
  }
  async function enable(): Promise<TiltStatus> {
    asked ??= request() // the call that gets here first must be inside a tap on iOS
    const st = await asked
    if (st === 'ok') tiltCalibrate(tilt) // neutral = the pose now (or the first sample)
    return st
  }
  return { enable, got: () => got, needsGesture: () => permissionFn() !== undefined && asked === undefined }
}

/** Fullscreen and a landscape lock, each tried and any failure ignored (Firefox Android allows both from a tap; iOS Safari neither). */
export function goFullscreen(): void {
  try { void document.documentElement.requestFullscreen?.()?.then(() => screen.orientation?.lock?.('landscape').catch(() => {}), () => {}) } catch { /* not allowed */ }
}
export const isFullscreen = (): boolean => !!document.fullscreenElement
export function toggleFullscreen(): void {
  try { if (isFullscreen()) void document.exitFullscreen?.() ; else goFullscreen() } catch { /* ignore */ }
}
