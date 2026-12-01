// Q772 S1 (the pirate base, Pavel 2026-11-29: "a base with cannons"; 2026-11-30: it falls piece by piece): WHAT the base is made of and where every piece stands. All Kenney Pirate Kit models already in the game (CC0, no new files): an octagon of castle wall
// round a courtyard (one gate facing the water, two windows), eight corner towers (the four gun towers carry two cannons and a pennant; the four plain ones keep a lookout), a stacked keep with a flag, a barracks, barrels, crates and cannon-ball stacks. `basePieces(seed)` is the standing
// list (memoized, in a fixed order: a piece's index is its id in the save's `fallen` list), `basePlacements(seed, fallen)` is every piece as the view draws it, standing or lying where it fell (`fallenPose`: deterministic, always inside the footprint, so the slice that crumbles the base
// and the ruins after it show the same rubble), `baseColliders(seed)` the solid circles the ships steer by. Pure: no engine, no DOM.
import type { Collider } from './collision.ts'
import { baseSpot } from './baseSpot.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import type { Placed } from './village.ts'
import { hashString, stream } from './rng.ts'
import { heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'

export type BasePieceKind = 'wall' | 'gate' | 'window' | 'tower' | 'cannon' | 'flag' | 'keep' | 'barracks' | 'prop'
export interface BasePiece {
  /** The index in `basePieces` (the id in the save's `fallen` list). */
  id: number
  model: string
  x: number
  y: number
  z: number
  yaw: number
  scale: number
  kind: BasePieceKind
  /** 0..3 for a gun tower's pieces (the tower, its cannons, its pennant): which gun tower; -1 for every other piece. */
  gun: number
  /** The side of the base a gun tower stands on ('p' = port, the left of the way the gate looks, 's' = starboard); undefined for every other piece. */
  side?: 'p' | 's'
}

/** Every model the base is drawn with (the catalog loads them). */
export const BASE_MODELS: readonly string[] = ['castle-wall', 'castle-gate', 'castle-window', 'tower-complete-small', 'cannon', 'flag-pirate-pennant', 'tower-base-door', 'tower-middle-windows', 'tower-middle', 'tower-top', 'flag-pirate', 'structure', 'structure-roof', 'barrel', 'crate', 'cannon-ball', 'cannon-mobile']

const SINK = 0.6 // (m: a piece is sunk this far below the lowest ground under it, so a slope never shows a gap)
const TOWER_TOP = (6.785 - 2.785 + 2.015) // (the tower-complete-small's crenellated floor, in model metres: the same measure the lighthouse's lamp floor was taken by)
const size = (m: string): readonly [number, number, number] => MODEL_FOOTPRINTS[m]!.size as unknown as readonly [number, number, number]

/** The lowest ground under a piece centred at (x, z): the centre and four points `r` m round it. */
const groundUnder = (seed: number, x: number, z: number, r: number): number => {
  let lo = heightAtRest(seed, x, z)
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const) lo = Math.min(lo, heightAtRest(seed, x + dx, z + dz))
  return lo - SINK
}
/** The yaw that turns a model's front (+Z) to the world direction at angle `a` (the model's +X then points along the tangent). */
const yawFront = (a: number): number => Math.PI / 2 - a
/** ... and a cannon's muzzle (-Z) to that direction. */
const yawMuzzle = (a: number): number => -Math.PI / 2 - a

const cache = new Map<string, readonly BasePiece[]>()
const keyOf = (seed: number): string => `${seed}:${JSON.stringify(TUNING.base)}`

