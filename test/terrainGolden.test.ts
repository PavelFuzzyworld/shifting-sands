// Q681 slice 1 guard: the ground at rest (sand time 0) must stay exactly what it was before the dunes learned to drift.
// The fixture holds heightAt at 1,584 seeded samples over three seeds (open ground of every biome, the rim, village pads and
// their edges, islands, rifts and outcrops; each with and without the pads) plus the plain-dunes scene override (with and without). Regenerate ONLY for a deliberate change to the
// rest terrain: UPDATE_GOLDEN=1 npx vitest run test/terrainGolden.test.ts
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { heightAt, setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { getWorld } from '../src/sim/world.ts'
import { getIslands } from '../src/sim/islands.ts'
import { getRifts } from '../src/sim/rifts.ts'
import { getOutcrops } from '../src/sim/outcrops.ts'
import { mulberry32 } from '../src/sim/rng.ts'
import { TUNING } from '../src/sim/tuning.ts'

const FILE = new URL('./fixtures/terrain-golden.json', import.meta.url)
const SEEDS = [5, 1, 42]

type Row = [seed: number, x: number, z: number, pads: 0 | 1, plain: 0 | 1, h: number]

/** The sample points for a seed: random over (and a little past) the world, plus rings round every feature. */
function pointsFor(seed: number): [number, number][] {
  const rng = mulberry32(seed * 7919 + 13), half = TUNING.world.size / 2 + 40
  const pts: [number, number][] = []
  for (let i = 0; i < 120; i++) pts.push([(rng() * 2 - 1) * half, (rng() * 2 - 1) * half])
  const ring = (cx: number, cz: number, r: number, n: number): void => {
    for (let k = 0; k < n; k++) { const a = rng() * Math.PI * 2, d = rng() * r; pts.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d]) }
  }
  const w = getWorld(seed)
  for (const v of w.villages) ring(v.village.cx, v.village.cz, TUNING.village.padRadius + TUNING.village.padBlend + 60, 8)
  for (const i of getIslands(seed).slice(0, 10)) ring(i.x, i.z, i.radius + i.blend + 30, 6)
  for (const r of getRifts(seed).slice(0, 6)) for (let k = 0; k < 6; k++) { const j = Math.floor(rng() * r.x.length); ring(r.x[j]!, r.z[j]!, r.hw[j]! * 1.6, 1) }
  for (const o of getOutcrops(seed).slice(0, 4)) ring(o.x, o.z, Math.hypot(o.w, o.d) * o.cell / 2 + 30, 6)
  return pts
}

function sample(): Row[] {
  const rows: Row[] = []
  for (const seed of SEEDS) {
    setPads([]) // (outcrop placement reads the ground with the pads in force: keep it at none, as the check's first row per seed does)
    const pads = getWorld(seed).pads
    for (const [x, z] of pointsFor(seed)) {
      setPads([]); rows.push([seed, x, z, 0, 0, heightAt(seed, x, z)])
      setPads(pads); rows.push([seed, x, z, 1, 0, heightAt(seed, x, z)])
    }
  }
  setPads([])
  setTerrainOverride({ biome: 'dunes' })
  const rng = mulberry32(99)
  for (let i = 0; i < 40; i++) {
    const x = (rng() * 2 - 1) * 400, z = (rng() * 2 - 1) * 400
    setPads([]); rows.push([5, x, z, 0, 1, heightAt(5, x, z)])
    setPads(getWorld(5).pads); rows.push([5, x, z, 1, 1, heightAt(5, x, z)]) // (the home village's pad at (0, 300) lies in this square)
  }
  setPads([])
  setTerrainOverride(undefined)
  return rows
}

describe('terrain golden (Q681: rest heights unchanged)', () => {
  it('heightAt at sand time 0 matches the recorded heights to 1e-9', () => {
    if (process.env.UPDATE_GOLDEN || !existsSync(FILE)) {
      writeFileSync(FILE, JSON.stringify(sample()) + '\n')
      if (!process.env.UPDATE_GOLDEN) throw new Error('terrain-golden.json was missing: written now, rerun the test')
    }
    const rows = JSON.parse(readFileSync(FILE, 'utf8')) as Row[]
    expect(rows.length).toBe(1584)
    try {
      let worst = 0
      for (const [seed, x, z, p, plain, h] of rows) {
        setPads(p ? getWorld(seed).pads : [])
        setTerrainOverride(plain ? { biome: 'dunes' } : undefined)
        worst = Math.max(worst, Math.abs(heightAt(seed, x, z) - h))
      }
      expect(worst).toBeLessThan(1e-9)
    } finally {
      setPads([]); setTerrainOverride(undefined)
    }
  })
})
