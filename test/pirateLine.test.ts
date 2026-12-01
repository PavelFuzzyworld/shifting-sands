// Q518 (Pavel, 2026-11-20): the pirate line that closes the south-west of the world, the NPC boats' ban from the region behind it, and its perpetual dust storm
// (src/sim/pirateLine.ts, src/sim/pirates.ts, src/sim/routes.ts `isOpenBoat`, src/sim/storms.ts `region`).
import { describe, expect, it } from 'vitest'
import { SHIP_LIMIT, HALF, LINE_BAND_BASE, LINE_GEN, lineK, LINE_POLY, LINE_SHIPS, NPC_BUFFER, STORM_EDGE, cutOffRegion, drivableRange, inCutOff, inRegion, lineShips, linePoint, nearestOnLine, regionDepth } from '../src/sim/pirateLine.ts'
import { decodePirates, encodePirates, endEngage, regionHunter, respawnLine, spawnPirates, stepPirates, updateSight, withLine, type PirateCtx } from '../src/sim/pirates.ts'
import { fightTrigger } from '../src/sim/fightSteer.ts'
import { getOutcrops } from '../src/sim/outcrops.ts'
import { getLighthouses } from '../src/sim/lighthouses.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { isOpen, isOpenBoat, pointAt } from '../src/sim/routes.ts'
import { ghostPlan } from '../src/sim/ghost.ts'
import { decodeStorms, encodeStorms, newStorms, stepStorms, stormMarks, stormStrengthAt, stormWallPuffs, withRegion, type Puff } from '../src/sim/storms.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const w = getWorld(1), R = cutOffRegion(1)!
const rock = getOutcrops(1).filter((o) => inRegion(R, o.x, o.z))
const ctxOf = (o: Partial<PirateCtx> = {}): PirateCtx => ({ seed: 1, routes: w.routes, hunt: false, hash: w.hash, ...o })

describe('the pirate line: where it runs', () => {
  it('the world is the one the numbers are written for, and the line has no effect on any other seed', () => {
    expect(HALF).toBe(TUNING.world.size / 2)
    expect(cutOffRegion(2)).toBeUndefined()
    expect(lineShips(2)).toEqual([])
    expect(inCutOff(2, -600, 600)).toBe(false)
  })
  it('it runs from the west rim to the south rim', () => {
    expect(LINE_POLY[0]![0]).toBe(-HALF)
    expect(LINE_POLY[LINE_POLY.length - 1]![1]).toBe(HALF)
    for (const [x, z] of LINE_POLY) { expect(Math.abs(x)).toBeLessThanOrEqual(HALF); expect(Math.abs(z)).toBeLessThanOrEqual(HALF) }
  })
  it('the rock village in the south-west corner is on the cut-off side; every other village, rock village and lighthouse is not', () => {
    expect(rock.length).toBe(1)
    expect(rock[0]!.x).toBeLessThan(-500); expect(rock[0]!.z).toBeGreaterThan(500)
    expect(regionDepth(R, rock[0]!.x, rock[0]!.z)).toBeGreaterThan(100)
    expect(getOutcrops(1).filter((o) => !inRegion(R, o.x, o.z)).length).toBe(getOutcrops(1).length - 1)
    for (const v of placeVillages(1)) expect(inRegion(R, v.cx, v.cz), `village ${v.cx},${v.cz}`).toBe(false)
    for (const l of getLighthouses(1)) expect(inRegion(R, l.x, l.z)).toBe(false)
  })
  it('the line is open water everywhere a ship can sail (4 m of its margins to spare), so the line ships can sail it', () => {
    const [a, b] = drivableRange(R, SHIP_LIMIT)
    expect(a).toBeGreaterThan(0); expect(b).toBeLessThan(R.length)
    for (let s = a; s <= b; s += 4) { const [x, z] = linePoint(R, s); expect(isOpen(1, x, z, -1, -1, -4), `s ${s} (${x.toFixed(0)}, ${z.toFixed(0)})`).toBe(true) }
  })
})

