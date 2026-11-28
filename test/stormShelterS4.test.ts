// Q558 slice 4: people go indoors from a dust storm (villagers, houseboat folk, rock-village residents), lanterns light up in a storm, and the stormwind drifts the player's ship.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { agentPose, callOut, decodeAgents, encodeAgents, agentsLayoutKey, newWorldAgents, nightOf, settleVillage, stepVillage, type AgentCtx, type VillageSim } from '../src/sim/agents.ts'
import { dayMoments, lanternLevel } from '../src/sim/daylight.ts'
import { inhCtxOf, settleOutcrop, stepOutcrop } from '../src/sim/inhabitants.ts'
import { marinaFolkCtxs, marinaPose, settleMarina, stepMarina } from '../src/sim/marinaFolk.ts'
import { getOutcrops, resetOutcropCache } from '../src/sim/outcrops.ts'
import { resetMarinaCache } from '../src/sim/marinas.ts'
import { newShip, speedOf, stepShip } from '../src/sim/shipPhysics.ts'
import { newStorms, spawnStormOnTop, stormGale, stormStrengthAt, withRegion } from '../src/sim/storms.ts'
import { lanternNight, stormLanternLevel } from '../src/sim/stormLook.ts'
import { setTerrainOverride } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { layoutVillage } from '../src/sim/village.ts'
import { villagersOf } from '../src/sim/villagers.ts'

const L = TUNING.day.length
const noon = 3 * L + dayMoments().noon
const K = TUNING.storms

