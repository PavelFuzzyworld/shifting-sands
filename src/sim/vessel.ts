// Q374 / Q403 / Q475: the vessel the player sails, kept with the world. Every game sails the SAILBOAT (the shipped boat-sail-a at scale 2: carries travellers, no cannons, a hull of 5, it cannot fire back);
// a new game starts DOCKED at the home village in it (Q475 supersedes Q374 piece 1's dinghy start and Q383's start storm). A world saved with the old sand SHIP or the dinghy is moved to the sailboat
// (migratedFrom: the ship). The dinghy and the sand ships (Q497 tiers: small, medium = the id `ship`, large) stay in the code for the scenes and `?vessel=` (a Standoff needs an armed ship).
// Pure: no engine, no DOM. The storage calls are in src/mapStore.ts; the drawing and wiring are in src/main.ts.
import { CIVILIANS, DINGHY_CREW, LARGE_CREW_MODEL, PLAYER_CREW, type CrewMember } from './crew.ts'
import { HULLS, type CrewPose, type HullKind } from './hulls.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { JOIN_SPOTS } from './stranded.ts'
import { TUNING } from './tuning.ts'

/** The vessels (Q497 tiers: T1 'sailboat', T2 'shipSmall', T3 'ship' = ship-medium (the id stays so old saves decode), T4 'shipLarge'; the dinghy is the test row boat). */
export type Vessel = 'dinghy' | 'sailboat' | 'shipSmall' | 'ship' | 'shipLarge'
export const VESSELS: readonly Vessel[] = ['dinghy', 'sailboat', 'shipSmall', 'ship', 'shipLarge']
/** The vessels with a tier (T1..T4: a row in TUNING.tiers). */
export type TierVessel = Exclude<Vessel, 'dinghy'>
/** One row of the tier table (TUNING.tiers, documented there) with its vessel id. */
export interface ShipTier { id: TierVessel; tier: number; model: string; speed: number; hull: number; gunsPerSide: number; work: number; seats: number; hold: number; reload: number; coolRate: number }
/** The tier table, T1 first (built from TUNING.tiers at the call: the tuning panel and the tests may change it). */
export const shipTiers = (): ShipTier[] => (['sailboat', 'shipSmall', 'ship', 'shipLarge'] as const).map((id) => ({ id, ...TUNING.tiers[id] }))
/** The tier row of a vessel (the dinghy has none). */
export const tierOf = (v: TierVessel): ShipTier => ({ id: v, ...TUNING.tiers[v] })
/** Is the vessel one of the sand ships (T2, T3 or T4: the armed ones, drawn from the ship models)? */
export const isShipTier = (v: Vessel): v is 'shipSmall' | 'ship' | 'shipLarge' => v === 'shipSmall' || v === 'ship' || v === 'shipLarge'
/** Q750: does the vessel have a hull to damage (T1..T4: the sailboat has 5; the dinghy has none)? Model-picking checks keep `isShipTier` (the sailboat is drawn like the dinghy). */
export const hasHull = (v: Vessel): boolean => v !== 'dinghy' && TUNING.tiers[v].hull > 0
export const vesselKey = (seed: number): string => `shifting-sands:vessel:v1:seed${seed}`
/** A saved vessel: `picked` = saved since Q505 (format 2: the player may sail any tier, chosen at a dock) and kept as it is; format 1 (before Q505) is only read for the move to the sailboat. */
export interface SavedVessel { v: Vessel; picked: boolean; /** Q783: the ships owned (shipSwitch.ts Fleet: tier -> parked hull), the save's third element; undefined = saved before Q783 (then the ship sailed is owned). */ fleet?: Partial<Record<TierVessel, number>> }
/** Format 2, `[2, vessel, fleet]` (Q783 adds the fleet as a third element: 0.8.0 reads the first two and ignores it). */
export const encodeVessel = (v: Vessel, fleet?: Partial<Record<TierVessel, number>>): string => JSON.stringify(fleet ? [2, v, fleet] : [2, v])
export const isVessel = (v: unknown): v is Vessel => typeof v === 'string' && (VESSELS as readonly string[]).includes(v)
/** The saved vessel, or undefined for nothing / unreadable / another version / an unknown name. */
export function decodeVessel(text: string | null | undefined): SavedVessel | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!(Array.isArray(a) && (a[0] === 1 || a[0] === 2) && isVessel(a[1]))) return undefined
    const f = a[0] === 2 ? readFleet(a[2]) : undefined
    return { v: a[1], picked: a[0] === 2, ...(f ? { fleet: f } : {}) }
  } catch {
    return undefined
  }
}
/** A saved fleet (shipSwitch.ts decodeFleet's rule, kept here so vessel.ts imports nothing from shipSwitch.ts): tier -> hull, whole numbers 0..1000; anything else = undefined. */
function readFleet(x: unknown): Partial<Record<TierVessel, number>> | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined
  const out: Partial<Record<TierVessel, number>> = {}
  for (const id of ['sailboat', 'shipSmall', 'ship', 'shipLarge'] as const) { const h = (x as Record<string, unknown>)[id]; if (typeof h === 'number' && Number.isFinite(h) && h >= 0 && h <= 1000) out[id] = Math.round(h) }
  return out
}
/** The `?vessel=` URL override for tests and screenshots (never saved): 'dinghy', 'sailboat', 'shipSmall', 'ship' or 'shipLarge', anything else is no override. */
export const parseVessel = (v: string | null | undefined): Vessel | undefined => (isVessel(v) ? v : undefined)

