// Q772 S4: the pirate base crumbles when hit: which pieces fall for the damage (src/sim/baseCrumble.ts) and how one falls (src/sim/pieceFall.ts).
import { describe, expect, it } from 'vitest'
import { HULL_POOL, crumble, gunTowers, hullLost, silencedGuns } from '../src/sim/baseCrumble.ts'
import { basePieces } from '../src/sim/baseLayout.ts'
import { baseSpot } from '../src/sim/baseSpot.ts'
import { FALL, fallPose, fallsIdle, newFalls, startFall, stepFalls } from '../src/sim/pieceFall.ts'
import { TUNING } from '../src/sim/tuning.ts'

const SEED = 1, K = TUNING.base, GUNS = 2 * K.gunsPerSide
const at = (id: number) => { const p = basePieces(SEED)[id]!; return { x: p.x, z: p.z } }

describe('crumble: the guns', () => {
  it('a whole base loses nothing; every gun gone silences every tower (cannons and pennant)', () => {
    expect(crumble(SEED, [], { hull: K.hull, guns: GUNS })).toEqual([])
    const all = crumble(SEED, [], { hull: K.hull, guns: 0 })
    const towers = gunTowers(SEED)
    expect(towers).toHaveLength(4)
    expect(all.sort((a, b) => a - b)).toEqual(towers.flatMap((t) => [...t.cannons, ...t.flag]).sort((a, b) => a - b))
    expect(silencedGuns(SEED, all).size).toBe(4)
  })
  it('one gun lost silences the tower nearest the shooter, never one that already fell; the pieces are the tower\'s cannons and pennant only', () => {
    const t = gunTowers(SEED), shooter = { x: t[2]!.x + 40 * Math.sign(t[2]!.x - baseSpot(SEED)!.x), z: t[2]!.z + 40 * Math.sign(t[2]!.z - baseSpot(SEED)!.z) }
    const first = crumble(SEED, [], { hull: K.hull, guns: GUNS - 1 }, shooter)
    const near = [...t].sort((a, b) => Math.hypot(a.x - shooter.x, a.z - shooter.z) - Math.hypot(b.x - shooter.x, b.z - shooter.z))[0]!
    expect(first.sort((a, b) => a - b)).toEqual([...near.cannons, ...near.flag].sort((a, b) => a - b))
    for (const id of first) expect(['cannon', 'flag']).toContain(basePieces(SEED)[id]!.kind)
    const second = crumble(SEED, first, { hull: K.hull, guns: GUNS - 2 }, shooter)
    expect(second.some((id) => first.includes(id))).toBe(false)
    expect(silencedGuns(SEED, [...first, ...second]).size).toBe(2)
    expect(crumble(SEED, [...first, ...second], { hull: K.hull, guns: GUNS - 2 }, shooter)).toEqual([]) // (idempotent)
  })
})

