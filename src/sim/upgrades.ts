// Purchasable upgrades (Q407, Pavel 2026-11-17): THE table of every ship and fitting the player can buy with coins (src/sim/purse.ts), and the rules for owning them.
// The official description is docs/upgrades.md: its tables are GENERATED from this file (`upgradesDocTables`, `npm run docs:upgrades`) and test/upgrades.test.ts fails when they differ.
// Pure: no engine, no DOM. NOT WIRED YET: nothing in the game reads this table so far (no shipyard page, no save); the sailboat and the sand ship in src/sim/vessel.ts keep their own numbers until the shipyard slice.
//
// Pavel's decisions (2026-11-17):
// - Coins buy SHIPS and SHIP FITTINGS only. Village restoration is quests and story, never bought.
// - Fittings are straight TRACKS of levels (no branches, no slots); each ship caps how many levels count on it (`fittingCap`).
// - The SHIPYARD is a village SERVICE: it opens when the village is restored (villageCondition tier 'restored' or 'ultimate'); what it stocks depends on the village's size.
// - Fitting levels belong to the PLAYER, not the ship: they move to every ship. On a ship the level that counts is min(owned, cap); levels over the cap wait (dormant) for a bigger ship.
//   So switching to a smaller ship is allowed (any ship the yard stocks; the old one is traded in at TRADE_IN), and nothing is refunded for fittings.
// - Paying passengers need SEATS (berths), never the hold.
// - Q608 (Pavel 2026-11-22, supersedes the 2026-11-17 seat/hold help rule): people and cargo are separate. Everyone aboard but the captain takes a SEAT; some may be ASSIGNED to a working spot
//   (crew: their skill counts in full and they take a cut). A PASSENGER helps with HALF their skill and takes no cut. A LOST traveller (found out in the sand) helps with nothing, takes a free
//   seat first and rides in the HOLD (1 unit) only when every seat is taken. Crew and passengers never ride in the hold.
// - Every class of ship docks at every village (only the steamers in traffic anchor off: Q409).
// - Prices are PLACEHOLDERS until trade goods exist (Q320); the balance target is PACING.
import { FITTING_TEXT, ONE_OFF_TEXT, SHIP_NAMES } from '../content/upgrades.ts'
import type { SizeClass } from './villageSpec.ts'
import type { VillageTier } from './villageCondition.ts'

export type ShipClassId = 'sailboat' | 'small' | 'medium' | 'large'
export const SHIP_CLASS_IDS: readonly ShipClassId[] = ['sailboat', 'small', 'medium', 'large']

export interface ShipClassSpec {
  /** Coins at a shipyard; 0 = never sold (the sailboat is given at the home village). */
  price: number
  /** The smallest village size whose shipyard stocks it (undefined = no yard sells it). */
  soldFrom?: SizeClass
  /** Working spots (the captain's + the hires'; their skills count in full), seats (travellers and paying passengers), hold units (a timber load, a crate or a person each). */
  work: number
  seats: number
  hold: number
  /** Cannons per side (0 = no guns: it cannot fire back, only outrun the pirates that ignore it or are met). */
  gunsPerSide: number
  /** The highest fitting level that counts on this ship. */
  fittingCap: number
}

export const SHIP_CLASSES: Record<ShipClassId, ShipClassSpec> = {
  sailboat: { price: 0, work: 2, seats: 4, hold: 2, gunsPerSide: 0, fittingCap: 1 },
  small: { price: 300, soldFrom: 'M', work: 2, seats: 6, hold: 4, gunsPerSide: 1, fittingCap: 2 },
  medium: { price: 800, soldFrom: 'L', work: 3, seats: 8, hold: 6, gunsPerSide: 2, fittingCap: 3 },
  large: { price: 2000, soldFrom: 'XL', work: 4, seats: 12, hold: 8, gunsPerSide: 3, fittingCap: 3 },
}

export type FittingId = 'hold' | 'berths' | 'rigging' | 'keel' | 'plating' | 'crowsNest' | 'lanterns' | 'crewCabin'
export const FITTING_IDS: readonly FittingId[] = ['hold', 'berths', 'rigging', 'keel', 'plating', 'crowsNest', 'lanterns', 'crewCabin']

/** What one level of a fitting adds (summed over the levels that count). */
export interface FittingEffect {
  hold?: number
  seats?: number
  work?: number
  /** Shares added to a multiplier (0.05 = +5 %). */
  speed?: number
  accel?: number
  turn?: number
  sight?: number
  light?: number
  /** Hull points (a fight's health). */
  hull?: number
}
export interface FittingSpec {
  /** Coins for level 1, 2, ... (the track has as many levels as prices). */
  prices: readonly number[]
  /** What each level adds. */
  each: FittingEffect
}