/** The vessel a world starts with (Q403, Q475, Q505): a ship the player PICKED at a dock (format 2) is sailed again; anything else (a brand-new world, a format-1 save of the sand ship, the dinghy
 * or the sailboat, a save from before the dinghy) sails the SAILBOAT. A picked dinghy (never offered at a dock) sails the sailboat too. */
export const startVessel = (saved: SavedVessel | undefined, _worldHasSave: boolean): Vessel => (saved?.picked && saved.v !== 'dinghy' ? saved.v : 'sailboat')
/** Does `startVessel` move this player from the old sand ship to the sailboat (the old crew then stay behind; main.ts clears them)? Only a format-1 save (from before Q505) of the ship, or a world saved before the vessel was. */
export const migratedFrom = (saved: SavedVessel | undefined, worldHasSave: boolean): boolean => saved ? !saved.picked && saved.v === 'ship' : worldHasSave

/** A spot where someone stands or sits on the vessel (ship-local metres like the hull table: bow +, side + = starboard, up = the feet / seat above the keel; `yaw` turns from facing the bow). */
export interface Spot { bow: number; side: number; up: number; yaw: number; pose: CrewPose }

/** What a vessel is (Q403, Q608): its numbers (from TUNING), what it carries and where people stand. `work` = working spots (the captain's and the ones people aboard may be assigned to: 1 / 2 / 3 / 4), `seats` = places for people (everyone aboard but the captain; lost travellers past the seats ride in the hold, src/sim/hold.ts); `crew` = who stands on it from the start: the CAPTAIN only (Q608: the fixed crew were removed; the other working spots are unassigned), `guns` = it can fight (cannons, Standoffs, pirates' notice), `logo` = it has a sail to mark. */
export interface VesselClass {
  id: Vessel
  /** The tier, 1 (sailboat) .. 4 (large ship); 0 = the dinghy. */
  tier: number
  speed: number
  accel: number
  turn: number
  sink: number
  cameraDistance: number
  /** The hull-table entry the fleet view draws (the dinghy is the row boat, the sailboat is its own hull); the sand ship is its own model. */
  hull?: HullKind
  work: number
  seats: number
  guns: boolean
  logo: boolean
  /** Who stands on it from the start: the captain (Q608). Someone assigned to a working spot stands at the next of `hireSpots` (a hired hand, Q657 S3: src/main.ts draws them at `hireSpots[spot]`; a traveller in a Mate spot sits at a seat). */
  crew: readonly CrewMember[]
  /** The working spots after the captain's (where someone assigned to work stands; unassigned while there is just the captain). */
  hireSpots: readonly Spot[]
  /** Where travellers stand or sit, in the order they come aboard. */
  joinSpots: readonly Spot[]
}

/** The sailboat's spots (boat-sail-a at scale 2: ship-local metres; the boat is 7.5 m long, the deck about 1.7 m up, the mast at bow +1.15). Guesses tuned from the debug screenshots. */
const SAILBOAT_CAPTAIN: Spot = { bow: -3.0, side: 0, up: 1.7, yaw: 0, pose: 'drive' }
const SAILBOAT_HIRE: Spot = { bow: -1.5, side: 0.55, up: 1.75, yaw: 0, pose: 'work' }
const SAILBOAT_SEATS: readonly Spot[] = [
  { bow: -0.2, side: 0.6, up: 1.75, yaw: 0, pose: 'sit' },
  { bow: -0.2, side: -0.6, up: 1.75, yaw: 0, pose: 'sit' },
  { bow: 2.2, side: 0.45, up: 1.8, yaw: 0, pose: 'sit' },
  { bow: 2.2, side: -0.45, up: 1.8, yaw: 0, pose: 'sit' },
]
const asMember = (s: Spot, index: number, model: string): CrewMember => ({ index, model, bow: s.bow, side: s.side, up: s.up, yaw: s.yaw, pose: s.pose })

