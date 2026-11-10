// Rumble with a safety net. A DualSense in Chrome/macOS sometimes keeps vibrating after an effect should have ended
// (a lost "end" when effects overlap or the page loses focus). A page cannot read the motor state, but it knows what it
// asked for, so: every effect is tracked, and whenever nothing should be rumbling (past the last effect's end, plus a
// margin) a silent effect and a reset are sent every WATCHDOG_MS, so a stuck motor is silenced within about two seconds.
// Pure logic over an injected actuator list and clock, so it is unit tested (test/haptics.test.ts).

export interface Actuator {
  playEffect?: (type: string, params: Record<string, number>) => Promise<unknown> | undefined
  reset?: () => Promise<unknown> | undefined
}

export interface HapticsEnv {
  /** The rumble hardware of every connected pad. */
  actuators: () => Actuator[]
  /** Milliseconds, monotonic. */
  now: () => number
}

/** How long after the expected end of our last effect before the watchdog starts sending stops, and how often after that. */
export const END_MARGIN_MS = 150
export const WATCHDOG_MS = 2000
/** Effects closer together than this are dropped unless stronger (a flurry of calls is what confuses the driver). */
export const MIN_GAP_MS = 60
/** A browser rumble can last at most 5 s. */
export const MAX_MS = 5000

export interface Haptics {
  /** One rumble effect on every pad (strong = low-frequency motor, weak = high-frequency), `ms` long. Returns false if dropped. */
  pulse(strong: number, weak: number, ms: number): boolean
  /** Silence every pad now. */
  stopAll(): void
  /** Call every frame (or at least a few times a second). */
  update(): void
  /** True while an effect we started should still be running. */
  active(): boolean
  /** How many stops the watchdog has sent (shown in the debug text). */
  readonly watchdogStops: number
  /** Master strength 0..1 (the rumble setting); 0 = off. */
  scale: number
}

export function createHaptics(env: HapticsEnv): Haptics {
  let busyUntil = 0
  let lastPulse = -Infinity
  let lastStrength = 0
  let lastStop = -Infinity
  let watchdogStops = 0

  const silence = (): void => {
    for (const a of env.actuators()) {
      void a.playEffect?.('dual-rumble', { duration: 1, strongMagnitude: 0, weakMagnitude: 0, startDelay: 0 })?.catch?.(() => {})
      void a.reset?.()?.catch?.(() => {})
    }
  }

  const h: Haptics = {
    scale: 1,
    get watchdogStops() { return watchdogStops },
    pulse(strong, weak, ms) {
      const now = env.now()
      const s = Math.max(0, Math.min(1, strong * h.scale)), w = Math.max(0, Math.min(1, weak * h.scale))
      if (s === 0 && w === 0) return false
      const strength = Math.max(s, w)
      if (now - lastPulse < MIN_GAP_MS && strength <= lastStrength) return false
      const duration = Math.max(1, Math.min(MAX_MS, ms))
      for (const a of env.actuators())
        void a.playEffect?.('dual-rumble', { duration, strongMagnitude: s, weakMagnitude: w, startDelay: 0 })?.catch?.(() => {})
      lastPulse = now
      lastStrength = strength
      busyUntil = now + duration // a new effect replaces the running one, so this is the new end
      return true
    },
    stopAll() {
      silence()
      busyUntil = 0
      lastStop = env.now()
    },
    update() {
      const now = env.now()
      if (now < busyUntil + END_MARGIN_MS) return
      if (now - lastStop < WATCHDOG_MS) return
      silence()
      lastStop = now
      watchdogStops++
    },
    active: () => env.now() < busyUntil,
  }
  return h
}
