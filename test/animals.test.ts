// The animals (Q261): herds graze and move between pastures, flee a ship, are hunted by big cats that kill, eat and rest, lions and tigers fight, everything is deterministic and not clock-driven,
// far groups only graze, and the whole thing survives a save round trip.
import { describe, expect, it } from 'vitest'
import { tier } from './soak.ts'
import { decodeAgents, encodeAgents, newWorldAgents } from '../src/sim/agents.ts'
import { animalMarks, animalPoses, animalStats, animalsValid, decodeAnimals, encodeAnimals, newAnimals, sceneAnimals, settle, stepAnimals, type AnimalCtx, type AnimalSim } from '../src/sim/animals.ts'
import { getPastures } from '../src/sim/pastures.ts'
import { SCENES, sceneByName, sceneStart } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'

const SEED = 1
const T0 = 1000
const ctxNear = (s: AnimalSim, x = s.herds[0]!.x + 300, z = s.herds[0]!.z, speed = 0): AnimalCtx => ({ seed: SEED, ship: { x, z, speed } })
/** Steps the sim `seconds` at 0.5 s a call (the tick) from its own clock; `each` sees the sim after every call. */
function run(s: AnimalSim, ctx: AnimalCtx | (() => AnimalCtx), seconds: number, each?: () => void): void {
  const n = Math.round(seconds / 0.5)
  for (let i = 0; i < n; i++) { stepAnimals(s, typeof ctx === 'function' ? ctx() : ctx, s.lastT + 0.5); each?.() }
}
const fresh = (): AnimalSim => { const s = newAnimals(SEED); s.lastT = T0; s.n = 1; return s } // (n 1: not the never-stepped state, whose first call only sets the clock)

