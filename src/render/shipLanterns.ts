// The ship's three lanterns (Q216): three short wooden posts on the deck's centre line (bow, middle, stern), each topped with a glow billboard and a real warm Light3D
// (LIGHT_SLOTS_SHIP = 3 of the engine's 8 slots). They follow the ship's position, heading, pitch and roll. Mode and fade logic: src/sim/shipLanterns.ts.
import { Color, EngineObject3D, Light3D, buildCylinder, hsl, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { LIGHT_SLOTS_SHIP } from '../sim/lanternLights.ts'
import { lanternFlicker, shipPoint, shipLanternPositions, stepLanternLevel, targetLanternLevel, type LanternMode, type LanternMount, type ShipPose } from '../sim/shipLanterns.ts'
import { glowTexture } from './sky.ts'
import { submitTorches } from './torches.ts'

const WARM = hsl(0.09, 0.9, 0.6)
const WOOD = hsl(0.07, 0.4, 0.22)
let lights: Light3D[] = []
let posts: EngineObject3D[] = []
let level = 0
let snapNext = false
let hidden = false // Q678: the own boat is hidden (the spyglass): the posts are parked; the lights and (not drawn by the caller) the glows are the game's to keep or not
let flameOut = false // (Pavel 2026-11-25: the flames alone go out for the spyglass's whole flight, the posts stay with the hull)
let simClock = 0 // seconds the flicker has run
let flames: LanternMount[] = []
const posTmp = vec3(), colTmp = new Color(1, 0.62, 0.28, 1) // scratch, reused every frame

/** Call every frame (also while paused, with dt 0: the brightness then jumps to its target) with the ship's pose, the mode, the night factor and the frame time. Moves the posts and lights and fades the brightness. */
export function updateShipLanterns(pose: ShipPose, mode: LanternMode, night: number, dt: number, small?: { bow: number; deck: number; light: number; post?: number }, shipMounts?: readonly { bow: number; deck: number }[]): void {
  const L = TUNING.shipLantern
  const mounts: readonly { bow: number; deck: number; post?: number }[] = small ? [{ bow: small.bow, deck: small.deck, ...(small.post !== undefined ? { post: small.post } : {}) }] : shipMounts ?? L.mounts // (Q374 / Q403: the dinghy and the sailboat have one small lantern: TUNING.dinghy.lantern / TUNING.sailboat.lantern)
  const share = small ? small.light : 1
  const target = targetLanternLevel(mode, night)
  level = dt > 0 && !snapNext ? stepLanternLevel(level, target, dt) : target // paused (dt 0) or just reset: no fade, so a menu change or a time scrub shows at once
  snapNext = false
  while (lights.length < LIGHT_SLOTS_SHIP) lights.push(new Light3D(vec3(0, 0, 0), L.lightRadius, WARM, 0))
  while (posts.length < L.mounts.length) posts.push(new EngineObject3D(vec3(0, 0, 0), buildCylinder(0.14, L.post, 6), undefined, WOOD))
  flames = shipLanternPositions(pose, mounts)
  for (let i = mounts.length; i < L.mounts.length; i++) { lights[i]!.intensity = 0; posts[i]!.pos3D = vec3(0, -1000, 0) } // (the lanterns the vessel does not have)
  flames.forEach((f, i) => {
    const light = lights[i]!
    light.pos3D = vec3(f.x, f.y, f.z)
    light.radius = L.lightRadius * share
    light.intensity = L.lightIntensity * share * level * lanternFlicker(simClock, i * 2.1)
    // The post stands under the flame, tilting with the ship (shipPoint gives its centre; the post turns by the same angles as the model).
    if (mounts[i]!.post === 0) { posts[i]!.pos3D = vec3(0, -1000, 0); return } // (no post: the mast holds the flame)
    const c = shipPoint(pose, mounts[i]!.bow, 0, mounts[i]!.deck + L.post / 2)
    posts[i]!.pos3D = vec3(c.x, c.y, c.z)
    posts[i]!.rotation3D = vec3(-pose.pitch, pose.heading + Math.PI, pose.roll)
    if (hidden) posts[i]!.pos3D = vec3(0, -1000, 0)
  })
  submitTorches('ship', flames, hidden || flameOut ? 0 : level, 0.1) // (Q678: the own boat is hidden: no flame at the masthead eye either; or the flame alone is out)
  simClock += dt
}

/** Q678: hides (or brings back) the lantern posts, with the rest of the player's own boat while the spyglass is open. Takes effect at the next update. */
export const setShipLanternsHidden = (on: boolean): void => { hidden = on }
/** Pavel 2026-11-25: puts the lanterns' FLAMES out (or lights them again) while the posts stay: the first thing off as the spyglass's flight up starts, the last on as its flight down ends. Takes effect at the next update. */
export const setShipFlamesOut = (on: boolean): void => { flameOut = on }

/** A scene change: the next update takes the new target at once instead of fading from the old scene. */
export const resetShipLanterns = (): void => { snapNext = true }

/** Draw the three glows (call from render3D.onRenderTransparent). */
export function drawShipLanterns(glowShare = 1): void {
  if (level <= 0.001) return
  const tex = glowTexture()
  if (!tex) return
  const size = vec2(TUNING.shipLantern.glowSize * glowShare)
  const was = render3D.additive
  render3D.additive = true
  try {
    flames.forEach((f, i) => {
      colTmp.a = level * lanternFlicker(simClock, i * 2.1)
      posTmp.set(f.x, f.y + 0.15, f.z)
      render3D.drawBillboard(posTmp, size, tex, colTmp)
    })
  } finally {
    render3D.additive = was
  }
}

/** For tests / debugging: the ship lights' brightness 0..1 and how many real lights are on. */
export const shipLanternLevel = (): number => level
export const shipLightsOn = (): number => { let n = 0; for (const l of lights) if (l.intensity > 0) n++; return n }
