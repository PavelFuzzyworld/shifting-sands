// Roof cut-away (Q291): the houses are closed boxes with a roof, so the people asleep inside are only visible when the roof is taken off. A house's roof is cut (hidden) while somebody sleeps in it and the
// camera is close: from within `near` metres, and it stays cut until the camera is beyond `far` (hysteresis, so a camera hovering at the edge does not flicker). Pure: no engine, no DOM; main.ts hides and shows the
// roof placements (`PropSets.hide` / `show`) to match.

/** The houses whose roof should be cut now. `prev`: the set cut last time; `houses`: each house's centre (x, z); `sleepers[i]`: how many people lie in house i; `cam`: the camera's ground position. */
export function roofsCut(prev: ReadonlySet<number>, houses: readonly { x: number; z: number }[], sleepers: readonly number[], cam: { x: number; z: number }, near: number, far: number): Set<number> {
  const out = new Set<number>()
  houses.forEach((h, i) => {
    if (!(sleepers[i]! > 0)) return
    const d = Math.hypot(h.x - cam.x, h.z - cam.z)
    if (d < near || (prev.has(i) && d < far)) out.add(i)
  })
  return out
}

/** How many people are in or going into each house (`house` set on a pose: a person who walks in from the door counts from her first step inside, not only once she lies down, so the roof is cut while she is visible walking in). */
export function sleepersPerHouse(count: number, poses: readonly { house?: number }[]): number[] {
  const n = new Array<number>(count).fill(0)
  for (const q of poses) if (q.house !== undefined && q.house >= 0 && q.house < count) n[q.house]!++
  return n
}
