// Q497 / Q585: the targeting panel's selection (src/sim/aimUi.ts): the label pad, the D-pad over the strip (greyed entries skipped, Back to the helm last), left / right's ammunition (round and round), the HOLD that does (every row), the Yield question's and the outcome panel's hold rows, the only way out (Back to the helm), taps.
import { describe, expect, it } from 'vitest'
import { aimLayout } from '../src/sim/aimLayout.ts'
import { buildGrid, type GridShip } from '../src/sim/aimGrid.ts'
import { NO_INPUT, choiceOf, entryAction, entryState, holdShare, newAimUi, normalizeUi, outcomeRows, pickUi, questionRows, reopenUi, rowEnabled, stepAmmo, stepOutcomeList, stepUi, stripOf, stripRows, usable, type AimCtx, type AimUi, type UiInput } from '../src/sim/aimUi.ts'
import { newHoldList } from '../src/sim/holdList.ts'
import { act, newDuel, newFight, pirateShip, playerShip, shipOf, stepFight, type Fight, type Poses } from '../src/sim/fight.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { battleText } from '../src/content/battle.ts'
import type { Part } from '../src/sim/battle.ts'

const P: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 }, 'pir:1': { x: 38, z: 14, heading: 0 } }
const L = aimLayout(1280, 720, 1, false, 0)
const gshipOf = (id: string, x: number, y: number): GridShip => ({ ship: id, box: { x, y, w: 200, h: 120 }, gone: { hull: false, sails: false, gun: false, crew: false }, anchors: { sails: { x: x + 100, y: y + 10 }, hull: { x: x + 100, y: y + 110 }, gun: { x: x + 80, y: y + 80 }, crew: { x: x + 170, y: y + 60 } } })
const ctxOf = (f: Fight, poses: Poses = P): AimCtx => ({ f, poses, grid: buildGrid(f.ships.filter((s) => s.id.startsWith('pir')).map((s, i) => gshipOf(s.id, 500 + i * 380, 250)), L.stage, L.chip, 8) })
const inp = (o: Partial<UiInput> = {}): UiInput => ({ ...NO_INPUT, ...o })
const setup = () => { const f = newDuel(1, 'pirateMedium'); const c = ctxOf(f); return { f, c, ui: newAimUi(c) } }
const dt = 1 / 60
/** Holds Cross for `secs` s; returns the results. */
const holdFor = (ui: AimUi, c: AimCtx, secs: number) => { const r = []; for (let t = 0; t < secs; t += dt) r.push(stepUi(ui, c, inp({ hold: true }), dt)); return r }

describe('opening', () => {
  it('aims at the nearest foe\'s hull with the cannons chosen (the first usable entry), round shot, nothing held', () => {
    const { ui } = setup()
    expect(ui).toMatchObject({ actor: 'you:0', target: { ship: 'pir:0', part: 'hull' }, entry: 'cannons', ammo: 'round', confirm: false, hold: 0 })
  })
  it('the ammunition given at opening is kept (the panel opens with the last one chosen)', () => {
    const f = newDuel(1, 'pirateMedium'), c = ctxOf(f); expect(newAimUi(c, 'you:0', 'chain').ammo).toBe('chain'); expect(newAimUi(c).ammo).toBe('round')
  })
  it('with the cannons reloading the first usable row is Defence (Brace); the strip lists the rows in order (Q637)', () => {
    const f = newDuel(1, 'pirateMedium'); act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P)
    const u = newAimUi(ctxOf(f)); expect(u.entry).toBe('defence'); expect(u.defence).toBe('brace'); expect(u.interact).toBe('hail'); expect(stripOf(f, 'you:0')).toEqual(['cannons', 'defence', 'interact', 'leave'])
  })
  it('with two pirates the nearer is aimed first; a ship that leaves hands the aim to the other', () => {
    const f = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)]), c = ctxOf(f), ui = newAimUi(c)
    expect(ui.target.ship).toBe('pir:0'); shipOf(f, 'pir:0')!.status = 'sunk'; normalizeUi(ui, c); expect(ui.target).toEqual({ ship: 'pir:1', part: 'hull' })
  })
})

