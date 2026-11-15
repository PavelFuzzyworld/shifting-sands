// Jump watch: a general detector for things that teleport. Every visible mover (ghost, ships, trains, animals ...) is `observe`d once per frame with its position, the frame's dt and its own top
// speed; a displacement larger than max(vmax x dt x K, slack) is a JUMP, unless the id was just `respawn`ed (a legitimate relocation), is seen for the first time, or the watch was `reset` (scene
// change, time scrub, map-dock). A jump with its start or end within TUNING.jumpWatch.viewRange of the camera is `inView`: those are the harmful ones (Pavel saw the ghost pop in 2026-11-14). Pure.
import { TUNING } from './tuning.ts'

export interface Jump { id: string; from: { x: number; z: number }; to: { x: number; z: number }; dist: number; dt: number; atTime: number; inView: boolean }
export interface JumpWatch {
  /** Reports one position of `id`; returns the jump if this observation was one. `opts.view`: the camera / player place (for `inView`); `opts.time`: a clock value to log. */
  observe(id: string, x: number, z: number, dt: number, vmax: number, opts?: { view?: { x: number; z: number }; time?: number; k?: number; slack?: number }): Jump | undefined
  /** The next observation of `id` is a legitimate relocation (no jump; it is just remembered). */
  respawn(id: string): void
  /** Forgets every position (scene / world change, teleport, time scrub): the next sight of each id is a first sight. */
  reset(): void
  /** The last jumps, oldest first. */
  log(): readonly Jump[]
  /** Counts: all jumps seen, and the ones in view. */
  counts(): { total: number; inView: number }
}

export function createJumpWatch(keep: number = TUNING.jumpWatch.keep): JumpWatch {
  const last = new Map<string, { x: number; z: number }>(), skip = new Set<string>(), jumps: Jump[] = []
  let total = 0, inViewN = 0
  return {
    observe(id, x, z, dt, vmax, opts) {
      const prev = last.get(id)
      last.set(id, { x, z })
      if (skip.delete(id) || !prev) return undefined
      const J = TUNING.jumpWatch, dist = Math.hypot(x - prev.x, z - prev.z)
      if (dist <= Math.max(vmax * dt * (opts?.k ?? J.k), opts?.slack ?? J.slack)) return undefined
      const v = opts?.view, near = (p: { x: number; z: number }): boolean => !!v && Math.hypot(p.x - v.x, p.z - v.z) <= J.viewRange
      const jump: Jump = { id, from: { x: prev.x, z: prev.z }, to: { x, z }, dist, dt, atTime: opts?.time ?? 0, inView: near(prev) || near({ x, z }) }
      total++
      if (jump.inView) inViewN++
      jumps.push(jump)
      if (jumps.length > keep) jumps.shift()
      return jump
    },
    respawn(id) { skip.add(id) },
    reset() { last.clear(); skip.clear() },
    log: () => jumps,
    counts: () => ({ total, inView: inViewN }),
  }
}
