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
  /** PERSONALITY (seeded, never changes): size (x the model scale), cruising-speed factor (x the ship's speed it is happy with), reaction delay (s), curiosity 0 (shy) .. 1 (bold), turn rate (rad/s), acceleration (m/s^2). */
  size: number
  cruise: number
  delay: number
  curious: number
  turn: number
  accel: number
  /** The orbit / follow ring radius (m), from curiosity (bold fish swim close to the ship, shy ones keep out). */
  radius: number
  /** Seconds it has swum, for the tail wiggle. */
  t: number
  rng: number
}
/** `hist` = the delayed-perception ring buffer: every HIST_DT s the ship's and every fish's (x, z, vx, vz) is pushed (HIST_CAP samples, `head` = the newest); a fish reads the ship and its neighbours a personal delay in the past. */
export interface School { fish: Fish[]; slow: number; hist: number[]; head: number; hacc: number }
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

const HIST_DT = 0.05, HIST_CAP = 72 // (3.6 s of history at 20 Hz)
const NMAX = 12 // (neighbour cap upper bound for the pooled scratch)
const nbIdx = new Int32Array(NMAX), nbD = new Float64Array(NMAX) // (pooled: the K nearest visible neighbours of the fish being stepped)
const out4 = new Float64Array(4) // (pooled: one delayed sample)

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

/** Makes a school `ahead` m in front of the ship, to one side (submerged). `scale` (the quality ladder's particle scale) shrinks the count, at least 3. Every fish gets its own seeded personality. */
export function spawnSchool(st: SchoolState, ship: ShipMotion, ahead = 60, scale = 1): School {
  const A = TUNING.animals
  const n = Math.max(3, Math.round((A.fishMin + Math.floor(next(st) * (A.fishMax - A.fishMin + 1))) * scale))
  const sp = Math.hypot(ship.vx, ship.vz), fx = sp > 0.1 ? ship.vx / sp : 0, fz = sp > 0.1 ? ship.vz / sp : -1
  const side = next(st) < 0.5 ? 1 : -1, rx = -fz, rz = fx // (the right of the direction of travel: (fx, fz) turned a quarter)
  const fish: Fish[] = []
  for (let i = 0; i < n; i++) {
    let px = 0, pz = 0
    for (let tries = 0; tries < 12; tries++) { // (at least 3 m from every fish already placed: no one starts inside another)
      const lat = side * (10 + next(st) * 14), fwd = ahead + (next(st) - 0.5) * 24
      px = ship.x + fx * fwd + rx * lat; pz = ship.z + fz * fwd + rz * lat
      if (fish.every((o) => Math.hypot(o.x - px, o.z - pz) > 3)) break
    }
    const f: Fish = { id: i, x: px, z: pz, heading: Math.atan2(fx, fz), speed: 0, vx: ship.vx, vz: ship.vz, wander: next(st) * 6.28, leap: -1, leapT: 1, leapH: 3, nextLeap: 0,
      size: 1, cruise: 1, delay: 0.5, curious: 0.5, turn: 2, accel: 6, radius: 16, t: next(st) * 10, rng: hashString(`${st.rng}:fish:${i}`) || 1 }
    f.size = between(f, A.fishSize[0], A.fishSize[1]); f.cruise = between(f, A.fishCruise[0], A.fishCruise[1]); f.delay = between(f, A.fishDelay[0], A.fishDelay[1])
    f.curious = next(f); f.turn = between(f, A.fishTurn[0], A.fishTurn[1]); f.accel = between(f, A.fishAccel[0], A.fishAccel[1]); f.radius = 20 - 9 * f.curious
    f.nextLeap = between(f, A.leapEvery[0], A.leapEvery[1])
    fish.push(f)
  }
  const sc: School = { fish, slow: 0, hist: new Array<number>((n + 1) * 4 * HIST_CAP).fill(0), head: 0, hacc: 0 }
  for (let k = 0; k < HIST_CAP; k++) { sc.head = k; writeHist(sc, ship) } // (history starts as "always was here": no pop at spawn)
  return sc
}

