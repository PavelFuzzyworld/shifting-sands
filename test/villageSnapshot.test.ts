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
// 2026-11-14 re-baseline (deliberate, Pavel: the loose props outside the walls blocked ships and did nothing): the barrels, crate and chest beside the pier are gone (5 fewer base placements and colliders). The home pier, dock, gate, houses and berth are unchanged (checked: the first-dock placements and the `dock`/`berth` fields are the same values).
// Q483 / Q484 / Q486 re-pin (deliberate, Pavel 2026-11-20): the corner towers are a base, three middles and a top with a firepit on its floor (+2 placements each, 4 corners), the inner tower's watch has a firepit (+1), the gate dock's two lamps stand on spears (+2): +12 base placements (the garden gate's torch spear is one more); the gate's lamps are wall torches and the quay's torches sit on spears, so the lanterns (same count) moved. Colliders, houses, dock, gate and berth are unchanged.
// Q338: re-pinned for Q338 (dock rework): the gate dock is the new pier + quay, and `dock` (the free-sailing start) now faces along the wall; the houses, gate, berth and every other base piece are unchanged.
// 2026-11-20 re-pin (deliberate): the docks are lowered to the walkways (their lowest plank tops 0.05 m above the pad) and the gate dock's pier reaches through the gate; houses, walls, gate and berth unchanged.
const BASE_HASHES: Record<number, string> = { 1: '73e46dbf', 2: '74cd2c', 3: '1f39b80', 4: 'ffe96218', 5: '2b0158ae', 6: '9fd7e239', 7: '7f9f63b6', 8: '5ef5a290' }
// Q338 (dock rework): the gate dock is now 5 pier tiles + a 5-tile quay + a flag + 2 lamps (was 5 piers... and a flag), so the base prefix is +1 placement and +5 colliders for every seed; the lanterns are the same count.
// 2026-11-20 (Pavel: the pier reaches the wall, through its gate): the gate dock has 2 more tiles (+2 placements; +1 collider: the tile in the gate has none).
const BASE_COUNTS: Record<number, [number, number, number]> = { 1: [114, 78, 9], 2: [110, 76, 9], 3: [114, 78, 9], 4: [112, 77, 9], 5: [114, 78, 9], 6: [114, 78, 9], 7: [112, 77, 9], 8: [112, 77, 9] } // placements, colliders, lanterns

const hashOf = (seed: number): string => {
  const v = layoutVillage(seed)
  const [np, nc, nl] = BASE_COUNTS[seed]!
  return fnv(JSON.stringify([v.placements.filter((p) => !p.model.startsWith('nature-path_wood')).slice(0, np), v.colliders.slice(0, nc), v.lanterns.slice(0, nl), v.dock, v.gate, v.houses, v.berth]))
}

describe('village base layout snapshot', () => {
  it('seeds 1-8 are unchanged', () => {
    if (process.env.SNAP) console.log('SNAPH', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map(hashOf))), console.log('SNAP', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map((s) => { const v = layoutVillage(s); return [v.placements.length, v.colliders.length, v.lanterns.length] })))
    for (let s = 1; s <= 8; s++) expect(hashOf(s), `seed ${s}`).toBe(BASE_HASHES[s])
  })
})

// The docks (2026-11-14 as three slots per village; Q338: one per wall side, 1-3 by size class, the home hamlet one): the docks list (moor points, pier ends, berths) and every pier / flag placement, pinned for seeds 1-8. The home pier's pieces are the same as before the slots existed.
const dockHashOf = (seed: number): string => {
  const v = layoutVillage(seed)
  return fnv(JSON.stringify([v.docks, v.placements.filter((p) => /platform-dock|flag-high/.test(p.model))]))
}
// re-pinned for Q338 (dock rework): the home village has ONE dock (hamlet) of the new pier + quay + flag + lamps; the moor, pier and berth are the new lane geometry.
// 2026-11-20 re-pin: the pier from the gate and the lower deck (see BASE_HASHES).
const DOCK_HASHES: Record<number, string> = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((k) => [k, 'c440fb99'])) // (the piers do not depend on the seed: same hash for every seed)
describe('village dock slots snapshot', () => {
  it('seeds 1-8 are unchanged', () => {
    if (process.env.SNAP) console.log('SNAPD', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map(dockHashOf)))
    for (let s = 1; s <= 8; s++) expect(dockHashOf(s), `seed ${s}`).toBe(DOCK_HASHES[s])
  })
})
