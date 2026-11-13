// Test scenes (PLAN §9): named, fixed situations for driving the ship and for automated checks. A scene fixes the seed,
// the terrain shape, the wind, where the ship starts, how fast and in which gear, and an optional scripted input.
// In the game: `?scene=<name>` stages it (you drive from there); add `&auto` to run the script. In tests and
// `tools/screenshots.mjs`: `runScene` drives the script with the real physics. Pure: no engine, no DOM.
import { setPads, setTerrainOverride, type TerrainOverride } from './terrain.ts'
import type { Biome } from './biomes.ts'
import { biomeSpot, getWorld, homeWorld, islandSpot, rimSpot, type World } from './world.ts'
import { homeVillage } from './village.ts'
import { layered, type ColliderHash } from './collision.ts'
import { newPropStream, updatePropStream, type PropStream } from './props.ts'
import { fell, regrow, type Felled } from './trees.ts'
import { forward, gradientAt, newShip, right, speedOf, stepShip, type ShipInput, type ShipState } from './shipPhysics.ts'
import type { Wind } from './wind.ts'
import { dayMoments } from './daylight.ts'
import { directionAt, pointAt } from './routes.ts'

/** `home-dock`: at the home village's dock, facing out to sea. `biome`: inside the scene's `biome`, facing the world centre. `rim`: near the edge, heading at it. `lane`: parked on a trade route's leg (the scene's `traffic.player`), facing along it. `island`: 70 m off the first island of the scene's `island` kind, facing it (a rock island: through the middle of its first gap). */
export type SceneStart = 'origin' | 'uphill' | 'home-dock' | 'biome' | 'rim' | 'island' | 'lane'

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
  /** The scene's trade ship (Q213, Q259) instead of the world's usual ones: ONE ship on `leg` of route `route`, `fromEnd` metres before the leg's end, sailing (it then steers itself). `player` = where a `lane` start parks the player, the same way. */
  traffic?: { spawn: { route: number; leg: 'out' | 'back'; fromEnd: number }; player?: { leg: 'out' | 'back'; fromEnd: number } }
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
  const p = scene.traffic?.player, r = getWorld(scene.seed).routes[0]
  if (!p || !r) return { x: 0, z: 0, heading: 0 }
  const leg = p.leg === 'out' ? r.out : r.back, s = Math.max(0, leg.length - p.fromEnd), [x, z] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
  return { x, z, heading: Math.atan2(-dx, -dz) }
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
    : scene.start === 'biome' ? biomeSpot(getWorld(scene.seed), scene.biome!).heading : scene.start === 'rim' ? rimSpot(getWorld(scene.seed)).heading : scene.start === 'island' ? islandSpot(getWorld(scene.seed), scene.island!).heading : scene.start === 'lane' ? laneSpot(scene).heading : scene.heading ?? 0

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
