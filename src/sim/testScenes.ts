// Test scenes (PLAN §9): named, fixed situations for driving the ship and for automated checks. A scene fixes the seed,
// the terrain shape, the wind, where the ship starts, how fast and in which gear, and an optional scripted input.
// In the game: `?scene=<name>` stages it (you drive from there); add `&auto` to run the script. In tests and
// `tools/screenshots.mjs`: `runScene` drives the script with the real physics. Pure: no engine, no DOM.
import { setPads, setTerrainOverride, type TerrainOverride } from './terrain.ts'
import type { Biome } from './biomes.ts'
import type { StormTier } from './stormTiers.ts'
import { batteredWorld, biomeSpot, forestSpot, getWorld, homeWorld, islandSpot, lighthouseSpot, outcropSpot, riftSpot, rimSpot, sizesWorld, conditionWorld, type World } from './world.ts'
import { homeVillage } from './village.ts'
import { roomFor } from './hold.ts'
import { dockFrame, lanePoint } from './autodock.ts'
import { layered, type ColliderHash } from './collision.ts'
import { newPropStream, updatePropStream, type PropStream } from './props.ts'
import { pirateSkills, type PirateKind } from './skills.ts'
import { fell, regrow, type Felled } from './trees.ts'
import { forward, gradientAt, newShip, right, speedOf, stepShip, type ShipInput, type ShipState } from './shipPhysics.ts'
import type { Wind } from './wind.ts'
import { dayMoments, todOfHour } from './daylight.ts'
import { directionAt, pointAt, type Route } from './routes.ts'
import { ghostPlan } from './ghost.ts'
import type { HullKind } from './hulls.ts'
import type { Vessel } from './vessel.ts'
import { spawnAt, type SpawnSpec, type Traffic } from './traffic.ts'
import { canSee, lineOfSight, namedShip, pirateAt, sightRange, withLine, type PirateHull, type PirateState, type Pirates } from './pirates.ts'
import { crewOfBand, namedHaunts, syncAfter } from './namedPirates.ts'
import { isOpenSteer } from './openSteer.ts'
import { cutOffRegion, inRegion, lineShips } from './pirateLine.ts'
import { baseSpot } from './baseSpot.ts'
import { heightAt } from './terrain.ts'
import { lostOf, strandedSites, type RescueState } from './stranded.ts'
import { sceneAnimals, type AnimalSceneKind } from './animals.ts'
import { placeVillages } from './villagePlacement.ts'
import { alongsidePoint, carFrame, carOffsets, decodeTrains, encodeTrains, newTrains, placeTrain, roadClear, stepTrains, tailClear, type TrainsState } from './trains.ts'
import { blockedAt, checkRadius, makeTrainCtx } from './trainWorld.ts'
import { layoutTile } from './props.ts'
import { isOpen } from './routes.ts'
import { marinaSourceAt, marinaSpot } from './marinas.ts'
import { TUNING } from './tuning.ts'
import { newDuel, type Fight } from './fight.ts'
import { courseOf, markDir, markPerp } from './raceCourses.ts'
import { fallenCentre, nightWatchSpot, repairSpot } from './lighthouseRepair.ts'
import { getLighthouses } from './lighthouses.ts'
import { cupMid, getTrophies, shipCanBeAt, trophyHidden, type TrophySite } from './trophies.ts'
import type { PhotoKind } from './photoRequests.ts'
import { marinaNear } from './marinas.ts'

/** `home-dock`: at the home village's dock (on the lane beside the quay), facing along the wall. `biome`: inside the scene's `biome`, facing the world centre. `rim`: near the edge, heading at it. `lane`: parked on a trade route's leg (the scene's `traffic.player`), facing along it. `ghost`: the scene's `ghost.ahead` m ahead of the ghost along its drift, facing it. `stranded`: 35 m from the world's first stranded camp, facing it (Q274 slice 3). `outcrop`: 55 m off the first rock village (Q286), at the foot of its staircase, facing it. `homecoming`: 20 m off village 1's dock, facing it, stopped (Q280). `island`: 70 m off the first island of the scene's `island` kind, facing it (a rock island: through the middle of its first gap). `dock` (Q302): the scene's `dock` village and slot: 'approach' = `DOCK_APPROACH` m out along the dock's lane facing it, stopped; 'docked' = on the moor pose with the village menu up. */
export type SceneStart = 'origin' | 'uphill' | 'home-dock' | 'biome' | 'rim' | 'island' | 'lane' | 'ghost' | 'stranded' | 'rift' | 'outcrop' | 'marina' | 'forest' | 'forest-near' | 'lighthouse' | 'lighthouse-far' | 'repair' | 'nightwatch' | 'homecoming' | 'animals' | 'trains' | 'dock' | 'pirates' | 'line' | 'named' | 'race' | 'trophy' | 'base'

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
  /** Q300: the world is the `village-sizes` sampler (eight villages of different classes and shapes side by side, `sizesWorld`) instead of a seed's world. */
  sizes?: boolean
  /** Q301: the world is the `village-condition` row (one city in its four tiers, `conditionWorld`). */
  conditions?: boolean
  /** Q773: the world is the game's own start, with the home village's storm damage (`batteredWorld`): the `new-game` scene. */
  battered?: boolean
  /** The scene runs in the real biome world: every village (pads, colliders), the rim, and no `biome: 'dunes'` override. */
  world?: boolean
  /** Biome props (rocks, palms, grass) are laid out and streamed in this scene (needs `world`). Off in the older scenes so they stay as they were built. */
  props?: boolean
  /** Time of day the scene shows: a moment of the day (see dayMoments) plus seconds, resolved when asked so the tuning panel's day numbers apply (default noon, which is the lighting the game had before slice 5). Frozen for the scene: it only changes if the player scrubs it (debug mode only: L1 + Square / Circle, or ` + `,` / `.`). */
  time?: { at: 'sunrise' | 'noon' | 'sunset' | 'midnight'; plus?: number }
  /** No ships of the world's traffic at all (the battle scenes: nothing in front of the fight). */
  noTraffic?: boolean
  /** The scene's ships (Q213, Q259, Q237) instead of the world's usual ones: ONE ship `spawn` (route `route`, or the first liner route when `kind` is 'liner'; `leg`, `fromEnd` metres before the leg's end, `hull`), plus the `extra` ones, all sailing (they then steer themselves). `player` = where a `lane` start parks the player, the same way (on the liner route when `spawn.kind` is 'liner'). `skiffs`: the skiff bubble is filled round the player (Q214; off in scenes without it). */
  traffic?: { spawn: SpawnSpec; extra?: readonly SpawnSpec[]; player?: { leg: 'out' | 'back'; fromEnd: number }; skiffs?: boolean }
  /** Parked vessels for looking at (Q274 crews): each `hull` stands `ahead` m ahead of the start and `side` m to the right (negative = left), turned `turn` rad to the left of the start heading. They never move and are not solid. */
  lineup?: readonly { hull: HullKind; ahead: number; side: number; turn?: number }[]
  /** The ghost ship (Q267) drifts in this scene (it is off in the other scenes; free sailing always has it). The scene's clock runs on with the script for it. `ahead`: for a `ghost` start, metres ahead of the ghost along its drift. */
  ghost?: { ahead: number }
  /** Q280: the rescue state the scene starts with, held in memory (nothing is saved): 'aboard' = one of village 1's lost travellers is on the deck; 'whole' = all of village 1's lost are home (see `sceneRescue`). */
  homecoming?: 'aboard' | 'whole'
  /** Q302: for a `dock` start, which village's dock (`slot`) and whether the ship starts out at sea ('approach', inside the offer range) or already docked ('docked': the village menu is up). */
  dock?: { village: number; slot: number; at: 'approach' | 'docked' }
  /** Q470: a `dock` scene that starts docked opens this conversation (the first-visit welcome) over the village menu. */
  talk?: 'welcome' | 'intro' | 'sailTips' | 'choices'
  /** Q239: a race scene on village `village`'s course (a `race` start, or a docked `dock` start for the Mayor's screen): 'mayor' = docked, the Mayor screen up with the race rows; 'start' = 45 m before the start gate, the race armed; 'run' = on the first leg, running (14 s); 'missed' = 8 m before mark 1 but beside it, in its wing (the race is lost within a second); 'finish' = 40 m before the finish gate with every mark taken (the clock set to a Gold run); 'report' = docked, the Mayor's Gold request won (the report row). Held in memory, nothing is saved. */
  race?: { at: 'mayor' | 'start' | 'run' | 'missed' | 'finish' | 'report'; village: number }
  /** Q342: a photo-request scene (Harold's camera is the player's, the ladder of `village`'s Mayor is in the stated state; src/main.ts scenePhotoSetup): 'mayor' = docked, the Mayor screen up with rung 0 open; 'show' = docked, rung 0 taken ('Show the photo of ...'); 'ruins' = `lighthouse` start at noon, the fallen-lighthouse request accepted (Q785; the first village whose ladder has one: `village` is only the first guess). */
  photoReq?: { at: 'mayor' | 'show' | 'ruins' | 'camera'; village: number; /** Q801: the Mayor's ladder is this one kind only (the found places are marked explored): the Mayor row of a houseboat village, a rock village, a forest's treehouse. 'camera' = nothing but Harold's camera is the player's (the spyglass scenes). */ kind?: PhotoKind }
  /** Q802: a trophy scene (in memory only; Harold's camera is the player's): 'site' = a `trophy` start 70 m off the first trophy of `site` (facing it; a liner's: use a `lane` start), 'mayor' = docked at village 1 with `found` trophies photographed and not shown, the Mayor screen up with the trophy row. */
  trophy?: { at: 'site' | 'mayor'; site?: TrophySite; found?: number }
  /** Q769: the builder scenes (in memory only): 'mayor' = docked at the builder's village (stage 0), the Mayor screen up with 'Ask <builder> about the lighthouse' and the fallen lighthouse's map cell explored (the Quests tab shows 'Find a builder for the lighthouse'); 'site' = a `repair` start at the work spot beside the fallen pieces; 'rebuilt' = a `lighthouse` start (stage 3: the tower stands, dark). `stage`, `pile` and the scene's `timber` (loads aboard) are the job's state. */
  builder?: { at: 'mayor' | 'site' | 'rebuilt'; /** The builder's stage the scene starts at (in memory; default 0). */ stage?: 0 | 1 | 2 | 3; /** Slice 3: the loads of lumber piled at the fallen lighthouse (in memory). */ pile?: number }
  /** Q770: the retired keeper's scenes (in memory only): 'mayor' = docked at his village (stage 0), the Mayor screen up with 'Ask <keeper> about the Night Watch' and the Night Watch's map cell explored; 'site' = a `nightwatch` start at the work spot at the foot of the tower. `stage` = the keeper's stage the scene starts at (default 0). */
  operator?: { at: 'mayor' | 'site'; stage?: 0 | 1 | 2 | 3 }
  /** Q544 / Q547: an Almanac scene: 'all' = every entry found (storms and big cats still new) with the Logbook open on the Almanac; 'notice' = sailing, the big cats' entry just found and its notice up. */
  almanac?: 'all' | 'notice'
  /** Q472: a `dock` scene that starts docked runs the one-off events after the welcome (travellers aboard are brought home, then the mayor's reward conversation). */
  visit?: 'events'
  /** Q471: the Harbour master has something to do (the sand ship's hull damaged, a traveller waiting at the pier). */
  harbour?: boolean
  /** Q483: every village's DEFENCE in this scene (held in memory: the guards in the corner towers, src/sim/villageDefence.ts). Default 0 (no guards); the dev route `defence` in the test hook overrides it. */
  defence?: number
  /** Q473: the vessel the scene sails (default: the sand ship; `?vessel=` still overrides). */
  vessel?: Vessel
  /** Q473: loads of timber aboard at the start (default 0; held in memory only). */
  timber?: number
  /** Q261: the animals this scene shows, forced into a state held in memory (nothing is saved): `herd` = a cow herd grazing a half eaten pasture 50 m ahead, `hunt` = a hungry lion pride 120 m from a deer herd, `fight` = a lion pride and a tiger group 40 m apart, `fish` = the sand fish school present from the start (the scene sails in the dunes). The `animals` start places the ship for the first three. Scenes without this have no animals (the older scenes stay as they were built). */
  animals?: { kind: AnimalSceneKind | 'fish' }
  /** Q660 S2: the house cats (src/sim/pets.ts) live in this scene (free sailing has them always; a scene starts them afresh, nothing is saved). */
  pets?: boolean
  /** Q260: the trains of this scene (they wander in free sailing; a scene forces its own state, held in memory): `at` = 'runner' (the home village's runner is about 10 s from locking onto the express: a villager waits, a person aboard is bound for that village; the ship starts 45 m from the meeting place) 'obstacle' (the express heads straight for the biggest scattered rock near the world's middle; the ship starts 60 m beside the rock) or 'bump' (the ship is parked, gear 0, on the express's path 150 m ahead of it: trains never yield, the ship is shoved aside). */
  trains?: { at: 'runner' | 'obstacle' | 'bump' | 'behind' | 'alongside' }
  /** Q312: the lock-on scenes (with `trains.at: 'alongside'`): train `train`'s car `car` is beside the ship (14 m out on `side`: +1 = the car's right, +n), both at the train's speed (the scene's `speed`); `at`: 'approach' = the ship is free, the prompt is up when it matches (the screenshot hooks lock it), 'locked' = the train menu is up from the first frame. */
  trainDock?: { train: 0 | 1; car: number; side: 1 | -1; at: 'approach' | 'locked' | 'riding'; /** Q639: the train is BUSY: the village runner is booked on it and chasing it from 120 m behind the car (about 20 world s of busy: 12 s to catch up and 7 s of transfer), so the prompt says to catch up. */ busy?: 'runner' }
  /** Q376: a fight (Q497: real-time) is made on the first tick against a pirate ship of `kind` (the dice are `seed`); `start` = a prepared state: 'near-win' (the pirate's hull is nearly gone), 'near-loss' (yours is). The ship is stopped; the pirate lies parallel, TUNING.battle.gap m to starboard (src/sim/battleSetup.ts). */
  battle?: { kind: HullKind; seed: number; start?: 'near-win' | 'near-loss' | 'sail-down' }
  /** Q376 slice 2: ONE pirate on trade route `route` (a `pirates` start), `ahead` m ahead of the player along the leg (the player faces it), `hull`, `state`; `sight`: the player stands where the pirate is in 'clear' sight, or 'hidden' by the ground (the first such spot along the leg: the sight rule). Free sailing and Utopia have their own pirates (src/sim/pirates.ts spawnPirates); a scene without this has none. */
  pirates?: { route: number; ahead: number; hull: PirateHull; state: PirateState; sight: 'clear' | 'hidden' }
  /** The waypoint the scene starts with, in world metres (held in memory, nothing is saved): the light column / HUD hint / map marks can be looked at without placing one by hand (the highlights, Q297). */
  waypoint?: { x: number; z: number }
  /** Q235: the dust the scene shows, 0 (clear: exactly the look before dust) .. 1 (thick). Default 0; free sailing uses the saved weather. */
  dust?: number
  /** Q439: a dust storm is on in this scene (held in memory, nothing is saved): 'coming' = one aimed at you that arrives after the warning, 'inside' = you start in its core, 'region' = only the perpetual storm of the cut-off region, 'region-light' (Q772 S0) = that storm eased to the light level both lit lighthouses leave, 'wall' = a grown one dead ahead with its edge about 200 m away, coming at you (Q558 S1 / Q580: the wall seen from outside; `sceneStorms`, src/sim/storms.ts). */
  /** `tier` (Q558 S5): the storm's tier, default 'dust'. */
  storm?: { at: 'coming' | 'inside' | 'region' | 'region-light' | 'wall'; tier?: StormTier }
  /** Q518: the pirate LINE's ships (src/sim/pirateLine.ts) patrol in this scene (a `line` start: `ahead` m from the middle of ship `ship`'s beat on the outside of the line, facing it). Needs `world` (the seed's world). */
  line?: { ship: number; ahead: number; /** Q772 S0: only the START spot (outside the line); no line ships. */ quiet?: boolean }
  /** Q771: named pirate ship `k` (src/sim/namedPirates.ts: Romulus, Little Horn, Ursula; seed 1 only) is in this scene on its haunt inside the south-west region, in `state` (default patrol); the player (a `named` start) stands `ahead` m from it along its beat, facing it, in sight. Needs `world`. */
  named?: { k: number; ahead: number; state?: PirateState }
  /** Q794: with `named`, the scene shows the AFTER-THE-BASE pair instead of the named ship (src/sim/namedPirates.ts `afterHaunt`: the small ship on the haunt of k = 1, the large on k = 0; the player is placed by `named` as usual). The pirate base is destroyed: no named ship, no line, no bands. */
  after?: boolean
  /** Q772 S1: the pirate base (src/sim/baseLayout.ts; seed 1 only) stands in this scene; a `base` start puts the ship `ahead` m from its middle, facing it, on open water (the gate side first). Needs `world`; the base is NOT in the other scenes. */
  base?: { ahead: number; /** Q772 S3b: 'down' = the three named ships are sunk (the base's walls can be broken); else one still sails (unbreakable). */ named?: 'down'; /** Q772 S3b: the ship lies broadside to the base (it on the starboard side) instead of heading at it: the guns can fire. */ side?: boolean; /** Q772 S4: the damage the base starts with (walls left of 24, guns working on each side of 2): its pieces lie as `crumble` says. */ damage?: { hull: number; guns: [number, number] }; /** Q772 S5: the base is in RUINS (every piece lies, nothing solid): the world after the ending. */ ruins?: boolean; /** Q772 S5: the ending plays when the scene starts, from this phase (src/sim/baseEnding.ts; nothing is saved, and the scene ends in the ruins). */ ending?: 'fall' | 'calm' | 'tour' | 'home' }
  /** Q440: the finds this scene shows (the builders are in src/sim/finds.ts): 'after' = three uncovered ahead (chest ~40 m, crate ~70 m, wreck ~110 m), 'chest' / 'wreck' = the ship is stopped near one half-buried find. */
  finds?: 'after' | 'chest' | 'wreck'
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

