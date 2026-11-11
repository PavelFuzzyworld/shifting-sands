// S0 spike (PLAN §2): chunked LittleJS 3D terrain, a Kenney ship, third-person camera,
// bloom, DualSense stick + rumble. Replaced piece by piece by the real renderer in M1.
import {
  Color, EngineObject3D, drawCircle, drawLine, drawRect, drawPoly, mainCanvasSize, HeightMap, Render3DPlugin, ThirdPersonCamera3D, averageFPS, drawTextScreen, engineInit,
  gamepadConnected, gamepadIsDown, gamepadStick, gamepadWasPressed, hsl, keyDirection, keyIsDown, keyWasPressed, mouseWheel,
  setGamepadDirectionEmulateStick, gamepadPrimary, postProcessBloom, render3D, vec2, vec3, setShowSplashScreen,
} from 'littlejsengine'
import { TUNING } from './sim/tuning.ts'
import { effectiveGear, gradientAt, newShip, speedOf, stepShip, forward, type ShipState } from './sim/shipPhysics.ts'
import { windAt } from './sim/wind.ts'
import { SCENES, sceneByName, sceneStart, sceneWind, sceneWorld, type Scene } from './sim/testScenes.ts'
import { setPads, setTerrainOverride } from './sim/terrain.ts'
import { layered, type ColliderHash } from './sim/collision.ts'
import { PROP_MODELS, newPropStream, updatePropStream, type PropStream } from './sim/props.ts'
import { biomeWeightsAt, dominantBiome } from './sim/biomes.ts'
import { rimRise } from './sim/rim.ts'
import { activeVillages, buildWorld, getWorld, resetWorldCache, type World } from './sim/world.ts'
import { discover, newDiscovery, type Discovery } from './sim/discovery.ts'
import { exploredCount, newExplored, reveal, revealAlong, type Explored } from './sim/explored.ts'
import { newPauseState, openView, panView, toggleMap, togglePause, zoomView, type MapView } from './sim/mapView.ts'
import { drawWorldMap } from './ui/map.ts'
import { loadProgress, saveProgress } from './mapStore.ts'
import type { Wind } from './sim/wind.ts'
import { drawControlsPanel } from './ui/controlsOverlay.ts'
import { registerTweakables, tuningEnabled, updateTweakables } from './dev/tweakables.ts'
import { makeShipRig, type ShipRig } from './render/shipView.ts'
import { loadCatalog, loadShipModel, type Catalog } from './render/modelCatalog.ts'
import { buildPropSets, type PropSets } from './render/propSets.ts'
import { fovForSpeed } from './sim/fov.ts'
import { hitPulse, shipFeel } from './input/shipHaptics.ts'
import { createHaptics, type Actuator } from './input/haptics.ts'
import { padFamilyOf } from './input/padLayouts.ts'
import type { PadSlot } from './input/bindings.ts'
import { glyphUrls } from './ui/glyphs.ts'
import { MAX_HEIGHT, heightAt, heightGrid } from './sim/terrain.ts'

/** ?pad=playstation|xbox|nintendo shows that family's controller picture (for checking the layouts without that pad). */
const FORCE_PAD = new URLSearchParams(location.search).get('pad')
const PARAMS = new URLSearchParams(location.search)
/** ?scene=<name> stages a test scene (src/sim/testScenes.ts); &auto runs its scripted input. */
let SCENE: Scene | undefined = sceneByName(PARAMS.get('scene') ?? '')
const AUTO = PARAMS.has('auto')
const BASE_SEED = Number(PARAMS.get('seed') ?? 1)
if (SCENE) setTerrainOverride(SCENE.terrain) // laid over TUNING.terrain (the tuning panel's values stay untouched); before any terrain is built
let SEED = SCENE ? SCENE.seed : BASE_SEED

/** The villages: free sailing has the whole bounded world, `village-home` only the home village, the scenes near the origin none.
 *  The villages' collision hash and pads are built for all of them at once; their models (instanced sets) only while the ship is near. */
