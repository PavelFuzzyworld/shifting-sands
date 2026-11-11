// Discovery (M2 slice 2): a village counts as found once the ship has been within TUNING.world.discoverRadius of its centre.
// Plain data the world map reads; free sailing saves it with the explored cells (src/sim/explored.ts, src/mapStore.ts). Pure.
import { TUNING } from './tuning.ts'

export interface Discovery {
  /** Indices (into the world's villages) of the villages found so far, in the order found. */
  found: number[]
}

export const newDiscovery = (alreadyFound: readonly number[] = []): Discovery => ({ found: [...alreadyFound] })

/** Marks the villages near (x, z) as found and returns the ones found just now (each village is reported once). */
export function discover(d: Discovery, centres: readonly { cx: number; cz: number }[], x: number, z: number, radius = TUNING.world.discoverRadius): number[] {
  const fresh: number[] = []
  centres.forEach((c, i) => {
    if (!d.found.includes(i) && Math.hypot(c.cx - x, c.cz - z) <= radius) {
      d.found.push(i)
      fresh.push(i)
    }
  })
  return fresh
}
