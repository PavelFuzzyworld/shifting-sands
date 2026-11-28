import { describe, expect, it } from 'vitest'
import { holdShare } from '../src/sim/holdList.ts'
import { disarm, focusRow, gridMove, listIndex, revealRows, scrollMarks, MENU_ROWS_MAX, pressConfirm, stepTab, menuProblems, menuView, newMenu, openMenu, shownRows, stepMenu, windowOf, type MenuInput, type MenuResult, type MenuRow, type MenuSpec, type MenuState } from '../src/sim/menuList.ts'
import { newPointer, pointerStep } from '../src/sim/menuPointer.ts'
import { TUNING } from '../src/sim/tuning.ts'

const N = TUNING.holdList.hold, DT = 1 / 60
const rowsOf = (...flags: boolean[]): MenuRow[] => flags.map((enabled, i) => ({ id: `r${i}`, label: `Row ${i}`, enabled }))
const spec = (rows: MenuRow[], o: Partial<MenuSpec> = {}): MenuSpec => ({ id: 't', rows, choose: 'hold', circle: 'none', ...o })
const idle: MenuInput = { move: 0, hold: false }
const HOLD: MenuInput = { move: 0, hold: true }
const run = (s: MenuState, m: MenuSpec, inp: MenuInput, secs: number, dev?: { fightCooldowns: boolean; menuAll?: boolean }): MenuResult[] => Array.from({ length: Math.max(1, Math.round(secs / DT)) }, () => stepMenu(s, m, inp, DT, dev))
/** A menu that has been released once (a new one is latched). */
const fresh = (m: MenuSpec): MenuState => { const s = newMenu(m); stepMenu(s, m, idle, DT); return s }
const kinds = (out: MenuResult[]): string[] => out.map((r) => r.kind).filter((k) => k !== 'none')

describe('menuList: hold rows (the hold list cases, Q583, through stepMenu)', () => {
  it('holding fills over TUNING.holdList.hold s, then picks the focused row once; a long hold picks once', () => {
    const m = spec(rowsOf(true, true)), s = fresh(m)
    const out = run(s, m, HOLD, N * 3)
    expect(kinds(out)).toEqual(['picked']); expect((out.find((r) => r.kind === 'picked') as { row: MenuRow }).row.id).toBe('r0')
    const half = fresh(m); run(half, m, HOLD, N / 2); expect(holdShare(half, N)).toBeGreaterThan(0.4); expect(holdShare(half, N)).toBeLessThan(0.6)
  })
  it('a new menu starts latched: a Cross held from before does nothing until released', () => {
    const m = spec(rowsOf(true)), s = newMenu(m)
    expect(kinds(run(s, m, HOLD, N * 2))).toEqual([])
    stepMenu(s, m, idle, DT); expect(kinds(run(s, m, HOLD, N + 0.1))).toEqual(['picked'])
  })
  it('letting go early cancels; a greyed row refuses once per hold and never fills', () => {
    const m = spec(rowsOf(true)), s = fresh(m)
    run(s, m, HOLD, N * 0.8); stepMenu(s, m, idle, DT); expect(holdShare(s, N)).toBe(0)
    const g = spec(rowsOf(false)), t = fresh(g)
    expect(kinds(run(t, g, HOLD, N * 2))).toEqual(['refused'])
  })
  it('the focus wraps, skips greyed rows, a move restarts the fill', () => {
    const m = spec(rowsOf(true, false, true)), s = fresh(m)
    run(s, m, HOLD, N * 0.5)
    expect(stepMenu(s, m, { move: 1, hold: true }, DT)).toMatchObject({ kind: 'none', moved: true }); expect(s.focus).toBe(2); expect(s.hold).toBeCloseTo(DT)
    stepMenu(s, m, { move: 1, hold: false }, DT); expect(s.focus).toBe(0)
  })
  it('a press on a row focuses it and, held there, picks it; the focus stays valid when the rows change', () => {
    const m = spec(rowsOf(true, true, true)), s = fresh(m)
    stepMenu(s, m, { move: 0, hold: false, press: 2, pointerRow: 2 }, DT); expect(s.focus).toBe(2)
    expect(kinds(run(s, m, { move: 0, hold: false, pointerRow: 2 }, N))).toEqual(['picked'])
    s.focus = 2; stepMenu(s, spec(rowsOf(true)), idle, DT); expect(s.focus).toBe(0)
  })
})

