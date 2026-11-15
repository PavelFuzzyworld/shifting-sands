// The sand fish (Q261): a school of fish that swims IN the sand of the dunes and flats and leaps out of it like dolphins round the player's ship. Not saved (a bubble like the skiffs): when the ship has sailed at
// `fishSpeed` m/s or more for `fishAfter` s over dunes or flats, far enough from every village, a school of 6-10 appears ahead to one side, submerged. The fish are BOIDS (separation, alignment, cohesion) that FOLLOW the ship: they are pulled to a private ring round it with most of its velocity fed forward, so they trail and lag instead of keeping a fixed place; below ~5 m/s a swirl grows and the school circles a slow ship. Acceleration 9 m/s^2, top speed the ship's + 6 m/s.
// Every 2-5 s a fish LEAPS: y = ground + h sin(pi t / T) (h 2-4 m, T 0.9-1.4 s) pitched along the arc; between leaps it is drawn sunk with only its back fin out. The school leaves after the ship has been slower than
// `fishSlow` m/s for `fishLeave` s, or when it leaves the dunes and flats. `events` lists the leaps that left or entered the sand this step (the view puffs dust there). Pure: no engine, no DOM; own rng state.
import { biomeWeightsAt } from './biomes.ts'
import { hashString } from './rng.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'

export interface Fish {
  id: number
  x: number
  z: number
  heading: number
  speed: number
  /** Velocity (m/s): the boid state; `heading` and `speed` are derived from it. */
  vx: number
  vz: number
  /** Wander angle (rad): a slowly drifting private urge so no two fish swim alike. */
  wander: number
  /** Seconds into the current leap (-1 = swimming), its length and height. */
  leap: number
  leapT: number
  leapH: number
  /** Seconds until the next leap. */
  nextLeap: number
  /** Slot: side (+1 right / -1 left of the bow), how far out (m), how far ahead of the ship's middle (m) and the orbit radius (m). */
  side: number
  out: number
  ahead: number
  radius: number
  /** Seconds it has swum, for the tail wiggle. */
  t: number
  rng: number
}
export interface School { fish: Fish[]; slow: number; orbit: number }
export interface SchoolEvent { kind: 'out' | 'in'; x: number; z: number }
export interface SchoolState {
  school: School | undefined
  /** Seconds the ship has been fast enough over dunes or flats. */
  fast: number
  rng: number
  /** The leaps' sand events of the last step. */
  events: SchoolEvent[]
}
export interface ShipMotion { x: number; z: number; vx: number; vz: number; /** Is (x, z) inside a solid (rock, mesa, village wall...)? The fish steer round such places and never enter them; absent = nothing is solid (the pure tests). */ solid?: (x: number, z: number) => boolean }

export const newSchoolState = (seed: number): SchoolState => ({ school: undefined, fast: 0, rng: hashString(`${seed}:sandfish`) || 1, events: [] })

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

/** Dunes or flats under (x, z): the weights of the two biomes together. */
export const sandWeight = (seed: number, x: number, z: number): number => { const w = biomeWeightsAt(seed, x, z); return w[0]! + w[1]! }
const farFromVillages = (seed: number, x: number, z: number): boolean => placeVillages(seed).every((v) => Math.hypot(v.cx - x, v.cz - z) > TUNING.animals.fishVillage)

