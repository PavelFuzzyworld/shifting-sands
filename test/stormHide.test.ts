// Q760: what lies inside a storm is not drawn while the wall is seen from outside (src/sim/storms.ts StormHide, src/render/propSets.ts stormMask).
import { describe, expect, it, vi } from 'vitest'
import { dropStormHidden, hiddenByStorm, newStormHide, stormHideActive, newStormHideClock, stormHideDone, stormHideDue, stormHideReset, prepareStormHide, stormHideTouchesBox, stormRadius, stormGrowth, stormStrengthAt, type Storm, type Storms } from '../src/sim/storms.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cutOffRegion, inRegion, lineDistance, nearestOnLine } from '../src/sim/pirateLine.ts'
import type { Placed } from '../src/sim/village.ts'

// the engine's instanced mesh, as much as propSets uses: 16 floats a matrix (column major: scale on 0, 5, 10; place on 12, 13, 14)
vi.mock('littlejsengine', () => {
  class InstancedMesh3D {
    maxCount: number; matrixData: Float32Array; radius = 0; dirty = 0
    constructor(_m: unknown, count: number) { this.maxCount = count; this.matrixData = new Float32Array(count * 16) }
    setTransformAt(i: number, pos: { x: number; y: number; z: number }, _r: unknown, scale?: { x: number; y: number; z: number }) {
      const m = this.matrixData, k = i * 16, sc = scale ?? { x: 1, y: 1, z: 1 }
      m.fill(0, k, k + 16); m[k] = sc.x; m[k + 5] = sc.y; m[k + 10] = sc.z; m[k + 15] = 1; m[k + 12] = pos.x; m[k + 13] = pos.y; m[k + 14] = pos.z
    }
    markDirty() { this.dirty++ }
    setColorAt() {}
    destroy() {}
  }
  return { InstancedMesh3D, Color: class { constructor(public r = 1, public g = 1, public b = 1, public a = 1) {} }, vec3: (x = 0, y = x, z = x) => ({ x, y, z }) }
})
vi.mock('../src/render/traffic.ts', () => ({ onNightLevel: () => () => {} }))
vi.mock('../src/render/vesselLights.ts', () => ({ buildWindowEmissiveMap: () => undefined }))

const K = TUNING.storms
const mk = (o: Partial<Storm> = {}): Storm => ({ id: 1, x: 0, z: 0, dx: 1, dz: 0, speed: 10, radius: 200, age: 150, life: 300, p0: 0, p1: 0, warned: false, bornX: 0, bornZ: 0, tier: 'dust', ...o })
const withStorm = (s: Storm, region = false): Storms => ({ v: 1, list: [s], next: 1e9, rng: 1, nextId: 2, born: 0, clock: 0, furyAt: -1, region: region ? cutOffRegion(1) : undefined })
const FAR = 3000 // an eye well outside every storm below

