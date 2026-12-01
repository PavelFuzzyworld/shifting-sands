// Q316 step 1: the vessel SURVEY (measure only; nothing here changes a simulation). It runs the real traffic, skiffs, trains (+ runners) and the ghost headless, wired like src/main.ts, and counts
// EPISODES (a vessel going from clear to overlapping by more than 0.3 m) per vessel kind: (a) a hull circle in a SOLID (walls, towers, houses, piers and docks, rocks / mesas, rifts, props: the same
// collision data the player's ship uses, as test/vesselSolids.test.ts); (b) two vessels' hulls overlapping (traders, liners, skiffs, runners, the train cars' discs) and each of them against the player's ship
// parked off the home berth. Per episode: where (nearest village + metres, or the coordinates), how deep, how long, whether a player would see it (within 170 m of a village centre, or within 450 m of the
// parked player = the train viewRange). Prints tables; skipped unless SURVEY=1 (it takes minutes): SURVEY=1 npx vitest run test/vesselSurvey.test.ts. SURVEY_SEEDS=1,2,3 / SURVEY_SECS=600 / SURVEY_MODES=mid,after,afterAll
// / SURVEY_TXT=file.txt (the tables, appended: vitest may swallow console output) / SURVEY_OUT=file.json (all the episodes). See docs/develop.md, "Vessel survey".
import { describe, it } from 'vitest'
import { appendFileSync, writeFileSync } from 'node:fs'
import { getWorld, villageNames } from '../src/sim/world.ts'
import { makeTrainCtx, solidsNear } from '../src/sim/trainWorld.ts'
import { buried, chained, type Collider } from '../src/sim/collision.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import type { HullKind } from '../src/sim/hulls.ts'
import { newTrains, stepTrains, runnerPoses, trainDiscs, RUNNER_HULL } from '../src/sim/trains.ts'
import { anchoredLiners, hullColliders, spawnTraffic, stepTraffic } from '../src/sim/traffic.ts'
import { fillSkiffs, stepSkiffs, type BigShip } from '../src/sim/skiffs.ts'
import { newGhostState, stepGhost, ghostView } from '../src/sim/ghost.ts'
import { daylightAt } from '../src/sim/daylight.ts'
import { skiffCount, tradersPerRoute } from '../src/sim/worldLife.ts'
import { TUNING } from '../src/sim/tuning.ts'

const ON = !!process.env.SURVEY && process.env.SURVEY !== '0'
const SEEDS = (process.env.SURVEY_SEEDS ?? '1,2,3,4,5,6').split(',').map(Number)
const SECS = Number(process.env.SURVEY_SECS ?? 600)
const MODES = (process.env.SURVEY_MODES ?? 'mid,after,afterAll').split(',')
const TOL = 0.3, FRAME = 1 / 60, VILLAGE_VIEW = 170, PLAYER_VIEW = TUNING.trains.viewRange
type Circle = { x: number; z: number; r: number }
interface Episode { mode: string; seed: number; kind: string; against: string; t: number; secs: number; depth: number; x: number; z: number; place: string; near: boolean; seen: boolean; state: string }
interface Open { start: number; depth: number; ticks: number; x: number; z: number; against: string; state: string; dPlayer: number }

const KINDS = ['runner', 'trader', 'liner', 'skiff', 'ghost', 'train'] as const
const MODE_INFO: Record<string, string> = { mid: 'base standing, all docks built (skiffs ' + TUNING.skiffs.count + ', 2/route), player parked at home', after: 'after the base falls (skiffs ' + skiffCount(1, true) + ', ' + (tradersPerRoute(true) ?? '-') + ' traders/route), player parked at home', afterAll: 'as "after", but every trader stepped in full everywhere (no coarse stepping: the whole fleet is "watched")' }