describe('Q558 S4: villagers shelter', () => {
  const seed = 2, v = layoutVillage(seed), people = villagersOf(seed, 0, v)
  const ctx = (shelter?: boolean): AgentCtx => ({ seed, v, people, night: nightOf, alarm: false, berthed: false, ...(shelter === undefined ? {} : { shelter }) })
  const run = (s: VillageSim, t1: number, c: AgentCtx): void => { let t = s.lastT; while (t < t1) { t += 0.25; stepVillage(s, c, t) } }
  const sheltering = (s: VillageSim): number => s.agents.filter((a) => a.goal === 'shelter' && a.from === a.to).length

  it('everybody goes indoors in a storm, stays while it lasts, and goes back to their day after it has passed', () => {
    const s = settleVillage(seed, 0, v, people, noon, nightOf)
    expect(sheltering(s)).toBe(0)
    run(s, noon + 60, ctx(true))
    expect(s.agents.every((a) => a.goal === 'shelter' && a.from === a.to)).toBe(true) // (a minute is plenty to walk home)
    run(s, noon + 180, ctx(true))
    expect(sheltering(s)).toBe(s.agents.length) // (still in: nobody comes out while it blows)
    run(s, noon + 180 + K.shelterStay + K.shelterStaySpread + 1, ctx(false))
    expect(sheltering(s)).toBe(0)
    expect(s.agents.some((a) => a.goal !== 'sleep')).toBe(true)
  })
  it('a person in a house walks in (house flag) and stands inside; the pose is a valid one', () => {
    const s = settleVillage(seed, 0, v, people, noon, nightOf)
    run(s, noon + 90, ctx(true))
    const ps = s.agents.map((a, i) => agentPose(a, people[i]!, v, noon + 90))
    expect(ps.every((p) => p.visible && Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true)
    expect(ps.some((p) => p.house !== undefined)).toBe(true)
  })
  it('an absent shelter flag changes nothing (same state as shelter false)', () => {
    const a = settleVillage(seed, 0, v, people, noon, nightOf), b = settleVillage(seed, 0, v, people, noon, nightOf)
    run(a, noon + 300, ctx()); run(b, noon + 300, ctx(false))
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
  it('the new goal survives a save round trip, and an old save (goals before it) still decodes', () => {
    const w = newWorldAgents(1), s = settleVillage(seed, 0, v, people, noon, nightOf)
    run(s, noon + 60, ctx(true))
    w.villages[0] = s
    const key = agentsLayoutKey(seed, [people]), text = encodeAgents(w, key), back = decodeAgents(text, key)!
    expect(back.villages[0]!.agents.map((a) => a.goal)).toEqual(s.agents.map((a) => a.goal))
    expect(back.villages[0]!.agents.every((a) => a.goal === 'shelter')).toBe(true)
    const old = settleVillage(seed, 0, v, people, noon, nightOf)
    const w2 = newWorldAgents(1); w2.villages[0] = old
    expect(decodeAgents(encodeAgents(w2, key), key)).toBeDefined()
    // goal indexes 0..12 are the old encoding: an index of an old goal reads as before
    const parsed = JSON.parse(encodeAgents(w2, key)) as { villages: { agents: unknown[][] }[] }
    parsed.villages[0]!.agents.forEach((row) => { row[0] = 12 }) // 'greet', the last goal before shelter
    expect(decodeAgents(JSON.stringify(parsed), key)!.villages[0]!.agents.every((a) => a.goal === 'greet')).toBe(true)
  })
  it('nobody leaves together: the stay counts from the storm\'s end, each their own', () => {
    const s = settleVillage(seed, 0, v, people, noon, nightOf)
    run(s, noon + 200, ctx(true)) // (a long storm: the clock must not run on indoors)
    run(s, s.lastT + 0.25, ctx(false)) // one tick after it
    expect(sheltering(s)).toBe(s.agents.length)
    run(s, s.lastT + K.shelterStay + K.shelterStaySpread + 2, ctx(false))
    expect(sheltering(s)).toBe(0)
  })
  it('a shout or a homecoming (callOut) never brings a sheltering villager out into the storm', () => {
    const s = settleVillage(seed, 0, v, people, noon, nightOf)
    run(s, noon + 90, ctx(true))
    const before = s.agents.map((a) => a.goal)
    expect(callOut(s, { v, people }, 'gate', 5, 20)).toBe(0)
    expect(callOut(s, { v, people }, 'pierEnd', 4, 25)).toBe(0)
    expect(s.agents.map((a) => a.goal)).toEqual(before)
  })
  it('she stands beside her bed, not in it', () => {
    const s = settleVillage(seed, 0, v, people, noon, nightOf)
    run(s, noon + 90, ctx(true))
    let checked = 0
    s.agents.forEach((a, i) => {
      const bed = v.beds[people[i]!.bed]
      if (!bed || bed.house < 0) return
      const p = agentPose(a, people[i]!, v, noon + 90)
      expect(Math.hypot(p.x - bed.x, p.z - bed.z)).toBeGreaterThan(0.3)
      expect(p.lying).toBeUndefined()
      checked++
    })
    expect(checked).toBeGreaterThan(0)
  })
  it('after a storm at night the villager due for bed goes to bed instead of out', () => {
    const night = 3 * L + dayMoments().midnight
    const s = settleVillage(seed, 0, v, people, night, nightOf)
    run(s, night + 60, ctx(true))
    s.agents.forEach((a) => { a.goal = 'shelter'; a.tired = 0.95; a.t = 100; a.dur = 5 })
    run(s, s.lastT + 0.25, ctx(false))
    expect(s.agents.every((a) => a.goal === 'sleep')).toBe(true)
  })
  it('a docker\'s crate already off the store goes back on it when she goes in', () => {
    for (let sd = 1; sd <= 8; sd++) {
      const vv = layoutVillage(sd), pp = villagersOf(sd, 0, vv)
      if (!vv.garden) continue
      const c: AgentCtx = { seed: sd, v: vv, people: pp, night: nightOf, alarm: false, berthed: true, shelter: true }
      const t = sd * 0 + noon, s = settleVillage(sd, 0, vv, pp, t, nightOf)
      const a = s.agents.find((q) => q.goal !== 'sleep')!
      a.from = a.to; a.goal = 'load'; a.carry = 'crate'; a.t = 0; a.dur = 99
      const goods = s.garden!.goods
      stepVillage(s, c, t + 0.25)
      expect(a.carry).toBeUndefined()
      expect(s.garden!.goods).toBe(goods + 1)
      return
    }
    throw new Error('no village with a garden')
  })
  it('somebody asleep stays in bed in a storm', () => {
    const night = 3 * L + dayMoments().midnight
    const s = settleVillage(seed, 0, v, people, night, nightOf)
    const asleep = s.agents.filter((a) => a.goal === 'sleep').length
    expect(asleep).toBeGreaterThan(0)
    run(s, night + 20, ctx(true))
    expect(s.agents.filter((a) => a.goal === 'sleep').length).toBe(asleep)
  })
})

describe('Q558 S4: houseboat folk and rock-village residents', () => {
  afterEach(() => { resetMarinaCache(); resetOutcropCache() })
  it('houseboat folk go inside (not drawn) in a storm and come out after it', () => {
    const mc = [1, 5, 6, 7, 8, 14].flatMap((sd) => marinaFolkCtxs(sd))[0]!
    const s = settleMarina(mc, 1000, () => 0)
    let t = 1000
    const go = (until: number, sh: boolean): void => { while (t < until) { t += 0.25; stepMarina(s, mc, t, () => 0, sh) } }
    go(1090, true)
    expect(s.agents.every((a) => a.goal === 'shelter' && a.from === a.to)).toBe(true)
    expect(s.agents.every((a, i) => !marinaPose(a, mc.people[i]!, mc, t).visible)).toBe(true)
    go(1090 + 20, false)
    expect(s.agents.some((a) => a.goal === 'shelter')).toBe(false)
  })
  it('houseboat folk and residents stay after a long storm until it has passed, then leave each at their own time', () => {
    const mc = [1, 5, 6, 7, 8, 14].flatMap((sd) => marinaFolkCtxs(sd))[0]!
    const s = settleMarina(mc, 1000, () => 0)
    let t = 1000
    while (t < 1300) { t += 0.25; stepMarina(s, mc, t, () => 0, true) }
    t += 0.25; stepMarina(s, mc, t, () => 0, false)
    expect(s.agents.every((a) => a.goal === 'shelter')).toBe(true)
    while (t < 1320) { t += 0.25; stepMarina(s, mc, t, () => 0, false) }
    expect(s.agents.some((a) => a.goal === 'shelter')).toBe(false)
    const o = getOutcrops(1)[0]!, c = inhCtxOf(o), so = settleOutcrop(c, 1000)
    let u = 1000
    while (u < 1300) { u += 0.25; stepOutcrop(so, c, u, true) }
    u += 0.25; stepOutcrop(so, c, u, false)
    expect(so.agents.some((a) => a.goal === 'shelter')).toBe(true)
    while (u < 1320) { u += 0.25; stepOutcrop(so, c, u, false) }
    expect(so.agents.some((a) => a.goal === 'shelter')).toBe(false)
  })
  it('a houseboat person due for bed after the storm goes to sleep at her door, not out', () => {
    const mc = [1, 5, 6, 7, 8, 14].flatMap((sd) => marinaFolkCtxs(sd))[0]!
    const s = settleMarina(mc, 1000, () => 1)
    s.agents.forEach((a) => { a.goal = 'shelter'; a.tired = 0.95; a.t = 100; a.dur = 5; a.from = a.to })
    stepMarina(s, mc, s.lastT + 0.25, () => 1, false)
    expect(s.agents.every((a) => a.goal === 'sleep')).toBe(true)
  })
  it('rock-village residents gather at the door in a storm, the guard keeps his post; they go back after it', () => {
    const o = getOutcrops(1)[0]!, c = inhCtxOf(o)
    const s = settleOutcrop(c, 1000)
    let t = 1000
    const go = (until: number, sh: boolean): void => { while (t < until) { t += 0.25; stepOutcrop(s, c, t, sh) } }
    go(1120, true)
    s.agents.forEach((a, i) => expect(a.goal === 'shelter').toBe(c.people[i]!.role === 'resident'))
    go(1120 + 15, false)
    expect(s.agents.some((a) => a.goal === 'shelter')).toBe(false)
  })
})

describe('Q558 S4: lanterns light in a storm', () => {
  it('the storm level is 0 below lanternAt, 1 from lanternFull, monotone between', () => {
    const S = TUNING.stormLook
    expect(stormLanternLevel(0)).toBe(0)
    expect(stormLanternLevel(S.lanternAt)).toBe(0)
    expect(stormLanternLevel(S.lanternFull)).toBe(1)
    expect(stormLanternLevel(1)).toBe(1)
    let prev = 0
    for (let s = 0; s <= 1.0001; s += 0.05) { const v = stormLanternLevel(s); expect(v).toBeGreaterThanOrEqual(prev); prev = v }
  })
  it('the lantern level is the bigger of the night and the storm; no storm = the night itself', () => {
    expect(lanternNight(0, 0)).toBe(0)
    expect(lanternNight(0.7, 0)).toBe(0.7)
    expect(lanternLevel(lanternNight(0, 1))).toBeCloseTo(1)
    expect(lanternLevel(lanternNight(1, 1))).toBeCloseTo(1) // (night wins when it is more)
    expect(lanternLevel(lanternNight(0, 0.4))).toBeCloseTo(stormLanternLevel(0.4))
    expect(lanternLevel(lanternNight(0.6, 0.4))).toBeCloseTo(Math.max(lanternLevel(0.6), stormLanternLevel(0.4)))
  })
})

describe('Q558 S4: the stormwind on the ship', () => {
  const powered = (gale: { s: number; dx: number; dz: number } | undefined, heading: number, throttle: number, brake = 0, secs = 30) => {
    const wasWind = TUNING.ship.windEnabled
    TUNING.ship.windEnabled = false
    setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 }) // (flat ground: only the engine and the gale matter)
    try {
      const s = newShip(0, 0, heading)
      for (let i = 0; i < secs * 60; i++) stepShip(s, { steer: 0, gearDelta: 0, brake, throttle }, { dx: 1, dz: 0, speed: 0 }, 1, 1 / 60, undefined, gale)
      return s
    } finally { TUNING.ship.windEnabled = wasWind; setTerrainOverride(undefined) }
  }
  const east = { s: 1, dx: 1, dz: 0 }
  it('no gale or strength 0: exactly the old physics', () => {
    const a = powered(undefined, 0, 1), b = powered({ s: 0, dx: 1, dz: 0 }, 0, 1)
    expect(b.x).toBe(a.x); expect(b.z).toBe(a.z); expect(b.heading).toBe(a.heading)
  })
  it('a parked ship drifts downwind at full strength, about galeDrift m/s, and not at strength 0', () => {
    const s = powered(east, 0, 0, 0, 10)
    expect(s.x).toBeGreaterThan(K.galeDrift * 10 * 0.9)
    expect(Math.abs(s.z)).toBeLessThan(5)
    expect(powered({ s: 0, dx: 1, dz: 0 }, 0, 0, 0, 10).x).toBeCloseTo(0, 3)
  })
  it('the brake holds it against the stormwind (less drift)', () => {
    expect(powered(east, 0, 0, 1, 10).x).toBeLessThan(powered(east, 0, 0, 0, 10).x * (1 - K.galeBrake) * 1.05)
  })
  it('the top speed is cut by galeTopLoss', () => {
    const calm = speedOf(powered(undefined, 0, 1)), gale = speedOf(powered({ s: 1, dx: 0, dz: 0 }, 0, 1))
    expect(gale).toBeCloseTo(calm * (1 - K.galeTopLoss), 1)
  })
  it('it never traps the ship: full throttle straight upwind still makes headway, for every ship tier', () => {
    // heading psi faces (-sin psi, -cos psi): psi = PI/2 faces -x, i.e. against an eastward storm
    for (const tier of [undefined, 'shipSmall', 'shipLarge', 'dinghy', 'sailboat'] as const) {
      const wasWind = TUNING.ship.windEnabled
      TUNING.ship.windEnabled = false
      setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })
      try {
        const s = newShip(0, 0, Math.PI / 2)
        if (tier === 'dinghy') s.dinghy = true
        else if (tier === 'sailboat') s.sailboat = true
        else if (tier) s.tier = tier
        for (let i = 0; i < 60 * 40; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0, throttle: 1 }, { dx: 1, dz: 0, speed: 0 }, 1, 1 / 60, undefined, east)
        expect(s.x).toBeLessThan(-50) // (40 s: the large ship makes about 2.5 m/s net, the others more)
      } finally { TUNING.ship.windEnabled = wasWind; setTerrainOverride(undefined) }
    }
  })
  it('the wobble is deterministic and small, and steering still works', () => {
    const a = powered(east, 0, 1, 0, 20), b = powered(east, 0, 1, 0, 20)
    expect(a.heading).toBe(b.heading)
    expect(Math.abs(a.heading)).toBeLessThan(0.5)
  })
  it('stormGale: strength + the travel direction, none for the region storm alone', () => {
    const st = newStorms(1)
    const q = spawnStormOnTop(st, 0, 0, { dx: 0, dz: 1 })
    const g = stormGale(st, 0, 0)
    expect(g.s).toBeCloseTo(stormStrengthAt(st, 0, 0))
    expect(g.dx).toBeCloseTo(q.dx); expect(g.dz).toBeCloseTo(q.dz)
    expect(stormGale(newStorms(1), 0, 0)).toEqual({ s: 0, dx: 0, dz: 0 })
  })
  it('the perpetual region storm does not touch the ship at all, and a weak moving storm inside it gives only its own (weak) gale', () => {
    const r = withRegion(newStorms(1), 1)
    expect(r.region).toBeDefined()
    const half = TUNING.world.size / 2
    let at: [number, number] | undefined
    for (let x = -half; x <= half && !at; x += 25) for (let z = -half; z <= half && !at; z += 25) if (stormStrengthAt(r, x, z) >= 0.99) at = [x, z]
    expect(at).toBeDefined()
    const [px, pz] = at!
    expect(stormGale(r, px, pz)).toEqual({ s: 0, dx: 0, dz: 0 })
    const q = spawnStormOnTop(r, px, pz, { dx: 0, dz: 1 })
    let g = stormGale(r, px, pz)
    for (let k = 0; k < 400 && g.s > 0.25; k++) { q.x += 6; g = stormGale(r, px, pz) } // (slide it away until the point lies at its soft edge)
    expect(g.s).toBeGreaterThan(0)
    expect(g.s).toBeLessThanOrEqual(0.25)
    expect(stormStrengthAt(r, px, pz)).toBeGreaterThanOrEqual(0.99)
  })
})

