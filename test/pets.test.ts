// Q660 S2: the house cats (src/sim/pets.ts): where they live, Chubs, how they rest / roam / flee, the lazy far groups, and the optional `pets` part of the agents save.
import { describe, expect, it } from 'vitest'
import { photoText } from '../src/content/photos.ts'
import { readFileSync } from 'node:fs'
import { decodeAgents, encodeAgents, newWorldAgents } from '../src/sim/agents.ts'
import { haroldOf } from '../src/sim/characters.ts'
import { CHUBS_MODEL, PET_MODEL, chubsAt, decodePets, encodePets, newPets, petMarks, petOffset, petPoses, petSpotOk, petVillages, petWayOk, petsValid, settlePets, stepPets, type PetSim } from '../src/sim/pets.ts'
import { photoNames } from '../src/sim/photoUi.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const P = TUNING.pets
const setup = (seed: number) => { const w = getWorld(seed), vs = w.villages.map((x) => x.village), h = haroldOf(w); return { w, vs, h, s: newPets(seed, vs, h?.vi) } }
const FAR = { x: 1e6, z: 1e6, speed: 0 }
const run = (s: PetSim, seed: number, vs: ReturnType<typeof setup>['vs'], ship: { x: number; z: number; speed: number }, from: number, to: number, step = 1): void => { for (let t = from; t <= to; t += step) stepPets(s, { seed, villages: vs, ship }, t) }

describe('the house cats are placed (Q660 S2)', () => {
  it('seeds 1-30: one group at Harold\'s village (5-7 cats), up to two more elsewhere (3-5), each in its own village, homes on the pad outside the walls', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { vs, h, s } = setup(seed)
      expect(h, `seed ${seed}`).toBeDefined()
      expect(s.groups.length, `seed ${seed}`).toBe(1 + Math.min(P.others, vs.length - 1))
      expect(s.groups[0]!.vi).toBe(h!.vi); expect(s.groups[0]!.count).toBeGreaterThanOrEqual(P.homeGroup[0]); expect(s.groups[0]!.count).toBeLessThanOrEqual(P.homeGroup[1])
      expect(new Set(s.groups.map((g) => g.vi)).size).toBe(s.groups.length)
      for (const g of s.groups.slice(1)) { expect(g.count).toBeGreaterThanOrEqual(P.otherGroup[0]); expect(g.count).toBeLessThanOrEqual(P.otherGroup[1]) }
      for (const g of s.groups) {
        const v = vs[g.vi]!
        expect(petSpotOk(v, g.hx, g.hz), `seed ${seed} group ${g.id}: home is a free place on the pad outside the walls`).toBe(true)
        expect(Math.hypot(g.hx - v.cx, g.hz - v.cz), `seed ${seed} group ${g.id}`).toBeLessThan(45); expect(g.mode).toBe('rest')
      }
      expect(petVillages(seed, vs.length, h!.vi)).toEqual(s.groups.map((g) => g.vi))
    }
  })
  it('deterministic: the same seed gives the same cats', () => { expect(setup(7).s).toEqual(setup(7).s); expect(setup(7).s).not.toEqual(setup(8).s) })
  it('a world with one village has the cats only where they fit (no Harold: others only), none without villages', () => {
    const { vs } = setup(1)
    expect(newPets(1, [], undefined).groups).toEqual([]); expect(newPets(1, [vs[0]!], undefined).groups.length).toBe(1)
    expect(petVillages(1, 1, undefined)).toEqual([0]); expect(petVillages(1, 6, 3)[0]).toBe(3)
  })
})