describe('the strip: the D-pad (up / down) skips greyed entries', () => {
  it('Patch is greyed at full hull and skipped both ways; the strip wraps', () => {
    const { c, ui } = setup()
    ui.defence = 'patch'; expect(usable(c, ui, 'defence')).toBe(false); expect(entryState(c, ui, 'defence')).toMatchObject({ ok: false, reason: 'full' }); ui.defence = 'brace'
    const seen: string[] = []; for (let i = 0; i < 5; i++) { stepUi(ui, c, inp({ act: 'down' }), dt); seen.push(ui.entry) }
    expect(seen).toEqual(['defence', 'interact', 'leave', 'cannons', 'defence'])
    const back: string[] = []; for (let i = 0; i < 3; i++) { stepUi(ui, c, inp({ act: 'up' }), dt); back.push(ui.entry) }
    expect(back).toEqual(['cannons', 'leave', 'interact'])
  })
  it('a reloading battery is skipped too; a repaired / hurt hull makes Patch usable', () => {
    const { f, c, ui } = setup(); act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P)
    stepUi(ui, c, inp({ act: 'down' }), dt); stepUi(ui, c, inp({ act: 'down' }), dt) // cannons greyed: defence, interact
    expect(ui.entry).toBe('interact'); stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('leave'); stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('defence') // (wraps past the greyed Cannons)
  })
  it('left / right on Cannons step the ammunition round and round (round, chain, round) and the fire action carries it; the row stays', () => {
    const { ui, c } = setup()
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.ammo).toBe('chain'); expect(ui.entry).toBe('cannons'); expect(entryAction(ui, 'cannons')).toMatchObject({ kind: 'fire', ammo: 'chain', part: 'hull', target: 'pir:0' })
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.ammo).toBe('round')
    stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.ammo).toBe('chain'); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.ammo).toBe('round')
    expect(stepAmmo('round', -1)).toBe('chain'); expect(stepAmmo('chain', 1)).toBe('round')
  })
  it('left / right on Back to the helm change nothing (one column); on Defence / Interact they step THEIR choice, not the ammunition', () => {
    const { ui, c } = setup(); ui.entry = 'leave'
    stepUi(ui, c, inp({ act: 'right' }), dt); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.entry).toBe('leave'); expect(ui.ammo).toBe('round'); expect(ui.defence).toBe('brace')
    stepUi(ui, c, inp({ act: 'up' }), dt); expect(ui.entry).toBe('interact'); stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.entry).toBe('interact'); expect(ui.ammo).toBe('round'); expect(ui.defence).toBe('brace')
  })
})

describe('the label pad', () => {
  it('moves the aimed part by screen position while the cannons are chosen, and ignores moves while an action is chosen', () => {
    const { c, ui } = setup(), was = { ...ui.target }
    let moved = false; for (const d of ['up', 'left', 'right', 'down'] as const) { stepUi(ui, c, inp({ target: d }), dt); if (ui.target.part !== was.part) moved = true }
    expect(moved).toBe(true)
    const u2 = newAimUi(c); u2.entry = 'defence'; const t0 = { ...u2.target }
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
    expect(entryState({ ...c, dev: { fightCooldowns: true } }, ui, 'cannons').ok).toBe(true) // (Q586 seam: the dev override frees it)
    const r = holdFor(ui, c, 1); expect(r.filter((x) => x.kind === 'refused')).toEqual([{ kind: 'refused', entry: 'cannons' }]); expect(r.some((x) => x.kind === 'do')).toBe(false)
  })
  it('Brace, Hail and Patch are done by the same hold (their own actions: the row\'s chosen one, Q637)', () => {
    const { f, c, ui } = setup(); shipOf(f, 'you:0')!.stats.hull = 3
    for (const e of ['brace', 'patch', 'hail'] as const) {
      ui.entry = e === 'hail' ? 'interact' : 'defence'; ui.defence = e === 'patch' ? 'patch' : 'brace'; ui.interact = 'hail'; stepUi(ui, c, inp(), dt)
      const d = holdFor(ui, c, 1).find((r) => r.kind === 'do'); expect(d).toEqual({ kind: 'do', action: e === 'hail' ? { ship: 'you:0', kind: 'hail', target: 'pir:0' } : { ship: 'you:0', kind: e } })
      stepUi(ui, c, inp(), dt)
    }
  })
  it('the action the hold returns is accepted by the rules (it round-trips through act)', () => {
    const { f, c, ui } = setup(); const d = holdFor(ui, c, 1).find((r) => r.kind === 'do')!
    expect(d.kind === 'do' && act(f, d.action, P).ok).toBe(true)
  })
})