describe('the pirate line: its ships', () => {
  const ships = lineShips(1)
  it('there are enough of them: neighbouring beats are at most `spacing` apart and no point of the line is ever farther than the pirates\' notice range from the ship that covers it (wherever the ships are in their beats)', () => {
    expect(ships.length).toBeGreaterThanOrEqual(3)
    for (let i = 1; i < ships.length; i++) expect(ships[i]!.at - ships[i - 1]!.at).toBeLessThanOrEqual(LINE_SHIPS.spacing + 1e-6)
    for (const s of ships) expect(s.leg.length).toBeCloseTo(LINE_SHIPS.beat, 0)
    const [a, b] = drivableRange(R)
    let worst = 0
    for (let s = a; s <= b; s += 2) {
      const [x, z] = linePoint(R, s)
      let best = Infinity
      for (const sh of ships) { let far = 0; for (let k = 0; k <= 10; k++) { const [bx, bz] = pointAt(sh.leg, (sh.leg.length * k) / 10); far = Math.max(far, Math.hypot(bx - x, bz - z)) } best = Math.min(best, far) }
      worst = Math.max(worst, best)
    }
    expect(worst).toBeLessThanOrEqual(TUNING.pirates.detect)
  })
  it('a world gets them once: ids from LINE_BAND_BASE, pirateLarge, on their own beat; withLine adds only the missing ones', () => {
    const st = spawnPirates(1, w.routes), line = st.ships.filter((p) => p.leg)
    expect(line.map((p) => p.id)).toEqual(ships.map((l) => LINE_BAND_BASE + l.k))
    for (const p of line) { expect(p.hull).toBe('pirateLarge'); expect(p.state).toBe('patrol'); expect(p.route).toBeLessThan(0) }
    const n = st.ships.length
    withLine(st, 1); withLine(st, 1)
    expect(st.ships.length).toBe(n)
    st.ships = st.ships.filter((p) => p.id !== LINE_BAND_BASE + 1)
    withLine(st, 1)
    expect(st.ships.length).toBe(n)
    expect(spawnPirates(1, w.routes).ships.filter((p) => p.hull === 'pirateLarge' && !p.leg)).toEqual([]) // (Q505's large band is still only for a T4)
  })
  it('they patrol their beat and stay on the line (a minute of sailing, nobody in sight)', () => {
    const st = spawnPirates(1, w.routes)
    for (let i = 0; i < 60 * 60; i++) stepPirates(st, ctxOf(), 1 / 60)
    for (const p of st.ships.filter((q) => q.leg)) {
      const near = nearestOnLine(R, p.x, p.z).d
      expect(near, `ship ${p.id}`).toBeLessThan(25)
      expect(p.state).toBe('patrol')
    }
  })
  it('are saved and loaded with the run; a beaten one stays beaten (and is not made again)', () => {
    const st = spawnPirates(1, w.routes)
    const gone = st.ships.find((p) => p.id === LINE_BAND_BASE + 1)!
    endEngage(gone, 'sunk')
    for (let i = 0; i < 300; i++) stepPirates(st, ctxOf(), 1 / 60)
    const back = decodePirates(encodePirates(st), w.routes, 1e5, 1)!
    expect(back).toBeDefined()
    expect(back.ships.length).toBe(st.ships.length)
    const b = back.ships.find((p) => p.id === LINE_BAND_BASE + 1)!
    expect(b.state).toBe('beaten')
    expect(b.leg).toBeDefined()
    expect(back.ships.filter((p) => p.state === 'beaten').length).toBe(1)
    // a save from before the line existed gets it added once
    const old = { ...st, ships: st.ships.filter((p) => !p.leg) }
    expect(decodePirates(encodePirates(old), w.routes, 1e5, 1)!.ships.filter((p) => p.leg).length).toBe(ships.length)
    // without the seed a line band cannot be placed: the save is refused (never half-loaded)
    expect(decodePirates(encodePirates(st), w.routes, 1e5)).toBeUndefined()
  })
  it('how a fight with one ends: sunk, robbed and spared leave a wreck (replaced after lineRespawn s); drawn and won leave it on its beat', () => {
    for (const how of ['sunk', 'robbed', 'spared'] as const) { const p = spawnPirates(1, w.routes).ships.find((q) => q.leg)!; endEngage(p, how); expect(p.state, how).toBe('beaten'); expect(p.timer, how).toBe(TUNING.pirates.lineRespawn) }
    for (const how of ['drawn', 'won', 'escaped'] as const) { const p = spawnPirates(1, w.routes).ships.find((q) => q.leg)!; endEngage(p, how); expect(p.state, how).toBe('patrol') }
  })
})

