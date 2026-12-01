// Copies the Kenney files the game uses into public/assets/ from ~/code/kenney, by manifest,
// and writes docs/art-provenance.md. Run: npm run assets. Only listed files are shipped.
import { copyFileSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { decodePng, encodePng } from './pngRgba.mjs'

const KENNEY = process.env.KENNEY_DIR ?? join(homedir(), 'code/kenney')
const PIRATE = join(KENNEY, 'kenney_pirate-kit')
const NATURE = join(KENNEY, 'kenney_nature-kit')
const WATER = join(KENNEY, 'kenney_watercraft-pack')
const SHOP = join(KENNEY, 'kenney_mini-shop_2.1')
const CHARS_PACK = join(KENNEY, 'kenney_mini-characters')
const ARENA = join(KENNEY, 'kenney_mini-arena')
const FOREST = join(KENNEY, 'kenney_mini-forest_1.0')
const PETS = join(KENNEY, 'kenney_cube-pets_1.0')
const RPG = join(KENNEY, 'kenney_ui-pack-rpg-expansion')
const UIKIT = join(KENNEY, 'kenney_ui-pack')
const BOARD_ICONS = join(KENNEY, 'kenney_board-game-icons')
const GAME_ICONS = join(KENNEY, 'kenney_game-icons')

// Sail logos (Q366): white icons, tinted in the game. Keep in step with LOGO_ICONS in src/sim/logos.ts (test/logos.test.ts checks every file is here).
const LOGO_BOARD = ['crown_a', 'shield', 'sword', 'bow', 'campfire', 'flag_triangle', 'structure_tower', 'structure_church', 'resource_wheat', 'resource_apple', 'resource_lumber', 'suit_hearts', 'suit_spades', 'suit_clubs', 'suit_diamonds', 'chess_knight', 'hourglass', 'pouch', 'flask_full', 'book_open']
const LOGO_GAME = ['star', 'gear', 'trophy', 'target', 'musicOn']
// Q433: the UI's picture icons (map, minimap, legend, battle, touch buttons, loading screen) in place of code-drawn shapes. Keep in step with ICON_FILES in
// src/ui/icons.ts (test/icons.test.ts checks every file is here). Copied to public/assets/ui-icons/.
const ICON_BOARD = ['structure_house', 'pawn', 'structure_wall', 'structure_tower', 'flag_triangle', 'flag_square', 'direction_n', 'award', 'shield', 'exploding', 'pawns', 'suit_diamonds', 'chess_queen']
const ICON_GAME = ['arrowUp', 'up', 'warning', 'pause', 'audioOn', 'audioOff']
const ICON_CROSSHAIR = ['crosshair036']
const ICON_SHOOTER = ['bolt_gold']
const ICON_CURSOR = ['steps'] // (Pavel 2026-11-20: the speed bar's thumb is the footsteps icon)
const CROSSHAIR = join(KENNEY, 'kenney_crosshair-pack')
const SHOOTER = join(KENNEY, 'kenney_space-shooter-remastered')
const CURSOR = join(KENNEY, 'kenney_cursor-pack')
// Q709 (Pavel 2026-11-25): the touch buttons and the steer stick from Kenney Mobile Controls (CC0; the pack has no kenney_ prefix). Copied as mc_<style>_<name> (the styles share file names).
const MOBILE = join(KENNEY, 'mobile-controls-1')
const ICON_MOBILE = ['mc_a_button_circle', 'mc_hl_button_circle_highlight', 'mc_a_joystick_circle_pad_d', 'mc_a_joystick_circle_nub_a']
const MOBILE_DIR = { a: 'Style A', hl: 'Highlights A' }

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

// Watercraft Pack models (Q213 traffic; Q239: the race courses' gate, finish gate, flag buoy and standing arrow; Q317: the trains are made of them too: the houseboats a-d, ship-cargo-a/b/c (ship-cargo-c is also the express's ferry), the tugs, the tow barge, containers, piles and the couplings' buoy): copied as water/<name>.glb with their OWN water/Textures/colormap.png (it is not the pirate kit's colormap; names such as ship-large exist in both kits).
const WATER_MODELS = ['ship-cargo-a', 'ship-cargo-b', 'boat-tow-a', 'boat-tug-a', 'ship-ocean-liner', 'ship-ocean-liner-small', 'ship-small-ghost', 'boat-row-small', 'boat-speed-a', 'boat-fishing-small', 'boat-sail-a', 'cargo-container-a', 'cargo-pile-a', 'boat-house-a', 'boat-house-b', 'boat-house-c', 'boat-house-d', 'ship-cargo-c', 'boat-tug-b', 'boat-tug-c', 'cargo-container-b', 'cargo-container-c', 'buoy', 'gate', 'gate-finish', 'arrow-standing']

// Mini Characters pack (Q274): copied as chars/<name>.glb with their OWN chars/Textures/colormap.png (rigged, 32 animations each). The crew on the vessels (src/sim/crew.ts) and the player's crew; weapon-sword is held, shield-round is carried.
// Mini Shop kit (Q277): copied as shop/<name>.glb with its OWN shop/Textures/colormap.png. The village stalls' displays and the dockers' hand truck.
const SHOP_MODELS = ['display-fruit', 'display-bread', 'hand-truck']

// Mini Arena (Q286: the rock villages): copied as arena/<name>.glb with its OWN arena/Textures/colormap.png. Blocks and stairs are the outcrop's terraces; the rest is dressing (trees, columns, walls, banners, a statue; Q802: the trophy, found by photographing it).
const ARENA_MODELS = ['block', 'stairs', 'stairs-corner', 'stairs-corner-inner', 'floor-detail', 'column', 'column-damaged', 'wall', 'wall-corner', 'banner', 'statue', 'tree', 'bricks', 'weapon-rack', 'trophy']

// Mini Forest (Q289: the forest regions, src/sim/forests.ts): copied as forest/<name>.glb with its OWN forest/Textures/colormap.png.
const FOREST_MODELS = ['tree', 'tree-high', 'rocks-high', 'rocks-low', 'rocks-ramp', 'stones', 'patch-grass', 'plant', 'platform', 'building-platform', 'building-roof', 'ladder', 'bridge', 'flag', 'fence']

// Cube Pets 1.0 (Q261: the animals, src/sim/animals.ts): copied as animals/<name>.glb with their OWN animals/Textures/colormap.png. Not skinned: node hierarchies with node animations (static, idle, walk, run, eat, dance, gesture-positive, gesture-negative).
const ANIMAL_MODELS = ['animal-cow', 'animal-deer', 'animal-lion', 'animal-tiger', 'animal-fish', 'animal-cat']
// Q660 S2: CHUBS (Harold's cat, orange and white) = the same cat glb with its OWN recoloured colormap (animals/Textures/colormap-chubs.png): the colormap is vertical gradient strips 32 px wide; the cat uses strip 13 (x 416-447, rows 384+: its grey-purple body), strip 15 (x 480-511, rows 384+: the dark parts) and strip 1 (x 32-63, rows 256-383: the light parts); the eyes (strip 15, rows 256-350) stay. A derived work of a CC0 asset.
const CHUBS_GLB = 'animal-cat-chubs'

const CHARS = ['character-male-a', 'character-male-b', 'character-male-c', 'character-male-d', 'character-male-e', 'character-male-f', 'character-female-a', 'character-female-b', 'character-female-c', 'character-female-d', 'character-worker', 'character-knight', 'weapon-sword', 'weapon-spear', 'shield-round']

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
copyFileSync('node_modules/littlejsengine/LICENSE', 'public/assets/licenses/littlejs.txt') // MIT: the notice ships with the bundled engine (Q352)
// Apache-2.0: the licence text ships with the bundled live-music synth (Q349 S2); the package's own copy is the unfilled template, so the owner and the packages are named in a header
writeFileSync('public/assets/licenses/spessasynth.txt', `spessasynth_lib and spessasynth_core, by spessasus (https://github.com/spessasus/spessasynth_lib), Apache License 2.0 (the packages ship no NOTICE file).\nThe soundfont synth and MIDI sequencer of the live music (src/audio/liveMusic.ts), bundled into the build.\n\n${readFileSync('node_modules/spessasynth_lib/LICENSE', 'utf8')}`)
// MIT: FluidR3_GM, the source of the area instruments of the music (Q350: public/assets/music/instruments.sf3 and the recorded .harp / .choir / .flute / .oboe versions); the notice must stay with copies, so the text ships (from the Debian package fluid-soundfont-gm 3.1-6's copyright file)
writeFileSync('public/assets/licenses/fluidr3.txt', `FluidR3_GM (harp, choir, flute and oboe of the regional music: public/assets/music/instruments.sf3 and the <piece>.harp / .choir / .flute / .oboe .ogg recordings, made with tools/music/make-instruments.mjs and tools/music/render-area.sh).\nCopyright 2000-2002, 2008 Frank Wen <getfrank@gmail.com>\nCopyright 2008 Toby Smithe\nMIT License (as in the Debian package fluid-soundfont-gm 3.1-6, usr/share/doc/fluid-soundfont-gm/copyright):\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.\n`)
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
{ // Chubs: the cat's glb pointing at the recoloured colormap (and with white socks: the four legs' UVs sit on the light strip), and the colormap
  const g = readFileSync(join(PETS, 'Models/GLB format/animal-cat.glb')), jl = g.readUInt32LE(12), j = JSON.parse(g.subarray(20, 20 + jl).toString('utf8')), binOff = 20 + jl + 8, bin = Buffer.from(g.subarray(binOff))
  j.images[0].uri = 'Textures/colormap-chubs.png'
  const uvOf = (mi) => j.meshes[mi].primitives.map((pr) => pr.attributes.TEXCOORD_0)
  const legs = new Set(), others = new Set()
  j.nodes.forEach((n) => { if (n.mesh !== undefined) for (const a of uvOf(n.mesh)) (n.name.startsWith('leg') ? legs : others).add(a) })
  for (const a of legs) {
    if (others.has(a)) throw new Error('Chubs: a leg shares its UVs with another part')
    const acc = j.accessors[a], bv = j.bufferViews[acc.bufferView], off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0), stride = bv.byteStride ?? 8
    for (let i = 0; i < acc.count; i++) { bin.writeFloatLE(48.5 / 512, off + i * stride); bin.writeFloatLE(340.5 / 512, off + i * stride + 4) } // (a light cell of strip 1: white after the recolour below)
    acc.min = [48.5 / 512, 340.5 / 512]; acc.max = [48.5 / 512, 340.5 / 512]
  }
  let json = JSON.stringify(j)
  while (Buffer.byteLength(json) % 4) json += ' '
  const jb = Buffer.from(json), head = Buffer.alloc(20)
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + jb.length + 8 + bin.length, 8); head.writeUInt32LE(jb.length, 12); head.write('JSON', 16, 'latin1')
  const binHead = Buffer.alloc(8); binHead.writeUInt32LE(bin.length, 0); binHead.write('BIN\0', 4, 'latin1')
  writeFileSync(`public/assets/models/animals/${CHUBS_GLB}.glb`, Buffer.concat([head, jb, binHead, bin]))
  const img = decodePng(readFileSync(join(PETS, 'Models/GLB format/Textures/colormap.png')))
  const tint = (x0, x1, y0, y1, f) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * img.w + x) * 4, l = (img.px[i] + img.px[i + 1] + img.px[i + 2]) / 3, [r, gr, b] = f(l); img.px[i] = r; img.px[i + 1] = gr; img.px[i + 2] = b } }
  const k = (l, lo, hi, a, b) => Math.max(lo, Math.min(hi, (l - a) / b))
  tint(416, 448, 384, 512, (l) => { const m = 0.55 + 0.6 * k(l, 0, 1, 90, 45); return [Math.min(255, 240 * m), Math.min(255, 140 * m), Math.min(255, 50 * m)] }) // the body: orange, shaded like the original
  tint(480, 512, 384, 512, (l) => { const m = 0.6 + 0.5 * k(l, 0, 1, 55, 30); return [Math.min(255, 150 * m), Math.min(255, 78 * m), Math.min(255, 32 * m)] }) // the dark parts: brown
  tint(32, 64, 256, 384, (l) => { const m = 0.86 + 0.14 * k(l, 0, 1, 120, 70); return [250 * m, 248 * m, 246 * m] }) // the light parts: white
  writeFileSync('public/assets/models/animals/Textures/colormap-chubs.png', encodePng(img))
}
copyFileSync(join(PETS, 'License.txt'), 'public/assets/licenses/kenney-cube-pets.txt')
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

