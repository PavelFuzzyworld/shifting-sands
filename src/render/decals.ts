// Decals shared by the sail logos (src/render/logos.ts, Q366) and the damage marks (src/render/damageMarks.ts, Q586): a grid mesh bent to a surface, the ship sails' shapes. Decals are opaque and alpha cut (the 3D pass drops texels under half alpha),
// so they need no sorting and shade like the surface under them.
import type { Vector3 } from 'littlejsengine'
import { Mesh, vec2 } from 'littlejsengine'

/** A decal: a grid whose vertex (u, v) (u to the viewer's right, v down, both 0..1) is at `at(u, v)`; faces the viewer (counter clockwise seen from the front). `uv` = the rect of the texture it shows (x, y, w, h; 0..1, default all of it). */
export function decalMesh(at: (u: number, v: number) => Vector3, nu: number, nv: number, uv: readonly [number, number, number, number] = [0, 0, 1, 1]): Mesh {
  const pts: Vector3[] = [], uvs = [], idx: number[] = []
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pts.push(at(i / nu, j / nv)); uvs.push(vec2(uv[0] + uv[2] * i / nu, uv[1] + uv[3] * j / nv)) }
  const row = nu + 1
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const tl = j * row + i, tr = tl + 1, bl = tl + row, br = bl + 1
    idx.push(tl, bl, br, tl, br, tr)
  }
  return new Mesh().addTriangles(pts, idx, undefined, uvs).computeNormals(true)
}

/** z of a sail face at height y (piecewise linear through [y, z] points, flat beyond the ends). */
export const profile = (pts: readonly (readonly [number, number])[], y: number): number => {
  if (y <= pts[0]![0]) return pts[0]![1]
  for (let i = 1; i < pts.length; i++) { const [y0, z0] = pts[i - 1]!, [y1, z1] = pts[i]!; if (y <= y1) return z0 + (z1 - z0) * (y - y0) / (y1 - y0) }
  return pts[pts.length - 1]![1]
}

/** The square sails of the ship models (ship-small has sail-a, ship-medium and -large sail-a and sail-b), in model space (the glTF node's translation added to the vertices read from the file): the canvas is flat across x and bellies
 *  toward the bow (+z); `aft`/`fore` are its two faces as [y, z] points, `y` its centre height and `size` the logo's side (m). The sail's own translation (ty, tz) comes from the model's node (src/sim/modelFootprints.ts): the sails are the same shape on every ship. */
export const SHIP_SAILS: Record<string, { aft: [number, number][]; fore: [number, number][]; y: number; size: number }> = {
  'sail-a': { aft: [[0.39, 0.09], [1.39, 0.58], [2.36, 0.74], [3.34, 0.58], [4.33, 0.09]], fore: [[0.33, 0.22], [1.3, 0.91], [2.36, 1.07], [3.42, 0.91], [4.1, 0.21]], y: 2.36, size: 2.6 },
  'sail-b': { aft: [[0.37, 0.12], [1.1, 0.49], [1.81, 0.61], [2.52, 0.49], [3.25, 0.12]], fore: [[0.55, 0.21], [1.04, 0.74], [1.81, 0.86], [2.59, 0.74], [3.08, 0.21]], y: 1.81, size: 2.0 },
}
/** The gap (m) between a decal and the canvas. */
export const LIFT = 0.04


/** The foot (model space y: the sail's lowest edge, toward the deck) of a ship sail part `name` whose node sits at height `ty`: a LOST sail is lowered (squashed) down onto it, toward the deck (Q586; Pavel 2026-11-22: it comes DOWN, not bunched at the masthead). */
export function sailFoot(name: string, ty: number): number | undefined {
  const s = SHIP_SAILS[name]
  return s ? ty + Math.min(...s.aft.map((p) => p[0]), ...s.fore.map((p) => p[0])) : undefined
}