describe('animals: the world\'s groups', () => {
  it('10 herds (3 cow, 2 deer, then Q801: 3 cow and 2 deer more) and 4 cat groups (2 lion, 2 tiger) on the pastures, the same every time', () => {
    const s = newAnimals(SEED), A = TUNING.animals
    expect(s.herds.map((h) => h.species)).toEqual(['cow', 'cow', 'cow', 'deer', 'deer', 'cow', 'cow', 'cow', 'deer', 'deer'])
    expect(new Set(s.herds.map((h) => h.pasture)).size).toBe(10) // (every herd on its own pasture)
    expect(s.herds.map((h) => h.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(s.cats.map((c) => c.species)).toEqual(['lion', 'lion', 'tiger', 'tiger'])
    expect(s.grass).toHaveLength(getPastures(SEED).length)
    for (const h of s.herds) { expect(h.count).toBeGreaterThanOrEqual(5); expect(h.count).toBeLessThanOrEqual(A.herdMax) }
    for (const c of s.cats) expect(c.count).toBeGreaterThanOrEqual(1)
    expect(JSON.stringify(newAnimals(SEED))).toBe(JSON.stringify(s))
    expect(animalsValid(s, SEED)).toBe(true)
    expect(animalsValid({ ...s, grass: [1] }, SEED)).toBe(false)
  })
  it('ranges overlap for seeds 1..20 (SOAK; else 1..6): a lion and a tiger range, and each cat range with a herd range (so hunts and fights can happen)', () => {
    for (let seed = 1; seed <= tier(6, 20); seed++) {
      const s = newAnimals(seed), A = TUNING.animals, catR = A.huntRange
      expect(s.herds.length, `seed ${seed}`).toBe(A.cows + A.deer + A.moreCows + A.moreDeer)
      const lions = s.cats.filter((c) => c.species === 'lion'), tigers = s.cats.filter((c) => c.species === 'tiger')
      expect(lions.some((l) => tigers.some((t) => Math.hypot(l.hx - t.hx, l.hz - t.hz) < 2 * catR)), `seed ${seed} lion/tiger`).toBe(true)
      for (const c of s.cats) expect(s.herds.some((h) => Math.hypot(h.hx - c.hx, h.hz - c.hz) < catR + A.homeRange), `seed ${seed} cat ${c.id}`).toBe(true)
    }
  })
  it('a never-stepped sim starts its clock at the first call (no settling of the whole day so far)', () => {
    const s = newAnimals(SEED), before = JSON.stringify(encodeAnimals(s)).replace(/"lastT":[\d.]+,/, '')
    stepAnimals(s, ctxNear(s), 43200)
    expect(s.lastT).toBe(43200)
    expect(JSON.stringify(encodeAnimals(s)).replace(/"lastT":[\d.]+,/, '')).toBe(before)
  })
})

describe('animals: herds', () => {
  it('are deterministic, independent of how the calls are split, and do nothing when the clock does not move', () => {
    const a = fresh(), b = fresh()
    for (let i = 0; i < 200; i++) stepAnimals(a, ctxNear(a), T0 + (i + 1) * 0.5)
    for (let i = 0; i < 100; i++) stepAnimals(b, ctxNear(b), T0 + (i + 1) * 1)
    expect(encodeAnimals(a)).toEqual(encodeAnimals(b))
    const before = JSON.stringify(encodeAnimals(a))
    for (let i = 0; i < 50; i++) stepAnimals(a, ctxNear(a), a.lastT)
    expect(JSON.stringify(encodeAnimals(a))).toBe(before)
  })
  it('a herd at an eaten pasture walks to an unconsumed one and its old pasture regrows; grass stays within 0..1', () => {
    const s = fresh(), h = s.herds[0]!, old = h.pasture
    s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9; c.cool = 1e9 })
    s.grass[old] = 0.1
    const ctx = ctxNear(s)
    let moved = false
    run(s, ctx, 30, () => { if (h.mode === 'move') moved = true })
    expect(moved).toBe(true)
    run(s, ctx, 400)
    expect(h.pasture).not.toBe(old)
    expect(s.grass[old]!).toBeGreaterThan(0.1 + 100 * TUNING.animals.regrow) // regrowing since it left
    for (const g of s.grass) { expect(g).toBeGreaterThanOrEqual(0); expect(g).toBeLessThanOrEqual(1) }
  })
  it('grazing eats the grass', () => {
    const s = fresh(), h = s.herds[0]!
    s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9 })
    const g0 = s.grass[h.pasture]!
    s.grass.fill(1); s.grass[h.pasture] = 1
    run(s, ctxNear(s), 20)
    expect(h.mode).toBe('graze')
    expect(s.grass[h.pasture]!).toBeLessThan(g0)
  })
  it('a herd flees a ship that passes within 25 m at more than 3 m/s, and goes back to grazing after', () => {
    const s = fresh(), h = s.herds[0]!
    s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9; c.cool = 1e9 })
    run(s, ctxNear(s, h.x + 400, h.z), 2)
    expect(h.mode).toBe('graze')
    const x0 = h.x, z0 = h.z
    run(s, ctxNear(s, h.x + 15, h.z, 8), 1)
    expect(h.mode).toBe('flee')
    run(s, ctxNear(s, h.x + 400, h.z), 6)
    expect(Math.hypot(h.x - x0, h.z - z0)).toBeGreaterThan(15)
    run(s, ctxNear(s, h.x + 400, h.z), 200)
    expect(['graze', 'move']).toContain(h.mode)
  })
  it('a ship that is slow or farther away does not scare it', () => {
    const s = fresh(), h = s.herds[0]!
    s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9; c.cool = 1e9 })
    run(s, ctxNear(s, h.x + 15, h.z, 1), 3)
    expect(h.mode).not.toBe('flee')
    run(s, ctxNear(s, h.x + 40, h.z, 10), 3)
    expect(h.mode).not.toBe('flee')
  })
  it('births: a grazing herd below its maximum gains a member every TUNING.animals.birth s', () => {
    const s = fresh(), h = s.herds[0]!
    s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9; c.cool = 1e9 })
    h.count = 5; h.birth = 0
    run(s, ctxNear(s), TUNING.animals.birth + 5)
    expect(h.count).toBe(6)
  })
})

