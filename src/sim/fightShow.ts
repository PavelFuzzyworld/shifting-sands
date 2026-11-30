// Q585 / Q586 (Pavel 2026-11-21 / 22): an action in the fight is SHOWN before the panel comes back, with ZERO world time passing (Q586: the world, the clock, every vessel and the pirate's balls in the air stay frozen the whole show). PURE (no engine, no DOM):
// the state machine and the camera of the show; src/main.ts runs it (`stepFightShow`). The rules are already DONE when the show starts (src/sim/fight.ts `landNow`: our volley lands at once, same dice), so the show only REPLAYS it on its own clock:
//   pre    - a still pause (`pre` s) with the letterbox coming in.
//   act    - Cannons: our volley in SLOW MOTION on the show's clock `vt` (fight-seconds since the first ball left): the fired / landed / fire events are released to the view as `vt` passes them ("cues"), the camera follows the balls to the miss or the
//            impact and stays `tail` s; the target keeps its old look (`before`) until its ball arrives. Brace / Patch / Hail / Yield: a short shot of our own ship (`act` s; its effect released on the first tick; Patch mends its look half-way).
//   result - the result text in the letterbox (the second pause; the shot report, or what Brace / Patch / Hail did); it continues by itself after `result` s or on a press after `debounce` s. Skipped when the action ended the fight (a Yield, a Hail that
//            worked, a pirate that struck at once): the outcome panel says it.
// A press once the show has run `debounce` s (in the pause or the act) skips to the end of the act (Pavel 2026-11-22: skippable; nothing runs meanwhile, so nothing is lost). Then the caller reopens the panel with the used entry greyed (cooldowns tick only with world
// time), or opens the outcome panel when the fight is over. The numbers are TUNING.battle.show (placeholders).
import { shotText, actText, mergeReports, reportOfShot, type ShotReport } from './shotReport.ts'
import type { Fight, FightEvent, ShipId, Shot } from './fight.ts'
import { shipOf } from './fight.ts'
import { isBaseShipId } from './namedIds.ts'
import type { ShipLook } from './damageLook.ts'
import type { Pose2 } from './fightGeometry.ts'
import { TUNING } from './tuning.ts'

