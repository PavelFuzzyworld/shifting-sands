// Q497, the pirates' side of a real-time fight, PURE helper functions on the pirate state (src/sim/pirates.ts steps the engaged pirate with them): where a fighting pirate aims its bow (`fightAim`: bring its beam to bear on the target
// at a fighting range, back away when too close, close in when too far), which stalkers start a fight (`fightTrigger`) and which pirate Square can aim at (`aimTarget`). The shots themselves are decided in src/sim/fight.ts (`sideChoice`).
import { forward } from './axes.ts'
import { wrapAngle, type Pose2 } from './fightGeometry.ts'
import { inSight, spots, type Pirate, type Pirates } from './pirates.ts'
import { isLineBand } from './pirateLine.ts'
import { TUNING } from './tuning.ts'

/** How far ahead (m) of the pirate the wanted heading is projected for the arc chooser. */
const LEAD = 30
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)

/**
 * Where a pirate in a fight steers (the point to aim at and the speed cap): beyond `ai.far` m of the target it closes in on the target's predicted point; nearer than `ai.near` m it aims straight away from it; in between it takes the heading that
 * puts the target on the nearer BEAM (a broadside is the best position: the end-on penalty, src/sim/fightRules.ts hitChance; it only prefers it, it never waits for it: the cannons fire when their cooldown is up) and aims `LEAD` m along it.
 * `cap` = its top speed now (sails and skills included).
 */
export function fightAim(p: Pose2, target: { x: number; z: number; vx?: number; vz?: number }, cap: number): { ax: number; az: number; cap: number } {
  const K = TUNING.battle.ai, dx = target.x - p.x, dz = target.z - p.z, d = Math.hypot(dx, dz) || 1
  if (d > K.far) return { ax: target.x + (target.vx ?? 0) * 1.2, az: target.z + (target.vz ?? 0) * 1.2, cap }
  if (d < K.near) return { ax: p.x - dx / d * LEAD, az: p.z - dz / d * LEAD, cap }
  // relBearing(heading h) = h - (heading that points at the target), so a beam heading is that +- PI/2
  const toward = headingOf(dx, dz), sb = wrapAngle(toward + Math.PI / 2), pt = wrapAngle(toward - Math.PI / 2)
  const [fx, fz] = forward(Math.abs(wrapAngle(sb - p.heading)) <= Math.abs(wrapAngle(pt - p.heading)) ? sb : pt)
  return { ax: p.x + fx * LEAD, az: p.z + fz * LEAD, cap }
}

/** The pirates that start a fight now: stalkers that see the player (`spots`: a pirate in a storm sees it before it is seen) (a LINE ship's hunt needs none: Q518) within `TUNING.pirates.fightTrigger` m that are not on hold, nearest first. */
export function fightTrigger(st: Pirates, player: { x: number; z: number }): Pirate[] {
  return st.ships
    .filter((p) => p.state === 'stalk' && p.hold <= 0 && (spots(p) || isLineBand(p.id)) && Math.hypot(p.x - player.x, p.z - player.z) <= TUNING.pirates.fightTrigger)
    .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))
}
/** The pirate Square aims at: the nearest in sight within `range` m (default `TUNING.battle.aimRange`) that is patrolling, stalking or already fighting (never one that fled or is a wreck, Q398). */
export function aimTarget(st: Pirates, player: { x: number; z: number }, range: number = TUNING.battle.aimRange): Pirate | undefined {
  let best: Pirate | undefined, bd = range
  for (const p of st.ships) {
    if (p.state !== 'patrol' && p.state !== 'stalk' && p.state !== 'engage') continue
    if (!inSight(p)) continue
    const d = Math.hypot(p.x - player.x, p.z - player.z)
    if (d <= bd) { best = p; bd = d }
  }
  return best
}
