// Breakable palms (Q222). A ship fast enough (TUNING.trees.breakSpeed) tears a palm down instead of bouncing off it
// (collision.ts reports it in ship.broken): the palm vanishes (the view shows a burst of debris) and its collider goes. It grows
// back at the next nightfall (Q784, Pavel 2026-11-28: "trees that regenerate every night"; before: after TUNING.trees.regrowTime seconds of play), once the ship is farther than regrowDistance from the spot.
// The felled map holds, per palm, the seconds left until it regrows; it is keyed by the trunk's position rounded to 0.1 m, so a
// tile that is released and laid out again (or a reload, via the codec below) leaves the same palms down. Pure: no engine, no DOM.
import { removeColliders, type Collider } from './collision.ts'
import type { PropPlacement, PropStream, PropTile } from './props.ts'
import { TUNING } from './tuning.ts'

/** Felled palms: key (`treeKey`) -> above 0 = waiting for nightfall, 0 = due (grows back once the ship is away; Q784; before: seconds left). */
export type Felled = Map<string, number>

/** The felled-map key of a palm's collider: its trunk position to 0.1 m. */
export const treeKey = (c: { x: number; z: number }): string => `${(Math.round(c.x * 10) / 10).toFixed(1)},${(Math.round(c.z * 10) / 10).toFixed(1)}`

/** A key's position, parsed once (regrow runs every tick). */
const posCache = new Map<string, [number, number]>()
const keyPos = (k: string): [number, number] => {
  let p = posCache.get(k)
  if (!p) { const [x, z] = k.split(','); p = [Number(x), Number(z)]; posCache.set(k, p) }
  return p
}

export interface FallenProp {
  prop: PropPlacement
  tileKey: string
  /** The trunk's position. */
  x: number
  z: number
  /** The stump that now shows where the tree stood (the view reveals it). */
  stump?: PropPlacement
  /** Q473: the stump was not in the tile's built sets (a forest tree's): the view builds the tile's small set of revealed stumps again (`PropTile.revealed`) instead of showing it. */
  rebuild?: boolean
}

/** The stump a felled tree leaves: the tile's ready one (hidden until now), or a forest tree's lazy one, which joins the tile's drawn stumps. */
function stumpOf(t: PropTile, prop: PropPlacement): { stump?: PropPlacement; lazy: boolean } {
  const ready = t.stumps.get(prop)
  if (ready) return { stump: ready, lazy: false }
  const lazy = t.lazyStumps.get(prop)
  if (!lazy) return { lazy: false }
  t.lazyStumps.delete(prop)
  t.stumps.set(prop, lazy)
  t.revealed.push(lazy)
  return { stump: lazy, lazy: true }
}

/**
 * Fells palms: starts their regrow clocks, takes them out of the stream's hash and tile (collider and prop). Returns what fell (the
 * view hides the instances and plays the debris). CONSTRAINT: a 'palm' collider must live in the prop stream (a tile's colliders); one
 * found in no tile (say a village's hash, or the islands' if they ever get their own) is ignored here, so it would stay solid and be
 * "broken" every tick. Give any new palm source a tile of the stream, or extend this function.
 */
export function fell(st: PropStream, felled: Felled, colliders: readonly Collider[]): FallenProp[] {
  const out: FallenProp[] = []
  const gone: Collider[] = []
  for (const c of colliders) {
    if (c.kind !== 'palm') continue
    for (const t of st.tiles.values()) {
      const i = t.colliders.indexOf(c)
      if (i < 0) continue
      felled.set(treeKey(c), TUNING.trees.regrowTime)
      const prop = t.solidProps[i]!
      t.colliders.splice(i, 1)
      t.solidProps.splice(i, 1)
      t.props.splice(t.props.indexOf(prop), 1)
      const { stump, lazy } = stumpOf(t, prop)
      if (stump) stump.hidden = false
      out.push({ prop, tileKey: t.key, x: c.x, z: c.z, stump, ...(lazy ? { rebuild: true } : {}) })
      gone.push(c)
      break
    }
  }
  removeColliders(st.hash, gone)
  return out
}

