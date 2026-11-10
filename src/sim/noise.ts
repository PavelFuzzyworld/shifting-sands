// Deterministic value noise and fbm. Pure.
import { hashString } from './rng.ts'

function hash2(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/** Value noise in 0..1. */
export function noise2(seed: number, x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = smooth(x - xi), fy = smooth(y - yi)
  const a = hash2(seed, xi, yi), b = hash2(seed, xi + 1, yi)
  const c = hash2(seed, xi, yi + 1), d = hash2(seed, xi + 1, yi + 1)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/** Fractal noise in 0..1. */
export function fbm(seed: number, x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, norm = 0, f = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(seed + i * 101, x * f, y * f)
    norm += amp
    amp *= 0.5
    f *= 2
  }
  return sum / norm
}

export const seedFromString = hashString
