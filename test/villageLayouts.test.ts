// Village variety (Q300 slice 2): a village built from any size class / wall shape / orientation is sound: nothing overlaps, every spot is reachable, the docks and berth lie on the harbour side relative to the gate wall, everything stands on the flat pad.
import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/sim/tuning.ts'
import { buildWorld } from '../src/sim/world.ts'
import { DOCK_SLOTS, layoutSeed, layoutVillage, type Village } from '../src/sim/village.ts'
import { pathBetween, walkBlockers } from '../src/sim/villagePaths.ts'
import { CLASS_TABLE, DOCKS_BY_SIZE, DOCK_LANE, dockSides, makeSpec, type SizeClass } from '../src/sim/villageSpec.ts'
import type { Deck } from '../src/sim/villageSpots.ts'
import { CI_PERF } from './soak.ts'

const HARBOR: readonly [number, number] = [0, 1]
const cases: { tag: string; size: SizeClass; shape: Parameters<typeof makeSpec>[1]; along: boolean; mirror: boolean }[] = []
for (const size of ['XS', 'S', 'M', 'L', 'XL'] as const) for (const shape of CLASS_TABLE[size].shapes) for (const along of shape === 'rect' ? [false, true] : [false]) for (const mirror of shape === 'ell' ? [false, true] : [false])
  cases.push({ tag: `${size} ${shape}${along ? ' along' : ''}${mirror ? ' mirror' : ''}`, size, shape, along, mirror })

const build = (c: (typeof cases)[number], s: number): Village => layoutVillage(layoutSeed(s, 1), 0, 0, HARBOR, DOCK_SLOTS, makeSpec(c.size, c.shape, { along: c.along, mirror: c.mirror, houseRoll: ((s * 37) % 10) / 10 }))
/** local (a, b) of a world point for the harbour [0, 1]: a = -z... see village.ts (rx, rz) = (-hz, hx) = (-1, 0): a = -x, b = z. */
const loc = (x: number, z: number): [number, number] => [-x, z]

const corners = (d: Deck): [number, number][] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => { const lx = sx! * d.hx, lz = sz! * d.hz, c = Math.cos(d.yaw), s = Math.sin(d.yaw); return [d.x + lx * c + lz * s, d.z - lx * s + lz * c] })
const overlap = (p: Deck, q: Deck): boolean => { // separating axis test of two boxes
  for (const d of [p, q]) for (const ax of [[Math.cos(d.yaw), -Math.sin(d.yaw)], [Math.sin(d.yaw), Math.cos(d.yaw)]] as const) {
    const pr = (cs: [number, number][]): [number, number] => { const v = cs.map(([x, z]) => x * ax[0] + z * ax[1]); return [Math.min(...v), Math.max(...v)] }
    const a = pr(corners(p)), b = pr(corners(q))
    if (a[1] <= b[0] + 1e-6 || b[1] <= a[0] + 1e-6) return false
  }
  return true
}
const boxCircle = (d: Deck, x: number, z: number): number => {
  const dx = x - d.x, dz = z - d.z, c = Math.cos(d.yaw), s = Math.sin(d.yaw)
  return Math.hypot(Math.max(Math.abs(dx * c - dz * s) - d.hx, 0), Math.max(Math.abs(dx * s + dz * c) - d.hz, 0))
}

