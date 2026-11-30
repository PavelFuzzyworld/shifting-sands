// Q794 S3 (Pavel 2026-11-29: "south-west region is the only one with a small and a large pirate ship, everywhere else is perfectly safe for everyone now"): the pirates after the pirate base is destroyed.
// Everything else leaves out of view (`retireOthers`), one SMALL and one LARGE pirate patrol the south-west region (`syncAfter`), a sunk or robbed one comes back out of view (`respawnAfter`), the pair saves in the named key.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AFTER_BASE, AFTER_GENERATIONS, afterGen, afterId, afterRoute, afterSlot, isAfterBand, isNamedBand, NAMED_BASE, NAMED_COUNT } from '../src/sim/namedIds.ts'
import { afterHaunt, afterShips, decodeNamed, emptyNamedBook, encodeNamed, namedHaunts, syncAfter, syncNamed } from '../src/sim/namedPirates.ts'
import { cutOffRegion, inRegion, isLineBand, LINE_BAND_BASE, regionDepth } from '../src/sim/pirateLine.ts'
import { LARGE_BAND_ID, afterFromRow, afterShip, pirateRow, respawnAfter, decodePirates, encodePirates, endEngage, retireOthers, spawnPirates, stepPirates, stripHulk, withBands, withLine, type PirateCtx, type Pirates } from '../src/sim/pirates.ts'
import { isOpenSteer } from '../src/sim/openSteer.ts'
import { pointAt } from '../src/sim/routes.ts'
import { SCENES, namedSpot, scenePirates } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const w = getWorld(1), R = cutOffRegion(1)!, FAR = { x: 0, z: -600, vx: 0, vz: 0 }, CLEAR = TUNING.named.appearClear * TUNING.pirates.sight
const ctxOf = (o: Partial<PirateCtx> = {}): PirateCtx => ({ seed: 1, routes: w.routes, hunt: false, hash: w.hash, noLine: true, after: true, player: FAR, ...o })
/** A world as it stands the moment the base falls: the bands, the line, the large band and the three named ships. */
function fullWorld(): Pirates {
  const st = spawnPirates(1, w.routes)
  st.ships.push(...spawnPirates(1, w.routes).ships.slice(0, 0))
  syncNamed(st, 1, emptyNamedBook(), true, undefined)
  const big = spawnPirates(1, w.routes).ships[0]!; st.ships.push({ ...big, id: LARGE_BAND_ID, hull: 'pirateLarge', route: 1 })
  return st
}
/** A point farther than the appear distance (and some) from every ship of `st`. */
function farFrom(st: Pirates): { x: number; z: number; vx: number; vz: number } {
  for (const x of [700, -700, 0]) for (const z of [700, -700, 0]) if (st.ships.every((p) => Math.hypot(p.x - x, p.z - z) > CLEAR + 80)) return { x, z, vx: 0, vz: 0 }
  throw new Error('no far point')
}
const run = (st: Pirates, ticks: number, ctx: PirateCtx, dt = 1 / 60): void => { for (let i = 0; i < ticks; i++) stepPirates(st, ctx, dt) }
const living = (st: Pirates): number[] => st.ships.filter((p) => p.state !== 'beaten').map((p) => p.id).sort((a, b) => a - b)
const ids = (...a: number[]): number[] => a.sort((x, y) => x - y)