describe('animals: big cats', () => {
  /** A hungry lion pride 80 m from the cow herd 0, everything else resting; the ship near both. */
  function hunt(): { s: AnimalSim; lion: AnimalSim['cats'][0]; herd: AnimalSim['herds'][0]; ctx: AnimalCtx } {
    const s = fresh(), herd = s.herds[0]!, lion = s.cats.find((c) => c.species === 'lion')!
    s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9; c.cool = 1e9; c.hunger = 0 })
    lion.x = herd.x + 80; lion.z = herd.z; lion.cool = 0; lion.hunger = 0.9; lion.dur = 0
    return { s, lion, herd, ctx: ctxNear(s, herd.x + 40, herd.z + 300) }
  }
  it('a hungry pride next to a herd stalks, chases and kills: the herd loses one, the pride eats, hunger resets; births refill the herd', () => {
    const { s, lion, herd, ctx } = hunt()
    const n0 = herd.count
    const modes = new Set<string>()
    run(s, ctx, 60, () => modes.add(lion.mode))
    expect([...modes]).toEqual(expect.arrayContaining(['stalk', 'chase', 'eat']))
    expect(herd.count).toBe(n0 - 1)
    expect(lion.hunger).toBeLessThan(0.3)
    run(s, ctx, 40)
    expect(['eat', 'rest', 'roam']).toContain(lion.mode)
    run(s, ctx, TUNING.animals.birth * 2)
    expect(herd.count).toBeGreaterThanOrEqual(n0 - 1 + 1)
  })
  it('a cat that is not hungry does not hunt', () => {
    const { s, lion, herd, ctx } = hunt()
    lion.hunger = 0.1
    const modes = new Set<string>()
    run(s, ctx, 120, () => modes.add(lion.mode))
    expect(modes.has('stalk')).toBe(false)
    expect(herd.count).toBeGreaterThan(0)
  })
  it('far groups never hunt (they only graze and roam)', () => {
    const { s, lion } = hunt()
    const far: AnimalCtx = { seed: SEED, ship: { x: lion.x + 5000, z: lion.z, speed: 0 } }
    const modes = new Set<string>()
    run(s, far, 300, () => modes.add(lion.mode))
    expect(modes.has('stalk')).toBe(false); expect(modes.has('chase')).toBe(false); expect(modes.has('eat')).toBe(false)
  })
  it('a lion group and a tiger group 20 m apart fight: one runs off, both get cooldowns, and they fight no more at once', () => {
    const s = fresh(), lion = s.cats.find((c) => c.species === 'lion')!, tiger = s.cats.find((c) => c.species === 'tiger')!
    s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9; c.cool = 1e9; c.hunger = 0 })
    for (const c of [lion, tiger]) { c.cool = 0; c.hunger = 0; c.dur = 1e9 }
    lion.x = s.herds[0]!.x; lion.z = s.herds[0]!.z + 100; tiger.x = lion.x + 20; tiger.z = lion.z
    lion.count = 3; tiger.count = 1
    const ctx = ctxNear(s, lion.x, lion.z + 300)
    const modes = new Set<string>()
    let fights = 0, was = false
    run(s, ctx, 60, () => { modes.add(lion.mode + '/' + tiger.mode); const f = lion.mode === 'fight' && tiger.mode === 'fight'; if (f && !was) fights++; was = f })
    expect(fights).toBe(1)
    expect([...modes].some((m) => m.includes('flee'))).toBe(true)
    expect(lion.cool).toBeGreaterThan(0); expect(tiger.cool).toBeGreaterThan(0)
    expect(Math.max(lion.cool, tiger.cool)).toBeLessThanOrEqual(TUNING.animals.fightCool)
    run(s, ctx, 30)
    expect(fights).toBe(1)
  })
  it('the loser is the weaker side: over many seeds a 4-strong lion pride beats a lone tiger more often than not', () => {
    let lionLoses = 0, n = 40
    for (let i = 0; i < n; i++) {
      const s = newAnimals(SEED); s.lastT = T0
      const lion = s.cats.find((c) => c.species === 'lion')!, tiger = s.cats.find((c) => c.species === 'tiger')!
      s.cats.forEach((c) => { c.mode = 'rest'; c.dur = 1e9; c.cool = 1e9 })
      lion.cool = tiger.cool = 0; lion.count = 3; tiger.count = 1
      lion.x = s.herds[0]!.x; lion.z = s.herds[0]!.z + 100; tiger.x = lion.x + 20; tiger.z = lion.z
      lion.rng = 1000 + i * 7919; tiger.rng = 99 + i
      run(s, ctxNear(s, lion.x, lion.z + 300), 5)
      if (lion.lost) lionLoses++
    }
    expect(lionLoses).toBeLessThan(n / 2)
  })
  it('cats flee a ship within 20 m', () => {
    const { s, lion, herd } = hunt()
    lion.hunger = 0; lion.mode = 'rest'; lion.dur = 1e9
    run(s, ctxNear(s, lion.x + 10, lion.z, 0), 1)
    expect(lion.mode).toBe('flee')
    void herd
  })
})

