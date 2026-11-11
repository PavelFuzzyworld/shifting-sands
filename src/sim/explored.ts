// Fog of war for the world map (M2 slice 4): the bounded world cut into square cells (TUNING.map.cellSize), each either
// explored (the ship has been within TUNING.map.revealRadius of its centre) or not, plus the (de)serialising of the saved
// progress (explored cells + discovered villages). Pure: no engine, no DOM; the storage itself is src/mapStore.ts.
import { TUNING } from './tuning.ts'

export interface Explored {
  /** Cells per side. */
  n: number
  /** Cell size and world size (m) the grid was made for. */
  cell: number
  size: number
  /** n * n flags, row-major (z rows, x fastest): 1 = explored. */
  bits: Uint8Array
}

export function newExplored(size = TUNING.world.size, cell = TUNING.map.cellSize): Explored {
  const n = Math.ceil(size / cell)
  return { n, cell, size, bits: new Uint8Array(n * n) }
}

/** Index of the cell containing (x, z), or -1 outside the world. */
export function cellIndex(e: Explored, x: number, z: number): number {
  const ix = Math.floor((x + e.size / 2) / e.cell), iz = Math.floor((z + e.size / 2) / e.cell)
  return ix < 0 || iz < 0 || ix >= e.n || iz >= e.n ? -1 : iz * e.n + ix
}

/** World coordinates of the centre of cell (ix, iz). */
export const cellCentre = (e: Explored, ix: number, iz: number): [number, number] => [(ix + 0.5) * e.cell - e.size / 2, (iz + 0.5) * e.cell - e.size / 2]

/** Marks every cell whose centre is within `radius` of (x, z) as explored; returns how many were new (0 = nothing changed, safe to call every tick). */
export function reveal(e: Explored, x: number, z: number, radius = TUNING.map.revealRadius): number {
  const half = e.size / 2
  const x0 = Math.max(0, Math.floor((x - radius + half) / e.cell)), x1 = Math.min(e.n - 1, Math.floor((x + radius + half) / e.cell))
  const z0 = Math.max(0, Math.floor((z - radius + half) / e.cell)), z1 = Math.min(e.n - 1, Math.floor((z + radius + half) / e.cell))
  let fresh = 0
  for (let iz = z0; iz <= z1; iz++)
    for (let ix = x0; ix <= x1; ix++) {
      const [cx, cz] = cellCentre(e, ix, iz)
      const i = iz * e.n + ix
      if (!e.bits[i] && (cx - x) ** 2 + (cz - z) ** 2 <= radius * radius) { e.bits[i] = 1; fresh++ }
    }
  return fresh
}

/** Reveals along a polyline (a recorded or scripted voyage), a circle every `step` metres. Returns the number of new cells. */
export function revealAlong(e: Explored, pts: readonly (readonly [number, number])[], radius = TUNING.map.revealRadius, step = e.cell / 2): number {
  let fresh = 0
  pts.forEach(([x, z], k) => {
    fresh += reveal(e, x, z, radius)
    if (k === 0) return
    const [px, pz] = pts[k - 1]!
    const len = Math.hypot(x - px, z - pz)
    for (let d = step; d < len; d += step) fresh += reveal(e, px + (x - px) * d / len, pz + (z - pz) * d / len, radius)
  })
  return fresh
}

export const isExplored = (e: Explored, ix: number, iz: number): boolean => ix >= 0 && iz >= 0 && ix < e.n && iz < e.n && e.bits[iz * e.n + ix] === 1

export function exploredCount(e: Explored): number {
  let c = 0
  for (let i = 0; i < e.bits.length; i++) c += e.bits[i]!
  return c
}

/** Explored cells as a hex string, 4 cells per digit. */
export function serializeExplored(e: Explored): string {
  let out = ''
  for (let i = 0; i < e.bits.length; i += 4)
    out += ((e.bits[i]! << 3) | ((e.bits[i + 1] ?? 0) << 2) | ((e.bits[i + 2] ?? 0) << 1) | (e.bits[i + 3] ?? 0)).toString(16)
  return out
}

/** Reads `serializeExplored`'s output for a grid of this world and cell size; undefined if it is not a string of the right length and digits (garbage, or saved with other sizes). */
export function deserializeExplored(s: unknown, size = TUNING.world.size, cell = TUNING.map.cellSize): Explored | undefined {
  const e = newExplored(size, cell)
  if (typeof s !== 'string' || s.length !== Math.ceil(e.bits.length / 4) || !/^[0-9a-f]*$/.test(s)) return undefined
  for (let i = 0; i < s.length; i++) {
    const v = parseInt(s[i]!, 16)
    for (let k = 0; k < 4; k++) if (i * 4 + k < e.bits.length) e.bits[i * 4 + k] = (v >> (3 - k)) & 1
  }
  return e
}

export interface Progress {
  /** Indices of the discovered villages. */
  found: number[]
  explored: Explored
}

export const progressKey = (seed: number): string => `shifting-sands:map:v1:seed${seed}`

export const encodeProgress = (p: Progress): string => JSON.stringify({ v: 1, found: p.found, explored: serializeExplored(p.explored) })

/** Reads a saved progress for a world with `villageCount` villages; anything malformed, or saved for another world / cell size, gives undefined (the caller starts fresh). Village indices that do not exist are dropped. */
export function decodeProgress(raw: unknown, villageCount: number, size = TUNING.world.size, cell = TUNING.map.cellSize): Progress | undefined {
  if (typeof raw !== 'string') return undefined
  let o: unknown
  try { o = JSON.parse(raw) } catch { return undefined }
  if (typeof o !== 'object' || o === null) return undefined
  const { v, found, explored } = o as { v?: unknown; found?: unknown; explored?: unknown }
  if (v !== 1 || !Array.isArray(found)) return undefined
  const grid = deserializeExplored(explored, size, cell)
  if (!grid) return undefined
  const ok = [...new Set(found.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < villageCount))]
  return { found: ok, explored: grid }
}