// UI toolkit (Q296): the menu skins. RPG_UI = Kenney UI Pack RPG Expansion (PNG/<f>.png -> ui-rpg/<f>.png); UI_KIT = Kenney UI Pack (PNG/<Colour>/Default/<f>.png -> ui-kit/<colour>-<f>.png). Used through src/ui/uiSprites.ts. Font: Kenney Future (menu text only).
const RPG_UI = [
  'panel_brown', 'panelInset_beige', 'panelInset_brown', 'buttonLong_brown', 'buttonLong_beige', 'buttonLong_brown_pressed', 'buttonLong_grey',
  'buttonSquare_brown', 'buttonSquare_beige', 'buttonSquare_brown_pressed', 'arrowBeige_right', 'buttonRound_brown', 'iconCross_beige',
  'barBack_horizontalLeft', 'barBack_horizontalMid', 'barBack_horizontalRight', 'barRed_horizontalLeft', 'barRed_horizontalMid', 'barRed_horizontalRight',
  'barGreen_horizontalLeft', 'barGreen_horizontalMid', 'barGreen_horizontalRight', 'barYellow_horizontalLeft', 'barYellow_horizontalMid', 'barYellow_horizontalRight',
  'iconCheck_bronze', 'iconCircle_brown', 'iconCross_brown', 'cursorSword_gold',
]
const UI_KIT = [
  'Grey/button_square_depth_flat', 'Extra/input_rectangle', 'Yellow/button_rectangle_depth_flat', 'Red/button_rectangle_depth_flat',
  'Grey/arrow_basic_w_small', 'Grey/arrow_basic_e_small', 'Grey/arrow_basic_n_small', 'Grey/arrow_basic_s_small', 'Yellow/check_square_color_checkmark', 'Grey/check_square_grey', 'Grey/slide_horizontal_grey',
  'Yellow/slide_horizontal_color', 'Yellow/slide_hangle', 'Grey/slide_horizontal_grey_section', 'Yellow/slide_horizontal_color_section', 'Extra/divider', // (Q527: the menu in the game's own gold and sand: the pack's yellow set, tinted sand in the drawing)
]
// Menu sounds (Q296 phase 6): Kenney UI Pack Sounds/<from>.ogg -> public/assets/sounds/<to>.ogg (src/audio/uiSounds.ts names them).
const UI_SOUNDS = [['tap-a', 'ui-move'], ['click-a', 'ui-select'], ['click-b', 'ui-back'], ['switch-a', 'ui-toggle']]
mkdirSync('public/assets/sounds', { recursive: true })
for (const [from, to] of UI_SOUNDS) {
  const f = join(UIKIT, 'Sounds', `${from}.ogg`)
  if (!existsSync(f)) throw new Error(`missing ${f}`)
  copyFileSync(f, `public/assets/sounds/${to}.ogg`)
  // the same clip as AAC (.m4a) for older iOS Safari, which cannot decode Ogg Vorbis: macOS's afconvert reads the Vorbis; where it is missing the committed .m4a files stay as they are
  if (existsSync(`public/assets/sounds/${to}.m4a`)) continue // (already converted: re-encoding rewrites the same clip with different bytes and churns git)
  const r = spawnSync('afconvert', ['-f', 'm4af', '-d', 'aac', f, `public/assets/sounds/${to}.m4a`], { stdio: 'ignore' })
  if (r.status !== 0 && !existsSync(`public/assets/sounds/${to}.m4a`)) console.warn(`no .m4a for ${to} (afconvert missing): old iOS Safari will play no menu sounds`)
}
mkdirSync('public/assets/ui-rpg', { recursive: true })
mkdirSync('public/assets/ui-kit', { recursive: true })
for (const f of RPG_UI) {
  const from = join(RPG, 'PNG', `${f}.png`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/ui-rpg/${f}.png`)
}
const kitName = (f) => { const [c, n] = f.split('/'); return `${c.toLowerCase()}-${n}` }
for (const f of UI_KIT) {
  const [c, n] = f.split('/')
  const from = join(UIKIT, 'PNG', c, 'Default', `${n}.png`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  copyFileSync(from, `public/assets/ui-kit/${kitName(f)}.png`)
}
copyFileSync(join(RPG, 'license.txt'), 'public/assets/licenses/kenney-ui-pack-rpg-expansion.txt')
copyFileSync(join(UIKIT, 'License.txt'), 'public/assets/licenses/kenney-ui-pack.txt')
mkdirSync('public/assets/logos', { recursive: true })
for (const n of LOGO_BOARD) copyFileSync(join(BOARD_ICONS, 'PNG', 'Double (128px)', `${n}.png`), `public/assets/logos/${n}.png`)
for (const n of LOGO_GAME) copyFileSync(join(GAME_ICONS, 'PNG', 'White', '2x', `${n}.png`), `public/assets/logos/${n}.png`)
copyFileSync(join(BOARD_ICONS, 'License.txt'), 'public/assets/licenses/kenney-board-game-icons.txt')
copyFileSync(join(GAME_ICONS, 'license.txt'), 'public/assets/licenses/kenney-game-icons.txt')
// Q412: the coin icon (Kenney New Platformer Pack, Sprites/Tiles/Default/hud_coin.png -> ui-icons/coin.png), drawn in text where coins are named (src/ui/kit.ts).
const PLATFORMER = join(KENNEY, 'kenney_new-platformer-pack-1.1')
mkdirSync('public/assets/ui-icons', { recursive: true })
copyFileSync(join(PLATFORMER, 'Sprites', 'Tiles', 'Default', 'hud_coin.png'), 'public/assets/ui-icons/coin.png')
copyFileSync(join(PLATFORMER, 'License.txt'), 'public/assets/licenses/kenney-new-platformer-pack.txt')
for (const n of ICON_BOARD) copyFileSync(join(BOARD_ICONS, 'PNG', 'Double (128px)', `${n}.png`), `public/assets/ui-icons/${n}.png`)
copyFileSync(join(BOARD_ICONS, 'PNG', 'Double (128px)', 'resource_lumber.png'), 'public/assets/ui-icons/lumber.png') // Q493: the lumber icon drawn in text (src/ui/kit.ts), the same picture as the sail logo
for (const n of ICON_GAME) copyFileSync(join(GAME_ICONS, 'PNG', 'White', '2x', `${n}.png`), `public/assets/ui-icons/${n}.png`)
for (const n of ICON_CROSSHAIR) copyFileSync(join(CROSSHAIR, 'PNG', 'White Retina', `${n}.png`), `public/assets/ui-icons/${n}.png`)
for (const n of ICON_SHOOTER) copyFileSync(join(SHOOTER, 'PNG', 'Power-ups', `${n}.png`), `public/assets/ui-icons/${n}.png`)
for (const n of ICON_CURSOR) copyFileSync(join(CURSOR, 'PNG', 'Basic', 'Double', `${n}.png`), `public/assets/ui-icons/${n}.png`)
copyFileSync(join(CURSOR, 'License.txt'), 'public/assets/licenses/kenney-cursor-pack.txt')
for (const n of ICON_MOBILE) { const [, style, ...rest] = n.split('_'); copyFileSync(join(MOBILE, 'Sprites', MOBILE_DIR[style], 'Large (2×)', `${rest.join('_')}.png`), `public/assets/ui-icons/${n}.png`) }
copyFileSync(join(MOBILE, 'License.txt'), 'public/assets/licenses/kenney-mobile-controls.txt')
copyFileSync(join(CROSSHAIR, 'License.txt'), 'public/assets/licenses/kenney-crosshair-pack.txt')
copyFileSync(join(SHOOTER, 'License.txt'), 'public/assets/licenses/kenney-space-shooter-remastered.txt')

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

## Almanac pictures (renders of CC0 art)
The Almanac's pictures (\`assets/almanac/<id>.jpg\` in the build, baked into the git-ignored \`.almanac/\` by \`tools/bake-almanac.mjs\` at build time) are screenshots of the game itself, so they show only the game's own models: the CC0 Kenney kits and characters listed in this file. No other source.

## Speaker portraits (renders of CC0 art)
The images in \`public/assets/portraits/\` are renders of the CC0 Kenney Mini Characters below (idle, emote-yes and emote-no clips, front view), made by \`tools/bake-portraits.mjs\` (studio page \`tools/portrait-studio.html\`). No other source.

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
Source: \`kenney_cube-pets_1.0/Models/GLB format/\`, each copied as \`animals/<name>.glb\` beside its own \`animals/Textures/colormap.png\`. The animals (Q261, \`src/sim/animals.ts\`, \`src/sim/sandfish.ts\`): cows and deer graze, lions and tigers hunt and fight, the fish are the sand fish; the cat is the HOUSE CAT of the villages (Q660 S2, \`src/sim/pets.ts\`). Not skinned: node hierarchies with node animations. **Chubs** (Harold's cat): \`animals/animal-cat-chubs.glb\` is a DERIVED copy of \`animal-cat.glb\` (CC0 allows it) that points at its own recoloured colormap \`animals/Textures/colormap-chubs.png\` (the body strip orange, the light parts white, the dark parts brown, the four legs white socks; made by \`tools/copy-assets.mjs\` with \`tools/pngRgba.mjs\`). Files used (${ANIMAL_MODELS.length + 1}), in \`public/assets/models/animals/\`:

${[...ANIMAL_MODELS, CHUBS_GLB].map((m) => `- animals/${m}.glb`).join('\n')}

## Kenney UI Pack - RPG Expansion (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-ui-pack-rpg-expansion.txt\`.
Source: \`kenney_ui-pack-rpg-expansion/PNG/\`, copied to \`public/assets/ui-rpg/\`. The in-game menu skin (Q296, \`src/ui/uiSprites.ts\`, \`src/ui/kit.ts\`). Files used (${RPG_UI.length}):

${RPG_UI.map((f) => `- ${f}.png`).join('\n')}

## Kenney UI Pack (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-ui-pack.txt\`.
Source: \`kenney_ui-pack/PNG/<Colour>/Default/\`, each copied as \`ui-kit/<colour>-<name>.png\` (the second menu theme, Q296). (Its font Kenney Future was the menu font until 2026-11-16; it has capitals only and is no longer shipped.) Files used (${UI_KIT.length}):

${UI_KIT.map((f) => `- ${f}.png`).join('\n')}

Menu sounds, from \`kenney_ui-pack/Sounds/\` into \`public/assets/sounds/\` (played by \`src/audio/uiSounds.ts\` / \`engine.ts\`):

${UI_SOUNDS.map(([f, t]) => `- ${f}.ogg as ${t}.ogg (and ${t}.m4a, the same clip converted to AAC with macOS afconvert, for iOS Safari versions that cannot decode Ogg Vorbis)`).join('\n')}

## Kenney New Platformer Pack 1.1 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-new-platformer-pack.txt\`.
Source: \`kenney_new-platformer-pack-1.1/Sprites/Tiles/Default/\`. Files used (1):

- hud_coin.png, copied as \`ui-icons/coin.png\`: the coin icon drawn in place of the word "coins" (Q412, \`src/ui/kit.ts\`)

## Kenney Board Game Icons and Game Icons (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). Licenses: \`public/assets/licenses/kenney-board-game-icons.txt\`, \`public/assets/licenses/kenney-game-icons.txt\`.
The sail logos (Q366, \`src/sim/logos.ts\`, \`src/render/logos.ts\`): white icons, tinted in the game, copied to \`public/assets/logos/\`. From \`kenney_board-game-icons/PNG/Double (128px)/\` (${LOGO_BOARD.length}): ${LOGO_BOARD.join(', ')}. From \`kenney_game-icons/PNG/White/2x/\` (${LOGO_GAME.length}, 100 px): ${LOGO_GAME.join(', ')}.

The UI's picture icons (Q433, \`src/ui/icons.ts\`: map, minimap and legend marks, battle stat icons and Actions, touch Pause button, the loading screen's sail; white icons tinted in the game, some with a drawn dark outline), copied to \`public/assets/ui-icons/\`. From \`kenney_board-game-icons/PNG/Double (128px)/\` (${ICON_BOARD.length}): ${ICON_BOARD.join(', ')}. From \`kenney_game-icons/PNG/White/2x/\` (${ICON_GAME.length}): ${ICON_GAME.join(', ')}. Also \`resource_lumber\` again, copied as \`ui-icons/lumber.png\` (Q493: the lumber icon drawn in text in place of the word "lumber", tinted with the text's colour: toasts, the Inventory row, the village list's lumber line; \`src/ui/kit.ts\`).

## Kenney Crosshair Pack and Space Shooter Remastered (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). Licenses: \`public/assets/licenses/kenney-crosshair-pack.txt\`, \`public/assets/licenses/kenney-space-shooter-remastered.txt\`.
Copied to \`public/assets/ui-icons/\` (Q433, \`src/ui/icons.ts\`): from \`kenney_crosshair-pack/PNG/White Retina/\`: ${ICON_CROSSHAIR.join(', ')} (the world map's cursor); from \`kenney_space-shooter-remastered/PNG/Power-ups/\`: ${ICON_SHOOTER.join(', ')} (a battle Action).

## Kenney Cursor Pack 1.1 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-cursor-pack.txt\`. Copied to \`public/assets/ui-icons/\` (\`src/ui/icons.ts\`): from \`kenney_cursor-pack/PNG/Basic/Double/\`: ${ICON_CURSOR.join(', ')} (the speed bar's thumb, Pavel 2026-11-20).

## Kenney Mobile Controls 1.0 (CC0 1.0)
Created/distributed by Kenney (www.kenney.nl). License: \`public/assets/licenses/kenney-mobile-controls.txt\`. Copied to \`public/assets/ui-icons/\` (Q709, \`src/ui/touchOverlay.ts\`): from \`mobile-controls-1/Sprites/Style A/Large (2×)/\` button_circle, joystick_circle_pad_d (the plain base: the stick steers sideways only), joystick_circle_nub_a and from \`Highlights A/Large (2×)/\` button_circle_highlight, renamed ${ICON_MOBILE.join(', ')} (the touch buttons, their pressed ring and the steer stick, Pavel 2026-11-25).

## Kenney Input Prompts 1.5 (CC0 1.0)
License: \`public/assets/licenses/kenney-input-prompts.txt\`. Source: \`PlayStation Series\`, \`Xbox Series\`, \`Nintendo Switch\` and \`Keyboard & Mouse\` (each \`Default/\`). Files used (${GLYPHS.length}), in \`public/assets/ui/\`:

${GLYPHS.map((g) => `- ${g}`).join('\n')}

## Fonts (Fraunces: SIL OFL 1.1; Special Elite: Apache-2.0; both need their notice kept)

\`public/assets/fonts/fraunces-latin-opsz-normal.woff2\` and \`fraunces-latin-ext-opsz-normal.woff2\` and the italic pair \`fraunces-latin-opsz-italic.woff2\` / \`fraunces-latin-ext-opsz-italic.woff2\`: **Fraunces** (Q682, 2026-11-24), the variable font with the optical-size and weight axes, Copyright 2020 The Fraunces Project Authors (github.com/undercasetype/Fraunces), SIL Open Font License 1.1 (https://openfontlicense.org). Taken unchanged from the Fontsource package \`@fontsource-variable/fraunces\` 5.3.0 (https://fontsource.org/fonts/fraunces), which repackages the Google Fonts release (https://fonts.google.com/specimen/Fraunces). Used for ALL in-game body text (the opsz + wght builds, registered at weights 500 and 700, upright and italic; the italic is the now-playing track title). The OFL lets the game ship and embed the font with credit; the licence text and copyright line ship as \`public/assets/licenses/fraunces.txt\` and the credit is in the About credits and the README. Pavel accepted the OFL for fonts on 2026-11-24 (an amendment of the Q352 rule: fonts may be OFL-1.1; see \`decisions.md\`). Not an npm dependency (the two files are copied).

\`public/assets/fonts/special-elite-latin-400-normal.woff2\` and \`special-elite-latin-ext-400-normal.woff2\`: **Special Elite** (Q682, 2026-11-24), Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI), Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Taken from the Fontsource package \`@fontsource/special-elite\` 5.3.0 (https://fontsource.org/fonts/special-elite), which repackages the Google Fonts release (https://fonts.google.com/specimen/Special+Elite); the files are unchanged. Used for the big titles only (the game's name, village menu titles, arrival titles, loading screen, the map's title and legend headings, the About headings). Apache-2.0 asks us to keep the licence and the notice: the licence text and the copyright line ship as \`public/assets/licenses/special-elite.txt\`, and the credit is in the About credits and the README. Not an npm dependency.

(Kenney Future, from the UI Pack, was the menu font until 2026-11-16 and is no longer shipped; Kenney Pixel was tried for the Logbook and the map on 2026-11-24 and dropped the same day: not shipped.)

## Controller line drawings (CC BY 4.0, NOT CC0: attribution required)
\`public/assets/controller-art/padart-{playstation,xbox,nintendo}.png\`: "Controller style 5 / 1 / 3" by xUMR (https://opengameart.org/users/xumr), licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Copied from the Explodorama project, where they were scaled to 1200 px wide and trimmed (otherwise unchanged); the button positions in \`src/input/padLayouts.ts\` were measured by eye. Full note: \`public/assets/controller-art/LICENSE.txt\`. Credit them wherever the game is published (README, itch page).

## Music (public domain composition, public domain score, CC0 soundfont)
\`public/assets/music/reverie.ogg\` (Opus 96k) and \`reverie.m4a\` (AAC 128k): Claude Debussy, "Reverie" (1890), solo piano; the composition is in the public domain (Debussy died in 1918). Score: a MusicXML transcription uploaded to MuseScore in 2017 (https://musescore.com/user/5788271/scores/4157506), marked "Public Domain" by its uploader (kept as \`tools/music/scores/musescore-4157506-debussy-reverie.mxl\`). Rendered by \`tools/music/render-music.sh\` (music21 -> MIDI, fluidsynth, ffmpeg) with the FreePats "Upright Piano KW" soundfont (SF2 version 2022-02-21, CC0 1.0, https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html). Played as written (no pedal added). Licence note: \`public/assets/licenses/music-reverie.txt\`. No attribution is required; crediting Debussy and FreePats is a courtesy.

\`public/assets/music/beethoven-sonata17-adagio.ogg\` and \`.m4a\`: Ludwig van Beethoven, Piano Sonata No. 17, Op. 31 No. 2, 2nd movement (Adagio), solo piano, public domain (Beethoven died in 1827). Score: Mutopia Project Mutopia-2016/11/08-1510 (https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1510), LilyPond by Stelios Samelis from the Breitkopf & Hartel edition (1862-1865), placed in the public domain by the typesetter; kept as \`tools/music/scores/mutopia-1510-beethoven-sonata17-adagio.ly\` + \`.mid\`. Rendered from the MIDI as it is (no pedal added) with the same CC0 piano soundfont. Licence note: \`public/assets/licenses/music-beethoven-sonata17-adagio.txt\`. No attribution is required; the credits name the typesetter as a courtesy.

\`public/assets/music/pejacevic-gondellied.ogg\`, \`schubert-impromptu-d899-3.ogg\`, \`mendelssohn-gondellied-op19-6.ogg\` and \`beethoven-pathetique-adagio.ogg\` (+ \`.m4a\` each; Q350, 2026-11-18): solo piano, rendered from the Mutopia MIDI as it is (no pedal added) with the same CC0 piano soundfont; each has a licence note \`public/assets/licenses/music-<stem>.txt\`. Dora Pejacevich, Gondellied Op. 4 (public domain, she died in 1923), from her manuscript, Mutopia-2007/10/13-1057, Stjepan Brbot, Public Domain, \`tools/music/scores/mutopia-1057-pejacevic-gondellied.ly\` + \`.mid\`. Franz Schubert, Impromptu in G-flat D 899 No. 3 (public domain), Breitkopf & Hartel 1888, Mutopia-2015/11/26-1193, Ph. Raynaud, Public Domain, \`mutopia-1193-schubert-impromptu-d899-3.ly\` + \`.mid\`. Beethoven, Piano Sonata No. 8 "Pathetique" Op. 13, 2nd movement, Adagio cantabile (public domain), Berners 1908 / Peters 1910, Mutopia-2011/10/25-295, Chris Sawer, Public Domain, \`mutopia-0295-beethoven-pathetique-adagio.ly\` + \`.mid\`. Felix Mendelssohn, Venetian Boat Song Op. 19 No. 6 (public domain composition), Breitkopf & Hartel 1874-77, Mutopia-2009/06/12-1679, **score by Ryan Prince, Mutopia Project, Creative Commons Attribution 3.0: the credit is REQUIRED and is shown in the About credits and README**, \`mutopia-1679-mendelssohn-gondellied-op19-6.ly\` + \`.mid\`.

\`public/assets/music/schumann-romanze-op28-2.ogg\`, \`joplin-solace.ogg\`, \`beethoven-sonata25-andante.ogg\`, \`gottschalk-dying-swan.ogg\` and \`schubert-impromptu-d935-2.ogg\` (+ \`.m4a\` each; Q596, 2026-11-22): solo piano, rendered the same way with the same CC0 piano soundfont; each has a licence note \`public/assets/licenses/music-<stem>.txt\`. Robert Schumann, Romanze Op. 28 No. 2 (public domain), Edition Peters, Mutopia-2014/11/20-314, Rune Zedeler, Public Domain, \`tools/music/scores/mutopia-0314-schumann-romanze-op28-2/\` (LilyPond files) + \`mutopia-0314-schumann-romanze-op28-2.mid\`; rendered from \`mutopia-0314-schumann-romanze-op28-2-unfolded.mid\` (the repeats played as written, made by LilyPond 2.26 from \`schumann-romanze-op28-2-midi-unfolded.ly\` in that folder). Scott Joplin, Solace (1909, public domain), Mutopia-2015/01/25-482, Magnus Lewis-Smith, Public Domain, \`mutopia-0482-joplin-solace/\` + \`.mid\` (its MIDI asks for a honky-tonk piano; the soundfont plays its piano). Beethoven, Piano Sonata No. 25 Op. 79, 2nd movement, Andante (public domain), Breitkopf & Hartel 1862-65, Mutopia-2007/04/15-956, Stelios Samelis, Public Domain, \`mutopia-0956-beethoven-sonata25-andante.ly\` + \`.mid\`. Louis Moreau Gottschalk, The Dying Swan Op. 100 (public domain), Kunkel Brothers 1870, Mutopia-2007/03/29-942, anonymous typesetter, Public Domain, \`mutopia-0942-gottschalk-dying-swan.ly\` + \`.mid\`. Franz Schubert, Impromptu in A-flat D 935 No. 2 (public domain), Breitkopf & Hartel 1888, Mutopia-2007/12/29-1195, Ph. Raynaud, Public Domain, \`mutopia-1195-schubert-impromptu-d935-2.ly\` + \`.mid\`.

Live music (Q349 S2, 2026-11-27, Pavel: a soundfont synth plays the pieces in the browser, the recordings above stay as the fallback and for phones): \`public/assets/music/<stem>.mid\` for each of the 11 pieces is the very MIDI file its recording was rendered from, copied unchanged by \`tools/music/render-music.sh\`: the Mutopia \`.mid\` named in the notes above (Schumann's is the \`-unfolded.mid\`, repeats played) and, for Reverie, the MIDI \`tools/music/tomidi.py\` made from the MuseScore score. They carry the licence of the score they come from (the notes above and \`public/assets/licenses/music-<stem>.txt\`). \`public/assets/music/piano.sf3\` (3.14 MB) is the CC0 FreePats "Upright Piano KW" soundfont (SF2 2022-02-21, https://freepats.zenvoid.org/Piano/UprightPianoKW/UprightPianoKW-SF2-20220221.7z, the same one that rendered the recordings) with its samples compressed to Ogg Vorbis quality 2 by \`tools/music/make-sf3.mjs\` (spessasynth_core and wasm-media-encoders, MIT); a derivative of a CC0 work, so CC0 too.

Regional music (Q350, 2026-11-27, Pavel: the same piece keeps playing and the AREA under the ship changes its INSTRUMENT: dunes harp, flats piano, badlands choir, green flute, forest oboe): the harp, choir, flute and oboe come from the FluidR3_GM soundfont (see the section below). \`public/assets/music/instruments.sf3\` (1.1 MB) is FluidR3_GM cut down to those four presets (General MIDI programs 46 Orchestral Harp, 52 Ahh Choir, 73 Flute, 68 Oboe; no drums, no other presets) with the samples compressed to Ogg Vorbis quality 2 by \`tools/music/make-instruments.mjs\` (spessasynth_core and wasm-media-encoders, MIT); the live synth plays it next to \`piano.sf3\`. The recorded fallback follows the areas too: \`public/assets/music/<stem>.harp.ogg\`, \`.choir.ogg\`, \`.flute.ogg\`, \`.oboe.ogg\` (Ogg Opus 96k only, no .m4a) are the same MIDI files with every melodic channel set to that instrument, rendered with fluidsynth and FluidR3_GM, cut at the same sample as the piano recording so the two can crossfade (\`tools/music/force-program.mjs\`, \`tools/music/area-offset.mjs\`, \`tools/music/render-area.sh\`). They carry the licence of the score they come from (as the .mid files) and of the soundfont (MIT).

Not yet in the game (they wait for a flute / guitar soundfont that fits the Q352 licence rule): \`tools/music/scores/mutopia-0052-bach-bwv997-sarabande.ly\` + \`.mid\` (J. S. Bach, Lute Suite BWV 997, 3. Sarabande, guitar version in A minor, Mutopia-2013/02/17-52, David Megginson, Public Domain); \`mutopia-1535-bach-bwv1031-siciliano.ly\` + \`.mid\` (J. S. Bach, Siciliano from the Flute Sonata BWV 1031, flute and guitar, Mutopia-2008/09/01-1535, Mike Blackstock, Public Domain); \`mutopia-1536-faure-berceuse.ly\` + \`.mid\` (Gabriel Faure, Berceuse from Dolly Op. 56, flute and guitar adaptation from the J. Hamelle edition, Mutopia-2008/09/01-1536, Mike Blackstock, Public Domain); \`mutopia-2103-tarrega-lagrima.ly\` + \`.mid\` (Francisco Tarrega, Lagrima, arranged for guitar duo by Jeffrey Olson, Madrid: Ildefonso Alier plate 5230 A, Mutopia-2016/01/24-2103, Public Domain). The full list with Mutopia links: \`tools/music/SUGGESTIONS.md\`.

## Code: LittleJS engine (MIT, notice required)
The game is built on LittleJS by Frank Force (https://github.com/KilledByAPixel/LittleJS), bundled into the build. MIT licence: the copyright and permission notice must ship with it: \`public/assets/licenses/littlejs.txt\` (copied from \`node_modules/littlejsengine/LICENSE\`). Credited in the README and the About panel. Q825: the opening's second credit card draws the LittleJS logo, a port of the engine's \`drawEngineLogo\` (\`src/engineLogo.js\`) in \`src/ui/engineLogo.ts\` (the engine's build does not export it), with the same MIT notice (Copyright (c) 2021 Frank Force).

## Logo: Game Off 2026 (jam artwork, rights unverified; kept by Pavel's decision)
The opening's first credit card shows the Game Off arcade-cabinet logo, \`public/assets/intro/game-off-cabinet.png\` (300 x 404 PNG; the jam's artwork, by GitHub's Game Off; Pavel supplied it 2026-11-30). No licence or logo-usage terms for it were found (the itch.io jam page and GitHub's brand pages say nothing about it; GitHub's brand rules otherwise forbid use of its marks without written permission). \`GAME_OFF_IMAGE\` in \`src/sim/openingCards.ts\` switches the card to the jam's name as plain text (Q825). Not Claude's or Pavel's work; remove if rights are refused. Pavel's decision (2026-12-01): "we'll remove it if anyone complains, let's call this done": the image stays in 1.0.0; on any complaint, set \`GAME_OFF_IMAGE\` to false.

## Soundfont: FluidR3_GM (MIT, notice required)
The area instruments of the music (harp, choir, flute, oboe; Q350, 2026-11-27) are samples from FluidR3_GM, Copyright 2000-2002, 2008 Frank Wen, 2008 Toby Smithe, MIT License (the Debian package \`fluid-soundfont-gm\` 3.1-6, \`usr/share/sounds/sf2/FluidR3_GM.sf2\`, 148 MB, not in the repo; the package's copyright file states the MIT licence for everything but its own Debian packaging). Used in the build: \`public/assets/music/instruments.sf3\` (four presets, recompressed) and the \`<stem>.harp|choir|flute|oboe.ogg\` recordings. The notice ships: \`public/assets/licenses/fluidr3.txt\`, and the credit is in the About panel (Credits: music). The CC0 piano (FreePats Upright Piano KW) is unchanged and needs no notice.

## Code: spessasynth_lib (Apache-2.0, licence text required)
The LIVE music (Q349 S2, 2026-11-27) is played by spessasynth_lib and spessasynth_core by spessasus (https://github.com/spessasus/spessasynth_lib), Apache License 2.0, bundled into the build (loaded only when the live engine plays). The licence text ships with it: \`public/assets/licenses/spessasynth.txt\` (the package's LICENSE with a header naming the owner; the packages have no NOTICE file). Credited in the About panel. \`wasm-media-encoders\` (MIT, a dev dependency of \`tools/music/make-sf3.mjs\` only) is not part of the build.

Terrain, sky, tornado, sand, fog, particles, the fight's damage marks (scorch and rips, drawn in code in \`src/render/damageMarks.ts\`) and the world's sound (wind, engine, scrape, trains) are procedural; the only audio files are the four menu clips above (Kenney, CC0) and the music.
`)
console.log(`copied ${MODELS.length} + ${NATURE_MODELS.length} + ${WATER_MODELS.length} + ${CHARS.length} + ${SHOP_MODELS.length} + ${ARENA_MODELS.length} + ${FOREST_MODELS.length} + ${ANIMAL_MODELS.length} models, ${GLYPHS.length} glyphs, ${RPG_UI.length + UI_KIT.length} UI sprites`)
