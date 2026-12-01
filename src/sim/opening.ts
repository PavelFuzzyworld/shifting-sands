// Q773 (the opening of a new game; Pavel 2026-11-30: "the opening scene will be the home village, it's whole and there are skiffs and trade ships, we show that with a few establishing shots. then the storms come in and trash things. then the mayor asks
// the player to go out there and investigate. so we're not going to do a whole flythrough, that'll be reserved for the end, and we drop the amnesia stuff, we are just on a mission to investigate what happened and help heal the world."): the phases of the
// opening and its camera. Pure: no engine, no DOM; src/main.ts runs it (the world switch, the storm, the camera, the dust cover, the Mayor's talk).
//   establishing  a few shots of the home village WHOLE (the Utopia world: every dock built, the busy traffic), the first fading in from black
//   storm         the Fury rolls in from the pirate base's direction (the south-west); the light darkens; the dust cover rises over the end
//   trash         behind the cover the world is switched to the real start (the battered village with its one dock); held until it is ready
//   after         the dust clears on the battered village, in the framing of the first shot (what changed is plain)
//   mayor         the Mayor's talk opens (src/sim/talks.ts introTalk): the opening is over
// Skip goes to the next phase (not in the first `TUNING.opening.skipGuard` s, and never while the world is being switched).
import { blendShowPose, type ShowPose } from './arrivalTour.ts'
import { sightFree, type Pt } from './clearView.ts'
import { TUNING } from './tuning.ts'

export type OpeningPhase = 'establishing' | 'storm' | 'trash' | 'after' | 'mayor'
export const OPENING_PHASES: readonly OpeningPhase[] = ['establishing', 'storm', 'trash', 'after', 'mayor']
export interface Opening {
  phase: OpeningPhase
  /** Seconds in the phase so far, and since the opening began. */
  t: number
  total: number
  /** The dust cover's opacity 0..1 (it moves toward `coverTarget` at TUNING.opening.coverRise / coverFall per second). */
  cover: number
  /** The world has been switched to the real start (the main code sets it once the new world is up). */
  switched: boolean
}

/** How long a phase lasts (s); the Mayor's talk never ends by time. `trash` lasts at least this long, then until the world is switched. */
export function phaseLength(p: OpeningPhase): number {
  const K = TUNING.opening
  return p === 'establishing' ? K.shots * K.shotLength : p === 'storm' ? K.storm : p === 'trash' ? K.trashMin : p === 'after' ? K.after : Infinity
}
/** The seconds before the Mayor's talk when nothing is skipped and the switch is ready at once. */
export const openingLength = (): number => OPENING_PHASES.reduce((s, p) => s + (p === 'mayor' ? 0 : phaseLength(p)), 0)
export const nextPhase = (p: OpeningPhase): OpeningPhase => OPENING_PHASES[Math.min(OPENING_PHASES.length - 1, OPENING_PHASES.indexOf(p) + 1)]!
/** 0..1 through the phase. */
export const phaseU = (o: Pick<Opening, 'phase' | 't'>): number => (o.phase === 'mayor' ? 1 : Math.max(0, Math.min(1, o.t / phaseLength(o.phase))))

/** A new opening at `phase` (the dev seek starts later: the time before it counts as played; the world's switch is the caller's). */
export const newOpening = (phase: OpeningPhase = 'establishing'): Opening => ({
  phase, t: 0, cover: coverTargetOf(phase, 0), switched: OPENING_PHASES.indexOf(phase) > OPENING_PHASES.indexOf('trash'),
  total: OPENING_PHASES.slice(0, OPENING_PHASES.indexOf(phase)).reduce((s, p) => s + phaseLength(p), 0),
})

/** Where the dust cover is heading: up over the end of the storm, full while the world is switched, down in `after`. */
function coverTargetOf(phase: OpeningPhase, u: number): number {
  return phase === 'storm' ? (u >= TUNING.opening.coverFrom ? 1 : 0) : phase === 'trash' ? 1 : 0
}
export const coverTarget = (o: Pick<Opening, 'phase' | 't'>): number => coverTargetOf(o.phase, phaseU(o))

