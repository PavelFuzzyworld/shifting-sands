// Where the villages go (split out of world.ts so islands.ts can place islands around them without an import cycle). Pure.
import { BIOMES, BIOME_COUNT, biomeWeightsAt } from './biomes.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { HOME, houseCount, layoutSeed } from './village.ts'
import { CLASS_TABLE, LEGACY_SPEC, makeSpec, SIZE_CLASSES, type SizeClass, type VillageSpec } from './villageSpec.ts'

/** Badlands terraces (up to 17 m) would leave a village's flat 4 m pad in a pit or on a cliff: no village where badlands weigh in anywhere within the pad and its blend plus the biome fade. */
function nearBadlands(seed: number, cx: number, cz: number, padExtra = 0): boolean {
  const reach = TUNING.village.padRadius + padExtra + TUNING.village.padBlend + TUNING.biome.blur
  const k = BIOMES.indexOf('badlands')
  const w = new Array<number>(BIOME_COUNT).fill(0)
  for (const r of [0, reach / 2, reach])
    for (let a = 0; a < (r === 0 ? 1 : 12); a++)
      if (biomeWeightsAt(seed, cx + Math.cos(a * Math.PI / 6) * r, cz + Math.sin(a * Math.PI / 6) * r, w)[k]! > 0.02) return true
  return false
}

export interface Place { cx: number; cz: number; harbor: readonly [number, number]; spec: VillageSpec }

/** The size classes of `n` other villages, smallest first: the bigger the village, the farther from home (the player grows into the world). */
export function classLadder(n: number): SizeClass[] {
  if (n === 4) return ['M', 'M', 'L', 'XL']
  const ladder: SizeClass[] = ['S', 'M', 'M', 'L', 'XL']
  return Array.from({ length: n }, (_, i) => ladder[n <= 1 ? 1 : Math.min(4, Math.round(i * 4 / (n - 1)))]!)
}

/** Specs for the villages (Q300): the home village is `LEGACY_SPEC` (with its replayed house count); the others take the class ladder by distance from home (one seeded swap of two neighbours), a class stepped down while its wider pad would touch the badlands, and a shape, orientation and house count from `village:spec:<i>`. Own streams only: no other draw moves. */
function assignSpecs(seed: number, pts: { cx: number; cz: number }[]): VillageSpec[] {
  const specs: VillageSpec[] = [{ ...LEGACY_SPEC, houses: houseCount(layoutSeed(seed, 0)) }]
  const order = pts.map((_, i) => i).slice(1).sort((p, q) => Math.hypot(pts[p]!.cx - HOME.cx, pts[p]!.cz - HOME.cz) - Math.hypot(pts[q]!.cx - HOME.cx, pts[q]!.cz - HOME.cz) || p - q)
  const classes = classLadder(order.length)
  if (classes.length > 1) { const k = Math.floor(stream(seed, 'village:spec')() * (classes.length - 1)); [classes[k], classes[k + 1]] = [classes[k + 1]!, classes[k]!] }
  order.forEach((vi, n) => {
    let ci = SIZE_CLASSES.indexOf(classes[n]!)
    for (;; ci--) {
      const size = SIZE_CLASSES[ci]!, rng = stream(seed, 'village:spec:' + vi), shapes = CLASS_TABLE[size].shapes
      const shape = shapes[Math.floor(rng() * shapes.length)]!, along = rng() < 0.5, mirror = rng() < 0.5, houseRoll = rng()
      const spec = makeSpec(size, shape, { along, mirror, houseRoll })
      if (ci === 0 || !nearBadlands(seed, pts[vi]!.cx, pts[vi]!.cz, spec.padExtra)) { specs[vi] = spec; break }
    }
  })
  return specs
}

/** Village centres and harbor directions: home first (fixed), then 4-5 more at least villageSpacing apart, villageMargin inside the edge and clear of the badlands. Harbors face the world centre (open ground, away from the rim), turned by the seed (up to harborSpread / 2 rad). */
export function placeVillages(seed: number): Place[] {
  const W = TUNING.world
  const rng = stream(seed, 'villages')
  const lim = W.size / 2 - W.villageMargin
  const want = W.villageCountMin + Math.floor(rng() * (W.villageCountMax - W.villageCountMin + 1))
  const pts: { cx: number; cz: number; harbor: readonly [number, number] }[] = [{ cx: HOME.cx, cz: HOME.cz, harbor: HOME.harbor }]
  for (let attempt = 0; attempt < 5000 && pts.length < want; attempt++) {
    const cx = (rng() * 2 - 1) * lim, cz = (rng() * 2 - 1) * lim
    if (pts.some((p) => Math.hypot(p.cx - cx, p.cz - cz) < W.villageSpacing)) continue
    if (nearBadlands(seed, cx, cz)) continue
    const d = Math.hypot(cx, cz)
    const a = d > 60 ? Math.atan2(-cz, -cx) + (rng() - 0.5) * W.harborSpread : rng() * Math.PI * 2
    pts.push({ cx, cz, harbor: [Math.cos(a), Math.sin(a)] })
  }
  const specs = assignSpecs(seed, pts)
  return pts.map((p, i) => ({ ...p, spec: specs[i]! }))
}
