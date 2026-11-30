// Q772 S4 (the pirate base crumbles when hit; Pavel 2026-11-30: damage stays after you sail away and never repairs): WHICH pieces of the base have fallen for the damage it has taken. Pure: no engine, no DOM.
// The fallen list is DERIVED from the damage (`hull` points left, working `guns`), so it is deterministic, survives a reload and an old save without one (src/main.ts reconciles it at load) loads fine. A silenced gun tower loses its cannons and its pennant (the tower's own stone
// is one model and stays, its solid circle too); the walls lose `floor((1 - hull / hullMax) * HULL_POOL)` of the pieces that can fall without leaving anything floating (wall pieces, the two windows, the barracks roof, the keep's flag and top; never the gate, the corner
// towers, the keep's lower pieces or the ground props), the one nearest the shooter first.
import { basePieces, type BasePiece } from './baseLayout.ts'
import { baseSpot } from './baseSpot.ts'
import { TUNING } from './tuning.ts'

/** How many pieces the walls lose between a whole base and a base at 0 hull (the base's fall itself is the ending's, src/main.ts `finishBaseFall`). */
export const HULL_POOL = 16

interface Xz { x: number; z: number }
export interface GunTower {
  /** 0..3: `BasePiece.gun`. */
  gun: number
  x: number
  z: number
  /** The cannons' piece ids. */
  cannons: number[]
  /** The pennant's piece id. */
  flag: number[]
}

/** The base's gun towers (the pieces that fall with a silenced gun), in `gun` order. */
export function gunTowers(seed: number): GunTower[] {
  const out: GunTower[] = []
  for (const p of basePieces(seed)) {
    if (p.gun < 0) continue
    let t = out.find((o) => o.gun === p.gun)
    if (!t) { t = { gun: p.gun, x: p.x, z: p.z, cannons: [], flag: [] }; out.push(t) }
    if (p.kind === 'tower') { t.x = p.x; t.z = p.z } else if (p.kind === 'cannon') t.cannons.push(p.id); else t.flag.push(p.id)
  }
  return out.sort((a, b) => a.gun - b.gun)
}
/** The gun towers whose cannons have all fallen (silenced), by `gun` index. */
export const silencedGuns = (seed: number, fallen: readonly number[]): Set<number> => {
  const down = new Set(fallen)
  return new Set(gunTowers(seed).filter((t) => t.cannons.length > 0 && t.cannons.every((id) => down.has(id))).map((t) => t.gun))
}

/** The wall-side pieces that may fall, with the one they rest on (the keep's top rests on its flag's place: the flag falls first). */
function hullCandidates(seed: number): BasePiece[] {
  const ps = basePieces(seed)
  return ps.filter((p) => p.kind === 'wall' || p.kind === 'window' || (p.kind === 'barracks' && p.model === 'structure-roof') || (p.kind === 'flag' && p.gun < 0) || (p.kind === 'keep' && p.model === 'tower-top'))
}
/** How many wall pieces the base has lost at `hull` of `hullMax` points. */
export const hullLost = (hull: number, hullMax: number = TUNING.base.hull): number => (hull <= 0 ? HULL_POOL : Math.max(0, Math.min(HULL_POOL, Math.floor((1 - Math.max(0, hull) / hullMax) * HULL_POOL + 1e-9))))

/**
 * The pieces that fall NOW (in the order they fall) to bring `fallen` in line with the damage: `hull` points of walls left and `guns` working guns (of `2 * TUNING.base.gunsPerSide`, one gun tower each pair... one tower per gun). `shooter` = where the ball came from (default: out in front of the gate): the
 * nearest working tower is silenced and the nearest wall pieces fall first. [] when nothing more falls (and for a seed with no base).
 */
export function crumble(seed: number, fallen: readonly number[], o: { hull: number; guns: number }, shooter?: Xz): number[] {
  const sp = baseSpot(seed)
  if (!sp) return []
  const K = TUNING.base, from = shooter ?? { x: sp.x + Math.cos(sp.face) * 60, z: sp.z + Math.sin(sp.face) * 60 }
  const down = new Set(fallen), out: number[] = [], d = (p: Xz): number => Math.hypot(p.x - from.x, p.z - from.z)
  const take = (id: number): void => { if (!down.has(id)) { down.add(id); out.push(id) } }
  // the guns: one tower is silenced for every share of the guns lost (4 towers, 2 guns a side: one tower a gun)
  const towers = gunTowers(seed), gunsMax = 2 * K.gunsPerSide
  const lostGuns = Math.max(0, Math.min(gunsMax, gunsMax - Math.round(o.guns)))
  const want = Math.min(towers.length, Math.ceil(towers.length * lostGuns / Math.max(1, gunsMax) - 1e-9))
  const silent = (t: GunTower): boolean => t.cannons.every((id) => down.has(id))
  while (towers.filter(silent).length < want) {
    const t = towers.filter((x) => !silent(x)).sort((a, b) => d(a) - d(b) || a.gun - b.gun)[0]
    if (!t) break
    for (const id of [...t.cannons, ...t.flag]) take(id)
  }
  // the walls: nearest first; the keep's top waits for its flag
  const cands = hullCandidates(seed), flagId = cands.find((p) => p.kind === 'flag')?.id
  const wantHull = Math.min(cands.length, hullLost(o.hull, K.hull))
  for (let have = cands.filter((p) => down.has(p.id)).length; have < wantHull; have++) {
    const open = cands.filter((p) => !down.has(p.id) && !(p.kind === 'keep' && flagId !== undefined && !down.has(flagId)))
    const p = open.sort((a, b) => d(a) - d(b) || a.id - b.id)[0]
    if (!p) break
    take(p.id)
  }
  return out
}
