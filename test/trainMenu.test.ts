// The train menu's rows and status (Q312, src/sim/trainMenu.ts) and its layout / picking, which are the village menu's with no speaker window.
import { describe, expect, it } from 'vitest'
import { TRAIN_TEXT, trainName, trainText } from '../src/content/trains.ts'
import { trainFirstEnabled, trainRows, trainStatus, trainTitle } from '../src/sim/trainMenu.ts'
import { moveSel } from '../src/sim/uiKit.ts'
import { villageHover, villageMenuLayout, villageMenuPick } from '../src/sim/villageMenu.ts'

describe('train menu rows', () => {
  it('the Express offers Talk / Passengers / Trade, the Freight Trade / Cargo / Talk, then Undock; everything says soon except Undock', () => {
    expect(trainRows({ kind: 'passenger' }).map((r) => r.id)).toEqual(['talk', 'passengers', 'trade', 'undock'])
    expect(trainRows({ kind: 'cargo' }).map((r) => r.id)).toEqual(['trade', 'cargo', 'talk', 'undock'])
    for (const kind of ['passenger', 'cargo'] as const) {
      const rows = trainRows({ kind })
      for (const r of rows.slice(0, 3)) { expect(r.enabled).toBe(false); expect(r.note).toBe(TRAIN_TEXT.noteSoon) }
      expect(rows[3]).toMatchObject({ id: 'undock', enabled: true })
      expect(trainFirstEnabled(rows)).toBe(3) // (the menu opens on Undock: the only thing that works)
      expect(moveSel(rows, 3, 1)).toBe(3); expect(moveSel(rows, 3, -1)).toBe(3) // (nothing else to move to)
    }
  })
  it('the title is the train\'s name and the status says the car and the people aboard; all words come from src/content/trains.ts', () => {
    expect(trainTitle({ kind: 'passenger' })).toBe('The Silver Express')
    expect(trainTitle({ kind: 'cargo' })).toBe('The Ridge Freight')
    expect(trainName('cargo')).toBe(TRAIN_TEXT.nameFreight)
    expect(trainStatus({ kind: 'passenger', car: 1, cars: 7, aboard: 3 })).toEqual(['Car 2 of 7', '3 aboard'])
    expect(trainText('captionApproach', { train: 'X' })).toBe('Coming alongside X')
  })
})

describe('train menu layout, picking and hover (the village menu\'s, no speaker)', () => {
  it('desktop and touch: the rows pick by y inside the panel; hover selects an enabled row only', () => {
    const rows = trainRows({ kind: 'passenger' })
    for (const touch of [false, true]) {
      const lay = villageMenuLayout(touch ? 800 : 1280, touch ? 330 : 720, rows.length, touch, 1, false)
      expect(lay.portrait).toBeUndefined()
      const cx = lay.x + lay.w / 2
      rows.forEach((_r, i) => expect(villageMenuPick(lay, cx, lay.top + (i + 0.5) * lay.rowH, rows.length)).toBe(i))
      expect(villageMenuPick(lay, cx, lay.top - 5, rows.length)).toBe(-1)
      expect(villageMenuPick(lay, cx, lay.top + rows.length * lay.rowH + 1, rows.length)).toBe(-1)
      expect(villageHover(rows, 3, 0)).toBe(3) // (a disabled row keeps the selection)
      expect(villageHover(rows, 3, 3)).toBe(3)
    }
  })
})