describe('the pirate line: it meets a vessel that cannot fight; the other bands do not', () => {
  it('with `huntLine` a line ship stalks a player wholly inside the region; the route bands, and a line ship without it, ignore them (Q829: and one outside is not hunted)', () => {
    const sh = lineShips(1)[1]!, [cx, cz] = pointAt(sh.leg, sh.leg.length / 2), L = nearestOnLine(R, cx, cz)
    const spot = (sgn: number): { x: number; z: number; vx: number; vz: number } => { // (about 140 m from the ship, 100 m beside the line, on the side `sgn` (+1 the region's side if the first guess is inside))
      for (const dir of [[1, -1], [-1, 1], [1, 1], [-1, -1]]) { const x = cx + dir[0]! * 100, z = cz + dir[1]! * 100; if (inRegion(R, x, z) === (sgn > 0) && nearestOnLine(R, x, z).d > 40) return { x, z, vx: 0, vz: 0 } }
      throw new Error('no spot')
    }
    expect(L.d).toBeLessThan(5)
    const run = (me: { x: number; z: number; vx: number; vz: number }, o: Partial<PirateCtx>): { line: string; band: string } => {
      const st = spawnPirates(1, w.routes)
      const band = st.ships.find((p) => !p.leg)!, line = st.ships.find((p) => p.id === LINE_BAND_BASE + 1)!
      band.x = me.x + 50; band.z = me.z; line.seenT = band.seenT = 0
      for (let i = 0; i < 5; i++) { line.seenT = band.seenT = 0; stepPirates(st, ctxOf({ player: me, ...o }), 1 / 60) }
      return { line: line.state, band: band.state }
    }
    const inn = spot(1), out = spot(-1)
    expect(Math.hypot(inn.x - cx, inn.z - cz)).toBeLessThan(TUNING.pirates.detect)
    expect(run(inn, { hunt: false, huntLine: true }).line).toBe('stalk')
    expect(run(inn, { hunt: false }).line).toBe('patrol')
    expect(run(inn, { hunt: true }).line).toBe('stalk')
    expect(run(out, { hunt: false, huntLine: true })).toEqual({ line: 'patrol', band: 'patrol' }) // (Q829: in plain sight, outside: left alone)
    expect(run(out, { hunt: true })).toEqual({ line: 'patrol', band: 'stalk' }) // (the route band still stalks)
  })
  it('Q829: grazing the line is not inside: the hull must clear it; and a stalker gives up once the hull straddles the line', () => {
    const sh = lineShips(1)[1]!, [cx, cz] = pointAt(sh.leg, sh.leg.length / 2)
    let inn: { x: number; z: number } | undefined
    for (const dir of [[1, -1], [-1, 1], [1, 1], [-1, -1]]) for (let d = 1; d < 40 && !inn; d += 0.5) { const x = cx + dir[0]! * d, z = cz + dir[1]! * d; if (inRegion(R, x, z) && nearestOnLine(R, x, z).d > 6 && nearestOnLine(R, x, z).d < 9) inn = { x, z } }
    expect(inn).toBeDefined()
    const me = { ...inn!, vx: 0, vz: 0 }, d = nearestOnLine(R, me.x, me.z).d
    const st = spawnPirates(1, w.routes), line = st.ships.find((p) => p.id === LINE_BAND_BASE + 1)!
    for (let i = 0; i < 5; i++) { line.seenT = 0; stepPirates(st, ctxOf({ player: { ...me, r: d - 1 }, hunt: false, huntLine: true }), 1 / 60) }
    expect(line.state).toBe('stalk') // (a hull that clears the line)
    for (let i = 0; i < 5; i++) { line.seenT = 0; stepPirates(st, ctxOf({ player: { ...me, r: d + 1 }, hunt: false, huntLine: true }), 1 / 60) }
    expect(line.state).toBe('patrol') // (the hull now straddles it: the stalker gives up)
    expect(line.hold).toBeGreaterThan(0)
    for (let i = 0; i < 600; i++) { line.seenT = 0; stepPirates(st, ctxOf({ player: { ...me, r: d + 1 }, hunt: false, huntLine: true }), 1 / 60) }
    expect(line.state).toBe('patrol') // (and never stalks again while it straddles)
  })
  it('a pirate in sight shows on the maps by the same rule (line ships included)', () => {
    const st = spawnPirates(1, w.routes), sh = lineShips(1)[0]!, [cx, cz] = pointAt(sh.leg, 50)
    updateSight(st, { x: cx + 80, z: cz - 80 }, () => 0, 0, 1 / 60)
    expect(st.ships.some((p) => p.leg && p.sighted)).toBe(true)
  })
})

