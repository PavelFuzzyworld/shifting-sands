// S0 spike (PLAN §2): chunked LittleJS 3D terrain, a Kenney ship, third-person camera,
// bloom, DualSense stick + rumble. Replaced piece by piece by the real renderer in M1.
import {
  Color, EngineObject3D, drawCircle, drawLine, drawPoly, mainCanvasSize, HeightMap, Render3DPlugin, ThirdPersonCamera3D, averageFPS, drawTextScreen, engineInit,
  gamepadConnected, gamepadIsDown, gamepadStick, gamepadWasPressed, hsl, keyDirection, keyIsDown, keyWasPressed, mouseDeltaScreen, mouseIsDown, mouseWheel,
  setGamepadDirectionEmulateStick, setTouchInputEnable, gamepadPrimary, render3D, vec2, vec3, setShowSplashScreen, setCanvasPixelRatio,
} from 'littlejsengine'
import { TUNING } from './sim/tuning.ts'
import { mouseLookTurn } from './input/mouseLook.ts'
import { gradientAt, newShip, speedOf, stepShip, forward, type ShipState } from './sim/shipPhysics.ts'
import { windField } from './sim/wind.ts'
import { SCENES, sceneByName, sceneLineup, sceneRescue, sceneStart, sceneTime, sceneTraffic, sceneWind, sceneWorld, type Scene } from './sim/testScenes.ts'
import { clockColor, dateLabel, daylightAt, lanternLevel, shadowBiasFor, formatClock, wrapDay, type Daylight } from './sim/daylight.ts'
import { dayOf, phaseOf } from './sim/clock.ts'
import { applyDaylight, drawSky } from './render/sky.ts'
import { setupPostFx, updatePostFx } from './render/postFx.ts'
import { aoActive } from './sim/ambientOcclusion.ts'
import { CAPS, LADDER, PRESET_LEVEL, capsDiffer, capsFor, levelReduces, modeSwitch, nextBurn, pixelRatioFor, qualityHud, qualityLabel, qualityToast, savedQuality, type QualityMode } from './sim/quality.ts'
import { feed, likelyCause, newPerf, noteDiscontinuity, setMode, snapshot, windowStats, type FrameCtx, type FrameSample, type PerfEvent, type PerfState } from './sim/perf.ts'
import { burn, deviceInfo, hasGpuTimer, installProbeEnd, installProbeStart, lap, lapSkip, probe, probeAfter3D, updateBegin, updateEnd } from './render/perfProbe.ts'
import { torchesOn } from './render/torches.ts'
import { setForestInteriorKeep } from './sim/forests.ts'
import { drawLanterns, lightsOn, updateLanterns, type LanternPoint } from './render/lanterns.ts'
import { drawLighthouses, lighthouseBeams, lighthouseLightOn, updateLighthouses } from './render/lighthouses.ts'
import { beamAngle, exploredLighthouses, getLighthouses, lampPos, type Lighthouse } from './sim/lighthouses.ts'
import { drawShipLanterns, resetShipLanterns, shipLightsOn, updateShipLanterns } from './render/shipLanterns.ts'
import { nextLanternMode } from './sim/shipLanterns.ts'
import { LIGHT_SLOTS_LIGHTHOUSE, LIGHT_SLOTS_SHIP, LIGHT_SLOTS_VILLAGE, type LampVillage } from './sim/lanternLights.ts'
import { setPads, setTerrainOverride } from './sim/terrain.ts'
import { addColliders, buildHash, chained, type Collider, type ColliderHash } from './sim/collision.ts'
import { newOcclusion, occludeCamera } from './sim/cameraOcclusion.ts'
import { sampleFrame, drawFpsGraph } from './ui/fpsGraph.ts'
import { drawCollisionCircles } from './render/debugCircles.ts'
import { islandAt } from './sim/islands.ts'
import { MODEL_FOOTPRINTS } from './sim/modelFootprints.ts'
import { PACK_PROP_MODELS, PROP_MODELS, newPropStream, updatePropStream, type PropStream } from './sim/props.ts'
import { fell, regrow, type Felled } from './sim/trees.ts'
import { palmDebris } from './render/debris.ts'
import { biomeWeightsAt, dominantBiome } from './sim/biomes.ts'
import { rimRise } from './sim/rim.ts'
import { getRifts, riftTint } from './sim/rifts.ts'
import { getOutcrops, outcropGround, outcropWeight } from './sim/outcrops.ts'
import { forestTint, getForests } from './sim/forests.ts'
import { exploredForestPosts, folkCtxOf, folkPose, settleForest, stepForest, type FolkCtx } from './sim/forestFolk.ts'
import { exploredOutcrops, inhCtxOf, inhabitantPose, settleOutcrop, stepOutcrop, walkGraphOf, type InhCtx } from './sim/inhabitants.ts'
import { activeVillages, buildWorld, getWorld, resetWorldCache, type World } from './sim/world.ts'
import { discover, newDiscovery, type Discovery } from './sim/discovery.ts'
import { cellIndex, exploredCount, newExplored, reveal, type Explored } from './sim/explored.ts'
import { aboardFor, boardingPose, joinedCrew, landingPose, stepBoarding, stepLanding, strandedClip, strandedSites, tradesAt, villageProgress, type LandingHint, type LandingState, type RescueState, type StrandedSite } from './sim/stranded.ts'
import { cellColors, clampView, mapToWorld, newPauseState, openView, panView, toggleMap, togglePause, zoomView, type MapView } from './sim/mapView.ts'
import { drawWorldMap } from './ui/map.ts'
import { drawMinimap, drawPosition, type MiniPoint } from './ui/minimap.ts'
import { desktopMinimapRect, nextMinimapMode, nextTapMode } from './sim/minimapView.ts'
import { loadPerfSave, savePerfSave, clearFelled, clearProgress, clearRescue, clearTrails, loadAgents, saveAgents, clearAgents, loadFelled, loadRescue, saveRescue, loadProgress, loadRun, loadTraffic, clearRun, clearTraffic, saveFelled, saveProgress, saveRun, saveTraffic, loadTrails, saveTrails } from './mapStore.ts'
import { freeSailingStart, shipFromRun, usableRun } from './sim/runState.ts'
import { loadSettings, saveSettings, type Settings } from './settings.ts'
import { keepSelection, menuBounds, menuItems, menuLayout, menuPick, newMenu, stepMenu } from './sim/pauseMenu.ts'
import { drawPauseMenu } from './ui/pauseMenu.ts'
import { createPerfPanel, type PerfPanel } from './ui/perfPanel.ts'
import { formatReport } from './sim/perfReport.ts'
import type { Wind } from './sim/wind.ts'
import { drawControlsPanel, drawGlyph } from './ui/controlsOverlay.ts'
import { registerTweakables, tuningEnabled, updateTweakables } from './dev/tweakables.ts'
import { makeShipRig, type ShipRig } from './render/shipView.ts'
import { loadCatalog, loadShipModel, type Catalog } from './render/modelCatalog.ts'
import { buildPropSets, type PropSets } from './render/propSets.ts'
import { buildTrafficView, setNightLevel, type FleetItem, type TrafficView } from './render/traffic.ts'
import { buildGhostView, type GhostView } from './render/ghost.ts'
import { buildVesselLights, type VesselLights } from './render/vesselLights.ts'
import { buildCharacterView, loadCharacterModels, type CharacterRequest, type CharacterView } from './render/characters.ts'
import { PLAYER_CREW, crewAnimation, crewOf, crewPlacement } from './sim/crew.ts'
import { ghostView as ghostRead, stepGhost, type Ghost } from './sim/ghost.ts'
import { agentPose, agentsLayoutKey, encodeAgents, newWorldAgents, nightOf, settleVillage, stepVillage, type WorldAgents } from './sim/agents.ts'
import { ofKind, standsOf, villagersOf, type Villager } from './sim/villagers.ts'
import { cropPlacements, stageOf } from './sim/gardens.ts'
import type { Placed, Village } from './sim/village.ts'
import { DRESSING_MODELS } from './sim/villageDressing.ts'
import { fillSkiffs, newSkiffs, skiffColliders, skiffPlacements, stepSkiffs, type BigShip, type SkiffCtx, type Skiffs } from './sim/skiffs.ts'
import type { Vessel } from './sim/vesselLights.ts'
import { makeShipFx, type ShipFx, type ShipFxState } from './render/shipFx.ts'
import { makeSandTrailsView, type SandTrailsView } from './render/sandTrails.ts'
import { freezeToast, newFreeze, toggleFreeze, worldDt } from './sim/timeFreeze.ts'
import { advanceTrails, newTrails, paintTrails, resetTrails, trailAt } from './sim/sandTrails.ts'
import { restoreTrails } from './sim/sandTrailSave.ts'
import { FLEET_MODELS } from './sim/hulls.ts'
import { berthedAt, deckLoaded, encodeTraffic, hullColliders, hullOf, placementAt, shipCount, spawnTraffic, stepTraffic, trafficKey, type ShipPlacement, type Traffic } from './sim/traffic.ts'
import { legDashes } from './sim/routes.ts'
import { fovForSpeed, smoothFov } from './sim/fov.ts'
import { crunchPulse, hitPulse, shipFeel } from './input/shipHaptics.ts'
import { createHaptics, type Actuator } from './input/haptics.ts'
import { padFamilyOf } from './input/padLayouts.ts'
import type { PadSlot } from './input/bindings.ts'
import { PAD_BUTTON, PHYSICAL, decide, triggerValue, type Ctl, type Frame } from './input/controlMode.ts'
import { glyphUrls, padGlyphId } from './ui/glyphs.ts'
import { consumeTouch, newTouch, setTouchMode, touchHud, touchView, type TouchOut } from './input/touch.ts'
import { newTilt, tiltCalibrate, tiltSteer } from './input/tilt.ts'
import { goFullscreen, installTilt, isFullscreen, toggleFullscreen } from './input/tiltDom.ts'
import { vibrationMs } from './input/vibrate.ts'
import { isGameKey, mergeControls, newDevices, newPadWatch, padActive, touchDown, touchShown, useDevice } from './input/devices.ts'
import { installTouchDom, type TouchDom } from './input/touchDom.ts'
import { drawTouchOverlay } from './ui/touchOverlay.ts'
import { MAX_HEIGHT, heightAt, heightGrid } from './sim/terrain.ts'

/** ?pad=playstation|xbox|nintendo shows that family's controller picture (for checking the layouts without that pad). */
const FORCE_PAD = new URLSearchParams(location.search).get('pad')
const PARAMS = new URLSearchParams(location.search)
/** ?touch forces touch mode on a desktop (the mouse acts as one finger; for previews and screenshots), like ?pad= for the controller picture. */
const FORCE_TOUCH = PARAMS.has('touch')
/** ?scene=<name> stages a test scene (src/sim/testScenes.ts); &auto runs its scripted input. */
let SCENE: Scene | undefined = sceneByName(PARAMS.get('scene') ?? '')
const AUTO = PARAMS.has('auto')
const BASE_SEED = Number(PARAMS.get('seed') ?? 1)
if (SCENE) setTerrainOverride(SCENE.terrain) // laid over TUNING.terrain (the tuning panel's values stay untouched); before any terrain is built
let SEED = SCENE ? SCENE.seed : BASE_SEED

/** The villages: free sailing has the whole bounded world, `village-home` only the home village, the scenes near the origin none.
 *  The villages' collision hash and pads are built for all of them at once; their models (instanced sets) only while the ship is near. */
