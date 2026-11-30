// The fight's picture (Q376, rewritten for the real-time fight Q497): the pirate ship as its own object (so its sails and flags are separate nodes) following the WORLD pose every frame, the cannons on BOTH sides of both ships (Pirate Kit cannon.glb),
// the highlight on the part being aimed at, parts that are out (a lost sail is lowered toward the deck (Q586), scorch marks and rips show the damage (src/render/damageMarks.ts), a silenced gun is dark and knocked askew, a lost sailor is gone from the deck), up to `BALLS` cannon balls in flight along their arcs (each from its muzzle to the
// target's part, a miss to a spot beside it), the muzzle flash, smoke, hit sparks, wood chips, the sand splash of a miss, the flames of a ship on fire and the sinking. Everything here is a look: the truth is in src/sim/fight.ts, which the
// view reads (stats, flying shots, fire) and whose events it plays. Effects are billboards of the soft glow and ParticleEmitter3D bursts: no extra art files. One enemy ship is drawn (stage 1: the pirate that started the fight).
import type { EngineObject3D as EngineObject3DType, GLTFModel, GLTFObject } from 'littlejsengine'
import { Color, EngineObject3D, ParticleEmitter3D, hsl, render3D, vec2, vec3 } from 'littlejsengine'
import type { Part } from '../sim/battle.ts'
import type { Fight, FightEvent, ShipId, Shot } from '../sim/fight.ts'
import { shipOf, type FightShip } from '../sim/fight.ts'
import { damageLook, type DamageLook, type ShipLook } from '../sim/damageLook.ts'
import { attachDamageMarks, type DamageMarks, type DamageTextures } from './damageMarks.ts'
import { sailFoot } from './decals.ts'
import { facingSide } from '../sim/fightGeometry.ts'
import { gunAnchors, partAnchors, type Vec3 } from '../sim/battleSetup.ts'
import type { BaseRig } from '../sim/baseFight.ts'
import { cannonArc } from '../sim/battleShow.ts'
import { crewOf, type CrewMember } from '../sim/crew.ts'
import { HULLS, playerGuns, type HullKind } from '../sim/hulls.ts'
import { MODEL_FOOTPRINTS } from '../sim/modelFootprints.ts'
import { shipPoint, type ShipPose } from '../sim/shipLanterns.ts'
import { TUNING } from '../sim/tuning.ts'
import { vesselClass, type Vessel } from '../sim/vessel.ts'
import { weaponDef } from '../sim/weapons.ts'
import type { Catalog } from './modelCatalog.ts'
import { glowTexture } from './sky.ts'

export interface BattleViewDeps {
  catalog: Catalog
  /** The ship models as stored (untouched: their nodes are separate), by model name, for the pirate hulls. */
  shipModels: ReadonlyMap<string, GLTFModel>
  groundAt(x: number, z: number): number
  /** Q586: the damage marks' texture (src/render/damageMarks.ts). */
  damage: DamageTextures
}

