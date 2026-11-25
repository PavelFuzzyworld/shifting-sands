// The spyglass's camera flight (Pavel 2026-11-25: "the transition to and from spyglass is instant ... fly to the top of the mast
// and start observing from there, or fly back from the top of the mast to the normal camera position"). Opening, the camera flies
// from where it is up to the masthead eye, turning to the glass's view and narrowing to its field of view; the scope and its aim come at
// the end, the boat hides near the top. Closing, it flies back from the masthead to the orbit camera. Pure: the poses in, a pose out.
import { TUNING } from './tuning.ts'

/** A camera: where it is, a point it looks at, its field of view (deg). */
export interface CamPose { x: number; y: number; z: number; ax: number; ay: number; az: number; fov: number }
/** A flight under way: which way, how long it has run (s), the pose it left from (fixed when it began) and `k0`, the share of the whole way already behind it when it began (0; more when it turned back mid-flight). */
export interface GlassFly { dir: 'in' | 'out'; t: number; from: CamPose; k0: number }

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const smooth = (t: number): number => t * t * (3 - 2 * t)

/** A whole flight's length (s). */
export const flyLength = (dir: GlassFly['dir']): number => (dir === 'in' ? TUNING.spyglass.flyIn : TUNING.spyglass.flyOut)
/** This flight's length (s): the part of the way still to go. */
export const flyDuration = (f: GlassFly): number => flyLength(f.dir) * (1 - f.k0)
/** How far along this flight (0..1, eased in and out): the camera's blend from `from` to the target. */
export const flyK = (f: GlassFly): number => smooth(clamp01(f.t / Math.max(1e-3, flyDuration(f))))
/** How far along the WHOLE way between the two ends (0..1): what the boat's hiding goes by. */
export const flyProgress = (f: GlassFly): number => f.k0 + (1 - f.k0) * flyK(f)
/** Has it arrived? */
export const flyDone = (f: GlassFly): boolean => f.t >= flyDuration(f)
/** A new flight `dir` from the camera's pose `at`: when one the other way is under way (closed just after opening, or reopened on the way down), it turns back from where it is, the way already flown counted (so the boat's hiding and the time follow the camera, not a fresh start). */
export const startFly = (dir: GlassFly['dir'], at: CamPose, was?: GlassFly): GlassFly => ({ dir, t: 0, from: { ...at }, k0: was && was.dir !== dir ? 1 - flyProgress(was) : 0 })

/** The pose `k` (0..1) of the way from `a` to `b`: the position and the field of view straight between them, the view's direction turned between theirs (a normalised blend, so it never swings through the back), the look distance between theirs. */
export function blendPose(a: CamPose, b: CamPose, k: number): CamPose {
  const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k
  const da = [a.ax - a.x, a.ay - a.y, a.az - a.z], db = [b.ax - b.x, b.ay - b.y, b.az - b.z]
  const la = Math.hypot(da[0]!, da[1]!, da[2]!) || 1, lb = Math.hypot(db[0]!, db[1]!, db[2]!) || 1
  let dx = da[0]! / la * (1 - k) + db[0]! / lb * k, dy = da[1]! / la * (1 - k) + db[1]! / lb * k, dz = da[2]! / la * (1 - k) + db[2]! / lb * k
  let l = Math.hypot(dx, dy, dz)
  if (l < 1e-6) { dx = db[0]! / lb; dy = db[1]! / lb; dz = db[2]! / lb; l = 1 } // (exactly opposite directions: take the target's)
  const L = la + (lb - la) * k
  return { x, y, z, ax: x + dx / l * L, ay: y + dy / l * L, az: z + dz / l * L, fov: a.fov + (b.fov - a.fov) * k }
}

/** Is the player's boat hidden at this point of the flight? Over the part of the flight nearest the masthead (1 - `flyHide` of it), either way: there the mast and sail would fill the view. */
export const boatHidden = (f: GlassFly): boolean => (f.dir === 'in' ? flyProgress(f) >= TUNING.spyglass.flyHide : flyProgress(f) < 1 - TUNING.spyglass.flyHide)
