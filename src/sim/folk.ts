// Q621 (Pavel 2026-11-23, "merge the pools: yes please"): ONE pool of travelling people. Two populations used to travel apart: the pool's six anonymous villagers (src/sim/trains.ts: waiting at a village,
// aboard a runner, hopping to a train, aboard it) and the Q550 travellers the player rescued (src/sim/ownWayHome.ts: waiting at a village, aboard a berthed trade ship). Now both use BOTH networks:
//  - `stepFolk`: a person of the pool waiting at a village boards a berthed trade ship whose leg is the next hop of the shortest way to where they want to go (the same `nextHop` / `berthedFor` as Q550),
//    rides it (loc 4: `tr` = the ship, `rt` its route, `hv` the village it is bound for) and steps off where it berths: at the village they wanted they pick a place they have not been at lately
//    (`wander`: nobody settles); elsewhere they wait for the next leg, by runner and train or by trade ship.
//  - `syncFolk`: a Q550 traveller with NO trade route home from where they wait (the way Q550 left them waiting for good) is handed to the pool as a Person with `site` (their id) and `dest` = their
//    home: they take runners and trains like the villagers. The scatter list keeps their entry (`Waiting.tv`, so the Logbook, the maps and the camps know them) with `vi` = where they last waited and
//    `mv` while they are on the move. When a route home opens (or they wait at a village that has one) they are handed back to Q550's own riding; at home they leave the pool: `home` is the list
//    of arrivals, which src/main.ts handles like Q550's own (News, owed reward: src/sim/ownReward.ts).
// Pure and deterministic: no engine, no DOM, no Math.random.
import { hashString } from './rng.ts'
import type { Route } from './routes.ts'
import type { Waiting } from './scatter.ts'
import { berthedFor, destOfLeg, nextHop, type RideShip } from './ownWayHome.ts'
import { wander, type Person } from './trains.ts'

type Dormant = ((r: Route) => boolean) | undefined

/** A person comes off a trade ship (or its ship vanished) at village `vi`. */
function land(p: Person, vi: number, villages: number): void {
  p.loc = 0; p.at = vi; p.tr = 0; p.to = 0; p.d = 0; p.t = 0
  delete p.rt; delete p.hv
  if (p.site === undefined && p.dest === vi) p.dest = wander(p, villages)
}

/** One step of the pool's use of the trade ships (see the top). Mutates `pass`; returns whether anybody boarded or landed. */
export function stepFolk(pass: Person[], ships: readonly RideShip[], routes: readonly Route[], dormant: Dormant, villages: number): boolean {
  let changed = false
  const hops = new Map<number, number | undefined>()
  const hopOf = (vi: number, to: number): number | undefined => { const k = vi * 1000 + to; if (!hops.has(k)) hops.set(k, nextHop(routes, dormant, vi, to)); return hops.get(k) }
  for (const p of pass) {
    if (p.loc === 4) {
      const ship = ships.find((s) => s.id === p.tr)
      if (!ship || ship.route !== p.rt || berthedFor(ship, routes, p.hv ?? -1)) { land(p, p.hv ?? p.at, villages); changed = true }
      continue
    }
    if (p.loc !== 0 || p.site !== undefined || p.dest === p.at) continue // (the travellers of the Q550 pool board in syncFolk's hand-back and in ownWayHome.stepRiders)
    const here = ships.find((s) => berthedFor(s, routes, p.at))
    if (!here) continue
    const want = hopOf(p.at, p.dest)
    const ride = want === undefined ? undefined : ships.find((s) => berthedFor(s, routes, p.at) && destOfLeg(routes[s.route]!, s.leg) === want)
    if (!ride) continue
    p.loc = 4; p.tr = ride.id; p.rt = ride.route; p.hv = want!; p.d = 0; p.t = 0; changed = true
  }
  return changed
}

/** After a load (the trains and the scatter lists are saved at different times): who of the pool is on the move and where the others wait, from the pool itself, so the first frame draws nobody twice and counts nobody waiting who is aboard a runner. Mutates the entries of `waiting`. */
export function markMoving(pass: readonly Person[], waiting: readonly Waiting[]): void {
  for (const w of waiting) {
    if (!w.tv) continue
    const p = pass.find((q) => q.site === w.id)
    if (!p) continue
    w.mv = p.loc !== 0
    if (p.loc === 0) w.vi = p.at
  }
}

export interface FolkIo {
  homeOf: (id: number) => number
  modelOf: (id: number) => string | undefined
  /** Is there a trade route from village `vi` toward `home` (Q550's `nextHop`)? */
  hasHop: (vi: number, home: number) => boolean
}
export interface FolkSync { waiting: Waiting[]; home: { id: number; vi: number }[]; changed: boolean }

/** The two lists agree again (see the top): hands over travellers with no trade route home, hands back those with one, lets the pool's `site` people go home, and marks who is on the move. Mutates `pass` and the entries of `waiting`; returns the (possibly new) waiting list and who got home. */
export function syncFolk(pass: Person[], waiting: readonly Waiting[], io: FolkIo): FolkSync {
  const home: { id: number; vi: number }[] = [], out: Waiting[] = []
  let changed = false
  const person = (id: number): Person | undefined => pass.find((p) => p.site === id)
  const drop = (p: Person): void => { pass.splice(pass.indexOf(p), 1) }
  const make = (id: number, vi: number, model: string): void => {
    pass.push({ loc: 0, at: vi, dest: io.homeOf(id), tr: 0, to: 0, d: 0, t: 0, rng: (hashString(`rails:site:${id}`) | 1) >>> 0, model, site: id })
  }
  for (const w of waiting) {
    const h = io.homeOf(w.id), p = person(w.id)
    if (!w.tv) {
      const model = io.modelOf(w.id)
      if (w.vi !== h && model && !io.hasHop(w.vi, h)) { if (p) drop(p); make(w.id, w.vi, model); out.push({ id: w.id, vi: w.vi, tv: true }); changed = true } else out.push(w)
      continue
    }
    const model = io.modelOf(w.id)
    if (!p) { if (model) { make(w.id, w.vi, model); w.mv = false; out.push(w) } else { out.push({ id: w.id, vi: w.vi }); changed = true } continue } // (a saved pool entry whose person is gone, e.g. the trains were saved earlier: back at the village they last waited at)
    if (p.loc !== 0) { if (!w.mv) { w.mv = true; changed = true } out.push(w); continue }
    if (p.at === h) { drop(p); home.push({ id: w.id, vi: p.at }); changed = true; continue }
    if (io.hasHop(p.at, h)) { drop(p); out.push({ id: w.id, vi: p.at }); changed = true; continue } // (a route home opened, or they waited where one starts: Q550's own riding takes them)
    if (w.mv || w.vi !== p.at) { w.mv = false; w.vi = p.at; changed = true }
    out.push(w)
  }
  for (const p of [...pass]) if (p.site !== undefined && !out.some((w) => w.tv && w.id === p.site)) { drop(p); changed = true } // (nobody of the pool without an entry: they are home, aboard the player's ship or lost)
  return { waiting: changed ? out : (waiting as Waiting[]), home, changed }
}
