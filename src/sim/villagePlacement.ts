// Where the villages go (split out of world.ts so islands.ts can place islands around them without an import cycle). Pure.
import { BIOMES, BIOME_COUNT, biomeWeightsAt } from './biomes.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { HOME } from './village.ts'

/** Badlands terraces (up to 17 m) would leave a village's flat 4 m pad in a pit or on a cliff: no village where badlands weigh in anywhere within the pad and its blend plus the biome fade. */
function nearBadlands(seed: number, cx: number, cz: number): boolean {
  const reach = TUNING.village.padRadius + TUNING.village.padBlend + TUNING.biome.blur
  const k = BIOMES.indexOf('badlands')
  const w = new Array<number>(BIOME_COUNT).fill(0)
  for (const r of [0, reach / 2, reach])
    for (let a = 0; a < (r === 0 ? 1 : 12); a++)
      if (biomeWeightsAt(seed, cx + Math.cos(a * Math.PI / 6) * r, cz + Math.sin(a * Math.PI / 6) * r, w)[k]! > 0.02) return true
  return false
}

/** Village centres and harbor directions: home first (fixed), then 4-5 more at least villageSpacing apart, villageMargin inside the edge and clear of the badlands. Harbors face the world centre (open ground, away from the rim), turned a little by the seed. */
export function placeVillages(seed: number): { cx: number; cz: number; harbor: readonly [number, number] }[] {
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
    const a = d > 60 ? Math.atan2(-cz, -cx) + (rng() - 0.5) : rng() * Math.PI * 2
    pts.push({ cx, cz, harbor: [Math.cos(a), Math.sin(a)] })
  }
  return pts
}
