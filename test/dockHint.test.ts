import { describe, expect, it } from 'vitest'
import { dockFrame, offerDock, pathClear, planDocking, planEnd, type DockOffer } from '../src/sim/autodock.ts'
import { chained, type ColliderHash } from '../src/sim/collision.ts'
import { newDock, stepDock, interactOffer, type DockInput } from '../src/sim/dockFlow.ts'
import { applyAvailability, canHoldDock, canHoldTrain, dockHint, trainHint, feasibleNow, feasibleStaged, FEAS, newFeasibility } from '../src/sim/dockHint.ts'
import { dockText, DOCK_TEXT, touchLabel } from '../src/content/dock.ts'
import { TRAIN_TEXT, trainText } from '../src/content/trains.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const okOffer: DockOffer = { vi: 0, slot: 1, dist: 30, state: 'ok' }
const baseInput = (o: Partial<DockInput> = {}): DockInput => ({ offer: okOffer, holdDown: true, busy: false, skip: false, menu: { move: 0, select: false, back: false }, rows: [], plan: () => 'blocked', unplan: () => { throw new Error('no') }, blocked: false, ship: { x: 0, z: 0, heading: 0, speed: 0 }, dt: 1 / 60, ...o })

function staticWorld(seed: number) {
  const world = getWorld(seed); setPads(world.pads)
  const st = newPropStream(seed, world.villages.map((v) => v.village))
  for (const v of world.villages) updatePropStream(st, v.village.cx, v.village.cz, Infinity)
  return { world, hash: chained(world.hash, st.hash) as ColliderHash }
}

describe('the dock hint (Pavel 2026-11-15: say why, never a false hold to dock)', () => {
  it('the hold text only for an offer that can be used; every other state has its own reason', () => {
    expect(dockHint({ state: 'ok', dist: 30 })).toBe('hold')
    expect(dockHint({ state: 'tooFast', dist: 30 })).toBe('tooFast')
    expect(dockHint({ state: 'busy', dist: 30 })).toBe('busy')
    expect(dockHint({ state: 'taken', dist: 30 })).toBe('taken')
    expect(dockHint({ state: 'noPath', dist: 40 })).toBe('noPath')
    expect(dockHint({ state: 'noPath', dist: 5 })).toBe('noPathClose')
    for (const s of ['tooFast', 'busy', 'taken', 'noPath'] as const) expect(canHoldDock({ state: s })).toBe(false)
    expect(canHoldDock(okOffer)).toBe(true); expect(canHoldDock(undefined)).toBe(false)
  })
  it('the texts live in src/content/dock.ts and fill their placeholders', () => {
    expect(dockText('hold', { village: "Gale's End", n: 2 })).toBe("Hold to dock at Gale's End (dock 2)")
    expect(dockText('hold')).toBe('Hold to dock')
    expect(dockText('peopleAboard', { count: 3 })).toBe('3 of their people aboard: bring them home inside')
    for (const id of Object.keys(DOCK_TEXT) as (keyof typeof DOCK_TEXT)[]) expect(dockText(id, { village: 'X', n: 1, count: 1 }).length).toBeGreaterThan(5)
    expect(dockText('tooFast')).toBe('Slow down to dock')
  })
  it('availability: busy beats the path, tooFast / taken stay, a missing path becomes noPath', () => {
    expect(applyAvailability(okOffer, true, () => true)?.state).toBe('busy')
    expect(applyAvailability(okOffer, false, () => false)?.state).toBe('noPath')
    expect(applyAvailability(okOffer, false, () => true)).toBe(okOffer)
    const slow = { ...okOffer, state: 'tooFast' as const }
    expect(applyAvailability(slow, true, () => false)).toBe(slow)
    expect(applyAvailability({ ...okOffer, state: 'taken' }, false, () => false)?.state).toBe('taken')
    expect(applyAvailability(undefined, false, () => false)).toBeUndefined()
  })
  it('the feasibility cache recomputes only after a move > 1 m, a turn > 5 degrees, a new dock or 0.5 s', () => {
    const c = newFeasibility(); let calls = 0
    const f = (): boolean => { calls++; return calls < 100 }
    const ship = { x: 10, z: 10, heading: 1 }
    feasibleNow(c, ship, 0, 1, 1 / 60, f); expect(calls).toBe(1)
    for (let i = 0; i < 20; i++) feasibleNow(c, ship, 0, 1, 1 / 60, f) // 0.33 s
    expect(calls).toBe(1)
    feasibleNow(c, { ...ship, x: 10.9 }, 0, 1, 1 / 60, f); expect(calls).toBe(1)
    feasibleNow(c, { ...ship, x: 11.2 }, 0, 1, 1 / 60, f); expect(calls).toBe(2)
    feasibleNow(c, { x: 11.2, z: 10, heading: 1 + FEAS.turnRad * 0.9 }, 0, 1, 1 / 60, f); expect(calls).toBe(2)
    feasibleNow(c, { x: 11.2, z: 10, heading: 1 + FEAS.turnRad * 1.2 }, 0, 1, 1 / 60, f); expect(calls).toBe(3)
    feasibleNow(c, { x: 11.2, z: 10, heading: 1 + FEAS.turnRad * 1.2 }, 0, 2, 1 / 60, f); expect(calls).toBe(4) // another slot
    for (let i = 0; i < 31; i++) feasibleNow(c, { x: 11.2, z: 10, heading: 1 + FEAS.turnRad * 1.2 }, 0, 2, 1 / 60, f)
    expect(calls).toBe(5) // 0.5 s passed
  })
})