/** The standing base for a seed ([] when the seed has no base). */
export function basePieces(seed: number): readonly BasePiece[] {
  const spot = baseSpot(seed)
  if (!spot) return []
  const key = keyOf(seed), hit = cache.get(key)
  if (hit) return hit
  const B = TUNING.base, out: BasePiece[] = [], f = spot.face
  const add = (model: string, kind: BasePieceKind, x: number, z: number, y: number, yaw: number, scale: number, gun = -1, side?: 'p' | 's'): void => { out.push({ id: out.length, model, kind, x, y, z, yaw, scale, gun, ...(side ? { side } : {}) }) }
  const at = (a: number, r: number): [number, number] => [spot.x + r * Math.cos(a), spot.z + r * Math.sin(a)]
  const rc = B.apothem / Math.cos(Math.PI / 8)
  // the wall: eight sides, side 0 faces the water (the gate); two wall pieces to a side, the second piece beside the gate on sides 1 and 7 a window
  const wallW = size('castle-wall')[0] * B.wallScale
  for (let k = 0; k < 8; k++) {
    const a = f + k * Math.PI / 4, [cx, cz] = at(a, B.apothem), tx = -Math.sin(a), tz = Math.cos(a)
    if (k === 0) { add('castle-gate', 'gate', cx, cz, groundUnder(seed, cx, cz, 4.5), yawFront(a), B.wallScale); continue }
    for (const s of [-1, 1]) {
      const x = cx + tx * s * wallW * 0.54, z = cz + tz * s * wallW * 0.54
      const window = (k === 1 || k === 7) && s === (k === 1 ? 1 : -1)
      add(window ? 'castle-window' : 'castle-wall', window ? 'window' : 'wall', x, z, groundUnder(seed, x, z, 3), yawFront(a), B.wallScale)
    }
  }
  // the corner towers: corner j lies between sides j-1 and j; the gun towers are the four corners nearest the front and the back, the plain ones the four at the flanks
  const guns = [0, 1, 4, 5]
  for (let j = 0; j < 8; j++) {
    const a = f + (j - 0.5) * Math.PI / 4, [x, z] = at(a, rc), y = groundUnder(seed, x, z, 3.5), gun = guns.indexOf(j), s = B.towerScale
    const side: 'p' | 's' = Math.sin(a - f) > 0 ? 'p' : 's'
    add('tower-complete-small', 'tower', x, z, y, yawFront(a), s, gun, gun >= 0 ? side : undefined)
    if (gun < 0) continue
    for (const lat of [-1, 1]) { // two cannons on the crenellated top, muzzles outward and a little apart
      const ca = a + lat * 0.22, px = x + Math.cos(a) * 0.6 - Math.sin(a) * lat * 1.5, pz = z + Math.sin(a) * 0.6 + Math.cos(a) * lat * 1.5
      add('cannon', 'cannon', px, pz, y + TOWER_TOP * s, yawMuzzle(ca), 1.4, gun, side)
    }
    add('flag-pirate-pennant', 'flag', x - Math.cos(a) * 1.2, z - Math.sin(a) * 1.2, y + 6.785 * s, yawFront(a), s * 0.9, gun, side)
  }
  // the keep: four stacked pieces, the door toward the gate, and the black flag on top
  const ks = B.keepScale, ky = groundUnder(seed, spot.x, spot.z, 4.5)
  let h = 0
  for (const m of ['tower-base-door', 'tower-middle-windows', 'tower-middle', 'tower-top']) { add(m, 'keep', spot.x, spot.z, ky + h, yawFront(f), ks); h += size(m)[1] * ks }
  add('flag-pirate', 'flag', spot.x, spot.z, ky + h, yawFront(f), ks)
  // the courtyard: a barracks behind the keep, barrels, crates, cannon-ball stacks, two mobile cannons at the gate
  const put = (m: string, kind: BasePieceKind, a: number, r: number, scale: number, turn: number): void => { const [x, z] = at(a, r); add(m, kind, x, z, heightAtRest(seed, x, z), turn, scale) }
  put('structure', 'barracks', f + Math.PI, 8, 2.6, yawFront(f + Math.PI))
  put('structure-roof', 'barracks', f + Math.PI, 8, 2.6, yawFront(f + Math.PI)) // (the roof sits on the structure: lifted below)
  const roof = out[out.length - 1]!; roof.y += size('structure')[1] * 2.6
  const rng = stream(seed, 'base:props')
  for (const [m, n, sc, ring] of [['barrel', 5, 1.9, [9, 11]], ['crate', 4, 1.9, [8, 10]], ['cannon-ball', 6, 1.6, [6.5, 8.5]]] as const) for (let i = 0; i < n; i++) {
    const a = f + rng() * Math.PI * 2, r = ring[0] + rng() * (ring[1] - ring[0]), turn = rng() * Math.PI * 2
    const behind = a - f - Math.PI
    if (Math.abs(Math.atan2(Math.sin(behind), Math.cos(behind))) < 0.6) { i--; continue } // (the barracks stands behind the keep: keep clear of it)
    put(m, 'prop', a, r, sc, turn)
  }
  for (const lat of [-1, 1]) put('cannon-mobile', 'prop', f + lat * 0.5, 11, 1.8, yawMuzzle(f))
  cache.set(key, out)
  return out
}

