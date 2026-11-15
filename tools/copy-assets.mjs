// Copies the Kenney files the game uses into public/assets/ from ~/code/kenney, by manifest,
// and writes docs/art-provenance.md. Run: npm run assets. Only listed files are shipped.
import { copyFileSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const KENNEY = process.env.KENNEY_DIR ?? join(homedir(), 'code/kenney')
const PIRATE = join(KENNEY, 'kenney_pirate-kit')
const NATURE = join(KENNEY, 'kenney_nature-kit')
const WATER = join(KENNEY, 'kenney_watercraft-pack')
const SHOP = join(KENNEY, 'kenney_mini-shop_2.1')
const CHARS_PACK = join(KENNEY, 'kenney_mini-characters')
const ARENA = join(KENNEY, 'kenney_mini-arena')
const FOREST = join(KENNEY, 'kenney_mini-forest_1.0')
const PETS = join(KENNEY, 'kenney_cube-pets_1.0')
const TRAINS = join(KENNEY, 'kenney_train-kit')

const MODELS = [
  'ship-small', 'ship-medium', 'ship-large', 'ship-pirate-small', 'ship-pirate-medium', 'ship-pirate-large',
  'ship-ghost', 'ship-wreck',
  'castle-wall', 'castle-gate', 'castle-door', 'castle-window',
  'tower-base', 'tower-base-door', 'tower-middle', 'tower-middle-windows', 'tower-roof', 'tower-top', 'tower-watch',
  'tower-complete-large', 'tower-complete-small',
  'structure', 'structure-roof', 'structure-fence', 'structure-fence-sides',
  'structure-platform', 'structure-platform-small', 'structure-platform-dock', 'structure-platform-dock-small',
  'platform', 'boat-row-large', 'boat-row-small',
  'patch-sand', 'patch-sand-foliage', 'patch-grass', 'patch-grass-foliage',
  'rocks-a', 'rocks-b', 'rocks-c', 'rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c',
  'grass', 'grass-patch', 'grass-plant', 'palm-bend', 'palm-straight', 'palm-detailed-bend', 'palm-detailed-straight', 'hole',
  'barrel', 'crate', 'crate-bottles', 'chest', 'cannon', 'cannon-mobile', 'cannon-ball',
  'flag', 'flag-pennant', 'flag-high', 'flag-high-pennant', 'flag-pirate', 'flag-pirate-pennant',
  'mast', 'mast-ropes', 'tool-shovel', 'tool-paddle', 'bottle', 'bottle-large',
]

// Nature Kit models (Q241): copied as nature-<name>.glb (several names clash with the pirate kit's, e.g. grass). They have NO texture
// (colours come from the glTF materials), unlike the pirate kit's shared colormap. Used for the islands' vegetation, boulders, camp and spires.
const NATURE_MODELS = [
  'tree_default', 'tree_oak', 'tree_detailed', 'tree_fat', 'tree_tall',
  'tree_pineRoundA', 'tree_pineRoundB', 'tree_pineRoundC', 'tree_pineTallA', 'tree_pineTallB',
  'tree_palmTall', 'tree_palmDetailedTall', 'tree_palmBend',
  'plant_bush', 'plant_bushDetailed', 'plant_bushLarge', 'plant_bushSmall',
  'flower_purpleA', 'flower_redA', 'flower_yellowA', 'grass_large',
  'rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_tallA', 'rock_tallB', 'rock_tallC',
  // Stage 2 (Q241): the wooded island's camp and mushrooms, the spires island's cactus
  'mushroom_redGroup', 'tent_detailedOpen', 'campfire_stones', 'log_stack', 'fence_simple', 'cactus_short', 'cactus_tall',
  // Stage 3 (Q241): the mesa island (grass-topped wall pieces over cube cores, waterfall, cave, steps, river tiles, crops, statue, grey stones)
  'cliff_block_rock', 'cliff_rock', 'cliff_stone', 'cliff_top_rock', 'cliff_top_stone', 'cliff_waterfall_rock', 'cliff_waterfallTop_rock', 'cliff_cave_stone', 'cliff_cave_rock', 'cliff_steps_rock', 'ground_riverStraight', 'ground_riverEnd', 'crops_cornStageC', 'statue_obelisk', 'stone_largeB',
  // Q246: the village floor
  'path_wood', 'path_woodCorner', 'path_woodEnd',
  // Q272: the stump a felled tree leaves
  'stump_round',
  // Q277: the village dressing (spare pot, bench logs, shore canoe)
  'pot_large', 'log', 'canoe',
  // Q291: the beds (a bed in each house, a floor mat round the camp fire)
  'bed', 'bed_floor',
  // Q292: the gardens (crop stages, the dirt row they grow in, a fence with a gate, the harvest carried by the villagers)
  'crops_cornStageA', 'crops_cornStageB', 'crops_cornStageD', 'crops_wheatStageA', 'crops_wheatStageB', 'crops_dirtRow', 'fence_corner', 'fence_gate', 'crop_pumpkin', 'crop_carrot',
]

// Watercraft Pack models (Q213 traffic): copied as water/<name>.glb with their OWN water/Textures/colormap.png (it is not the pirate kit's colormap; names such as ship-large exist in both kits).
const WATER_MODELS = ['ship-cargo-a', 'ship-cargo-b', 'boat-tow-a', 'boat-tug-a', 'ship-ocean-liner', 'ship-ocean-liner-small', 'ship-small-ghost', 'boat-row-small', 'boat-speed-a', 'boat-fishing-small', 'boat-sail-a', 'cargo-container-a', 'cargo-pile-a']

// Mini Characters pack (Q274): copied as chars/<name>.glb with their OWN chars/Textures/colormap.png (rigged, 32 animations each). The crew on the vessels (src/sim/crew.ts) and the player's crew; weapon-sword is held, shield-round is carried.
// Mini Shop kit (Q277): copied as shop/<name>.glb with its OWN shop/Textures/colormap.png. The village stalls' displays and the dockers' hand truck.
const SHOP_MODELS = ['display-fruit', 'display-bread', 'hand-truck']

// Mini Arena (Q286: the rock villages): copied as arena/<name>.glb with its OWN arena/Textures/colormap.png. Blocks and stairs are the outcrop's terraces; the rest is dressing (trees, columns, walls, banners, a statue).
const ARENA_MODELS = ['block', 'stairs', 'stairs-corner', 'stairs-corner-inner', 'floor-detail', 'column', 'column-damaged', 'wall', 'wall-corner', 'banner', 'statue', 'tree', 'bricks', 'weapon-rack']

// Mini Forest (Q289: the forest regions, src/sim/forests.ts): copied as forest/<name>.glb with its OWN forest/Textures/colormap.png.
const FOREST_MODELS = ['tree', 'tree-high', 'rocks-high', 'rocks-low', 'rocks-ramp', 'stones', 'patch-grass', 'plant', 'platform', 'building-platform', 'building-roof', 'ladder', 'bridge', 'flag', 'fence']

// Cube Pets 1.0 (Q261: the animals, src/sim/animals.ts): copied as animals/<name>.glb with their OWN animals/Textures/colormap.png. Not skinned: node hierarchies with node animations (static, idle, walk, run, eat, dance, gesture-positive, gesture-negative).
const ANIMAL_MODELS = ['animal-cow', 'animal-deer', 'animal-lion', 'animal-tiger', 'animal-fish']

// Train Kit 1.1 (Q260: the Ridge Line, src/sim/rails.ts, src/sim/trains.ts): copied as train/<name>.glb with their OWN train/Textures/colormap.png. The bullet express (nose a at both ends, a turned round; middle b; c has no nose and is shipped but not drawn), the diesel and four wagons; the steam locomotive and passenger coach are shipped for the steam option (open question 2) and not drawn yet.
const TRAIN_MODELS = ['train-electric-bullet-a', 'train-electric-bullet-b', 'train-electric-bullet-c', 'train-diesel-a', 'train-carriage-container-red', 'train-carriage-container-green', 'train-carriage-wood', 'train-carriage-tank', 'train-locomotive-a', 'train-locomotive-passenger-a']

const CHARS = ['character-male-a', 'character-male-b', 'character-male-c', 'character-male-d', 'character-male-e', 'character-male-f', 'character-female-a', 'character-female-b', 'character-female-c', 'character-female-d', 'character-worker', 'character-knight', 'weapon-sword', 'shield-round']

mkdirSync('public/assets/models', { recursive: true })
mkdirSync('public/assets/licenses', { recursive: true })
for (const m of MODELS) {
  const from = join(PIRATE, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/${m}.glb`)
}
for (const m of NATURE_MODELS) {
  const from = join(NATURE, 'Models/GLTF format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/nature-${m}.glb`)
}
copyFileSync(join(NATURE, 'License.txt'), 'public/assets/licenses/kenney-nature-kit.txt')
mkdirSync('public/assets/models/water/Textures', { recursive: true })
for (const m of WATER_MODELS) {
  const from = join(WATER, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/water/${m}.glb`)
}
copyFileSync(join(WATER, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/water/Textures/colormap.png')
copyFileSync(join(WATER, 'License.txt'), 'public/assets/licenses/kenney-watercraft-pack.txt')
mkdirSync('public/assets/models/shop/Textures', { recursive: true })
for (const m of SHOP_MODELS) {
  const from = join(SHOP, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/shop/${m}.glb`)
}
copyFileSync(join(SHOP, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/shop/Textures/colormap.png')
copyFileSync(join(SHOP, 'License.txt'), 'public/assets/licenses/kenney-mini-shop.txt')
mkdirSync('public/assets/models/chars/Textures', { recursive: true })
for (const m of CHARS) {
  const from = join(CHARS_PACK, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/chars/${m}.glb`)
}
copyFileSync(join(CHARS_PACK, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/chars/Textures/colormap.png')
copyFileSync(join(CHARS_PACK, 'License.txt'), 'public/assets/licenses/kenney-mini-characters.txt')
mkdirSync('public/assets/models/arena/Textures', { recursive: true })
for (const m of ARENA_MODELS) {
  const from = join(ARENA, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/arena/${m}.glb`)
}
copyFileSync(join(ARENA, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/arena/Textures/colormap.png')
copyFileSync(join(ARENA, 'License.txt'), 'public/assets/licenses/kenney-mini-arena.txt')
mkdirSync('public/assets/models/forest/Textures', { recursive: true })
for (const m of FOREST_MODELS) {
  const from = join(FOREST, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/forest/${m}.glb`)
}
copyFileSync(join(FOREST, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/forest/Textures/colormap.png')
copyFileSync(join(FOREST, 'License.txt'), 'public/assets/licenses/kenney-mini-forest.txt')
mkdirSync('public/assets/models/animals/Textures', { recursive: true })
for (const m of ANIMAL_MODELS) {
  const from = join(PETS, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/animals/${m}.glb`)
}
copyFileSync(join(PETS, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/animals/Textures/colormap.png')
copyFileSync(join(PETS, 'License.txt'), 'public/assets/licenses/kenney-cube-pets.txt')
mkdirSync('public/assets/models/train/Textures', { recursive: true })
for (const m of TRAIN_MODELS) {
  const from = join(TRAINS, 'Models/GLB format', `${m}.glb`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/models/train/${m}.glb`)
}
copyFileSync(join(TRAINS, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/train/Textures/colormap.png')
copyFileSync(join(TRAINS, 'License.txt'), 'public/assets/licenses/kenney-train-kit.txt')
mkdirSync('public/assets/models/Textures', { recursive: true })
// The .glb files reference Textures/colormap.png beside them.
copyFileSync(join(PIRATE, 'Models/GLB format/Textures/colormap.png'), 'public/assets/models/Textures/colormap.png')
copyFileSync(join(PIRATE, 'License.txt'), 'public/assets/licenses/kenney-pirate-kit.txt')

// Input glyphs: every 'name.png' listed in src/ui/glyphs.ts, found in the Kenney Input Prompts pack.
const PROMPTS = join(KENNEY, 'kenney_input-prompts_1.5')
const GLYPHS = [...new Set([...readFileSync('src/ui/glyphs.ts', 'utf8').matchAll(/'((?:playstation|xbox|switch|keyboard|mouse)[a-z0-9_]*\.png)'/g)].map((m) => m[1]))]
// The d-pad pictures with one arm lit are built from a template in glyphs.ts, so list them here.
for (const p of ['playstation', 'xbox', 'switch']) for (const d of ['up', 'down', 'left', 'right']) GLYPHS.push(`${p}_dpad_${d}.png`)
mkdirSync('public/assets/ui', { recursive: true })
for (const g of GLYPHS) {
  const from = ['PlayStation Series', 'Xbox Series', 'Nintendo Switch', 'Keyboard & Mouse'].map((d) => join(PROMPTS, d, 'Default', g)).find(existsSync)
  if (!from) throw new Error(`missing glyph ${g}`)
  copyFileSync(from, `public/assets/ui/${g}`)
}
copyFileSync(join(PROMPTS, 'License.txt'), 'public/assets/licenses/kenney-input-prompts.txt')

writeFileSync('docs/art-provenance.md', `# Art provenance

Generated by \`tools/copy-assets.mjs\` (do not edit by hand).

## Kenney Pirate Kit 2.1 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-pirate-kit.txt\`.
Source: \`kenney_pirate-kit/Models/GLB format/\`. Files used (${MODELS.length}), in \`public/assets/models/\`:

${MODELS.map((m) => `- ${m}.glb`).join('\n')}

## Kenney Nature Kit (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-nature-kit.txt\`.
Source: \`kenney_nature-kit/Models/GLTF format/\`, each copied as \`nature-<name>.glb\` (no texture: colours come from the glTF materials). Files used (${NATURE_MODELS.length}), in \`public/assets/models/\`:

${NATURE_MODELS.map((m) => `- nature-${m}.glb`).join('\n')}

## Kenney Watercraft Pack 2.1 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-watercraft-pack.txt\`.
Source: \`kenney_watercraft-pack/Models/GLB format/\`, each copied as \`water/<name>.glb\` beside its own \`water/Textures/colormap.png\` (a different colormap from the pirate kit's). Files used (${WATER_MODELS.length}), in \`public/assets/models/water/\`:

${WATER_MODELS.map((m) => `- water/${m}.glb`).join('\n')}

## Kenney Mini Shop 2.1 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-mini-shop.txt\`.
Source: \`kenney_mini-shop_2.1/Models/GLB format/\`, each copied as \`shop/<name>.glb\` beside its own \`shop/Textures/colormap.png\`. Files used (${SHOP_MODELS.length}), in \`public/assets/models/shop/\`:

${SHOP_MODELS.map((m) => `- shop/${m}.glb`).join('\n')}

## Kenney Mini Characters (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-mini-characters.txt\`.
Source: \`kenney_mini-characters/Models/GLB format/\`, each copied as \`chars/<name>.glb\` beside its own \`chars/Textures/colormap.png\` (rigged, 32 animations). Files used (${CHARS.length}), in \`public/assets/models/chars/\`:

${CHARS.map((m) => `- chars/${m}.glb`).join('\n')}

## Kenney Mini Arena (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-mini-arena.txt\`.
Source: \`kenney_mini-arena/Models/GLB format/\`, each copied as \`arena/<name>.glb\` beside its own \`arena/Textures/colormap.png\`. The rock villages' terraces and dressing (Q286). Files used (${ARENA_MODELS.length}), in \`public/assets/models/arena/\`:

${ARENA_MODELS.map((m) => `- arena/${m}.glb`).join('\n')}

## Kenney Mini Forest 1.0 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-mini-forest.txt\`.
Source: \`kenney_mini-forest_1.0/Models/GLB format/\`, each copied as \`forest/<name>.glb\` beside its own \`forest/Textures/colormap.png\`. For the forest regions (Q289, \`src/sim/forests.ts\`: trees, tree-high, rocks-high, rocks-low, stones, patch-grass, plant, building-platform, building-roof, ladder, bridge, flag are drawn; platform, rocks-ramp and fence are copied but not used yet). Files shipped (${FOREST_MODELS.length}), in \`public/assets/models/forest/\`:

${FOREST_MODELS.map((m) => `- forest/${m}.glb`).join('\n')}

## Kenney Cube Pets 1.0 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-cube-pets.txt\`.
Source: \`kenney_cube-pets_1.0/Models/GLB format/\`, each copied as \`animals/<name>.glb\` beside its own \`animals/Textures/colormap.png\`. The animals (Q261, \`src/sim/animals.ts\`, \`src/sim/sandfish.ts\`): cows and deer graze, lions and tigers hunt and fight, the fish are the sand fish. Not skinned: node hierarchies with node animations. Files used (${ANIMAL_MODELS.length}), in \`public/assets/models/animals/\`:

${ANIMAL_MODELS.map((m) => `- animals/${m}.glb`).join('\n')}

## Kenney Train Kit 1.1 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-train-kit.txt\`.
Source: \`kenney_train-kit/Models/GLB format/\`, each copied as \`train/<name>.glb\` beside its own \`train/Textures/colormap.png\`. The Ridge Line (Q260, \`src/sim/rails.ts\`, \`src/sim/trains.ts\`; no rail pieces are used: the trains ride the dunes): the bullet express (nose car a at both ends, middle car b; c has no nose) and the diesel freight with four wagons (bullet-c, the steam locomotive and the passenger coach are copied, not drawn yet). Files used (${TRAIN_MODELS.length}), in \`public/assets/models/train/\`:

${TRAIN_MODELS.map((m) => `- train/${m}.glb`).join('\n')}

## Kenney Input Prompts 1.5 (CC0 1.0)
License: \`public/assets/licenses/kenney-input-prompts.txt\`. Source: \`PlayStation Series\`, \`Xbox Series\`, \`Nintendo Switch\` and \`Keyboard & Mouse\` (each \`Default/\`). Files used (${GLYPHS.length}), in \`public/assets/ui/\`:

${GLYPHS.map((g) => `- ${g}`).join('\n')}

## Controller line drawings (CC BY 4.0, NOT CC0: attribution required)
\`public/assets/controller-art/padart-{playstation,xbox,nintendo}.png\`: "Controller style 5 / 1 / 3" by xUMR (https://opengameart.org/users/xumr), licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Copied from the Explodorama project, where they were scaled to 1200 px wide and trimmed (otherwise unchanged); the button positions in \`src/input/padLayouts.ts\` were measured by eye. Full note: \`public/assets/controller-art/LICENSE.txt\`. Credit them wherever the game is published (README, itch page).

Terrain, sky, tornado, sand, fog, particles and audio are procedural (no third-party assets).
`)
console.log(`copied ${MODELS.length} + ${NATURE_MODELS.length} + ${WATER_MODELS.length} + ${CHARS.length} + ${SHOP_MODELS.length} + ${ARENA_MODELS.length} + ${FOREST_MODELS.length} + ${ANIMAL_MODELS.length} + ${TRAIN_MODELS.length} models, ${GLYPHS.length} glyphs`)
