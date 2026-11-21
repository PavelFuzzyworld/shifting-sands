// World map view maths (M2 slice 4): the map's pan / zoom state, the world <-> screen transforms, the open / pause state,
// and the per-cell ground colours (built once, cached). Pure: the drawing is src/ui/map.ts.
// Orientation: north (up on screen) is -z, east is +x; a ship heading psi faces (-sin psi, -cos psi), so its arrow needs no flip.
import { BIOMES, BIOME_COUNT, biomeWeightsAt } from './biomes.ts'
import { islandAt } from './islands.ts'
import { riftCarve } from './rifts.ts'
import { outcropWeight } from './outcrops.ts'
import { forestWeight } from './forests.ts'
import { rimRise } from './rim.ts'
import { TUNING } from './tuning.ts'

export interface MapView {
  /** World point (m) in the middle of the screen. */
  cx: number
  cz: number
  /** Multiple of the fit scale (1 = the whole world just fits). */
  zoom: number
}

/** Share of the shorter screen side the whole world takes at zoom 1. */
const FIT = 0.9
/** Pixels per metre at zoom 1 for a w x h screen. */
export const fitScale = (w: number, h: number): number => Math.min(w, h) * FIT / TUNING.world.size
export const scaleOf = (v: MapView, w: number, h: number): number => fitScale(w, h) * v.zoom

export const worldToMap = (v: MapView, w: number, h: number, x: number, z: number): [number, number] => {
  const s = scaleOf(v, w, h)
  return [w / 2 + (x - v.cx) * s, h / 2 + (z - v.cz) * s]
}
export const mapToWorld = (v: MapView, w: number, h: number, sx: number, sy: number): [number, number] => {
  const s = scaleOf(v, w, h)
  return [v.cx + (sx - w / 2) / s, v.cz + (sy - h / 2) / s]
}

/** Keeps the zoom inside its limits and the world on screen: an axis that shows more than the world is pinned to the middle of the screen, else the centre stays within the world's edges.
 *  `w` is the MAP's width: with the legend open that is the screen left of the legend panel (Q370), so the map never runs under it. */
export function clampView(v: MapView, w: number, h: number): MapView {
  v.zoom = Math.min(TUNING.map.zoomMax, Math.max(TUNING.map.zoomMin, v.zoom))
  const s = scaleOf(v, w, h), half = TUNING.world.size / 2
  const fit = (c: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, c)))
  v.cx = fit(v.cx, -half + w / 2 / s, half - w / 2 / s)
  v.cz = fit(v.cz, -half + h / 2 / s, half - h / 2 / s)
  return v
}

/** The view the map opens with: centred on the ship (as far as the world's edges allow). */
export const openView = (x: number, z: number, w: number, h: number, zoom = TUNING.map.zoomOpen): MapView => clampView({ cx: x, cz: z, zoom }, w, h)
/** Pans by a screen-pixel amount (the map follows the finger: positive dx moves the view east). */
export const panView = (v: MapView, w: number, h: number, dxPx: number, dyPx: number): MapView => {
  const s = scaleOf(v, w, h)
  v.cx += dxPx / s
  v.cz += dyPx / s
  return clampView(v, w, h)
}
/** Zooms about the middle of the screen by a factor (> 1 = closer). */
export const zoomView = (v: MapView, w: number, h: number, factor: number): MapView => { v.zoom *= factor; return clampView(v, w, h) }

/** Pause and map state. The map implies pause (the sim, camera and rumble stop). Options toggles pause as before; opening the map remembers whether the game was already paused and closing it returns to that. */
export interface PauseState {
  paused: boolean
  map: boolean
  pausedBeforeMap: boolean
}
export const newPauseState = (): PauseState => ({ paused: false, map: false, pausedBeforeMap: false })
export function toggleMap(s: PauseState): void {
  if (!s.map) { s.pausedBeforeMap = s.paused; s.map = true; s.paused = true } else { s.map = false; s.paused = s.pausedBeforeMap }
}
/** Options / P. With the map open it closes the map and resumes the game (the map is a pause of its own); else it toggles the pause. */
export function togglePause(s: PauseState): void {
  if (s.map) { s.map = false; s.paused = false } else s.paused = !s.paused
}

/** Q449: how strongly each explored cell is inked on the parchment (0..255; 0 for an unexplored cell): the share of explored cells in the 5x5 block round it, so the drawn part fades out over about two cells at its edge, as if the rest was not drawn yet. */
export function exploredFade(bits: Uint8Array, n: number, out?: Uint8Array): Uint8Array {
  const a = out && out.length === n * n ? out : new Uint8Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      if (!bits[k]) { a[k] = 0; continue }
      let c = 0
      for (let dj = -2; dj <= 2; dj++) {
        const jj = j + dj
        if (jj < 0 || jj >= n) { c += 5; continue } // (past the world's edge counts as drawn: the edge stays crisp)
        for (let di = -2; di <= 2; di++) { const ii = i + di; c += ii < 0 || ii >= n ? 1 : bits[jj * n + ii]! }
      }
      a[k] = Math.round(255 * Math.max(0.12, Math.min(1, (c / 25 - 0.25) / 0.6)))
    }
  return a
}

