// S0 spike (PLAN §2): chunked LittleJS 3D terrain, a Kenney ship, third-person camera,
// bloom, DualSense stick + rumble. Replaced piece by piece by the real renderer in M1.
import {
  Color, EngineObject3D, HeightMap, Render3DPlugin, ThirdPersonCamera3D, averageFPS, drawTextScreen, engineInit,
  gamepadConnected, gamepadIsDown, gamepadStick, gamepadVibrate, gamepadVibrateStop, gamepadWasPressed, hsl, keyDirection, keyIsDown, keyWasPressed, mouseWheel,
  loadGLTF, setGamepadDirectionEmulateStick, gamepadPrimary, postProcessBloom, render3D, vec2, vec3, setShowSplashScreen,
} from 'littlejsengine'
import { TUNING } from './sim/tuning.ts'
import { MAX_HEIGHT, heightAt, heightGrid } from './sim/terrain.ts'

const SEED = Number(new URLSearchParams(location.search).get('seed') ?? 1)
const CHUNK = 96 // metres
const N = 49 // samples per side (2 m)
const VIEW = 3 // chunk radius loaded (7x7); unloaded beyond VIEW+1, so up to 81 are live

const chunks = new Map<string, HeightMap>()
let ship: EngineObject3D
let cam: ThirdPersonCamera3D
let heading = 0
let speed = 0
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
  ship = model.createObject(vec3(0, heightAt(SEED, 0, 0) + 1, 0)) as unknown as EngineObject3D
  cam = new ThirdPersonCamera3D(ship, TUNING.camera.distance, 0.4)
  cam.manualControl = false // we turn it ourselves so vertical look can be inverted (TUNING.camera.invertY)
  updateChunks()
  ;(window as unknown as { __spike: unknown }).__spike = {
    chunks: () => chunks.size,
    fps: () => averageFPS,
    shipPos: () => ship.pos3D,
    rumbleLog: () => rumbleLog,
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
  const stick = gamepadConnected() ? gamepadStick(0) : keyDirection()
  heading -= stick.x * 0.03
  const target = 14
  speed += (target - speed) * 0.02
  ship.rotation3D = vec3(0, heading + Math.PI, 0)
  const dx = -Math.sin(heading) * speed / 60, dz = -Math.cos(heading) * speed / 60
  ship.pos3D = vec3(ship.pos3D.x + dx, heightAt(SEED, ship.pos3D.x + dx, ship.pos3D.z + dz) + 0.2, ship.pos3D.z + dz)
  const look = gamepadStick(1)
  const k = TUNING.camera.stickSpeed / 60
  cam.turn(-look.x * k, (TUNING.camera.invertY ? 1 : -1) * look.y * k)
  // Zoom: D-pad down / '-' / wheel down = out, D-pad up / '=' / wheel up = in (multiplicative, so it feels even).
  const zoomOut = (gamepadIsDown(13) || keyIsDown('Minus') ? 1 : 0) - (gamepadIsDown(12) || keyIsDown('Equal') ? 1 : 0)
  const factor = Math.exp(zoomOut * TUNING.camera.zoomSpeed / 60 + mouseWheel * TUNING.camera.wheelZoom)
  cam.distance = Math.min(TUNING.camera.distanceMax, Math.max(TUNING.camera.distanceMin, cam.distance * factor))
  if (gamepadWasPressed(0) || keyWasPressed('Space')) {
    gamepadVibrate(gamepadPrimary, 300, 0.8, 0.3)
    rumbleLog++
  }
  // Long rumble (Triangle / R) so there is something to stop; Circle / X stops all rumble.
  if (gamepadWasPressed(3) || keyWasPressed('KeyR')) gamepadVibrate(gamepadPrimary, 5000, 0.6, 0.6)
  if (gamepadWasPressed(1) || keyWasPressed('KeyX')) stopRumble()
  updateChunks()
}

function gameRenderPost(): void {
  const lines = [
    `Shifting Sands S0 spike   fps ${averageFPS.toFixed(0)}   chunks ${chunks.size}`,
    `pad ${gamepadConnected() ? 'connected' : 'none'}   rumbles ${rumbleLog}   stops ${stopLog}   camera ${cam.distance.toFixed(0)} m`,
    gamepadConnected() ? 'Cross rumble | Triangle long rumble | Circle STOP | L stick steer | R stick camera | D-pad up/down zoom' : 'arrows steer | Space rumble | R long rumble | X stop | -/= or wheel zoom',
  ]
  lines.forEach((t, i) => drawTextScreen(t, vec2(20, 28 + i * 26), 20, new Color(1, 1, 1), 3, new Color(0, 0, 0), 'left'))
}

setShowSplashScreen(false)
void engineInit(gameInit, gameUpdate, () => {}, () => {}, gameRenderPost, [])
