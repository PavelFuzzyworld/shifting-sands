// Q558 S2 (Pavel 2026-11-27): how a moving ship reacts to a sand storm that is coming. PURE (no engine, no world): `shelterChoice` is the rule, `StormView` is
// what the traffic and the skiffs are given of the storms (src/main.ts builds it from src/sim/storms.ts). The rule: carry on if the destination can be reached
// before the storm does (with a margin), else turn back if the origin can, else hunker (stop where it is) until the storm has passed.
import { TUNING } from './tuning.ts'

/** What the traffic and the skiffs see of the storms: the strength 0..1 at a point, and the seconds until a storm reaches it (0: inside now; Infinity: none within `horizon` s; storms.ts `stormArrival`). */
export interface StormView {
  strengthAt(x: number, z: number): number
  arrival(x: number, z: number, horizon: number): number
}

export type Shelter = 'carry' | 'turn' | 'hunker'

/** Seconds until a storm is at (x, z): 0 when it is inside one now (strength above 0.05, the level `stormArrival` counts), else the arrival within `horizon` s, or Infinity. */
export const stormEta = (S: StormView, x: number, z: number, horizon: number = TUNING.traffic.stormHorizon): number =>
  S.strengthAt(x, z) > 0.05 ? 0 : S.arrival(x, z, horizon)

/**
 * What a ship does about a storm that reaches it in `arrival` s (0: it is inside), `toDest` m from its destination and `toOrigin` m from the village it left, cruising at `speed` m/s:
 * 'carry' when the destination is within `stormPort` m (it is going in anyway) or it gets there in `toDest / speed x stormMargin` s, which is before the storm; else 'turn' (sail back) when inside a storm within `stormPort` m of the origin, or when
 * the origin is reached that way before the storm; else 'hunker'. No storm in reach (Infinity): carry on. Decided once per storm approach by the caller (src/sim/traffic.ts).
 */
export function shelterChoice(toDest: number, toOrigin: number, speed: number, arrival: number): Shelter {
  const T = TUNING.traffic
  if (arrival === Infinity || toDest <= T.stormPort) return 'carry'
  if (!(speed > 0)) return 'hunker'
  if (arrival === 0 && toOrigin <= T.stormPort) return 'turn' // (inside a storm right outside the harbour it left: back in, not standing in the harbour lane)
  if ((toDest / speed) * T.stormMargin <= arrival) return 'carry'
  if ((toOrigin / speed) * T.stormMargin <= arrival) return 'turn'
  return 'hunker'
}
