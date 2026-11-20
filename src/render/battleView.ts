// The Standoff's picture (Q376): the pirate ship as its own object (so its sails and flags are separate nodes), the cannons on both ships (Pirate Kit cannon.glb), the highlight on the part being aimed at (a pulsing tint and a glow),
// parts that are out (a lost sail is gone, a silenced gun is dark and knocked askew, a lost sailor is gone from the deck), the cannon ball along its arc, the muzzle flash, smoke, hit sparks, wood chips and the sand splash of a miss,
// and the sinking (the hull drops and tips over a few seconds). Everything here is a look: the truth is in src/sim/battle.ts, the state it shows is src/sim/battleRun.ts. Effects are billboards of the soft glow (like the fireworks)
// and ParticleEmitter3D bursts (like the palm debris): no extra art files.
import type { EngineObject3D as EngineObject3DType, GLTFModel, GLTFObject } from 'littlejsengine'
import { Color, EngineObject3D, ParticleEmitter3D, hsl, render3D, vec2, vec3 } from 'littlejsengine'
import type { Part, Side } from '../sim/battle.ts'
import type { BattleRun, RunStep } from '../sim/battleRun.ts'
import { glidePose } from '../sim/encounter.ts'
import { gunAnchors, partAnchors, standoffPoses, type FlatPose, type Vec3 } from '../sim/battleSetup.ts'
import { cannonArc, type Beat } from '../sim/battleShow.ts'
import { crewOf, type CrewMember } from '../sim/crew.ts'
import { HULLS, playerGuns, type HullKind } from '../sim/hulls.ts'
import { MODEL_FOOTPRINTS } from '../sim/modelFootprints.ts'
import { shipPoint, type ShipPose } from '../sim/shipLanterns.ts'
import { TUNING } from '../sim/tuning.ts'
import { vesselClass, type Vessel } from '../sim/vessel.ts'
import type { Catalog } from './modelCatalog.ts'
import { glowTexture } from './sky.ts'

export interface BattleViewDeps {
  catalog: Catalog
  /** The ship models as stored (untouched: their nodes are separate), by model name, for the pirate hulls. */
  shipModels: ReadonlyMap<string, GLTFModel>
  groundAt(x: number, z: number): number
  /** A pirate hull standing at a flat pose: its height (keel sunk), pitch and roll from the ground. */
  placeAt(p: FlatPose, kind: HullKind): ShipPose
}

/** How a ship sits: its pose (the keel's height included, as `ship.pos3D.y`) and how far it has sunk. */
export interface SideView { pose: ShipPose; who: 'player' | HullKind; facing: 1 | -1 }

export interface BattleView {
  /** A Standoff starts: the pirate appears `gap` m to the player's starboard (parallel), the cannons are mounted. `playerShip` is the player's ship object (the main one) and `vessel` which ship it is (its guns, crew and model: Q497 tiers; default the medium one). */
  begin(kind: HullKind, playerShip: EngineObject3DType, player: ShipPose, seed: number, opts?: { enemy?: FlatPose; from?: FlatPose; vessel?: Vessel }): void
  /** The opening: the pirate is `u` (0..1) of the way from where it was to its place (swept round the player's ship); 1 = in place. */
  glide(u: number): void
  /** The part anchors of the pirate ship (world), for the labels. */
  anchors(): Record<Part, Vec3>
  /** The pirate ship's bow and stern points (world), for placing the labels beside it. */
  ends(): [Vec3, Vec3]
  /** Where the ships are (the player's pose follows the sim). */
  sides(): { player: SideView; enemy: SideView }
  /** One tick: the screen's state, the beats that started / landed. Returns nothing; draws through the objects and `draw`. */
  update(run: BattleRun, dt: number, step: RunStep, player: ShipPose): void
  /** Transparent stage: the glow of the highlight, flashes, smoke and sparks. */
  draw(): void
  /** The crew still aboard a side (the screen's count) and the pose they stand in (sunk with the ship). */
  crew(run: BattleRun, side: Side): { members: readonly CrewMember[]; pose: ShipPose }
  /** How far a ship has sunk: metres down, roll and pitch (rad): the main ship's object follows it. */
  sinkOf(run: BattleRun, side: Side): { drop: number; roll: number; pitch: number }
  /** The Standoff is over (or the scene left): everything made for it goes. */
  end(): void
}

