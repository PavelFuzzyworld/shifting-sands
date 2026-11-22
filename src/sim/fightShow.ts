// Q585 (Pavel 2026-11-21): an action in the fight is SHOWN before the panel comes back. PURE (no engine, no DOM): the state machine and the camera of the show; src/main.ts runs it (`stepFightShow`).
//   act    - Cannons: the world runs while OUR balls fly (the ship holds course, the camera follows the volley to the miss or the impact and stays `tail` s); Brace / Patch / Hail / Yield: a short shot of our own ship on a FROZEN world (the rules are instant).
//   result - the result text in the letterbox (the shot report, or what Brace / Patch / Hail did); it continues by itself after `result` s or on a press after `debounce` s. Skipped when the action ended the fight (a Yield, a Hail that worked): the outcome panel says it.
// Then the caller reopens the panel with the used entry greyed, or opens the outcome panel when the fight is over. The numbers are TUNING.battle.show (placeholders).
import { shotText, actText, mergeReports, reportOfShot, type ShotReport } from './shotReport.ts'
import type { Fight, FightEvent, ShipId } from './fight.ts'
import { shipOf } from './fight.ts'
import type { Pose2 } from './fightGeometry.ts'
import { TUNING } from './tuning.ts'

export type ShowKind = 'cannons' | 'brace' | 'patch' | 'hail' | 'yield'
export interface FightShow {
  kind: ShowKind
  phase: 'act' | 'result'
  /** Seconds in this phase. */
  t: number
  /** Our balls still in the air, when the first left and the last lands (fight time), and the show's time when the last one landed. */
  balls: number
  firedAt: number
  landsAt: number
  landedT?: number
  /** The merged report of our volley. */
  report?: ShotReport
  /** The result text ('' = none: the show ends with the act). */
  text: string
  /** The action ended the fight: no result phase (the outcome panel's title says it). */
  ends: boolean
  /** Which side of the line between the ships the camera stands (kept from the panel's camera). */
  side: 1 | -1
  /** The letterbox, 0..1. */
  bars: number
}

const K = (): typeof TUNING.battle.show => TUNING.battle.show
const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }
const wrapPi = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** The show of the action `kind` just done by `actor` (`events` = what `act` returned; `f` is the fight after it). */
export function newShow(kind: ShowKind, events: readonly FightEvent[], f: Fight, actor: ShipId, side: 1 | -1): FightShow {
  const fired = events.flatMap((e) => (e.kind === 'fired' && e.shot.from === actor ? [e.shot] : []))
  const hull = shipOf(f, actor)?.stats.hull ?? 0
  const s: FightShow = {
    kind, phase: 'act', t: 0, balls: fired.length, firedAt: fired.length ? Math.min(...fired.map((x) => x.firedAt)) : f.t, landsAt: fired.length ? Math.max(...fired.map((x) => x.landsAt)) : f.t,
    text: '', ends: kind === 'yield' || events.some((e) => e.kind === 'end' || (e.kind === 'hail' && e.success)), side, bars: 0,
  }
  if (!fired.length) s.landedT = 0
  const patch = events.find((e) => e.kind === 'patch'), hail = events.find((e) => e.kind === 'hail')
  if (kind === 'brace') s.text = actText('braceYou')
  else if (kind === 'patch' && patch && patch.kind === 'patch') s.text = actText('patchYou', { a: hull - patch.healed, b: hull })
  else if (kind === 'hail' && hail && hail.kind === 'hail' && !hail.success) s.text = actText('hailRefused', { pct: hail.chance })
  return s
}

/** Counts our balls as they land (the events of a world step) and merges their reports. */
export function noteShowEvents(s: FightShow, events: readonly FightEvent[], actor: ShipId): void {
  if (s.kind !== 'cannons') return
  for (const e of events) {
    if (e.kind !== 'landed' || e.shot.from !== actor || e.shot.firedAt < s.firedAt - 1e-9) continue
    const r = reportOfShot(e.shot, 'you', e.before, e.after, e.moraleLost)
    s.report = s.report ? mergeReports(s.report, r) : r
    s.balls = Math.max(0, s.balls - 1)
    if (s.balls === 0 && s.landedT === undefined) s.landedT = s.t
  }
}

/** The world runs only while OUR balls fly. */
export const showRuns = (s: FightShow): boolean => s.kind === 'cannons' && s.phase === 'act'

/** One tick of `dt` s. `next` = a press this tick, `over` = the fight is over. Returns whether the show is done (the panel / the outcome comes). */
export function stepShow(s: FightShow, dt: number, next: boolean, over: boolean): { done: boolean } {
  s.t += dt
  const T = K()
  if (s.phase === 'act') {
    const cannons = s.kind === 'cannons'
    const actDone = cannons ? ((s.landedT !== undefined && s.t - s.landedT >= T.tail) || s.t >= T.max || (over && s.landedT === undefined)) : s.t >= T.act
    if (!actDone) return { done: false }
    if (cannons) s.text = s.report ? shotText(s.report) : ''
    if (s.ends || !s.text) return { done: true }
    s.phase = 'result'; s.t = 0
    return { done: false }
  }
  return { done: s.t >= T.result || (next && s.t >= T.debounce) }
}

/** Which side of the line from `me` to `foe` the camera looks from (+1 / -1), from its yaw. */
export function showSide(camYaw: number, me: Pose2, foe: Pose2): 1 | -1 {
  const look = Math.atan2(-(foe.x - me.x), -(foe.z - me.z)) // (the yaw that looks along me -> foe)
  return Math.sin(wrapPi(camYaw - look)) >= 0 ? 1 : -1
}

/** The camera of the show: the look-at point (`x`, `z`, `up` above the ground), yaw, pitch and pole length. `ft` = the fight's time now. Cannons: side-on, the point travels from us to them with the ball (smoothly) and rests on the impact; the others: our ship in a three-quarter view with the pirate far behind it, the yaw drifting a little. */
export function showPose(s: FightShow, me: Pose2, foe: Pose2, ft: number): { x: number; z: number; up: number; yaw: number; pitch: number; distance: number } {
  const T = K(), dx = foe.x - me.x, dz = foe.z - me.z, gap = Math.hypot(dx, dz), look = Math.atan2(-dx, -dz)
  if (s.kind === 'cannons') {
    const p = smooth((ft - s.firedAt) / Math.max(0.05, s.landsAt - s.firedAt))
    const far = Math.max(T.dist[0], Math.min(T.dist[1], 0.8 * gap)), near = Math.max(T.dist[0], Math.min(T.dist[1], 0.6 * gap))
    return { x: me.x + dx * p, z: me.z + dz * p, up: 3, yaw: look + s.side * (Math.PI / 2 - T.yawOff), pitch: T.pitch, distance: far + (near - far) * p }
  }
  const u = Math.min(1, s.t / Math.max(0.1, T.act))
  return { x: me.x, z: me.z, up: 3, yaw: look + s.side * T.ownYaw + s.side * T.drift * u, pitch: T.ownPitch, distance: T.ownDist }
}