/** The pieces' solid circles for the ships: the eight corner towers (each wide enough to touch the next, so the wall is one chain) and the keep. */
export function baseColliders(seed: number): Collider[] {
  const spot = baseSpot(seed)
  if (!spot) return []
  const B = TUNING.base, rc = B.apothem / Math.cos(Math.PI / 8), group = hashString(`base,${seed}`), out: Collider[] = []
  for (let j = 0; j < 8; j++) { const a = spot.face + (j - 0.5) * Math.PI / 4; out.push({ x: spot.x + rc * Math.cos(a), z: spot.z + rc * Math.sin(a), r: 6.2, kind: 'tower', group, occludes: true }) }
  out.push({ x: spot.x, z: spot.z, r: 5.2, kind: 'tower', group, occludes: true })
  return out
}

/** Where piece `i` lies once it has fallen: pulled in toward the middle (inside the footprint), turned any way, flat on its back (a cannon or flag, which tumbles less, nearly upright). Deterministic: the same on every run and in the ruins. */
export function fallenPose(seed: number, i: number): { x: number; y: number; z: number; yaw: number; tilt: number } | undefined {
  const spot = baseSpot(seed), p = basePieces(seed)[i]
  if (!spot || !p) return undefined
  const r = stream(seed, `base:rest:${i}`), pull = 0.35 + r() * 0.5, jx = (r() - 0.5) * 4, jz = (r() - 0.5) * 4, yaw = r() * Math.PI * 2, sign = r() < 0.5 ? -1 : 1
  const x = spot.x + (p.x - spot.x) * pull + jx, z = spot.z + (p.z - spot.z) * pull + jz
  const small = p.kind === 'cannon' || p.kind === 'flag' || p.kind === 'prop'
  const tilt = small ? sign * (0.3 + r() * 0.5) : sign * Math.PI / 2
  const lift = small ? 0.3 : size(p.model)[2] / 2 * p.scale // (lying on its back, the piece's own depth is the height it stands off the ground)
  return { x, y: heightAtRest(seed, x, z) + lift - 0.3, z, yaw, tilt }
}

/** Q823 (Pavel 2026-11-30: "ruins color, sure, let's try that"): the colour multiplier of a piece lying in the ruins: charred, dusty dark brown-grey rubble instead of the pale stone of the standing base, each piece a little its own shade (deterministic: the same on every visit). Pure. */
export function ruinTint(seed: number, i: number): readonly [number, number, number] {
  const r = stream(seed, `base:ruin:${i}`), v = 0.8 + r() * 0.3, warm = (r() - 0.5) * 0.06 // (v: the piece's own darkness; warm: a touch more brown or more grey)
  return [0.92 * v + warm, 0.72 * v, 0.52 * v - warm] // (the kit's stone is a pale blue-grey: red is kept, blue cut hard, so it reads charred brown-grey)
}

/** Every piece as the view draws it: standing, or (its index in `fallen`, or all of them with 'all') lying where it fell. Same order as `basePieces`. */
export function basePlacements(seed: number, fallen: readonly number[] | 'all' = []): Placed[] {
  const down = fallen === 'all' ? undefined : new Set(fallen)
  return basePieces(seed).map((p): Placed => {
    const rest = !down || down.has(p.id) ? fallenPose(seed, p.id) : undefined
    return rest ? { model: p.model, x: rest.x, y: rest.y, z: rest.z, yaw: rest.yaw, tilt: rest.tilt, scale: p.scale, tint: ruinTint(seed, p.id) } : { model: p.model, x: p.x, y: p.y, z: p.z, yaw: p.yaw, scale: p.scale }
  })
}
