// Q681: every layout decision reads the ground at rest, so where things are placed never depends on the sand time at the
// moment a placement is first computed (tiles and caches are filled lazily, at whatever time the player arrives).
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

/** The layouts of a seed computed in fresh modules (empty caches) with the sand time at `t`. */
async function layoutsAt(t: number, seed: number): Promise<string> {
  vi.resetModules()
  const terrain = await import('../src/sim/terrain.ts')
  terrain.setSandTime(t)
  const { strandedSites } = await import('../src/sim/stranded.ts')
  const { scatterFinds } = await import('../src/sim/finds.ts')
  const { getPastures } = await import('../src/sim/pastures.ts')
  const { getForests } = await import('../src/sim/forests.ts')
  const { getOutcrops } = await import('../src/sim/outcrops.ts')
  const { getRoutes } = await import('../src/sim/routes.ts')
  const out = JSON.stringify({
    stranded: strandedSites(seed).map((s) => [s.x, s.y, s.z]),
    finds: scatterFinds(seed).map((f) => [f.kind, f.x, f.z]),
    pastures: getPastures(seed).map((p) => [p.x, p.z]),
    forests: getForests(seed).map((f) => [f.x, f.z]),
    outcrops: getOutcrops(seed).map((o) => [o.x, o.z, o.baseY]),
    routes: getRoutes(seed),
  })
  terrain.setSandTime(0)
  return out
}

describe('Q681: layout is independent of the sand time', () => {
  it('stranded sites, finds, pastures, forests, outcrops and routes are the same at sand time 0 and mid-drift', async () => {
    for (const seed of [5, 1, 42]) {
      const rest = await layoutsAt(0, seed)
      for (const t of [300, 700]) expect(await layoutsAt(t, seed), `seed ${seed}, sand time ${t}`).toBe(rest) // 17.5 m and 40.8 m of drift
    }
  }, 300_000)
})

describe('Q681: layout code never reads the live ground', () => {
  it('building the layouts makes no live heightAt call (only heightAtRest)', async () => {
    vi.resetModules()
    let live = 0
    vi.doMock('../src/sim/terrain.ts', async (orig) => {
      const real = await orig<typeof import('../src/sim/terrain.ts')>()
      // (props.ts poses its light props (palms, grass, patches, decoration) on the live surface when a tile is built: those reads are poses, not layout; its rocks read the floor)
      return { ...real, heightAt: (...a: Parameters<typeof real.heightAt>) => { if (!/sim\/props\.ts/.test(new Error().stack?.split('\n')[2] ?? '')) live++; return real.heightAt(...a) } }
    })
    try {
      const { strandedSites } = await import('../src/sim/stranded.ts')
      const { scatterFinds } = await import('../src/sim/finds.ts')
      const { getPastures } = await import('../src/sim/pastures.ts')
      const { getForests } = await import('../src/sim/forests.ts')
      const { getOutcrops } = await import('../src/sim/outcrops.ts')
      const { getRoutes } = await import('../src/sim/routes.ts')
      for (const seed of [5, 42]) { getRoutes(seed); getOutcrops(seed); getForests(seed); getPastures(seed); scatterFinds(seed); strandedSites(seed) }
      expect(live).toBe(0)
      const { campFindCount, campReentryCount, groundFloorAt } = await import('../src/sim/terrain.ts')
      groundFloorAt(5, 0, 0) // (a still-zone read on dune ground: looks the camps up if the layouts above have not)
      expect(campFindCount(), 'the camps were looked up').toBeGreaterThan(0)
      expect(campReentryCount(), 'no still-zone read while the stranded camps were being found').toBe(0)
    } finally { vi.doUnmock('../src/sim/terrain.ts') }
  }, 120_000)
})

describe('Q681: the layout-only files have no live ground read in their source', () => {
  // (outcrops.ts is reached through the terrain <-> outcrops module cycle, which the spy above cannot see into)
  it.each(['src/sim/outcrops.ts', 'src/sim/pastures.ts', 'src/sim/finds.ts', 'src/sim/stranded.ts', 'src/sim/routes.ts', 'src/render/riftFog.ts'])('%s calls heightAtRest, never heightAt', (file) => {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    expect(src).toMatch(/heightAtRest\(/)
    expect(src).not.toMatch(/\bheightAt\(/)
  })
})

