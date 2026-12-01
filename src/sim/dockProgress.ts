// Dock progression (Q338, Pavel 2026-11-16): how many docks each village has built. Pure: no engine, no DOM; the game (src/main.ts) keeps it in localStorage per seed.
//
// The first task (Q343, Pavel 2026-11-16): at a village with no dock the player SHOUTS from the ship (src/sim/shout.ts) and takes on the job of bringing TIMBER; since Q473 (Pavel, 2026-11-19) timber is NOT loaded at villages: felling a tree gives one load
// if the hold has room (else a lumber log drops, src/sim/logs.ts), and a load is delivered by shouting again: that builds the village's first dock. `tasks` are the villages waiting for timber, `timber` the loads aboard.
// The story starts with the world wrecked: every village at 0 docks, except the home village, which has its first dock built (Pavel: at 0 docks the player cannot stop at all, so the start needs one place to stop). Since Q821 the home is a MEDIUM with two docks: the second is wrecked at the start, and the storm damage at home clears as it is rebuilt (src/sim/villageCondition.ts `batter`).
// Tasks raise a village's count 1, 2, ... up to its size's maximum (DOCKS_BY_SIZE).
// `perfect` is the full world (every dock of every village built): the intro fly-over, the post-game (Q339, Q340) and a debug view. Tests and test scenes always use the perfect world.

import { TUNING } from './tuning.ts'

export interface DockProgress {
  /** Built docks per village index (missing = the start value: 1 for the home village (of its 2), 0 for the others). */
  built: number[]
  /** Show the perfect world instead (every dock built); the counts are kept. */
  perfect: boolean
  /** Villages (indices) that asked for timber to rebuild their dock and wait for it (Q343), in the order asked. */
  tasks: number[]
  /** Loads of timber aboard the player's ship. */
  timber: number
  /** Q470: villages (indices) the player has docked at: the welcome conversation is longer the first time. */
  visited: number[]
  /** Set by the decoder when the save had NO `visited` list (an older save, not a new game's empty one): the game then calls `migrateVisited` with the discovered villages. Never saved. */
  visitedMissing?: boolean
}

export const newDockProgress = (): DockProgress => ({ built: [], perfect: false, tasks: [], timber: 0, visited: [] })
/** Q474: the most loads of timber any vessel's hold can take (the save decoder's clamp; the hold itself, src/sim/hold.ts, decides what fits now). */
export const MAX_TIMBER = Math.floor(Math.max(...Object.values(TUNING.tiers).map((t) => t.hold)) / TUNING.hold.size.timber)

/** Does this run keep free-sailing saves (the dock progression, the felled trees, the logs)? Never a test scene (it would write its blank in-memory state over the real save) and never Utopia (nothing of it is saved). */
export const savesFreeSailing = (scene: boolean, utopia: boolean): boolean => !scene && !utopia

/** A world that was already played before the dock progression existed has a run (or map) save but NO dock save: its discovered villages count as visited too (`migrateVisited` follows). A brand-new game (no world save) is left alone: its first docking is a first visit. */
export function flagLegacyVisited(p: DockProgress, hadDockSave: boolean, hadWorldSave: boolean): void {
  if (!hadDockSave && hadWorldSave) p.visitedMissing = true
}

/** An older save has no `visited` list: every village already discovered counts as visited (the short welcome, Pavel 2026-11-19). Only when the decoder flagged the list missing; then the flag is cleared. Returns whether it changed anything. */
export function migrateVisited(p: DockProgress, found: readonly number[]): boolean {
  if (!p.visitedMissing) return false
  delete p.visitedMissing
  p.visited = [...new Set([...p.visited, ...found])]
  return true
}

/** Q470: the player docks at village `vi`: true the FIRST time (the welcome has two lines then). */
export function markVisited(p: DockProgress, vi: number): boolean {
  if (p.visited.includes(vi)) return false
  p.visited.push(vi)
  return true
}

/** The village takes on the timber job (shouting, Q343): it waits for one load. False when it already asked. */
export function acceptTimberTask(p: DockProgress, vi: number): boolean {
  if (p.tasks.includes(vi)) return false
  p.tasks.push(vi)
  return true
}
/** Loads one timber (Q473: from a felled tree or a lumber log; no job needed, a village may ask later): only while the hold has room (`cap` = the most loads the hold takes now (src/sim/hold.ts timberCapFor, Q474)). */
export function loadTimber(p: DockProgress, cap: number): boolean {
  if (p.timber >= cap) return false
  p.timber++
  return true
}
/** Delivers one timber to village `vi` (it asked for it, and there is timber aboard): its next dock is built (at most `max`) and the task is done. */
export function deliverTimber(p: DockProgress, vi: number, max: number): boolean {
  if (!p.tasks.includes(vi) || p.timber <= 0) return false
  if (!buildDock(p, vi, max)) return false
  p.timber--
  p.tasks = p.tasks.filter((k) => k !== vi)
  return true
}

/** The start count of village `vi`: the home village (0) has its first dock (of two, Q821), the others none. */
export const startDocks = (vi: number): number => (vi === 0 ? 1 : 0)

/** The built-dock count `layoutVillage` gets for village `vi` (it clamps to the village's maximum). */
export function dockLevelOf(p: DockProgress, vi: number, all: number): number {
  if (p.perfect) return all
  return p.built[vi] ?? startDocks(vi)
}

/** Builds the next dock of village `vi` (at most `max`); returns whether one was built. Leaves the perfect flag as it is. */
export function buildDock(p: DockProgress, vi: number, max: number): boolean {
  const now = p.built[vi] ?? startDocks(vi)
  if (now >= max) return false
  for (let i = p.built.length; i < vi; i++) p.built[i] = startDocks(i)
  p.built[vi] = now + 1
  return true
}

export const dockProgressKey = (seed: number): string => `shifting-sands:docks:v1:seed${seed}`

export function encodeDockProgress(p: DockProgress): string {
  return JSON.stringify({ v: 1, built: p.built, perfect: p.perfect, tasks: p.tasks, timber: p.timber, visited: p.visited })
}

/** Anything unreadable or of another version gives the start state. */
export function decodeDockProgress(text: string | null): DockProgress {
  if (!text) return newDockProgress()
  try {
    const o = JSON.parse(text) as { v?: number; built?: unknown; perfect?: unknown; tasks?: unknown; timber?: unknown; visited?: unknown }
    if (o.v !== 1 || !Array.isArray(o.built)) return newDockProgress()
    const int = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0)
    const built = o.built.map(int)
    const tasks = Array.isArray(o.tasks) ? [...new Set(o.tasks.map(int))] : []
    const timber = Math.min(MAX_TIMBER, int(o.timber)) // (an older save's loadedAt is ignored: Q473 dropped "own timber never builds own dock")
    const visited = Array.isArray(o.visited) ? [...new Set(o.visited.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0))] : [] // (an older save has none: the next docking is a first visit again)
    return { built, perfect: o.perfect === true, tasks, timber, visited, ...(Array.isArray(o.visited) ? {} : { visitedMissing: true }) }
  } catch { return newDockProgress() }
}
