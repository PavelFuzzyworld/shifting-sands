// Q238 slice 2: docking and the menu at the houseboat villages (src/sim/marinaVisit.ts, the place ids and dock source in src/sim/marinas.ts).
import { afterEach, describe, expect, it } from 'vitest'
import { MARINA_TEXT, marinaText } from '../src/content/marinas.ts'
import { menuButtons, menuSafe, touchLayout } from '../src/input/touch.ts'
import { dockFrame, flipFrame, lanePoint, offerDock, planDocking, planEnd, planUndocking, poseClear, type DockPlan } from '../src/sim/autodock.ts'
import { layered } from '../src/sim/collision.ts'
import { CIVILIANS } from '../src/sim/crew.ts'
import { addLot, emptyCargo, saleQuote } from '../src/sim/goods.ts'
import { getMarinas, MARINA_VI, marinaAtVi, marinaDockSource, marinaOfVi, marinaSourceAt, marinaVi, resetMarinaCache, toWorld } from '../src/sim/marinas.ts'
import { marinaChoices, marinaNewsLines, marinaNewsTalk, marinaSale, marinaSaleInfo, marinaStatusLines, MARINA_AT, sellAtMarina, type MarinaInfo } from '../src/sim/marinaVisit.ts'
import { shownRows } from '../src/sim/menuList.ts'
import { emptyPurse } from '../src/sim/purse.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { marinaKeeper } from '../src/sim/speakers.ts'
import { sceneByName, dockSpot } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { COMPACT_ROW_H, statusLines, villageListRects, villageMenuLayout, visitBase, visitCompact, visitPlaces, VISIT_ROWS_DESKTOP, VISIT_ROWS_TOUCH, type VillageInfo } from '../src/sim/villageMenu.ts'
import { screenChoices, visitHeld, visitSpec } from '../src/sim/visit.ts'
import { getWorld } from '../src/sim/world.ts'
import { SOAK } from './soak.ts'

afterEach(() => resetMarinaCache())

// (seeds 5, 6, 7, 9, 16, 18 have a marina placed by a relaxed pass, Q727)
const SEEDS = SOAK ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 14, 16, 18, 49, 53, 74] : [1, 3, 5, 6, 9, 16]
const INFO: MarinaInfo = { sleepOk: true, sale: { n: 8, gross: 96, profit: 16, pct: 20 }, news: ['Saltwick: Nobody from there is lost'] }
const NONE: MarinaInfo = { ...INFO, sale: { n: 0, gross: 0, profit: 0, pct: 0 } }
const village = (m: MarinaInfo, supplies = 0): VillageInfo => ({ name: 'Driftwood Row', slot: 0, slots: 1, people: 0, lost: 0, home: 0, trading: false, aboardHere: 0, marina: { ...m, supplies } })

describe('houseboat village places: ids and the dock source', () => {
  it('place ids are MARINA_VI + index: marinaVi / marinaOfVi are inverses, a village index or no place is no marina, and marinaAtVi finds the world\'s marinas only', () => {
    expect(MARINA_VI).toBe(100)
    expect(marinaVi(0)).toBe(100); expect(marinaVi(1)).toBe(101)
    expect(marinaOfVi(100)).toBe(0); expect(marinaOfVi(101)).toBe(1)
    for (const vi of [-1, 0, 1, 7, 99]) expect(marinaOfVi(vi), `vi ${vi}`).toBeUndefined()
    expect(marinaOfVi(1.5)).toBeUndefined()
    const ms = getMarinas(1)
    expect(ms.length).toBe(2)
    expect(marinaAtVi(1, 100)).toBe(ms[0]); expect(marinaAtVi(1, 101)).toBe(ms[1])
    for (const vi of [-1, 0, 5, 102, 150]) expect(marinaAtVi(1, vi), `vi ${vi}`).toBeUndefined()
    expect(marinaSourceAt(1, 100)).toBe(marinaDockSource(ms[0]!)); expect(marinaSourceAt(1, 3)).toBeUndefined()
  })
  it('the dock source has ONE dock, slot 0, its moor on the mooring lane (the marina\'s harbor point and heading), and dockFrame builds the frame the dock flow uses', () => {
    for (const seed of SEEDS) for (const m of getMarinas(seed)) {
      const src = marinaDockSource(m)
      expect(src).toBe(marinaDockSource(m)) // (built once)
      expect(src.docks).toHaveLength(1)
      const d = src.docks[0]!
      expect(d.slot).toBe(0); expect([d.x, d.z]).toEqual([m.harbor.x, m.harbor.z]); expect(d.heading).toBe(m.harbor.heading)
      expect(d.berth.entry).toEqual(m.harbor.entry); expect(d.berth.exit).toEqual(m.harbor.exit)
      const f = dockFrame(src, marinaVi(m.index), 0)!
      expect(f.vi).toBe(marinaVi(m.index)); expect(f.moor).toEqual({ x: m.harbor.x, z: m.harbor.z, heading: m.harbor.heading })
      expect(dockFrame(src, marinaVi(m.index), 1), 'no second dock').toBeUndefined()
      // the ship lies on the lane out from the quay: `across` points from the quay out, the lane's direction is along the quay (+v)
      const [qx, qz] = toWorld(m, 0, 0)
      expect((f.moor.x - qx) * f.across[0] + (f.moor.z - qz) * f.across[1], `seed ${seed} out`).toBeGreaterThan(4.5)
      expect(Math.abs(f.out[0] * f.across[0] + f.out[1] * f.across[1])).toBeLessThan(1e-6)
      expect(Math.hypot(f.moor.x - qx, f.moor.z - qz)).toBeCloseTo(TUNING.marinas.laneOff, 3)
    }
  })
})