let world: World | undefined
/** The performance monitor (Q294, src/sim/perf.ts), made below once the devices exist; setVillage (a world change) tells it about the discontinuity. */
let perf: PerfState | undefined
let colliders: ColliderHash | undefined
let catalog: Catalog | undefined
const villageSets = new Map<number, PropSets>()
let aliveVillages: Set<number> = new Set()
/** The trade ships (Q213, Q259, src/sim/traffic.ts): each steers itself (`stepTraffic`, once per tick before the player's step, not while paused); one instanced set draws them; the hull circles of those within TUNING.traffic.collideRange of the player sit in `npcHash`, searched with the world's and the props' hashes. */
let trafficView: TrafficView | undefined
const npcHash: ColliderHash = buildHash([])
let traffic: Traffic = { ships: [], tick: 0 }
/** The skiffs (Q214, src/sim/skiffs.ts): a bubble of small boats round the player in free sailing and in the scenes that ask for them (`skiffs`); not saved. They are drawn by `trafficView` too and sit in the same collision hash as the traders. */
let skiffs: Skiffs = newSkiffs()
let skiffsOn = false
let skiffsPending = false
/** The parked vessels of a scene's `lineup` (src/sim/testScenes.ts), set with the world. */
let lineup: ReturnType<typeof sceneLineup> = []
/** The ghost ship (Q267, src/sim/ghost.ts): on in free sailing and in scenes with `ghost`. Its haunting state lives in `agents.ghost`. */
let ghostView: GhostView | undefined
let ghostOn = false
/** The simulated villagers and the ghost (Q293, src/sim/agents.ts): the agents of each village (made when the village first comes within TUNING.agents.simRange of the player, or loaded), the people they belong to and the layout key of the save. Saved in free sailing. */
let agents: WorldAgents = newWorldAgents(0)
let agentPeople: Villager[][] = []
let agentsKey = ''
/** The people of the rock villages (Q286 slice C, src/sim/inhabitants.ts), one entry per outcrop (empty without props): the roster and the walk graph; their simulation state is `agents.outcrops`. */
let outcropFolk: InhCtx[] = []
/** The lighthouses of this scene's world (Q268, src/sim/lighthouses.ts; empty without props, like the outcrops and the spires they stand on). */
let lighthouseList: readonly Lighthouse[] = []
/** The people on the forests' posts (Q289 slice C, src/sim/forestFolk.ts), one entry per forest (empty without props); their simulation state is `agents.forests`. */
let forestFolk: FolkCtx[] = []
/** The crews (Q274, src/sim/crew.ts, src/render/characters.ts): the little people on the vessels near the camera and on the player's ship. Built once the character models have loaded (they load in the background). */
let characterView: CharacterView | undefined
let charactersBanned = false
/** Seconds the player's sword-bearer is still mid swing, and the cooldown before the next one. */
let swingT = 0
let swingCool = 0
/** The night lights of the NPC vessels (traders, liners, skiffs): glows and the one real light (src/render/vesselLights.ts). */
let vesselLights: VesselLights | undefined
let fleetItems: (FleetItem | undefined)[] = []
let staticColliders: ColliderHash | undefined // the villages' and the props' hashes without the ships: what the ships steer round
let npcPlacements: (ShipPlacement | undefined)[] = []
/** The dotted routes of the world map (computed when first wanted). */
let mapRoutes: { from: number; to: number; dashes: [number, number, number, number][] }[] | undefined
/** The lanterns of the villages whose models are alive (lit at dusk and night). */
let lanternPoints: LanternPoint[] = []
let lanternVillages: LampVillage[] = []
/** Biome props (rocks, palms, grass): free sailing and the scenes that opt in. Laid out and streamed per tile (src/sim/props.ts); one instanced set per model per tile while the tile is alive. */
let propStream: PropStream | undefined
const propSets = new Map<string, PropSets>()
/** Palms the ship has torn down (Q222): key -> seconds until it grows back (sim/trees.ts), saved per seed in free sailing (separate from the map). */
let felled: Felled = new Map()
let felledDirty = false
let felledSaveT = 0
let felledClockT = 0
let discovery: Discovery = newDiscovery()
/** The stranded travellers (Q274 slice 3, src/sim/stranded.ts): this world's camps (none without props), the site ids aboard the player's ship in order (`rescued`) and those already taken home (`homeList`; saved per seed in free sailing, scenes keep them in memory), `rescuedSet` = both (no longer at a camp), `campList` = the sites not yet home (what boarding looks at), the one walking to the hull now, the one walking to the pier now (`landing`, Q280) and what Interact would do right now (HUD hints, touch ABOARD / HOME button). */
let strandedList: readonly StrandedSite[] = []
let rescued: number[] = []
let homeList: number[] = []
let rescuedSet = new Set<number>()
let campList: readonly StrandedSite[] = []
let boarding: { id: number; t: number } | undefined
let boardHint: 'ok' | 'tooFast' | undefined
let landing: (LandingState & { vi: number }) | undefined
let landHint: LandingHint | undefined
const fireGlows: LanternPoint[] = []
/** Fog of war for the world map. Free sailing saves and restores it (with `discovery`) in localStorage per world seed (src/mapStore.ts); test scenes start fresh and never save. */
let explored: Explored = newExplored()
let persistent = false
let progressDirty = false
let trailsDirty = false // a furrow was laid since the sand trails were last saved (Q285)
let trailsSeed: number | undefined // the world seed whose trails the in-memory ones are (undefined: a scene or clean sand): a rebuild of the same world keeps them, no save and reload
let trailSaveT = 0 // play seconds since the trails were last saved
/** Bumped whenever cells were revealed or the world / its map was replaced: the minimap rebuilds its fog picture and snapshot on a change (src/ui/minimap.ts). */
let fogVersion = 0
let saveT = 0
/** Saves the map progress, and the felled palms when `withFelled` (the periodic call leaves those to saveFelledNow's own debounce, so a hit never writes storage on its frame). */
function saveMap(withFelled = true, forceTrails = withFelled): void {
  if (persistent && world) saveRun(world.seed, sim, dayTime) // where the ship is and what time it is: a reload (or a coder's change) carries on from here
  if (persistent && world && traffic.ships.length) saveTraffic(world.seed, encodeTraffic(traffic, trafficKey(world.seed, world.routes)))
  if (persistent && world && progressDirty) { if (saveProgress(world.seed, { found: discovery.found, explored })) progressDirty = false } // a failed save keeps the data dirty
  if (persistent && world) saveAgents(world.seed, encodeAgents(agents, agentsKey)) // the villagers' agents and the ghost's haunting
  saveTrailsNow(forceTrails) // the periodic call saves the trails only when a furrow was laid since and TUNING.fx.trailSaveInterval has passed
  if (withFelled) saveFelledNow()
}
/** The sand trails (Q285): saved when `force` (the world is left or the page hidden: the fading must not be lost) or when a furrow was laid since the last save. */
function saveTrailsNow(force: boolean): void {
  if (trailsSeed === undefined) return
  if (!force && !(trailsDirty && trailSaveT >= TUNING.fx.trailSaveInterval)) return
  if (saveTrails(trailsSeed, trails)) { trailsDirty = false; trailSaveT = 0 }
}
function saveFelledNow(): void {
  if (persistent && world && felledDirty) { if (saveFelled(world.seed, felled)) felledDirty = false; felledSaveT = 0 }
}
function setVillage(sc: Scene | undefined, buildSets = true): void {
  if (perf) noteDiscontinuity(perf, performance.now() / 1000) // a world change builds a lot at once: those frames decide nothing
  saveMap(true, false) // the world being left (a rebuild or a scene switch); its trails are saved below only if the next world is another one
  for (const ps of villageSets.values()) ps.destroy()
  for (const st of cropState.values()) st.ps.destroy()
  cropState.clear()
  villageSets.clear()
  aliveVillages = new Set()
  lanternPoints = []
  lanternVillages = []
  for (const ps of propSets.values()) ps.destroy()
  propSets.clear()
  trafficView?.destroy()
  trafficView = undefined
  ghostView?.destroy()
  ghostView = undefined
  mapRoutes = undefined
  resetWorldCache() // TUNING.village (the panel) changes the layout heights
  world = sc ? sceneWorld(sc) : getWorld(BASE_SEED)
  void world?.routes // plan the trade routes now (65-165 ms), not on the first tile of props
  propStream = world && (!sc || sc.props) ? newPropStream(world.seed, world.villages.map((v) => v.village)) : undefined
  colliders = chained(world?.hash, propStream?.hash, npcHash)
  staticColliders = chained(world?.hash, propStream?.hash)
  npcHash.cells.clear(); npcHash.all.length = 0 // no ships near a new world's start
  setPads(world ? world.pads : [])
  discovery = newDiscovery(world ? [0] : []) // the voyage starts at the home village: it is already found
  explored = newExplored()
  persistent = !sc && world !== undefined // only free sailing keeps its map
  progressDirty = false
  traffic = newTraffic(sc)
  skiffsOn = !!world && (sc ? !!sc.traffic?.skiffs : true)
  ghostOn = !!world && (sc ? !!sc.ghost : true)
  agentPeople = world ? world.villages.map((w, vi) => villagersOf(world!.seed, vi, w.village)) : []
  agentsKey = world ? agentsLayoutKey(world.seed, agentPeople, world.villages.map((w) => w.village)) : ''
  agents = (persistent && world ? loadAgents(world.seed, agentsKey) : undefined) ?? newWorldAgents(world?.villages.length ?? 0) // free sailing carries on; a scene starts fresh
  outcropFolk = world && propStream && sc?.terrain?.biome !== 'dunes' ? getOutcrops(world.seed).map(inhCtxOf) : [] // (an outcrop is drawn only with props)
  if (agents.outcrops) agents.outcrops.length = outcropFolk.length
  lighthouseList = world && propStream && sc?.terrain?.biome !== 'dunes' ? getLighthouses(world.seed) : []
  forestFolk = world && propStream && sc?.terrain?.biome !== 'dunes' ? getForests(world.seed).map(folkCtxOf) : [] // (a forest is drawn only with props)
  if (agents.forests) agents.forests.length = forestFolk.length
  lineup = sc ? sceneLineup(sc) : []
  skiffs = newSkiffs()
  skiffsPending = skiffsOn // filled at the first tick (the ship's start is known then)
  felled = persistent && world ? loadFelled(world.seed) : new Map() // test scenes start with every palm standing
  felledDirty = false
  felledSaveT = 0
  felledClockT = 0
  trailView?.reset() // the furrows' textures go back before the height maps below are destroyed (they are made again from the held trails)
  const nextTrails = persistent && world ? world.seed : undefined
  if (nextTrails === undefined || nextTrails !== trailsSeed) { // another world, a scene, or the first load: save the old trails, then clean sand or the saved furrows of the new seed
    saveTrailsNow(true)
    resetTrails(trails)
    if (nextTrails !== undefined) restoreTrails(trails, loadTrails(nextTrails)) // free sailing brings back its furrows
    trailsSeed = nextTrails
    trailsDirty = false
    trailSaveT = 0
  } // else the same world rebuilt: the held trails are exact and newer than any saved copy
  if (persistent && world) {
    const saved = loadProgress(world.seed, world.villages.length)
    if (saved) { discovery = newDiscovery([...new Set([0, ...saved.found])]); explored = saved.explored }
  }
  strandedList = propStream && world && sc?.terrain?.biome !== 'dunes' ? strandedSites(world.seed) : [] // computed (and cached) now, not on the first frame
  applyRescue(persistent && world ? loadRescue(world.seed, strandedList.length) : (sc && sceneRescue(sc)) || { aboard: [], home: [] })
  boarding = undefined
  boardHint = undefined
  landing = undefined
  landHint = undefined
  fogVersion++
  cellColors(sc ? sc.seed : BASE_SEED, sc?.terrain?.biome === 'dunes', explored.size, explored.cell) // the minimap's ground (and the world map's) is cached from here on, not built on the first frame
  if (buildSets) { updateVillageSets(); updatePropSets(Infinity) }
}
/** Streams the props with the ship: builds the tiles within TUNING.props.loadRange (at most `budget` per call, nearest first) and releases those beyond releaseRange. The tiles' colliders come and go in the stream's hash; the instanced sets here. */
function updatePropSets(budget = TUNING.props.tilesPerFrame): void {
  if (!propStream || !catalog) return
  const { built, released } = updatePropStream(propStream, sim.x, sim.z, budget, felled, CAPS.propLoadRange)
  for (const t of released) { propSets.get(t.key)?.destroy(); propSets.delete(t.key) }
  for (const t of built) if (t.props.length || t.stumps.size) { propSets.get(t.key)?.destroy(); propSets.set(t.key, buildPropSets(catalog, [...t.props, ...t.mounds, ...t.stumps.values()])) }
}
/** The ships of a new world: a scene's own one, else those saved in free sailing (the same world, routes and count), else a fresh spawn from the seed. */
function newTraffic(sc: Scene | undefined): Traffic {
  const routes = world?.routes ?? []
  if (!world || !routes.length) return { ships: [], tick: 0 }
  if (sc?.traffic) return sceneTraffic(routes, sc)
  return (persistent ? loadTraffic(world.seed, trafficKey(world.seed, routes), routes) : undefined) ?? spawnTraffic(world.seed, routes)
}
/** Steps the trade ships one tick and puts the hull circles of the ones near the player into the collision hash (called once per tick, before the player's step). */
function updateTraffic(dt = 1 / 60): void { // dt 0 = time frozen: nobody moves, but the placements and views are still rebuilt
  const T = TUNING.traffic
  if (!trafficView && catalog && (traffic.ships.length || skiffsOn)) trafficView = buildTrafficView(catalog, shipCount(world?.routes ?? []) + TUNING.skiffs.count)
  if (dt > 0) stepTraffic(traffic, { seed: SEED, routes: world?.routes ?? [], player: { x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz }, hash: staticColliders, skiffs: skiffsOn ? skiffs.skiffs : undefined }, 1 / 60)
  if (skiffsPending) { skiffsPending = false; skiffs = fillSkiffs(SEED, skiffCtx()) }
  if (skiffsOn && dt > 0) stepSkiffs(skiffs, skiffCtx(), 1 / 60)
  const near: Collider[] = []
  npcPlacements = traffic.ships.map((t) => {
    const p = placementAt(SEED, t, t.hull)
    if (Math.hypot(p.x - sim.x, p.z - sim.z) < T.collideRange) near.push(...hullColliders(p, t.hull, dt > 0)) // frozen: a static object (no velocity)
    return p
  })
  if (skiffsOn) near.push(...skiffColliders(skiffs, sim.x, sim.z, dt > 0))
  if (near.length || npcHash.all.length) { npcHash.cells.clear(); npcHash.all.length = 0; addColliders(npcHash, near) }
  fleetItems = npcPlacements.map((p, i) => { const t = traffic.ships[i]; return p && t ? { id: t.id, hull: t.hull, loaded: deckLoaded(t, world?.routes ?? []), p } : undefined })
  if (skiffsOn) for (const k of skiffPlacements(skiffs, SEED)) fleetItems.push({ id: `s${k.id}`, hull: k.hull, loaded: false, p: k.p })
  if (SCENE?.lineup) for (const l of lineup) fleetItems.push({ id: l.id, hull: l.hull, loaded: false, p: placementAt(SEED, { x: l.x, z: l.z, heading: l.heading, vx: 0, vz: 0 }, l.hull) })
  trafficView?.update(fleetItems, sim.x, sim.z)
}
/** Sets the rescue state (loaded, from a scene, or after a delivery) and what follows from it: who is still at a camp, and each village's people (the base roster plus those of its own who came home, in the order they came: villagers.ts). The agents (agents.ts) take the newcomers in at their next step. */
function applyRescue(r: RescueState): void {
  rescued = [...r.aboard]
  homeList = [...r.home]
  rescuedSet = new Set([...rescued, ...homeList])
  const homeSet = new Set(homeList)
  campList = strandedList.filter((s) => !homeSet.has(s.id))
  if (!world) return
  const w = world
  agentPeople = w.villages.map((v, vi) => villagersOf(w.seed, vi, v.village, homeList.map((id) => strandedList[id]).filter((s): s is StrandedSite => !!s && s.home === vi)))
}
/** The village whose pier the ship is at with one of its people aboard (the nearest dock within reach), or -1. */
function homecomingVillage(): number {
  if (!world) return -1
  let best = -1, bd = Infinity
  for (let vi = 1; vi < world.villages.length; vi++) {
    if (!aboardFor(strandedList, rescued, vi).length) continue
    const d = world.villages[vi]!.village.dock, dist = Math.hypot(d.x - sim.x, d.z - sim.z)
    if (dist < bd) { bd = dist; best = vi }
  }
  return best
}
const saveRescueNow = (): void => { if (persistent && world) saveRescue(world.seed, { aboard: rescued, home: homeList }) }
/** The stranded travellers, once per tick: a boarding in progress walks on and finishes (saved, toast, a pulse); otherwise the nearest one in reach is offered (HUD hint, touch button) and Interact starts the boarding. At a village's pier with one of its people aboard (Q280) the same Interact brings them home: they walk from the deck to the pier in landSeconds, then count as home (saved, toast), and a new villager moves in. */
function updateStranded(interact: boolean): void {
  boardHint = undefined
  landHint = undefined
  if (!strandedList.length) return
  const r = stepBoarding(boarding, interact, sim, 1 / 60, rescued, campList)
  boarding = r.state
  boardHint = r.hint
  for (const e of r.events) {
    if (e.type === 'finished') {
      rescued.push(e.id)
      rescuedSet.add(e.id)
      saveRescueNow()
      toast = rescued.length + homeList.length >= strandedList.length ? 'Every stranded traveller is aboard' : `Traveller rescued: crew of ${PLAYER_CREW.length + rescued.length}`
      toastT = 3.5
      rumblePulse(0.3, 0.5, 120)
    } else if (e.type === 'cancelled') { toast = 'Too fast: they stayed behind'; toastT = 2.5 }
  }
  if (!world) return
  const vi = landing ? landing.vi : homecomingVillage()
  if (vi < 0) { landing = undefined; return }
  const l = stepLanding(landing, interact && !boarding && !boardHint, sim, 1 / 60, rescued, strandedList, vi, world.villages[vi]!.village.dock)
  landing = l.state ? { ...l.state, vi } : undefined
  landHint = l.hint
  for (const e of l.events) {
    if (e.type === 'finished') {
      rescued = rescued.filter((id) => id !== e.id)
      homeList.push(e.id)
      applyRescue({ aboard: rescued, home: homeList })
      saveRescueNow()
      const p = villageProgress(world.seed, vi, { home: homeList }), name = world.villages[vi]!.name
      toast = p.restored ? `${name} is whole again: trading resumes` : `Traveller is home: ${name} ${p.home}/${p.lost}`
      toastT = 4
      rumblePulse(0.3, 0.5, 120)
    } else if (e.type === 'cancelled') { toast = 'Too fast: they stayed aboard'; toastT = 2.5 }
  }
}
/** The camps still waiting whose fog cell has been explored, for the minimap and the world map. */
function strandedMarks(): { x: number; z: number }[] {
  return strandedList.filter((s) => !rescuedSet.has(s.id) && explored.bits[cellIndex(explored, s.x, s.z)] === 1)
}
/** Q280: what the maps show of a village's rescue: how many of its lost people are home, and whether one of them is aboard (undefined when it lost nobody). */
function villageRescue(vi: number): { home: number; lost: number; aboard: boolean } | undefined {
  if (!world || !strandedList.length) return undefined
  const p = villageProgress(world.seed, vi, { home: homeList })
  return p.lost ? { home: p.home, lost: p.lost, aboard: aboardFor(strandedList, rescued, vi).length > 0 } : undefined
}
/** The found villages with one of their people aboard, for the minimap's person mark. */
const homeBoundMarks = (): { cx: number; cz: number }[] => (world && rescued.length ? world.villages.filter((_, vi) => discovery.found.includes(vi) && aboardFor(strandedList, rescued, vi).length).map((v) => v.village) : [])
/** The rock villages whose fog cell has been explored (Q286 slice C), for the minimap and the world map. */
const outcropMarks = (): { x: number; z: number }[] => (outcropFolk.length ? exploredOutcrops(SEED, explored) : [])
/** The ground height at (x, z) of the current seed (one function for the lighthouse lamp, no closure per frame). */
const lighthouseGround = (x: number, z: number): number => heightAt(SEED, x, z)
/** The lighthouses whose fog cell has been explored (Q268), for the minimap and the world map. */
const lighthouseMarks = (): { x: number; z: number }[] => (lighthouseList.length ? exploredLighthouses(SEED, explored) : [])
/** The posts of the forests whose fog cell has been explored (Q289 slice C), for the minimap and the world map. */
const forestMarks = (): { x: number; z: number }[] => (forestFolk.length ? exploredForestPosts(SEED, explored) : [])
/** The crops of each village's garden (Q292): the instanced plants of every cell at every stage (all hidden), and the stage each cell shows now; built while the village's models are alive, destroyed with them. */
const cropState = new Map<number, { ps: PropSets; placed: Placed[][][]; stage: number[] }>()
function updateCrops(vi: number, v: Village, gs: { growth: number[] } | undefined): void {
  const g = v.garden
  let st = cropState.get(vi)
  if (!g || !gs || !catalog || !aliveVillages.has(vi)) { if (st) { st.ps.destroy(); cropState.delete(vi) } return }
  if (!st) { const placed = cropPlacements(g); st = { ps: buildPropSets(catalog, placed.flat(2)), placed, stage: g.cells.map(() => 0) }; cropState.set(vi, st) }
  g.cells.forEach((_, c) => {
    const now = stageOf(gs.growth[c] ?? 0), was = st!.stage[c]!
    if (now === was) return
    if (was > 0) for (const p of st!.placed[c]![was - 1]!) st!.ps.hide(p)
    if (now > 0) for (const p of st!.placed[c]![now - 1]!) st!.ps.show(p)
    st!.stage[c] = now
  })
}
/** The gardens of every village whose models are alive (the same range as the village sets and the fence), independent of the character models. */
function updateGardens(): void {
  if (!world) return
  for (const vi of aliveVillages) updateCrops(vi, world.villages[vi]!.village, agents.villages[vi]?.garden)
}
/** The crews of every vessel near the camera and of the player's ship go to the character view (it keeps the nearest few). `dt` = seconds since the last call (0 while nothing runs). */
function updateCharacters(dt: number): void {
  if (!characterView) return
  const C = TUNING.characters, cam3 = render3D.camera.pos
  const range = Math.min(C.range, CAPS.charRange) // the quality ladder (Q294) can shorten it
  swingT = Math.max(0, swingT - dt)
  swingCool = Math.max(0, swingCool - dt)
  if (sim.impact > C.attackImpact && swingCool <= 0) { swingT = 0.5; swingCool = C.attackCooldown }
  const reqs: CharacterRequest[] = []
  const pose = { x: sim.x, z: sim.z, heading: sim.heading, pitch: sim.pitch, roll: sim.roll, y: ship.pos3D.y }
  for (const m of PLAYER_CREW) reqs.push({ key: `player:${m.index}`, model: m.model, ...crewPlacement(pose, m), clip: crewAnimation(m, 'player', feelT, swingT > 0), sword: m.sword, keep: true })
  const deck = joinedCrew(SEED, rescued)
  deck.forEach((m, k) => { if (rescued[k] !== landing?.id) reqs.push({ key: `player:${m.index}`, model: m.model, ...crewPlacement(pose, m), clip: crewAnimation(m, 'player', feelT, false), keep: true }) }) // the rescued, on the deck (the one being put ashore walks on the pier below)
  if (landing && world) { // Q280: the traveller walking from the deck to the pier's end
    const k = rescued.indexOf(landing.id), m = deck[k], site = strandedList[landing.id], v = world.villages[landing.vi]!.village, pier = ofKind(v, 'pierEnd')[0], st = pier ? standsOf(v, pier)[0] : undefined
    if (m && site && st) { const f = crewPlacement(pose, m), b = landingPose(f, st, landing.t); reqs.push({ key: `stranded:${site.id}`, model: site.model, x: b.x, y: b.y, z: b.z, rotX: 0, rotY: b.rotY, rotZ: 0, clip: b.clip, keep: true }) }
  }
  const night = daylight.night
  for (const site of campList) { // the travellers still waiting at their camps (and the one walking to the hull)
    if (rescuedSet.has(site.id)) continue // (aboard)
    if (boarding?.id === site.id) { const b = boardingPose(site, { ...pose, vx: sim.vx, vz: sim.vz }, boarding.t); reqs.push({ key: `stranded:${site.id}`, model: site.model, x: b.x, y: b.y, z: b.z, rotX: 0, rotY: b.rotY, rotZ: 0, clip: b.clip }); continue }
    if (Math.hypot(site.x - cam3.x, site.z - cam3.z) > range + 30) continue
    const a = strandedClip(site, sim, simTime, night)
    reqs.push({ key: `stranded:${site.id}`, model: site.model, x: site.x, y: site.y, z: site.z, rotX: 0, rotY: a.rotY, rotZ: 0, clip: a.clip })
  }
  for (const it of fleetItems) {
    if (!it || Math.hypot(it.p.x - cam3.x, it.p.z - cam3.z) > range + 30) continue
    for (const m of crewOf(it.hull, it.id, SEED)) reqs.push({ key: `${it.id}:${m.index}`, model: m.model, ...crewPlacement(it.p, m), clip: crewAnimation(m, it.id, simTime) })
  }
  if (world) { // the villagers (Q274 slice 2, agents Q293): only of the villages whose centre is near the camera; the view keeps the nearest 24 of crews and villagers together
    const tod = ghostClock()
    for (let vi = 0; vi < world.villages.length; vi++) {
      const v = world.villages[vi]!.village, sv = agents.villages[vi]
      if (!sv || Math.hypot(v.cx - cam3.x, v.cz - cam3.z) > range + 60) continue
      const people = agentPeople[vi]!
      const poses = sv.agents.slice(0, people.length).map((a, i) => agentPose(a, people[i]!, v, tod, sv.acc)) // (acc: the part of a tick not run yet, walked in advance so the view is smooth)
      for (const q of poses) { // sleepers inside a house are drawn like everybody else: the house is an open pavilion under a flat slab (Q291)
        if (!q.visible) continue
        reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip, lying: q.lying, hold: q.hold })
      }
    }
  }
  outcropFolk.forEach((ctx, oi) => { // the rock villages' people (Q286 slice C): only the outcrops near the camera; the view keeps the nearest 24 of all together
    const sv = agents.outcrops?.[oi]
    if (!sv || Math.hypot(ctx.o.x - cam3.x, ctx.o.z - cam3.z) > range + 60) return
    sv.agents.forEach((a, i) => { const q = inhabitantPose(a, ctx.people[i]!, ctx, ghostClock(), sv.acc); reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip }) })
  })
  forestFolk.forEach((ctx, fi) => { // the people on the forests' posts (Q289 slice C): only the forests near the camera; they face a ship within TUNING.forests.watchRange
    const sv = agents.forests?.[fi]
    if (!sv || Math.hypot(ctx.f.x - cam3.x, ctx.f.z - cam3.z) > range + ctx.f.rMax) return
    sv.agents.forEach((a, i) => { const q = folkPose(a, ctx.people[i]!, ctx, sim); reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip }) })
  })
  characterView.update(reqs, cam3.x, cam3.z)
}
/** The ghost as placed at the last update (the minimap marks it). */
let ghostNow: Ghost | undefined
/** Steps the villages near the player to the clock `now` (src/sim/agents.ts: fixed ticks, catch-up after an absence, a village first seen is settled at `now`); the others wait and catch up when the player is back. */
function stepAgents(now: number): void {
  if (!world) return
  for (let vi = 0; vi < world.villages.length; vi++) {
    const v = world.villages[vi]!.village
    if (Math.hypot(v.cx - sim.x, v.cz - sim.z) > TUNING.agents.simRange) continue
    const people = agentPeople[vi]!, sv = agents.villages[vi]
    if (!sv) agents.villages[vi] = settleVillage(world.seed, vi, v, people, now, nightOf)
    else stepVillage(sv, { seed: world.seed, v, people, night: nightOf, alarm: false, berthed: world.routes ? berthedAt(traffic, world.routes, vi) : false, trading: tradesAt(strandedList, world.seed, vi, { home: homeList }) }, now)
  }
  stepOutcropFolk(now)
  stepForestFolk(now)
}
/** Steps the rock villages' people near the player (Q286 slice C: the same fixed ticks and catch-up as the villagers; a rock village first seen settles at `now`). */
function stepOutcropFolk(now: number): void {
  if (!outcropFolk.length) return
  const list = (agents.outcrops ??= [])
  outcropFolk.forEach((ctx, oi) => {
    if (Math.hypot(ctx.o.x - sim.x, ctx.o.z - sim.z) > TUNING.agents.simRange) return
    const sv = list[oi]
    if (!sv) list[oi] = settleOutcrop(ctx, now)
    else stepOutcrop(sv, ctx, now)
  })
}
/** Steps the people on the forests' posts near the player (Q289 slice C: the same fixed ticks and catch-up as the villagers; a forest first seen settles at `now`). */
function stepForestFolk(now: number): void {
  if (!forestFolk.length) return
  const list = (agents.forests ??= [])
  forestFolk.forEach((ctx, fi) => {
    if (Math.hypot(ctx.f.x - sim.x, ctx.f.z - sim.z) > TUNING.agents.simRange + ctx.f.rMax) return
    const sv = list[fi]
    if (!sv) list[fi] = settleForest(ctx, now)
    else stepForest(sv, ctx, now)
  })
}
/** Steps the ghost's haunting `dt` s (0 while frozen) and places the ghost ship (or hides it): the first call after a world change builds its view. */
function updateGhost(dt = 1 / 60): void {
  if (!ghostOn || !catalog) return
  ghostView ??= buildGhostView(catalog)
  const now = ghostClock()
  stepGhost(agents.ghost, SEED, now, dt, sim)
  ghostNow = ghostRead(agents.ghost, SEED, daylightAt(now).night, sim)
  ghostView.update(ghostNow)
}
/** What the skiffs need of the world: the villages' piers, the islands, the traders and liners lying at an anchorage or a berth (the ones to tie up beside), the player and the static colliders. */
function skiffCtx(): SkiffCtx {
  const bigShips: BigShip[] = traffic.ships.filter((t) => t.behaviour === 'berthed').map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz }))
  return { seed: SEED, villages: (world?.villages ?? []).map((v) => v.village), islands: world?.islands ?? [], bigShips, player: { x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz }, hash: staticColliders, tick: traffic.tick }
}
/** The ghost's clock: the day clock; a scene's clock is frozen, so the ghost there runs on the scene's own seconds (the scenes with a ghost start at night). */
const ghostClock = (): number => dayTime + (SCENE ? simTime : 0)
/** Every NPC vessel with lamps for the night lights: the traders and the skiffs (the ghost has none). */
function lightVessels(): Vessel[] {
  const out: Vessel[] = []
  fleetItems.forEach((it) => { if (it) out.push({ id: it.id, hull: it.hull, pose: it.p }) })
  return out
}
/** The dotted route lines for the world map: the out leg of every route. */
const routeLines = (): NonNullable<typeof mapRoutes> => (mapRoutes ??= (world?.routes ?? []).filter((r) => r.kind === 'trade').map((r) => ({ from: r.from, to: r.to, dashes: legDashes(r.out) })))
/** The minimap's found villages and the routes between two found villages (called only when its snapshot is redrawn). */
const minimapData = (): { villages: { cx: number; cz: number }[]; routes: NonNullable<typeof mapRoutes> } => ({
  villages: world ? world.villages.filter((_, i) => discovery.found.includes(i)).map((v) => v.village) : [],
  routes: routeLines().filter((r) => discovery.found.includes(r.from) && discovery.found.includes(r.to)),
})
/** The trade ships whose route is known (both its villages found), for the minimap's arrows (one reused array). */
const traderPoints: MiniPoint[] = []
/** Every vessel that gets dust, debris and a wake: the player and the traders within 250 m (a trader's hull from its model size and scale). */
function fxVessels(): ShipFxState[] {
  const out: ShipFxState[] = [{ ...sim, id: 'player', vx: sim.vx, vz: sim.vz }]
  for (const t of traffic.ships) {
    const H = hullOf(t), fp = MODEL_FOOTPRINTS[H.model]!.size, hl = fp[2] / 2 * H.scale, hw = fp[0] / 2 * H.scale
    if (Math.hypot(t.x - sim.x, t.z - sim.z) > 250) continue
    const [fx, fz] = forward(t.heading)
    out.push({ id: t.id, x: t.x, z: t.z, heading: t.heading, vx: fx * t.speed, vz: fz * t.speed, halfLength: hl, halfWidth: hw })
  }
  for (const k of skiffsOn ? skiffs.skiffs : []) { // the skiffs get a wake too
    const H = hullOf(k), fp = MODEL_FOOTPRINTS[H.model]!.size, hl = fp[2] / 2 * H.scale, hw = fp[0] / 2 * H.scale
    if (Math.hypot(k.x - sim.x, k.z - sim.z) > 250) continue
    const [fx, fz] = forward(k.heading)
    out.push({ id: `s${k.id}`, x: k.x, z: k.z, heading: k.heading, vx: fx * k.speed, vz: fz * k.speed, halfLength: hl, halfWidth: hw })
  }
  return out
}