/** Writes the ship's and every fish's present state as the newest history sample (into the slot `head`). */
function writeHist(sc: School, ship: ShipMotion): void {
  const stride = (sc.fish.length + 1) * 4, o = sc.head * stride
  sc.hist[o] = ship.x; sc.hist[o + 1] = ship.z; sc.hist[o + 2] = ship.vx; sc.hist[o + 3] = ship.vz
  for (let i = 0; i < sc.fish.length; i++) { const f = sc.fish[i]!, q = o + 4 + i * 4; sc.hist[q] = f.x; sc.hist[q + 1] = f.z; sc.hist[q + 2] = f.vx; sc.hist[q + 3] = f.vz }
}
/** Reads entity `e` (0 = the ship, i + 1 = fish i) `lag` seconds ago into out4 (x, z, vx, vz), interpolating between two samples. */
function readHist(sc: School, e: number, lag: number): Float64Array {
  const stride = (sc.fish.length + 1) * 4, L = Math.min(HIST_CAP - 2, Math.max(0, lag / HIST_DT)), k0 = Math.floor(L), fr = L - k0
  const a = ((sc.head - k0 + HIST_CAP * 2) % HIST_CAP) * stride + e * 4, b = ((sc.head - k0 - 1 + HIST_CAP * 2) % HIST_CAP) * stride + e * 4
  for (let j = 0; j < 4; j++) out4[j] = sc.hist[a + j]! * (1 - fr) + sc.hist[b + j]! * fr
  return out4
}

