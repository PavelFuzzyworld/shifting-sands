// Q586 (Pavel 2026-11-22): what a ship's DAMAGE LOOKS like, from its per-part HP (the fight's ShipStats, which the fight save keeps; the player's hull after a fight is the run save's `playerHull`). PURE: src/render/damageMarks.ts draws it.
//   scorch - char marks on the hull, more as the hull loses points (none when whole); a burning or wrecked hull (0) gets `burnt` big extra marks.
//   sails  - each sail whole, torn (rips in it, more as it loses points) or lost (lowered: squashed down onto its foot, toward the deck, src/render/battleView.ts / shipView.ts).
// Where the marks sit comes from a hash of (seed, id, side, i): the same ship always shows the same marks, before and after a reload. Numbers: TUNING.battle.look (placeholders).
import type { FightShip } from './fight.ts'
import { cloneStats, type ShipStats } from './fightRules.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { hashString, mulberry32 } from './rng.ts'
import { TUNING } from './tuning.ts'

/** The parts of a ship's state its picture needs (a snapshot: the show holds the target's old look until the ball arrives). */
export interface ShipLook { stats: ShipStats; burning: boolean }
export const lookOf = (s: FightShip): ShipLook => ({ stats: cloneStats(s.stats), burning: s.fire !== undefined })

export type SailLook = 'whole' | 'torn' | 'lost'
export interface DamageLook {
  /** Scorch marks per side of the hull. */
  scorch: number
  /** The hull burns or is wrecked: `burnt` big marks per side on top. */
  burnt: boolean
  sails: SailLook[]
  /** Rips per sail (0 for a whole or lost one). */
  rips: number[]
}
export const WHOLE: DamageLook = Object.freeze({ scorch: 0, burnt: false, sails: [], rips: [] }) as DamageLook

const L = (): typeof TUNING.battle.look => TUNING.battle.look

/** The look of a ship with these points. */
export function damageLook(stats: Pick<ShipStats, 'hull' | 'hullMax' | 'sailHp'>, burning: boolean): DamageLook {
  const T = L(), max = TUNING.battle.sailHp
  const scorch = stats.hullMax <= 0 || stats.hull >= stats.hullMax ? 0 : Math.ceil(T.scorchMax * (1 - Math.max(0, stats.hull) / stats.hullMax))
  const sails: SailLook[] = stats.sailHp.map((hp) => (hp >= max ? 'whole' : hp <= 0 ? 'lost' : 'torn'))
  const rips = stats.sailHp.map((hp, i) => (sails[i] === 'torn' ? Math.ceil(T.rips * (1 - hp / max)) : 0))
  return { scorch, burnt: burning || (stats.hullMax > 0 && stats.hull <= 0), sails, rips }
}
/** A key that changes exactly when the look changes (the marks are rebuilt only then). */
export const lookKey = (l: DamageLook): string => `${l.scorch}:${l.burnt ? 1 : 0}:${l.sails.join(',')}:${l.rips.join(',')}`

/** A mark on the hull, model space (metres at scale 1): `side` +1 / -1 = the model's +X / -X side, `z` along the keel (bow +Z), `y` up, `size` across, `spin` its turn (rad). */
export interface Spot { side: 1 | -1; z: number; y: number; size: number; spin: number }
/** `n` marks per side of the hull of `model` (independent per side; the first ones stay when n grows, so a mark never jumps). */
export function scorchSpots(seed: number, id: string, model: string, n: number): Spot[] {
  const fp = MODEL_FOOTPRINTS[model], zMin = fp?.min[2] ?? -5, zMax = fp?.max[2] ?? 5, mid = (zMin + zMax) / 2, half = (zMax - zMin) / 2, [s0, s1] = L().scorchSize
  const out: Spot[] = []
  for (const side of [1, -1] as const) for (let i = 0; i < n; i++) {
    const r = mulberry32(hashString(`${seed}:${id}:${side}:${i}`))
    out.push({ side, z: mid + (r() * 2 - 1) * 0.55 * half, y: 0.8 + r() * 1.2, size: s0 + r() * (s1 - s0), spin: r() * Math.PI * 2 })
  }
  return out
}
/** `n` rips in sail `sail` (u, v = 0..1 across / down the sail's face; the first ones stay when n grows). */
export function ripSpots(seed: number, id: string, sail: number, n: number): { u: number; v: number; size: number; spin: number }[] {
  const [s0, s1] = L().ripSize
  return Array.from({ length: n }, (_, i) => {
    const r = mulberry32(hashString(`${seed}:${id}:sail${sail}:${i}`))
    return { u: 0.2 + r() * 0.6, v: 0.2 + r() * 0.6, size: s0 + r() * (s1 - s0), spin: r() * Math.PI * 2 }
  })
}
