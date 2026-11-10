// Seeded PRNG with named sub-streams. Pure: no engine, no DOM.

/** mulberry32: small, fast, good enough for gameplay. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** FNV-1a hash of a string, for deriving stream seeds. */
export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** An independent stream for `name`: adding a consumer never shifts another stream. */
export function stream(seed: number, name: string): () => number {
  return mulberry32((seed ^ hashString(name)) >>> 0)
}
