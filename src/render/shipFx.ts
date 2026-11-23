// The ship's effects on the sand (Q231, Q233): dust kicked up along the hull's contact line, now and then a pebble or clod flung up,
// and the wake, one flat ribbon (LittleJS Trail3D) laid on the sand behind the stern. Everything scales with speed
// (src/sim/shipFx.ts) and comes from one dust and one debris ParticleEmitter3D fed by hand (rate 0, emitParticle), so the
// live count is capped by TUNING.fx.dustMax / debrisMax. Colours come from the ground under the ship (the caller's `colorAt`).
import { Color, ParticleEmitter3D, Trail3D, rand, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { right } from '../sim/axes.ts'
import { HULL_HALF_WIDTH, debrisPerSecond, dustPerSecond, hullContact, takeCount, wakePoint, wakeStrength } from '../sim/shipFx.ts'

export interface ShipFxState {
  /** Which vessel (its wake ribbon and bookkeeping follow it): 'player' or a trader's id. */
  id?: string | number
  /** The hull's half length and half width (m); the player's by default (src/sim/shipFx.ts). */
  halfLength?: number
  halfWidth?: number
  x: number
  z: number
  heading: number
  /** Velocity (m/s). */
  vx: number
  vz: number
  /** Q630 (Pavel 2026-11-23: "dust is a detriment, drop it when we're in this mode"): no new dust or debris from this vessel (its wake ribbon still runs); the ones in the air fade out over their life. */
  noDust?: boolean
}
export interface ShipFxDeps {
  groundAt(x: number, z: number): number
  /** The ground colour at a point (the terrain's own vertex colour). */
  colorAt(x: number, z: number): Color
}
export interface ShipFx {
  /** One tick (60 Hz) while the game runs: spawns and steers the wakes of every vessel in `vessels` (the player and the traders near enough to matter; one that is not listed any more loses its ribbon). `wind` is the wind's (dx, dz, speed). Not called while paused or on the map, so nothing new is made then. */
  update(vessels: readonly ShipFxState[], dt: number, wind: { dx: number; dz: number; speed: number }): void
  /** A scene change or camera/ship teleport: forget every particle and ribbon at once. */
  reset(): void
  /** A small puff of the ground's colour at a point (Q261: a sand fish leaving or entering the sand): `n` soft particles thrown up and out. */
  puff(x: number, y: number, z: number, n?: number): void
  /** Live dust and debris particles (the performance monitor's counter). */
  particleCount(): number
}

const CLEAR = new Color(0, 0, 0, 0)
/** A move longer than this in one tick is a teleport (reset, scene change): the ribbons start over instead of drawing a streak across the world. */
const TELEPORT = 15
/** Lift off the sand so the ribbon is not buried in the 2 m terrain mesh. */
const RIBBON_LIFT = 0.3

export function makeShipFx(deps: ShipFxDeps): ShipFx {
  const F = TUNING.fx
  // Both emitters are fed by hand: rate 0, forever (emitTime 0). The velocity is set per particle in the create callback (speed 0 here), in m per frame.
  const mk = (additive: boolean): ParticleEmitter3D => new ParticleEmitter3D(vec3(), 0, 0, 0, Math.PI, undefined, CLEAR, CLEAR, CLEAR, CLEAR, 1, 0.5, 0.5, 0, 1, 0, 0.5, 0.3, additive)
  const dust = mk(false), debris = mk(false)
  const kick = { x: 0, y: 0, z: 0 } // m/s for the particle being spawned
  const setVel = (p: { velocity: { x: number; y: number; z: number } }): void => { p.velocity.x = kick.x / 60; p.velocity.y = kick.y / 60; p.velocity.z = kick.z / 60 }
  dust.particleCreateCallback = setVel
  debris.particleCreateCallback = setVel
  debris.gravity = -0.0035 // per frame^2 (9.8 m/s^2 is .0027): a little cartoonish so the chunks come down quickly
  debris.fadeRate = 0.15
  debris.particleUpdateCallback = (p) => { // a chunk landing on the sand bounces once or twice and stops
    const g = deps.groundAt(p.pos.x, p.pos.z) + 0.05
    if (p.pos.y < g) { p.pos.y = g; p.velocity.y = Math.abs(p.velocity.y) * 0.3; p.velocity.x *= 0.6; p.velocity.z *= 0.6 }
  }
  // One record per vessel (the player and each trader): its wake ribbon (ONE, down the middle behind the stern: two read as wheel tracks, Pavel 2026-11-13), the spawn accumulators and the ground colour under it.
  interface Vessel { trail: Trail3D; accDust: number; accDebris: number; ground: Color; colorT: number; lastX: number; lastZ: number; restart: boolean; seen: boolean }
  const vessels = new Map<string | number, Vessel>()
  const spare: Trail3D[] = [] // ribbons of vessels that went away, reused
  const newTrail = (): Trail3D => spare.pop() ?? (() => { const t = new Trail3D(vec3(), F.wakeLife, F.wakeWidth, undefined, CLEAR, CLEAR, false); t.side = vec3(1, 0, 0); return t })()
  const vesselOf = (id: string | number): Vessel => {
    let v = vessels.get(id)
    if (!v) { v = { trail: newTrail(), accDust: 0, accDebris: 0, ground: new Color(0.8, 0.6, 0.4), colorT: 0, lastX: NaN, lastZ: NaN, restart: true, seen: true }; vessels.set(id, v) }
    return v
  }

  const spawnDust = (s: ShipFxState, wind: { dx: number; dz: number; speed: number }): void => {
    const c = hullContact(s.x, s.z, s.heading, rand(-0.95, 0.95), Math.random() < 0.5 ? -1 : 1, s.halfLength, s.halfWidth)
    dust.pos3D = vec3(c.x, deps.groundAt(c.x, c.z) + 0.2, c.z)
    const out = F.dustSide * rand(0.4, 1.2), w = F.dustWind * wind.speed
    kick.x = s.vx * F.dustCarry + c.ox * out + wind.dx * w
    kick.y = F.dustLift * rand(0.5, 1.3)
    kick.z = s.vz * F.dustCarry + c.oz * out + wind.dz * w
    dust.emitParticle()
  }
  const spawnDebris = (s: ShipFxState): void => {
    const c = hullContact(s.x, s.z, s.heading, rand(-0.8, 0.8), Math.random() < 0.5 ? -1 : 1, s.halfLength, s.halfWidth)
    debris.pos3D = vec3(c.x, deps.groundAt(c.x, c.z) + 0.3, c.z)
    const out = rand(1.5, 4)
    kick.x = s.vx * 0.5 + c.ox * out + rand(-1, 1)
    kick.y = F.debrisKick * rand(0.5, 1.2)
    kick.z = s.vz * 0.5 + c.oz * out + rand(-1, 1)
    debris.emitParticle()
  }

  const one = (s: ShipFxState, v: Vessel, dt: number, wind: { dx: number; dz: number; speed: number }): void => {
    const speed = Math.hypot(s.vx, s.vz)
    if (Number.isNaN(v.lastX) || Math.hypot(s.x - v.lastX, s.z - v.lastZ) > TELEPORT) v.restart = true
    v.lastX = s.x; v.lastZ = s.z
    if (v.colorT-- <= 0) { // the terrain colour under the vessel, refreshed about 10 times a second (it is a noise lookup)
      v.colorT = 5
      v.ground = deps.colorAt(s.x, s.z)
    }
    const ground = v.ground
    // dust: the ground's colour, a little lighter and soft; debris: the same, darker (clods). The emitters are shared, so these are set per vessel just before it spawns.
    dust.sizeStart = F.dustSize; dust.sizeEnd = F.dustSizeEnd; dust.particleTime = F.dustLife
    const dc = new Color(ground.r + (1 - ground.r) * 0.2, ground.g + (1 - ground.g) * 0.2, ground.b + (1 - ground.b) * 0.2, F.dustAlpha)
    const dc2 = new Color(dc.r * 0.85, dc.g * 0.85, dc.b * 0.85, F.dustAlpha * 0.8)
    dust.colorStartA = dc; dust.colorStartB = dc2; dust.colorEndA = new Color(dc.r, dc.g, dc.b, 0); dust.colorEndB = dust.colorEndA
    debris.sizeStart = F.debrisSize; debris.sizeEnd = F.debrisSize * 0.8; debris.particleTime = F.debrisLife
    const gc = new Color(ground.r * 0.55, ground.g * 0.5, ground.b * 0.45, 1)
    debris.colorStartA = gc; debris.colorStartB = new Color(gc.r * 0.7, gc.g * 0.7, gc.b * 0.7, 1); debris.colorEndA = new Color(gc.r, gc.g, gc.b, 0); debris.colorEndB = debris.colorEndA
    const d = takeCount(v.accDust, dustPerSecond(speed) * CAPS.particleScale, dt, dust.particleCount, F.dustMax * CAPS.particleScale)
    v.accDust = d.acc
    if (!s.noDust) for (let i = 0; i < d.n; i++) spawnDust(s, wind)
    const b = takeCount(v.accDebris, debrisPerSecond(speed) * CAPS.particleScale, dt, debris.particleCount, F.debrisMax * CAPS.particleScale)
    v.accDebris = b.acc
    if (!s.noDust) for (let i = 0; i < b.n; i++) spawnDebris(s)
    // the wake: the head at the stern's centre, flat on the sand, as light as the dust; invisible when slow; wider on a wider hull
    const k = wakeStrength(speed), [rx, rz] = right(s.heading), t = v.trail
    const [px, pz] = wakePoint(s.x, s.z, s.heading, 0, s.halfLength)
    t.pos3D = vec3(px, deps.groundAt(px, pz) + RIBBON_LIFT, pz)
    if (v.restart) t.clear()
    t.side = vec3(rx, 0, rz)
    t.lifeTime = F.wakeLife
    t.width = F.wakeWidth * ((s.halfWidth ?? HULL_HALF_WIDTH) / HULL_HALF_WIDTH) * (0.5 + 0.5 * k)
    t.color = new Color(dc.r, dc.g, dc.b, F.wakeAlpha * k)
    t.colorEnd = new Color(dc.r, dc.g, dc.b, 0)
    v.restart = false
  }

  return {
    update(list, dt, wind) {
      for (const v of vessels.values()) v.seen = false
      for (const s of list) { const v = vesselOf(s.id ?? 'player'); v.seen = true; one(s, v, dt, wind) }
      for (const [id, v] of vessels) if (!v.seen) { v.trail.clear(); spare.push(v.trail); vessels.delete(id) } // out of range: its ribbon is retired
    },
    puff(x, y, z, n = 6) {
      const g = deps.colorAt(x, z), dc = new Color(g.r + (1 - g.r) * 0.2, g.g + (1 - g.g) * 0.2, g.b + (1 - g.b) * 0.2, F.dustAlpha)
      dust.sizeStart = F.dustSize; dust.sizeEnd = F.dustSizeEnd; dust.particleTime = F.dustLife
      dust.colorStartA = dc; dust.colorStartB = new Color(dc.r * 0.85, dc.g * 0.85, dc.b * 0.85, F.dustAlpha * 0.8); dust.colorEndA = new Color(dc.r, dc.g, dc.b, 0); dust.colorEndB = dust.colorEndA
      const count = Math.max(1, Math.round(n * CAPS.particleScale))
      for (let i = 0; i < count && dust.particleCount < F.dustMax * CAPS.particleScale; i++) {
        dust.pos3D = vec3(x + rand(-0.4, 0.4), y, z + rand(-0.4, 0.4))
        kick.x = rand(-2, 2); kick.y = F.dustLift * rand(0.5, 1.3); kick.z = rand(-2, 2)
        dust.emitParticle()
      }
    },
    particleCount: () => dust.particleCount + debris.particleCount,
    reset() {
      dust.particleCount = 0
      debris.particleCount = 0
      for (const v of vessels.values()) { v.trail.clear(); spare.push(v.trail) }
      vessels.clear()
    },
  }
}
