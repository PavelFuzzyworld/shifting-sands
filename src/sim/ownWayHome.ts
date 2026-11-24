// Q550 (Pavel 2026-11-21): travellers who stepped off at a village that is not their home "find their own way home". The world gets them there for real (NPCs are simulated agents,
// not functions of the clock): someone waiting at a village boards a BERTHED trade ship whose next leg is a step toward home on the trade-route graph, rides it, changes ships at the villages
// between, and counts as home on arrival. No route home yet: they wait. Pure: no engine, no DOM; src/main.ts steps it once per traffic sub-step and does what follows from the events (lists, News, toast).
// Traffic is read only (src/sim/traffic.ts is not touched: the soak tests depend on it). Liners never carry anybody; there is no seat limit (decisions.md Q550).
import { stream } from './rng.ts'
import type { Route } from './routes.ts'
import { strandSpot, type Riding, type Stray, type Waiting } from './scatter.ts'
import { originOf, type Trader } from './traffic.ts'

/** The village a ship on `leg` of `route` sails to. */
export const destOfLeg = (route: Route, leg: 'out' | 'back'): number => (leg === 'out' ? route.to : route.from)

/** The part of a trader this module reads. */
export type RideShip = Pick<Trader, 'id' | 'route' | 'leg' | 'behaviour'>
type Dormant = ((r: Route) => boolean) | undefined

/** The village to sail to first from `from` on the shortest way home over the non-dormant trade routes (both directions; cost = leg length; ties go to the lower village index, then the lower route index: deterministic), or undefined when there is no route home (or `from` is home). */
export function nextHop(routes: readonly Route[], dormant: Dormant, from: number, home: number): number | undefined {
  if (from === home) return undefined
  const dist = new Map<number, number>([[from, 0]]), first = new Map<number, number>(), done = new Set<number>()
  for (;;) {
    let u = -1, best = Infinity
    for (const [v, d] of dist) if (!done.has(v) && (d < best || (d === best && v < u))) { u = v; best = d }
    if (u < 0) return undefined
    if (u === home) return first.get(u)
    done.add(u)
    for (const r of routes) {
      if (r.kind !== 'trade' || dormant?.(r)) continue
      const v = r.from === u ? r.to : r.to === u ? r.from : -1
      if (v < 0 || done.has(v)) continue
      const d = best + (r.from === u ? r.out.length : r.back.length), old = dist.get(v)
      if (old === undefined || d < old) { dist.set(v, d); first.set(v, u === from ? v : first.get(u)!) }
    }
  }
}
/** Does `ship` lie berthed at village `vi`, ready to leave on a trade leg? (A liner at its anchorage never counts.) */
export const berthedFor = (ship: RideShip, routes: readonly Route[], vi: number): boolean => {
  const r = routes[ship.route]
  return ship.behaviour === 'berthed' && !!r && r.kind === 'trade' && originOf(r, ship.leg) === vi
}

export type RideEvent =
  | { type: 'boarded'; id: number; ship: number; from: number; to: number }
  | { type: 'arrived'; id: number; vi: number } // stepped off at a village that is not home: waits there again (or boards on at once)
  | { type: 'home'; id: number; vi: number }
export interface RideResult { waiting: Waiting[]; riding: Riding[]; events: RideEvent[] }

