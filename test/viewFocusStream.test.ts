// Q818: the streams follow the anchors (the ship, and a far view anchor): props (view-only tiles hold no colliders), villages, and the main.ts wiring.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { clearPropStream, dropTiles, newPropStream, updatePropStream, updatePropStreamAt, type PropTile } from '../src/sim/props.ts'
import { regrow } from '../src/sim/trees.ts'
import { activeVillages, activeVillagesAt, getWorld } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'

const T = TUNING.props.tile, P = TUNING.props
const centres = getWorld(1).villages.map((v) => v.village)
const dist = (t: PropTile, x: number, z: number): number => Math.hypot(Math.max(t.tx * T - x, 0, x - (t.tx + 1) * T), Math.max(t.tz * T - z, 0, z - (t.tz + 1) * T))
const ship = { x: -500, z: -500, solid: true }, far = { x: 400, z: 400, solid: false }
const sig = (st: ReturnType<typeof newPropStream>): string[] => st.hash.all.map((c) => `${c.x},${c.z},${c.r}`).sort()
const count = (st: ReturnType<typeof newPropStream>): number => [...st.tiles.values()].reduce((n, t) => n + (t.solid ? t.colliders.length : 0), 0)

describe('props: two anchors', () => {
  it('loads the union of the discs; a far-only tile is view-only (no colliders in the hash); the ship\'s tiles are solid', () => {
    const st = newPropStream(1, centres)
    updatePropStreamAt(st, [ship, far], Infinity, Infinity)
    const nearShip = [...st.tiles.values()].filter((t) => dist(t, ship.x, ship.z) < P.loadRange)
    const onlyFar = [...st.tiles.values()].filter((t) => dist(t, ship.x, ship.z) >= P.releaseRange)
    expect(nearShip.length).toBeGreaterThan(5)
    expect(onlyFar.length).toBeGreaterThan(5)
    for (const t of nearShip) expect(t.solid).toBe(true)
    for (const t of onlyFar) expect(t.solid).toBe(false)
    for (const t of st.tiles.values()) expect(Math.min(dist(t, ship.x, ship.z), dist(t, far.x, far.z))).toBeLessThan(P.loadRange)
    // The hash holds the solid tiles' colliders only, and exactly the same as a ship-only stream would.
    const solo = newPropStream(1, centres)
    updatePropStream(solo, ship.x, ship.z, Infinity)
    expect(count(st)).toBe(st.hash.all.length)
    expect(sig(st)).toEqual(sig(solo)) // (the very same colliders as a ship-only stream: nothing 400-500 m out gets any)
    for (const c of onlyFar.flatMap((t) => t.colliders)) expect(st.hash.all.includes(c)).toBe(false)
    expect(onlyFar.some((t) => t.colliders.length > 0)).toBe(true) // (the test means something: those tiles do have solid props)
  })
  it('colliders go in when a tile comes into the ship\'s release range, and out when it leaves again', () => {
    const st = newPropStream(1, centres)
    updatePropStreamAt(st, [ship, far], Infinity, Infinity)
    const t = [...st.tiles.values()].find((q) => !q.solid && q.colliders.length > 0 && dist(q, far.x, far.z) < 100)!
    expect(t).toBeDefined()
    expect(st.hash.all.includes(t.colliders[0]!)).toBe(false)
    const moved = { x: far.x, z: far.z - 30, solid: true } // the ship arrives
    updatePropStreamAt(st, [moved], Infinity, Infinity)
    expect(t.solid).toBe(true)
    expect(st.hash.all.includes(t.colliders[0]!)).toBe(true)
    updatePropStreamAt(st, [moved, { ...far, x: far.x + 5 }], Infinity, Infinity)
    expect(t.solid).toBe(true)
    // the ship sails off but the far anchor holds the tile: view-only again
    const gone = { x: -600, z: -600, solid: true }
    updatePropStreamAt(st, [gone, far], Infinity, Infinity)
    expect(st.tiles.has(t.key)).toBe(true)
    expect(t.solid).toBe(false)
    expect(st.hash.all.includes(t.colliders[0]!)).toBe(false)
    expect(count(st)).toBe(st.hash.all.length)
  })
  it('the far anchor leaving releases its tiles (the ship\'s stay), within the release budget a call; nothing is released near an anchor', () => {
    const st = newPropStream(1, centres)
    updatePropStreamAt(st, [ship, far], Infinity, Infinity)
    const both = st.tiles.size
    const solo = newPropStream(1, centres)
    updatePropStream(solo, ship.x, ship.z, Infinity)
    const r1 = updatePropStreamAt(st, [ship], 0, 0, undefined, Infinity, 3)
    expect(r1.released).toHaveLength(3)
    expect(r1.released[0]!.solid).toBe(false)
    const r2 = updatePropStreamAt(st, [ship], 0, 0)
    expect(st.tiles.size).toBe(solo.tiles.size)
    expect(r1.released.length + r2.released.length).toBe(both - solo.tiles.size)
    for (const k of solo.tiles.keys()) expect(st.tiles.has(k)).toBe(true)
    expect(updatePropStreamAt(st, [ship, far], 0, 0).released).toHaveLength(0)
  })
  it('budgets: `budget` tiles near the ship and `focusBudget` far-only tiles a call, the ship\'s first', () => {
    const st = newPropStream(1, centres)
    const r = updatePropStreamAt(st, [ship, far], 2, 5)
    const nearBuilt = r.built.filter((t) => dist(t, ship.x, ship.z) < P.loadRange)
    expect(r.built).toHaveLength(7)
    expect(nearBuilt).toHaveLength(2)
    expect(r.built.slice(0, 2).every((t) => t.solid)).toBe(true)
  })
  it('updatePropStream is the one-anchor form of updatePropStreamAt', () => {
    const a = newPropStream(1, centres), b = newPropStream(1, centres)
    updatePropStream(a, 100, 100, Infinity)
    updatePropStreamAt(b, [{ x: 100, z: 100, solid: true }], Infinity, Infinity)
    expect([...a.tiles.keys()].sort()).toEqual([...b.tiles.keys()].sort())
    expect(a.hash.all.length).toBe(b.hash.all.length)
  })
})