/** Is the world to be switched now: the cover is full and the real start has not been built yet? */
export const switchDue = (o: Opening): boolean => o.phase === 'trash' && !o.switched && o.cover >= 0.99

/**
 * Advances the opening by `dt` s; with `skip` it goes to the next phase at once (not in the first `skipGuard` s of the whole opening: a press left over from the menu must not skip the first shot; not in `trash` until the world is switched).
 * Returns the phase just ENTERED (at most one a step), or undefined.
 */
export function stepOpening(o: Opening, dt: number, skip: boolean): OpeningPhase | undefined {
  if (o.phase === 'mayor') return undefined
  const K = TUNING.opening
  o.t += dt; o.total += dt
  const to = coverTarget(o), rate = (o.phase === 'after' ? K.coverFall : K.coverRise) * dt
  o.cover = o.cover < to ? Math.min(to, o.cover + rate) : Math.max(to, o.cover - rate)
  const held = o.phase === 'trash' && !o.switched
  if (!held && ((skip && o.total >= K.skipGuard) || o.t >= phaseLength(o.phase))) {
    o.phase = nextPhase(o.phase); o.t = 0
    return o.phase
  }
  return undefined
}

/** The black over the first shot (0..1): it fades in over `fadeIn` s. */
export function blackAt(o: Pick<Opening, 'phase' | 'total'>): number {
  const K = TUNING.opening
  if (o.phase !== 'establishing' || K.fadeIn <= 0) return 0
  const k = Math.max(0, Math.min(1, o.total / K.fadeIn))
  return 1 - k * k * (3 - 2 * k)
}

/** Is the opening a cinematic (the bars are in, the controls are Skip and Pause only) now? All of it, until the Mayor speaks. */
export const openingOn = (o: Opening | undefined): boolean => !!o && o.phase !== 'mayor'

// ---- the shots ----

/** The home village as the shots need it (world metres): its middle, the unit vector out through the gate toward the harbor, a radius round the walls, the built docks' places, the gate and the gate berth. */
export interface OpeningSite {
  cx: number; cz: number
  harbor: readonly [number, number]
  radius: number
  docks: readonly { x: number; z: number }[]
  gate: { x: number; z: number }
  berth: { x: number; z: number }
}
export type ShotKind = 'wide' | 'docks' | 'trader' | 'plaza'
export const SHOT_KINDS: readonly ShotKind[] = ['wide', 'docks', 'trader', 'plaza']
/** A shot: the camera drifts from `from` to `to` over the shot (the trader shot follows a ship instead, `followPose`, when one is near: `from` / `to` are its fallback). */
export interface OpeningShot { kind: ShotKind; from: ShowPose; to: ShowPose; /** The point the camera looks at (for the clear-view check). */ at: Pt }

/** A pose looking at `at` from the world direction `phi` (rad, atan2(dz, dx) out of `at`), `dist` m away at `pitch` (the camera sits at (sin yaw, cos yaw) from what it looks at, so yaw = pi/2 - phi). */
export const poseFrom = (at: Pt, phi: number, dist: number, pitch: number): ShowPose => ({ x: at.x, y: at.y, z: at.z, yaw: Math.PI / 2 - phi, pitch, distance: dist })
/** The camera's eye for a pose (the engine's pole). */
export const eyeOf = (p: ShowPose): Pt => ({ x: p.x + Math.sin(p.yaw) * Math.cos(p.pitch) * p.distance, y: p.y + Math.sin(p.pitch) * p.distance, z: p.z + Math.cos(p.yaw) * Math.cos(p.pitch) * p.distance })
const azimuth = (v: readonly [number, number]): number => Math.atan2(v[1], v[0])

/** The direction from the village toward the pirate base's weather station (a unit vector); the south-west when the seed has no base (north is -z, east +x). */
export function stormDirection(site: Pick<OpeningSite, 'cx' | 'cz'>, base?: { x: number; z: number }): [number, number] {
  const dx = base ? base.x - site.cx : -1, dz = base ? base.z - site.cz : 1, n = Math.hypot(dx, dz)
  return n > 1e-6 ? [dx / n, dz / n] : [-Math.SQRT1_2, Math.SQRT1_2]
}

