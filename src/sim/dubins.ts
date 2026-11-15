// Shortest paths of bounded curvature (Dubins, 1957) between two poses: arcs of radius r and straight lines. Pure maths, no engine.
// Math frame: x and z are the plane's axes, theta is the heading counter-clockwise from +x (towards +z). The game's heading psi
// (forward = (-sin psi, -cos psi), src/sim/axes.ts) converts as theta = -psi - PI/2 and psi = -theta - PI/2. 'L' means a counter-clockwise
// arc in this frame (the names are only labels). The closed forms are the Shkel-Lumelsky ones on the normalised problem
// (distance d = dist / r, angles alpha and beta relative to the line between the poses).

export type Word = 'LSL' | 'RSR' | 'LSR' | 'RSL' | 'RLR' | 'LRL'
export interface Pose2 { x: number; z: number; theta: number }
export interface DubinsPath {
  start: Pose2
  r: number
  word: Word
  /** The three segments' lengths in metres (arc, straight or arc, arc); a straight word's middle one is the straight. */
  seg: [number, number, number]
  length: number
}

const TAU = 2 * Math.PI
const mod2pi = (a: number): number => { const m = a % TAU; return m < 0 ? m + TAU : m }

/** The game heading psi as the math angle, and back. */
export const thetaOf = (psi: number): number => -psi - Math.PI / 2
export const psiOf = (theta: number): number => -theta - Math.PI / 2

/** Every feasible Dubins word from `a` to `b` with turn radius `r`, shortest first (LSL and RSR always exist). */
export function dubinsAll(a: Pose2, b: Pose2, r: number): DubinsPath[] {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) / r, th = Math.atan2(dz, dx)
  const al = mod2pi(a.theta - th), be = mod2pi(b.theta - th)
  const sa = Math.sin(al), sb = Math.sin(be), ca = Math.cos(al), cb = Math.cos(be), cab = Math.cos(al - be)
  const out: DubinsPath[] = []
  const add = (word: Word, t: number, p: number, q: number): void => {
    if (!Number.isFinite(t + p + q)) return
    out.push({ start: a, r, word, seg: [t * r, p * r, q * r], length: (t + p + q) * r })
  }
  { // LSL
    const p2 = 2 + d * d - 2 * cab + 2 * d * (sa - sb), t1 = Math.atan2(cb - ca, d + sa - sb)
    if (p2 >= 0) add('LSL', mod2pi(-al + t1), Math.sqrt(p2), mod2pi(be - t1))
  }
  { // RSR
    const p2 = 2 + d * d - 2 * cab + 2 * d * (sb - sa), t1 = Math.atan2(ca - cb, d - sa + sb)
    if (p2 >= 0) add('RSR', mod2pi(al - t1), Math.sqrt(p2), mod2pi(-be + t1))
  }
  { // LSR
    const p2 = -2 + d * d + 2 * cab + 2 * d * (sa + sb)
    if (p2 >= 0) { const p = Math.sqrt(p2), t2 = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p); add('LSR', mod2pi(-al + t2), p, mod2pi(-be + t2)) }
  }
  { // RSL
    const p2 = d * d - 2 + 2 * cab - 2 * d * (sa + sb)
    if (p2 >= 0) { const p = Math.sqrt(p2), t2 = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p); add('RSL', mod2pi(al - t2), p, mod2pi(be - t2)) }
  }
  { // RLR
    const tmp = (6 - d * d + 2 * cab + 2 * d * (sa - sb)) / 8
    if (Math.abs(tmp) <= 1) { const p = mod2pi(TAU - Math.acos(tmp)), t = mod2pi(al - Math.atan2(ca - cb, d - sa + sb) + p / 2); add('RLR', t, p, mod2pi(al - be - t + p)) }
  }
  { // LRL
    const tmp = (6 - d * d + 2 * cab + 2 * d * (-sa + sb)) / 8
    if (Math.abs(tmp) <= 1) { const p = mod2pi(TAU - Math.acos(tmp)), t = mod2pi(-al - Math.atan2(ca - cb, d + sa - sb) + p / 2); add('LRL', t, p, mod2pi(be - al - t + p)) }
  }
  return out.sort((p, q) => p.length - q.length)
}

/** Moves a pose `s` metres along one segment: kind 'L' / 'R' = an arc of radius r (counter-clockwise / clockwise), 'S' = a straight line. */
function advance(p: Pose2, kind: 'L' | 'R' | 'S', s: number, r: number): Pose2 {
  if (kind === 'S') return { x: p.x + s * Math.cos(p.theta), z: p.z + s * Math.sin(p.theta), theta: p.theta }
  const phi = s / r
  if (kind === 'L') return { x: p.x + r * (Math.sin(p.theta + phi) - Math.sin(p.theta)), z: p.z - r * (Math.cos(p.theta + phi) - Math.cos(p.theta)), theta: p.theta + phi }
  return { x: p.x + r * (Math.sin(p.theta) - Math.sin(p.theta - phi)), z: p.z - r * (Math.cos(p.theta) - Math.cos(p.theta - phi)), theta: p.theta - phi }
}

/** The pose `s` metres along the path (clamped to 0..length), by integrating the three segments exactly. */
export function dubinsPose(p: DubinsPath, s: number): Pose2 {
  const kinds = [p.word[0]!, p.word[1] === 'S' ? 'S' : p.word[1]!, p.word[2]!] as ('L' | 'R' | 'S')[]
  let left = Math.max(0, Math.min(p.length, s)), pose = p.start
  for (let i = 0; i < 3; i++) {
    const seg = Math.min(left, p.seg[i]!)
    pose = advance(pose, kinds[i]!, seg, p.r)
    left -= seg
    if (left <= 0) break
  }
  return pose
}
