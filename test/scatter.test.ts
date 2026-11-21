// Q395: the people a lost fight scatters (src/sim/scatter.ts): deterministic, the chance of being picked up, where they end up (home / another village / the desert), never in a solid, the save.
import { describe, expect, it } from 'vitest'
import { PLAYER_CREW } from '../src/sim/crew.ts'
import { isOpen } from '../src/sim/routes.ts'
import { CREW_SITE_BASE, applyScatter, crewAboard, crewSite, crewSites, decodeScatter, emptyScatter, encodeScatter, isCrewSite, scatterPeople, strandSpot, strayedSite, waitingAt, type ScatterInput } from '../src/sim/scatter.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { mulberry32 } from '../src/sim/rng.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const SEED = 7
const world = getWorld(SEED)
const spawn = { x: world.villages[0]!.village.cx + 400, z: world.villages[0]!.village.cz }
const sites = strandedSites(SEED)
const input = (over: Partial<ScatterInput> = {}): ScatterInput => ({
  x: spawn.x, z: spawn.z, crew: PLAYER_CREW.map((m) => m.index), travellers: sites.slice(0, 4).map((s) => ({ id: s.id, home: s.home })), places: [0, 1, 2], ...over,
})

describe('scatterPeople', () => {
  it('is deterministic: the same seed, loss counter and people give the same result', () => {
    expect(scatterPeople(SEED, 3, input())).toEqual(scatterPeople(SEED, 3, input()))
    expect(JSON.stringify(scatterPeople(SEED, 3, input()))).not.toBe(JSON.stringify(scatterPeople(SEED, 4, input())))
  })

  it('puts everyone somewhere, once: crew and travellers are each picked up, home, or stranded', () => {
    for (let f = 0; f < 20; f++) {
      const r = scatterPeople(SEED, f, input())
      expect(r.crewOut.map((c) => c.idx).sort()).toEqual([0, 1, 2])
      const trav = [...r.strays.map((s) => s.id), ...r.waiting.map((w) => w.id), ...r.home].sort((a, b) => a - b)
      expect(trav).toEqual(input().travellers.map((t) => t.id).sort((a, b) => a - b))
      expect(r.pickedUp + r.lost).toBe(3 + 4)
      expect(r.lost).toBe(r.crewOut.filter((c) => c.desert).length + r.strays.length)
    }
  })

  it('about TUNING.pirates.scatter.pickedUp of the people were picked up', () => {
    let picked = 0, total = 0
    for (let f = 0; f < 400; f++) { const r = scatterPeople(SEED, f, input()); picked += r.pickedUp; total += r.pickedUp + r.lost }
    expect(picked / total).toBeGreaterThan(TUNING.pirates.scatter.pickedUp - 0.06)
    expect(picked / total).toBeLessThan(TUNING.pirates.scatter.pickedUp + 0.06)
  })

  it('a traveller is sometimes taken home, sometimes waits at another village (never their own: that is home), a crew member only waits at a given place', () => {
    let home = 0, waiting = 0
    const places = new Set<number>()
    for (let f = 0; f < 500; f++) {
      const r = scatterPeople(SEED, f, input())
      home += r.home.length; waiting += r.waiting.length
      for (const w of r.waiting) { expect(input().places).toContain(w.vi); expect(sites[w.id]!.home).not.toBe(w.vi); places.add(w.vi) }
      for (const c of r.crewOut) if (c.vi !== undefined) expect(input().places).toContain(c.vi)
    }
    expect(home).toBeGreaterThan(0); expect(waiting).toBeGreaterThan(0)
    expect(places.size).toBeGreaterThan(1)
  })

  it('the stranded stand 120..500 m from the fight on open ground: not in rock, a forest, a village or off the world, and apart from each other', () => {
    const S = TUNING.pirates.scatter, half = TUNING.world.size / 2
    for (let f = 0; f < 60; f++) {
      const r = scatterPeople(SEED, f, input({ places: [] }))
      const spots = [...r.crewOut.flatMap((c) => (c.desert ? [c.desert] : [])), ...r.strays]
      expect(spots.length).toBe(3 + r.strays.length) // (the crew all stranded: no village to take them to; a traveller picked up is taken home)
      expect(spots.length).toBeGreaterThanOrEqual(3)
      spots.forEach((p, i) => {
        const d = Math.hypot(p.x - spawn.x, p.z - spawn.z)
        expect(d).toBeGreaterThanOrEqual(S.minDist - 1e-6); expect(d).toBeLessThanOrEqual(S.maxDist + 1e-6)
        expect(Math.abs(p.x)).toBeLessThanOrEqual(half); expect(Math.abs(p.z)).toBeLessThanOrEqual(half)
        expect(isOpen(SEED, p.x, p.z)).toBe(true)
        for (const v of world.villages) expect(Math.hypot(v.village.cx - p.x, v.village.cz - p.z)).toBeGreaterThanOrEqual(S.villageClear)
        spots.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(S.spacing))
      })
    }
  })

  it('with no village to go to, a traveller who was picked up is taken home and a crew member is stranded', () => {
    const r = scatterPeople(SEED, 1, input({ places: [] }))
    expect(r.waiting).toEqual([]); expect(r.crewOut.every((c) => c.desert)).toBe(true)
    expect(r.at).toEqual([])
  })

  it('a fight with nobody aboard scatters nobody', () => {
    const r = scatterPeople(SEED, 1, input({ crew: [], travellers: [] }))
    expect(r).toEqual({ crewOut: [], strays: [], waiting: [], home: [], pickedUp: 0, lost: 0, at: [] })
  })

  it('strandSpot gives up (undefined) when nothing is open', () => {
    expect(strandSpot(SEED, 1e9, 1e9, mulberry32(1), [])).toBeUndefined()
  })
})