describe('menuList: press, value, press-twice and Back rows (Q591)', () => {
  it('a press menu chooses the tick Cross goes down, once per press', () => {
    const m = spec(rowsOf(true, true), { choose: 'press' }), s = fresh(m)
    expect(stepMenu(s, m, HOLD, DT).kind).toBe('picked')
    expect(kinds(run(s, m, HOLD, N * 2))).toEqual([])
    stepMenu(s, m, idle, DT); expect(stepMenu(s, m, HOLD, DT).kind).toBe('picked')
  })
  it('a row may choose its own way: a press row in a held list is instant, the hold rows still need the hold', () => {
    const m = spec([{ id: 'quick', label: 'Quick', enabled: true, choose: 'press' }, { id: 'slow', label: 'Slow', enabled: true }]), s = fresh(m)
    expect(stepMenu(s, m, HOLD, DT).kind).toBe('picked')
    stepMenu(s, m, { move: 1, hold: false }, DT)
    expect(stepMenu(s, m, HOLD, DT).kind).toBe('none'); expect(kinds(run(s, m, HOLD, N))).toEqual(['picked'])
  })
  it('a value row: Left / Right adjust it, Cross steps it forward at once (Pavel answer 5), even in a held list', () => {
    const m = spec([{ id: 'emblem', label: 'Emblem', enabled: true, value: { text: 'Gull' } }, { id: 'back', label: 'Back', enabled: true, back: true }]), s = fresh(m)
    expect(stepMenu(s, m, { move: 0, hold: false, adjust: -1 }, DT)).toMatchObject({ kind: 'adjust', dir: -1 })
    expect(stepMenu(s, m, { move: 0, hold: false, adjust: 1 }, DT)).toMatchObject({ kind: 'adjust', dir: 1 })
    expect(stepMenu(s, m, HOLD, DT)).toMatchObject({ kind: 'adjust', dir: 1, row: { id: 'emblem' } })
    stepMenu(s, m, idle, DT); stepMenu(s, m, { move: 1, hold: false }, DT)
    expect(stepMenu(s, m, { move: 0, hold: false, adjust: 1 }, DT).kind).toBe('none') // (Left / Right do nothing on a row without a value)
  })
  it('press-twice: the first press arms the row, a second chooses it; moving away disarms (Pavel answer 3)', () => {
    const m = spec([{ id: 'reset', label: 'Reset everything', enabled: true, confirm: true }, { id: 'other', label: 'Other', enabled: true }], { choose: 'press' }), s = fresh(m)
    expect(stepMenu(s, m, HOLD, DT).kind).toBe('armed'); expect(s.armed).toBe('reset')
    stepMenu(s, m, idle, DT); expect(stepMenu(s, m, HOLD, DT)).toMatchObject({ kind: 'picked', row: { id: 'reset' } }); expect(s.armed).toBeUndefined()
    stepMenu(s, m, idle, DT); stepMenu(s, m, HOLD, DT); expect(s.armed).toBe('reset')
    stepMenu(s, m, { move: 1, hold: false }, DT); stepMenu(s, m, { move: -1, hold: false }, DT); expect(s.armed).toBeUndefined()
    expect(stepMenu(s, m, HOLD, DT).kind).toBe('armed') // (disarmed: the next press arms again)
  })
  it('the Back row answers back when chosen (held in a held list, Pavel answer 4); Circle answers back only where the spec allows it', () => {
    const rows: MenuRow[] = [...rowsOf(true), { id: 'back', label: 'Back', enabled: true, back: true }]
    const m = spec(rows), s = fresh(m); stepMenu(s, m, { move: 1, hold: false }, DT)
    expect(kinds(run(s, m, HOLD, N + 0.1))).toEqual(['back'])
    const none = fresh(m); expect(stepMenu(none, m, { ...idle, back: true }, DT).kind).toBe('none')
    const c = spec(rows, { circle: 'back' }), t = fresh(c); run(t, c, HOLD, N * 0.5)
    expect(stepMenu(t, c, { ...HOLD, back: true }, DT)).toEqual({ kind: 'back', moved: false }); expect(t.hold).toBe(0); expect(t.latch).toBe(true)
  })
})

