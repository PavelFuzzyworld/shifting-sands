// Village dressing (Q277): market stalls in the unused house slots, a campfire with log benches by the plaza, corner pennants, and
// boats, a cart and crates pulled up outside the gate. It also names the places villagers use (spots: 'stall', 'customer', 'bench',
// 'shore', 'cargo'). Its random numbers come from its own stream ('village:dress'), never the layout's, so nothing else moves.
// Local frame (a across, b toward the harbor); every solid piece is checked against the colliders so far and the earlier dressing.
import type { Collider } from './collision.ts'
import { GARDEN_MODELS } from './gardens.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import type { Placed } from './village.ts'
import { DECK_TOP, faceOf, platformAt, STALL_SCALE, TOWER_SCALE, type DressCtx, type Dressing, type SpotKind } from './villageSpots.ts'

/** Every distinct model the dressing may place (the catalog loader needs them). `nature-pot_large` is copied as a spare, not placed. */
export const DRESSING_MODELS: readonly string[] = [
  'nature-tent_detailedOpen', 'shop/display-fruit', 'shop/display-bread', 'crate-bottles', 'flag-pennant',
  'boat-row-small', 'nature-canoe', 'nature-log', 'nature-campfire_stones', 'shop/hand-truck', 'nature-bed', 'nature-bed_floor',
  ...GARDEN_MODELS, // Q292
]

/** Model scales, judged by eye (the Mini Shop and Nature Kit models are much smaller than the pirate kit's). */
const S = { mat: 2, awning: 4, display: 2, log: 3, fire: 3, canoe: 3.5, cart: 2, pennant: 1.5 } as const
/** The nature models' base sits 0.05 below their origin (see MODEL_FOOTPRINTS min y): lift them so it rests on the ground. */
const lift = (model: string, scale: number): number => -(MODEL_FOOTPRINTS[model]?.min[1] ?? 0) * scale

const HALF = 14 // half the wall square, as in village.ts
const TOWER_TIP = ['tower-base', 'tower-middle', 'tower-middle-windows', 'tower-roof'] // the stack of a corner tower