describe('the dock offer at a houseboat village', () => {
  const places = (seed: number, found: readonly boolean[]) => getMarinas(seed).map((m, i) => ({ vi: marinaVi(m.index), found: found[i] ?? false, village: marinaDockSource(m) }))
  it('offers a FOUND marina in range and none that is not found; a trader never holds its dock (no claims)', () => {
    const m = getMarinas(1)[0]!, f = dockFrame(marinaDockSource(m), 100, 0)!, p = lanePoint(f, -30), ship = { x: p.x, z: p.z, vx: 0, vz: 0 }
    const claimed = (_vi: number): ReadonlySet<number> => new Set()
    expect(offerDock(places(1, [true, false]), ship, claimed)).toMatchObject({ vi: 100, slot: 0, state: 'ok' })
    expect(offerDock(places(1, [false, false]), ship, claimed), 'not found: no offer').toBeUndefined()
    expect(offerDock(places(1, [false, true]), ship, claimed), 'the other one found: too far').toBeUndefined()
    expect(offerDock(places(1, [true, true]), { ...ship, vx: 10 }, claimed)).toMatchObject({ vi: 100, state: 'tooFast' })
    const far = lanePoint(f, -TUNING.dock.offerRange - 20)
    expect(offerDock(places(1, [true, true]), { x: far.x, z: far.z, vx: 0, vz: 0 }, claimed)).toBeUndefined()
  })
  it('a docking plan exists from the lane 42 m out (or 30 / 60 m where a stray prop stands on that very spot), either way along it, with the real props solid; it ends at the moor and the undocking plan runs out along the lane; on every seed tried', () => {
    for (const seed of SEEDS) {
      const w = getWorld(seed)
      for (const m of getMarinas(seed)) {
        const vi = marinaVi(m.index), f = dockFrame(marinaDockSource(m), vi, 0)!
        for (const fr of [f, flipFrame(f)]) {
          const ps = newPropStream(seed, placeVillages(seed)); updatePropStream(ps, m.quay.x, m.quay.z, Infinity)
          for (const back of [42, 30, 60]) { const p = lanePoint(fr, -back); updatePropStream(ps, p.x, p.z, Infinity) }
          const hash = layered(w.hash, ps.hash), tries = [42, 30, 60].map((back) => lanePoint(fr, -back)).filter((p) => poseClear(hash, seed, { ...p, heading: fr.moor.heading }))
          expect(tries.length, `seed ${seed} marina ${m.index}: a clear start on the lane`).toBeGreaterThan(0)
          const p = tries[0]!, plan = planDocking({ x: p.x, z: p.z, heading: fr.moor.heading, speed: 6 }, fr, hash, seed)
          expect(typeof plan, `seed ${seed} marina ${m.index}`).not.toBe('string')
          const end = planEnd(plan as DockPlan)
          expect(Math.hypot(end.x - fr.moor.x, end.z - fr.moor.z), `seed ${seed} marina ${m.index}: ends at the moor`).toBeLessThan(0.5)
          const un = planUndocking(fr, hash, seed) // (a stray prop on the lane ahead shortens the run, never below leadOutMin)
          expect(un.length, `seed ${seed} marina ${m.index}: undocking`).toBeGreaterThanOrEqual(TUNING.dock.leadOutMin)
        }
      }
    }
  })
})

