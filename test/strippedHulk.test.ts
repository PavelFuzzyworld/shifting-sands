// Q525 (Pavel 2026-11-20: "if the player's ship is damaged, there needs to be a way to heal from the conquered pirate"; "stripped hulk sounds good"): taking a surrendered pirate's cargo
// also takes its stores (the player's hull is patched), and leaves it a stripped hulk that a fresh ship replaces after TUNING.pirates.hulkRespawn s, only out of view; a wreck's salvage patches too.
// Also: an ESCAPE ends the fight's News entry with "you escaped" (not "in progress").
import { describe, expect, it } from 'vitest'
import { LINE_BAND_BASE } from '../src/sim/pirateLine.ts'
import { decodePirates, encodePirates, endEngage, repairedHull, respawnHulk, salvageWreck, spawnPirates, stepPirates, stripHulk, wreckNear } from '../src/sim/pirates.ts'
import { newDuel, outcomeId, stepFight, shipOf, type Poses } from '../src/sim/fight.ts'
import { OUTCOME_IDS, eventLine } from '../src/sim/eventLog.ts'
import { OUTCOME_ONGOING } from '../src/sim/shotReport.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { winBeats } from '../src/sim/outcomeScene.ts'
import { outcomeText } from '../src/content/outcome.ts'
import { shotWords } from '../src/content/battle.ts'

const w = getWorld(1), K = TUNING.pirates
const band = () => { const st = spawnPirates(1, w.routes); return { st, p: st.ships.find((q) => !q.leg)! } }
const far = { x: 1e5, z: 1e5, vx: 0, vz: 0 }

describe('the repair', () => {
  it('adds the points, never above full, and says how many really went in', () => {
    expect(repairedHull(6, 12, K.stripRepair)).toEqual({ hull: 10, healed: 4 })
    expect(repairedHull(10, 12, K.stripRepair)).toEqual({ hull: 12, healed: 2 })
    expect(repairedHull(12, 12, K.stripRepair)).toEqual({ hull: 12, healed: 0 })
    expect(repairedHull(11, 12, K.salvageRepair)).toEqual({ hull: 12, healed: 1 })
  })
  it('a vessel with no hull (max 0) is never repaired and nothing breaks', () => {
    expect(repairedHull(0, 0, K.stripRepair)).toEqual({ hull: 0, healed: 0 })
    expect(repairedHull(3, 0, 4)).toEqual({ hull: 3, healed: 0 })
  })
  it('the placeholders are the ones Pavel agreed to: 4 on a taken cargo, 2 on a salvage, 900 s for a fresh ship', () => {
    expect([K.stripRepair, K.salvageRepair, K.hulkRespawn]).toEqual([4, 2, 900])
  })
  it('the surrender scene says the repair; without one it says only the cargo', () => {
    expect(winBeats('robbed', 2, { a: 6, b: 10, d: 4 })[0]!.sub).toBe(outcomeText('robbedMendSub', { n: 2, d: 4, a: 6, b: 10 }))
    expect(winBeats('robbed', 2)[0]!.sub).toBe(outcomeText('robbedSub', { n: 2 }))
  })
})