const SINK_SECONDS = 3, SINK_DROP = 5, SINK_ROLL = 0.5, SINK_PITCH = 0.12
const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }

/** A cheap deterministic number in [0, 1) from a pair of integers (where a miss lands). */
const hash01 = (a: number, b: number): number => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296 }

interface Mounted {
  obj: GLTFObject | EngineObject3DType
  /** Every part that can be tinted: its object and its own colour (made here, never a shared one) with the original. */
  tints: { o: EngineObject3DType; c: Color; base: Color; kind: 'hull' | 'sails' | 'other' }[]
  sails: EngineObject3DType[]
  cannons: EngineObject3DType[]
  hidden: WeakMap<EngineObject3DType, { mesh: EngineObject3DType['mesh']; tile: EngineObject3DType['tileInfo'] }>
}

interface Fx { kind: 'flash' | 'smoke' | 'spark'; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s0: number; s1: number; col: [number, number, number]; a: number }

export function buildBattleView(deps: BattleViewDeps): BattleView {
  let live: { kind: HullKind; vessel: Vessel; seed: number; playerShip: EngineObject3DType; enemy: Mounted; player: Mounted; ball: EngineObject3DType; poses: { player: ShipPose; enemy: ShipPose }; flat: { player: FlatPose; enemy: FlatPose }; enemyAnchors: Record<Part, Vec3>; playerAnchors: Record<Part, Vec3>; focus: { part: Part; pulse: number } | undefined; pirate: GLTFObject; /** The opening glide (src/sim/encounter.ts glidePose): where the pirate came from, if it is still gliding. */ glideFrom: FlatPose | undefined } | undefined
  let fx: Fx[] = []
  const ballEntry = deps.catalog.get('cannon-ball'), cannonEntry = deps.catalog.get('cannon')
  const PARK = vec3(0, -2000, 0)

  const setVisible = (m: Mounted, o: EngineObject3DType, on: boolean): void => {
    if (on) { const h = m.hidden.get(o); if (h) { o.mesh = h.mesh; o.tileInfo = h.tile; m.hidden.delete(o) } } else if ((o.mesh || o.tileInfo) && !m.hidden.has(o)) { m.hidden.set(o, { mesh: o.mesh, tile: o.tileInfo }); o.mesh = undefined; o.tileInfo = undefined } // (a decal is a mesh with a tile: without its mesh the engine would draw the tile as a flat quad)
    for (const c of o.children as EngineObject3DType[]) setVisible(m, c, on)
  }

  /** Gives every part of a ship its own colour (so a tint never touches a shared one) and lists what a highlight can tint. */
  function mount(obj: GLTFObject | EngineObject3DType, kindOf: (name: string) => 'hull' | 'sails' | 'other'): Mounted {
    const m: Mounted = { obj, tints: [], sails: [], cannons: [], hidden: new WeakMap() }
    const g = obj as GLTFObject
    g.model.parts.forEach((p, i) => {
      const o = g.parts[i] as EngineObject3DType, k = kindOf(p.name)
      if (k === 'sails') m.sails.push(o)
      const base = o.color.copy()
      o.color = base.copy()
      m.tints.push({ o, c: o.color, base, kind: k })
    })
    return m
  }
  const partKind = (name: string): 'hull' | 'sails' | 'other' => (name.startsWith('sail') ? 'sails' : name.startsWith('flag') ? 'other' : 'hull')

  /** The cannons of one side of a ship, standing on the deck facing the enemy (the model's barrel points along +Z: the gun's yaw turns it). */
  function mountCannons(m: Mounted, who: 'player' | HullKind, facing: 1 | -1, vessel: Vessel): void {
    const rows = who === 'player' ? playerGuns(vessel) : HULLS[who].guns ?? []
    for (let i = rows.filter((q) => Math.sign(q.side) === facing).length; i > 0; i--) {
      const o = new EngineObject3D(vec3(0, PARK.y, 0), cannonEntry.mesh, cannonEntry.texture)
      o.castShadow = true
      o.scale3D = vec3(0.8, 0.8, 0.8)
      const base = new Color(1, 1, 1, 1)
      o.color = base
      m.cannons.push(o)
      m.tints.push({ o, c: base, base: base.copy(), kind: 'other' })
    }
  }

  const placeCannons = (m: Mounted, side: SideView, silenced: number): void => {
    const rows = (side.who === 'player' ? playerGuns(live?.vessel ?? 'ship') : HULLS[side.who].guns ?? []).filter((q) => Math.sign(q.side) === side.facing), k = side.who === 'player' ? 1 : HULLS[side.who].scale
    m.cannons.forEach((o, i) => {
      const g = rows[i]!, p = shipPoint(side.pose, g.bow * k, g.side * k, g.up * k), out = i >= m.cannons.length - silenced
      o.pos3D = vec3(p.x, p.y, p.z)
      // the same angles as a crew member standing at the gun: the ship's pitch and roll, the yaw of the ship plus the gun's own
      const c = Math.cos(g.yaw), s = Math.sin(g.yaw)
      o.rotation3D = vec3(-side.pose.pitch * c - side.pose.roll * s - (out ? 0.55 : 0), side.pose.heading + Math.PI + g.yaw, -side.pose.pitch * s + side.pose.roll * c)
    })
  }

  const placeBall = (p: Vec3 | undefined): void => { if (live) live.ball.pos3D = p ? vec3(p.x, p.y, p.z) : vec3(PARK.x, PARK.y, PARK.z) }

  const burst = (x: number, y: number, z: number, wood: boolean): void => { // (a short burst of ParticleEmitter3D particles, like the palm debris)
    const a = wood ? hsl(0.08, 0.5, 0.35) : hsl(0.11, 0.45, 0.62), b = wood ? hsl(0.07, 0.4, 0.22) : hsl(0.1, 0.4, 0.5), e = wood ? hsl(0.07, 0.4, 0.22, 0) : hsl(0.1, 0.4, 0.55, 0)
    new ParticleEmitter3D(vec3(x, y, z), wood ? 0.8 : 1.4, 0.12, wood ? 160 : 220, wood ? Math.PI : 0.9, undefined, a, b, e, e, wood ? 1.0 : 1.3, wood ? 0.16 : 0.5, wood ? 0.08 : 1.2, wood ? 0.14 : 0.22, 0.96, wood ? -0.009 : -0.0065, 0.3, 0.4)
  }
  const puff = (x: number, y: number, z: number, n: number, spread: number, rise: number, life: number, size: number, grey: number): void => {
    for (let i = 0; i < n; i++) fx.push({ kind: 'smoke', x: x + (Math.random() - 0.5) * spread, y: y + Math.random() * spread * 0.4, z: z + (Math.random() - 0.5) * spread, vx: (Math.random() - 0.5) * 0.8, vy: rise * (0.6 + Math.random() * 0.8), vz: (Math.random() - 0.5) * 0.8, t: 0, life: life * (0.7 + Math.random() * 0.6), s0: size * 0.5, s1: size * 1.7, col: [grey, grey * 0.97, grey * 0.92], a: 0.55 })
  }
  const flash = (x: number, y: number, z: number): void => { fx.push({ kind: 'flash', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.28, s0: 2.4, s1: 5.5, col: [1, 0.78, 0.35], a: 1 }) }
  const sparks = (x: number, y: number, z: number, n: number): void => {
    for (let i = 0; i < n; i++) fx.push({ kind: 'spark', x, y, z, vx: (Math.random() - 0.5) * 9, vy: 2 + Math.random() * 6, vz: (Math.random() - 0.5) * 9, t: 0, life: 0.35 + Math.random() * 0.3, s0: 0.55, s1: 0.1, col: [1, 0.85, 0.45], a: 1 })
  }

  /** Where the ball of a shot starts, ends and how. */
  function route(b: Beat): { from: Vec3; to: Vec3; hit: boolean; side: Side } | undefined {
    if (!live || b.event.kind !== 'shot') return undefined
    const e = b.event, byPlayer = e.by === 'player'
    const shooter = byPlayer ? { pose: live.poses.player, who: 'player' as const, facing: 1 as const } : { pose: live.poses.enemy, who: live.kind, facing: -1 as const }
    const guns = gunAnchors(shooter.pose, shooter.who, shooter.facing, live.vessel)
    const from = guns[Math.min(e.gun, guns.length - 1)] ?? shooter.pose
    const anchors = byPlayer ? live.enemyAnchors : live.playerAnchors
    const aim = anchors[e.part]
    if (e.hit) return { from: { x: from.x, y: from.y, z: from.z }, to: aim, hit: true, side: byPlayer ? 'enemy' : 'player' }
    const r1 = hash01(live.seed + Math.round(b.at * 100), e.gun), r2 = hash01(e.gun + 7, live.seed + Math.round(b.at * 100))
    const dx = (r1 - 0.5) * 12, dz = (r2 - 0.5) * 12, ox = aim.x + dx + (byPlayer ? 3 : -3) * (r1 < 0.5 ? 1 : 1.6), oz = aim.z + dz
    return { from: { x: from.x, y: from.y, z: from.z }, to: { x: ox, y: deps.groundAt(ox, oz) + 0.4, z: oz }, hit: false, side: byPlayer ? 'enemy' : 'player' }
  }

  const sinkOf = (run: BattleRun, side: Side): { drop: number; roll: number; pitch: number } => {
    if (!run.sunk || run.sunk.side !== side) return { drop: 0, roll: 0, pitch: 0 }
    const u = smooth((run.t - run.sunk.at) / SINK_SECONDS)
    return { drop: SINK_DROP * u, roll: SINK_ROLL * u * (side === 'enemy' ? 1 : -1), pitch: SINK_PITCH * u }
  }
  const sunkPose = (p: ShipPose, k: { drop: number; roll: number; pitch: number }): ShipPose => ({ ...p, y: p.y - k.drop, roll: p.roll + k.roll, pitch: p.pitch + k.pitch })

  return {
    begin(kind, playerShip, player, seed, opts) {
      this.end()
      const h = HULLS[kind], model = deps.shipModels.get(h.model)
      if (!model) throw new Error(`battle view: ship model ${h.model} is not loaded`)
      const flatPlayer: FlatPose = { x: player.x, z: player.z, heading: player.heading }
      const st = standoffPoses(flatPlayer)
      if (opts?.enemy) st.enemy = opts.enemy // (a resumed fight: where the pirate lay)
      const place = deps.placeAt(opts?.from ?? st.enemy, kind) // (on the ground under it: height, pitch, roll; at its own pose when it is about to glide to the stage)
      const pirate = model.createObject(vec3(place.x, place.y, place.z)) as GLTFObject
      pirate.rotation3D = vec3(0, place.heading + Math.PI, 0)
      const enemy = mount(pirate, partKind), me = mount(playerShip as unknown as GLTFObject, partKind)
      const vessel = opts?.vessel ?? 'ship'
      mountCannons(enemy, kind, -1, vessel)
      mountCannons(me, 'player', 1, vessel)
      const ball = new EngineObject3D(vec3(0, PARK.y, 0), ballEntry.mesh, ballEntry.texture)
      ball.castShadow = true
      live = {
        kind, vessel, seed, playerShip, enemy, player: me, ball, pirate,
        poses: { player: { ...player }, enemy: place }, flat: { player: flatPlayer, enemy: st.enemy },
        enemyAnchors: partAnchors(place, kind, -1), playerAnchors: partAnchors(player, 'player', 1, vessel), focus: undefined, glideFrom: opts?.from,
      }
    },
    glide(u) {
      const L = live
      if (!L || !L.glideFrom) return
      const g = glidePose(L.glideFrom, L.flat.enemy, L.flat.player, u), place = deps.placeAt(g, L.kind)
      L.poses.enemy = place
      L.enemyAnchors = partAnchors(place, L.kind, -1)
      if (u >= 1) L.glideFrom = undefined
    },
    anchors: () => live!.enemyAnchors,
    ends: () => { const L = live!, k = HULLS[L.kind].scale; return [shipPoint(L.poses.enemy, 5.3 * k, 0, 1), shipPoint(L.poses.enemy, -5.3 * k, 0, 1)] },
    sides: () => ({ player: { pose: live!.poses.player, who: 'player', facing: 1 }, enemy: { pose: live!.poses.enemy, who: live!.kind, facing: -1 } }),
    update(run, dt, step, player) {
      if (!live) return
      const L = live, K = TUNING.battle.show
      L.poses.player = { ...player }
      // the ships' own sinking: the pirate here, the player's ship is moved by the main code (it owns that object)
      const sinkE = sinkOf(run, 'enemy'), sinkP = sinkOf(run, 'player')
      const e = sunkPose(L.poses.enemy, sinkE)
      L.pirate.pos3D = vec3(e.x, e.y, e.z)
      L.pirate.rotation3D = vec3(-e.pitch, e.heading + Math.PI, e.roll)
      // sails and flags: the sails brace a little and breathe; a lost sail is gone
      const t = run.t
      const nodes = MODEL_FOOTPRINTS[HULLS[L.kind].model]?.nodes ?? [], pivots = new Map(nodes.map((n) => [n.name, n.t?.[2] ?? 0]))
      L.pirate.model.parts.forEach((part, i) => {
        const tt = L.enemy.tints[i], z = nodes[i]?.name === part.name ? (nodes[i]!.t?.[2] ?? 0) : pivots.get(part.name) // (by index first: ship-pirate-large names three flags alike)
        if (!tt || z === undefined || tt.kind === 'hull') return
        const a = part.name.startsWith('sail') ? 0.32 + Math.sin(t * 1.3 + i) * 0.04 : Math.sin(t * 7 + i * 2) * 0.12 + 0.3
        tt.o.rotation3D = vec3(0, a, 0)
        tt.o.pos3D = vec3(-Math.sin(a) * z, 0, z * (1 - Math.cos(a)))
      })
      const shown = run.shown.ships
      L.enemy.sails.forEach((o, i) => setVisible(L.enemy, o, (shown.enemy.sailHp[i] ?? 0) > 0))
      L.player.sails.forEach((o, i) => setVisible(L.player, o, (shown.player.sailHp[i] ?? 0) > 0))
      placeCannons(L.enemy, { pose: e, who: L.kind, facing: -1 }, shown.enemy.gunsMax - shown.enemy.guns)
      placeCannons(L.player, { pose: sunkPose(L.poses.player, sinkP), who: 'player', facing: 1 }, shown.player.gunsMax - shown.player.guns)
      // the highlight: the aimed part pulses warm; the glow draws in `draw`
      const aimed = run.phase === 'aim' && !run.s.over ? run.ui.part : undefined
      const pulse = 0.5 + 0.5 * Math.sin(run.t * 6)
      L.focus = aimed ? { part: aimed, pulse } : undefined
      for (const m of [L.enemy, L.player]) for (const tt of m.tints) tt.c.set(tt.base.r, tt.base.g, tt.base.b, tt.base.a)
      for (const tt of L.enemy.tints) {
        const on = aimed !== undefined && ((aimed === 'hull' && tt.kind === 'hull') || (aimed === 'sails' && tt.kind === 'sails') || (aimed === 'gun' && L.enemy.cannons.includes(tt.o)))
        if (on) tt.c.set(tt.base.r * 1.0, tt.base.g * (0.55 + 0.2 * pulse), tt.base.b * 0.25, tt.base.a)
        else if (L.enemy.cannons.includes(tt.o)) { const i = L.enemy.cannons.indexOf(tt.o); if (i >= L.enemy.cannons.length - (shown.enemy.gunsMax - shown.enemy.guns)) tt.c.set(0.22, 0.2, 0.2, 1) }
      }
      for (const tt of L.player.tints) if (L.player.cannons.includes(tt.o)) { const i = L.player.cannons.indexOf(tt.o); if (i >= L.player.cannons.length - (shown.player.gunsMax - shown.player.guns)) tt.c.set(0.22, 0.2, 0.2, 1) }
      // effects: what started and what landed this tick (a skipped show plays none)
      if (!step.skipped) {
        for (const b of step.started) {
          const r = route(b)
          if (!r) continue
          flash(r.from.x, r.from.y, r.from.z)
          puff(r.from.x, r.from.y + 0.3, r.from.z, 6, 1.6, 1.4, 1.8, 2.2, 0.82)
        }
        for (const b of step.impacts) {
          const r = route(b)
          if (!r) continue
          if (r.hit) { sparks(r.to.x, r.to.y, r.to.z, 14); puff(r.to.x, r.to.y, r.to.z, 3, 1.2, 1.0, 1.2, 1.6, 0.35); if (b.event.kind === 'shot' && b.event.part !== 'crew') burst(r.to.x, r.to.y, r.to.z, true) }
          else { burst(r.to.x, r.to.y, r.to.z, false); puff(r.to.x, r.to.y + 0.3, r.to.z, 5, 2.2, 1.3, 1.6, 2.6, 0.72) }
        }
      }
      // the ball in flight (only while a shot's beat plays)
      const sh = run.show
      let ball: Vec3 | undefined
      if (!step.skipped && sh && run.phase === 'show') {
        const i = sh.started - 1, b = sh.beats[i]
        if (b && b.event.kind === 'shot' && i >= run.applied) {
          const u = (sh.t - b.at - K.muzzle) / K.flight
          if (u > 0 && u < 1) { const r = route(b); if (r) ball = cannonArc(r.from, r.to, u) }
        }
      }
      placeBall(ball)
      // the effects age
      for (const f of fx) { f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; if (f.kind === 'spark') f.vy -= 14 * dt; else if (f.kind === 'smoke') { f.vx *= 0.985; f.vz *= 0.985 } }
      fx = fx.filter((f) => f.t < f.life)
      if (fx.length > 200) fx.splice(0, fx.length - 200)
    },
    draw() {
      const tex = glowTexture()
      if (!tex || !live) return
      const was = render3D.additive, col = new Color(1, 1, 1, 1), size = vec2(1, 1), pos = vec3()
      try {
        render3D.additive = false
        for (const f of fx) if (f.kind === 'smoke') { const u = f.t / f.life; col.set(f.col[0], f.col[1], f.col[2], f.a * (1 - u) * Math.min(1, u * 8)); const s = f.s0 + (f.s1 - f.s0) * u; size.set(s, s); render3D.drawBillboard(pos.set(f.x, f.y, f.z), size, tex, col) }
        render3D.additive = true
        for (const f of fx) if (f.kind !== 'smoke') { const u = f.t / f.life; col.set(f.col[0], f.col[1], f.col[2], f.a * (1 - u * u)); const s = f.s0 + (f.s1 - f.s0) * u; size.set(s, s); render3D.drawBillboard(pos.set(f.x, f.y, f.z), size, tex, col) }
        const fo = live.focus
        if (fo) { // the glow on the aimed part (the crew: a glow over each sailor, the guns: over each gun)
          const g = 0.45 + 0.4 * fo.pulse
          const spots: Vec3[] = fo.part === 'gun' ? gunAnchors(live.poses.enemy, live.kind, -1) : fo.part === 'crew' ? crewOf(live.kind, 'battle', live.seed).map((c) => shipPoint(live!.poses.enemy, c.bow, c.side, c.up + 0.6)) : [live.enemyAnchors[fo.part]]
          const big = fo.part === 'hull' ? 7 : fo.part === 'sails' ? 8 : 2.6
          for (const sp of spots) { col.set(1, 0.7, 0.25, g); size.set(big, big); render3D.drawBillboard(pos.set(sp.x, sp.y, sp.z), size, tex, col) }
        }
      } finally { render3D.additive = was }
    },
    crew(run, side) {
      if (!live) return { members: [], pose: { x: 0, z: 0, heading: 0, pitch: 0, roll: 0, y: 0 } }
      const s = run.shown.ships[side], sk = sinkOf(run, side)
      if (side === 'player') return { members: vesselClass(live.vessel).crew.slice(0, s.crew), pose: sunkPose(live.poses.player, sk) }
      return { members: crewOf(live.kind, 'battle', live.seed).slice(0, s.crew), pose: sunkPose(live.poses.enemy, sk) }
    },
    sinkOf,
    end() {
      if (!live) return
      for (const m of [live.enemy, live.player]) { for (const tt of m.tints) tt.c.set(tt.base.r, tt.base.g, tt.base.b, tt.base.a); for (const o of m.sails) setVisible(m, o, true); for (const c of m.cannons) c.destroy() }
      live.ball.destroy()
      live.pirate.destroy()
      live = undefined
      fx = []
    },
  }
}