/** How clear the eye's line to the target is (0..1): `free` = the caller's ray cast (ground and big solids), 1 when none is given. */
export type FreeFn = (eye: Pt, target: Pt) => number

/**
 * The establishing shots of the village (the kinds in `SHOT_KINDS`, `TUNING.opening.shots` of them are played): each is tried from a few angles round its preferred one and the first whose start AND end are clear (the ray from the eye to what it looks at stays over the ground: no dune or cliff in the way) wins;
 * when none is fully clear the best is kept (`clear` is not reported: a dev check reads `shotClear`). `groundAt` = the sand's height (the target sits a little over it).
 */
export function planShots(site: OpeningSite, groundAt: (x: number, z: number) => number, free: FreeFn = () => 1): OpeningShot[] {
  const R = Math.max(20, site.radius), ph = azimuth(site.harbor)
  const up = (x: number, z: number, m: number): Pt => ({ x, y: groundAt(x, z) + m, z })
  const dock = site.docks.length ? { x: site.docks.reduce((s, d) => s + d.x, 0) / site.docks.length, z: site.docks.reduce((s, d) => s + d.z, 0) / site.docks.length } : site.berth
  const plazaAt = { x: site.cx + (site.gate.x - site.cx) * 0.35, z: site.cz + (site.gate.z - site.cz) * 0.35 }
  const lane = { x: site.berth.x + site.harbor[0] * 40, z: site.berth.z + site.harbor[1] * 40 }
  const defs: { kind: ShotKind; at: Pt; phi0: number; phi1: number; d0: number; d1: number; p0: number; p1: number }[] = [
    { kind: 'wide', at: up(site.cx, site.cz, 5), phi0: ph + 0.85, phi1: ph + 1.25, d0: R * 2.1, d1: R * 1.8, p0: 0.34, p1: 0.3 },
    { kind: 'docks', at: up(dock.x, dock.z, 2), phi0: ph + 0.6, phi1: ph + 0.2, d0: 58, d1: 44, p0: 0.24, p1: 0.27 },
    { kind: 'trader', at: up(lane.x, lane.z, 3), phi0: ph + 2.3, phi1: ph + 2.7, d0: 78, d1: 66, p0: 0.2, p1: 0.22 },
    { kind: 'plaza', at: up(plazaAt.x, plazaAt.z, 3), phi0: ph + Math.PI - 0.3, phi1: ph + Math.PI + 0.3, d0: 46, d1: 36, p0: 0.5, p1: 0.42 },
  ]
  const clearOf = (p: ShowPose, at: Pt): number => { const e = eyeOf(p); e.y = Math.max(e.y, groundAt(e.x, e.z) + 1.5); return free(e, at) }
  return defs.map((d) => {
    let best: OpeningShot | undefined, bestScore = -1
    for (const off of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5, Math.PI]) {
      const shot: OpeningShot = { kind: d.kind, at: d.at, from: poseFrom(d.at, d.phi0 + off, d.d0, d.p0), to: poseFrom(d.at, d.phi1 + off, d.d1, d.p1) }
      const score = Math.min(clearOf(shot.from, d.at), clearOf(shot.to, d.at), clearOf(blendShowPose(shot.from, shot.to, 0.5), d.at))
      if (score > bestScore + 1e-9) { best = shot; bestScore = score }
      if (score >= 0.98) break
    }
    return best!
  })
}

/** How clear a shot is (0..1: the worst of its start, middle and end). */
export function shotClear(shot: OpeningShot, groundAt: (x: number, z: number) => number, free: FreeFn): number {
  const f = (p: ShowPose): number => { const e = eyeOf(p); e.y = Math.max(e.y, groundAt(e.x, e.z) + 1.5); return free(e, shot.at) }
  return Math.min(f(shot.from), f(shot.to), f(blendShowPose(shot.from, shot.to, 0.5)))
}

/** The free-line check made from the ground alone (the ray stays `margin` m over the sand; the last `stopShort` m before the target are not tested): what the game passes to `planShots`. */
export const groundFree = (groundAt: (x: number, z: number) => number, margin = 1, stopShort = 3): FreeFn => (eye, target) => sightFree({ groundAt }, eye, target, { margin, stopShort, step: 2 })