describe('props: view-only tiles and the hash (Q818 review)', () => {
  it('the 400-500 m band: a tile the far anchor builds beside the ship gets no colliders until the ship\'s own load range reaches it', () => {
    const st = newPropStream(1, centres)
    const farNear = { x: ship.x + 700, z: ship.z, solid: false } // its disc reaches back to within the ship's band
    updatePropStreamAt(st, [ship, farNear], Infinity, Infinity)
    const band = [...st.tiles.values()].filter((t) => dist(t, ship.x, ship.z) >= P.loadRange && dist(t, ship.x, ship.z) < P.releaseRange)
    expect(band.length).toBeGreaterThan(0)
    for (const t of band) expect(t.solid).toBe(false)
    const solo = newPropStream(1, centres)
    updatePropStream(solo, ship.x, ship.z, Infinity)
    expect(sig(st)).toEqual(sig(solo))
  })
  it('with no far anchor a jump releases every old tile at once, colliders and all (the release budget is the caller\'s, only with a far anchor)', () => {
    const st = newPropStream(1, centres)
    updatePropStream(st, -500, -500, Infinity)
    const before = st.tiles.size
    const r = updatePropStreamAt(st, [{ x: 500, z: 500, solid: true }], 0, 0)
    expect(r.released).toHaveLength(before)
    expect(st.hash.all).toHaveLength(0)
  })
  it('a tile waiting for the release budget has already lost its colliders', () => {
    const st = newPropStream(1, centres)
    updatePropStreamAt(st, [ship], Infinity, Infinity)
    const r = updatePropStreamAt(st, [{ x: 500, z: 500, solid: true }, far], 0, 0, undefined, Infinity, 1)
    expect(r.released).toHaveLength(1)
    expect(st.hash.all.some((c) => st.tiles.size > 0 && Math.hypot(c.x - ship.x, c.z - ship.z) < 100)).toBe(false)
    expect(count(st)).toBe(st.hash.all.length)
  })
  it('hash.all == the colliders of the solid tiles through clearPropStream, dropTiles and regrow with view-only tiles about', () => {
    const st = newPropStream(1, centres)
    updatePropStreamAt(st, [ship, far], Infinity, Infinity)
    expect(count(st)).toBe(st.hash.all.length)
    const keys = [...st.tiles.values()].filter((t) => !t.solid).slice(0, 3).map((t) => t.key).concat([...st.tiles.values()].filter((t) => t.solid).slice(0, 2).map((t) => t.key))
    dropTiles(st, keys)
    expect(count(st)).toBe(st.hash.all.length)
    const felled = new Map<string, number>()
    for (const t of st.tiles.values()) { const c = t.colliders.find((q) => q.kind === 'palm'); if (c) felled.set(`${c.x.toFixed(1)},${c.z.toFixed(1)}`, 0) }
    regrow(st, felled, 0, 5000, 5000)
    expect(count(st)).toBe(st.hash.all.length)
    clearPropStream(st)
    expect(st.hash.all).toHaveLength(0)
    expect(st.tiles.size).toBe(0)
  })
})

