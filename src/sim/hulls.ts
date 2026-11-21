// The hull table (Q237/Q214/Q240): what kinds of vessel exist and what each one is (model, size, speed, solid circles, lamps, role). Pure data.
import { TUNING } from './tuning.ts'
import type { Vessel } from './vessel.ts'
// FROZEN INTERFACE: other modules (traffic.ts, render, skiffs, ghost, lights) depend on these names. The numeric values may be tuned.
export type HullKind = 'cargoA' | 'cargoB' | 'tow' | 'tug' | 'liner' | 'linerSmall' | 'row' | 'speed' | 'fishing' | 'sail' | 'ghost' | 'canoe' | 'pirateMedium' | 'pirateSmall' | 'sailboat' | 'pirateLarge'
/** How a crew member behaves (src/sim/crew.ts picks the animation): sit / drive = a held seated pose, idle = standing, work = standing with interact / pick-up now and then, fish = idle with an occasional interact, chat = idle with an occasional nod. */
export type CrewPose = 'sit' | 'drive' | 'idle' | 'work' | 'fish' | 'chat'
/** 'pirate' (Q376): fights only in a real-time fight (src/sim/fight.ts); never in traffic, skiffs or saved traffic. 'player' (Q403): the player's sailboat only (drawn from the sim, never in traffic). */
export type HullRole = 'trade' | 'liner' | 'skiff' | 'ghost' | 'pirate' | 'player'

export interface Hull {
  /** Catalog name, e.g. 'water/ship-cargo-a'. */
  model: string
  scale: number
  /** Cruise speed (m/s) and the length (m) over which it eases in / out at a leg end. */
  speed: number
  ease: number
  /** Turn rate cap (rad/s). */
  maxYawRate: number
  /** Solid circles along the ship: `off` metres along the heading (+ = bow), radius `r`. */
  circles: { off: number; r: number }[]
  role: HullRole
  /** How far the keel sits below the ground surface (m); default TUNING.ship.sink (0.8). Small craft sink much less, or only their outline shows. */
  sink?: number
  /** Share of the ground's pitch and roll the hull follows (Q278): big vessels tilt less on a dune (default 1 = fully). */
  tilt?: number
  /** A load carried on deck (tow boats): model, metres from the hull centre toward the bow, height, scale. */
  deck?: { model: string; bow: number; up: number; scale: number }
  /** Lamp points for night lights (metres): bow = along, side = to the right (mirrored for a pair), up = height. */
  lamps: { bow: number; side: number; up: number }[]
  /** Where the crew stands or sits (Q274), in metres like the lamps: bow = along (+ = bow), side = to the right, up = height of the character's feet / seat above the keel (the model's origin), `yaw` = turn from facing the bow (rad, + = to the left; default 0). One character each, in this order. */
  crew: { bow: number; side: number; up: number; pose: CrewPose; yaw?: number }[]
  /** Q376: the guns on deck, in ship-local metres like the crew (side + = to the right); `yaw` = the firing direction turned from the bow (rad, + = to the left: a port gun is +PI/2, a starboard gun -PI/2). */
  guns?: { bow: number; side: number; up: number; yaw: number }[]
  /** Q376 / Q497: the fight stats a pirate brings to a fight (the player's come from the tier table, TUNING.tiers): hull points, orders per turn, morale. */
  fight?: { hull: number; morale: number; /** Q497: seconds the pirate's cannon battery takes to reload (before the Fighter skill and crew lost). */ reload: number }
}

