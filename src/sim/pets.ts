// The HOUSE CATS (Q660 S2, Pavel 2026-11-24): small cats that live round a few villages, on the flat pad just OUTSIDE the walls near the gate (inside the walls nobody on the sand could ever see them): one group of 5-7 round HAROLD's village
// (src/sim/characters.ts; its first member is CHUBS, the orange and white cat the first photo quest is about) and up to two groups of 3-5 at other villages. NOT the big cats (lions and tigers, src/sim/animals.ts: those are 'cats' in the code and
// the Almanac; these are 'housecats'). Like the villagers and the animals they are simulated AGENTS (one per GROUP; the members are drawn as offsets round its centre), not a function of the clock: a group rests, roams to a clear spot of its village's
// pad (within `roam` m of home) and rests again, and RUNS from a ship that comes close fast (`alert` m, faster than `shipSpeed`). Nothing hunts them.
// Stepping: FIXED ticks of TUNING.pets.tick s on the counting clock `now` (main.ts passes `ghostClock()`; frozen time repeats it, so nothing moves); a gap longer than TUNING.agents.catchUpMax is settled (all home, resting) instead of stepped through;
// LAZY: groups within `simRange` m of the ship step every tick, the others once every `farEvery` ticks with that much more time (and never flee: nobody sees them). Saved as the optional `pets` part of the agents save (agents.ts; older saves decode
// without it and the cats start afresh). Pure: no engine, no DOM.
import { noteRelocation } from './relocations.ts'
import { hashString, stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import type { Village } from './village.ts'
import { groundAt } from './villagers.ts'
import { edgeDistance, insidePoly } from './villageSpec.ts'
import { walkBlockers, inShipLane } from './villagePaths.ts'

export type PetMode = 'rest' | 'roam' | 'flee'
/** The modes in the order their index is saved (append new ones at the end). */
const PET_MODES: readonly PetMode[] = ['rest', 'roam', 'flee']
export const PET_MODEL = 'animals/animal-cat'
export const CHUBS_MODEL = 'animals/animal-cat-chubs'
/** The glb files of the house cats (the same list tools/copy-assets.mjs ships). */
export const PET_MODELS: readonly string[] = [PET_MODEL, CHUBS_MODEL]

export interface PetGroup {
  id: number
  /** The village it lives in (index in the world's list) and its home spot there. */
  vi: number
  hx: number
  hz: number
  /** The centre of the group and the way it faces (rad; direction (sin, cos), the models' rotY). */
  x: number
  z: number
  heading: number
  mode: PetMode
  /** Seconds in the mode, and how long it lasts (rest, flee). */
  t: number
  dur: number
  count: number
  tx: number
  tz: number
  rng: number
}
export interface PetSim { v: 1; groups: PetGroup[]; lastT: number; acc: number; n: number }
/** What the cats need of the world at a step: the villages' own shapes (their walls and houses are what they steer by) and the ship. */
export interface PetCtx { seed: number; villages: readonly Village[]; ship: { x: number; z: number; speed: number } }

function next(a: { rng: number }): number {
  let x = a.rng >>> 0
  x = (x ^ (x << 13)) >>> 0
  x = (x ^ (x >>> 17)) >>> 0
  x = (x ^ (x << 5)) >>> 0
  a.rng = x === 0 ? 1 : x
  return a.rng / 4294967296
}
const between = (a: { rng: number }, lo: number, hi: number): number => lo + next(a) * (hi - lo)
const wrap = (a: number): number => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a }
const angleOf = (dx: number, dz: number): number => Math.atan2(dx, dz)

// ---- where a cat may be ----

