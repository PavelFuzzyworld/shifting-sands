// Village condition (Q301, built with Q300): what state a village is in, from 'ruined' (the crappy start of the game) to 'ultimate' (the full village the layout builds). Pure: no engine, no DOM.
//
// The layout ALWAYS builds the ultimate village, with all its random draws; a condition only REMOVES or SWAPS parts afterwards (`applyCondition`), so changing a village's tier never moves anything else, and 'ultimate' is the identity (the same
// object comes back). The parts are told apart by their models and places (a wall piece, a tower stack at a corner or at an inner tower, a house's roof, a pier by its `a`, a stall by its keeper's spot, a garden cell by its dirt row), so the layout itself does not know about conditions.
// Nothing in the game chooses a tier yet (`villageTierFor` says 'ultimate'): the `village-condition` test scene shows the four tiers side by side. The first-draft table of what the tiers mean for the whole game is in decisions.md ("Village condition and the game arc").
import type { Collider } from './collision.ts'
import type { Garden } from './gardens.ts'
import { stream } from './rng.ts'
import { DOCK_LANE } from './villageSpec.ts'
import { TUNING } from './tuning.ts'
import { QUAY_W, type Bed, type Placed, type Village } from './village.ts'
import { SPEAR_MODEL } from './villageSpots.ts'

export type VillageTier = 'ruined' | 'degraded' | 'restored' | 'ultimate'
export const TIERS: readonly VillageTier[] = ['ruined', 'degraded', 'restored', 'ultimate']

export interface VillageCondition {
  tier: VillageTier
  /** Working docks, 0..the village's dockMax (a broken one has no pier, quay or berth). */
  docks: number
  /** Wall gaps: three wall pieces taken out, rubble in the gap (solid to the ship, a walkable way for people). */
  breaches: number
  /** Inner towers standing in full; the others are stumps (base and one middle piece, no lantern). */
  innerTowers: number
  /** Corner towers have their tops, with the firepit, the pennant and the guard's post (false: a broken-off stump of base and two middles). */
  cornerRoofs: boolean
  /** Houses that have a roof (the rest are open to the sky and nobody sleeps there: their beds are gone). */
  housesRoofed: number
  /** Planted garden cells (the rest are bare earth: no dirt row, no plot spot). */
  gardenCells: number
  /** Open market stalls (the rest keep their platform only: no awning, goods or keeper's spot). */
  stalls: number
  /** The share of `houses * perHouse + extra` people who live there (at least 2). */
  peopleShare: number
  /** The lanterns are lit at night (false: all the village's lanterns are dark and gone from the list). */
  lights: boolean
}

/** The tier a village is in. Always 'ultimate' until the game has progress to speak of. */
export const villageTierFor = (_seed: number, _vi: number): VillageTier => 'ultimate'

const stallCount = (v: Village): number => v.spots.filter((s) => s.kind === 'stall').length

/** The preset of a tier for this village, scaled to its counts (houses, garden cells, stalls, inner towers, docks built). */
export function conditionFor(tier: VillageTier, v: Village): VillageCondition {
  const towers = v.spec.towers.length, cells = v.garden?.cells.length ?? 0, stalls = stallCount(v)
  const frac = (n: number, k: number): number => Math.round(n * k)
  switch (tier) {
    case 'ruined': return { tier, docks: 0, breaches: 3, innerTowers: 0, cornerRoofs: false, housesRoofed: Math.max(1, frac(v.houses, 1 / 3)), gardenCells: 0, stalls: 0, peopleShare: 0.3, lights: false }
    case 'degraded': return { tier, docks: Math.min(1, v.dockLevel), breaches: 2, innerTowers: Math.min(1, towers), cornerRoofs: false, housesRoofed: Math.max(1, frac(v.houses, 2 / 3)), gardenCells: frac(cells, 1 / 3), stalls: Math.min(1, stalls), peopleShare: 0.6, lights: true }
    case 'restored': return { tier, docks: Math.min(2, v.dockLevel), breaches: 0, innerTowers: towers, cornerRoofs: true, housesRoofed: v.houses, gardenCells: frac(cells, 2 / 3), stalls: Math.ceil(stalls / 2), peopleShare: 0.85, lights: true }
    case 'ultimate': return { tier, docks: v.dockLevel, breaches: 0, innerTowers: towers, cornerRoofs: true, housesRoofed: v.houses, gardenCells: cells, stalls, peopleShare: 1, lights: true }
  }
}