function stepFish(f: Fish, sc: School, ship: ShipMotion, dt: number, events: SchoolEvent[]): void {
  const A = TUNING.animals, K = Math.min(NMAX, A.fishNeighbours)
  f.t += dt
  // ONE ANIMAL, ONE MIND. It sees the ship (and its neighbours) NOT as they are but as they were `delay` s ago (its own seeded reaction time, 0.2-1.5 s) plus the time the news takes to travel
  // `fishSpread` m/s from the ship to it, so a change at the ship ripples outward from the nearest fish; a neighbour's turn then reaches the next fish after ITS delay in turn (slow propagation).
  // Classic boids on the delayed neighbours (the K nearest within `fishSense` m and `fishFov` degrees of its heading): separation (current positions: no collisions), alignment, cohesion. Towards the
  // ship: a follow pull to its OWN ring (bold fish close, shy ones far), the ship's velocity fed forward by its own cruise factor (so it overtakes, trails, drops back), and a swirl that grows as the ship slows.
  // Its velocity turns at most f.turn rad/s and changes by at most f.accel m/s^2: nothing snaps.
  const s0 = readHist(sc, 0, f.delay), dnow = Math.hypot(s0[0]! - f.x, s0[1]! - f.z) // (the travel time is from where the ship was one reaction time ago: no instant news from the live ship)
  const lag = f.delay + dnow / A.fishSpread
  const sh = readHist(sc, 0, lag)
  const sx = sh[0]!, sz = sh[1]!, svx = sh[2]!, svz = sh[3]!
  const speed = Math.hypot(svx, svz)
  const dx = sx - f.x, dz = sz - f.z
  const d = Math.max(0.01, Math.hypot(dx, dz)), ux = dx / d, uz = dz / d, ring = f.radius
  const pull = Math.max(-1, Math.min(2, (d - ring) / ring)), swirl = Math.max(0, 1 - speed / 5) * 5
  let wx = svx * f.cruise * 0.92 + ux * pull * 7 + -uz * swirl
  let wz = svz * f.cruise * 0.92 + uz * pull * 7 + ux * swirl
  f.wander += (next(f) - 0.5) * 3 * dt
  wx += Math.sin(f.wander) * 1.2; wz += Math.cos(f.wander) * 1.2
  // neighbours: the K nearest visible ones (insertion into the pooled arrays)
  let nn = 0
  const hx = Math.sin(f.heading), hz = Math.cos(f.heading), cosFov = Math.cos(A.fishFov * Math.PI / 360), sense2 = A.fishSense * A.fishSense
  for (let j = 0; j < sc.fish.length; j++) {
    const o = sc.fish[j]!
    if (o === f) continue
    const ox = o.x - f.x, oz = o.z - f.z, r2 = ox * ox + oz * oz
    if (r2 < 1.5 * 1.5 && r2 > 1e-6) { const r = Math.sqrt(r2), k = (1.5 - r) * 0.5 / r, px = f.x - ox * k, pz = f.z - oz * k; if (!ship.solid || !ship.solid(px, pz)) { f.x = px; f.z = pz } } // (hard floor: two fish never overlap; the push never moves a fish into a solid)
    if (r2 > sense2) continue
    const r = Math.sqrt(r2)
    if (r > 0.001 && r < 4 * 1.0) { const k = (4 - r) / 4 * A.fishSep / r; wx -= ox * k; wz -= oz * k } // separation reacts at once: it is collision avoidance, not social news
    if (r > 0.001 && (ox * hx + oz * hz) / r < cosFov) continue // outside the field of view: not perceived for alignment / cohesion
    let p = nn
    if (p >= K) { if (r >= nbD[K - 1]!) continue; p = K - 1 } else nn++
    while (p > 0 && nbD[p - 1]! > r) { nbD[p] = nbD[p - 1]!; nbIdx[p] = nbIdx[p - 1]!; p-- }
    nbD[p] = r; nbIdx[p] = j
  }
  if (nn > 0) {
    let avx = 0, avz = 0, cx = 0, cz = 0
    for (let q = 0; q < nn; q++) { const e = readHist(sc, nbIdx[q]! + 1, f.delay); cx += e[0]!; cz += e[1]!; avx += e[2]!; avz += e[3]! }
    cx /= nn; cz /= nn; avx /= nn; avz /= nn
    wx += (avx - f.vx) * A.fishAlign + (cx - f.x) * A.fishCohere; wz += (avz - f.vz) * A.fishAlign + (cz - f.z) * A.fishCohere
  }
  const top = Math.max(speed, 3) * f.cruise + 6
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
  // limited turn rate and acceleration: the velocity's direction turns toward the wish by at most f.turn rad/s, its length changes by at most f.accel m/s^2
  const cur = Math.hypot(f.vx, f.vz)
  let dir = cur > 0.05 ? Math.atan2(f.vx, f.vz) : Math.atan2(wx, wz)
  if (cur > 0.05 && want > 0.05) dir += Math.max(-f.turn * dt, Math.min(f.turn * dt, wrap(Math.atan2(wx, wz) - dir)))
  else if (want > 0.05) dir = Math.atan2(wx, wz)
  const len = cur + Math.max(-f.accel * dt, Math.min(f.accel * dt, want - cur))
  f.vx = Math.sin(dir) * len; f.vz = Math.cos(dir) * len
  f.speed = len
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
  // the history first (the newest sample = the state at the start of this step), then every fish steps reading it
  for (sc.hacc += dt; sc.hacc >= HIST_DT; sc.hacc -= HIST_DT) { sc.head = (sc.head + 1) % HIST_CAP; writeHist(sc, ship) }
  for (const f of sc.fish) stepFish(f, sc, ship, dt, st.events)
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
      return { id: f.id, x: f.x, y, z: f.z, rotX: -slope, rotY: f.heading + wig * 0.4, scale: sc * f.size, leaping: true }
    }
    return { id: f.id, x: f.x, y: ground - 0.55 * 1.628 * sc * f.size, z: f.z, rotX: 0, rotY: f.heading + wig, scale: sc * f.size, leaping: false }
  })
}
