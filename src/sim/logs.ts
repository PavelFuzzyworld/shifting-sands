// Lumber logs (Q473, Pavel 2026-11-19): a felled tree gives one load of timber if the hold has room (`timberFromFelled`); when it has NO room (a full hold, or the
// dinghy, which carries no timber) the tree still falls and DROPS A LUMBER LOG where it stood. The player picks a log up later by sailing over it (`pickUpLogs`, while
// there is room). Logs are saved per world seed (`logsKey`, the codec below; mapStore.ts reads and writes it) and stay until picked up or until their tree regrows (Q784: `clearLogsAt`).
// Pure: no engine, no DOM.
import { forward } from './axes.ts'
import { TUNING } from './tuning.ts'

/** A dropped log: where it lies (world x, z, to 0.1 m). */
export interface Log { x: number; z: number }

const r1 = (n: number): number => Math.round(n * 10) / 10

/** What felling `n` trees gives with `room` loads of space: that many loads (at most `room`) and the rest as logs to drop. */
export function timberFromFelled(n: number, room: number): { loaded: number; logs: number } {
  const want = Math.max(0, Math.floor(n)) * TUNING.trees.timber, loaded = Math.max(0, Math.min(want, Math.floor(room)))
  return { loaded, logs: want - loaded }
}

/** What a tick's felled trees give a hold with `aboard` of `cap` loads (cap 0: the dinghy): the loads taken and the places lumber logs drop (the last trees to fall, in order, when there is not room for all). */
export function fellOutcome(fallen: readonly { x: number; z: number }[], cap: number, aboard: number): { loaded: number; drops: { x: number; z: number }[] } {
  const { loaded, logs } = timberFromFelled(fallen.length, Math.max(0, cap - aboard))
  const drops: { x: number; z: number }[] = []
  for (let i = 0; i < logs && fallen.length; i++) drops.push(fallen[fallen.length - 1 - (i % fallen.length)]!)
  return { loaded, drops }
}

/** Room for logs to be picked up now: only while sailing (not docked, in a scene's cinematic, a fight or on a menu) and with space in the hold. */
export const pickupRoom = (cap: number, aboard: number, sailing: boolean): number => (sailing ? Math.max(0, cap - aboard) : 0)

/** Drops a log at (x, z). At most TUNING.logs.max lie about: the oldest is forgotten when there are more. Returns the new log. */
export function dropLog(logs: Log[], x: number, z: number): Log {
  const l = { x: r1(x), z: r1(z) }
  logs.push(l)
  while (logs.length > TUNING.logs.max) logs.shift()
  return l
}

/** Q784 (Pavel 2026-11-28: "clean up the fallen logs, if the tree that caused them is regenerated"): removes the logs lying where the regrown trees stood (`keys` = their felled-map keys, trees.ts treeKey: a log is dropped at its tree's trunk, to 0.1 m like the key). Returns how many went. */
export function clearLogsAt(logs: Log[], keys: readonly string[]): number {
  if (!keys.length || !logs.length) return 0
  const want = new Set(keys), before = logs.length
  for (let i = logs.length - 1; i >= 0; i--) { const l = logs[i]!; if (want.has(`${l.x.toFixed(1)},${l.z.toFixed(1)}`)) logs.splice(i, 1) }
  return before - logs.length
}

/** Takes up to `room` logs within `reach` metres of (x, z), the nearest first, out of the list; returns them. */
export function pickUpLogs(logs: Log[], x: number, z: number, reach: number, room: number): Log[] {
  if (room <= 0 || !logs.length) return []
  const near = logs.map((l) => ({ l, d: Math.hypot(l.x - x, l.z - z) })).filter((o) => o.d <= reach).sort((a, b) => a.d - b.d).slice(0, Math.floor(room)).map((o) => o.l)
  for (const l of near) logs.splice(logs.indexOf(l), 1)
  return near
}