function minimapTraders(): readonly MiniPoint[] {
  traderPoints.length = 0
  const routes = world?.routes
  if (routes) npcPlacements.forEach((p, i) => { const r = routes[traffic.ships[i]?.route ?? -1]; if (p && r && discovery.found.includes(r.from) && discovery.found.includes(r.to)) traderPoints.push(p) })
  return traderPoints
}
/** Fells the palms the hull tore down this tick: the colliders and instances go, a burst of debris, the player feels a crunch, and the save is due. */
function fellBroken(): void {
  if (!propStream || !sim.broken?.length) return
  const fallen = fell(propStream, felled, sim.broken)
  for (const f of fallen) {
    propSets.get(f.tileKey)?.hide(f.prop)
    if (f.stump) propSets.get(f.tileKey)?.show(f.stump)
    palmDebris(f.x, f.prop.y, f.z, false, MODEL_FOOTPRINTS[f.prop.model]!.size[1] * (f.prop.scale ?? 1)) // Q249: the burst from the felled tree's own canopy height
  }
  if (fallen.length) {
    felledDirty = true
    const c = crunchPulse(feelT, crunchState, haptics.muted)
    if (c) rumblePulse(c.strong, c.weak, c.ms)
  }
}
/** Counts the regrow clocks (playing only); tiles holding a regrown palm are released and laid out again by updatePropSets. */
function tickRegrow(dt: number): void {
  if (!propStream) return
  if (felled.size) {
    const before = felled.size
    for (const t of regrow(propStream, felled, dt, sim.x, sim.z)) { propSets.get(t.key)?.destroy(); propSets.delete(t.key) }
    if (felled.size !== before) felledDirty = true // a palm grew back (the last one too: the cleared state is saved)
    felledClockT += dt
    if (felledClockT >= TUNING.map.saveInterval) { felledClockT = 0; felledDirty = true } // the running clocks are saved now and then
  }
  if (felledDirty) { // debounced: at most one small write every 2 s, never on the hit frame itself
    felledSaveT += dt
    if (felledSaveT >= 2) saveFelledNow()
  }
}
/** Builds the models of the villages within loadRange of the ship and releases those beyond releaseRange (decisions.md: six villages of meshes are not kept alive). */
function updateVillageSets(): void {
  if (!world || !catalog) return
  const next = activeVillages(aliveVillages, sim.x, sim.z, world.villages.map((v) => v.village))
  const changed = next.size !== aliveVillages.size || [...next].some((i) => !aliveVillages.has(i))
  aliveVillages = next
  for (const [i, ps] of villageSets) if (!aliveVillages.has(i)) { ps.destroy(); villageSets.delete(i); const cs = cropState.get(i); if (cs) { cs.ps.destroy(); cropState.delete(i) } } // (the crops' instanced sets go with the village's)
  for (const i of aliveVillages) if (!villageSets.has(i)) villageSets.set(i, buildPropSets(catalog, world.villages[i]!.village.placements))
  if (changed) { // rebuilt only when the set of alive villages changes
    lanternVillages = [...aliveVillages].map((i) => world!.villages[i]!.village)
    lanternPoints = lanternVillages.flatMap((v) => v.lanterns)
  }
}
/** Free sailing starts at the home village's dock, facing out to sea. */
function freeStart(): ShipState {
  const d = getWorld(BASE_SEED).villages[0]!.village.dock
  return newShip(d.x, d.z, d.heading)
}
const trails = newTrails() // long-lasting sand trails (Q285): saved per world seed in free sailing (src/sim/sandTrailSave.ts); a scene or a new world starts clean
let trailView: SandTrailsView | undefined
setVillage(SCENE) // the pads before any terrain (and before a scene's start, which may probe the slope); the models come once loaded and as the ship nears a village
const CHUNK = 96 // metres
const N = 49 // samples per side (2 m)
const VIEW = 3 // chunk radius loaded (7x7); unloaded beyond VIEW+1, so up to 81 are live