describe('the ids of the pair', () => {
  it('slots and generations: small = slot 0, large = slot 1, below the line and clear of every other band id', () => {
    expect(afterId(0, 0)).toBe(AFTER_BASE); expect(afterId(1, 0)).toBe(AFTER_BASE + 1); expect(afterId(1, 3)).toBe(AFTER_BASE + 7)
    for (const [slot, gen] of [[0, 0], [1, 0], [0, 5], [1, 399]] as const) { const id = afterId(slot, gen); expect(afterSlot(id)).toBe(slot); expect(afterGen(id)).toBe(gen); expect(isAfterBand(id)).toBe(true); expect(isLineBand(id)).toBe(false); expect(isNamedBand(id)).toBe(false) }
    expect(AFTER_GENERATIONS).toBe(400); expect(isAfterBand(afterId(1, 399) + 1)).toBe(false); expect(isAfterBand(LINE_BAND_BASE)).toBe(false)
    for (const id of [0, 1, 2, 1000, NAMED_BASE, NAMED_BASE + NAMED_COUNT - 1]) expect(isAfterBand(id)).toBe(false)
    expect(afterRoute(0)).toBe(-200); expect(afterRoute(1)).toBe(-201)
  })
})

describe('where the pair patrols', () => {
  it('seed 1: two different beats inside the south-west region, on open water; a seed with no region has none', () => {
    const a = afterHaunt(1, 0)!, b = afterHaunt(1, 1)!
    expect(a).toBeDefined(); expect(b).toBeDefined(); expect(a.k).not.toBe(b.k)
    for (const h of [a, b]) for (let s = 0; s <= h.leg.length; s += 10) { const [x, z] = pointAt(h.leg, s); expect(inRegion(R, x, z)).toBe(true); expect(regionDepth(R, x, z)).toBeGreaterThan(0); expect(isOpenSteer(1, x, z, -1, -1, TUNING.named.openSlack)).toBe(true) }
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(TUNING.named.apart)
    expect(afterHaunt(2, 0)).toBeUndefined(); expect(afterHaunt(2, 1)).toBeUndefined()
    const none: Pirates = { ships: [], warned: [], tick: 0 }
    syncAfter(none, 2, true, undefined); expect(none.ships.length).toBe(0)
  })
  it('syncAfter places one small and one large, never in view, once each; off takes the living out and leaves wrecks', () => {
    const st: Pirates = { ships: [], warned: [], tick: 0 }, h = afterHaunt(1, 0)!
    expect(syncAfter(st, 1, true, { x: h.x + 100, z: h.z }).added).toEqual([]) // (both beats are in view: they wait)
    expect(syncAfter(st, 1, true, FAR).added).toEqual([afterId(0, 0), afterId(1, 0)])
    expect(syncAfter(st, 1, true, FAR).added).toEqual([])
    expect(st.ships.map((p) => p.hull).sort()).toEqual(['pirateLarge', 'pirateSmall'])
    for (const p of st.ships) { expect(inRegion(R, p.x, p.z)).toBe(true); expect(p.route).toBe(afterRoute(afterSlot(p.id))); expect(p.leg).toBeDefined() }
    endEngage(st.ships[0]!, 'sunk')
    const other = st.ships[1]!.id
    expect(syncAfter(st, 1, false, FAR).removed).toEqual([other]); expect(st.ships.map((p) => p.state)).toEqual(['beaten'])
    expect(syncAfter(st, 1, true, FAR).added.length).toBe(1) // (the slot of the wreck is refilled by respawnAfter, not here)
  })
})