describe('menuList: the window (6 rows including Back, scrolling past that, Pavel answer 1)', () => {
  it('MENU_ROWS_MAX is 6; a long list scrolls to keep the focus on screen; pointer indices are rows on screen', () => {
    expect(MENU_ROWS_MAX).toBe(6)
    const m = spec(rowsOf(...Array<boolean>(10).fill(true))), s = fresh(m)
    expect(windowOf(s, m)).toMatchObject({ first: 0, count: 6, total: 10 })
    for (let i = 0; i < 7; i++) stepMenu(s, m, { move: 1, hold: false }, DT)
    expect(s.focus).toBe(7); expect(s.first).toBe(2); expect(windowOf(s, m).count).toBe(6) // (scrolls only as far as needed: row 7 is the bottom one on screen)
    stepMenu(s, m, { move: 0, hold: false, press: 0, pointerRow: 0 }, DT); expect(s.focus).toBe(2); expect(s.first).toBe(2) // (the top row on screen is row 2; the window does not move)
    stepMenu(s, m, { move: -1, hold: false }, DT); expect(s.first).toBe(1)
    for (let i = 0; i < 2; i++) stepMenu(s, m, { move: -1, hold: false }, DT)
    expect(s.focus).toBe(9); expect(s.first).toBe(4) // (wrapped to the last row: the window shows the end)
    const short = spec(rowsOf(true, true, true)), t = fresh(short); stepMenu(t, short, { move: -1, hold: false }, DT)
    expect(t.first).toBe(0); expect(windowOf(t, short).count).toBe(3)
  })
  it('Q591 slice 4: menuView gives the drawer the rows on screen and the focus among them; hidden rows have no place', () => {
    const m = spec(rowsOf(...Array<boolean>(10).fill(true))), s = fresh(m)
    for (let i = 0; i < 7; i++) stepMenu(s, m, { move: 1, hold: false }, DT)
    const v = menuView(s, m)
    expect(v.rows.map((r) => r.id)).toEqual(m.rows.slice(2, 8).map((r) => r.id)); expect(v.focus).toBe(5); expect(v).toMatchObject({ first: 2, total: 10 })
    const rows: MenuRow[] = [{ id: 'cur', label: 'Current', enabled: false, hidden: 'current' }, { id: 'a', label: 'A', enabled: true }, { id: 'back', label: 'Back', enabled: true, back: true }]
    const h = spec(rows), t = fresh(h)
    expect(menuView(t, h)).toMatchObject({ focus: 0, first: 0, total: 2 }); expect(menuView(t, h).rows.map((r) => r.id)).toEqual(['a', 'back'])
    expect(menuView(t, h, { fightCooldowns: false, menuAll: true }).rows.map((r) => r.id)).toEqual(['cur', 'a', 'back']) // (the dev view shows the hidden row)
  })
  it('newMenu opens on the row just left (when it can be chosen) and scrolls to it', () => {
    const m = spec(rowsOf(...Array<boolean>(10).fill(true)))
    const s = newMenu(m, 'r8'); expect(s.focus).toBe(8); expect(s.first).toBe(4)
    expect(newMenu(spec(rowsOf(false, true)), 'r0').focus).toBe(1)
  })
  it('a finger held on a low row of a scrolled list picks THAT row (the window does not move under the finger)', () => {
    const m = spec(rowsOf(...Array<boolean>(10).fill(true))), s = fresh(m), p = newPointer(), out: MenuResult[] = []
    for (let i = 0; i < Math.round(N / DT) + 2; i++) { const o = pointerStep(p, { touch: true, over: 5, down: true }); out.push(stepMenu(s, m, { move: 0, hold: false, press: o.press, pointerRow: o.pointerRow }, DT)) }
    expect(out.find((r) => r.kind === 'picked')).toMatchObject({ row: { id: 'r5' } }); expect(s.first).toBe(0)
  })
  it('a still mouse over a row (jitter reported as moves) keeps that row focused', () => {
    const m = spec(rowsOf(...Array<boolean>(10).fill(true))), s = fresh(m)
    for (let i = 0; i < 5; i++) stepMenu(s, m, { ...idle, hover: 5 }, DT)
    expect(s.focus).toBe(5); expect(s.first).toBe(0)
  })
  it('windowOf stays valid when the rows shrink before the next step', () => {
    const m = spec(rowsOf(...Array<boolean>(10).fill(true))), s = newMenu(m, 'r9')
    expect(windowOf(s, spec(rowsOf(true)))).toMatchObject({ first: 0, count: 1, total: 1 })
  })
  it('openMenu sets the focus for a new screen, drops the hold and the armed row, and keeps the latch', () => {
    const m = spec(rowsOf(...Array<boolean>(10).fill(true))), s = fresh(m)
    run(s, m, HOLD, N * 0.5); s.armed = 'r0'
    openMenu(s, m, 'r9'); expect(s).toMatchObject({ focus: 9, focusId: 'r9', first: 4, hold: 0, latch: false }); expect(s.armed).toBeUndefined()
    const t = newMenu(m); openMenu(t, m); expect(t.latch).toBe(true)
  })
  it('mouse hover (a row on screen) focuses an enabled row, not a greyed one', () => {
    const m = spec(rowsOf(true, false, true)), s = fresh(m)
    expect(stepMenu(s, m, { ...idle, hover: 2 }, DT)).toMatchObject({ moved: true }); expect(s.focus).toBe(2)
    stepMenu(s, m, { ...idle, hover: 1 }, DT); expect(s.focus).toBe(2)
  })
})