const chunks = new Map<string, HeightMap>()
let ship: EngineObject3D
let rig: ShipRig
let shipFx: ShipFx | undefined // dust, debris and the wake (Q231, Q233)
let cam: ThirdPersonCamera3D
/** The last session's ship position and day clock in this world (free sailing only; a reload carries on from where you were). */
const savedRun0 = SCENE ? undefined : loadRun(BASE_SEED, TUNING.world.size / 2)
const savedRun = usableRun(BASE_SEED, savedRun0) // a run saved inside a rift's half-width (older saves; Q258) starts at the dock instead
const sim: ShipState = SCENE ? sceneStart(SCENE) : savedRun ? shipFromRun(savedRun) : freeStart()
/** A scene's wind is fixed; evaluated once per scene against its start heading. */
let sceneWindFixed: Wind | undefined = SCENE ? sceneWind(SCENE) : undefined
const windNow = (): Wind => sceneWindFixed ?? windField(SEED, sim.x, sim.z, simTime)
/** Time of day in seconds since the day clock began: free sailing runs it from TUNING.day.startTime; a test scene freezes it at its own time (default noon). Scrubbed in debug mode only (L1 + Square / Circle, or ` + `,` / `.`). */
let dayTime = SCENE ? sceneTime(SCENE) : savedRun?.dayTime ?? TUNING.day.startTime
let daylight: Daylight = daylightAt(dayTime)
let simTime = 0
const freeze = newFreeze() // debug time freeze (L1 + Cross / ` + B): the world clock holds still, the ship does not (src/sim/timeFreeze.ts)
let feelT = 0 // always runs (even frozen): the rumble cooldowns and the player's crew animation
const hitState = { lastT: -1 }
const crunchState = { lastT: -1 }
let lastIn = { sx: 0, brake: 0, thr: 0, pad: false }

const WB = [0, 0, 0, 0]
const ROCK = hsl(0.08, 0.25, 0.3)
/** Ground colour per vertex: each biome's own colour (dunes sand-orange, flats paler, badlands red-brown in bands by height, green olive), mixed by the biome weights, darker toward the rim. */
function chunkColors(x0: number, z0: number): Color[][] {
  const rows: Color[][] = []
  for (let r = 0; r < N; r++) {
    const row: Color[] = []
    for (let c = 0; c < N; c++) row.push(groundColorAt(x0 + c * 2, z0 + r * 2))
    rows.push(row)
  }
  return rows
}
/** The ground colour at one point (the terrain's per-vertex colour; also the ship's dust and wake colour, Q231). */
function groundColorAt(x: number, z: number): Color {
  const h = heightAt(SEED, x, z)
  const slope = Math.abs(heightAt(SEED, x + 2, z) - h) + Math.abs(heightAt(SEED, x, z + 2) - h)
  const pen = Math.min(0.2, slope * 0.15)
  const dunesOnly = TERRAIN_DUNES()
  if (dunesOnly) return hsl(0.095, 0.55, 0.55 + 0.35 * (h / 12) - pen)
  biomeWeightsAt(SEED, x, z, WB)
  let cr = 0, cg = 0, cb = 0
  for (let k = 0; k < WB.length; k++) {
    const w = WB[k]!
    if (w < 0.001) continue
    const col = k === 0 ? hsl(0.095, 0.55, 0.55 + 0.35 * (h / 12) - pen)
      : k === 1 ? hsl(0.115, 0.38, 0.7 + 0.06 * Math.min(1, h / 3) - pen * 0.6)
      : k === 2 ? (() => { const band = Math.floor(h / 1.6); return hsl(0.025 + 0.012 * (band % 3), 0.6, 0.34 + 0.05 * (band % 2) + 0.1 * Math.min(1, h / 16) - pen) })()
      : hsl(0.22 + 0.03 * Math.min(1, h / 8), 0.42, 0.34 + 0.12 * Math.min(1, h / 8) - pen)
    cr += w * col.r; cg += w * col.g; cb += w * col.b
  }
  // Islands (Q215): a green island is grassy, a wooded one forest green, a rock island bare rock, a spires island orange sand, a mesa kit green; the ground fades into them with the plateau weight.
  const isl = islandAt(SEED, x, z)
  if (isl) {
    const tint = isl.weight ** 3 // the plateau and a short fade (the ramp is about 50 m wide; the props stop at the plateau)
    const lift = Math.min(1, h / 6)
    const col = isl.kind === 'green' ? hsl(0.24, 0.45, 0.4 + 0.05 * lift - pen)
      : isl.kind === 'wooded' ? hsl(0.3, 0.5, 0.27 + 0.04 * lift - pen) // a darker forest green
      : isl.kind === 'mesa' ? hsl(0.44, 0.5, 0.5 + 0.04 * lift - pen) // the Nature Kit's bright green top (the cliffs' orange-brown comes from the models)
      : isl.kind === 'spires' ? hsl(0.085, 0.5, 0.5 + 0.05 * lift - pen) // sand with an orange tint (the spires are orange)
      : hsl(0.07, 0.12, 0.42 + 0.06 * lift - pen)
    cr += (col.r - cr) * tint; cg += (col.g - cg) * tint; cb += (col.b - cb) * tint
  }
  const rc = { r: cr, g: cg, b: cb }
  riftTint(SEED, x, z, rc) // a rift (Q258): its floor and wall go near-black, its lip a little lighter
  if (!TERRAIN_DUNES()) forestTint(SEED, x, z, rc) // a forest (Q289): the floor goes leaf green
  ;({ r: cr, g: cg, b: cb } = rc)
  if (!TERRAIN_DUNES()) { // a rock village (Q286): its flat base is warm terracotta sand
    const ow = outcropWeight(SEED, x, z) ** 1.5 * 0.55
    if (ow > 0) { cr += (0.74 - cr) * ow; cg += (0.45 - cg) * ow; cb += (0.31 - cb) * ow }
  }
  const rim = Math.min(1, rimRise(x, z) / TUNING.world.rimHeight) * 0.75
  return new Color(cr + (ROCK.r - cr) * rim, cg + (ROCK.g - cg) * rim, cb + (ROCK.b - cb) * rim)
}
/** The scene's plain-dunes override is on (no biomes, no rim): the original sand colour. */
const TERRAIN_DUNES = (): boolean => SCENE?.terrain?.biome === 'dunes'

function makeChunk(cx: number, cz: number): HeightMap {
  const x0 = cx * CHUNK, z0 = cz * CHUNK
  const grid = heightGrid(SEED, x0, z0, N, CHUNK / (N - 1)).map((row) => row.map((h) => h / MAX_HEIGHT))
  return new HeightMap(grid, vec2(CHUNK, CHUNK), MAX_HEIGHT, chunkColors(x0, z0), vec3(x0 + CHUNK / 2, 0, z0 + CHUNK / 2), true)
}

function updateChunks(): void {
  const ccx = Math.floor(ship.pos3D.x / CHUNK), ccz = Math.floor(ship.pos3D.z / CHUNK)
  for (let dz = -VIEW; dz <= VIEW; dz++)
    for (let dx = -VIEW; dx <= VIEW; dx++) {
      const key = `${ccx + dx},${ccz + dz}`
      // Chunks well outside the bounded world are not built (the rim hides them).
      const outside = (c: number): boolean => c * CHUNK > TUNING.world.size / 2 + CHUNK || (c + 1) * CHUNK < -TUNING.world.size / 2 - CHUNK
      if (outside(ccx + dx) || outside(ccz + dz)) continue
      if (!chunks.has(key)) { const hm = makeChunk(ccx + dx, ccz + dz); chunks.set(key, hm); trailView?.attach(ccx + dx, ccz + dz, hm) }
    }
  for (const [key, hm] of chunks) {
    const [x, z] = key.split(',').map(Number) as [number, number]
    if (Math.abs(x - ccx) > VIEW + 1 || Math.abs(z - ccz) > VIEW + 1) {
      trailView?.detach(x, z)
      hm.destroy()
      chunks.delete(key)
    }
  }
}

let toast = ''
let portraitToasted = false
let toastT = 0
/** Pause and world-map state (pure, src/sim/mapView.ts): the map implies pause. */
const pause = newPauseState()
let mapView: MapView = { cx: 0, cz: 0, zoom: 1 }
const openMap = (zoom?: number): void => {
  if (pause.map) return
  toggleMap(pause)
  stopRumble()
  saveMap()
  mapView = openView(sim.x, sim.z, mainCanvasSize.x, mainCanvasSize.y, zoom)
}
const closeMap = (): void => { if (pause.map) toggleMap(pause) }

/** Switches to a test scene (or back to free sailing with undefined) without reloading the page. */
let fovNow: number | undefined // the smoothed field of view (deg); undefined = take the next target at once (scene change, camera snap)
const occlusion = newOcclusion() // share of the camera pole left after the occlusion pull-in (src/sim/cameraOcclusion.ts); reset with the lift
let lift = 0 // camera ground-clearance lift (see placeCamera in gameInit); reset on every snap
function loadScene(next: Scene | undefined): void {
  SCENE = next
  setTerrainOverride(next?.terrain)
  sceneWindFixed = next ? sceneWind(next) : undefined
  SEED = next ? next.seed : BASE_SEED
  setVillage(next, false) // pads first: a scene's start may probe the ground
  const resume = next ? undefined : freeSailingStart(usableRun(BASE_SEED, loadRun(BASE_SEED, TUNING.world.size / 2)), getWorld(BASE_SEED).villages[0]!.village.dock, TUNING.day.startTime) // back to free sailing: the run the visit saved (a reset clears it first), unless it lies in a rift
  Object.assign(sim, next ? sceneStart(next) : resume!.ship)
  lift = 0
  occlusion.occl = 1
  fovNow = undefined
  resetShipLanterns()
  shipFx?.reset() // no dust or ribbon from the old world
  updateVillageSets() // the models are built once, at the new start
  updatePropSets(Infinity)
  simTime = 0
  freeze.frozen = false
  dayTime = next ? sceneTime(next) : resume!.dayTime
  daylight = applyDaylight(dayTime, true)
  hitState.lastT = -1
  crunchState.lastT = -1
  for (const hm of chunks.values()) hm.destroy()
  chunks.clear()
  updateChunks()
  // The camera snaps to the ship object, which is otherwise only moved in gameUpdate: put it at the new start first.
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - TUNING.ship.sink, sim.z)
  ship.rotation3D = vec3(0, sim.heading + Math.PI, 0)
  cam.yaw = sim.heading
  cam.snap()
  const url = new URLSearchParams(location.search)
  if (next) url.set('scene', next.name)
  else url.delete('scene')
  history.replaceState(null, '', `${location.pathname}${url.size ? `?${url}` : ''}`)
  closeMap()
  toast = next ? `Scene: ${next.name}` : 'Free sailing'
  toastT = 2.5
}

/** D-pad left / right (or [ and ]) step through free sailing and the test scenes. */
function stepScene(dir: number): void {
  const cycle: (Scene | undefined)[] = [undefined, ...SCENES]
  const i = cycle.indexOf(SCENE)
  loadScene(cycle[(i + dir + cycle.length) % cycle.length])
}