describe('stormHide: a moving storm', () => {
  const s = mk()
  const st = withStorm(s)
  it('hides what is well inside, at any distance, and leaves the rest', () => {
    const h = newStormHide()
    prepareStormHide(h, st, FAR, FAR, FAR, FAR)
    expect(h.n).toBe(1)
    expect(hiddenByStorm(h, 0, 0)).toBe(true)
    expect(hiddenByStorm(h, 60, 40)).toBe(true)
    expect(hiddenByStorm(h, 0, 400)).toBe(false) // outside
    expect(hiddenByStorm(h, 5000, 0)).toBe(false)
    // a viewer 5 km away still has it hidden (any distance)
    prepareStormHide(h, st, 5000, 5000, 5000, 5000)
    expect(hiddenByStorm(h, 0, 0)).toBe(true)
  })
  it('keeps a margin: nothing within hideMargin m of the edge, inside, is hidden', () => {
    const h = newStormHide()
    prepareStormHide(h, st, FAR, FAR, FAR, FAR)
    const R = stormRadius(s) // along +z (across the heading) the edge is about R x edge(th) away
    let edgeZ = 0
    for (let z = R * 1.3; z > 0; z -= 0.25) if (hiddenByStorm(h, 0, z)) { edgeZ = z; break }
    expect(edgeZ).toBeGreaterThan(0)
    expect(hiddenByStorm(h, 0, edgeZ + 0.5)).toBe(false)
    expect(hiddenByStorm(h, 0, edgeZ - 1)).toBe(true)
    // the edge is where the strength falls to 0: the first hidden point is about hideMargin inside it
    let zero = 0
    for (let z = 0; z < R * 2; z += 0.25) if (stormStrengthAt(st, 0, z) === 0) { zero = z; break }
    expect(edgeZ).toBeGreaterThan(zero - K.hideMargin - 1.5); expect(edgeZ).toBeLessThan(zero - K.hideMargin + 1.5)
  })
  it('hides nothing while the camera OR the ship is inside, or while the wall is not there yet', () => {
    const h = newStormHide()
    prepareStormHide(h, st, 0, 0, FAR, FAR) // the camera inside
    expect(h.n).toBe(0); expect(hiddenByStorm(h, 0, 0)).toBe(false)
    prepareStormHide(h, st, FAR, FAR, 10, 10) // the ship inside
    expect(h.n).toBe(0)
    const young = withStorm(mk({ age: 1 })) // just born: growth 0.0..: below hideAt
    expect(stormGrowth(young.list[0]!)).toBeLessThan(K.hideAt)
    prepareStormHide(h, young, FAR, FAR, FAR, FAR)
    expect(h.n).toBe(0)
  })
  it('a Squall (peak 0.6) hides once grown, a dying storm stops hiding as its growth falls under hideAt', () => {
    const h = newStormHide()
    prepareStormHide(h, withStorm(mk({ tier: 'squall' })), FAR, FAR, FAR, FAR)
    expect(h.n).toBe(1)
    prepareStormHide(h, withStorm(mk({ age: 299 })), FAR, FAR, FAR, FAR)
    expect(h.n).toBe(0)
  })
  it('the signature changes with the set of hiding storms (and only then)', () => {
    const h = newStormHide()
    const a = prepareStormHide(h, st, FAR, FAR, FAR, FAR), b = prepareStormHide(h, st, FAR + 50, FAR, FAR, FAR)
    expect(b).toBe(a)
    expect(prepareStormHide(h, st, 0, 0, 0, 0)).not.toBe(a) // it stopped hiding
    expect(prepareStormHide(h, withStorm(mk({ id: 2 })), FAR, FAR, FAR, FAR)).not.toBe(a)
  })
  it('a box test: a box in the storm, a box far from it', () => {
    const h = newStormHide()
    prepareStormHide(h, st, FAR, FAR, FAR, FAR)
    expect(stormHideTouchesBox(h, -10, -10, 10, 10)).toBe(true)
    expect(stormHideTouchesBox(h, 2000, 2000, 2100, 2100)).toBe(false)
    expect(stormHideTouchesBox(h, 100, 100, 100, 100)).toBe(true) // a one-point box
  })
})

describe('stormHide: the region storm (Q518)', () => {
  const r = cutOffRegion(1)!
  const st: Storms = { v: 1, list: [], next: 1e9, rng: 1, nextId: 1, born: 0, clock: 0, furyAt: -1, region: r }
  it('hides what lies deeper in than the wall while camera and ship are outside the region', () => {
    const h = newStormHide()
    prepareStormHide(h, st, -500, 100, -500, 100)
    expect(inRegion(r, -500, 400)).toBe(true)
    expect(hiddenByStorm(h, -500, 400)).toBe(true) // 106 m in
    expect(hiddenByStorm(h, -500, 700)).toBe(true)
    expect(hiddenByStorm(h, -500, 300)).toBe(false) // 6 m in: the wall's own place
    expect(hiddenByStorm(h, -500, 100)).toBe(false) // outside
    expect(stormHideTouchesBox(h, -600, 400, -500, 500)).toBe(true)
    expect(stormHideTouchesBox(h, 300, -500, 400, -400)).toBe(false)
  })
  it('hides nothing once the camera or the ship is inside the region', () => {
    const h = newStormHide()
    prepareStormHide(h, st, -500, 600, -500, 100)
    expect(h.region).toBeUndefined(); expect(hiddenByStorm(h, -500, 700)).toBe(false)
    prepareStormHide(h, st, -500, 100, -500, 600)
    expect(h.region).toBeUndefined()
  })
  it('lineDistance is nearestOnLine().d without the allocation', () => {
    let seed = 7
    const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    for (let i = 0; i < 200; i++) { const x = (rnd() - 0.5) * 1700, z = (rnd() - 0.5) * 1700; expect(lineDistance(r, x, z)).toBeCloseTo(nearestOnLine(r, x, z).d, 9) }
  })
})

