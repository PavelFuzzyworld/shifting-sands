// Q497: the targeting panel's selection (src/sim/aimUi.ts): the label pad, L1 / R1 over the strip (greyed entries skipped), left / right's ammunition (round and round), the HOLD that does, the Yield question, close, taps, the outcome screens.
import { describe, expect, it } from 'vitest'
import { aimLayout } from '../src/sim/aimLayout.ts'
import { buildGrid, type GridShip } from '../src/sim/aimGrid.ts'
import { NO_INPUT, entryAction, entryState, holdShare, newAimUi, normalizeUi, pickOutcome, pickUi, stepAmmo, stepOutcome, stepUi, stripOf, usable, type AimCtx, type AimUi, type UiInput } from '../src/sim/aimUi.ts'
import { act, newDuel, newFight, pirateShip, playerShip, shipOf, stepFight, type Fight, type Poses } from '../src/sim/fight.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { Part } from '../src/sim/battle.ts'

const P: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 }, 'pir:1': { x: 38, z: 14, heading: 0 } }
const L = aimLayout(1280, 720, 1, false, 0)
const gshipOf = (id: string, x: number, y: number): GridShip => ({ ship: id, box: { x, y, w: 200, h: 120 }, gone: { hull: false, sails: false, gun: false, crew: false }, anchors: { sails: { x: x + 100, y: y + 10 }, hull: { x: x + 100, y: y + 110 }, gun: { x: x + 80, y: y + 80 }, crew: { x: x + 170, y: y + 60 } } })
const ctxOf = (f: Fight, poses: Poses = P): AimCtx => ({ f, poses, grid: buildGrid(f.ships.filter((s) => s.id.startsWith('pir')).map((s, i) => gshipOf(s.id, 500 + i * 380, 250)), L.stage, L.chip, 8) })
const inp = (o: Partial<UiInput> = {}): UiInput => ({ ...NO_INPUT, ...o })
const setup = () => { const f = newDuel(1, 'pirateMedium'); const c = ctxOf(f); return { f, c, ui: newAimUi(c) } }
const dt = 1 / 60
/** Holds Cross for `secs` s; returns the results. */
const holdFor = (ui: AimUi, c: AimCtx, secs: number) => { const r = []; for (let t = 0; t < secs; t += dt) r.push(stepUi(ui, c, inp({ hold: true, select: t === 0 }), dt)); return r }

describe('opening', () => {
  it('aims at the nearest foe\'s hull with the cannons chosen (the first usable entry), round shot, nothing held', () => {
    const { ui } = setup()
    expect(ui).toMatchObject({ actor: 'you:0', target: { ship: 'pir:0', part: 'hull' }, entry: 'cannons', ammo: 'round', confirm: false, hold: 0 })
  })
  it('the ammunition given at opening is kept (the panel opens with the last one chosen)', () => {
    const f = newDuel(1, 'pirateMedium'), c = ctxOf(f); expect(newAimUi(c, 'you:0', 'chain').ammo).toBe('chain'); expect(newAimUi(c).ammo).toBe('round')
  })
  it('with the cannons reloading the first usable entry is Brace; the strip lists the entries in order', () => {
    const f = newDuel(1, 'pirateMedium'); act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P)
    expect(newAimUi(ctxOf(f)).entry).toBe('brace'); expect(stripOf(f, 'you:0')).toEqual(['cannons', 'brace', 'patch', 'hail', 'yield'])
  })
  it('with two pirates the nearer is aimed first; a ship that leaves hands the aim to the other', () => {
    const f = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)]), c = ctxOf(f), ui = newAimUi(c)
    expect(ui.target.ship).toBe('pir:0'); shipOf(f, 'pir:0')!.status = 'sunk'; normalizeUi(ui, c); expect(ui.target).toEqual({ ship: 'pir:1', part: 'hull' })
  })
})

