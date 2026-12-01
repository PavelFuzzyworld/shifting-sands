// Q828: a small cache of ground heights on a coarse grid (bilinear between the corners), PURE. The cannon zones' lines are rebuilt every half metre of a ship's way, each time from ~1,700 height samples; the corners are mostly already known, so a rebuild costs
// interpolation, not terrain evaluations. The ground MOVES (the dunes drift with the sand time, the terrain override changes with the scene), so the cache forgets everything when the seed, the sand time (more than `maxAge` s from the one it was filled at) or the generation changes.
export interface GroundCache {
  /** The ground height at (x, z) for `seed` at sand time `t` and terrain `generation`. */
  at(seed: number, t: number, generation: number, x: number, z: number): number
  /** Forgets every height. */
  clear(): void
  /** How many grid corners are held. */
  size(): number
}
export function createGroundCache(sample: (seed: number, x: number, z: number) => number, cell = 2, maxCells = 30000, maxAge = 2): GroundCache {
  const heights = new Map<number, number>()
  let cSeed = NaN, cT = NaN, cGen = NaN
  const corner = (seed: number, i: number, j: number): number => {
    const key = (i + 32768) * 65536 + (j + 32768)
    let h = heights.get(key)
    if (h === undefined) { if (heights.size > maxCells) heights.clear(); h = sample(seed, i * cell, j * cell); heights.set(key, h) }
    return h
  }
  return {
    at(seed, t, generation, x, z) {
      if (seed !== cSeed || generation !== cGen || !(Math.abs(t - cT) <= maxAge)) { heights.clear(); cSeed = seed; cGen = generation; cT = t }
      const gx = x / cell, gz = z / cell, i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j
      return (corner(seed, i, j) * (1 - u) + corner(seed, i + 1, j) * u) * (1 - v) + (corner(seed, i, j + 1) * (1 - u) + corner(seed, i + 1, j + 1) * u) * v
    },
    clear() { heights.clear(); cSeed = cT = cGen = NaN },
    size: () => heights.size,
  }
}