let world: World | undefined
let colliders: ColliderHash | undefined
let catalog: Catalog | undefined
const villageSets = new Map<number, PropSets>()
let aliveVillages: Set<number> = new Set()
/** Biome props (rocks, palms, grass): free sailing and the scenes that opt in. Laid out and streamed per tile (src/sim/props.ts); one instanced set per model per tile while the tile is alive. */
let propStream: PropStream | undefined
const propSets = new Map<string, PropSets>()
let discovery: Discovery = newDiscovery()
/** Fog of war for the world map. Free sailing saves and restores it (with `discovery`) in localStorage per world seed (src/mapStore.ts); test scenes start fresh and never save. */
let explored: Explored = newExplored()
let persistent = false
let progressDirty = false
let saveT = 0
function saveMap(): void {
  if (persistent && world && progressDirty) { if (saveProgress(world.seed, { found: discovery.found, explored })) progressDirty = false; saveT = 0 } // a failed save keeps the data dirty
}
function setVillage(sc: Scene | undefined, buildSets = true): void {
  saveMap() // the world being left (a rebuild or a scene switch)
  for (const ps of villageSets.values()) ps.destroy()
  villageSets.clear()
  aliveVillages = new Set()
  for (const ps of propSets.values()) ps.destroy()
  propSets.clear()
  resetWorldCache() // TUNING.village (the panel) changes the layout heights
  world = sc ? sceneWorld(sc) : getWorld(BASE_SEED)
  propStream = world && (!sc || sc.props) ? newPropStream(world.seed, world.villages.map((v) => v.village)) : undefined
  colliders = propStream ? layered(world?.hash, propStream.hash) : world?.hash
  setPads(world ? world.pads : [])
  discovery = newDiscovery(world ? [0] : []) // the voyage starts at the home village: it is already found
  explored = newExplored()
  persistent = !sc && world !== undefined // only free sailing keeps its map
  progressDirty = false
  if (persistent && world) {
    const saved = loadProgress(world.seed, world.villages.length)
    if (saved) { discovery = newDiscovery([...new Set([0, ...saved.found])]); explored = saved.explored }
  }
  if (sc?.trail) { // a scene's pre-explored trail (deterministic, not saved)
    revealAlong(explored, sc.trail)
    if (world) for (const [x, z] of sc.trail) discover(discovery, world.villages.map((v) => v.village), x, z)
  }
  if (buildSets) { updateVillageSets(); updatePropSets(Infinity) }
}
/** Streams the props with the ship: builds the tiles within TUNING.props.loadRange (at most `budget` per call, nearest first) and releases those beyond releaseRange. The tiles' colliders come and go in the stream's hash; the instanced sets here. */
function updatePropSets(budget = TUNING.props.tilesPerFrame): void {
  if (!propStream || !catalog) return
  const { built, released } = updatePropStream(propStream, sim.x, sim.z, budget)
  for (const t of released) { propSets.get(t.key)?.destroy(); propSets.delete(t.key) }
  for (const t of built) if (t.props.length) { propSets.get(t.key)?.destroy(); propSets.set(t.key, buildPropSets(catalog, t.props)) }
}
/** Builds the models of the villages within loadRange of the ship and releases those beyond releaseRange (decisions.md: six villages of meshes are not kept alive). */
function updateVillageSets(): void {
  if (!world || !catalog) return
  aliveVillages = activeVillages(aliveVillages, sim.x, sim.z, world.villages.map((v) => v.village))
  for (const [i, ps] of villageSets) if (!aliveVillages.has(i)) { ps.destroy(); villageSets.delete(i) }
  for (const i of aliveVillages) if (!villageSets.has(i)) villageSets.set(i, buildPropSets(catalog, world.villages[i]!.village.placements))
}
/** Free sailing starts at the home village's dock, facing out to sea. */
function freeStart(): ShipState {
  const d = getWorld(BASE_SEED).villages[0]!.village.dock
  return newShip(d.x, d.z, d.heading)
}
setVillage(SCENE) // the pads before any terrain (and before a scene's start, which may probe the slope); the models come once loaded and as the ship nears a village
const CHUNK = 96 // metres
const N = 49 // samples per side (2 m)
const VIEW = 3 // chunk radius loaded (7x7); unloaded beyond VIEW+1, so up to 81 are live