describe('the strip: the D-pad (up / down) skips greyed entries', () => {
  it('Patch is greyed at full hull and skipped both ways; the strip wraps', () => {
    const { c, ui } = setup()
    expect(usable(c, ui, 'patch')).toBe(false); expect(entryState(c, ui, 'patch')).toMatchObject({ ok: false, reason: 'full' })
    const seen: string[] = []; for (let i = 0; i < 5; i++) { stepUi(ui, c, inp({ act: 'down' }), dt); seen.push(ui.entry) }
    expect(seen).toEqual(['brace', 'hail', 'yield', 'cannons', 'brace'])
    const back: string[] = []; for (let i = 0; i < 4; i++) { stepUi(ui, c, inp({ act: 'up' }), dt); back.push(ui.entry) }
    expect(back).toEqual(['cannons', 'yield', 'hail', 'brace'])
  })
  it('a reloading battery is skipped too; a repaired / hurt hull makes Patch usable', () => {
    const { f, c, ui } = setup(); act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P)
    stepUi(ui, c, inp({ act: 'down' }), dt); stepUi(ui, c, inp({ act: 'down' }), dt); stepUi(ui, c, inp({ act: 'down' }), dt) // cannons greyed: brace, hail, yield
    expect(ui.entry).toBe('yield'); stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('brace')
    shipOf(f, 'you:0')!.stats.hull = 4; stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('patch')
  })
  it('left / right on Cannons step the ammunition round and round (round, chain, round) and the fire action carries it; the row stays', () => {
    const { ui, c } = setup()
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.ammo).toBe('chain'); expect(ui.entry).toBe('cannons'); expect(entryAction(ui, 'cannons')).toMatchObject({ kind: 'fire', ammo: 'chain', part: 'hull', target: 'pir:0' })
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.ammo).toBe('round')
    stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.ammo).toBe('chain'); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.ammo).toBe('round')
    expect(stepAmmo('round', -1)).toBe('chain'); expect(stepAmmo('chain', 1)).toBe('round')
  })
  it('left / right on any other row change nothing (one column)', () => {
    const { ui, c } = setup(); stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('brace')
    stepUi(ui, c, inp({ act: 'right' }), dt); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.entry).toBe('brace'); expect(ui.ammo).toBe('round')
  })
})

describe('the label pad', () => {
  it('moves the aimed part by screen position while the cannons are chosen, and ignores moves while an action is chosen', () => {
    const { c, ui } = setup(), was = { ...ui.target }
    let moved = false; for (const d of ['up', 'left', 'right', 'down'] as const) { stepUi(ui, c, inp({ target: d }), dt); if (ui.target.part !== was.part) moved = true }
    expect(moved).toBe(true)
    const u2 = newAimUi(c); u2.entry = 'brace'; const t0 = { ...u2.target }
    for (const d of ['up', 'left', 'right', 'down'] as const) stepUi(u2, c, inp({ target: d }), dt); expect(u2.target).toEqual(t0)
  })
  it('a part that is gone keeps its label but the pad skips it, and a stale aim falls back to the hull', () => {
    const { f, c, ui } = setup(); shipOf(f, 'pir:0')!.stats.sailHp = [0, 0]
    ui.target.part = 'sails'; normalizeUi(ui, c); expect(ui.target.part).toBe('hull')
    for (const d of ['up', 'left', 'right', 'down', 'up', 'up'] as const) { stepUi(ui, c, inp({ target: d }), dt); expect(ui.target.part).not.toBe('sails') }
  })
  it('the pad can reach the other pirate\'s labels', () => {
    const f = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)]), c = ctxOf(f), ui = newAimUi(c)
    for (let i = 0; i < 6; i++) stepUi(ui, c, inp({ target: 'right' }), dt)
    expect(ui.target.ship).toBe('pir:1')
  })
})