describe('no hold while the dock cannot be used', () => {
  for (const state of ['tooFast', 'busy', 'noPath', 'taken'] as const) {
    it(`state ${state}: holding Interact starts nothing and plans nothing`, () => {
      const s = newDock(); let planned = 0
      for (let i = 0; i < 300; i++) {
        const r = stepDock(s, baseInput({ offer: { ...okOffer, state }, plan: () => { planned++; return 'blocked' } }))
        expect(r.events).toEqual([])
      }
      expect(s.phase).toBe('prompt'); expect(s.hold).toBe(0); expect(planned).toBe(0)
    })
  }
  it('a busy walk (boarding / landing) blocks the hold even for an ok offer', () => {
    const s = newDock()
    for (let i = 0; i < 60; i++) stepDock(s, baseInput({ busy: true }))
    expect(s.phase).toBe('prompt')
  })
  it('a failing plan at the start flashes planFail once and latches until Interact is released', () => {
    const s = newDock(); let fails = 0
    for (let i = 0; i < 120; i++) fails += stepDock(s, baseInput()).events.filter((e) => e.type === 'planFail').length
    expect(fails).toBe(1); expect(s.phase).toBe('prompt')
    stepDock(s, baseInput({ holdDown: false })); expect(s.latch).toBe(false)
  })
  it('a dock that is only taken gives way to bringing a traveller home; board still wins', () => {
    expect(interactOffer(undefined, { state: 'taken' }, { state: 'ok', count: 2 })?.kind).toBe('land')
    expect(interactOffer(undefined, { state: 'taken' }, undefined)).toEqual({ kind: 'dock', state: 'taken' })
    expect(interactOffer(undefined, { state: 'noPath' }, { state: 'ok', count: 2 })?.kind).toBe('dock')
    expect(interactOffer('ok', { state: 'ok' }, undefined)?.kind).toBe('board')
  })
})

describe('offers when the berth is claimed', () => {
  it('every dock in range claimed: the nearest is offered as taken; a free dock in range beats it', () => {
    const { world } = staticWorld(1), wv = world.villages[2]!, v = wv.village
    const d = v.docks[1]!, ship = { x: d.x + v.harbor[0] * 25, z: d.z + v.harbor[1] * 25, vx: 0, vz: 0 }
    const vs = [{ vi: wv.index, found: true, village: v }]
    expect(offerDock(vs, ship, () => new Set())?.state).toBe('ok')
    const all = offerDock(vs, ship, () => new Set(v.docks.map((k) => k.slot)))
    expect(all?.state).toBe('taken')
    const some = offerDock(vs, ship, () => new Set([v.docks[1]!.slot]))
    expect(some?.state).toBe('ok'); expect(some?.slot).not.toBe(1)
    expect(offerDock(vs, { ...ship, x: ship.x + 500 }, () => new Set(v.docks.map((k) => k.slot)))).toBeUndefined()
  })
})

