import { describe, expect, it } from 'vitest'
import { dockFrame, lanePoint, newRun, planDocking, planEnd, planUndocking, stepRun, type DockOffer, type DockPlan } from '../src/sim/autodock.ts'
import { abortDock, canQueue, cinematic, interactOffer, kinematic, menuStep, newDock, savePose, startUndock, stepBars, stepDock, type DockInput, type DockState } from '../src/sim/dockFlow.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { dockAt } from '../src/sim/dockFlow.ts'
import { villageRows, type VillageRow } from '../src/sim/villageMenu.ts'
import { getWorld } from '../src/sim/world.ts'

const D = TUNING.dock, DT = 1 / 60
const v = getWorld(1).villages[0]!.village, f = dockFrame(v, 0, 0)!
// (Q471: the village screen is a dial now; the list menu the flow still drives is the sail logo screen and the train menu: three generic rows stand in: one live when `aboard`, one always greyed, Undock)
const rowsFor = (aboard = 0): VillageRow[] => [{ id: 'pickUp', label: 'A', enabled: aboard > 0 }, { id: 'repair', label: 'B', enabled: false }, { id: 'undock', label: 'Undock', enabled: true }]
const out60 = lanePoint(f, -40) // (Q338: on the lane 40 m before the quay, facing along it; the name is the old 'out')
const shipOut = { x: out60.x, z: out60.z, heading: f.moor.heading, speed: 0 }
const offer: DockOffer = { vi: 0, slot: 0, dist: 40, state: 'ok' }
const inp = (o: Partial<DockInput> = {}): DockInput => ({ offer, holdDown: false, busy: false, skip: false, menu: { move: 0, select: false, back: false }, rows: rowsFor(), plan: () => planDocking(shipOut, f, undefined, 1), unplan: () => planUndocking(f, undefined, 1), blocked: false, ship: shipOut, dt: DT, ...o })
/** Steps until `phase` or `n` ticks. */
function until(s: DockState, phase: string, o: Partial<DockInput>, n = 20000): string[] {
  const types: string[] = []
  for (let i = 0; i < n && s.phase !== phase; i++) for (const e of stepDock(s, inp(o)).events) types.push(e.type)
  return types
}