/** Is this condition the full village (nothing to remove)? */
export const isUltimate = (c: VillageCondition, v: Village): boolean => JSON.stringify({ ...c, tier: 0 }) === JSON.stringify({ ...conditionFor('ultimate', v), tier: 0 })

/** How many people the condition leaves in the village. */
export const peopleOf = (v: Village, c: VillageCondition): number => Math.max(2, Math.round(c.peopleShare * (v.houses * TUNING.villagers.perHouse + TUNING.villagers.extra)))

/** The rubble a breach leaves (Nature Kit rocks and a stone): catalog models, see DRESSING_MODELS. */
export const RUBBLE_MODELS: readonly string[] = ['nature-rock_largeA', 'nature-rock_largeB', 'nature-rock_largeC', 'nature-stone_largeB']

/** Removes or swaps the parts a condition says are missing. Pure; returns `v` itself when the condition is the full village. */
export function applyCondition(v: Village, c: VillageCondition): Village {
  if (isUltimate(c, v)) return v
  const [hx, hz] = v.harbor, rx = -hz, rz = hx
  const loc = (x: number, z: number): [number, number] => [(x - v.cx) * rx + (z - v.cz) * rz, (x - v.cx) * hx + (z - v.cz) * hz]
  const near = (x: number, z: number, a: number, b: number, d: number): boolean => { const [la, lb] = loc(x, z); return Math.hypot(la - a, lb - b) < d }
  const spec = v.spec
  let placements: Placed[] = v.placements.slice(), colliders: Collider[] = v.colliders.slice(), lanterns = v.lanterns.slice()
  let spots = v.spots.slice(), beds: Bed[] = v.beds.slice()
  const drop = new Set<Placed>()
  const dropC = new Set<Collider>()
  const dropL = new Set<{ x: number; y: number; z: number }>()
  const dropS = new Set<number>()

  // Docks (Q338): a dock part is a pier or quay tile (a broken site's too), a flag, or a lamp, within 2.5 m of a site's pier line (root to quay middle) or quay line (QUAY_S either side). A slot not working loses all of them (no partly built look here: that is the layout's `dockLevel`).
  const docks = Math.min(c.docks, v.docks.length)
  const sites = v.sites ?? []
  const seg = (x: number, z: number, p: { x: number; z: number }, q: { x: number; z: number }): number => { const dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / l2)); return Math.hypot(x - p.x - t * dx, z - p.z - t * dz) }
  const siteOf = (x: number, z: number): number => {
    for (const st of sites) {
      const e0 = { x: st.quay.x - st.along[0] * 7.5, z: st.quay.z - st.along[1] * 7.5 }, e1 = { x: st.quay.x + st.along[0] * 7.5, z: st.quay.z + st.along[1] * 7.5 }
      if (seg(x, z, st.root, st.quay) < 2.5 || seg(x, z, e0, e1) < 2.5) return st.slot
    }
    return -1
  }
  const gone = (x: number, z: number): boolean => { const k = siteOf(x, z); return k >= docks }
  if (sites.length) {
    for (const p of placements) if (/platform-dock|flag-high|nature-log|^crate$/.test(p.model) && gone(p.x, p.z)) drop.add(p)
    for (const k of colliders) if (k.kind === 'dock' && gone(k.x, k.z)) dropC.add(k)
    for (const p of placements) if (p.model === SPEAR_MODEL && p.dock !== undefined && p.dock >= docks) drop.add(p) // (Q486: the quay's torch spears go with their dock, by their `dock` tag, not by distance: a side gate's wall torches stand 2.6 m from the pier line and stay; the lights under a dropped spear go below)
    if (docks === 0) for (const s of spots) if (s.kind === 'pierEnd') dropS.add(s.id)
  }

  // Breaches: n gaps spread round the wall (never at the gate, nor at a side dock's gate): three adjacent wall pieces out, two rubble colliders in the gap with a way between them.
  const rubble: Placed[] = [], rubbleC: Collider[] = []
  const ring = colliders.filter((k) => k.kind === 'wall' && k.r === 1.4 && loc(k.x, k.z)[1] < spec.front - 1 && !sites.some((st) => st.slot > 0 && Math.hypot(k.x - st.root.x, k.z - st.root.z) < 6)) // (never at a side dock's gate either, 2026-11-20: a breach centre 6 m off keeps its pieces and rubble out of the 4 m opening).sort((p, q) => Math.atan2(loc(p.x, p.z)[1], loc(p.x, p.z)[0]) - Math.atan2(loc(q.x, q.z)[1], loc(q.x, q.z)[0]))
  for (let n = 0; n < c.breaches && ring.length >= 8; n++) {
    const centre = ring[Math.floor(((n + 0.5) / c.breaches) * ring.length)]!, [ca, cb] = loc(centre.x, centre.z)
    const hit = ring.filter((k) => { const [a, b] = loc(k.x, k.z); return Math.hypot(a - ca, b - cb) < 2.6 })
    for (const k of hit) dropC.add(k)
    for (const p of placements) if (p.model === 'castle-wall' && hit.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < 0.01)) drop.add(p)
    const [tx, tz] = hit.length > 1 ? (() => { const f = hit[0]!, l = hit[hit.length - 1]!, d = Math.hypot(l.x - f.x, l.z - f.z) || 1; return [(l.x - f.x) / d, (l.z - f.z) / d] as const })() : [rx, rz] as const
    ;[-1, 1].forEach((s, i) => {
      const x = centre.x + tx * s * 1.9, z = centre.z + tz * s * 1.9
      rubbleC.push({ x, z, r: 1.0, kind: 'rock' })
      rubble.push({ model: RUBBLE_MODELS[(n * 2 + i) % 3]!, x, y: TUNING.village.baseHeight - 0.3, z, yaw: (n * 2 + i) * 1.7, scale: 1.1 })
    })
    rubble.push({ model: 'nature-stone_largeB', x: centre.x, y: TUNING.village.baseHeight, z: centre.z, yaw: n, scale: 0.8 })
  }

  // Corner towers without their tops (Q483: the crenellated top, its firepit, its fire and its guard, the pennant, and the highest middle piece: a broken-off stump of base and two middles). Inner towers beyond the standing ones are stumps.
  const atCorner = (x: number, z: number): boolean => spec.corners.some(([a, b]) => near(x, z, a, b, 0.01))
  let guards = v.guards
  if (!c.cornerRoofs) {
    for (const [a, b] of spec.corners) {
      const stack = placements.filter((p) => p.model.startsWith('tower-') && near(p.x, p.z, a, b, 0.01)).sort((p, q) => p.y - q.y)
      for (const p of stack.slice(-2)) drop.add(p) // (the top and the highest middle)
    }
    for (const p of placements) if (p.model === 'flag-pennant' || (p.model === 'nature-campfire_stones' && atCorner(p.x, p.z))) drop.add(p)
    for (const l of lanterns) if (atCorner(l.x, l.z)) dropL.add(l)
    guards = []
  }
  spec.towers.forEach(([a, b], i) => {
    if (i < c.innerTowers) return
    let middles = 0
    for (const p of placements) if ((p.model.startsWith('tower-') || p.model === 'nature-campfire_stones') && near(p.x, p.z, a, b, 0.01)) { if (p.model === 'tower-base' || (p.model === 'tower-middle' && middles++ === 0)) continue; drop.add(p) }
    for (const l of lanterns) if (near(l.x, l.z, a, b, 0.01)) dropL.add(l)
  })

  // Houses: the roofs of the houses beyond `housesRoofed` (house order) and their beds go.
  const roofs = placements.filter((p) => p.model === 'structure-roof')
  roofs.forEach((p, i) => { if (i >= c.housesRoofed) drop.add(p) })
  beds = beds.filter((b) => b.house < 0 || b.house < c.housesRoofed)

  // Stalls: the stalls beyond `stalls` lose awning, goods and keeper / customer spots (the platform stays).
  const stallSpots = spots.filter((s) => s.kind === 'stall'), customers = spots.filter((s) => s.kind === 'customer')
  stallSpots.forEach((s, i) => {
    if (i < c.stalls) return
    dropS.add(s.id); if (customers[i]) dropS.add(customers[i]!.id)
    for (const p of placements) if ((p.model === 'nature-tent_detailedOpen' || p.model.startsWith('shop/display')) && Math.hypot(p.x - s.x, p.z - s.z) < 2.4) drop.add(p)
    for (const p of placements) if (p.model === SPEAR_MODEL && p.dock === undefined && Math.hypot(p.x - s.x, p.z - s.z) < 2.0) drop.add(p) // (the stall's own torch spear at its front corner, 1.75 m from the keeper's spot)
  })

  // Garden: cells beyond `gardenCells` are bare earth (no dirt row, no plot spot, no crops).
  let garden: Garden | undefined = v.garden
  if (garden && c.gardenCells < garden.cells.length) {
    for (let i = c.gardenCells; i < garden.cells.length; i++) {
      const d = garden.dirt[i]; if (d) drop.add(d)
      const sp = spots.find((s) => s.kind === 'plot' && s.plot === i); if (sp) dropS.add(sp.id)
    }
    garden = c.gardenCells > 0 ? { ...garden, cells: garden.cells.slice(0, c.gardenCells), dirt: garden.dirt.slice(0, c.gardenCells) } : undefined // (no cell left: no garden for the agents to tend; the fence stays, round bare earth)
  }

  // A fire stands on its holder: the light under every dropped torch spear goes with it.
  for (const p of drop) if (p.model === SPEAR_MODEL) for (const l of lanterns) if (Math.hypot(l.x - p.x, l.z - p.z) < 0.01) dropL.add(l)

  // Apply the removals, then renumber the spots (ids are indices) and everything that points at them.
  placements = placements.filter((p) => !drop.has(p)).concat(rubble)
  colliders = colliders.filter((k) => !dropC.has(k)).concat(rubbleC)
  lanterns = c.lights ? lanterns.filter((l) => !dropL.has(l)) : []
  const remap = new Map<number, number>()
  spots = spots.filter((s) => !dropS.has(s.id)).map((s, i) => { remap.set(s.id, i); return { ...s, id: i } })
  beds = beds.map((b, i) => ({ ...b, id: i, ...(b.spot !== undefined ? { spot: remap.get(b.spot) ?? b.spot } : {}) }))
  if (garden) garden = { ...garden, cells: garden.cells.map((cell) => ({ ...cell, spot: remap.get(cell.spot) ?? cell.spot })) }
  const out: Village = { ...v, placements, colliders, lanterns, guards, spots, beds, dockLevel: docks, docks: v.docks.slice(0, docks), sites: sites.map((st) => ({ ...st, built: st.slot < docks })), people: peopleOf(v, c) }
  delete out.garden
  if (garden) out.garden = garden
  return out
}

