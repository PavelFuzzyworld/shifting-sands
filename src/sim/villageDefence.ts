// Village defence and its guards (Q483, Pavel 2026-11-20): a village's DEFENCE rises with what the player has done for it, and every point of defence mans one more corner tower with a guard
// holding a fire torch (a spear with a flame at its tip). Pure: no engine, no DOM; the game (src/main.ts) draws them as villagers (src/render/characters.ts) and offers their flames to the torch pool.
//
//   defence = docks the player built there + that village's people brought home
//
// Both inputs are already saved per village, so no new save format: the built docks are `DockProgress.built` (src/sim/dockProgress.ts; the starting dock of the home hamlet does not count), and the people home are
// `villageProgress(...).home` (src/sim/stranded.ts, from the rescue save's `home` list). A timber job IS a dock (every timber hand-over builds one: `deliverTimber`), so "timber quests done for it" is the dock count; adding
// it again would count each job twice. Guards = min(corner towers standing, defence): the corners are manned nearest the gate first (`Village.guards` is in that order).
import { CIVILIANS, unit } from './crew.ts'
import type { GuardPost, Village } from './village.ts'
import { startDocks } from './dockProgress.ts'

/** The player's own docks at village `vi`: `built` is its saved count (undefined = never touched), less the start value (the home hamlet's one dock is not the player's work). */
export const playerDocks = (vi: number, built: number | undefined): number => Math.max(0, (built ?? startDocks(vi)) - startDocks(vi))

/** Village `vi`'s defence: its built docks (above the start) plus its people brought home. */
export const defenceOf = (vi: number, built: number | undefined, home: number): number => playerDocks(vi, built) + Math.max(0, Math.floor(home))

/** How many guards a village with this many standing posts and this defence has. */
export const guardCount = (posts: number, defence: number): number => Math.max(0, Math.min(posts, Math.floor(defence)))

/** One guard: a stable key, the villager model, and where he stands. */
export interface Guard { key: string; model: string; post: GuardPost }

/** The guards of village `vi` (of world `seed`) at this defence: the first `guardCount` posts, each a villager picked from the key (the same man in the same tower every time). */
export function guardsOf(seed: number, vi: number, village: Pick<Village, 'guards'>, defence: number): Guard[] {
  return village.guards.slice(0, guardCount(village.guards.length, defence)).map((post, i) => ({ key: `guard:${vi}:${i}`, model: CIVILIANS[Math.floor(unit(`guard:${seed}:${vi}:${i}`) * CIVILIANS.length)]!, post }))
}

/** Where a guard's torch burns: the spear's tip, over the guard's right shoulder (m above the post's floor and out to his right), for the torch pool's point (its flame starts 0.4 m above it). */
export const GUARD_TORCH_UP = 1.1
export function guardFlame(post: GuardPost): { x: number; y: number; z: number } {
  const right = post.face - Math.PI / 2 // (the character's right hand side: engine rotY faces (sin, cos); his right is a quarter turn clockwise seen from above)
  return { x: post.x + Math.sin(right) * 0.22, y: post.y + GUARD_TORCH_UP, z: post.z + Math.cos(right) * 0.22 }
}