describe('villages: two anchors', () => {
  const cs = [{ cx: 0, cz: 0 }, { cx: 1000, cz: 0 }, { cx: 2000, cz: 0 }]
  const L = TUNING.world.loadRange
  it('the ship\'s village and a far anchor\'s village are both alive; the old form is the one-anchor case', () => {
    const alive = activeVillagesAt(new Set(), [{ x: 0, z: 0, solid: true }, { x: 2000, z: 0, solid: false }], cs)
    expect([...alive].sort()).toEqual([0, 2])
    expect([...activeVillages(new Set(), 0, 0, cs)]).toEqual([...activeVillagesAt(new Set(), [{ x: 0, z: 0, solid: true }], cs)])
    expect(L).toBeLessThan(1000)
  })
  it('a village only the far anchor wants is started at most maxNewFar a call, nearest first; the ship\'s are never held back', () => {
    const dense = [{ cx: 0, cz: 0 }, { cx: 1500, cz: 0 }, { cx: 1500, cz: 100 }]
    const a = [{ x: 0, z: 0, solid: true }, { x: 1500, z: 0, solid: false }]
    const one = activeVillagesAt(new Set(), a, dense, L, TUNING.world.releaseRange, 1)
    expect([...one].sort()).toEqual([0, 1])
    const two = activeVillagesAt(one, a, dense, L, TUNING.world.releaseRange, 1)
    expect([...two].sort()).toEqual([0, 1, 2])
    expect([...activeVillagesAt(new Set(), [{ x: 1500, z: 0, solid: true }], dense, L, TUNING.world.releaseRange, 0)].sort()).toEqual([1, 2])
  })
  it('a far-only village comes alive and is released once both anchors are beyond the release range', () => {
    const R = TUNING.world.releaseRange
    const anchors = (sx: number, fx: number) => [{ x: sx, z: 0, solid: true }, { x: fx, z: 0, solid: false }]
    let alive = activeVillagesAt(new Set(), anchors(0, 2000), cs)
    expect([...alive].sort()).toEqual([0, 2])
    alive = activeVillagesAt(alive, anchors(0, 1500), cs) // the far anchor drifts off village 2 but stays within release
    expect([...alive]).toContain(2)
    alive = activeVillagesAt(alive, anchors(0, 2000 + R + 1), cs) // beyond release of 2 (and 1): released
    expect([...alive]).not.toContain(2)
    expect([...alive]).toContain(0)
    alive = activeVillagesAt(alive, anchors(-2000, -2000), cs) // both anchors far from everything
    expect(alive.size).toBe(0)
  })
  it('stays alive while within release of ANY anchor, released when beyond all', () => {
    const R = TUNING.world.releaseRange
    const alive = new Set([1])
    expect([...activeVillagesAt(alive, [{ x: 0, z: 0, solid: true }, { x: 1000 + R - 1, z: 0, solid: false }], cs)]).toContain(1)
    expect([...activeVillagesAt(alive, [{ x: 0, z: 0, solid: true }, { x: 1000 + R + 1, z: 0, solid: false }], cs)]).not.toContain(1)
  })
})