describe('propSets: the storm mask composes with hide / show / pose / place', async () => {
  const { buildPropSets } = await import('../src/render/propSets.ts')
  const cat = { get: () => ({ mesh: { computeRadius: () => 1 }, texture: undefined }) } as never
  const at = (x: number, z: number, extra: Partial<Placed> = {}): Placed => ({ model: 'nature-tree', x, y: 0, z, yaw: 0, ...extra })
  const inside = at(0, 0), outside = at(2500, 0), stump = at(20, 10, { hidden: true, scale: 1 })
  const ps = buildPropSets(cat, [inside, outside, stump])
  const set = ps.sets[0]!
  const scaleOf = (i: number): number => set.matrixData[i * 16]!
  const h = newStormHide()
  it('masks what is inside, restores it when the storm leaves', () => {
    expect(scaleOf(0)).toBe(1)
    prepareStormHide(h, withStorm(mk()), FAR, FAR, FAR, FAR)
    expect(ps.stormMask(h)).toBe(2) // the tree and the (hidden) stump; the far tree stays
    expect(ps.maskedCount()).toBe(2)
    expect(scaleOf(0)).toBe(0); expect(scaleOf(1)).toBe(1)
    prepareStormHide(h, withStorm(mk()), 0, 0, FAR, FAR) // the camera is inside now: nothing hides
    expect(ps.stormMask(h)).toBe(0)
    expect(scaleOf(0)).toBe(1); expect(set.matrixData[12]).toBe(0)
  })
  it('a hidden stump stays hidden after a storm passes over it and a felled palm stays felled; a shown stump comes back with the storm gone', () => {
    prepareStormHide(h, withStorm(mk()), FAR, FAR, FAR, FAR)
    ps.stormMask(h)
    expect(scaleOf(2)).toBe(0) // the stump (built hidden)
    ps.hide(inside) // the palm is felled while the storm is over it
    ps.show(stump) // and its stump is shown: still masked (not drawn), the real matrix is kept
    expect(scaleOf(0)).toBe(0); expect(scaleOf(2)).toBe(0)
    prepareStormHide(h, withStorm(mk({ x: 5000 })), FAR, FAR, FAR, FAR) // the storm moves off
    ps.stormMask(h)
    expect(ps.maskedCount()).toBe(0)
    expect(scaleOf(0)).toBe(0) // the felled palm stays hidden
    expect(scaleOf(2)).toBe(1) // the stump is shown
  })
  it('pose and place on a masked instance take effect when it is unmasked', () => {
    prepareStormHide(h, withStorm(mk()), FAR, FAR, FAR, FAR)
    ps.stormMask(h)
    expect(scaleOf(2)).toBe(0)
    ps.pose(stump, 0.5, 3)
    ps.place(inside, 7, 8, 9, 0, 2)
    expect(scaleOf(2)).toBe(0); expect(scaleOf(0)).toBe(0)
    prepareStormHide(h, withStorm(mk({ x: 5000 })), FAR, FAR, FAR, FAR)
    ps.stormMask(h)
    expect(scaleOf(2)).toBe(0.5); expect(set.matrixData[2 * 16 + 13]).toBe(3)
    expect(scaleOf(0)).toBe(2); expect(set.matrixData[12]).toBe(7)
  })
})

describe('propSets: lighthouse towers and the region cache', async () => {
  const { buildPropSets } = await import('../src/render/propSets.ts')
  const cat = { get: () => ({ mesh: { computeRadius: () => 1 }, texture: undefined }) } as never
  it('a lighthouse tower stays drawn inside a storm (its beam stays visible); a tree beside it is masked', () => {
    const h = newStormHide()
    prepareStormHide(h, withStorm(mk()), FAR, FAR, FAR, FAR)
    const tower = buildPropSets(cat, [{ model: 'tower-base', x: 0, y: 0, z: 0, yaw: 0 }]), tree = buildPropSets(cat, [{ model: 'nature-tree', x: 0, y: 0, z: 0, yaw: 0 }])
    expect(tower.stormMask(h)).toBe(0); expect(tower.sets[0]!.matrixData[0]).toBe(1)
    expect(tree.stormMask(h)).toBe(1); expect(tree.sets[0]!.matrixData[0]).toBe(0)
  })
  it('the region: deep instances are masked, shallow and outside ones not, and it comes back when the region stops hiding', () => {
    const h = newStormHide()
    const ps = buildPropSets(cat, [{ model: 'nature-tree', x: -500, y: 0, z: 600, yaw: 0 }, { model: 'nature-tree', x: -500, y: 0, z: 300, yaw: 0 }, { model: 'nature-tree', x: -500, y: 0, z: 100, yaw: 0 }])
    const st: Storms = { v: 1, list: [], next: 1e9, rng: 1, nextId: 1, born: 0, clock: 0, furyAt: -1, region: cutOffRegion(1) }
    prepareStormHide(h, st, -500, 100, -500, 100)
    expect(ps.stormMask(h)).toBe(1)
    expect(ps.sets[0]!.matrixData[0]).toBe(0); expect(ps.sets[0]!.matrixData[16]).toBe(1); expect(ps.sets[0]!.matrixData[32]).toBe(1)
    prepareStormHide(h, st, -500, 600, -500, 600) // the camera goes in
    expect(ps.stormMask(h)).toBe(0); expect(ps.sets[0]!.matrixData[0]).toBe(1)
  })
})

