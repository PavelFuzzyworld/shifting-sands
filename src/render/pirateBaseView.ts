// Q772 S1: the pirate base's view. ONE instanced set per model (the base's ~60 pieces are about a dozen draw calls), built once when the world is built (free sailing, or a scene that asks for it: never Utopia), from
// src/sim/baseLayout.ts. Every piece stands on its place or (in `fallen`, or all of them after the base is destroyed: its ruins) lies where it fell (`fallenPose`). The sets join the storm mask like every prop set (the base stands
// inside the south-west storm: from outside a full storm hides it). Later slices move single pieces (a crumbling tower) through `setFallen`.
import { basePieces, basePlacements, fallenPose, ruinTint } from '../sim/baseLayout.ts'
import type { Placed } from '../sim/village.ts'
import { buildPropSets, type PropSets } from './propSets.ts'
import type { Catalog } from './modelCatalog.ts'

export interface PirateBaseView {
  /** The prop sets (the storm mask runs over them: src/main.ts `maskedSets`). */
  readonly ps: PropSets
  /** How many pieces the base has and how many draw calls (one per model) they take. */
  readonly pieces: number
  readonly draws: number
  /** Stands every piece on its place except those in `fallen` (or all of them with 'all'), which lie where they fell. */
  setFallen(fallen: readonly number[] | 'all'): void
  /** Q772 S4: draws piece `i` at a pose of its own (in the air, falling: src/sim/pieceFall.ts); `restPiece` lays it where it fell for good. */
  placePiece(i: number, pose: { x: number; y: number; z: number; yaw: number; tilt: number }): void
  restPiece(i: number): void
  destroy(): void
}

export function buildPirateBaseView(catalog: Catalog, seed: number, fallen: readonly number[] | 'all' = []): PirateBaseView | undefined {
  const pieces = basePieces(seed)
  if (!pieces.length) return undefined
  const placed: Placed[] = basePlacements(seed, fallen), ps = buildPropSets(catalog, placed)
  return {
    ps, pieces: pieces.length, draws: ps.sets.length,
    setFallen(next) {
      const down = next === 'all' ? undefined : new Set(next)
      pieces.forEach((p, i) => {
        const rest = !down || down.has(i) ? fallenPose(seed, i) : undefined
        if (rest) { ps.place(placed[i]!, rest.x, rest.y, rest.z, rest.yaw, 1, rest.tilt); ps.recolor(placed[i]!, ruinTint(seed, i)) }
        else { ps.place(placed[i]!, p.x, p.y, p.z, p.yaw, 1, 0); ps.recolor(placed[i]!, undefined) }
      })
    },
    placePiece(i, q) { const p = placed[i]; if (p) ps.place(p, q.x, q.y, q.z, q.yaw, 1, q.tilt) },
    restPiece(i) { const p = placed[i], rest = fallenPose(seed, i); if (p && rest) { ps.place(p, rest.x, rest.y, rest.z, rest.yaw, 1, rest.tilt); ps.recolor(p, ruinTint(seed, i)) } },
    destroy() { ps.destroy() },
  }
}
