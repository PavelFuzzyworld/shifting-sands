// Wall torches (Q484, Q486): every entrance of a village has a torch on each side of it, on the wall's outside face: a plate fixed to the wall (the bracket), a short stick leaning out and up from it, and
// a pitch-black head at its tip where the flame burns (the flame itself is a village lantern point: src/render/lanterns.ts, src/render/torches.ts). The points come from `Village.lanterns` (the ones with a `stick`: src/sim/village.ts);
// the game hands the alive villages' points over whenever that set changes. Plain engine meshes (a box and two cylinders each): no model, nothing to load. They are not lit by day or night differently: a torch is a torch.
import { EngineObject3D, buildBox, buildCylinder, hsl, vec3 } from 'littlejsengine'

export interface TorchPoint { x: number; y: number; z: number; stick?: { x: number; y: number; z: number } }

const WOOD = hsl(0.07, 0.4, 0.2), IRON = hsl(0.6, 0.08, 0.14), PITCH = hsl(0.08, 0.3, 0.07)
const STICK_W = 0.13, HEAD_W = 0.24, HEAD_H = 0.32
/** How far (m) the stick's tip is above the flame point (the flame burns 0.4 m above the point: it starts at the head's top). */
const TIP = 0.3
let objs: EngineObject3D[] = []
/** Q760: each torch's parts with their own scales, and where it stands (a torch inside a storm is not drawn, like the wall it hangs on). */
let torches: { x: number; z: number; parts: { o: EngineObject3D; scale: ReturnType<typeof vec3> }[]; hidden: boolean }[] = []
/** The three meshes, built once and shared by every torch (the stick is one metre long: each torch scales it to its length). */
let meshes: { stick: ReturnType<typeof buildCylinder>; plate: ReturnType<typeof buildBox>; head: ReturnType<typeof buildCylinder> } | undefined

/** Replaces the torches drawn: one per point that has a `stick` (call with [] to clear). */
export function setWallTorches(points: readonly TorchPoint[]): void {
  for (const o of objs) o.destroy()
  objs = []
  torches = []
  meshes ??= { stick: buildCylinder(STICK_W, 1, 6), plate: buildBox(vec3(0.36, 0.36, 0.12)), head: buildCylinder(HEAD_W, HEAD_H, 8) }
  for (const p of points) {
    const s = p.stick
    if (!s) continue
    const dx = p.x - s.x, dy = p.y + TIP - s.y, dz = p.z - s.z, len = Math.hypot(dx, dy, dz) || 1
    const yaw = Math.atan2(dx, dz), tilt = Math.acos(dy / len) // (a vertical cylinder turned by `tilt` about X and then by `yaw` about Y: Euler order Y X Z)
    const stick = new EngineObject3D(vec3(s.x + dx / 2, s.y + dy / 2, s.z + dz / 2), meshes.stick, undefined, WOOD)
    stick.scale3D = vec3(1, len, 1)
    stick.rotation3D = vec3(tilt, yaw, 0)
    const plate = new EngineObject3D(vec3(s.x + Math.sin(yaw) * 0.04, s.y, s.z + Math.cos(yaw) * 0.04), meshes.plate, undefined, IRON)
    plate.rotation3D = vec3(0, yaw, 0)
    const head = new EngineObject3D(vec3(p.x, p.y + TIP - HEAD_H / 2, p.z), meshes.head, undefined, PITCH)
    objs.push(stick, plate, head)
    torches.push({ x: p.x, z: p.z, parts: [stick, plate, head].map((o) => ({ o, scale: o.scale3D })), hidden: false })
  }
}

/** For tests / debugging: how many parts are standing. */
export const wallTorchParts = (): number => objs.length

/** Q760: hides the torches `hidden` says stand inside a storm (scaled to nothing) and shows the rest again. Returns how many are hidden. */
export function maskWallTorches(hidden: (x: number, z: number) => boolean): number {
  let n = 0
  for (const t of torches) {
    const want = hidden(t.x, t.z)
    if (want !== t.hidden) { t.hidden = want; for (const q of t.parts) q.o.scale3D = want ? vec3(0, 0, 0) : q.scale }
    if (want) n++
  }
  return n
}
