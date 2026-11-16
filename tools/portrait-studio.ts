// DEV ONLY: renders ONE town character (?model=chars/character-male-a) in its idle pose, from the front, 3/4 length, lit by a soft key + fill, on a flat backdrop.
// tools/bake-portraits.mjs drives it with headless Chrome and screenshots the canvas into public/assets/portraits/<name>.png. Overrides for tuning: &yaw= &pitch= &dist= &fov= &ty= (target height, m).
import { Color, EngineObject3D, Render3DPlugin, engineInit, loadGLTF, render3D, setCanvasClearColor, setCanvasFixedSize, setDebugWatermark, setShowSplashScreen, vec2, vec3 } from 'littlejsengine'

const q = new URLSearchParams(location.search), num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d)
const model = q.get('model') ?? 'chars/character-male-a'
/** The portrait backdrop (the flat colour the baked images carry; the village menu frames it with a dark brown inset). */
const BACKDROP = new Color(0.78, 0.66, 0.48)
const W = num('w', 160), H = num('h', 200)
const w = window as unknown as { __ready?: boolean; __pose?: (clip: string, t: number) => void; __dur?: (clip: string) => number }

setShowSplashScreen(false); setDebugWatermark(false)
setCanvasFixedSize(vec2(W, H))
setCanvasClearColor(BACKDROP)
void engineInit(async () => {
  new Render3DPlugin()
  render3D.shadows = false
  render3D.fogEnd = 0
  render3D.sunDirection = vec3(-0.45, 0.55, -0.7) // toward the sun: front (the character faces the camera at -Z... tuned by looking), upper left
  render3D.sunColor = new Color(1, 0.94, 0.86).scale(0.85)
  render3D.ambientColor = new Color(0.62, 0.66, 0.74)
  render3D.ambientGroundColor = new Color(0.45, 0.4, 0.34)
  const m = await loadGLTF(`${import.meta.env.BASE_URL}assets/models/${model}.glb`)
  const obj = m.createObject(vec3(0, 0, 0)) as EngineObject3D & { play: (n: string, loop?: boolean, speed?: number, blend?: number) => void }
  obj.scale3D = vec3(1, 1, 1)
  obj.play('idle', true)
  const anims = (m as unknown as { animations: { name: string; duration: number }[] }).animations
  w.__dur = (clip) => anims.find((a) => a.name === clip)?.duration ?? 0
  // Freeze the pose at `t` seconds into `clip` (the baker steps through it frame by frame).
  w.__pose = (clip, t) => { obj.play(clip, false); const o = obj as unknown as { animationTime: number; animationPlaying: boolean; animationSpeed: number; animationLoop: boolean }; o.animationTime = t; o.animationPlaying = true; o.animationSpeed = 0; o.animationLoop = false }
  const fov = num('fov', 28) * Math.PI / 180
  render3D.camera.fov = fov
  render3D.camera.orbit(vec3(0, num('ty', 0.42), 0), num('dist', 1.6), num('yaw', 0), num('pitch', 0.06))
  w.__ready = true
}, () => {}, () => {}, () => {}, () => {}, [])