const PI_2 = Math.PI / 2
/** Q376: guns for a ship with `n` per side, spread along the deck from bow `from` to bow `to` (main deck `up`, `side` m off the centre line); starboard guns first, then port. */
const gunRows = (n: number, from: number, to: number, side: number, up: number): { bow: number; side: number; up: number; yaw: number }[] => {
  const rows = (s: number, yaw: number) => Array.from({ length: n }, (_, i) => ({ bow: n === 1 ? (from + to) / 2 : from + (to - from) * i / (n - 1), side: s * side, up, yaw }))
  return [...rows(1, -PI_2), ...rows(-1, PI_2)]
}
/** Q376 / Q497: the player's guns for a vessel, the same row format as a hull's `guns`: the sailboat and the dinghy none; every model has ONE gun spot per side, the GAP in the side rail where it drops to the deck (measured from the models with tools/rail-scan.py, Pavel 2026-11-20: small and medium bow -0.9..-0.2, large -2.2..-1.4, the same on the pirate models and both sides): bow -0.55 on the small and medium, -1.8 on the large, on the gap's sill 2.1 m up (gunsPerSide of the tier table, TUNING.tiers). */
export function playerGuns(v: Vessel): { bow: number; side: number; up: number; yaw: number }[] {
  const n = TUNING.tiers[v === 'dinghy' ? 'sailboat' : v].gunsPerSide
  return v === 'shipSmall' ? gunRows(n, -0.55, -0.55, 1.7, 2.1) : v === 'shipLarge' ? gunRows(n, -1.8, -1.8, 1.7, 2.1) : v === 'ship' ? gunRows(n, -0.55, -0.55, 1.7, 2.1) : []
}

