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
  /** Tight mode (Q265, Pavel 2026-11-14): instead of trading coverage against waste (`lambda`), a circle's radius is the distance from its centre to the nearest cell outside the shape plus this many metres, so no circle sticks out of the shape by more than about this (plus the grid's half cell); circles are added (up to `k`) until the shape is covered. */
  maxOver?: number
  /** Tight mode: shape cells deeper than this (m) inside the shape need no circle of their own (the circles round them already wall them in; nothing can get to them). */
  core?: number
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
  const dist = o.maxOver !== undefined ? edgeDistance(mask, n, cell) : undefined // metres from each shape cell's centre to the nearest cell outside the shape
  if (dist && o.core !== undefined) for (const i of inside) if (dist[i]! > o.core) cov[i] = 1 // a deep cell is walled in: nothing to cover
  let cands: Cand[] | undefined
  let heap: Cand[] = []
  for (let it = 0; it < o.k && inside.length; it++) {
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const j = z * n + x, q = z * (n + 1) + x
      ps[q + 1] = ps[q]! + (mask[j] && !cov[j] ? 1 : 0)
      pb[q + 1] = pb[q]! + (!mask[j] && !cov[j] ? 1 : 0)
    }
    let bi = -1, br = 0, bs = -Infinity
    if (dist) { // tight mode: one radius per centre; a centre's gain only ever falls as cells get covered, so the stale gains are upper bounds and only the best few are re-counted (lazy greedy)
      if (!cands) {
        cands = []
        for (const i of inside) {
          const ix = i % n, iz = (i - ix) / n
          if ((ix + iz) % step) continue
          const cx = (ix + 0.5 - h) * cell, cz = (iz + 0.5 - h) * cell, cap = o.limit ? Math.min(o.maxRadius, o.limit(cx, cz)) : o.maxRadius
          cands.push({ i, r: Math.min(cap, Math.max(cell * 0.5, dist[i]! - 0.5 * cell + o.maxOver!)), g: Infinity, at: -1 }) // (a cell centre is up to half a cell inside the real edge)
        }
        heap = cands
        for (let j = (heap.length >> 1) - 1; j >= 0; j--) siftDown(heap, j)
      }
      for (;;) { // `heap`: a max-heap of the candidates by their (stale) gain
        const c = heap[0]
        if (!c || c.g <= 0) break
        if (c.at === it) { bi = c.i; br = c.r; bs = c.g; break }
        const ix = c.i % n, iz = (c.i - ix) / n, rc = c.r / cell, rr = rc * rc
        let gain = 0
        for (let z = Math.max(0, Math.ceil(iz - rc)), z1 = Math.min(n - 1, Math.floor(iz + rc)); z <= z1; z++) {
          const w = Math.floor(Math.sqrt(rr - (z - iz) * (z - iz))), row = z * (n + 1)
          gain += ps[row + Math.min(n, ix + w + 1)]! - ps[row + Math.max(0, ix - w)]!
        }
        c.g = gain; c.at = it
        siftDown(heap, 0)
      }
    } else for (const i of inside) {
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
    if (bi < 0 || (dist && bs <= 0)) break
    const ix = bi % n, iz = (bi - ix) / n, rc = br / cell
    for (let z = Math.max(0, Math.floor(iz - rc)); z <= Math.min(n - 1, Math.ceil(iz + rc)); z++)
      for (let x = Math.max(0, Math.floor(ix - rc)); x <= Math.min(n - 1, Math.ceil(ix + rc)); x++)
        if ((x - ix) * (x - ix) + (z - iz) * (z - iz) <= rc * rc) cov[z * n + x] = 1
    out.push({ x: (ix + 0.5 - h) * cell, z: (iz + 0.5 - h) * cell, r: br })
  }
  const pad = o.pad ?? 0
  // What must be covered: every shape cell centre and every required point.
  const need: { x: number; z: number }[] = [...(o.points ?? [])]
  for (const i of inside) { if (dist && o.core !== undefined && dist[i]! > o.core) continue; const ix = i % n, iz = (i - ix) / n; need.push({ x: (ix + 0.5 - h) * cell, z: (iz + 0.5 - h) * cell }) }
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
  growToCover(out, need, o.reach, o.tol, o.maxOver !== undefined ? { maxGrow: o.maxOver + 0.5 * cell, r: 0.5 * cell, max: o.k + 100, cap: (x, z) => Math.max(0.5 * cell, (dist![Math.max(0, Math.min(n - 1, Math.floor(z / cell + h))) * n + Math.max(0, Math.min(n - 1, Math.floor(x / cell + h)))] ?? 0) - 0.5 * cell + o.maxOver! + 0.5 * cell) } : undefined)
  return out
}

