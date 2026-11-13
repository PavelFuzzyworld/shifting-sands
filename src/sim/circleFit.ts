// Fits a few circles to a shape given as an occupancy grid (Q265): greedy cover that favours circles hugging the shape and punishes the area they put
// outside it. Pure: no engine, no DOM. Used by mounds.ts at run time (the union of a rock's sand patches) and by tools/measure-models.mjs offline (a model's
// mesh projected onto the ground), so the solid circles of every model follow its real silhouette instead of a ring around its bounding box.

export interface FitCircle { x: number; z: number; r: number }

export interface FitOptions {
  /** How many circles. */
  k: number
  /** Cost of one grid cell a circle puts outside the shape, against the gain of one cell it covers (1: equal; higher = tighter and less complete). */
  lambda?: number
  /** How many radii are tried per centre (evenly up to `maxRadius`). */
  radii?: number
  /** The largest radius tried (m). */
  maxRadius: number
  /** Only every `step`-th cell (in x + z) is a candidate centre. */
  step?: number
  /** Points (m) that must end inside some circle (a circle grows to take one in); the grid only knows cell centres. */
  points?: readonly { x: number; z: number }[]
  /** Added to every radius (m) before the points pass (covers the part of an edge cell the grid centre misses). */
  pad?: number
  /** Restricts a circle: the largest radius a circle centred at (x, z) may have (the foot disc of a rock). */
  limit?: (x: number, z: number) => number
  /** How far from (0, 0) a circle may reach (|centre| + r): the last growing pass prefers circles that stay inside it. */
  reach?: number
  /** A point may stay this far (m) outside every circle (thin tips of the shape that a circle would have to swell for). */
  tol?: number
}

/** `mask` is n x n cells of `cell` metres, the grid centred on (0, 0); cell (ix, iz) has its centre at ((ix + 0.5 - n / 2) cell, (iz + 0.5 - n / 2) cell). */
export function fitCircles(mask: Uint8Array, n: number, cell: number, o: FitOptions): FitCircle[] {
  const lambda = o.lambda ?? 1, nr = o.radii ?? 10, step = o.step ?? 2, h = n / 2
  const inside: number[] = []
  for (let i = 0; i < n * n; i++) if (mask[i]) inside.push(i)
  const cov = new Uint8Array(n * n)
  const out: FitCircle[] = []
  // Row prefix sums of the not-yet-covered shape cells (`ps`) and of the not-yet-covered cells outside it (`pb`): a circle's gain and waste are then a sum over its rows, not over its cells.
  const ps = new Int32Array(n * (n + 1)), pb = new Int32Array(n * (n + 1))
  for (let it = 0; it < o.k && inside.length; it++) {
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const j = z * n + x, q = z * (n + 1) + x
      ps[q + 1] = ps[q]! + (mask[j] && !cov[j] ? 1 : 0)
      pb[q + 1] = pb[q]! + (!mask[j] && !cov[j] ? 1 : 0)
    }
    let bi = -1, br = 0, bs = -Infinity
    for (const i of inside) {
      const ix = i % n, iz = (i - ix) / n
      if ((ix + iz) % step) continue
      const cx = (ix + 0.5 - h) * cell, cz = (iz + 0.5 - h) * cell, cap = o.limit ? Math.min(o.maxRadius, o.limit(cx, cz)) : o.maxRadius
      for (let q = 1; q <= nr; q++) {
        const r = cap * q / nr, rc = r / cell, rr = rc * rc
        let gain = 0, bad = 0
        for (let z = Math.max(0, Math.ceil(iz - rc)), z1 = Math.min(n - 1, Math.floor(iz + rc)); z <= z1; z++) {
          const w = Math.floor(Math.sqrt(rr - (z - iz) * (z - iz))), x0 = Math.max(0, ix - w), x1 = Math.min(n, ix + w + 1), row = z * (n + 1)
          gain += ps[row + x1]! - ps[row + x0]!
          bad += pb[row + x1]! - pb[row + x0]!
        }
        const s = gain - lambda * bad
        if (s > bs) { bs = s; bi = i; br = r }
      }
    }
    if (bi < 0) break
    const ix = bi % n, iz = (bi - ix) / n, rc = br / cell
    for (let z = Math.max(0, Math.floor(iz - rc)); z <= Math.min(n - 1, Math.ceil(iz + rc)); z++)
      for (let x = Math.max(0, Math.floor(ix - rc)); x <= Math.min(n - 1, Math.ceil(ix + rc)); x++)
        if ((x - ix) * (x - ix) + (z - iz) * (z - iz) <= rc * rc) cov[z * n + x] = 1
    out.push({ x: (ix + 0.5 - h) * cell, z: (iz + 0.5 - h) * cell, r: br })
  }
  const pad = o.pad ?? 0
  // What must be covered: every shape cell centre and every required point.
  const need: { x: number; z: number }[] = [...(o.points ?? [])]
  for (const i of inside) { const ix = i % n, iz = (i - ix) / n; need.push({ x: (ix + 0.5 - h) * cell, z: (iz + 0.5 - h) * cell }) }
  // Tighten: each circle shrinks to the farthest point only it covers (the radii tried are coarse steps), then padded.
  for (let pass = 0; pass < 2; pass++) {
    const far = new Float64Array(out.length) // per circle: the farthest point only it covers (one sweep over the points: the sole covering circle of each)
    for (const p of need) {
      let sole = -1, cnt = 0, sd = 0
      for (let k = 0; k < out.length && cnt < 2; k++) { const d = Math.hypot(p.x - out[k]!.x, p.z - out[k]!.z); if (d <= out[k]!.r + 1e-9) { cnt++; sole = k; sd = d } }
      if (cnt === 1 && sd > far[sole]!) far[sole] = sd
    }
    for (let k = 0; k < out.length; k++) out[k]!.r = Math.max(far[k]! + pad, cell * 0.5)
  }
  growToCover(out, need, o.reach, o.tol)
  return out
}