const chunks = new Map<string, HeightMap>()
let ship: EngineObject3D
let rig: ShipRig
let cam: ThirdPersonCamera3D
const sim: ShipState = SCENE ? sceneStart(SCENE) : freeStart()
/** A scene's wind is fixed; evaluated once per scene against its start heading. */
let sceneWindFixed: Wind | undefined = SCENE ? sceneWind(SCENE) : undefined
const windNow = (): Wind => sceneWindFixed ?? windAt(SEED, sim.x, sim.z, simTime)
let simTime = 0
let gearFlash = 0
const hitState = { lastT: -1 }
let lastIn = { sx: 0, brake: 0, pad: false }

const WB = [0, 0, 0, 0]
const ROCK = hsl(0.08, 0.25, 0.3)
/** Ground colour per vertex: each biome's own colour (dunes sand-orange, flats paler, badlands red-brown in bands by height, green olive), mixed by the biome weights, darker toward the rim. */
function chunkColors(x0: number, z0: number): Color[][] {
  const rows: Color[][] = []
  for (let r = 0; r < N; r++) {
    const row: Color[] = []
    for (let c = 0; c < N; c++) {
      const x = x0 + c * 2, z = z0 + r * 2
      const h = heightAt(SEED, x, z)
      const slope = Math.abs(heightAt(SEED, x + 2, z) - h) + Math.abs(heightAt(SEED, x, z + 2) - h)
      const pen = Math.min(0.2, slope * 0.15)
      const dunesOnly = TERRAIN_DUNES()
      if (dunesOnly) { row.push(hsl(0.095, 0.55, 0.55 + 0.35 * (h / 12) - pen)); continue }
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
      const rim = Math.min(1, rimRise(x, z) / TUNING.world.rimHeight) * 0.75
      row.push(new Color(cr + (ROCK.r - cr) * rim, cg + (ROCK.g - cg) * rim, cb + (ROCK.b - cb) * rim))
    }
    rows.push(row)
  }
  return rows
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
      if (!chunks.has(key)) chunks.set(key, makeChunk(ccx + dx, ccz + dz))
    }
  for (const [key, hm] of chunks) {
    const [x, z] = key.split(',').map(Number) as [number, number]
    if (Math.abs(x - ccx) > VIEW + 1 || Math.abs(z - ccz) > VIEW + 1) {
      hm.destroy()
      chunks.delete(key)
    }
  }
}

let toast = ''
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
/** A scene decides whether the map is open when it is staged. */
function applySceneMap(sc: Scene | undefined): void {
  if (sc?.mapOpen) { closeMap(); openMap(sc.mapZoom) }
  else closeMap()
}

