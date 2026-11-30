// Q772 S3b (the pirate base's fight in the world; Pavel 2026-11-30): the PURE parts of it that are not the rules (src/sim/fight.ts `baseShip`): when the base opens fire and holds it, where its guns and parts are for the picture (`baseRig`:
// the muzzles on the gun towers, the points the labels and the balls aim at, the box ends), and the small decisions main.ts makes (is it unbreakable, which vessel may it fire at). No engine, no DOM.
import type { Part } from './battle.ts'
import type { Vec3 } from './battleSetup.ts'
import { basePieces } from './baseLayout.ts'
import { baseSpot } from './baseSpot.ts'
import type { Pose2 } from './fightGeometry.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { hashString, mulberry32 } from './rng.ts'
import { TUNING } from './tuning.ts'
import type { Vessel } from './vessel.ts'

/** The base's flat pose for the fight's rules: its middle, its heading = the way its gate looks (the fight's convention: forward = (-sin h, -cos h)). Undefined for a seed with no base. */
export function baseFoePose(seed: number): Pose2 | undefined {
  const sp = baseSpot(seed)
  return sp ? { x: sp.x, z: sp.z, heading: Math.atan2(-Math.cos(sp.face), -Math.sin(sp.face)) } : undefined
}

/** Is the base unbreakable now (Pavel 2026-11-30: its walls hold while any of the three named ships sails)? */
export const baseUnbreakable = (allNamedDown: boolean): boolean => !allNamedDown

/** May the base open fire on the player now? It fires on ANY non-pirate vessel (the sand ships, the sailboat and the dinghy), unbreakable or not, within `TUNING.base.trigger` m of its middle, while it is standing, not holding its fire (`hold` s left) and no fight is on. */
export function baseShouldFire(o: { standing: boolean; fight: boolean; hold: number; dist: number; /** The guns still working (both sides): a base with none left cannot fire. */ guns?: number }): boolean {
  return o.standing && !o.fight && o.hold <= 0 && o.dist <= TUNING.base.trigger && (o.guns ?? 1) > 0
}
/** Can the dinghy be fought for? It has no hull (src/sim/vessel.ts), so a fight cannot hold it: no panel (Pavel 2026-11-30: "a hit sinks it, you wake up"; see `baseVolleyHitsDinghy`). */
export const baseFightsVessel = (v: Vessel): boolean => v !== 'dinghy'
/** The base's one volley at a dinghy (a small target, no hull to wear down): each of `balls` rolls `TUNING.base.dinghyHit`; one hit sinks it. The dice come from the world seed and the base's fight counter (a reload cannot re-roll it). */
export function baseVolleyHitsDinghy(seed: number, fights: number, balls: number): boolean {
  const r = mulberry32(hashString(`base:dinghy:${seed}:${fights}`))
  let hit = false
  for (let i = 0; i < balls; i++) if (r() < TUNING.base.dinghyHit) hit = true // (every ball rolls, so the dice do not depend on an early hit)
  return hit
}

/** The picture's fixed enemy: where the base's guns and parts are, from where the player lies. World metres. */
export interface BaseRig {
  /** The muzzle of gun `gun` of a volley at a target at `from`: the cannons of the two gun towers NEAREST the target take the guns in turn (whatever side the fight's math calls them: the gate-side and back towers of one side are far from a target at the other flank). `mount` is the fight's side and is not used. */
  muzzle(mount: 'port' | 'starboard', gun: number, from: { x: number; z: number }): Vec3
  /** The points of each part for the labels and the balls: the wall facing `from`, the two gun towers nearest `from`, the keep's top (Sails) and the courtyard (Crew): the last two are never aimed at. */
  anchors(from: { x: number; z: number }): Record<Part, Vec3>
  /** The box the labels' slots stand round: the wall's two ends seen from `from` and the keep's top. */
  ends(from: { x: number; z: number }): [Vec3, Vec3, Vec3]
}

/** The rig of a seed's base (undefined for a seed with none). `silenced` = the gun towers (`BasePiece.gun`) that no longer fire, read afresh each time. */
export function baseRig(seed: number, silenced: () => ReadonlySet<number> = () => new Set()): BaseRig | undefined {
  const sp = baseSpot(seed), pose = baseFoePose(seed)
  if (!sp || !pose) return undefined
  const B = TUNING.base, rc = B.apothem / Math.cos(Math.PI / 8)
  const pieces = basePieces(seed), cannons = pieces.filter((p) => p.kind === 'cannon' && p.gun >= 0)
  // the four gun towers' cannon tops (the first cannon of each tower), nearest-first from a point
  const towers = new Map<number, Vec3>()
  for (const c of cannons) if (!towers.has(c.gun)) towers.set(c.gun, { x: c.x, y: c.y + 0.5, z: c.z })
  // (Q772 S4: a silenced tower (its cannons have fallen: src/sim/baseCrumble.ts) fires no more, unless every one is silenced)
  const nearest = (from: { x: number; z: number }): Vec3[] => { const s = silenced(), all = [...towers.keys()].every((k) => s.has(k)); return [...towers].filter(([g]) => all || !s.has(g)).map(([, v]) => v).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z)).slice(0, 2) }
  const keepTop = pieces.reduce((m, p) => Math.max(m, p.y + (MODEL_FOOTPRINTS[p.model]?.size[1] ?? 0) * p.scale), sp.y + 10)
  const wallY = sp.y + 3.5
  const unit = (from: { x: number; z: number }): { ux: number; uz: number } => { const dx = from.x - sp.x, dz = from.z - sp.z, d = Math.hypot(dx, dz) || 1; return { ux: dx / d, uz: dz / d } }
  return {
    muzzle(_mount, gun, from) {
      const row = nearest(from)
      return row[Math.max(0, gun) % Math.max(1, row.length)] ?? { x: sp.x, y: sp.y + 10, z: sp.z }
    },
    anchors(from) {
      const { ux, uz } = unit(from), row = nearest(from), n = Math.max(1, row.length)
      const gun = row.length ? { x: row.reduce((s, v) => s + v.x, 0) / n, y: row.reduce((s, v) => s + v.y, 0) / n, z: row.reduce((s, v) => s + v.z, 0) / n } : { x: sp.x, y: sp.y + 8, z: sp.z }
      return {
        hull: { x: sp.x + ux * B.apothem, y: wallY, z: sp.z + uz * B.apothem },
        gun, sails: { x: sp.x, y: keepTop, z: sp.z }, crew: { x: sp.x, y: sp.y + 2, z: sp.z },
      }
    },
    ends(from) {
      const { ux, uz } = unit(from)
      return [{ x: sp.x - uz * rc, y: sp.y + 1, z: sp.z + ux * rc }, { x: sp.x + uz * rc, y: sp.y + 1, z: sp.z - ux * rc }, { x: sp.x, y: keepTop, z: sp.z }]
    },
  }
}
