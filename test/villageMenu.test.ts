import { describe, expect, it } from 'vitest'
import { touchLayout, type Rect } from '../src/input/touch.ts'
import { pickRect } from '../src/sim/uiKit.ts'
import { firstEnabled, moveSel, statusLines, villageMenuLayout, villageMenuPick, villageRows, type VillageInfo } from '../src/sim/villageMenu.ts'

const base: VillageInfo = { name: 'Saltwick', slot: 1, slots: 3, people: 12, lost: 2, home: 1, trading: false, aboardHere: 0, landing: false }

describe('village menu rows', () => {
  it('nobody aboard: home is disabled, undock is the first enabled row', () => {
    const r = villageRows(base)
    expect(r.map((x) => x.id)).toEqual(['home', 'timber', 'trade', 'talk', 'undock']) // (Q343: Load timber after Bring travellers home)
    expect(r.map((x) => x.enabled)).toEqual([false, false, false, false, true]) // (timber: nobody waits for it)
    expect(firstEnabled(r)).toBe(4)
  })
  it('two of this village aboard: Bring travellers home (2) is live and first', () => {
    const r = villageRows({ ...base, aboardHere: 2 })
    expect(r[0]).toMatchObject({ label: 'Bring travellers home (2)', enabled: true })
    expect(firstEnabled(r)).toBe(0)
  })
  it('a landing in progress: home reads Bringing them home..., undock is disabled with a note', () => {
    const r = villageRows({ ...base, aboardHere: 2, landing: true })
    expect(r[0]).toMatchObject({ label: 'Bringing them home...', enabled: false })
    expect(r.find((x) => x.id === 'undock')).toMatchObject({ enabled: false, note: 'wait for them to land' })
  })
  it('Q403: Take travellers aboard shows only while travellers wait here; greyed with no room; held while a landing runs', () => {
    expect(villageRows(base).map((x) => x.id)).not.toContain('pickUp')
    expect(villageRows({ ...base, pickUp: { n: 0, room: 4 } }).map((x) => x.id)).not.toContain('pickUp')
    const r = villageRows({ ...base, pickUp: { n: 2, room: 3 } })
    expect(r.map((x) => x.id).slice(0, 3)).toEqual(['home', 'pickUp', 'timber'])
    expect(r[1]).toMatchObject({ label: 'Take travellers aboard (2)', enabled: true })
    expect(villageRows({ ...base, pickUp: { n: 2, room: 0 } })[1]).toMatchObject({ enabled: false, note: 'no room aboard' })
    expect(villageRows({ ...base, pickUp: { n: 2, room: 3 }, landing: true })[1]).toMatchObject({ enabled: false })
  })
  it('trade and talk say soon', () => {
    const r = villageRows(base)
    expect(r.find((x) => x.id === 'trade')).toMatchObject({ enabled: false, note: 'soon' }); expect(r.find((x) => x.id === 'talk')).toMatchObject({ enabled: false, note: 'soon' })
  })
  it('moveSel skips disabled rows and wraps', () => {
    const r = villageRows({ ...base, aboardHere: 1 }) // home and undock enabled
    expect(moveSel(r, 0, 1)).toBe(4); expect(moveSel(r, 4, 1)).toBe(0); expect(moveSel(r, 0, -1)).toBe(4)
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

describe('village menu layout vs the touch buttons (Q296)', () => {
  const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  it('touch: every row is at least 44 CSS px and the panel misses Pause, Map and ?', () => {
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as const) {
      const t = touchLayout(w, h, { top: 0, right: 0, bottom: 0, left: 0 }, 1), lay = villageMenuLayout(w, h, 4, true, 1)
      expect(lay.rowH, `${w}x${h}`).toBeGreaterThanOrEqual(44)
      expect(lay.y).toBeGreaterThanOrEqual(0); expect(lay.y + lay.h).toBeLessThanOrEqual(h)
      const panel: Rect = { x: lay.x, y: lay.y, w: lay.w, h: lay.h }
      for (const b of [t.pause, t.map, t.buttons.help]) expect(hit(panel, b), `${w}x${h}`).toBe(false)
      for (let i = 0; i < 4; i++) expect(pickRect([{ x: lay.x, y: lay.top + i * lay.rowH, w: lay.w, h: lay.rowH }], w / 2, lay.top + (i + 0.5) * lay.rowH)).toBe(0)
    }
  })
  it('scaled touch (2x canvas): rows stay at least 44 CSS px and the panel fits', () => {
    const lay = villageMenuLayout(1688, 780, 4, true, 2)
    expect(lay.rowH).toBeGreaterThanOrEqual(88); expect(lay.y + lay.h).toBeLessThanOrEqual(780)
  })
  it('desktop: the panel fits 1280x720 and 1920x1080 above the controls panel area', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080]] as const) { const lay = villageMenuLayout(w, h, 4, false, 1); expect(lay.y + lay.h).toBeLessThanOrEqual(h) }
  })
})

