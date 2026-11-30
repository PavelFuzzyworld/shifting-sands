// What the world map's cursor points at (Pavel, 2026-11-18): instead of a position, the readout names the thing under the cursor. Pure. Marks first (the nearest
// within its reach: your ship, the waypoint, a found village, a lighthouse, a rock village, a forest post, a seen find, a stranded traveller, a ship in sight),
// then a dust storm in sight, then the ground itself (the rim, a forest, a rock village's ground, a rift, an island, else the biome with the most weight),
// and 'uncharted' where the map is not drawn yet. Words: src/content/mapDescribe.ts.
import { BIOMES, biomeWeightsAt } from './biomes.ts'
import { islandAt } from './islands.ts'
import { riftCarve } from './rifts.ts'
import { outcropWeight } from './outcrops.ts'
import { forestWeight } from './forests.ts'
import { rimRise } from './rim.ts'
import { TUNING } from './tuning.ts'
import type { DescribeId } from '../content/mapDescribe.ts'

export interface Spot { x: number; z: number }
export interface DescribeCtx {
  seed: number
  /** Is the map drawn (explored) at this point? */
  explored: (x: number, z: number) => boolean
  ship?: Spot
  waypoint?: Spot | null
  villages?: readonly (Spot & { name: string; known: boolean })[]
  lighthouses?: readonly Spot[]
  outcrops?: readonly Spot[]
  /** Q238: the explored houseboat villages (with their names). */
  marinas?: readonly (Spot & { name: string })[]
  forestPosts?: readonly Spot[]
  finds?: readonly Spot[]
  /** Q715: Edith's place, once marked. */
  statue?: Spot
  /** Q772 S1: the pirate base once seen (`down`: its ruin). */
  pirateBase?: Spot & { down: boolean }
  stranded?: readonly Spot[]
  traders?: readonly Spot[]
  pirates?: readonly Spot[]
  /** The storm strength 0..1 here, for storms in sight (0 = none). */
  storm?: (x: number, z: number) => number
  /** The map's metres per pixel now: a mark's reach grows when zoomed out, so the cursor need not sit on a single pixel. */
  mPerPx?: number
  dunesOnly?: boolean
}

const w4 = [0, 0, 0, 0]
/** The ground kind at (x, z) (the same layers the map colours: rim, forest, rock village ground, rift, island, biome). */
export function groundKind(seed: number, x: number, z: number, dunesOnly = false): DescribeId {
  if (rimRise(x, z) > TUNING.world.rimHeight * 0.3) return 'rim'
  if (dunesOnly) return 'dunes'
  if (forestWeight(seed, x, z) > 0.4) return 'forest'
  if (outcropWeight(seed, x, z) > 0.4) return 'outcrop'
  if (riftCarve(seed, x, z).share > 0.3) return 'rift'
  const isl = islandAt(seed, x, z)
  if (isl && isl.weight > 0.5) return `island-${isl.kind}`
  biomeWeightsAt(seed, x, z, w4)
  let k = 0
  for (let i = 1; i < BIOMES.length; i++) if (w4[i]! > w4[k]!) k = i
  return BIOMES[k]!
}

/** What the cursor at (x, z) points at: the id of its words and, for a village, its name. */
export function describeAt(x: number, z: number, c: DescribeCtx): { id: DescribeId; name?: string } {
  const px = c.mPerPx ?? 1
  const near = (list: readonly Spot[] | undefined, reach: number): Spot | undefined => {
    let best: Spot | undefined, bd = Math.max(reach, 10 * px)
    for (const s of list ?? []) { const d = Math.hypot(s.x - x, s.z - z); if (d <= bd) { bd = d; best = s } }
    return best
  }
  if (c.ship && near([c.ship], 12)) return { id: 'ship' }
  if (c.waypoint && near([c.waypoint], 12)) return { id: 'waypoint' }
  if (!c.explored(x, z)) return { id: 'uncharted' } // (after the ship and the waypoint: a waypoint may sit on uncharted sand)
  const v = near((c.villages ?? []).filter((q) => q.known), 70) as (Spot & { name: string }) | undefined
  if (v) return { id: 'village', name: v.name }
  if (near(c.lighthouses, 25)) return { id: 'lighthouse' }
  if (near(c.outcrops, 45)) return { id: 'rockVillage' }
  const mr = near(c.marinas, 45) as (Spot & { name: string }) | undefined
  if (mr) return { id: 'marina', name: mr.name }
  if (near(c.forestPosts, 25)) return { id: 'forestPost' }
  if (near(c.finds, 15)) return { id: 'find' }
  if (c.statue && near([c.statue], 20)) return { id: 'statue' }
  if (near(c.stranded, 15)) return { id: 'stranded' }
  if (c.pirateBase && near([c.pirateBase], 30)) return { id: c.pirateBase.down ? 'pirateBaseRuin' : 'pirateBase' }
  if (near(c.pirates, 20)) return { id: 'pirate' }
  if (near(c.traders, 20)) return { id: 'trader' }
  if (c.storm && c.storm(x, z) > 0.05) return { id: 'storm' }
  return { id: groundKind(c.seed, x, z, c.dunesOnly) }
}