/** Ship-local spots scaled along the ship (the small and large ships are the medium one stretched: only `bow` scales, the deck heights are the same). */
const stretch = <T extends { bow: number }>(spots: readonly T[], k: number): T[] => spots.map((s) => ({ ...s, bow: Math.round(s.bow * k * 100) / 100 }))
const lengthOf = (model: string): number => MODEL_FOOTPRINTS[model]!.size[2]!
/** The large ship is the medium hull with a middle section added: the stern group (castle) sits 1.35 m further aft, the bow group 1.25 m forward and what lies between 1.0 m aft (the masts moved -1.35 / -1.0 / bow flag +1.25 in ship-large). Its spots shift by group instead of stretching. */
const largeBow = (b: number): number => Math.round((b >= 2 ? b + 1.25 : b <= -2.4 ? b - 1.35 : b - 1.0) * 100) / 100
const shiftLarge = <T extends { bow: number }>(spots: readonly T[]): T[] => spots.map((s) => ({ ...s, bow: largeBow(s.bow) }))
/** The length of each ship relative to the medium one (8.8 / 10.6 and 13.1 / 10.6 m), by which the medium's crew and seat spots are stretched. */
const LENGTH_K: Record<'shipSmall' | 'ship' | 'shipLarge', number> = { shipSmall: lengthOf('ship-small') / lengthOf('ship-medium'), ship: 1, shipLarge: lengthOf('ship-large') / lengthOf('ship-medium') }
/** Q608: each ship's STATIONS: the captain (index 0, the only one aboard from the start), then its working spots (`hireSpots`, unassigned until someone is assigned). */
const SMALL_CREW: readonly CrewMember[] = [
  { ...PLAYER_CREW[0]!, bow: HULLS.pirateSmall.crew[0]!.bow, side: HULLS.pirateSmall.crew[0]!.side, up: HULLS.pirateSmall.crew[0]!.up }, // (the stern castle of the small ship: where its pirate steers)
  { ...PLAYER_CREW[1]!, bow: -1.5, side: -0.5, up: 2.3 }, // (its working spot amidships)
]
const LARGE_CREW: readonly CrewMember[] = [
  ...shiftLarge(PLAYER_CREW),
  { index: 3, model: LARGE_CREW_MODEL, bow: -2.2, side: 1.0, up: 2.3, yaw: 0, pose: 'work' },
]
const LARGE_EXTRA_SEATS: readonly Spot[] = [{ bow: 1.4, side: 1.3, up: 2.3, yaw: 0, pose: 'idle' }, { bow: 1.4, side: -1.3, up: 2.3, yaw: 0, pose: 'sit' }]
/** The small ship's four seats: aft and forward of its amidships cannon (0, +-1.7), by the mast (-0.63). */
const SMALL_SEATS: readonly Spot[] = [{ bow: -2.0, side: 1.3, up: 2.3, yaw: 0, pose: 'work' }, { bow: -2.0, side: -1.3, up: 2.3, yaw: 0, pose: 'chat' }, { bow: 1.7, side: 1.3, up: 2.3, yaw: 0, pose: 'sit' }, { bow: 1.7, side: -1.3, up: 2.3, yaw: 0, pose: 'chat' }]
/** Where the three lanterns hang on each ship (the medium ship's bow / middle / stern posts, TUNING.shipLantern.mounts, stretched along the ship). */
export const shipLanternMounts = (v: Vessel): readonly { bow: number; deck: number }[] => v === 'shipLarge' ? shiftLarge(TUNING.shipLantern.mounts) : stretch(TUNING.shipLantern.mounts, v === 'shipSmall' ? LENGTH_K.shipSmall : 1)
const spotOf = (m: CrewMember): Spot => ({ bow: m.bow, side: m.side, up: m.up, yaw: m.yaw, pose: m.pose })

/** The class of a vessel (read from TUNING at the call). */
export function vesselClass(v: Vessel): VesselClass {
  if (v === 'dinghy') { const D = TUNING.dinghy; return { id: v, tier: 0, speed: D.speed, accel: D.accel, turn: D.turn, sink: 0.2, cameraDistance: D.cameraDistance, hull: 'row', work: 1, seats: 0, guns: false, logo: false, crew: DINGHY_CREW, hireSpots: [], joinSpots: [] } }
  if (v === 'sailboat') { const B = TUNING.sailboat; return { id: v, tier: 1, speed: B.speed, accel: B.accel, turn: B.turn, sink: B.sink, cameraDistance: B.cameraDistance, hull: 'sailboat', work: TUNING.tiers.sailboat.work, seats: SAILBOAT_SEATS.length, guns: false, logo: true, crew: [asMember(SAILBOAT_CAPTAIN, 0, CIVILIANS[2]!)], hireSpots: [SAILBOAT_HIRE], joinSpots: SAILBOAT_SEATS } }
  const T = TUNING.ship, row = tierOf(v), k = LENGTH_K[v]
  const crew = v === 'shipSmall' ? SMALL_CREW : v === 'shipLarge' ? LARGE_CREW : PLAYER_CREW // (the stations: the captain, then the working spots)
  const join: readonly Spot[] = v === 'shipSmall' ? SMALL_SEATS : v === 'shipLarge' ? [...shiftLarge(JOIN_SPOTS), ...LARGE_EXTRA_SEATS] : JOIN_SPOTS
  return { id: v, tier: row.tier, speed: row.speed, accel: T.throttleAccel, turn: T.turnRate, sink: T.sink, cameraDistance: Math.round(TUNING.camera.distance * (v === 'ship' ? 1 : k) * 10) / 10, work: row.work, seats: row.seats, guns: row.gunsPerSide > 0, logo: true, crew: crew.slice(0, 1), hireSpots: crew.slice(1).map(spotOf), joinSpots: join }
}
