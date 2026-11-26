// PLACEHOLDER TEXT (Q304): Pavel rewrites all words before launch. What the world map's cursor is pointing at (Pavel, 2026-11-18: "let's not show a position, just a
// description of whatever the cursor is pointing at"); the rules are src/sim/mapDescribe.ts. {name} = a village's name.
export const DESCRIBE_TEXT = {
  uncharted: 'Uncharted sand',
  ship: 'Your ship',
  waypoint: 'Your waypoint',
  village: '{name}',
  rockVillage: 'A rock village',
  marina: 'A houseboat village: {name}',
  lighthouse: 'A lighthouse',
  forestPost: 'A forest post',
  find: 'Something half buried in the sand',
  statue: 'Edith, a statue under the sand',
  stranded: 'A stranded traveller',
  trader: 'A trade ship',
  pirate: 'A pirate ship',
  storm: 'A dust storm',
  rim: 'The edge of the world: cliffs',
  forest: 'A forest',
  outcrop: 'Rocky ground',
  rift: 'A rift in the sand',
  'island-rock': 'A rocky island',
  'island-green': 'A green island',
  'island-wooded': 'A wooded island',
  'island-spires': 'Rock spires',
  'island-mesa': 'A mesa',
  dunes: 'Open dunes',
  flats: 'Sand flats',
  badlands: 'Badlands',
  green: 'Green land',
} as const
export type DescribeId = keyof typeof DESCRIBE_TEXT
export const describeText = (id: DescribeId, v: { name?: string } = {}): string => DESCRIBE_TEXT[id].replace('{name}', v.name ?? '')