describe('FIRE / DO is a HOLD of Cross', () => {
  it('holding for the whole hold does the action once; the fill grows meanwhile; nothing before', () => {
    const { ui, c } = setup(), R = TUNING.holdList.hold
    const early = holdFor(ui, c, R * 0.8); expect(early.every((r) => r.kind === 'none')).toBe(true); expect(holdShare(ui)).toBeGreaterThan(0.7); expect(holdShare(ui)).toBeLessThan(1)
    const rest = holdFor(ui, c, R * 0.4), done = rest.filter((r) => r.kind === 'do')
    expect(done).toHaveLength(1); expect(done[0]).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' } })
    expect(ui.hold).toBe(0)
  })
  it('a press that is let go early does nothing and resets the fill; a done hold must be released before the next', () => {
    const { ui, c } = setup()
    holdFor(ui, c, 0.3); expect(ui.hold).toBeGreaterThan(0.25); expect(stepUi(ui, c, inp(), dt)).toEqual({ kind: 'none' }); expect(ui.hold).toBe(0)
    expect(holdFor(ui, c, 1.5).filter((r) => r.kind === 'do')).toHaveLength(1) // (still held: no second fire)
    stepUi(ui, c, inp(), dt); expect(holdFor(ui, c, 1).filter((r) => r.kind === 'do')).toHaveLength(1) // (released and held again)
  })
  it('a greyed entry reports refused ONCE per press (a sound, no toast: the reason is on its row), never fires', () => {
    const { f, c, ui } = setup(); act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P)
    expect(entryState(c, ui, 'cannons')).toMatchObject({ ok: false, reason: 'reloading' })
    const r = holdFor(ui, c, 1); expect(r.filter((x) => x.kind === 'refused')).toEqual([{ kind: 'refused', entry: 'cannons' }]); expect(r.some((x) => x.kind === 'do')).toBe(false)
  })
  it('Brace, Hail and Patch are done by the same hold (their own actions)', () => {
    const { f, c, ui } = setup(); shipOf(f, 'you:0')!.stats.hull = 3
    for (const e of ['brace', 'patch', 'hail'] as const) {
      ui.entry = e; stepUi(ui, c, inp(), dt)
      const d = holdFor(ui, c, 1).find((r) => r.kind === 'do'); expect(d).toEqual({ kind: 'do', action: e === 'hail' ? { ship: 'you:0', kind: 'hail', target: 'pir:0' } : { ship: 'you:0', kind: e } })
      stepUi(ui, c, inp(), dt)
    }
  })
  it('the action the hold returns is accepted by the rules (it round-trips through act)', () => {
    const { f, c, ui } = setup(); const d = holdFor(ui, c, 1).find((r) => r.kind === 'do')!
    expect(d.kind === 'do' && act(f, d.action, P).ok).toBe(true)
  })
})

describe('Yield keeps its question', () => {
  it('a press on Yield opens it (starting on Fight on); Left / Right moves; Cross on Fight on declines; on Yield it yields; Circle declines', () => {
    const { c, ui } = setup(), release = () => stepUi(ui, c, inp(), dt), press = () => stepUi(ui, c, inp({ select: true, hold: true }), dt)
    ui.entry = 'yield'
    press(); expect(ui.confirm).toBe(true); expect(ui.ask).toBe(1); release()
    expect(stepUi(ui, c, inp({ select: true }), dt)).toEqual({ kind: 'none' }); expect(ui.confirm).toBe(false); release() // Fight on
    press(); release(); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.ask).toBe(0)
    expect(stepUi(ui, c, inp({ select: true }), dt)).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'yield' } }); expect(ui.confirm).toBe(false); release()
    press(); release(); stepUi(ui, c, inp({ back: true }), dt); expect(ui.confirm).toBe(false) // Circle = Fight on
  })
  it('the hold does not fire anything while the question is up; closing does not happen from inside it', () => {
    const { c, ui } = setup(); ui.entry = 'yield'; stepUi(ui, c, inp({ select: true, hold: true }), dt)
    for (let t = 0; t < 2; t += dt) expect(stepUi(ui, c, inp({ hold: true }), dt)).toEqual({ kind: 'none' })
    expect(ui.confirm).toBe(true)
    expect(stepUi(ui, c, inp({ close: true }), dt)).toEqual({ kind: 'none' })
  })
})

describe('closing', () => {
  it('Circle with nothing up closes (resume), Square closes; the rules\' state is untouched', () => {
    const { c, ui, f } = setup(); const before = JSON.stringify(f.flying)
    expect(stepUi(ui, c, inp({ back: true }), dt)).toEqual({ kind: 'close' }); expect(stepUi(ui, c, inp({ close: true }), dt)).toEqual({ kind: 'close' }); expect(JSON.stringify(f.flying)).toBe(before)
  })
})