describe('the stripped hulk', () => {
  it('Take: a wreck with nothing left to salvage, its fresh ship due after hulkRespawn s', () => {
    const { p } = band()
    endEngage(p, 'robbed'); stripHulk(p)
    expect(p).toMatchObject({ state: 'beaten', hulk: true, salvaged: true, cargo: false, timer: K.hulkRespawn })
    expect(salvageWreck(p)).toBe(false)
    expect(wreckNear({ ships: [p], warned: [], tick: 0 }, p.x, p.z, 50)).toBeUndefined()
  })
  it('Let them go: no hulk, the pirate flees as before and keeps its cargo', () => {
    const { p } = band()
    endEngage(p, 'spared')
    expect(p).toMatchObject({ state: 'fled', hulk: false, cargo: true, salvaged: false })
  })
  it('a sunk pirate is an ordinary wreck: salvageable once, never replaced', () => {
    const { st, p } = band()
    endEngage(p, 'sunk')
    expect(p).toMatchObject({ state: 'beaten', hulk: false, salvaged: false })
    expect(wreckNear(st, p.x, p.z, 50)).toBe(p)
    expect(salvageWreck(p)).toBe(true); expect(salvageWreck(p)).toBe(false)
    for (let i = 0; i < 2000; i++) respawnHulk(st, { routes: w.routes, player: far }, 1)
    expect(p.state).toBe('beaten')
  })
  it('the countdown runs in live time; a hulk in view waits; out of view a fresh ship (full hold, hunting only after regroup) takes the band', () => {
    const { st, p } = band(), clear = K.sight * 1.5
    endEngage(p, 'robbed'); stripHulk(p)
    const hx = p.x, hz = p.z
    for (let t = 0; t < K.hulkRespawn - 2; t++) expect(respawnHulk(st, { routes: w.routes, player: far }, 1)).toBe(0)
    expect(p.state).toBe('beaten')
    for (let i = 0; i < 50; i++) respawnHulk(st, { routes: w.routes, player: { x: hx + clear - 5, z: hz, vx: 0, vz: 0 } }, 1) // (in view: it waits, however long)
    expect(p).toMatchObject({ state: 'beaten', hulk: true, timer: 0 })
    expect(respawnHulk(st, { routes: w.routes, player: { x: hx + clear + 5, z: hz, vx: 0, vz: 0 } }, 1)).toBe(1)
    expect(p).toMatchObject({ state: 'patrol', hulk: false, salvaged: false, cargo: true }); expect(p.hold).toBeGreaterThanOrEqual(K.regroup)
    expect(respawnHulk(st, { routes: w.routes, player: far }, 1)).toBe(0) // (once)
  })
  it('stepPirates runs the countdown', () => {
    const { st, p } = band()
    endEngage(p, 'robbed'); stripHulk(p)
    const ctx = { seed: 1, routes: w.routes, hunt: false, hash: w.hash, player: far }
    for (let i = 0; i < 60 * 30; i++) stepPirates(st, ctx, 1 / 60)
    expect(p.timer).toBeCloseTo(K.hulkRespawn - 30, 0)
  })
  it('the hulk and its timer are saved and loaded; a save from before (15 numbers) loads as no hulk', () => {
    const { st, p } = band()
    endEngage(p, 'robbed'); stripHulk(p); p.timer = 321
    const back = decodePirates(encodePirates(st), w.routes, 1e5, 1)!, q = back.ships.find((s) => s.id === p.id)!
    expect(q).toMatchObject({ state: 'beaten', hulk: true, salvaged: true, timer: 321 })
    const old = JSON.parse(encodePirates(st)) as unknown[][]
    for (const row of old.slice(2)) row.length = 15
    const o = decodePirates(JSON.stringify(old), w.routes, 1e5, 1)!
    expect(o.ships.find((s) => s.id === p.id)).toMatchObject({ state: 'beaten', hulk: false, salvaged: true })
    expect(respawnHulk(o, { routes: w.routes, player: far }, 1e4)).toBe(0) // (an old wreck stays a wreck)
  })
  it('a pirate-line ship whose cargo was taken is stripped too, but keeps its own lineRespawn timer', () => {
    const st = spawnPirates(1, w.routes), p = st.ships.find((q) => q.id === LINE_BAND_BASE + 1)!
    endEngage(p, 'robbed'); stripHulk(p)
    expect(p).toMatchObject({ state: 'beaten', hulk: true, salvaged: true, timer: K.lineRespawn })
    expect(respawnHulk(st, { routes: w.routes, player: far }, 1e4)).toBe(0) // (the line's own respawn replaces it, src/sim/pirates.ts respawnLine)
  })
})

describe('an escape ends the fight\'s News entry', () => {
  it('the end event of an escape reads "you escaped" in the log, not "in progress"', () => {
    const f = newDuel(1, 'pirateMedium', 'ship'), poses: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: TUNING.battle.escape + 5, z: 0, heading: 0 } }
    const ev = stepFight(f, 0.05, poses)
    expect(shipOf(f, 'you:0')!.status).toBe('escaped')
    const end = ev.find((e) => e.kind === 'end')
    expect(end).toBeDefined()
    const outcome = OUTCOME_IDS.indexOf(outcomeId((end as { outcome: Parameters<typeof outcomeId>[0] }).outcome))
    expect(outcome).toBe(5); expect(outcome).not.toBe(OUTCOME_ONGOING)
    expect(eventLine({ kind: 'fight', v: 0, n: outcome }, ['Sandhaven'])).toBe(shotWords('fightGroup', { village: 'Sandhaven', outcome: shotWords('out5') }))
  })
})