export const FITTINGS: Record<FittingId, FittingSpec> = {
  hold: { prices: [40, 100, 250], each: { hold: 1 } },
  berths: { prices: [60, 150, 300], each: { seats: 2 } },
  rigging: { prices: [50, 120, 300], each: { speed: 0.05, accel: 0.05 } },
  keel: { prices: [40, 100, 200], each: { turn: 0.08 } },
  plating: { prices: [60, 150, 350], each: { hull: 3 } },
  crowsNest: { prices: [50, 120, 250], each: { sight: 0.3 } },
  lanterns: { prices: [30, 80], each: { light: 0.25 } },
  crewCabin: { prices: [100, 250], each: { work: 1 } },
}

export type OneOffId = 'anchor' | 'horn'
export const ONE_OFF_IDS: readonly OneOffId[] = ['anchor', 'horn']
/** One-time purchases that unlock an action (kept for good, on every ship). `queue` = the queue item the action belongs to. */
export const ONE_OFFS: Record<OneOffId, { price: number; unlocks: string; queue: string }> = {
  anchor: { price: 150, unlocks: 'sleep anchored in the open desert', queue: 'Q401' },
  horn: { price: 60, unlocks: 'drive big cats away from a herd', queue: 'Q361' },
}

/** A ship traded in at a shipyard is worth this share of its price. */
export const TRADE_IN = 0.5
/** Fitting levels above 2 are only sold at shipyards of villages this size or larger. */
export const TOP_LEVEL_FROM: SizeClass = 'L'
/** A shipyard is open at a village in these condition tiers (it is a village service: restoring the village opens it). */
export const SHIPYARD_TIERS: readonly VillageTier[] = ['restored', 'ultimate']
/** Q608 / Q657 S2: how much of a person's skill effect counts: someone assigned to a working spot in full (they take a cut), a passenger NOTHING (Pavel 2026-11-24: "only working people count ... let's try that"; it was half in Q608), a lost traveller nothing (wherever they ride). */
export const RIDE_SHARE = { work: 1, passenger: 0, lost: 0 } as const
/** The balance target in real minutes of play: every ship and fitting bought within `allUpgrades`, the whole story about `wholeGame`. Measured by the economy simulation (to be built) and the in-game milestone log. */
export const PACING = { allUpgrades: [150, 210] as const, wholeGame: 360 }

const SIZE_ORDER: readonly SizeClass[] = ['XS', 'S', 'M', 'L', 'XL']
const atLeast = (size: SizeClass, min: SizeClass): boolean => SIZE_ORDER.indexOf(size) >= SIZE_ORDER.indexOf(min)

/** What the player owns: the ship they sail, the fitting levels they have bought (0 = none) and the one-offs. */
export interface Owned {
  ship: ShipClassId
  levels: Partial<Record<FittingId, number>>
  oneOffs: OneOffId[]
}
export const startOwned = (): Owned => ({ ship: 'sailboat', levels: {}, oneOffs: [] })

/** The level of fitting `f` that counts on `ship` (owned levels over the cap are dormant). */
export function activeLevel(o: Owned, f: FittingId, ship: ShipClassId = o.ship): number {
  const s = SHIP_CLASSES[ship], spec = FITTINGS[f]
  return Math.min(o.levels[f] ?? 0, s.fittingCap, spec.prices.length)
}

/** The ship's numbers with the fittings that count on it (before crew skills, which multiply on top). */
export interface ShipStats { work: number; seats: number; hold: number; gunsPerSide: number; speedMul: number; accelMul: number; turnMul: number; sightMul: number; lightMul: number; hullBonus: number }
export function shipStats(o: Owned, ship: ShipClassId = o.ship): ShipStats {
  const s = SHIP_CLASSES[ship]
  const r: ShipStats = { work: s.work, seats: s.seats, hold: s.hold, gunsPerSide: s.gunsPerSide, speedMul: 1, accelMul: 1, turnMul: 1, sightMul: 1, lightMul: 1, hullBonus: 0 }
  for (const f of FITTING_IDS) {
    const n = activeLevel(o, f, ship), e = FITTINGS[f].each
    r.work += (e.work ?? 0) * n; r.seats += (e.seats ?? 0) * n; r.hold += (e.hold ?? 0) * n
    r.speedMul += (e.speed ?? 0) * n; r.accelMul += (e.accel ?? 0) * n; r.turnMul += (e.turn ?? 0) * n
    r.sightMul += (e.sight ?? 0) * n; r.lightMul += (e.light ?? 0) * n; r.hullBonus += (e.hull ?? 0) * n
  }
  return r
}