/** Q802: the `trophy` start: 70 m (then 100, 130) from the first trophy of the scene's site, from the side it faces (`out`: the first of 16 directions from there) on open ground with the trophy in sight over the ground, facing it (the ship's heading convention: forward = (-sin, -cos)). The origin when the world has none. */
function trophyStart(scene: Scene): { x: number; z: number; heading: number } {
  const t = getTrophies(scene.seed).find((q) => q.site === (scene.trophy?.site ?? 'outcrop') && !q.deck)
  if (!t) return { x: 0, z: 0, heading: 0 }
  const face = (px: number, pz: number): { x: number; z: number; heading: number } => ({ x: px, z: pz, heading: Math.atan2(-(t.x - px), -(t.z - pz)) })
  for (const loose of [false, true]) for (const d of [70, 100, 130]) for (let k = 0; k < 16; k++) {
    const a = (t.out ?? 0) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8, px = t.x + Math.sin(a) * d, pz = t.z + Math.cos(a) * d
    if ((loose || shipCanBeAt(scene.seed, px, pz)) && !marinaNear(scene.seed, px, pz, 10) && !trophyHidden(scene.seed, t, { x: px, y: heightAt(scene.seed, px, pz) + 10, z: pz }, { x: t.x, y: t.y + cupMid(), z: t.z })) return face(px, pz)
  }
  return face(t.x + 70, t.z)
}
/** Q770: the `nightwatch` start: at the work spot at the foot of the Night Watch (the whole lighthouse; src/sim/lighthouseRepair.ts `nightWatchSpot`), facing the tower. */
function nightWatchStart(seed: number): { x: number; z: number; heading: number } {
  const l = getLighthouses(seed).find((q) => !q.broken)
  if (!l) throw new Error('no whole lighthouse')
  const p = nightWatchSpot(seed, l)
  return { x: p.x, z: p.z, heading: Math.atan2(p.x - l.x, p.z - l.z) }
}
/** Q769 slice 3: the `repair` start: at the fallen lighthouse's work spot (src/sim/lighthouseRepair.ts `repairSpot`), facing the fallen pieces. */
function repairStart(seed: number): { x: number; z: number; heading: number } {
  const l = getLighthouses(seed).find((q) => q.broken)
  if (!l) throw new Error('no fallen lighthouse')
  const p = repairSpot(seed, l), m = fallenCentre(l)
  return { x: p.x, z: p.z, heading: Math.atan2(p.x - m.x, p.z - m.z) } // (forward(psi) = (-sin psi, -cos psi) points at the pieces)
}
const none: ShipInput = { steer: 0, gearDelta: 0, brake: 0 }
/** Wind blowing toward +x: with heading -PI/2 (facing +x) it is dead astern, with heading 0 (facing -z) it is on the beam. */
const BEAM: Wind = { dx: 1, dz: 0, speed: 12 }
/** Wind blowing along the ship's heading, i.e. dead astern whatever way the start faces. */
const ASTERN = (heading: number): Wind => { const [dx, dz] = forward(heading); return { dx, dz, speed: 12 } }
/** Wind blowing toward the ship from dead ahead, whatever way the start faces: what is upwind is in front (Q558 S1: the storm wall scene). */
const HEADWIND = (heading: number): Wind => { const [dx, dz] = forward(heading); return { dx: -dx, dz: -dz, speed: 12 } }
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
  { name: 'village-sizes', description: 'Eight villages side by side on flat ground (Q300): a hamlet, a village, towns and cities in different wall shapes (square, hexagon, rectangle, octagon, L) with their docks, gardens and markets. Free sailing between them; use the debug camera to look from above.',
    seed: 1, terrain: FLAT, sizes: true, wind: BEAM, start: 'origin', heading: 0, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'village-condition', description: 'One city in its four conditions side by side (Q301): ruined (breached walls, no docks, stump towers, bare garden), degraded, restored, and the full ultimate village. Free sailing between them; use the debug camera to look from above.',
    seed: 1, terrain: FLAT, conditions: true, wind: BEAM, start: 'origin', heading: 0, gear: 0, speed: 0, script: () => none, seconds: 20 },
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
  { name: 'trade-ship', description: 'The home village at noon, you at the dock facing along the wall (Q338: you start on the berth lane beside the quay, the very place the trader berths at). The trade ship from the next village comes in along the village front to its berth and slows to a stop in 14 s, then waits 20-40 s and sails off the other way. Your engine idles: give it throttle and drive into the ship to feel the bump and the rumble; it slows and steers round you if it has room (park on its lane with trade-ship-blocked to watch). The route is cleared of rocks and palms.',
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
  { name: 'village-docks', description: 'The home village at noon (Q338): a hamlet has ONE dock, out of the gate: a pier of five planks runs straight out from the wall and ends in a quay, a row of planks parallel to the wall with a flag and a lamp at each end; you are at the home dock beside the quay, facing along the wall. Three trade ships come in one after another along the village front: the first lies at the home berth (about 36 m out, 22 m beyond the wall, the lane beside the quay), the others wait their turn out at sea until it leaves (traders use only the gate dock for now). The loose barrels, chests and crates that used to stand outside the gate are gone. (The bigger villages have 2 or 3 docks, one per wall side: see village-sizes.)',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, traffic: { spawn: { route: 0, leg: 'back', fromEnd: 90, hull: 'cargoA' }, extra: [{ route: 0, leg: 'back', fromEnd: 190, hull: 'cargoB' }, { route: 0, leg: 'back', fromEnd: 290, hull: 'tow' }] }, script: () => none, seconds: 60 },
  { name: 'garden', description: 'The home village garden at 10:00 (Q292): a 6 x 4 m fenced plot (Q303: 1.5 x the old 4 x 4 m) with two rows of four cells (corn and wheat) in the dirt rows, at their own growth stages, a gate swung open on the side that faces the village centre. Villagers walk in through the gap, tend the rows (crouched, hands in the soil), pick ripe cells (the pumpkin or carrot in their hand), carry them to the cargo spot beside the pier road (the village keeps the goods), and while a trade ship lies at the berth the docker carries crates from the cargo spot to the pier end. The garden takes one of the free house slots, so a village has about one market stall fewer. Orbit the camera in from the dock (the garden is inside the walls).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'noon', plus: Math.round(todOfHour(0, 10) - dayMoments().noon) }, script: () => none, seconds: 40 },
  { name: 'ghost-ship', description: 'Midnight. A pale, see-through ghost ship drifts across open water; you start 300 m ahead of it, facing it, gear 1. It is faintest up close and clearer from a distance; come within 90 m and it vanishes for the rest of its 45 s haunt (it is back elsewhere with the next one).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'ghost', ghost: { ahead: 300 }, gear: 1, speed: 6, time: { at: 'midnight', plus: -30 }, script: () => none, seconds: 40 },
  { name: 'night-fleet', description: 'Night at the home village: an ocean liner at anchor 70 m off the berth with lit windows and lamps, a tow boat, and the skiffs of the bubble, each with its glow; the nearest vessel casts one real light.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'midnight', plus: -30 },
    traffic: { spawn: { kind: 'liner', leg: 'back', fromEnd: 130 }, extra: [{ route: 0, leg: 'back', fromEnd: 70, hull: 'tow' }, { route: 0, leg: 'out', fromEnd: 100000, hull: 'tug' }], skiffs: true }, script: () => none, seconds: 40 },
  { name: 'stranded', description: 'Noon in the open desert, 35 m from a stranded traveller\'s camp (a fire, a pennant, a little boat), facing it, gear 1. The traveller waves and jumps for you. With &auto the script rolls in and brakes within pickup range; then press Interact (Cross / E / Enter, the ABOARD button on touch) to take them aboard: they walk to the hull and stand on your deck.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'stranded', gear: 1, speed: 5, script: (t) => (t > 3.2 ? { steer: 0, gearDelta: 0, brake: 1 } : none), seconds: 12 },
  { name: 'rift', description: 'Noon, 45 m from the lip of a rift (Q258): a canyon full of white fog (Q563) in the badlands, 44-72 m wide and 14 m deep, with a steep wall and a low raised lip. You face its widest point, gear 2. The rift is solid like a rock for slow touches and every other ship; your ship, if it goes into the lip at 5 m/s or more, is swallowed (Q758: a fall, a black card, a wake at the nearest village with a dock, 1 hull damage). The ship starts at 8 m/s straight at the lip, so the swallow plays with or without &auto. The minimap and the map show the canyon white, like its fog (Q564).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'rift', gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'outcrop', description: 'Noon, 55 m from a rock village (Q286): a terraced outcrop of Kenney Mini Arena blocks, 20-32 m on a side and 4-8 m high, a staircase climbing its middle to a plateau with a statue, columns, banners and low walls, trees on the terraces. You face the foot of the stairs, gear 2. The outcrop is solid like a rock (a ring of circles round its foot): with &auto the ship rolls up to it, bounces off its wall (rumble) and slides along it.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'outcrop', gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'outcrop-life', description: 'Noon, 55 m from a rock village (Q286 slice C): the same terraced outcrop, now with its 4 to 6 inhabitants (a knight on guard and civilians) walking the stairs and the plateau: they look out from the lookouts, chat on the plaza, stroll down to the foot of the stairs, each a simulated agent (not a function of the clock). The ship idles in front of the stairs, gear 0 (steer the camera round with the mouse or the right stick; they are drawn within 160 m).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'outcrop', gear: 0, speed: 0, script: () => none, seconds: 60 },
  { name: 'marina', description: "Noon, 55 m from the big houseboat village of world 1 (Q238; internal id `marina`): 6-10 Kenney houseboats moored along a plank walkway, each on its own gangplank, with a T-shaped quay at the near end, buoys, a flag and spear torches, standing on level flats where the dunes never drift, one little person to each houseboat about the planks (the keeper, fishers at the quay's ends; slice 3). You face the middle of the walkway, gear 2. The houseboats and the walkway are solid (circles along each hull, the walkway one group): with &auto the ship rolls up to the houseboats, bounces off them (rumble) and slides along.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'marina', gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'marina-dock', description: "Noon, the ship lies at the T-quay of seed 1's big houseboat village (Driftwood Row; Q238 slice 2, place id 100) with its menu open: the keeper's window beside the panel, four rows (Sleep and Sell supplies held, News, Set sail). Undock and dock again with the __spike.dockNow() test hook.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 100, slot: 0, at: 'docked' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'marina-skiff', description: "Noon at the big houseboat village of world 1 (Q238 slice 4: village skiffs go on errands there): the sail boat the test hook `__spike.marinaSkiff()` moors lies at the end of the quay (the +v end, nose out, on the water side, clear of the mooring lane); the screenshots (`node tools/screenshots.mjs marina-skiff`) draw the player's ship up at the berth beside it, and the Almanac picture of the houseboat villages is taken here. You start 55 m off the walkway like scene `marina`.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'marina', gear: 0, speed: 0, traffic: { spawn: { route: 0, leg: 'back', fromEnd: 90 }, skiffs: true }, script: () => none, seconds: 20 },
  { name: 'marina-night', description: "Midnight, 55 m from the big houseboat village of world 1 (Q238 slice 3), gear 0, facing the middle of its walkway: the houseboats' windows glow, the four spear torches on the quay and the walkway's end burn (the village flames and glows, no light of their own) and everybody is asleep inside their houseboat (not drawn). By day (scene `marina`) the people are about the planks.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'marina', gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 20 },
  { name: 'race-mayor', description: "Noon, docked at village 1 of world 1 (Q239; the Mayor's race rows): the Mayor screen shows 'Race the <village> course' (held: sets sail at once and arms the race; its note the three target times for the sand ship), the Mayor's Bronze request ('Request: Bronze on the course', held: accept; pays 10) and the news.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, race: { at: 'mayor', village: 1 }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'race-start', description: "Noon, 45 m before the start gate of village 1's race course (Q239), the race ARMED, gear 2 at 8 m/s on the gate's line: the HUD timer reads 'Start', the gate and the first mark are lit gold; pass the start gate to run the clock (hold Cross to quit).",
    seed: 1, world: true, props: true, wind: BEAM, start: 'race', race: { at: 'start', village: 1 }, gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'race-run', description: "Noon, on the first leg of village 1's race course (Q239), the race RUNNING (14 s): the HUD timer reads '0:14.x · Mark 1 of K', the next mark is lit gold, every sailing offer is off and the touch button / hint says QUIT: hold to quit the race.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'race', race: { at: 'run', village: 1 }, gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'race-missed', description: "Noon, 8 m before mark 1 of village 1's course but beside it, in the mark's wing (Q239): the race is lost within a second ('Missed mark 1 of K: race lost'), the timer disappears, nothing is recorded.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'race', race: { at: 'missed', village: 1 }, gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'race-finish', description: "Noon, 40 m before the finish gate of village 1's course with every mark taken (Q239), the clock set so the run ends inside the sand ship's Gold time (add &auto: the script holds full throttle and the ship sails through the gate): one notice with the time and the medal, the record kept (in memory: nothing is saved in a scene), the Races tab appears in the Logbook.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'race', race: { at: 'finish', village: 1 }, gear: 2, speed: 8, script: () => ({ ...none, throttle: 1 }), seconds: 20 }, // (with &auto the script holds full throttle: the ship sails through the gate)
  { name: 'photo-mayor', description: "Noon, docked at village 1 of world 1 (Q342; Harold's camera is yours): the Mayor screen shows the race rows and, right after them, the Mayor's open photo request 'Photo request: <subject>' (held: accept; its note says the pay). Hold Cross on it: it greys and the Quests tab gets 'Photograph <subject>'.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, photoReq: { at: 'mayor', village: 1 }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'photo-show', description: "Noon, docked at village 1 of world 1 (Q342): the Mayor's first photo request is TAKEN, the Mayor screen shows 'Show the photo of <subject>' (held: the Mayor pays and the next rung opens).",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, photoReq: { at: 'show', village: 1 }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'photo-ruins', description: "Noon, 140 m from the fallen lighthouse (Q342, Q785; Harold's camera is yours): a Mayor's request for a photo of the fallen lighthouse is accepted. Open the spyglass (Y / R3), aim at the tower and shoot (F / Square): one notice names the Mayor's village and the request is taken.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse', photoReq: { at: 'ruins', village: 1 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'photo-marina', description: "Noon, docked at village 1 of world 1 (Q801; Harold's camera is yours): the Mayor's open photo request is for a houseboat village ('Photo request: a houseboat village', held: accept; the pay is in its note); the world's houseboat villages are marked explored, so the Quests tab gets a waypoint to the nearest.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, photoReq: { at: 'mayor', village: 1, kind: 'marina' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'photo-rock', description: "Noon, docked at village 1 of world 1 (Q801): the Mayor's open photo request is for a rock village ('Photo request: a rock village').",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, photoReq: { at: 'mayor', village: 1, kind: 'rock' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'photo-treehouse', description: "Noon, docked at village 1 of world 1 (Q801): the Mayor's open photo request is for a treehouse or lookout in a forest ('Photo request: a treehouse or lookout in a forest').",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, photoReq: { at: 'mayor', village: 1, kind: 'treehouse' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'trophy-liner', description: "Noon, 50 m behind the big liner of world 1 (Q802; Harold's camera is yours): a gold cup turns on the liner's aft deck (it moves with the liner). Open the spyglass (Y / R3), aim at the cup and shoot (F / Square): 'A trophy! 1 of 10', and the Photos tab counts it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'lane', gear: 0, speed: 0, traffic: { spawn: { kind: 'liner', leg: 'back', fromEnd: 250 }, player: { leg: 'back', fromEnd: 300 } }, photoReq: { at: 'camera', village: 1 }, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 40 },
  { name: 'trophy-liner-small', description: "Noon, 50 m behind the small liner of world 1 (Q802; Harold's camera is yours): a gold cup turns on its aft deck. Open the spyglass and shoot it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'lane', gear: 0, speed: 0, traffic: { spawn: { kind: 'liner', leg: 'back', fromEnd: 250, hull: 'linerSmall' }, player: { leg: 'back', fromEnd: 300 } }, photoReq: { at: 'camera', village: 1 }, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 40 },
  { name: 'trophy-rock', description: "Noon, 70-130 m from the first rock village's trophy (Q802; Harold's camera is yours): a gold cup turns on the top terrace. Open the spyglass and shoot it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'trophy', trophy: { at: 'site', site: 'outcrop' }, photoReq: { at: 'camera', village: 1 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'trophy-island', description: "Noon, 70 m from the first island trophy (Q802; Harold's camera is yours): a gold cup turns on the island's plateau near the rim. Open the spyglass and shoot it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'trophy', trophy: { at: 'site', site: 'island' }, photoReq: { at: 'camera', village: 1 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'trophy-forest', description: "Noon, 70-130 m from the forest trophy (Q802; Harold's camera is yours): a gold cup turns on the roof of a forest's lookout or treehouse. Open the spyglass and shoot it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'trophy', trophy: { at: 'site', site: 'forest' }, photoReq: { at: 'camera', village: 1 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'trophy-lighthouse', description: "Noon, 70-130 m from the lighthouse trophy (Q802; Harold's camera is yours): a gold cup turns at the foot of a lighthouse tower, on the side with the best view. Open the spyglass and shoot it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'trophy', trophy: { at: 'site', site: 'lighthouse' }, photoReq: { at: 'camera', village: 1 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'trophy-marina', description: "Noon, 70 m from the houseboat village's trophy (Q802; Harold's camera is yours): a gold cup turns at the far end of the walkway. Open the spyglass and shoot it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'trophy', trophy: { at: 'site', site: 'marina' }, photoReq: { at: 'camera', village: 1 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'trophy-pay', description: "Noon, docked at village 1 of world 1 (Q802): three trophies have been photographed and not shown yet; the Mayor screen has 'Show the trophy photos' (held: the Mayor pays 25 coins for each, once).",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, photoReq: { at: 'camera', village: 1 }, trophy: { at: 'mayor', found: 3 }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'herds-more', description: "Noon, 50 m from one of the herds added in Q801 (the world has twice as many herds as before: 6 cows' and 4 deer herds): it grazes ahead.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'animals', animals: { kind: 'herdMore' }, gear: 0, speed: 0, script: () => none, seconds: 30 },
  { name: 'builder-mayor', description: "Noon, docked at village 1 of world 1, the builder's village (Q769): the Mayor screen shows 'Ask Otto about the lighthouse' (held: he asks for lumber and comes aboard, then the Quests tab shows 'Take Otto to the fallen lighthouse'); the fallen lighthouse's map cell is explored, so the Quests tab shows 'Find a builder for the lighthouse'.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, builder: { at: 'mayor' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'lighthouse-repair', description: "Noon, parked at the work spot beside the fallen lighthouse's lamp room and roof (Q769, seed 1), the builder aboard (stage 2) and the 6 loads of lumber piled: the prompt reads 'Hold to rebuild the lighthouse' (touch: BUILD). Hold Interact: the lamp room and the roof are lifted from the sand back onto the tower (a letterboxed cinematic, Circle / Backspace skips), and the tower stays dark.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'repair', builder: { at: 'site', stage: 2, pile: 6 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'lighthouse-unload', description: "Noon, parked at the work spot beside the fallen lighthouse (Q769, seed 1), the builder aboard (stage 2), 2 loads of lumber piled and 3 aboard: the prompt reads 'Hold to unload lumber'; holding Interact moves the 3 loads onto the pile (5 of 6; the prompt then says the builder needs 6 lumber, 5 there).",
    seed: 1, world: true, props: true, wind: BEAM, start: 'repair', builder: { at: 'site', stage: 2, pile: 2 }, timber: 3, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'operator-mayor', description: "Noon, docked at the retired keeper's village in world 1 (Q770): the Mayor screen shows 'Ask Walter about the Night Watch' (held: his short talk, he comes aboard, the Quests tab then shows 'Take Walter to the Night Watch'); the Night Watch's map cell is explored, so the Quests tab shows 'Find the old lighthouse keeper'.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 4, slot: 0, at: 'docked' }, operator: { at: 'mayor' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'nightwatch-light', description: "Midnight, parked at the work spot at the foot of the Night Watch (Q770, seed 1), the retired keeper aboard (stage 2): the prompt reads 'Hold to light the lamp' (touch: LIGHT). Hold Interact: a short letterboxed scene (Circle / Backspace skips), the keeper climbs to the lamp room, the lamp catches and the tower shines.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'nightwatch', operator: { at: 'site', stage: 2 }, gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'nightwatch-day', description: "Noon, the same spot (Q770): the keeper is aboard but it is day, so the prompt reads 'Come back at night' and nothing can be held.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'nightwatch', operator: { at: 'site', stage: 2 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'nightwatch-lit', description: "Midnight, at the work spot at the foot of the Night Watch (Q770, seed 1), facing it: the keeper has lit it (stage 3): fire in the lamp room and the beam turning; no prompt.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'nightwatch', operator: { at: 'site', stage: 3 }, gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'nightwatch-keeper', description: "Noon, at the work spot at the foot of the Night Watch (Q770 / Q799 / Q800, seed 1), facing it: the keeper (stage 3) stands at the foot of the tower, not in his village, and a supply skiff lies moored beside the spot (the screenshot tool stages it with __spike.keeperSkiff); the skiffs of the bubble sail on round it.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'nightwatch', operator: { at: 'site', stage: 3 }, gear: 0, speed: 0, traffic: { spawn: { route: 0, leg: 'back', fromEnd: 90 }, skiffs: true }, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'lighthouse-rebuilt', description: 'Noon, 140 m from the lighthouse that was fallen (Q769, seed 1), facing it: the builder has raised it again (stage 3), a whole tower of four pieces with its fire lit (Pavel 2026-11-29), nothing lying at its foot.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse', builder: { at: 'rebuilt', stage: 3 }, gear: 0, speed: 0, time: { at: 'noon', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'lighthouse-rebuilt-lit', description: 'Midnight, 140 m from the rebuilt lighthouse (Q769; Pavel 2026-11-29: lit): the tower stands whole and its beam turns, with the pool of light at its foot; the other tower stays dark.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse', builder: { at: 'rebuilt', stage: 3 }, gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'race-report', description: "Noon, docked at village 1 of world 1 (Q239): the Mayor's Gold request is won (the Bronze and Silver rungs paid), the Mayor screen shows 'I won Gold on the course' (held: report, pays 35).",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, race: { at: 'report', village: 1 }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'forest', description: 'Noon, 55 m from a forest (Q289): an irregular wooded region about 70-250 m across of Kenney Mini Forest trees (7-14 m tall), undergrowth (no rocks since Q784) on a dark forest floor, with 2 to 4 posts (a lookout or a treehouse) 8-20 m in from the edge, each with a person on the deck. You face the forest at the side of its first post, gear 2. Q473: every tree of the edge ring and the interior can be felled: below 3 m/s the ring is solid (like a rock), at 3 m/s or more with &auto the ship tears trees down (each gives a load of timber if the hold has room). The minimap and the map show a dark green patch.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'forest', gear: 2, speed: 8, script: () => none, seconds: 20 },
  { name: 'forest-life', description: 'Noon, 32 m from a forest (Q289 slice C): the same forest, parked at the edge in front of its first post, gear 0. The people on the posts idle and look about (simulated agents, not a function of the clock); within 60 m they turn to face the ship, and turn back to their own watch when it leaves (steer the camera round with the mouse or the right stick).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'forest-near', gear: 0, speed: 0, script: () => none, seconds: 60 },
  { name: 'lighthouse', description: 'Midnight, 140 m from a lighthouse (Q268; on a spires island it stands on the main spire, on a rock village on the plateau), facing it, gear 0: a pirate-kit tower (base, windowed middle, lamp room, roof; Q785: the first lighthouse is broken, its lamp room and roof lying at the rock\'s foot, and both are dark, so no lamp, beam or pool shows) with a glowing lamp when lit, and a beam that turns about once every 6.7 s (it follows the day clock: a machine). The one real light of the nearest lit lighthouse sits on the beam 45 m out and sweeps a pool of light over the ground (the quality ladder switches it off at step 3). By day the lamp is dark. The lighthouse is marked on the minimap and the world map once its fog cell is explored. Steer the camera round with the mouse or the right stick.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse', gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'lighthouse-far', description: 'Midnight, 900 m from the same lighthouse, facing it, gear 0: (Q785: both lighthouses are dark now, so nothing shows: the beacon is drawn only for a lit one) the tower and the beam are beyond the fog (it ends at 380 m at night), so a far beacon is drawn like a star on the sky sphere in the lamp\'s direction, small and steady and flaring each time the beam points at the camera. Sail toward it.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse-far', gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, script: () => none, seconds: 30 },
  { name: 'waypoint', description: 'Noon, at the origin facing north (-z), gear 0 (the highlights, Q297): a waypoint stands 150 m ahead and 40 m to the right, a cyan-green column of light from the ground up to 200 m (constant glow, not tied to the day), the HUD says "Waypoint 160 m N"; the minimap and the map show its marker. Press the touchpad / M and move the cursor (left stick, W A S D) to set another.',
    seed: 1, wind: BEAM, start: 'origin', heading: 0, gear: 0, speed: 0, waypoint: { x: 40, z: -150 }, script: () => none, seconds: 30 },
  { name: 'waypoint-night', description: 'Midnight, the same place and waypoint as `waypoint`: the column against the dark sky, with the lamp-lit fog thinner at night (380 m).',
    seed: 1, wind: BEAM, start: 'origin', heading: 0, gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, waypoint: { x: 40, z: -150 }, script: () => none, seconds: 30 },
  { name: 'waypoint-far', description: 'Sunset, the waypoint 700 m ahead (beyond the fog, which starts at 150 m by day): the light column is replaced by the far beacon, the same column drawn on the sky sphere in its direction (the lighthouse technique), drawn to 4000 m, farther than anything in the 1536 m world.',
    seed: 1, wind: BEAM, start: 'origin', heading: 0, gear: 0, speed: 0, time: { at: 'sunset', plus: 0 }, waypoint: { x: 0, z: -700 }, script: () => none, seconds: 30 },
  { name: 'homecoming', description: 'Noon, 20 m off the dock of village 1 (Saltwick in seed 1), facing it, stopped (Q280): one of the travellers the village lost is on your deck. Since Q302 a free dock is OFFERED here ("Hold [Cross] to dock at Saltwick", the DOCK button on touch): hold Interact (Cross / E / Enter) about 2 s, the ship docks itself, then the traveller is brought home by itself (Q472) in the village menu: they walk from the deck to the pier of the dock you lie at; the village counts them (the toast, 1/2 on the maps) and a new person lives there on a floor mat. (Where no dock is free the button reads HOME and a tap brings them home, as in Q280.) Give it a few seconds.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'homecoming', gear: 0, speed: 0, homecoming: 'aboard', script: () => none, seconds: 20 },
  { name: 'homecoming-whole', description: 'The same place and hour, but every traveller village 1 lost is already home (Q280): the village is whole again, so a trade ship lies at its berth and the docker carries the garden\'s goods to it (loading resumes only once a village is restored). Orbit in from the pier.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'homecoming', gear: 0, speed: 0, homecoming: 'whole', traffic: { spawn: { route: 0, leg: 'back', fromEnd: 0, berthed: 1e6 } }, script: () => none, seconds: 20 },
  { name: 'dock-approach', description: `Q302 auto-dock (forward only since Q338). Noon, on the lane of dock 1 of village 1 (Saltwick, a city with three docks, in seed 1), 42 m before the quay, facing along the wall toward it, stopped. The prompt "Hold [Cross] to dock at Saltwick" is up (touch: the DOCK button). HOLD Interact (Cross / E / Enter) about 2 s: the ring fills, the letterbox bars slide in, the HUD goes, and the autopilot sails a curve onto the lane and drives straight on, forward, to a stop beside the quay (Circle / Backspace / SKIP skips it); it can come from either end of the lane, whichever is the shorter clear way. Then the village menu shows (D-pad up / down select, Cross chooses, Circle goes to Undock); Undock plays a scene of the ship driving straight on along the lane (it never reverses or turns round), then gives control back.`,
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'approach' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'dock-approach-busy', description: 'Q302: the same approach, but a trade ship lies in the berth of dock 1\'s lane: dock 1 is NOT offered (it would block the ship), the next dock in range, dock 3 (on the wall to its left, 44 m away), is. Wait for the trader to leave (about a minute, or when its wait is over) and dock 1 is offered again. While you are docked at dock 1 the traders hold out at sea.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'approach' }, gear: 0, speed: 0, traffic: { spawn: { route: 0, leg: 'back', fromEnd: 0, berthed: 1e6 } }, script: () => none, seconds: 20 },
  { name: 'dock-menu', description: 'Q302: docked at dock 1 of village 1 with one of its lost travellers on your deck: the village list is up (Q471 / Q583; the traveller aboard is only brought home by the `homecoming-dock` scene). D-pad up / down move the highlight, HOLD Cross (Enter / Space) to choose; hold Cross on Set sail to leave (Circle / Backspace do nothing on the top screen). The controls panel (Triangle / C) shows the list controls.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, homecoming: 'aboard', gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'dock-home', description: 'Q302, Q338: the third dock of Saltwick (village 1), the one on the wall to the left of the gate (the home hamlet has only one dock), 42 m before its quay on its own lane along that wall, facing it: the same hold-to-dock, with the camera on the open side of the moored ship.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 2, at: 'approach' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'talk-welcome', description: 'Q469 / Q470: docked at dock 1 of village 1 (Saltwick) with the mayor\'s welcome up: her portrait at the left, the two first-visit lines typing out in the speech panel, then your reply. Cross / Enter / Space / E / a click or tap finishes the line, goes on to the next, then replies; Circle / Backspace / SKIP shows all the text at once (never skips your reply). The village menu is behind it.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, talk: 'welcome', gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'talk-choices', description: 'Q591 slice 8 (dev test): docked at dock 1 of village 1 (Saltwick) with a test conversation of several REPLIES: three (Tell me more, a greyed Pay 1000 coins: too dear, Goodbye), then two (Ask again, Goodbye). Several replies are a hold list in the speech panel, like the village list: D-pad / Up / Down select, HOLD Cross / Enter / Space (or the mouse button, a finger, on a reply) while the ring fills; a greyed reply is refused (the speaker shakes their head). Circle does nothing at a reply.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, talk: 'choices', gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'first-sail-tips', description: 'Q545: the FIRST-SAIL TIPS, the message box shown once, the first time you set sail (holding Cross on Set sail in the village list): the controls ({L1} / ` / the ? button), the Logbook (R1 / Q / the Book button), the world map (the touchpad / Share / M / the Map button), pirates leave small sailboats alone. The buttons are drawn as your pad\'s pictures, named for keys and touch. Its reply (Set sail) sets sail. Docked at the home village in the sailboat.',
    seed: 1, world: true, props: true, vessel: 'sailboat', wind: BEAM, start: 'dock', dock: { village: 0, slot: 0, at: 'docked' }, talk: 'sailTips', gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'almanac', description: 'Q544: the ALMANAC, the Logbook\'s tab of things you have come across: docked at the home village in the sailboat with every entry found (the storms and the big cats still new) and the Logbook open on the Almanac. Choose an entry to read it (More turns the text\'s pages, Back or Circle / Esc returns to the list); L1 / R1, Tab, Left / Right or a tap on the strip change tab.',
    seed: 1, world: true, props: true, vessel: 'sailboat', wind: BEAM, start: 'dock', dock: { village: 0, slot: 0, at: 'docked' }, almanac: 'all', gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'almanac-notice', description: 'Q547: sailing in the sailboat, the big cats\' entry has just been found: a message names it and the button that opens the Logbook. Press that button (R1 / Q / the Book button) while the message shows and the Logbook opens on the entry.',
    seed: 1, world: true, props: true, biome: 'dunes', vessel: 'sailboat', wind: BEAM, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0, almanac: 'notice', script: () => none, seconds: 30 },
  { name: 'new-game', description: 'Q475: how a NEW GAME starts: docked at the home village (Ember Quay, village 0 in seed 1) in the SAILBOAT, no dust tunnel and no dinghy. The home village shows the storm damage the opening leaves (Q773: a beheaded tower, a broken pier tile, a stranded boat, wreckage). The mayor\'s intro conversation is up (Q773: a mission briefing after the opening scene: the storms came from the south-west, go and find out what happened and help the world heal; the sailboat is yours): Cross / Enter / Space / E / a click or tap finishes the line, goes on, then replies; Circle / Backspace / SKIP shows all the text at once. The reply opens the village list. (In the real game a reload before the reply plays it again.)',
    seed: 1, world: true, battered: true, props: true, vessel: 'sailboat', wind: BEAM, start: 'dock', dock: { village: 0, slot: 0, at: 'docked' }, talk: 'intro', gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'village-dial', description: 'Q471: docked at dock 1 of village 1 (Saltwick) with the village LIST up (no welcome; Q583): rows Mayor, Harbour master, Inn, Set sail and a description of the highlighted one (touch: on a card in the top band). D-pad / arrow keys up / down move the highlight; HOLD Cross (Enter / Space, the mouse button or a finger on a row) for 0.6 s: a gold ring round the Cross picture on the highlighted row fills, then it opens. Let go early and it cancels. Set sail is the last row of the top screen: holding Cross on it is the only way to set sail (Circle / Backspace / Esc do nothing there); inside a category hold Cross on the last row Back to go back (Circle / Backspace / Esc do nothing anywhere in the list, Q591).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'village-harbour', description: 'Q471: the same dock, but the sand ship\'s hull is damaged and a traveller waits at the pier: hold Cross on the Harbour master (portrait: the mechanic): Repair the hull (with its price), Change your sail logo (Emblem / Colour change at once, hold Back to return), Ships (Q505), Back. The waiting traveller is taken aboard at the Inn. Hold Cross on Back to go back to the top (Circle / Backspace do nothing, Q591).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, harbour: true, gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'homecoming-dock', description: 'Q472: docked at dock 1 of village 1 with one of its lost travellers on your deck: the "back home" MESSAGE comes first (Q549: the traveller is home at once, no walk ashore, the coins in the message), then the mayor\'s welcome, then the village list',
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 1, slot: 0, at: 'docked' }, homecoming: 'aboard', talk: 'welcome', visit: 'events', gear: 0, speed: 0, script: () => none, seconds: 20 },
  { name: 'timber-palms', description: 'Q473: the sailboat (empty hold) sails into the palm grove at gear 2 (seed 32): each palm it tears down (3 m/s or more) gives one load of timber while the hold has room (4 loads in the sailboat, Q474), and the stump stays. The Quests menu / the hold toast show the count.',
    seed: 32, world: true, props: true, biome: 'green', vessel: 'sailboat', wind: BEAM, start: 'biome', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'timber-forest', description: 'Q473: the sailboat (empty hold), 32 m from the forest edge, facing it at 8 m/s: it tears trees of the edge ring down (timber while there is room, then lumber logs where the rest fell) and loses speed with each.',
    seed: 1, world: true, props: true, vessel: 'sailboat', wind: BEAM, start: 'forest-near', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'timber-full', description: 'Q473: the sailboat with a FULL hold (4 loads = 8 units, Q474) 32 m from the forest edge at 8 m/s: the trees still fall, and each drops a lumber log where it stood; sail back over a log with room in the hold (toss timber, or deliver it) to pick it up.',
    seed: 1, world: true, props: true, vessel: 'sailboat', timber: roomFor('timber', { travellers: 0, timber: 0 }, 'sailboat'), wind: BEAM, start: 'forest-near', gear: 2, speed: 8, script: () => none, seconds: 30 },
  { name: 'dawn', description: 'Sunrise over the dunes: a low orange sun, a pink horizon and long shadows. With &auto the script holds gear 2 straight ahead; the time is frozen (debug mode: L1 + Square / Circle, or ` + `,` / `.`, scrubs it).',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'sunrise', plus: 9 }, script: () => none, seconds: 30 },
  { name: 'noon', description: 'Noon: the full, white light the game had before the day cycle, here with the new sky code. With &auto the script holds gear 2 straight ahead in the dunes.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'noon' }, script: () => none, seconds: 30 },
  { name: 'dusk', description: 'Sunset: a red-orange sun low over the dunes, a purple sky, the first lanterns would be lit. With &auto the script holds gear 2 straight ahead.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'sunset', plus: -14 }, script: () => none, seconds: 30 },
  { name: 'dust-thick', description: 'Q235: the noon scene in thick dust (1): fog from 20 m past the camera pole, everything hidden by about 170 m, sky and horizon the same tan, motes drifting past. The ship is never fogged.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'noon' }, dust: 1, script: () => none, seconds: 30 },
  { name: 'dust-half', description: 'Q235: the noon scene in medium dust (0.5): compare with noon (clear) and dust-thick.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'noon' }, dust: 0.5, script: () => none, seconds: 30 },
  { name: 'dust-dusk', description: 'Q235: sunset in dust 0.8: a dimmed, reddish sun disc low in the haze (the sky sphere shrinks to stay inside the fog start).',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 2, speed: 8, time: { at: 'sunset', plus: -14 }, dust: 0.8, script: () => none, seconds: 30 },
  { name: 'dust-night', description: 'Q235: the home village at midnight in dust 0.8: lanterns and the moon through a dark brown haze, very few stars.',
    seed: 1, terrain: DUNES, village: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'midnight', plus: -30 }, dust: 0.8, script: () => none, seconds: 20 },
  { name: 'lighthouse-far-dust', description: 'Q235: midnight, 900 m from the lighthouse, in dust 0.9: the far beacon (dimmed 30 % x dust) must still show on the shrunken sky sphere.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'lighthouse-far', gear: 0, speed: 0, time: { at: 'midnight', plus: 0 }, dust: 0.9, script: () => none, seconds: 30 },
  { name: 'herd', description: 'Q261: noon, 50 m from a herd of cows grazing a half eaten pasture on green ground, facing it, gear 0: the herd is a loose cluster of cube-pet cows eating and standing about; the pasture\'s grass tufts are cut down to match its level (0.45; they regrow slowly and shrink as the herd eats). Drive towards them: within 25 m at over 3 m/s they stampede.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'animals', animals: { kind: 'herd' }, gear: 0, speed: 0, script: () => none, seconds: 30 },
  { name: 'hunt', description: 'Q261: noon, a hungry lion pride 120 m from a deer herd, you 70 m to the side, gear 0: within about 30 s the lions stalk to 60 m, sprint after the herd (which bolts when they are within 30 m), and usually kill one (the herd shrinks by one, the pride eats for 30 s).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'animals', animals: { kind: 'hunt' }, gear: 0, speed: 0, script: () => none, seconds: 40 },
  { name: 'cat-fight', description: 'Q261: noon, a lion pride and a tiger group 40 m apart walking towards each other, you 60 m off, gear 0: within 30 m they fight for 6-10 s (rearing and lunging, gesture and dance clips), the weaker side (member count x species weight) loses and runs off for 15 s, and both are in a 120 s cooldown.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'animals', animals: { kind: 'fight' }, gear: 0, speed: 0, script: () => none, seconds: 40 },
  { name: 'housecats', description: "Q660 S2: noon, at the dock approach of Harold's village (village 3 in seed 1): the house cats rest and roam on the pad outside its walls, by the gate (a group of 5-7 with Chubs, the big orange and white one, among them); run the ship past at over 3 m/s within 22 m and they run. Orbit up over the wall to see them.",
    seed: 1, world: true, props: true, wind: BEAM, start: 'dock', dock: { village: 3, slot: 0, at: 'approach' }, pets: true, gear: 0, speed: 0, script: () => none, seconds: 30 },
  { name: 'sandfish', description: 'Q261: noon, in the dunes at about 12 m/s straight ahead (gear 2): a school of 6-10 sand fish swims in the sand beside the bow and leaps out of it every 2-5 s like dolphins, with a small dust puff each time. With &auto the ship brakes after 15 s and, once it is slower than 4 m/s, the school circles it; after 25 s slower than 2 m/s the school leaves.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', animals: { kind: 'fish' }, gear: 2, speed: 12, time: { at: 'noon' }, script: (t) => (t > 15 ? { steer: 0, gearDelta: 0, brake: 1 } : none), seconds: 40 },
  { name: 'train-runner', description: 'Q260: noon, 45 m from the place where a village runner (a small fast ship) meets a train, facing it, gear 0. Trains have NO fixed route: an express (a tug pulling houseboats with ferries between them, Q317) and a freight (cargo ships) wander the map on a whim at a constant 14 m/s, never stopping, steering round everything solid, riding the dunes, and they broadcast where they will be for the next three game hours (60 s) so that boats can meet them. Here the home village\'s runner has read the express\'s schedule: it sails out, chases the train, runs alongside it for 7 s while people hop between the runner and the train (a villager hops onto the train, the person aboard bound for this village hops onto the runner), peels away and sails back to the pier. About 10 s in the runner closes on the train; the transfer runs from about 12 s. Steer the camera round.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'runner' }, gear: 0, speed: 0, time: { at: 'noon' }, script: () => none, seconds: 40 },
  { name: 'train-obstacle', description: 'Q260: noon, 60 m beside the biggest scattered rock formation near the world\'s middle that has a clear start for the express (Q681) (a scaled-up rock: solid, with a mound), facing it, gear 0. The express starts 260 m away heading straight at it with its whim on the far side: it looks ahead along its path (the whole body width) against every solid thing, steers round the rock early at its limited turn rate, and carries on, the cars following the head\'s trail round the bend. Trains are not solid for the ship (keep clear).',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'obstacle' }, gear: 0, speed: 0, time: { at: 'noon' }, script: () => none, seconds: 40 },
  { name: 'train-bump', description: 'Q260: noon, your ship is parked (gear 0) in a clear stretch of desert facing an express that comes straight at it from 150 m away at 14 m/s. The trains are SOLID for the ship now (a few circles per car, like the traders\' hulls) but they never slow, stop or yield: when it arrives you get the usual hit (rumble, thump) and are shoved aside and slid along the cars, never trapped or crushed. Steer out of the way, or let it come. The two trains also steer clear of each other.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'bump' }, gear: 0, speed: 0, time: { at: 'noon' }, script: () => none, seconds: 30 },
  { name: 'train-dock-approach', description: 'Q312: noon, your ship rides 14 m beside car 2 of the express (the second car: a houseboat) at the train\'s speed and heading, in a clear stretch of desert. Keep matching it (the throttle) and the prompt "Hold to come alongside The Dusty Express" shows (touch: the TRAIN button); if you are off in speed (4 m/s) or heading (35 degrees) it says to match them, if you are ahead of or behind the car it says to draw up alongside. HOLD Interact (Cross / E / Enter) about 2 s: the letterbox bars slide in, the ship is carried to 6.6 m from the car on an eased path (Circle / Backspace / SKIP skips it) and locks on: the world FREEZES and the train menu shows (Talk / Passengers / Trade say soon; Undock leaves; mouse, touch, D-pad and arrows all work, Circle / Backspace / Esc go to Undock). Undock plays 2.5 s out to about 13 m and gives the ship back at the train\'s speed.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'alongside' }, trainDock: { train: 0, car: 1, side: 1, at: 'approach' }, gear: 0, speed: 14, time: { at: 'noon' }, script: () => none, seconds: 60 },
  { name: 'train-dock-busy', description: 'Q639: noon, like train-dock-approach (14 m beside car 2 of the express at its speed) but the train is BUSY: the village runner is out chasing it from 120 m behind (about 20 world seconds of busy: the catch-up, then the transfer). The prompt says "The train is busy: hold to catch up" (touch: the CATCH button; the ship need not match the train): HOLD Interact about 2 s: the letterbox bars slide in, 2 s of chase behind the train, the screen goes black while the world runs until the train is free (Skip: the runner still on its way out turns home and the scene ends at once at the train menu, with no approach; one already transferring keeps it going until it is done), then a CUT to the last 2.5 s of coming alongside and the train menu.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'alongside' }, trainDock: { train: 0, car: 1, side: 1, at: 'approach', busy: 'runner' }, gear: 0, speed: 14, time: { at: 'noon' }, script: () => none, seconds: 60 },
  { name: 'train-dock-freight', description: 'Q312: the same lock-on beside car 3 of the freight (a cargo ship with containers), on the car\'s right side: the freight\'s menu is Trade / Cargo / Talk (all soon) and Undock. See train-dock-approach for the controls.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'alongside' }, trainDock: { train: 1, car: 2, side: -1, at: 'approach' }, gear: 0, speed: 14, time: { at: 'noon' }, script: () => none, seconds: 60 },
  { name: 'train-dock-menu', description: 'Q312: locked beside car 2 of the express with the train menu up from the first frame (the world is frozen: the train, the sand and the sky hold still): D-pad / arrows / mouse select, Cross / Enter / click choose, Circle / Backspace / Esc jump to Undock, tap on touch.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'alongside' }, trainDock: { train: 0, car: 1, side: 1, at: 'locked' }, gear: 0, speed: 0, time: { at: 'noon' }, script: () => none, seconds: 60 },
  { name: 'train-undock', description: 'Q312: locked beside the express; the screenshot / test hook (or Undock in the menu) plays the undocking: 2.5 s out to about 13 m beside the car (the world runs again), then the ship is yours again at the train\'s speed with a little outward drift.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'alongside' }, trainDock: { train: 0, car: 1, side: -1, at: 'locked' }, gear: 0, speed: 0, time: { at: 'noon' }, script: () => none, seconds: 60 },
  { name: 'train-ride', description: 'Q597: noon, your boat RIDES at the end of the express (coupled behind its last car, roped like a car): the world runs, the train carries you along its way and you look round with the usual camera (right stick / mouse drag / arrows, zoom). Steering does nothing. Hold Cross (E / Enter, the touch LEAVE button) for 2 s to leave: the boat swings out to the side and is handed back at the train\'s speed. To couple yourself: the train-dock-menu scene, hold Ride along.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'alongside' }, trainDock: { train: 0, car: 6, side: 1, at: 'riding' }, gear: 0, speed: 0, time: { at: 'noon' }, script: () => none, seconds: 60 },
  { name: 'runner-behind', description: 'Q316: noon, 60 m off the home harbour, facing the village, gear 0. The express passes on the LAND side of the village (about 150 m behind its wall) while the runner at the pier has a villager waiting: it never sails through the village to meet it. It reverses out of its berth, goes out along the harbour lane and round the whole village (or stays docked when the way round is too long), never over a pier, a wall or a rock.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'behind' }, gear: 0, speed: 0, time: { at: 'noon' }, script: () => none, seconds: 40 },
  { name: 'train-night', description: 'Q260 with Q235: midnight at the same meeting place in dust 0.6: the headlights of the express (a bright pair at the leading end, a dim pair at the other) glow through the haze and the runner\'s lamps with them, 45 m away, gear 0; the transfer happens as in train-runner.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'trains', trains: { at: 'runner' }, gear: 0, speed: 0, time: { at: 'midnight', plus: -30 }, dust: 0.6, script: () => none, seconds: 40 },
  { name: 'night-village', description: 'The home village at night under stars and a moon: glowing lanterns on the towers, the gate and the pier, and one real light over the village lights the walls. The ship is at the dock.',
    seed: 1, terrain: DUNES, village: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'midnight', plus: -30 }, script: () => none, seconds: 20 },
  { name: 'village-guards', description: 'Q483: the home village at midnight with its defence forced high: every corner tower is manned by a guard (a villager beside the firepit, holding a spear with a flame at its tip), the inner tower\'s watch fire burns, the gate and quay torches are lit. The ship is at the dock.',
    seed: 1, terrain: DUNES, village: true, wind: BEAM, start: 'home-dock', gear: 0, speed: 0, time: { at: 'midnight', plus: -30 }, defence: 9, script: () => none, seconds: 20 },
  { name: 'battle', description: 'Q497, the real-time fight: noon in the real world with no other traffic, your ship stopped on a trade lane, a medium pirate ship 30 m to starboard (side-on, so the cannons face it) that is stalking you. Nothing is on yet: the pirate closes to 70 m and the fight starts by itself, or press Square / F (the AIM button on touch) to open the targeting panel (the world freezes) and fire first. Pick a part (left stick / W A S D over the labels), an action (D-pad / arrow keys along the strip; R or D-pad left / right on Cannons swap round and chain shot), HOLD Cross (Enter / Space, or press and hold a row) to fire: the shot is then SHOWN (the camera follows the ball; Q585), the result is said in the letterbox and the panel comes back with the cannons greyed; the last row, Back to the helm, is the only way out (hold it); the hit chance on each label depends on where the ships lie (a stern rake is good for the crew), the range and the dust. Brace, Patch, Hail and Yield have cooldowns (they count only while the world runs); Yield asks first, in two hold rows.',
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, pirates: { route: 0, ahead: 50, hull: 'pirateMedium', state: 'stalk', sight: 'clear' }, battle: { kind: 'pirateMedium', seed: 11 }, script: () => none, seconds: 20 },
  { name: 'battle-near-win', description: 'Q497: the same fight, but the pirate ship is nearly sunk (3 of 10 hull): one hit on its hull sets it on fire (15 s to put it out, then it sinks). Watch the countdown over the ship and in the panel.',
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, pirates: { route: 0, ahead: 50, hull: 'pirateMedium', state: 'stalk', sight: 'clear' }, battle: { kind: 'pirateMedium', seed: 11, start: 'near-win' }, script: () => none, seconds: 20 },
  { name: 'battle-near-loss', description: 'Q497: the same fight, but YOUR hull is nearly gone (3 of 12): one hit on it sets your ship on fire. Defence (Q637: D-pad / arrows to the row, Left / Right choose Brace or Patch, hold Cross): Brace lowers the chance to be hit, Patch (25 s cooldown) mends the hull and puts a fire out.',
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, pirates: { route: 0, ahead: 50, hull: 'pirateMedium', state: 'stalk', sight: 'clear' }, battle: { kind: 'pirateMedium', seed: 11, start: 'near-loss' }, script: () => none, seconds: 20 },
  { name: 'battle-small', description: 'Q497, tier 2: the real-time fight with the SMALL ship (ship-small: 9 hull, one gun a side, one sail, a crew of two, reload 10 s) against a small pirate ship (6 hull, one gun a side). Noon, no other traffic, your ship stopped, the pirate 30 m to starboard and stalking.',
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipSmall', pirates: { route: 0, ahead: 50, hull: 'pirateSmall', state: 'stalk', sight: 'clear' }, battle: { kind: 'pirateSmall', seed: 11 }, script: () => none, seconds: 20 },
  { name: 'battle-large', description: 'Q497, tier 4: the real-time fight with the LARGE ship (ship-large: 18 hull, one gun a side, two sails, a crew of four, reload 4 s) against a large pirate ship (14 hull) that has lost one of its two sails (it sails at 80 % speed). Noon, no other traffic, the pirate 30 m to starboard.',
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', pirates: { route: 0, ahead: 50, hull: 'pirateLarge', state: 'stalk', sight: 'clear' }, battle: { kind: 'pirateLarge', seed: 11, start: 'sail-down' }, script: () => none, seconds: 20 },
  { name: 'pirate-line', description: 'Q518, the pirate line: the sailboat (no guns) 160 m from a large pirate ship of the line that shuts the south-west; a perpetual dust storm lies behind it. Sail toward it: it stalks and opens fire only once your WHOLE ship is inside the storm region (Q829; sailing along the edge is safe) and a few hits sink the sailboat; turn back and you out-sail it (15 against 11 m/s).',
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'line', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'sailboat', line: { ship: 3, ahead: 160 }, storm: { at: 'region' }, script: () => none, seconds: 60 },
  { name: 'storm-light', description: "Q772 S0 (Pavel 2026-11-30: \"let's keep just a light storm in place, even after the lighthouses are up\"): the light south-west storm both lit lighthouses leave behind, seen from outside, 160 m from where the pirate line was (no line ships any more). Noon, the sailboat facing it. The wall is thin (TUNING.storms.regionLight of full), nothing behind it is hidden and the maps draw no outline. Compare 'pirate-line' (the full storm). Sail in: it is passable (the sailboat's zone wind is weaker, the view is only a little dusty).",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'line', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'sailboat', line: { ship: 3, ahead: 160, quiet: true }, storm: { at: 'region-light' }, script: () => none, seconds: 60 },
  { name: 'named-pirate', description: "Q771: Romulus, a named pirate ship, patrols its haunt inside the south-west region (the storm has lifted: none here). Noon, your large ship 150 m from it along its beat, facing it, in clear sight. The first sight of it: the title 'You've just seen / Romulus', a Log line and a Quests row 'Sink Romulus' (the scene's Log and Quests are held in memory; `__spike.sightNamed(0)` replays the title). Open the spyglass: its name and the crew's tilt (a gunner: Fighter 5).",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'named', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', named: { k: 0, ahead: 150, state: 'patrol' }, script: () => none, seconds: 60 },
  { name: 'base', description: "Q772 S1 (Pavel 2026-11-29: \"a base with cannons\"): the pirates' base from the water, by day: an octagon of castle wall round a courtyard with a gate toward the water, eight corner towers (four with two cannons and a pennant), a tall keep with a black flag, a barracks, barrels, crates and cannon balls. Noon, your large ship 130 m off, facing it. The base is solid (sail at it: the ships stop at its wall), joins the storm mask and shows on the maps as a dark tower with a red pennant once seen (`__spike.sightBase()` replays the first-sight title 'You've just found / The pirate base'). It is not in the other scenes.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', base: { ahead: 130 }, script: () => none, seconds: 60 },
  { name: 'base-night', description: "Q772 S1: the pirate base at night (scene 'base' at midnight): the dark walls and the keep against the stars, the ship's own lanterns the only light. The base has no lamps of its own yet.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'midnight' }, vessel: 'shipLarge', base: { ahead: 130 }, script: () => none, seconds: 60 },
  { name: 'base-fight', description: "Q772 S3b (Pavel 2026-11-30): the fight with the pirate base, its walls BREAKABLE (the three named ships are sunk). Noon, your large ship 85 m off its gate, facing it: it opens fire at once (all round, from its four gun towers) and holds no fire until you sail > 160 m away (then it rests 60 s). Square (F) opens the targeting panel: Walls and Guns to aim at, no Give up row, no Hail. Break the walls (hull 24 points) and it falls (a test scene only ends the fight: Again starts over). `__spike.aimBase()` opens the panel.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', base: { ahead: 85, named: 'down', side: true }, script: () => none, seconds: 60 },
  { name: 'base-crumbled', description: "Q772 S4 (Pavel 2026-11-30: it should crumble when hit): a DAMAGED pirate base from the water, by day: 10 of its 24 wall points left (a quarter of its wall pieces, a window, the barracks roof and the keep's pennant lie on the ground), the two gun towers nearest you silenced (no cannons, no pennant) and the other two still armed. Your large ship 130 m off, facing the gate (out of its 95 m reach). `__spike.setBaseDamage(hull, port, starboard)` hits it again and the new pieces FALL (about a second, dust, a knock and a short rumble); damage stays and never repairs.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', base: { ahead: 130, named: 'down', damage: { hull: 10, guns: [1, 1] } }, script: () => none, seconds: 60 },
  { name: 'base-fall', description: "Q772 S5 (Pavel 2026-11-30: the base collapses, the storm dies, the camera flies round the world while the white credits roll, then back to your ship): the whole ending after the pirate base's fall, from the start. Noon, your large ship 130 m off the base, the light south-west storm still up. The base collapses (every piece falls, staggered, six blasts: ~7 s), the storm dies away (5 s), the camera flies high round the real world past every village and both lighthouses while the credits roll on the piano (250 s), then flies back to your ship and you sail on over the ruins. Circle / Backspace / SKIP goes to the next phase. Nothing is saved; `__spike.startBaseEnding(phase)` starts it again, `__spike.endingPhase()` says where it is.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', base: { ahead: 130, named: 'down', ending: 'fall' }, storm: { at: 'region-light' }, script: () => none, seconds: 90 },
  { name: 'base-ruins', description: "Q772 S5: the pirate base AFTER its fall, by day: every piece lies where it fell inside the old footprint (walls, towers, the keep's top, cannons, barrels), nothing solid, no storm and no pirate fire. Your large ship 130 m off, facing the gate.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', base: { ahead: 130, named: 'down', ruins: true }, script: () => none, seconds: 60 },
  { name: 'base-ending-credits', description: "Q772 S5: the ending from the flight round the world: the camera glides high over the dunes, villages and both lighthouses while the white credits roll up the screen (on the piano), for 250 s, then it flies back to your ship at the base's ruins. For the credits' look and the flight's streaming; `base-fall` plays the whole ending.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', base: { ahead: 130, named: 'down', ruins: true, ending: 'tour' }, script: () => none, seconds: 90 },
  { name: 'base-unbreakable', description: "Q772 S3b: the same fight while a named pirate ship still sails: the base fires on you but its walls cannot be broken ('Its walls hold while its ships sail' on the Cannons row, no hit chance on the labels, no odds line). The only way out is to sail away.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', base: { ahead: 85, side: true }, script: () => none, seconds: 60 },
  { name: 'base-sailboat', description: "Q772 S3b: the sailboat (no guns) 85 m from the pirate base: the toast \"The base's guns open fire: sail away!\" and its balls come in; a few hits sink the sailboat (the usual loss). Sail away (> 160 m) and it rests 60 s.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'base', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'sailboat', base: { ahead: 85 }, script: () => none, seconds: 60 },
  { name: 'after-base', description: "Q794: the world after the pirate base is destroyed: one SMALL pirate ship patrols its beat inside the south-west region (the other, a LARGE one, patrols farther along the channel: scene 'after-base-large'); every other pirate has left. Noon, your large ship 150 m from the small one along its beat, facing it, in clear sight.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'named', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', named: { k: 1, ahead: 150, state: 'patrol' }, after: true, script: () => none, seconds: 60 },
  { name: 'after-base-large', description: "Q794: the same world after the pirate base is destroyed, at the beat of the LARGE pirate ship (the south-west region's other pirate). Noon, your large ship 150 m from it along its beat, facing it, in clear sight.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'named', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', named: { k: 0, ahead: 150, state: 'patrol' }, after: true, script: () => none, seconds: 60 },
  { name: 'battle-named', description: "Q771: the real-time fight against a NAMED pirate ship (Ursula, the repair crew: Engineer 5), a large pirate ship stalking your large ship 30 m to starboard. The panel's enemy block is headed with her name; Hail says she will not give up (a named ship never surrenders: no Take their cargo, no Let them go); the fight ends only when one of you is sunk or you sail away.",
    seed: 1, world: true, props: true, noTraffic: true, wind: BEAM, start: 'named', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', named: { k: 2, ahead: 50, state: 'stalk' }, battle: { kind: 'pirateLarge', seed: 11 }, script: () => none, seconds: 20 },
  { name: 'sail-sailboat', description: 'Q497, tier 1: free sailing in the real world (villages, props, traffic) on the SAILBOAT (15 m/s, no guns). A pirate ship 220 m ahead on the trade lane patrols past: pirates never hunt an unarmed boat. Nothing is saved.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'sailboat', pirates: { route: 0, ahead: 220, hull: 'pirateSmall', state: 'patrol', sight: 'clear' }, script: () => none, seconds: 60 },
  { name: 'sail-small', description: 'Q497, tier 2: free sailing in the real world (villages, props, traffic) on the SMALL ship (17 m/s). A pirate ship 220 m ahead on the trade lane is already stalking you: turn and run to feel that you out-sail it, or let it close and the fight starts. Nothing is saved.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipSmall', pirates: { route: 0, ahead: 220, hull: 'pirateSmall', state: 'stalk', sight: 'clear' }, script: () => none, seconds: 60 },
  { name: 'sail-medium', description: 'Q497, tier 3: the same, on the MEDIUM ship (the sand ship, now 15 m/s, was 28). A medium pirate ship 220 m ahead is stalking you. Nothing is saved.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'ship', pirates: { route: 0, ahead: 220, hull: 'pirateMedium', state: 'stalk', sight: 'clear' }, script: () => none, seconds: 60 },
  { name: 'sail-large', description: 'Q497, tier 4: the same, on the LARGE ship (10 m/s: slower than every whole pirate, so this one catches you). A medium pirate ship 220 m ahead is stalking you. Nothing is saved.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, vessel: 'shipLarge', pirates: { route: 0, ahead: 220, hull: 'pirateMedium', state: 'stalk', sight: 'clear' }, script: () => none, seconds: 60 },
  { name: 'battle-approach', description: 'Q497: noon in the real world, you parked on a trade lane facing a pirate ship 150 m ahead that is already stalking you (it sees you: sight, not radar). It closes at its speed and at 70 m the fight starts by itself, in real time, WITHOUT a freeze: you keep sailing; Square / F (the AIM button) opens the targeting panel (the world freezes while it is open). Sail 160 m away and you escape. The pirate shows on the minimap while it is in sight.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, pirates: { route: 0, ahead: 150, hull: 'pirateMedium', state: 'stalk', sight: 'clear' }, script: () => none, seconds: 60 },
  { name: 'pirate-sight', description: 'Q376 slice 2, the sight rule: you stand on (or just beside, since the rounded dunes of 2026-11-25) a trade lane where a pirate ship over 100 m ahead is HIDDEN by the ground (a dune) and by the dust (a thick storm cuts the sight range to about 115 m: the sight range shrinks with dust). It is not on the minimap and does not notice you. Sail ahead a little (or teleport 40 m on) and it comes into sight: its mark appears, and after you lose it the mark fades out.',
    seed: 1, world: true, props: true, wind: BEAM, start: 'pirates', gear: 0, speed: 0, time: { at: 'noon' }, dust: 1, pirates: { route: 0, ahead: 130, hull: 'pirateSmall', state: 'patrol', sight: 'hidden' }, script: () => none, seconds: 60 },
  { name: 'storm-coming', description: 'Q439: noon, clear air, a dust storm aimed at you: after a few seconds the warning ("A dust storm is coming from the ...", the game clock runs 2 game hours ahead of it), then its outline appears on the minimap and maps once it is in sight, then it arrives (fog, tint, fast motes). Debug L1 + D-pad down / ` + G press makes another one.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0, storm: { at: 'coming' }, script: () => none, seconds: 60 },
  { name: 'storm-inside', description: 'Q439: noon, you stand in the core of a grown dust storm: very strong (Q558 S1): you see about 50 m, the sun is gone, the light is brown and about half as bright and the wind roars. Hold debug L1 + D-pad down / ` + G for 1 s to make one on top of you anywhere.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0, storm: { at: 'inside' }, script: () => none, seconds: 30 },
  { name: 'storm-fury', description: 'Q558 S5 / Q452: noon, thin dust, a grown FURY (the fourth tier) dead ahead with its edge about 200 m away, coming at you: a huge dark wall. Sail (or sit) into its core: within about ten seconds the ship is lifted, carried 150-300 m downwind over 6 s in the air and set down on open sand, the hull 2 points down (never below 1); lightning rings glow on the sand, a bolt falls two seconds later (a ship inside the ring loses 1 hull point). Debug L1 + D-pad up / I picks the tier of the storm key.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: HEADWIND, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0.3, storm: { at: 'wall', tier: 'fury' }, script: () => none, seconds: 60 },
  { name: 'storm-wall', description: 'Q558 S1 / Q580: noon, thin everyday dust (0.3), a GROWN dust storm dead ahead with its edge about 200 m away, coming at you: its wall must be clearly visible from outside, a dark brown mass with lighter tops rolling slowly (ships, villages and hills nearer than it stand in front of it; land behind it is hidden). Sit still: it arrives in about a minute and the inside is very strong (you see about 50 m, the sun is gone, the light is brown, a roaring wind).',
    seed: 1, world: true, props: true, biome: 'dunes', wind: HEADWIND, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0.3, storm: { at: 'wall' }, script: () => none, seconds: 60 },
  { name: 'storm-wall-trees', description: 'Q760: noon, thin everyday dust (0.3), the green lands, a GROWN dust storm dead ahead with its edge about 200 m away: palms and trees that stand INSIDE the storm are not drawn (the wall stands alone, nothing shows through it); the ones outside it stand in front of it as usual. Sit still: when it arrives and the ship is inside, everything is drawn again (the fog hides it).',
    seed: 1, world: true, props: true, biome: 'green', wind: HEADWIND, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0.3, storm: { at: 'wall' }, script: () => none, seconds: 60 },
  { name: 'storm-after', description: 'Q440: after a storm: three finds are uncovered ahead of you (a chest about 40 m, a crate about 70 m, a wreck about 110 m); gear 0, sail up and stop beside one to dig.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0, finds: 'after', script: () => none, seconds: 30 },
  { name: 'find-chest', description: 'Q440: the ship is stopped about 14 m from a half-buried chest: the dig prompt is up (hold Interact 1 s), the dig scene runs and pays coins.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0, finds: 'chest', script: () => none, seconds: 30 },
  { name: 'find-wreck', description: 'Q440: the ship is stopped about 18 m from a half-buried ship wreck: the search prompt is up (hold Interact 1 s), the search scene pays coins and timber.',
    seed: 1, world: true, props: true, biome: 'dunes', wind: BEAM, start: 'biome', gear: 0, speed: 0, time: { at: 'noon' }, dust: 0, finds: 'wreck', script: () => none, seconds: 30 },
]

/** Q376 (Q497: real-time): the fight a scene opens with (undefined: none), fresh or prepared (near-win: the pirate's hull is 3, near-loss: yours is 3, sail-down: the pirate's first sail is gone). */
/** Q497: the fight of a `battle` scene (the real-time one): the player's vessel against the scene's pirate (band `band`, 'pir:<band>'), seed from the scene, with its `start` (a nearly sunk pirate, a nearly sunk player, a pirate that lost a sail). Undefined without a battle or for an unarmed `?vessel=`. */
export function sceneFight(scene: Scene, vessel: Vessel | undefined = scene.vessel, band = 0): Fight | undefined {
  const b = scene.battle
  if (!b || (vessel !== undefined && vessel !== 'shipSmall' && vessel !== 'ship' && vessel !== 'shipLarge')) return undefined
  const f = newDuel(b.seed, b.kind, vessel ?? 'ship', undefined, 1, band, undefined, crewOfBand(band, () => pirateSkills(b.seed, band, b.kind as PirateKind))), me = f.ships[0]!.stats, en = f.ships[1]!.stats // (Q608: the player's fight crew is the captain alone, as in play: the other working spots are unassigned)
  if (b.start === 'near-win') en.hull = 3
  else if (b.start === 'sail-down') en.sailHp[0] = 0
  else if (b.start === 'near-loss') me.hull = 3
  return f
}

/** Q376 slice 2: where a `pirates` scene puts the player: the first spot along a route's `out` leg (every 6 m along the whole leg; the scene's own route first, then the others) from which the pirate `ahead` m further on (or, failing that, up to 120 m further, in steps of 20; each distance on every route before a farther one) is in 'clear' sight or 'hidden' by the ground (src/sim/pirates.ts canSee, at no dust); facing along the leg. Returns the route and the distance used. */
export function pirateSpot(scene: Scene): { x: number; z: number; heading: number; along: number; route: number; ahead: number } {
  const p = scene.pirates!, routes = getWorld(scene.seed).routes, order = [p.route, ...routes.map((r) => r.index).filter((i) => i !== p.route)].filter((i) => routes[i]?.kind === 'trade')
  const ground = (x: number, z: number): number => heightAt(scene.seed, x, z), m = 40 // (the whole leg is searched: a scene is not a patrol)
  const want = p.sight === 'clear'
  const robust = (x: number, z: number): number => ground(x, z) + (want ? 1.5 : -1.5) // (a spot that holds with the hills 1.5 m taller (clear) or lower (hidden): a ship that settles a few metres, or a pirate that moves on, must not flip it)
  // (hidden = BY THE GROUND: within the clear-air sight range and the line blocked; out of range would hide it by distance alone. Each distance is tried on every route before a farther one: since the
  // rounded dune corners, 2026-11-25, the crests stand lower and route 0 alone has no hiding dune within reach.)
  const K = TUNING.pirates, ok = (a: { x: number; z: number }, b: { x: number; z: number }): boolean => want ? canSee(robust, a, b, 0)
    : Math.hypot(b.x - a.x, b.z - a.z) <= sightRange(0) && !lineOfSight(robust, a.x, a.z, robust(a.x, a.z) + K.eye, b.x, b.z, robust(b.x, b.z) + K.mast)
  for (const extra of want ? [0] : [0, 20, 40, 60, 80, 100, 120]) for (const ri of order) {
    const leg = routes[ri]!.out
    {
      const ahead = p.ahead + extra
      for (let s = m; s + ahead <= leg.length - m; s += 6) for (const side of want ? [0] : [0, 15, -15, 30, -30, 45, -45, 60, -60]) {
        const [lx, lz] = pointAt(leg, s), [bx, bz] = pointAt(leg, s + ahead), [tx, tz] = directionAt(leg, s), ax = lx - tz * side, az = lz + tx * side // (hidden: the player may stand up to 60 m beside the lane, on open sand: since the rounded dune corners the lanes themselves have no hiding dune within sight range)
        if (side !== 0 && !isOpen(scene.seed, ax, az, -1, -1, 0)) continue
        if (ok({ x: ax, z: az }, { x: bx, z: bz })) { const [dx, dz] = directionAt(leg, s); return { x: ax, z: az, heading: Math.atan2(-dx, -dz), along: s, route: ri, ahead } }
      }
    }
  }
  const leg = routes[p.route]?.out ?? routes[0]!.out, at = Math.max(0, Math.min(leg.length - p.ahead - 1, m)), [x, z] = pointAt(leg, at), [dx, dz] = directionAt(leg, at)
  return { x, z, heading: Math.atan2(-dx, -dz), along: at, route: routes[p.route] ? p.route : 0, ahead: p.ahead }
}
/** Q518: where a `line` scene puts the player: `ahead` m from the middle of line ship `ship`'s beat, on the outside of the line (not in the cut-off region), facing the ship. */
export function lineSpot(scene: Scene): { x: number; z: number; heading: number } {
  const L = scene.line!, ships = lineShips(scene.seed), r = cutOffRegion(scene.seed)
  if (!r || !ships.length) return { x: 0, z: 0, heading: 0 }
  const order = [L.ship, ...ships.map((_, i) => i).filter((i) => i !== L.ship)] // (the wanted ship first; if the ground `ahead` m out is not open water (a rock island), nearer, then the next ship)
  for (const k of order) {
    const sh = ships[Math.min(k, ships.length - 1)]!, [cx, cz] = pointAt(sh.leg, sh.leg.length / 2), [dx, dz] = directionAt(sh.leg, sh.leg.length / 2)
    let nx = -dz, nz = dx
    if (inRegion(r, cx + nx * 20, cz + nz * 20)) { nx = -nx; nz = -nz } // (nx, nz: out of the region)
    for (const d of [L.ahead, L.ahead * 0.85, L.ahead * 0.7]) if (isOpen(scene.seed, cx + nx * d, cz + nz * d, -1, -1, 0)) return { x: cx + nx * d, z: cz + nz * d, heading: Math.atan2(nx, nz) }
  }
  return { x: 0, z: 0, heading: 0 }
}
/** Q771: where a `named` scene puts the player: `ahead` m (then 80 %, 60 %, 45 % and 30 % of it) from the haunt's centre, first along the beat's own line (either side), then at every 22.5 degrees round it, the first spot that is open water in clear sight of the ship's centre; facing it. Seed 1 and its haunt k only (else the origin). The haunts lie in narrow channels of rock: the first tries are usually walls. */
export function namedSpot(scene: Scene): { x: number; z: number; heading: number } {
  const N = scene.named!, h = namedHaunts(scene.seed).find((x) => x.k === N.k)
  if (!h) return { x: 0, z: 0, heading: 0 }
  const [dx, dz] = directionAt(h.leg, h.leg.length / 2), ground = (x: number, z: number): number => heightAt(scene.seed, x, z), a0 = Math.atan2(dz, dx)
  for (const f of [1, 0.8, 0.6, 0.45, 0.3]) for (const turn of [0, Math.PI, ...Array.from({ length: 15 }, (_, i) => (i + 1) * Math.PI / 8)]) {
    const a = a0 + turn, x = h.x + Math.cos(a) * N.ahead * f, z = h.z + Math.sin(a) * N.ahead * f
    if (isOpenSteer(scene.seed, x, z, -1, -1, 0) && canSee(ground, { x, z }, h, 0)) return { x, z, heading: Math.atan2(x - h.x, z - h.z) }
  }
  return { x: h.x + dx * N.ahead, z: h.z + dz * N.ahead, heading: Math.atan2(dx, dz) }
}
/** Q772 S1: where the ship starts in a `base` scene: `ahead` m from the base's middle on open water, looking at it, on the gate's side first (then turning round the base, then nearer), or the first stand point. */
export function baseStartSpot(scene: Scene): { x: number; z: number; heading: number } {
  const sp = baseSpot(scene.seed), B = scene.base!
  if (!sp) return { x: 0, z: 0, heading: 0 }
  for (const f of [1, 0.85, 0.7, 0.55]) for (const turn of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const a = sp.face + turn, x = sp.x + Math.cos(a) * B.ahead * f, z = sp.z + Math.sin(a) * B.ahead * f
    if (isOpenSteer(scene.seed, x, z, -1, -1, 0)) return { x, z, heading: Math.atan2(x - sp.x, z - sp.z) + (B.side ? Math.PI / 2 : 0) } // (forward is (-sin h, -cos h): the heading toward the base is atan2(ship - base))
  }
  const p = sp.stand[0]!
  return { x: p.x, z: p.z, heading: Math.atan2(p.x - sp.x, p.z - sp.z) + (B.side ? Math.PI / 2 : 0) }
}
/** Q794: the pirates of an `after` scene: the pair, each on its haunt's beat (slot 0 small, slot 1 large). */
function syncAfterScene(scene: Scene): Pirates {
  const st: Pirates = { ships: [], warned: [], tick: 0 }
  syncAfter(st, scene.seed, true, undefined)
  return st
}
/** The pirates of a `line` scene: the line's ships and nothing else; of a `pirates` scene: the one pirate, ahead of the player on the leg, facing the player. */
export function scenePirates(scene: Scene, routes: readonly Route[]): Pirates {
  if (scene.line) return withLine({ ships: [], warned: [], tick: 0 }, scene.seed)
  if (scene.after) return syncAfterScene(scene)
  if (scene.named) { const h = namedHaunts(scene.seed).find((x) => x.k === scene.named!.k); if (!h) return { ships: [], warned: [], tick: 0 }; const p = namedShip(h.k, h.leg); p.state = scene.named.state ?? 'patrol'; if (p.state === 'stalk') p.timer = TUNING.pirates.stalkMax; return { ships: [p], warned: [], tick: 0 } }
  const p = scene.pirates!, s = pirateSpot(scene)
  return { ships: [pirateAt(0, routes, s.route, s.along + s.ahead, p.hull, p.state, -1)], warned: [], tick: 0 }
}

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

/** The spot of an `animals` start (Q261): the ship's view of the animals the scene forces (see `sceneAnimals`); the origin when the world has none. */
function animalsSpot(scene: Scene): { x: number; z: number; heading: number } {
  const k = scene.animals?.kind
  return (k && k !== 'fish' ? sceneAnimals(scene.seed, k)?.ship : undefined) ?? { x: 0, z: 0, heading: 0 }
}
interface TrainSceneInfo { state: TrainsState; /** The ship's own heading when it is not simply facing the focus (the bump scene). */ heading?: number; /** Where the scene looks: the meeting place or the rock. */ focus: { x: number; z: number; r: number }; /** The side (a direction) the ship starts on. */ away: { x: number; z: number } }
const trainInfoCache = new Map<string, TrainSceneInfo>()

/** The biggest solid prop circle of the tiles round the world's middle (seed's scattered rocks, up to 10x): a place for the express to steer round. */
function bigRocks(scene: Scene): { x: number; z: number; r: number }[] {
  const world = getWorld(scene.seed), centres = world.villages.map((v) => v.village);
  const best = new Map<unknown, { x: number; z: number; r: number }>() // the biggest circle of each rock
  for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++) {
    const t = layoutTile(scene.seed, tx, tz, centres)
    t.colliders.forEach((c, k) => {
      if (c.kind !== 'rock' || !isOpen(scene.seed, c.x, c.z) || world.villages.some((v) => Math.hypot(v.village.cx - c.x, v.village.cz - c.z) < 250)) return
      const p = t.solidProps[k], was = best.get(p)
      if (!was || c.r > was.r) best.set(p, { x: c.x, z: c.z, r: c.r })
    })
  }
  return [...best.values()].sort((a, b) => b.r - a.r)
}

/** How far to the side of the village's harbour axis the express's start is tried (m, in this order: the first with a clear tail behind it; the Q317 consists are 80-90 m long, so the first one is not always clear). */
const LATERALS = [330, 300, 270, 360]
/** Builds a `trains` scene once (cached): the state held in memory, where it looks, and which way the ship stands off. 'runner': the express passes the home village at 150 m, the runner books it, and the state 10 s before it locks on is kept. 'obstacle': the express starts 260 m from the big rock heading straight at it. */
function trainSceneInfo(scene: Scene): TrainSceneInfo | undefined {
  const key = `${scene.seed}:${scene.trains?.at}:${scene.trainDock?.train ?? ''}:${scene.trainDock?.car ?? ''}:${scene.trainDock?.side ?? ''}:${scene.trainDock?.busy ?? ''}`, hit = trainInfoCache.get(key)
  if (hit) return hit
  if (!scene.trains) return undefined
  const world = getWorld(scene.seed), ctx = makeTrainCtx(world), st = newTrains(ctx), R = checkRadius(), ex = st.trains[0]!
  let info: TrainSceneInfo | undefined
  if (scene.trains.at === 'bump') {
    const R2 = R + 6
    for (let gx = -450; gx <= 450 && !info; gx += 50) for (let gz = -450; gz <= 450 && !info; gz += 50) for (let k = 0; k < 8 && !info; k++) {
      const h = k * Math.PI / 4
      let ok = true
      for (let d = -200; d <= 120 && ok; d += 10) if (blockedAt(ctx, gx - Math.sin(h) * d, gz - Math.cos(h) * d, R2)) ok = false
      if (!ok) continue
      placeTrain(ctx, ex, gx + Math.sin(h) * 150, gz + Math.cos(h) * 150, h, 500) // the express 150 m behind the spot, heading at it
      info = { state: st, focus: { x: gx, z: gz, r: 0 }, away: { x: 0, z: 0 }, heading: h + Math.PI }
    }
  } else if (scene.trains.at === 'alongside' && scene.trainDock) { // Q312: car `car` of train `train` beside the ship on a clear stretch, the other train far away
    const td = scene.trainDock, tr = st.trains[td.train]!, other = st.trains[1 - td.train]!, off = carOffsets(tr.kind)[td.car]!.off, R2 = R + 6
    for (let gx = -450; gx <= 450 && !info; gx += 50) for (let gz = -450; gz <= 450 && !info; gz += 50) for (let k = 0; k < 8 && !info; k++) {
      const h = k * Math.PI / 4, fx = -Math.sin(h), fz = -Math.cos(h), nx = -fz, nz = fx
      let ok = true
      for (let d = -150; d <= 260 && ok; d += 10) if (blockedAt(ctx, gx + fx * d, gz + fz * d, R2)) ok = false
      for (let d = -40; d <= 40 && ok; d += 10) if (blockedAt(ctx, gx + fx * d + nx * td.side * 14, gz + fz * d + nz * td.side * 14, R + 2)) ok = false
      if (!ok) continue
      placeTrain(ctx, tr, gx + fx * off, gz + fz * off, h, 700) // the head `off` m ahead of the car's middle: the car's middle is at (gx, gz)
      info = { state: st, focus: { x: gx + nx * td.side * 14, z: gz + nz * td.side * 14, r: 0 }, away: { x: 0, z: 0 }, heading: h }
    }
    if (!info) return undefined
    if (td.busy === 'runner') { // Q639: the runner of village 0 is out to the train: booked on it and its side, 120 m behind the car, 9.5 m out (the others stay docked)
      const f = carFrame(tr, td.car), rn = st.runners[0]!, K = TUNING.trains
      for (const q of st.runners.slice(1)) q.wait = 1e6
      rn.ph = 2; rn.btr = td.train; rn.sd = td.side; rn.t = K.runnerBack / K.runnerBackSpeed + 0.5; rn.v = K.runnerSpeed; rn.bt = st.clock + 15; rn.dep = st.clock
      rn.x = f.x - f.dx * 120 - f.dz * td.side * K.side; rn.z = f.z - f.dz * 120 + f.dx * td.side * K.side; rn.heading = f.h
    }
    for (let gx = -450; gx <= 450; gx += 50) for (let gz = -450; gz <= 450; gz += 50) for (let k = 0; k < 4; k++) { // the other train 500+ m away (not 'busy')
      if (Math.hypot(other.x - info.focus.x, other.z - info.focus.z) > 500) break
      const h = k * Math.PI / 2
      if (Math.hypot(gx - info.focus.x, gz - info.focus.z) > 520 && roadClear(ctx, gx, gz, h)) placeTrain(ctx, other, gx, gz, h, 700)
    }
  } else if (scene.trains.at === 'obstacle') {
    for (const rock of bigRocks(scene)) for (let k = 0; k < 12 && !info; k++) { // the biggest rock with a clear start 260 m off (Q681: one near the rim has none)
      const a = k * Math.PI / 6, dx = Math.cos(a), dz = Math.sin(a), sx = rock.x + dx * 260, sz = rock.z + dz * 260, h = Math.atan2(dx, dz)
      if (blockedAt(ctx, sx, sz, R) || !tailClear(ctx, sx, sz, h)) continue
      placeTrain(ctx, ex, sx, sz, h, 560)
      info = { state: st, focus: rock, away: { x: -dz, z: dx } }
    }
  } else if (scene.trains.at === 'behind') { // Q316: the express passes on the LAND side of the home village (150 m behind it), its runner waiting with a villager and a rider bound for the village; the player 60 m off the harbour, facing in
    const home = placeVillages(scene.seed)[0]!, [hx, hz] = home.harbor, px = -hz, pz = hx, v0 = getWorld(scene.seed).villages[0]!.village
    for (const lat of LATERALS) for (const dist of [150, 190, 120, 230]) for (const sign of [1, -1]) {
      if (info) break
      const sx = home.cx - hx * dist - px * sign * lat, sz = home.cz - hz * dist - pz * sign * lat, hh = Math.atan2(-px * sign, -pz * sign)
      if (blockedAt(ctx, sx, sz, R) || !tailClear(ctx, sx, sz, hh)) continue
      placeTrain(ctx, ex, sx, sz, hh, 700)
      st.runners[0]!.wait = 1
      for (const q of st.runners.slice(1)) q.wait = 1e6
      st.pass[1]!.loc = 2; st.pass[1]!.tr = 0; st.pass[1]!.dest = 0; st.pass[1]!.at = 0
      info = { state: st, focus: { x: v0.berth.x + hx * 60, z: v0.berth.z + hz * 60, r: 0 }, away: { x: 0, z: 0 }, heading: Math.atan2(hx, hz) }
    }
    if (!info) return undefined
  } else {
    const home = placeVillages(scene.seed)[0]!, [hx, hz] = home.harbor, px = -hz, pz = hx
    for (const lat of LATERALS) for (const dist of [150, 190, 120, 230]) for (const sign of [1, -1]) {
      if (info) break
      const sx = home.cx + hx * dist - px * sign * lat, sz = home.cz + hz * dist - pz * sign * lat
      const hh = Math.atan2(-px * sign, -pz * sign)
      if (blockedAt(ctx, sx, sz, R) || !tailClear(ctx, sx, sz, hh)) continue
      placeTrain(ctx, ex, sx, sz, hh, 700)
      info = { state: st, focus: { x: 0, z: 0, r: 0 }, away: { x: 0, z: 0 } }
    }
    if (!info) return undefined
    const r = st.runners[0]!
    r.wait = 1
    for (const q of st.runners.slice(1)) q.wait = 1e6
    st.pass[1]!.loc = 2; st.pass[1]!.tr = 0; st.pass[1]!.dest = 0; st.pass[1]!.at = 0 // a rider on the express bound for village 0
    const snaps: string[] = []
    for (let i = 0; i < 60 * 150; i++) {
      if (i % 30 === 0) snaps.push(encodeTrains(st))
      stepTrains(st, ctx, 1 / 60)
      if (r.ph === 3) break
    }
    if (r.ph !== 3) return undefined
    const a = alongsidePoint(ex, r.sd)
    info = { state: decodeTrains(snaps[Math.max(0, snaps.length - 1 - 20)]!, ctx)!, focus: { x: a.x, z: a.z, r: 0 }, away: { x: -a.dz * -r.sd, z: a.dx * -r.sd } }
  }
  if (info) trainInfoCache.set(key, info)
  return info
}

/** The spot of a `trains` start (Q260): 45 m from the meeting place (60 m from the rock plus its radius), on the side away from the runner / the open side, facing it (the origin when the scene could not be built). */
function trainsSpot(scene: Scene): { x: number; z: number; heading: number } {
  const info = trainSceneInfo(scene)
  if (!info) return { x: 0, z: 0, heading: 0 }
  if (info.heading !== undefined) return { x: info.focus.x, z: info.focus.z, heading: info.heading } // (the bump scene: parked on the spot, facing the express)
  const lim = TUNING.world.size / 2 - TUNING.world.rimWidth, stand = scene.trains!.at === 'obstacle' ? info.focus.r + 60 : 45
  for (const side of [1, -1]) for (const k of [1, 0.8, 1.3, 1.7]) {
    const x = info.focus.x + info.away.x * side * stand * k, z = info.focus.z + info.away.z * side * stand * k
    if (Math.max(Math.abs(x), Math.abs(z)) > lim - 10 || !isOpen(scene.seed, x, z)) continue
    const dx = info.focus.x - x, dz = info.focus.z - z, l = Math.hypot(dx, dz)
    return { x, z, heading: Math.atan2(-dx / l, -dz / l) } // forward(psi) = (-sin psi, -cos psi) must point at the focus
  }
  return { x: info.focus.x + info.away.x * stand, z: info.focus.z + info.away.z * stand, heading: 0 }
}
/** The trains a scene starts with (Q260), held in memory (see `trainSceneInfo`). */
export function sceneTrains(scene: Scene): TrainsState | undefined {
  const info = trainSceneInfo(scene)
  return info ? decodeTrains(encodeTrains(info.state), makeTrainCtx(getWorld(scene.seed))) : undefined
}

/** How far out along the lane an `approach` dock scene starts (m): inside the offer range, so the prompt is up at once. */
export const DOCK_APPROACH = 42
/** The spot of a `dock` start. */
export function dockSpot(scene: Scene): { x: number; z: number; heading: number } {
  const d = scene.dock, v = d ? getWorld(scene.seed).villages[d.village]?.village ?? marinaSourceAt(scene.seed, d.village) : undefined, f = d && v ? dockFrame(v, d.village, d.slot) : undefined // (Q238 slice 2: place ids from MARINA_VI up are houseboat villages)
  if (!d || !f) return { x: 0, z: 0, heading: 0 }
  if (d.at === 'docked') return { ...f.moor }
  const p = lanePoint(f, -DOCK_APPROACH)
  return { x: p.x, z: p.z, heading: f.moor.heading } // (on the lane before the quay, facing along it toward the stop)
}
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

/** The pause menu's Scene row (and the debug [ / ] keys) step only through free sailing and THESE scenes (Pavel, 2026-11-20: the long list was not used; keep it short, with what is being tested now). Every scene still loads by `?scene=<name>` (the tests and tools/screenshots.mjs use them). */
export const MENU_SCENE_NAMES: readonly string[] = ['sail-sailboat', 'sail-small', 'sail-medium', 'sail-large', 'talk-choices']
export const MENU_SCENES: readonly Scene[] = MENU_SCENE_NAMES.map((n) => sceneByName(n)!)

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
    : scene.start === 'home-dock' ? (() => { const d = (sceneWorld(scene)?.villages[0]?.village ?? homeVillage(scene.seed)).dock; return newShip(d.x, d.z, d.heading) })()
    : scene.start === 'biome' ? (() => { const p = biomeSpot(getWorld(scene.seed), scene.biome!); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'rim' ? (() => { const p = rimSpot(getWorld(scene.seed)); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'island' ? (() => { const p = islandSpot(getWorld(scene.seed), scene.island!); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'lane' ? (() => { const p = laneSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'ghost' ? (() => { const p = ghostSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'stranded' ? (() => { const p = strandedSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'homecoming' ? (() => { const p = homecomingSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'dock' ? (() => { const p = dockSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'pirates' ? (() => { const p = pirateSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'line' ? (() => { const p = lineSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'named' ? (() => { const p = namedSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'base' ? (() => { const p = baseStartSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'animals' ? (() => { const p = animalsSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'trains' ? (() => { const p = trainsSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'rift' ? (() => { const p = riftSpot(getWorld(scene.seed)); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'outcrop' ? (() => { const p = outcropSpot(getWorld(scene.seed)); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'marina' ? (() => { const p = marinaSpot(getWorld(scene.seed)); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'race' ? (() => { const p = raceSpot(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'lighthouse' || scene.start === 'lighthouse-far' ? (() => { const p = lighthouseSpot(getWorld(scene.seed), scene.start === 'lighthouse' ? 140 : 900); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'nightwatch' ? (() => { const p = nightWatchStart(scene.seed); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'trophy' ? (() => { const p = trophyStart(scene); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'repair' ? (() => { const p = repairStart(scene.seed); return newShip(p.x, p.z, p.heading) })()
    : scene.start === 'forest' || scene.start === 'forest-near' ? (() => { const p = forestSpot(getWorld(scene.seed), scene.start === 'forest' ? 55 : 32); return newShip(p.x, p.z, p.heading) })()
    : newShip(0, 0, scene.heading ?? 0)
  s.gear = s.fromGear = scene.gear
  const [fx, fz] = forward(s.heading)
  s.vx = fx * scene.speed
  s.vz = fz * scene.speed
  return s
}

/** Q239: where a `race` scene starts the ship and what race it holds: the pose (heading as the ship's: forward is (-sin h, -cos h)) and the race state to arm ('armed' / 'running', the next mark, the clock). Falls back to the origin when the village has no course. */
export function raceSpot(scene: Scene): { x: number; z: number; heading: number; race?: { phase: 'armed' | 'running'; next: number; t: number } } {
  const c = scene.race ? courseOf(scene.seed, scene.race.village) : undefined
  if (!c || !scene.race) return { x: 0, z: 0, heading: 0 }
  const head = (dx: number, dz: number): number => Math.atan2(-dx, -dz), at = scene.race.at, last = c.marks.length - 1
  if (at === 'run') {
    const a = c.marks[0]!, b = c.marks[1]!, x = a.x + (b.x - a.x) * 0.55, z = a.z + (b.z - a.z) * 0.55, l = Math.hypot(b.x - x, b.z - z) || 1
    return { x, z, heading: head((b.x - x) / l, (b.z - z) / l), race: { phase: 'running', next: 1, t: 14.2 } }
  }
  const k = at === 'finish' ? last : at === 'missed' ? 1 : 0, m = c.marks[k]!, [dx, dz] = markDir(m.heading), [px, pz] = markPerp(m.heading)
  if (at === 'missed') { const o = m.half + 30; return { x: m.x - dx * 8 + px * o, z: m.z - dz * 8 + pz * o, heading: head(dx, dz), race: { phase: 'running', next: 1, t: 20 } } }
  if (at === 'finish') return { x: m.x - dx * 40, z: m.z - dz * 40, heading: head(dx, dz), race: { phase: 'running', next: last, t: 0 } }
  return { x: m.x - dx * 45, z: m.z - dz * 45, heading: head(dx, dz), race: { phase: 'armed', next: 0, t: 0 } }
}

/** The heading the ship starts with (terrain override must be applied for `uphill`). */
export const sceneStartHeading = (scene: Scene): number =>
  scene.start === 'uphill' ? findSlope(scene.seed).heading : scene.start === 'home-dock' ? (sceneWorld(scene)?.villages[0]?.village ?? homeVillage(scene.seed)).dock.heading
    : scene.start === 'biome' ? biomeSpot(getWorld(scene.seed), scene.biome!).heading : scene.start === 'rim' ? rimSpot(getWorld(scene.seed)).heading : scene.start === 'island' ? islandSpot(getWorld(scene.seed), scene.island!).heading : scene.start === 'lane' ? laneSpot(scene).heading : scene.start === 'ghost' ? ghostSpot(scene).heading : scene.start === 'stranded' ? strandedSpot(scene).heading : scene.start === 'homecoming' ? homecomingSpot(scene).heading : scene.start === 'dock' ? dockSpot(scene).heading : scene.start === 'animals' ? animalsSpot(scene).heading : scene.start === 'trains' ? trainsSpot(scene).heading : scene.start === 'rift' ? riftSpot(getWorld(scene.seed)).heading : scene.start === 'outcrop' ? outcropSpot(getWorld(scene.seed)).heading : scene.start === 'marina' ? marinaSpot(getWorld(scene.seed)).heading : scene.start === 'race' ? raceSpot(scene).heading : scene.start === 'lighthouse' || scene.start === 'lighthouse-far' ? lighthouseSpot(getWorld(scene.seed), scene.start === 'lighthouse' ? 140 : 900).heading : scene.start === 'repair' ? repairStart(scene.seed).heading : scene.start === 'trophy' ? trophyStart(scene).heading : scene.start === 'forest' || scene.start === 'forest-near' ? forestSpot(getWorld(scene.seed), scene.start === 'forest' ? 55 : 32).heading : scene.heading ?? 0

/** The wind a scene blows, fixed for the whole scene (evaluated against the start heading). */
export const sceneWind = (scene: Scene): Wind => (typeof scene.wind === 'function' ? scene.wind(sceneStartHeading(scene)) : scene.wind)

/** A prop stream for a scene that has props (empty, to be filled by `updatePropStream`), else undefined. */
export const scenePropStream = (scene: Scene): PropStream | undefined =>
  scene.props ? newPropStream(scene.seed, getWorld(scene.seed).villages.map((v) => v.village)) : undefined

/** The villages a scene has: the whole world, only the home village, or none. */
export const sceneWorld = (scene: Scene): World | undefined => (scene.conditions ? conditionWorld(scene.seed) : scene.battered ? cachedBattered(scene.seed) : scene.sizes ? cachedSizes(scene.seed) : scene.world ? getWorld(scene.seed) : scene.village ? homeWorld(scene.seed) : undefined)
let sizesCache: World | undefined, batteredCache: World | undefined
const cachedBattered = (seed: number): World => (batteredCache && batteredCache.seed === seed ? batteredCache : (batteredCache = batteredWorld(seed)))
const cachedSizes = (seed: number): World => (sizesCache && sizesCache.seed === seed ? sizesCache : (sizesCache = sizesWorld(seed)))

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
