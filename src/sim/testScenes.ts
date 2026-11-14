// Test scenes (PLAN §9): named, fixed situations for driving the ship and for automated checks. A scene fixes the seed,
// the terrain shape, the wind, where the ship starts, how fast and in which gear, and an optional scripted input.
// In the game: `?scene=<name>` stages it (you drive from there); add `&auto` to run the script. In tests and
// `tools/screenshots.mjs`: `runScene` drives the script with the real physics. Pure: no engine, no DOM.
import { setPads, setTerrainOverride, type TerrainOverride } from './terrain.ts'
import type { Biome } from './biomes.ts'
import { biomeSpot, forestSpot, getWorld, homeWorld, islandSpot, lighthouseSpot, outcropSpot, riftSpot, rimSpot, type World } from './world.ts'
import { homeVillage } from './village.ts'
import { layered, type ColliderHash } from './collision.ts'
import { newPropStream, updatePropStream, type PropStream } from './props.ts'
import { fell, regrow, type Felled } from './trees.ts'
import { forward, gradientAt, newShip, right, speedOf, stepShip, type ShipInput, type ShipState } from './shipPhysics.ts'
import type { Wind } from './wind.ts'
import { dayMoments, todOfHour } from './daylight.ts'
import { directionAt, pointAt, type Route } from './routes.ts'
import { ghostPlan } from './ghost.ts'
import type { HullKind } from './hulls.ts'
import { spawnAt, type SpawnSpec, type Traffic } from './traffic.ts'
import { lostOf, strandedSites, type RescueState } from './stranded.ts'

/** `home-dock`: at the home village's dock, facing out to sea. `biome`: inside the scene's `biome`, facing the world centre. `rim`: near the edge, heading at it. `lane`: parked on a trade route's leg (the scene's `traffic.player`), facing along it. `ghost`: the scene's `ghost.ahead` m ahead of the ghost along its drift, facing it. `stranded`: 35 m from the world's first stranded camp, facing it (Q274 slice 3). `outcrop`: 55 m off the first rock village (Q286), at the foot of its staircase, facing it. `homecoming`: 20 m off village 1's dock, facing it, stopped (Q280). `island`: 70 m off the first island of the scene's `island` kind, facing it (a rock island: through the middle of its first gap). */
export type SceneStart = 'origin' | 'uphill' | 'home-dock' | 'biome' | 'rim' | 'island' | 'lane' | 'ghost' | 'stranded' | 'rift' | 'outcrop' | 'forest' | 'forest-near' | 'lighthouse' | 'lighthouse-far' | 'homecoming'

export interface Scene {
  name: string
  description: string
  seed: number
  /** Overrides of TUNING.terrain for this scene (e.g. flat ground). */
  terrain?: TerrainOverride
  /** Fixed wind (the real one rotates and gusts); a function of the start heading for scenes whose wind is relative to the ship. */
  wind: Wind | ((heading: number) => Wind)
  start: SceneStart
  /** The home village stands in this scene (its flat pad and its colliders; see village.ts). */
  village?: boolean
  /** The scene runs in the real biome world: every village (pads, colliders), the rim, and no `biome: 'dunes'` override. */
  world?: boolean
  /** Biome props (rocks, palms, grass) are laid out and streamed in this scene (needs `world`). Off in the older scenes so they stay as they were built. */
  props?: boolean
  /** Time of day the scene shows: a moment of the day (see dayMoments) plus seconds, resolved when asked so the tuning panel's day numbers apply (default noon, which is the lighting the game had before slice 5). Frozen for the scene: it only changes if the player scrubs it (debug mode only: L1 + Square / Circle, or ` + `,` / `.`). */
  time?: { at: 'sunrise' | 'noon' | 'sunset' | 'midnight'; plus?: number }
  /** The scene's ships (Q213, Q259, Q237) instead of the world's usual ones: ONE ship `spawn` (route `route`, or the first liner route when `kind` is 'liner'; `leg`, `fromEnd` metres before the leg's end, `hull`), plus the `extra` ones, all sailing (they then steer themselves). `player` = where a `lane` start parks the player, the same way (on the liner route when `spawn.kind` is 'liner'). `skiffs`: the skiff bubble is filled round the player (Q214; off in scenes without it). */
  traffic?: { spawn: SpawnSpec; extra?: readonly SpawnSpec[]; player?: { leg: 'out' | 'back'; fromEnd: number }; skiffs?: boolean }
  /** Parked vessels for looking at (Q274 crews): each `hull` stands `ahead` m ahead of the start and `side` m to the right (negative = left), turned `turn` rad to the left of the start heading. They never move and are not solid. */
  lineup?: readonly { hull: HullKind; ahead: number; side: number; turn?: number }[]
  /** The ghost ship (Q267) drifts in this scene (it is off in the other scenes; free sailing always has it). The scene's clock runs on with the script for it. `ahead`: for a `ghost` start, metres ahead of the ghost along its drift. */
  ghost?: { ahead: number }
  /** Q280: the rescue state the scene starts with, held in memory (nothing is saved): 'aboard' = one of village 1's lost travellers is on the deck; 'whole' = all of village 1's lost are home (see `sceneRescue`). */
  homecoming?: 'aboard' | 'whole'
  /** For `island` starts: which kind of island. */
  island?: 'green' | 'rock' | 'wooded' | 'spires' | 'mesa'
  /** For `biome` starts: which biome. */
  biome?: Biome
  /** Heading for `origin` starts; `uphill` starts face straight up the slope. */
  heading?: number
  gear: number
  /** Starting speed along the heading (m/s). */
  speed: number
  /** Scripted input by scene time, used with `&auto` and by the tests. */
  script: (t: number) => ShipInput
  /** How long the script is meant to run (s). */
  seconds: number
}