describe('Yield keeps its question: two hold rows (Q585)', () => {
  const release = (ui: AimUi, c: AimCtx) => stepUi(ui, c, inp(), dt)
  it('HOLDING the Yield row opens it (a press does not), on Fight on, latched: the same hold picks nothing', () => {
    const { c, ui } = setup(); ui.entry = 'interact'; ui.interact = 'yield'
    holdFor(ui, c, TUNING.holdList.hold * 0.5); expect(ui.confirm).toBe(false)
    release(ui, c); holdFor(ui, c, TUNING.holdList.hold * 1.2)
    expect(ui.confirm).toBe(true); expect(ui.ask.focus).toBe(1)
    expect(holdFor(ui, c, 2).every((r) => r.kind === 'none')).toBe(true); expect(ui.confirm).toBe(true)
  })
  it('a hold on Fight on goes back to the strip on Yield (latched); on Yield it returns the yield action; the rows are Yield, Fight on', () => {
    const { c, ui } = setup(); ui.entry = 'interact'; ui.interact = 'yield'
    const open = () => { release(ui, c); holdFor(ui, c, 1) }
    open(); release(ui, c)
    expect(holdFor(ui, c, 1).every((r) => r.kind === 'none')).toBe(true); expect(ui.confirm).toBe(false); expect(ui.entry).toBe('interact'); expect(ui.interact).toBe('yield')
    expect(holdFor(ui, c, 1).every((r) => r.kind === 'none')).toBe(true) // (still held: latched on the strip, so it does not open the question again)
    open(); release(ui, c); stepUi(ui, c, inp({ act: 'up' }), dt); expect(ui.ask.focus).toBe(0)
    expect(holdFor(ui, c, 1).find((r) => r.kind === 'do')).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'yield' } }); expect(ui.confirm).toBe(false)
    expect(questionRows().map((r) => r.id)).toEqual(['yield', 'fightOn'])
  })
  it('there is no Circle / Square answer; a quick press never picks; left / right and up / down both step the focus', () => {
    const { c, ui } = setup(); ui.entry = 'interact'; ui.interact = 'yield'; holdFor(ui, c, 1); release(ui, c)
    holdFor(ui, c, 0.2); release(ui, c); expect(ui.confirm).toBe(true)
    stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.ask.focus).toBe(0); stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.ask.focus).toBe(1)
    stepUi(ui, c, inp({ target: 'up' }), dt); expect(ui.ask.focus).toBe(0)
  })
  it('a pointer press focuses a row and a held pointer on it picks it', () => {
    const { c, ui } = setup(); ui.entry = 'interact'; ui.interact = 'yield'; holdFor(ui, c, 1); release(ui, c)
    stepUi(ui, c, inp({ press: 0 }), dt); expect(ui.ask.focus).toBe(0)
    let got; for (let t = 0; t < 1 && !got; t += dt) { const r = stepUi(ui, c, inp({ pointerRow: 0 }), dt); if (r.kind === 'do') got = r }
    expect(got).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'yield' } })
  })
})

