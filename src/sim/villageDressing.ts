// Village dressing (Q277): market stalls in the unused house slots, a campfire with log benches by the plaza, corner pennants, and
// boats, a cart and crates pulled up outside the gate. It also names the places villagers use (spots: 'stall', 'customer', 'bench',
// 'shore', 'cargo'). Its random numbers come from its own stream ('village:dress'), never the layout's, so nothing else moves.
// Local frame (a across, b toward the harbor); every solid piece is checked against the colliders so far and the earlier dressing.
import type { Collider } from './collision.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import type { Placed } from './village.ts'
import { faceOf, type DressCtx, type Dressing, type SpotKind } from './villageSpots.ts'

/** Every distinct model the dressing may place (the catalog loader needs them). `nature-pot_large` is copied as a spare, not placed. */
export const DRESSING_MODELS: readonly string[] = [
  'nature-tent_detailedOpen', 'shop/display-fruit', 'shop/display-bread', 'crate-bottles', 'flag-pennant',
  'boat-row-small', 'nature-canoe', 'nature-log', 'nature-campfire_stones', 'shop/hand-truck',
]

/** Model scales, judged by eye (the Mini Shop and Nature Kit models are much smaller than the pirate kit's). */
const S = { awning: 4, display: 2, log: 3, fire: 3, canoe: 3.5, cart: 2, pennant: 1.5 } as const
/** The nature models' base sits 0.05 below their origin (see MODEL_FOOTPRINTS min y): lift them so it rests on the ground. */
const lift = (model: string, scale: number): number => -(MODEL_FOOTPRINTS[model]?.min[1] ?? 0) * scale

const HALF = 14 // half the wall square, as in village.ts
const TOWER_TIP = ['tower-base', 'tower-middle', 'tower-middle-windows', 'tower-roof'] // the stack of a corner tower