describe('taps and clicks', () => {
  it('an entry chooses it; a greyed one is refused and not chosen; Yield opens its question at once', () => {
    const { f, c, ui } = setup()
    expect(pickUi(ui, c, { kind: 'entry', entry: 'brace' })).toEqual({ kind: 'none' }); expect(ui.entry).toBe('brace')
    expect(pickUi(ui, c, { kind: 'entry', entry: 'patch' })).toEqual({ kind: 'refused', entry: 'patch' }); expect(ui.entry).toBe('brace')
    expect(pickUi(ui, c, { kind: 'entry', entry: 'yield' })).toEqual({ kind: 'none' }); expect(ui.confirm).toBe(true)
    expect(pickUi(ui, c, { kind: 'entry', entry: 'cannons' })).toEqual({ kind: 'none' }) // (the question is up: only its buttons count)
    expect(pickUi(ui, c, { kind: 'yes' })).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'yield' } })
    ui.entry = 'yield'; ui.confirm = true; pickUi(ui, c, { kind: 'no' }); expect(ui.confirm).toBe(false)
    expect(f.over).toBeUndefined()
  })
  it('a label aims there (and switches to the cannons when an action was chosen); a gone part or another ship\'s missing part is ignored; X closes; an ammunition arrow steps the ammunition', () => {
    const { f, c, ui } = setup(); ui.entry = 'brace'
    expect(pickUi(ui, c, { kind: 'label', ship: 'pir:0', part: 'crew' })).toEqual({ kind: 'none' }); expect(ui.target).toEqual({ ship: 'pir:0', part: 'crew' }); expect(ui.entry).toBe('cannons')
    shipOf(f, 'pir:0')!.stats.crew = 0; pickUi(ui, c, { kind: 'label', ship: 'pir:0', part: 'crew' } as { kind: 'label'; ship: string; part: Part }); expect(ui.target.part).toBe('hull') // (normalised away)
    expect(pickUi(ui, c, { kind: 'close' })).toEqual({ kind: 'close' }); ui.entry = 'brace'; expect(pickUi(ui, c, { kind: 'ammo', dir: 1 })).toEqual({ kind: 'none' }); expect(ui.ammo).toBe('chain'); expect(ui.entry).toBe('cannons'); pickUi(ui, c, { kind: 'ammo', dir: 1 }); expect(ui.ammo).toBe('round'); pickUi(ui, c, { kind: 'ammo', dir: -1 }); expect(ui.ammo).toBe('chain'); pickUi(ui, c, { kind: 'entry', entry: 'cannons' }); expect(ui.ammo).toBe('chain') // (a second click on Cannons no longer switches)
  })
})

describe('the outcome screens', () => {
  it('one button: Cross accepts; two buttons: Left / Right choose, a first Cross arms, a second does it; Circle steps back', () => {
    const u = { out: { sel: 0 as 0 | 1, armed: false } }
    expect(stepOutcome(u, false, { select: false, back: false })).toBe('none'); expect(stepOutcome(u, false, { select: true, back: false })).toBe('yes')
    expect(stepOutcome(u, true, { select: true, back: false })).toBe('none'); expect(u.out.armed).toBe(true)
    expect(stepOutcome(u, true, { select: false, back: true })).toBe('none'); expect(u.out.armed).toBe(false)
    stepOutcome(u, true, { move: 'right', select: false, back: false }); expect(u.out.sel).toBe(1)
    stepOutcome(u, true, { select: true, back: false }); expect(stepOutcome(u, true, { select: true, back: false })).toBe('no')
  })
  it('taps: a one-button screen accepts; the two-button screen needs two taps on the same button', () => {
    const u = { out: { sel: 0 as 0 | 1, armed: false } }
    expect(pickOutcome(u, false, 'again')).toBe('yes'); expect(pickOutcome(u, true, 'yes')).toBe('none'); expect(pickOutcome(u, true, 'no')).toBe('none'); expect(pickOutcome(u, true, 'no')).toBe('no')
    expect(pickOutcome(u, true, 'yes')).toBe('none'); expect(pickOutcome(u, true, 'yes')).toBe('yes')
  })
})

