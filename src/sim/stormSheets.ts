// Q558 S1 (Pavel, 2026-11-27: "blowing sand streaks"): the sheets of blown sand inside a dust storm, pure (no engine, no DOM). A fixed field of streaks round the camera, each `sheetLen` m long, lying along the wind
// (flat, a little above and below the camera's height), born sheetNear..sheetFar (4..16) m from the camera, flying with the wind at `sheetSpeed` m/s and gone after its short life. As with the motes (src/sim/dustMoteLife.ts) every streak moves
// by the wind of THIS frame, so a wind turn bends new streaks and never throws old ones backwards. The count and the alpha follow the storm's strength; the drawing is src/render/stormSheets.ts.
import { TUNING } from './tuning.ts'

export interface SheetField {
  readonly n: number
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array
  readonly age: Float32Array; readonly life: Float32Array
  /** 0.6..1.4 times the storm's sheetSpeed, and 0.5..1 times its length. */
  readonly speed: Float32Array; readonly len: Float32Array
}

/** Alpha share 0..1 of a streak of this age and life: a quick rise, a long fall (a sine hump skewed early); 0 at birth and death. */
export function sheetAlpha(age: number, life: number): number {
  if (!(life > 0) || age <= 0 || age >= life) return 0
  const t = age / life
  return Math.sin(Math.PI * t) * (1 - 0.4 * t)
}

/** How many of `n` streaks are drawn at strength `s` (0..1) with the quality ladder's `scale`: none below 0.05, else sheets x s x scale, at most n. */
export const sheetCount = (n: number, s: number, scale: number): number => (s < 0.05 ? 0 : Math.min(n, Math.floor(TUNING.stormLook.sheets * s * scale)))

function respawn(f: SheetField, i: number, camX: number, camY: number, camZ: number, r: () => number, randomAge: boolean): void {
  const K = TUNING.stormLook, a = r() * Math.PI * 2, d = K.sheetNear + (K.sheetFar - K.sheetNear) * Math.sqrt(r())
  f.x[i] = camX + Math.cos(a) * d
  f.z[i] = camZ + Math.sin(a) * d
  f.y[i] = camY + (r() - 0.55) * 7 // from about 4 m under the camera to 3 m over it
  f.life[i] = K.sheetLifeMin + (K.sheetLifeMax - K.sheetLifeMin) * r()
  f.age[i] = randomAge ? r() * f.life[i]! : 0
  f.speed[i] = 0.6 + 0.8 * r()
  f.len[i] = 0.5 + 0.5 * r()
}

/** A field of `n` streaks spread round the camera at random points of their lives. */
export function createSheetField(n: number, camX: number, camY: number, camZ: number, r: () => number): SheetField {
  const f: SheetField = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), age: new Float32Array(n), life: new Float32Array(n), speed: new Float32Array(n), len: new Float32Array(n) }
  for (let i = 0; i < n; i++) respawn(f, i, camX, camY, camZ, r, true)
  return f
}

/** One step for the first `count` streaks: age them, fly them with this frame's wind (unit windX, windZ), respawn the dead and the ones left more than sheetFar + 6 m behind the camera. */
export function stepSheets(f: SheetField, count: number, dt: number, camX: number, camY: number, camZ: number, windX: number, windZ: number, r: () => number): void {
  const K = TUNING.stormLook, far = K.sheetFar + 6
  for (let i = 0; i < Math.min(count, f.n); i++) {
    const age = f.age[i]! + dt
    if (age >= f.life[i]! || Math.hypot(f.x[i]! - camX, f.z[i]! - camZ) > far) { respawn(f, i, camX, camY, camZ, r, false); continue }
    f.age[i] = age
    const v = K.sheetSpeed * f.speed[i]!
    f.x[i] = f.x[i]! + windX * v * dt
    f.z[i] = f.z[i]! + windZ * v * dt
  }
}
