// What the ship feels like through the pad, as continuous rumble levels (PLAN 4 haptics): a sand hiss that grows with speed
// and roughens on steep ground, a rumble when the hull slides sideways, and a scraping drag when braking at speed.
// Pure: ship state in, motor levels out (strong = low-frequency motor, weak = high-frequency).
import { right, speedOf, type ShipState } from '../sim/shipPhysics.ts'
import { gradientAt } from '../sim/shipPhysics.ts'
import { TUNING } from '../sim/tuning.ts'

export interface Level { strong: number; weak: number }
export interface ShipFeel { sand: Level; slide: Level; brake: Level }

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

export function shipFeel(s: ShipState, brake: number, seed: number): ShipFeel {
  const H = TUNING.haptics
  const speed = speedOf(s)
  const [rx, rz] = right(s.heading)
  const slip = Math.abs(s.vx * rx + s.vz * rz)
  const [gx, gz] = gradientAt(seed, s.x, s.z)
  const rough = Math.min(1, Math.hypot(gx, gz) / 0.3) // 0 flat .. 1 on a steep face
  return {
    // A hiss on the high-frequency motor: nothing at rest, growing with speed, rougher on slopes.
    sand: { strong: 0, weak: clamp01((speed / 16) * H.sand * (0.6 + 0.6 * rough)) },
    // A low rumble once the hull is sliding sideways (drift), growing with the slide.
    slide: { strong: clamp01(((slip - H.slideStart) / 5) * H.slide), weak: clamp01(((slip - H.slideStart) / 8) * H.slide * 0.5) },
    // Braking scrapes: both motors, in proportion to how hard and how fast.
    brake: { strong: clamp01(brake * Math.min(1, speed / 6) * H.brake * 0.7), weak: clamp01(brake * Math.min(1, speed / 6) * H.brake) },
  }
}
