// The compass strip (Q717, Pavel 2026-11-27: "a compass strip along the top of the screen"), PURE (no engine, no DOM): where a bearing, a letter or a mark lies along the strip, and how
// faded and how big a mark is. The strip follows the CAMERA's yaw (its middle = the middle of the screen, like the race arrow, src/sim/raceFlow.ts raceArrowDir) and spans +-`halfSpan`
// (90 deg: the half circle in front). Drawing: src/ui/compass.ts; the lists of marks: src/main.ts compassPoints (the same known / explored / in-sight filters as the minimap).
// Axes (src/sim/axes.ts): north = -z, east = +x, forward(h) = (-sin h, -cos h); the orbit camera looks along forward(yaw), so a point whose compass bearing is b lies at
// bearing b + yaw to the RIGHT of the screen's middle (positive = right).
import { wrapAngle } from './fightGeometry.ts'
import { TUNING } from './tuning.ts'

export interface StripRect { x: number; y: number; w: number; h: number }

/** Bearing (rad, -pi..pi, positive = right of the middle of the screen) of the offset (dx, dz) from the ship, for the camera `yaw`. */
export const relBearing = (dx: number, dz: number, yaw: number): number => wrapAngle(Math.atan2(dx, -dz) + yaw)

/** The x (px) of relative bearing `rel` along the strip `rect`; undefined when it lies outside the span. */
export function stripX(rel: number, halfSpan: number, rect: StripRect): number | undefined {
  if (Math.abs(rel) > halfSpan + 1e-9) return undefined
  return rect.x + rect.w / 2 + (rel / halfSpan) * (rect.w / 2)
}

/** 1 in the strip's inner part, falling linearly to 0 at the edge over the outer `share` of the half span (a letter or mark leaves the strip softly). 0 outside the span. */
export function edgeAlpha(rel: number, halfSpan: number, share: number): number {
  const a = Math.abs(rel)
  if (a >= halfSpan) return 0
  const start = halfSpan * (1 - share)
  return a <= start || share <= 0 ? 1 : (halfSpan - a) / (halfSpan - start)
}

