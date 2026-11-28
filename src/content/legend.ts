// PLACEHOLDER TEXT (Q304): the map legend's labels (one per mark / ground colour) and the toasts of the legend key. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// The table of kinds (which row exists, where it is drawn, its colour) stays in src/sim/mapLegend.ts; only the words live here.
import type { GroundKind, MarkKind } from '../sim/mapLegend.ts'

export const LEGEND_TEXT: Record<MarkKind | GroundKind, string> = {
  ship: 'Your ship (points where it heads)',
  village: 'Village you have found (bigger house = bigger village; the disc beside it: its sail logo)',
  villageCount: 'Name 1/2: of its lost people, 1 is home',
  aboard: 'One of its people is on your ship',
  stranded: 'Stranded traveller (pick up)',
  route: 'Trade route (villages found)',
  trader: 'Trade ship',
  pirate: 'Pirate ship in sight (it fades when you lose sight of it)',
  storm: 'Dust storm, darker = stronger (only while in sight)',
  pirateRoute: 'Route where pirates were seen',
  trainPassenger: 'Passenger train',
  trainCargo: 'Cargo train',
  railPlan: 'Where a train is going (its schedule)',
  outcrop: 'Rock village',
  lighthouse: 'Lighthouse',
  find: 'Find in the sand (once seen)',
  statue: "Edith, Harold's statue (once he has told you of her)",
  forestPost: 'Forest post',
  herd: 'Herd: cows or deer',
  cat: 'Big cats',
  housecat: 'House cats',
  ghost: 'Ghost ship, at night (minimap rim when far)',
  waypoint: 'Your waypoint (minimap rim arrow when far)',
  cursor: 'Map cursor (map)',
  wind: 'Wind direction',
  north: 'North',
  scale: '200 m (map)',
  marina: 'Houseboat village',
  raceCourse: 'Your race course',
  fog: 'Not explored yet',
  dunes: 'Dunes',
  flats: 'Flats',
  badlands: 'Badlands',
  green: 'Green land',
  rim: "Mountains at the world's edge",
  rift: 'Rift (a deep canyon full of fog)',
  outcropGround: 'Rock village ground',
  forest: 'Forest',
  islandGreen: 'Island: grass',
  islandWooded: 'Island: wooded',
  islandRock: 'Island: rock',
  islandSpires: 'Island: rock spires',
  islandMesa: 'Island: mesa',
}

/** The ground colours' short names, written beside a swatch in the legend's compact block (the full wording above is the entry's label). */
export const GROUND_SHORT: Record<GroundKind, string> = {
  fog: 'Unexplored', dunes: 'Dunes', flats: 'Flats', badlands: 'Badlands', green: 'Green land', rim: 'Mountains', rift: 'Rift', outcropGround: 'Rock village', forest: 'Forest',
  islandGreen: 'Isle: grass', islandWooded: 'Isle: wooded', islandRock: 'Isle: rock', islandSpires: 'Isle: spires', islandMesa: 'Isle: mesa',
}
/** The legend heading and the ground block's sub-heading (the legend shows the marks and the ground colours together). */
export const LEGEND_HEADING = { title: 'Legend', ground: 'Ground colours' } as const

/** The toast when the legend key (Triangle / L / the LEGEND button) shows or hides it. */
export const LEGEND_TOAST: Record<'on' | 'off', string> = { on: 'Legend shown', off: 'Legend hidden' }

/** Q717 (Pavel 2026-11-27): the compass strip's letters, in the order of the eight compass points. PLACEHOLDER TEXT (Q304): the usual abbreviations. */
export const COMPASS_TEXT = { n: 'N', ne: 'NE', e: 'E', se: 'SE', s: 'S', sw: 'SW', w: 'W', nw: 'NW' } as const