describe('animals: poses, marks, stats', () => {
  it('every member has a pose with a key, the model, the ground height and a clip that fits the mode', () => {
    const s = fresh()
    const poses = animalPoses(s, SEED)
    expect(poses.length).toBe(s.herds.reduce((a, h) => a + h.count, 0) + s.cats.reduce((a, c) => a + c.count, 0))
    expect(new Set(poses.map((p) => p.key)).size).toBe(poses.length)
    for (const p of poses) { expect(p.model).toMatch(/^animals\/animal-/); expect(Number.isFinite(p.y)).toBe(true); expect(['idle', 'eat', 'walk', 'run', 'dance', 'gesture-negative']).toContain(p.clip.name) }
    const h = s.herds[0]!
    h.mode = 'flee'
    expect(animalPoses(s, SEED).filter((p) => p.key.startsWith('h0:')).every((p) => p.clip.name === 'run')).toBe(true)
    h.mode = 'move'
    expect(animalPoses(s, SEED).filter((p) => p.key.startsWith('h0:')).every((p) => p.clip.name === 'walk')).toBe(true)
  })
  it('the `within` filter drops far groups; the lead moves a walking herd forward', () => {
    const s = fresh(), h = s.herds[0]!
    const near = animalPoses(s, SEED, 0, { x: h.x, z: h.z, r: 20 })
    expect(near.length).toBeGreaterThan(0); expect(near.length).toBeLessThan(animalPoses(s, SEED).length)
    h.mode = 'move'; h.heading = 0
    const a = animalPoses(s, SEED, 0).find((p) => p.key === 'h0:0')!, b = animalPoses(s, SEED, 0.4).find((p) => p.key === 'h0:0')!
    expect(b.z - a.z).toBeCloseTo(0.4 * TUNING.animals.walk.cow, 5)
  })
  it('marks and stats count the groups', () => {
    const s = fresh()
    expect(animalMarks(s)).toHaveLength(14)
    const st = animalStats(s)
    expect(st.herds).toBe(10); expect(st.cats).toBe(4); expect(st.hunting).toBe(0); expect(st.fighting).toBe(0)
    expect(st.cows + st.deer).toBe(s.herds.reduce((a, h) => a + h.count, 0))
  })
})

