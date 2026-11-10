// S0 spike (PLAN §2): chunked LittleJS 3D terrain, a Kenney ship, third-person camera,
// bloom, DualSense stick + rumble. Replaced piece by piece by the real renderer in M1.
import {
  Color, EngineObject3D, drawCircle, drawLine, drawPoly, mainCanvasSize, HeightMap, Render3DPlugin, ThirdPersonCamera3D, averageFPS, drawTextScreen, engineInit,
  gamepadConnected, gamepadIsDown, gamepadStick, gamepadVibrate, gamepadVibrateStop, gamepadWasPressed, hsl, keyDirection, keyIsDown, keyWasPressed, mouseWheel,
  loadGLTF, setGamepadDirectionEmulateStick, gamepadPrimary, postProcessBloom, render3D, vec2, vec3, setShowSplashScreen,
} from 'littlejsengine'
import { TUNING } from './sim/tuning.ts'
import { gradientAt, newShip, speedOf, stepShip, forward, type ShipState } from './sim/shipPhysics.ts'
import { windAt } from './sim/wind.ts'
import { MAX_HEIGHT, heightAt, heightGrid } from './sim/terrain.ts'

const SEED = Number(new URLSearchParams(location.search).get('seed') ?? 1)
const CHUNK = 96 // metres
const N = 49 // samples per side (2 m)
const VIEW = 3 // chunk radius loaded (7x7); unloaded beyond VIEW+1, so up to 81 are live

const chunks = new Map<string, HeightMap>()
let ship: EngineObject3D
let cam: ThirdPersonCamera3D
const sim: ShipState = newShip(0, 0, -0.5) // heading -0.5: the opening wind is on the beam
let simTime = 0
let gearFlash = 0
let lastIn = { sx: 0, brake: 0, pad: false }
let rumbleLog = 0
let stopLog = 0

function chunkColors(x0: number, z0: number): Color[][] {
  const rows: Color[][] = []
  for (let r = 0; r < N; r++) {
    const row: Color[] = []
    for (let c = 0; c < N; c++) {
      const x = x0 + c * 2, z = z0 + r * 2
      const h = heightAt(SEED, x, z)
      const slope = Math.abs(heightAt(SEED, x + 2, z) - h) + Math.abs(heightAt(SEED, x, z + 2) - h)
      const shade = 0.55 + 0.35 * (h / MAX_HEIGHT) - Math.min(0.2, slope * 0.15)
      row.push(hsl(0.095, 0.55, shade))
    }
    rows.push(row)
  }
  return rows
}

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

async function gameInit(): Promise<void> {
  setGamepadDirectionEmulateStick(false) // the D-pad zooms; it must not replace the left stick
  new Render3DPlugin()
  render3D.setSky(hsl(0.58, 0.5, 0.65), hsl(0.1, 0.6, 0.85), hsl(0.1, 0.4, 0.6), 0.45)
  render3D.setFog(150, 420, hsl(0.1, 0.5, 0.82))
  render3D.sunDirection = vec3(-0.4, 0.8, 0.3)
  render3D.shadows = true
  render3D.shadowRange = 70
  postProcessBloom(0.8, 0.25)

  const model = await loadGLTF(`${import.meta.env.BASE_URL}assets/models/ship-medium.glb`)
  ship = model.createObject(vec3(0, heightAt(SEED, 0, 0) + 0.2, 0)) as unknown as EngineObject3D
  cam = new ThirdPersonCamera3D(ship, TUNING.camera.distance, 0.4)
  cam.manualControl = false // we turn it ourselves so vertical look can be inverted (TUNING.camera.invertY)
  updateChunks()
  ;(window as unknown as { __spike: unknown }).__spike = {
    chunks: () => chunks.size,
    fps: () => averageFPS,
    shipPos: () => ship.pos3D,
    rumbleLog: () => rumbleLog,
    sim: () => ({ ...sim, t: simTime, in: lastIn }),
  }
}

/** Stops rumble on every pad. reset() alone does not stop a running effect in some Chrome/DualSense setups,
 *  so also replace the effect with a silent one (a new playEffect supersedes the running one). */
function stopRumble(): void {
  stopLog++
  gamepadVibrateStop(0)
  for (const pad of navigator.getGamepads()) {
    const act = pad?.vibrationActuator as (GamepadHapticActuator & { reset?: () => Promise<unknown> }) | undefined
    if (!act) continue
    void act.playEffect?.('dual-rumble', { duration: 1, strongMagnitude: 0, weakMagnitude: 0 })?.catch?.(() => {})
    void act.reset?.()?.catch?.(() => {})
  }
}

// Rumble must never outlive the page being in view (PLAN §4 haptics).
window.addEventListener('blur', stopRumble)
document.addEventListener('visibilitychange', () => { if (document.hidden) stopRumble() })