describe('stormHide: the refresh clock', () => {
  it('refreshes at once at first and after a reset, on a signature change, then every `every` calls; idle when nothing hides', () => {
    const c = newStormHideClock()
    expect(stormHideDue(c, 0, false, 6)).toBe(true) // first call: forced
    stormHideDone(c, 0, false)
    for (let i = 0; i < 20; i++) expect(stormHideDue(c, 0, false, 6)).toBe(false) // idle
    expect(stormHideDue(c, 5, true, 6)).toBe(true) // a storm starts hiding
    stormHideDone(c, 5, true)
    const due: boolean[] = []
    for (let i = 0; i < 12; i++) { const d = stormHideDue(c, 5, true, 6); due.push(d); if (d) stormHideDone(c, 5, true) }
    expect(due.filter(Boolean).length).toBe(2); expect(due[5]).toBe(true)
    expect(stormHideDue(c, 9, true, 6)).toBe(true) // the set changed
    stormHideDone(c, 9, true)
    expect(stormHideDue(c, 0, false, 6)).toBe(true) // storm gone but things are masked: refresh (unmask all)...
    stormHideDone(c, 0, false) // ...nothing masked now
    expect(stormHideDue(c, 0, false, 6)).toBe(false)
    stormHideReset(c)
    expect(stormHideDue(c, 0, false, 6)).toBe(true) // a rebuilt world
  })
})

describe('dropStormHidden (Q760 slice 2: the ships, animals, characters... lists)', () => {
  const st = withStorm(mk())
  const list = (): { x: number; z: number; key: string }[] => [{ x: 0, z: 0, key: 'a' }, { x: 60, z: 40, key: 'player:1' }, { x: 0, z: 900, key: 'c' }, { x: -50, z: 20, key: 'd' }]
  it('drops what stands inside, in place, keeping the rest in order', () => {
    const h = newStormHide(); prepareStormHide(h, st, FAR, FAR, FAR, FAR)
    expect(stormHideActive(h)).toBe(true)
    const l = list(), out = dropStormHidden(h, l)
    expect(out).toBe(l)
    expect(l.map((q) => q.key)).toEqual(['c'])
  })
  it("keeps what the protect rule names (the player's own), inside or not", () => {
    const h = newStormHide(); prepareStormHide(h, st, FAR, FAR, FAR, FAR)
    expect(dropStormHidden(h, list(), (q) => q.key.startsWith('player:')).map((q) => q.key)).toEqual(['player:1', 'c'])
  })
  it('drops nothing while the eye is inside the storm or no storm hides', () => {
    const h = newStormHide(); prepareStormHide(h, st, 0, 0, FAR, FAR)
    expect(stormHideActive(h)).toBe(false)
    expect(dropStormHidden(h, list()).length).toBe(4)
  })
})

describe('Q760 slice 2: what never hides (src/main.ts)', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/main.ts', import.meta.url)), 'utf8')
  it("keeps the player's crew, the battle and the deck people decided by their hull", () => {
    expect(src).toMatch(/const keepRequest = [^\n]*'player:'[^\n]*'pirate:'[^\n]*deckKeys\.has/)
    expect(src).toMatch(/deckKeys\.clear\(\)/)
  })
  it('never hides the train the boat is boarding, riding or leaving, cars and lamps alike', () => {
    expect(src).toMatch(/const trainHidden: TrainHide = [^\n]*!\(trainKinematic\(trainDock\) && trainDock\.train === tr\)/)
    expect(src).toMatch(/updateTrainGlows\([^\n]*\? trainHidden : undefined\)/)
  })
  it("never drops the player's own dinghy or sailboat from the drawn fleet", () => {
    expect(src).toMatch(/const own = drawn === fleetItems \? -1 : drawn\.length - 1/)
    expect(src).toMatch(/i !== own && hiddenByStorm/)
  })
  it('what a storm hides cannot be seen (sightings, spyglass, photos)', () => {
    expect(src).toMatch(/const canSeeAt = [^\n]*!hiddenAt\(x, z\) && canSee\(/)
  })
})