describe('the houseboat village menu', () => {
  it('four rows in order: Sleep (held), Sell supplies (held), News (press), Set sail (press); no Back, no second screen', () => {
    const i = village(INFO, 8), spec = visitSpec('top', i), rows = shownRows(spec)
    expect(rows.map((r) => r.id)).toEqual(['sleep', 'sellGoods', 'news', 'undock'])
    expect(rows.map((r) => r.choose)).toEqual(['hold', 'hold', 'press', 'press'])
    expect(rows.every((r) => r.enabled)).toBe(true)
    expect(visitHeld('sleep') && visitHeld('sellGoods') && !visitHeld('news') && !visitHeld('undock')).toBe(true)
    expect(rows.some((r) => r.back)).toBe(false)
    for (const screen of ['mayor', 'harbour', 'inn', 'store', 'ships', 'hire', 'logo'] as const) expect(screenChoices(screen, i).map((r) => r.id), screen).toEqual(['back'])
    expect(rows[1]!.note).toBe(marinaText('sellNote', { gross: 96 })); expect(rows[1]!.desc).toContain('only buys')
    expect(rows.find((r) => r.id === 'undock')!.desc).toContain('Driftwood Row')
  })
  it('Sell supplies is greyed with its reason while nothing is aboard; Sleep is greyed when sleeping is not allowed', () => {
    const rows = marinaChoices({ ...NONE, sleepOk: false })
    expect(rows.find((r) => r.id === 'sellGoods')).toMatchObject({ enabled: false, note: MARINA_TEXT.sellNothing })
    expect(rows.find((r) => r.id === 'sleep')).toMatchObject({ enabled: false })
    expect(marinaChoices(INFO).every((r) => r.enabled)).toBe(true)
  })
  it('the status lines say what the place is, the supplies aboard and what the keeper pays; the player text says "houseboat village", never "marina"', () => {
    expect(statusLines(village(INFO, 8))).toEqual([MARINA_TEXT.status, marinaText('statusSupplies', { n: 8 }), expect.stringContaining('96')])
    expect(statusLines(village(NONE, 0))).toEqual([MARINA_TEXT.status, MARINA_TEXT.statusNoSupplies])
    expect(marinaStatusLines(INFO, 8)[0]).toBe(MARINA_TEXT.status)
    const all = [...Object.values(MARINA_TEXT), ...marinaChoices(INFO).flatMap((r) => [r.label, r.desc ?? '', r.note ?? ''])]
    for (const t of all) expect(t.toLowerCase(), t).not.toContain('marina')
    expect(MARINA_TEXT.status.toLowerCase()).toContain('houseboat village')
    for (const t of all) expect(t.toLowerCase(), t).not.toContain('floating village')
  })
  it('the news: one line per found village, all of them (up to the 5 story villages); an empty news says so; the keeper reads it (a talk with the keeper role)', () => {
    const vs = [0, 1, 2, 3, 4].map((k) => ({ name: `V${k}`, lost: k % 2 ? 2 : 0, home: 1 }))
    const lines = marinaNewsLines(vs)
    expect(lines).toHaveLength(5); expect(lines[0]).toContain('V0'); expect(lines[0]).toContain(MARINA_TEXT.newsNoLost); expect(lines[1]).toContain('1 of 2')
    const t = marinaNewsTalk(100, 'Driftwood Row', lines), n = t.nodes[t.start]!
    expect(n.speaker).toEqual({ role: 'keeper', vi: 100 }); expect(n.lines[0]).toContain('Driftwood Row'); expect(n.lines).toHaveLength(6); expect(n.choices).toHaveLength(1)
    expect(marinaNewsTalk(100, 'X', []).nodes.news!.lines[1]).toBe(MARINA_TEXT.newsNone)
  })
  it('the keeper is deterministic, one of the villagers\' models, with a one-word name, for the place id', () => {
    const k = marinaKeeper(1, 100)
    expect(k).toEqual(marinaKeeper(1, 100)); expect(k.role).toBe('keeper'); expect(k.village).toBe(100)
    expect(CIVILIANS).toContain(k.model); expect(k.name).toMatch(/^\S+$/)
    expect(new Set([100, 101, 102, 103, 104, 105].map((vi) => marinaKeeper(1, vi).model + marinaKeeper(1, vi).name)).size).toBeGreaterThan(1)
  })
})

