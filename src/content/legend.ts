// PLACEHOLDER TEXT (Q304): the map legend's labels (one per mark / ground colour) and the toasts of the legend key. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// The table of kinds (which row exists, where it is drawn, its colour) stays in src/sim/mapLegend.ts; only the words live here.
import type { GroundKind, MarkKind } from '../sim/mapLegend.ts'

export const LEGEND_TEXT: Record<MarkKind | GroundKind, string> = {
  ship: 'Your ship (points where it heads)',
  village: 'Village you have found (bigger house = bigger village; the disc beside it: its sail logo)',
  villageCount: 'Name 1/2: of its lost people, 1 is home',
  aboard: 'One of its people is on your ship',
  stranded: 'Stranded traveller: pick them up',
  route: 'Trade route (both villages found)',
  trader: 'Trade ship',
  pirate: 'Pirate ship in sight (it fades when you lose sight of it)',
  pirateRoute: 'Route where pirates were seen',
  trainPassenger: 'Passenger train',
  trainCargo: 'Cargo train',
  railPlan: 'Where a train is going (its schedule)',
  outcrop: 'Rock village',
  lighthouse: 'Lighthouse',
  forestPost: 'Forest post',
  herd: 'Herd: cows or deer',
  cat: 'Big cats',
  ghost: 'Ghost ship, at night (minimap rim when far)',
  waypoint: 'Your waypoint (minimap rim arrow when far)',
  cursor: 'Map cursor (map)',
  wind: 'Wind direction',
  north: 'North',
  edge: 'Edge of the world',
  scale: '200 m (map)',
  marina: 'Marina: houseboats',
  fog: 'Not explored yet',
  dunes: 'Dunes',
  flats: 'Flats',
  badlands: 'Badlands',
  green: 'Green land',
  rim: "Mountains at the world's edge",
  rift: 'Rift (a deep canyon)',
  outcropGround: 'Rock village ground',
  forest: 'Forest',
  islandGreen: 'Island: grass',
  islandWooded: 'Island: wooded',
  islandRock: 'Island: rock',
  islandSpires: 'Island: rock spires',
  islandMesa: 'Island: mesa',
}

/** The toast when the legend key (Triangle / L / the LEGEND button) switches page. */
export const LEGEND_TOAST: Record<'marks' | 'ground' | 'off', string> = { marks: 'Legend: marks', ground: 'Legend: ground colours', off: 'Legend hidden' }
