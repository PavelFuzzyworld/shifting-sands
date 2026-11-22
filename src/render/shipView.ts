// Moves the ship model's sails and flags to suit the wind: the sails are braced round about their masts, and flutter
// when the ship is in irons; the flags stream downwind. Kenney's ship-medium has these as separate nodes (sail-a,
// sail-b, flag-a/b/c), each baked into model space, so each part is turned about its own mast with a child transform.
import type { EngineObject3D, GLTFObject } from 'littlejsengine'
import { vec3 } from 'littlejsengine'
import { MODEL_FOOTPRINTS } from '../sim/modelFootprints.ts'
import { TUNING } from '../sim/tuning.ts'
import { flagAngle, sailBrace } from '../sim/sails.ts'
import { sailFoot } from './decals.ts'

/** Mast z (model space, bow = +Z) of each movable part of a ship model (ship-small / -medium / -large: Q497), from the node translations in the glb (src/sim/modelFootprints.ts). */
const pivotsOf = (model: string): Record<string, number> => Object.fromEntries((MODEL_FOOTPRINTS[model]?.nodes ?? []).filter((n) => n.t && (n.name.startsWith('sail') || n.name.startsWith('flag'))).map((n) => [n.name, n.t![2]!]))

export interface ShipRig {
  /** `ahead`/`side`: wind direction in the ship's frame (see sim/sails.ts); `dt` seconds; `time` seconds since start; `lowered` (Q586) = per sail (the model's sail parts in order), true when it is lost in a fight: it is lowered (squashed down onto its foot, toward the deck). */
  update(ahead: number, side: number, dt: number, time: number, lowered?: readonly boolean[]): void
}

export function makeShipRig(ship: GLTFObject, model = 'ship-medium'): ShipRig {
  const PIVOT_Z = pivotsOf(model)
  const parts = ship.model.parts.map((p, i) => ({ name: p.name, obj: ship.parts[i] as EngineObject3D, z: PIVOT_Z[p.name] }))
  const feet: Record<string, number | undefined> = Object.fromEntries((MODEL_FOOTPRINTS[model]?.nodes ?? []).filter((n) => n.t && n.name.startsWith('sail')).map((n) => [n.name, sailFoot(n.name, n.t![1]!)]))
  const sails = parts.filter((p) => p.name.startsWith('sail') && p.z !== undefined)
  const flags = parts.filter((p) => p.name.startsWith('flag') && p.z !== undefined)
  let brace = 0
  let flag = 0

  /** Turns a part about the vertical axis through (0, ., z) by `a` radians. */
  const turn = (obj: EngineObject3D, z: number, a: number, low = 0): void => {
    obj.rotation3D = vec3(0, a, 0)
    obj.pos3D = vec3(-Math.sin(a) * z, low, z * (1 - Math.cos(a)))
  }

  return {
    update(ahead, side, dt, time, lowered) {
      const inIrons = Math.acos(Math.max(-1, Math.min(1, -ahead))) < TUNING.ship.irons
      const k = 1 - Math.exp(-1.6 * dt)
      // The sails follow the wind slowly (yards are heavy); in irons they hang square and flap.
      brace += ((inIrons ? 0 : sailBrace(ahead, side)) - brace) * k
      const flutter = inIrons ? Math.sin(time * 11) * 0.12 + Math.sin(time * 7.3) * 0.07 : Math.sin(time * 2.1) * 0.015
      // In model space the starboard side is -X, so a brace toward starboard is a negative turn about +Y.
      const furl = TUNING.battle.look.furl
      sails.forEach((s, i) => { // (Q586: a lost sail is lowered: squashed to `furl` of its height down onto its foot, toward the deck)
        const foot = feet[s.name], low = !!lowered?.[i] && foot !== undefined
        s.obj.scale3D = vec3(1, low ? furl : 1, 1)
        turn(s.obj, s.z!, -brace + flutter, low ? foot! * (1 - furl) : 0)
      })
      const fa = flagAngle(ahead, side)
      flag += Math.atan2(Math.sin(fa - flag), Math.cos(fa - flag)) * (1 - Math.exp(-4 * dt)) // shortest way round
      const wave = Math.sin(time * 9) * 0.1
      for (const f of flags) turn(f.obj, f.z!, flag + wave)
    },
  }
}