/** Makes a school `ahead` m in front of the ship, to one side (submerged). `scale` (the quality ladder's particle scale) shrinks the count, at least 3. */
export function spawnSchool(st: SchoolState, ship: ShipMotion, ahead = 60, scale = 1): School {
  const A = TUNING.animals
  const n = Math.max(3, Math.round((A.fishMin + Math.floor(next(st) * (A.fishMax - A.fishMin + 1))) * scale))
  const sp = Math.hypot(ship.vx, ship.vz), fx = sp > 0.1 ? ship.vx / sp : 0, fz = sp > 0.1 ? ship.vz / sp : -1
  const side = next(st) < 0.5 ? 1 : -1, rx = -fz, rz = fx // (the right of the direction of travel: (fx, fz) turned a quarter)
  const fish: Fish[] = []
  for (let i = 0; i < n; i++) {
    const f: Fish = { id: i, x: ship.x + fx * ahead + rx * side * (10 + next(st) * 14), z: ship.z + fz * ahead + rz * side * (10 + next(st) * 14), heading: Math.atan2(fx, fz), speed: 0, vx: ship.vx, vz: ship.vz, wander: next(st) * 6.28, leap: -1, leapT: 1, leapH: 3, nextLeap: 0, side: i % 2 ? 1 : -1, out: 6 + next(st) * 8, ahead: 1 + next(st) * 6, radius: 14 + next(st) * 10, t: next(st) * 10, rng: hashString(`${st.rng}:fish:${i}`) || 1 }
    f.nextLeap = between(f, A.leapEvery[0], A.leapEvery[1])
    fish.push(f)
  }
  return { fish, slow: 0, orbit: next(st) * Math.PI * 2 }
}

