// The names and one-line descriptions of the ships and fittings the player can buy (Q304, Q407; src/sim/upgrades.ts holds the numbers).
// THE WORDS ARE IN src/content/text/en/upgrades.yaml (Q776); this file holds the ids and their types. docs/upgrades.md is generated from these names and the table (npm run docs:upgrades).
import type { FittingId, OneOffId, ShipClassId } from '../sim/upgrades.ts'
import EN from './text/en.gen.ts'

export const SHIP_NAMES: Record<ShipClassId, string> = EN.upgrades.shipNames

export const FITTING_TEXT: Record<FittingId, { name: string; about: string }> = EN.upgrades.fitting

export const ONE_OFF_TEXT: Record<OneOffId, { name: string; about: string }> = EN.upgrades.oneOff