describe('menuList: the dev view (Q592, Pavel answer 7)', () => {
  const rows: MenuRow[] = [{ id: 'small', label: 'Small ship', enabled: true, hidden: 'current' }, { id: 'large', label: 'Large ship', enabled: false, note: '300', devOk: true }, { id: 'gone', label: 'Gone', enabled: false }, { id: 'back', label: 'Back', enabled: true, back: true }]
  const DEV = { fightCooldowns: false, menuAll: true }
  it('without it hidden rows are not shown and greyed rows stay greyed', () => {
    expect(shownRows(spec(rows)).map((r) => r.id)).toEqual(['large', 'gone', 'back']); expect(shownRows(spec(rows))[0]!.enabled).toBe(false)
  })
  it('with it hidden rows and greyed devOk rows are shown, takeable and marked dev; other greyed rows stay greyed', () => {
    const shown = shownRows(spec(rows), DEV)
    expect(shown.map((r) => r.id)).toEqual(['small', 'large', 'gone', 'back'])
    expect(shown[0]).toMatchObject({ enabled: true, dev: true, note: 'dev' }); expect(shown[1]).toMatchObject({ enabled: true, dev: true, note: '300 · dev' })
    expect(shown[2]).toMatchObject({ enabled: false }); expect(shown[2]!.dev).toBeUndefined(); expect(shown[3]!.dev).toBeUndefined()
    const m = spec(rows), s = newMenu(m, 'large', DEV); stepMenu(s, m, idle, DT, DEV)
    expect(run(s, m, HOLD, N + 0.1, DEV).find((r) => r.kind === 'picked')).toMatchObject({ row: { id: 'large', dev: true } })
  })
})

describe('menuList: more row cases (review)', () => {
  it('Left / Right on a greyed value row do nothing', () => {
    const m = spec([{ id: 'a', label: 'A', enabled: true }, { id: 'v', label: 'V', enabled: false, value: { text: 'x' } }]), s = fresh(m); s.focus = 1
    expect(stepMenu(s, m, { ...idle, adjust: 1 }, DT).kind).not.toBe('adjust')
  })
  it('a press-twice row by mouse: press, release, press again; it is instant even in a held menu', () => {
    const m = spec([{ id: 'reset', label: 'Reset', enabled: true, confirm: true }]), s = fresh(m), click = { move: 0, hold: false, press: 0, pointerRow: 0 } as const
    expect(stepMenu(s, m, click, DT).kind).toBe('armed'); stepMenu(s, m, idle, DT)
    expect(stepMenu(s, m, click, DT).kind).toBe('picked')
  })
})

describe('menuList: the dev view switched while open (review)', () => {
  it('the focus follows its row when hidden rows appear or go, and a hold never finishes on another row', () => {
    const DEV = { fightCooldowns: false, menuAll: true }
    const m = spec([{ id: 'small', label: 'Small', enabled: true, hidden: 'current' }, { id: 'large', label: 'Large', enabled: true }, { id: 'back', label: 'Back', enabled: true, back: true }]), s = fresh(m)
    expect(s.focus).toBe(0); run(s, m, HOLD, N * 0.5)
    stepMenu(s, m, HOLD, DT, DEV); expect(s.focus).toBe(1); expect(s.focusId).toBe('large') // (dev on: 'small' appears above)
    const out = run(s, m, HOLD, N, DEV)
    expect(out.find((r) => r.kind === 'picked')).toMatchObject({ row: { id: 'large' } })
    stepMenu(s, m, idle, DT, DEV); stepMenu(s, m, { move: -1, hold: false }, DT, DEV); expect(s.focusId).toBe('small')
    run(s, m, HOLD, N * 0.5, DEV); stepMenu(s, m, HOLD, DT); expect(s.hold).toBeLessThan(N * 0.5) // (dev off: 'small' is gone; the hold restarts on the row now focused)
    expect(kinds(run(s, m, HOLD, N * 0.4))).toEqual([])
  })
})

describe('menuProblems (Q591)', () => {
  it('passes a good menu and flags a shared id, a missing name, two Back rows, a Back row not last, a value Back row', () => {
    expect(menuProblems(spec([...rowsOf(true, true), { id: 'back', label: 'Back', enabled: true, back: true }]))).toEqual([])
    expect(menuProblems(spec(rowsOf(...Array<boolean>(12).fill(true))))).toEqual([]) // (long lists scroll)
    expect(menuProblems(spec(rowsOf(true, true, true)), 2)[0]).toMatch(/3 rows/)
    expect(menuProblems(spec([{ id: 'a', label: 'A', enabled: true }, { id: 'a', label: '', enabled: true }]))).toEqual(expect.arrayContaining(['two rows share an id', 'a row has no name']))
    const b = (id: string): MenuRow => ({ id, label: 'Back', enabled: true, back: true })
    expect(menuProblems(spec([b('b1'), b('b2')]))).toContain('more than one Back row')
    expect(menuProblems(spec([b('b'), ...rowsOf(true)]))).toContain('the Back row is not last')
    expect(menuProblems(spec([{ ...b('b'), value: { text: 'x' } }]))).toContain('a value row is also a Back / press-twice row')
    expect(menuProblems(spec([{ ...b('b'), confirm: true }]))).toContain('the Back row is a press-twice row')
    expect(menuProblems(spec([{ ...b('b'), hidden: 'x' }]))).toContain('the Back row is hidden')
    expect(menuProblems(spec([...rowsOf(true), b('b'), { id: 'cur', label: 'Current', enabled: true, hidden: 'current' }]))).toEqual([]) // (a hidden row after Back is not shown)
  })
})

