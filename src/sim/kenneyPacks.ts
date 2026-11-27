// The Kenney Mini Arena (Q286) and Mini Forest (Q289) models the props can use (own catalog folders arena/ and forest/: their colormaps differ from the pirate kit's).
// The same lists as tools/copy-assets.mjs ships (test/outcrops.test.ts checks every file exists).
export const ARENA_MODELS: readonly string[] = ['block', 'stairs', 'stairs-corner', 'stairs-corner-inner', 'floor-detail', 'column', 'column-damaged', 'wall', 'wall-corner', 'banner', 'statue', 'tree', 'bricks', 'weapon-rack'].map((m) => `arena/${m}`)
export const FOREST_MODELS: readonly string[] = ['tree', 'tree-high', 'rocks-high', 'rocks-low', 'rocks-ramp', 'stones', 'patch-grass', 'plant', 'platform', 'building-platform', 'building-roof', 'ladder', 'bridge', 'flag', 'fence'].map((m) => `forest/${m}`)
// Q238: the pieces of a houseboat village (marinas.ts): the Watercraft Pack's houseboats and buoy (folder water/), the pirate kit's platforms, flag and crates (top level) and the characters pack's spear, the torch (chars/).
export const HOUSE_MODELS: readonly string[] = ['a', 'b', 'c', 'd'].map((v) => `water/boat-house-${v}`)
export const MARINA_MODELS: readonly string[] = [...HOUSE_MODELS, 'water/buoy', 'structure-platform', 'structure-platform-dock', 'structure-platform-small', 'flag-high', 'crate', 'crate-bottles', 'chars/weapon-spear']
// Q239: the pieces of a race course (raceCourses.ts): the Watercraft Pack's start gate, finish gate, flag buoy and standing arrow (folder water/, the same colormap as the houseboats').
export const RACE_MODELS: readonly string[] = ['water/gate', 'water/gate-finish', 'water/buoy-flag', 'water/arrow-standing']