async function gameInit(): Promise<void> {
  setGamepadDirectionEmulateStick(false) // the D-pad zooms; it must not replace the left stick
  setTouchInputEnable(false) // LittleJS would turn touches into mouse input and pinch into the wheel: src/input/touch.ts does the touch controls
  tiltDom = installTilt(tilt, () => TUNING.touch.tiltMinPlane)
  if (settings.tiltSteering && !tiltDom.needsGesture()) void enableTilt() // saved as on: listen from the start; iOS asks only inside a tap (onGesture below), not on every load
  if (!FORCE_TOUCH) { // the first real tap asks for fullscreen and a landscape lock (each may be refused: Firefox Android allows both, iOS Safari neither)
    let asked = false
    window.addEventListener('pointerup', (e) => { if (!asked && e.pointerType === 'touch') { asked = true; goFullscreen() } })
  }
  touchDom = installTouchDom({ state: touch, forced: FORCE_TOUCH, onTouch: () => touchDown(devices), onLost: () => stopRumble(), onGesture: tiltGesture })
  installProbeStart() // frame start mark: must come before the 3D pass plugin (src/render/perfProbe.ts)
  new Render3DPlugin()
  daylight = applyDaylight(dayTime, true) // sky, fog, sun / moon and ambient for the time of day (src/render/sky.ts)
  render3D.onRenderTransparent = () => { drawSky(); drawLighthouses(); drawLanterns(simTime); drawShipLanterns(); vesselLights?.draw(simTime); if (showControlsDebug) drawCollisionCircles(SEED, colliders, sim, traffic.ships) }
  render3D.shadows = true
  render3D.shadowRange = TUNING.render.shadowRange
  render3D.shadowBias = TUNING.render.shadowBias
  render3D.shadowSoftness = TUNING.render.shadowSoftness
  applyRenderCaps() // shadows, map size and range, canvas pixel ratio under the quality caps (at level 0 exactly TUNING's values)
  setupPostFx() // ambient occlusion + the bloom (one post pass)
  installProbeEnd(perfFrame) // frame end mark: after the post pass plugin

  const base = import.meta.env.BASE_URL
  const model = await loadShipModel(base)
  catalog = await loadCatalog(base, [...new Set([...buildWorld(BASE_SEED).villages.flatMap((v) => v.village.placements.map((p) => p.model)), ...PACK_PROP_MODELS, ...PROP_MODELS, ...DRESSING_MODELS, 'nature-path_woodCorner', 'nature-path_woodEnd', ...FLEET_MODELS])])
  vesselLights = buildVesselLights()
  void loadCharacterModels(base).then((models) => { if (!charactersBanned) characterView = buildCharacterView(models) }) // in the background: the crews appear when the models are in
  setVillage(SCENE) // builds the first village's prop sets now that the models are there
  palmDebris(sim.x, heightAt(SEED, sim.x, sim.z), sim.z, true) // warm-up: the first real burst must not pay the first-use cost (class set-up, shader) mid-game
  const shipObj = model.createObject(vec3(0, heightAt(SEED, 0, 0) - TUNING.ship.sink, 0))
  ship = shipObj as unknown as EngineObject3D
  rig = makeShipRig(shipObj)
  shipFx = makeShipFx({ groundAt: (x, z) => heightAt(SEED, x, z), colorAt: groundColorAt })
  trailView = makeSandTrailsView(trails)
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - TUNING.ship.sink, sim.z)
  ship.rotation3D = vec3(0, sim.heading + Math.PI, 0)
  cam = new ThirdPersonCamera3D(ship, TUNING.camera.distance, 0.4)
  cam.pitchRange = vec2(TUNING.camera.pitchMin, TUNING.camera.pitchMax)
  // Keep the camera above the ground under it: a dune crest between it and the ship would otherwise bury it.
  const place = cam.placeCamera.bind(cam)
  // The engine's own wall check would pull the pole in at every dune crest and ease it back out (the camera "flips in and out" when crossing rows):
  // off. The ground is handled here instead: the camera is lifted above it, and the lift is released slowly so it never snaps back.
  cam.collideWalls = false
  cam.placeCamera = () => {
    place()
    const p = render3D.camera.pos
    // Giant rocks between the ship and the camera: pull the camera in to just before them (fast), release slowly; the lift below then keeps it above the ground.
    if (occludeCamera(colliders, occlusion, cam.pivot, p)) render3D.camera.lookAt(cam.pivot) // the pull-in changes the angle: keep looking at the ship
    const need = Math.max(0, heightAt(SEED, p.x, p.z) + TUNING.camera.groundClearance - p.y)
    lift = need >= lift ? need : lift + (need - lift) * (1 - Math.exp(-1 / 60 / TUNING.camera.liftRelease)) // up at once (never inside the ground), down slowly
    if (lift > 0.001) {
      p.y += lift
      render3D.camera.lookAt(cam.pivot) // lifted: keep looking at the ship instead of staying level
      cam.pos3D = p.copy()
    }
  }
  cam.swingDelay = TUNING.camera.swingDelay
  cam.swingSmoothing = TUNING.camera.swingSmoothing
  cam.manualControl = false // we turn it ourselves so vertical look can be inverted (TUNING.camera.invertY)
  updateChunks()
  const rebuildWorld = (): void => {
    setVillage(SCENE) // the villages' height follows TUNING.village.baseHeight, and the world (biomes, villages, rim) follows the tuning values
    trailView?.reset() // the furrows' textures go back before their height maps are destroyed (setVillage above sets the furrows again: the saved ones in free sailing, else clean)
    for (const hm of chunks.values()) hm.destroy()
    chunks.clear()
    updateChunks()
  }
  registerTweakables([{ name: 'none (free sailing)', go: () => loadScene(undefined) }, ...SCENES.map((sc) => ({ name: sc.name, go: () => loadScene(sc) }))], rebuildWorld)
  closeMap()
  applySettings() // after the tuning panel's saved values: the pause menu's settings win (invert look, rumble, controls panel)
  rebuildWorld() // saved panel values (terrain, village pad) were applied at registration: rebuild so the world matches them
  const burnMs = Number(PARAMS.get('burn')) // ?burn=N: busy-wait N ms a frame (slow frames on demand, for testing the quality monitor); after the panel's saved values so the URL wins
  if (burnMs > 0) TUNING.perf.burnMs = Math.min(40, burnMs)
  ;(window as unknown as { __spike: unknown }).__spike = {
    chunks: () => chunks.size,
    /** For screenshots (Q294): open the performance report panel / set the monitor's level and mode (as the Quality row does). */
    openReport,
    setQualityLevel: (n: number) => { if (perf) { perf.level = n; applyQualityCaps() } },
    setQuality: (m: QualityMode) => setSettings({ ...settings, quality: m }),
    perfLevel: () => perf?.level,
    quality: () => ({ mode: perf?.mode, level: perf?.level, setting: settings.quality }),
    /** For checks: the sand trails (chunks holding furrows, the furrow strength at a point) and a forward time scrub of `s` play seconds. */
    trails: () => ({ chunks: trails.chunks.size, at: (x: number, z: number) => trailAt(trails, x, z) }),
    scrubTrails: (s: number) => advanceTrails(trails, s),
    /** For screenshots (tools/screenshots.mjs `beds`): the home village's beds (house index, position). */
    beds: () => world ? { beds: world.villages[0]!.village.beds.map((b) => ({ house: b.house, x: b.x, y: b.y, z: b.z })), lying: (agents.villages[0]?.agents ?? []).filter((q) => q.goal === 'sleep' && q.from === q.to).length } : undefined,
    /** For screenshots (tools/screenshots.mjs `garden`): the home village's garden (world positions of cells and the gate), its growth state and what the agents there are doing; `gardenSet` sets the growth of every cell (a debug hook). */
    garden: () => { const g = world?.villages[0]?.village.garden, gs = agents.villages[0]?.garden; return g ? { x: g.x, y: g.y, z: g.z, gate: g.gate, cells: g.cells.map((c) => ({ x: c.x, z: c.z, crop: c.crop })), growth: gs?.growth, tended: gs?.tended, goods: gs?.goods, shipped: gs?.shipped, goals: (agents.villages[0]?.agents ?? []).map((q) => `${q.goal}${q.carry ? '+' + q.carry : ''}`), people: (agents.villages[0]?.agents ?? []).map((q, i) => { const w = agentPose(q, agentPeople[0]![i]!, world!.villages[0]!.village, ghostClock(), 0); return { goal: q.goal, carry: q.carry, clip: w.clip.name, x: w.x, y: w.y, z: w.z } }) } : undefined },
    gardenSet: (growth: number[]) => { const gs = agents.villages[0]?.garden; if (gs) growth.forEach((x, i) => { gs.growth[i] = x }) },
    villages: () => ({ alive: [...villageSets.keys()], found: discovery.found }),
    map: () => ({ open: pause.map, paused: pause.paused, explored: exploredCount(explored), found: discovery.found, persistent }),
    props: () => ({ felled: felled.size, felledKeys: [...felled.keys()], tiles: propStream?.tiles.size ?? 0, sets: propSets.size, colliders: propStream?.hash.all.length ?? 0 }),
    fps: () => averageFPS,
    shipPos: () => ship.pos3D,
    camDist: () => { const c = render3D.camera.pos, p = ship.pos3D; return Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) },
    setControls: (v: boolean) => { showControls = v },
    /** For screenshots: the minimap's mode and north-up setting, and a wider explored area with every village found (so the routes and the traders show). */
    setMinimap: (mode: 'off' | 'near' | 'mid' | 'far', northUp = false) => setSettings({ ...settings, minimap: mode, minimapNorthUp: northUp }),
    exploreAll: (r: number) => { reveal(explored, sim.x, sim.z, r); fogVersion++; world?.villages.forEach((_, i) => { if (!discovery.found.includes(i)) discovery.found.push(i) }) },
    /** For screenshots and checks: the ship's lanterns mode (auto / on / off) and a settle so the fade has finished. */
    setLanterns: (m: 'auto' | 'on' | 'off') => { setSettings({ ...settings, shipLanterns: m }); for (let i = 0; i < 300; i++) updateShipLanternsNow(1 / 60) },
    /** For screenshots: look straight down on the ship. */
    /** For checks: the drawn chunk mesh's height at (x, z) against the exact `heightAt` there, and the prop tiles' palm foot heights near it. */
    groundCheck: (x: number, z: number) => ({ mesh: chunks.get(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`)?.getHeight(x, z), exact: heightAt(SEED, x, z) }),
    propsNear: (x: number, z: number, r: number) => [...(propStream?.tiles.values() ?? [])].flatMap((t) => t.props).filter((p) => Math.hypot(p.x - x, p.z - z) < r).map((p) => ({ model: p.model, x: p.x, y: p.y, z: p.z })),
    debugView: (on: boolean) => { forceDebugView = on },
    /** For screenshots: puts the ship at a spot (facing `heading`) and refills the skiff bubble round it (unless `refill` is false). */
    resetEverything: () => resetEverything(),
    teleport: (x: number, z: number, heading: number, refill = true) => { sim.x = x; sim.z = z; sim.heading = heading; sim.vx = sim.vz = 0; if (skiffsOn && refill) skiffs = fillSkiffs(SEED, skiffCtx()); cam.snap() },
    /** For screenshots: give the ship this speed (m/s) along its heading. */
    setSpeed: (v: number) => { const [fx, fz] = forward(sim.heading); sim.vx = fx * v; sim.vz = fz * v },
    /** For checks: where the ship is stopped relative to the circles. */
    topDown: () => { cam.pitch = 1.5; cam.distance = 22 },
    sim: () => ({ ...sim, t: simTime, in: lastIn }),
    /** The trade ships' (and the skiffs') placements and states right now (they are simulated, not clock-driven). */
    /** For screenshots: every vessel drawn now (traders, skiffs, a scene's line-up): id, hull, position and heading. */
    fleet: () => fleetItems.filter((i): i is FleetItem => !!i).map((i) => ({ id: i.id, hull: i.hull, x: i.p.x, y: i.p.y, z: i.p.z, heading: i.p.heading })),
    /** For screenshots: the camera orbits this point instead of the ship (no arguments: back to the ship). */
    focus: (x?: number, y?: number, z?: number) => { cam.target = x === undefined ? ship : vec3(x, y ?? 0, z ?? 0); cam.snap() },
    /** For checks: how many characters are drawn. */
    characters: () => characterView?.alive() ?? -1,
    /** For perf checks: drop the character view (and never build it again) to compare the frame rate without it. */
    charactersOff: () => { charactersBanned = true; characterView?.destroy(); characterView = undefined },
    traffic: () => ({ tick: traffic.tick, ships: npcPlacements, states: traffic.ships.map((t) => ({ id: t.id, route: t.route, leg: t.leg, along: t.along, behaviour: t.behaviour, speed: t.speed })), npcColliders: npcHash.all.length, skiffs: skiffs.skiffs.map((k) => ({ id: k.id, hull: k.hull, x: Math.round(k.x), z: Math.round(k.z), behaviour: k.behaviour })) }),
    /** Time of day (s into the day), the lights on, and a way to set the time (screenshots, checks). */
    time: () => ({ tod: wrapDay(dayTime), lights: lightsOn(), shipLights: shipLightsOn(), shipLanterns: settings.shipLanterns, lanterns: lanternPoints.length, t: simTime }),
    setTime: (tod: number) => { dayTime = tod; daylight = applyDaylight(dayTime, true) },
    /** Steps the scene's script without rendering (for screenshots at a given scene time). */
    advance: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { if (propStream && i % 10 === 0) updatePropSets(Infinity); updateTraffic(); updateGhost(); stepAgents(ghostClock()); stepShip(sim, SCENE ? SCENE.script(simTime) : { steer: 0, gearDelta: 0, brake: 0 }, windNow(), SEED, 1 / 60, colliders); paintTrails(trails, fxVessels(), 1 / 60); simTime += 1 / 60; fellBroken(); tickRegrow(1 / 60) } },
    /** For screenshots: the first n travellers are aboard at once (in memory; nothing saved). */
    setRescued: (n: number) => { applyRescue({ aboard: strandedList.slice(0, n).map((t) => t.id), home: [] }); boarding = undefined; landing = undefined },
    /** For screenshots and checks (Q280): sets who is aboard and who is home (site ids; in memory only), and reports the homecoming now: the hint, the landing in progress, each village's people count. */
    setRescue: (aboard: number[], home: number[]) => { applyRescue({ aboard, home }); boarding = undefined; landing = undefined },
    homecoming: () => ({ aboard: [...rescued], home: [...homeList], landing, hint: landHint, villages: (world?.villages ?? []).map((_, vi) => ({ vi, people: agentPeople[vi]?.length ?? 0, agents: agents.villages[vi]?.agents.length ?? 0, ...(villageProgress(SEED, vi, { home: homeList })) })), homes: strandedList.map((s) => s.home), piers: (world?.villages ?? []).map((w) => { const v = w.village, pier = ofKind(v, 'pierEnd')[0], st = pier ? standsOf(v, pier)[0] : undefined; return st ? { x: st.x, y: st.y, z: st.z } : undefined }) }),
    /** For screenshots and checks: the stranded camps, who is aboard, who is boarding, and what Interact would do now. */
    /** The rifts of this scene's seed (Q258), for the screenshots: the widest point of each. */
    rifts: () => getRifts(SEED).map((r) => { const i = r.hw.indexOf(Math.max(...r.hw)); return { x: r.x[i]!, z: r.z[i]!, hw: r.hw[i]!, index: r.index } }),
    /** The lighthouses (Q268) of this scene's seed, for the screenshots: position, tower base height, lamp position and where the beam points now. */
    lighthouses: () => lighthouseList.map((l) => ({ id: l.id, source: l.source, x: l.x, z: l.z, baseY: l.baseY, lamp: lampPos(l), angle: beamAngle(l, ghostClock()), lit: l.lit })),
    /** The outcrops (rock villages, Q286) of this scene's seed, for the screenshots: centre, size, top height, the foot of the staircase and the spots. */
    outcrops: () => getOutcrops(SEED).map((o) => ({ index: o.index, x: o.x, z: o.z, w: o.w, d: o.d, tiers: o.tiers, baseY: o.baseY, top: outcropGround(o, o.x, o.z), stairs: o.stairs, spots: o.spots })),
    /** For screenshots and checks (tools/screenshots.mjs `outcrop-life`): the rock villages' people now (pose, goal, node ids) and each outcrop's walk graph. */
    outcropLife: () => outcropFolk.map((ctx, oi) => { const sv = agents.outcrops?.[oi]; return { index: ctx.o.index, nodes: walkGraphOf(ctx.o).nodes, people: (sv?.agents ?? []).map((a, i) => { const q = inhabitantPose(a, ctx.people[i]!, ctx, ghostClock(), 0); return { key: q.key, model: q.model, goal: a.goal, from: a.from, to: a.to, clip: q.clip.name, x: q.x, y: q.y, z: q.z, rotY: q.rotY } }) } }),
    /** The forests (Q289) of this scene's seed, for the screenshots: centre, widest reach, vertex radii and the posts. */
    forests: () => getForests(SEED).map((f) => ({ index: f.index, x: f.x, z: f.z, rMax: f.rMax, R: f.R, posts: f.posts })),
    /** For screenshots and checks (tools/screenshots.mjs `forest-life`): the people on the forests' posts now (goal, clip, turn). */
    forestLife: () => forestFolk.map((ctx, fi) => { const sv = agents.forests?.[fi]; return { index: ctx.f.index, people: (sv?.agents ?? []).map((a, i) => { const q = folkPose(a, ctx.people[i]!, ctx, sim); return { key: q.key, model: q.model, kind: ctx.people[i]!.kind, goal: a.goal, clip: q.clip.name, x: q.x, y: q.y, z: q.z, rotY: q.rotY } }) } }),
    stranded: () => ({ sites: strandedList.map((t) => ({ id: t.id, x: t.x, y: t.y, z: t.z, face: t.face })), rescued: [...rescued], home: [...homeList], boarding, hint: boardHint }),
    /** For screenshots: put the camera `yaw` radians round from behind the ship, at `pitch` and `distance`, and keep it there. */
    view: (yaw: number, pitch: number, distance: number) => { TUNING.camera.swingDelay = 1e9; TUNING.camera.distanceMin = Math.min(TUNING.camera.distanceMin, distance); cam.yaw = sim.heading + yaw; cam.pitch = pitch; cam.distance = distance; lift = 0; occlusion.occl = 1; cam.snap() },
  }
}

// Rumble must never outlive the page being in view (PLAN §4 haptics).
const haptics = createHaptics({
  actuators: () => (navigator.getGamepads?.() ?? []).flatMap((p) => (p?.vibrationActuator ? [p.vibrationActuator as unknown as Actuator] : [])),
  now: () => performance.now(),
})
let stopLog = 0
/** Player settings (src/settings.ts): rumble on / off and strength, invert look, controls panel. Changed by the pause menu, Circle / X (rumble) and Triangle / R3 / C (panel). */
let settings: Settings = loadSettings()
const menu = newMenu()
/** The menu layout for the rows shown now (the report row comes and goes). */
const menuLay = (touch = touchWidgets()): ReturnType<typeof menuLayout> => menuLayout(mainCanvasSize.x, mainCanvasSize.y, touch, touchDom?.layout().scale ?? 1, menuItems(touch, reportAvail()).length)
let menuListPrev = menuItems(false) // the row list the selection index refers to
/** Rumble strength (percent) times the tuning master gain, while the window is in front. */
const hapticsScale = (): number => (document.hasFocus() && !document.hidden ? TUNING.haptics.master * settings.rumbleStrength / 100 : 0)
/** Makes `next` the current settings: applies them to the game and saves them when they changed. */
function setSettings(next: Settings): void {
  const prev = settings
  settings = next
  haptics.muted = !next.rumbleOn
  if (prev.rumbleOn && !next.rumbleOn) stopRumble()
  TUNING.camera.invertY = next.invertY
  showControls = next.showControls
  haptics.scale = hapticsScale()
  if (next.rumbleOn && next.rumbleStrength !== prev.rumbleStrength) rumblePulse(0.6, 0.6, 180) // lets the player feel the new strength (also while paused)
  if (!prev.tiltSteering && next.tiltSteering) void enableTilt()
  qualitySaved = savedQuality(prev.quality, next.quality, qualitySaved)
  if (next.quality !== prev.quality) applyQualityMode(next.quality) // (a URL ?quality= override stops here: the player has chosen)
  if (JSON.stringify(prev) !== JSON.stringify(next)) saveSettings({ ...next, quality: qualitySaved }) // (a URL ?quality= override is never written)
}
const applySettings = (): void => setSettings({ ...settings })
/** Tilt steering (src/input/tilt.ts): the neutral pose is wherever the phone is when it is switched on and each time the game resumes. */
const tilt = newTilt()
let tiltDom: ReturnType<typeof installTilt> | undefined
/** A finger lifted (a user gesture): where iOS may be asked for the motion permission, when tilt is saved as on or this tap hits the pause menu's Tilt row (the row's own toggle runs a frame later, outside the gesture). */
function tiltGesture(x: number, y: number): void {
  if (!tiltDom?.needsGesture() || !touchDom) return
  const onRow = pause.paused && !pause.map && touchWidgets() && (() => { const t = menuPick(menuLay(), mainCanvasSize.x, x, y); return t.kind === 'row' && menuItems(true, reportAvail())[t.row] === 'tilt' })()
  if (settings.tiltSteering || onRow) void enableTilt()
}
async function enableTilt(): Promise<void> {
  const st = (await tiltDom?.enable()) ?? 'unsupported'
  if (st !== 'ok') { toast = st === 'denied' ? 'Tilt: permission denied' : 'Tilt: no sensor in this browser'; toastT = 3; return }
  setTimeout(() => { if (settings.tiltSteering && !tiltDom?.got()) { toast = 'Tilt: the phone sends no motion data'; toastT = 3 } }, 1500)
}
/**
 * Pause menu: Reset everything (was Reset map). Forgets every save of the current seed (free sailing only; a test scene never saved): the map and discoveries, the felled palms,
 * the trade ships' positions, the rescued travellers, the ship's place and the day clock. Then the world is set up again exactly as at a first visit (the ship at the home dock, the start time, every
 * palm standing, fresh ships) through the same path as a scene switch.
 */
function resetEverything(): void {
  if (SCENE) { // a test scene never saved anything: restart the scene (not free sailing, which would load every save again)
    loadScene(SCENE)
    toast = 'Scene restarted'
    toastT = 2.5
    return
  }
  const seed = world?.seed
  const cleared = !persistent || seed === undefined ? true : [clearProgress(seed), clearFelled(seed), clearRun(seed), clearTraffic(seed), clearRescue(seed), clearTrails(seed), clearAgents(seed)].every(Boolean) // all seven run, whatever one returns
  persistent = false // setVillage's own save of the world being left must not write the old state back
  felledDirty = false
  progressDirty = false
  trailsDirty = false
  trailsSeed = undefined // the held trails belong to the world just wiped: the rebuild below loads (nothing)
  loadScene(undefined)
  toast = cleared ? 'Everything reset' : 'Reset for now, but a saved copy could not be removed'
  toastT = 2.5
}
const stopRumble = (): void => { stopLog++; haptics.stopAll(); try { if (touchShown(devices)) navigator.vibrate?.(0) } catch { /* no vibration */ } }
/** A haptic pulse for the pad (haptics) and, while the touch widgets are the active device, the phone's vibration (Firefox Android has navigator.vibrate): min(ms, 80 x strong x strength), nothing when muted. */
function rumblePulse(strong: number, weak: number, ms: number): void {
  haptics.pulse(strong, weak, ms)
  if (!touchShown(devices) || !('vibrate' in navigator) || !document.hasFocus()) return
  const v = vibrationMs(strong, ms, haptics.muted, settings.rumbleStrength / 100)
  if (v > 0) try { navigator.vibrate(v) } catch { /* ignore */ }
}
window.addEventListener('blur', stopRumble)
window.addEventListener('gamepadconnected', stopRumble)
document.addEventListener('visibilitychange', () => { perfSkip = true; if (document.hidden) savePerfNow(); if (perf) noteDiscontinuity(perf, performance.now() / 1000); if (document.hidden) { stopRumble(); pause.paused = true; saveMap() } }) // a hidden tab pauses the game (and saves the map)
window.addEventListener('pagehide', () => saveMap())

/** Touch controls (Q251 stage 1, src/input/touch.ts): the widgets show only while the last input was a touch; pad or keys hide them, a touch brings them back. */
const touch = newTouch()
let touchDom: TouchDom | undefined
const devices = newDevices(navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys', FORCE_TOUCH)
const padWatch = newPadWatch()
let touchOut: TouchOut = consumeTouch(touch)
window.addEventListener('keydown', (e) => { if (isGameKey(e.code)) useDevice(devices, 'keys', touch) }) // not volume / media / modifier keys
const touchWidgets = (): boolean => touchShown(devices)

// --- Performance monitor and quality levers (Q294; src/sim/perf.ts decides, src/sim/quality.ts holds the ladder, src/render/perfProbe.ts measures) ---
/** ?quality=high|medium|low|auto forces a quality mode for testing (a debug override of the Quality setting): it holds from the start and is never saved; the player choosing a mode in the pause menu replaces it. */
const QUALITY_PARAM = PARAMS.get('quality')
const urlQuality: QualityMode | undefined = QUALITY_PARAM === 'high' || QUALITY_PARAM === 'medium' || QUALITY_PARAM === 'low' || QUALITY_PARAM === 'auto' ? QUALITY_PARAM : undefined
let qualitySaved: QualityMode = settings.quality // what is written to localStorage while a URL override is active
if (urlQuality) settings = { ...settings, quality: urlQuality }
const qualityMode: QualityMode = settings.quality
/** The canvas pixel ratio the game draws at with no cap. The engine's own default is 1 (NOT the device ratio), so that is today's look and the ladder's pixel-ratio steps change nothing until this is the device ratio: ?dpr=device tries that (what the steps are for). */
const DPR_BASE = PARAMS.get('dpr') === 'device' ? window.devicePixelRatio || 1 : 1
let pixelRatioApplied = 1 // what the engine is set to now (its default)
let forestKeepApplied = 1
const perfSaved = loadPerfSave() // (the level a fixed mode leaves in the save is what auto resumes from)
const perfBudget = (): number => (touchWidgets() ? TUNING.perf.budgetTouch : TUNING.perf.budgetDesktop)
perf = newPerf({ budgetMs: perfBudget(), mode: qualityMode, level: qualityMode === 'auto' ? perfSaved?.level ?? 0 : PRESET_LEVEL[qualityMode], failed: perfSaved?.failed ?? {}, history: perfSaved?.history })
let perfAutoLevel = perfSaved?.level ?? 0 // the level auto resumes at after a fixed mode
Object.assign(CAPS, capsFor(perf.level))
let qualityReduced = levelReduces(perf.level, DPR_BASE) // some effective cap is really lower than at level 0 (a pixel-ratio step does nothing while the base ratio is 1): the HUD label and the toasts care
if (CAPS.forestInteriorKeep !== forestKeepApplied) { forestKeepApplied = CAPS.forestInteriorKeep; setForestInteriorKeep(forestKeepApplied) } // (before the first tile is laid out)
/** The caps that live in the 3D renderer and the canvas: shadows (on, map size, range) and the pixel ratio (only touched when it changes). Level 0 = TUNING's own values. */
function applyRenderCaps(): void {
  render3D.shadows = CAPS.shadows
  render3D.shadowMapSize = Math.min(TUNING.render.shadowMapSize, CAPS.shadowMapSize)
  render3D.shadowRange = Math.min(TUNING.render.shadowRange, CAPS.shadowRange)
  const r = pixelRatioFor(DPR_BASE, CAPS.dprMax)
  if (r !== pixelRatioApplied) { pixelRatioApplied = r; setCanvasPixelRatio(r) }
}
/** Copies the current level's caps into CAPS and applies the ones that need an action (forest thinning, shadows, pixel ratio). */
function applyQualityCaps(): boolean {
  if (!perf) return false
  const next = capsFor(perf.level)
  const changed = capsDiffer(CAPS, next, DPR_BASE) // false for a step that changes nothing the player gets (the pixel ratio step while the base ratio is 1)
  Object.assign(CAPS, next)
  qualityReduced = levelReduces(perf.level, DPR_BASE)
  if (CAPS.forestInteriorKeep !== forestKeepApplied) { forestKeepApplied = CAPS.forestInteriorKeep; setForestInteriorKeep(forestKeepApplied) }
  applyRenderCaps()
  return changed
}
/** Writes the monitor's memory (the level AUTO is at, never a fixed mode's preset; the barred levels; the history). Also on a timer and when the page is hidden, so a reload keeps the backoff. */
const savePerfNow = (): void => { if (perf) { const sn = snapshot(perf); savePerfSave({ level: perf.mode === 'auto' ? sn.level : perfAutoLevel, failed: sn.failed, history: sn.history }) } }
window.addEventListener('pagehide', savePerfNow)
/** A report is ready (once per session, from the monitor): the pause menu offers 'Send performance report'; a toast says so once. debug mode or ?perfreport offers it at any time (testing). */
let reportReady = false
let debugSeen = false // debug mode (L1 / `) was held at some point this session: the report row stays available then (a latch, so the menu rows do not change while L1 is held)
const reportAvail = (): boolean => reportReady || debugSeen || PARAMS.has('perfreport')
/** The monitor moved the level: copy the caps, apply the ones that need an action, tell the player, remember it. */
function onPerfEvent(ev: PerfEvent): void {
  if (!perf) return
  if (ev.kind === 'reportReady') { reportReady = true; toast = 'Performance report ready: see the pause menu'; toastT = 4; return }
  if (applyQualityCaps()) { toast = qualityToast(ev); toastT = 3 } // (a step that changes nothing visible says nothing)
  if (perf.mode === 'auto') { perfAutoLevel = perf.level; savePerfNow() }
}
/** The Quality setting changed (the pause menu row): fixed modes jump to their level and never move; auto resumes at the level it had and the monitor moves it again. */
function applyQualityMode(mode: QualityMode): void {
  if (!perf) return
  const sw = modeSwitch(perf, perfAutoLevel, mode)
  perfAutoLevel = sw.autoLevel
  setMode(perf, mode, sw.level, performance.now() / 1000)
  applyQualityCaps()
  if (mode === 'auto') savePerfNow()
  toast = `Quality: ${qualityLabel(mode, perf.level).toLowerCase()}`
  toastT = 2.5
}
/** One reused sample and context (no per-frame allocation): filled by perfFrame at the end of every drawn frame. */
const perfCtx: FrameCtx = { key: '', chunks: 0, propTiles: 0, chars: 0, lights: 0, torches: 0, particles: 0, ships: 0, draws: 0 }
const perfSample: FrameSample = { t: 0, dt: 0, cpu: 0, phases: probe.phases, ctx: perfCtx, measured: false }
let perfFrames = 0
let perfSkip = true // the first frame after a start or a tab switch is not fed (its dt spans the gap)
let perfDebug = '' // the debug overlay's quality line, rebuilt twice a second while the debug text is on
/** The place key for the per-place percentiles: the scene, or biome / day or night (/ village near one). Rebuilt twice a second. */
const perfKey = (): string => SCENE ? SCENE.name : `${dominantBiome(SEED, sim.x, sim.z)}/${daylight.night > 0.5 ? 'night' : 'day'}${aliveVillages.size ? '/village' : ''}`
function perfFrame(): void {
  if (!perf) return
  perfFrames++
  if (perfFrames % 1800 === 0) savePerfNow() // about every 30 s: the barred levels survive a reload
  if ((perfFrames & 31) === 1) { perfCtx.key = perfKey(); perfCtx.lights = lightsOn() + shipLightsOn() + lighthouseLightOn(); perf.budget = perfBudget() }
  if (perfSkip) { perfSkip = false; return }
  const f = perfSample
  f.t = probe.t; f.dt = probe.dt; f.cpu = probe.cpu
  f.gpu = Number.isNaN(probe.gpu) ? undefined : probe.gpu
  f.measured = probe.dt > 0 && !pause.paused && !pause.map && !document.hidden
  perfCtx.chunks = chunks.size; perfCtx.propTiles = propStream?.tiles.size ?? 0; perfCtx.chars = characterView?.alive() ?? 0
  perfCtx.torches = torchesOn(); perfCtx.particles = shipFx?.particleCount() ?? 0; perfCtx.ships = fleetItems.length; perfCtx.draws = probe.draws
  const ev = feed(perf, f)
  if (ev) onPerfEvent(ev)
  if ((perfFrames & 31) === 2 && (showDebug || showControlsDebug)) {
    const w = windowStats(perf), c = likelyCause(perf)
    perfDebug = `quality ${perf.level}/${LADDER.length} (${perf.mode}${perf.frozen ? ', frozen' : ''})   p95 ${w.p95.toFixed(1)} ms of ${perf.budget.toFixed(1)}   cpu p95 ${w.cpuP95.toFixed(1)}   gpu ${hasGpuTimer() ? probe.gpu.toFixed(1) : 'n/a'}   draws ${probe.draws}   cause ${c ? `${c.text} [${c.confidence}]` : '-'}`
  }
}

/** What the pad and keys are doing, as the logical controls of src/input/controlMode.ts (the physical-to-logical table lives here, the rules there). */
const held = new Set<Ctl>(), pressed = new Set<Ctl>()
/** The performance report panel (src/ui/perfPanel.ts), built on first use. */
let perfPanel: PerfPanel | undefined
const currentPadFamily = (): ReturnType<typeof padFamilyOf> | null => (FORCE_PAD || gamepadConnected() ? padFamilyOf(FORCE_PAD || (navigator.getGamepads()[gamepadPrimary]?.id ?? '')) : null)
/** Pause menu row 'Send performance report': shows the whole report text in the panel; the player decides what happens to it (nothing is sent by the game). */
function openReport(): void {
  if (!perf) return
  perfPanel ??= createPerfPanel()
  perfPanel.open(formatReport(snapshot(perf), deviceInfo(touchWidgets())), currentPadFamily(), touchWidgets())
}
function readControls(): Frame {
  held.clear()
  pressed.clear()
  const gp = navigator.getGamepads()[gamepadPrimary]
  const pad = gamepadConnected()
  for (const [name, src] of Object.entries(PHYSICAL.held) as [Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }][])
    if ((src.pad !== undefined && gamepadIsDown(PAD_BUTTON[src.pad])) || src.keys.some((k) => keyIsDown(k))) held.add(name)
  for (const [name, src] of Object.entries(PHYSICAL.pressed) as [Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }][])
    if ((src.pad !== undefined && gamepadWasPressed(PAD_BUTTON[src.pad])) || src.keys.some((k) => keyWasPressed(k))) pressed.add(name)
  if (padActive(padWatch, pad && gp ? gp.id : null, gp?.axes ?? [], gp?.buttons.map((b) => b.pressed) ?? [])) useDevice(devices, 'pad', touch)
  touch.minimapOn = settings.minimap !== 'off'
  touch.interactOn = boardHint === 'ok' || (!boardHint && landHint?.state === 'ok') // a boarding hint (even 'Slow down') takes precedence over the homecoming one, as in updateStranded and drawBoardHint
  setTouchMode(touch, pause.map ? 'map' : pause.paused ? 'menu' : 'play')
  touchOut = consumeTouch(touch) // taps and drags since the last tick (zero while the pad or keys are in use: their fingers were released)
  for (const c of touchOut.pressed) pressed.add(c)
  const kd = keyDirection() // arrows / WASD, y up-positive
  const trig = (i: number): number => triggerValue(gp?.buttons[i]?.value ?? 0) // analog triggers, with a dead zone
  const m = mergeControls({ throttle: Math.max(pad ? trig(PAD_BUTTON.r2) : 0, kd.y > 0 ? 1 : 0), brake: Math.max(pad ? trig(PAD_BUTTON.l2) : 0, kd.y < 0 || keyIsDown('Space') ? 1 : 0), steerX: 0 }, touchOut) // R2 / Up, W + the touch lever; L2 / Down, S, Space + the lever below its notch
  return { mapOpen: pause.map, report: perfPanel?.isOpen() ?? false, paused: pause.paused, held, pressed, throttle: m.throttle, brake: m.brake }
}
let forceDebugView = false // screenshots: the __spike hook turns the collision view on without a held key
let showControlsDebug = false // the controls panel shows the debug rows while debug mode is held