describe('Back to the helm: the last row, the only way out (Q585)', () => {
  it('nothing closes the panel but a hold on the last row; the hold takes the hold time', () => {
    const { c, ui } = setup()
    expect(stepUi(ui, c, NO_INPUT, dt)).toEqual({ kind: 'none' }) // (Circle / Square / F / Backspace are no inputs of the panel any more)
    stepUi(ui, c, inp({ act: 'up' }), dt); expect(ui.entry).toBe('leave') // (up from Cannons wraps to the last row)
    const early = holdFor(ui, c, TUNING.holdList.hold * 0.8); expect(early.every((r) => r.kind === 'none')).toBe(true)
    expect(holdFor(ui, c, TUNING.holdList.hold * 0.4).filter((r) => r.kind === 'close')).toHaveLength(1)
  })
  it('it is always usable: before the first shot and with everything else greyed', () => {
    const f = newDuel(1, 'pirateMedium'), c = { ...ctxOf(f), fightOn: false }, ui = newAimUi(c)
    expect(usable(c, ui, 'leave')).toBe(true); ui.defence = 'brace'; expect(entryState(c, ui, 'defence')).toMatchObject({ ok: false, reason: 'noFight' })
    shipOf(f, 'you:0')!.stats.guns = { port: 0, starboard: 0 }; expect(entryState(c, ui, 'cannons').ok).toBe(false)
    expect(usable(c, ui, 'leave')).toBe(true)
  })
  it('reopening after an action keeps the entry used, greyed, with the hold dropped and latched', () => {
    const { f, c, ui } = setup(); act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P)
    ui.hold = 0.4; ui.confirm = false
    const u = reopenUi(ui, c); expect(u.entry).toBe('cannons'); expect(usable(c, u, 'cannons')).toBe(false); expect(u.hold).toBe(0); expect(u.latch).toBe(true)
    expect(holdFor(u, c, 1).every((r) => r.kind === 'none')).toBe(true) // (latched: a Cross still down does nothing)
    stepUi(u, c, NO_INPUT, dt); expect(holdFor(u, c, 1).filter((r) => r.kind === 'refused')).toHaveLength(1) // (released and held on the greyed row: one refusal)
  })
})

describe('taps and clicks', () => {
  it('an entry chooses it; a greyed one is refused and not chosen; Yield and Back to the helm only focus (the HOLD does them)', () => {
    const { f, c, ui } = setup()
    expect(pickUi(ui, c, { kind: 'entry', entry: 'defence' })).toEqual({ kind: 'none' }); expect(ui.entry).toBe('defence')
    ui.entry = 'cannons'; ui.defence = 'patch' // (Patch has nothing to mend, but the row's other choice, Brace, can be used: a tap still focuses the row)
    expect(pickUi(ui, c, { kind: 'entry', entry: 'defence' })).toEqual({ kind: 'none' }); expect(ui.entry).toBe('defence')
    ui.interact = 'yield'; expect(pickUi(ui, c, { kind: 'entry', entry: 'interact' })).toEqual({ kind: 'none' }); expect(ui.confirm).toBe(false); expect(ui.entry).toBe('interact')
    expect(pickUi(ui, c, { kind: 'entry', entry: 'leave' })).toEqual({ kind: 'none' }); expect(ui.entry).toBe('leave')
    ui.entry = 'interact'; ui.confirm = true; expect(pickUi(ui, c, { kind: 'entry', entry: 'cannons' })).toEqual({ kind: 'none' }); expect(ui.entry).toBe('interact') // (the question is up: only its rows count)
    expect(f.over).toBeUndefined()
  })
  it('a label aims there (and switches to the cannons when an action was chosen); a gone part or another ship\'s missing part is ignored; an ammunition arrow steps the ammunition', () => {
    const { f, c, ui } = setup(); ui.entry = 'defence'
    expect(pickUi(ui, c, { kind: 'label', ship: 'pir:0', part: 'crew' })).toEqual({ kind: 'none' }); expect(ui.target).toEqual({ ship: 'pir:0', part: 'crew' }); expect(ui.entry).toBe('cannons')
    shipOf(f, 'pir:0')!.stats.crew = 0; pickUi(ui, c, { kind: 'label', ship: 'pir:0', part: 'crew' } as { kind: 'label'; ship: string; part: Part }); expect(ui.target.part).toBe('hull') // (normalised away)
    ui.entry = 'defence'; expect(pickUi(ui, c, { kind: 'value', entry: 'cannons', dir: 1 })).toEqual({ kind: 'none' }); expect(ui.ammo).toBe('chain'); expect(ui.entry).toBe('cannons'); pickUi(ui, c, { kind: 'value', entry: 'cannons', dir: 1 }); expect(ui.ammo).toBe('round'); pickUi(ui, c, { kind: 'value', entry: 'cannons', dir: -1 }); expect(ui.ammo).toBe('chain'); pickUi(ui, c, { kind: 'entry', entry: 'cannons' }); expect(ui.ammo).toBe('chain') // (a second click on Cannons no longer switches)
  })
})

