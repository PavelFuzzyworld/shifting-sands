// The TROPHIES (Q802; Pavel 2026-11-29: "put trophies (mini arena, trophy) in random spots around the world, like on top of a liner, or on a rock outcropping, etc., and any mayor will reward you for finding each one, there will be 10 in all";
// "found by photographing them (spyglass or Harold's camera); ANY Mayor pays once per trophy photo"): exactly `TUNING.trophies.count` small gold cups from the Kenney Mini Arena, at places that are fixed by the world seed (seed 1 is the shipped world),
// a varied mix: on the aft deck of the liners (they move with the liner), on the top of a rock village's terraces, on the plateau of an island (green, wooded, rock, spires), on the roof of a forest's lookout or treehouse, at the foot of a lighthouse, at the far end of a houseboat village's walkway.
// A trophy is FOUND when a photograph has it in the middle (src/main.ts: the spyglass lists it as a subject `trophy:<id>`); it is PAID at any Mayor (once). `TrophyBook` = which are found and which are paid; src/sim/trophySave.ts saves it.
// Pure, no engine, no DOM; the placement is memoized per seed and tuning. Never on a drifting dune: every site stands on ground that does not drift (the ground read at rest is the ground there for good).
import { getForests, forestProps, type Forest } from './forests.ts'
import { getIslands, islandProps, spacing, type Island } from './islands.ts'
import { getLighthouses, sightHidden, towerHalf } from './lighthouses.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { isOpen } from './routes.ts'
import type { ColliderHash } from './collision.ts'
import { getMarinas, deckAt, toWorld as marinaPoint } from './marinas.ts'
import { getOutcrops, outcropGround, outcropProps, type Outcrop } from './outcrops.ts'
import { getRoutes } from './routes.ts'
import { stream } from './rng.ts'
import { heightAt, heightAtRest } from './terrain.ts'
import { TUNING } from './tuning.ts'

export type TrophySite = 'liner' | 'outcrop' | 'island' | 'forest' | 'lighthouse' | 'marina'
/** Where a trophy rides on a liner: `bow` m ahead of the model's origin, `side` to starboard, `up` above the keel (src/sim/shipLanterns.ts shipPoint). */
export interface TrophyDeck { route: number; hull: 'liner' | 'linerSmall'; bow: number; side: number; up: number }
export interface Trophy {
  id: number
  site: TrophySite
  /** The world spot and height (m) of a fixed trophy; for a liner's the anchorage's place at the start (the real spot is the liner's own: `deck`). */
  x: number
  y: number
  z: number
  /** A liner's trophy: which ship and where on it. */
  deck?: TrophyDeck
  /** The island / outcrop / forest / lighthouse / marina it stands on (its index), for the line of sight and the tests. */
  ref?: number
  /** The direction (rad, atan2(dx, dz) style) out from the place it stands on, towards the sea: the way to look at it from (the scenes start there). */
  out?: number
}

/** Found and paid trophy ids (a trophy is paid only once found). */
export interface TrophyBook { found: number[]; paid: number[] }
export const emptyTrophyBook = (): TrophyBook => ({ found: [], paid: [] })
const addId = (l: number[], id: number): number[] => (l.includes(id) ? l : [...l, id].sort((a, b) => a - b))
/** A photo had trophy `id` in it: it is found (the same book when it already was). */
export const findTrophy = (b: TrophyBook, id: number): TrophyBook => (b.found.includes(id) ? b : { found: addId(b.found, id), paid: b.paid })
/** The trophies found and not paid yet. */
export const unpaidTrophies = (b: TrophyBook): number[] => b.found.filter((id) => !b.paid.includes(id))
/** Pays every found trophy not paid yet: the new book and how many (the caller earns `n * TUNING.trophies.pay`). Nothing changes (the same book, n 0) when none is waiting. */
export function payTrophies(b: TrophyBook): { book: TrophyBook; n: number } {
  const open = unpaidTrophies(b)
  return open.length ? { book: { found: b.found, paid: [...b.paid, ...open].sort((a, c) => a - c) }, n: open.length } : { book: b, n: 0 }
}

interface Pt { x: number; z: number }
/** The height (m) of the middle of the cup above its base: what the spyglass aims at and the sight lines end on (the cup is drawn at `TUNING.trophies.scale` x its model, `lift` above its spot). */
export const cupMid = (): number => TUNING.trophies.lift + 0.5 * TUNING.trophies.scale * MODEL_FOOTPRINTS['arena/trophy']!.size[1]
/** The eye height (m above the ground) the placement and the tests assume: a masthead (the sailboat's is 9.3 m, the sand ship's 9.7). */
const EYE = 9