/** Q474: where a tossed load of timber lands as a log: straight BEHIND the ship (2 m past the stern, `hullReach` = how far the hull reaches from its middle, and always past where a log is picked up from, so it is not taken straight back). Docked, behind is back along the dock's lane. A spot inside a collider or on the rim is skipped for the next (behind-left, behind-right, abeam), else the ship's own position. */
export function tossSpot(x: number, z: number, heading: number, hullReach: number, free: (x: number, z: number) => boolean = () => true): { x: number; z: number } {
  const d = Math.max(hullReach, TUNING.logs.reach) + 2, [fx, fz] = forward(heading)
  for (const a of [0, 0.8, -0.8, 1.6, -1.6]) { // straight behind first, then behind to either side, then abeam (`free`: not inside a collider, not on the world's rim)
    const bx = -fx, bz = -fz, c = Math.cos(a), s = Math.sin(a), px = x + (bx * c - bz * s) * d, pz = z + (bx * s + bz * c) * d
    if (free(px, pz)) return { x: px, z: pz }
  }
  return { x, z } // nowhere free round the ship: the log lies where the ship is
}

/**
 * Q525 (review 2026-11-20): where the lumber that does not fit the hold lands beside a hulk at (hx, hz): up to `n` spots on a ring `wreckR + TUNING.logs.reach + 2` m (then wider rings) round it, starting on the side toward the ship (px, pz), each 2.5 m or more from the others
 * and `free` (not inside a collider, not on the rim). Far enough out that the hulk's solid circle never covers a log, and a ship (its middle held at least a hull's reach off the hulk) can still come within `TUNING.logs.reach` of it. Fewer than `n` when there is no room.
 */
export function hulkLogSpots(hx: number, hz: number, px: number, pz: number, n: number, wreckR: number, free: (x: number, z: number) => boolean = () => true): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [], base = Math.atan2(pz - hz, px - hx), r0 = wreckR + TUNING.logs.reach + 2
  for (const r of [r0, r0 + 4, r0 + 8]) {
    const step = 3 / r
    for (let k = 0; k * step <= Math.PI && out.length < n; k++) for (const sgn of k === 0 ? [1] : [1, -1]) {
      if (out.length >= n) break
      const a = base + sgn * k * step, x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r
      if (free(x, z) && out.every((o) => Math.hypot(o.x - x, o.z - z) >= 2.5)) out.push({ x, z })
    }
  }
  return out
}

/** The log nearest (x, z), or undefined. */
export function nearestLog(logs: readonly Log[], x: number, z: number): Log | undefined {
  let best: Log | undefined, bd = Infinity
  for (const l of logs) { const d = Math.hypot(l.x - x, l.z - z); if (d < bd) { bd = d; best = l } }
  return best
}

/** A log's heading (rad), fixed by where it lies: it need not be saved. */
export const logYaw = (l: Log): number => ((Math.sin(l.x * 12.9898 + l.z * 78.233) * 43758.5453) % 1 + 1) % 1 * Math.PI * 2

/** The localStorage key of a seed's dropped logs (separate from the map progress). */
export const logsKey = (seed: number): string => `shifting-sands:logs:v1:seed${seed}`

const HEAD = 'v1|'
export const encodeLogs = (logs: readonly Log[]): string => HEAD + logs.map((l) => `${l.x.toFixed(1)},${l.z.toFixed(1)}`).join(';')

const ENTRY = /^(-?\d+\.\d),(-?\d+\.\d)$/
/** Reads saved logs; anything missing, malformed or of another version gives none (at most TUNING.logs.max are kept). */
export function decodeLogs(raw: string | null | undefined): Log[] {
  if (!raw || !raw.startsWith(HEAD)) return []
  const body = raw.slice(HEAD.length)
  if (!body) return []
  const out: Log[] = []
  for (const e of body.split(';')) {
    const m = ENTRY.exec(e)
    if (!m) return []
    out.push({ x: Number(m[1]), z: Number(m[2]) })
  }
  return out.slice(-TUNING.logs.max)
}