/** Which shot (index) and how far through it (0..1) `t` s into the establishing phase. */
export function shotAt(t: number): { i: number; u: number } {
  const K = TUNING.opening, n = Math.max(1, Math.min(SHOT_KINDS.length, K.shots)), i = Math.max(0, Math.min(n - 1, Math.floor(t / K.shotLength)))
  return { i, u: Math.max(0, Math.min(1, (t - i * K.shotLength) / K.shotLength)) }
}
/** The pose `u` (0..1) of the way through a shot: an even drift (the cut before it is the only jump). */
export const shotPose = (s: OpeningShot, u: number): ShowPose => blendShowPose(s.from, s.to, Math.max(0, Math.min(1, u)))

/** A ship the trader shot may follow: where it is and the way it points (the sim heading, `forward`). */
export interface FollowTarget { x: number; y: number; z: number; heading: number }
/** The camera following a trade ship, from its front quarter, `u` through the shot: it swings from ahead of the bow toward the beam and pulls out a little. */
export function followPose(t: FollowTarget, u: number): ShowPose {
  const K = TUNING.opening, k = Math.max(0, Math.min(1, u)), fx = -Math.sin(t.heading), fz = -Math.cos(t.heading)
  const a = 0.7 + 0.9 * k, c = Math.cos(a), s = Math.sin(a), dx = fx * c - fz * s, dz = fx * s + fz * c // (the forward vector turned by a)
  return { x: t.x, y: t.y, z: t.z, yaw: Math.atan2(dx, dz), pitch: K.followPitch, distance: K.followDist * (1 - 0.15 * k) }
}
/** The nearest of `ships` within `reach` m of (x, z) that is moving at least `minSpeed` m/s (a ship at its berth makes a dull shot), or undefined. */
export function pickTrader<T extends { x: number; z: number; speed?: number }>(ships: readonly T[], x: number, z: number, reach: number = TUNING.opening.traderReach, minSpeed = 1): T | undefined {
  let best: T | undefined, bd = Infinity
  for (const s of ships) { const d = Math.hypot(s.x - x, s.z - z); if (d <= reach && Math.abs(s.speed ?? minSpeed) >= minSpeed && d < bd) { best = s; bd = d } }
  return best
}

// ---- the storm and the after shot ----

/**
 * Where the storm's middle is `u` (0..1) through the storm phase: on the line from the village toward `dir` (a unit vector), starting with its near edge `TUNING.opening.edge` m from the village (`reach` = its half length along its heading) and ending with its middle on the village; it
 * speeds up a little as it comes (an ease-in, never a stop).
 */
export function stormCenter(site: Pick<OpeningSite, 'cx' | 'cz'>, dir: readonly [number, number], reach: number, u: number, end = 0): { x: number; z: number } {
  const k = Math.max(0, Math.min(1, u)), s0 = reach + TUNING.opening.edge, s = end + (s0 - end) * (1 - Math.pow(k, 1.6))
  return { x: site.cx + dir[0] * s, z: site.cz + dir[1] * s }
}
/**
 * Q826 (Pavel 2026-11-30: "the edge should stay in front of the camera and be brown"): where the storm's middle stops, as its distance from the village along `dir`: its near edge halts `TUNING.opening.edgeMargin` m in front of the camera (the camera's closest pose, the end of `stormPose`),
 * so the wall swallows the village but never reaches the lens. `reach` = the storm's half length along its heading.
 */
