// What the ship feels like through the pad, as continuous rumble levels (PLAN 4 haptics): a sand hiss that grows with speed
// (speed only since Q188), a rumble when the hull slides sideways, and a scraping drag when braking at speed.
// Pure: ship state in, motor levels out (strong = low-frequency motor, weak = high-frequency).
import { right, speedOf, type ShipState } from '../sim/shipPhysics.ts'
import { gradientAt } from '../sim/shipPhysics.ts'
import { TUNING } from '../sim/tuning.ts'

export interface Level { strong: number; weak: number }
export interface ShipFeel { sand: Level; slide: Level; brake: Level; boost: Level }

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** Speed, sideways speed and ground roughness (0 flat .. 1 on a steep face): what the rumble and the sound (src/audio/mix.ts) both read. */
export function shipMotion(s: ShipState, seed: number): { speed: number; slip: number; rough: number } {
  const speed = speedOf(s)
  const [rx, rz] = right(s.heading)
  const slip = Math.abs(s.vx * rx + s.vz * rz)
  const [gx, gz] = gradientAt(seed, s.x, s.z)
  const rough = Math.min(1, Math.hypot(gx, gz) / 0.3)
  return { speed, slip, rough }
}

export function shipFeel(s: ShipState, brake: number, seed: number, boost = 0): ShipFeel {
  const H = TUNING.haptics
  const { speed, slip } = shipMotion(s, seed)
  return {
    // A hiss on the high-frequency motor: nothing at rest, growing with speed only (Q188, Pavel 2026-11-30: "a bit much at times, and it's not
    // exactly clear why it happens": the slope under the hull no longer doubles it; the sound's hiss still roughens on slopes, src/audio/mix.ts).
    sand: { strong: 0, weak: clamp01((speed / 16) * H.sand) },
    // A low rumble once the hull is sliding sideways (drift), growing with the slide.
    slide: { strong: clamp01(((slip - H.slideStart) / 5) * H.slide), weak: clamp01(((slip - H.slideStart) / 8) * H.slide * 0.5) },
    // Braking scrapes: both motors, in proportion to how hard and how fast.
    brake: { strong: clamp01(brake * Math.min(1, speed / 6) * H.brake * 0.7), weak: clamp01(brake * Math.min(1, speed / 6) * H.brake) },
    // Boost held (2 = ludicrous speed): an engine roar on both motors, ramping up with speed; the brake cuts the engine, so it cuts the roar.
    boost: boost > 0 && !TUNING.ship.windEnabled
      ? { strong: clamp01(H.boost * (0.4 + 0.6 * Math.min(1, speed / 20)) * (1 - brake)), weak: clamp01(H.boost * 0.8 * (1 - brake)) }
      : { strong: 0, weak: 0 },
  }
}

export interface HitPulse { strong: number; weak: number; ms: number }

/** Hit rumble (ship runs into something): a pulse in proportion to the impact speed, or null when the hit is only a scrape, comes
 *  within 0.25 s of the last one, or the player has rumble switched off. `state.lastT` is the scene time of the last pulse. */
export function hitPulse(impact: number, now: number, state: { lastT: number }, muted: boolean): HitPulse | null {
  const C = TUNING.collision
  if (muted || impact < C.rumbleMin || now - state.lastT <= 0.25) return null
  state.lastT = now
  const k = Math.min(1, impact / C.fullImpact)
  return { strong: 0.3 + 0.7 * k, weak: 0.4 + 0.4 * k, ms: 100 + 120 * k }
}

/** A palm torn down (Q222): a short crunch, mostly on the high-frequency motor, with its own cooldown (`state.lastT`) apart from hitPulse so a hit and a felled palm can both be felt. Null while rumble is muted. */
export function crunchPulse(now: number, state: { lastT: number }, muted: boolean): HitPulse | null {
  if (muted || now - state.lastT <= 0.15) return null
  state.lastT = now
  return { strong: 0.2, weak: 0.7, ms: 70 }
}