describe('dock flow', () => {
  it('Q365: a dock in use can be held to get in line; waiting is a letterboxed, non-kinematic time-lapse that docks as soon as the dock is free', () => {
    const taken = { ...offer, state: 'taken' as const }, s = newDock()
    expect(canQueue(taken, 0)).toBe(true); expect(canQueue(taken, D.offerSpeed + 1)).toBe(false); expect(canQueue(offer, 0)).toBe(false)
    stepDock(s, inp({ offer: taken }))
    expect(stepDock(s, inp({ offer: taken, holdDown: true })).events).toEqual([{ type: 'holdStart' }])
    const ev = until(s, 'waiting', { offer: taken, holdDown: true }, D.holdSeconds * 60 + 5)
    expect(ev).toContain('queueStart'); expect(s.phase).toBe('waiting')
    expect(cinematic(s)).toBe(true); expect(kinematic(s)).toBe(false)
    for (let i = 0; i < 100; i++) stepDock(s, inp({ offer: undefined, free: false, worldDt: 8 / 60 }))
    expect(s.phase).toBe('waiting'); expect(s.wait).toBeCloseTo(100 * 8 / 60, 3)
    expect(stepDock(s, inp({ offer: undefined, free: true, plan: () => 'blocked' as const })).events).toEqual([]) // (a plan that fails waits on)
    const ev2 = until(s, 'docking', { offer: undefined, free: true }, 60) // (the next try comes 0.5 s after the failed one)
    expect(ev2).toEqual(['dockStart']); expect(s.phase).toBe('docking')
  })
  it('Q365: too fast for a line cancels its hold; a line that never frees gives the ship back after queueMax world seconds (latched)', () => {
    const taken = { ...offer, state: 'taken' as const }, s = newDock()
    stepDock(s, inp({ offer: taken })); stepDock(s, inp({ offer: taken, holdDown: true })); expect(s.phase).toBe('holding')
    expect(stepDock(s, inp({ offer: taken, holdDown: true, ship: { ...shipOut, speed: D.offerSpeed + 1 } })).events).toEqual([{ type: 'holdCancel' }])
    const w = newDock(); stepDock(w, inp({ offer: taken })); stepDock(w, inp({ offer: taken, holdDown: true })); until(w, 'waiting', { offer: taken, holdDown: true }, D.holdSeconds * 60 + 5)
    const ev = until(w, 'prompt', { offer: undefined, free: false, worldDt: 1 }, D.queueMax + 2)
    expect(ev).toEqual(['queueGiveUp']); expect(w.latch).toBe(true)
  })
  it('Q365: busy (a walk) starts no line hold and cancels one; a failed plan is tried again only every 0.5 s; abortDock leaves the line', () => {
    const taken = { ...offer, state: 'taken' as const }, s = newDock()
    stepDock(s, inp({ offer: taken })); stepDock(s, inp({ offer: taken, holdDown: true, busy: true })); expect(s.phase).toBe('prompt')
    stepDock(s, inp({ offer: taken, holdDown: true })); expect(s.phase).toBe('holding')
    expect(stepDock(s, inp({ offer: taken, holdDown: true, busy: true })).events).toEqual([{ type: 'holdCancel' }])
    const w = newDock(); stepDock(w, inp({ offer: taken })); stepDock(w, inp({ offer: taken, holdDown: true })); until(w, 'waiting', { offer: taken, holdDown: true }, D.holdSeconds * 60 + 5)
    let tries = 0
    for (let i = 0; i < 60; i++) stepDock(w, inp({ offer: undefined, free: true, plan: () => { tries++; return 'blocked' as const } }))
    expect(tries).toBe(2); expect(w.phase).toBe('waiting')
    abortDock(w); expect(w).toMatchObject({ phase: 'idle', wait: 0, bars: 0 })
  })
  it('Q365: a dock that frees while the line hold runs simply docks', () => {
    const taken = { ...offer, state: 'taken' as const }, s = newDock()
    stepDock(s, inp({ offer: taken })); stepDock(s, inp({ offer: taken, holdDown: true }))
    const ev = until(s, 'docking', { holdDown: true }, D.holdSeconds * 60 + 5)
    expect(ev).toContain('dockStart'); expect(ev).not.toContain('queueStart')
  })
  it('idle -> prompt when a dock is offered, back to idle when it goes', () => {
    const s = newDock()
    stepDock(s, inp()); expect(s).toMatchObject({ phase: 'prompt', vi: 0, slot: 0 })
    stepDock(s, inp({ offer: undefined })); expect(s).toMatchObject({ phase: 'idle', vi: -1 })
  })
  it('holding Interact fills the ring over holdSeconds, then docking starts; releasing early cancels', () => {
    const s = newDock()
    stepDock(s, inp())
    expect(stepDock(s, inp({ holdDown: true })).events).toEqual([{ type: 'holdStart' }]); expect(s.phase).toBe('holding')
    for (let i = 0; i < 60; i++) stepDock(s, inp({ holdDown: true }))
    expect(s.hold).toBeCloseTo(1, 1)
    expect(stepDock(s, inp()).events).toEqual([{ type: 'holdCancel' }]); expect(s).toMatchObject({ phase: 'prompt', hold: 0 })
    stepDock(s, inp({ holdDown: true })); expect(s.phase).toBe('holding')
    const ev: string[] = []
    for (let i = 0; i < D.holdSeconds * 60 + 2; i++) for (const e of stepDock(s, inp({ holdDown: true })).events) ev.push(e.type)
    expect(ev).toContain('dockStart'); expect(s.phase).toBe('docking')
    expect(kinematic(s)).toBe(true); expect(cinematic(s)).toBe(true)
  })
  it('a hold is cancelled when the offer goes, changes dock or the ship is too fast; busy and the latch stop a new hold', () => {
    for (const bad of [undefined, { ...offer, slot: 1 }, { ...offer, state: 'tooFast' as const }]) {
      const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); stepDock(s, inp({ holdDown: true }))
      expect(s.phase).toBe('holding')
      expect(stepDock(s, inp({ holdDown: true, offer: bad })).events).toEqual([{ type: 'holdCancel' }])
      expect(s.phase).toBe(bad ? 'prompt' : 'idle')
    }
    const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true, busy: true })); expect(s.phase).toBe('prompt')
    stepDock(s, inp({ holdDown: true, offer: { ...offer, state: 'tooFast' } })); expect(s.phase).toBe('prompt')
  })
  it('a failed plan flashes planFail once, latches until Interact is released', () => {
    const s = newDock(); stepDock(s, inp())
    const fail = inp({ holdDown: true, plan: () => 'blocked' as const })
    expect(stepDock(s, fail).events).toEqual([{ type: 'planFail', why: 'blocked' }]); expect(s).toMatchObject({ phase: 'prompt', latch: true })
    expect(stepDock(s, fail).events).toEqual([])
    stepDock(s, inp()); expect(s.latch).toBe(false)
  })
  it('the whole cycle: docking -> docked at the moor (exact) -> menu -> Undock -> undocking -> idle with a velocity along the lane (forward, Q338); bars follow the cinematics', () => {
    const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true }))
    until(s, 'docking', { holdDown: true })
    let barsMax = 0, last: ReturnType<typeof stepDock> | undefined
    for (let i = 0; i < 20000 && s.phase === 'docking'; i++) { last = stepDock(s, inp({ offer: undefined })); barsMax = Math.max(barsMax, s.bars) }
    expect(s.phase).toBe('docked'); expect(barsMax).toBe(1)
    expect(last!.pose).toMatchObject({ x: f.moor.x, z: f.moor.z, heading: f.moor.heading, vx: 0, vz: 0 })
    expect(last!.events.map((e) => e.type)).toEqual(['docked'])
    for (let i = 0; i < 60; i++) stepDock(s, inp({ offer: undefined })); expect(s.bars).toBe(0) // the menu has no bars
    expect(stepDock(s, inp({ menu: { move: 0, select: false, back: false } })).pose).toMatchObject({ x: f.moor.x })
    expect(s.menu.sel).toBe(rowsFor().findIndex((r) => r.id === 'undock')) // nobody aboard: the Undock row (found by id: the menu grows rows)
    const r = stepDock(s, inp({ menu: { move: 0, select: true, back: false } }))
    expect(r.events).toEqual([{ type: 'row', row: 'undock' }])
    expect(startUndock(s, planUndocking(f, undefined, 1)).type).toBe('undockStart')
    expect(s.phase).toBe('undocking')
    const evs: DockEvent2[] = []
    let ticks = 0
    for (; ticks < 20000 && s.phase === 'undocking'; ticks++) evs.push(...stepDock(s, inp({ holdDown: true })).events)
    expect(ticks / 60, 'only the last TUNING.cine.last seconds are shown').toBeLessThanOrEqual(TUNING.cine.last + 0.2)
    expect(s.phase).toBe('idle'); expect(s.latch).toBe(true)
    const u = evs.find((e) => e.type === 'undocked') as unknown as { vx: number; vz: number }
    expect(Math.hypot(u.vx, u.vz)).toBeCloseTo(D.outSpeed, 9)
    expect(u.vx * f.out[0] + u.vz * f.out[1]).toBeGreaterThan(0) // forward along the lane (the way the ship faces)
    stepDock(s, inp({ holdDown: true })); expect(s.phase).toBe('prompt') // still holding: no instant re-dock
  })
  it('skip jumps to the end of the cinematic (docked on the moor / the lead-out point)', () => {
    const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true })
    for (let i = 0; i < 100; i++) stepDock(s, inp({ offer: undefined }))
    const r = stepDock(s, inp({ offer: undefined, skip: true }))
    expect(r.events.map((e) => e.type)).toEqual(['skipped', 'docked']); expect(s.phase).toBe('docked')
    expect(r.pose).toMatchObject({ x: f.moor.x, z: f.moor.z })
    startUndock(s, planUndocking(f, undefined, 1))
    const r2 = stepDock(s, inp({ skip: true }))
    expect(r2.events.map((e) => e.type)).toEqual(['skipped', 'undocked']); expect(s.phase).toBe('idle')
    const lead = planEnd(planUndocking(f, undefined, 1)) // (the forward run's end, leadOut m along the lane)
    expect(Math.hypot(r2.pose!.x - lead.x, r2.pose!.z - lead.z)).toBeLessThan(1e-9)
  })
  it('a blocked autopilot gives up after yieldTimeout (a skipped relocation)', () => {
    const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true })
    for (let i = 0; i < 60; i++) stepDock(s, inp({ offer: undefined }))
    const ev: string[] = []
    for (let i = 0; i < (D.yieldTimeout + 3) * 60 && s.phase === 'docking'; i++) for (const e of stepDock(s, inp({ offer: undefined, blocked: true })).events) ev.push(e.type)
    expect(ev).toEqual(['yieldTimeout', 'docked'])
  })
  it('undocking never teleports into a ship: with the end pose occupied a skip is ignored and the yield timeout starts again; once it is free both work', () => {
    const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true }); stepDock(s, inp({ offer: undefined, skip: true }))
    startUndock(s, planUndocking(f, undefined, 1))
    const occupied = { endClear: () => false }
    expect(stepDock(s, inp({ skip: true, ...occupied })).events).toEqual([]); expect(s.phase).toBe('undocking')
    for (let i = 0; i < (D.yieldTimeout + 3) * 60; i++) stepDock(s, inp({ blocked: true, ...occupied }))
    expect(s.phase).toBe('undocking')
    expect(stepDock(s, inp({ skip: true, endClear: () => true })).events.map((e) => e.type)).toEqual(['skipped', 'undocked'])
    const t = newDock(); stepDock(t, inp()); stepDock(t, inp({ holdDown: true })); until(t, 'docking', { holdDown: true }); stepDock(t, inp({ offer: undefined, skip: true })); startUndock(t, planUndocking(f, undefined, 1))
    const ev: string[] = []
    for (let i = 0; i < (D.yieldTimeout + 3) * 60 && t.phase === 'undocking'; i++) for (const e of stepDock(t, inp({ blocked: true })).events) ev.push(e.type)
    expect(ev).toEqual(['yieldTimeout', 'undocked'])
  })
  it('a reload while docked (the moor pose, facing along the lane) offers the dock again: the hold docks at once (no legs) and the Undock row leads to an undocking', () => {
    const s = newDock(), here = { ...f.moor, speed: 0 }, at = inp({ plan: () => planDocking(here, f, undefined, 1), ship: here })
    stepDock(s, at); stepDock(s, { ...at, holdDown: true })
    const ev: string[] = []
    for (let i = 0; i < D.holdSeconds * 60 + 5 && s.phase !== 'docked'; i++) for (const e of stepDock(s, { ...at, holdDown: true }).events) ev.push(e.type)
    for (let i = 0; i < 5 && s.phase !== 'docked'; i++) stepDock(s, { ...at, offer: undefined })
    expect(s.phase).toBe('docked')
    startUndock(s, planUndocking(f, undefined, 1)); expect(s.phase).toBe('undocking')
  })
  it('the menu: move over enabled rows, back selects Undock, a pick activates an enabled row only', () => {
    const rows = rowsFor(2), s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true }); stepDock(s, inp({ offer: undefined, skip: true, rows }))
    expect(s.phase).toBe('docked'); expect(s.menu.sel).toBe(0) // the first row is live
    const undock = rows.findIndex((r) => r.id === 'undock') // (found by id: the menu grows rows)
    stepDock(s, inp({ rows, menu: { move: 1, select: false, back: false } })); expect(s.menu.sel).toBe(rows.findIndex((r, i) => i > 0 && r.enabled)) // (the next enabled row; the second row is greyed)
    for (let i = 0; i < rows.length && s.menu.sel !== undock; i++) stepDock(s, inp({ rows, menu: { move: 1, select: false, back: false } }))
    expect(s.menu.sel).toBe(undock)
    stepDock(s, inp({ rows, menu: { move: 1, select: false, back: false } })); expect(s.menu.sel).toBe(0) // wraps
    stepDock(s, inp({ rows, menu: { move: 0, select: false, back: true } })); expect(s.menu.sel).toBe(undock)
    expect(stepDock(s, inp({ rows, menu: { move: 0, select: false, back: false, pick: rows.findIndex((r) => r.id === 'repair') } })).events).toEqual([{ type: 'refused', row: 'repair' }]) // a greyed row: nothing happens, the speaker shakes her head (Q327)
    expect(stepDock(s, inp({ rows, menu: { move: 0, select: false, back: false, pick: rows.findIndex((r) => r.id === 'pickUp') } })).events).toEqual([{ type: 'row', row: 'pickUp' }])
  })
  it('abort from every phase gives idle with nothing left, bars 0', () => {
    const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true })
    for (let i = 0; i < 30; i++) stepDock(s, inp({ offer: undefined }))
    expect(s.bars).toBeGreaterThan(0)
    abortDock(s)
    expect(s).toMatchObject({ phase: 'idle', plan: undefined, run: undefined, bars: 0, vi: -1 })
  })
  it('savePose: docking / docked = the moor, undocking = the lead-out point, else the sim pose', () => {
    const s = newDock(), sim = { x: 1, z: 2, heading: 3 }
    expect(savePose(s, sim)).toEqual({ ...sim, still: false })
    stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true })
    expect(savePose(s, sim)).toMatchObject({ x: f.moor.x, z: f.moor.z, still: true })
    stepDock(s, inp({ offer: undefined, skip: true })); startUndock(s, planUndocking(f, undefined, 1))
    const p = savePose(s, sim), lead = planEnd(planUndocking(f, undefined, 1))
    expect(p).toMatchObject({ x: lead.x, z: lead.z, still: true })
  })
  it('a gap in the calls changes nothing (paused: the caller does not step)', () => {
    const a = newDock(), b = newDock()
    for (const s of [a, b]) { stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true }) }
    for (let i = 0; i < 100; i++) { stepDock(a, inp({ offer: undefined })); stepDock(b, inp({ offer: undefined })) }
    for (let i = 0; i < 100; i++) stepDock(a, inp({ offer: undefined }))
    for (let i = 0; i < 100; i++) stepDock(b, inp({ offer: undefined }))
    expect(JSON.stringify(a.run)).toBe(JSON.stringify(b.run))
  })
})

