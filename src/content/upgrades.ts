// PLACEHOLDER TEXT (Q304, Q407): the names and one-line descriptions of the ships and fittings the player can buy (src/sim/upgrades.ts holds the numbers).
// Pavel rewrites ALL of this before launch; keep the ids, change the words. docs/upgrades.md is generated from these names and the table (npm run docs:upgrades).
import type { FittingId, OneOffId, ShipClassId } from '../sim/upgrades.ts'

export const SHIP_NAMES: Record<ShipClassId, string> = {
  sailboat: 'Sailboat',
  small: 'Small ship',
  medium: 'Medium ship',
  large: 'Large ship',
}

export const FITTING_TEXT: Record<FittingId, { name: string; about: string }> = {
  hold: { name: 'Hold', about: 'More room below deck for timber, goods and people.' },
  berths: { name: 'Berths', about: 'More seats: paying passengers need one, travellers ride in one.' },
  rigging: { name: 'Rigging', about: 'Better sails: a higher top speed and quicker acceleration.' },
  keel: { name: 'Keel and rudder', about: 'Turns tighter.' },
  plating: { name: 'Hull plating', about: 'More hull points in a Standoff.' },
  gunDeck: { name: 'Gun deck', about: 'One more Action every Standoff turn.' },
  crowsNest: { name: "Crow's nest", about: 'See further: pirates, camps and the map.' },
  lanterns: { name: 'Lanterns', about: 'Brighter lanterns that reach further at night.' },
  crewCabin: { name: 'Crew cabin', about: 'One more working spot, for one more hire.' },
}

export const ONE_OFF_TEXT: Record<OneOffId, { name: string; about: string }> = {
  anchor: { name: 'Sand anchor and bunks', about: 'Anchor and sleep out in the open desert.' },
  horn: { name: 'Horn', about: 'Drives big cats away from a herd.' },
}