/** A point's place in the village's own frame: a across (to the right of the way out), b toward the gate and the sea. */
const local = (v: Village, x: number, z: number): [number, number] => { const dx = x - v.cx, dz = z - v.cz; return [dx * -v.harbor[1] + dz * v.harbor[0], dx * v.harbor[0] + dz * v.harbor[1]] }
const blockersMemo = new WeakMap<Village, ReturnType<typeof walkBlockers>>()
const blockersOf = (v: Village): ReturnType<typeof walkBlockers> => { let b = blockersMemo.get(v); if (!b) { b = walkBlockers(v); blockersMemo.set(v, b) } return b }
/** Is (x, z) a place a cat may stand: on the village's flat pad OUTSIDE its walls (a house cat lives round the village, where a ship's crew can see it: inside the walls nothing is seen from the sand), at least 2.5 m from the wall, clear of every house, tower and prop by 1.4 m (a pier is walkable), not in the ship's lane. */
export function petSpotOk(v: Village, x: number, z: number): boolean {
  if (Math.hypot(x - v.cx, z - v.cz) > TUNING.village.padRadius + v.padExtra - 1.5) return false
  const [a, b] = local(v, x, z)
  if (insidePoly(v.spec.poly, a, b) || edgeDistance(v.spec.poly, a, b) < 2.5) return false // (the walls' own outline, in the village's frame)
  if (inShipLane(v, x, z)) return false
  for (const c of blockersOf(v)) if (Math.hypot(c.x - x, c.z - z) < c.r + 1.4) return false
  return true
}
/** Is the straight way from (x0, z0) to (x1, z1) clear (every half metre a place a cat may stand)? */
export function petWayOk(v: Village, x0: number, z0: number, x1: number, z1: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 2))
  for (let k = 1; k <= n; k++) { const f = k / n; if (!petSpotOk(v, x0 + (x1 - x0) * f, z0 + (z1 - z0) * f)) return false }
  return true
}
/** A free place for a cat of village `v`: the first of 120 draws that `petSpotOk` takes, a group's HOME near the gate (`home`: just outside the gate wall, where the ship docks and the cats are seen), else anywhere on the pad (not farther than `within` m of (x, z) when given, with a clear way from there); the gate itself when nothing fits. */
function drawSpot(v: Village, rng: () => number, home = false): [number, number] {
  const B = v.bounds, fx = -v.harbor[1], fz = v.harbor[0], b0 = home ? v.front + 2.5 : B.bMin, b1 = home ? v.front + 16 : B.bMax
  for (let k = 0; k < 120; k++) {
    const a = B.aMin + rng() * (B.aMax - B.aMin), b = b0 + rng() * (b1 - b0), x = v.cx + a * fx + b * v.harbor[0], z = v.cz + a * fz + b * v.harbor[1]
    if (petSpotOk(v, x, z)) return [x, z]
  }
  return home ? drawSpot(v, rng, false) : [v.gate.x, v.gate.z]
}

// ---- making ----

const emptySim = (): PetSim => ({ v: 1, groups: [], lastT: 0, acc: 0, n: 0 })
/** The villages that have a group (index in the world's list), Harold's first (group 0), then up to TUNING.pets.others others drawn from the seed. */
export function petVillages(seed: number, villageCount: number, harold: number | undefined): number[] {
  const out: number[] = harold !== undefined && harold >= 0 && harold < villageCount ? [harold] : []
  const rest = Array.from({ length: villageCount }, (_, i) => i).filter((i) => !out.includes(i))
  const r = stream(seed, 'pets:villages')
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j]!, rest[i]!] }
  return [...out, ...rest.slice(0, TUNING.pets.others)]
}
/** The house cats of a seed: group 0 at Harold's village (5-7 cats, Chubs the first), the others at the villages `petVillages` drew (3-5), all resting at home. Nothing without villages. */
export function newPets(seed: number, villages: readonly Village[], harold: number | undefined): PetSim {
  const P = TUNING.pets, s = emptySim()
  petVillages(seed, villages.length, harold).forEach((vi, id) => {
    const v = villages[vi]!, r = stream(seed, `pets:home:${id}`), [lo, hi] = id === 0 && harold === vi ? P.homeGroup : P.otherGroup
    const [hx, hz] = drawSpot(v, r, true)
    const g: PetGroup = { id, vi, hx, hz, x: hx, z: hz, heading: r() * Math.PI * 2, mode: 'rest', t: 0, dur: 4 + r() * 20, count: lo + Math.floor(r() * (hi - lo + 1)), tx: hx, tz: hz, rng: hashString(`${seed}:pets:${id}`) || 1 }
    s.groups.push(g)
  })
  return s
}
/** Is a saved / held state shaped for this world (the same groups in the same villages with the same member counts)? Otherwise the cats start afresh. */
export function petsValid(s: PetSim, seed: number, villages: readonly Village[], harold: number | undefined): boolean {
  const want = newPets(seed, villages, harold)
  return s.v === 1 && s.groups.length === want.groups.length && s.groups.every((g, i) => g.id === want.groups[i]!.id && g.vi === want.groups[i]!.vi && g.count === want.groups[i]!.count)
}