type DockEvent2 = { type: string }

describe('Q366 / 2026-11-20: Back (Circle) on a list screen', () => {
  it('is Done at once on the logo and Ships lists, and still goes to Undock on any other list', () => {
    const back = { move: 0 as const, select: false, back: true }
    const logoInfo = { name: 'X', slot: 0, slots: 3, people: 10, lost: 0, home: 0, trading: true, aboardHere: 0, logo: { icon: 'star', colour: 'teal', editing: true } }
    const shipsInfo = { ...logoInfo, logo: undefined, ships: { current: 'sailboat' as const, offers: [{ id: 'sailboat' as const, block: { why: 'current' as const } }, { id: 'ship' as const }], travellers: 0, used: 0, cap: 8, editing: true } }
    const plain = rowsFor(0) // (the village screen has no list rows since Q471: any other list, e.g. the train menu's, goes to Undock)
    for (const [info, done] of [[logoInfo, 'logoDone'], [shipsInfo, 'shipsDone']] as const) {
      const rows = villageRows(info), s = newDock()
      dockAt(s, f, rows)
      s.menu.sel = 0
      const ev = stepDock(s, inp({ rows, menu: back }))
      expect(JSON.stringify(ev)).toContain(`"row":"${done}"`)
    }
    const s = newDock()
    dockAt(s, f, plain)
    s.menu.sel = 0
    stepDock(s, inp({ rows: plain, menu: back }))
    expect(plain[s.menu.sel]!.id).toBe('undock')
  })
})

