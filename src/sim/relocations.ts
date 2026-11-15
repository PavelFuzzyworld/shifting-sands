// Legitimate relocations: places in the sim that move something on purpose (a ship skipping a jam out of sight, a train re-spawned at a clear spot, animals settled after an absence). They
// `noteRelocation(obj)`; the jump watch's caller asks `consumeRelocation(obj)` each frame and tells the watch (src/sim/jumpWatch.ts `respawn`). Keyed by object, so no ids are needed. Pure bookkeeping.
const pending = new WeakSet<object>()
export const noteRelocation = (obj: object): void => { pending.add(obj) }
/** True once after `noteRelocation(obj)`. */
export const consumeRelocation = (obj: object): boolean => pending.delete(obj)
