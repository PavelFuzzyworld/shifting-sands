import { describe, expect, it } from 'vitest'
import { layoutVillage } from '../src/sim/village.ts'

// Frozen hash of the base layout (first pinned in Q274 slice 0, before spots/dressing existed). The floor planks are left out of the hash (Q279 thinned them on purpose; Q290 made them walkways only), so only the other base placements are pinned; the counts are those of the non-floor base placements, collider or lantern. FNV-1a over the JSON of these fields.
// 2026-11-14 re-baseline (deliberate): the corner tower collider grew from r 1.7 to 2.2 (it covers the platform's corners); nothing else in the base changed.
// 2026-11-14 re-baseline (deliberate, Pavel: platforms only under the buildings inside the walls): the four corner towers stand on the sand again (their pieces start at the pad, y0) and the eight corner wall pieces at +-13 are back (+8 placements in the base prefix); nothing else in the base changed.
// 2026-11-14 re-baseline (deliberate, Pavel): the central tower also stands on the sand (no platform); its pieces start at y0 and its lantern moves down with it; nothing else in the base changed.
// Q290 re-baseline (deliberate): every house, corner tower, the central tower and stall now stands on a structure-platform, so each base y moved up by the deck (0.7 m x scale); the corner wall pieces at +-13 were removed (they ran into the tower platforms); the central tower is rebuilt from stacked pieces (tower-base once, then middle/windows/middle/windows, tower-watch). The colliders are unchanged; the lanterns on the raised towers move up with them; the platforms are appended last, after the dressing.
// Q280 (homecoming): every village now lays TUNING.rescue.matsReserve (2) more floor mats for the people who come home. They are dressing, appended after the base prefix this test pins, so the pinned hashes and counts are UNCHANGED (checked, not re-baselined); what moves is the dressing after the mats (anything placed later in the dressing pass may shift) and the mat count (test/villagers.test.ts pins the reserve).
const fnv = (s: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16)
}
const BASE_HASHES: Record<number, string> = { 1: '3a7ef4c5', 2: '3b436931', 3: 'eda29933', 4: 'ec8c8b54', 5: '2280329c', 6: '9d573885', 7: 'e7d841ed', 8: '12c91853' }
const BASE_COUNTS: Record<number, [number, number, number]> = { 1: [104, 77, 9], 2: [100, 75, 9], 3: [104, 77, 9], 4: [102, 76, 9], 5: [104, 77, 9], 6: [104, 77, 9], 7: [102, 76, 9], 8: [102, 76, 9] } // placements, colliders, lanterns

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