/** The ship's three lanterns (posts, lights, glow) follows the ship; `dt` 0 while paused (no fade: the brightness jumps to its target, so a menu change or time scrub shows at once). */
function updateShipLanternsNow(dt: number): void {
  updateShipLanterns({ x: sim.x, z: sim.z, heading: sim.heading, pitch: sim.pitch, roll: sim.roll, y: ship.pos3D.y }, settings.shipLanterns, daylight.night, dt)
}

/** One tick, timed for the performance monitor (the update time counts toward the frame's CPU time). */
function gameUpdate(): void { updateBegin(); gameUpdateBody(); updateEnd() }
function gameUpdateBody(): void {
  // LittleJS calls gameUpdate at a fixed 60 Hz, so one update = one sim tick.
  const act = decide(readControls())
  showControlsDebug = act.mode === 'debug' || forceDebugView
  if (act.mode === 'debug') debugSeen = true
  if (act.cycleBurn) { TUNING.perf.burnMs = nextBurn(TUNING.perf.burnMs); toast = TUNING.perf.burnMs > 0 ? `Perf test burn: ${TUNING.perf.burnMs} ms a frame` : 'Perf test burn: off'; toastT = 2 } // D-pad up / U in debug mode (Q294)
  if (perfPanel?.isOpen()) { // the report panel (Cross = email link, Square = copy, Circle = close; its keys and buttons act on it directly)
    if (act.report.email) perfPanel.email(true)
    if (act.report.copy) perfPanel.copy(true)
    if (act.report.close || perfPanel.takeClose()) perfPanel.hide()
  }
  // Debug (L1 / ` held): time scrub (Square / Circle, `,` `.`), scene stepping (D-pad left / right, `[` `]`), info (Share / I).
  if (act.scrub !== 0) { dayTime += act.scrub * TUNING.day.scrubSpeed / 60; advanceTrails(trails, Math.max(0, act.scrub) * TUNING.day.scrubSpeed / 60); if (!SCENE) dayTime = Math.max(0, dayTime) }
  if (act.stepScene !== 0) stepScene(act.stepScene)
  daylight = applyDaylight(dayTime, false)
  updatePostFx(aoActive(settings.ambientOcclusion, touchShown(devices)) && CAPS.ao)
  lapSkip() // (the input and menu work above belongs to no phase)
  fireGlows.length = 0
  for (const s of strandedList) if (!rescuedSet.has(s.id) && Math.hypot(s.x - sim.x, s.z - sim.z) < 600) { const f = s.camp[0]!; fireGlows.push({ x: f.x, y: s.y + 0.3, z: f.z }) } // an unrescued camp's fire is a night signal; a rescued one stays cold
  updateLanterns(fireGlows.length ? [...lanternPoints, ...fireGlows] : lanternPoints, lanternVillages, sim.x, sim.z, daylight.night)
  setNightLevel(lanternLevel(daylight.night)) // the fleet's lit windows
  vesselLights?.update(lightVessels(), sim.x, sim.z, daylight.night)
  updateLighthouses(lighthouseList, sim.x, sim.z, daylight.night, ghostClock(), lighthouseGround) // the beam turns with the day clock (a machine)
  lap('lights')
  toastT = Math.max(0, toastT - 1 / 60)
  if (act.toggleFreeze) { toast = freezeToast(toggleFreeze(freeze)); toastT = 2 } // Cross / B in debug mode
  if (act.toggleInfo) showDebug = !showDebug // Share + L1; temporary, see decisions.md
  if (act.toggleControls) setSettings({ ...settings, showControls: !showControls }) // Triangle / R3 / C
  // Pause: Options / P (not Esc: the LittleJS debug overlay owns it in dev builds). Nothing moves, no rumble; the controls panel is shown while paused.
  if (touchWidgets() && !portraitToasted && mainCanvasSize.y > mainCanvasSize.x) { portraitToasted = true; toast = 'Turn the phone sideways'; toastT = 4 } // once
  if (!pause.paused) Object.assign(menu, newMenu()) // the menu starts at Resume, nothing pending
  { const items = menuItems(touchWidgets(), reportAvail()); if (items !== menuListPrev) { menu.sel = keepSelection(menu.sel, menuListPrev, items); menuListPrev = items } } // a device switch while paused changes the row list: keep the selected ITEM, not its index (Q255c)
  if (act.mode === 'menu') {
    // The pause menu (src/sim/pauseMenu.ts): D-pad / arrows move and change, Cross / Enter activates, Circle / Options / P resume (or cancel a pending Reset map).
    const tap = touchOut.menuTap && touchDom ? menuPick(menuLay(true), mainCanvasSize.x, touchOut.menuTap.x, touchOut.menuTap.y) : undefined
    const r = stepMenu(menu, tap && tap.kind !== 'none' ? { ...act.menu, pick: tap.kind === 'row' ? tap.row : -1, pickSide: tap.kind === 'row' ? tap.side : 1 } : act.menu, settings, menuItems(touchWidgets(), reportAvail()))
    if (r.report) openReport()
    if (r.fullscreen) toggleFullscreen()
    if (JSON.stringify(r.settings) !== JSON.stringify(settings)) setSettings(r.settings) // only on a change: it also writes TUNING.camera.invertY (the T panel's live edit survives otherwise)
    if (r.scene !== 0) stepScene(r.scene)
    if (r.resetMap) resetEverything()
    if (r.resume) { togglePause(pause); tiltCalibrate(tilt) }
  } else if (act.togglePause) {
    togglePause(pause) // with the map open this closes the map and resumes
    if (pause.paused) stopRumble()
  }
  // World map: touchpad press (Standard Gamepad button 17; Pavel confirmed it reaches Chrome on Mac) or M. The map has its own controls (Circle / Backspace / M / touchpad close it); see controlMode.ts.
  if (act.openMap) {
    openMap()
    if (pause.paused) stopRumble()
  } else if (act.closeMap) { closeMap(); tiltCalibrate(tilt) }
  if (pause.map) updateMapView()
  // Circle / X: rumble off (stops everything now and keeps the sailing rumble off), pressed again: back on. Not on the map screen (Circle closes the map) nor the pause screen (Circle resumes); X toggles it while paused.
  if (act.toggleRumble) {
    setSettings({ ...settings, rumbleOn: haptics.muted }) // muted now = switch on
    toast = haptics.muted ? 'Rumble off' : 'Rumble on'
    toastT = 2
  }
  if (act.cycleLanterns) { // D-pad left / N (play mode only): auto -> on -> off
    setSettings({ ...settings, shipLanterns: nextLanternMode(settings.shipLanterns) })
    toast = `Lanterns: ${settings.shipLanterns}`
    toastT = 2
  }
  if (act.cycleMinimap) { // D-pad right / V: near -> mid -> far -> off; a tap on the minimap (touch): near -> mid -> far (never off)
    const tapped = touchOut.pressed.includes('minimap')
    setSettings({ ...settings, minimap: tapped ? nextTapMode(settings.minimap) : nextMinimapMode(settings.minimap) })
    toast = `Minimap: ${settings.minimap}`
    toastT = 2
  }
  if (pause.paused) { updateShipLanternsNow(0); updateGardens(); updateCharacters(0); haptics.update(); return } // (the characters keep animating while paused: the sword must keep following its hand) // the watchdog keeps running (a menu test pulse may be playing)
  const wdt = worldDt(freeze, 1 / 60) // 0 while the time is frozen
  feelT += 1 / 60
  if (!SCENE) dayTime += wdt // the day runs in free sailing
  const padStick = gamepadConnected() ? gamepadStick(0) : keyDirection()
  const stick = { x: mergeControls({ throttle: 0, brake: 0, steerX: padStick.x }, { throttle: 0, brake: 0, steer: touchOut.steer + (settings.tiltSteering && touchWidgets() ? tiltSteer(tilt, TUNING.touch.tiltDead, TUNING.touch.tiltMax, TUNING.touch.tiltSign) : 0) }).steerX, y: padStick.y } // + the touch stick
  const brake = act.brake
  lastIn = { sx: stick.x, brake, thr: act.throttle, pad: gamepadConnected() }
  // &auto: the scene's script drives until its time is up, then the player has the ship.
  const scripted = AUTO && SCENE !== undefined && simTime < SCENE.seconds
  const input = scripted ? SCENE!.script(simTime) : { steer: stick.x, gearDelta: 0, brake, boost: act.boost, throttle: act.throttle } // the gears are removed for now: R2 is the throttle (decisions.md)
  lapSkip() // (the toast, menu, settings and map handling above belongs to no phase)
  updateTraffic(wdt)
  lap('traffic')
  stepAgents(ghostClock()) // (the same clock the ghost and the characters read; frozen time repeats it, so nobody moves)
  lap('agents')
  updateGhost(wdt)
  lap('traffic')
  stepShip(sim, input, windNow(), SEED, 1 / 60, colliders)
  simTime += wdt
  fellBroken()
  tickRegrow(wdt) // 0 while frozen: the palms wait too
  lap('ship')
  // A hit: rumble in proportion to how hard (scrapes along a wall are quiet), at most one every quarter second.
  const hit = hitPulse(sim.impact, feelT, hitState, haptics.muted)
  if (hit) rumblePulse(hit.strong, hit.weak, hit.ms)
  // The Kenney model faces +Z (hence the +PI yaw), so a positive X rotation tips the bow DOWN: negate the sim's nose-up pitch.
  ship.rotation3D = vec3(-sim.pitch, sim.heading + Math.PI, sim.roll)
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - TUNING.ship.sink, sim.z)
  updateShipLanternsNow(1 / 60)
  updateStranded(act.interact)
  updateGardens()
  updateCharacters(1 / 60)
  lap('chars')
  const fv = fxVessels()
  shipFx?.update(fv, 1 / 60, windNow())
  lap('fx')
  if (paintTrails(trails, fv, wdt)) trailsDirty = true
  trailView?.update()
  lap('trails')
  {
    // Sails and flags follow the wind as seen from the ship.
    const w = windNow(), [fx, fz] = forward(sim.heading)
    rig.update(w.dx * fx + w.dz * fz, w.dx * -fz + w.dz * fx, 1 / 60, simTime)
  }
  if (act.resetCamera) { cam.yaw = sim.heading; lift = 0; occlusion.occl = 1; cam.snap() } // R1 / R: back behind the ship
  const look = gamepadStick(1)
  const k = TUNING.camera.stickSpeed / 60
  // turn() restarts the auto-swing timer, so only call it while the stick is actually pushed.
  if (Math.hypot(look.x, look.y) > TUNING.camera.lookDeadzone) cam.turn(-look.x * k, (TUNING.camera.invertY ? 1 : -1) * look.y * k)
  // A finger dragged over a free area acts like the right stick (the same directions, so invert look applies); CSS px x radians per px.
  if (touchOut.lookDx !== 0 || touchOut.lookDy !== 0) cam.turn(-touchOut.lookDx * TUNING.touch.look, (TUNING.camera.invertY ? 1 : -1) * -touchOut.lookDy * TUNING.touch.look)
  // Left-button mouse drag orbits like the stick (turn() restarts the swing-back timer, so it swings back after the usual delay once released). Not in touch mode (?touch: the mouse is a finger).
  if (!touchWidgets() && mouseIsDown(0) && (mouseDeltaScreen.x !== 0 || mouseDeltaScreen.y !== 0)) { const t = mouseLookTurn(mouseDeltaScreen.x, mouseDeltaScreen.y, TUNING.camera.mouseLook, TUNING.camera.invertY); cam.turn(t.yaw, t.pitch) }
  fovNow = fovNow === undefined ? fovForSpeed(speedOf(sim)) : smoothFov(fovNow, fovForSpeed(speedOf(sim)), 1 / 60) // low-passed: a sudden speed change (a felled palm) must not jerk the view
  render3D.camera.fov = fovNow * Math.PI / 180
  // Zoom: D-pad down / '-' / wheel down = out, D-pad up / '=' / wheel up = in (multiplicative, so it feels even).
  const zoomOut = (gamepadIsDown(PAD_BUTTON.dpadDown) || keyIsDown('Minus') ? 1 : 0) - (gamepadIsDown(PAD_BUTTON.dpadUp) || keyIsDown('Equal') ? 1 : 0)
  const factor = Math.exp(zoomOut * TUNING.camera.zoomSpeed / 60 + mouseWheel * TUNING.camera.wheelZoom) / touchOut.zoom // fingers apart = closer
  cam.distance = Math.min(TUNING.camera.distanceMax, Math.max(TUNING.camera.distanceMin, cam.distance * factor))
  // Continuous feel: sand hiss, sliding, braking. Pulses (gear shifts, hits) take priority inside haptics.
  haptics.scale = hapticsScale() // no rumble while the window is not in front
  const feel = shipFeel(sim, input.brake, SEED, input.boost ?? 0)
  for (const [name, lv] of Object.entries(feel)) haptics.setContinuous(name, lv.strong, lv.weak)
  haptics.update()
  updateTweakables()
  render3D.shadowSoftness = TUNING.render.shadowSoftness // live from the T panel
  render3D.shadowRange = Math.min(TUNING.render.shadowRange, CAPS.shadowRange)
  render3D.shadowBias = shadowBiasFor(TUNING.render.shadowBias, TUNING.render.shadowBiasLowSun, daylight.lightDir) // the engine's bias is constant: a bit more with a low sun (long, grazing shadows speckle), the T-panel value at noon
  cam.swingDelay = TUNING.camera.swingDelay // live-tunable
  cam.pitchRange = vec2(TUNING.camera.pitchMin, TUNING.camera.pitchMax)
  cam.swingSmoothing = TUNING.camera.swingSmoothing
  lapSkip() // (camera, haptics and panel work above belongs to no phase)
  updateChunks()
  lap('chunks')
  updateVillageSets()
  updatePropSets()
  lap('props')
  if (reveal(explored, sim.x, sim.z) > 0) { progressDirty = true; fogVersion++ }
  if (world) {
    const fresh = discover(discovery, world.villages.map((v) => v.village), sim.x, sim.z)
    if (fresh.length) { toast = `Arrived at ${world.villages[fresh[0]!]!.name}`; toastT = 3.5; progressDirty = true }
  }
  saveT += 1 / 60
  trailSaveT += 1 / 60
  if (saveT >= TUNING.map.saveInterval) { saveT = 0; saveMap(false) }
}