describe('Build another dock rows (Q362 review)', () => {
  const t = (aboard: number, asked: boolean, usable?: number, wanted = 0) => ({ aboard, cap: 2, wanted, asked, ...(usable === undefined ? {} : { usable }) })
  const more = (i: Partial<VillageInfo>) => villageRows({ ...base, moreDocks: true, ...i }).find((r) => r.id === 'task' || r.id === 'deliver')!
  it('both rows wait while a traveller is landing, like Undock', () => {
    expect(more({ timber: t(0, false) })).toMatchObject({ id: 'task', enabled: true })
    expect(more({ timber: t(0, false), landing: true })).toMatchObject({ id: 'task', enabled: false, note: 'wait for them to land' })
    expect(more({ timber: t(1, true), landing: true })).toMatchObject({ id: 'deliver', enabled: false, note: 'wait for them to land' })
    expect(more({ timber: t(1, true) })).toMatchObject({ id: 'deliver', enabled: true })
  })
  it('timber taken at this very village cannot build its dock: the row is disabled with "bring it from another dock"', () => {
    expect(more({ timber: t(1, true, 0) })).toMatchObject({ id: 'deliver', enabled: false, note: 'bring it from another dock' })
    expect(more({ timber: t(2, true, 1) })).toMatchObject({ id: 'deliver', enabled: true })
  })
  it('the Load row at the only village that waits says to bring it from another dock, not that nobody needs it', () => {
    const load = (i: Partial<VillageInfo>) => villageRows({ ...base, ...i }).find((r) => r.id === 'timber')!
    expect(load({ timber: t(0, true, undefined, 0) })).toMatchObject({ enabled: false, note: 'bring it from another dock' })
    expect(load({ timber: t(0, false, undefined, 0) })).toMatchObject({ enabled: false, note: 'nobody needs it' })
  })
})

describe('the Repair the hull row (Q376 slice 2)', () => {
  it('shows only while the sand ship\'s hull is damaged, enabled, with the hull in its note; not in the dinghy; not while a traveller lands', () => {
    expect(villageRows(base).map((r) => r.id)).not.toContain('repair')
    expect(villageRows({ ...base, hull: { now: 12, max: 12 } }).map((r) => r.id)).not.toContain('repair')
    const r = villageRows({ ...base, hull: { now: 9, max: 12 } }).find((x) => x.id === 'repair')!
    expect(r).toMatchObject({ enabled: true, label: 'Repair the hull', note: '9/12' })
    expect(villageRows({ ...base, hull: { now: 9, max: 12 }, dinghy: { takeShip: false } }).map((x) => x.id)).not.toContain('repair')
    expect(villageRows({ ...base, hull: { now: 9, max: 12 }, landing: true }).find((x) => x.id === 'repair')!.enabled).toBe(false)
  })
})