describe('the scattered state', () => {
  it('applyScatter counts the loss, replaces older entries of the same person and keeps the others', () => {
    const a = applyScatter(emptyScatter(), scatterPeople(SEED, 0, input()))
    expect(a.fights).toBe(1)
    const b = applyScatter(a, scatterPeople(SEED, 1, input({ crew: [0], travellers: [] })))
    expect(b.fights).toBe(2)
    expect(b.crewOut.filter((c) => c.idx === 0).length).toBe(1)
    expect(b.crewOut.length).toBe(3)
  })

  it('crewAboard lists who is not out; waitingAt lists who rejoins at a dock', () => {
    const s = { ...emptyScatter(), crewOut: [{ idx: 1, vi: 2 }, { idx: 2, desert: { x: 1, z: 2, face: 0 } }], waiting: [{ id: 5, vi: 2 }, { id: 6, vi: 1 }] }
    expect(crewAboard(s)).toEqual([0])
    expect(waitingAt(s, 2)).toEqual({ crew: [1], travellers: [5] })
    expect(waitingAt(s, 3)).toEqual({ crew: [], travellers: [] })
  })

  it('a stranded traveller keeps their id and home at the new place with no camp; a stranded crew member is a pseudo site', () => {
    const base = sites[0]!, st = strayedSite(SEED, base, { id: base.id, x: 50, z: 60, face: 1 })
    expect(st).toMatchObject({ id: base.id, home: base.home, model: base.model, x: 50, z: 60, camp: [] })
    const c = crewSite(SEED, { idx: 2, desert: { x: 10, z: 20, face: 0 } })
    expect(c.id).toBe(CREW_SITE_BASE + 2); expect(isCrewSite(c.id)).toBe(true); expect(isCrewSite(base.id)).toBe(false)
    expect(c.model).toBe(PLAYER_CREW[2]!.model)
    expect(crewSites(SEED, { crewOut: [{ idx: 0, vi: 1 }, { idx: 2, desert: { x: 10, z: 20, face: 0 } }] }).map((x) => x.id)).toEqual([CREW_SITE_BASE + 2])
  })
})