/** Switches to a test scene (or back to free sailing with undefined) without reloading the page. */
let lift = 0 // camera ground-clearance lift (see placeCamera in gameInit); reset on every snap
function loadScene(next: Scene | undefined): void {
  SCENE = next
  setTerrainOverride(next?.terrain)
  sceneWindFixed = next ? sceneWind(next) : undefined
  SEED = next ? next.seed : BASE_SEED
  setVillage(next, false) // pads first: a scene's start may probe the ground
  Object.assign(sim, next ? sceneStart(next) : freeStart())
  lift = 0
  updateVillageSets() // the models are built once, at the new start
  updatePropSets(Infinity)
  simTime = 0
  hitState.lastT = -1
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
  applySceneMap(next)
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
  new Render3DPlugin()
  render3D.setSky(hsl(0.58, 0.5, 0.65), hsl(0.1, 0.6, 0.85), hsl(0.1, 0.4, 0.6), 0.45)
  render3D.setFog(150, 420, hsl(0.1, 0.5, 0.82))
  render3D.sunDirection = vec3(-0.4, 0.8, 0.3)
  render3D.shadows = true
  render3D.shadowRange = TUNING.render.shadowRange
  render3D.shadowMapSize = TUNING.render.shadowMapSize
  postProcessBloom(0.8, 0.25)

  const base = import.meta.env.BASE_URL
  const model = await loadShipModel(base)
  catalog = await loadCatalog(base, [...new Set([...buildWorld(BASE_SEED).villages.flatMap((v) => v.village.placements.map((p) => p.model)), ...PROP_MODELS])])
  setVillage(SCENE) // builds the first village's prop sets now that the models are there
  const shipObj = model.createObject(vec3(0, heightAt(SEED, 0, 0) - TUNING.ship.sink, 0))
  ship = shipObj as unknown as EngineObject3D
  rig = makeShipRig(shipObj)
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
    for (const hm of chunks.values()) hm.destroy()
    chunks.clear()
    updateChunks()
  }
  registerTweakables([{ name: 'none (free sailing)', go: () => loadScene(undefined) }, ...SCENES.map((sc) => ({ name: sc.name, go: () => loadScene(sc) }))], rebuildWorld)
  applySceneMap(SCENE)
  rebuildWorld() // saved panel values (terrain, village pad) were applied at registration: rebuild so the world matches them
  ;(window as unknown as { __spike: unknown }).__spike = {
    chunks: () => chunks.size,
    villages: () => ({ alive: [...villageSets.keys()], found: discovery.found }),
    map: () => ({ open: pause.map, paused: pause.paused, explored: exploredCount(explored), found: discovery.found, persistent }),
    props: () => ({ tiles: propStream?.tiles.size ?? 0, sets: propSets.size, colliders: propStream?.hash.all.length ?? 0 }),
    fps: () => averageFPS,
    shipPos: () => ship.pos3D,
    camDist: () => { const c = render3D.camera.pos, p = ship.pos3D; return Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) },
    setControls: (v: boolean) => { showControls = v },
    /** For screenshots: look straight down on the ship. */
    topDown: () => { cam.pitch = 1.5; cam.distance = 22 },
    sim: () => ({ ...sim, t: simTime, in: lastIn }),
    /** Steps the scene's script without rendering (for screenshots at a given scene time). */
    advance: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { if (propStream && i % 10 === 0) updatePropSets(Infinity); stepShip(sim, SCENE ? SCENE.script(simTime) : { steer: 0, gearDelta: 0, brake: 0 }, windNow(), SEED, 1 / 60, colliders); simTime += 1 / 60 } },
    /** For screenshots: put the camera `yaw` radians round from behind the ship, at `pitch` and `distance`, and keep it there. */
    view: (yaw: number, pitch: number, distance: number) => { TUNING.camera.swingDelay = 1e9; cam.yaw = sim.heading + yaw; cam.pitch = pitch; cam.distance = distance; lift = 0; cam.snap() },
  }
}

// Rumble must never outlive the page being in view (PLAN §4 haptics).
const haptics = createHaptics({
  actuators: () => (navigator.getGamepads?.() ?? []).flatMap((p) => (p?.vibrationActuator ? [p.vibrationActuator as unknown as Actuator] : [])),
  now: () => performance.now(),
})
let stopLog = 0
const stopRumble = (): void => { stopLog++; haptics.stopAll() }
window.addEventListener('blur', stopRumble)
window.addEventListener('gamepadconnected', stopRumble)
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopRumble(); pause.paused = true; saveMap() } }) // a hidden tab pauses the game (and saves the map)
window.addEventListener('pagehide', saveMap)

