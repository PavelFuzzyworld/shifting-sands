// Camera occlusion by the big solid rocks (Q215, reworked for Q228). Pure: no engine, no DOM; main.ts feeds it the camera pole the engine placed,
// and the tests drive it with scripted runs round a rock wall. The pole from the ship (the pivot) to the wanted camera position is shortened to
// just before the first big rock circle it enters below the rock's top (`freeFraction`): fast in, slow out (`occlusionPull` / `occlusionRelease`).
// Shortening used to scale the whole pole, height included, so a camera pulled in to 8 m at the lowest pitch sat 0.8 m above the ship's pivot, level
// with the hull (Pavel 2026-11-11: "the camera goes under the ship" circling the wall). Now the pull-in is HORIZONTAL first: the camera keeps its
// height above the ship (up to `occlusionMinHeight` while pulled in, and never less than `minHeightAboveShip` while pulled in), so the pole steepens
// instead of diving.
import { freeFraction, type ColliderHash } from './collision.ts'
import { TUNING } from './tuning.ts'

export interface OcclusionState {
  /** The share of the pole left after the pull-in (1 = none). */
  occl: number
}
export const newOcclusion = (): OcclusionState => ({ occl: 1 })

/** The camera position after the pull-in, written into `p` (the wanted position from the engine) given the pivot `pv`; returns whether it moved. */
export function occludeCamera(h: ColliderHash | undefined, st: OcclusionState, pv: { x: number; y: number; z: number }, p: { x: number; y: number; z: number }, dt = 1 / 60): boolean {
  const K = TUNING.camera
  const oy0 = p.y - pv.y
  if (h) {
    const len = Math.hypot(p.x - pv.x, p.z - pv.z), pole = Math.hypot(p.x - pv.x, p.y - pv.y, p.z - pv.z)
    const free = len > 1e-3 ? Math.max(K.occlusionMinDistance / pole, freeFraction(h, pv.x, pv.y, pv.z, p.x, p.y, p.z, K.occlusionMinRadius, K.occlusionMargin)) : 1
    st.occl = free < st.occl ? st.occl + (free - st.occl) * (1 - Math.exp(-dt / K.occlusionPull)) : st.occl + (Math.min(1, free) - st.occl) * (1 - Math.exp(-dt / K.occlusionRelease))
  }
  const o = st.occl
  let oy = oy0
  if (o < 0.999) { // horizontal pull-in; the height drops only as far as occlusionMinHeight
    p.x = pv.x + (p.x - pv.x) * o; p.z = pv.z + (p.z - pv.z) * o
    oy = Math.max(oy0 * o, Math.min(oy0, K.occlusionMinHeight))
  }
  // the floor above the ship only while a rock pulls the camera in (fading in with the pull), so the normal camera, close zoom at the lowest pitch included, is untouched
  oy = Math.max(oy, K.minHeightAboveShip * Math.min(1, (1 - o) / 0.15))
  const moved = o < 0.999 || oy !== oy0
  p.y = pv.y + oy
  return moved
}