describe('the save', () => {
  it('round-trips (positions to a tenth of a metre) and an empty state is {fights 0}', () => {
    const s = applyScatter(emptyScatter(), scatterPeople(SEED, 0, input()))
    const back = decodeScatter(encodeScatter(s), 99, 8, 5000)
    expect(back.fights).toBe(1)
    expect(back.crewOut.map((c) => c.idx)).toEqual(s.crewOut.map((c) => c.idx))
    expect(back.waiting).toEqual(s.waiting); expect(back.strays.map((x) => x.id)).toEqual(s.strays.map((x) => x.id))
    back.strays.forEach((x, i) => { expect(x.x).toBeCloseTo(s.strays[i]!.x, 0) })
    expect(decodeScatter(encodeScatter(emptyScatter()), 9, 9, 100)).toEqual(emptyScatter())
  })

  it('anything missing, malformed, out of range or doubled is dropped', () => {
    expect(decodeScatter(null, 9, 9, 100)).toEqual(emptyScatter())
    expect(decodeScatter('nope', 9, 9, 100)).toEqual(emptyScatter())
    expect(decodeScatter('{"v":2}', 9, 9, 100)).toEqual(emptyScatter())
    const t = JSON.stringify({ v: 1, n: 2, crew: [[0, 1], [0, 2], [7, 1], [1, 5], [2, 9999, 0, 0]], stray: [[1, 10, 10, 0], [1, 20, 20, 0], [50, 1, 1, 0], [2, 1e9, 0, 0]], wait: [[1, 1], [3, 99], [4, 1]] })
    const s = decodeScatter(t, 10, 4, 1000)
    expect(s.fights).toBe(2)
    expect(s.crewOut).toEqual([{ idx: 0, vi: 1 }]) // (a second entry of 0, crew 7, village 5 and the far spot are dropped)
    expect(s.strays).toEqual([{ id: 1, x: 10, z: 10, face: 0 }])
    expect(s.waiting).toEqual([{ id: 4, vi: 1 }]) // (id 1 is already stranded; village 99 is out of range)
  })
})

describe('Q550 riders in the save', () => {
  const dec = (o: object): ReturnType<typeof decodeScatter> => decodeScatter(JSON.stringify(o), 10, 4, 5000)
  it('round-trips, and a save with nobody riding writes no ride key', () => {
    const s = { ...emptyScatter(), waiting: [{ id: 2, vi: 1 }], riding: [{ id: 3, ship: 8, route: 2, from: 1, to: 2 }] }
    expect(decodeScatter(encodeScatter(s), 10, 4, 5000)).toEqual(s)
    expect(encodeScatter(emptyScatter())).not.toContain('ride')
  })
  it('an old save (no ride) decodes with nobody riding; malformed and duplicate riders are dropped', () => {
    expect(dec({ v: 1, n: 0, crew: [], stray: [], wait: [] }).riding).toEqual([])
    const s = dec({ v: 1, n: 0, crew: [], stray: [], wait: [[2, 1]], ride: [[2, 8, 2, 1, 2], [3, 8, 2, 1, 2], [4, 8, 2, 9, 2], [5, 8, 2, 1, 1], [6, -1, 2, 1, 2], 'x', [3, 9, 9, 0, 1]] })
    expect(s.riding).toEqual([{ id: 3, ship: 8, route: 2, from: 1, to: 2 }])
  })
  it('a new scattering takes the people out of riding', () => {
    const s = applyScatter({ ...emptyScatter(), riding: [{ id: 3, ship: 8, route: 2, from: 1, to: 2 }] }, { crewOut: [], strays: [{ id: 3, x: 1, z: 1, face: 0 }], waiting: [], home: [], pickedUp: 0, lost: 1, at: [] })
    expect(s.riding).toEqual([])
  })
})