/** Map open: right stick / arrows pan, D-pad up/down or -/= zoom (the sim is paused, so nothing else uses these). */
function updateMapView(): void {
  const W = mainCanvasSize.x, H = mainCanvasSize.y
  const pad = gamepadConnected()
  const st = pad ? gamepadStick(1) : { x: 0, y: 0 }
  const kd = keyDirection() // arrows; y is up-positive
  const sx = Math.abs(st.x) > TUNING.camera.lookDeadzone ? st.x : 0, sy = Math.abs(st.y) > TUNING.camera.lookDeadzone ? st.y : 0
  const px = TUNING.map.panSpeed / 60
  panView(mapView, W, H, (sx + kd.x) * px + touchOut.mapPanDx, -(sy + kd.y) * px + touchOut.mapPanDy)
  if (touchOut.mapZoom !== 1) { // pinch: zoom about the midpoint of the fingers (the world point under it stays put)
    const [wx, wz] = mapToWorld(mapView, W, H, touchOut.mapZoomX, touchOut.mapZoomY)
    zoomView(mapView, W, H, touchOut.mapZoom)
    const [wx2, wz2] = mapToWorld(mapView, W, H, touchOut.mapZoomX, touchOut.mapZoomY)
    mapView.cx += wx - wx2; mapView.cz += wz - wz2
    clampView(mapView, W, H)
  }
  const out = (gamepadIsDown(PAD_BUTTON.dpadDown) || keyIsDown('Minus') ? 1 : 0) - (gamepadIsDown(PAD_BUTTON.dpadUp) || keyIsDown('Equal') ? 1 : 0)
  if (out !== 0 || mouseWheel !== 0) zoomView(mapView, W, H, Math.exp(-out * TUNING.map.zoomSpeed / 60 - mouseWheel * TUNING.camera.wheelZoom))
}

let showDebug = false

/** Which d-pad arm is held (up wins over down, left over right), or null. Up/down zoom; left/right change scene (debug mode only). */
function dpadDirection(): 'up' | 'down' | 'left' | 'right' | null {
  return gamepadIsDown(12) ? 'up' : gamepadIsDown(13) ? 'down' : gamepadIsDown(14) ? 'left' : gamepadIsDown(15) ? 'right' : null
}