describe('menuPointer (Q591: the stepHoldMenu pointer code)', () => {
  it('mouse: hover only with the button up; a press that starts on a row holds it while the button stays there; the click is swallowed', () => {
    const p = newPointer()
    expect(pointerStep(p, { touch: false, over: 1, down: false, moved: true })).toMatchObject({ hover: 1, pointerRow: -1, swallow: false })
    expect(pointerStep(p, { touch: false, over: 1, down: true, moved: true }).hover).toBeUndefined()
    expect(pointerStep(p, { touch: false, over: 2, down: true, pressed: true })).toMatchObject({ press: 2, pointerRow: 2, swallow: true })
    expect(pointerStep(p, { touch: false, over: 2, down: true })).toMatchObject({ pointerRow: 2, swallow: true })
    expect(pointerStep(p, { touch: false, over: 1, down: true })).toMatchObject({ pointerRow: -1, swallow: false }) // (slid off the row)
    expect(pointerStep(p, { touch: false, over: 2, down: true }).pointerRow).toBe(2) // (back on it: the press still counts)
    pointerStep(p, { touch: false, over: 2, down: false }); expect(p.pressRow).toBe(-1)
    const q = newPointer(); pointerStep(q, { touch: false, over: -1, down: true, pressed: true })
    expect(pointerStep(q, { touch: false, over: 2, down: true }).pointerRow).toBe(-1) // (a press that started off the rows never counts)
  })
  it('finger: down on a row presses and holds it; sliding to another row stops the hold; lifting resets', () => {
    const p = newPointer()
    expect(pointerStep(p, { touch: true, over: 0, down: true })).toMatchObject({ press: 0, pointerRow: 0 })
    expect(pointerStep(p, { touch: true, over: 0, down: true }).press).toBeUndefined()
    expect(pointerStep(p, { touch: true, over: 1, down: true }).pointerRow).toBe(-1)
    pointerStep(p, { touch: true, over: -1, down: false }); expect(p).toEqual(newPointer())
  })
  it('feeds stepMenu: a finger held on a row picks it after the hold', () => {
    const m = spec(rowsOf(true, true)), s = fresh(m), p = newPointer(), out: MenuResult[] = []
    for (let i = 0; i < Math.round(N / DT) + 2; i++) { const o = pointerStep(p, { touch: true, over: 1, down: true }); out.push(stepMenu(s, m, { move: 0, hold: false, press: o.press, pointerRow: o.pointerRow }, DT)) }
    expect(out.find((r) => r.kind === 'picked')).toMatchObject({ row: { id: 'r1' } })
  })
})

describe('Q591 slice 5: the two-column grid and held value rows', () => {
  // the battle strip on touch: Cannons alone, Brace | Patch, Hail | Yield, Back alone
  const wide = [true, false, false, false, false, true], all = () => true
  it('gridMove: up / down by a line keeping the column, left / right within a pair, nothing sideways on a wide line, no wrap', () => {
    expect(gridMove(wide, 0, 'down', all)).toBe(1); expect(gridMove(wide, 2, 'down', all)).toBe(4); expect(gridMove(wide, 4, 'down', all)).toBe(5)
    expect(gridMove(wide, 5, 'down', all)).toBe(5); expect(gridMove(wide, 0, 'up', all)).toBe(0) // (no wrap)
    expect(gridMove(wide, 1, 'right', all)).toBe(2); expect(gridMove(wide, 2, 'right', all)).toBe(2); expect(gridMove(wide, 0, 'left', all)).toBe(0); expect(gridMove(wide, 5, 'right', all)).toBe(5)
    expect(gridMove(wide, 4, 'up', all)).toBe(2); expect(gridMove(wide, 2, 'up', all)).toBe(0) // (into a wide line from either column)
    expect(gridMove(wide, 5, 'up', all)).toBe(3) // (from a wide line: the left cell first)
  })
  it('gridMove skips greyed cells: up / down to the next line with a usable cell in the column, sideways refused', () => {
    const ok = (i: number) => i !== 3 && i !== 1
    expect(gridMove(wide, 5, 'up', ok)).toBe(4) // (Hail greyed: Yield, the right cell)
    expect(gridMove(wide, 0, 'down', ok)).toBe(2) // (from a wide line: Brace greyed, Patch)
    expect(gridMove(wide, 2, 'left', ok)).toBe(2)
    expect(gridMove(wide, 2, 'down', ok)).toBe(4); expect(gridMove(wide, 4, 'up', ok)).toBe(2)
    expect(gridMove([false, false, true], 0, 'down', (i) => i === 0)).toBe(0) // (nothing usable that way: stays)
  })
  it('a value row with choose: hold steps with Left / Right and is PICKED by a full hold (Cannons); a plain value row is stepped by Cross at once', () => {
    const rows: MenuRow[] = [{ id: 'cannons', label: 'Cannons', enabled: true, choose: 'hold', value: { text: 'Round shot' } }, { id: 'logo', label: 'Emblem', enabled: true, value: { text: 'Anchor' } }]
    const m = spec(rows), s = fresh(m)
    expect(stepMenu(s, m, { move: 0, hold: false, adjust: 1 }, DT)).toMatchObject({ kind: 'adjust', dir: 1, row: { id: 'cannons' } })
    let r: MenuResult = { kind: 'none', moved: false }
    for (let i = 0; i < Math.round(N / DT) + 2 && r.kind === 'none'; i++) r = stepMenu(s, m, { move: 0, hold: true }, DT)
    expect(r).toMatchObject({ kind: 'picked', row: { id: 'cannons' } })
    stepMenu(s, m, { move: 1, hold: false }, DT)
    expect(stepMenu(s, m, { move: 0, hold: true }, DT)).toMatchObject({ kind: 'adjust', dir: 1, row: { id: 'logo' } })
  })
})