interface Blocker { x: number; z: number; r: number; top: number }
const blockerMemo = new Map<Outcrop, Blocker[]>()
/** The dressing of a rock village (walls, columns, banners, statue, trees ...) as circles with tops: what stands between a ship and a cup on the terrace. The blocks and stairs are the ground (`outcropGround`), not blockers. */
function outcropBlockers(o: Outcrop): Blocker[] {
  let b = blockerMemo.get(o)
  if (!b) {
    b = outcropProps(o).filter((p) => !/^arena\/(block|stairs|floor)/.test(p.model)).map((p) => {
      const f = MODEL_FOOTPRINTS[p.model]!, k = p.scale ?? 1
      return { x: p.x, z: p.z, r: 0.5 * Math.max(f.size[0], f.size[2]) * k * 0.9, top: (p.y ?? outcropGround(o, p.x, p.z)) + f.size[1] * k }
    })
    blockerMemo.set(o, b)
  }
  return b
}

const forestMemo = new Map<Forest, Blocker[]>()
/** What the eye sees blocked in a forest: every tree (the edge ring's and the interior's: the trunk's circle `trunkR`, as high as the canopy), boulder and post solid, each with its top. (The game's own colliders skip the interior trees, which are fellable palms that do not `occlude`: the glass may name a cup a few of them hide; the placement does not rely on that.) */
function forestBlockers(f: Forest): Blocker[] {
  let b = forestMemo.get(f)
  if (!b) {
    b = forestProps(f).filter((p) => p.circles?.length).map((p) => ({ x: p.circles![0]!.x, z: p.circles![0]!.z, r: p.circles![0]!.r + (p.model.startsWith('forest/tree') ? TUNING.trophies.canopyExtra : 0), top: p.top ?? (p.y ?? heightAtRest(f.seed, p.x, p.z)) + TUNING.forests.canopy }))
    forestMemo.set(f, b)
  }
  return b
}
function forestHides(seed: number, t: Trophy, eye: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean {
  const f = getForests(seed)[t.ref!]
  if (!f) return false
  const dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, len = Math.hypot(dx, dy, dz), near = forestBlockers(f).filter((b) => Math.hypot(b.x - to.x, b.z - to.z) < 45 && Math.hypot(b.x - to.x, b.z - to.z) >= TUNING.trophies.postOwn) // (the post's own mast tree and platform stand right beside the cup: the line comes from the front)
  for (let d = 0.5; d < Math.min(len, 45); d += 0.5) {
    const u = 1 - d / len, x = eye.x + dx * u, y = eye.y + dy * u, z = eye.z + dz * u
    for (const b of near) if (y < b.top && Math.hypot(x - b.x, z - b.z) < b.r) return true
  }
  return false
}

const mesaMemo = new Map<number, Blocker[]>()
/** A mesa's solid pieces (the circles of its cubes along the cliff, with their tops) as the game's colliders would hide a cup on its top; a line past the cup's own tier's rim is what shows it. */
function mesaHides(seed: number, ref: number, eye: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean {
  const isl = getIslands(seed).find((i) => i.index === ref)
  if (!isl) return false
  const key = seed * 1000 + ref
  let obs = mesaMemo.get(key)
  if (!obs) { obs = islandProps(isl).filter((p) => p.circles?.length && p.top !== undefined).flatMap((p) => p.circles!.map((c) => ({ x: c.x, z: c.z, r: c.r, top: p.top! }))); mesaMemo.set(key, obs) }
  const dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, len = Math.hypot(dx, dy, dz), reach = isl.radius + isl.blend + 2
  const near = obs.filter((b) => Math.hypot(b.x - to.x, b.z - to.z) >= TUNING.trophies.own)
  for (let d = 0.5; d < len; d += 0.5) {
    const u = 1 - d / len, x = eye.x + dx * u, y = eye.y + dy * u, z = eye.z + dz * u
    if (Math.hypot(x - isl.x, z - isl.z) > reach) break
    for (const b of near) if (y < b.top && Math.hypot(x - b.x, z - b.z) < b.r) return true
  }
  return false
}

/** Is the cup of `t` (its middle, `to`) hidden from `eye`? The ground and a mesa's body (src/sim/lighthouses.ts `sightHidden` with the cup's own radius `TUNING.trophies.own`, not a lamp's 15 m: a wall or a tree beside the cup hides it) and, with a `hash`, the colliders; on a rock village also its terraces and every wall, column and tree of its dressing (the walls have no solid circles). */
export function trophyHidden(seed: number, t: Trophy, eye: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, hash?: ColliderHash): boolean {
  const lh = t.site === 'lighthouse' ? getLighthouses(seed).find((q) => q.id === t.ref) : undefined, mesa = lh?.source === 'mesa' ? lh.ref : -1 // (a cup on a mesa's top stands on the mesa: its own body does not hide it)
  if (sightHidden(seed, eye.x, eye.y, eye.z, to, hash, mesa, t.site === 'forest' ? TUNING.trophies.postOwn : TUNING.trophies.own)) return true
  if (mesa >= 0) return mesaHides(seed, mesa, eye, to)
  if (t.site === 'forest') return forestHides(seed, t, eye, to)
  if (t.site !== 'outcrop') return false
  const o = getOutcrops(seed)[t.ref!]
  if (!o) return false
  const reach = Math.hypot(o.w, o.d) * o.cell / 2 + 2, dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, len = Math.hypot(dx, dy, dz)
  if (len < 1) return false
  const obs = outcropBlockers(o)
  for (let d = 0.4; d < len; d += 0.4) { // (from the cup back towards the eye, until clear of the rock village)
    const u = 1 - d / len, x = eye.x + dx * u, y = eye.y + dy * u, z = eye.z + dz * u
    if (Math.hypot(x - o.x, z - o.z) > reach) break
    if (d > 0.7 && y < outcropGround(o, x, z) + 0.05) return true
    for (const b of obs) if (y < b.top && Math.hypot(x - b.x, z - b.z) < b.r && !(Math.hypot(to.x - b.x, to.z - b.z) < b.r)) return true
  }
  return false
}

/** Can a ship be at (x, z) to look at a trophy: open ground (at least 3 m clear of the rock villages, forests and islands, the rim and the villages' pads). */
export const shipCanBeAt = (seed: number, x: number, z: number): boolean => isOpen(seed, x, z, -1, -1, -(TUNING.traffic.islandMargin - 3))
/** How many of 16 directions x 5 distances (40-130 m, comfortably inside the photo range of 150 m) give a view of the cup from a spot a ship can reach (open ground at least 3 m clear of the rock villages, forests and islands) with nothing in the way: 0 = it cannot be photographed from the sea. */
export function viewScore(seed: number, t: Trophy): number {
  const to = { x: t.x, y: t.y + cupMid(), z: t.z }
  let n = 0
  for (let k = 0; k < 16; k++) for (const d of [40, 60, 80, 100, 130]) {
    const a = k * Math.PI / 8, x = t.x + Math.sin(a) * d, z = t.z + Math.cos(a) * d
    if (!shipCanBeAt(seed, x, z)) continue
    if (!trophyHidden(seed, t, { x, y: heightAt(seed, x, z) + EYE, z }, to)) n++
  }
  return n
}
const MIN_VIEWS = 3

/** The `limit` points of `cands` with the most room (clearance at least `min` m, 2 m apart): the best few to try for a view. */
function ranked(cands: readonly Pt[], obstacles: readonly (Pt & { r: number })[], min: number, limit: number): (Pt & { clear: number })[] {
  const out: (Pt & { clear: number })[] = []
  for (const c of cands) {
    let clear = 99
    for (const o of obstacles) { const d = Math.hypot(o.x - c.x, o.z - c.z) - o.r; if (d < clear) { clear = d; if (clear < min) break } }
    if (clear >= min) out.push({ ...c, clear })
  }
  out.sort((a, b) => b.clear - a.clear)
  const picked: (Pt & { clear: number })[] = []
  for (const c of out) { if (picked.length >= limit) break; if (picked.every((p) => Math.hypot(p.x - c.x, p.z - c.z) >= 2)) picked.push(c) }
  return picked
}
/** The candidate with the best view (then the most room), when its view is good enough. */
function bestView(seed: number, tries: (Trophy & { clear?: number })[]): Trophy | undefined {
  let best: Trophy | undefined, bs = MIN_VIEWS - 1, bc = -1
  for (const t of tries) { const v = viewScore(seed, t); if (v > bs || (v === bs && best && (t.clear ?? 0) > bc)) { best = t; bs = v; bc = t.clear ?? 0 } }
  return best
}

/** On the top terrace of a rock village: of the points with room (clear of every prop, spot, stair and the lighthouse tower of this rock village), the one with the best view from the sea. */
function outcropSpot(seed: number, o: Outcrop): Trophy | undefined {
  const T = o.tiers, c = Math.cos(o.yaw), s = Math.sin(o.yaw), cands: Pt[] = []
  const lo = T - 1, hiI = o.w - T, hiJ = o.d - T
  for (let u = (lo - o.w / 2) * o.cell + 0.4; u <= (hiI + 1 - o.w / 2) * o.cell - 0.4; u += 0.6)
    for (let v = (lo - o.d / 2) * o.cell + 0.4; v <= (hiJ + 1 - o.d / 2) * o.cell - 0.4; v += 0.6) cands.push({ x: o.x + u * c - v * s, z: o.z + u * s + v * c })
  const props = outcropProps(o).filter((p) => !/^arena\/(block|stairs|floor)/.test(p.model)), tower = getLighthouses(seed).filter((l) => l.source === 'outcrop' && l.ref === o.index).map((l) => ({ x: l.x, z: l.z, r: towerHalf() * Math.SQRT2 + 0.6 }))
  const obs = [...props.map((p) => ({ x: p.x, z: p.z, r: p.circles?.[0]?.r ?? 0.5 * (p.scale ?? 1) })), ...o.spots.map((p) => ({ x: p.x, z: p.z, r: 0.6 })), ...tower, ...o.stairs.map((st) => ({ x: o.x + ((st.i + 0.5 - o.w / 2) * o.cell) * c - ((st.j + 0.5 - o.d / 2) * o.cell) * s, z: o.z + ((st.i + 0.5 - o.w / 2) * o.cell) * s + ((st.j + 0.5 - o.d / 2) * o.cell) * c, r: o.cell * 0.7 }))]
  const b = bestView(seed, ranked(cands, obs, TUNING.trophies.outcropClear, 24).map((p) => ({ id: -1, site: 'outcrop' as const, x: p.x, y: outcropGround(o, p.x, p.z), z: p.z, ref: o.index, out: Math.atan2(p.x - o.x, p.z - o.z), clear: p.clear })))
  return b
}

/** On an island's plateau near the rim on the side the visitors come from, clear of every prop: the point with the best view from the sea. */
function islandSpot(seed: number, isl: Island): Trophy | undefined {
  const cands: Pt[] = []
  for (let a = -1.1; a <= 1.1; a += 0.1) for (let d = isl.radius - 13; d <= isl.radius - 3.5; d += 1.5) { const ang = isl.approach + a; cands.push({ x: isl.x + Math.cos(ang) * d, z: isl.z + Math.sin(ang) * d }) }
  const obs = islandProps(isl).map((p) => ({ x: p.x, z: p.z, r: p.circles?.[0]?.r ?? spacing(p.model) * (p.scale ?? 1) }))
  const level = heightAtRest(seed, isl.x, isl.z), flat = cands.filter((p) => Math.abs(heightAtRest(seed, p.x, p.z) - level) < 0.6) // (the plateau, not the ramp)
  return bestView(seed, ranked(flat, obs, 2.2, 8).map((p) => ({ id: -1, site: 'island' as const, x: p.x, y: heightAtRest(seed, p.x, p.z), z: p.z, ref: isl.index, out: Math.atan2(p.x - isl.x, p.z - isl.z), clear: p.clear })))
}

/** On the ROOF of a forest's lookout or treehouse (the buildings at its edge: the roof's top stands above the canopy, so it shows from the sea): the post with the best view. The treehouse's roof is on its second platform, 5.2 m along the edge. */
function forestSpot(seed: number, f: Forest): Trophy | undefined {
  const roof = MODEL_FOOTPRINTS['forest/building-roof']!.size[1] * 2 // (the posts' pieces are drawn at scale 2: src/sim/forests.ts PIECE)
  const tries = f.posts.filter((p) => p.kind !== 'ledge').map((p) => { const th = p.kind === 'treehouse', along = th ? 5.2 : 0.9, fwd = th ? 0.9 : 0; return { id: -1, site: 'forest' as const, x: p.x - Math.cos(p.face) * along + Math.sin(p.face) * fwd, y: p.y + roof, z: p.z + Math.sin(p.face) * along + Math.cos(p.face) * fwd, ref: f.index, out: p.face } }) // (a little off the roof's middle: clear of the mast tree's circle, 1.9 m behind the middle)
  return bestView(seed, tries)
}

const memo = new Map<string, readonly Trophy[]>()
/** The seed's trophies, `TUNING.trophies.count` of them (fewer only when the world has too few places), ids 0.. in placement order. Order of the picks: two liners, two rock villages, three islands, a forest, a lighthouse, a houseboat village; a missing kind is made up from the others. */
export function getTrophies(seed: number): readonly Trophy[] {
  const K = TUNING.trophies, key = `${seed}:${K.count}:${K.own}:${K.lift}:${JSON.stringify(K.liner)}`
  const hit = memo.get(key)
  if (hit) return hit
  const rng = stream(seed, 'trophies')
  const shuffled = <T>(l: readonly T[]): T[] => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!] } return a }
  const lists: Record<TrophySite, Trophy[]> = { liner: [], outcrop: [], island: [], forest: [], lighthouse: [], marina: [] }
  const routes = getRoutes(seed).filter((r) => r.kind === 'liner')
  const liners = routes.flatMap((r) => (['liner', 'linerSmall'] as const).map((hull) => ({ route: r.index, hull })))
  const picked = liners.length > 1 ? [liners[0]!, liners[liners.length - 1]!, ...liners.slice(1, -1)] : liners // (the big one of the first route, the small one of the last: two different ships)
  for (const l of picked) lists.liner.push({ id: -1, site: 'liner', x: 0, y: 0, z: 0, deck: { route: l.route, hull: l.hull, ...K.liner[l.hull] } })
  for (const o of shuffled(getOutcrops(seed))) { const t = outcropSpot(seed, o); if (t) lists.outcrop.push(t) }
  for (const i of shuffled(getIslands(seed).filter((q) => q.kind !== 'mesa'))) { const t = islandSpot(seed, i); if (t) lists.island.push(t) }
  for (const f of shuffled(getForests(seed))) { const t = forestSpot(seed, f); if (t) lists.forest.push(t) }
  for (const l of shuffled(getLighthouses(seed))) { // (beside the tower's base on its top, the spot with the best view: a mesa top hides the foot of its tower from near, and `room` is its free flat top)
    const tries: Trophy[] = []
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) for (let r = towerHalf() + 1.4; r <= l.room - 0.8; r += 1.2) tries.push({ id: -1, site: 'lighthouse', x: l.x + Math.cos(a) * r, y: l.baseY, z: l.z + Math.sin(a) * r, ref: l.id, out: Math.atan2(Math.cos(a), Math.sin(a)) })
    const b = bestView(seed, tries)
    if (b) lists.lighthouse.push(b)
  }
  for (const m of shuffled(getMarinas(seed))) { const [x, z] = marinaPoint(m, m.uEnd - 0.5, 0), t: Trophy = { id: -1, site: 'marina', x, y: deckAt(m, m.uEnd - 0.5, 0) + 0.05, z, ref: m.index, out: Math.atan2(x - m.x, z - m.z) }; if (viewScore(seed, t) >= MIN_VIEWS) lists.marina.push(t) }
  const plan: TrophySite[] = ['liner', 'liner', 'outcrop', 'outcrop', 'island', 'island', 'island', 'forest', 'lighthouse', 'marina']
  const out: Trophy[] = []
  const take = (site: TrophySite): boolean => { const i = lists[site].findIndex((q) => out.every((o) => o.deck || q.deck || Math.hypot(o.x - q.x, o.z - q.z) > 8)); if (i < 0) return false; out.push(lists[site].splice(i, 1)[0]!); return true } // (never two cups within 8 m: a rock village's lighthouse stands on its terrace too)
  for (const site of plan) if (out.length < K.count) take(site)
  for (let guard = 0; out.length < K.count && guard < 100; guard++) { let any = false; for (const site of ['island', 'outcrop', 'forest', 'lighthouse', 'marina', 'liner'] as const) if (out.length < K.count && take(site)) any = true; if (!any) break } // (a kind the world lacks is made up from the others)
  const res = out.map((t, id) => ({ ...t, id }))
  memo.set(key, res)
  return res
}
