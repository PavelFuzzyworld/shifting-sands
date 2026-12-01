// Q793 (Pavel 2026-11-29: "the full world is the endgame; the game starts degraded and the player upgrades villages and docks; traffic should reflect that"): how busy the world is,
// from the docks the player has built and the story stage. Pure functions; src/main.ts feeds them into the skiffs (SkiffCtx.count / served), the liners and traders
// (TrafficCtx.idleLiner, the perRoute count) and the Ridge Line (TrainCtx.served). With the inputs left out every one of those behaves exactly as before.
//   skiffs      TUNING.skiffs.countMin (3) with no dock built, rising to TUNING.skiffs.count (8) with every dock built, TUNING.skiffs.countSafe (12) once the pirate base has fallen
//   traders     2 per route (TUNING.traffic.shipsPerRoute), 3 (shipsPerRouteSafe) after the base; a route with an undocked village has none (traffic.ts `dormantRoute`, Q338)
//   liners      stay at anchor until BOTH villages of their route have a dock; one at sea finishes its leg
//   runners     only at villages with a dock (trains.ts)
// Pavel's answer 8 (2026-11-29): the base's fall does NOT build the docks: the world stays as the player left it.
import { TUNING } from './tuning.ts'
import type { Route } from './routes.ts'

/** One village's dock state: `level` docks built of `max` (village.ts `dockLevel` / `dockMax`). */
export interface VillageDocks { level: number; max: number }

/** The villages (indices) with at least one dock built: skiffs moor there, runners work there, a liner may call there. */
export function servedVillages(docks: readonly VillageDocks[]): Set<number> {
  const out = new Set<number>()
  docks.forEach((d, i) => { if (d.level >= 1) out.add(i) })
  return out
}

/** The share (0..1) of all the docks the world can have that are built. No villages: 1 (nothing to wait for). */
export function lifeShare(docks: readonly VillageDocks[]): number {
  let built = 0, all = 0
  for (const d of docks) { all += Math.max(0, d.max); built += Math.max(0, Math.min(d.level, d.max)) }
  return all > 0 ? built / all : 1
}

/** How many skiffs live in the bubble: countMin..count by the share of docks built, countSafe once the pirate base has fallen (`safe`). */
export function skiffCount(share: number, safe: boolean): number {
  const T = TUNING.skiffs
  if (safe) return T.countSafe
  return Math.round(T.countMin + (T.count - T.countMin) * Math.max(0, Math.min(1, share)))
}

/** Is this liner route idle (a liner berthed on it stays at anchor)? Yes unless both its villages are served. Trade routes: never (their dormancy is `dormantRoute`). */
export const linerIdle = (served: ReadonlySet<number>) => (r: Route): boolean => r.kind === 'liner' && !(served.has(r.from) && served.has(r.to))

/** Traders per route to pass to `spawnTraffic`: undefined (the default, `TUNING.traffic.shipsPerRoute`) or, once the pirate base has fallen, `shipsPerRouteSafe`. */
export const tradersPerRoute = (safe: boolean): number | undefined => (safe ? TUNING.traffic.shipsPerRouteSafe : undefined)