interface Cand { i: number; r: number; g: number; at: number }
function siftDown(h: Cand[], j: number): void {
  for (;;) {
    const l = 2 * j + 1, r = l + 1
    let m = j
    if (l < h.length && h[l]!.g > h[m]!.g) m = l
    if (r < h.length && h[r]!.g > h[m]!.g) m = r
    if (m === j) return
    const t = h[j]!; h[j] = h[m]!; h[m] = t
    j = m
  }
}

/** Distance (m) from each shape cell's centre to the nearest cell centre outside the shape (the grid's edge counts as outside); 0 for cells outside. Exact Euclidean (Felzenszwalb's two-pass transform). */
export function edgeDistance(mask: Uint8Array, n: number, cell: number): Float64Array {
  const INF = 1e12, g = new Float64Array(n * n), f = new Float64Array(n + 2), d = new Float64Array(n + 2), v = new Int32Array(n + 2), zz = new Float64Array(n + 3)
  const pass = (get: (i: number) => number, put: (i: number, val: number) => void): void => { // 1D lower envelope of parabolas over the n cells plus one outside cell at each end
    const m = n + 2
    for (let i = 0; i < m; i++) f[i] = i === 0 || i === m - 1 ? 0 : get(i - 1)
    let k = 0; v[0] = 0; zz[0] = -INF; zz[1] = INF
    for (let q = 1; q < m; q++) {
      let s = ((f[q]! + q * q) - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!)
      while (s <= zz[k]!) { k--; s = ((f[q]! + q * q) - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!) }
      k++; v[k] = q; zz[k] = s; zz[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < m; q++) { while (zz[k + 1]! < q) k++; d[q] = (q - v[k]!) ** 2 + f[v[k]!]! }
    for (let i = 1; i < m - 1; i++) put(i - 1, d[i]!)
  }
  for (let x = 0; x < n; x++) pass((z) => (mask[z * n + x] ? INF : 0), (z, val) => { g[z * n + x] = val })
  const out = new Float64Array(n * n), tmp = new Float64Array(n)
  for (let z = 0; z < n; z++) { pass((x) => g[z * n + x]!, (x, val) => { tmp[x] = val }); for (let x = 0; x < n; x++) out[z * n + x] = mask[z * n + x] ? Math.sqrt(tmp[x]!) * cell : 0 }
  return out
}

/** Whatever `pts` the circles leave out: the circle that needs the least growth takes each one. */
export function growToCover(circles: FitCircle[], pts: readonly { x: number; z: number }[], reach = Infinity, tol = 0, small?: { maxGrow: number; r: number; cap: (x: number, z: number) => number; max: number }): void {
  for (const p of pts) {
    let best = -1, grow = Infinity, free = -1, freeGrow = Infinity, bestD = 0, freeD = 0 // `reach`: how far from (0, 0) a circle may extend (|centre| + r); a circle that would pass it only grows when no other can
    for (let k = 0; k < circles.length; k++) {
      const c = circles[k]!, d = Math.hypot(p.x - c.x, p.z - c.z) - c.r
      if (d <= tol + 1e-9) { best = -2; break }
      const cost = small ? d * (2 * c.r + d) : d // tight mode: the area the growth adds (growing a small circle is cheaper than swelling a big one that then sticks out everywhere else)
      if (cost < freeGrow) { freeGrow = cost; free = k; freeD = d }
      if (cost < grow && Math.hypot(c.x, c.z) + c.r + d + 1e-6 <= reach) { grow = cost; best = k; bestD = d }
    }
    if (best === -1) best = free, bestD = freeD
    grow = bestD
    if (best >= 0 && small && circles.length < small.max && (grow > small.maxGrow || circles[best]!.r + grow > small.cap(circles[best]!.x, circles[best]!.z))) circles.push({ x: p.x, z: p.z, r: small.r }) // a far point: a new small circle, not a swollen big one (the tight mode: nothing may stick out)
    else if (best >= 0) circles[best]!.r += grow + 1e-6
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
