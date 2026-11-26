// Q238: what ships and trains STEER through, tick by tick. `isOpen` / `isOpenBoat` (routes.ts) say where things are PLACED (the camps, finds, pastures, Edith, the route planner, a marina's own lane) and know nothing of the
// houseboat villages, so no seeded or saved list moves when they change; everything that wanders (the traders, skiffs, the ghost, the pirates, the trains and their runners) asks these, which also keep the
// islandMargin (less the call's `slack`) off a marina's footprint. A module of its own: routes.ts is imported everywhere and must not import the marinas (their placement reads the routes, the pastures and the props).
import { marinaNear } from './marinas.ts'
import { isOpen, isOpenBoat } from './routes.ts'
import { TUNING } from './tuning.ts'

/** `isOpen` that also keeps off the houseboat villages (the trains and their runners, the pirates after a vessel, the train world's obstacle test). */
export const isOpenSteer = (seed: number, x: number, z: number, a = -1, b = -1, slack = 0): boolean => isOpen(seed, x, z, a, b, slack) && !marinaNear(seed, x, z, TUNING.traffic.islandMargin + slack)
/** `isOpenBoat` (the traders', skiffs' and ghost's steering: also not inside the pirate line's cut-off region) that also keeps off the houseboat villages. */
export const isOpenBoatSteer = (seed: number, x: number, z: number, a = -1, b = -1, slack = 0): boolean => isOpenBoat(seed, x, z, a, b, slack) && !marinaNear(seed, x, z, TUNING.traffic.islandMargin + slack)