export type CompassKey = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export const COMPASS_KEYS: readonly CompassKey[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
export interface CompassTick { rel: number; /** Set on the eight compass points. */ key?: CompassKey; /** The four main points (N E S W). */ major: boolean }

/** The ticks inside the span for the camera `yaw` (a REUSED array, see below): the eight compass points (letters; N, E, S, W major) and a small tick every `minorStep` rad between them. */
const tickPool: CompassTick[] = [], tickOut: CompassTick[] = []
export function compassTicks(yaw: number, halfSpan: number, minorStep: number): CompassTick[] {
  const out = tickOut; out.length = 0 // (REUSED, as are the ticks in it: drawn every frame; do not keep the array or its entries past the next call)
  const put = (b: number, key: CompassKey | undefined, major: boolean): void => {
    const rel = wrapAngle(b + yaw)
    if (Math.abs(rel) > halfSpan + 1e-9) return
    const t = (tickPool[out.length] ??= { rel: 0, major: false })
    t.rel = rel; t.major = major; if (key) t.key = key; else delete t.key
    out.push(t)
  }
  COMPASS_KEYS.forEach((key, i) => put((i * Math.PI) / 4, key, i % 2 === 0))
  const n = Math.round((2 * Math.PI) / minorStep)
  for (let i = 0; i < n; i++) {
    const b = i * minorStep, onKey = Math.abs(b / (Math.PI / 4) - Math.round(b / (Math.PI / 4))) < 1e-6 // (a compass point has its own tick)
    if (!onKey) put(b, undefined, false)
  }
  return out.sort((a, b) => a.rel - b.rel)
}

/** The kinds of mark the strip shows (the minimap's marks, plus the race's next gate). */
export type CompassKind = 'village' | 'marina' | 'outcrop' | 'lighthouse' | 'forestPost' | 'trainPassenger' | 'trainCargo' | 'trader' | 'pirate' | 'ghost' | 'storm' | 'stranded' | 'statue' | 'find' | 'waypoint' | 'raceGate'
/** The kinds that stay at the strip's edge (faded) when they lie outside the span: the goals. */
export const isPinned = (k: CompassKind): boolean => k === 'waypoint' || k === 'raceGate'
/** How far (m) a kind shows (TUNING.compass.ranges); undefined = at any distance (its source already says "in sight"; goals are pinned instead). */
export const compassRange = (k: CompassKind, ranges: Readonly<Record<string, number>> = TUNING.compass.ranges): number | undefined => ranges[k === 'trainPassenger' || k === 'trainCargo' ? 'train' : k]

/** A mark's alpha from its distance: 1 up to the first `1 - fade` of its range, then falling linearly to 0 at the range (no range = 1). */
export function distanceAlpha(d: number, range: number | undefined, fade: number): number {
  if (range === undefined) return 1
  if (d >= range) return 0
  const start = range * (1 - fade)
  return d <= start || fade <= 0 ? 1 : (range - d) / (range - start)
}
/** A mark's size factor: 1 up close, shrinking linearly to `farScale` at the end of its range (no range = 1). */
export function markScale(d: number, range: number | undefined, farScale: number): number {
  if (range === undefined) return 1
  return 1 - (1 - farScale) * Math.max(0, Math.min(1, d / range))
}

export interface CompassPoint { kind: CompassKind; x: number; z: number; /** The source's own alpha (a pirate fading after it is lost, the ghost); 1 when absent. */ alpha?: number; heading?: number }
export interface StripMark { kind: CompassKind; rel: number; alpha: number; scale: number; pinned: boolean; dist: number; heading?: number }
export interface StripOptions { halfSpan: number; edgeFade: number; fade: number; farScale: number; pinnedAlpha: number; minDist: number; ranges: Readonly<Record<string, number>> }
export const stripOptions = (): StripOptions => { const c = TUNING.compass; return { halfSpan: c.halfSpan, edgeFade: c.edgeFade, fade: c.fade, farScale: c.farScale, pinnedAlpha: c.pinnedAlpha, minDist: c.minDist, ranges: c.ranges } }

/** The marks to draw, far to near (near ones on top): alpha = the source's x the distance's x the strip edge's. A mark outside the span is dropped, except the goals (waypoint, next race gate): they are
 *  pinned to the nearer edge at `pinnedAlpha`, at any distance (inside the span they never fade below `pinnedAlpha`, so one crossing the edge does not blink). A mark under the ship (closer than `minDist`) is dropped; a mark beyond its range is dropped. */
const markPool: StripMark[] = [], markOut: StripMark[] = []
export function stripMarks(points: readonly CompassPoint[], px: number, pz: number, yaw: number, o: StripOptions = stripOptions()): StripMark[] {
  const out = markOut; out.length = 0 // (REUSED, as are the marks in it: built every frame; do not keep them past the next call)
  const put = (kind: CompassKind, rel: number, alpha: number, scale: number, pinned: boolean, dist: number, heading: number | undefined): void => {
    const m = (markPool[out.length] ??= { kind, rel, alpha, scale, pinned, dist })
    m.kind = kind; m.rel = rel; m.alpha = alpha; m.scale = scale; m.pinned = pinned; m.dist = dist; m.heading = heading
    out.push(m)
  }
  for (const p of points) {
    const dx = p.x - px, dz = p.z - pz, dist = Math.hypot(dx, dz)
    if (dist < o.minDist) continue
    const rel = relBearing(dx, dz, yaw), range = compassRange(p.kind, o.ranges), src = p.alpha ?? 1
    if (isPinned(p.kind)) {
      const inside = Math.abs(rel) <= o.halfSpan
      put(p.kind, inside ? rel : Math.sign(rel) * o.halfSpan, inside ? src * Math.max(edgeAlpha(rel, o.halfSpan, o.edgeFade), o.pinnedAlpha) : src * o.pinnedAlpha, 1, !inside, dist, p.heading)
      continue
    }
    if (Math.abs(rel) > o.halfSpan) continue
    const alpha = src * distanceAlpha(dist, range, o.fade) * edgeAlpha(rel, o.halfSpan, o.edgeFade)
    if (alpha <= 0.01) continue
    put(p.kind, rel, alpha, markScale(dist, range, o.farScale), false, dist, p.heading)
  }
  return out.sort((a, b) => b.dist - a.dist)
}