export type ShowKind = 'cannons' | 'brace' | 'patch' | 'hail' | 'yield'
export type ShowPhase = 'pre' | 'act' | 'result'
/** An event the show releases to the view at `at` (show clock `vt`). */
export interface Cue { at: number; e: FightEvent }
export interface FightShow {
  kind: ShowKind
  phase: ShowPhase
  /** Real seconds in this phase, and in the whole show (`total`: the skip's debounce counts from the show's start, not the phase's). */
  t: number
  total: number
  /** The show's clock (cannons): fight-seconds since our volley's first ball left (`t0`); `rate` = vt per real second in the act (slow motion). */
  vt: number
  rate: number
  /** Our volley (the same Shot objects as the fired events), its first `firedAt` and its flight (the last `landsAt` - `t0`). */
  shots: Shot[]
  t0: number
  flight: number
  /** Our fired / landed / fire events in time order; `cued` of them are released. `lastCue` = the act's time when the last was released. */
  cues: Cue[]
  cued: number
  lastCue?: number
  /** The own-ship effect (Brace...) was released. */
  fx: boolean
  /** The looks held back: the target's until its ball lands, ours (Patch) until half-way. */
  before: Record<ShipId, ShipLook>
  actor: ShipId
  target?: ShipId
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

/** The events of `events` the show of `actor`'s volley releases itself (the caller must not pass them to the view again): its fired and landed balls and a fire they lit. */
export function cueEvents(events: readonly FightEvent[], actor: ShipId): { at: number; e: FightEvent }[] {
  const out: { at: number; e: FightEvent }[] = []
  let last: { at: number; to: ShipId } | undefined
  for (const e of events) {
    if (e.kind === 'fired' && e.shot.from === actor) { out.push({ at: e.shot.firedAt, e }); last = undefined }
    else if (e.kind === 'landed' && e.shot.from === actor) { out.push({ at: e.shot.landsAt, e }); last = { at: e.shot.landsAt, to: e.shot.to } }
    else if (e.kind === 'fire' && last && e.ship === last.to) out.push({ at: last.at, e })
    else last = undefined
  }
  return out
}

/** The show of the action `kind` just done by `actor`: `events` = everything the action did (act + landNow + strikeNow), `f` = the fight after it, `before` = the looks from before it (src/sim/damageLook.ts lookOf). */
export function newShow(kind: ShowKind, events: readonly FightEvent[], f: Fight, actor: ShipId, side: 1 | -1, before: Record<ShipId, ShipLook> = {}): FightShow {
  const T = K()
  const shots = events.flatMap((e) => (e.kind === 'fired' && e.shot.from === actor ? [e.shot] : []))
  const t0 = shots.length ? Math.min(...shots.map((x) => x.firedAt)) : f.t, flight = shots.length ? Math.max(...shots.map((x) => x.landsAt)) - t0 : 0
  const cues = cueEvents(events, actor).map((c) => ({ at: c.at - t0, e: c.e })).sort((a, b) => a.at - b.at)
  let report: ShotReport | undefined
  for (const e of events) if (e.kind === 'landed' && e.shot.from === actor) { const r = reportOfShot(e.shot, 'you', e.before, e.after, e.moraleLost, isBaseShipId(e.shot.to)); report = report ? mergeReports(report, r) : r }
  const hull = shipOf(f, actor)?.stats.hull ?? 0
  const patch = events.find((e) => e.kind === 'patch'), hail = events.find((e) => e.kind === 'hail')
  let text = ''
  if (kind === 'cannons') text = report ? shotText(report) : ''
  else if (kind === 'brace') text = actText('braceYou')
  else if (kind === 'patch' && patch && patch.kind === 'patch') text = actText('patchYou', { a: hull - patch.healed, b: hull })
  else if (kind === 'hail' && hail && hail.kind === 'hail' && !hail.success) text = actText('hailRefused', { pct: hail.chance })
  return {
    kind, phase: 'pre', t: 0, total: 0, vt: 0, rate: Math.max(T.slow, flight / Math.max(0.1, T.actMax)), shots, t0, flight, cues, cued: 0, fx: false, before, actor, target: shots[0]?.to, report, text,
    ends: kind === 'yield' || events.some((e) => e.kind === 'end' || (e.kind === 'hail' && e.success)), side, bars: 0,
  }
}

/** Releases the cues up to the show clock (all of them with `all`). */
function release(s: FightShow, all: boolean, out: FightEvent[]): void {
  while (s.cued < s.cues.length && (all || s.cues[s.cued]!.at <= s.vt + 1e-9)) { out.push(s.cues[s.cued]!.e); s.cued++; s.lastCue = s.t }
}
function endAct(s: FightShow): boolean {
  if (s.ends || !s.text) return true
  s.phase = 'result'; s.t = 0
  return false
}

/** One tick of `dt` real seconds. `next` = a press this tick. Returns whether the show is done (the panel / the outcome comes), the events to hand the view now, and whether the own-ship effect starts now. */
export function stepShow(s: FightShow, dt: number, next: boolean): { done: boolean; cues: FightEvent[]; fx: boolean } {
  const T = K(), out: FightEvent[] = [], fx0 = s.fx
  s.t += dt; s.total += dt
  const skip = next && s.total >= T.debounce && s.phase !== 'result'
  if (skip) { // (the rest of the act at once: every ball arrives, the effect starts)
    s.vt = Math.max(s.vt, s.flight); release(s, true, out); s.fx = true
    return { done: endAct(s), cues: out, fx: s.fx && !fx0 && s.kind !== 'cannons' }
  }
  if (s.phase === 'pre') {
    if (s.t >= T.pre) { s.phase = 'act'; s.t = 0 }
    return { done: false, cues: out, fx: false }
  }
  if (s.phase === 'act') {
    let actDone: boolean
    if (s.kind === 'cannons') {
      s.vt = Math.min(s.flight, s.vt + dt * s.rate)
      release(s, false, out)
      actDone = s.cued >= s.cues.length && s.t - (s.lastCue ?? 0) >= T.tail && s.vt >= s.flight
    } else {
      s.fx = true
      actDone = s.t >= T.act
    }
    const fx = s.fx && !fx0
    return { done: actDone ? endAct(s) : false, cues: out, fx }
  }
  return { done: s.t >= T.result || (next && s.t >= T.debounce), cues: out, fx: false }
}

/** The looks the view should draw instead of the fight's own now (the target's old look until its last ball lands; ours under a Patch until half-way). */
export function shownLooks(s: FightShow): Record<ShipId, ShipLook> {
  const out: Record<ShipId, ShipLook> = {}
  if (s.target && s.before[s.target]) {
    const pending = s.cues.slice(s.cued).some((c) => c.e.kind === 'landed' && c.e.shot.to === s.target)
    if (pending) out[s.target] = s.before[s.target]!
  }
  if (s.kind === 'patch' && s.before[s.actor] && (s.phase === 'pre' || (s.phase === 'act' && s.t < K().act / 2))) out[s.actor] = s.before[s.actor]!
  return out
}

/** How fast the view's own effects (smoke, sparks, flames, sails breathing) age now, per real second: the volley's slow motion during the cannons' act, else TUNING.battle.show.rate. */
export const viewRate = (s: FightShow): number => (s.kind === 'cannons' && s.phase === 'act' ? s.rate : K().rate[s.phase])

/** Which side of the line from `me` to `foe` the camera looks from (+1 / -1), from its yaw. */
export function showSide(camYaw: number, me: Pose2, foe: Pose2): 1 | -1 {
  const look = Math.atan2(-(foe.x - me.x), -(foe.z - me.z)) // (the yaw that looks along me -> foe)
  return Math.sin(wrapPi(camYaw - look)) >= 0 ? 1 : -1
}

/** Q598: how far (rad, 0..PI) round from the line me -> foe the cannons' camera looks, on its `side`: the nearest angle to `yawOff` off straight across that stays at least `lineMin` off the line and looks at least `keel` off both ships' keels (so side by side it looks over our quarter, not along both hulls). When no angle in the range is `keel` off BOTH keels (keels crossed at about 80 deg leave no such angle), it falls back to the angle with the best smaller-of-the-two keel angle, traded against nearness to the old angle at 10 : 1 (score = 10 x min(sin keel angles, sin keel) - |angle - old|). */
export function cannonAngle(side: 1 | -1, me: Pose2, foe: Pose2): number {
  const T = K(), look = Math.atan2(-(foe.x - me.x), -(foe.z - me.z)), want = Math.PI / 2 - T.yawOff, cap = Math.sin(T.keel)
  const kMe = wrapPi(me.heading - look), kFoe = wrapPi(foe.heading - look)
  let best = want, score = -Infinity
  for (let th = T.lineMin; th <= Math.PI - T.lineMin + 1e-9; th += 0.01) {
    const a = side * th, keelSin = Math.min(Math.abs(Math.sin(a - kMe)), Math.abs(Math.sin(a - kFoe)), cap)
    const sc = 10 * keelSin - Math.abs(th - want)
    if (sc > score + 1e-9) { score = sc; best = th }
  }
  return best
}

/** Q598: the half width of the picture per metre of depth for a canvas of `aspect` (width / height) at the fight's VERTICAL field of view (TUNING.battle.cam.fov), times the `frame` safety share. */
export const frameOf = (aspect: number): number => Math.tan((TUNING.battle.cam.fov * Math.PI) / 360) * Math.max(0.3, aspect) * K().frame

/** Q598: the cannons' framing: the pole length that keeps both ships (`margin` m round each) inside the picture at yaw `yaw` while the look-at point travels the track; when even `dist[1]` is not enough (a long gap, a narrow window) the track is narrowed toward the middle of the gap (0.5, fixed) until it fits. Returns the pole and the track used. */
export function cannonFrame(yaw: number, pitch: number, me: Pose2, foe: Pose2, aspect: number): { distance: number; track: [number, number] } {
  const T = K(), dx = foe.x - me.x, dz = foe.z - me.z, vx = -Math.sin(yaw), vz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), cp = Math.cos(pitch), fr = frameOf(aspect)
  const need = (track: readonly number[]): number => {
    let d = T.dist[0]
    for (const k of track) for (const [px, pz] of [[me.x, me.z], [foe.x, foe.z]] as const) {
      const ox = px - (me.x + dx * k), oz = pz - (me.z + dz * k), along = ox * vx + oz * vz, lat = Math.abs(ox * rx + oz * rz)
      d = Math.max(d, ((lat + T.margin) / fr - along) / cp) // (depth = d cos(pitch) + along >= (lat + margin) / frame)
    }
    return d
  }
  for (let w = 1; w >= 0; w -= 0.125) { // (w = the share of the full track kept)
    const track: [number, number] = [0.5 + (T.track[0] - 0.5) * w, 0.5 + (T.track[1] - 0.5) * w], d = need(track)
    if (d <= T.dist[1] || w <= 0) return { distance: Math.min(T.dist[1], d), track }
  }
  return { distance: T.dist[1], track: [0.5, 0.5] }
}