describe('Q558 S4: wiring in src/main.ts', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the shelter check drops the region storm', () => {
    expect(src).toMatch(/const stormShelterAt = [\s\S]{0,300}region: undefined/)
  })
  it('every lantern consumer is lit by lanternNight (village, fleet, vessels, ship, trains)', () => {
    expect(src).toMatch(/const lampNight = lanternNight\(daylight\.night, stormHere\)/)
    expect(src).toMatch(/updateLanterns\(lampsNow\(\), lanternVillages, sim\.x, sim\.z, lampNight\)/)
    expect(src).toMatch(/setNightLevel\(lanternLevel\(lampNight\)\)/)
    expect(src).toMatch(/vesselLights\?\.update\(lightVessels\(\), sim\.x, sim\.z, lampNight\)/)
    expect(src).toMatch(/settings\.shipLanterns, lanternNight\(daylight\.night, stormHere\), dt/)
    expect(src).toMatch(/updateTrainGlows\(trainsState, trainCtx\?\.seed, lanternNight\(daylight\.night, stormHere\)/)
  })
  it('the gale is withheld while docked or queuing, in a fight, a race or the debug freeze', () => {
    const gale = src.slice(src.indexOf('const shipGaleNow'), src.indexOf('const shipGaleNow') + 700)
    expect(gale).toMatch(/!stormsOn \|\| vig \|\| dockBuild \|\| dock\.phase === 'waiting' \|\| race \|\| freeze\.frozen\) return undefined/)
    expect(gale).toMatch(/zoneGale\(storms, sim\.x, sim\.z, playerVessel, fight\?\.on \? undefined : stormGale\(/) // (Q750: the moving storms' gale is still withheld in a fight; the sailboat's zone gale is not)
    expect(src).toMatch(/windNow\(\), SEED, 1 \/ 60, colliders, [^\n]*shipGaleNow\(\)\)/)
  })
})