describe('Q591 slice 6: the one press-twice confirm (pressConfirm), shared by the menu core, the pause menu and the title menu', () => {
  it('the first press arms the row, a second press on it chooses (and disarms); a press on another row moves the arming; disarm drops it', () => {
    const s: { armed?: string } = {}
    expect(pressConfirm(s, 'reset')).toBe(false)
    expect(s.armed).toBe('reset')
    expect(pressConfirm(s, 'channel')).toBe(false)
    expect(s.armed).toBe('channel')
    expect(pressConfirm(s, 'channel')).toBe(true)
    expect(s.armed).toBeUndefined()
    pressConfirm(s, 'new'); disarm(s)
    expect(s.armed).toBeUndefined()
    expect(pressConfirm(s, 'new')).toBe(false) // (disarmed: the next press arms again)
  })
})

describe('Q591 slice 7: Circle with a row armed, and the shared tab step', () => {
  it('Circle with a press-twice row armed only takes the arming back, also in a menu Circle leaves; the next Circle leaves', () => {
    const spec: MenuSpec = { id: 't', choose: 'press', circle: 'back', rows: [{ id: 'reset', label: 'Reset', enabled: true, confirm: true }, { id: 'x', label: 'X', enabled: true }] }
    const s = newMenu(spec)
    stepMenu(s, spec, { move: 0, hold: false }, 1 / 60)
    expect(stepMenu(s, spec, { move: 0, hold: true }, 1 / 60).kind).toBe('armed')
    expect(stepMenu(s, spec, { move: 0, hold: false, back: true }, 1 / 60).kind).toBe('none')
    expect(s.armed).toBeUndefined()
    expect(stepMenu(s, spec, { move: 0, hold: false, back: true }, 1 / 60).kind).toBe('back')
  })
  it('stepTab wraps both ways', () => {
    expect(stepTab(0, -1, 7)).toBe(6)
    expect(stepTab(6, 1, 7)).toBe(0)
    expect(stepTab(2, 1, 5)).toBe(3)
    expect(stepTab(0, 1, 0)).toBe(0)
  })
})

describe('Q591 slice 8: the pause menu steps on the core', () => {
  it('its rows are core rows: Version press-twice, pickers, levels and check boxes value rows, actions press rows; every tab is a valid menu', async () => {
    const { pauseSpec, menuItems, MENU_TABS, stepMenu: stepPause, newMenu: newPause } = await import('../src/sim/pauseMenu.ts')
    const { DEFAULT_SETTINGS } = await import('../src/settings.ts')
    for (const touch of [false, true]) for (let t = 0; t < MENU_TABS.length; t++) { const items = menuItems(touch, true, t); expect(menuProblems(pauseSpec(items)), `${touch} ${t}`).toEqual([]); expect(pauseSpec(items)).toBe(pauseSpec(items)) }
    const game = menuItems(false, true, 0), row = (id: string) => pauseSpec(game).rows.find((r) => r.id === id)!
    expect(row('channel').confirm).toBe(true)
    expect(row('resume').value).toBeUndefined(); expect(row('scene').value).toBeDefined()
    const sound = menuItems(false, true, 1, 'regions'), srow = (id: string) => pauseSpec(sound).rows.find((r) => r.id === id)!
    expect(srow('music').value).toBeDefined(); expect(srow('allSound').value).toBeDefined(); expect(srow('musicInstrument').value).toBeDefined(); expect(srow('musicGreen').value).toBeDefined()
    expect(pauseSpec(menuItems(false, true, 2)).rows.find((r) => r.id === 'musicAll')!.value).toBeDefined() // (Q735: the Music tab)
    // the steps keep their meaning: Cross on Sound toggles it (Right raises the volume), Version needs two presses, moving disarms
    const m = newPause(); m.tab = 1
    const sIdx = sound.indexOf('sound'); m.sel = sIdx
    expect(stepPause(m, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, sound).settings.soundOn).toBe(!DEFAULT_SETTINGS.soundOn)
    expect(stepPause(m, { move: 0, adjust: 1, select: false, back: false }, { ...DEFAULT_SETTINGS, soundVolume: 50 }, sound).settings.soundVolume).toBe(60)
    const g = newPause(); g.sel = game.indexOf('channel')
    expect(stepPause(g, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, game).channel).toBe(false); expect(g.armed).toBe('channel')
    expect(stepPause(g, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, game).channel).toBe(true); expect(g.armed).toBeUndefined()
    stepPause(g, { move: 0, adjust: 0, select: true, back: false }, DEFAULT_SETTINGS, game); stepPause(g, { move: -1, adjust: 0, select: false, back: false }, DEFAULT_SETTINGS, game)
    expect(g.armed).toBeUndefined(); expect(g.sel).toBe(game.indexOf('channel') - 1)
    const a = newPause(); a.sel = game.indexOf('channel'); a.armed = 'channel' // (review: Cross with Left / Right in one frame on an armed row only arms again, never confirms)
    expect(stepPause(a, { move: 0, adjust: 1, select: true, back: false }, DEFAULT_SETTINGS, game).channel).toBe(false); expect(a.armed).toBe('channel')
    const w = newPause(); stepPause(w, { move: -1, adjust: 0, select: false, back: false }, DEFAULT_SETTINGS, game); expect(w.sel).toBe(game.length - 1) // (wraps)
  })
})