describe('interactOffer', () => {
  it('a traveller beats a dock beats bringing someone home, each with its too-fast variant', () => {
    const land = { state: 'ok' as const, count: 2 }, dock = { state: 'ok' as const }
    expect(interactOffer('ok', dock, land)).toEqual({ kind: 'board', state: 'ok' })
    expect(interactOffer('tooFast', dock, land)).toEqual({ kind: 'board', state: 'tooFast' })
    expect(interactOffer(undefined, dock, land)).toEqual({ kind: 'dock', state: 'ok' })
    expect(interactOffer(undefined, { state: 'tooFast' }, land)).toEqual({ kind: 'dock', state: 'tooFast' })
    expect(interactOffer(undefined, undefined, land)).toEqual({ kind: 'land', state: 'ok', count: 2 })
    expect(interactOffer(undefined, undefined, undefined)).toBeUndefined()
  })
})

describe('hub menu helpers and the train offer (Q312)', () => {
  const rows = [{ id: 'a', label: 'A', enabled: false }, { id: 'b', label: 'B', enabled: true }, { id: 'undock', label: 'U', enabled: true }]
  it('menuStep moves over enabled rows, back goes to the undock row, choosing a disabled row is refused, a pick selects and chooses', () => {
    expect(menuStep(1, rows, { move: 1, select: false, back: false })).toEqual({ sel: 2 })
    expect(menuStep(2, rows, { move: 1, select: false, back: false })).toEqual({ sel: 1 }) // (wraps past the disabled one)
    expect(menuStep(1, rows, { move: 0, select: false, back: true })).toEqual({ sel: 2 })
    expect(menuStep(1, rows, { move: 0, select: true, back: false })).toEqual({ sel: 1, choose: 1 })
    expect(menuStep(1, rows, { move: 0, select: false, back: false, pick: 0 })).toEqual({ sel: 0, refused: 0 })
    expect(menuStep(0, rows, { move: 0, select: false, back: false, pick: 2 })).toEqual({ sel: 2, choose: 2 })
  })
  it('stepBars eases toward 1 while a cinematic plays and back to 0, barSeconds for the whole slide', () => {
    let b = 0
    for (let i = 0; i < TUNING.dock.barSeconds * 60 + 1; i++) b = stepBars(b, true, 1 / 60)
    expect(b).toBe(1)
    b = stepBars(b, false, 1 / 60); expect(b).toBeCloseTo(1 - 1 / 60 / TUNING.dock.barSeconds, 9)
  })
  it('a train is offered after a stranded traveller and a usable dock, before bringing one home; a train that cannot be used gives way to HOME, a dock that cannot be used to a train that can', () => {
    const land = { state: 'ok' as const, count: 1 }
    expect(interactOffer('ok', { state: 'ok' }, land, { state: 'ok' })).toEqual({ kind: 'board', state: 'ok' })
    expect(interactOffer(undefined, { state: 'ok' }, land, { state: 'ok' })).toEqual({ kind: 'dock', state: 'ok' })
    expect(interactOffer(undefined, { state: 'tooFast' }, land, { state: 'ok' })).toEqual({ kind: 'train', state: 'ok' })
    expect(interactOffer(undefined, undefined, land, { state: 'ok' })).toEqual({ kind: 'train', state: 'ok' })
    expect(interactOffer(undefined, undefined, land, { state: 'match' })).toEqual({ kind: 'land', state: 'ok', count: 1 })
    expect(interactOffer(undefined, undefined, undefined, { state: 'match' })).toEqual({ kind: 'train', state: 'match' })
    expect(interactOffer(undefined, undefined, undefined, { state: 'side' })).toEqual({ kind: 'train', state: 'side' })
    expect(interactOffer(undefined, undefined, undefined, { state: 'busy' })).toEqual({ kind: 'train', state: 'busy' })
  })
  it('a find in reach (Q440): offered after the pirates and a usable dock; a find too fast for is shown only when nothing else is', () => {
    const land = { state: 'ok' as const, count: 1 }, find = { kind: 'dig' as const, state: 'ok' as const }
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, undefined, find)).toEqual({ kind: 'dig', state: 'ok' })
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, undefined, { kind: 'search', state: 'ok' })).toEqual({ kind: 'search', state: 'ok' })
    expect(interactOffer('ok', undefined, undefined, undefined, undefined, undefined, find)).toEqual({ kind: 'board', state: 'ok' })
    expect(interactOffer(undefined, { state: 'ok' }, land, undefined, undefined, undefined, find)).toEqual({ kind: 'dock', state: 'ok' })
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, { engage: true }, find)).toEqual({ kind: 'engage', state: 'ok' })
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, { wreck: true }, find)).toEqual({ kind: 'wreck', state: 'ok' })
    expect(interactOffer(undefined, undefined, land, undefined, undefined, undefined, find)).toEqual({ kind: 'dig', state: 'ok' })
    const slow = { kind: 'dig' as const, state: 'tooFast' as const }
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, undefined, slow)).toEqual({ kind: 'dig', state: 'tooFast' })
    expect(interactOffer(undefined, undefined, land, undefined, undefined, undefined, slow)).toEqual({ kind: 'land', state: 'ok', count: 1 })
    expect(interactOffer(undefined, undefined, undefined, undefined, { state: 'ok' }, undefined, slow)).toEqual({ kind: 'shout', state: 'ok' })
  })
})