describe('the outcome panel: hold rows (Q585)', () => {
  const R = TUNING.holdList.hold, step = (u: { out: ReturnType<typeof newHoldList> }, ending: 'continue' | 'loot' | 'again', o: { move?: -1 | 0 | 1; hold?: boolean; press?: number; pointerRow?: number } = {}) => stepOutcomeList(u, ending, { move: o.move ?? 0, hold: !!o.hold, press: o.press, pointerRow: o.pointerRow }, dt)
  const holdList = (u: { out: ReturnType<typeof newHoldList> }, ending: 'continue' | 'loot' | 'again', secs: number) => { const r = []; for (let t = 0; t < secs; t += dt) r.push(step(u, ending, { hold: true })); return r.filter((x) => x !== 'none') }
  it('rows: surrender loot = Take their cargo, Let them go; otherwise one Continue (a test scene: Again)', () => {
    expect(outcomeRows('loot').map((r) => r.id)).toEqual(['take', 'letgo']); expect(outcomeRows('continue').map((r) => r.id)).toEqual(['continue']); expect(outcomeRows('again').map((r) => r.id)).toEqual(['again'])
  })
  it('the list starts latched: a Cross still held from the last shot picks nothing until released; then a hold on the first row takes the cargo', () => {
    const u = { out: newHoldList() }
    expect(holdList(u, 'loot', 2)).toEqual([]); step(u, 'loot')
    expect(holdList(u, 'loot', R * 1.2)).toEqual(['take'])
  })
  it('down then a hold lets them go; a quick press picks nothing; one row: Continue', () => {
    const u = { out: newHoldList() }; step(u, 'loot'); step(u, 'loot', { move: 1 }); expect(u.out.focus).toBe(1)
    holdList(u, 'loot', R * 0.4); step(u, 'loot'); expect(u.out.hold).toBe(0)
    expect(holdList(u, 'loot', R * 1.2)).toEqual(['letgo'])
    const one = { out: newHoldList() }; step(one, 'continue'); expect(holdList(one, 'continue', R * 1.2)).toEqual(['continue'])
  })
  it('there is no Circle / press arming; a pointer held on a row picks it', () => {
    const u = { out: newHoldList() }; step(u, 'loot'); step(u, 'loot', { press: 1 }); expect(u.out.focus).toBe(1)
    const got = []; for (let t = 0; t < R * 1.3; t += dt) got.push(step(u, 'loot', { pointerRow: 1 })); expect(got.filter((x) => x !== 'none')).toEqual(['letgo'])
  })
})

describe('a fight on the panel end to end', () => {
  it('open, hold to fire, leave by the last row; the ball is in the air and the cannons grey out (the world resumes)', () => {
    const { f, c, ui } = setup(); const d = holdFor(ui, c, 1).find((r) => r.kind === 'do')!
    expect(d.kind === 'do' && act(f, d.action, P).events.map((e) => e.kind)).toEqual(['fired'])
    const u = reopenUi(ui, c); stepUi(u, c, inp({ act: 'up' }), dt); stepUi(u, c, NO_INPUT, dt); expect(holdFor(u, c, 1).filter((r) => r.kind === 'close')).toHaveLength(1)
    const ev = stepFight(f, 1, P); expect(ev.some((e) => e.kind === 'landed')).toBe(true)
    expect(newAimUi(ctxOf(f)).entry).toBe('defence') // (the reopened panel starts on what is ready)
  })
})