function stepFish(f: Fish, sc: School, cx: number, cz: number, avx: number, avz: number, ship: ShipMotion, speed: number, dt: number, events: SchoolEvent[]): void {
  const A = TUNING.animals
  f.t += dt
  // BOIDS (a school that FOLLOWS the ship, not one that rides a slot on it): separation from near fish, alignment with the school's mean velocity, cohesion to its centre, plus
  // three urges toward the ship: follow (a pull to a private ring of f.radius * 0.8 m, with most of the ship's velocity fed forward so the school keeps pace but lags and trails),
  // keep clear (pushed out when inside half the ring), and a swirl round the ship that grows as the ship slows, so a stopped ship is circled. Acceleration and top speed are limited.
  let dx = ship.x - f.x, dz = ship.z - f.z
  const d = Math.max(0.01, Math.hypot(dx, dz)), ux = dx / d, uz = dz / d, ring = f.radius * 0.8
  const pull = Math.max(-1, Math.min(2, (d - ring) / ring)), swirl = Math.max(0, 1 - speed / 5) * 5
  let wx = ship.vx * 0.85 + ux * pull * 6 + -uz * swirl
  let wz = ship.vz * 0.85 + uz * pull * 6 + ux * swirl
  f.wander += (next(f) - 0.5) * 3 * dt
  wx += Math.sin(f.wander) * 1.2; wz += Math.cos(f.wander) * 1.2
  wx += (avx - f.vx) * 0.5 + (cx - f.x) * 0.12; wz += (avz - f.vz) * 0.5 + (cz - f.z) * 0.12
  for (const o of sc.fish) {
    if (o === f) continue
    dx = f.x - o.x; dz = f.z - o.z
    const r = Math.hypot(dx, dz)
    if (r < 4 && r > 0.001) { const k = (4 - r) / 4 * 5 / r; wx += dx * k; wz += dz * k }
  }
  const top = speed + 6
  let want = Math.hypot(wx, wz)
  const solid = ship.solid
  if (solid && want > 0.01) { // OBSTACLES: look 4 and 9 m along the wish and, if either is solid, turn it to the nearest free direction (+-0.5, 1.0, 1.6, 2.4 rad), keeping its length
    const blocked = (ax: number, az: number): boolean => solid(f.x + ax / want * 4, f.z + az / want * 4) || solid(f.x + ax / want * 9, f.z + az / want * 9)
    if (blocked(wx, wz)) {
      for (const a of [0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) {
        const c = Math.cos(a), sn = Math.sin(a), nx = wx * c - wz * sn, nz = wx * sn + wz * c
        if (!blocked(nx, nz)) { wx = nx; wz = nz; break }
      }
    }
  }
  want = Math.hypot(wx, wz)
  if (want > top) { wx *= top / want; wz *= top / want }
  const ax = wx - f.vx, az = wz - f.vz, am = Math.hypot(ax, az), lim = 9 * dt
  if (am > lim) { f.vx += ax / am * lim; f.vz += az / am * lim } else { f.vx = wx; f.vz = wz }
  f.speed = Math.hypot(f.vx, f.vz)
  if (f.speed > 0.3) f.heading = wrap(f.heading + Math.max(-3 * dt, Math.min(3 * dt, wrap(Math.atan2(f.vx, f.vz) - f.heading))))
  const nx = f.x + f.vx * dt, nz = f.z + f.vz * dt
  if (solid && solid(nx, nz)) { f.vx *= -0.3; f.vz *= -0.3; f.speed = Math.hypot(f.vx, f.vz) } // (never into a solid: it stops and backs off, the look-ahead turns it next tick)
  else { f.x = nx; f.z = nz }
  if (f.leap >= 0) {
    f.leap += dt
    if (f.leap >= f.leapT) { f.leap = -1; events.push({ kind: 'in', x: f.x, z: f.z }); f.nextLeap = between(f, A.leapEvery[0], A.leapEvery[1]) }
  } else {
    f.nextLeap -= dt
    if (f.nextLeap <= 0) { f.leap = 0; f.leapT = between(f, A.leapT[0], A.leapT[1]); f.leapH = between(f, A.leapH[0], A.leapH[1]); events.push({ kind: 'out', x: f.x, z: f.z }) }
  }
}

/** Steps the fish `dt` s (0 = time frozen: nothing changes). Spawns a school when the rules say so (`scale` = the particle scale for its size), moves it, and removes it when it should leave. */
export function stepSchool(st: SchoolState, ship: ShipMotion, seed: number, dt: number, scale = 1): void {
  st.events.length = 0
  if (dt <= 0) return
  const A = TUNING.animals, speed = Math.hypot(ship.vx, ship.vz), over = sandWeight(seed, ship.x, ship.z) > 0.5
  if (!st.school) {
    st.fast = speed >= A.fishSpeed && over ? st.fast + dt : 0
    if (st.fast >= A.fishAfter && farFromVillages(seed, ship.x, ship.z)) { st.school = spawnSchool(st, ship, 60, scale); st.fast = 0 }
    return
  }
  const sc = st.school
  if (!over) { st.school = undefined; return }
  sc.slow = speed < A.fishSlow ? sc.slow + dt : 0
  if (sc.slow >= A.fishLeave) { st.school = undefined; return }
  sc.orbit += 0.4 * dt
  let cx = 0, cz = 0, avx = 0, avz = 0
  for (const f of sc.fish) { cx += f.x; cz += f.z; avx += f.vx; avz += f.vz }
  const n = sc.fish.length; cx /= n; cz /= n; avx /= n; avz /= n
  for (const f of sc.fish) stepFish(f, sc, cx, cz, avx, avz, ship, speed, dt, st.events)
}

export interface FishPose { id: number; x: number; y: number; z: number; rotX: number; rotY: number; scale: number; leaping: boolean }
/** Where every fish is drawn: leaping along its arc (nose up on the way up, down on the way down), else sunk with only its back fin out; a tail wiggle (yaw +- 0.25 rad at 3 Hz) on top. */
export function fishPoses(school: School | undefined, seed: number): FishPose[] {
  if (!school) return []
  const A = TUNING.animals, sc = A.scale.fish
  return school.fish.map((f) => {
    const ground = heightAt(seed, f.x, f.z), wig = 0.25 * Math.sin(2 * Math.PI * 3 * f.t + f.id)
    if (f.leap >= 0) {
      const u = Math.PI * f.leap / f.leapT, y = ground + f.leapH * Math.sin(u), slope = Math.atan2(f.leapH * Math.PI / f.leapT * Math.cos(u), Math.max(1, f.speed))
      return { id: f.id, x: f.x, y, z: f.z, rotX: -slope, rotY: f.heading + wig * 0.4, scale: sc, leaping: true }
    }
    return { id: f.id, x: f.x, y: ground - 0.55 * 1.628 * sc, z: f.z, rotX: 0, rotY: f.heading + wig, scale: sc, leaping: false }
  })
}
