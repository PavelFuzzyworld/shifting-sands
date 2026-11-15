import { describe, expect, it } from 'vitest'
import { firstEnabled, moveSel, statusLines, villageMenuLayout, villageMenuPick, villageRows, type VillageInfo } from '../src/sim/villageMenu.ts'

const base: VillageInfo = { name: 'Saltwick', slot: 1, slots: 3, people: 12, lost: 2, home: 1, trading: false, aboardHere: 0, landing: false }

describe('village menu rows', () => {
  it('nobody aboard: home is disabled, undock is the first enabled row', () => {
    const r = villageRows(base)
    expect(r.map((x) => x.id)).toEqual(['home', 'trade', 'talk', 'undock'])
    expect(r.map((x) => x.enabled)).toEqual([false, false, false, true])
    expect(firstEnabled(r)).toBe(3)
  })
  it('two of this village aboard: Bring travellers home (2) is live and first', () => {
    const r = villageRows({ ...base, aboardHere: 2 })
    expect(r[0]).toMatchObject({ label: 'Bring travellers home (2)', enabled: true })
    expect(firstEnabled(r)).toBe(0)
  })
  it('a landing in progress: home reads Bringing them home..., undock is disabled with a note', () => {
    const r = villageRows({ ...base, aboardHere: 2, landing: true })
    expect(r[0]).toMatchObject({ label: 'Bringing them home...', enabled: false })
    expect(r[3]).toMatchObject({ enabled: false, note: 'wait for them to land' })
  })
  it('trade and talk say soon', () => {
    const r = villageRows(base)
    expect(r[1]).toMatchObject({ enabled: false, note: 'soon' }); expect(r[2]).toMatchObject({ enabled: false, note: 'soon' })
  })
  it('moveSel skips disabled rows and wraps', () => {
    const r = villageRows({ ...base, aboardHere: 1 }) // home and undock enabled
    expect(moveSel(r, 0, 1)).toBe(3); expect(moveSel(r, 3, 1)).toBe(0); expect(moveSel(r, 0, -1)).toBe(3)
  })
})

describe('village status lines', () => {
  it('slot, people, lost / home, trading, goods', () => {
    expect(statusLines(base)).toEqual(['Dock 2 of 3', 'People: 12', 'Home again: 1 of 2 lost', 'No trade until everyone is home'])
    expect(statusLines({ ...base, lost: 0, trading: true, goods: 4, shipped: 9 })).toEqual(['Dock 2 of 3', 'People: 12', 'Nobody from here is lost', 'Trading', 'Goods in store: 4 (shipped 9)'])
  })
})

describe('village menu layout', () => {
  it('row centres map to their index and the backdrop to -1 (1280x720 and touch 800x330)', () => {
    for (const [w, h, touch] of [[1280, 720, false], [800, 330, true]] as const) {
      const lay = villageMenuLayout(w, h, 4, touch)
      expect(lay.y).toBeGreaterThanOrEqual(0); expect(lay.y + lay.h).toBeLessThanOrEqual(h)
      for (let i = 0; i < 4; i++) expect(villageMenuPick(lay, w / 2, lay.top + (i + 0.5) * lay.rowH, 4)).toBe(i)
      expect(villageMenuPick(lay, 2, lay.top + 10, 4)).toBe(-1)
      expect(villageMenuPick(lay, w / 2, lay.top - 5, 4)).toBe(-1)
      expect(villageMenuPick(lay, w / 2, lay.top + 4 * lay.rowH + 5, 4)).toBe(-1)
    }
  })
})