/** One step of the people finding their own way home. Riders first: a rider whose ship is gone (or is on another route now) steps off at the village it was bound for; one whose ship lies berthed at that village steps off too (home: an event; else waiting there). Then everybody waiting boards the first berthed ship at their village whose leg ends at the next hop toward home. `homeOf(id)` = the traveller's village. Pure: returns new lists (the same arrays when nothing changed). */
export function stepRiders(waiting: readonly Waiting[], riding: readonly Riding[], ships: readonly RideShip[], routes: readonly Route[], dormant: Dormant, homeOf: (id: number) => number): RideResult {
  if (!waiting.length && !riding.length) return { waiting: waiting as Waiting[], riding: riding as Riding[], events: [] }
  const events: RideEvent[] = [], nowWaiting: Waiting[] = [...waiting], nowRiding: Riding[] = []
  const arrive = (id: number, vi: number): void => {
    if (vi === homeOf(id)) events.push({ type: 'home', id, vi })
    else { nowWaiting.push({ id, vi }); events.push({ type: 'arrived', id, vi }) }
  }
  for (const r of riding) {
    const ship = ships.find((s) => s.id === r.ship)
    if (!ship || ship.route !== r.route) arrive(r.id, r.to) // (the ship vanished, e.g. its route went dormant: they are put ashore where it was bound)
    else if (berthedFor(ship, routes, r.to)) arrive(r.id, r.to)
    else nowRiding.push(r)
  }
  const hops = new Map<number, number | undefined>()
  const hopOf = (vi: number, home: number): number | undefined => { const k = vi * 1000 + home; if (!hops.has(k)) hops.set(k, nextHop(routes, dormant, vi, home)); return hops.get(k) }
  const stay: Waiting[] = []
  for (const w of nowWaiting) {
    if (w.tv) { stay.push(w); continue } // (Q621: in the travelling pool, src/sim/folk.ts)
    const home = homeOf(w.id)
    if (w.vi === home) { events.push({ type: 'home', id: w.id, vi: w.vi }); continue } // (waiting at their own village: home)
    const ship = ships.find((s) => berthedFor(s, routes, w.vi))
    const want = ship ? hopOf(w.vi, home) : undefined
    const ride = want === undefined ? undefined : ships.find((s) => berthedFor(s, routes, w.vi) && destOfLeg(routes[s.route]!, s.leg) === want)
    if (ride) { nowRiding.push({ id: w.id, ship: ride.id, route: ride.route, from: w.vi, to: want! }); events.push({ type: 'boarded', id: w.id, ship: ride.id, from: w.vi, to: want! }) }
    else stay.push(w)
  }
  return { waiting: stay, riding: nowRiding, events }
}

/** The riders of ship `shipId`, stranded where it was attacked (x, z): each gets a new camp on open ground like a scattered person (`strandSpot`, deterministic per person); nobody with no spot to be stranded at is home. Built for the day traders can be attacked (Q502) and not wired yet. */
export function strandRiders(seed: number, riding: readonly Riding[], shipId: number, x: number, z: number, taken: readonly { x: number; z: number }[] = []): { strays: Stray[]; home: number[]; riding: Riding[] } {
  const out = { strays: [] as Stray[], home: [] as number[], riding: riding.filter((r) => r.ship !== shipId) }
  const spots = [...taken]
  for (const r of riding) {
    if (r.ship !== shipId) continue
    const spot = strandSpot(seed, x, z, stream(seed, `strandRider:${r.id}`), spots)
    if (spot) { spots.push(spot); out.strays.push({ id: r.id, ...spot }) } else out.home.push(r.id)
  }
  return out
}

/** Where a rider stands on a trader's deck (ship-local metres, clear of the hull's own crew), by hull; the k-th rider of a ship takes spot k (then they wrap). Heights are the main deck's, judged by eye. */
export const RIDER_SPOTS: Record<string, readonly { bow: number; side: number; up: number; yaw: number }[]> = {
  cargoA: [{ bow: 0, side: 0.9, up: 1.66, yaw: 0.4 }, { bow: -1.2, side: -0.9, up: 1.66, yaw: -0.4 }, { bow: -2.4, side: 0.9, up: 1.66, yaw: 0 }, { bow: -3.4, side: -0.9, up: 1.66, yaw: 0.3 }],
  cargoB: [{ bow: 0, side: 0.9, up: 1.66, yaw: 0.4 }, { bow: -1.2, side: -0.9, up: 1.66, yaw: -0.4 }, { bow: -2.4, side: 0.9, up: 1.66, yaw: 0 }, { bow: -3.4, side: -0.9, up: 1.66, yaw: 0.3 }],
  tow: [{ bow: 4.2, side: 0.8, up: 1.74, yaw: 0.3 }, { bow: 4.2, side: -0.8, up: 1.74, yaw: -0.3 }, { bow: -4.4, side: 0.9, up: 1.74, yaw: 0 }],
  tug: [{ bow: 0, side: 0.8, up: 1.6, yaw: 0.3 }, { bow: -1.4, side: -0.8, up: 1.6, yaw: -0.3 }, { bow: 1.2, side: -0.8, up: 1.6, yaw: 0 }],
}
export const riderSpot = (hull: string, k: number): { bow: number; side: number; up: number; yaw: number } | undefined => { const l = RIDER_SPOTS[hull]; return l ? l[k % l.length] : undefined }
