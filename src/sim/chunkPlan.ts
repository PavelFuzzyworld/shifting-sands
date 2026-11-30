// Q818: which terrain chunks to build and which to let go, for several stream anchors (the ship, and a far view anchor: src/sim/viewFocus.ts). Pure: no engine, no DOM.
// A chunk is wanted when it lies within `view` chunks (a square) of any anchor; it is let go beyond `view + 1` of EVERY anchor (the old hysteresis). Chunks wanted by a solid
// anchor (the ship) come first and are never held back; the ones only a far anchor wants come after, nearest that anchor first, for the caller to build a few a frame.
import type { StreamAnchor } from './viewFocus.ts'

export interface ChunkMake { cx: number; cz: number; key: string; solid: boolean }
export interface ChunkPlan { make: ChunkMake[]; drop: string[] }

const outside = (c: number, chunk: number, worldSize: number): boolean => c * chunk > worldSize / 2 + chunk || (c + 1) * chunk < -worldSize / 2 - chunk

export function planChunks(have: ReadonlySet<string> | ReadonlyMap<string, unknown>, anchors: readonly StreamAnchor[], view: number, chunk: number, worldSize: number): ChunkPlan {
  const cs = anchors.map((a) => ({ cx: Math.floor(a.x / chunk), cz: Math.floor(a.z / chunk), solid: a.solid }))
  const seen = new Set<string>()
  const near: { cx: number; cz: number; key: string; d: number }[] = [], far: { cx: number; cz: number; key: string; d: number }[] = []
  for (const a of cs)
    for (let dz = -view; dz <= view; dz++)
      for (let dx = -view; dx <= view; dx++) {
        const cx = a.cx + dx, cz = a.cz + dz, key = `${cx},${cz}`
        if (seen.has(key) || have.has(key) || outside(cx, chunk, worldSize) || outside(cz, chunk, worldSize)) continue
        seen.add(key)
        let dSolid = Infinity, dAny = Infinity
        for (const b of cs) { const d = Math.max(Math.abs(cx - b.cx), Math.abs(cz - b.cz)); dAny = Math.min(dAny, d); if (b.solid) dSolid = Math.min(dSolid, d) }
        if (dSolid <= view) near.push({ cx, cz, key, d: Math.min(...cs.filter((b) => b.solid).map((b) => Math.hypot(cx - b.cx, cz - b.cz))) })
        else far.push({ cx, cz, key, d: dAny })
      }
  // (Row by row from the top, as the single-anchor loop built them, is not needed: nearest first is the better order, and the first build of a scene is unbudgeted.)
  near.sort((p, q) => p.d - q.d)
  far.sort((p, q) => p.d - q.d)
  const drop: string[] = []
  for (const key of have.keys()) {
    const [x, z] = key.split(',').map(Number) as [number, number]
    if (!cs.some((a) => Math.abs(x - a.cx) <= view + 1 && Math.abs(z - a.cz) <= view + 1)) drop.push(key)
  }
  return { make: [...near.map((n) => ({ cx: n.cx, cz: n.cz, key: n.key, solid: true })), ...far.map((n) => ({ cx: n.cx, cz: n.cz, key: n.key, solid: false }))], drop }
}
