// Shouting at a village with no dock (Q343, Pavel 2026-11-16: "allow the player to 'shout' at a village with no dock, allowing the player to take on tasks to first repair the dock"). Pure: no engine, no DOM.
// Near a FOUND village that has no working dock, Interact offers SHOUT: the ship heaves to where it is and the village menu opens in its shout form (src/sim/visit.ts `screenChoices` with `shout`): take on the timber job,
// hand over timber (that builds the first dock: src/sim/dockProgress.ts), or sail on. The ship must be within `range` m of one of the village's dock sites and slow (TUNING.dock.offerSpeed).
import { TUNING } from './tuning.ts'
import type { DockFrame } from './autodock.ts'
import type { Village } from './village.ts'

/** How near (m) a dock site's quay the ship must be to shout. */
export const SHOUT_RANGE = 60

export interface ShoutOffer { vi: number; dist: number; state: 'ok' | 'tooFast' }

/** The found village without a working dock whose nearest dock site is nearest the ship, within SHOUT_RANGE; 'tooFast' above the dock offer's speed. */
export function shoutOffer(villages: readonly { vi: number; found: boolean; village: Pick<Village, 'docks' | 'sites'> }[], ship: { x: number; z: number; vx: number; vz: number }): ShoutOffer | undefined {
  let best: ShoutOffer | undefined
  for (const e of villages) {
    if (!e.found || e.village.docks.length > 0) continue
    for (const s of e.village.sites) {
      const dist = Math.hypot(ship.x - s.quay.x, ship.z - s.quay.z)
      if (dist > SHOUT_RANGE || (best && dist >= best.dist)) continue
      best = { vi: e.vi, dist, state: Math.hypot(ship.vx, ship.vz) > TUNING.dock.offerSpeed ? 'tooFast' : 'ok' }
    }
  }
  return best
}

/** The frame the ship heaves to in while it shouts: where it is, as it is (slot -1: no dock), `across` pointing from the village to the ship (the dock camera sits on that side, away from the walls). */
export function shoutFrame(vi: number, v: Pick<Village, 'cx' | 'cz'>, ship: { x: number; z: number; heading: number }): DockFrame {
  const ax = ship.x - v.cx, az = ship.z - v.cz, al = Math.hypot(ax, az) || 1
  return { vi, slot: -1, moor: { x: ship.x, z: ship.z, heading: ship.heading }, out: [-Math.sin(ship.heading), -Math.cos(ship.heading)], across: [ax / al, az / al] }
}