describe('menuList: Q627 scroll (a pinned Back / Close, markers, page steps)', () => {
  const ids = (m: MenuSpec, s: MenuState): string[] => menuView(s, m).rows.map((r) => r.id)
  const long = (n: number, o: Partial<MenuSpec> = {}, greyed: number[] = []): MenuSpec => spec([...Array.from({ length: n - 1 }, (_, i) => ({ id: `r${i}`, label: `Row ${i}`, enabled: !greyed.includes(i) })), { id: 'close', label: 'Close', enabled: true }], { limit: 6, pin: true, ...o })
  it('a pinned list shows limit rows with the last row in the last slot; a short one is not cut', () => {
    const m = long(20), s = newMenu(m)
    expect(ids(m, s)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'close']); expect(windowOf(s, m)).toMatchObject({ first: 0, count: 6, total: 20, pinned: true, L: 5 })
    s.first = 99; expect(ids(m, s)).toEqual(['r14', 'r15', 'r16', 'r17', 'r18', 'close']) // (clamped to n - L = 14)
    const short = long(6); expect(windowOf(newMenu(short), short).pinned).toBe(false); expect(scrollMarks(newMenu(short), short)).toBeUndefined()
  })
  it('listIndex maps a slot on screen to the list row, the pinned slot to the last row', () => {
    const m = long(20), s = newMenu(m); s.first = 4; const w = windowOf(s, m)
    expect([0, 3, 4, 5, -1].map((i) => listIndex(w, i))).toEqual([4, 7, 8, 19, -1])
    const plain = spec(rowsOf(...Array<boolean>(10).fill(true))), ps = newMenu(plain); ps.first = 3
    expect(listIndex(windowOf(ps, plain), 5)).toBe(8)
  })
  it('scrollMarks: none when all fits, up only at the end, down only at the top, both between', () => {
    const m = long(20), s = newMenu(m)
    expect(scrollMarks(s, m)).toEqual({ up: false, down: true, pinned: true })
    s.first = 5; expect(scrollMarks(s, m)).toEqual({ up: true, down: true, pinned: true })
    s.first = 14; expect(scrollMarks(s, m)).toEqual({ up: true, down: false, pinned: true })
    expect(menuView(s, m).marks).toEqual({ up: true, down: false, pinned: true })
  })
  it('the focus walks the whole list, Close included, and the window follows (first stays when the pinned row is focused)', () => {
    const m = long(12), s = fresh(m)
    for (let i = 0; i < 10; i++) stepMenu(s, m, { move: 1, hold: false }, DT)
    expect(s.focus).toBe(10); expect(menuView(s, m).focus).toBeGreaterThanOrEqual(0); expect(menuView(s, m).rows[menuView(s, m).focus]!.id).toBe('r10')
    stepMenu(s, m, { move: 1, hold: false }, DT); expect(s.focus).toBe(11); expect(menuView(s, m)).toMatchObject({ focus: 5 }); const first = s.first
    stepMenu(s, m, { move: 0, hold: false }, DT); expect(s.first).toBe(first)
    stepMenu(s, m, { move: -1, hold: false }, DT) // (up from Close: the last row on screen)
    expect(s.focus).toBe(first + 4); expect(menuView(s, m).rows[menuView(s, m).focus]!.id).toBe(`r${first + 4}`)
    const w = fresh(m); w.focus = 11; w.focusId = 'close'; stepMenu(w, m, { move: 1, hold: false }, DT); expect(w.focus).toBe(0); expect(w.first).toBe(0) // (down from Close wraps to the top)
  })
  it('scroll steps a page of L - 1 rows and stops at the ends; the focus lands inside the window', () => {
    const m = long(30), s = fresh(m)
    expect(stepMenu(s, m, { move: 0, hold: false, scroll: 1 }, DT)).toMatchObject({ kind: 'none', moved: true }); expect(s.first).toBe(4); expect(s.focus).toBe(4)
    stepMenu(s, m, { move: 0, hold: false, scroll: 1 }, DT); expect(s.first).toBe(8)
    for (let i = 0; i < 20; i++) stepMenu(s, m, { move: 0, hold: false, scroll: 1 }, DT)
    expect(s.first).toBe(24); expect(s.focus).toBeGreaterThanOrEqual(24); expect(menuView(s, m).focus).toBeGreaterThanOrEqual(0)
    for (let i = 0; i < 20; i++) stepMenu(s, m, { move: 0, hold: false, scroll: -1 }, DT)
    expect(s.first).toBe(0); expect(menuView(s, m).focus).toBeGreaterThanOrEqual(0)
    const g = fresh(m); g.focus = 29; g.focusId = 'close'; stepMenu(g, m, { move: 0, hold: false, scroll: 1 }, DT); expect(g.focus).toBe(29); expect(g.first).toBe(4) // (the pinned row keeps the focus)
  })
  it('scroll skips greyed rows; an all-greyed window falls back to the pinned row; and changes nothing with no pinned way out', () => {
    const m = long(30, {}, [4, 5]), s = fresh(m); s.focus = 3; s.focusId = 'r3'
    stepMenu(s, m, { move: 0, hold: false, scroll: 1 }, DT); expect(s.first).toBe(4); expect(s.focus).toBe(6) // (4 and 5 are greyed: the nearest enabled row inside [4, 9))
    const all = long(30, {}, Array.from({ length: 29 }, (_, i) => i)), a = fresh(all); a.focus = 29; a.focusId = 'close'
    const f = a.focus; stepMenu(a, all, { move: 0, hold: false, scroll: 1 }, DT); expect(a.focus).toBe(f)
    const none = spec([...Array.from({ length: 20 }, (_, i) => ({ id: `r${i}`, label: `Row ${i}`, enabled: i < 2 }))], { limit: 6 }), nm = fresh(none)
    stepMenu(nm, none, { move: 0, hold: false, scroll: 1 }, DT); expect(nm.first).toBe(0) // (nothing to land on: no change)
  })
  it('a finger held on a low row of a pinned list picks that row, and the pinned slot picks the last row', () => {
    const m = long(20), s = fresh(m); s.first = 3
    expect(stepMenu(s, m, { move: 0, hold: false, press: 5, pointerRow: 5 }, DT)).toMatchObject({ kind: 'none' }); expect(s.focus).toBe(19)
    const out = run(s, m, { move: 0, hold: false, pointerRow: 5 }, N + 0.1); expect(kinds(out)).toEqual(['picked']); expect((out.find((r) => r.kind === 'picked') as { row: MenuRow }).row.id).toBe('close')
    const t = fresh(m); t.first = 3; stepMenu(t, m, { move: 0, hold: false, press: 2, pointerRow: 2 }, DT); expect(t.focus).toBe(5)
  })
  it('focusRow keeps the focus on screen without resetting the window; revealRows scrolls just enough', () => {
    const m = long(40), s = newMenu(m); s.first = 10
    focusRow(s, m, 12, ); expect(s.first).toBe(10); expect(s.focus).toBe(12); expect(s.focusId).toBe('r12')
    focusRow(s, m, 30); expect(s.first).toBe(26); focusRow(s, m, 39); expect(s.first).toBe(26); expect(s.focus).toBe(39)
    focusRow(s, m, 2); expect(s.first).toBe(2)
    revealRows(s, m, 4, 8); expect(s.first).toBe(4) // (rows 4..8 must show: the window of 5 starts at 4)
    revealRows(s, m, 4, 20); expect(s.first).toBe(4) // (never so far that the opened row 4 leaves)
    revealRows(s, m, 6, 7); expect(s.first).toBe(4) // (already showing)
  })
  it('without pin the old window is unchanged', () => {
    const m = spec(rowsOf(...Array<boolean>(12).fill(true))), s = fresh(m)
    expect(ids(m, s)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']); expect(scrollMarks(s, m)).toEqual({ up: false, down: true, pinned: false })
    for (let i = 0; i < 8; i++) stepMenu(s, m, { move: 1, hold: false }, DT)
    expect(s.first).toBe(3); expect(menuProblems(long(40))).toEqual([])
  })
  it('menuProblems: a pinned list must end in a Back / Close / Undock row', () => {
    expect(menuProblems(long(20))).toEqual([])
    expect(menuProblems(spec(rowsOf(...Array<boolean>(10).fill(true)), { limit: 6, pin: true }))).toEqual(['a pinned list does not end in Back / Close / Undock'])
  })
})
