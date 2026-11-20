// Q483: a village's defence (docks the player built + people brought home) and the guards it mans.
import { describe, expect, it } from 'vitest'
import { CIVILIANS } from '../src/sim/crew.ts'
import { layoutVillage } from '../src/sim/village.ts'
import { applyCondition, conditionFor } from '../src/sim/villageCondition.ts'
import { defenceOf, guardCount, guardFlame, guardsOf, playerDocks } from '../src/sim/villageDefence.ts'
import { sceneByName } from '../src/sim/testScenes.ts'

describe('defence', () => {
  it('counts the docks the player built (not the home hamlet\'s starting dock) plus the people brought home', () => {
    expect(playerDocks(0, undefined)).toBe(0) // the home hamlet starts with its one dock
    expect(playerDocks(0, 1)).toBe(0)
    expect(playerDocks(0, 3)).toBe(2)
    expect(playerDocks(4, undefined)).toBe(0)
    expect(playerDocks(4, 2)).toBe(2)
    expect(defenceOf(4, 2, 1)).toBe(3)
    expect(defenceOf(0, undefined, 0)).toBe(0)
    expect(defenceOf(2, undefined, -3)).toBe(0) // (never negative)
  })
  it('mans at most as many towers as there are posts, none at defence 0', () => {
    expect(guardCount(4, 0)).toBe(0)
    expect(guardCount(4, 2)).toBe(2)
    expect(guardCount(4, 9)).toBe(4)
    expect(guardCount(0, 9)).toBe(0)
  })
})

describe('guards', () => {
  const v = layoutVillage(1)
  it('the posts are in the corner towers, nearest the gate first, on the top\'s floor', () => {
    expect(v.guards).toHaveLength(4)
    const dist = v.guards.map((g) => Math.hypot(g.x - v.gate.x, g.z - v.gate.z))
    for (let i = 1; i < dist.length; i++) expect(dist[i]!).toBeGreaterThanOrEqual(dist[i - 1]! - 1e-9)
    for (const g of v.guards) { const pit = v.placements.find((p) => p.model === 'nature-campfire_stones' && Math.hypot(p.x - g.x, p.z - g.z) < 1); expect(pit, 'a firepit beside it').toBeDefined(); expect(g.y).toBeGreaterThan(pit!.y - 0.2); expect(g.y).toBeLessThan(pit!.y + 0.2) }
  })
  it('defence mans that many towers, the same men every time, villagers, facing out of the wall', () => {
    expect(guardsOf(1, 0, v, 0)).toHaveLength(0)
    const two = guardsOf(1, 0, v, 2), all = guardsOf(1, 0, v, 7)
    expect(two).toHaveLength(2); expect(all).toHaveLength(4)
    expect(two.map((g) => g.post)).toEqual(v.guards.slice(0, 2))
    expect(guardsOf(1, 0, v, 2)).toEqual(two)
    for (const g of all) { expect(CIVILIANS).toContain(g.model); expect(new Set(all.map((q) => q.key)).size).toBe(4) }
    for (const g of all) { // looking away from the village's middle
      const dx = g.post.x - v.cx, dz = g.post.z - v.cz
      expect(Math.sin(g.post.face) * dx + Math.cos(g.post.face) * dz).toBeGreaterThan(0)
    }
  })
  it('the flame is over the guard\'s shoulder, above the post', () => {
    const f = guardFlame(v.guards[0]!)
    expect(f.y).toBeGreaterThan(v.guards[0]!.y + 0.5)
    expect(Math.hypot(f.x - v.guards[0]!.x, f.z - v.guards[0]!.z)).toBeCloseTo(0.22, 6)
  })
  it('a ruined village has no tops, so no posts', () => {
    expect(applyCondition(v, conditionFor('ruined', v)).guards).toHaveLength(0)
    expect(applyCondition(v, conditionFor('degraded', v)).guards).toHaveLength(0)
    expect(applyCondition(v, conditionFor('restored', v)).guards).toHaveLength(4)
  })
  it('the village-guards scene forces every tower manned, at night', () => {
    const sc = sceneByName('village-guards')!
    expect(sc.defence).toBeGreaterThanOrEqual(4)
    expect(sc.time?.at).toBe('midnight')
    expect(guardsOf(sc.seed, 0, v, sc.defence!)).toHaveLength(4)
  })
})