/** A village's shipyard as the rules see it: its size and condition (`hasShipyard`: open only when restored). */
export interface Yard { size: SizeClass; tier: VillageTier }
export const hasShipyard = (y: Yard): boolean => SHIPYARD_TIERS.includes(y.tier)
/** The ships a yard sells. */
export const yardShips = (y: Yard): ShipClassId[] => (hasShipyard(y) ? SHIP_CLASS_IDS.filter((id) => { const from = SHIP_CLASSES[id].soldFrom; return from !== undefined && atLeast(y.size, from) }) : [])

export type BuyRefusal = 'noYard' | 'notSold' | 'maxed' | 'coins' | 'owned' | 'sameShip' | 'noRoom'
/** The price of the next level of `f`, or undefined when the track is full. */
export const nextLevelPrice = (o: Owned, f: FittingId): number | undefined => FITTINGS[f].prices[o.levels[f] ?? 0]

/** Can the player buy the next level of fitting `f` at this yard with `coins`? (Levels are bought whatever the ship's cap: over the cap they wait for a bigger ship.) */
export function canBuyFitting(o: Owned, f: FittingId, y: Yard, coins: number): BuyRefusal | true {
  if (!hasShipyard(y)) return 'noYard'
  const price = nextLevelPrice(o, f), level = (o.levels[f] ?? 0) + 1
  if (price === undefined) return 'maxed'
  if (level >= 3 && !atLeast(y.size, TOP_LEVEL_FROM)) return 'notSold'
  return coins >= price ? true : 'coins'
}
/** Buys the next level of `f` (call after canBuyFitting): the new Owned and the coins it cost. */
export function buyFitting(o: Owned, f: FittingId): { owned: Owned; cost: number } {
  const cost = nextLevelPrice(o, f)
  if (cost === undefined) return { owned: o, cost: 0 } // (the track is full: nothing to buy)
  return { owned: { ...o, levels: { ...o.levels, [f]: (o.levels[f] ?? 0) + 1 } }, cost }
}

export function canBuyOneOff(o: Owned, id: OneOffId, y: Yard, coins: number): BuyRefusal | true {
  if (!hasShipyard(y)) return 'noYard'
  if (o.oneOffs.includes(id)) return 'owned'
  return coins >= ONE_OFFS[id].price ? true : 'coins'
}
export const buyOneOff = (o: Owned, id: OneOffId): { owned: Owned; cost: number } => ({ owned: { ...o, oneOffs: [...o.oneOffs, id] }, cost: ONE_OFFS[id].price })

/** Who and what is aboard, for the room check when changing ships (Q608): hires and passengers take seats (a hire is also assigned a working spot while one is free), lost travellers the free seats, then the hold. */
export interface Aboard { hires: number; passengers: number; travellers: number; timber: number; goods: number }
/** Where everybody would go on `ship`, or 'noRoom' when it all does not fit (Q608). Hires and paying passengers need seats (never the hold); hires are assigned the working spots after the captain's while they last; lost travellers take the free seats, the rest the hold with the timber and goods. */
export function placeAboard(a: Aboard, s: Pick<ShipStats, 'work' | 'seats' | 'hold'>): { working: number; seated: number; inHold: number } | 'noRoom' {
  const working = Math.min(a.hires, Math.max(0, s.work - 1)) // the captain takes one working spot
  const people = a.hires + a.passengers
  if (people > s.seats) return 'noRoom'
  const seatedLost = Math.min(a.travellers, s.seats - people), inHold = a.travellers - seatedLost
  return inHold + a.timber + a.goods > s.hold ? 'noRoom' : { working, seated: people + seatedLost, inHold }
}

/** Changing to `to` at yard `y`: the coins it costs (the new ship's price less TRADE_IN of the old one's; negative = the player gets coins back), or why not. Smaller ships are allowed. */
export function canSwitchShip(o: Owned, to: ShipClassId, y: Yard, coins: number, a: Aboard): { cost: number } | BuyRefusal {
  if (!hasShipyard(y)) return 'noYard'
  if (to === o.ship) return 'sameShip'
  if (!yardShips(y).includes(to)) return 'notSold'
  const cost = SHIP_CLASSES[to].price - Math.floor(SHIP_CLASSES[o.ship].price * TRADE_IN)
  if (cost > coins) return 'coins'
  if (placeAboard(a, shipStats(o, to)) === 'noRoom') return 'noRoom'
  return { cost }
}