describe('Chubs (Q660 S2)', () => {
  it("Harold's group contains Chubs, member 0, at the centre, on his own model, three times the cat's size; nobody else is", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { vs, s, h } = setup(seed), poses = petPoses(s, vs, h!.vi)
      const chubs = poses.filter((p) => p.chubs)
      expect(chubs.length, `seed ${seed}`).toBe(1); expect(chubs[0]!.key).toBe('p0:0'); expect(chubs[0]!.model).toBe(CHUBS_MODEL)
      expect(chubs[0]!.scale).toBeCloseTo(P.scale * P.chubsMul)
      expect([chubs[0]!.x, chubs[0]!.z]).toEqual([s.groups[0]!.x, s.groups[0]!.z]); expect(petOffset(0, 0)).toEqual([0, 0])
      expect(poses.filter((p) => !p.chubs).every((p) => p.model === PET_MODEL && Math.abs(p.scale - P.scale) < 1e-9)).toBe(true)
      expect(poses.length).toBe(s.groups.reduce((n, g) => n + g.count, 0)); expect(new Set(poses.map((p) => p.key)).size).toBe(poses.length)
      expect(chubsAt(s, h!.vi)).toEqual({ x: s.groups[0]!.x, z: s.groups[0]!.z })
      expect(petPoses(s, vs, undefined).some((p) => p.chubs)).toBe(false); expect(chubsAt(s, undefined)).toBeUndefined() // (no Harold, no Chubs)
      expect(petPoses(s, vs, s.groups[1]!.vi).filter((p) => p.chubs).map((p) => p.group)).toEqual([1]) // (Chubs is wherever Harold is, never just group 0)
    }
  })
  it('the poses within a range only: far groups are not drawn; the lead moves a roaming group ahead', () => {
    const { vs, s, h } = setup(1), g = s.groups[0]!
    for (const o of s.groups.slice(1)) expect(Math.hypot(o.x - g.x, o.z - g.z)).toBeGreaterThan(100) // (the groups are in different villages)
    const near = petPoses(s, vs, h!.vi, 0, { x: g.x, z: g.z, r: 10 })
    expect(new Set(near.map((p) => p.group))).toEqual(new Set([0])); expect(near.length).toBe(g.count) // (only Harold's group, every member of it)
    expect(petPoses(s, vs, h!.vi, 0, { x: 1e6, z: 1e6, r: 10 })).toEqual([])
    expect(petPoses(s, vs, h!.vi, 0).length).toBe(s.groups.reduce((n, q) => n + q.count, 0)) // (no range: everybody)
    g.mode = 'roam'; g.heading = 0; const a = petPoses(s, vs, h!.vi, 0).find((p) => p.key === 'p0:0')!, b = petPoses(s, vs, h!.vi, 1).find((p) => p.key === 'p0:0')!
    expect(b.z - a.z).toBeCloseTo(P.walk)
  })
})