describe('the cut-off region: NPC boats keep out', () => {
  it('no trade route (either way) and no ghost haunt enters it', () => {
    for (const r of w.routes) for (const leg of [r.out, r.back]) for (let s = 0; s <= leg.length; s += 8) { const [x, z] = pointAt(leg, s); expect(inCutOff(1, x, z), `route ${r.index} at ${s}`).toBe(false) }
    for (let n = 0; n < 12; n++) { const g = ghostPlan(1, n); for (let s = 0; s <= g.length; s += 10) expect(inCutOff(1, g.x0 + g.dx * s, g.z0 + g.dz * s), `haunt ${n} at ${s}`).toBe(false) }
  })
  it('isOpenBoat says no inside the region (past the buffer) and is isOpen everywhere else; the line itself stays open for its ships', () => {
    const rv = rock[0]!
    expect(isOpenBoat(1, rv.x, rv.z)).toBe(false)
    expect(isOpenBoat(1, -300, 600)).toBe(false) // deep in the region, open ground of the (blocked) basin or not
    for (const [x, z] of [[0, 300], [-40, -192], [480, 346], [300, 0]] as [number, number][]) expect(isOpenBoat(1, x, z)).toBe(isOpen(1, x, z))
    for (const l of lineShips(1)) for (let k = 0; k <= 4; k++) { const [x, z] = pointAt(l.leg, l.leg.length * k / 4); expect(isOpenBoat(1, x, z, -1, -1, -4), `${x},${z}`).toBe(true) }
    const [lx, lz] = linePoint(R, 400), near = nearestOnLine(R, lx, lz)
    expect(near.d).toBeLessThan(1)
    expect(inCutOff(1, lx, lz)).toBe(false)
    expect(NPC_BUFFER).toBeGreaterThan(0)
  })
})

