// PLACEHOLDER TEXT (Q304): the player's vessel (Q374): the dinghy the game starts in and the sand ship the player takes at the home village. Pavel rewrites ALL of this
// (and the whole story of how the player gets the ship) before launch; keep the ids, change the words.
export type VesselTextId = 'takeShip' | 'tookShip' | 'tooSmallBoard' | 'tooSmallTimber'

export const VESSEL_TEXT: Record<VesselTextId, string> = {
  takeShip: 'Take the sand ship',
  tookShip: 'The sand ship is yours: sail on',
  tooSmallBoard: 'Your dinghy is too small to take anyone aboard',
  tooSmallTimber: 'too small',
}

export const vesselText = (id: VesselTextId): string => VESSEL_TEXT[id]
