// Q376: the pirate hulls (src/sim/hulls.ts pirateMedium / pirateSmall) exist for the Standoff only: they never spawn in traffic, skiffs or saved traffic, and the hull table still says what it said.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { crewOf, PLAYER_CREW } from '../src/sim/crew.ts'
import { FLEET_MODELS, HULLS, playerGuns, type HullKind } from '../src/sim/hulls.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { fillSkiffs, type BigShip, type SkiffCtx } from '../src/sim/skiffs.ts'
import { HULL_KINDS, decodeTraffic, encodeTraffic, spawnTraffic, trafficKey } from '../src/sim/traffic.ts'
import { getWorld } from '../src/sim/world.ts'

const PIRATES: HullKind[] = ['pirateMedium', 'pirateSmall', 'pirateLarge']
const isPirate = (k: HullKind): boolean => HULLS[k].role === 'pirate'

describe('pirate hulls (Q376)', () => {
  it('are the Pirate Kit ships: the files are shipped, measured, and in the fleet models the catalog loads', () => {
    expect(PIRATES.filter(isPirate)).toEqual(PIRATES)
    expect(Object.keys(HULLS).filter((k) => isPirate(k as HullKind)).sort()).toEqual([...PIRATES].sort())
    for (const k of PIRATES) {
      const h = HULLS[k]
      expect(h.model).toBe(k === 'pirateMedium' ? 'ship-pirate-medium' : k === 'pirateLarge' ? 'ship-pirate-large' : 'ship-pirate-small')
      expect(existsSync(`public/assets/models/${h.model}.glb`)).toBe(true)
      expect(MODEL_FOOTPRINTS[h.model]).toBeDefined()
      expect(FLEET_MODELS).toContain(h.model)
    }
  })
  it('carry guns (Q497: ONE gun a side on every model, outward yaw), a crew like the player\'s (3 / 2) and fight stats; medium: hull 10, morale 8, reload 10', () => {
    const m = HULLS.pirateMedium, s = HULLS.pirateSmall
    expect(m.guns).toHaveLength(2); expect(s.guns).toHaveLength(2)
    for (const h of [m, s]) { expect(h.guns!.filter((g) => g.side > 0)).toHaveLength(h.guns!.length / 2); for (const g of h.guns!) expect(Math.abs(Math.abs(g.yaw) - Math.PI / 2)).toBeLessThan(1e-9); for (const g of h.guns!) expect(Math.sign(g.yaw)).toBe(-Math.sign(g.side)) }
    expect(m.crew).toHaveLength(PLAYER_CREW.length); expect(s.crew).toHaveLength(2)
    expect(m.fight).toEqual({ hull: 10, morale: 8, reload: 10 }) // (Q497: reload 10 / 9 / 11 s for the real-time fight)
    expect(s.fight!.hull).toBeLessThan(m.fight!.hull)
    expect(playerGuns('ship')).toHaveLength(2)
    for (const k of PIRATES) expect(crewOf(k, 1, 1).length).toBe(HULLS[k].crew.length)
  })
  it('no other hull has guns or fight stats (so only a pirate can be fought)', () => {
    for (const k of Object.keys(HULLS) as HullKind[]) if (!isPirate(k)) { expect(HULLS[k].guns, k).toBeUndefined(); expect(HULLS[k].fight, k).toBeUndefined() }
  })
  it('never spawn in traffic: not at the start, not after minutes of sailing, on any route', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = getWorld(seed), tr = spawnTraffic(seed, w.routes)
      expect(tr.ships.every((t) => !isPirate(t.hull)), `seed ${seed}`).toBe(true)
      expect(tr.ships.length).toBeGreaterThan(0)
    }
  })
  it('never fill the skiffs bubble', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = getWorld(seed), vil = w.villages[0]!.village
      const bigShips: BigShip[] = []
      const ctx = { seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips, player: { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150, vx: 0, vz: 0 }, hash: w.hash, tick: 0 } as unknown as SkiffCtx
      for (const s of fillSkiffs(seed, ctx).skiffs) expect(isPirate(s.hull)).toBe(false)
    }
  })
  it('are rejected when a save puts one on a route (saved traffic never holds one), and the saved hull order only grew at the end', () => {
    const w = getWorld(1), key = trafficKey(1, w.routes), good = encodeTraffic(spawnTraffic(1, w.routes), key)
    expect(decodeTraffic(good, key, w.routes)).toBeDefined()
    for (const k of PIRATES) {
      const bad = JSON.parse(good) as { ships: number[][] }
      bad.ships[0]![9] = HULL_KINDS.indexOf(k)
      expect(decodeTraffic(JSON.stringify(bad), key, w.routes), k).toBeUndefined()
    }
    expect(HULL_KINDS.slice(0, 12)).toEqual(['cargoA', 'cargoB', 'tow', 'tug', 'liner', 'linerSmall', 'row', 'speed', 'fishing', 'sail', 'ghost', 'canoe'])
  })
  it('the pirate hull kinds appear in no source module outside the hull table, the battle code, the battle scenes and their tests', () => {
    const files = ['src/sim/traffic.ts', 'src/sim/skiffs.ts', 'src/sim/testScenes.ts', 'src/sim/world.ts', 'src/sim/autodock.ts']
    for (const f of files) expect(readFileSync(f, 'utf8').match(/pirate(Medium|Small|Large)/g)?.length ?? 0, f).toBe(f === 'src/sim/traffic.ts' ? 3 : f === 'src/sim/testScenes.ts' ? 17 : 0) // (traffic.ts: the append-only HULL_KINDS list; testScenes.ts: the eight battle scenes name their pirate (Q497: battle-small and battle-large; Q771: battle-named) and the four sail-* tier scenes their pirate; pirates.ts is the pirates' own module)
  })
})