describe('the D-pad on the strip (touch has the same ONE column, Q637)', () => {
  it('up from Back to the helm reaches Interact when Defence is greyed, and Defence when it is not', () => {
    const { f, c, ui } = setup(); const me = shipOf(f, 'you:0')!
    me.cool.brace = 10 // (Brace cooling and Patch with nothing to mend: Defence greyed; Yield is always usable: Interact stays)
    ui.entry = 'leave'; stepUi(ui, c, inp({ act: 'up' }), dt); expect(ui.entry).toBe('interact')
    stepUi(ui, c, inp({ act: 'up' }), dt); expect(ui.entry).toBe('cannons') // (Defence skipped)
    me.cool.brace = 0; stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('defence')
  })
  it('down / up one row at a time (wrapping); left / right on a value row step ITS choice (Cannons, Defence, Interact), they do not move', () => {
    const { c, ui } = setup()
    expect(ui.entry).toBe('cannons')
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.entry).toBe('cannons'); expect(ui.ammo).toBe('chain'); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.ammo).toBe('round')
    stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('defence')
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.entry).toBe('defence'); expect(ui.defence).toBe('patch') // (stepped, not moved)
    stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('interact'); stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('leave')
    stepUi(ui, c, inp({ act: 'right' }), dt); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.entry).toBe('leave')
    stepUi(ui, c, inp({ act: 'up' }), dt); expect(ui.entry).toBe('interact')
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
    expect(pickUi(ui, c, { kind: 'entry', entry: 'interact' })).toEqual({ kind: 'none' }); expect(ui.entry).toBe('interact')
    expect(stepUi(ui, c, inp(), dt)).toEqual({ kind: 'none' }) // (released at once: nothing done)
    pickUi(ui, c, { kind: 'entry', entry: 'defence' })
    const d = holdFor(ui, c, 1).find((r) => r.kind === 'do'); expect(d).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'brace' } })
  })
  it('a greyed row is refused by the pick and not chosen (the hold then acts on the old row only if the caller lets it)', () => {
    const { c, ui } = setup()
    shipOf(c.f, 'you:0')!.cool.brace = 5; ui.defence = 'brace' // (both Defence choices unusable: Brace is cooling, Patch has nothing to mend)
    expect(pickUi(ui, c, { kind: 'entry', entry: 'defence' })).toEqual({ kind: 'refused', entry: 'defence' }); expect(ui.entry).toBe('cannons')
  })
})

describe('Q591 slice 5: the strip as menu rows', () => {
  it('held rows in strip order; Cannons, Defence and Interact VALUE rows, Back to the helm the Back row; greyed = cannot be used now', () => {
    const { f, c, ui } = setup()
    const rows = stripRows(c, ui)
    expect(rows.map((r) => r.id)).toEqual(stripOf(f, 'you:0'))
    expect(rows.every((r) => r.choose === 'hold')).toBe(true)
    expect(rows.slice(1, 3)).toMatchObject([{ id: 'defence', label: battleText('defence'), value: { text: battleText('brace') } }, { id: 'interact', label: battleText('interact'), value: { text: battleText('hail') } }])
    expect(rows[0]).toMatchObject({ id: 'cannons', value: { text: battleText('ammoRound') } })
    expect(rows.at(-1)).toMatchObject({ id: 'leave', back: true, enabled: true })
    for (const r of rows) expect(r.enabled, r.id).toBe(rowEnabled(c, ui, r.id as never))
    ui.ammo = 'chain'; expect(stripRows(c, ui)[0]!.value!.text).not.toBe(battleText('ammoRound'))
  })
})