/** Whatever `pts` the circles leave out: the circle that needs the least growth takes each one. */
export function growToCover(circles: FitCircle[], pts: readonly { x: number; z: number }[], reach = Infinity, tol = 0): void {
  for (const p of pts) {
    let best = -1, grow = Infinity, free = -1, freeGrow = Infinity // `reach`: how far from (0, 0) a circle may extend (|centre| + r); a circle that would pass it only grows when no other can
    for (let k = 0; k < circles.length; k++) {
      const c = circles[k]!, d = Math.hypot(p.x - c.x, p.z - c.z) - c.r
      if (d <= tol + 1e-9) { best = -2; break }
      if (d < freeGrow) { freeGrow = d; free = k }
      if (d < grow && Math.hypot(c.x, c.z) + c.r + d + 1e-6 <= reach) { grow = d; best = k }
    }
    if (best === -1) best = free, grow = freeGrow
    if (best >= 0) circles[best]!.r += grow + 1e-6
  }
}

/** The smallest circle holding all `pts` (Welzl's iterative form over a few passes; exact enough for fitting: the result always holds every point). */
export function enclosingCircle(pts: readonly { x: number; z: number }[]): FitCircle {
  if (!pts.length) return { x: 0, z: 0, r: 0 }
  // Ritter-style: start from the extreme pair, grow to take every point in, repeat while it still shrinks.
  let a = pts[0]!
  for (const p of pts) if ((p.x - a.x) ** 2 + (p.z - a.z) ** 2 > 0) { a = p; break }
  let far = (q: { x: number; z: number }) => pts.reduce((m, p) => ((p.x - q.x) ** 2 + (p.z - q.z) ** 2 > (m.x - q.x) ** 2 + (m.z - q.z) ** 2 ? p : m), pts[0]!)
  const b = far(a), c = far(b)
  let x = (b.x + c.x) / 2, z = (b.z + c.z) / 2, r = Math.hypot(b.x - c.x, b.z - c.z) / 2
  for (let pass = 0; pass < 4; pass++) {
    for (const p of pts) {
      const d = Math.hypot(p.x - x, p.z - z)
      if (d > r) { const nr = (r + d) / 2, k = (nr - r) / d; x += (p.x - x) * k; z += (p.z - z) * k; r = nr }
    }
  }
  r = 0
  for (const p of pts) r = Math.max(r, Math.hypot(p.x - x, p.z - z))
  return { x, z, r }
}

/** `k` circles by clustering: the shape's cell centres (and the `points`) are split into k groups round k centres (farthest-point seeds, then a few rounds of "assign to the nearest centre, move the centre to the middle of the group's enclosing circle"), and each group gets its enclosing circle. Tight for elongated shapes; cheap. */
export function clusterCircles(mask: Uint8Array, n: number, cell: number, k: number, points: readonly { x: number; z: number }[] = [], pad = 0): FitCircle[] {
  const h = n / 2, pts: { x: number; z: number }[] = [...points]
  for (let i = 0; i < n * n; i++) if (mask[i]) { const ix = i % n, iz = (i - ix) / n; pts.push({ x: (ix + 0.5 - h) * cell, z: (iz + 0.5 - h) * cell }) }
  if (!pts.length) return []
  let cs: { x: number; z: number }[] = [{ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, z: pts.reduce((s, p) => s + p.z, 0) / pts.length }]
  while (cs.length < k) { // the point farthest from every seed so far
    let best = pts[0]!, bd = -1
    for (const p of pts) { let d = Infinity; for (const c of cs) d = Math.min(d, (p.x - c.x) ** 2 + (p.z - c.z) ** 2); if (d > bd) { bd = d; best = p } }
    cs.push({ x: best.x, z: best.z })
  }
  let groups: { x: number; z: number }[][] = []
  for (let it = 0; it < 10; it++) {
    groups = cs.map(() => [])
    for (const p of pts) { let bi = 0, bd = Infinity; cs.forEach((c, i) => { const d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2; if (d < bd) { bd = d; bi = i } }); groups[bi]!.push(p) }
    cs = groups.map((g, i) => (g.length ? enclosingCircle(g) : cs[i]!))
  }
  const out = groups.filter((g) => g.length).map((g) => { const c = enclosingCircle(g); return { x: c.x, z: c.z, r: c.r + pad } })
  growToCover(out, pts)
  return out
}