describe("Pavel's case: stopped in front of Gale's End dock 2 (seed 1)", () => {
  const { world, hash } = staticWorld(1), wv = world.villages.find((v) => v.name === "Gale's End")!, f = dockFrame(wv.village, wv.index, 1)!
  const rate = (dists: number[], lats: number[]): { ok: number; n: number } => {
    let ok = 0, n = 0
    for (const dist of dists) for (const lat of lats) for (let k = 0; k < 12; k++) {
      const x = f.moor.x + f.out[0] * dist + f.across[0] * lat, z = f.moor.z + f.out[1] * dist + f.across[1] * lat
      if (!pathClear(hash, 1, () => ({ x, z, heading: 0 }), 0)) continue
      n++; if (typeof planDocking({ x, z, heading: k * Math.PI / 6, speed: 0 }, f, hash, 1) !== 'string') ok++
    }
    return { ok, n }
  }
  it('15-40 m out, any heading every 30 degrees, up to 10 m off the lane: every pose plans', () => {
    const r = rate([15, 20, 25, 30, 35, 40], [-10, -5, 0, 5, 10])
    expect(r.n).toBeGreaterThan(300); expect(r.ok).toBe(r.n)
  })
  it('within the piers (0-12 m out, up to 14 m off the lane) the back-off fallback plans far more poses than the direct plan alone', () => {
    const dists = [0, 4, 8, 12], lats = [-14, -10, -5, 0, 5, 10, 14]
    const saved = TUNING.dock.backOffs.slice()
    TUNING.dock.backOffs = []; const before = rate(dists, lats)
    TUNING.dock.backOffs = saved; const after = rate(dists, lats)
    expect(after.n).toBe(before.n); expect(after.ok).toBeGreaterThan(before.ok); expect(after.ok / after.n).toBeGreaterThan(0.9)
  })
  it('a back-off plan ends on the moor, starts at the ship and is clear', () => {
    let seen = 0
    for (const dist of [4, 8]) for (let k = 0; k < 12; k++) {
      const p = { x: f.moor.x + f.out[0] * dist, z: f.moor.z + f.out[1] * dist, heading: k * Math.PI / 6 }
      const saved = TUNING.dock.backOffs.slice(); TUNING.dock.backOffs = []
      const direct = planDocking({ ...p, speed: 0 }, f, hash, 1); TUNING.dock.backOffs = saved
      const plan = planDocking({ ...p, speed: 0 }, f, hash, 1)
      if (typeof direct !== 'string' || typeof plan === 'string') continue
      seen++
      const first = plan.legs[0]!.pose(0), end = planEnd(plan)
      expect(Math.hypot(first.x - p.x, first.z - p.z)).toBeLessThan(1e-6)
      expect(Math.hypot(end.x - f.moor.x, end.z - f.moor.z)).toBeLessThan(1e-6)
      expect(plan.length).toBeLessThanOrEqual(TUNING.dock.maxPath)
      for (const leg of plan.legs) expect(pathClear(hash, 1, leg.pose, leg.length)).toBe(true)
    }
    expect(seen).toBeGreaterThan(0)
  })
  it('the staged feasibility keeps the last known answer while its job runs (2 steps a frame), takes the result when it is done, and restarts for another dock', () => {
    const c = newFeasibility(), ship = { x: 10, z: 10, heading: 1 }; let started = 0
    const mk = (answer: boolean, steps: number) => (): { step: (n: number) => boolean | undefined } => { started++; let left = steps; return { step: (n) => { left -= n; return left <= 0 ? answer : undefined } } }
    expect(feasibleStaged(c, ship, 0, 1, 1 / 60, mk(false, 5), 2)).toBe(true) // unknown yet: as it was (true at the start)
    expect(feasibleStaged(c, ship, 0, 1, 1 / 60, mk(false, 5), 2)).toBe(true)
    expect(feasibleStaged(c, ship, 0, 1, 1 / 60, mk(false, 5), 2)).toBe(false) // 3rd call: 6 >= 5 units
    expect(started).toBe(1)
    expect(feasibleStaged(c, ship, 0, 1, 1 / 60, mk(true, 5), 2)).toBe(false) // cached, no new job
    expect(started).toBe(1)
    expect(feasibleStaged(c, ship, 0, 2, 1 / 60, mk(true, 50), 2)).toBe(false) // another slot: a new job runs, the answer stays until it ends
    expect(started).toBe(2)
  })
})

describe('the train hint (Q312, Q315: say why, never a false hold to come alongside)', () => {
  it('the hold text only for an offer that can be used; every other state has its own reason; no text is empty', () => {
    expect(trainHint('ok')).toBe('hold')
    expect(trainHint('match')).toBe('match')
    expect(trainHint('side')).toBe('side')
    expect(trainHint('busy')).toBe('busy')
    expect(canHoldTrain({ state: 'ok' })).toBe(true)
    for (const s of ['match', 'side', 'busy'] as const) expect(canHoldTrain({ state: s })).toBe(false)
    expect(canHoldTrain(undefined)).toBe(false)
    for (const s of ['ok', 'match', 'side', 'busy'] as const) expect(trainText(trainHint(s), { train: 'The Silver Express' }).length).toBeGreaterThan(5)
    expect(trainText('hold', { train: 'The Silver Express' })).toBe('Hold to come alongside The Silver Express')
    for (const s of ['match', 'side', 'busy'] as const) expect(trainText(trainHint(s))).not.toMatch(/^Hold/) // (a reason never says Hold to ...)
    expect(Object.values(TRAIN_TEXT).some((t) => /\bcar\b/i.test(t)), 'no player-facing train text names a car (Q329: the train is one entity)').toBe(false)
    expect([touchLabel('board'), touchLabel('dock'), touchLabel('land'), touchLabel('train'), touchLabel(undefined)]).toEqual(['ABOARD', 'DOCK', 'HOME', 'TRAIN', 'ABOARD'])
  })
})
