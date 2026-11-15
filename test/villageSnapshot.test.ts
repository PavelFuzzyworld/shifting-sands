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
const BASE_HASHES: Record<number, string> = { 1: '8b4bc232', 2: '1a9bd01a', 3: '339f9b56', 4: 'd40b3360', 5: '17e87a78', 6: '212887b5', 7: 'e44aff71', 8: '5af2a345' }
const BASE_COUNTS: Record<number, [number, number, number]> = { 1: [99, 72, 9], 2: [95, 70, 9], 3: [99, 72, 9], 4: [97, 71, 9], 5: [99, 72, 9], 6: [99, 72, 9], 7: [97, 71, 9], 8: [97, 71, 9] } // placements, colliders, lanterns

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

// The dock slots (2026-11-14, three docks per village): the docks list (moor points, pier ends, berths) and every pier / flag placement, pinned for seeds 1-8. The home pier's pieces are the same as before the slots existed.
const dockHashOf = (seed: number): string => {
  const v = layoutVillage(seed)
  return fnv(JSON.stringify([v.docks, v.placements.filter((p) => /platform-dock|flag-high/.test(p.model))]))
}
const DOCK_HASHES: Record<number, string> = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((k) => [k, '131df578'])) // (the piers do not depend on the seed: same hash for every seed)
describe('village dock slots snapshot', () => {
  it('seeds 1-8 are unchanged', () => {
    if (process.env.SNAP) console.log('SNAPD', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map(dockHashOf)))
    for (let s = 1; s <= 8; s++) expect(dockHashOf(s), `seed ${s}`).toBe(DOCK_HASHES[s])
  })
})
