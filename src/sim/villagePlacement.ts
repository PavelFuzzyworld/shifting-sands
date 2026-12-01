// Where the villages go (split out of world.ts so islands.ts can place islands around them without an import cycle). Pure.
import { BIOMES, BIOME_COUNT, biomeWeightsAt } from './biomes.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { HOME } from './village.ts'
import { CLASS_TABLE, makeSpec, SIZE_CLASSES, type SizeClass, type VillageSpec } from './villageSpec.ts'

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

/** The size classes of `n` other villages (Q303, Pavel 2026-11-15: one village of EACH size before any repeats; Q821: the home village is now a medium, but the OTHERS keep the classes they had (XS, M, L, XL; no S), so only the home's layout moved): a seeded shuffle (Fisher-Yates from the 'village:spec' stream) of XS, M, L and XL (the S is left out: before Q821 the home village was the S, `LEGACY_SPEC`; it is a medium now, but the others kept their classes, so the S stays out); if more are needed (a sixth village) the next round is a shuffle of all five classes, so the extra is any size. Deterministic per seed. */
export function classCycle(seed: number, n: number): SizeClass[] {
  const rng = stream(seed, 'village:spec')
  const shuffle = (a: SizeClass[]): SizeClass[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!] } return a }
  const out = shuffle(SIZE_CLASSES.filter((c) => c !== 'S'))
  while (out.length < n) out.push(...shuffle([...SIZE_CLASSES]))
  return out.slice(0, n)
}

/** Q821 (Pavel 2026-11-30: "making the home village bigger ... MEDIUM, 2-3 docks"): the home village is a MEDIUM (`DOCKS_BY_SIZE.M` = 2 docks), its shape and house count drawn from the seed (the 'village:spec:0' stream). The legacy 28 m square (`LEGACY_SPEC`, today's S) stays the default of `layoutVillage` for the layout tests and the old scenes, but the WORLD's village 0 is this. */
export const HOME_SIZE: SizeClass = 'M'
export function homeSpec(seed: number): VillageSpec {
  const rng = stream(seed, 'village:spec:0'), shapes = CLASS_TABLE[HOME_SIZE].shapes
  const shape = shapes[Math.floor(rng() * shapes.length)]!, along = rng() < 0.5, mirror = rng() < 0.5, houseRoll = rng()
  return makeSpec(HOME_SIZE, shape, { along, mirror, houseRoll })
}
/** Specs for the villages (Q300, Q303): the home village is `homeSpec` (Q821: a medium; it was `LEGACY_SPEC`, the small 28 m square, with its replayed house count); the others take `classCycle` (a seeded shuffle, in placement order), a class stepped down while its wider pad would touch the badlands (that can repeat a class), and a shape, orientation and house count from `village:spec:<i>`. Own streams only: no other draw moves. */
function assignSpecs(seed: number, pts: { cx: number; cz: number }[]): VillageSpec[] {
  const specs: VillageSpec[] = [homeSpec(seed)]
  const order = pts.map((_, i) => i).slice(1)
  const classes = classCycle(seed, order.length)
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
