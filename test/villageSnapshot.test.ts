import { describe, expect, it } from 'vitest'
import { layoutVillage } from '../src/sim/village.ts'

// Frozen pre-villagers (Q274 slice 0) hash of everything layoutVillage produced before spots/dressing existed. It proves the
// villager slices added without moving a single base placement (the floor planks are left out of the hash: Q279 thinned them on purpose, so only the other base placements are pinned; the counts are those of the non-floor base placements), collider or lantern. FNV-1a over the JSON of these fields.
const fnv = (s: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16)
}
const BASE_HASHES: Record<number, string> = { 1: '297f2009', 2: 'c4ef8916', 3: '1d5d7c63', 4: '6571e5fd', 5: '770984d0', 6: '42aa498d', 7: 'a4dd7986', 8: '76106ef4' }
const BASE_COUNTS: Record<number, [number, number, number]> = { 1: [96, 77, 9], 2: [92, 75, 9], 3: [96, 77, 9], 4: [94, 76, 9], 5: [96, 77, 9], 6: [96, 77, 9], 7: [94, 76, 9], 8: [94, 76, 9] } // placements, colliders, lanterns

const hashOf = (seed: number): string => {
  const v = layoutVillage(seed)
  const [np, nc, nl] = BASE_COUNTS[seed]!
  return fnv(JSON.stringify([v.placements.filter((p) => !p.model.startsWith('nature-path_wood')).slice(0, np), v.colliders.slice(0, nc), v.lanterns.slice(0, nl), v.dock, v.gate, v.houses, v.berth]))
}

describe('village base layout snapshot', () => {
  it('seeds 1-8 are unchanged', () => {
    if (process.env.SNAP) console.log('SNAP', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map((s) => { const v = layoutVillage(s); return [v.placements.length, v.colliders.length, v.lanterns.length] })))
    for (let s = 1; s <= 8; s++) expect(hashOf(s), `seed ${s}`).toBe(BASE_HASHES[s])
  })
})
