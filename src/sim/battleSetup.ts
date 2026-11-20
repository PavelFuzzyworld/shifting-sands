// The Standoff's staging (Q376): where the two ships lie while it lasts (parallel, the pirate to starboard, TUNING.battle.gap apart: standoffPoses) and where on a ship each part of it is (partAnchors: the points the
// Sighting's labels and the cannon balls aim at). Pure: world metres, ship-local metres from the hull table; the view is src/render/battleView.ts. The caller checks the stage is clear of islands and docks (slice 2).
import { HULLS, playerGuns, type HullKind } from './hulls.ts'
import { right } from './axes.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { shipPoint, type ShipPose } from './shipLanterns.ts'
import { TUNING } from './tuning.ts'
import { tierOf, vesselClass, type Vessel } from './vessel.ts'
import type { Part } from './battle.ts'

export interface Vec3 { x: number; y: number; z: number }
export interface FlatPose { x: number; z: number; heading: number }
/** Which side of a ship faces the enemy: +1 = starboard, -1 = port. */
export type Facing = 1 | -1

/** The ship models: the player's ships (ship-small / -medium / -large by tier: `vessel`) have no hull-table entry; `who` is 'player' or a pirate hull kind. */
const modelOf = (who: HullKind | 'player', vessel: Vessel): string => (who === 'player' ? tierOf(vessel === 'dinghy' ? 'ship' : vessel).model : HULLS[who].model)
const scaleOf = (who: HullKind | 'player'): number => (who === 'player' ? 1 : HULLS[who].scale)

/** The poses of the two ships: the player stays where it is, the pirate lies parallel (same heading) `gap` m to the player's starboard, level with it. `mid` is the point halfway between them (the Sighting camera looks at it). */
export function standoffPoses(player: FlatPose, gap: number = TUNING.battle.gap): { player: FlatPose; enemy: FlatPose; mid: { x: number; z: number } } {
  const [rx, rz] = right(player.heading)
  const enemy = { x: player.x + rx * gap, z: player.z + rz * gap, heading: player.heading }
  return { player: { ...player }, enemy, mid: { x: (player.x + enemy.x) / 2, z: (player.z + enemy.z) / 2 } }
}

/** The muzzles (world) of the guns of `who` (the player's by `vessel`) on the side facing the enemy, in the hull table's order. */
export function gunAnchors(pose: ShipPose, who: HullKind | 'player', facing: Facing, vessel: Vessel = 'ship'): Vec3[] {
  const guns = who === 'player' ? playerGuns(vessel) : HULLS[who].guns ?? []
  return guns.filter((g) => Math.sign(g.side) === facing).map((g) => shipPoint(pose, g.bow, g.side, g.up))
}

/** The point of each part of a ship (world): the hull's waterline amidships on the facing side, the middle of the sails, the gun row's middle, the crew's middle. Sail heights are the node's origin + 1.5 m (the canvas hangs above it). */
export function partAnchors(pose: ShipPose, who: HullKind | 'player', facing: Facing, vessel: Vessel = 'ship'): Record<Part, Vec3> {
  const k = scaleOf(who), model = modelOf(who, vessel)
  const sails = MODEL_FOOTPRINTS[model]?.nodes.filter((n) => n.name.startsWith('sail') && n.t) ?? []
  const sail = sails.length ? { bow: sails.reduce((a, n) => a + n.t![2]!, 0) / sails.length, up: sails.reduce((a, n) => a + n.t![1]!, 0) / sails.length + 1.5 } : { bow: 0, up: 4.5 }
  const guns = who === 'player' ? playerGuns(vessel) : HULLS[who].guns ?? []
  const row = guns.filter((g) => Math.sign(g.side) === facing), crew = who === 'player' ? vesselClass(vessel).crew : HULLS[who].crew
  const mean = (xs: number[], d: number): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : d)
  return {
    hull: shipPoint(pose, 0, facing * 2 * k, 1.2 * k),
    sails: shipPoint(pose, sail.bow * k, 0, sail.up * k),
    gun: shipPoint(pose, mean(row.map((g) => g.bow), 0) * k, facing * 1.7 * k, mean(row.map((g) => g.up), 2.3) * k),
    crew: shipPoint(pose, mean(crew.map((c) => c.bow), -3) * k, mean(crew.map((c) => c.side), 0) * k, mean(crew.map((c) => c.up), 3.5) * k + 0.6),
  }
}
