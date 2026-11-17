// Fireworks (Q347, Pavel 2026-11-16: "let's also add fireworks to some of these, like bringing back a person or establishing a trade route"). Pure: no engine, no DOM;
// src/render/fireworks.ts draws the sparks as glowing billboards. A SHOW is a number of shells launched one after another from random points round a centre
// (a village): each rises to its burst height, bursts into a sphere of sparks of one colour, and the sparks slow (drag), fall (gravity) and fade.
// Deterministic from a seed (the shows' colours and timing), stepped by real seconds. The lists are compacted in place each step; a burst makes its sparks (48 small objects), nothing else
// is made per frame, and an empty display costs nothing.

export const FW = {
  /** Most sparks alive at once (oldest dropped first when a burst needs room). */
  maxSparks: 900,
  sparksPerShell: 48,
  /** Shell launch speed (m/s) and flight time to the burst (s). */
  rise: 34, flight: [1.1, 1.5] as const,
  /** Spark speed at the burst (m/s), drag (1/s), gravity (m/s²), life (s). */
  burst: [10, 17] as const, drag: 1.1, gravity: 7, life: [1.4, 2.1] as const,
  /** Launch points lie this far from the centre at most (m). */
  spread: 22,
} as const

/** Bright, saturated colours (RGB 0..1): additive glows on a bright sky need them. */
export const FW_COLOURS: readonly (readonly [number, number, number])[] = [[1, 0.3, 0.25], [1, 0.8, 0.2], [0.35, 1, 0.45], [0.35, 0.65, 1], [0.95, 0.4, 1], [1, 1, 0.85]]

export interface Shell { x: number; y: number; z: number; vy: number; left: number; colour: number }
export interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; colour: number }
export interface Show { x: number; y: number; z: number; shells: number; every: number; next: number; rng: number }
export interface Fireworks { shows: Show[]; shells: Shell[]; sparks: Spark[] }

export const newFireworks = (): Fireworks => ({ shows: [], shells: [], sparks: [] })

const rand = (s: { rng: number }): number => { let x = s.rng | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; s.rng = x >>> 0 || 1; return (s.rng % 1_000_000) / 1_000_000 }
const lerp = (r: readonly [number, number], u: number): number => r[0] + (r[1] - r[0]) * u

/** Starts a show over (x, y = ground, z): `shells` shells, one every `every` s (a big show: more and faster). */
export function launchShow(f: Fireworks, x: number, y: number, z: number, shells: number, every: number, seed: number): void {
  f.shows.push({ x, y, z, shells, every, next: 0, rng: (seed >>> 0) || 1 })
}

/** One step of `dt` world seconds: shows launch shells, shells rise and burst, sparks move and die. */
export function stepFireworks(f: Fireworks, dt: number): void {
  if (dt <= 0 || !fireworksActive(f)) return
  for (const s of f.shows) {
    s.next -= dt
    while (s.shells > 0 && s.next <= 0) {
      const a = rand(s) * Math.PI * 2, r = Math.sqrt(rand(s)) * FW.spread
      f.shells.push({ x: s.x + Math.cos(a) * r, y: s.y, z: s.z + Math.sin(a) * r, vy: FW.rise, left: lerp(FW.flight, rand(s)), colour: Math.floor(rand(s) * FW_COLOURS.length) })
      s.shells--
      s.next += s.every * (0.6 + 0.8 * rand(s))
    }
  }
  compact(f.shows, (s) => s.shells > 0)
  for (const sh of f.shells) {
    sh.y += sh.vy * dt; sh.vy -= FW.gravity * dt; sh.left -= dt
    if (sh.left <= 0) burst(f, sh)
  }
  compact(f.shells, (sh) => sh.left > 0)
  const k = Math.exp(-FW.drag * dt)
  for (const p of f.sparks) {
    p.vx *= k; p.vz *= k; p.vy = p.vy * k - FW.gravity * dt
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.age += dt
  }
  compact(f.sparks, (p) => p.age < p.life)
}

/** Keeps the items that pass, in order, in the same array. */
function compact<T>(a: T[], keep: (x: T) => boolean): void {
  let k = 0
  for (let i = 0; i < a.length; i++) if (keep(a[i]!)) a[k++] = a[i]!
  a.length = k
}

/** A shell bursts: a sphere of sparks (Fibonacci directions, so the sphere is even), its own colour. */
function burst(f: Fireworks, sh: Shell): void {
  const n = FW.sparksPerShell, seed = { rng: (Math.floor(sh.x * 7 + sh.z * 13) >>> 0) || 1 }
  const room = FW.maxSparks - f.sparks.length
  if (room < n) f.sparks.splice(0, n - room)
  const speed = lerp(FW.burst, rand(seed))
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996323
    const v = speed * (0.85 + 0.3 * rand(seed))
    f.sparks.push({ x: sh.x, y: sh.y, z: sh.z, vx: Math.cos(a) * r * v, vy: y * v + sh.vy, vz: Math.sin(a) * r * v, age: 0, life: lerp(FW.life, rand(seed)), colour: sh.colour })
  }
}

/** A spark's brightness 0..1: full at first, then fading out over its last 60 %, with a little twinkle. */
export function sparkGlow(p: Spark): number {
  const u = p.age / p.life
  const fade = u < 0.4 ? 1 : Math.max(0, 1 - (u - 0.4) / 0.6)
  return fade * (0.8 + 0.2 * Math.sin(p.age * 40 + p.x))
}

export const fireworksActive = (f: Fireworks): boolean => f.shows.length > 0 || f.shells.length > 0 || f.sparks.length > 0