/** The camera of the show: the look-at point (`x`, `z`, `up` above the ground), yaw, pitch and pole length. Cannons: from beside the gap (Q598: off both keels where the scan finds such an angle, see `cannonAngle`), far enough back for the canvas `aspect` that both ships stay in the picture (`cannonFrame`; up to `dist[1]` m, with the track narrowed toward the middle of the gap for long gaps / narrow windows; beyond even that, e.g. a portrait window at the longest range, the ships' outer ends may be cut), the point travelling across the gap with the ball (smoothly, on the show's clock: from the track's start in the pause to its end in the result); the others: our ship in a three-quarter view with the pirate far behind it, the yaw drifting a little over the act. */
export function showPose(s: FightShow, me: Pose2, foe: Pose2, aspect = 16 / 9): { x: number; z: number; up: number; yaw: number; pitch: number; distance: number } {
  const T = K(), dx = foe.x - me.x, dz = foe.z - me.z, look = Math.atan2(-dx, -dz)
  if (s.kind === 'cannons') {
    const yaw = look + s.side * cannonAngle(s.side, me, foe), fit = cannonFrame(yaw, T.pitch, me, foe, aspect)
    const p = smooth(s.flight > 0 ? s.vt / s.flight : s.phase === 'pre' ? 0 : 1), k = fit.track[0] + (fit.track[1] - fit.track[0]) * p
    return { x: me.x + dx * k, z: me.z + dz * k, up: 3, yaw, pitch: T.pitch, distance: fit.distance }
  }
  const u = s.phase === 'pre' ? 0 : s.phase === 'result' ? 1 : Math.min(1, s.t / Math.max(0.1, T.act))
  return { x: me.x, z: me.z, up: 3, yaw: look + s.side * T.ownYaw + s.side * T.drift * u, pitch: T.ownPitch, distance: T.ownDist }
}