export function dressingOf(ctx: DressCtx): Dressing {
  const rng = stream(ctx.seed, 'village:dress')
  const { at, y0 } = ctx
  const out: Dressing = { placements: [], colliders: [], lanterns: [], spots: [], decks: [], mats: [] }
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
  /** True when local (a, b) with radius r keeps clear of every deck's square (the house, tower and stall platforms) by `gap`: the walking ramp of a deck reaches 0.4 m outside it, and a bench there would sit on the slope. */
  const clearOfDecks = (a: number, b: number, r: number, gap = 0.7): boolean => {
    const [x, z] = at(a, b)
    return [...ctx.decks, ...out.decks].every((d) => {
      const dx = x - d.x, dz = z - d.z, c = Math.cos(d.yaw), s = Math.sin(d.yaw)
      return Math.max(Math.abs(dx * c - dz * s) - d.hx, Math.abs(dx * s + dz * c) - d.hz) >= r + gap
    })
  }
  /** The log's seats (its middle, 0.7 m either side, all 0.75 m outside the log's middle toward `ang`) and its middle keep 0.5 m clear of every deck's square. */
  const benchClear = (a: number, b: number, ang: number): boolean =>
    clearOfDecks(a, b, 0, 0.5) && [0, 0.7, -0.7].every((t) => clearOfDecks(a + Math.sin(ang) * 0.75 + Math.cos(ang) * t, b + Math.cos(ang) * 0.75 - Math.sin(ang) * t, 0, 0.5))
  const solid = (a: number, b: number, r: number, real = true): void => {
    const [x, z] = at(a, b)
    const c: Collider = { x, z, r, kind: 'prop' }
    mine.push(c)
    if (real) out.colliders.push(c)
  }
  const spot = (kind: SpotKind, a: number, b: number, fa: number, fb: number, y = y0): void => {
    const [x, z] = at(a, b)
    out.spots.push({ id: 0, kind, x, z, y, face: yawToward(fa, fb) })
  }
  const lamp = (a: number, b: number, y: number): void => { const [x, z] = at(a, b); out.lanterns.push({ x, y, z }) }

  // Pennants on the four corner tower roofs (the towers stand on their platforms, Q290).
  const tip = y0 + TOWER_SCALE * DECK_TOP + TOWER_TIP.reduce((h, m) => h + (MODEL_FOOTPRINTS[m]?.size[1] ?? 0), 0)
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
  // under the front edge, on the stall's platform (Q290), the displays (two models, fruit or bread) beside, the customer in front on the pad. The solid circle sits at the back so no spot is inside it.
  for (const [sa, sb] of ctx.freeSlots) {
    const da = Math.abs(sa) > 0.5 ? -Math.sign(sa) : 0, db = da === 0 ? 1 : 0 // facing direction (local)
    const pa = -db, pb = da // perpendicular (left-right of the stall)
    const c = (f: number, s = 0): [number, number] => [sa + da * f + pa * s, sb + db * f + pb * s] // a point f ahead and s sideways of the slot centre
    const [ca, cb] = c(-0.8)
    if (!free(ca, cb, 1.4)) continue
    const yaw = yawToward(da, db)
    const deck = platformAt(at, sa, sb, STALL_SCALE, yaw, y0)
    out.placements.push(deck.placement)
    out.decks.push(deck.deck)
    const top = deck.deck.y
    place('nature-tent_detailedOpen', sa, sb, yaw, S.awning, top)
    solid(ca, cb, 1.4)
    for (const s of [-0.9, 0.9]) {
      const [a, b] = c(1.0, s)
      place(rng() < 0.5 ? 'shop/display-fruit' : 'shop/display-bread', a, b, yaw + (rng() - 0.5) * 0.3, S.display, top)
    }
    spot('stall', ...c(1.0), da, db, top)
    spot('customer', ...c(2.7), -da, -db)
    lamp(sa, sb, top + 2.4)
  }

  // Campfire with log benches beside the plaza (0, 4), off the walkway: try both sides, keep the first that fits.
  // The plain attempts (one per side, the first that fits) draw from the main stream exactly as before, so everything placed after the fire keeps its draws. If the plain pick is not clear of the decks, up to 200 more attempts (both sides, the fire nudged) draw from their own stream.
  type Camp = { fa: number; fb: number; logs: [number, number, number][]; yaw: number }
  const campAt = (fa: number, fb: number, r: () => number): Camp | undefined => {
    const logs: [number, number, number][] = [] // a, b, angle round the fire
    const n = 3, start = r() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const ang = start + i * 2 * Math.PI / n + (r() - 0.5) * 0.4
      logs.push([fa + Math.sin(ang) * 1.5, fb + Math.cos(ang) * 1.5, ang])
    }
    if (!free(fa, fb, 0.5) || logs.some(([a, b]) => !free(a, b, 0.9, 0.2) || Math.abs(a) < 1.6)) return undefined
    return { fa, fb, logs, yaw: r() * Math.PI * 2 } // (the plain attempt draws its fire's yaw only when it fits, as it always did)
  }
  let camp: Camp | undefined
  const sides = rng() < 0.5 ? [1, -1] : [-1, 1]
  for (const side of sides) { camp = campAt(side * 3.6, 3.2, rng); if (camp) break }
  const clearCamp = (c: Camp): boolean => c.logs.every(([a, b, ang]) => benchClear(a, b, ang))
  if (!camp || !clearCamp(camp)) {
    const retry = stream(ctx.seed, 'village:dress:fire')
    camp = undefined
    for (let k = 0; k < 200 && !camp; k++) {
      const c = campAt(sides[k % 2]! * 3.6 + (retry() - 0.5) * 1.6, 3.2 + (retry() - 0.5) * 1.2, retry)
      if (c && clearCamp(c)) camp = c
    }
  }
  if (camp) {
    place('nature-campfire_stones', camp.fa, camp.fb, camp.yaw, S.fire)
    solid(camp.fa, camp.fb, 0.5)
    lamp(camp.fa, camp.fb, y0 + 1.0)
    for (const [a, b, ang] of camp.logs) {
      place('nature-log', a, b, yawToward(Math.cos(ang), -Math.sin(ang)), S.log) // lies along the tangent
      solid(a, b, 0.9, false)
      spot('bench', a + Math.sin(ang) * 0.75, b + Math.cos(ang) * 0.75, -Math.sin(ang), -Math.cos(ang)) // sits on the outer side, faces the fire
    }
  }

  // Floor mats (Q291) for the people the houses have no bed for (the docker, the fisher, any overflow): round the camp fire (or by the plaza without one), between the log benches, long side along the fire's circle, each clear of every collider, bench seat and deck, and of the walkway column. Own random stream: nothing else moves.
  if (ctx.mats > 0) {
    const r = stream(ctx.seed, 'village:dress:mats')
    const cx = camp?.fa ?? 0, cb = camp?.fb ?? 5.5, start = r() * Math.PI * 2
    const MAT_HALF = 0.8 // the mat's solid circle (m): 1.5 m long, 0.67 m wide
    const chosen: [number, number, number][] = [] // a, b, angle round the centre
    for (const rad of [3.6, 4.2, 4.8, 5.4, 6.0]) for (let k = 0; k < 24 && chosen.length < ctx.mats; k++) {
      const ang = start + k * Math.PI / 12, a = cx + Math.sin(ang) * rad, b = cb + Math.cos(ang) * rad
      if (Math.abs(a) < 2.4 || Math.hypot(a, b) > TUNING.village.padRadius - 4 || b > 14 - 2.5 || b < -10) continue
      if (!free(a, b, MAT_HALF, 0.3) || !clearOfDecks(a, b, MAT_HALF, 0.5) || chosen.some(([oa, ob]) => Math.hypot(a - oa, b - ob) < 2 * MAT_HALF + 0.5)) continue
      chosen.push([a, b, ang])
      solid(a, b, MAT_HALF, false)
    }
    for (const [a, b, ang] of chosen) {
      const yaw = yawToward(Math.cos(ang), -Math.sin(ang)) // lies along the tangent
      place('nature-bed_floor', a, b, yaw, S.mat)
      const m = out.placements[out.placements.length - 1]!
      out.mats.push({ x: m.x, y: y0, z: m.z, yaw, spot: out.spots.length })
      spot('mat', a, b, Math.cos(ang), -Math.sin(ang))
    }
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
