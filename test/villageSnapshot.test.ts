import { describe, expect, it } from 'vitest'
import { layoutVillage } from '../src/sim/village.ts'

// Frozen hash of the base layout (first pinned in Q274 slice 0, before spots/dressing existed). The floor planks are left out of the hash (Q279 thinned them on purpose; Q290 made them walkways only), so only the other base placements are pinned; the counts are those of the non-floor base placements, collider or lantern. FNV-1a over the JSON of these fields.
// 2026-11-14 re-baseline (deliberate): the corner tower collider grew from r 1.7 to 2.2 (it covers the platform's corners); nothing else in the base changed.
// Q290 re-baseline (deliberate): every house, corner tower, the central tower and stall now stands on a structure-platform, so each base y moved up by the deck (0.7 m x scale); the corner wall pieces at +-13 were removed (they ran into the tower platforms); the central tower is rebuilt from stacked pieces (tower-base once, then middle/windows/middle/windows, tower-watch). The colliders are unchanged; the lanterns on the raised towers move up with them; the platforms are appended last, after the dressing.
const fnv = (s: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16)
}
const BASE_HASHES: Record<number, string> = { 1: 'edc400dc', 2: '495a0f08', 3: '631e1d2e', 4: '6580ace5', 5: '36b32ee9', 6: '79f97a', 7: '9b700b3a', 8: '16d9b828' }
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