export type Rgb = readonly [number, number, number]
/** Flat map colours of the four biomes (order of BIOMES): dunes sand-orange, flats pale sand, badlands red-brown, green olive; the rim is mixed toward rock. */
/** The fog (unexplored) colour of the world map and the minimap (Q299: one place). */
export const FOG_RGB: Rgb = [0.07, 0.08, 0.1]
export const BIOME_RGB: readonly Rgb[] = [[0.93, 0.68, 0.36], [0.92, 0.83, 0.62], [0.66, 0.29, 0.17], [0.42, 0.55, 0.24]]
export const ROCK_RGB: Rgb = [0.30, 0.22, 0.2]
/** A rift on the maps (Q258; Q564, Pavel 2026-11-21: WHITE, to match the fog that fills it, Q563; was a near-black red-brown scar). */
export const RIFT_RGB: Rgb = [0.93, 0.94, 0.96]
/** A rock village's ground on the maps (Q286): terracotta. */
export const OUTCROP_RGB: Rgb = [0.88, 0.66, 0.55]
/** A forest's floor on the maps (Q289): dark leaf green. */
export const FOREST_RGB: Rgb = [0.1, 0.3, 0.13]
const RIFT_PROBES: readonly (readonly [number, number])[] = [[8, 0], [-8, 0], [0, 8], [0, -8]]
/** Island ground on the map (Q215; no icon, just the colour once explored): green grass, dark forest green (wooded), grey rock, orange sand (spires), bright kit green (mesa). */
export const ISLAND_RGB = { green: [0.3, 0.52, 0.2], wooded: [0.14, 0.33, 0.15], rock: [0.5, 0.46, 0.42], spires: [0.78, 0.5, 0.28], mesa: [0.3, 0.62, 0.48] } as const satisfies Record<string, Rgb>

export interface CellColors {
  seed: number
  n: number
  size: number
  cell: number
  blur: number
  dunesOnly: boolean
  /** r, g, b per cell, row-major. */
  rgb: Float32Array
}
let cached: CellColors | undefined
/** The ground colour of every cell (the biome weights at its centre, rim darkened), built on first use and reused until the seed, sizes or biome blur change. `dunesOnly`: the scene override with plain dunes and no rim. */
export function cellColors(seed: number, dunesOnly = false, size = TUNING.world.size, cell = TUNING.map.cellSize): CellColors {
  const n = Math.ceil(size / cell), blur = TUNING.biome.blur
  const c = cached
  if (c && c.seed === seed && c.n === n && c.size === size && c.cell === cell && c.blur === blur && c.dunesOnly === dunesOnly) return c
  const rgb = new Float32Array(n * n * 3)
  const w = new Array<number>(BIOME_COUNT).fill(0)
  for (let iz = 0; iz < n; iz++)
    for (let ix = 0; ix < n; ix++) {
      const x = (ix + 0.5) * cell - size / 2, z = (iz + 0.5) * cell - size / 2
      let r = 0, g = 0, b = 0
      if (dunesOnly) [r, g, b] = BIOME_RGB[0]!
      else {
        biomeWeightsAt(seed, x, z, w)
        for (let k = 0; k < BIOMES.length; k++) { r += w[k]! * BIOME_RGB[k]![0]; g += w[k]! * BIOME_RGB[k]![1]; b += w[k]! * BIOME_RGB[k]![2] }
        const isl = islandAt(seed, x, z)
        if (isl) { const tint = isl.weight ** 3, c = ISLAND_RGB[isl.kind]; r += (c[0] - r) * tint; g += (c[1] - g) * tint; b += (c[2] - b) * tint }
        // A rift (Q258): the largest carve share at the cell's centre and 4 points 8 m round it whitens the cell (the fog, Q564), so a 20 m cell still shows a thin lip.
        let rs = riftCarve(seed, x, z).share
        for (const [ox, oz] of RIFT_PROBES) rs = Math.max(rs, riftCarve(seed, x + ox, z + oz).share)
        if (rs > 0) { const f = rs * 0.92; r += (RIFT_RGB[0] - r) * f; g += (RIFT_RGB[1] - g) * f; b += (RIFT_RGB[2] - b) * f }
        const ow = outcropWeight(seed, x, z) // a rock village (Q286): terracotta from the base up
        if (ow > 0.05) { const f = Math.min(1, ow * 1.4) * 0.9; r += (OUTCROP_RGB[0] - r) * f; g += (OUTCROP_RGB[1] - g) * f; b += (OUTCROP_RGB[2] - b) * f }
        const fw = forestWeight(seed, x, z) // a forest (Q289): dark leaf green inside the outline
        if (fw > 0.02) { const f = fw * 0.9; r += (FOREST_RGB[0] - r) * f; g += (FOREST_RGB[1] - g) * f; b += (FOREST_RGB[2] - b) * f }
        const rim = Math.min(1, rimRise(x, z) / TUNING.world.rimHeight) * 0.75
        r += (ROCK_RGB[0] - r) * rim; g += (ROCK_RGB[1] - g) * rim; b += (ROCK_RGB[2] - b) * rim
      }
      const o = (iz * n + ix) * 3
      rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b
    }
  cached = { seed, n, size, cell, blur, dunesOnly, rgb }
  return cached
}