describe('villages of every class and shape (Q300)', () => {
  it('are deterministic and carry their spec (size, shape, front, padExtra, bounds)', () => {
    for (const c of cases) {
      const v = build(c, 1), w = build(c, 1)
      expect(v.placements, c.tag).toEqual(w.placements)
      expect(v.size).toBe(c.size)
      expect(v.shape).toBe(c.shape)
      expect(v.front).toBe(v.spec.front)
      expect(v.houses).toBe(v.spec.houses)
    }
  })

  it('have the houses, the garden, the docks of their class (Q338: XS 1, S 1, M 2, L 2, XL 3), and at most the stalls of their class; bigger classes have more houses', () => {
    for (const c of cases) for (let s = 1; s <= 5; s++) {
      const v = build(c, s), stalls = v.spots.filter((p) => p.kind === 'stall').length
      expect(v.spots.filter((p) => p.kind === 'door').length, `${c.tag} seed ${s}`).toBe(v.houses)
      expect(v.garden, `${c.tag} seed ${s} garden`).toBeDefined()
      expect(v.garden!.cells.length).toBe(v.spec.garden.cols * v.spec.garden.rows)
      expect(v.docks.length).toBe(DOCKS_BY_SIZE[c.size])
      expect(v.sites).toHaveLength(DOCKS_BY_SIZE[c.size])
      expect(stalls, `${c.tag} seed ${s}`).toBeLessThanOrEqual(v.spec.stallCap)
      if (c.size === 'L' || c.size === 'XL') expect(stalls, `${c.tag} seed ${s} has a market`).toBeGreaterThanOrEqual(1)
      expect(v.beds.length, `${c.tag} seed ${s}: houses*2+2 people all get a bed or a mat`).toBeGreaterThanOrEqual(v.houses * TUNING.villagers.perHouse + TUNING.villagers.extra)
    }
  })

  it('have no overlapping solid things and no overlapping decks, and no deck near a wall or tower', () => {
    for (const c of cases) for (let s = 1; s <= 5; s++) {
      const v = build(c, s), cs = v.colliders.filter((q) => q.kind !== 'wall')
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++)
        expect(Math.hypot(cs[i]!.x - cs[j]!.x, cs[i]!.z - cs[j]!.z), `${c.tag} seed ${s}: ${cs[i]!.kind}#${i} vs ${cs[j]!.kind}#${j}`).toBeGreaterThanOrEqual(cs[i]!.r + cs[j]!.r - 0.01)
      for (let i = 0; i < v.decks.length; i++) for (let j = i + 1; j < v.decks.length; j++) expect(overlap(v.decks[i]!, v.decks[j]!), `${c.tag} seed ${s}: decks ${i},${j}`).toBe(false)
      for (const d of v.decks) for (const w of v.colliders.filter((q) => q.kind === 'wall' || q.kind === 'tower')) expect(boxCircle(d, w.x, w.z), `${c.tag} seed ${s}: deck vs ${w.kind}`).toBeGreaterThanOrEqual(w.r + 0.7 - 1e-6)
    }
  })

  it('stand on the flat pad (padRadius + padExtra), the gate pier and berth on the harbour side beyond the gate wall, every lane DOCK_LANE out from its own wall (Q338)', () => {
    for (const c of cases) for (let s = 1; s <= 5; s++) {
      const v = build(c, s), pad = TUNING.village.padRadius + v.padExtra
      for (const q of v.placements) expect(Math.hypot(q.x - v.cx, q.z - v.cz), `${c.tag} seed ${s} ${q.model}`).toBeLessThan(pad)
      for (const q of v.colliders) expect(Math.hypot(q.x - v.cx, q.z - v.cz) + q.r, `${c.tag} seed ${s} ${q.kind}`).toBeLessThan(pad)
      // (a side dock's pier is beyond its own wall, not the gate wall: the gate dock's pier is the one that must lie beyond the gate wall)
      for (const q of v.colliders.filter((p) => p.kind === 'dock' && Math.abs(loc(p.x - v.cx, p.z - v.cz)[0]) < 1.5)) expect(loc(q.x - v.cx, q.z - v.cz)[1], `${c.tag} seed ${s}: gate pier beyond the gate wall`).toBeGreaterThan(v.front + 1.5) // (its circles start at the tile between the gate and the pier: 2 m out)
      expect(loc(v.docks[0]!.berth.x - v.cx, v.docks[0]!.berth.z - v.cz)[1], `${c.tag} the gate dock's berth is the old berth line`).toBeCloseTo(v.front + 22, 6)
      for (const d of v.docks) {
        const site = v.sites[d.slot]!
        expect((d.x - site.root.x) * site.out[0] + (d.z - site.root.z) * site.out[1], `${c.tag} dock ${d.slot} lane`).toBeCloseTo(DOCK_LANE, 6)
        // the berth's entry and exit leads clear of the walls by a margin (outside the village)
        for (const p of [d.berth.entry, d.berth.exit]) for (const w of v.colliders.filter((q) => q.kind === 'wall' || q.kind === 'tower')) expect(Math.hypot(p.x - w.x, p.z - w.z), `${c.tag} lead vs ${w.kind}`).toBeGreaterThanOrEqual(w.r + 6)
        for (const w of v.colliders.filter((q) => q.kind !== 'dock')) expect(Math.hypot(d.x - w.x, d.z - w.z), `${c.tag} seed ${s} moor ${d.slot} vs ${w.kind}`).toBeGreaterThanOrEqual(w.r + TUNING.collision.hullRadius)
      }
      expect(loc(v.gate.x - v.cx, v.gate.z - v.cz)[1]).toBeCloseTo(v.front + 1.8, 6)
    }
  })

  it('every spot is reachable from the gate by a real path (never the straight-line fallback through a wall)', () => {
    for (const c of cases) for (let s = 1; s <= 3; s++) {
      const v = build(c, s), gate = v.spots.find((p) => p.kind === 'gate')!, blockers = walkBlockers(v)
      for (const t of v.spots) {
        const p = pathBetween(v, gate, t), line = Math.hypot(gate.x - t.x, gate.z - t.z)
        expect(p.length, `${c.tag} seed ${s} gate -> ${t.kind}#${t.id}`).toBeGreaterThanOrEqual(line - 1e-6)
        for (let i = 1; i < p.pts.length; i++) for (const q of blockers) {
          const a = p.pts[i - 1]!, b = p.pts[i]!, dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz
          const u = l2 > 0 ? Math.min(1, Math.max(0, ((q.x - a[0]) * dx + (q.z - a[1]) * dz) / l2)) : 0
          const d = Math.hypot(q.x - (a[0] + u * dx), q.z - (a[1] + u * dz)), ends = Math.min(Math.hypot(q.x - a[0], q.z - a[1]), Math.hypot(q.x - b[0], q.z - b[1]))
          expect(d >= q.r + TUNING.villagers.clearance - 1e-3 || d >= ends - 1e-3 || d >= q.r + 0.05, `${c.tag} seed ${s} gate -> ${t.kind}#${t.id} through ${q.kind}`).toBe(true)
        }
      }
    }
  })

  it('the home spec is untouched: layoutVillage with the default spec is the legacy village', () => {
    const v = layoutVillage(3)
    expect(v.spec.legacy).toBe(true)
    expect(v.front).toBe(14)
    expect(v.bounds).toEqual({ aMin: -20, aMax: 20, bMin: -16, bMax: 32 })
  })

  it('path-grid build time of the biggest village is reasonable (warn only)', () => {
    const v = build(cases.find((c) => c.tag === 'XL rect along')!, 1), t0 = performance.now()
    pathBetween(v, v.spots[0]!, v.spots[v.spots.length - 1]!)
    const ms = performance.now() - t0
    if (ms > 100) console.warn(`first path of an XL village took ${ms.toFixed(0)} ms`)
    expect(ms).toBeLessThan(2000 * CI_PERF) // (CI_PERF: CI 8x, only gross regressions; see test/soak.ts)
  })

  it('village budget (seeds 1-20): every non-home village has at most 2.2x the home village\'s placements and 2 more distinct models; every non-home spec is of a class and shape the table allows', () => {
    let max = 0
    for (let seed = 1; seed <= 20; seed++) {
      const w = buildWorld(seed), home = w.villages[0]!.village, homeModels = new Set(home.placements.map((p) => p.model)).size
      expect(home.spec.legacy).toBe(false); expect(home.size).toBe('M') // (Q821: the home village is a medium)
      for (const wv of w.villages.slice(1)) {
        const v = wv.village
        expect(CLASS_TABLE[v.size].shapes, `seed ${seed} village ${wv.index}`).toContain(v.shape)
        max = Math.max(max, v.placements.length / home.placements.length)
        expect(v.placements.length / home.placements.length, `seed ${seed} village ${wv.index}`).toBeLessThanOrEqual(2.2)
        expect(new Set(v.placements.map((p) => p.model)).size - homeModels, `seed ${seed} village ${wv.index}`).toBeLessThanOrEqual(2)
      }
    }
    expect(max).toBeGreaterThan(1.0) // (the real maximum so far: 1.65 against the old small home; the home is a medium now (Q821), so the biggest is about 1.3 times it)
  })

  it('have walls that close: every edge is covered end to end by wall pieces and by wall colliders, except the 4 m gate of each dock (the main gate, and each side dock\'s own gate at its edge\'s middle: Pavel 2026-11-20) (seeds 1-60, every class and shape; Pavel 2026-11-15, Hollow Anchor)', () => {
    /** The uncovered stretches (m) along the polygon's edges for points (local a, b) that each cover `half` metres either way along their edge; the gate wall's gate gap is returned separately. */
    const uncovered = (v: Village, pts: [number, number][], half: number): { open: number[]; gate: number[] } => {
      const out = { open: [] as number[], gate: [] as number[] }
      v.spec.poly.forEach(([a0, b0], i) => {
        const [a1, b1] = v.spec.poly[(i + 1) % v.spec.poly.length]!, len = Math.hypot(a1 - a0, b1 - b0), da = (a1 - a0) / len, db = (b1 - b0) / len
        const onGate = (Math.abs(b0 - v.front) < 1e-9 && Math.abs(b1 - v.front) < 1e-9) || dockSides(v.spec.poly, v.front, v.sites.length).slice(1).some((sd) => Math.abs(sd.m[0] - (a0 + a1) / 2) < 1e-6 && Math.abs(sd.m[1] - (b0 + b1) / 2) < 1e-6)
        const iv: [number, number][] = []
        for (const [a, b] of pts) { const t = (a - a0) * da + (b - b0) * db; if (Math.abs(-(a - a0) * db + (b - b0) * da) < 0.05 && t > -3 && t < len + 3) iv.push([t - half, t + half]) }
        iv.sort((p, q) => p[0] - q[0])
        let cur = 0
        for (const [s, e] of iv) { if (s > cur + 0.02) (onGate ? out.gate : out.open).push(s - cur); cur = Math.max(cur, e) }
        if (len > cur + 0.02) (onGate ? out.gate : out.open).push(len - cur)
      })
      return out
    }
    for (const c of cases) for (let s = 1; s <= 60; s++) {
      const v = build(c, s)
      for (const [what, pts, half] of [
        ['pieces', v.placements.filter((p) => p.model === 'castle-wall').map((p) => loc(p.x, p.z)), 1],
        ['colliders', v.colliders.filter((k) => k.kind === 'wall' && k.r === 1.4).map((k) => loc(k.x, k.z)), 1.4],
      ] as const) {
        const u = uncovered(v, pts as [number, number][], half)
        expect(u.open, `${c.tag} seed ${s} ${what}: gaps away from the gate`).toEqual([])
        expect(u.gate.length, `${c.tag} seed ${s} ${what}: one opening per dock`).toBe(v.sites.length)
        for (const g of u.gate) expect(g, `${c.tag} seed ${s} ${what}: an opening is a gate's width, no more`).toBeLessThanOrEqual(4.05)
        expect(v.placements.filter((p) => p.model === 'castle-gate').length, `${c.tag} seed ${s}: a gate in each opening`).toBe(v.sites.length)
      }
    }
  })
})