// ---- moving ----

/** Moves the group `speed * dt` m toward (tx, tz) (never past it, turning at most 6 rad/s); true on arrival. The targets are chosen with a clear way, so there is no steering. */
function advance(g: PetGroup, tx: number, tz: number, speed: number, dt: number): boolean {
  const d = Math.hypot(tx - g.x, tz - g.z)
  if (d < 0.5) { g.x = tx; g.z = tz; return true } // (arrives ON the target, a place that was checked)
  const want = angleOf(tx - g.x, tz - g.z)
  g.heading = wrap(g.heading + Math.max(-6 * dt, Math.min(6 * dt, wrap(want - g.heading))))
  const step = Math.min(d, speed * dt)
  if (Math.abs(wrap(want - g.heading)) < 1.2 || d < 1) { g.x += Math.sin(want) * step; g.z += Math.cos(want) * step } // (along the straight line to the target, which was checked clear; the body turns to it meanwhile)
  return Math.hypot(tx - g.x, tz - g.z) < 0.5
}
const restFor = (g: PetGroup, lo: number, hi: number): void => { g.mode = 'rest'; g.t = 0; g.dur = between(g, lo, hi) }
/** A spot to roam to: a clear place of the village within `roam` m of home with a clear way from the group; false when 8 draws found none. */
function pickRoam(g: PetGroup, v: Village): boolean {
  const P = TUNING.pets
  for (let k = 0; k < 8; k++) {
    const a = next(g) * Math.PI * 2, d = 4 + next(g) * (P.roam - 4), x = g.hx + Math.sin(a) * d, z = g.hz + Math.cos(a) * d
    if (petSpotOk(v, x, z) && petWayOk(v, g.x, g.z, x, z)) { g.tx = x; g.tz = z; return true }
  }
  return false
}
/** Runs from (fx, fz): to the clear spot of the village within `roam` m of home that is FARTHEST from it among 8 draws, each with a clear straight way from the group. False (the group stays as it is) when none is clear: a run is never an unchecked walk. */
function startFlee(g: PetGroup, v: Village, fx: number, fz: number): boolean {
  const P = TUNING.pets
  let bx = g.hx, bz = g.hz, bd = -1
  for (let k = 0; k < 8; k++) {
    const a = next(g) * Math.PI * 2, d = 4 + next(g) * (P.roam - 4), x = g.hx + Math.sin(a) * d, z = g.hz + Math.cos(a) * d
    const away = Math.hypot(x - fx, z - fz)
    if (away > bd && petSpotOk(v, x, z) && petWayOk(v, g.x, g.z, x, z)) { bd = away; bx = x; bz = z }
  }
  if (bd < 0) return false
  g.tx = bx; g.tz = bz; g.mode = 'flee'; g.t = 0; g.dur = P.fleeTime
  return true
}

