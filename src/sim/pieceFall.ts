// Q772 S4: a piece of a building falling (the pirate base crumbling; S5's whole-base collapse reuses it with `wait` staggers). Pure: no engine, no DOM; src/main.ts poses the pieces (src/render/pirateBaseView.ts `placePiece`).
// `fallPose(u, from, to)` is the flight (ease-in gravity, the tilt tipping late, a small spin); `Falls` holds the pieces in the air (at most `FALL.max` at once: the rest wait their turn) and `stepFalls` moves them.
import type { PiecePose } from './lighthouses.ts'

/** Seconds a piece takes to fall, the most pieces falling at once (more wait in line), and how far (rad) a piece turns on its way. */
export const FALL = { time: 1.1, max: 6, spin: 0.35 } as const

const turn = (from: number, to: number): number => { let d = (to - from) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; return d }

/** A piece `u` (0..1) of the way from where it stood (`from`) to where it lies (`to`): height by gravity (u squared), sideways a little ahead of that, the tilt tipping over late, a small extra spin that is gone at both ends. u 0 and 1 are exactly the two poses. */
export function fallPose(u: number, from: PiecePose, to: PiecePose): PiecePose {
  if (u <= 0) return { ...from }
  if (u >= 1) return { ...to }
  const g = u * u, side = 1 - (1 - u) * (1 - u) * (1 - u), tip = u * u * u
  return { x: from.x + (to.x - from.x) * side, z: from.z + (to.z - from.z) * side, y: from.y + (to.y - from.y) * g, yaw: from.yaw + turn(from.yaw, to.yaw) * u + FALL.spin * Math.sin(Math.PI * u), tilt: from.tilt + (to.tilt - from.tilt) * tip }
}

export interface FallItem { id: number; from: PiecePose; to: PiecePose; /** Seconds before it may start (a stagger). */ wait: number; /** Seconds in the air so far. */ t: number }
export interface Falls { active: FallItem[]; queue: FallItem[] }
export const newFalls = (): Falls => ({ active: [], queue: [] })
/** Puts a piece in line to fall after `wait` s (it stays where it stands until it starts). */
export function startFall(F: Falls, id: number, from: PiecePose, to: PiecePose, wait = 0): void { F.queue.push({ id, from, to, wait: Math.max(0, wait), t: 0 }) }
/** Nothing in the air or waiting. */
export const fallsIdle = (F: Falls): boolean => F.active.length === 0 && F.queue.length === 0

/** Moves every piece on by `dt` (at most `max` in the air at once: `FALL.max` for a crumbling base, TUNING.ending.fallMax for S5's collapse): the poses to draw now (the ones that just landed at their final pose) and which ones landed (their pose is where the dust and the knock go). */
export function stepFalls(F: Falls, dt: number, max: number = FALL.max): { poses: { id: number; pose: PiecePose }[]; landed: { id: number; pose: PiecePose }[] } {
  for (const q of F.queue) q.wait -= dt
  for (let i = 0; i < F.queue.length && F.active.length < max;) {
    const q = F.queue[i]!
    if (q.wait <= 0) { F.queue.splice(i, 1); F.active.push(q) } else i++
  }
  const poses: { id: number; pose: PiecePose }[] = [], landed: { id: number; pose: PiecePose }[] = [], keep: FallItem[] = []
  for (const a of F.active) {
    a.t += dt
    const u = Math.min(1, a.t / FALL.time), pose = fallPose(u, a.from, a.to)
    poses.push({ id: a.id, pose })
    if (u >= 1) landed.push({ id: a.id, pose }); else keep.push(a)
  }
  F.active = keep
  return { poses, landed }
}