describe('animals: saving and absences', () => {
  it('encode / decode is a round trip, also inside the agents save, and garbage decodes to nothing', () => {
    const s = fresh()
    run(s, ctxNear(s), 120)
    const back = decodeAnimals(JSON.parse(JSON.stringify(encodeAnimals(s))))
    expect(back).toBeDefined()
    expect(encodeAnimals(back!)).toEqual(encodeAnimals(s))
    const w = newWorldAgents(0)
    w.animals = s
    const text = encodeAgents(w, 'k')
    const again = decodeAgents(text, 'k')
    expect(again?.animals && encodeAnimals(again.animals)).toEqual(encodeAnimals(s))
    // an older save without the part still decodes (the animals then start afresh)
    const old = JSON.parse(text) as Record<string, unknown>; delete old.animals
    expect(decodeAgents(JSON.stringify(old), 'k')?.animals).toBeUndefined()
    for (const bad of [undefined, null, 5, 'x', {}, { v: 1 }, { ...(encodeAnimals(s) as object), herds: [[1, 2, 3]] }, { ...(encodeAnimals(s) as object), grass: [2] }]) expect(decodeAnimals(bad)).toBeUndefined()
  })
  it('goes on sensibly after a save and load (positions are saved to the millimetre, so the run is not bit-identical)', () => {
    const b = fresh()
    run(b, ctxNear(b), 100)
    const c = decodeAnimals(JSON.parse(JSON.stringify(encodeAnimals(b))))!
    run(c, ctxNear(c), 300)
    expect(animalsValid(c, SEED)).toBe(true)
    for (const g of c.grass) { expect(g).toBeGreaterThanOrEqual(0); expect(g).toBeLessThanOrEqual(1) }
    for (const h of c.herds) { expect(h.count).toBeGreaterThanOrEqual(1); expect(h.count).toBeLessThanOrEqual(TUNING.animals.herdMax) }
    expect(c.lastT).toBe(b.lastT + 300)
  })
  it('an absence longer than catchUpMax settles the animals deterministically (grass regrown, births, everybody at rest or grazing)', () => {
    const a = fresh(), b = fresh()
    for (const s of [a, b]) { run(s, ctxNear(s), 60); s.grass.fill(0.2); s.herds[0]!.count = 4 }
    const t = a.lastT + TUNING.agents.catchUpMax + 600
    stepAnimals(a, ctxNear(a), t); stepAnimals(b, ctxNear(b), t)
    expect(encodeAnimals(a)).toEqual(encodeAnimals(b))
    expect(a.lastT).toBe(t)
    expect(a.herds[0]!.count).toBeGreaterThan(4)
    expect(Math.min(...a.grass)).toBeGreaterThan(0.2)
    expect(a.herds.every((h) => h.mode === 'graze')).toBe(true)
    const c = fresh(); settle(c, SEED, 5000)
    expect(c.herds.every((h) => h.count <= TUNING.animals.herdMax)).toBe(true)
  })
  it('a clock that goes back only moves lastT', () => {
    const s = fresh()
    run(s, ctxNear(s), 20)
    const before = JSON.stringify(encodeAnimals(s)).replace(/"lastT":[\d.]+,"acc":[\d.]+,/, '')
    stepAnimals(s, ctxNear(s), s.lastT - 100)
    expect(JSON.stringify(encodeAnimals(s)).replace(/"lastT":[\d.]+,"acc":[\d.]+,/, '')).toBe(before)
  })
})

describe('animals: scenes', () => {
  it('the four scenes exist once each, are in the real world with props, and start the ship near the animals', () => {
    for (const [name, kind] of [['herd', 'herd'], ['hunt', 'hunt'], ['cat-fight', 'fight'], ['sandfish', 'fish']] as const) {
      expect(SCENES.filter((q) => q.name === name)).toHaveLength(1)
      const sc = sceneByName(name)!
      expect(sc.world && sc.props, name).toBeTruthy()
      expect(sc.animals?.kind).toBe(kind)
    }
    const herd = sceneAnimals(1, 'herd')!, st = sceneStart(sceneByName('herd')!)
    expect(Math.hypot(st.x - herd.sim.herds[0]!.x, st.z - herd.sim.herds[0]!.z)).toBeCloseTo(50, 0)
    expect(herd.sim.grass[herd.sim.herds[0]!.pasture]).toBe(0.45)
  })
  it('the hunt scene kills within 30 s and the fight scene fights', () => {
    const h = sceneAnimals(1, 'hunt')!, herd = h.sim.herds.find((q) => q.species === 'deer')!, n0 = herd.count
    h.sim.lastT = T0; h.sim.n = 1
    run(h.sim, { seed: 1, ship: { x: h.ship.x, z: h.ship.z, speed: 0 } }, 40)
    expect(herd.count).toBeLessThan(n0)
    const f = sceneAnimals(1, 'fight')!
    f.sim.lastT = T0; f.sim.n = 1
    let fought = false
    run(f.sim, { seed: 1, ship: { x: f.ship.x, z: f.ship.z, speed: 0 } }, 40, () => { if (f.sim.cats.some((c) => c.mode === 'fight')) fought = true })
    expect(fought).toBe(true)
  })
})