describe('main.ts wiring (Q818 S1)', () => {
  const main = readFileSync('src/main.ts', 'utf8')
  const body = (head: string): string => { const i = main.indexOf(head); expect(i, head).toBeGreaterThan(0); return main.slice(i, main.indexOf('\n}\n', i)) }
  it('the three updaters stream round anchorsNow(), the ship\'s place from sim, after updateViewFocus', () => {
    expect(main).toContain('const anchorsNow = () => streamAnchors({ x: sim.x, z: sim.z }, focusState.far)')
    expect(main).toContain('updatePropStreamAt(propStream, anchorsNow(),')
    expect(main).toContain('activeVillagesAt(aliveVillages, anchorsNow(),')
    expect(main).toContain('planChunks(chunks, anchorsNow(),')
    expect(main.indexOf('  updateViewFocus()\n  updateChunks()')).toBeGreaterThan(0)
    expect(main).not.toMatch(/streamFocus \? budget \* 3/)
    expect(main).toContain('all || !focusState.far ? Infinity : VF.releaseTiles') // (the release budgets only while a far anchor exists or lingers)
    expect(main).toContain('focusState.far ? plan.drop.slice(0, TUNING.viewFocus.releaseChunks) : plan.drop')
  })
  it('gameplay stays on the ship: stepTraffic and the skiffs\' context never read the far anchor; stepAgents reads it only through anchorsNow() / nearAnchor (S4, deliberate)', () => {
    expect(body('function skiffCtx(): SkiffCtx {')).not.toMatch(/focusState|anchorsNow|streamFocus/)
    expect(body('function stepAgents(now: number): void {')).not.toMatch(/focusState|streamFocus|anchorsNow/) // (it reads the far anchor only through agentGate())
    for (const l of main.split('\n').filter((q) => /stepTraffic\(|stepSkiffs\(|stepAgents\(/.test(q))) expect(l).not.toMatch(/focusState|anchorsNow|streamFocus/)
  })
  it('S4: stepAgents gates the four kinds of place through agentGate() (the ship\'s range unbudgeted, the far anchor\'s budgeted), no ship-only range test left', () => {
    expect(body('function stepAgents(now: number): void {')).toContain('const may = agentGate()')
    expect(body('function stepAgents(now: number): void {')).toContain("may('v' + vi, v.cx, v.cz, TUNING.agents.simRange)")
    expect(body('function stepOutcropFolk(')).toContain("may('o' + oi, ctx.o.x, ctx.o.z, TUNING.agents.simRange)")
    expect(body('function stepMarinaFolk(')).toContain("may('m' + mi, ctx.m.cx, ctx.m.cz, TUNING.agents.simRange + ctx.m.reach)")
    expect(body('function stepForestFolk(')).toContain("may('f' + fi, ctx.f.x, ctx.f.z, TUNING.agents.simRange + ctx.f.rMax)")
    for (const head of ['function stepAgents(', 'function stepOutcropFolk(', 'function stepMarinaFolk(', 'function stepForestFolk(']) expect(body(head)).not.toMatch(/Math\.hypot\([^)]*- sim\.x/)
  })
  it('the far anchor reads the ending\'s stream focus, the sight\'s target (or where it was) and the camera\'s look-at; the world rebuild resets it; the dev switch is DEV only', () => {
    expect(main).toContain('wantFocus({ stream: streamFocus, sight: sightAt, glass: glassPoint, look }, { x: sim.x, z: sim.z })')
    expect(main).toContain('sightTarget(sight.kind, sight.id) ?? sight.gone')
    expect(main).toContain('camPoseNow.ax')
    expect(main).toContain('streamFocus = undefined; resetViewFocus()')
    expect(main).toContain("const VIEWFOCUS_OFF = import.meta.env.DEV && PARAMS.get('viewfocus') === 'off'")
    expect(main).toContain('viewFocus: () =>')
  })
})