describe('everyone else leaves', () => {
  it('with the player far, only the pair (and wrecks) remain after stepping; none comes back', () => {
    const st = fullWorld()
    const wreck = st.ships.find((p) => p.id === 0)!; endEngage(wreck, 'sunk')
    const before = living(st); expect(before.some((id) => id < 1000)).toBe(true); expect(before).toContain(LARGE_BAND_ID); expect(before.some(isLineBand)).toBe(true); expect(before.some(isNamedBand)).toBe(true)
    const far = farFrom(st)
    for (let i = 0; i < 40; i++) { syncAfter(st, 1, true, far); stepPirates(st, ctxOf({ player: far }), 1 / 60) } // (a named ship on a haunt keeps the pair's beat taken until it has left; tick > sightEvery: the sight rule has had its look; seenT is Infinity: nobody is in view)
    expect(living(st)).toEqual([afterId(0, 0), afterId(1, 0)])
    expect(st.ships.some((p) => p.id === 0 && p.state === 'beaten')).toBe(true)
    for (let i = 0; i < 600; i++) { syncAfter(st, 1, true, far); stepPirates(st, ctxOf({ player: far }), 1) } // (and nothing returns: no respawn of the line, the bands or their hulks)
    expect(living(st)).toEqual([afterId(0, 0), afterId(1, 0)])
  })
  it('a band in sight stays (it flees) until it has been unseen for a while, and never vanishes inside the appear distance', () => {
    const st = fullWorld(), band = st.ships.find((p) => p.id === 1)!, near = { x: band.x + 100, z: band.z, vx: 0, vz: 0 }
    run(st, 40, ctxOf({ player: near }))
    expect(st.ships).toContain(band); expect(band.state).toBe('fled')
    band.seenT = 100 // (long unseen, but the player is within 1.5 x sight)
    run(st, 5, ctxOf({ player: near })); expect(st.ships).toContain(band)
    run(st, 5, ctxOf({ player: { x: band.x + CLEAR + 50, z: band.z, vx: 0, vz: 0 } })); expect(st.ships).not.toContain(band) // (unseen and beyond the appear distance: gone)
  })
  it('an engaged ship is never taken out; after the fight it leaves', () => {
    const st = fullWorld(), band = st.ships.find((p) => p.id === 2)!
    band.state = 'engage'; band.seenT = 100
    run(st, 40, ctxOf()); expect(st.ships).toContain(band)
    endEngage(band, 'drawn'); band.seenT = 100
    run(st, 5, ctxOf()); expect(st.ships).not.toContain(band)
  })
  it('retireOthers: only a pair member is spared; the hulk of a robbed band stays a hulk (no respawn after the base)', () => {
    const st = fullWorld(); const band = st.ships.find((p) => p.id === 0)!
    endEngage(band, 'robbed'); stripHulk(band)
    run(st, 60, ctxOf(), 1); run(st, 1000, ctxOf(), 1)
    expect(band.state).toBe('beaten'); expect(band.hulk).toBe(true); expect(st.ships.filter((p) => p.state !== 'beaten').every((p) => isAfterBand(p.id))).toBe(true)
    expect(retireOthers({ ships: [], warned: [], tick: 100 })).toBe(0)
  })
})