/** Q821: the storm damage's groups in the order a rebuilt dock clears them: the small junk first, the fallen tower top (and the tower standing whole again) last. */
export const DAMAGE_GROUPS = ['junk', 'rocks', 'mast', 'boat', 'pier', 'tower'] as const
/** Q821: how healed the village is, 0..1: its docks built beyond the first over its docks beyond the first (a village with one dock never heals). */
export const healedShare = (v: Pick<Village, 'dockLevel' | 'dockMax'>): number => (v.dockMax > 1 ? Math.max(0, Math.min(1, (v.dockLevel - 1) / (v.dockMax - 1))) : 0)

/**
 * Q773 (Pavel 2026-11-30: "after the storm the HOME village shows damage: wreckage and debris on the sand, a broken pier section, a fallen tower top, a stranded skiff") + Q821 (Pavel 2026-11-30: the debris stays "and it CLEARS AS THE HOME'S DOCKS ARE REBUILT (tied to dock progress), so repairing the harbor visibly heals the village"):
 * the storm damage of the home village in the REAL world's start. Pure and deterministic (`stream(seed, 'village:storm')`; every piece is drawn whatever is cleared, so a piece never moves when a dock is built). It only removes and adds PLACEMENTS and one big collider, never a collider that could trap a ship: the debris stands on the harbor-side pad off
 * the dock's lane, the fallen top beside a front corner, the pier section is the same askew, sunk, weathered tile the broken docks use (`brokenDockTint` / `brokenDockSink`, Q338), a stranded rowing boat and a fallen mast lie on the sand beside the lane. The pieces are existing models (the Pirate Kit's tower top lying on its side as the lighthouse's fallen pieces do (Q785, `tilt`), the Nature Kit's rubble rocks and logs, the barrel, the crates, the row boat).
 * THE RULE: `healedShare(v)` = (docks built - 1) / (docks - 1); the first `round(share x 6)` of `DAMAGE_GROUPS` (junk, rocks, mast, boat, pier, tower) are cleared, so a village with its first dock only has all of it, one more dock clears a share of it, and with every dock built none is left: the tower stands again (the village is returned untouched at a share of 1). The world builds it for village 0 whenever it is built from the game's dock progression (`setDockLevels`: free sailing); the perfect world, Utopia and every test scene have none (see `src/sim/world.ts`).
 */