const none: ShipInput = { steer: 0, gearDelta: 0, brake: 0 }
/** Wind blowing toward +x: with heading -PI/2 (facing +x) it is dead astern, with heading 0 (facing -z) it is on the beam. */
const BEAM: Wind = { dx: 1, dz: 0, speed: 12 }
/** Wind blowing along the ship's heading, i.e. dead astern whatever way the start faces. */
const ASTERN = (heading: number): Wind => { const [dx, dz] = forward(heading); return { dx, dz, speed: 12 } }
/** `biome: 'dunes'` keeps the scenes near the origin on the plain dunes they were built on (no biomes, no rim terrain, no rim push). */
const DUNES: TerrainOverride = { biome: 'dunes' }
const FLAT: TerrainOverride = { biome: 'dunes', duneHeight: 0, undulationHeight: 0 }

export const SCENES: readonly Scene[] = [
  { name: 'drive-flat', description: 'Flat ground, wind on the beam, gear 2, straight ahead: the baseline for how the ship accelerates.',
    seed: 1, terrain: FLAT, wind: BEAM, start: 'origin', heading: 0, gear: 2, speed: 0, script: () => none, seconds: 30 },
  { name: 'drive-dunes', description: 'The real dunes, wind on the beam, gear 3, straight ahead: crossing crests.',
    seed: 1, terrain: DUNES, wind: BEAM, start: 'origin', heading: 0, gear: 3, speed: 4, script: () => none, seconds: 40 },
  { name: 'gear-hill-low', description: 'Standing start at the foot of a steep dune face, wind dead astern, gear 1: gets going quickly and climbs steadily, but tops out low.',
    seed: 1, terrain: DUNES, wind: ASTERN, start: 'uphill', gear: 1, speed: 0, script: () => none, seconds: 20 },
  { name: 'gear-hill-high', description: 'The same hill from a standing start in gear 4: slow to get going on the slope, but it ends up much faster. Compare with gear-hill-low.',
    seed: 1, terrain: DUNES, wind: ASTERN, start: 'uphill', gear: 4, speed: 0, script: () => none, seconds: 20 },
  { name: 'drift', description: 'Flat ground, gear 4 at speed, then a hard turn: the ship should slide sideways.',
    seed: 1, terrain: FLAT, wind: BEAM, start: 'origin', heading: 0, gear: 4, speed: 10,
    script: (t) => (t > 2 ? { steer: 1, gearDelta: 0, brake: 0 } : none), seconds: 12 },
  { name: 'village-home', description: 'The home village: walls, towers, houses, and a dock outside the gate where the ship starts. Sail into the walls to feel the hit; the gate is narrower than the ship.',
    seed: 1, terrain: DUNES, village: true, wind: BEAM, start: 'home-dock', gear: 1, speed: 0, script: () => none, seconds: 20 },
  { name: 'biome-dunes', description: 'Free sailing in the dunes biome (the big wind-lined dunes), with &auto the script holds gear 2 straight ahead toward the world centre.',
    seed: 1, world: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'biome-flats', description: 'The flats: low, pale, gently rolling ground. With &auto the script holds gear 2 straight ahead; the dunes fade back in at the edge of the biome.',
    seed: 1, world: true, biome: 'flats', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'biome-badlands', description: 'The badlands: red-brown terraced mesas with flat tops. With &auto the script holds gear 2 straight ahead; the risers are steep, mind the slope.',
    seed: 1, world: true, biome: 'badlands', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'biome-green', description: 'The green lands: soft olive hills. With &auto the script holds gear 2 straight ahead toward the world centre.',
    seed: 1, world: true, biome: 'green', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'rim', description: 'The edge of the world: 240 m from the rim, gear 3, heading straight at it. The ground rises into the rim, then the ship is pushed back with a rumble pulse and loses speed; it never leaves the world.',
    seed: 1, world: true, wind: BEAM, start: 'rim', gear: 3, speed: 15, script: () => none, seconds: 30 },
  { name: 'rocks', description: 'The badlands with their rocks: with &auto the script holds gear 2 straight ahead through the mesas. The rocks are big (4-10x) and solid: hit one to feel the pulse and lose speed; steer round them.',
    seed: 1, world: true, props: true, biome: 'badlands', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'green-props', description: 'The green lands with palms, tufts of grass and green patches. With &auto the script holds gear 2 straight ahead; palm trunks are solid, grass is not.',
    seed: 1, world: true, props: true, biome: 'green', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'palm-grove', description: 'A run through palms (seed 32, two in the way); with &auto, gear 2 straight ahead. At 3 m/s or more a palm is torn down (debris; it grows back after 480 s); slower, or a rock, still stops the ship.',
    seed: 32, world: true, props: true, biome: 'green', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'island-green', description: 'A green island in the desert: palms and kit trees, bushes, flowers, orange boulders and a gentle ramp you can sail up. With &auto the script holds gear 2 straight ahead onto the island; its palms are breakable like any other.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'island', island: 'green', gear: 2, speed: 8, script: () => none, seconds: 25 },
  { name: 'island-rock', description: 'A rock island in the desert: a cluster of giant rocks (the rock models scaled 10x) inside a rocky wall of big rocks with one or two gaps. You start in line with a gap; with &auto the script holds gear 2 straight ahead through it into the walled area, where the giant rocks stop it. Hit the wall elsewhere, or the giant rocks, and you stop.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'island', island: 'rock', gear: 2, speed: 8, script: () => none, seconds: 25 },
  { name: 'island-wooded', description: 'A wooded island in the desert: dense pines and round trees (all breakable like palms: 3 m/s or more tears one down, it grows back), bushes, mushrooms, a few orange boulders and a small camp at the middle (a tent and a log stack are solid; the campfire and the fence are not). With &auto the script holds gear 2 straight ahead onto the island.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'island', island: 'wooded', gear: 2, speed: 8, script: () => none, seconds: 25 },
  { name: 'island-spires', description: 'A spires island in the desert: tall orange rocks (8-16x, scaled down to fit on a small plateau; every island has clusters of 3-5 spires, small ones one cluster), each solid with a few circles fitted to its shape, with a few bushes, grass and cacti at the edges and room to sail between the spires (at least 8.4 m of free water). With &auto the script holds gear 2 straight ahead onto the island; a spire slows and stops you.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'island', island: 'spires', gear: 2, speed: 8, script: () => none, seconds: 25 },
  { name: 'island-mesa', description: 'A mesa island in the desert (Nature Kit): a flat plateau with a stepped cliff 2-3 tiers high (6 m each) of lined wall pieces (orange earth and pale grey stone, grass-topped, with caves, a staircase between terraces and random boulders sticking out of the walls and the ground), a three-panel waterfall down the front fed by a river on top, a river across the plateau to a pool, corn and pines on the terraces, round trees and an obelisk on the plateau. The cliffs are solid walls the ship slides along (nothing to drive up onto). With &auto the script holds gear 2 straight ahead onto the plateau toward the cliff.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'island', island: 'mesa', gear: 2, speed: 8, script: () => none, seconds: 25 },
  { name: 'trade-ship', description: 'The home village at noon, you at the dock facing out to sea. The trade ship from the next village comes in along the village front (about 15 m ahead of you) to its berth and slows to a stop in 14 s, then waits 20-40 s and sails off the other way. Your engine idles: give it throttle and drive into the ship to feel the bump and the rumble; it slows and steers round you if it has room (park on its lane with trade-ship-blocked to watch). The route is cleared of rocks and palms.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, traffic: { spawn: { route: 0, leg: 'back', fromEnd: 90 } }, script: () => none, seconds: 40 },
  { name: 'trade-ship-blocked', description: 'You are parked in the trade ship\'s lane (engine idle, facing along it) 150 m from the home berth; the ship comes along the lane behind you, slows and steers round you (it gives you a few metres) and carries on to its berth. Drive into it to feel the bump and the rumble; if you stay in its way for long it backs out and tries again. L1 (debug mode) draws its guide point and the heading it chose.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lane', gear: 0, speed: 0, traffic: { spawn: { route: 0, leg: 'back', fromEnd: 300 }, player: { leg: 'back', fromEnd: 150 } }, script: () => none, seconds: 40 },
  { name: 'fleet-harbor', description: 'The home dock at noon with the whole trade fleet near it: a tow boat with a container on deck sailing out (it is empty on the way back), a tug and a bulk carrier coming in along the village front. Your engine idles; bump a hull to feel it.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0,
    traffic: { spawn: { route: 0, leg: 'out', fromEnd: 100000, hull: 'tow' }, extra: [{ route: 0, leg: 'back', fromEnd: 90, hull: 'tow' }, { route: 0, leg: 'back', fromEnd: 190, hull: 'tug' }, { route: 0, leg: 'back', fromEnd: 290, hull: 'cargoB' }] },
    script: () => none, seconds: 40 },
  { name: 'liner-anchorage', description: 'You are parked on the ocean liner\'s lane (engine idle, facing along it) 150 m before its anchorage off the home village, noon. The liner comes along the lane behind you, steers round you (it turns slowly) and drops anchor 70 m beyond the berth; it waits 60-120 s there, then sails to the other village.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lane', gear: 0, speed: 0, traffic: { spawn: { kind: 'liner', leg: 'back', fromEnd: 330 }, player: { leg: 'back', fromEnd: 150 } }, script: () => none, seconds: 60 },
  { name: 'skiffs', description: 'The home dock at noon with the skiffs (rowing, fishing, sailing, speed and paddled canoes) of the bubble round you: some moored on the pier\'s far side, some sailing between piers, ships and island shores. They bump you like the trade ships do.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, traffic: { spawn: { route: 0, leg: 'back', fromEnd: 90 }, skiffs: true }, script: () => none, seconds: 40 },
  { name: 'crew-harbor', description: 'The home dock at noon with a line-up of parked vessels to look at their crews (Q274): a rowing, speed, fishing and sail boat, a paddled canoe, a tug, a tow boat, two bulk carriers and the two ocean liners, with a tow boat sailing past. Your ship has its own three: a helmsman, a deck hand and a sword-bearer (hit something to see the swing).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0,
    traffic: { spawn: { route: 0, leg: 'out', fromEnd: 100000, hull: 'tow' } },
    lineup: [{ hull: 'canoe', ahead: 14, side: -5, turn: Math.PI / 2 }, { hull: 'row', ahead: 22, side: 8, turn: Math.PI / 2 }, { hull: 'speed', ahead: 22, side: -8, turn: Math.PI / 2 }, { hull: 'fishing', ahead: 34, side: 9, turn: Math.PI / 2 }, { hull: 'sail', ahead: 34, side: -9, turn: Math.PI / 2 }, { hull: 'tug', ahead: 48, side: 9, turn: Math.PI / 2 }, { hull: 'tow', ahead: 48, side: -10, turn: Math.PI / 2 }, { hull: 'cargoA', ahead: 66, side: 0, turn: Math.PI / 2 }, { hull: 'cargoB', ahead: 90, side: 12, turn: Math.PI / 2 }, { hull: 'liner', ahead: 120, side: -6, turn: Math.PI / 2 }, { hull: 'linerSmall', ahead: 150, side: 8, turn: Math.PI / 2 }],
    script: () => none, seconds: 40 },
  { name: 'village-life', description: 'The home village at 10:00 on a market morning (Q274 slice 2, Q277): the villagers are simulated agents (Q293): each picks what to do next for its role and walks between doors, stalls, benches, the plaza, the pier and the gate, gets tired through the day and goes to bed when it is dark (scrub the clock with debug mode to dusk: they head home and go to bed, in the houses and on the mats by the fire: see village-night; back to day, they wake); the stalls, garden (see garden), camp fire, logs, boats and cart dress the village. The camera starts at the dock; orbit in to the gate.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'noon', plus: Math.round(todOfHour(0, 10) - dayMoments().noon) }, script: () => none, seconds: 40 },
  { name: 'village-night', description: 'The home village at midnight (Q291 beds): everybody is asleep, each in a bed inside a house (two to a house) or on a floor mat by the camp fire (the docker and the fisher), lying with the "die" pose held. Orbit the camera low beside a house to see the sleepers between its posts; the mats are out in the open by the fire.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'midnight' }, script: () => none, seconds: 40 },
  { name: 'garden', description: 'The home village garden at 10:00 (Q292): a 4 m fenced plot with two rows of three cells (corn and wheat) in the dirt rows, at their own growth stages, a gate swung open on the side that faces the village centre. Villagers walk in through the gap, tend the rows (crouched, hands in the soil), pick ripe cells (the pumpkin or carrot in their hand), carry them to the cargo spot by the barrels (the village keeps the goods), and while a trade ship lies at the berth the docker carries crates from the cargo spot to the pier end. The garden takes one of the free house slots, so a village has about one market stall fewer. Orbit the camera in from the dock (the garden is inside the walls).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'noon', plus: Math.round(todOfHour(0, 10) - dayMoments().noon) }, script: () => none, seconds: 40 },
  { name: 'ghost-ship', description: 'Midnight. A pale, see-through ghost ship drifts across open water; you start 300 m ahead of it, facing it, gear 1. It is faintest up close and clearer from a distance; come within 90 m and it vanishes for the rest of its 45 s haunt (it is back elsewhere with the next one).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'ghost', ghost: { ahead: 300 }, gear: 1, speed: 6, time: { at: 'midnight', plus: -30 }, script: () => none, seconds: 40 },
  { name: 'night-fleet', description: 'Night at the home village: an ocean liner at anchor 70 m off the berth with lit windows and lamps, a tow boat, and the skiffs of the bubble, each with its glow; the nearest vessel casts one real light.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'midnight', plus: -30 },
    traffic: { spawn: { kind: 'liner', leg: 'back', fromEnd: 130 }, extra: [{ route: 0, leg: 'back', fromEnd: 70, hull: 'tow' }, { route: 0, leg: 'out', fromEnd: 100000, hull: 'tug' }], skiffs: true }, script: () => none, seconds: 40 },
  { name: 'stranded', description: 'Noon in the open desert, 35 m from a stranded traveller\'s camp (a fire, a pennant, a little boat), facing it, gear 1. The traveller waves and jumps for you. With &auto the script rolls in and brakes within pickup range; then press Interact (Cross / E / Enter, the ABOARD button on touch) to take them aboard: they walk to the hull and stand on your deck.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'stranded', gear: 1, speed: 5, script: (t) => (t > 3.2 ? { steer: 0, gearDelta: 0, brake: 1 } : none), seconds: 12 },
  { name: 'rift', description: 'Noon, 45 m from the lip of a rift (Q258): a dark canyon in the badlands, 44-72 m wide and 14 m deep, with a steep wall and a low raised lip. You face its widest point, gear 2. There is no death in the game: the rift is solid like a rock, so with &auto the script drives straight at the lip, bounces off it (rumble) and slides along it. The minimap and the map show the canyon as a dark scar.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'rift', gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'outcrop', description: 'Noon, 55 m from a rock village (Q286): a terraced outcrop of Kenney Mini Arena blocks, 20-32 m on a side and 4-8 m high, a staircase climbing its middle to a plateau with a statue, columns, banners and low walls, trees on the terraces. You face the foot of the stairs, gear 2. The outcrop is solid like a rock (a ring of circles round its foot): with &auto the ship rolls up to it, bounces off its wall (rumble) and slides along it.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'outcrop', gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'outcrop-life', description: 'Noon, 55 m from a rock village (Q286 slice C): the same terraced outcrop, now with its 4 to 6 inhabitants (a knight on guard and civilians) walking the stairs and the plateau: they look out from the lookouts, chat on the plaza, stroll down to the foot of the stairs, each a simulated agent (not a function of the clock). The ship idles in front of the stairs, gear 0 (steer the camera round with the mouse or the right stick; they are drawn within 160 m).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'outcrop', gear: 0, speed: 0, script: () => none, seconds: 60 },
  { name: 'forest', description: 'Noon, 55 m from a forest (Q289): an irregular wooded region about 70-250 m across of Kenney Mini Forest trees (7-14 m tall), boulders and undergrowth on a dark forest floor, with 2 to 4 posts (a lookout, a treehouse, a stone ledge) 8-20 m in from the edge, each with a person on the deck. You face the forest at the side of its first post, gear 2. Only the edge ring is solid (like a rock): with &auto the ship rolls up to it, bounces off (rumble) and slides along it. The minimap and the map show a dark green patch.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'forest', gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'forest-life', description: 'Noon, 32 m from a forest (Q289 slice C): the same forest, parked at the edge in front of its first post, gear 0. The people on the posts idle and look about (simulated agents, not a function of the clock); within 60 m they turn to face the ship, and turn back to their own watch when it leaves (steer the camera round with the mouse or the right stick).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'forest-near', gear: 0, speed: 0, script: () => none, seconds: 60 },
  { name: 'lighthouse', description: 'Midnight, 140 m from a lighthouse (Q268; on a spires island it stands on the main spire, on a rock village on the plateau), facing it, gear 0: a pirate-kit tower (base, windowed middle, lamp room, roof) with a glowing lamp, and a beam that turns about once every 6.7 s (it follows the day clock: a machine). The one real light of the nearest lit lighthouse sits on the beam 45 m out and sweeps a pool of light over the ground (the quality ladder switches it off at step 3). By day the lamp is dark. The lighthouse is marked on the minimap and the world map once its fog cell is explored. Steer the camera round with the mouse or the right stick.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse', gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'lighthouse-far', description: 'Midnight, 900 m from the same lighthouse, facing it, gear 0: the tower and the beam are beyond the fog (it ends at 380 m at night), so a far beacon is drawn like a star on the sky sphere in the lamp\'s direction, small and steady and flaring each time the beam points at the camera. Sail toward it.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse-far', gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'homecoming', description: 'Noon, 20 m off the dock of village 1 (Saltwick in seed 1), facing it, stopped (Q280): one of the travellers the village lost is on your deck. The hint "Bring home (1)" shows (the glyph on pad and keys, the HOME button on touch): press Interact (Cross / E / Enter) and they walk from the deck to the pier; the village counts them (the toast, 1/2 on the maps) and a new person lives there on a floor mat. Give it a few seconds.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'homecoming', gear: 0, speed: 0, homecoming: 'aboard', script: () => none, seconds: 20 },
  { name: 'homecoming-whole', description: 'The same place and hour, but every traveller village 1 lost is already home (Q280): the village is whole again, so a trade ship lies at its berth and the docker carries the garden\'s goods to it (loading resumes only once a village is restored). Orbit in from the pier.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'homecoming', gear: 0, speed: 0, homecoming: 'whole', traffic: { spawn: { route: 4, leg: 'back', fromEnd: 0, berthed: 1e6 } }, script: () => none, seconds: 20 },
  { name: 'dawn', description: 'Sunrise over the dunes: a low orange sun, a pink horizon and long shadows. With &auto the script holds gear 2 straight ahead; the time is frozen (debug mode: L1 + Square / Circle, or ` + `,` / `.`, scrubs it).',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'sunrise', plus: 9 }, script: () => none, seconds: 30 },
  { name: 'noon', description: 'Noon: the full, white light the game had before the day cycle, here with the new sky code. With &auto the script holds gear 2 straight ahead in the dunes.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'noon' }, script: () => none, seconds: 30 },
  { name: 'dusk', description: 'Sunset: a red-orange sun low over the dunes, a purple sky, the first lanterns would be lit. With &auto the script holds gear 2 straight ahead.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'sunset', plus: -14 }, script: () => none, seconds: 30 },
  { name: 'night-village', description: 'The home village at night under stars and a moon: glowing lanterns on the towers, the gate and the pier, and one real light over the village lights the walls. The ship is at the dock.',
    seed: 1, terrain: DUNES, village: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'midnight', plus: -30 }, script: () => none, seconds: 20 },
]

/** The time of day (seconds into the day) a scene starts at: its own, or noon. */
export const sceneTime = (scene: Scene): number => { const t = scene.time ?? { at: 'noon' as const }; return dayMoments()[t.at] + (t.plus ?? 0) }

/** Where a `lane` start parks the player: on the leg `traffic.player.fromEnd` m before its end, facing along it. */
function laneSpot(scene: Scene): { x: number; z: number; heading: number } {
  const p = scene.traffic?.player, routes = getWorld(scene.seed).routes, r = scene.traffic?.spawn.kind === 'liner' ? routes.find((q) => q.kind === 'liner') : routes[scene.traffic?.spawn.route ?? 0]
  if (!p || !r) return { x: 0, z: 0, heading: 0 }
  const leg = p.leg === 'out' ? r.out : r.back, s = Math.max(0, leg.length - p.fromEnd), [x, z] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
  return { x, z, heading: Math.atan2(-dx, -dz) }
}

/** The ships a scene starts with: its `traffic.spawn` and `extra` ships (ids 0, 1, ...). */
export function sceneTraffic(routes: readonly Route[], scene: Scene): Traffic {
  const t = scene.traffic!, ships = [t.spawn, ...(t.extra ?? [])].flatMap((spec, i) => spawnAt(routes, spec).ships.map((sh) => Object.assign(sh, { id: i })))
  return { ships, tick: 0 }
}

/** The parked vessels of a scene's `lineup` (id, hull, position, sim heading), placed relative to the start. */
export function sceneLineup(scene: Scene): { id: string; hull: HullKind; x: number; z: number; heading: number }[] {
  if (!scene.lineup) return []
  const s = sceneStart(scene), [fx, fz] = forward(s.heading), [rx, rz] = right(s.heading)
  return scene.lineup.map((l, i) => ({ id: `L${i}`, hull: l.hull, x: s.x + fx * l.ahead + rx * l.side, z: s.z + fz * l.ahead + rz * l.side, heading: s.heading + (l.turn ?? 0) }))
}

/** The spot of a `ghost` start: `ghost.ahead` m ahead of the ghost's place at the scene's start along its drift, facing it. The scene starts at night with a fresh haunting state, so main.ts begins haunt 0 at the scene's first tick and the ghost starts at the plan's start (`ghostPlan(seed, 0)`). */
function ghostSpot(scene: Scene): { x: number; z: number; heading: number } {
  const plan = ghostPlan(scene.seed, 0), s = scene.ghost?.ahead ?? 300
  return { x: plan.x0 + plan.dx * s, z: plan.z0 + plan.dz * s, heading: Math.atan2(plan.dx, plan.dz) }
}
/** The spot ghostSpot gives for a scene, exported for the tests. */
export const ghostSpotOf = (scene: Scene): { x: number; z: number; heading: number } => ghostSpot(scene)

/** The village the `homecoming` scenes are about (the first one after the player's home). */
export const HOMECOMING_VILLAGE = 1
/** The spot of a `homecoming` start: 20 m seaward of village 1's dock, facing it. */
function homecomingSpot(scene: Scene): { x: number; z: number; heading: number } {
  const d = getWorld(scene.seed).villages[HOMECOMING_VILLAGE]?.village.dock
  if (!d) return { x: 0, z: 0, heading: 0 }
  const [fx, fz] = forward(d.heading)
  return { x: d.x + fx * 20, z: d.z + fz * 20, heading: d.heading + Math.PI }
}
/** The rescue state a scene starts with (Q280), or undefined for the usual empty one. */
export function sceneRescue(scene: Scene): RescueState | undefined {
  if (!scene.homecoming) return undefined
  const lost = lostOf(scene.seed, HOMECOMING_VILLAGE).map((s) => s.id)
  return scene.homecoming === 'whole' ? { aboard: [], home: lost } : { aboard: lost.slice(0, 1), home: [] }
}

/** The spot of a `stranded` start: 35 m from the first stranded camp, facing it (the origin if the seed has none). */
function strandedSpot(scene: Scene): { x: number; z: number; heading: number } {
  const s = strandedSites(scene.seed)[0]
  if (!s) return { x: 0, z: 0, heading: 0 }
  const heading = s.face // forward = (-sin, -cos): the ship sits on the side the traveller looks toward (their fire is there) and faces back at them
  const [fx, fz] = forward(heading)
  return { x: s.x - fx * 35, z: s.z - fz * 35, heading }
}

export const sceneByName = (name: string): Scene | undefined => SCENES.find((s) => s.name === name)

/** A deterministic spot with a steep slope, and the heading that faces straight up it. */
export function findSlope(seed: number, minGrad = 0.3): { x: number; z: number; heading: number } {
  for (let i = 0; i < 4000; i++) {
    const x = (i * 13) % 600, z = 40 + ((i * 7) % 600)
    const [gx, gz] = gradientAt(seed, x, z)
    if (Math.hypot(gx, gz) >= minGrad) return { x, z, heading: Math.atan2(-gx, -gz) }
  }
  throw new Error(`no slope of ${minGrad} found for seed ${seed}`)
}

/** Where the ship starts in a scene. Call after the scene's terrain overrides are applied. */
export function sceneStart(scene: Scene): ShipState {
  const s = scene.start === 'uphill' ? (() => { const p = findSlope(scene.seed); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'home-dock' ? (() => { const d = homeVillage(scene.seed).dock; return newShip(d.x, d.z, d.heading) })()
    : scene.start === 'biome' ? (() => { const p = biomeSpot(getWorld(scene.seed), scene.biome!); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'rim' ? (() => { const p = rimSpot(getWorld(scene.seed)); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'island' ? (() => { const p = islandSpot(getWorld(scene.seed), scene.island!); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'lane' ? (() => { const p = laneSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'ghost' ? (() => { const p = ghostSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'stranded' ? (() => { const p = strandedSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'homecoming' ? (() => { const p = homecomingSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'rift' ? (() => { const p = riftSpot(getWorld(scene.seed)); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'outcrop' ? (() => { const p = outcropSpot(getWorld(scene.seed)); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'lighthouse' || scene.start === 'lighthouse-far' ? (() => { const p = lighthouseSpot(getWorld(scene.seed), scene.start === 'lighthouse' ? 140 : 900); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'forest' || scene.start === 'forest-near' ? (() => { const p = forestSpot(getWorld(scene.seed), scene.start === 'forest' ? 55 : 32); return newShip(p.x, p.z, p.heading) })()
    : newShip(0, 0, scene.heading ?? 0)
  s.gear = s.fromGear = scene.gear
  const [fx, fz] = forward(s.heading)
  s.vx = fx * scene.speed
  s.vz = fz * scene.speed
  return s
}

/** The heading the ship starts with (terrain override must be applied for `uphill`). */
export const sceneStartHeading = (scene: Scene): number =>
  scene.start === 'uphill' ? findSlope(scene.seed).heading : scene.start === 'home-dock' ? homeVillage(scene.seed).dock.heading
    : scene.start === 'biome' ? biomeSpot(getWorld(scene.seed), scene.biome!).heading : scene.start === 'rim' ? rimSpot(getWorld(scene.seed)).heading : scene.start === 'island' ? islandSpot(getWorld(scene.seed), scene.island!).heading : scene.start === 'lane' ? laneSpot(scene).heading : scene.start === 'ghost' ? ghostSpot(scene).heading : scene.start === 'stranded' ? strandedSpot(scene).heading : scene.start === 'homecoming' ? homecomingSpot(scene).heading : scene.start === 'rift' ? riftSpot(getWorld(scene.seed)).heading : scene.start === 'outcrop' ? outcropSpot(getWorld(scene.seed)).heading : scene.start === 'lighthouse' || scene.start === 'lighthouse-far' ? lighthouseSpot(getWorld(scene.seed), scene.start === 'lighthouse' ? 140 : 900).heading : scene.start === 'forest' || scene.start === 'forest-near' ? forestSpot(getWorld(scene.seed), scene.start === 'forest' ? 55 : 32).heading : scene.heading ?? 0

/** The wind a scene blows, fixed for the whole scene (evaluated against the start heading). */
export const sceneWind = (scene: Scene): Wind => (typeof scene.wind === 'function' ? scene.wind(sceneStartHeading(scene)) : scene.wind)

/** A prop stream for a scene that has props (empty, to be filled by `updatePropStream`), else undefined. */
export const scenePropStream = (scene: Scene): PropStream | undefined =>
  scene.props ? newPropStream(scene.seed, getWorld(scene.seed).villages.map((v) => v.village)) : undefined

/** The villages a scene has: the whole world, only the home village, or none. */
export const sceneWorld = (scene: Scene): World | undefined => (scene.world ? getWorld(scene.seed) : scene.village ? homeWorld(scene.seed) : undefined)

export interface SceneTrace {
  final: ShipState
  maxSpeed: number
  /** Largest sideways speed (m/s) seen. */
  maxSlip: number
  /** Distance travelled along the starting heading (m, negative = slid back). */
  progress: number
  /** Palms torn down on the run (Q222). */
  felled: number
}

/** Runs a scene's script with the real physics (terrain override applied for the run, then cleared). */
export function runScene(scene: Scene, seconds = scene.seconds, dt = 1 / 60): SceneTrace {
  setTerrainOverride(scene.terrain)
  const world = sceneWorld(scene)
  setPads(world ? world.pads : [])
  try {
    const props = scenePropStream(scene)
    let hash: ColliderHash | undefined = world?.hash
    if (props) hash = layered(hash, props.hash)
    const wind = sceneWind(scene)
    const s = sceneStart(scene)
    const x0 = s.x, z0 = s.z
    const felled: Felled = new Map() // palms torn down on the run (Q222)
    const [fx0, fz0] = forward(s.heading)
    let maxSpeed = 0, maxSlip = 0, felledCount = 0
    for (let i = 0; i * dt < seconds; i++) {
      if (props && i % 10 === 0) updatePropStream(props, s.x, s.z, Infinity, felled)
      stepShip(s, scene.script(i * dt), wind, scene.seed, dt, hash)
      if (props) regrow(props, felled, dt, s.x, s.z)
      if (props && s.broken?.length) { fell(props, felled, s.broken); felledCount += s.broken.length }
      const [rx, rz] = right(s.heading)
      maxSpeed = Math.max(maxSpeed, speedOf(s))
      maxSlip = Math.max(maxSlip, Math.abs(s.vx * rx + s.vz * rz))
    }
    return { final: s, maxSpeed, maxSlip, progress: (s.x - x0) * fx0 + (s.z - z0) * fz0, felled: felledCount }
  } finally {
    setTerrainOverride(undefined)
    setPads([])
  }
}