/** Is this pad control being used right now (for the controls panel)? */
const FACE: Partial<Record<PadSlot, number>> = { south: 0, east: 1, west: 2, north: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9 }
function padPressed(slot: PadSlot): boolean {
  const b = FACE[slot]
  if (b !== undefined) return gamepadIsDown(b) || (navigator.getGamepads()[gamepadPrimary]?.buttons[b]?.value ?? 0) > 0.3
  if (slot === 'dpad') return [12, 13, 14, 15].some((i) => gamepadIsDown(i))
  const st = gamepadStick(slot === 'lstick' ? 0 : 1)
  return Math.hypot(st.x, st.y) > TUNING.camera.lookDeadzone
}
let showControls = settings.showControls // always on at the bottom unless hidden (C / R3 / Triangle, or the pause menu); saved in the settings

const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0)

/** Wind compass (bottom-left): bow is up, the blue arrow is the way the wind blows relative to the ship, length = strength. */
function drawWindCompass(cx: number, cy: number): void {
  const w = windNow()
  const [fx, fz] = forward(sim.heading)
  const ahead = w.dx * fx + w.dz * fz // + = blowing toward the bow
  const side = w.dx * -fz + w.dz * fx // + = blowing toward the right side
  const R = 64
  drawCircle(vec2(cx, cy), R * 2, new Color(0, 0, 0, 0.35), 3, new Color(1, 1, 1, 0.6), false, true)
  // drawPoly's local y is flipped relative to the screen-space position (y down), so `P` mirrors y.
  const P = (x: number, y: number) => vec2(x, -y)
  // Ship (bow up).
  drawPoly([P(0, -14), P(8, 12), P(-8, 12)], new Color(1, 1, 1, 0.9), 0, BLACK, vec2(cx, cy), 0, false, true)
  // Wind arrow: shaft from the tail (upwind) to the head (downwind), centred on the ship, with a pointed head.
  const len = 18 + w.speed * 2.6
  const d = vec2(side, -ahead).normalize() // unit direction on screen (y down)
  const n = vec2(-d.y, d.x)
  const tail = d.scale(-len * 0.5), head = d.scale(len * 0.5)
  const blue = new Color(0.35, 0.65, 1)
  drawLine(vec2(cx + tail.x, cy + tail.y), vec2(cx + head.x - d.x * 4, cy + head.y - d.y * 4), 7, blue, vec2(), 0, false, true)
  const tip = d.scale(14), b1 = d.scale(-8).add(n.scale(11)), b2 = d.scale(-8).add(n.scale(-11))
  drawPoly([P(tip.x, tip.y), P(b1.x, b1.y), P(b2.x, b2.y)], blue, 0, BLACK, vec2(cx + head.x, cy + head.y), 0, false, true)
  drawTextScreen(`${w.speed.toFixed(0)} m/s`, vec2(cx, cy + R + 22), 20, WHITE, 3, BLACK, 'center')
  drawTextScreen('wind', vec2(cx, cy - R - 14), 18, new Color(1, 1, 1, 0.8), 3, BLACK, 'center')
}

/** Time of day (top-right, under the hint line): white by day, gold at dawn and dusk, blue at night; the phase and, in free sailing, the day number. */
function drawClock(W: number, H: number): void {
  const c = clockColor(dayTime), tod = wrapDay(dayTime)
  const tl = touchWidgets() && touchDom ? touchDom.layout() : undefined
  const y = showDebug ? H - 150 : tl ? touchHud(tl).clock.y + 22 * tl.scale : 62 // touch: top middle, clear of the buttons and the lever
  // with the debug text on, the clock moves to the bottom right (above the speed) so it never sits on the text
  const x = tl && !showDebug ? W / 2 : W - 16, align = tl && !showDebug ? 'center' : 'right'
  drawTextScreen(formatClock(dayTime), vec2(x, y), 36, new Color(c[0], c[1], c[2]), 3, BLACK, align)
  drawTextScreen(`${SCENE ? '' : `day ${dayOf(dayTime)} (${dateLabel(dayOf(dayTime) - 1)})  `}${phaseOf(tod)}`, vec2(x, y + 30), 18, new Color(c[0], c[1], c[2], 0.85), 3, BLACK, align)
  const ql = perf ? qualityHud(perf.mode, perf.level, qualityReduced) : null // Q294: only while the monitor has really lowered something in auto mode
  if (ql) drawTextScreen(ql, vec2(x, y + (freeze.frozen ? 80 : 54)), 16, new Color(1, 1, 1, 0.55), 3, BLACK, align)
  if (freeze.frozen) drawTextScreen('TIME FROZEN', vec2(x, y + 56), 22, new Color(0.45, 0.85, 1), 3, BLACK, align) // debug time freeze (Cross / B + L1): stays up until toggled
}

/** Speed and throttle (bottom-right). The gears are removed for now: R2 is the throttle. */
function drawSpeed(x: number, y: number): void {
  drawTextScreen(`${(speedOf(sim) * 3.6).toFixed(0)} km/h`, vec2(x, y), 30, WHITE, 3, BLACK, 'center')
  drawTextScreen(`${(speedOf(sim)).toFixed(0)} m/s`, vec2(x, y + 28), 18, new Color(1, 1, 1, 0.75), 3, BLACK, 'center')
}

/** Where a toast goes: normally near the top; paused: under the menu (desktop: below its footer; touch: in the free band under the rows, never on them). */
function toastY(_W: number, H: number): number {
  if (!pause.paused || pause.map) return 90
  if (touchWidgets() && touchDom) return Math.min(H - 20, (menuBounds(menuLay(true)).bottom + H) / 2)
  const l = menuLay(false)
  return Math.max(420 * l.s, l.top + l.count * l.rowH + 52 * l.s) // below the footer line
}

/** The hint while a stranded traveller is in reach: the Interact glyph and 'Take aboard' (pad: the south button, keyboard: E; touch shows the ABOARD button instead), or 'Slow down' when the ship is too fast. At a village's pier with one of its people aboard (Q280) it reads 'Bring home (n)' with the same glyph (touch: the HOME button). */
function drawBoardHint(W: number, H: number, family: ReturnType<typeof padFamilyOf> | null): void {
  const y = touchWidgets() ? H * 0.5 : showControls || showControlsDebug ? H - 345 : H - 150 // above the controls panel
  const home = !boardHint ? landHint : undefined
  const slow = boardHint === 'tooFast' || home?.state === 'tooFast'
  if (slow) { drawTextScreen(home ? 'Slow down to bring them home' : 'Slow down to take them aboard', vec2(W / 2, y), 30, WHITE, 3, BLACK, 'center'); return }
  if (touchWidgets()) return
  const text = home ? `Bring home (${home.count})` : 'Take aboard'
  drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', W / 2 - 100, y, 44, 1)
  drawTextScreen(text, vec2(W / 2 - 66, y + 2), 30, WHITE, 3, BLACK, 'left')
}

/** The HUD pass, then the performance monitor's burn hook (TUNING.perf.burnMs) and the end of the 'hud' phase. */
function gameRenderPost(): void { gameRenderPostBody(); if (TUNING.perf.burnMs > 0) burn(TUNING.perf.burnMs); lap('hud') }
function gameRenderPostBody(): void {
  const [W, H] = [mainCanvasSize.x, mainCanvasSize.y]
  sampleFrame(performance.now())
  if ((showDebug || showControlsDebug) && !pause.map) drawFpsGraph(20, H - 24)
  const family = currentPadFamily()
  if (pause.map) {
    drawWorldMap({
      w: W, h: H, view: mapView, seed: SEED, dunesOnly: TERRAIN_DUNES(), explored,
      villages: world ? world.villages.map((v, i) => ({ name: v.name, cx: v.village.cx, cz: v.village.cz, known: discovery.found.includes(i), rescue: villageRescue(i) })) : [],
      routes: routeLines().filter((r) => discovery.found.includes(r.from) && discovery.found.includes(r.to)),
      ship: { x: sim.x, z: sim.z, heading: sim.heading }, padConnected: gamepadConnected(),
      stranded: strandedMarks(), outcrops: outcropMarks(), lighthouses: lighthouseMarks(), forestPosts: forestMarks(), closeRect: touchWidgets() && touchDom ? touchDom.layout().mapClose : undefined,
    })
  } else if (pause.paused) drawPauseMenu({ menu, settings, scene: SCENE?.name, family, w: W, h: H, touch: touchWidgets(), scale: touchDom?.layout().scale, fullscreen: isFullscreen(), items: menuItems(touchWidgets(), reportAvail()), qualityLevel: perf?.level ?? 0 })
  if (!pause.map && !touchWidgets() && (showControls || pause.paused || showControlsDebug)) drawControlsPanel(family, padPressed, dpadDirection, showControlsDebug, pause.paused, perfPanel?.isOpen() ?? false) // touch: no key / pad panel (the touch callouts come in stage 2)
  if (TUNING.ship.windEnabled && !pause.map) drawWindCompass(110, H - 120)
  const touchPaused = touchWidgets() && pause.paused // the touch pause menu fills the screen: no clock or speed over its rows
  if (!pause.map && !touchPaused) { const tl = touchWidgets() && touchDom ? touchDom.layout() : undefined; if (tl) drawSpeed(touchHud(tl).speedCx, touchHud(tl).speedY); else drawSpeed(W - 80, H - 70) }
  if (!pause.map && !touchPaused) drawClock(W, H)
  if (!pause.map && !pause.paused && settings.minimap !== 'off') {
    const tl = touchWidgets() && touchDom ? touchDom.layout() : undefined, m = tl?.minimap
    drawMinimap({
      rect: m ? { cx: m.x + m.w / 2, cy: m.y + m.h / 2, r: m.w / 2 } : desktopMinimapRect(W, H), mode: settings.minimap, northUp: settings.minimapNorthUp,
      seed: SEED, dunesOnly: TERRAIN_DUNES(), explored, fogVersion, found: discovery.found.length, ship: sim, now: performance.now() / 1000,
      data: minimapData, traders: minimapTraders(), ghost: ghostOn && ghostNow ? ghostNow : undefined, stranded: strandedMarks(), homeBound: homeBoundMarks(), outcrops: outcropMarks(), lighthouses: lighthouseMarks(), forestPosts: forestMarks(), wind: TUNING.ship.windEnabled ? windNow() : undefined,
    })
  }
  if (!pause.map && !pause.paused && settings.minimap === 'off') { const tl = touchWidgets() && touchDom ? touchDom.layout() : undefined, m = tl?.minimap; drawPosition(m ? { cx: m.x + m.w / 2, cy: m.y + m.h / 2, r: m.w / 2 } : desktopMinimapRect(W, H), sim.x, sim.z, SEED, false) } // Q275: the position stays when the minimap is off
  if (touchWidgets() && touchDom) drawTouchOverlay(touchDom.layout(), touchView(touch), touch.mode, touchOut.throttle, touchOut.brake, { lanterns: settings.shipLanterns, rumbleOn: settings.rumbleOn, tilt: settings.tiltSteering, minimapOn: settings.minimap !== 'off', interactOn: touch.interactOn, interactHome: landHint?.state === 'ok' && !boardHint }, showControls && touch.mode === 'play')
  if ((boardHint || landHint) && !pause.paused && !pause.map) drawBoardHint(W, H, family)
  if (toastT > 0) drawTextScreen(toast, vec2(W / 2, toastY(W, H)), 34, new Color(1, 1, 1, Math.min(1, toastT)), 4, BLACK, 'center')
  if (SCENE) { // touch: below the clock (the top middle), right of the minimap; Q255e: at the clock's height it printed over it
    const tl = touchWidgets() && touchDom ? touchDom.layout() : undefined, tx = tl ? tl.minimap.x + tl.minimap.w + 12 : 20
    drawTextScreen(`scene ${SCENE.name}${AUTO ? ' (auto)' : ''}: ${SCENE.description}`, vec2(tx, tl ? touchHud(tl).clock.y + touchHud(tl).clock.h + 34 * tl.scale : 28), 17, new Color(1, 1, 1, 0.9), 3, BLACK, 'left', undefined, undefined, tl ? tl.lever.x - tx - 12 : W - 360)
  }
  if (!showDebug) {
    if (pause.map || touchWidgets()) return
    drawTextScreen(gamepadConnected() ? `L1: debug   Options: pause   touchpad: map   Triangle: ${showControls ? 'hide' : 'show'} controls${tuningEnabled ? '   T: tune' : ''}` : `\`: debug (hold)   P: pause   M: map   C: ${showControls ? 'hide' : 'show'} controls${tuningEnabled ? '   T: tune' : ''}`, vec2(W - 16, 24), 16, new Color(1, 1, 1, 0.6), 2, BLACK, 'right')
    return
  }
  const w = windNow()
  const [fx, fz] = forward(sim.heading)
  const rel = Math.atan2(w.dx * -fz + w.dz * fx, w.dx * fx + w.dz * fz)
  const lines = [
    `chunks ${chunks.size}   camera ${cam.distance.toFixed(0)} m   ${TERRAIN_DUNES() ? 'dunes (scene)' : dominantBiome(SEED, sim.x, sim.z)}   villages alive ${villageSets.size}/${world?.villages.length ?? 0}, found ${discovery.found.length}   islands ${world?.islands.length ?? 0}   prop tiles ${propStream?.tiles.size ?? 0}   felled palms ${felled.size}`,
    `time ${formatClock(dayTime)} (${wrapDay(dayTime).toFixed(0)} s)   lights ${lightsOn()}/${LIGHT_SLOTS_VILLAGE} village, ${shipLightsOn()}/${LIGHT_SLOTS_SHIP} ship, ${lighthouseLightOn()}/${LIGHT_SLOTS_LIGHTHOUSE} lighthouse (${lighthouseBeams()} beams)   speed ${speedOf(sim).toFixed(1)} m/s   throttle ${lastIn.thr.toFixed(2)}${TUNING.ship.windEnabled ? `   wind ${w.speed.toFixed(0)} m/s, ${(Math.abs(rel) * 180 / Math.PI).toFixed(0)}° off the stern${Math.abs(rel) > Math.PI - TUNING.ship.irons ? ' (head-on: in irons)' : ''}` : '   powered (wind off)'}`,
    `camera pole ${cam.distance.toFixed(0)} m   pull-in ${occlusion.occl.toFixed(2)} (min ${TUNING.camera.occlusionMinDistance} m)   collision circles drawn while L1 / \` is held`,
    perfDebug,
    `rumble ${haptics.muted ? 'MUTED' : haptics.active() ? 'ON' : 'off'}   watchdog stops ${haptics.watchdogStops}   manual/blur stops ${stopLog}`,
    `steer ${lastIn.sx.toFixed(2)}   throttle ${lastIn.thr.toFixed(2)}   brake ${lastIn.brake.toFixed(2)}   slope ${(Math.atan(Math.hypot(...gradientAt(SEED, sim.x, sim.z))) * 180 / Math.PI).toFixed(0)}°   heading ${(sim.heading * 180 / Math.PI).toFixed(0)}°`,
    gamepadConnected() ? 'play: L stick steer | R2 throttle | L2 brake | R stick camera, R1 reset | D-pad up/down zoom | D-pad left ship lanterns | Circle rumble off/on | Triangle controls | Options pause | touchpad map (Circle / touchpad close)  ||  hold L1 (debug): Cross freeze / unfreeze time, Triangle ludicrous speed, D-pad left/right scene, Square/Circle time back/forward, Share info' : 'play: arrows steer | Up/W throttle | Down/S/Space brake | -/= or wheel zoom | R reset camera | N ship lanterns | X rumble off/on | C controls | P pause | M map (M / Backspace close)  ||  hold ` (debug): B freeze / unfreeze time, L ludicrous speed, [ ] scene, , . time back/forward, I info',
  ]
  lines.forEach((t, i) => drawTextScreen(t, vec2(20, (SCENE ? 56 : 28) + i * 24), 18, WHITE, 3, BLACK, 'left'))
}

setShowSplashScreen(false)
void engineInit(gameInit, gameUpdate, () => {}, probeAfter3D, gameRenderPost, glyphUrls(import.meta.env.BASE_URL))