describe('TUNING.cine (Pavel, 2026-11-17: a maximum cinematic time that shows just the last seconds)', () => {
  it('undocking starts jumped to its last seconds, but not onto a ship (then it plays from the moor)', () => {
    const plan = planUndocking(f, undefined, 1), a = newDock(), b = newDock()
    const ea = startUndock(a, plan) as { type: string; jumped?: unknown }, eb = startUndock(b, plan, () => false) as { type: string; jumped?: unknown }
    expect(ea.jumped).toBeDefined(); expect(eb.jumped).toBeUndefined()
  })
  it('a docking that runs past cine.max (a ship in the way that never clears for long) is forced to the moor: timeUp', () => {
    const s = newDock(); stepDock(s, inp()); stepDock(s, inp({ holdDown: true })); until(s, 'docking', { holdDown: true })
    const ev: string[] = []
    for (let i = 0; i < (TUNING.cine.max + 1) * 60 && s.phase === 'docking'; i++) for (const e of stepDock(s, inp({ offer: undefined, blocked: i % 120 < 100 })).events) ev.push(e.type) // (blocked, then free a moment: the yield timer restarts)
    expect(s.phase).toBe('docked'); expect(ev[0] === 'timeUp' || ev[0] === 'yieldTimeout').toBe(true)
  })
  it('waiting past cine.max with the dock free but no way in: the ship is put at the moor (timeUp, docked)', () => {
    const taken = { ...offer, state: 'taken' as const }, s = newDock()
    stepDock(s, inp({ offer: taken })); stepDock(s, inp({ offer: taken, holdDown: true })); until(s, 'waiting', { offer: taken, holdDown: true }, D.holdSeconds * 60 + 5)
    const ev: string[] = []
    let pose: { x: number } | undefined
    for (let i = 0; i < (TUNING.cine.max + 1) * 60 && s.phase === 'waiting'; i++) { const o = stepDock(s, inp({ offer: undefined, free: true, plan: () => 'blocked' as const, moorFrame: () => f })); for (const e of o.events) ev.push(e.type); pose = o.pose }
    expect(s.phase).toBe('docked'); expect(ev).toEqual(['timeUp', 'docked']); expect(pose?.x).toBe(f.moor.x)
  })
  it('waiting in line past cine.max asks the game to clear the dock (queueForce, once a second while it is not free)', () => {
    const taken = { ...offer, state: 'taken' as const }, s = newDock()
    stepDock(s, inp({ offer: taken })); stepDock(s, inp({ offer: taken, holdDown: true })); until(s, 'waiting', { offer: taken, holdDown: true }, D.holdSeconds * 60 + 5)
    const ev: string[] = []
    for (let i = 0; i < (TUNING.cine.max + 2.5) * 60; i++) for (const e of stepDock(s, inp({ offer: undefined, free: false, worldDt: DT })).events) ev.push(e.type)
    expect(ev).toEqual(['queueForce', 'queueForce', 'queueForce'])
    expect(stepDock(s, inp({ offer: undefined, free: true })).events.map((e) => e.type)).toEqual(['dockStart'])
  })
})