const pair = (): Pirates => { const st: Pirates = { ships: [], warned: [], tick: 0 }; syncAfter(st, 1, true, FAR); return st }
describe('the pair hunts and comes back', () => {
  it('a vessel inside the region within sight is stalked (armed: hunt; the sailboat: huntLine); the same vessel outside the region is not', () => {
    const st = pair(), p = st.ships.find((q) => afterSlot(q.id) === 0)!
    const inside = (() => { for (let r = 60; r < 200; r += 20) for (let a = 0; a < 6.3; a += 0.3) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (inRegion(R, x, z)) return { x, z, vx: 0, vz: 0 } } return undefined })()
    const outside = (() => { for (let r = 60; r < 400; r += 20) for (let a = 0; a < 6.3; a += 0.3) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!inRegion(R, x, z) && Math.hypot(x - p.x, z - p.z) < TUNING.pirates.detect) return { x, z, vx: 0, vz: 0 } } return undefined })()
    expect(inside).toBeDefined()
    for (const o of [{ hunt: true }, { hunt: false, huntLine: true }]) {
      p.state = 'patrol'; p.hold = 0; p.spotT = 0
      stepPirates(st, ctxOf({ ...o, player: inside }), 1 / 60); expect(p.state).toBe('stalk')
    }
    if (outside) { p.state = 'patrol'; p.hold = 0; p.spotT = 0; stepPirates(st, ctxOf({ hunt: true, huntLine: true, player: outside }), 1 / 60); expect(p.state).toBe('patrol') }
    p.state = 'patrol'; p.hold = 0; p.spotT = 0
    stepPirates(st, ctxOf({ hunt: false, huntLine: false, player: inside }), 1 / 60); expect(p.state).toBe('patrol') // (the dinghy / a vessel with no hull)
  })
  it('sunk: the wreck stays, the next ship of the slot takes its beat after the hulk respawn time, out of view only', () => {
    const st = pair(), p = st.ships.find((q) => afterSlot(q.id) === 1)!
    endEngage(p, 'sunk'); expect(p.state).toBe('beaten'); expect(p.timer).toBe(TUNING.pirates.hulkRespawn)
    run(st, 400, ctxOf(), 1); expect(living(st)).toEqual([afterId(0, 0)]) // (not yet)
    const near = { x: p.x + 50, z: p.z, vx: 0, vz: 0 }
    run(st, 600, ctxOf({ player: near }), 1); expect(living(st)).toEqual([afterId(0, 0)]) // (due, but the beat is in view: it waits)
    run(st, 5, ctxOf(), 1)
    expect(living(st)).toEqual([afterId(0, 0), afterId(1, 1)]); expect(st.ships).toContain(p) // (the wreck stays)
    expect(st.ships.find((q) => q.id === afterId(1, 1))!.hull).toBe('pirateLarge')
    run(st, 1200, ctxOf(), 1); expect(st.ships.filter((q) => afterSlot(q.id) === 1).length).toBe(2) // (once)
  })
  it('robbed (the hulk): the same, and a sunk small one too; the second generation can fall and be replaced again', () => {
    const st = pair(), s = st.ships.find((q) => afterSlot(q.id) === 0)!
    endEngage(s, 'robbed'); stripHulk(s); expect(s.timer).toBe(TUNING.pirates.hulkRespawn)
    run(st, 905, ctxOf(), 1); expect(living(st)).toEqual(ids(afterId(0, 1), afterId(1, 0)))
    const g1 = st.ships.find((q) => q.id === afterId(0, 1))!; endEngage(g1, 'sunk'); run(st, 905, ctxOf(), 1)
    expect(living(st)).toEqual(ids(afterId(0, 2), afterId(1, 0)))
    expect(afterShips(st).length).toBe(4)
  })
  it('syncAfter does not add a second ship while a wreck waits for its replacement', () => {
    const st = pair(); endEngage(st.ships[0]!, 'sunk')
    expect(syncAfter(st, 1, true, FAR).added).toEqual([]); expect(st.ships.length).toBe(2)
  })
})