export interface BattleView {
  /** A fight starts: the pirate appears at `enemy` (its world pose), the cannons are mounted on both ships. `playerShip` is the player's ship object (the main one) and `vessel` which ship it is (Q497 tiers). */
  begin(kind: HullKind | 'base', playerShip: EngineObject3DType, player: ShipPose, enemy: ShipPose, seed: number, opts?: { vessel?: Vessel; enemyId?: ShipId; /** Q772 S3b: the pirate base is the enemy (`kind` 'base'): no hull model, sinking, marks or crew; its muzzles, label points and box ends come from this rig (src/sim/baseFight.ts). */ fixed?: BaseRig }): void
  /** Every frame: where the ships are (the player's follows the sim, the pirate's the world pirate); refreshes the part anchors. */
  setPoses(player: ShipPose, enemy: ShipPose): void
  /** The part anchors of the pirate ship (world, on the side facing the player), for the labels and leader lines. */
  anchors(): Record<Part, Vec3>
  /** The pirate ship's bow, stern and mast-top points (world), for the labels' box. */
  ends(): [Vec3, Vec3, Vec3]
  /** One tick (`dt` seconds of the picture's own time: 0 while frozen, slowed during a show): the fight's state, the events that happened, the part being aimed at (undefined = no highlight). `show` (Q586, an action's show on a frozen world): `balls` = our
   * volley drawn on the show's clock `vt` (fight time; the balls have already landed in the rules), `looks` = the ships to draw with an older look (the target until its ball arrives). */
  update(f: Fight, dt: number, events: readonly FightEvent[], aimed: Part | undefined, show?: { balls?: { shots: readonly Shot[]; vt: number }; looks?: Readonly<Record<ShipId, ShipLook>> }): void
  /** Q585: the placeholder effect of an action shown on the player's ship (Brace, Patch, Hail, Yield): dust, sparks and chips, a flash, a grey puff. */
  actFx(kind: 'brace' | 'patch' | 'hail' | 'yield'): void
  /** Transparent stage: the glow of the highlight, flashes, smoke and sparks. */
  draw(): void
  /** The crew still aboard a ship and the pose they stand in (sunk with the ship). */
  crew(f: Fight, id: ShipId): { members: readonly CrewMember[]; pose: ShipPose }
  /** How far a ship has sunk: metres down, roll and pitch (rad): the main ship's object follows it. */
  sinkOf(id: ShipId): { drop: number; roll: number; pitch: number }
  /** Q586: the damage look a ship is drawn with now (the show's older look while its ball is on the way): main.ts lowers the player's lost sails with it (the rig runs after the view). */
  look(id: ShipId): DamageLook | undefined
  /** True once the pirate has finished sinking (the view may be taken down). */
  sunkDone(id: ShipId): boolean
  /** The fight is over (or the scene left): everything made for it goes. */
  end(): void
}

const SINK_SECONDS = 3, SINK_DROP = 5, SINK_ROLL = 0.5, SINK_PITCH = 0.12, BALLS = 8
const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }


interface Mounted {
  obj: GLTFObject | EngineObject3DType
  /** Every part that can be tinted: its object and its own colour (made here, never a shared one) with the original. */
  tints: { o: EngineObject3DType; c: Color; base: Color; kind: 'hull' | 'sails' | 'other' }[]
  sails: EngineObject3DType[]
  /** The cannons by side (+1 starboard, -1 port), in the hull table's order. */
  cannons: Record<'1' | '-1', EngineObject3DType[]>
  hidden: WeakMap<EngineObject3DType, { mesh: EngineObject3DType['mesh']; tile: EngineObject3DType['tileInfo'] }>
}

interface Fx { kind: 'flash' | 'smoke' | 'spark'; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s0: number; s1: number; col: [number, number, number]; a: number }
/** Where a ball in flight started and how it ends: `off` = how far beside the target part a miss lands (zero for a hit). */
interface Flight { from: Vec3; off: Vec3 }

