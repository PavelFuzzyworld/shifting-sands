// A test helper (Q239): a bot that sails a race course with the REAL ship physics (stepShip with the world's and the props' colliders) at full throttle, steering at the next mark's centre; it is the yardstick the medal times are calibrated against (test/racePar.test.ts).
import { layered } from '../src/sim/collision.ts'
import { courseOf } from '../src/sim/raceCourses.ts'
import type { RaceCourse } from '../src/sim/raceCourses.ts'
import { armRace, stepRace } from '../src/sim/race.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { newShip, stepShip, type ShipState } from '../src/sim/shipPhysics.ts'
import { VESSELS, vesselClass, type Vessel } from '../src/sim/vessel.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { getWorld } from '../src/sim/world.ts'

export { VESSELS, courseOf }

/** A ship of the vessel at (x, z) heading `h`, at the vessel's top speed already (a flying start). */
export function vesselShip(vessel: Vessel, x: number, z: number, h: number, speed = 0): ShipState {
  const s = newShip(x, z, h)
  if (vessel === 'dinghy') s.dinghy = true
  else if (vessel === 'sailboat') s.sailboat = true
  else if (vessel === 'shipSmall' || vessel === 'shipLarge') s.tier = vessel
  s.vx = -Math.sin(h) * speed; s.vz = -Math.cos(h) * speed
  return s
}

export interface BotRun { finished: boolean; time: number; why?: string; marks: number; hits: number; ticks: number }

const wrap = (a: number): number => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a }

/** Sails `course` (of world `seed`) in `vessel`: starts `lead` m (30) before the start gate, on its line, at the vessel's top speed (a flying start), full throttle, steering at the next mark (a mark's centre; the start gate's too). `skill` = the Pilot multiplier of speed, acceleration and turning (1 = Pilot 1). Stops at the finish, a loss or `maxSeconds`. */
export function sailCourse(seed: number, course: RaceCourse, vessel: Vessel, o: { lead?: number; skill?: number; maxSeconds?: number; aim?: (next: number) => [number, number]; offset?: number } = {}): BotRun {
  const dt = 1 / 60, w = getWorld(seed), ps = newPropStream(seed, placeVillages(seed)), hash = layered(w.hash, ps.hash)
  const m0 = course.marks[0]!, lead = o.lead ?? 30
  const dx = Math.sin(m0.heading), dz = Math.cos(m0.heading) // the way the start gate is crossed
  const s = vesselShip(vessel, m0.x - dx * lead, m0.z - dz * lead, Math.atan2(-dx, -dz), vesselClass(vessel).speed * (o.skill ?? 1)) // (a flying start: a player comes at the gate at speed too)
  if (o.skill) { s.speedMul = o.skill; s.turnMul = o.skill }
  const race = armRace(course.vi, vessel), wind = { dx: 0, dz: 0, speed: 0 }
  let hits = 0, why: string | undefined
  const max = Math.round((o.maxSeconds ?? 400) / dt)
  let i = 0
  for (; i < max && race.phase !== 'over'; i++) {
    if (i % 30 === 0) updatePropStream(ps, s.x, s.z, Infinity)
    const target = race.phase === 'armed' ? [m0.x + dx * 40, m0.z + dz * 40] : (o.aim ? o.aim(race.next) : [course.marks[race.next]!.x, course.marks[race.next]!.z])
    const want = Math.atan2(-(target[0]! - s.x), -(target[1]! - s.z)), steer = Math.max(-1, Math.min(1, wrap(s.heading - want) * 3))
    const px = s.x, pz = s.z
    stepShip(s, { steer, gearDelta: 0, brake: 0, throttle: 1 }, wind, seed, dt, hash)
    if (s.impact > 0) hits++
    for (const e of stepRace(race, course, { x: px, z: pz }, s, dt)) if (e.k === 'lost') why = e.why === 'missed' ? `missed ${e.mark}` : 'far'
  }
  return { finished: race.phase === 'over' && !why, time: race.t, ...(why ? { why } : {}), marks: race.splits.length, hits, ticks: i }
}
