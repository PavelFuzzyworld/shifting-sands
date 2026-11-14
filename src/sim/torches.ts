// Which lanterns get a real flame (Q230): the pure selection behind src/render/torches.ts. Every frame each light source offers its lantern points with a lit level 0..1;
// the nearest `max` points within `range` metres of the camera get a flame, the rest keep only their glow billboard. A point's flame fades out over the last `fade` share of the range.

export interface TorchCandidate { id: number; x: number; y: number; z: number; level: number }
export interface TorchPick { id: number; x: number; y: number; z: number; /** 0..1: lit level times the distance fade. */ level: number }

/** The nearest `max` candidates with level > 0 within `range` m of (cx, cy, cz), nearest first; each one's level is multiplied by a linear fade over the last `fade` share of the range. */
export function selectTorches(cands: readonly TorchCandidate[], cx: number, cy: number, cz: number, max: number, range: number, fade = 0.3): TorchPick[] {
  const near: { c: TorchCandidate; d: number }[] = []
  for (const c of cands) {
    if (c.level <= 0) continue
    const d = Math.hypot(c.x - cx, c.y - cy, c.z - cz)
    if (d < range) near.push({ c, d })
  }
  near.sort((a, b) => a.d - b.d)
  const w = Math.max(1e-6, range * fade)
  return near.slice(0, Math.max(0, Math.floor(max))).map(({ c, d }) => ({ id: c.id, x: c.x, y: c.y, z: c.z, level: c.level * Math.min(1, (range - d) / w) }))
}