function groupTick(g: PetGroup, ctx: PetCtx, dt: number, far: boolean): void {
  const P = TUNING.pets, v = ctx.villages[g.vi]
  if (!v) return
  g.t += dt
  if (!far && g.mode !== 'flee' && ctx.ship.speed > P.shipSpeed && Math.hypot(ctx.ship.x - g.x, ctx.ship.z - g.z) < P.alert) { if (startFlee(g, v, ctx.ship.x, ctx.ship.z)) return }
  switch (g.mode) {
    case 'rest':
      if (g.t < g.dur) break
      if (pickRoam(g, v)) { g.mode = 'roam'; g.t = 0 } else restFor(g, P.rest[0], P.rest[1])
      break
    case 'roam':
      if (advance(g, g.tx, g.tz, P.walk, dt) || g.t > 90) restFor(g, P.rest[0], P.rest[1])
      break
    case 'flee':
      if (advance(g, g.tx, g.tz, P.run, dt) || g.t >= g.dur) restFor(g, P.rest[0], P.rest[1])
      break
  }
}

function tick(s: PetSim, ctx: PetCtx, dt: number): void {
  const P = TUNING.pets
  s.n++
  for (const g of s.groups) {
    if (Math.hypot(g.x - ctx.ship.x, g.z - ctx.ship.z) <= P.simRange) groupTick(g, ctx, dt, false)
    else if (s.n % P.farEvery === 0) groupTick(g, ctx, dt * P.farEvery, true)
  }
}
/** Advances the cats to the clock `now` (see the header). */
export function stepPets(s: PetSim, ctx: PetCtx, now: number): PetSim {
  const P = TUNING.pets
  if (s.n === 0 && s.lastT === 0) s.lastT = now // never stepped (a new world, a scene): its history starts now, there is no absence to settle
  if (now - s.lastT > TUNING.agents.catchUpMax) { settlePets(s, now - s.lastT); s.lastT = now; s.acc = 0; return s }
  if (now < s.lastT) { s.lastT = now; s.acc = 0; return s } // scrubbed back: no rewind
  s.acc += now - s.lastT
  s.lastT = now
  while (s.acc >= P.tick - 1e-9) { s.acc -= P.tick; tick(s, ctx, P.tick) }
  if (s.acc < 0) s.acc = 0
  return s
}
/** An absence (more than catchUpMax): every group is back home, resting. Deterministic. */
export function settlePets(s: PetSim, _gap: number): void {
  for (const g of s.groups) { noteRelocation(g); g.x = g.hx; g.z = g.hz; restFor(g, 5, 20) }
}

// ---- drawing ----