describe('Q637: Defence and Interact are value rows (Pavel 2026-11-22/23: \"hail + yield are one button, and brace+patch are a defense button\")', () => {
  const release = (ui: AimUi, c: AimCtx) => stepUi(ui, c, inp(), dt)
  it('the strip is Cannons, Defence, Interact, Back to the helm; a ship without cannons shows Defence, Interact, Back', () => {
    const { f } = setup(); expect(stripOf(f, 'you:0')).toEqual(['cannons', 'defence', 'interact', 'leave'])
    const g = newDuel(1, 'pirateMedium'); shipOf(g, 'you:0')!.vessel = 'sailboat'; expect(stripOf(g, 'you:0')).toEqual(['defence', 'interact', 'leave']) // (the sailboat carries no cannons)
  })
  it('Left / Right step Defence (Brace, Patch) and Interact (Hail, Yield) round and round; the row stays focused', () => {
    const { ui, c } = setup(); ui.entry = 'defence'
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.defence).toBe('patch'); stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.defence).toBe('brace'); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.defence).toBe('patch'); expect(ui.entry).toBe('defence')
    ui.entry = 'interact'; stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.interact).toBe('yield'); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.interact).toBe('hail'); expect(ui.entry).toBe('interact')
    expect(ui.ammo).toBe('round')
  })
  it('a hold does the CHOSEN action: Brace / Patch on Defence, Hail on Interact', () => {
    const { f, c, ui } = setup(); shipOf(f, 'you:0')!.stats.hull = 4
    ui.entry = 'defence'; expect(holdFor(ui, c, 1).find((r) => r.kind === 'do')).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'brace' } }); release(ui, c)
    stepUi(ui, c, inp({ act: 'right' }), dt); expect(holdFor(ui, c, 1).find((r) => r.kind === 'do')).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'patch' } }); release(ui, c)
    ui.entry = 'interact'; expect(holdFor(ui, c, 1).find((r) => r.kind === 'do')).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'hail', target: 'pir:0' } })
  })
  it('Interact with Yield chosen still asks (Yield / Fight on): the hold opens the question, the same hold picks nothing; Yield then returns the yield action', () => {
    const { c, ui } = setup(); ui.entry = 'interact'; stepUi(ui, c, inp({ act: 'right' }), dt); expect(ui.interact).toBe('yield')
    expect(holdFor(ui, c, TUNING.holdList.hold * 0.5).every((r) => r.kind === 'none')).toBe(true); expect(ui.confirm).toBe(false); release(ui, c)
    expect(holdFor(ui, c, 1).every((r) => r.kind === 'none')).toBe(true); expect(ui.confirm).toBe(true); expect(ui.ask.focus).toBe(1)
    release(ui, c); stepUi(ui, c, inp({ act: 'up' }), dt); expect(holdFor(ui, c, 1).find((r) => r.kind === 'do')).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'yield' } })
    expect(ui.confirm).toBe(false); expect(ui.entry).toBe('interact'); expect(ui.interact).toBe('yield')
  })
  it('a row whose CHOSEN choice cannot be used but another can is enabled (focusable): it shows that choice\'s reason, refuses the hold once, and Left / Right reach the usable one', () => {
    const { c, ui } = setup(); ui.defence = 'patch' // (full hull: nothing to mend; Brace is ready)
    expect(rowEnabled(c, ui, 'defence')).toBe(true); expect(entryState(c, ui, 'defence')).toMatchObject({ ok: false, reason: 'full' }); expect(stripRows(c, ui).find((r) => r.id === 'defence')!.enabled).toBe(true)
    ui.entry = 'cannons'; stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('defence') // (the D-pad does not skip it)
    const r = holdFor(ui, c, 1); expect(r.filter((x) => x.kind === 'refused')).toEqual([{ kind: 'refused', entry: 'defence' }]); expect(r.some((x) => x.kind === 'do')).toBe(false)
    release(ui, c); stepUi(ui, c, inp({ act: 'left' }), dt); expect(ui.defence).toBe('brace'); expect(usable(c, ui, 'defence')).toBe(true)
    expect(holdFor(ui, c, 1).find((x) => x.kind === 'do')).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'brace' } })
  })
  it('a row with neither choice usable is skipped by the D-pad and greyed; a tap on it is refused', () => {
    const { f, c, ui } = setup(); const me = shipOf(f, 'you:0')!; me.cool.brace = 10 // (Brace cooling, Patch full)
    expect(rowEnabled(c, ui, 'defence')).toBe(false); expect(stripRows(c, ui).find((r) => r.id === 'defence')!.enabled).toBe(false)
    stepUi(ui, c, inp({ act: 'down' }), dt); expect(ui.entry).toBe('interact')
    expect(pickUi(ui, c, { kind: 'entry', entry: 'defence' })).toEqual({ kind: 'refused', entry: 'defence' })
  })
  it('opening: each row\'s choice starts on its first usable option (Brace before Patch, Hail before Yield); Brace cooling and a hurt hull start on Patch; the start stays off Interact', () => {
    const f = newDuel(1, 'pirateMedium'), me = shipOf(f, 'you:0')!
    let u = newAimUi(ctxOf(f)); expect([u.defence, u.interact, u.entry]).toEqual(['brace', 'hail', 'cannons'])
    me.cool.brace = 10; me.stats.hull = 4; me.cool.hail = 10; act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, P)
    u = newAimUi(ctxOf(f)); expect([u.defence, u.interact, u.entry]).toEqual(['patch', 'yield', 'defence'])
    me.stats.hull = me.stats.hullMax // (only Interact, with Yield, is left)
    u = newAimUi(ctxOf(f)); expect(u.entry).toBe('interact')
    expect(choiceOf(u, 'interact')).toBe('yield')
  })
  it('the choices stick across reopenUi like the ammunition', () => {
    const { c, ui } = setup(); ui.defence = 'patch'; ui.interact = 'yield'; ui.ammo = 'chain'
    const u = reopenUi(ui, c); expect([u.defence, u.interact, u.ammo]).toEqual(['patch', 'yield', 'chain'])
  })
  it('a tap on a value row\'s arrow steps THAT row\'s choice and focuses it', () => {
    const { c, ui } = setup()
    expect(pickUi(ui, c, { kind: 'value', entry: 'interact', dir: 1 })).toEqual({ kind: 'none' }); expect(ui.interact).toBe('yield'); expect(ui.entry).toBe('interact'); expect(ui.ammo).toBe('round')
    pickUi(ui, c, { kind: 'value', entry: 'defence', dir: -1 }); expect(ui.defence).toBe('patch'); expect(ui.entry).toBe('defence')
  })
  it('the row text is the chosen choice; the description is the chosen choice\'s (Brace / Patch / Hail / Yield)', () => {
    const { c, ui } = setup(); ui.defence = 'patch'; ui.interact = 'yield'
    expect(stripRows(c, ui).filter((r) => r.value).map((r) => r.value!.text)).toEqual([battleText('ammoRound'), battleText('patch'), battleText('yield')]) // (the words are Pavel's: compare by id, Q776)
  })
  it('a changed choice drops the hold and latches it: a ring filling on Brace cannot finish as Patch (release, then a full new hold)', () => {
    const { f, c, ui } = setup(); shipOf(f, 'you:0')!.stats.hull = 4; ui.entry = 'defence'
    holdFor(ui, c, TUNING.holdList.hold * 0.9); expect(ui.hold).toBeGreaterThan(0)
    stepUi(ui, c, inp({ act: 'right', hold: true }), dt); expect(ui.defence).toBe('patch'); expect(ui.hold).toBe(0); expect(ui.latch).toBe(true)
    expect(holdFor(ui, c, 2).every((r) => r.kind === 'none')).toBe(true) // (still held: nothing completes)
    release(ui, c); expect(holdFor(ui, c, TUNING.holdList.hold * 0.5).every((r) => r.kind === 'none')).toBe(true)
    release(ui, c); expect(holdFor(ui, c, 1).find((r) => r.kind === 'do')).toEqual({ kind: 'do', action: { ship: 'you:0', kind: 'patch' } })
  })
})