describe('the docking scene shows at most TUNING.cine.last (Pavel, 2026-11-16: "only showing the last 4.5 seconds")', () => {
  it('a long approach starts jumped to where sceneSeconds are left and then takes no longer; a short one is not jumped', async () => {
    const { startDocking, newDock: nd, stepDock: sd } = await import('../src/sim/dockFlow.ts')
    const far = lanePoint(f, -120), plan = planDocking({ x: far.x, z: far.z, heading: f.moor.heading, speed: 0 }, f, undefined, 1)
    expect(typeof plan).not.toBe('string')
    if (typeof plan === 'string') return
    const s = nd(), e = startDocking(s, 0, 0, plan, 0)
    expect(e.type === 'dockStart' && e.jumped).toBeTruthy()
    let t = 0
    while (s.phase === 'docking' && t < 60) { sd(s, inp({ plan: () => plan })); t += DT }
    expect(s.phase).toBe('docked')
    expect(t).toBeLessThanOrEqual(TUNING.cine.last + 0.2)
    const near = { ...f.moor, speed: 0 }, short = planDocking(near, f, undefined, 1)
    if (typeof short !== 'string') { const e2 = startDocking(nd(), 0, 0, short, 0); expect(e2.type === 'dockStart' && e2.jumped).toBeFalsy() }
  })
})