export interface PetPose { key: string; /** The group and the member in it. */ group: number; member: number; /** Chubs (group 0's first member). */ chubs: boolean; model: string; x: number; y: number; z: number; rotY: number; clip: { name: string; loop: boolean }; scale: number }
/** A repeatable value 0..1 from a group id, a member number and a channel. */
function unit(id: number, i: number, k: number): number {
  let x = (Math.imul(id + 1, 374761393) ^ Math.imul(i + 1, 668265263) ^ Math.imul(k + 1, 2147483647)) >>> 0
  x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0
  x = Math.imul(x ^ (x >>> 13), 3266489917) >>> 0
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}
/** Member `i`'s place in its group's frame (m: x to the right, z ahead): a loose cluster of TUNING.pets.spacing m. Member 0 is the centre. */
export function petOffset(id: number, i: number): [number, number] {
  const a = i * 2.399963 + unit(id, i, 1) * 0.8, r = i === 0 ? 0 : TUNING.pets.spacing * Math.sqrt(i) * (0.85 + unit(id, i, 2) * 0.3)
  return [Math.cos(a) * r, Math.sin(a) * r]
}
const speedOf = (g: PetGroup): number => (g.mode === 'roam' ? TUNING.pets.walk : g.mode === 'flee' ? TUNING.pets.run : 0)
/** Every member of every group within `within.r` m (+ 30) of (within.x, within.z) when given, as a pose: `lead` seconds (the part of a tick not run yet, `PetSim.acc`) are moved in advance so the motion is smooth between ticks. Chubs (member 0 of Harold's group `harold`, and only there) wears his own model, 3 times the size. Pure. */
export function petPoses(s: PetSim, villages: readonly Village[], harold: number | undefined, lead = 0, within?: { x: number; z: number; r: number }): PetPose[] {
  const P = TUNING.pets, out: PetPose[] = []
  for (const g of s.groups) {
    const v = villages[g.vi]
    if (!v) continue
    const sp = speedOf(g) * Math.max(0, lead), cx = g.x + Math.sin(g.heading) * sp, cz = g.z + Math.cos(g.heading) * sp
    if (within && Math.hypot(cx - within.x, cz - within.z) > within.r + 30) continue
    for (let i = 0; i < g.count; i++) {
      const [ox, oz] = petOffset(g.id, i), moving = g.mode !== 'rest', chubs = harold !== undefined && g.vi === harold && i === 0
      const x = cx + Math.cos(g.heading) * ox + Math.sin(g.heading) * oz, z = cz - Math.sin(g.heading) * ox + Math.cos(g.heading) * oz
      out.push({ key: `p${g.id}:${i}`, group: g.id, member: i, chubs, model: chubs ? CHUBS_MODEL : PET_MODEL, x, y: groundAt(v, x, z), z, rotY: moving ? g.heading + (unit(g.id, i, 3) - 0.5) * 0.2 : g.heading + (unit(g.id, i, 4) - 0.5) * 2.2, clip: { name: g.mode === 'flee' ? 'run' : g.mode === 'roam' ? 'walk' : 'idle', loop: true }, scale: P.scale * (chubs ? P.chubsMul : 1) })
    }
  }
  return out
}
/** Where Chubs is now (the centre of Harold's group `harold`: member 0 sits there), or undefined when there is no such group. */
export function chubsAt(s: PetSim, harold: number | undefined): { x: number; z: number } | undefined { const g = harold === undefined ? undefined : s.groups.find((q) => q.vi === harold); return g ? { x: g.x, z: g.z } : undefined }
/** The groups as dots for the maps. */
export const petMarks = (s: PetSim): { x: number; z: number }[] => s.groups.map((g) => ({ x: g.x, z: g.z }))

// ---- saving ----

const r3 = (x: number): number => Math.round(x * 1000) / 1000
const r4 = (x: number): number => Math.round(x * 10000) / 10000
export function encodePets(s: PetSim): unknown {
  return { v: 1, lastT: r3(s.lastT), acc: r4(s.acc), n: s.n, groups: s.groups.map((g) => [g.id, g.vi, r3(g.hx), r3(g.hz), r3(g.x), r3(g.z), r4(g.heading), PET_MODES.indexOf(g.mode), r3(g.t), r3(g.dur), g.count, r3(g.tx), r3(g.tz), g.rng]) }
}
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
/** The saved cats, or undefined for nothing / anything out of shape (they then start afresh; the rest of the agents save is not affected). */
export function decodePets(raw: unknown): PetSim | undefined {
  try {
    const d = raw as { v?: unknown; lastT?: unknown; acc?: unknown; n?: unknown; groups?: unknown } | undefined
    if (!d || d.v !== 1 || !num(d.lastT) || !num(d.acc) || d.acc < 0 || !num(d.n) || !Array.isArray(d.groups) || d.groups.length > 16) return undefined
    const groups: PetGroup[] = []
    for (const row of d.groups as unknown[]) {
      if (!Array.isArray(row) || row.length !== 14 || !row.every(num)) return undefined
      const [id, vi, hx, hz, x, z, heading, mi, t, dur, count, tx, tz, rng] = row as number[]
      if (!PET_MODES[mi!] || !Number.isInteger(id!) || !Number.isInteger(vi!) || vi! < 0 || count! < 1 || count! > 20 || !Number.isInteger(count!) || rng! <= 0 || rng! > 4294967295) return undefined
      groups.push({ id: id!, vi: vi!, hx: hx!, hz: hz!, x: x!, z: z!, heading: heading!, mode: PET_MODES[mi!]!, t: t!, dur: dur!, count: count!, tx: tx!, tz: tz!, rng: rng! })
    }
    return { v: 1, groups, lastT: d.lastT, acc: d.acc, n: d.n }
  } catch {
    return undefined
  }
}