function gameUpdate(): void {
  // LittleJS calls gameUpdate at a fixed 60 Hz, so one update = one sim tick.
  if (!pause.map) { // D-pad up/down zooms the map: a sloppy diagonal must not switch scenes
    if (gamepadWasPressed(14) || keyWasPressed('BracketLeft')) stepScene(-1)
    if (gamepadWasPressed(15) || keyWasPressed('BracketRight')) stepScene(1)
  }
  toastT = Math.max(0, toastT - 1 / 60)
  if (keyWasPressed('KeyI') || gamepadWasPressed(8)) showDebug = !showDebug // Share; temporary, see decisions.md
  if (keyWasPressed('KeyC') || gamepadWasPressed(11)) showControls = !showControls // C / right-stick click
  // Pause: Options / P (not Esc: the LittleJS debug overlay owns it in dev builds). Nothing moves, no rumble; the controls panel is shown while paused.
  if (keyWasPressed('KeyP') || gamepadWasPressed(9)) {
    togglePause(pause) // with the map open this closes the map and resumes
    if (pause.paused) stopRumble()
  }
  // World map: touchpad press (Standard Gamepad button 17; not verified to reach Chrome on Mac) or L3 (button 10, always there) or M.
  if (gamepadWasPressed(17) || gamepadWasPressed(10) || keyWasPressed('KeyM')) {
    if (pause.map) closeMap()
    else openMap()
    if (pause.paused) stopRumble()
  }
  if (pause.map) updateMapView()
  // Circle / X: rumble off (stops everything now and keeps the sailing rumble off), pressed again: back on.
  if (gamepadWasPressed(1) || keyWasPressed('KeyX')) {
    haptics.muted = !haptics.muted
    if (haptics.muted) stopRumble()
    toast = haptics.muted ? 'Rumble off' : 'Rumble on'
    toastT = 2
  }
  if (pause.paused) return
  const stick = gamepadConnected() ? gamepadStick(0) : keyDirection()
  const up = gamepadWasPressed(5) || keyWasPressed('ShiftRight')
  const down = gamepadWasPressed(4) || keyWasPressed('ShiftLeft')
  const gearDelta = (up ? 1 : 0) - (down ? 1 : 0)
  const r2 = navigator.getGamepads()[gamepadPrimary]?.buttons[7]?.value ?? 0 // analog trigger
  const brake = Math.max(r2, keyIsDown('Space') ? 1 : 0)
  lastIn = { sx: stick.x, brake, pad: gamepadConnected() }
  const before = sim.gear
  const wasShifting = sim.shiftT > 0
  // &auto: the scene's script drives until its time is up, then the player has the ship.
  const scripted = AUTO && SCENE !== undefined && simTime < SCENE.seconds
  if (!scripted && gearDelta !== 0 && wasShifting && !haptics.muted) haptics.pulse(0.15, 0.3, 40) // still shifting: the request is ignored; a light tick says so
  const boost = gamepadIsDown(3) || keyIsDown('KeyL') ? 2 : gamepadIsDown(0) || keyIsDown('KeyB') ? 1 : 0 // held: Triangle / L = ludicrous speed, Cross / B = afterburner
  const input = scripted ? SCENE!.script(simTime) : { steer: stick.x, gearDelta, brake, boost }
  stepShip(sim, input, windNow(), SEED, 1 / 60, colliders)
  simTime += 1 / 60
  // A hit: rumble in proportion to how hard (scrapes along a wall are quiet), at most one every quarter second.
  const hit = hitPulse(sim.impact, simTime, hitState, haptics.muted)
  if (hit) haptics.pulse(hit.strong, hit.weak, hit.ms)
  if (wasShifting && sim.shiftT === 0 && !haptics.muted) haptics.pulse(0.4, 0.1, 90) // the shift is done
  if (sim.gear !== before) {
    gearFlash = 1
    if (!haptics.muted) haptics.pulse(0.7, 0.2, 70)
  }
  gearFlash = Math.max(0, gearFlash - 1 / 30)
  // The Kenney model faces +Z (hence the +PI yaw), so a positive X rotation tips the bow DOWN: negate the sim's nose-up pitch.
  ship.rotation3D = vec3(-sim.pitch, sim.heading + Math.PI, sim.roll)
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - TUNING.ship.sink, sim.z)
  {
    // Sails and flags follow the wind as seen from the ship.
    const w = windNow(), [fx, fz] = forward(sim.heading)
    rig.update(w.dx * fx + w.dz * fz, w.dx * -fz + w.dz * fx, 1 / 60, simTime)
  }
  const look = gamepadStick(1)
  const k = TUNING.camera.stickSpeed / 60
  // turn() restarts the auto-swing timer, so only call it while the stick is actually pushed.
  if (Math.hypot(look.x, look.y) > TUNING.camera.lookDeadzone) cam.turn(-look.x * k, (TUNING.camera.invertY ? 1 : -1) * look.y * k)
  render3D.camera.fov = fovForSpeed(speedOf(sim)) * Math.PI / 180
  // Zoom: D-pad down / '-' / wheel down = out, D-pad up / '=' / wheel up = in (multiplicative, so it feels even).
  const zoomOut = (gamepadIsDown(13) || keyIsDown('Minus') ? 1 : 0) - (gamepadIsDown(12) || keyIsDown('Equal') ? 1 : 0)
  const factor = Math.exp(zoomOut * TUNING.camera.zoomSpeed / 60 + mouseWheel * TUNING.camera.wheelZoom)
  cam.distance = Math.min(TUNING.camera.distanceMax, Math.max(TUNING.camera.distanceMin, cam.distance * factor))
  // Continuous feel: sand hiss, sliding, braking. Pulses (gear shifts, hits) take priority inside haptics.
  haptics.scale = document.hasFocus() && !document.hidden ? TUNING.haptics.master : 0 // no rumble while the window is not in front
  const feel = shipFeel(sim, input.brake, SEED, input.boost ?? 0)
  for (const [name, lv] of Object.entries(feel)) haptics.setContinuous(name, lv.strong, lv.weak)
  haptics.update()
  updateTweakables()
  cam.swingDelay = TUNING.camera.swingDelay // live-tunable
  cam.pitchRange = vec2(TUNING.camera.pitchMin, TUNING.camera.pitchMax)
  cam.swingSmoothing = TUNING.camera.swingSmoothing
  updateChunks()
  updateVillageSets()
  updatePropSets()
  if (reveal(explored, sim.x, sim.z) > 0) progressDirty = true
  if (world) {
    const fresh = discover(discovery, world.villages.map((v) => v.village), sim.x, sim.z)
    if (fresh.length) { toast = `Arrived at ${world.villages[fresh[0]!]!.name}`; toastT = 3.5; progressDirty = true }
  }
  saveT += 1 / 60
  if (saveT >= TUNING.map.saveInterval) saveMap()
}