function survey(mode: string, seed: number, out: Episode[], vessels: Record<string, { ticks: number; hours: number }>): void {
  const w = getWorld(seed)
  setPads(w.pads)
  try {
    const safe = mode !== 'mid', ctx = makeTrainCtx(w), hash = chained(w.hash, ctx.tileHash), perRoute = tradersPerRoute(safe)
    const tr = spawnTraffic(seed, w.routes, undefined, perRoute), trains = newTrains(ctx), names = villageNames(seed, w.villages.length), v0 = w.villages[0]!.village
    const player = { x: v0.berth.x + v0.harbor[0] * 60, z: v0.berth.z + v0.harbor[1] * 60, vx: 0, vz: 0 }
    const playerCircles = hullColliders({ x: player.x, z: player.z, heading: 0, vx: 0, vz: 0 }, 'sailboat', false)
    const g = (x: number, z: number): number => heightAt(seed, x, z)
    let discs: ReturnType<typeof trainDiscs> = [], runners = runnerPoses(trains)
    const bigShips = (): BigShip[] => tr.ships.map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz, moving: t.behaviour !== 'berthed' }))
    const sctx = (): Parameters<typeof stepSkiffs>[1] => ({ seed, villages: w.villages.map((v) => v.village), islands: w.islands, bigShips: bigShips(), player, hash, tick: tr.tick, trains: discs, runners, count: safe ? skiffCount(1, true) : undefined })
    const anch: Collider[] = [], sk = fillSkiffs(seed, sctx())
    const ghost = newGhostState(); let night = 0; for (let t = 0; t < TUNING.day.length; t += 1) if (daylightAt(t).night > 0.95) { night = t; break }
    const lbl = (x: number, z: number): string => { let bi = 0, bd = Infinity; w.villages.forEach((v, i) => { const d = Math.hypot(v.village.cx - x, v.village.cz - z); if (d < bd) { bd = d; bi = i } }); return `${names[bi]} ${Math.round(bd)} m` + (bd > VILLAGE_VIEW ? ` (${Math.round(x)}, ${Math.round(z)})` : '') }
    const nearVillage = (x: number, z: number): boolean => w.villages.some((v) => Math.hypot(v.village.cx - x, v.village.cz - z) <= VILLAGE_VIEW)
    const open = new Map<string, Open>(), cur = new Set<string>()
    const hit = (id: string, kind: string, against: string, depth: number, x: number, z: number, state: string, t: number): void => {
      const key = `${mode}|${id}|${against}`; cur.add(key)
      const o = open.get(key)
      if (o) { o.ticks++; if (depth > o.depth) { o.depth = depth; o.x = x; o.z = z; o.state = state; o.dPlayer = Math.hypot(x - player.x, z - player.z) } }
      else open.set(key, { start: t, depth, ticks: 1, x, z, against, state, dPlayer: Math.hypot(x - player.x, z - player.z) })
      void kind
    }
    const kindOf = new Map<string, string>()
    const finish = (key: string, o: Open): void => {
      const kind = kindOf.get(key.split('|')[1]!) ?? '?', against = o.against
      out.push({ mode, seed, kind, against, t: o.start, secs: o.ticks * FRAME, depth: o.depth, x: o.x, z: o.z, place: lbl(o.x, o.z), near: nearVillage(o.x, o.z), seen: nearVillage(o.x, o.z) || o.dPlayer <= PLAYER_VIEW, state: o.state })
    }
    for (let i = 0; i < SECS * 60; i++) {
      const t = i / 60
      ctx.viewer = player; ctx.anchored = process.env.SURVEY_NOANCH ? undefined : anchoredLiners(tr, w.routes, anch) // (as main.ts: the trains steer round the liners at anchor)
      stepTrains(trains, ctx, FRAME)
      discs = trainDiscs(trains, player.x, player.z, TUNING.traffic.fullRange + 150); runners = runnerPoses(trains)
      stepTraffic(tr, { seed, routes: w.routes, player: mode === 'afterAll' ? undefined : player, hash, skiffs: sk.skiffs, runners, trains: discs }, FRAME)
      stepSkiffs(sk, sctx(), FRAME)
      stepGhost(ghost, seed, night, FRAME, player)
      cur.clear()
      // all vessels this tick: id, kind, hull circles, state
      const all: { id: string; kind: string; hull: HullKind; cs: Collider[]; state: string }[] = []
      for (const s of tr.ships) { const k = w.routes[s.route]?.kind === 'liner' ? 'liner' : 'trader'; all.push({ id: `t${s.id}`, kind: k, hull: s.hull, cs: hullColliders(s, s.hull), state: s.behaviour }) }
      for (const s of sk.skiffs) all.push({ id: `s${s.id}`, kind: 'skiff', hull: s.hull, cs: hullColliders(s, s.hull), state: String((s as { state?: string }).state ?? '') })
      for (const r of runners) all.push({ id: r.id, kind: 'runner', hull: RUNNER_HULL, cs: hullColliders(r, RUNNER_HULL), state: '' })
      const gv = ghostView(ghost, seed, 1, player); if (gv) all.push({ id: 'ghost', kind: 'ghost', hull: 'ghost', cs: hullColliders({ x: gv.x, z: gv.z, heading: gv.heading, vx: 0, vz: 0 }, 'ghost'), state: 'haunt' })
      for (const a of all) { kindOf.set(a.id, a.kind); vessels[a.kind] = vessels[a.kind] ?? { ticks: 0, hours: 0 }; vessels[a.kind]!.ticks++ }
      for (const a of all) {
        let depth = 0, hx = 0, hz = 0, what = ''
        for (const c of a.cs) for (const s of solidsNear(ctx, c.x, c.z, c.r + 1)) {
          if (buried(s as never, g, s.x, s.z)) continue
          const d = c.r + s.r - Math.hypot(s.x - c.x, s.z - c.z)
          if (d > depth) { depth = d; hx = c.x; hz = c.z; what = (s as { kind?: string }).kind ?? 'solid' }
        }
        if (depth > TOL) hit(a.id, a.kind, `solid:${what}`, depth, hx, hz, a.state, t)
      }
      const circ: { id: string; cs: Circle[]; state: string }[] = all.map((a) => ({ id: a.id, cs: a.cs, state: a.state }))
      for (let a = 0; a < circ.length; a++) {
        const A = circ[a]!, kA = all[a]!
        if (kA.kind === 'ghost') continue
        for (let b = a + 1; b < circ.length; b++) {
          const B = circ[b]!, kB = all[b]!
          if (kB.kind === 'ghost') continue
          let depth = 0, hx = 0, hz = 0
          for (const c of A.cs) for (const d of B.cs) { const q = c.r + d.r - Math.hypot(c.x - d.x, c.z - d.z); if (q > depth) { depth = q; hx = c.x; hz = c.z } }
          if (depth > TOL) { hit(A.id, kA.kind, `ship:${kB.kind}:${B.id}`, depth, hx, hz, A.state, t); kindOf.set(A.id, kA.kind) }
        }
        let depth = 0, hx = 0, hz = 0
        for (const c of A.cs) for (const d of playerCircles) { const q = c.r + d.r - Math.hypot(c.x - d.x, c.z - d.z); if (q > depth) { depth = q; hx = c.x; hz = c.z } }
        if (depth > TOL) hit(A.id, kA.kind, 'player', depth, hx, hz, A.state, t)
      }
      for (const d of discs) { // the train cars as one-circle vessels: a ship against a car (trains never yield)
        for (const a of all) { if (a.kind === 'ghost') continue; let depth = 0, hx = 0, hz = 0; for (const c of a.cs) { const q = c.r + d.r - Math.hypot(c.x - d.x, c.z - d.z); if (q > depth) { depth = q; hx = c.x; hz = c.z } } if (depth > TOL) hit(a.id, a.kind, 'train', depth, hx, hz, a.state, t) }
      }
      for (const [key, o] of open) if (!cur.has(key)) { finish(key, o); open.delete(key) }
    }
    for (const [key, o] of open) finish(key, o)
    for (const k of Object.keys(vessels)) vessels[k]!.hours = vessels[k]!.ticks / 60 / 3600
  } finally { setPads([]) }
}