/** Coins to buy everything (every ship at its full price, every fitting level, every one-off): the total the PACING target is about. */
export const totalPrice = (): number =>
  SHIP_CLASS_IDS.reduce((t, id) => t + SHIP_CLASSES[id].price, 0) + FITTING_IDS.reduce((t, f) => t + FITTINGS[f].prices.reduce((a, b) => a + b, 0), 0) + ONE_OFF_IDS.reduce((t, id) => t + ONE_OFFS[id].price, 0)

/** Coins the trade-ins give back on the way sailboat -> small -> medium -> large. */
export const tradeInBack = (): number => SHIP_CLASS_IDS.slice(0, -1).reduce((t, id) => t + Math.floor(SHIP_CLASSES[id].price * TRADE_IN), 0)

const pct = (x: number): string => `${Math.round(x * 100)} %`
function effectText(e: FittingEffect): string {
  const p: string[] = []
  if (e.hold) p.push(`+${e.hold} hold`)
  if (e.seats) p.push(`+${e.seats} seats`)
  if (e.work) p.push(`+${e.work} working spot`)
  if (e.speed && e.accel && e.speed === e.accel) p.push(`+${pct(e.speed)} top speed and acceleration`)
  else { if (e.speed) p.push(`+${pct(e.speed)} top speed`); if (e.accel) p.push(`+${pct(e.accel)} acceleration`) }
  if (e.turn) p.push(`+${pct(e.turn)} turn rate`)
  if (e.sight) p.push(`+${pct(e.sight)} sight`)
  if (e.light) p.push(`+${pct(e.light)} lantern reach`)
  if (e.hull) p.push(`+${e.hull} hull points`)
  return p.join(', ')
}

/** The tables of docs/upgrades.md, as Markdown (the doc keeps them between the `upgrades:tables` markers). */
export function upgradesDocTables(): string {
  const ships = ['| Ship | Price | Sold at (restored village, size) | Working spots | Seats | Hold | Guns per side | Fitting levels that count |', '|---|---|---|---|---|---|---|---|',
    ...SHIP_CLASS_IDS.map((id) => { const s = SHIP_CLASSES[id]; return `| ${SHIP_NAMES[id]} | ${s.price || 'given at the home village'} | ${s.soldFrom ? (s.soldFrom === 'XL' ? 'XL only' : `${s.soldFrom} and larger`) : 'never sold'} | ${s.work} | ${s.seats} | ${s.hold} | ${s.gunsPerSide || 'none (no guns)'} | ${s.fittingCap} |` })]
  const fits = ['| Fitting | Each level adds | Prices (level 1 / 2 / 3) |', '|---|---|---|',
    ...FITTING_IDS.map((f) => { const s = FITTINGS[f]; return `| ${FITTING_TEXT[f].name} | ${effectText(s.each)} | ${s.prices.join(' / ')} |` })]
  const ones = ['| One-off | Unlocks | Price | Queue |', '|---|---|---|---|', ...ONE_OFF_IDS.map((id) => `| ${ONE_OFF_TEXT[id].name} | ${ONE_OFFS[id].unlocks} | ${ONE_OFFS[id].price} | ${ONE_OFFS[id].queue} |`)]
  const rules = [`- A traded-in ship is worth ${pct(TRADE_IN)} of its price.`, `- Fitting levels 3 and up are sold only at shipyards of size ${TOP_LEVEL_FROM} and larger.`,
    `- A shipyard is open in villages of condition ${SHIPYARD_TIERS.join(' or ')}.`, `- Skill help by who a person is (Q608): assigned to a working spot ${pct(RIDE_SHARE.work)} (takes a cut), a passenger ${pct(RIDE_SHARE.passenger)} (no cut; Q657 S2), a lost traveller ${pct(RIDE_SHARE.lost)}.`,
    `- Everything together costs ${totalPrice()} coins at full prices (${totalPrice() - tradeInBack()} after trading each ship in for the next); target: all of it bought in ${PACING.allUpgrades[0]}-${PACING.allUpgrades[1]} real minutes, the whole game about ${PACING.wholeGame}.`]
  return ['### Ships', '', ...ships, '', '### Fittings', '', ...fits, '', '### One-offs', '', ...ones, '', '### Numbers', '', ...rules].join('\n')
}