/** Map open: right stick / arrows pan, D-pad up/down or -/= zoom (the sim is paused, so nothing else uses these). */
function updateMapView(): void {
  const W = mainCanvasSize.x, H = mainCanvasSize.y
  const pad = gamepadConnected()
  const st = pad ? gamepadStick(1) : { x: 0, y: 0 }
  const kd = keyDirection() // arrows; y is up-positive
  const sx = Math.abs(st.x) > TUNING.camera.lookDeadzone ? st.x : 0, sy = Math.abs(st.y) > TUNING.camera.lookDeadzone ? st.y : 0
  const px = TUNING.map.panSpeed / 60
  panView(mapView, W, H, (sx + kd.x) * px, -(sy + kd.y) * px)
  const out = (gamepadIsDown(13) || keyIsDown('Minus') ? 1 : 0) - (gamepadIsDown(12) || keyIsDown('Equal') ? 1 : 0)
  if (out !== 0 || mouseWheel !== 0) zoomView(mapView, W, H, Math.exp(-out * TUNING.map.zoomSpeed / 60 - mouseWheel * TUNING.camera.wheelZoom))
}

let showDebug = false

/** Which d-pad arm is held (up wins over down, left over right), or null. Up/down zoom, left/right change scene. */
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
let showControls = true // always on at the bottom; C / R3 hides it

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

/** Gear stack and speed (bottom-right). */
function drawGearStack(x: number, y: number): void {
  drawTextScreen(`${(speedOf(sim) * 3.6).toFixed(0)} km/h`, vec2(x, y + 36), 24, WHITE, 3, BLACK, 'center')
  for (let g = 0; g <= 4; g++) {
    const lit = g === sim.gear
    const c = lit ? new Color(1, 0.85 - 0.3 * gearFlash, 0.3 + 0.7 * gearFlash) : new Color(1, 1, 1, 0.3)
    drawTextScreen(String(g), vec2(x, y - g * 32), lit ? 34 + 10 * gearFlash : 22, c, 3, BLACK, 'center')
  }
  // A needle glides from the old gear to the new one while the ship shifts.
  drawCircle(vec2(x - 30, y - effectiveGear(sim) * 32), 9, sim.shiftT > 0 ? new Color(1, 0.7, 0.2, 0.95) : new Color(1, 1, 1, 0.5), 2, BLACK, false, true)
  drawTextScreen('gear', vec2(x, y - 4 * 32 - 30), 18, new Color(1, 1, 1, 0.8), 3, BLACK, 'center')
}

