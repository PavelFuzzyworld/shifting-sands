// The dig and search scenes (Q440): when the ship stops by a half-buried find, up to two of the crew climb down from the deck. A chest or crate is dug out with a shovel (it rises from the sand and swings up
// to the deck, shrinking into the hold); a wreck is searched (the crew walk its length, pick something up and carry a crate back). Pure choreography: poses as a function of the scene's time, the ship's pose and
// the ground; no engine, no DOM. src/main.ts runs it as a Vignette of kind 'dig' / 'search' and feeds the poses to the character view and src/render/finds.ts. The scene never moves the ship.
import { crewPlacement, type CrewClip, type CrewMember } from './crew.ts'
import { findSink, wreckHalf, type Find } from './finds.ts'
import { shipPoint, type ShipPose } from './shipLanterns.ts'
import { swingAt } from './vignette.ts'
import { TUNING } from './tuning.ts'

/** The scene's reference length (s): the times below are for this and are scaled to `length` (the tuning's digLength / searchLength, at most TUNING.cine.max). */
const REF = 7.5
/** How far past the hull's edge the crew stand (m, plus HULL_HALF), the hull's half beam (the castle is 1.7 m each side) and how far from the find the diggers stand (m, either side). */
const BESIDE = 2.6, HULL_HALF = 1.9, SPOT = 0.8
/** The search walks `WALK` m either side of the wreck's centre, 1.2 m above the ground (on what is left of its deck). */
const WALK = 4.2, WALK_UP = 1.2

export interface DigRun { kind: 'dig' | 'search'; t: number; length: number; find: Find; walkers: readonly CrewMember[]; side: 1 | -1 }
type Pose = ShipPose
type Ground = (x: number, z: number) => number
export interface WalkerPose { x: number; y: number; z: number; rotY: number; clip: CrewClip; hold?: string }
export interface FindPose { x: number; y: number; z: number; yaw: number; scale: number }

const WALK_CLIP: CrewClip = { name: 'walk', loop: true }
const clip = (name: string, loop = true): CrewClip => ({ name, loop })
const face = (dx: number, dz: number, fallback: number): number => (Math.abs(dx) + Math.abs(dz) < 1e-6 ? fallback : Math.atan2(dx, dz))
const ease = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }
const seg = (t: number, a: number, b: number): number => Math.max(0, Math.min(1, (t - a) / (b - a)))

/** Starts the scene for `find`: the first two of `crew` walk; `side` is the hull side (+1 starboard) that faces the find. */
export function newDig(find: Find, ship: Pose, crew: readonly CrewMember[]): DigRun {
  const o = shipPoint(ship, 0, 0, 0), s = shipPoint(ship, 0, 1, 0)
  const kind = find.kind === 'wreck' ? 'search' : 'dig', T = TUNING.finds
  const side = (find.x - o.x) * (s.x - o.x) + (find.z - o.z) * (s.z - o.z) >= 0 ? 1 : -1
  return { kind, t: 0, length: Math.min(TUNING.cine.max, kind === 'dig' ? T.digLength : T.searchLength), find, walkers: crew.slice(0, Math.min(2, crew.length)), side }
}

/** Advances the scene; true when it is over. */
export function stepDig(r: DigRun, dt: number): boolean {
  r.t = Math.min(r.length, r.t + dt)
  return r.t >= r.length
}

interface Pts { deck: { x: number; y: number; z: number }; out: { x: number; z: number }; spot: { x: number; z: number }; end: { x: number; z: number } }

/** The key places of walker `i`: its deck spot, the point beside the hull, where it digs (or where it enters the wreck) and (a search) where it leaves it. */
function points(r: DigRun, i: number, ship: Pose): Pts {
  const m = r.walkers[i]!, f = r.find, p = crewPlacement(ship, m), o = shipPoint(ship, m.bow, r.side * (HULL_HALF + BESIDE), 0)
  const dx = f.x - o.x, dz = f.z - o.z, len = Math.hypot(dx, dz) || 1, lat = i === 0 ? SPOT : -SPOT
  if (r.kind === 'dig') return { deck: p, out: o, spot: { x: f.x - dz / len * lat, z: f.z + dx / len * lat }, end: o }
  const ax = Math.sin(f.face), az = Math.cos(f.face), toward = ax * dx + az * dz >= 0 ? 1 : -1, w = Math.min(WALK, wreckHalf()), l = i === 0 ? 0 : 0.7 // (the near end first: nobody climbs over the whole wreck to start)
  return { deck: p, out: o, spot: { x: f.x - ax * w * toward - az * l, z: f.z - az * w * toward + ax * l }, end: { x: f.x + ax * w * toward - az * l, z: f.z + az * w * toward + ax * l } }
}