export const HULLS: Record<HullKind, Hull> = {
  cargoA: { model: 'water/ship-cargo-a', scale: 1.5, tilt: 0.5, speed: 8, ease: 40, maxYawRate: 0.6, circles: [{ off: 0, r: 2.8 }, { off: 5.2, r: 2.8 }, { off: -5.2, r: 2.8 }], role: 'trade', lamps: [{ bow: 6, side: 0, up: 5 }, { bow: -6, side: 0, up: 5 }], crew: [{ bow: 2.2, side: 1, up: 1.66, pose: 'work' }, { bow: 2.4, side: -1, up: 1.66, pose: 'chat' }, { bow: 4.3, side: 1.1, up: 3.62, pose: 'chat' }] },
  cargoB: { model: 'water/ship-cargo-b', scale: 1.5, tilt: 0.5, speed: 8, ease: 40, maxYawRate: 0.6, circles: [{ off: 0, r: 2.8 }, { off: 5.2, r: 2.8 }, { off: -5.2, r: 2.8 }], role: 'trade', lamps: [{ bow: 6, side: 0, up: 5 }, { bow: -6, side: 0, up: 5 }], crew: [{ bow: 2.2, side: 1, up: 1.66, pose: 'work' }, { bow: 2.4, side: -1, up: 1.66, pose: 'chat' }, { bow: 4.3, side: 1.1, up: 3.62, pose: 'chat' }] },
  tow: { model: 'water/boat-tow-a', scale: 1.5, tilt: 0.6, speed: 6, ease: 30, maxYawRate: 0.7, circles: [{ off: 0, r: 2.3 }, { off: 2.4, r: 2.3 }, { off: -2.4, r: 2.3 }], role: 'trade', deck: { model: 'water/cargo-container-a', bow: -0.5, up: 1.2, scale: 1.5 }, lamps: [{ bow: 3, side: 0, up: 3 }], crew: [{ bow: -3, side: 0, up: 1.74, pose: 'idle' }, { bow: 3.6, side: 0.5, up: 1.74, pose: 'work' }] },
  tug: { model: 'water/boat-tug-a', scale: 2, tilt: 0.6, speed: 9, ease: 30, maxYawRate: 0.8, circles: [{ off: 0, r: 1.9 }, { off: 1.6, r: 1.9 }, { off: -1.6, r: 1.9 }], role: 'trade', sink: 0.6, lamps: [{ bow: 2, side: 0, up: 3 }], crew: [{ bow: 2.6, side: 0, up: 1.6, pose: 'work' }, { bow: -3, side: 0, up: 1.6, pose: 'chat' }] },
  liner: { model: 'water/ship-ocean-liner', scale: 1.6, tilt: 0.2, speed: 6, ease: 90, maxYawRate: 0.25, circles: [{ off: 0, r: 3.8 }, { off: 8, r: 3.8 }, { off: -8, r: 3.8 }, { off: 13.5, r: 3.8 }, { off: -13.5, r: 3.8 }], role: 'liner', sink: 1.0, lamps: [{ bow: 12, side: 0, up: 8 }, { bow: 0, side: 2, up: 8 }, { bow: -12, side: 0, up: 8 }], crew: [{ bow: 11, side: 0.9, up: 6.12, pose: 'chat' }, { bow: 10, side: -1.1, up: 6.12, pose: 'idle' }, { bow: -11, side: 0.8, up: 6.12, pose: 'chat' }, { bow: 5, side: 2.3, up: 8.55, pose: 'idle' }, { bow: -4, side: -2.3, up: 8.55, pose: 'chat' }] },
  linerSmall: { model: 'water/ship-ocean-liner-small', scale: 1.6, tilt: 0.25, speed: 6, ease: 90, maxYawRate: 0.25, circles: [{ off: 0, r: 3.8 }, { off: 5, r: 3.8 }, { off: -5, r: 3.8 }, { off: 9.5, r: 3.8 }, { off: -9.5, r: 3.8 }], role: 'liner', sink: 0.9, lamps: [{ bow: 9, side: 0, up: 8 }, { bow: -9, side: 0, up: 8 }], crew: [{ bow: 7, side: 0.9, up: 6.12, pose: 'chat' }, { bow: 6, side: -1.1, up: 6.12, pose: 'idle' }, { bow: 0.5, side: 2.3, up: 8.55, pose: 'idle' }, { bow: -3, side: -2.3, up: 8.55, pose: 'chat' }] },
  row: { model: 'water/boat-row-small', scale: 1.5, speed: 4, ease: 10, maxYawRate: 1, circles: [{ off: 0, r: 1.7 }], role: 'skiff', sink: 0.2, lamps: [{ bow: 1, side: 0, up: 1.5 }], crew: [{ bow: 0, side: 0, up: 0.36, pose: 'sit' }] },
  speed: { model: 'water/boat-speed-a', scale: 1.5, speed: 7, ease: 10, maxYawRate: 1.2, circles: [{ off: 0, r: 1.7 }], role: 'skiff', sink: 0.3, lamps: [{ bow: 1, side: 0, up: 1.5 }], crew: [{ bow: -1.6, side: 0, up: 1.3, pose: 'drive' }] },
  fishing: { model: 'water/boat-fishing-small', scale: 1.5, speed: 5, ease: 10, maxYawRate: 1, circles: [{ off: 0, r: 1.7 }], role: 'skiff', sink: 0.45, lamps: [{ bow: 1, side: 0, up: 1.5 }], crew: [{ bow: -1.6, side: 0, up: 0.65, pose: 'fish' }] },
  sail: { model: 'water/boat-sail-a', scale: 1.5, speed: 6, ease: 10, maxYawRate: 0.9, circles: [{ off: 0, r: 1.7 }], role: 'skiff', sink: 0.4, lamps: [{ bow: 1, side: 0, up: 1.5 }], crew: [{ bow: -2.3, side: 0, up: 1.3, pose: 'sit' }] },
  // Q273: the Nature Kit canoe (untextured, glTF material colours), paddled by one seated person; 4 m long at scale 3.5 (the villages' shore canoe size)
  canoe: { model: 'nature-canoe', scale: 3.5, speed: 2.5, ease: 8, maxYawRate: 1.1, circles: [{ off: 0.9, r: 0.9 }, { off: -0.9, r: 0.9 }], role: 'skiff', sink: 0.1, lamps: [{ bow: 1.6, side: 0, up: 0.9 }], crew: [{ bow: -0.2, side: 0, up: 0.3, pose: 'sit' }] },
  // Q376: the Pirate Kit ships (public/assets/models/ship-pirate-*.glb: the same node layout as the player's ship-medium / ship-small). They never sail in traffic: a fight places them (src/sim/battleSetup.ts).
  pirateMedium: { model: 'ship-pirate-medium', scale: 1, speed: 12, ease: 10, maxYawRate: 0.5, circles: [{ off: 0, r: 2.4 }, { off: 3, r: 2.4 }, { off: -3, r: 2.4 }], role: 'pirate', lamps: [{ bow: 4.4, side: 0, up: 3 }, { bow: -5, side: 0, up: 3.6 }], crew: [{ bow: -4.7, side: 1.05, up: 3.5, pose: 'drive' }, { bow: -2.9, side: 0.4, up: 3.5, pose: 'work' }, { bow: -4.7, side: -1.05, up: 3.5, pose: 'idle' }], guns: gunRows(1, -0.55, -0.55, 1.7, 2.1), fight: { hull: 10, morale: 8, reload: 10 } },
  pirateSmall: { model: 'ship-pirate-small', scale: 1, speed: 13, ease: 10, maxYawRate: 0.6, circles: [{ off: 0, r: 2.4 }, { off: 2.2, r: 2.4 }, { off: -2.2, r: 2.4 }], role: 'pirate', lamps: [{ bow: 3.6, side: 0, up: 3 }], crew: [{ bow: -3.4, side: 0.9, up: 3.5, pose: 'drive' }, { bow: -1.5, side: -0.5, up: 2.3, pose: 'work' }], guns: gunRows(1, -0.55, -0.55, 1.7, 2.1), fight: { hull: 6, morale: 6, reload: 9 } },
  // Q403: the player's sailboat (the shipped boat-sail-a at scale 2; the speed and circles mirror TUNING.sailboat). Crew spots are in src/sim/vessel.ts (the boat's class), not here: the player's crew is not a hull crew.
  sailboat: { model: 'water/boat-sail-a', scale: 2, speed: 15, ease: 10, maxYawRate: 1.35, circles: [{ off: 2.0, r: 1.8 }, { off: -1.4, r: 1.8 }], role: 'player', sink: 0.5, lamps: [{ bow: -3.3, side: 0, up: 2.3 }], crew: [] },
  // Q497: the large pirate (ship-pirate-large: the player's ship-large, 13.1 m long, one gun a side like every model). It does NOT spawn in worlds yet (only once the player owns a T4: the test scenes use it) and never sails in traffic. Crew spots: pirateMedium's, bow x 1.236 (13.1 / 10.6), plus a fourth deck hand.
  pirateLarge: { model: 'ship-pirate-large', scale: 1, speed: 11, ease: 10, maxYawRate: 0.45, circles: [{ off: 0, r: 2.4 }, { off: 3.7, r: 2.4 }, { off: -3.7, r: 2.4 }, { off: 6.4, r: 2.2 }, { off: -6.4, r: 2.2 }], role: 'pirate', lamps: [{ bow: 5.4, side: 0, up: 3 }, { bow: -6.2, side: 0, up: 3.6 }], crew: [{ bow: -5.8, side: 1.05, up: 3.5, pose: 'drive' }, { bow: -3.6, side: 0.4, up: 3.5, pose: 'work' }, { bow: -5.8, side: -1.05, up: 3.5, pose: 'idle' }, { bow: -1.2, side: 1.0, up: 2.3, pose: 'chat' }], guns: gunRows(1, -1.8, -1.8, 1.7, 2.1), fight: { hull: 14, morale: 10, reload: 11 } },
  ghost: { model: 'water/ship-small-ghost', scale: 1.5, speed: 2, ease: 10, maxYawRate: 0.2, circles: [], role: 'ghost', lamps: [], crew: [] },
}

/** Every model the fleet draws (loaded into the catalog): the hulls and the tow boat's loads. */
export const FLEET_MODELS: readonly string[] = [...new Set([...Object.values(HULLS).map((h) => h.model), ...Object.values(HULLS).flatMap((h) => (h.deck ? [h.deck.model] : []))])]