describe('a fight on the panel end to end', () => {
  it('open, hold to fire, close; the ball is in the air and the cannons grey out (the world resumes)', () => {
    const { f, c, ui } = setup(); const d = holdFor(ui, c, 1).find((r) => r.kind === 'do')!
    expect(d.kind === 'do' && act(f, d.action, P).events.map((e) => e.kind)).toEqual(['fired']); expect(stepUi(ui, c, inp({ close: true }), dt)).toEqual({ kind: 'close' })
    const ev = stepFight(f, 1, P); expect(ev.some((e) => e.kind === 'landed')).toBe(true)
    expect(newAimUi(ctxOf(f)).entry).toBe('brace') // (the reopened panel starts on what is ready)
  })
})

describe('the D-pad on a two-column strip (touch layout): Cannons has its own row', () => {
  it('down / up by rows, left / right within a row, greyed entries skipped, no wrap; left / right on Cannons are the ammunition; one column ignores left / right', () => {
    const { f, c, ui } = setup(); const c2 = { ...c, cols: 2 as const }
    shipOf(f, 'you:0')!.stats.hull = 4 // (Patch usable now)
    // rows: cannons / brace patch / hail yield
    expect(ui.entry).toBe('cannons')
    stepUi(ui, c2, inp({ act: 'right' }), dt); expect(ui.entry).toBe('cannons'); expect(ui.ammo).toBe('chain'); stepUi(ui, c2, inp({ act: 'left' }), dt); expect(ui.ammo).toBe('round')
    stepUi(ui, c2, inp({ act: 'down' }), dt); expect(ui.entry).toBe('brace')
    stepUi(ui, c2, inp({ act: 'right' }), dt); expect(ui.entry).toBe('patch')
    stepUi(ui, c2, inp({ act: 'right' }), dt); expect(ui.entry).toBe('patch') // (the row's right end)
    stepUi(ui, c2, inp({ act: 'down' }), dt); expect(ui.entry).toBe('yield')
    stepUi(ui, c2, inp({ act: 'left' }), dt); expect(ui.entry).toBe('hail')
    stepUi(ui, c2, inp({ act: 'down' }), dt); expect(ui.entry).toBe('hail') // (no wrap)
    stepUi(ui, c2, inp({ act: 'up' }), dt); expect(ui.entry).toBe('brace')
    stepUi(ui, c2, inp({ act: 'up' }), dt); expect(ui.entry).toBe('cannons'); stepUi(ui, c2, inp({ act: 'up' }), dt); expect(ui.entry).toBe('cannons')
    shipOf(f, 'you:0')!.stats.hull = shipOf(f, 'you:0')!.stats.hullMax // (Patch greyed again)
    stepUi(ui, c2, inp({ act: 'down' }), dt); stepUi(ui, c2, inp({ act: 'right' }), dt); expect(ui.entry).toBe('brace') // (Patch is skipped)
    const u1 = newAimUi(c); stepUi(u1, c, inp({ act: 'right' }), dt); expect(u1.entry).toBe('cannons')
  })
  it('the target labels follow the stick (target), not the D-pad: an act direction never changes the aimed part', () => {
    const { c, ui } = setup(), was = { ...ui.target }
    for (const d of ['up', 'down', 'left', 'right'] as const) stepUi(ui, c, inp({ act: d }), dt)
    expect(ui.target).toEqual(was)
  })
})

describe('press and hold on a row (the caller picks the row, then holds)', () => {
  it('a pick of a row then the hold does THAT row\'s action; a quick pick alone only selects', () => {
    const { c, ui } = setup()
    expect(pickUi(ui, c, { kind: 'entry', entry: 'hail' })).toEqual({ kind: 'none' }); expect(ui.entry).toBe('hail')
    expect(stepUi(ui, c, inp(), dt)).toEqual({ kind: 'none' }) // (released at once: nothing done)
    pickUi(ui, c, { kind: 'entry', entry: 'brace' })
    const d = holdFor(ui, c, 1).find((r) => r.kind === 'do'); expect(d).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'brace' } })
  })
  it('a greyed row is refused by the pick and not chosen (the hold then acts on the old row only if the caller lets it)', () => {
    const { c, ui } = setup()
    expect(pickUi(ui, c, { kind: 'entry', entry: 'patch' })).toEqual({ kind: 'refused', entry: 'patch' }); expect(ui.entry).toBe('cannons')
  })
})