function gameUpdate(): void {
  // LittleJS calls gameUpdate at a fixed 60 Hz, so one update = one sim tick.
  if (keyWasPressed('KeyI') || gamepadWasPressed(8)) showDebug = !showDebug // Share; temporary, see decisions.md
  const stick = gamepadConnected() ? gamepadStick(0) : keyDirection()
  const up = gamepadWasPressed(5) || keyWasPressed('ShiftRight')
  const down = gamepadWasPressed(4) || keyWasPressed('ShiftLeft')
  const gearDelta = (up ? 1 : 0) - (down ? 1 : 0)
  const r2 = navigator.getGamepads()[gamepadPrimary]?.buttons[7]?.value ?? 0 // analog trigger
  const brake = Math.max(r2, keyIsDown('Space') ? 1 : 0)
  lastIn = { sx: stick.x, brake, pad: gamepadConnected() }
  const before = sim.gear
  stepShip(sim, { steer: stick.x, gearDelta, brake }, windAt(SEED, sim.x, sim.z, simTime), SEED, 1 / 60)
  simTime += 1 / 60
  if (sim.gear !== before) {
    gearFlash = 1
    gamepadVibrate(gamepadPrimary, 70, 0.7, 0.2)
  }
  gearFlash = Math.max(0, gearFlash - 1 / 30)
  // The Kenney model faces +Z (hence the +PI yaw), so a positive X rotation tips the bow DOWN: negate the sim's nose-up pitch.
  ship.rotation3D = vec3(-sim.pitch, sim.heading + Math.PI, sim.roll)
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) + 0.2, sim.z)
  const look = gamepadStick(1)
  const k = TUNING.camera.stickSpeed / 60
  cam.turn(-look.x * k, (TUNING.camera.invertY ? 1 : -1) * look.y * k)
  // Zoom: D-pad down / '-' / wheel down = out, D-pad up / '=' / wheel up = in (multiplicative, so it feels even).
  const zoomOut = (gamepadIsDown(13) || keyIsDown('Minus') ? 1 : 0) - (gamepadIsDown(12) || keyIsDown('Equal') ? 1 : 0)
  const factor = Math.exp(zoomOut * TUNING.camera.zoomSpeed / 60 + mouseWheel * TUNING.camera.wheelZoom)
  cam.distance = Math.min(TUNING.camera.distanceMax, Math.max(TUNING.camera.distanceMin, cam.distance * factor))
  if (gamepadWasPressed(0) || keyWasPressed('KeyH')) {
    gamepadVibrate(gamepadPrimary, 300, 0.8, 0.3)
    rumbleLog++
  }
  // Long rumble (Triangle / R) so there is something to stop; Circle / X stops all rumble.
  if (gamepadWasPressed(3) || keyWasPressed('KeyR')) gamepadVibrate(gamepadPrimary, 5000, 0.6, 0.6)
  if (gamepadWasPressed(1) || keyWasPressed('KeyX')) stopRumble()
  updateChunks()
}

let showDebug = false

const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0)

/** Wind compass (bottom-left): bow is up, the blue arrow is the way the wind blows relative to the ship, length = strength. */
function drawWindCompass(cx: number, cy: number): void {
  const w = windAt(SEED, sim.x, sim.z, simTime)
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
  drawTextScreen('gear', vec2(x, y - 4 * 32 - 30), 18, new Color(1, 1, 1, 0.8), 3, BLACK, 'center')
}

function gameRenderPost(): void {
  const [W, H] = [mainCanvasSize.x, mainCanvasSize.y]
  drawWindCompass(110, H - 120)
  drawGearStack(W - 80, H - 90)
  if (!showDebug) {
    drawTextScreen(gamepadConnected() ? 'Share: info' : 'I: info', vec2(W - 16, 24), 16, new Color(1, 1, 1, 0.6), 2, BLACK, 'right')
    return
  }
  const w = windAt(SEED, sim.x, sim.z, simTime)
  const [fx, fz] = forward(sim.heading)
  const rel = Math.atan2(w.dx * -fz + w.dz * fx, w.dx * fx + w.dz * fz)
  const lines = [
    `fps ${averageFPS.toFixed(0)}   chunks ${chunks.size}   camera ${cam.distance.toFixed(0)} m`,
    `speed ${speedOf(sim).toFixed(1)} m/s   gear ${sim.gear}   wind ${w.speed.toFixed(0)} m/s, ${(Math.abs(rel) * 180 / Math.PI).toFixed(0)}° off the stern${Math.abs(rel) > Math.PI - TUNING.ship.irons ? ' (head-on: in irons)' : ''}`,
    `steer ${lastIn.sx.toFixed(2)}   brake ${lastIn.brake.toFixed(2)}   slope ${(Math.atan(Math.hypot(...gradientAt(SEED, sim.x, sim.z))) * 180 / Math.PI).toFixed(0)}°   heading ${(sim.heading * 180 / Math.PI).toFixed(0)}°`,
    gamepadConnected() ? 'L stick steer | L1/R1 gear | R2 brake | R stick camera | D-pad up/down zoom | Cross short rumble, Triangle long rumble, Circle STOP' : 'arrows steer | Left/Right Shift gear | Space brake | -/= or wheel zoom | H short rumble, R long rumble, X stop | I info',
  ]
  lines.forEach((t, i) => drawTextScreen(t, vec2(20, 28 + i * 24), 18, WHITE, 3, BLACK, 'left'))
}

setShowSplashScreen(false)
void engineInit(gameInit, gameUpdate, () => {}, () => {}, gameRenderPost, [])