describe('the perpetual storm over the region', () => {
  const rv = rock[0]!
  const live = (): ReturnType<typeof newStorms> => withRegion(newStorms(1), 1)
  it('exists at the start, covers the rock village at full strength, is 0 on the line and outside, and has a soft edge of STORM_EDGE m', () => {
    const st = live()
    expect(stormStrengthAt(st, rv.x, rv.z)).toBe(1)
    expect(stormStrengthAt(st, 0, 300)).toBe(0)
    expect(stormStrengthAt(st, -40, -192)).toBe(0)
    const [lx, lz] = linePoint(R, 400)
    expect(stormStrengthAt(st, lx, lz)).toBeCloseTo(0, 5)
    const n = nearestOnLine(R, lx + 1, lz + 1)
    expect(n.d).toBeGreaterThan(0)
    expect(stormStrengthAt(newStorms(1), rv.x, rv.z)).toBe(0) // (a plain new set has none: a scene asks for it)
    expect(stormStrengthAt(withRegion(newStorms(2), 2), rv.x, rv.z)).toBe(0) // (another seed: none)
    expect(STORM_EDGE).toBeGreaterThan(0)
  })
  it('stays put for hours, is never in the list, never dies and does not stop normal storms from being born', () => {
    const st = live()
    let born = 0
    for (let t = 0; t < 3000; t++) { const ev = stepStorms(st, { wind: { dx: 1, dz: 0 }, player: { x: 300, z: 0 }, spawn: true }, 1); if (ev.born) born++ }
    expect(born).toBeGreaterThanOrEqual(2)
    expect(st.region).toBe(R)
    expect(stormStrengthAt(st, rv.x, rv.z)).toBe(1)
    // and with the player far away (farKill) it is still there
    stepStorms(st, { wind: { dx: 1, dz: 0 }, player: { x: 700, z: -700 }, spawn: false }, 1)
    expect(stormStrengthAt(st, rv.x, rv.z)).toBe(1)
  })
  it('is not saved (it is a fact of the seed): a save and a load bring it back through withRegion', () => {
    const st = live()
    expect(encodeStorms(st)).not.toContain('region')
    const back = decodeStorms(encodeStorms(st))!
    expect(back.region).toBeUndefined()
    expect(stormStrengthAt(withRegion(back, 1), rv.x, rv.z)).toBe(1)
  })
  it('shows on the maps only while its edge is in sight, and its wall is as many puffs as one normal storm', () => {
    const st = live(), [lx, lz] = linePoint(R, 500), near = nearestOnLine(R, lx + 100, lz - 100)
    expect(near.d).toBeGreaterThan(0)
    const out = stormMarks(st, lx + 100, lz - 100, 0)
    expect(out.length).toBe(1)
    expect(out[0]!.pts.length / 2).toBe(R.polygon.length)
    expect(stormMarks(st, 600, -600, 0).length).toBe(0)
    expect(stormMarks(st, rv.x, rv.z, 0).length).toBe(1) // (inside counts)
    const puffs: Puff[] = []
    const n = Math.round(TUNING.storms.wallPuffs)
    expect(stormWallPuffs(st, lx + 100, lz - 100, 0, n, puffs).length).toBeGreaterThanOrEqual(n - Math.round(TUNING.storms.wallRows)) // (whole columns, Q736)
    expect(stormWallPuffs(st, rv.x, rv.z, 0, n, puffs).length).toBe(0) // (inside: no wall)
    expect(stormWallPuffs(st, 700, -700, 0, n, puffs).length).toBe(0) // (too far)
  })
})