export function buildBattleView(deps: BattleViewDeps): BattleView {
  let live: { kind: HullKind | 'base'; fixed?: BaseRig; vessel: Vessel; seed: number; enemyId: ShipId; playerId: ShipId; playerShip: EngineObject3DType; enemy: Mounted; player: Mounted; balls: EngineObject3DType[]; poses: { player: ShipPose; enemy: ShipPose }; enemyAnchors: Record<Part, Vec3>; playerAnchors: Record<Part, Vec3>; focus: { part: Part; pulse: number } | undefined; pirate: GLTFObject | undefined; sunk: Map<ShipId, number>; t: number; flights: Map<Shot, Flight>; burnT: number; looks: Readonly<Record<ShipId, ShipLook>>; marks: DamageMarks | undefined; shown: Map<ShipId, DamageLook> } | undefined
  let fx: Fx[] = []
  const ballEntry = deps.catalog.get('cannon-ball'), cannonEntry = deps.catalog.get('cannon')
  const PARK = vec3(0, -2000, 0)

  const setVisible = (m: Mounted, o: EngineObject3DType, on: boolean): void => {
    if (on) { const h = m.hidden.get(o); if (h) { o.mesh = h.mesh; o.tileInfo = h.tile; m.hidden.delete(o) } } else if ((o.mesh || o.tileInfo) && !m.hidden.has(o)) { m.hidden.set(o, { mesh: o.mesh, tile: o.tileInfo }); o.mesh = undefined; o.tileInfo = undefined } // (a decal is a mesh with a tile: without its mesh the engine would draw the tile as a flat quad)
    for (const c of o.children as EngineObject3DType[]) setVisible(m, c, on)
  }

  /** Gives every part of a ship its own colour (so a tint never touches a shared one) and lists what a highlight can tint. */
  function mount(obj: GLTFObject | EngineObject3DType, kindOf: (name: string) => 'hull' | 'sails' | 'other'): Mounted {
    const m: Mounted = { obj, tints: [], sails: [], cannons: { '1': [], '-1': [] }, hidden: new WeakMap() }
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
  const gunRows = (who: 'player' | HullKind, vessel: Vessel, facing: 1 | -1) => (who === 'player' ? playerGuns(vessel) : HULLS[who].guns ?? []).filter((q) => Math.sign(q.side) === facing)

  /** The cannons of both sides of a ship, standing on the deck (the model's barrel points along +Z: the gun's yaw turns it). */
  function mountCannons(m: Mounted, who: 'player' | HullKind, vessel: Vessel): void {
    for (const facing of [1, -1] as const) for (let i = gunRows(who, vessel, facing).length; i > 0; i--) {
      const o = new EngineObject3D(vec3(0, PARK.y, 0), cannonEntry.mesh, cannonEntry.texture)
      o.castShadow = true
      o.scale3D = vec3(0.8, 0.8, 0.8)
      const base = new Color(1, 1, 1, 1)
      o.color = base
      m.cannons[String(facing) as '1' | '-1'].push(o)
      m.tints.push({ o, c: base, base: base.copy(), kind: 'other' })
    }
  }
  const allCannons = (m: Mounted): EngineObject3DType[] => [...m.cannons['1'], ...m.cannons['-1']]

  const placeCannons = (m: Mounted, pose: ShipPose, who: 'player' | HullKind, vessel: Vessel, working: { port: number; starboard: number }): void => {
    const k = who === 'player' ? 1 : HULLS[who].scale
    for (const facing of [1, -1] as const) {
      const rows = gunRows(who, vessel, facing), alive = facing === 1 ? working.starboard : working.port
      m.cannons[String(facing) as '1' | '-1'].forEach((o, i) => {
        const g = rows[i]!, p = shipPoint(pose, g.bow * k, g.side * k, g.up * k), out = i >= alive
        o.pos3D = vec3(p.x, p.y, p.z)
        const c = Math.cos(g.yaw), s = Math.sin(g.yaw)
        o.rotation3D = vec3(-pose.pitch * c - pose.roll * s - (out ? 0.55 : 0), pose.heading + Math.PI + g.yaw, -pose.pitch * s + pose.roll * c)
      })
    }
  }

  const burst = (x: number, y: number, z: number, wood: boolean): void => { // (a short burst of ParticleEmitter3D particles, like the palm debris)
    const a = wood ? hsl(0.08, 0.5, 0.35) : hsl(0.11, 0.45, 0.62), b = wood ? hsl(0.07, 0.4, 0.22) : hsl(0.1, 0.4, 0.5), e = wood ? hsl(0.07, 0.4, 0.22, 0) : hsl(0.1, 0.4, 0.55, 0)
    new ParticleEmitter3D(vec3(x, y, z), wood ? 0.8 : 1.4, 0.12, wood ? 160 : 220, wood ? Math.PI : 0.9, undefined, a, b, e, e, wood ? 1.0 : 1.3, wood ? 0.16 : 0.5, wood ? 0.08 : 1.2, wood ? 0.14 : 0.22, 0.96, wood ? -0.009 : -0.0065, 0.3, 0.4)
  }
  const puff = (x: number, y: number, z: number, n: number, spread: number, rise: number, life: number, size: number, grey: number, a = 0.55): void => {
    for (let i = 0; i < n; i++) fx.push({ kind: 'smoke', x: x + (Math.random() - 0.5) * spread, y: y + Math.random() * spread * 0.4, z: z + (Math.random() - 0.5) * spread, vx: (Math.random() - 0.5) * 0.8, vy: rise * (0.6 + Math.random() * 0.8), vz: (Math.random() - 0.5) * 0.8, t: 0, life: life * (0.7 + Math.random() * 0.6), s0: size * 0.5, s1: size * 1.7, col: [grey, grey * 0.97, grey * 0.92], a })
  }
  const flash = (x: number, y: number, z: number, big = 1): void => { fx.push({ kind: 'flash', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.28, s0: 2.4 * big, s1: 5.5 * big, col: [1, 0.78, 0.35], a: 1 }) }
  const sparks = (x: number, y: number, z: number, n: number): void => {
    for (let i = 0; i < n; i++) fx.push({ kind: 'spark', x, y, z, vx: (Math.random() - 0.5) * 9, vy: 2 + Math.random() * 6, vz: (Math.random() - 0.5) * 9, t: 0, life: 0.35 + Math.random() * 0.3, s0: 0.55, s1: 0.1, col: [1, 0.85, 0.45], a: 1 })
  }
  const flame = (x: number, y: number, z: number): void => { fx.push({ kind: 'flash', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.35, s0: 2.2, s1: 3.6, col: [1, 0.5, 0.15], a: 0.9 }) }

  const sinkOf = (id: ShipId): { drop: number; roll: number; pitch: number } => {
    const t = live?.sunk.get(id)
    if (t === undefined || (live?.fixed && id === live.enemyId)) return { drop: 0, roll: 0, pitch: 0 }
    const u = smooth(t / SINK_SECONDS), enemy = id === live!.enemyId
    return { drop: SINK_DROP * u, roll: SINK_ROLL * u * (enemy ? 1 : -1), pitch: SINK_PITCH * u }
  }
  const sunkPose = (p: ShipPose, k: { drop: number; roll: number; pitch: number }): ShipPose => ({ ...p, y: p.y - k.drop, roll: p.roll + k.roll, pitch: p.pitch + k.pitch })
  const hash01 = (a: number, b: number): number => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296 }

  const refreshAnchors = (L: NonNullable<typeof live>): void => {
    const fe = facingSide(L.poses.enemy, L.poses.player) === 'starboard' ? 1 : -1, fp = facingSide(L.poses.player, L.poses.enemy) === 'starboard' ? 1 : -1
    L.enemyAnchors = L.fixed ? L.fixed.anchors(L.poses.player) : partAnchors(L.poses.enemy, L.kind as HullKind, fe)
    L.playerAnchors = partAnchors(L.poses.player, 'player', fp, L.vessel)
  }
  /** The muzzle of a shot (world): the gun `gun` of the shooter on the side of its mount. */
  const muzzle = (L: NonNullable<typeof live>, s: Shot): Vec3 => {
    const byPlayer = s.from === L.playerId
    if (L.fixed && !byPlayer) return L.fixed.muzzle(s.mount, s.gun, L.poses.player)
    const who = byPlayer ? 'player' as const : L.kind as HullKind, pose = byPlayer ? L.poses.player : L.poses.enemy
    const guns = gunAnchors(pose, who, s.mount === 'starboard' ? 1 : -1, L.vessel)
    const g = guns[Math.min(s.gun, guns.length - 1)] ?? pose
    return { x: g.x, y: g.y, z: g.z }
  }
  const targetOf = (L: NonNullable<typeof live>, s: Shot, off: Vec3): Vec3 => {
    const a = (s.to === L.enemyId ? L.enemyAnchors : L.playerAnchors)[s.part], w = L.fixed && s.to === L.enemyId ? 2.2 : 1 // (a miss at the wide base lands wider of it)
    return { x: a.x + off.x * w, y: s.hit ? a.y : deps.groundAt(a.x + off.x * w, a.z + off.z * w) + 0.4, z: a.z + off.z * w }
  }

  return {
    begin(kind, playerShip, player, enemyPose, seed, opts) {
      this.end()
      const fixed = kind === 'base' ? opts?.fixed : undefined
      if (kind === 'base' && !fixed) throw new Error('battle view: the pirate base needs its rig')
      const h = kind === 'base' ? undefined : HULLS[kind], model = h ? deps.shipModels.get(h.model) : undefined
      if (h && !model) throw new Error(`battle view: ship model ${h.model} is not loaded`)
      const pirate = model ? model.createObject(vec3(enemyPose.x, enemyPose.y, enemyPose.z)) as GLTFObject : undefined // (the base is no ship: the view only adds the muzzles, the balls and the effects)
      if (pirate) pirate.rotation3D = vec3(-enemyPose.pitch, enemyPose.heading + Math.PI, enemyPose.roll)
      const enemy: Mounted = pirate ? mount(pirate, partKind) : { obj: playerShip, tints: [], sails: [], cannons: { '1': [], '-1': [] }, hidden: new WeakMap() }, me = mount(playerShip as unknown as GLTFObject, partKind)
      const vessel = opts?.vessel ?? 'ship'
      if (kind !== 'base') mountCannons(enemy, kind, vessel)
      mountCannons(me, 'player', vessel)
      const balls = Array.from({ length: BALLS }, () => { const b = new EngineObject3D(vec3(0, PARK.y, 0), ballEntry.mesh, ballEntry.texture); b.castShadow = true; return b })
      live = {
        kind, fixed, vessel, seed, enemyId: opts?.enemyId ?? 'pir:0', playerId: 'you:0', playerShip, enemy, player: me, balls, pirate,
        poses: { player: { ...player }, enemy: { ...enemyPose } }, enemyAnchors: undefined as never, playerAnchors: undefined as never, focus: undefined, sunk: new Map(), t: 0, flights: new Map(), burnT: 0, looks: {}, marks: pirate && h ? attachDamageMarks(pirate, h.model, seed, opts?.enemyId ?? 'pir:0', deps.damage) : undefined, shown: new Map(),
      }
      refreshAnchors(live)
    },
    setPoses(player, enemyPose) {
      if (!live) return
      live.poses.player = { ...player }; live.poses.enemy = { ...enemyPose }
      refreshAnchors(live)
    },
    anchors: () => live!.enemyAnchors,
    ends: () => { const L = live!; if (L.fixed) return L.fixed.ends(L.poses.player); const k = HULLS[L.kind as HullKind].scale; return [shipPoint(L.poses.enemy, 5.3 * k, 0, 1), shipPoint(L.poses.enemy, -5.3 * k, 0, 1), shipPoint(L.poses.enemy, 0, 0, 8 * k)] },
    update(f, dt, events, aimed, show) {
      if (!live) return
      const L = live
      L.t += dt
      const me = shipOf(f, L.playerId), en = shipOf(f, L.enemyId)
      if (!me || !en) return
      L.looks = show?.looks ?? {}
      const look = (sh: FightShip): ShipLook => L.looks[sh.id] ?? { stats: sh.stats, burning: sh.fire !== undefined } // (Q586: the shown look, older than the rules' while a ball is still on its way)
      const enL = look(en), meL = look(me), enD = damageLook(enL.stats, enL.burning), meD = damageLook(meL.stats, meL.burning)
      L.shown.set(en.id, enD); L.shown.set(me.id, meD)
      for (const e of events) {
        if (e.kind === 'sunk') { if (!(L.fixed && e.ship === L.enemyId)) L.sunk.set(e.ship, 0) } // (the base's walls do not sink: they fall at once, src/main.ts)
        else if (e.kind === 'fired') { // a flash, smoke and the ball's start
          const from = muzzle(L, e.shot), hit = e.shot.hit
          L.flights.set(e.shot, { from, off: hit ? { x: 0, y: 0, z: 0 } : { x: (hash01(L.seed + e.shot.gun, Math.round(e.shot.firedAt * 100)) - 0.5) * 12 + 3, y: 0, z: (hash01(Math.round(e.shot.firedAt * 100), L.seed + 7) - 0.5) * 12 } })
          flash(from.x, from.y, from.z); puff(from.x, from.y + 0.3, from.z, 6, 1.6, 1.4, 1.8, 2.2, 0.82)
        } else if (e.kind === 'landed') {
          const fl = L.flights.get(e.shot), s = e.shot
          L.flights.delete(e.shot)
          const to = targetOf(L, s, fl?.off ?? { x: 0, y: 0, z: 0 })
          if (s.hit) { sparks(to.x, to.y, to.z, 14); puff(to.x, to.y, to.z, 3, 1.2, 1.0, 1.2, 1.6, 0.35); if (s.part !== 'crew') burst(to.x, to.y, to.z, true); if (s.effect === 'sailLost' || s.effect === 'sailTorn') puff(to.x, to.y, to.z, 5, 2.6, 0.5, 1.6, 2.2, 0.92, 0.7) }
          else { burst(to.x, to.y, to.z, false); puff(to.x, to.y + 0.3, to.z, 5, 2.2, 1.3, 1.6, 2.6, 0.72) }
        }
      }
      for (const [id, t] of L.sunk) L.sunk.set(id, t + dt)
      if (en.status === 'sunk' && !L.sunk.has(en.id) && !L.fixed) L.sunk.set(en.id, SINK_SECONDS) // (resumed after the sinking)
      if (me.status === 'sunk' && !L.sunk.has(me.id)) L.sunk.set(me.id, SINK_SECONDS)
      const e = sunkPose(L.poses.enemy, sinkOf(L.enemyId))
      if (L.pirate) { L.pirate.pos3D = vec3(e.x, e.y, e.z); L.pirate.rotation3D = vec3(-e.pitch, e.heading + Math.PI, e.roll) }
      // sails and flags: the sails brace a little and breathe; a lost sail is lowered toward the deck (Q586: squashed down onto its foot; its logo and rips hidden), a torn one hangs darker with rips in it
      const pirate = L.pirate, t = L.t, nodes = (L.fixed ? undefined : MODEL_FOOTPRINTS[HULLS[L.kind as HullKind].model])?.nodes ?? [], pivots = new Map(nodes.map((n) => [n.name, n.t?.[2] ?? 0])), tys = new Map(nodes.map((n) => [n.name, n.t?.[1] ?? 0])), furl = TUNING.battle.look.furl
      pirate?.model.parts.forEach((part, i) => {
        const tt = L.enemy.tints[i], z = nodes[i]?.name === part.name ? (nodes[i]!.t?.[2] ?? 0) : pivots.get(part.name)
        if (!tt || z === undefined || tt.kind === 'hull') return
        const a = part.name.startsWith('sail') ? 0.32 + Math.sin(t * 1.3 + i) * 0.04 : Math.sin(t * 7 + i * 2) * 0.12 + 0.3
        const si = L.enemy.sails.indexOf(tt.o), foot = si >= 0 ? sailFoot(part.name, tys.get(part.name) ?? 0) : undefined, low = si >= 0 && enD.sails[si] === 'lost' && foot !== undefined
        tt.o.rotation3D = vec3(0, a, 0)
        tt.o.scale3D = vec3(1, low ? furl : 1, 1)
        tt.o.pos3D = vec3(-Math.sin(a) * z, low ? foot! * (1 - furl) : 0, z * (1 - Math.cos(a)))
      })
      L.enemy.sails.forEach((o, i) => { for (const c of o.children as EngineObject3DType[]) setVisible(L.enemy, c, enD.sails[i] !== 'lost') })
      L.player.sails.forEach((o, i) => { for (const c of o.children as EngineObject3DType[]) setVisible(L.player, c, meD.sails[i] !== 'lost') }) // (the player's sail is lowered by the rig, src/render/shipView.ts)
      L.marks?.set(enD)
      if (!L.fixed) placeCannons(L.enemy, e, L.kind as HullKind, L.vessel, enL.stats.guns)
      placeCannons(L.player, sunkPose(L.poses.player, sinkOf(L.playerId)), 'player', L.vessel, meL.stats.guns)
      // the highlight: the aimed part pulses warm; the glow draws in `draw`
      const pulse = 0.5 + 0.5 * Math.sin(L.t * 6)
      L.focus = aimed ? { part: aimed, pulse } : undefined
      for (const m of [L.enemy, L.player]) for (const tt of m.tints) tt.c.set(tt.base.r, tt.base.g, tt.base.b, tt.base.a)
      const dim = (m: Mounted, stats: ShipLook['stats']): void => {
        m.sails.forEach((o, i) => { const hp = stats.sailHp[i] ?? 0, tt = m.tints.find((q) => q.o === o); if (tt && hp > 0 && hp < TUNING.battle.sailHp) tt.c.set(tt.base.r * 0.6, tt.base.g * 0.55, tt.base.b * 0.5, tt.base.a) }) // (a torn sail: darker)
        for (const facing of ['1', '-1'] as const) { const alive = facing === '1' ? stats.guns.starboard : stats.guns.port; m.cannons[facing].forEach((o, i) => { if (i >= alive) m.tints.find((q) => q.o === o)?.c.set(0.22, 0.2, 0.2, 1) }) }
      }
      dim(L.enemy, enL.stats); dim(L.player, meL.stats)
      if (aimed) for (const tt of L.enemy.tints) {
        const on = (aimed === 'hull' && tt.kind === 'hull') || (aimed === 'sails' && tt.kind === 'sails') || (aimed === 'gun' && allCannons(L.enemy).includes(tt.o))
        if (on) tt.c.set(tt.base.r * 1.0, tt.base.g * (0.55 + 0.2 * pulse), tt.base.b * 0.25, tt.base.a)
      }
      // the balls in flight: each at its arc point; the pool is BALLS big (more shots in the air than that are not drawn)
      let bi = 0
      for (const s of f.flying) {
        const fl = L.flights.get(s)
        if (!fl) continue
        const u = (f.t - s.firedAt) / Math.max(0.05, s.landsAt - s.firedAt)
        if (u <= 0 || u >= 1 || bi >= L.balls.length) continue
        const p = cannonArc(fl.from, targetOf(L, s, fl.off), u, weaponDef(s.weapon).arcH)
        L.balls[bi++]!.pos3D = vec3(p.x, p.y, p.z)
      }
      if (show?.balls) for (const s of show.balls.shots) { // (Q586: our volley on the show's clock)
        const fl = L.flights.get(s)
        if (!fl) continue
        const u = (show.balls.vt - s.firedAt) / Math.max(0.05, s.landsAt - s.firedAt)
        if (u <= 0 || u >= 1 || bi >= L.balls.length) continue
        const p = cannonArc(fl.from, targetOf(L, s, fl.off), u, weaponDef(s.weapon).arcH)
        L.balls[bi++]!.pos3D = vec3(p.x, p.y, p.z)
      }
      for (; bi < L.balls.length; bi++) L.balls[bi]!.pos3D = vec3(PARK.x, PARK.y, PARK.z)
      // fire: a ship with a hull at 0 burns (flames and smoke over its deck)
      if (dt > 0) {
        L.burnT += dt
        if (L.burnT > 0.12) {
          L.burnT = 0
          for (const [sh, pose, who] of (L.fixed ? [[me, L.poses.player, 'player']] : [[en, e, L.kind as HullKind], [me, L.poses.player, 'player']]) as readonly (readonly [FightShip, ShipPose, HullKind | 'player'])[]) if (look(sh).burning && sh.status === 'in') {
            const k = who === 'player' ? 1 : HULLS[who].scale, p = shipPoint(pose, (Math.random() - 0.5) * 6 * k, (Math.random() - 0.5) * 1.6 * k, 3 * k)
            flame(p.x, p.y, p.z); puff(p.x, p.y + 1, p.z, 1, 1, 2.2, 2.2, 2.4, 0.18, 0.75)
          }
        }
      }
      // the effects age
      for (const x of fx) { x.t += dt; x.x += x.vx * dt; x.y += x.vy * dt; x.z += x.vz * dt; if (x.kind === 'spark') x.vy -= 14 * dt; else if (x.kind === 'smoke') { x.vx *= 0.985; x.vz *= 0.985 } }
      fx = fx.filter((x) => x.t < x.life)
      if (fx.length > 240) fx.splice(0, fx.length - 240)
    },
    actFx(kind) {
      const L = live
      if (!L) return
      const pose = L.poses.player, at = (bow: number, side: number, up: number): Vec3 => shipPoint(pose, bow, side, up)
      // (Q598: bigger and stronger than Q585's first try, and they age at normal speed in the show: TUNING.battle.show.rate.act; still placeholders)
      if (kind === 'brace') for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, p = at(Math.cos(a) * 6, Math.sin(a) * 2.8, 0.4); puff(p.x, p.y, p.z, 2, 1.4, 1.1, 1.9, 3.6, 0.96, 0.9) }
      else if (kind === 'patch') for (const b of [-2.5, 0, 2.5]) { const p = at(b, 1.4, 1.1); sparks(p.x, p.y, p.z, 16); flash(p.x, p.y, p.z, 0.8); burst(p.x, p.y, p.z, true) }
      else if (kind === 'hail') { const p = at(0, 0, 8); flash(p.x, p.y, p.z, 2.6); puff(p.x, p.y, p.z, 9, 2.4, 1, 1.9, 3.6, 0.97, 0.85) }
      else { const p = at(0, 0, 2.5); puff(p.x, p.y, p.z, 14, 3.4, 1.3, 2.2, 4, 0.45, 0.8) }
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
          const g = 0.45 + 0.4 * fo.pulse, fe = facingSide(live.poses.enemy, live.poses.player) === 'starboard' ? 1 : -1
          const kind = live.kind, fixed = live.fixed, mount = fe === 1 ? 'starboard' as const : 'port' as const
          const spots: Vec3[] = fixed ? (fo.part === 'gun' ? [0, 1].map((i) => fixed.muzzle(mount, i, live!.poses.player)) : [live.enemyAnchors[fo.part]]) : fo.part === 'gun' ? gunAnchors(live.poses.enemy, kind as HullKind, fe) : fo.part === 'crew' ? crewOf(kind as HullKind, 'battle', live.seed).map((c) => shipPoint(live!.poses.enemy, c.bow, c.side, c.up + 0.6)) : [live.enemyAnchors[fo.part]]
          const big = fixed ? (fo.part === 'hull' ? 16 : 5) : fo.part === 'hull' ? 7 : fo.part === 'sails' ? 8 : 2.6
          for (const sp of spots) { col.set(1, 0.7, 0.25, g); size.set(big, big); render3D.drawBillboard(pos.set(sp.x, sp.y, sp.z), size, tex, col) }
        }
      } finally { render3D.additive = was }
    },
    crew(f, id) {
      if (!live) return { members: [], pose: { x: 0, z: 0, heading: 0, pitch: 0, roll: 0, y: 0 } }
      const s = live.looks[id]?.stats.crew ?? shipOf(f, id)?.stats.crew ?? 0, sk = sinkOf(id)
      if (id === live.playerId) return { members: vesselClass(live.vessel).crew.slice(0, s), pose: sunkPose(live.poses.player, sk) }
      if (live.fixed) return { members: [], pose: live.poses.enemy }
      return { members: crewOf(live.kind as HullKind, 'battle', live.seed).slice(0, s), pose: sunkPose(live.poses.enemy, sk) }
    },
    sinkOf,
    look: (id) => live?.shown.get(id),
    sunkDone: (id) => (live?.fixed && id === live.enemyId) || (live?.sunk.get(id) ?? 0) >= SINK_SECONDS,
    end() {
      if (!live) return
      for (const m of [live.enemy, live.player]) { for (const tt of m.tints) tt.c.set(tt.base.r, tt.base.g, tt.base.b, tt.base.a); for (const o of m.sails) setVisible(m, o, true); for (const c of allCannons(m)) c.destroy() }
      for (const b of live.balls) b.destroy()
      live.marks?.destroy()
      live.pirate?.destroy()
      live = undefined
      fx = []
    },
  }
}