export function stormEnd(site: OpeningSite, dir: readonly [number, number], groundY: number, reach: number): number {
  const e = eyeOf(stormPose(site, dir, groundY, 1)), t = (e.x - site.cx) * dir[0] + (e.z - site.cz) * dir[1] // the eye's place along dir (negative: behind the village)
  return Math.max(0, reach + t + TUNING.opening.edgeMargin)
}
/** The camera over the storm phase: behind the village (the side away from the storm) looking across it at the storm, pushing in a little. `groundY` = the ground at the village. */
export function stormPose(site: OpeningSite, dir: readonly [number, number], groundY: number, u: number): ShowPose {
  const K = TUNING.opening, k = Math.max(0, Math.min(1, u)), at = { x: site.cx + dir[0] * 30, y: groundY + 10, z: site.cz + dir[1] * 30 }
  return poseFrom(at, azimuth(dir) + Math.PI, Math.min(TUNING.camera.distanceMax, Math.max(60, site.radius * K.stormDist)) * (1 - K.stormPush * k), K.stormPitch)
}
/** The camera over `after`: the first shot's start again, with a slow push in (so what the storm did is plain). */
export function afterPose(first: OpeningShot, u: number): ShowPose { return blendShowPose(first.from, first.to, 0.55 * Math.max(0, Math.min(1, u))) }

/** The camera for the opening now. `follow` = the trade ship the trader shot follows (when there is one); `stormAt` = the storm phase's pose at `u` (the caller builds it: it knows the ground). */
export function openingPose(o: Opening, shots: readonly OpeningShot[], stormAt: (u: number) => ShowPose, follow?: FollowTarget): ShowPose {
  if (o.phase === 'establishing') {
    const { i, u } = shotAt(o.t), shot = shots[i]!
    return shot.kind === 'trader' && follow ? followPose(follow, u) : shotPose(shot, u)
  }
  if (o.phase === 'storm') return stormAt(phaseU(o))
  if (o.phase === 'trash') return stormAt(1)
  return afterPose(shots[0]!, o.phase === 'after' ? phaseU(o) : 1)
}

/** The dust cover's colour (0..1 each) at opacity `a`: a dark dusty brown, so the storm's dust fills the screen rather than the engine's black. */
/**
 * Q826: how dark and brown the scene is over the opening, as a storm strength 0..1 (what `stormLook` makes light, fog and lanterns of): rising over the storm phase from `darkFrom` to `darkPeak` (the village lanterns come on as it passes `TUNING.stormLook.lanternAt`: "the lights turn on"), held through `trash`, and
 * easing away in `after` with the dust cover. The camera never gets inside the wall (`stormEnd`), so the real strength at the camera stays 0: this stands in for it.
 */
export function openingDarkness(o: Pick<Opening, 'phase' | 't' | 'cover'>): number {
  const K = TUNING.opening
  if (o.phase === 'storm') { const k = Math.max(0, Math.min(1, (phaseU(o) - K.darkFrom) / (1 - K.darkFrom))); return K.darkPeak * k * k * (3 - 2 * k) }
  if (o.phase === 'trash') return K.darkPeak
  if (o.phase === 'after') return K.darkPeak * o.cover
  return 0
}

/**
 * Q826 (Pavel 2026-11-30: "add vibration for the entire time that the storm approaches the village and through the brown out"): the pad's rumble 0..1 (the strong motor; the weak is `weak` of it) over the opening: nothing in the shots, building with the storm's approach from `rumbleFrom` to `rumblePeak`, held through the brown-out,
 * and none once the cover lifts (`after`). `percent` = the player's Rumble setting (0 = none).
 */
export function openingRumble(o: Pick<Opening, 'phase' | 't'>, percent = 100): { strong: number; weak: number } {
  const K = TUNING.opening
  if (!(percent > 0) || (o.phase !== 'storm' && o.phase !== 'trash')) return { strong: 0, weak: 0 }
  const k = o.phase === 'trash' ? 1 : phaseU(o), strong = K.rumbleFrom + (K.rumblePeak - K.rumbleFrom) * k * k
  return { strong, weak: strong * K.rumbleWeak }
}

export const coverColor = (): [number, number, number] => [TUNING.opening.dustR, TUNING.opening.dustG, TUNING.opening.dustB]

/** Dev seek: the opening at `phase`, `u` of the way through it. */
export function seekOpening(phase: OpeningPhase, u: number): Opening {
  const o = newOpening(phase), L = phaseLength(phase)
  const k = Math.max(0, Math.min(0.999, u))
  if (Number.isFinite(L)) { o.t = k * L; o.total += o.t }
  o.cover = coverTarget(o)
  return o
}