describe('the pirate line: beaten ships come back (Pavel 2026-11-20: "an unpassable spot on the map")', () => {
  const sunk = (k = 1) => { const st = spawnPirates(1, w.routes), p = st.ships.find((q) => q.id === LINE_BAND_BASE + k)!; endEngage(p, 'sunk'); return { st, p } }
  const far = { x: 0, z: 0, vx: 0, vz: 0 }
  it('the wreck stays and a fresh ship takes the beat after the delay, one generation up, on the same beat', () => {
    const { st, p } = sunk()
    const n = st.ships.length, dt = 1
    for (let t = 0; t < TUNING.pirates.lineRespawn - 2; t += dt) expect(respawnLine(st, { seed: 1, player: far }, dt)).toBe(0)
    expect(st.ships.length).toBe(n)
    let made = 0
    for (let i = 0; i < 4; i++) made += respawnLine(st, { seed: 1, player: far }, dt)
    expect(made).toBe(1); expect(st.ships.length).toBe(n + 1)
    const q = st.ships.at(-1)!
    expect(q.id).toBe(p.id + LINE_GEN); expect(lineK(q.id)).toBe(1); expect(q.state).toBe('patrol'); expect(q.hull).toBe('pirateLarge'); expect(q.leg).toBe(p.leg); expect(q.fights).toBe(0); expect(q.cargo).toBe(true)
    expect(p.state).toBe('beaten') // (the wreck stays, salvageable once)
    for (let i = 0; i < 400; i++) respawnLine(st, { seed: 1, player: far }, dt)
    expect(st.ships.length).toBe(n + 1) // (once)
    withLine(st, 1); expect(st.ships.length).toBe(n + 1)
  })
  it('never in view: it waits while the spawn point is within 1.5 x sight of the player, and comes the moment it is out of it', () => {
    const { st, p } = sunk(), [x, z] = pointAt(p.leg!, p.leg!.length / 2 + 16) // (beside the wreck, which lies at the middle)
    const n = st.ships.length, clear = TUNING.pirates.sight * 1.5
    for (let i = 0; i < 200; i++) respawnLine(st, { seed: 1, player: { x: x + clear - 5, z, vx: 0, vz: 0 } }, 1)
    expect(st.ships.length).toBe(n)
    expect(respawnLine(st, { seed: 1, player: { x: x + clear + 5, z, vx: 0, vz: 0 } }, 1)).toBe(1)
  })
  it('a second ship beaten later comes back later: each wreck has its own timer; the second generation can fall and come back too', () => {
    const { st } = sunk()
    for (let i = 0; i < 130; i++) respawnLine(st, { seed: 1, player: far }, 1)
    const gen2 = st.ships.find((q) => q.id === LINE_BAND_BASE + 1 + LINE_GEN)!
    endEngage(gen2, 'robbed')
    expect(gen2.timer).toBe(TUNING.pirates.lineRespawn)
    for (let i = 0; i < 130; i++) respawnLine(st, { seed: 1, player: far }, 1)
    expect(st.ships.filter((q) => lineK(q.id) === 1 && q.state !== 'beaten').map((q) => q.id)).toEqual([LINE_BAND_BASE + 1 + 2 * LINE_GEN])
    expect(st.ships.filter((q) => lineK(q.id) === 1).length).toBe(3)
  })
  it('the countdown runs in stepPirates (live time) and survives a save and a reload, wreck and fresh ship alike', () => {
    const { st, p } = sunk()
    for (let i = 0; i < 60 * 30; i++) stepPirates(st, ctxOf({ player: far }), 1 / 60)
    expect(p.timer).toBeCloseTo(TUNING.pirates.lineRespawn - 30, 0)
    const back = decodePirates(encodePirates(st), w.routes, 1e5, 1)!
    const wreck = back.ships.find((q) => q.id === p.id)!
    expect(wreck.state).toBe('beaten'); expect(wreck.timer).toBeCloseTo(p.timer, 1); expect(back.ships.length).toBe(st.ships.length)
    for (let i = 0; i < 60 * 95; i++) stepPirates(back, ctxOf({ player: far }), 1 / 60)
    const fresh = back.ships.find((q) => q.id === p.id + LINE_GEN)!
    expect(fresh).toBeDefined()
    const again = decodePirates(encodePirates(back), w.routes, 1e5, 1)! // (a second-generation ship loads: its id maps to its beat)
    expect(again.ships.find((q) => q.id === p.id + LINE_GEN)?.leg).toBeDefined(); expect(again.ships.length).toBe(back.ships.length)
    expect(withLine(again, 1).ships.length).toBe(again.ships.length)
  })
  it('a wreck saved from before (timer 0) is replaced once the spawn point is out of view', () => {
    const { st, p } = sunk(); p.timer = 0
    expect(respawnLine(st, { seed: 1, player: far }, 0)).toBe(1)
  })
})