/** Walker `i`'s pose at the scene's time. `ship` carries the model's height `y`; `groundAt` gives the ground. */
export function digWalkerPose(r: DigRun, i: number, ship: Pose, groundAt: Ground): WalkerPose {
  const P = points(r, i, ship), T = r.t * REF / r.length, f = r.find
  const gy = (x: number, z: number, up = 0): number => groundAt(x, z) + up
  const up = r.kind === 'search' ? WALK_UP : 0
  const at = (a: { x: number; z: number }, k: number, fromY: number, toY: number, b: { x: number; z: number }): { x: number; y: number; z: number } => ({ x: a.x + (b.x - a.x) * k, y: fromY + (toY - fromY) * k, z: a.z + (b.z - a.z) * k })
  const dock = { x: P.deck.x, z: P.deck.z }
  const outY = gy(P.out.x, P.out.z)
  const look = (a: { x: number; z: number }, b: { x: number; z: number }, fb: number): number => face(b.x - a.x, b.z - a.z, fb)
  // 0 .. 0.6: climb down over the rail to the ground beside the hull
  if (T < 0.6) { const k = ease(T / 0.6), q = at(dock, k, P.deck.y, outY, P.out); return { ...q, rotY: look(dock, P.out, 0), clip: WALK_CLIP } }
  if (r.kind === 'dig') {
    const spotY = gy(P.spot.x, P.spot.z), digging = T >= 2.4 && T < 4.8
    if (T < 2.4) { const q = at(P.out, ease(seg(T, 0.6, 2.4)), outY, spotY, P.spot); return { ...q, rotY: look(P.out, P.spot, 0), clip: WALK_CLIP } }
    const rotY = look(P.spot, f, 0), base = { x: P.spot.x, y: spotY, z: P.spot.z, rotY }
    if (digging) return { ...base, clip: clip('interact-right'), hold: 'tool-shovel' }
    if (T < 5.6) return { ...base, clip: clip('emote-yes') }
    if (T < 6.7) { const q = at(P.spot, ease(seg(T, 5.6, 6.7)), spotY, outY, P.out); return { ...q, rotY: look(P.spot, P.out, rotY), clip: WALK_CLIP } }
    const q = at(P.out, ease(seg(T, 6.7, 7.5)), outY, P.deck.y, dock)
    return { ...q, rotY: look(P.out, dock, 0), clip: WALK_CLIP }
  }
  // search: walk out to the wreck's near end, along it, pick something up, carry it back
  const s0 = gy(P.spot.x, P.spot.z, up), s1 = gy(P.end.x, P.end.z, up)
  if (T < 2.4) { const q = at(P.out, ease(seg(T, 0.6, 2.4)), outY, s0, P.spot); return { ...q, rotY: look(P.out, P.spot, 0), clip: WALK_CLIP } }
  if (T < 4.6) { const k = seg(T, 2.4, 4.6), x = P.spot.x + (P.end.x - P.spot.x) * k, z = P.spot.z + (P.end.z - P.spot.z) * k; return { x, y: gy(x, z, up), z, rotY: look(P.spot, P.end, 0), clip: WALK_CLIP } }
  if (T < 5.2) return { x: P.end.x, y: s1, z: P.end.z, rotY: look(P.spot, P.end, 0), clip: clip('pick-up'), ...(T >= 4.9 ? { hold: 'crate' } : {}) }
  if (T < 6.7) { const k = ease(seg(T, 5.2, 6.7)), q = at(P.end, k, s1, outY, P.out); return { ...q, rotY: look(P.end, P.out, 0), clip: WALK_CLIP, hold: 'crate' } }
  const q = at(P.out, ease(seg(T, 6.7, 7.5)), outY, P.deck.y, dock)
  return { ...q, rotY: look(P.out, dock, 0), clip: WALK_CLIP, hold: 'crate' }
}

/** The find's own pose while the scene runs: `y` is the world height of the model's BASE (src/render/finds.ts applies no sink of its own to a posed find), `scale` a multiplier of its resting scale. A chest or
 *  crate starts sunk, rises as it is dug (2.4 - 4.8) and swings to the deck (4.8 - 5.6), shrinking into the hold; a wreck stays where it lies. */
export function digFindPose(r: DigRun, ship: Pose, groundAt: Ground): FindPose {
  const f = r.find, g = groundAt(f.x, f.z), sink = findSink(f.kind), T = r.t * REF / r.length
  if (r.kind === 'search') return { x: f.x, y: g - sink, z: f.z, yaw: f.face, scale: 1 }
  if (T < 2.4) return { x: f.x, y: g - sink, z: f.z, yaw: f.face, scale: 1 }
  if (T < 4.8) return { x: f.x, y: g - sink * (1 - ease(seg(T, 2.4, 4.8))), z: f.z, yaw: f.face, scale: 1 }
  const deck = crewPlacement(ship, r.walkers[0] ?? { bow: 0, side: 0, up: 3.5, yaw: 0 })
  const u = seg(T, 4.8, 5.6), p = swingAt({ x: f.x, y: g, z: f.z }, deck, ease(u), 3)
  return { ...p, yaw: f.face, scale: u >= 1 ? 0 : 1 - u * u }
}