export function dressingOf(ctx: DressCtx): Dressing {
  const rng = stream(ctx.seed, 'village:dress')
  const { at, y0 } = ctx
  const out: Dressing = { placements: [], colliders: [], lanterns: [], spots: [] }
  const mine: Collider[] = [] // this dressing's solid circles (also the log benches', which are not real colliders)
  const [ox, oz] = at(0, 0)
  /** Engine rotY of a model whose +Z faces local direction (da, db). */
  const yawToward = (da: number, db: number): number => { const [x, z] = at(da, db); return faceOf(x - ox, z - oz) }
  const place = (model: string, a: number, b: number, yaw: number, scale: number, y = y0): void => {
    const [x, z] = at(a, b)
    const p: Placed = { model, x, y: y + lift(model, scale), z, yaw }
    if (scale !== 1) p.scale = scale
    out.placements.push(p)
  }
  const free = (a: number, b: number, r: number, gap = 0.3): boolean => {
    const [x, z] = at(a, b)
    return !ctx.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + gap) && !mine.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + gap)
  }
  const solid = (a: number, b: number, r: number, real = true): void => {
    const [x, z] = at(a, b)
    const c: Collider = { x, z, r, kind: 'prop' }
    mine.push(c)
    if (real) out.colliders.push(c)
  }
  const spot = (kind: SpotKind, a: number, b: number, fa: number, fb: number): void => {
    const [x, z] = at(a, b)
    out.spots.push({ id: 0, kind, x, z, y: y0, face: yawToward(fa, fb) })
  }
  const lamp = (a: number, b: number, y: number): void => { const [x, z] = at(a, b); out.lanterns.push({ x, y, z }) }

  // Pennants on the four corner tower roofs.
  const tip = y0 + TOWER_TIP.reduce((h, m) => h + (MODEL_FOOTPRINTS[m]?.size[1] ?? 0), 0)
  // The catalog centres every model's box on x and z, but the pennant's pole is at the model's origin, far from the box's middle (the flag streams out to +x): shift the instance so the POLE stands on the roof's tip.
  const fp = MODEL_FOOTPRINTS['flag-pennant']!, fcx = (fp.min[0]! + fp.max[0]!) / 2 * S.pennant, fcz = (fp.min[2]! + fp.max[2]!) / 2 * S.pennant
  for (const [a, b] of [[-HALF, -HALF], [HALF, -HALF], [-HALF, HALF], [HALF, HALF]] as const) {
    const yaw = rng() * Math.PI * 2
    place('flag-pennant', a, b, yaw, S.pennant, tip)
    const q = out.placements[out.placements.length - 1]! // model +X is world (cos yaw, -sin yaw), +Z is (sin yaw, cos yaw)
    q.x += fcx * Math.cos(yaw) + fcz * Math.sin(yaw)
    q.z += -fcx * Math.sin(yaw) + fcz * Math.cos(yaw)
  }

  // Stalls: every unused house slot. The awning opens toward the walkway (a = 0), or toward +b for the slot on it. A keeper stands
  // under the front edge, the displays (two models, fruit or bread) beside, the customer in front. The solid circle sits at the back so no spot is inside it.
  for (const [sa, sb] of ctx.freeSlots) {
    const da = Math.abs(sa) > 0.5 ? -Math.sign(sa) : 0, db = da === 0 ? 1 : 0 // facing direction (local)
    const pa = -db, pb = da // perpendicular (left-right of the stall)
    const c = (f: number, s = 0): [number, number] => [sa + da * f + pa * s, sb + db * f + pb * s] // a point f ahead and s sideways of the slot centre
    const [ca, cb] = c(-0.8)
    if (!free(ca, cb, 1.4)) continue
    place('nature-tent_detailedOpen', sa, sb, yawToward(da, db), S.awning)
    solid(ca, cb, 1.4)
    for (const s of [-0.9, 0.9]) {
      const [a, b] = c(1.0, s)
      place(rng() < 0.5 ? 'shop/display-fruit' : 'shop/display-bread', a, b, yawToward(da, db) + (rng() - 0.5) * 0.3, S.display)
    }
    spot('stall', ...c(1.0), da, db)
    spot('customer', ...c(2.7), -da, -db)
    lamp(sa, sb, y0 + 2.4)
  }

  // Campfire with log benches beside the plaza (0, 4), off the walkway: try both sides, keep the first that fits.
  for (const side of rng() < 0.5 ? [1, -1] : [-1, 1]) {
    const fa = side * 3.6, fb = 3.2
    const logs: [number, number, number][] = [] // a, b, angle round the fire
    const n = 3, start = rng() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const ang = start + i * 2 * Math.PI / n + (rng() - 0.5) * 0.4
      logs.push([fa + Math.sin(ang) * 1.5, fb + Math.cos(ang) * 1.5, ang])
    }
    if (!free(fa, fb, 0.5) || logs.some(([a, b]) => !free(a, b, 0.9, 0.2) || Math.abs(a) < 1.6)) continue
    place('nature-campfire_stones', fa, fb, rng() * Math.PI * 2, S.fire)
    solid(fa, fb, 0.5)
    lamp(fa, fb, y0 + 1.0)
    for (const [a, b, ang] of logs) {
      place('nature-log', a, b, yawToward(Math.cos(ang), -Math.sin(ang)), S.log) // lies along the tangent
      solid(a, b, 0.9, false)
      spot('bench', a + Math.sin(ang) * 0.75, b + Math.cos(ang) * 0.75, -Math.sin(ang), -Math.cos(ang)) // sits on the outer side, faces the fire
    }
    break
  }

  // Outside the gate, west of the dock lane (a in -13..-5, b in 17..26: further out, the arriving trade ships steer round it and the berth test (test/traffic.test.ts) notices): boats, a cart and crates, with spots beside them. Random tries, each kept clear of everything.
  const keepOut: [number, number][] = [[10, 24.3], [10, 27.8]]
  const inRegion = (a: number, b: number, r: number): boolean => a - r >= -13 && a + r <= -5 && b - r >= 17 && b + r <= 26 && Math.hypot(a, b) < TUNING.village.padRadius - 2 && keepOut.every(([ka, kb]) => Math.hypot(a - ka, b - kb) > 3 + r)
  /** Try 40 random spots for a piece (circles [dx, dz, r] in model space, turned by theta: the model's +Z points to local (sin, cos) of theta). */
  const tryPlace = (circles: readonly [number, number, number][], build: (a: number, b: number, yaw: number, theta: number) => void, spotKind?: SpotKind, spotDist = 2): boolean => {
    for (let k = 0; k < 40; k++) {
      const a = -13 + rng() * 8, b = 17 + rng() * 9, theta = rng() * Math.PI * 2
      const sn = Math.sin(theta), cs = Math.cos(theta)
      const cc = circles.map(([dx, dz, r]) => [a + dx * cs + dz * sn, b - dx * sn + dz * cs, r] as const)
      if (!cc.every(([ca, cb, r]) => inRegion(ca, cb, r) && free(ca, cb, r))) continue
      const ang = rng() * Math.PI * 2 // the spot: beside the object, clear of everything, facing it
      const sa = a + Math.sin(ang) * spotDist, sb = b + Math.cos(ang) * spotDist
      if (spotKind && !(inRegion(sa, sb, 0.3) && free(sa, sb, 0.45) && cc.every(([ca, cb, r]) => Math.hypot(sa - ca, sb - cb) > r + 0.45))) continue
      for (const [ca, cb, r] of cc) solid(ca, cb, r)
      if (spotKind) { const [x, z] = at(sa, sb); mine.push({ x, z, r: 0.45, kind: 'prop' }); spot(spotKind, sa, sb, a - sa, b - sb) } // reserved before `build`, whose extras must keep clear of it
      build(a, b, yawToward(sn, cs), theta)
      return true
    }
    return false
  }
  const rowBoat: [number, number, number][] = [[0, 0, 1.3]]
  const nBoats = 1 + Math.floor(rng() * 2)
  for (let i = 0; i < nBoats; i++) tryPlace(rowBoat, (a, b, yaw) => place('boat-row-small', a, b, yaw, 1), 'shore', 2.4)
  tryPlace([[0, -0.9, 0.8], [0, 0.9, 0.8]], (a, b, yaw) => place('nature-canoe', a, b, yaw, S.canoe), 'shore', 1.9)
  tryPlace([[0, 0, 0.8]], (a, b, yaw) => place('shop/hand-truck', a, b, yaw, S.cart), 'cargo', 1.6)
  tryPlace([[0, 0, 0.6]], (a, b, yaw, theta) => {
    place('crate-bottles', a, b, yaw, 1)
    const a2 = a + Math.cos(theta) * 1.25, b2 = b - Math.sin(theta) * 1.25
    if (inRegion(a2, b2, 0.6) && free(a2, b2, 0.6, 0.1)) { place('crate-bottles', a2, b2, yaw + (rng() - 0.5) * 0.4, 1); solid(a2, b2, 0.6) }
  }, 'cargo', 1.7)
  return out
}