describe('how they move (Q660 S2)', () => {
  it('they rest, roam and rest again within the roam range of home, and every STRAIGHT SEGMENT between two positions is clear (no wall, house or lane crossed), far from the ship (coarse steps), beside it (every tick) and when a fast ship scares them', () => {
    for (let seed = 1; seed <= 30; seed++) for (const mode of ['far', 'near', 'scare'] as const) {
      const { vs, s } = setup(seed), seen = new Set<string>()
      let prev = s.groups.map((g) => [g.x, g.z] as const)
      for (let t = 1; t <= 600; t++) {
        const g0 = s.groups[0]!, ship = mode === 'far' ? FAR : mode === 'near' ? { x: g0.x + 100, z: g0.z, speed: 0 } : { x: g0.x + (t % 40 < 3 ? 10 : 1e5), z: g0.z, speed: 8 }
        stepPets(s, { seed, villages: vs, ship }, t)
        s.groups.forEach((g, i) => {
          seen.add(g.mode); const v = vs[g.vi]!, [px, pz] = prev[i]!
          expect(Math.hypot(g.x - g.hx, g.z - g.hz), `seed ${seed} ${mode} t ${t}`).toBeLessThanOrEqual(P.roam + 1)
          expect(petWayOk(v, px, pz, g.x, g.z), `seed ${seed} ${mode} t ${t} group ${g.id}: ${px.toFixed(1)},${pz.toFixed(1)} -> ${g.x.toFixed(1)},${g.z.toFixed(1)}`).toBe(true)
          prev[i] = [g.x, g.z]
        })
      }
      expect(seen.has('roam'), `seed ${seed} ${mode}`).toBe(true)
      if (mode === 'scare') expect(seen.has('flee'), `seed ${seed}`).toBe(true); else expect(seen.has('flee')).toBe(false) // (nothing hunts them, nothing scares them far from the ship)
    }
  })
  it('the spot and way checks keep cats off the walls and the pad\'s edge', () => {
    const { vs, s } = setup(3), g = s.groups[0]!, v = vs[g.vi]!
    expect(petWayOk(v, g.hx, g.hz, g.hx, g.hz)).toBe(true)
    expect(petSpotOk(v, v.cx + 500, v.cz)).toBe(false) // (off the pad)
    expect(petSpotOk(v, v.cx, v.cz)).toBe(false) // (inside the walls)
  })
  it('a fast ship close by sends the group running AWAY (to a clear spot of its village), a slow one does not, then it rests again', () => {
    const { vs, s } = setup(1), g = s.groups[0]!, v = vs[g.vi]!
    const near = { x: g.x + 10, z: g.z, speed: P.shipSpeed - 0.5 }
    run(s, 1, vs, near, 1, 3); expect(g.mode).not.toBe('flee')
    const fast = { x: g.x + 10, z: g.z, speed: P.shipSpeed + 5 }
    run(s, 1, vs, fast, 4, 6)
    expect(g.mode).toBe('flee'); expect(g.dur).toBe(P.fleeTime)
    expect(petSpotOk(v, g.tx, g.tz) || (g.tx === g.hx && g.tz === g.hz)).toBe(true)
    const d0 = Math.hypot(g.x - fast.x, g.z - fast.z)
    run(s, 1, vs, FAR, 7, 12); expect(Math.hypot(g.x - fast.x, g.z - fast.z)).toBeGreaterThan(d0 - 1e-6)
    run(s, 1, vs, FAR, 13, 40); expect(g.mode).not.toBe('flee')
  })
  it('a fast ship out of the alert range does nothing', () => {
    const { vs, s } = setup(1), g = s.groups[0]!
    run(s, 1, vs, { x: g.x + P.alert + 30, z: g.z, speed: 20 }, 1, 20); expect(s.groups.every((q) => q.mode !== 'flee')).toBe(true)
  })
  it('groups far from the ship step lazily (once every farEvery ticks, never flee), the near ones every tick', () => {
    const { vs, s } = setup(1), g = s.groups[0]!, a = { ...g }
    run(s, 1, vs, { x: g.x + P.simRange + 100, z: g.z, speed: 30 }, 0, 60, P.tick)
    expect(g.mode).not.toBe('flee'); expect(s.n).toBeGreaterThan(100)
    expect(Math.hypot(g.x - a.x, g.z - a.z)).toBeLessThanOrEqual(P.roam + 1)
  })
  it('the clock: fixed ticks (the same result in one step or many), a frozen clock does nothing, an absence settles them home resting', () => {
    const a = setup(2), b = setup(2), c = setup(2)
    stepPets(a.s, { seed: 2, villages: a.vs, ship: FAR }, 1); stepPets(b.s, { seed: 2, villages: b.vs, ship: FAR }, 1); stepPets(c.s, { seed: 2, villages: c.vs, ship: FAR }, 1)
    stepPets(a.s, { seed: 2, villages: a.vs, ship: FAR }, 121)
    for (let t = 1.5; t <= 121; t += 0.5) stepPets(b.s, { seed: 2, villages: b.vs, ship: FAR }, t)
    expect(a.s.groups.map((g) => [g.mode, Math.round(g.x * 10), Math.round(g.z * 10)])).toEqual(b.s.groups.map((g) => [g.mode, Math.round(g.x * 10), Math.round(g.z * 10)]))
    const before = JSON.stringify(c.s); stepPets(c.s, { seed: 2, villages: c.vs, ship: FAR }, 1); expect(JSON.stringify(c.s)).toBe(before)
    const d = setup(2); run(d.s, 2, d.vs, FAR, 1, 200)
    stepPets(d.s, { seed: 2, villages: d.vs, ship: FAR }, 200 + TUNING.agents.catchUpMax + 50)
    expect(d.s.groups.every((g) => g.mode === 'rest' && g.x === g.hx && g.z === g.hz)).toBe(true)
    settlePets(d.s, 0); expect(petMarks(d.s).length).toBe(d.s.groups.length)
  })
})

