// Dock progression (Q338, Pavel 2026-11-16): how many docks each village has built. Pure: no engine, no DOM; the game (src/main.ts) keeps it in localStorage per seed.
//
// The first task (Q343, Pavel 2026-11-16): at a village with no dock the player SHOUTS from the ship (src/sim/shout.ts) and takes on the job of bringing TIMBER; timber is loaded at a village whose dock works (its village menu),
// and delivered by shouting again: that builds the village's first dock. `tasks` are the villages waiting for timber, `timber` the loads aboard.
// The story starts with the world wrecked: every village at 0 docks, except the home hamlet, which has its one dock (Pavel: at 0 docks the player cannot stop at all, so the start needs one place to stop).
// Tasks will raise a village's count 1, 2, ... up to its size's maximum (DOCKS_BY_SIZE); until they exist a dev route in debug mode builds the next dock of the nearest village.
// `perfect` is the full world (every dock of every village built): the intro fly-over, the post-game (Q339, Q340) and a debug view. Tests and test scenes always use the perfect world.

export interface DockProgress {
  /** Built docks per village index (missing = the start value: 1 for the home village, 0 for the others). */
  built: number[]
  /** Show the perfect world instead (every dock built); the counts are kept. */
  perfect: boolean
  /** Villages (indices) that asked for timber to rebuild their dock and wait for it (Q343), in the order asked. */
  tasks: number[]
  /** Loads of timber aboard the player's ship. */
  timber: number
  /** Where each load was taken (village index), in load order; a load without an entry (an old save, a test hook) counts as taken anywhere (-1). "Bring it from another dock": a village's own timber never builds its own dock. */
  loadedAt: number[]
}

export const newDockProgress = (): DockProgress => ({ built: [], perfect: false, tasks: [], timber: 0, loadedAt: [] })
/** Most loads of timber the ship carries (Q343; placeholder until the hold of Q319-Q322). */
export const TIMBER_CAP = 2

/** The village takes on the timber job (shouting, Q343): it waits for one load. False when it already asked. */
export function acceptTimberTask(p: DockProgress, vi: number): boolean {
  if (p.tasks.includes(vi)) return false
  p.tasks.push(vi)
  return true
}
/** Loads one timber at a working dock: only while some village waits for timber and the hold has room. */
export function loadTimber(p: DockProgress, at = -1, cap = TIMBER_CAP): boolean { // (Q403: `cap` = the vessel's own room)
  if (!p.tasks.length || p.timber >= cap) return false
  while (p.loadedAt.length < p.timber) p.loadedAt.push(-1)
  p.loadedAt.length = p.timber
  p.loadedAt.push(at)
  p.timber++
  return true
}
/** How many of the loads aboard were NOT taken at village `vi`: only those can build a dock there. */
export const timberUsableAt = (p: DockProgress, vi: number): number => p.timber - p.loadedAt.slice(0, p.timber).filter((a) => a === vi).length
/** Q405: sells one load at village `vi` (a load that was NOT taken there): it leaves the hold. False when nothing aboard can be sold here. */
export function sellTimber(p: DockProgress, vi: number): boolean {
  if (p.timber <= 0 || timberUsableAt(p, vi) <= 0) return false
  const k = p.loadedAt.slice(0, p.timber).findIndex((a) => a !== vi)
  if (k >= 0) p.loadedAt.splice(k, 1) // (a load with no recorded village, e.g. from a save before loadedAt existed, is sellable anywhere: the list is just shorter)
  p.timber--
  return true
}
/** Delivers one timber to village `vi` (it asked for it, and there is timber aboard): its next dock is built (at most `max`) and the task is done. */
export function deliverTimber(p: DockProgress, vi: number, max: number): boolean {
  if (!p.tasks.includes(vi) || timberUsableAt(p, vi) <= 0) return false // (a load taken at this very village does not count)
  if (!buildDock(p, vi, max)) return false
  const k = p.loadedAt.slice(0, p.timber).findIndex((a) => a !== vi)
  if (k >= 0) p.loadedAt.splice(k, 1)
  p.timber--
  p.tasks = p.tasks.filter((k) => k !== vi)
  return true
}

/** The start count of village `vi`: the home village (0) has its dock, the others none. */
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
  return JSON.stringify({ v: 1, built: p.built, perfect: p.perfect, tasks: p.tasks, timber: p.timber, loadedAt: p.loadedAt })
}

/** Anything unreadable or of another version gives the start state. */
export function decodeDockProgress(text: string | null): DockProgress {
  if (!text) return newDockProgress()
  try {
    const o = JSON.parse(text) as { v?: number; built?: unknown; perfect?: unknown; tasks?: unknown; timber?: unknown; loadedAt?: unknown }
    if (o.v !== 1 || !Array.isArray(o.built)) return newDockProgress()
    const int = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0)
    const built = o.built.map(int)
    const tasks = Array.isArray(o.tasks) ? [...new Set(o.tasks.map(int))] : []
    const timber = Math.min(TIMBER_CAP, int(o.timber)), at = Array.isArray(o.loadedAt) ? o.loadedAt.slice(0, timber).map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.floor(n) : -1)) : [] // (an old save has no loadedAt: its loads count as taken anywhere)
    return { built, perfect: o.perfect === true, tasks, timber, loadedAt: at }
  } catch { return newDockProgress() }
}
