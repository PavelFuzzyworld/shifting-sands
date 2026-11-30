// Q772 S1: the pirate base's own save (Pavel 2026-11-30: damage stays after you sail away and never repairs). Its own key, `shifting-sands:pirateBase:v1:seed<N>` (older builds never read it): `{ v: 1, hull, guns: [port, starboard], fallen: [piece ids] }`,
// the walls' health left, the guns still firing on each side and the pieces that have fallen (ids of src/sim/baseLayout.ts `basePieces`). Nothing writes it yet but a later slice's fights (S1 only reads and clears it: a fresh base has no save). Pure: no engine, no DOM; src/mapStore.ts holds the storage calls.
import { TUNING } from './tuning.ts'

/** `fights` (Q772 S3b) = how many fights the base has had: the dice of the next one (a reload cannot replay a fight's rolls); left out of the save while 0. */
export interface BaseState { hull: number; guns: [number, number]; fallen: number[]; fights?: number }
export const baseKey = (seed: number): string => `shifting-sands:pirateBase:v1:seed${seed}`
/** The undamaged base. */
export const newBaseState = (): BaseState => ({ hull: TUNING.base.hull, guns: [TUNING.base.gunsPerSide, TUNING.base.gunsPerSide], fallen: [] })
export const encodeBase = (s: BaseState): string => JSON.stringify({ v: 1, hull: s.hull, guns: s.guns, fallen: s.fallen, ...(s.fights ? { fights: s.fights } : {}) })
/** The saved state, or undefined for nothing, junk or another version. Numbers are clamped to what the base can have; fallen ids outside the base's `pieces` are dropped (a changed layout). */
export function decodeBase(text: string | null | undefined, pieces: number): BaseState | undefined {
  if (!text) return undefined
  try {
    const o = JSON.parse(text) as { v?: unknown; hull?: unknown; guns?: unknown; fallen?: unknown; fights?: unknown } | null
    if (!o || typeof o !== 'object' || o.v !== 1 || typeof o.hull !== 'number' || !Number.isFinite(o.hull) || !Array.isArray(o.guns) || o.guns.length !== 2 || !o.guns.every((g) => typeof g === 'number' && Number.isFinite(g)) || !Array.isArray(o.fallen)) return undefined
    const B = TUNING.base, clamp = (v: number, hi: number): number => Math.max(0, Math.min(hi, Math.round(v)))
    const fallen = [...new Set(o.fallen.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < pieces))].sort((a, b) => a - b)
    const fights = typeof o.fights === 'number' && Number.isFinite(o.fights) ? Math.max(0, Math.min(1e6, Math.round(o.fights))) : 0
    return { hull: clamp(o.hull, B.hull), guns: [clamp(o.guns[0] as number, B.gunsPerSide), clamp(o.guns[1] as number, B.gunsPerSide)], fallen, ...(fights ? { fights } : {}) }
  } catch {
    return undefined
  }
}