describe('saving and loading', () => {
  it('the main pirates save has no pair and no named ship (older builds read it): it reads back, and with the base down the living bands are dropped, wrecks stay', () => {
    const st = fullWorld(); syncAfter(st, 1, true, FAR)
    const text = encodePirates(st), rows = (JSON.parse(text) as unknown[]).slice(2) as number[][]
    expect(rows.some((r) => isAfterBand(r[0]!) || isNamedBand(r[0]!))).toBe(false)
    expect(decodePirates(text, w.routes, 1000, 1)).toBeDefined()
    endEngage(st.ships.find((p) => p.id === 0)!, 'sunk')
    const gone = decodePirates(encodePirates(st), w.routes, 1000, 1, false, false)!
    expect(gone.ships.filter((p) => p.state !== 'beaten')).toEqual([]); expect(gone.ships.some((p) => p.id === 0 && p.state === 'beaten')).toBe(true)
    expect(spawnPirates(1, w.routes, false, false).ships).toEqual([])
    expect(decodePirates(encodePirates(st), w.routes, 1000, 1, true, true)!.ships.some((p) => p.id === 1 && p.state !== 'beaten')).toBe(true) // (base standing: as before)
  })
  it('the pair rides in the named key: it round-trips, a wreck keeps its timer, and the living ones load only while the base is down', () => {
    const st = pair(), small = st.ships.find((q) => afterSlot(q.id) === 0)!, large = st.ships.find((q) => afterSlot(q.id) === 1)!
    endEngage(large, 'sunk'); large.timer = 321; large.sunkSand = 12.3
    const sx = small.x
    const text = encodeNamed(emptyNamedBook(), st), on = decodeNamed(text, 1, 1000, true), off = decodeNamed(text, 1, 1000, false)
    expect(on.ships.map((p) => p.id).sort()).toEqual([afterId(0, 0), afterId(1, 0)]); expect(on.ships.find((p) => p.id === afterId(0, 0))!.x).toBeCloseTo(sx, 1)
    const wr = on.ships.find((p) => p.id === afterId(1, 0))!; expect(wr.state).toBe('beaten'); expect(wr.timer).toBe(321); expect(wr.sunkSand).toBeCloseTo(12.3, 1)
    expect(off.ships.map((p) => p.id)).toEqual([afterId(1, 0)]) // (the wreck stays, the living small ship is dropped)
    expect(decodeNamed(text.replace(`${AFTER_BASE},`, '1299,'), 1, 1000, true).ships.length).toBe(1) // (a row of an id that does not fit its beat is dropped alone)
  })
  it('a named ship alive in a save is dropped when the base is down (no bounty: it was never sunk); a sunk one stays a wreck and its bounty is still owed', () => {
    const st: Pirates = { ships: [], warned: [], tick: 0 }; syncNamed(st, 1, emptyNamedBook(), true, undefined)
    endEngage(st.ships[0]!, 'sunk')
    const book = { seen: [0, 1], taken: [0], paid: [] as number[] }
    const l = decodeNamed(encodeNamed(book, st), 1, 1000, true)
    expect(l.ships.map((p) => p.id)).toEqual([NAMED_BASE]); expect(l.book.taken).toEqual([0]); expect(l.ships[0]!.state).toBe('beaten')
    expect(decodeNamed(encodeNamed(book, st), 1, 1000, false).ships.length).toBe(3)
  })
})

describe('the dev toggle back', () => {
  it('withBands brings the bands back (not twice, not over a wreck), withLine the line; a seed with no route has none', () => {
    const st = spawnPirates(1, w.routes, false, false); expect(st.ships.length).toBe(0)
    endEngage(withBands(st, 1, w.routes).ships[0]!, 'sunk')
    const n = st.ships.length; expect(n).toBe(spawnPirates(1, w.routes, false).ships.length)
    withBands(st, 1, w.routes); expect(st.ships.length).toBe(n)
    withLine(st, 1); expect(st.ships.filter((p) => isLineBand(p.id)).length).toBeGreaterThan(0)
  })
})

describe('the test scenes', () => {
  it('after-base shows the small ship, after-base-large the large one, each beside its beat, the player in open water in sight', () => {
    for (const [name, hull, slot] of [['after-base', 'pirateSmall', 0], ['after-base-large', 'pirateLarge', 1]] as const) {
      const sc = SCENES.find((s) => s.name === name)!, ps = scenePirates(sc, w.routes), pl = namedSpot(sc)
      expect(sc.after).toBe(true); expect(ps.ships.map((p) => p.id)).toEqual([afterId(0, 0), afterId(1, 0)])
      expect(ps.ships.find((p) => afterSlot(p.id) === slot)!.hull).toBe(hull)
      expect(isOpenSteer(1, pl.x, pl.z, -1, -1, 0)).toBe(true)
      expect(Math.hypot(pl.x - afterHaunt(1, slot)!.x, pl.z - afterHaunt(1, slot)!.z)).toBeLessThan(160)
    }
  })
  it('the haunts are those of the named search (a named-scene test and this one agree)', () => { expect(namedHaunts(1).length).toBe(3) })
})

