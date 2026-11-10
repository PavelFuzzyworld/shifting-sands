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

/** A continuous rumble is sent as short effects, re-sent this often while it lasts, so if the game stops updating it dies by itself. */
export const CONT_MS = 140
export const CONT_INTERVAL_MS = 100
/** A change this big in a continuous level is sent at once rather than waiting for the interval. */
export const CONT_STEP = 0.12

export interface Haptics {
  /**
   * A named continuous channel (sand hiss, sliding, braking...): its levels hold until set again. The strongest level per
   * motor across channels is played whenever no transient `pulse` is running (pulses win: a gear thunk is not drowned out).
   */
  setContinuous(name: string, strong: number, weak: number): void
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
  /** True while the player has switched sailing rumble off (continuous channels play nothing; test pulses still work). */
  muted: boolean
}

export function createHaptics(env: HapticsEnv): Haptics {
  let busyUntil = 0
  /** When the last transient pulse ends (continuous channels wait for it). */
  let pulseUntil = 0
  let lastPulse = -Infinity
  let lastStrength = 0
  let lastStop = -Infinity
  let watchdogStops = 0
  const channels = new Map<string, { strong: number; weak: number }>()
  let lastCont = -Infinity
  let lastContStrong = 0
  let lastContWeak = 0

  const silence = (): void => {
    for (const a of env.actuators()) {
      void a.playEffect?.('dual-rumble', { duration: 1, strongMagnitude: 0, weakMagnitude: 0, startDelay: 0 })?.catch?.(() => {})
      void a.reset?.()?.catch?.(() => {})
    }
  }

  const h: Haptics = {
    scale: 1,
    muted: false,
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
      pulseUntil = busyUntil
      return true
    },
    setContinuous(name, strong, weak) {
      const level = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)
      channels.set(name, { strong: level(strong), weak: level(weak) })
    },
    stopAll() {
      silence()
      channels.clear()
      busyUntil = 0
      pulseUntil = 0
      lastStop = env.now()
    },
    update() {
      const now = env.now()
      // Continuous channels: only while no transient pulse is running, as short repeating effects.
      if (now >= pulseUntil && !h.muted) {
        let strong = 0, weak = 0
        for (const c of channels.values()) { strong = Math.max(strong, c.strong); weak = Math.max(weak, c.weak) }
        strong = Math.min(1, strong * h.scale)
        weak = Math.min(1, weak * h.scale)
        if ((strong > 0.01 || weak > 0.01) && (now - lastCont >= CONT_INTERVAL_MS || (now - lastCont >= MIN_GAP_MS && Math.abs(strong - lastContStrong) + Math.abs(weak - lastContWeak) >= CONT_STEP))) {
          for (const a of env.actuators())
            void a.playEffect?.('dual-rumble', { duration: CONT_MS, strongMagnitude: strong, weakMagnitude: weak, startDelay: 0 })?.catch?.(() => {})
          lastCont = now
          lastContStrong = strong
          lastContWeak = weak
          busyUntil = now + CONT_MS
          return
        }
      }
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