/** Takes the felled palms out of a freshly laid-out tile (no collider, no prop). */
export function applyFelled(t: PropTile, felled: ReadonlyMap<string, number>): void {
  for (let i = t.colliders.length - 1; i >= 0; i--) {
    const c = t.colliders[i]!
    if (c.kind !== 'palm' || !felled.has(treeKey(c))) continue
    const prop = t.solidProps[i]!
    t.props.splice(t.props.indexOf(prop), 1)
    t.colliders.splice(i, 1)
    t.solidProps.splice(i, 1)
    const { stump } = stumpOf(t, prop)
    if (stump) stump.hidden = false // the stump of a tree that is still down (a forest tree's joins the drawn ones: this runs before the tile's sets are built)
  }
}

/** Q784 (Pavel 2026-11-28: "trees that regenerate every night"): night has fallen (the clock went into its 'night' phase): every felled tree is due, and grows back once the ship is farther than TUNING.trees.regrowDistance (regrow, called with dt 0: the game no longer counts the seconds down). A tree felled during the night waits for the next nightfall. Returns how many were due. */
export const isNightfall = (before: boolean | undefined, now: boolean): boolean => before === false && now // (undefined = not looked yet: a load at night is no nightfall)
export function nightfall(felled: Felled): number {
  let n = 0
  for (const [k, left] of felled) if (left > 0) { felled.set(k, 0); n++ }
  return n
}

/**
 * Counts the regrow clocks down by `dt` (Q784: the game passes 0 and lets `nightfall` set them to 0; call only while playing). A palm whose clock is out and
 * whose spot is farther than regrowDistance from the ship (x, z) is forgotten, i.e. it grows back; otherwise it waits. Live tiles
 * holding a regrown palm are released from the stream so that `updatePropStream` lays them out again with the palm; they are returned
 * so the view can destroy their instances. Q818 S2: the optional `view` point (where the camera looks) keeps a palm down too within regrowDistance of it
 * (Pavel 2026-11-30: "rendering isn't tied to the player vessel, but rather to the camera": nothing grows back in front of the camera).
 */
export function regrow(st: PropStream, felled: Felled, dt: number, x: number, z: number, grown?: string[], view?: { x: number; z: number }): PropTile[] {
  const T = TUNING.props.tile
  let released: PropTile[] | undefined
  for (const [k, left] of felled) {
    const next = Math.max(0, left - dt)
    const [px, pz] = keyPos(k)
    if (next > 0 || Math.hypot(px - x, pz - z) <= TUNING.trees.regrowDistance || (view && Math.hypot(px - view.x, pz - view.z) <= TUNING.trees.regrowDistance)) { felled.set(k, next); continue }
    felled.delete(k)
    grown?.push(k) // (Q784: the caller clears the lumber logs this tree left)
    // A palm's trunk is inside the tile of its prop (the trunk offset is smaller than the model's spacing radius), so exactly one tile holds it.
    const t = st.tiles.get(`${Math.floor(px / T)},${Math.floor(pz / T)}`)
    if (t) {
      st.tiles.delete(t.key)
      removeColliders(st.hash, t.colliders)
      ;(released ??= []).push(t)
    }
  }
  return released ?? []
}

/** The localStorage key of a seed's felled palms (separate from the map progress, whose format stays as it was). */
export const felledKey = (seed: number): string => `shifting-sands:felled:v2:seed${seed}`

const HEAD = 'v2|'
export const encodeFelled = (felled: ReadonlyMap<string, number>): string => HEAD + [...felled].map(([k, left]) => `${k}=${left.toFixed(1)}`).join(';')

const ENTRY = /^(-?\d+\.\d,-?\d+\.\d)=(\d+(?:\.\d)?)$/
/** Reads a saved felled map; anything missing, malformed or of the old v1 format (a bare key list) gives an empty map. */
export function decodeFelled(raw: string | null | undefined): Felled {
  const out: Felled = new Map()
  if (!raw || !raw.startsWith(HEAD)) return out
  const body = raw.slice(HEAD.length)
  if (!body) return out
  for (const e of body.split(';')) {
    const m = ENTRY.exec(e)
    if (!m) return new Map()
    out.set(m[1]!, Number(m[2]))
  }
  return out
}