describe('the pirate line: it hunts a vessel inside the cut-off region, unseen', () => {
  const inside = (k: number, d: number): { x: number; z: number; vx: number; vz: number } => {
    const sh = lineShips(1)[k]!, [cx, cz] = pointAt(sh.leg, sh.leg.length / 2), s = nearestOnLine(R, cx, cz)
    for (const sgn of [1, -1]) for (const dir of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = cx + dir[0]! * d * sgn, z = cz + dir[1]! * d * sgn; if (inRegion(R, x, z) && nearestOnLine(R, x, z).d > d * 0.7 && s) return { x, z, vx: 0, vz: 0 } }
    throw new Error('no spot inside')
  }
  const hunt = { hunt: false, huntLine: true }
  it('the nearest line ship is the hunter, with no sight and at any range; outside the region there is none', () => {
    const st = spawnPirates(1, w.routes), me = inside(3, 120)
    expect(inRegion(R, me.x, me.z)).toBe(true)
    for (const p of st.ships) p.seenT = Infinity // (nobody is in sight)
    const h = regionHunter(st, ctxOf({ player: me, ...hunt }))!
    const nearest = st.ships.filter((p) => p.leg).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]!
    expect(h).toBe(nearest)
    stepPirates(st, ctxOf({ player: me, ...hunt }), 1 / 60)
    expect(h.state).toBe('stalk')
    expect(st.ships.filter((p) => p.leg && p.state === 'stalk').length).toBe(1) // (only the nearest)
    expect(regionHunter(st, ctxOf({ player: { x: 0, z: 0, vx: 0, vz: 0 }, ...hunt }))).toBeUndefined() // (the world's centre)
  })
  it('the hunter keeps stalking beyond the lose range and the stalk time while the vessel stays inside; it needs the pirates to be allowed to hunt', () => {
    const st = spawnPirates(1, w.routes), me = inside(3, 120)
    for (const p of st.ships) p.seenT = Infinity
    const h = regionHunter(st, ctxOf({ player: me, ...hunt }))!
    for (let i = 0; i < 60 * (TUNING.pirates.stalkMax + 20); i++) { me.x += 0; stepPirates(st, ctxOf({ player: me, ...hunt }), 1 / 60); if (h.state !== 'stalk') break }
    expect(h.state).toBe('stalk')
    expect(regionHunter(st, ctxOf({ player: me, hunt: false, huntLine: false }))).toBeUndefined() // (peace, a menu, a dock: nobody hunts)
  })
  it('it returns to its beat after the vessel leaves the region (the normal give-up rules apply again)', () => {
    const st = spawnPirates(1, w.routes), me = inside(3, 120)
    for (const p of st.ships) p.seenT = Infinity
    const h = regionHunter(st, ctxOf({ player: me, ...hunt }))!
    stepPirates(st, ctxOf({ player: me, ...hunt }), 1 / 60)
    const out = { x: me.x * 0, z: 0, vx: 0, vz: 0 } // (the world's centre: far outside, far beyond `lose`)
    for (let i = 0; i < 60 * 3; i++) stepPirates(st, ctxOf({ player: out, ...hunt }), 1 / 60)
    expect(h.state).toBe('patrol')
  })
  it('a line ship that has caught a vessel inside needs no sight to start the fight; the other bands still do', () => {
    const st = spawnPirates(1, w.routes), p = st.ships.find((q) => q.id === LINE_BAND_BASE + 1)!, band = st.ships.find((q) => !q.leg)!
    for (const q of [p, band]) { q.state = 'stalk'; q.hold = 0; q.seenT = Infinity; q.x = 0; q.z = 0 }
    expect(fightTrigger(st, { x: 10, z: 0 }).map((q) => q.id)).toEqual([p.id])
  })
  it('the normal bands are unchanged: out of the region only sight and `detect` start a stalk', () => {
    const st = spawnPirates(1, w.routes), sh = lineShips(1)[1]!, [cx, cz] = pointAt(sh.leg, sh.leg.length / 2)
    const me = { x: cx + 100, z: cz - 100, vx: 0, vz: 0 }
    expect(inRegion(R, me.x, me.z)).toBe(false)
    for (const p of st.ships) p.seenT = Infinity
    for (let i = 0; i < 10; i++) stepPirates(st, ctxOf({ player: me, ...hunt }), 1 / 60)
    expect(st.ships.filter((p) => p.state === 'stalk').length).toBe(0) // (unseen: nothing stalks)
  })
})

describe('the region hunter reaches a vessel deep inside the region (review 2026-11-20)', () => {
  it.each([60, 120, 170])('a still sailboat about %i m deep is met by the line', (depth) => {
    const st = spawnPirates(1, w.routes)
    const sh = lineShips(1)[2]!, [cx, cz] = pointAt(sh.leg, sh.leg.length / 2)
    let me: { x: number; z: number; vx: number; vz: number } | undefined
    for (let a = 0; a < 64 && !me; a++) {
      const x = cx + Math.cos(a / 10) * depth * 1.2, z = cz + Math.sin(a / 10) * depth * 1.2
      if (inRegion(R, x, z) && Math.abs(regionDepth(R, x, z) - depth) < depth * 0.4) me = { x, z, vx: 0, vz: 0 }
    }
    expect(me).toBeDefined()
    for (const p of st.ships) p.seenT = Infinity
    const ctx = ctxOf({ player: me, hunt: false, huntLine: true })
    let caught = -1
    for (let i = 0; i < 60 * 120; i++) { stepPirates(st, ctx, 1 / 60); if (fightTrigger(st, me!).length) { caught = i / 60; break } }
    expect(caught).toBeGreaterThanOrEqual(0)
  })
})
