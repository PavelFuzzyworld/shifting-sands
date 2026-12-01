// Q819 (Pavel 2026-11-30): the far trade ships are stepped coarsely (TUNING.traffic.coarseTicks, 0.5 s lumps, no avoidance), so a camera that
// shows them (the ending's flight, a far sight) would see them jump. This is RENDER-ONLY smoothing: it reads a ship's stepped pose each frame
// and returns the pose to draw. It never writes to the ship, draws no random numbers and the simulation does not know it exists.
//
// A coarse ship: each time its stepped pose changes (a step landed), the drawn pose glides from where it is drawn now to the new pose over one
// step period (so the draw lags the sim by up to ~0.5 s; nobody can see that far away). A ship stepped in full is drawn exactly where it is;
// when a ship changes between the two (it crossed fullRange), the difference between what was drawn and the new exact pose is a blend offset
// that fades out over `blend` s, so nothing pops. A jump bigger than `snap` m (a reload, a respawn, a sleep) is drawn at once.

export interface SmoothPose { x: number; z: number; heading: number }

interface S {
  /** The segment (a to b over `dur` s, `el` elapsed) the coarse pose glides along; for a full-step ship a = b = the pose. */
  a: SmoothPose; b: SmoothPose; el: number
  /** The pose last seen from the sim (to notice a step). */
  last: SmoothPose
  /** The blend offset (drawn - exact) and its age. */
  off: SmoothPose; offT: number
  /** The last drawn pose. */
  drawn: SmoothPose
  full: boolean
}

export interface SmoothTuning {
  /** Seconds between coarse steps (coarseTicks / 60). */
  period: number
  /** Seconds a full <-> coarse change fades its offset over. */
  blend: number
  /** A displacement beyond this (m) between two looks is a jump: drawn at once. */
  snap: number
}

const wrap = (a: number): number => a - 2 * Math.PI * Math.ceil(a / (2 * Math.PI) - 0.5)
const copy = (p: SmoothPose): SmoothPose => ({ x: p.x, z: p.z, heading: p.heading })

export class ShipSmoother {
  private readonly m = new Map<number, S>()
  constructor(private readonly tun: SmoothTuning) {}

  /** The pose to draw for ship `id`, whose stepped pose is `actual`, `full` = it is stepped in full this tick; `dt` = world seconds since the last call (0 while time is frozen). Call once per ship per frame. */
  update(id: number, actual: SmoothPose, full: boolean, dt: number): SmoothPose {
    let s = this.m.get(id)
    if (!s) {
      s = { a: copy(actual), b: copy(actual), el: this.tun.period, last: copy(actual), off: { x: 0, z: 0, heading: 0 }, offT: this.tun.blend, drawn: copy(actual), full }
      this.m.set(id, s)
      return s.drawn
    }
    if (Math.hypot(actual.x - s.last.x, actual.z - s.last.z) > this.tun.snap) { // a jump: draw at once
      s.a = copy(actual); s.b = copy(actual); s.el = this.tun.period; s.off = { x: 0, z: 0, heading: 0 }; s.offT = this.tun.blend; s.last = copy(actual); s.full = full
      s.drawn = copy(actual)
      return s.drawn
    }
    const changed = actual.x !== s.last.x || actual.z !== s.last.z || actual.heading !== s.last.heading
    if (full) {
      if (!s.full) { // coarse -> full: the offset to the exact pose fades out
        s.off = { x: s.drawn.x - actual.x, z: s.drawn.z - actual.z, heading: wrap(s.drawn.heading - actual.heading) }
        s.offT = 0
      }
      s.a = copy(actual); s.b = copy(actual); s.el = this.tun.period
    } else {
      if (changed) { s.a = this.seg(s); s.b = copy(actual); s.el = 0 }
      else s.el += dt
    }
    s.full = full
    s.last = copy(actual)
    const g = full ? copy(actual) : this.seg(s)
    s.offT += dt
    const w = Math.max(0, 1 - s.offT / this.tun.blend)
    s.drawn = w > 0 ? { x: g.x + s.off.x * w, z: g.z + s.off.z * w, heading: g.heading + s.off.heading * w } : g
    return s.drawn
  }

  /** The gliding pose of the current segment. */
  private seg(s: S): SmoothPose {
    const f = Math.min(1, Math.max(0, s.el / this.tun.period))
    return { x: s.a.x + (s.b.x - s.a.x) * f, z: s.a.z + (s.b.z - s.a.z) * f, heading: s.a.heading + wrap(s.b.heading - s.a.heading) * f }
  }

  /** The pose last returned for `id` (undefined before the first look). */
  pose(id: number): SmoothPose | undefined { return this.m.get(id)?.drawn }

  clear(): void { this.m.clear() }
}