describe('leave and come back after undocking (Pavel, 2026-11-18)', () => {
  it('nearVillage: within rearmRange of any dock or dock site, beyond the dock offer and the shout range', async () => {
    const { nearVillage } = await import('../src/sim/dockFlow.ts')
    const { TUNING } = await import('../src/sim/tuning.ts')
    const v = { docks: [{ x: 0, z: 0 }], sites: [{ quay: { x: 0, z: 0 } }, { quay: { x: 40, z: 0 } }] }
    const R = TUNING.dock.rearmRange
    expect(R).toBeGreaterThan(TUNING.dock.offerRange)
    expect(R).toBeGreaterThan(60) // the shout range (src/sim/shout.ts SHOUT_RANGE)
    expect(nearVillage(v, 10, 0, R)).toBe(true)
    expect(nearVillage(v, 40 + R - 1, 0, R)).toBe(true) // (the second site still counts)
    expect(nearVillage(v, 40 + R + 1, 0, R)).toBe(false)
    expect(nearVillage({ docks: [], sites: [] }, 0, 0, R)).toBe(false)
  })

  it('Q443: make-way only while in line: a prompt or idle player is never moved, a waiting one follows the plan at world speed, then stays aside (no second plan)', () => {
    const quay = lanePoint(f, -40), plan: DockPlan = { frame: f, legs: [{ kind: 'in', length: 12, pose: (s) => ({ x: quay.x + 0 * s, z: quay.z + Math.min(s, 12), heading: f.moor.heading }), speed: 3, accel: 3, decel: 3, endSpeed: 0 }], pauseAfter: [0], length: 12 }
    let calls = 0
    const mk = (): DockPlan => { calls++; return plan }
    for (const phase of ['idle', 'prompt'] as const) {
      const s = newDock(); s.phase = phase
      const r = stepDock(s, inp({ offer: undefined, inTheWay: true, makeWay: mk }))
      expect(r.pose, phase).toBeUndefined(); expect(r.events, phase).toEqual([])
    }
    expect(calls, 'makeWay is not asked outside the line').toBe(0)
    const s = newDock(); s.phase = 'waiting'; s.vi = 1; s.slot = 0
    const r1 = stepDock(s, inp({ offer: undefined, inTheWay: true, makeWay: mk, worldDt: 8 * DT }))
    expect(r1.events).toEqual([{ type: 'makeWay' }]); expect(s.makingWay).toBe(true); expect(calls).toBe(1)
    const r2 = stepDock(s, inp({ offer: undefined, inTheWay: true, makeWay: mk, worldDt: 8 * DT }))
    expect(r2.pose, 'moves at world speed: 8 steps of 1/60 s a frame').toBeDefined()
    const ref = newRun(plan, 0); let want = stepRun(plan, ref, 1 / 60, false)
    for (let k = 1; k < 8; k++) want = stepRun(plan, ref, 1 / 60, false)
    expect(r2.pose).toMatchObject({ x: want.pose.x, z: want.pose.z })
    expect(s.run!.s, 'eight steps, not one').toBeCloseTo(ref.s, 9)
    let ev: string[] = []
    for (let i = 0; i < 120 && s.makingWay; i++) ev = ev.concat(stepDock(s, inp({ offer: undefined, inTheWay: true, makeWay: mk, worldDt: 8 * DT })).events.map((e) => e.type))
    expect(ev).toEqual(['madeWay']); expect(s.aside).toBe(true); expect(s.makingWay).toBe(false)
    for (let i = 0; i < 30; i++) stepDock(s, inp({ offer: undefined, inTheWay: true, makeWay: mk, worldDt: 8 * DT }))
    expect(calls, 'no second plan once aside').toBe(1); expect(s.phase).toBe('waiting')
    // a line that is given up and joined again makes way again
    const g = newDock(); g.phase = 'waiting'; g.vi = 1; g.slot = 0; g.aside = true
    const ev2 = until(g, 'prompt', { offer: undefined, free: false, worldDt: 1 }, D.queueMax + 2)
    expect(ev2).toEqual(['queueGiveUp']); expect(g.aside).toBe(false)
    const taken = { ...offer, state: 'taken' as const }
    stepDock(g, inp({ offer: taken })); g.latch = false
    g.phase = 'holding'; g.hold = D.holdSeconds
    stepDock(g, inp({ offer: taken, holdDown: true })); expect(g.phase).toBe('waiting')
    const before = calls
    stepDock(g, inp({ offer: undefined, inTheWay: true, makeWay: mk, worldDt: 8 * DT }))
    expect(calls, 'asked again in the second line').toBe(before + 1)
  })
})