const pct = (xs: number[], p: number): number => xs.length ? xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]! : 0
function report(mode: string, eps: Episode[], simHours: number, vesselHours: Record<string, { hours: number }>): string {
  const lines = [`\n=== ${mode}: ${MODE_INFO[mode]} ; seeds ${SEEDS.join(',')} x ${SECS} s = ${simHours.toFixed(2)} sim hours ===`]
  const head = 'kind     against      episodes /h(sim)  seen/h  worstDepth  medDepth  medSecs  maxSecs  typical place'
  lines.push(head)
  for (const kind of KINDS) for (const group of ['solid', 'ship', 'player', 'train']) {
    const es = eps.filter((e) => e.kind === kind && e.against.split(':')[0] === group)
    if (!es.length) continue
    const seen = es.filter((e) => e.seen)
    const places = new Map<string, number>(); for (const e of es) { const k = e.against.startsWith('solid') ? e.against.slice(6) + ' @ ' + e.place.replace(/ \(.*\)/, '').replace(/ \d+ m/, '') : e.against.split(':').slice(0, 2).join(':') + ' @ ' + e.place.replace(/ \(.*\)/, '').replace(/ \d+ m/, ''); places.set(k, (places.get(k) ?? 0) + 1) }
    const top = [...places].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, n]) => `${k} x${n}`).join('; ')
    lines.push(`${kind.padEnd(8)} ${group.padEnd(10)} ${String(es.length).padStart(8)} ${(es.length / simHours).toFixed(1).padStart(8)} ${(seen.length / simHours).toFixed(1).padStart(7)} ${Math.max(...es.map((e) => e.depth)).toFixed(2).padStart(10)} m ${pct(es.map((e) => e.depth), 0.5).toFixed(2).padStart(7)} m ${pct(es.map((e) => e.secs), 0.5).toFixed(1).padStart(7)} ${Math.max(...es.map((e) => e.secs)).toFixed(1).padStart(8)}  ${top}`)
  }
  lines.push('(vessel-hours: ' + KINDS.map((k) => `${k} ${(vesselHours[k]?.hours ?? 0).toFixed(1)}`).join(', ') + ')')
  const worst = eps.filter((e) => e.seen).sort((a, b) => b.depth - a.depth).slice(0, 8)
  lines.push('worst SEEN episodes (seed, t, kind vs against, depth, secs, where, state):')
  for (const e of worst) lines.push(`  seed ${e.seed} t=${e.t.toFixed(0)}s ${e.kind} vs ${e.against} depth ${e.depth.toFixed(2)} m, ${e.secs.toFixed(1)} s at ${e.place} [${e.state}] xz=(${e.x.toFixed(0)}, ${e.z.toFixed(0)})`)
  return lines.join('\n')
}

describe.skipIf(!ON)('vessel survey (Q316 step 1; SURVEY=1)', () => {
  for (const mode of MODES) {
    it(`${mode}`, () => {
      const eps: Episode[] = [], vh: Record<string, { ticks: number; hours: number }> = {}
      for (const seed of SEEDS) survey(mode, seed, eps, vh)
      const text = report(mode, eps, SEEDS.length * SECS / 3600, vh)
      console.log(text)
      if (process.env.SURVEY_TXT) appendFileSync(process.env.SURVEY_TXT, text + '\n')
      if (process.env.SURVEY_OUT) writeFileSync(process.env.SURVEY_OUT.replace(/(\.json)?$/, `-${mode}.json`), JSON.stringify(eps, null, 1))
    }, 3600000)
  }
})