describe('crumble: the walls', () => {
  it('hullLost: floor of the share lost, whole at 0 points, none while whole', () => {
    expect(hullLost(K.hull)).toBe(0)
    expect(hullLost(K.hull - 1)).toBe(0) // (1/24 of 16 is 0.67)
    expect(hullLost(K.hull / 2)).toBe(HULL_POOL / 2)
    expect(hullLost(0)).toBe(HULL_POOL)
  })
  it('falls the wall-side pieces only, the nearest to the shooter first, and the keep top only after its flag', () => {
    const sp = baseSpot(SEED)!, shooter = { x: sp.x + 60, z: sp.z }
    const ids = crumble(SEED, [], { hull: 1, guns: GUNS }, shooter)
    expect(ids).toHaveLength(hullLost(1))
    for (const id of ids) { const p = basePieces(SEED)[id]!; expect(['wall', 'window', 'barracks', 'flag', 'keep']).toContain(p.kind); if (p.kind === 'keep') expect(p.model).toBe('tower-top'); expect(p.kind === 'flag' ? p.gun : -1).toBe(-1) }
    const some = crumble(SEED, [], { hull: K.hull / 2, guns: GUNS }, shooter), rest = crumble(SEED, [], { hull: 1, guns: GUNS }, shooter)
    expect(rest.slice(0, some.length)).toEqual(some) // (more damage only adds to what fell: the same order)
    const d = (id: number): number => Math.hypot(at(id).x - shooter.x, at(id).z - shooter.z)
    const walls = some.filter((id) => basePieces(SEED)[id]!.kind === 'wall')
    for (let i = 1; i < walls.length; i++) expect(d(walls[i]!)).toBeGreaterThanOrEqual(d(walls[i - 1]!) - 1e-9)
    const flag = basePieces(SEED).find((p) => p.kind === 'flag' && p.gun < 0)!.id, top = basePieces(SEED).find((p) => p.kind === 'keep' && p.model === 'tower-top')!.id
    const every = crumble(SEED, [], { hull: 0, guns: GUNS }, shooter)
    expect(every.indexOf(flag)).toBeLessThan(every.indexOf(top))
  })
  it('never the gate, the corner towers, the keep\'s lower pieces or the props; deterministic; old saves (no fallen) and unknown seeds are fine', () => {
    const every = new Set(crumble(SEED, [], { hull: 0, guns: 0 }))
    for (const p of basePieces(SEED)) if (['gate', 'tower', 'prop'].includes(p.kind) || (p.kind === 'keep' && p.model !== 'tower-top')) expect(every.has(p.id)).toBe(false)
    expect(crumble(SEED, [], { hull: 7, guns: 3 }, { x: 0, z: 0 })).toEqual(crumble(SEED, [], { hull: 7, guns: 3 }, { x: 0, z: 0 }))
    expect(crumble(2, [], { hull: 0, guns: 0 })).toEqual(baseSpot(2) ? crumble(2, [], { hull: 0, guns: 0 }) : [])
  })
  it('a piece is never listed twice, and what already fell is not listed again', () => {
    const a = crumble(SEED, [], { hull: 12, guns: 2 }), b = crumble(SEED, a, { hull: 4, guns: 0 })
    expect(new Set([...a, ...b]).size).toBe(a.length + b.length)
  })
})

describe('pieceFall', () => {
  const from = { x: 0, y: 10, z: 0, yaw: 0, tilt: 0 }, to = { x: 3, y: 1, z: -2, yaw: 2, tilt: Math.PI / 2 }
  it('starts and ends exactly on its two poses, falls faster as it goes (gravity), and the tilt tips late', () => {
    expect(fallPose(0, from, to)).toEqual(from)
    expect(fallPose(1, from, to)).toEqual(to)
    const drop = (u: number): number => from.y - fallPose(u, from, to).y
    expect(drop(0.5) - drop(0.25)).toBeGreaterThan(drop(0.25) - drop(0))
    expect(drop(0.75) - drop(0.5)).toBeGreaterThan(drop(0.5) - drop(0.25))
    expect(fallPose(0.5, from, to).tilt).toBeLessThan(to.tilt / 2)
  })
  it('never goes below its resting height on the way down', () => { for (let u = 0; u <= 1; u += 0.05) expect(fallPose(u, from, to).y).toBeGreaterThanOrEqual(to.y - 1e-9) })
  it('at most FALL.max in the air at once, the rest wait their turn; a piece lands after FALL.time; waits stagger the start', () => {
    const F = newFalls()
    for (let i = 0; i < 9; i++) startFall(F, i, from, to)
    stepFalls(F, 1 / 60)
    expect(F.active).toHaveLength(FALL.max); expect(F.queue).toHaveLength(3)
    const landed: number[] = []
    for (let t = 0; t < 5 && !fallsIdle(F); t += 1 / 60) for (const l of stepFalls(F, 1 / 60).landed) landed.push(l.id)
    expect(landed.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    const G = newFalls()
    startFall(G, 1, from, to, 0.5)
    expect(stepFalls(G, 0.4).poses).toEqual([])
    expect(stepFalls(G, 0.2).poses).toHaveLength(1)
    let total = 0
    for (; total < 3 && !fallsIdle(G); total += 0.01) stepFalls(G, 0.01)
    expect(total).toBeLessThanOrEqual(FALL.time + 0.1)
  })
})