describe('saving (Q660 S2)', () => {
  it('round-trips the cats, then they carry on the same', () => {
    const { vs, s } = setup(4); run(s, 4, vs, FAR, 0, 90)
    const back = decodePets(JSON.parse(JSON.stringify(encodePets(s))))!
    expect(back).toBeDefined(); expect(back.groups.map((g) => [g.id, g.vi, g.mode, g.count])).toEqual(s.groups.map((g) => [g.id, g.vi, g.mode, g.count]))
    run(s, 4, vs, FAR, 91, 200); run(back, 4, vs, FAR, 91, 200)
    expect(back.groups.map((g) => [g.mode, Math.round(g.x), Math.round(g.z)])).toEqual(s.groups.map((g) => [g.mode, Math.round(g.x), Math.round(g.z)]))
  })
  it('garbage decodes to nothing, whatever it is', () => {
    const { s } = setup(4), good = JSON.parse(JSON.stringify(encodePets(s))) as { groups: number[][]; [k: string]: unknown }
    for (const bad of [undefined, null, 5, 'x', [], {}, { v: 2 }, { ...good, v: 2 }, { ...good, acc: -1 }, { ...good, groups: 3 }, { ...good, groups: [[1, 2]] }, { ...good, groups: [good.groups[0]!.map((x, i) => (i === 7 ? 9 : x))] }, { ...good, groups: [good.groups[0]!.map((x, i) => (i === 10 ? 0 : x))] }, { ...good, groups: [good.groups[0]!.map((x, i) => (i === 4 ? NaN : x))] }, { ...good, groups: [good.groups[0]!.map((x, i) => (i === 13 ? 0 : x))] }, { ...good, groups: Array(17).fill(good.groups[0]) }]) expect(decodePets(bad), JSON.stringify(bad)?.slice(0, 80)).toBeUndefined()
  })
  it('is an optional part of the agents save: older saves (no pets) load, a bad pets part only drops the cats', () => {
    const { vs, s } = setup(5), n = vs.length, key = 'layout'
    const withPets = { ...newWorldAgents(n), pets: s }, without = newWorldAgents(n)
    expect(decodeAgents(encodeAgents(withPets, key), key)!.pets!.groups.length).toBe(s.groups.length)
    const old = decodeAgents(encodeAgents(without, key), key)!; expect(old).toBeDefined(); expect(old.pets).toBeUndefined()
    expect(encodeAgents(without, key)).not.toContain('"pets"')
    const bad = JSON.parse(encodeAgents(withPets, key)) as { pets: unknown }; bad.pets = { v: 1, junk: true }
    const loaded = decodeAgents(JSON.stringify(bad), key)!; expect(loaded).toBeDefined(); expect(loaded.pets).toBeUndefined(); expect(loaded.villages.length).toBe(n)
  })
  it('a held / saved state fits the world only when its groups, villages and counts match (else the cats start afresh)', () => {
    const { vs, h, s } = setup(6)
    expect(petsValid(s, 6, vs, h!.vi)).toBe(true)
    expect(petsValid({ ...s, groups: s.groups.slice(1) }, 6, vs, h!.vi)).toBe(false)
    expect(petsValid({ ...s, groups: s.groups.map((g, i) => (i === 0 ? { ...g, count: g.count + 1 } : g)) }, 6, vs, h!.vi)).toBe(false)
    expect(petsValid({ ...s, groups: s.groups.map((g, i) => (i === 0 ? { ...g, vi: (g.vi + 1) % vs.length } : g)) }, 6, vs, h!.vi)).toBe(false)
    expect(petsValid(s, 6, vs, undefined)).toBe(false)
  })
})

describe('the test scene (Q660 S2)', () => {
  it("the housecats scene stands at Harold's village of seed 1", async () => {
    const { SCENES } = await import('../src/sim/testScenes.ts'), sc = SCENES.find((x) => x.name === 'housecats')!
    expect(sc.pets).toBe(true); expect(sc.dock!.village).toBe(haroldOf(getWorld(sc.seed))!.vi)
  })
})

describe('what the cats are called and where the game shows them (Q660 S2)', () => {
  it('a photo of Chubs is just Chubs; a house cat is named after the village near it', () => {
    expect(photoNames({ key: 'chubs', name: 'Chubs' }, 'Saltwick')).toEqual({ name: 'Chubs' })
    expect(photoNames({ key: 'pet:1', name: 'a house cat' }, 'Saltwick').name).toBe(photoText('near', { what: 'A house cat', village: 'Saltwick' }))
  })
  it('main.ts: the cats are subjects (pet:<group> and chubs), run on the counting clock, are drawn, saved with the agents and shown on the maps', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/key: isChubs \? 'chubs' : `pet:\$\{g\.id\}`/); expect(src).toMatch(/isChubs = g\.vi === hv/)
    expect(src).toMatch(/stepAnimalsNow\(ghostClock\(\)\); stepPetsNow\(ghostClock\(\)\)/)
    expect(src).toMatch(/animalView\.updatePets\(dropStormHidden\(stormHide, petPoses\(agents\.pets/)
    expect(src).toMatch(/kind: 'housecat' as const/)
    expect(src).toMatch(/agents\.pets = !sc && agents\.pets && petsValid\(/)
    expect(src).toMatch(/const nearest = c && !ownNamed\(c\)/) // (Chubs, a village and a named Edith carry no 'near <village>': src/sim/photoUi.ts ownNamed)
    expect(src).toMatch(/for \(const g of agents\.pets\?\.groups \?\? \[\]\) c\.push\(\{ id: 'housecats'/)
  })
})
