// Q383 (Pavel, 2026-11-17: "put the dinghy a bit closer to the village, and add dust clouds to everywhere in the world except the tunnel between
// the player's ship and the village. this'll be special mode that'll be used just here, at the very start of the game."): the START STORM. While
// the player sails the dinghy (a new game, before the sand ship is theirs), thick dust clouds stand everywhere round the camera except a clear
// tunnel from the boat to the home village, so the village's light is the one thing to head for. Pure: where the clouds are and how dense each
// one is; src/render/startStorm.ts draws them as big soft billboards.

/** The tunnel: from the boat (a) to the village centre (b), `near` m wide (half) at the boat, widening to `far` at the village (it must hold the
 *  whole village), with `soft` m of fade at its edge. */
export interface Tunnel { ax: number; az: number; bx: number; bz: number; near: number; far: number; soft: number }

/** How clear point (x, z) is: 1 = inside the tunnel (no cloud), 0 = outside it (full cloud), between = its soft edge. Beyond the village the
 *  tunnel ends in a round cap of the village's width; behind the boat, a round cap of the boat's width (the boat is never in a cloud). */
export function clearAt(t: Tunnel, x: number, z: number): number {
  const dx = t.bx - t.ax, dz = t.bz - t.az, L2 = dx * dx + dz * dz
  const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - t.ax) * dx + (z - t.az) * dz) / L2)) : 0
  const px = t.ax + dx * u, pz = t.az + dz * u
  const half = t.near + (t.far - t.near) * u, d = Math.hypot(x - px, z - pz)
  return Math.max(0, Math.min(1, (half + t.soft - d) / t.soft))
}

export interface Cloud { x: number; z: number; y: number; size: number; alpha: number }

/** A small integer hash (deterministic jitter per grid cell). */
const hash = (i: number, j: number, k: number): number => {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** The clouds within `range` m of the camera (cx, cz): one per `cell` m grid cell, jittered (fixed in the world: they do not swim with the
 *  camera), `size` m across (0.8..1.3 x), floating `lift` m over the ground (`ground(x, z)`), each as dense as the tunnel leaves it (clouds fully
 *  inside the tunnel are left out). `out` is filled and returned (no allocation per frame beyond its growth). */
export function cloudsNear(t: Tunnel, cx: number, cz: number, range: number, cell: number, size: number, lift: number, ground: (x: number, z: number) => number, out: Cloud[] = []): Cloud[] {
  let n = 0
  const i0 = Math.floor((cx - range) / cell), i1 = Math.floor((cx + range) / cell), j0 = Math.floor((cz - range) / cell), j1 = Math.floor((cz + range) / cell)
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const x = (i + hash(i, j, 1)) * cell, z = (j + hash(i, j, 2)) * cell
    if (Math.hypot(x - cx, z - cz) > range) continue
    const a = 1 - clearAt(t, x, z)
    if (a <= 0.02) continue
    const c = out[n] ?? (out[n] = { x: 0, z: 0, y: 0, size: 0, alpha: 0 })
    const s = size * (0.8 + 0.5 * hash(i, j, 3))
    c.x = x; c.z = z; c.y = ground(x, z) + lift * (0.6 + 0.8 * hash(i, j, 4)); c.size = s; c.alpha = a
    n++
  }
  out.length = n
  return out
}
