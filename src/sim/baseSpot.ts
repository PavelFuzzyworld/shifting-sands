// Q772 S1 (the pirate base, Pavel 2026-11-29: "a base with cannons"): WHERE the base stands. PURE DATA of the shipped world (seed 1, like BASE_SITE in src/sim/pirateBase.ts, the guard's centre; another seed has no base).
// The guard's centre sits on a badlands terrace 20-40 m west of a rift (x -335..-300 at z 478, about 12 m deep); the named ships' channel of open sand lies east of the rift. The base is built on the nearest ground that is
// flat enough, well clear of the rift's lip and of every village, and within gun range of open water: `baseSpot` searches a `TUNING.base.searchStep` m grid within `searchRadius` m of BASE_SITE (memoized; one search is about 100 ms)
// for the disc whose ground rises and falls least (`spread`, at most `maxSpread` m; BASE_SITE's own terrace is only 8 m high and slopes), ranked by spread plus a small pull toward BASE_SITE. Its `face` is where the gate looks:
// the mean direction of its open-water STAND POINTS (the places 60..80 m out where a ship is within the base's gun reach, at least `standMin` of them), so the gate faces the channel. Pure: no engine, no DOM.
import { riftNear } from './rifts.ts'
import { isOpen } from './routes.ts'
import { BASE_SITE, baseSite } from './pirateBase.ts'
import { getOutcrops } from './outcrops.ts'
import { heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { getWorld } from './world.ts'

export interface BaseSpot {
  /** The middle of the base (world x, z) and the ground's height there (m, at rest: the base lies on badlands, which do not drift). */
  x: number
  z: number
  y: number
  /** The way the gate looks (the world angle, rad: atan2(dz, dx) of the direction out of the base). */
  face: number
  /** How much the ground rises and falls under the base's disc (m). */
  spread: number
  /** Open-water points 60..80 m from the middle, from which a ship is in the base's reach (the first sight and the scenes use them). */
  stand: readonly { x: number; z: number }[]
}

const cache = new Map<string, BaseSpot | undefined>()
/** How many place searches have run (a test checks that the memo holds). */
let searches = 0
export const baseSearches = (): number => searches
const keyOf = (seed: number): string => `${seed}:${JSON.stringify(TUNING.base)}`

/** The open-water stand points round (x, z): 24 directions at 60, 70 and 80 m. */
export function standPoints(seed: number, x: number, z: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = []
  for (const r of [60, 70, 80]) for (let a = 0; a < 24; a++) {
    const px = x + r * Math.cos(a / 24 * Math.PI * 2), pz = z + r * Math.sin(a / 24 * Math.PI * 2)
    if (isOpen(seed, px, pz)) out.push({ x: px, z: pz })
  }
  return out
}

/** The base's place for a seed (memoized; undefined for a seed with no base). */
export function baseSpot(seed: number): BaseSpot | undefined {
  const site = baseSite(seed)
  if (!site) return undefined
  const key = keyOf(seed)
  if (cache.has(key)) return cache.get(key)
  searches++
  const B = TUNING.base, world = getWorld(seed), outcrops = getOutcrops(seed)
  let best: BaseSpot | undefined, bestScore = Infinity
  for (let x = BASE_SITE.x - B.searchRadius; x <= BASE_SITE.x + B.searchRadius; x += B.searchStep) for (let z = BASE_SITE.z - B.searchRadius; z <= BASE_SITE.z + B.searchRadius; z += B.searchStep) {
    const d = Math.hypot(x - BASE_SITE.x, z - BASE_SITE.z)
    if (d > B.searchRadius) continue
    let lo = Infinity, hi = -Infinity, ok = true
    for (const r of [0, 7, 14, B.footprint]) {
      const n = r ? 12 : 1
      for (let a = 0; a < n && ok; a++) {
        const px = x + r * Math.cos(a / n * Math.PI * 2), pz = z + r * Math.sin(a / n * Math.PI * 2), h = heightAtRest(seed, px, pz)
        if (h < lo) lo = h
        if (h > hi) hi = h
        ok = !isOpen(seed, px, pz) && !riftNear(seed, px, pz, r === B.footprint ? 4 : B.riftClear)
      }
      if (!ok) break
    }
    if (!ok || hi - lo > B.maxSpread) continue
    const spread = hi - lo, score = spread + d / 30
    if (score >= bestScore) continue // (the cheap tests first: the stand points and the villages only for a better place)
    if (world.villages.some((v) => Math.hypot(v.village.cx - x, v.village.cz - z) < 90) || outcrops.some((o) => Math.hypot(o.x - x, o.z - z) < 80)) continue
    const stand = standPoints(seed, x, z)
    if (stand.length < B.standMin) continue
    best = { x, z, y: heightAtRest(seed, x, z), face: Math.atan2(stand.reduce((s, p) => s + (p.z - z), 0), stand.reduce((s, p) => s + (p.x - x), 0)), spread, stand }
    bestScore = score
  }
  cache.set(key, best)
  return best
}