export function batter(v: Village, seed: number): Village {
  const share = healedShare(v)
  if (share >= 1) return v
  const cleared = Math.round(share * DAMAGE_GROUPS.length), keep = (g: (typeof DAMAGE_GROUPS)[number]): boolean => DAMAGE_GROUPS.indexOf(g) >= cleared
  const rnd = stream(seed, 'village:storm'), [hx, hz] = v.harbor, rx = -hz, rz = hx
  const loc = (x: number, z: number): [number, number] => [(x - v.cx) * rx + (z - v.cz) * rz, (x - v.cx) * hx + (z - v.cz) * hz]
  const at = (a: number, b: number): [number, number] => [v.cx + a * rx + b * hx, v.cz + a * rz + b * hz]
  const near = (x: number, z: number, a: number, b: number, d: number): boolean => { const [la, lb] = loc(x, z); return Math.hypot(la - a, lb - b) < d }
  const y0 = TUNING.village.baseHeight, spec = v.spec
  let placements = v.placements.slice(), colliders = v.colliders.slice(), lanterns = v.lanterns.slice(), guards = v.guards
  const add: Placed[] = []

  // A FRONT corner tower (on the harbor side, the one farthest from the dock's lane, so the harbor view shows it) loses its top (and the highest middle piece), its pennant, fire, lantern and guard; the top lies on its side on the pad beside it, outside the lane.
  const site = v.sites?.[0], dockA = site ? loc(site.quay.x, site.quay.z)[0] : 0
  const corner = [...spec.corners].sort((p, q) => q[1] - p[1] || Math.abs(q[0] - dockA) - Math.abs(p[0] - dockA)).slice(0, 2).sort((p, q) => Math.abs(q[0] - dockA) - Math.abs(p[0] - dockA))[0]
  if (corner) {
    const [a, b] = corner, away = a >= dockA ? 1 : -1, [fx, fz] = at(a + away * 6, b + 4), top = { model: 'tower-top', x: fx, y: y0 + 1.1, z: fz, yaw: rnd() * 6.28, tilt: 1.35 }, rocks: Placed[] = []
    for (let i = 0; i < 4; i++) { const [x, z] = at(a + away * (3 + rnd() * 8), b + 1 + rnd() * 7); rocks.push({ model: ['nature-rock_largeA', 'nature-rock_largeB', 'nature-rock_largeC', 'nature-stone_largeB'][i]!, x, y: y0 - 0.3, z, yaw: rnd() * 6.28, scale: 0.8 + rnd() * 0.6 }) }
    if (keep('tower')) {
      const stack = placements.filter((p) => p.model.startsWith('tower-') && near(p.x, p.z, a, b, 0.01)).sort((p, q) => p.y - q.y)
      const drop = new Set<Placed>(stack.slice(-2))
      for (const p of placements) if ((p.model === 'flag-pennant' || p.model === 'nature-campfire_stones') && near(p.x, p.z, a, b, 3)) drop.add(p)
      placements = placements.filter((p) => !drop.has(p))
      lanterns = lanterns.filter((l) => !near(l.x, l.z, a, b, 3))
      guards = guards.filter((g) => !near(g.x, g.z, a, b, 3))
      add.push(top)
      colliders.push({ x: fx, z: fz, r: 1.6, kind: 'rock' })
    }
    if (keep('rocks')) add.push(...rocks)
  }

  // The pier: its fourth tile out of the wall is broken: askew, sunk and weathered, like the sites of the docks not yet built (the ship still lies at the quay: the circles stay).
  if (site && keep('pier')) {
    const seg = (x: number, z: number): number => { const dx = site.quay.x - site.root.x, dz = site.quay.z - site.root.z, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - site.root.x) * dx + (z - site.root.z) * dz) / l2)); return Math.hypot(x - (site.root.x + t * dx), z - (site.root.z + t * dz)) }
    const tiles = placements.filter((p) => p.model === 'structure-platform-dock' && seg(p.x, p.z) < 0.6).sort((p, q) => Math.hypot(p.x - site.root.x, p.z - site.root.z) - Math.hypot(q.x - site.root.x, q.z - site.root.z))
    const t = tiles[3]
    if (t) placements = placements.map((p) => (p === t ? { ...p, y: p.y - 0.25, yaw: p.yaw + 0.35, tilt: 0.18, tint: TUNING.village.brokenDockTint } : p))
    for (const q of tiles.slice(2, 5)) if (q !== t) placements = placements.map((p) => (p === q ? { ...p, tint: TUNING.village.brokenDockTint } : p))
  }

  // Wreckage on the harbor-side pad, off the dock's lane (the lane is the strip along the dock's pier: the ship sails out through it): a stranded row boat listing in the sand, a fallen mast, barrels, crates and logs.
  const front = v.front
  const side = (k: number): number => (k % 2 === 0 ? 1 : -1) // either side of the lane
  // The lanes: for EVERY dock site (built or not: a 3-dock village keeps all three clear for when they are built) the strip the ship sails along, either way: through the moor (the quay's middle `DOCK_LANE - QUAY_W` m out of the wall) along the wall.
  const lanes = (v.sites ?? []).map((st) => ({ x: st.quay.x + st.out[0] * (DOCK_LANE - QUAY_W), z: st.quay.z + st.out[1] * (DOCK_LANE - QUAY_W), ox: st.along[0], oz: st.along[1] }))
  const inLane = (x: number, z: number): boolean => lanes.some((l) => { const t = Math.max(-75, Math.min(75, (x - l.x) * l.ox + (z - l.z) * l.oz)); return Math.hypot(x - (l.x + l.ox * t), z - (l.z + l.oz * t)) < 11 })
  const spot = (clear: number, far: number): [number, number] => { // (tries again, from the same stream, until the spot is off the lane)
    let p: [number, number] = [v.cx, v.cz]
    for (let k = 0; k < 40; k++) { const a = dockA + side(Math.floor(rnd() * 2)) * (clear + rnd() * far), b = front + 4 + rnd() * 12; p = at(a, b); if (!inLane(p[0], p[1])) break }
    return p
  }
  const boat = (() => { const [x, z] = spot(20, 10); return { model: 'boat-row-small', x, y: y0 + 0.1, z, yaw: rnd() * 6.28, scale: 3, tilt: 0.35 } })()
  const mast = (() => { const [x, z] = spot(14, 8); return { model: 'mast', x, y: y0 + 0.4, z, yaw: rnd() * 6.28, scale: 1, tilt: 1.45 } })()
  const junk: Placed[] = []
  for (const m of ['barrel', 'crate', 'nature-log', 'barrel', 'crate', 'nature-log_stack', 'nature-log', 'crate', 'barrel', 'nature-log', 'crate', 'nature-log_stack']) { const [x, z] = spot(11, 20); junk.push({ model: m, x, y: y0 - 0.05, z, yaw: rnd() * 6.28, scale: m === 'barrel' || m === 'crate' ? 2.2 : 3 }) }
  for (let i = 0; i < 3; i++) { const [x, z] = spot(12, 22); junk.push({ model: 'nature-rock_largeB', x, y: y0 - 0.35, z, yaw: rnd() * 6.28, scale: 0.6 + rnd() * 0.4 }) }
  if (keep('boat')) add.push(boat)
  if (keep('mast')) add.push(mast)
  if (keep('junk')) add.push(...junk)

  return { ...v, placements: placements.concat(add), colliders, lanterns, guards }
}