describe('Sell supplies at a houseboat village', () => {
  const dist = (from: number): number => (from === 0 ? 200 : from === 1 ? 900 : 0)
  const cargo = addLot(addLot(emptyCargo(), 'supplies', 0, 5, 50), 'supplies', 1, 3, 30)
  it('the keeper buys EVERY lot (all were bought at villages) by the store\'s rule: capital back plus the profit by distance; it never sells', () => {
    const q = marinaSale(cargo, dist), ref = saleQuote(cargo, MARINA_AT, dist)
    expect(q).toEqual(ref); expect(q.lines).toHaveLength(2); expect(q.capital).toBe(80)
    expect(marinaSaleInfo(q)).toEqual({ n: 8, gross: q.capital + q.profit, profit: q.profit, pct: Math.round(q.profit / 80 * 100) })
    expect(marinaSale(emptyCargo(), dist).lines).toHaveLength(0)
    expect(marinaSaleInfo(marinaSale(emptyCargo(), dist))).toEqual({ n: 0, gross: 0, profit: 0, pct: 0 })
    expect(marinaChoices(INFO).some((r) => /buy/i.test(r.id))).toBe(false) // (no row sells or buys supplies for the player)
  })
  it('selling pays capital + profit into the purse, empties the cargo, and the ledger line is a trade with v = the place id', () => {
    const q = marinaSale(cargo, dist), purse = { ...emptyPurse(), coins: 7 }
    const r = sellAtMarina(purse, cargo, dist, 1, [], 100)!
    expect(r.n).toBe(8); expect(r.cargo.lots).toEqual([]); expect(r.kept).toBe(q.capital + q.profit); expect(r.gross).toBe(q.capital + q.profit)
    expect(r.purse.coins).toBe(7 + q.capital + q.profit)
    expect(r.purse.ledger.at(-1)).toMatchObject({ kind: 'trade', v: 100 })
    expect(purse.coins).toBe(7) // (the old purse is untouched)
  })
  it('the crew\'s cuts take from the PROFIT only; nothing aboard sells nothing', () => {
    const q = marinaSale(cargo, dist), r = sellAtMarina(emptyPurse(), cargo, dist, 1, [{ cut: 20 }], 100)!
    expect(r.kept).toBeGreaterThanOrEqual(q.capital); expect(r.kept).toBeLessThan(q.capital + q.profit)
    expect(r.purse.coins).toBe(r.kept)
    expect(sellAtMarina(emptyPurse(), emptyCargo(), dist, 1, [], 100)).toBeUndefined()
  })
})

describe('the scene and the layout', () => {
  it('scene marina-dock starts docked at the big houseboat village of world 1 (place 100), moor on the lane', () => {
    const sc = sceneByName('marina-dock')!
    expect(sc).toBeDefined(); expect(sc.props).toBe(true); expect(sc.world).toBe(true)
    expect(sc.dock).toEqual({ village: 100, slot: 0, at: 'docked' })
    const spot = dockSpot(sc), m = getMarinas(sc.seed)[0]!
    expect([spot.x, spot.z]).toEqual([m.harbor.x, m.harbor.z]); expect(spot.heading).toBe(m.harbor.heading)
  })
  it('the panel is laid out for the village screens\' places (desktop 5, touch 5 since Q746) so it keeps its size, and fits 1280x720 / 800x330 / 844x390 / 667x375 in ONE column with the keeper\'s window', () => {
    expect(visitBase(false)).toBe(VISIT_ROWS_DESKTOP); expect(visitBase(true)).toBe(VISIT_ROWS_TOUCH)
    const n = shownRows(visitSpec('top', village(INFO, 8))).length
    expect(n).toBe(4)
    for (const touch of [false, true]) { expect(visitPlaces(n, touch)).toBe(visitBase(touch)); expect(visitCompact(touch, visitPlaces(n, touch)), 'touch: five places = the compact layout').toBe(touch) }
    const d = villageListRects(1280, 720, false, 1, true, undefined, [], visitPlaces(n, false)), dl = villageMenuLayout(1280, 720, VISIT_ROWS_DESKTOP + 1, false, 1, true)
    expect(d.rows).toHaveLength(VISIT_ROWS_DESKTOP); expect(dl.cols).toBe(1); expect(dl.y + dl.h).toBeLessThanOrEqual(720); expect(dl.portrait).toBeDefined()
    for (const [w, h, ins] of [[800, 330, { top: 0, right: 0, bottom: 0, left: 0 }], [844, 390, { top: 0, right: 47, bottom: 21, left: 47 }], [667, 375, { top: 0, right: 47, bottom: 21, left: 47 }]] as const) {
      const t = touchLayout(w, h, ins, 1), safe = menuSafe(t), avoid = menuButtons(t), places = visitPlaces(n, true)
      const r = villageListRects(w, h, true, 1, true, safe, avoid, places, undefined, true), lay = villageMenuLayout(w, h, places, true, 1, true, safe, false, true)
      expect(lay.cols, `${w}x${h}: one column`).toBe(1); expect(r.rows).toHaveLength(VISIT_ROWS_TOUCH)
      for (const b of r.rows) { expect(b.h, `${w}x${h} row height`).toBeGreaterThanOrEqual(COMPACT_ROW_H - 0.01); expect(b.y + b.h).toBeLessThanOrEqual(safe.y + safe.h + 0.01); expect(b.x).toBeGreaterThanOrEqual(safe.x); expect(b.x + b.w).toBeLessThanOrEqual(safe.x + safe.w + 0.01) }
      for (let k = 1; k < r.rows.length; k++) expect(r.rows[k]!.y, `${w}x${h} no overlap`).toBeGreaterThanOrEqual(r.rows[k - 1]!.y + r.rows[k - 1]!.h - 0.01)
    }
  })
})