describe('review fixes', () => {
  it('a fleeing pair ship stays in the region even when the flee point lies outside it', () => {
    const st = pair(), p = st.ships.find((q) => afterSlot(q.id) === 0)!
    let pl: { x: number; z: number; vx: number; vz: number } | undefined
    for (let r = 20; r < 120 && !pl; r += 10) for (let a = 0; a < 6.3 && !pl; a += 0.2) {
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, fx = p.x - Math.cos(a) * 150, fz = p.z - Math.sin(a) * 150
      if (!inRegion(R, fx, fz)) pl = { x, z, vx: 0, vz: 0 }
    }
    expect(pl).toBeDefined()
    p.state = 'fled'; p.timer = 1000
    for (let i = 0; i < 1200; i++) { stepPirates(st, ctxOf({ player: pl }), 1 / 60); expect(inRegion(R, p.x, p.z)).toBe(true) }
  })
  it('generation cap: the last generation is not replaced; a row of the wrong hull for its slot is refused', () => {
    const st: Pirates = { ships: [], warned: [], tick: 0 }, h = afterHaunt(1, 0)!, last = afterShip(afterId(0, 399), h.leg)
    endEngage(last, 'sunk'); last.timer = 0; st.ships.push(last)
    expect(respawnAfter(st, { player: FAR }, 1)).toBe(0); expect(st.ships.length).toBe(1)
    const row = pirateRow(afterShip(afterId(1, 5), afterHaunt(1, 1)!.leg))
    expect(afterFromRow(row, afterHaunt(1, 1)!.leg, afterId(1, 5), 1000)).toBeDefined()
    expect(afterFromRow([afterId(0, 5), ...row.slice(1)], h.leg, afterId(0, 5), 1000)).toBeUndefined()
  })
  it('syncAfter puts a new ship beside a wreck or another ship, not on it', () => {
    const st: Pirates = { ships: [], warned: [], tick: 0 }, h = afterHaunt(1, 0)!, w0 = afterShip(afterId(0, 0), h.leg)
    endEngage(w0, 'sunk'); st.ships.push(w0)
    const other = afterShip(afterId(1, 7), afterHaunt(1, 1)!.leg); st.ships.push(other) // (a ship of slot 1 already there: slot 1 is not refilled)
    expect(syncAfter(st, 1, true, FAR).added).toEqual([])
  })
  it('on / off / on through stepPirates with a wreck and a living replacement', () => {
    const st = pair()
    endEngage(st.ships.find((q) => afterSlot(q.id) === 0)!, 'sunk')
    run(st, 905, ctxOf(), 1); expect(living(st)).toEqual(ids(afterId(0, 1), afterId(1, 0)))
    syncAfter(st, 1, false, FAR); expect(living(st)).toEqual([]); expect(st.ships.filter((p) => p.state === 'beaten').length).toBe(1)
    syncAfter(st, 1, true, FAR); expect(living(st)).toEqual([afterId(1, 0)]) // (slot 1 has no ship at all: placed; slot 0 has a wreck: respawnAfter refills it)
    run(st, 5, ctxOf(), 1); expect(living(st)).toEqual(ids(afterId(0, 1), afterId(1, 0)))
  })
  it('main.ts wiring', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(main).toContain('if (!baseDown(storyFlags)) { withBands(pirates, world.seed, world.routes); if (!lineGoneNow()) withLine(pirates, world.seed) }')
    expect(main).toContain('if (!after) syncNamed(pirates')
    expect(main).toContain('if (!SCENE && !UTOPIA && !after) syncLargeBand(')
    expect(main).toMatch(/after, seed: SEED/)
    expect(main).toContain('if (isNamedBand(q.id)) { if (!baseDown(storyFlags)) seeNamedShip(q); continue }')
    expect(main).toContain('...(baseDown(storyFlags) ? [] : namedQuestRows(')
    expect(main).toContain('if (baseDown(storyFlags) && !isAfterBand(q.id)) continue')
    expect(main).toContain('(isAfterBand(q.id) && hasHull(playerVessel))')
  })
})