function gameRenderPost(): void {
  const [W, H] = [mainCanvasSize.x, mainCanvasSize.y]
  if (pause.map) {
    drawWorldMap({
      w: W, h: H, view: mapView, seed: SEED, dunesOnly: TERRAIN_DUNES(), explored,
      villages: world ? world.villages.map((v, i) => ({ name: v.name, cx: v.village.cx, cz: v.village.cz, known: discovery.found.includes(i) })) : [],
      ship: { x: sim.x, z: sim.z, heading: sim.heading }, padConnected: gamepadConnected(),
    })
  } else if (pause.paused) {
    drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, 0.45), 0, false, true)
    drawTextScreen('PAUSED', vec2(W / 2, H * 0.3), 64, WHITE, 5, BLACK, 'center')
    drawTextScreen(gamepadConnected() ? 'Options: resume' : 'P: resume', vec2(W / 2, H * 0.3 + 50), 24, new Color(1, 1, 1, 0.85), 3, BLACK, 'center')
  }
  if (!pause.map && (showControls || pause.paused)) drawControlsPanel(FORCE_PAD || gamepadConnected() ? padFamilyOf(FORCE_PAD || (navigator.getGamepads()[gamepadPrimary]?.id ?? '')) : null, padPressed, dpadDirection)
  if (TUNING.ship.windEnabled && !pause.map) drawWindCompass(110, H - 120)
  if (!pause.map) drawGearStack(W - 80, H - 90)
  if (toastT > 0) drawTextScreen(toast, vec2(W / 2, 90), 34, new Color(1, 1, 1, Math.min(1, toastT)), 4, BLACK, 'center')
  if (SCENE) drawTextScreen(`scene ${SCENE.name}${AUTO ? ' (auto)' : ''}: ${SCENE.description}`, vec2(20, 28), 17, new Color(1, 1, 1, 0.9), 3, BLACK, 'left', undefined, undefined, W - 360)
  if (!showDebug) {
    if (pause.map) return
    drawTextScreen(gamepadConnected() ? `Options: pause   L3 / touchpad: map   R3: ${showControls ? 'hide' : 'show'} controls   Share: info${tuningEnabled ? '   T: tune' : ''}` : `P: pause   M: map   C: ${showControls ? 'hide' : 'show'} controls   I: info${tuningEnabled ? '   T: tune' : ''}`, vec2(W - 16, 24), 16, new Color(1, 1, 1, 0.6), 2, BLACK, 'right')
    return
  }
  const w = windNow()
  const [fx, fz] = forward(sim.heading)
  const rel = Math.atan2(w.dx * -fz + w.dz * fx, w.dx * fx + w.dz * fz)
  const lines = [
    `fps ${averageFPS.toFixed(0)}   chunks ${chunks.size}   camera ${cam.distance.toFixed(0)} m   ${TERRAIN_DUNES() ? 'dunes (scene)' : dominantBiome(SEED, sim.x, sim.z)}   villages alive ${villageSets.size}/${world?.villages.length ?? 0}, found ${discovery.found.length}   prop tiles ${propStream?.tiles.size ?? 0}`,
    `speed ${speedOf(sim).toFixed(1)} m/s   gear ${sim.gear}${TUNING.ship.windEnabled ? `   wind ${w.speed.toFixed(0)} m/s, ${(Math.abs(rel) * 180 / Math.PI).toFixed(0)}° off the stern${Math.abs(rel) > Math.PI - TUNING.ship.irons ? ' (head-on: in irons)' : ''}` : '   powered (wind off)'}`,
    `rumble ${haptics.muted ? 'MUTED' : haptics.active() ? 'ON' : 'off'}   watchdog stops ${haptics.watchdogStops}   manual/blur stops ${stopLog}`,
    `steer ${lastIn.sx.toFixed(2)}   brake ${lastIn.brake.toFixed(2)}   slope ${(Math.atan(Math.hypot(...gradientAt(SEED, sim.x, sim.z))) * 180 / Math.PI).toFixed(0)}°   heading ${(sim.heading * 180 / Math.PI).toFixed(0)}°`,
    gamepadConnected() ? 'L stick steer | L1/R1 gear | R2 brake | R stick camera | D-pad up/down zoom, left/right scene | Cross afterburner, Triangle ludicrous speed (hold), Circle rumble off/on | Options pause, L3 / touchpad world map (right stick pan, D-pad zoom), R3 controls' : 'arrows steer | Left/Right Shift gear | Space brake | -/= or wheel zoom, [ ] scene | B afterburner, L ludicrous speed (hold), X rumble off/on | P pause, M world map (arrows pan, -/= zoom), I info, C controls',
  ]
  lines.forEach((t, i) => drawTextScreen(t, vec2(20, (SCENE ? 56 : 28) + i * 24), 18, WHITE, 3, BLACK, 'left'))
}

setShowSplashScreen(false)
void engineInit(gameInit, gameUpdate, () => {}, () => {}, gameRenderPost, glyphUrls(import.meta.env.BASE_URL))
